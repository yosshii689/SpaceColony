// 家具: Blender で作った形（js/furniture_data.js、tools/furniture/build.py が書き出す）を読んで、部屋に並べる
//  - 形は「材料の役」（slot: fabric, wood, metal …）ごとに分かれている。色と見た目の種類は置く側が決める（パレット）
//  - 頂点ごとの陰り（物の隅・床の近く）は Blender で焼き込んであり、ここで色に掛ける
//  - 同じ部屋の家具はまとめて1つの形にする（描く回数を減らす）
//  使い方:
//    const bag = new COL.FURN.Bag(pal, 'sty' | 'iparm');
//    bag.put('sofa', x, y, z, ry, { s: 1, pal: { fabric: [r, g, b, 見た目] } });
//    const geo = bag.build();      // BufferGeometry（position, normal, color と、sty または iparm）
//  ry: y 軸まわりの回転。0 で家具の正面（座った人の向き）が +z、π/2 で +x
(function () {
  'use strict';
  const COL = window.COL;
  const DATA = window.COL_FURN_DATA || {};
  const cache = {};

  function bytes(s) {
    const bin = atob(s), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u.buffer;
  }
  // 形を読む（1回だけ）
  function get(name) {
    if (cache[name]) return cache[name];
    const d = DATA[name];
    if (!d) return null;
    const qp = new Int16Array(bytes(d.p)), qn = new Int8Array(bytes(d.n));
    const n = qp.length / 3, P = new Float32Array(n * 3), N = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
      P[i * 3 + k] = d.b[k] + (qp[i * 3 + k] + 32767) * d.sc[k];
      N[i * 3 + k] = qn[i * 3 + k] / 127;
    }
    const m = {
      n: n, P: P, N: N, S: new Uint8Array(bytes(d.s)), O: new Uint8Array(bytes(d.o)), Vr: new Uint8Array(bytes(d.v)),
      I: d.i32 ? new Uint32Array(bytes(d.i)) : new Uint16Array(bytes(d.i)), slots: d.slots, a: d.a || {}, box: d.box || [], b: d.b,
    };
    cache[name] = m;
    return m;
  }

  // 置き方: 大きさ s（数か [sx, sy, sz]）、y 軸まわり ry、位置 (x, y, z)
  function xf(o) {
    const s = o.s === undefined ? [1, 1, 1] : (typeof o.s === 'number' ? [o.s, o.s, o.s] : o.s);
    return { x: o.x, y: o.y, z: o.z, c: Math.cos(o.ry || 0), sn: Math.sin(o.ry || 0), s: s };
  }
  function apply(t, px, py, pz, out, k) {
    const x = px * t.s[0], y = py * t.s[1], z = pz * t.s[2];
    out[k] = t.x + x * t.c + z * t.sn; out[k + 1] = t.y + y; out[k + 2] = t.z - x * t.sn + z * t.c;
  }

  function Bag(pal, mode) { this.pal = pal || {}; this.mode = mode || 'sty'; this.items = []; }
  // 1つ置く。opt: { s, pal（この家具だけの色の上書き）, ao（陰りの強さ 0〜1, 既定 0.85）, glow（iparm の光る強さ） }
  Bag.prototype.put = function (name, x, y, z, ry, opt) {
    const m = get(name);
    if (!m) return null;
    opt = opt || {};
    this.items.push({ m: m, t: xf({ x: x, y: y, z: z, ry: ry, s: opt.s }), pal: opt.pal || null, ao: opt.ao === undefined ? 0.85 : opt.ao, room: opt.room || 0 });
    return { boxes: FURN.boxes(name, x, y, z, ry, opt.s), anchor: function (k) { return FURN.anchor(name, k, x, y, z, ry, opt.s); } };
  };
  Bag.prototype.count = function () { return this.items.length; };
  // パレットの1項目: [r, g, b, 見た目, 光] か { v: [[r,g,b], …]（変わり種ごと）, st: 見た目, g: 光 }
  function slotLook(pal, over, slot, variant) {
    const e = (over && over[slot]) || pal[slot] || pal['*'] || [0.7, 0.7, 0.7, 0];
    if (Array.isArray(e)) return { c: e, st: e[3] || 0, g: e[4] || 0 };
    const v = e.v[variant % e.v.length];
    return { c: v, st: e.st || 0, g: e.g || 0 };
  }
  Bag.prototype.build = function () {
    let nv = 0, ni = 0;
    this.items.forEach(function (it) { nv += it.m.n; ni += it.m.I.length; });
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3);
    const A = this.mode === 'sty' ? new Float32Array(nv) : new Float32Array(nv * 4);
    const I = new Uint32Array(ni);
    let v0 = 0, i0 = 0, seed = 0;
    const self = this;
    this.items.forEach(function (it) {
      const m = it.m, t = it.t;
      const looks = {};
      const iv = [1 / t.s[0], 1 / t.s[1], 1 / t.s[2]];
      for (let i = 0; i < m.n; i++) {
        const k = (v0 + i) * 3;
        apply(t, m.P[i * 3], m.P[i * 3 + 1], m.P[i * 3 + 2], P, k);
        const nx = m.N[i * 3] * iv[0], ny = m.N[i * 3 + 1] * iv[1], nz = m.N[i * 3 + 2] * iv[2];
        const l = Math.hypot(nx, ny, nz) || 1;
        N[k] = (nx * t.c + nz * t.sn) / l; N[k + 1] = ny / l; N[k + 2] = (-nx * t.sn + nz * t.c) / l;
        const key = m.S[i] * 256 + m.Vr[i];
        let lk = looks[key];
        if (!lk) lk = looks[key] = slotLook(self.pal, it.pal, m.slots[m.S[i]], m.Vr[i]);
        const ao = m.O[i] / 255, a = lk.g > 0 ? 1 : 1 - it.ao * (1 - Math.pow(ao, 1.15));
        C[k] = lk.c[0] * a; C[k + 1] = lk.c[1] * a; C[k + 2] = lk.c[2] * a;
        if (self.mode === 'sty') A[v0 + i] = lk.st;
        else { const q = (v0 + i) * 4; A[q] = lk.st; A[q + 1] = seed % 97; A[q + 2] = it.room; A[q + 3] = lk.g; }
      }
      for (let j = 0; j < m.I.length; j++) I[i0 + j] = m.I[j] + v0;
      v0 += m.n; i0 += m.I.length; seed++;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    g.setAttribute('color', new THREE.BufferAttribute(C, 3));
    if (this.mode === 'sty') g.setAttribute('sty', new THREE.BufferAttribute(A, 1));
    else g.setAttribute('iparm', new THREE.BufferAttribute(A, 4));
    g.setIndex(new THREE.BufferAttribute(I, 1));
    g.computeBoundingSphere();
    return g;
  };

  const FURN = COL.FURN = {
    Bag: Bag,
    has: function (name) { return !!DATA[name]; },
    names: function () { return Object.keys(DATA); },
    // 当たり判定の箱（置いた後。回すと、その箱を囲む向きのそろった箱にする）
    boxes: function (name, x, y, z, ry, s) {
      const m = get(name);
      if (!m) return [];
      const t = xf({ x: x, y: y, z: z, ry: ry, s: s }), o = [0, 0, 0];
      return m.box.map(function (b) {
        let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
        for (let a = 0; a < 2; a++) for (let c = 0; c < 2; c++) {
          apply(t, a ? b[1] : b[0], 0, c ? b[5] : b[4], o, 0);
          x0 = Math.min(x0, o[0]); x1 = Math.max(x1, o[0]); z0 = Math.min(z0, o[2]); z1 = Math.max(z1, o[2]);
        }
        return [x0, x1, y + b[2] * t.s[1], y + b[3] * t.s[1], z0, z1];
      });
    },
    // 目じるしの点（座面・画面の中心など）。画面は [x, y, z, 幅, 高さ]
    anchor: function (name, key, x, y, z, ry, s) {
      const m = get(name);
      if (!m || !m.a[key]) return null;
      const a = m.a[key], t = xf({ x: x, y: y, z: z, ry: ry, s: s }), o = [0, 0, 0];
      apply(t, a[0], a[1], a[2], o, 0);
      return a.length > 3 ? o.concat([a[3] * t.s[0], a[4] * t.s[1]]) : o;
    },
    size: function (name) { const m = get(name); return m ? [m.b[3] - m.b[0], m.b[4] - m.b[1], m.b[5] - m.b[2]] : null; },
  };

  // ---- パレット（材料の役 → 色と見た目） ----
  const BOOKS = [[0.42, 0.10, 0.10], [0.10, 0.20, 0.36], [0.12, 0.30, 0.18], [0.58, 0.42, 0.18], [0.22, 0.13, 0.08], [0.62, 0.57, 0.47], [0.08, 0.08, 0.09], [0.55, 0.22, 0.12]];
  const BALLS = [[0.95, 0.94, 0.88], [0.95, 0.78, 0.1], [0.1, 0.2, 0.7], [0.8, 0.1, 0.08], [0.35, 0.1, 0.5], [0.95, 0.45, 0.05], [0.05, 0.4, 0.15], [0.45, 0.08, 0.08], [0.03, 0.03, 0.03],
    [0.95, 0.78, 0.1], [0.1, 0.2, 0.7], [0.8, 0.1, 0.08], [0.35, 0.1, 0.5], [0.95, 0.45, 0.05], [0.05, 0.4, 0.15], [0.45, 0.08, 0.08]];
  const BOTTLE = [[0.10, 0.20, 0.09], [0.24, 0.05, 0.06], [0.48, 0.36, 0.12], [0.05, 0.09, 0.05]];
  const FOIL = [[0.62, 0.08, 0.08], [0.80, 0.64, 0.30], [0.08, 0.08, 0.08], [0.82, 0.82, 0.82]];
  const FLOWER = [[0.95, 0.45, 0.55], [0.98, 0.93, 0.95], [0.96, 0.80, 0.35], [0.78, 0.18, 0.30]];
  const FRUIT = [[0.78, 0.12, 0.08], [0.95, 0.72, 0.12], [0.40, 0.62, 0.14], [0.95, 0.48, 0.08]];
  // 家・ホテル（iparm の模様の番号）
  FURN.PAL_HOME = {
    fabric: [0.80, 0.78, 0.74, 10], fabric2: [0.22, 0.30, 0.38, 10], pillow: [0.66, 0.42, 0.30, 10], linen: [0.93, 0.92, 0.89, 10], velvet: [0.10, 0.30, 0.30, 10],
    leather: [0.42, 0.25, 0.14, 11], button: [0.42, 0.38, 0.33, 11], wood: [0.34, 0.22, 0.14, 12], wood2: [0.58, 0.42, 0.27, 12], bark: [0.30, 0.22, 0.15, 12], log: [0.16, 0.10, 0.06, 12],
    metal: [0.82, 0.62, 0.34, 13], steel: [0.62, 0.63, 0.65, 13], chrome: [0.90, 0.90, 0.92, 14], mirror: [0.80, 0.83, 0.85, 14],
    black: [0.03, 0.03, 0.035, 15], ebony: [0.02, 0.02, 0.02, 15], screen: [0.01, 0.011, 0.013, 15], glass: [0.10, 0.12, 0.13, 15], ceramic: [0.93, 0.93, 0.91, 15], keys: [0.95, 0.94, 0.90, 15],
    pot: [0.88, 0.86, 0.82, 15], globe: [0.22, 0.42, 0.58, 15], crystal: [1.0, 0.97, 0.92, 15], cabinet: [0.90, 0.89, 0.86, 15],
    marble: [0.90, 0.89, 0.86, 7], stone: [0.50, 0.48, 0.45, 7],
    shade: [1.0, 0.93, 0.80, 16, 1], bulb: [1.0, 0.95, 0.85, 16, 1], fire: [1.0, 0.55, 0.2, 17, 1], water: [0.25, 0.60, 0.70, 18],
    led: [0.40, 0.85, 1.0, 4, 1],                     // 水色の飾りの灯り（いつも光る。夜はより明るい）
    plant: [0.14, 0.34, 0.12, 19], plant2: [0.22, 0.42, 0.16, 19], soil: [0.12, 0.09, 0.07, 0], rubber: [0.05, 0.05, 0.05, 11], felt: [0.05, 0.36, 0.20, 20], canvas: [0.6, 0.5, 0.4, 21],
    book: { v: BOOKS, st: 10 }, ball: { v: BALLS, st: 15 }, bottle: { v: BOTTLE, st: 15 }, foil: { v: FOIL, st: 13 }, flower: { v: FLOWER, st: 10 }, fruit: { v: FRUIT, st: 15 },
  };
  // 宇宙船（ship_build.js の見た目の種類 sty）
  FURN.PAL_SHIP = {
    fabric: [0.92, 0.90, 0.86, 10], fabric2: [0.08, 0.12, 0.32, 10], pillow: [0.80, 0.62, 0.32, 10], linen: [0.97, 0.96, 0.93, 10], velvet: [0.05, 0.36, 0.29, 10],
    leather: [0.50, 0.26, 0.12, 16], button: [0.85, 0.66, 0.36, 9], wood: [0.34, 0.21, 0.12, 7], wood2: [0.56, 0.36, 0.20, 7], bark: [0.30, 0.22, 0.15, 7], log: [0.16, 0.10, 0.06, 7],
    metal: [0.95, 0.74, 0.40, 9], steel: [0.62, 0.63, 0.66, 12], chrome: [0.90, 0.90, 0.92, 12], mirror: [0.80, 0.83, 0.86, 12],
    black: [0.025, 0.025, 0.03, 11], ebony: [0.02, 0.02, 0.02, 11], screen: [0.01, 0.011, 0.013, 11], glass: [0.10, 0.12, 0.14, 11], ceramic: [0.93, 0.93, 0.91, 3], keys: [0.95, 0.94, 0.90, 3],
    pot: [0.92, 0.90, 0.86, 24], globe: [0.22, 0.42, 0.58, 3], crystal: [1.0, 0.97, 0.90, 15], cabinet: [0.93, 0.92, 0.89, 3],
    marble: [1, 1, 1, 24], stone: [0.55, 0.53, 0.50, 24],
    shade: [1.0, 0.82, 0.55, 2, 1], bulb: [1.0, 0.85, 0.6, 2, 1], fire: [1.0, 0.5, 0.15, 2, 1], water: [1, 1, 1, 14],
    led: [0.20, 0.58, 0.75, 2, 1],                    // 水色の飾りの灯り
    plant: [0.14, 0.34, 0.12, 0], plant2: [0.22, 0.42, 0.16, 0], soil: [0.12, 0.09, 0.07, 0], rubber: [0.05, 0.05, 0.05, 6], felt: [0.05, 0.34, 0.20, 10], canvas: [0.6, 0.5, 0.4, 0],
    book: { v: BOOKS, st: 0 }, ball: { v: BALLS, st: 3 }, bottle: { v: BOTTLE, st: 3 }, foil: { v: FOIL, st: 9 }, flower: { v: FLOWER, st: 10 }, fruit: { v: FRUIT, st: 3 },
  };

  // 家と ホテルの部屋の材料（模様の番号 10〜21。GL.NOISE2 の後に入れる）
  //  10 布, 11 革, 12 木目, 13 金属（真ちゅう・鉄）, 14 クロム・鏡, 15 つやのある物（漆・陶器・ガラス・画面）,
  //  16 灯り（部屋の明かりで光る笠・電球）, 17 火, 18 水, 19 葉, 20 フェルト, 21 絵
  FURN.GLSL = `
    void furnLook(int pat, vec3 q, vec3 NL, float fk, float sd, inout vec3 base, inout float gloss, inout float metal, inout float shin, inout float sheen) {
      vec2 sp = abs(NL.y) > 0.6 ? q.xz : vec2(q.x + q.z, q.y);
      if (pat == 10) {
        float w = sin(sp.x * 520.0) * sin(sp.y * 520.0);
        base *= (0.93 + 0.05 * w * fk) * (0.95 + 0.08 * vnoise(sp * 30.0 + sd) * fk);
        sheen = 0.55; shin = 6.0; gloss = 0.0;
      } else if (pat == 11) {
        float g = vnoise(sp * 140.0) * 0.6 + vnoise(sp * 45.0 + sd) * 0.4;
        base *= 0.86 + 0.2 * g * fk;
        gloss = 0.22; shin = 34.0; sheen = 0.15;
      } else if (pat == 12) {
        vec3 a = abs(NL);
        float along = a.y > 0.6 ? (q.x + q.z * 0.15) : q.y * 0.2 + (q.x + q.z);
        float across = a.y > 0.6 ? q.z - q.x * 0.15 : (a.x > a.z ? q.z : q.x) + q.y * 0.3;
        float ring = sin(across * 70.0 + vnoise(vec2(along * 1.5, across * 8.0) + sd) * 7.0);
        base *= (0.84 + 0.12 * ring * fk) * (0.92 + 0.12 * vnoise(vec2(along * 0.8, across * 30.0) + sd));
        gloss = 0.28; shin = 60.0;
      } else if (pat == 13) {
        base *= 0.95 + 0.06 * vnoise(sp * 60.0) * fk;
        metal = 1.0; gloss = 0.75; shin = 90.0;
      } else if (pat == 14) {
        metal = 1.0; gloss = 1.0; shin = 400.0;
      } else if (pat == 15) {
        gloss = 0.75; shin = 240.0;
      } else if (pat == 19) {
        base *= 0.8 + 0.35 * vnoise(sp * 25.0 + sd) - 0.15 * (1.0 - smoothstep(0.0, 0.004, abs(fract(sp.x * 6.0) - 0.5) - 0.0)) * fk;
        gloss = 0.12; shin = 30.0;
      } else if (pat == 20) {
        base *= 0.94 + 0.08 * vnoise(sp * 200.0) * fk;
        sheen = 0.3;
      } else if (pat == 21) {
        // 絵: 色の帯と、にじむ形（抽象画）
        vec2 u = sp * 1.6 + sd;
        vec3 c1 = 0.5 + 0.45 * cos(6.2831 * (vnoise(u * 0.7) + vec3(0.0, 0.33, 0.67)));
        vec3 c2 = 0.5 + 0.45 * cos(6.2831 * (vnoise(u * 1.3 + 4.0) * 0.6 + vec3(0.1, 0.45, 0.8)));
        base = mix(c1, c2, smoothstep(0.35, 0.65, vnoise(u * 2.2 + 9.0))) * (0.9 + 0.1 * vnoise(sp * 90.0) * fk);
        gloss = 0.08; shin = 20.0;
      }
    }
    // つや・映り込み・布の毛足の光。light: その点の光, up: 上の向き, lampC: 部屋の明かりの色と強さ
    vec3 furnSpec(vec3 col, vec3 base, vec3 N, vec3 Vv, vec3 up, vec3 light, vec3 lampC, vec3 sunD, vec3 sunC, float gloss, float metal, float shin, float sheen) {
      float nv = max(dot(N, Vv), 0.0);
      float F = mix(0.04, 1.0, pow(1.0 - nv, 5.0));
      vec3 R = reflect(-Vv, N);
      float ry = dot(R, up);
      vec3 env = mix(light * vec3(0.30, 0.26, 0.22), light * 0.75 + lampC * 0.35, smoothstep(-0.3, 0.5, ry));
      vec3 hl = lampC * pow(max(dot(N, normalize(up + Vv)), 0.0), shin) * (shin + 8.0) / 60.0
              + sunC * pow(max(dot(N, normalize(sunD + Vv)), 0.0), shin) * (shin + 8.0) / 90.0 * max(dot(N, sunD), 0.0);
      vec3 spec = (env * gloss + hl * min(1.0, gloss * 2.0 + 0.15)) * mix(vec3(F), base, metal);
      vec3 c = col * (1.0 - metal * 0.85) + spec;
      c += base * light * sheen * pow(1.0 - nv, 2.5);
      return c;
    }`;
})();
