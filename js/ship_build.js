// 宇宙船アクアリス号の形と見た目（動かす仕組みは js/starship.js）
//  - 船の座標: x = 横, y = 上, z = 前（船首が +z、船尾が -z）。原点は海面の高さ
//  - 本体は2階建て。1階: ロビー・ラウンジ・バー・寝室・浴室・採掘艇の格納庫、2階: 展望ラウンジとブリッジ（操縦席・星図）
//  - 本体の後ろに、楕円形のガラスの球が付いている（球の前の先が本体の後ろの面に少し触れるだけで、ほとんどかぶらない）
//    中は海とビーチで、底も壁も天井もガラス。ビーチから遠浅の海（サンゴ礁）が続き、その先で深くなる
//    船尾側の深い所は底がガラスで、宇宙が見える。昼はガラスがうっすら空色に光って明るく、夜は透けて星が見える
//  - ビーチの奥（本体の後ろの面）の自動ドアから、歩いて本体の1階へ入れる
//  - 外から見る面と中から見る面は別に作る（どちらも片面だけ描く）。ガラスは両面
(function () {
  'use strict';
  const COL = window.COL, V = COL.V, TAU = Math.PI * 2;
  const SK = COL.SHIPK = COL.SHIPK || {};
  const clamp = function (x, a, b) { return Math.min(b, Math.max(a, x)); };
  const smooth = function (a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const sq = function (x) { return x * x; };

  // ================= 寸法 =================
  // ガラスの球（楕円体）: 横の半径 SA・高さの半径 SB・前後の半径 SC、中心 (0, SYC, SZC)。海面 y = 0 で切ると直径 約155m
  //  前の先（z = SZC + SC = 44）が本体の後ろの面（z = 40）に 4m ほど入るだけ。そこに自動ドアがある
  const SA = 82.5, SB = 33.75, SC = 86.25, SYC = 11.25, SZC = -42;
  // 本体: 上から見て卵の形（後ろはほぼ平ら。前はとがる）。底 y0 から屋根 y1 まで。1階の床はビーチと同じ高さ（y = 2）
  const BY = 0;
  const BODY = { a: 64, zc: 110, bR: 70, bF: 130, nx: 2.4, nr: 8, nf: 1.7, y0: BY - 8, y1: BY + 20.8, inset: 2.2 };
  const FL1 = BY + 2, CE1 = BY + 10, FL2 = BY + 11, CE2 = BY + 19, ROOF = BY + 20.8, DOOR_TOP = BY + 6.5;
  const Z_STERN = SZC - SC, Z_BOW = BODY.zc + BODY.bF;
  const DOOR_Z = BODY.zc - BODY.bR;                               // 自動ドアのある後ろの面（z = 40）
  Object.assign(SK, { BY: BY, SA: SA, SB: SB, SC: SC, SYC: SYC, SZC: SZC, BODY: BODY, FL1: FL1, CE1: CE1, FL2: FL2, CE2: CE2, ROOF: ROOF,
                      DOOR_TOP: DOOR_TOP, DOOR_Z: DOOR_Z, Z_STERN: Z_STERN, Z_BOW: Z_BOW });

  // ガラスの球の下半分・上半分の高さ（x, z の所で）
  function shellLow(x, z) { const r2 = sq(x / SA) + sq((z - SZC) / SC); return r2 >= 1 ? SYC : SYC - SB * Math.sqrt(1 - r2); }
  function shellHigh(x, z) { const r2 = sq(x / SA) + sq((z - SZC) / SC); return r2 >= 1 ? SYC : SYC + SB * Math.sqrt(1 - r2); }
  // 砂の高さ: ドアの前のビーチ（y = 2）から、ゆるやかに水に入り、ひざ〜3m ほどの遠浅の海（サンゴ礁）が続く
  //  z = -20 から先で深く落ち込み、船尾側はガラスの底より下（= ガラスが見える）
  const sandY = function (z) { return 2 - 2.3 * smooth(36, 22, z) - 3.2 * smooth(22, -20, z) - 22 * smooth(-20, -50, z); };
  // 球の中の床（砂か、ガラスの殻の高い方）
  function floorY(x, z) { return Math.max(shellLow(x, z), sandY(z)); }
  // 床がガラスかどうか（1 = ガラス）
  const glassK = function (x, z) { return smooth(-0.3, 0.3, shellLow(x, z) - sandY(z)); };
  // 楕円体の式の値（1 未満なら中）。m: 内側へのゆとり
  function domeVal(x, y, z, m) { m = m || 0; return sq(x / (SA - m)) + sq((y - SYC) / (SB - m)) + sq((z - SZC) / (SC - m)); }
  // 本体の平面（卵形）。eggVal が 1 未満なら中。inset: 内側へのずれ
  function eggVal(x, z, inset) {
    inset = inset || 0;
    const dz = z - BODY.zc, back = dz < 0;
    return Math.pow(Math.abs(x) / (BODY.a - inset), BODY.nx) + Math.pow(Math.abs(dz) / ((back ? BODY.bR : BODY.bF) - inset), back ? BODY.nr : BODY.nf);
  }
  function eggPoint(phi, inset) {
    const c = Math.cos(phi), s = Math.sin(phi), back = s < 0;
    return [(BODY.a - inset) * Math.sign(c) * Math.pow(Math.abs(c), 2 / BODY.nx),
            BODY.zc + (back ? -(BODY.bR - inset) : (BODY.bF - inset)) * Math.pow(Math.abs(s), 2 / (back ? BODY.nr : BODY.nf))];
  }
  // 本体の後ろの面の z（x の所で）
  function bodyRearZ(x, inset) {
    inset = inset || 0;
    const t = 1 - Math.pow(Math.abs(x) / (BODY.a - inset), BODY.nx);
    return t <= 0 ? BODY.zc : BODY.zc - (BODY.bR - inset) * Math.pow(t, 1 / BODY.nr);
  }
  Object.assign(SK, { shellLow: shellLow, shellHigh: shellHigh, sandY: sandY, floorY: floorY, glassK: glassK, domeVal: domeVal,
                      eggVal: eggVal, eggPoint: eggPoint, bodyRearZ: bodyRearZ });

  // ================= 形を集める入れ物 =================
  //  頂点: 位置・法線・色・見た目の種類 sty（シェーダーで描き分ける）・追加の値 ex
  function MB() { this.p = []; this.n = []; this.c = []; this.s = []; this.e = []; }
  MB.prototype.v = function (p, n, c, s, e) {
    this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.c.push(c[0], c[1], c[2]); this.s.push(s); this.e.push(e || 0);
  };
  // 三角形。want を渡すと、その向きが表になるように並びを直す（法線は面の向き）
  MB.prototype.tri = function (a, b, c, col, sty, want) {
    let n = V.cross(V.sub(b, a), V.sub(c, a));
    if (V.len(n) < 1e-9) return;
    if (want && V.dot(n, want) < 0) { const t = b; b = c; c = t; n = V.mul(n, -1); }
    n = V.norm(n);
    this.v(a, n, col, sty); this.v(b, n, col, sty); this.v(c, n, col, sty);
  };
  MB.prototype.quad = function (a, b, c, d, col, sty, want) { this.tri(a, b, c, col, sty, want); this.tri(a, c, d, col, sty, want); };
  // 格子状の面。P[i][j] の位置、法線は格子のとなりから求め、sign で表裏を選ぶ。opt: { col(i,j,p), sty, skip(i,j), ex(i,j,p) }
  MB.prototype.grid = function (P, sign, opt) {
    const NI = P.length, NJ = P[0].length, N = [];
    for (let i = 0; i < NI; i++) {
      const row = [];
      for (let j = 0; j < NJ; j++) {
        const du = V.sub(P[Math.min(NI - 1, i + 1)][j], P[Math.max(0, i - 1)][j]);
        const dv = V.sub(P[i][Math.min(NJ - 1, j + 1)], P[i][Math.max(0, j - 1)]);
        let n = V.cross(du, dv);
        n = V.len(n) < 1e-9 ? (opt.fallback || [0, sign, 0]) : V.mul(V.norm(n), sign);
        if (opt.want && V.dot(n, opt.want) < 0) n = V.mul(n, -1);
        row.push(n);
      }
      N.push(row);
    }
    const self = this;
    const col = typeof opt.col === 'function' ? opt.col : function () { return opt.col; };
    const put = function (i, j) { const p = P[i][j]; self.v(p, N[i][j], col(i, j, p), opt.sty, opt.ex ? opt.ex(i, j, p) : 0); };
    for (let i = 0; i + 1 < NI; i++) for (let j = 0; j + 1 < NJ; j++) {
      if (opt.skip && opt.skip(i, j)) continue;
      const A = [i, j], B = [i + 1, j], C = [i + 1, j + 1], D = [i, j + 1];
      [[A, B, C], [A, C, D]].forEach(function (t) {
        const pa = P[t[0][0]][t[0][1]], pb = P[t[1][0]][t[1][1]], pc = P[t[2][0]][t[2][1]];
        const fn = V.cross(V.sub(pb, pa), V.sub(pc, pa));
        if (V.len(fn) < 1e-10) return;
        const avg = V.add(V.add(N[t[0][0]][t[0][1]], N[t[1][0]][t[1][1]]), N[t[2][0]][t[2][1]]);
        const o = V.dot(fn, avg) >= 0 ? [t[0], t[1], t[2]] : [t[0], t[2], t[1]];
        o.forEach(function (q) { put(q[0], q[1]); });
      });
    }
  };
  // three.js の形を行列 m（THREE.Matrix4）で置いて足す
  const _nm = new THREE.Matrix3(), _v3 = new THREE.Vector3();
  MB.prototype.geo = function (geo, m, col, sty, ex) {
    const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, Nn = g.attributes.normal;
    _nm.getNormalMatrix(m);
    for (let k = 0; k < P.count; k++) {
      _v3.set(P.getX(k), P.getY(k), P.getZ(k)).applyMatrix4(m);
      const p = [_v3.x, _v3.y, _v3.z];
      _v3.set(Nn.getX(k), Nn.getY(k), Nn.getZ(k)).applyMatrix3(_nm).normalize();
      this.v(p, [_v3.x, _v3.y, _v3.z], col, sty, ex);
    }
  };
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  function mat(x, y, z, rx, ry, rz, sx, sy, sz) {
    _e.set(rx || 0, ry || 0, rz || 0); _q.setFromEuler(_e);
    return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz));
  }
  const G = {};
  function unitGeos() {
    if (G.box) return;
    G.box = new THREE.BoxGeometry(1, 1, 1);
    G.cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 24, 1, false);
    G.cyl8 = new THREE.CylinderGeometry(0.5, 0.5, 1, 10, 1, false);
    G.cone = new THREE.CylinderGeometry(0, 0.5, 1, 20, 1, false);
    G.sph = new THREE.SphereGeometry(0.5, 20, 12);
    G.dome = new THREE.SphereGeometry(0.5, 24, 8, 0, TAU, 0, Math.PI / 2);
    G.torus = new THREE.TorusGeometry(0.5, 0.06, 8, 40);
    G.ring = new THREE.TorusGeometry(0.5, 0.008, 6, 64);
  }
  // よく使う置き方: 中心 (x, y, z)・大きさ (sx, sy, sz)・y 軸まわりの回転 ry
  MB.prototype.box = function (x, y, z, sx, sy, sz, col, sty, ry) { this.geo(G.box, mat(x, y, z, 0, ry || 0, 0, sx, sy, sz), col, sty); };
  MB.prototype.cyl = function (x, y, z, d, h, col, sty, rx, rz, lo) { this.geo(lo ? G.cyl8 : G.cyl, mat(x, y, z, rx || 0, 0, rz || 0, d, h, d), col, sty); };
  MB.prototype.sph = function (x, y, z, sx, sy, sz, col, sty) { this.geo(G.sph, mat(x, y, z, 0, 0, 0, sx, sy, sz), col, sty); };
  MB.prototype.build = function (withEx) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('sty', new THREE.Float32BufferAttribute(this.s, 1));
    if (withEx) g.setAttribute('ex', new THREE.Float32BufferAttribute(this.e, 1));
    g.computeBoundingSphere();
    return g;
  };
  SK.MB = MB; SK.mat = mat; SK.unitGeos = unitGeos; SK.G = G;

  // ================= シェーダー =================
  //  船の中の物は船の座標のまま描く（ワールドへは modelMatrix = 船の位置と向き）。光の向きやカメラの位置も船の座標で渡す
  SK.near = [];                     // 船のすぐ近くでだけ描く物（サンゴ・ヤシ・植木）
  const SU = SK.U = {
    camL: { value: new THREE.Vector3() },                     // カメラの位置（船の座標）
    envSunL: { value: new THREE.Vector3(0, 0, 1) },           // 船の外の恒星の向き（船の座標）
    envSunC: { value: new THREE.Color(1, 1, 1) },
    envAmbC: { value: new THREE.Color(0.2, 0.22, 0.26) },
    skySunL: { value: new THREE.Vector3(0, 1, 0) },           // 1階の空の照明の太陽の向き
    skySunC: { value: new THREE.Color(1, 1, 1) },
    skyAmbC: { value: new THREE.Color(0.5, 0.55, 0.65) },
    wfogC: { value: new THREE.Color(0.05, 0.32, 0.42) },      // 海の中の色
    time: { value: 0 },
    wmode: { value: 0 },                                      // 0: 1階の外, 1: 1階の水の上, 2: 水の中
    dayK: { value: 1 },                                       // 1階の昼の度合い
    fx: { value: 1 },
    engineK: { value: 0.3 },
    leafMap: { value: null },
    inDomeK: { value: 0 },                                    // カメラがガラスの球の中か
  };
  const COMMON = `
    uniform vec3 camL, envSunL, envSunC, envAmbC, skySunL, skySunC, skyAmbC, wfogC;
    uniform float time, wmode, dayK;
    float sh21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float svn(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(sh21(i), sh21(i + vec2(1.0, 0.0)), f.x), mix(sh21(i + vec2(0.0, 1.0)), sh21(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    float sh31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    // 水を通して見たときの色。カメラが水の中なら距離で、水の上から水中の物を見るなら水の中を通る長さで、青く霞ませる
    vec3 waterTint(vec3 col, vec3 p) {
      if (wmode < 0.5) return col;
      vec3 d = p - camL;
      float dist = length(d) + 1e-3;
      if (wmode > 1.5) {
        float k = 1.0 - exp(-dist * 0.018);
        return mix(col * exp(-dist * vec3(0.055, 0.016, 0.010)), wfogC, k);
      }
      if (p.y < 0.0) {
        float path = min(dist, -p.y / max(0.05, -d.y / dist));
        float k = 1.0 - exp(-path * 0.045);
        return mix(col * exp(-path * vec3(0.10, 0.035, 0.022)), wfogC, k);
      }
      return col;
    }`;
  // 1階の空（向き d に見える色）
  const SKY = `
    vec3 skyCol(vec3 d) {
      float e = d.y, ee = max(e, 0.0);
      float sunH = skySunL.y;
      float dusk = (1.0 - smoothstep(0.0, 0.42, abs(sunH))) * step(-0.25, sunH);
      vec3 zen = mix(vec3(0.004, 0.008, 0.026), vec3(0.13, 0.34, 0.82), dayK);
      vec3 hor = mix(vec3(0.02, 0.035, 0.07), vec3(0.60, 0.78, 0.97), dayK);
      vec2 hs = normalize(vec2(skySunL.x, skySunL.z) + vec2(1e-4)), hd = normalize(vec2(d.x, d.z) + vec2(1e-4));
      float toward = 0.5 + 0.5 * dot(hs, hd);
      hor = mix(hor, vec3(1.0, 0.52, 0.26) * (0.35 + 0.8 * toward), dusk * toward * 0.85);
      zen = mix(zen, vec3(0.22, 0.20, 0.42), dusk * 0.4);
      vec3 c = mix(hor, zen, pow(smoothstep(0.0, 0.7, ee), 0.6));
      vec2 cq = d.xz / (ee + 0.12) * 0.9 + vec2(time * 0.012, time * 0.004);
      float cl = smoothstep(0.52, 0.80, svn(cq * 1.3) * 0.6 + svn(cq * 3.7) * 0.4) * smoothstep(0.03, 0.30, ee);
      vec3 cloudC = mix(vec3(0.05, 0.06, 0.10), vec3(1.0), dayK);
      cloudC = mix(cloudC, vec3(1.0, 0.62, 0.42), dusk * 0.7);
      c = mix(c, cloudC, cl * 0.75);
      float s = max(dot(d, skySunL), 0.0);
      c += skySunC * (smoothstep(0.9993, 0.9996, s) * 12.0 + pow(s, 200.0) * 1.2 + pow(s, 12.0) * 0.18) * (1.0 - cl * 0.7);
      vec3 sp = d * 220.0, ip = floor(sp), fp = fract(sp) - 0.5;
      float h = sh31(ip);
      float st = step(0.985, h) * (1.0 - smoothstep(0.06, 0.28, length(fp)));
      c += st * (0.6 + 0.8 * fract(h * 91.0)) * (1.0 - dayK) * smoothstep(0.0, 0.15, ee) * (1.0 - cl);
      vec3 md = normalize(vec3(-0.5, 0.55, -0.3));
      float m = max(dot(d, md), 0.0);
      c += (vec3(0.85, 0.88, 0.95) * smoothstep(0.99955, 0.9997, m) * 1.2 + vec3(0.2, 0.22, 0.3) * pow(m, 60.0) * 0.4) * (1.0 - dayK);
      if (e < 0.0) {
        vec3 sea = mix(vec3(0.006, 0.02, 0.04), vec3(0.06, 0.32, 0.46), dayK);
        sea = mix(sea, vec3(0.5, 0.3, 0.2), dusk * toward * 0.3);
        c = mix(hor * 0.95, sea, smoothstep(0.0, 0.05, -e));
      }
      return c;
    }`;
  SK.GLSL = { COMMON: COMMON, SKY: SKY };

  const VS = `
    attribute float sty;
    varying vec3 vL, vN, vC;
    varying float vS;
    void main() {
      vec4 lp = vec4(position, 1.0);
      vec3 n = normal;
      #ifdef USE_INSTANCING
        lp = instanceMatrix * lp; n = mat3(instanceMatrix) * n;
      #endif
      vL = lp.xyz; vN = n; vS = sty;
      vC = vec3(1.0);
      #ifdef USE_COLOR
        vC = color;
      #endif
      gl_Position = projectionMatrix * modelViewMatrix * lp;
    }`;
  // 見た目の種類 sty: 0 室内のつや消し, 1 室内の白いパネル, 2 光る物, 3 船体の外板, 4 1階（空の光）の物, 5 2・3階の床, 6 外の黒い縁, 8 画面
  const FS = COMMON + `
    varying vec3 vL, vN, vC;
    varying float vS;
    float gridLine(vec2 p, float per, float w) {
      vec2 g = abs(fract(p / per - 0.5) - 0.5) * per;
      vec2 fw = fwidth(p) + 1e-4;
      vec2 a = (1.0 - smoothstep(vec2(w) - fw, vec2(w) + fw, g)) * clamp(w * 2.0 / fw, 0.0, 1.0);
      return max(a.x, a.y);
    }
    void main() {
      vec3 N = normalize(vN), Vd = normalize(camL - vL);
      int s = int(vS + 0.5);
      vec3 col = vC, c;
      if (s == 2) {
        c = col * 1.5;
      } else if (s == 8) {
        float scan = 0.82 + 0.18 * sin(vL.y * 90.0 + time * 4.0);
        float blk = step(0.45, svn(vL.xz * 3.0 + vec2(floor(time * 2.0), 0.0)));
        c = col * (0.6 + 0.6 * blk) * scan;
      } else if (s == 3 || s == 6) {
        vec2 q = abs(N.y) > 0.7 ? vL.xz : vec2(vL.x + vL.z, vL.y);
        float pl = gridLine(q, 6.0, 0.05);
        col *= 1.0 - 0.18 * pl;
        // ガラスの球の中にある面（本体の後ろの面など）は、球の中の昼・夜の照明で照らす
        vec3 dq = (vL - vec3(0.0, ${SYC.toFixed(1)}, ${SZC.toFixed(1)})) / vec3(${SA.toFixed(1)}, ${SB.toFixed(1)}, ${SC.toFixed(1)});
        bool inDome = dot(dq, dq) < 1.0;
        vec3 sunL = inDome ? skySunL : envSunL, sunC = inDome ? skySunC : envSunC, ambC = inDome ? skyAmbC : envAmbC;
        float ndl = max(dot(N, sunL), 0.0);
        vec3 H = normalize(sunL + Vd);
        c = col * (ambC * (0.62 + 0.38 * N.y) + sunC * ndl) + sunC * pow(max(dot(N, H), 0.0), 70.0) * (s == 3 ? 0.55 : 0.2);
        c += ambC * pow(1.0 - max(dot(N, Vd), 0.0), 4.0) * 0.4;
        // 船体の灯り（帯）
        float band = (1.0 - smoothstep(0.12, 0.2, abs(vL.y - 29.4))) * step(abs(N.y), 0.6);
        c += vec3(0.30, 0.85, 1.0) * band * 1.3;
      } else if (s == 4) {
        float ndl = max(dot(N, skySunL), 0.0);
        c = col * (skyAmbC * (0.72 + 0.28 * N.y) + skySunC * ndl);
        c += skySunC * pow(max(dot(N, normalize(skySunL + Vd)), 0.0), 40.0) * 0.15;
      } else {
        vec3 amb = vec3(0.60, 0.64, 0.70);
        float key = max(dot(N, normalize(vec3(0.25, 1.0, 0.15))), 0.0);
        c = col * (amb * (0.62 + 0.38 * (0.5 + 0.5 * N.y)) + vec3(0.32, 0.30, 0.27) * key);
        float fres = pow(1.0 - max(dot(N, Vd), 0.0), 4.0);
        if (s == 1) c += vec3(0.55, 0.65, 0.78) * fres * 0.22;
        if (s == 5) {
          float g = gridLine(vL.xz, 4.0, 0.03);
          c += vec3(0.75, 0.85, 1.0) * fres * 0.35;
          c = mix(c, vec3(0.25, 0.85, 1.0) * 1.1, g * 0.45);
        }
      }
      c = waterTint(c, vL);
      gl_FragColor = vec4(c, 1.0);
    }`;
  // 1階の天井と壁: 空を映す照明
  // 本体の中か（ガラスの球の、本体にめり込んだ所は描かない）
  const BODYGL = `
    bool inBody(vec3 p) {
      if (p.y < ${BODY.y0.toFixed(2)} || p.y > ${BODY.y1.toFixed(2)} || abs(p.x) >= ${BODY.a.toFixed(2)}) return false;
      float t = max(0.0, 1.0 - pow(abs(p.x) / ${BODY.a.toFixed(2)}, ${BODY.nx.toFixed(3)}));
      return p.z > ${BODY.zc.toFixed(2)} - ${BODY.bR.toFixed(2)} * pow(t, ${(1 / BODY.nr).toFixed(5)});
    }`;
  // ガラスの球を中から見たときの、昼の空色の膜と人工の太陽。枠: 経線と緯線
  const DOMEGL = `
    uniform float inDomeK;
    vec4 domeGlass(vec3 p, vec3 N) {
      vec3 d = normalize(p - camL);
      float fres = pow(1.0 - abs(dot(N, d)), 3.0);
      vec2 q = vec2(atan(p.x, p.z - ${SZC.toFixed(1)}) * 20.0 / 3.14159265, p.y / 5.0);
      vec2 e = min(fract(q), 1.0 - fract(q)), fw = fwidth(q) + 1e-4;
      vec2 ln = (1.0 - smoothstep(vec2(0.006), vec2(0.006) + fw * 1.5, e)) * clamp(0.02 / fw, 0.0, 1.0);
      float fr = max(ln.x, ln.y) * 0.85;
      vec3 c; float a;
      if (inDomeK > 0.5) {
        c = skyCol(d);
        a = 0.05 + dayK * 0.30 + fres * 0.2;
        float s = max(dot(d, skySunL), 0.0);
        a = max(a, min(1.0, smoothstep(0.9993, 0.9996, s) + pow(s, 300.0) * 0.5) * step(0.0, skySunL.y));
        c += skySunC * smoothstep(0.9993, 0.9996, s) * 4.0;
      } else {
        c = mix(vec3(0.04, 0.08, 0.12), envAmbC * 1.4 + envSunC * 0.25, fres);
        a = 0.10 + 0.45 * fres;
      }
      vec3 metal = vec3(0.75, 0.78, 0.82) * (inDomeK > 0.5 ? (skyAmbC + skySunC * 0.4) : (envAmbC * 1.5 + envSunC * 0.5));
      return vec4(mix(c, metal, fr), max(a, fr));
    }`;
  // 球の中の床（砂とガラス）
  const BED_VS = `
    attribute float ex;
    varying vec3 vL, vN;
    varying float vG;
    void main() { vL = position; vN = normal; vG = ex; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const BED_FS = COMMON + SKY + BODYGL + DOMEGL + COL.GL.CAUSTIC + `
    varying vec3 vL, vN;
    varying float vG;
    void main() {
      if (inBody(vL)) discard;
      #ifdef GLASS
        if (vG < 0.5) discard;
        if (vL.y > 0.05) { gl_FragColor = domeGlass(vL, normalize(vN)); return; }   // 水より上の殻は、天井と同じガラス
        vec3 d = vL - camL;
        float dist = length(d) + 1e-3;
        float path = wmode > 1.5 ? dist : min(dist, -vL.y / max(0.05, -d.y / dist));
        float a = clamp(1.0 - exp(-path * 0.016), 0.12, 0.85);
        vec2 g = abs(fract(vL.xz / 7.5 - 0.5) - 0.5) * 7.5;
        float fw = max(fwidth(vL.x), fwidth(vL.z)) + 1e-4;
        float fr = (1.0 - smoothstep(0.12, 0.12 + fw * 1.5, min(g.x, g.y))) * clamp(0.5 / fw, 0.0, 1.0);
        vec3 metal = waterTint(vec3(0.50, 0.55, 0.60) * (skyAmbC * 0.9 + skySunC * 0.3), vL);
        gl_FragColor = vec4(mix(wfogC * 0.9, metal, fr), max(a, fr));
      #else
        if (vG > 0.5) discard;
        vec3 N = normalize(vN);
        float y = vL.y;
        float n1 = svn(vL.xz * 0.35), n2 = svn(vL.xz * 2.1);
        vec3 sand = mix(vec3(0.95, 0.88, 0.72), vec3(0.85, 0.78, 0.63), n1) * (0.92 + 0.12 * n2);
        float rip = sin(vL.x * 1.7 + sin(vL.z * 0.45) * 2.0 + n1 * 3.0);
        sand *= 1.0 + 0.05 * rip * (1.0 - smoothstep(-0.6, -0.2, y));
        float wet = 1.0 - smoothstep(0.0, 0.5, y);
        sand = mix(sand, sand * vec3(0.72, 0.70, 0.66), wet * 0.7);
        sand = mix(sand, vec3(0.50, 0.56, 0.52), (1.0 - smoothstep(-22.0, -6.0, y)) * 0.6);
        sand = mix(sand, vec3(0.55, 0.58, 0.62), smoothstep(0.28, 0.45, vG));         // ガラスとの境の金属の縁
        vec3 light = skyAmbC * (0.62 + 0.25 * N.y) + skySunC * max(dot(N, skySunL), 0.0) * 0.8;
        if (y < 0.0) {
          float ck = smoothstep(0.0, 1.0, -y) * exp(y / 18.0);
          light += skySunC * caustic(vL.xz / 9.0, time * 0.7) * ck * 0.9;
        }
        gl_FragColor = vec4(waterTint(sand * light, vL), 1.0);
      #endif
    }`;
  // ガラスの球の天井（上半分。中からも外からも見える）
  const DOME_FS = COMMON + SKY + BODYGL + DOMEGL + `
    varying vec3 vL, vN;
    varying float vG;
    void main() {
      if (inBody(vL)) discard;
      gl_FragColor = domeGlass(vL, normalize(vN));
    }`;
  // 外から見たガラスの球の下半分
  const GLASSOUT_FS = COMMON + BODYGL + `
    varying vec3 vL, vN;
    varying float vG;
    void main() {
      if (inBody(vL)) discard;
      vec3 N = normalize(vN), Vd = normalize(camL - vL);
      float fres = pow(1.0 - abs(dot(N, Vd)), 3.0);
      vec3 c = mix(vec3(0.02, 0.10, 0.15), envAmbC * 1.2 + envSunC * 0.2, fres);
      gl_FragColor = vec4(c, 0.25 + 0.45 * fres);
    }`;
  // 海面（上からも下からも見える）
  const WATER_VS = `
    varying vec3 vL;
    void main() { vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const WATER_FS = COMMON + SKY + BODYGL + `
    varying vec3 vL;
    void main() {
      if (inBody(vL)) discard;
      vec3 d = normalize(vL - camL);
      vec2 p = vL.xz; float t = time;
      float gx = 0.06 * cos(p.x * 0.35 + t * 1.1) + 0.04 * cos((p.x + p.y) * 0.61 - t * 1.6) + 0.02 * cos(p.x * 1.7 - p.y * 0.9 + t * 2.3);
      float gz = 0.06 * cos(p.y * 0.29 - t * 0.9) + 0.04 * cos((p.x + p.y) * 0.61 - t * 1.6) + 0.02 * cos(p.y * 1.9 + p.x * 0.7 - t * 2.0);
      vec3 n = normalize(vec3(-gx, 1.0, -gz));
      vec3 c; float a;
      if (camL.y > 0.0) {
        float cosv = max(dot(-d, n), 0.0);
        float fres = 0.02 + 0.98 * pow(1.0 - cosv, 5.0);
        vec3 r = reflect(d, n); r.y = abs(r.y);
        c = mix(wfogC * 0.55, skyCol(r), fres) + skySunC * pow(max(dot(r, skySunL), 0.0), 400.0) * 3.0;
        a = mix(0.22, 1.0, fres);
      } else {
        float win = smoothstep(0.62, 0.72, d.y + 0.05 * gx);
        vec3 sky = skyCol(normalize(vec3(d.x * 0.6, max(d.y, 0.3), d.z * 0.6))) * 1.1;
        c = waterTint(mix(wfogC * 0.8, sky, win), vL);
        a = mix(0.9, 0.55, win);
      }
      gl_FragColor = vec4(c, a);
    }`;
  const WIN_FS = COMMON + `
    varying vec3 vL, vN, vC;
    varying float vS;
    void main() {
      vec3 N = normalize(vN), Vd = normalize(camL - vL);
      float fres = pow(1.0 - abs(dot(N, Vd)), 3.0);
      vec3 c = mix(vec3(0.10, 0.16, 0.22), vec3(0.60, 0.75, 0.90), fres);
      gl_FragColor = vec4(c, 0.08 + 0.42 * fres);
    }`;
  // ホログラム（重ねて光らせる）
  const HOLO_FS = COMMON + `
    varying vec3 vL, vN, vC;
    varying float vS;
    void main() {
      vec3 N = normalize(vN), Vd = normalize(camL - vL);
      float fres = 1.0 - abs(dot(N, Vd));
      float scan = 0.65 + 0.35 * sin(vL.y * 26.0 - time * 3.0);
      gl_FragColor = vec4(vC * (0.25 + 0.9 * fres * fres) * scan, 1.0);
    }`;
  // エンジンの噴射口（進む速さで明るさが変わる）
  const ENG_FS = COMMON + `
    uniform float engineK;
    varying vec3 vL, vN, vC;
    varying float vS;
    void main() { gl_FragColor = vec4(vC * (0.4 + 2.2 * engineK) * (0.9 + 0.1 * sin(time * 40.0 + vL.x)), 1.0); }`;
  // 1階の植物とサンゴ（city.js の木とサンゴの形を使う。光は 1階の空 か 室内）
  const FLORA_VS = `
    uniform float time;
    varying vec3 vL, vN, vCol;
    varying vec2 vUv;
    void main() {
      vec4 lp = instanceMatrix * vec4(position, 1.0);
      if (uv.x < 0.0 && uv.y < -2.5) {
        float w = -uv.y - 3.0, ph = time * 1.3 + lp.x * 0.31 + lp.z * 0.43;
        lp.xyz += (vec3(1.0, 0.0, 0.0) * sin(ph) + vec3(0.0, 0.0, 1.0) * sin(ph * 0.73 + 1.3) * 0.7) * 0.13 * w * length(instanceMatrix[1].xyz);
      }
      vL = lp.xyz;
      vN = normalize(mat3(instanceMatrix) * normal);
      vCol = color;
      #ifdef USE_INSTANCING_COLOR
        vCol *= instanceColor;
      #endif
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * lp;
    }`;
  const FLORA_FS = COMMON + COL.GL.CAUSTIC + `
    uniform sampler2D leafMap;
    uniform float lmode;
    varying vec3 vL, vN, vCol;
    varying vec2 vUv;
    float tn3(vec3 p) {
      vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(sh31(i), sh31(i + vec3(1, 0, 0)), f.x), mix(sh31(i + vec3(0, 1, 0)), sh31(i + vec3(1, 1, 0)), f.x), f.y),
                 mix(mix(sh31(i + vec3(0, 0, 1)), sh31(i + vec3(1, 0, 1)), f.x), mix(sh31(i + vec3(0, 1, 1)), sh31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
    }
    void main() {
      vec3 N = normalize(vN), col = vCol;
      float leaf = 0.0;
      if (vUv.x >= 0.0) {
        vec4 t = texture2D(leafMap, vUv);
        vec2 g = vUv * 1024.0, dx = dFdx(g), dy = dFdy(g);
        float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy))));
        if (t.a * (1.0 + 0.4 * lod) < 0.5) discard;
        col *= t.rgb * 1.15;
        leaf = 1.0;
      } else {
        if (!gl_FrontFacing) N = -N;
        vec3 q = vL;
        float k = clamp(1.0 - length(fwidth(vL)) * 1.5, 0.0, 1.0);
        if (vUv.y < -1.5) col *= mix(1.0, 0.78 + 0.44 * tn3(q * 4.0), k);
        else if (vUv.y < -1.1) {
          float k2 = clamp(1.0 - length(fwidth(vL)) * 9.0, 0.0, 1.0);
          col *= mix(1.0, 0.86 + 0.28 * tn3(q * 3.0), k);
          if (vUv.y < -1.3) {
            float mz = min(abs(tn3(q * 10.0) - 0.5), abs(tn3(q * 17.0 + 7.0) - 0.5) + 0.01);
            col *= mix(1.0, 0.55 + 0.60 * smoothstep(0.0, 0.07, mz), k);
          } else col *= mix(1.0, 0.93 + 0.16 * smoothstep(0.45, 0.65, tn3(q * 70.0)), k2);
        }
        else col *= mix(1.0, 0.55 + 0.9 * (tn3(q * 2.2) * 0.6 + tn3(q * 6.5) * 0.4), k);
      }
      vec3 Ld = lmode > 0.5 ? normalize(vec3(0.3, 1.0, 0.2)) : skySunL;
      vec3 amb = lmode > 0.5 ? vec3(0.62, 0.66, 0.72) : skyAmbC;
      vec3 sc = lmode > 0.5 ? vec3(0.30, 0.28, 0.25) : skySunC;
      float ndl = dot(N, Ld);
      vec3 light = amb * (0.70 + 0.30 * N.y) + sc * mix(max(ndl, 0.0), 0.25 + 0.75 * max(ndl * 0.7 + 0.3, 0.0), leaf);
      light += leaf * sc * pow(max(dot(normalize(vL - camL), Ld), 0.0), 3.0) * 0.6 * vec3(1.0, 1.1, 0.7);
      if (vL.y < -0.1 && lmode < 0.5) {
        float dpt = -vL.y;
        float ck = smoothstep(0.1, 1.0, dpt) * exp(-dpt / 16.0) * clamp(1.0 - length(fwidth(vL)) * 2.0, 0.0, 1.0);
        light += sc * caustic(vL.xz / 9.0, time * 0.7) * ck * 0.7;
      }
      gl_FragColor = vec4(waterTint(col * light, vL), 1.0);
    }`;
  // 光るレアクラゲ（重ねて光らせる。かさは脈打ち、触手は揺れる）
  const JELLY_VS = `
    attribute vec2 jinfo;
    attribute float iph;
    uniform float time;
    varying vec3 vL, vN, vTint;
    varying vec2 vJ;
    varying float vPh;
    void main() {
      vec3 p = position;
      float ph = time * 1.6 + iph * 6.2831853, pulse = sin(ph);
      if (jinfo.x < 0.5) {
        p.xz *= 1.0 + 0.16 * pulse * jinfo.y;
        p.y *= 1.0 - 0.10 * pulse;
      } else {
        float t = jinfo.y;
        p.x += sin(t * 5.0 - time * 2.0 + iph * 10.0) * 0.25 * t;
        p.z += cos(t * 4.3 - time * 1.7 + iph * 7.0) * 0.25 * t;
        p.xz *= 1.0 + 0.10 * pulse * (1.0 - t);
      }
      vec4 lp = instanceMatrix * vec4(p, 1.0);
      vL = lp.xyz; vN = normalize(mat3(instanceMatrix) * normal); vJ = jinfo; vPh = ph;
      vTint = vec3(1.0);
      #ifdef USE_INSTANCING_COLOR
        vTint = instanceColor;
      #endif
      gl_Position = projectionMatrix * modelViewMatrix * lp;
    }`;
  const JELLY_FS = COMMON + `
    varying vec3 vL, vN, vTint;
    varying vec2 vJ;
    varying float vPh;
    void main() {
      vec3 Vd = normalize(camL - vL), N = normalize(vN);
      float fr = 1.0 - abs(dot(N, Vd));
      float glow = 0.65 + 0.35 * sin(vPh + 1.0);
      float a = vJ.x < 0.5 ? (0.10 + 0.55 * fr * fr + 0.6 * smoothstep(0.75, 1.0, vJ.y)) * glow : 0.38 * (1.0 - vJ.y) * glow;
      float dist = length(vL - camL);
      vec3 c = vTint * a * (0.6 + 1.3 * (1.0 - dayK)) * exp(-dist * 0.010);
      gl_FragColor = vec4(c, 1.0);
    }`;

  function shipMaterial(vs, fs, opts) {
    const u = {};
    for (const k in SU) u[k] = SU[k];
    if (opts && opts.uniforms) for (const k in opts.uniforms) u[k] = opts.uniforms[k];
    const o = Object.assign({ uniforms: u, vertexShader: vs, fragmentShader: fs, fog: false, extensions: { derivatives: true } }, opts || {});
    delete o.uniforms; o.uniforms = u;
    return new THREE.ShaderMaterial(o);
  }
  SK.material = shipMaterial;
  SK.VS = VS; SK.FS = FS; SK.HOLO_FS = HOLO_FS;

  // ================= 船体 =================
  const WHITE = [0.86, 0.88, 0.91], PEARL = [0.80, 0.84, 0.90], NAVY = [0.10, 0.16, 0.30], DARK = [0.12, 0.13, 0.16];
  const hullCol = function (y) { return (y > BY + 9.2 && y < BY + 11.8) ? NAVY : y < BY - 2 ? [0.68, 0.72, 0.78] : WHITE; };

  // ---- ガラスの球: 中の床（砂・ガラス）、外から見た下半分、天井（上半分）----
  //  (u, w) の格子: x = u·SA·√(1−w²), z = SZC + w·SC。u = ±1 が赤道（y = SYC）
  function buildDome() {
    const NU = 110, NW = 130, Pin = [], Pout = [], Pup = [];
    for (let i = 0; i <= NU; i++) {
      const a = [], b = [], c = [];
      for (let j = 0; j <= NW; j++) {
        const u = -1 + 2 * i / NU, w = -1 + 2 * j / NW, k = Math.sqrt(Math.max(0, 1 - w * w));
        const x = u * SA * k, z = SZC + w * SC;
        a.push([x, floorY(x, z), z]);
        const r = Math.sqrt(Math.max(0, 1 - (u * u * k * k + w * w)));
        b.push([u * (SA + 0.6) * k, SYC - (SB + 0.6) * r, SZC + w * (SC + 0.6)]);
        c.push([x, SYC + SB * r, z]);
      }
      Pin.push(a); Pout.push(b); Pup.push(c);
    }
    const bed = new MB(), out = new MB(), up = new MB();
    bed.grid(Pin, 1, { col: [1, 1, 1], sty: 0, ex: function (i, j, p) { return glassK(p[0], p[2]); }, fallback: [0, 1, 0], want: [0, 1, 0] });
    out.grid(Pout, 1, { col: [1, 1, 1], sty: 0, ex: function () { return 1; }, fallback: [0, -1, 0], want: [0, -1, 0] });
    up.grid(Pup, 1, { col: [1, 1, 1], sty: 0, ex: function () { return 1; }, fallback: [0, 1, 0], want: [0, 1, 0] });
    return { bed: bed, out: out, up: up };
  }

  // ---- 本体: 外の面（窓・自動ドアの穴あき）、内の壁、1階と2階の床と天井、屋根と底 ----
  function buildBody(out, inn, glass) {
    const N = 400, pts = [], nrm = [];
    for (let i = 0; i < N; i++) pts.push(eggPoint(i / N * TAU, 0));
    for (let i = 0; i < N; i++) {
      const a = pts[(i + N - 1) % N], b = pts[(i + 1) % N], t = [b[0] - a[0], b[1] - a[1]];
      let n = [t[1], -t[0]];
      const l = Math.hypot(n[0], n[1]) || 1; n = [n[0] / l, n[1] / l];
      const p = pts[i];
      if (n[0] * p[0] + n[1] * (p[1] - BODY.zc) < 0) n = [-n[0], -n[1]];
      nrm.push(n);
    }
    const at = function (i, d, y) { const p = pts[i % N], n = nrm[i % N]; return [p[0] - n[0] * d, y, p[1] - n[1] * d]; };
    const outN = function (i) { return [nrm[i % N][0], 0, nrm[i % N][1]]; };
    const mid = function (i) { const a = pts[i % N], b = pts[(i + 1) % N]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
    const isDoor = function (i) { const m = mid(i); return Math.abs(m[0]) < 3.2 && m[1] < BODY.zc; };
    const rear = function (i) { const m = mid(i); return m[1] < BODY.zc - 40 && Math.abs(m[0]) < 46; };
    const win1 = function (i) { return !rear(i) && !isDoor(i) && (i % 6) !== 0; };          // 1階の窓（ガラスの球に面した後ろは壁）
    const win2 = function (i) { return (i % 6) !== 0; };                                    // 2階の窓（後ろは球を見下ろす展望窓）
    const W1 = [BY + 3, BY + 8.5], W2 = [BY + 12, BY + 18];            // 1階・2階の窓の帯
    const prof = [[26, BODY.y0], [10, BY - 6.5], [3, BY - 3], [0.7, FL1], [0.9, W1[0]], [1.2, DOOR_TOP], [1.4, W1[1]], [1.5, CE1 + 0.5], [1.5, W2[0]],
                  [1.9, W2[1]], [1.95, CE2 + 0.2], [3.5, ROOF - 0.6], [6, ROOF]];
    const ys = [FL1, W1[0], DOOR_TOP, W1[1], CE1, FL2, W2[0], W2[1], CE2];
    const band = function (ya, yb, lo, hi) { return ya >= lo - 1e-3 && yb <= hi + 1e-3; };
    const dOut = function (y) {
      for (let k = 0; k + 1 < prof.length; k++) if (y >= prof[k][1] - 1e-6 && y <= prof[k + 1][1] + 1e-6) {
        const t = (y - prof[k][1]) / Math.max(1e-6, prof[k + 1][1] - prof[k][1]);
        return prof[k][0] + (prof[k + 1][0] - prof[k][0]) * t;
      }
      return prof[0][0];
    };
    const IN = BODY.inset, JAMB = [0.6, 0.62, 0.66];
    // 窓やドアの縁（内の壁と外の面のすき間をふさぐ）
    const sill = function (i, y, down) { inn.quad(at(i, IN, y), at(i + 1, IN, y), at(i + 1, dOut(y), y), at(i, dOut(y), y), JAMB, 1, [0, down ? -1 : 1, 0]); };
    const side = function (q, i, lo, hi) {
      const tg = V.norm(V.sub(at(q + 1, 0, 0), at(q - 1 + N, 0, 0)));
      inn.quad(at(q, IN, lo), at(q, dOut(lo), lo), at(q, dOut(hi), hi), at(q, IN, hi), JAMB, 1, q === i ? tg : V.mul(tg, -1));
    };
    for (let i = 0; i < N; i++) {
      const i1 = i + 1, w1 = win1(i), w2 = win2(i), dr = isDoor(i);
      for (let k = 0; k + 1 < prof.length; k++) {
        const ya = prof[k][1], yb = prof[k + 1][1];
        if ((w1 && band(ya, yb, W1[0], W1[1])) || (w2 && band(ya, yb, W2[0], W2[1])) || (dr && band(ya, yb, FL1, DOOR_TOP))) continue;
        const a = at(i, prof[k][0], ya), b = at(i1, prof[k][0], ya), c = at(i1, prof[k + 1][0], yb), d = at(i, prof[k + 1][0], yb);
        const flat = Math.abs(prof[k + 1][0] - prof[k][0]) > 1.2 * Math.abs(yb - ya);
        out.quad(a, b, c, d, hullCol((ya + yb) / 2), 3, flat ? [0, ya < BY ? -1 : 1, 0] : V.add(outN(i), [0, 0.2, 0]));
      }
      for (let k = 0; k + 1 < ys.length; k++) {
        if ((w1 && (k === 1 || k === 2)) || (w2 && k === 6) || (dr && (k === 0 || k === 1))) continue;
        const col = (k >= 5) ? [0.86, 0.88, 0.91] : (mid(i)[1] > 172 ? [0.52, 0.54, 0.58] : [0.86, 0.88, 0.91]);
        inn.quad(at(i, IN, ys[k]), at(i1, IN, ys[k]), at(i1, IN, ys[k + 1]), at(i, IN, ys[k + 1]), col, 1, V.mul(outN(i), -1));
      }
      [[w1, W1[0], W1[1], win1], [w2, W2[0], W2[1], win2]].forEach(function (W) {
        if (!W[0]) return;
        const gd = (IN + dOut(W[1])) / 2;
        glass.quad(at(i, gd, W[1]), at(i1, gd, W[1]), at(i1, gd, W[2]), at(i, gd, W[2]), [1, 1, 1], 0, outN(i));
        sill(i, W[1], false); sill(i, W[2], true);
        if (!W[3](i - 1 + N)) side(i, i, W[1], W[2]);
        if (!W[3](i1)) side(i1, i, W[1], W[2]);
      });
      if (dr) {
        sill(i, DOOR_TOP, true);
        if (!isDoor(i - 1 + N)) side(i, i, FL1, DOOR_TOP);
        if (!isDoor(i1)) side(i1, i, FL1, DOOR_TOP);
      }
    }
    // 床・天井・屋根・底（中心へ向かう輪を重ねる）
    const K = 12, first = prof[0], last = prof[prof.length - 1];
    const ring = function (d, y, s) { const r = []; for (let i = 0; i <= N; i++) { const p = at(i, d, y); r.push([p[0] * s, y, BODY.zc + (p[2] - BODY.zc) * s]); } return r; };
    const disk = function (d, y) { const P = []; for (let k = 0; k <= K; k++) P.push(ring(d, y, 1 - k / K * 0.999)); return P; };
    inn.grid(disk(IN, FL1), 1, { col: [0.15, 0.17, 0.21], sty: 5, want: [0, 1, 0] });
    inn.grid(disk(IN, CE1), 1, { col: [0.90, 0.91, 0.93], sty: 1, want: [0, -1, 0] });
    inn.grid(disk(IN, FL2), 1, { col: [0.15, 0.17, 0.21], sty: 5, want: [0, 1, 0] });
    inn.grid(disk(IN, CE2), 1, { col: [0.90, 0.91, 0.93], sty: 1, want: [0, -1, 0] });
    out.grid(disk(last[0], last[1]), 1, { col: WHITE, sty: 3, want: [0, 1, 0] });
    out.grid(disk(first[0], first[1]), 1, { col: [0.68, 0.72, 0.78], sty: 3, want: [0, -1, 0] });
  }
  SK.craftParts = function (mb, M, styOut) {
    unitGeos();
    const s = styOut === undefined ? 3 : styOut;
    const add = function (geo, m) { return new THREE.Matrix4().multiplyMatrices(M, m); };
    const P = function (geo, x, y, z, rx, ry, rz, sx, sy, sz, col, st) { mb.geo(geo, add(geo, mat(x, y, z, rx, ry, rz, sx, sy, sz)), col, st); };
    const W = [0.90, 0.91, 0.93], O = [0.95, 0.52, 0.12], D = [0.14, 0.15, 0.18], GL = [0.10, 0.20, 0.30];
    P(G.box, 0, 1.4, 0, 0, 0, 0, 3.6, 2.4, 10, W, s);                                  // 胴体
    P(G.cone, 0, 1.4, 6.6, Math.PI / 2, 0, 0, 3.4, 3.4, 2.2, W, s);                     // 機首
    P(G.box, 0, 2.75, 2.2, -0.12, 0, 0, 2.4, 0.9, 3.6, GL, 6);                         // 操縦席のガラス
    for (let sd = -1; sd <= 1; sd += 2) {
      P(G.box, sd * 3.3, 1.2, -1.2, 0, 0, 0, 2.2, 2.0, 7.5, O, s);                      // 積み荷の箱
      P(G.box, sd * 5.6, 1.0, -2.4, 0, sd * 0.35, 0, 4.2, 0.35, 3.4, W, s);             // 翼
      P(G.cyl, sd * 7.3, 1.0, -1.0, Math.PI / 2, 0, 0, 0.45, 4.2, 0.45, D, 6);          // 機関砲
      P(G.cyl, sd * 1.8, 1.4, -5.6, Math.PI / 2, 0, 0, 1.8, 1.6, 1.8, D, 6);            // エンジン
      P(G.cyl, sd * 1.8, 1.4, -6.45, Math.PI / 2, 0, 0, 1.4, 0.2, 1.4, [0.35, 0.85, 1.0], 2);
      P(G.box, sd * 1.6, 0.1, 0, 0, 0, 0, 0.4, 0.4, 8, D, 6);                           // そり
      P(G.box, sd * 7.6, 1.2, -3.8, 0, 0, 0, 0.3, 0.3, 0.3, sd < 0 ? [0.1, 1, 0.2] : [1, 0.1, 0.1], 2);
    }
    P(G.box, 0, 0.35, 5.2, 0, 0, 0, 0.6, 0.6, 3.2, D, 6);                              // 採掘レーザー
    P(G.cyl, 0, 0.35, 6.9, Math.PI / 2, 0, 0, 0.9, 0.5, 0.9, [1.0, 0.6, 0.25], 2);
  };

  // ================= 部屋の中の物と、当たり判定・使える場所 =================
  //  場所の番号: 0 = ガラスの球（海とビーチ）, 1 = 本体の1階, 2 = 本体の2階
  //  solids[場所] = [{ x0, x1, y0, y1, z0, z1 }]（乗れる上面と、ぶつかる横の面）。spots = [{ id, deck, p: [x, y, z], r }]
  const solids = { 0: [], 1: [], 2: [] }, spots = [];
  const solid = function (deck, x0, x1, y0, y1, z0, z1) { solids[deck].push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0: y0, y1: y1, z0: Math.min(z0, z1), z1: Math.max(z0, z1) }); };
  const spot = function (id, deck, x, y, z, r) { spots.push({ id: id, deck: deck, p: [x, y, z], r: r }); };
  SK.solids = solids; SK.spots = spots;
  function sbox(mb, deck, x, y0, z, sx, sy, sz, col, sty) {
    mb.box(x, y0 + sy / 2, z, sx, sy, sz, col, sty);
    solid(deck, x - sx / 2, x + sx / 2, y0, y0 + sy, z - sz / 2, z + sz / 2);
  }
  // エレベーターの箱（ガラスの筒）。facing: 乗り場の向き（0 = +z）
  SK.ELEV = {};
  function elevator(mb, glass, deck, x, y, z, facing) {
    mb.cyl(x, y + 0.1, z, 5.0, 0.2, [0.55, 0.58, 0.62], 0);
    mb.cyl(x, y + 3.4, z, 5.0, 0.4, [0.55, 0.58, 0.62], 0);
    mb.geo(G.ring, mat(x, y + 0.25, z, Math.PI / 2, 0, 0, 5.1, 5.1, 5.1), [0.3, 0.9, 1.0], 2);
    mb.geo(G.ring, mat(x, y + 3.2, z, Math.PI / 2, 0, 0, 5.1, 5.1, 5.1), [0.3, 0.9, 1.0], 2);
    for (let k = 0; k < 4; k++) { const a = k / 4 * TAU + Math.PI / 4; mb.box(x + Math.cos(a) * 2.45, y + 1.75, z + Math.sin(a) * 2.45, 0.18, 3.3, 0.18, [0.5, 0.52, 0.56], 0); }
    glass.geo(new THREE.CylinderGeometry(2.42, 2.42, 3.2, 32, 1, true), mat(x, y + 1.8, z), [1, 1, 1], 0);
    solid(deck, x - 2.5, x + 2.5, y, y + 3.6, z - 2.5, z + 2.5);
    spot('elev', deck, x + Math.sin(facing) * 3.6, y, z + Math.cos(facing) * 3.6, 2.6);
    SK.ELEV[deck] = [x, z];
  }
  SK.planters = [];
  // 本体の中の、z の所での内側の半分の幅
  function innerHalf(z) { let w = 0; for (let x = 0; x < BODY.a; x += 0.25) if (eggVal(x, z, BODY.inset) < 1) w = x; return w; }

  // ---- ガラスの球の中: ビーチ（ドアの前）、桟橋と飛込み板、パラソル、ヤシ（buildFlora）、夜の灯り、クラゲの案内台 ----
  function buildDomeProps(mb, glass, holo) {
    // 自動ドアの枠（本体の後ろの面）と、足もとの敷居
    for (let sd = -1; sd <= 1; sd += 2) mb.box(sd * 3.9, (FL1 + DOOR_TOP) / 2, DOOR_Z - 0.3, 0.5, DOOR_TOP - FL1 + 0.4, 0.6, [0.3, 0.9, 1.0], 2);
    mb.box(0, DOOR_TOP + 0.2, DOOR_Z - 0.3, 8.3, 0.4, 0.6, [0.3, 0.9, 1.0], 2);
    sbox(mb, 0, 0, FL1 - 0.3, DOOR_Z + 1.1, 7.2, 0.3, 3.0, [0.4, 0.42, 0.46], 0);
    // クラゲの案内台（ドアの右の手前）
    const KX = 9, KZ = 35, yK = floorY(KX, KZ);
    sbox(mb, 0, KX, yK, KZ, 1.4, 1.1, 0.9, [0.85, 0.87, 0.9], 4);
    mb.box(KX, yK + 1.15, KZ, 1.5, 0.08, 1.0, [0.2, 0.25, 0.3], 4);
    holo.geo(G.sph, mat(KX, yK + 2.3, KZ, 0, 0, 0, 1.2, 0.8, 1.2), [0.9, 0.4, 1.0], 0);
    holo.geo(new THREE.CylinderGeometry(0.02, 0.02, 1.2, 4), mat(KX - 0.2, yK + 1.6, KZ), [0.9, 0.4, 1.0], 0);
    holo.geo(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 4), mat(KX + 0.2, yK + 1.65, KZ + 0.1), [0.5, 0.9, 1.0], 0);
    spot('jelly', 0, KX, yK, KZ - 2.2, 2.4);
    // 桟橋（x = -26。遠浅の海を渡って、深くなる所まで）と飛込み板
    const PX = -26, PZ0 = -32, PZ1 = 28;
    sbox(mb, 0, PX, -3, PZ1 + 2, 4, 3 + 1.5, 4, [0.62, 0.46, 0.30], 4);
    sbox(mb, 0, PX, -4, (PZ0 + PZ1) / 2, 4, 4 + 1.3, PZ1 - PZ0, [0.62, 0.46, 0.30], 4);
    for (let z = PZ0 + 2; z <= PZ1; z += 6) for (let sd = -1; sd <= 1; sd += 2) {
      const yb = floorY(PX + sd * 2.1, z);
      mb.box(PX + sd * 2.1, (yb + 1.0) / 2, z, 0.35, 1.0 - yb, 0.35, [0.40, 0.30, 0.20], 4);
    }
    for (let sd = -1; sd <= 1; sd += 2) {
      mb.box(PX + sd * 1.9, 2.2, (PZ0 + PZ1) / 2, 0.12, 0.12, PZ1 - PZ0, [0.85, 0.85, 0.85], 4);
      for (let z = PZ0 + 1; z <= PZ1; z += 4) mb.box(PX + sd * 1.9, 1.75, z, 0.1, 0.9, 0.1, [0.85, 0.85, 0.85], 4);
      solid(0, PX + sd * 1.9 - 0.15, PX + sd * 1.9 + 0.15, 1.3, 3.6, PZ0, PZ1);
    }
    sbox(mb, 0, PX, 1.3, PZ0 - 2.5, 1.0, 0.25, 5, [0.95, 0.95, 0.95], 4);
    mb.box(PX, 1.0, PZ0 - 0.4, 0.5, 0.6, 0.5, [0.5, 0.5, 0.55], 4);
    // パラソルと寝椅子
    const PARA = [[0.92, 0.26, 0.22], [0.22, 0.52, 0.92], [0.97, 0.82, 0.22], [0.96, 0.96, 0.96], [0.20, 0.72, 0.62], [0.97, 0.52, 0.20]];
    [[-40, 26], [-14, 31], [18, 30], [32, 26], [46, 22], [-48, 20]].forEach(function (q, k) {
      const x = q[0], z = q[1];
      if (domeVal(x, 4, z, 2) > 1 || floorY(x, z) < 0.6) return;
      const y = floorY(x, z);
      mb.cyl(x, y + 1.3, z, 0.12, 2.6, [0.9, 0.9, 0.9], 4, 0, 0, true);
      mb.geo(G.cone, mat(x, y + 2.75, z, 0, 0, 0, 3.6, 0.7, 3.6), PARA[k % PARA.length], 4);
      for (let sd = -1; sd <= 1; sd += 2) {
        const lx = x + sd * 1.3, ly = floorY(lx, z - 1.5);
        sbox(mb, 0, lx, ly, z - 1.5, 0.8, 0.35, 2.0, [0.96, 0.95, 0.92], 4);
        mb.box(lx, ly + 0.6, z - 0.4, 0.8, 0.6, 0.15, [0.96, 0.95, 0.92], 4);
      }
    });
    // 夜の灯り
    [[-20, 36], [20, 35], [-36, 31], [38, 30]].forEach(function (q) {
      const x = q[0], z = q[1];
      if (domeVal(x, 4, z, 2) > 1) return;
      const y = floorY(x, z);
      mb.cyl(x, y + 1.6, z, 0.16, 3.2, [0.3, 0.32, 0.35], 4, 0, 0, true);
      mb.sph(x, y + 3.35, z, 0.5, 0.5, 0.5, [1.0, 0.85, 0.55], 2);
      solid(0, x - 0.2, x + 0.2, y, y + 3.5, z - 0.2, z + 0.2);
    });
  }

  // ---- 本体の1階: ロビー（ドアの内側）、ラウンジとバー、寝室と浴室、採掘艇の格納庫（船首側） ----
  function buildDeck1Props(mb, glass, holo) {
    const y = FL1, PART = [0.88, 0.89, 0.92];
    elevator(mb, glass, 1, 0, y, 66, Math.PI);
    [[-12, 50], [12, 50]].forEach(function (q) { sbox(mb, 1, q[0], y, q[1], 2.6, 0.9, 2.6, [0.85, 0.86, 0.9], 1); SK.planters.push([q[0], y + 0.9, q[1], 1]); });
    // ラウンジ: 輪の形のソファ（後ろを開ける）とホログラムの台
    const LC = [0, 100];
    for (let k = 0; k < 11; k++) {
      const a = (k / 11) * (TAU - 1.3) + 0.65 - Math.PI / 2, x = LC[0] + Math.cos(a) * 8.5, z = LC[1] - Math.sin(a) * 8.5;
      mb.box(x, y + 0.25, z, 2.6, 0.5, 1.6, [0.24, 0.26, 0.34], 0, -a + Math.PI / 2);
      mb.box(x, y + 0.55, z, 2.4, 0.25, 1.4, [0.85, 0.86, 0.9], 1, -a + Math.PI / 2);
      mb.box(LC[0] + Math.cos(a) * 9.4, y + 0.8, LC[1] - Math.sin(a) * 9.4, 2.6, 1.6, 0.4, [0.24, 0.26, 0.34], 0, -a + Math.PI / 2);
      solid(1, x - 1.1, x + 1.1, y, y + 0.68, z - 1.1, z + 1.1);
    }
    mb.cyl(LC[0], y + 0.45, LC[1], 5.2, 0.9, [0.30, 0.32, 0.38], 0);
    mb.geo(G.ring, mat(LC[0], y + 0.92, LC[1], Math.PI / 2, 0, 0, 5.3, 5.3, 5.3), [0.3, 0.9, 1.0], 2);
    solid(1, LC[0] - 2.6, LC[0] + 2.6, y, y + 0.9, LC[1] - 2.6, LC[1] + 2.6);
    SK.loungeHolo = [LC[0], y + 3.2, LC[1]];
    // バー
    sbox(mb, 1, -38, y, 100, 2.2, 1.15, 22, [0.20, 0.21, 0.25], 0);
    mb.box(-38, y + 1.2, 100, 2.6, 0.1, 22.4, [0.85, 0.86, 0.9], 1);
    mb.box(-36.85, y + 0.6, 100, 0.08, 0.15, 21.6, [0.6, 0.4, 1.0], 2);
    sbox(mb, 1, -48, y, 100, 1.2, 3.6, 22, [0.16, 0.17, 0.2], 0);
    for (let k = 0; k < 18; k++) {
      const z = 90.5 + k * 1.1, c = [[1, 0.4, 0.3], [0.3, 1, 0.5], [0.4, 0.6, 1], [1, 0.85, 0.3]][k % 4];
      mb.box(-47.2, y + 1.6 + (k % 2) * 1.1, z, 0.3, 0.7, 0.3, c, 2);
    }
    for (let k = 0; k < 5; k++) { const z = 92 + k * 4; mb.cyl(-35.2, y + 0.4, z, 0.7, 0.8, [0.85, 0.86, 0.9], 1); solid(1, -35.6, -34.8, y, y + 0.8, z - 0.4, z + 0.4); }
    [[30, 82], [-24, 82], [44, 112]].forEach(function (q) { sbox(mb, 1, q[0], y, q[1], 2.6, 0.9, 2.6, [0.85, 0.86, 0.9], 1); SK.planters.push([q[0], y + 0.9, q[1], 1]); });
    // 寝室（右）と浴室（左）: 仕切りの壁（真ん中に戸口）
    for (let sd = -1; sd <= 1; sd += 2) {
      sbox(mb, 1, sd * 18, y, 128, 1, CE1 - y, 16, PART, 1);
      sbox(mb, 1, sd * 18, y, 158, 1, CE1 - y, 14, PART, 1);
      const h1 = innerHalf(120) + 0.3, h2 = innerHalf(165) + 0.3;
      sbox(mb, 1, sd * (18 + h1) / 2, y, 120, h1 - 18, CE1 - y, 1, PART, 1);
      sbox(mb, 1, sd * (18 + h2) / 2, y, 165, h2 - 18, CE1 - y, 1, PART, 1);
      mb.box(sd * 17.4, y + 2.8, 136, 0.1, 5.6, 0.15, [0.3, 0.9, 1.0], 2);
      mb.box(sd * 17.4, y + 2.8, 151, 0.1, 5.6, 0.15, [0.3, 0.9, 1.0], 2);
    }
    // 寝室: 丸いベッド
    mb.cyl(38, y + 0.35, 145, 9, 0.7, [0.20, 0.22, 0.26], 0);
    mb.cyl(38, y + 0.85, 145, 8.4, 0.35, [0.95, 0.95, 0.97], 1);
    mb.geo(G.ring, mat(38, y + 0.12, 145, Math.PI / 2, 0, 0, 9.4, 9.4, 9.4), [0.6, 0.4, 1.0], 2);
    for (let k = 0; k < 3; k++) mb.box(35 + k * 3, y + 1.25, 148, 2.4, 0.5, 1.4, [0.75, 0.78, 0.88], 1);
    solid(1, 33.5, 42.5, y, y + 1.05, 140.5, 149.5);
    sbox(mb, 1, 38, y, 150.6, 10, 3.2, 0.6, [0.30, 0.33, 0.40], 0);
    mb.box(38, y + 2.9, 150.25, 9, 0.1, 0.1, [0.6, 0.4, 1.0], 2);
    spot('bed', 1, 38, y, 138, 4.5);
    // 浴室: 丸いジャグジー
    mb.cyl(-38, y + 0.5, 142, 9, 1.0, [0.85, 0.87, 0.9], 1);
    holo.geo(new THREE.CircleGeometry(4.0, 32), mat(-38, y + 0.95, 142, -Math.PI / 2, 0, 0), [0.15, 0.55, 0.8], 0);
    mb.geo(G.ring, mat(-38, y + 1.02, 142, Math.PI / 2, 0, 0, 9.1, 9.1, 9.1), [0.3, 0.9, 1.0], 2);
    solid(1, -42.5, -33.5, y, y + 1.0, 137.5, 146.5);
    // 格納庫との仕切り（真ん中に口）
    const hw = innerHalf(172) + 0.3;
    sbox(mb, 1, -(6 + hw) / 2, y, 172, hw - 6, CE1 - y, 1, [0.80, 0.82, 0.86], 1);
    sbox(mb, 1, (6 + hw) / 2, y, 172, hw - 6, CE1 - y, 1, [0.80, 0.82, 0.86], 1);
    mb.box(0, y + 6.75, 172, 12, 2.5, 1, [0.80, 0.82, 0.86], 1);
    mb.box(0, y + 5.4, 171.4, 12, 0.15, 0.1, [0.3, 0.9, 1.0], 2);
    for (let sd = -1; sd <= 1; sd += 2) mb.box(sd * 6.05, y + 2.7, 171.4, 0.15, 5.4, 0.1, [0.3, 0.9, 1.0], 2);
    // 格納庫: 床の線、発進口の枠（船首）、積み荷、操作盤、採掘艇（機首は船首の方）
    mb.box(0, y + 0.02, 205, 16, 0.04, 22, [0.95, 0.75, 0.12], 0);
    mb.box(0, y + 0.03, 205, 15.2, 0.04, 21.2, [0.28, 0.30, 0.33], 0);
    for (let z = 180; z <= 228; z += 6) mb.box(0, y + 0.04, z, 0.4, 0.04, 2.5, [0.95, 0.75, 0.12], 2);
    mb.box(0, CE1 - 0.6, 230, 24, 0.5, 0.3, [1.0, 0.55, 0.15], 2);
    for (let sd = -1; sd <= 1; sd += 2) mb.box(sd * 12, y + 3.7, 230, 0.5, 7.4, 0.3, [1.0, 0.55, 0.15], 2);
    for (let k = 0; k < 8; k++) {
      const sd = k % 2 ? 1 : -1, z = 180 + Math.floor(k / 2) * 6, n = 1 + (k * 7) % 3;
      for (let q = 0; q < n; q++) sbox(mb, 1, sd * (30 + (k % 3) * 3), y + q * 2.2, z, 3.4, 2.2, 3.4, q % 2 ? [0.55, 0.40, 0.20] : [0.25, 0.42, 0.55], 0);
    }
    sbox(mb, 1, 14, y, 182, 3, 1.1, 1.2, [0.4, 0.42, 0.46], 0);
    mb.box(14, y + 1.3, 181.6, 2.8, 0.9, 0.08, [0.3, 0.9, 1.0], 8);
    SK.craftParts(mb, mat(0, y + 0.3, 205, 0, 0, 0), 0);
    solid(1, -8, 8, y, y + 3.5, 197, 213);
    spot('craft', 1, 0, y, 191, 4.5);
    // 天井の光の帯
    for (let z = 50; z <= 220; z += 10) {
      let w = 0;
      for (let x = 0; x < BODY.a; x += 0.5) if (eggVal(x, z, BODY.inset + 6) < 1) w = 2 * x;
      if (w > 1) mb.box(0, CE1 - 0.06, z, w, 0.08, 0.5, [0.95, 0.97, 1.0], 2);
    }
  }

  // ---- 本体の2階: 展望ラウンジ（後ろの窓からガラスの球を見下ろす）、ブリッジ（星図・操縦席・計器） ----
  function buildDeck2Props(mb, glass, holo) {
    const y = FL2;
    elevator(mb, glass, 2, 0, y, 66, 0);
    // 展望ラウンジ: 後ろの窓を向いたソファの列
    for (let k = -3; k <= 3; k++) {
      if (k === 0) continue;
      const x = k * 7, z = 54;
      mb.box(x, y + 0.25, z, 5, 0.5, 1.8, [0.24, 0.26, 0.34], 0);
      mb.box(x, y + 0.55, z, 4.8, 0.25, 1.6, [0.85, 0.86, 0.9], 1);
      mb.box(x, y + 0.8, z + 1.0, 5, 1.6, 0.4, [0.24, 0.26, 0.34], 0);
      solid(2, x - 2.5, x + 2.5, y, y + 0.68, z - 0.9, z + 1.2);
    }
    [[-24, 60], [24, 60], [-30, 120], [30, 120]].forEach(function (q) { sbox(mb, 2, q[0], y, q[1], 2.6, 0.9, 2.6, [0.85, 0.86, 0.9], 1); SK.planters.push([q[0], y + 0.9, q[1], 1]); });
    // 星図の台
    mb.cyl(0, y + 0.5, 150, 6.0, 1.0, [0.24, 0.26, 0.32], 0);
    mb.geo(G.ring, mat(0, y + 1.02, 150, Math.PI / 2, 0, 0, 6.1, 6.1, 6.1), [0.3, 0.9, 1.0], 2);
    solid(2, -3, 3, y, y + 1.0, 147, 153);
    SK.mapHolo = [0, y + 2.6, 150];
    spot('map', 2, 0, y, 150, 4.6);
    // 操縦席（前を向く）
    sbox(mb, 2, 0, y, 196, 1.8, 0.7, 1.8, [0.20, 0.22, 0.27], 0);
    mb.box(0, y + 1.4, 195.1, 1.8, 1.6, 0.3, [0.20, 0.22, 0.27], 0);
    mb.box(0, y + 0.75, 196.2, 1.6, 0.12, 1.5, [0.85, 0.86, 0.9], 1);
    for (let sd = -1; sd <= 1; sd += 2) { mb.box(sd * 1.05, y + 1.05, 196.4, 0.3, 0.2, 1.4, [0.3, 0.32, 0.38], 0); mb.box(sd * 1.05, y + 1.16, 197, 0.24, 0.04, 0.3, [0.3, 0.9, 1.0], 2); }
    spot('helm', 2, 0, y, 193.5, 2.6);
    SK.helmSeat = [0, y + 0.7, 196];
    for (let k = -5; k <= 5; k++) {
      const a = k * 0.18, x = Math.sin(a) * 9.5, z = 198 + Math.cos(a) * 9.5;
      mb.box(x, y + 0.55, z, 1.9, 1.1, 1.3, [0.22, 0.24, 0.30], 0, a);
      mb.geo(G.box, mat(x, y + 1.25, z - Math.cos(a) * 0.2, -0.6, a, 0, 1.7, 0.06, 0.9), k % 3 ? [0.3, 0.9, 1.0] : [1.0, 0.6, 0.2], 8);
      solid(2, x - 1.0, x + 1.0, y, y + 1.1, z - 0.8, z + 0.8);
    }
    for (let sd = -1; sd <= 1; sd += 2) {
      sbox(mb, 2, sd * 20, y, 168, 1.3, 1.05, 16, [0.22, 0.24, 0.30], 0);
      mb.geo(G.box, mat(sd * 19.6, y + 1.2, 168, 0, 0, sd * 0.6, 0.06, 0.9, 15), [0.3, 0.9, 1.0], 8);
    }
    SK.warpHolo = [0, y + 4.7, 165];
    for (let z = 50; z <= 220; z += 10) {
      let w = 0;
      for (let x = 0; x < BODY.a; x += 0.5) if (eggVal(x, z, BODY.inset + 6) < 1) w = 2 * x;
      if (w > 1) mb.box(0, CE2 - 0.06, z, w, 0.08, 0.5, [0.95, 0.97, 1.0], 2);
    }
  }

  // ================= 組み立て =================
  SK.build = function () {
    unitGeos();
    const root = new THREE.Group();
    root.matrixAutoUpdate = false;
    const mats = SK.mats = {};
    mats.main = shipMaterial(VS, FS, { vertexColors: true });
    mats.bed = shipMaterial(BED_VS, BED_FS, {});
    mats.glassBed = shipMaterial(BED_VS, BED_FS, { defines: { GLASS: 1 }, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    mats.glassOut = shipMaterial(BED_VS, GLASSOUT_FS, { transparent: true, depthWrite: false });
    mats.dome = shipMaterial(BED_VS, DOME_FS, { transparent: true, depthWrite: false, side: THREE.DoubleSide });
    mats.water = shipMaterial(WATER_VS, WATER_FS, { transparent: true, side: THREE.DoubleSide, depthWrite: false });
    mats.win = shipMaterial(VS, WIN_FS, { vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    mats.holo = shipMaterial(VS, HOLO_FS, { vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    mats.eng = shipMaterial(VS, ENG_FS, { vertexColors: true });

    const out = new MB(), inn = new MB(), glass = new MB(), holo = new MB(), eng = new MB();
    const dome = buildDome();
    buildBody(out, inn, glass);
    // 両わきのエンジン（後ろ向きに噴く）、それを支える腕、背びれ、アンテナ、航行灯
    for (let sd = -1; sd <= 1; sd += 2) {
      const x = sd * 78, yE = BY + 4;
      out.cyl(x, yE, 100, 20, 100, PEARL, 3, Math.PI / 2, 0);
      out.geo(G.cone, mat(x, yE, 157, Math.PI / 2, 0, 0, 20, 14, 20), PEARL, 3);
      out.cyl(x, yE, 48.5, 17, 3, DARK, 6, Math.PI / 2, 0);
      out.geo(G.torus, mat(x, yE, 60, 0, 0, 0, 20.5, 20.5, 20.5), NAVY, 3);
      eng.geo(new THREE.CircleGeometry(7.2, 32), mat(x, yE, 46.9, 0, Math.PI, 0), [0.35, 0.75, 1.0], 2);
      out.box(sd * 66.3, yE, 100, 3.6, 3, 30, NAVY, 3);
      out.box(sd * (BODY.a + 0.5), BY + 9, 110, 0.6, 0.6, 0.6, sd < 0 ? [1, 0.1, 0.1] : [0.1, 1, 0.2], 2);
    }
    const fin = new THREE.Matrix4().set(1.2, 0, 0, 0, 0, 10, 0, ROOF + 5, 0, -8, 30, 72, 0, 0, 0, 1);
    out.geo(G.box, fin, WHITE, 3);
    out.cyl(0, ROOF + 3, 175, 0.4, 6, DARK, 6, 0, 0, true);
    out.sph(0, ROOF + 6.3, 175, 0.7, 0.7, 0.7, [1, 0.2, 0.15], 2);
    out.box(0, BY + 4, Z_BOW + 0.5, 0.8, 0.8, 0.8, [1, 1, 1], 2);
    // 部屋の中
    buildDomeProps(inn, glass, holo);
    buildDeck1Props(inn, glass, holo);
    buildDeck2Props(inn, glass, holo);

    const mesh = function (geo, m, order) { const o = new THREE.Mesh(geo, m); o.renderOrder = order || 0; root.add(o); return o; };
    SK.meshes = {
      out: mesh(out.build(), mats.main),
      inn: mesh(inn.build(), mats.main),
      bed: mesh(dome.bed.build(true), mats.bed),
      glassBed: mesh(dome.bed.build(true), mats.glassBed, 1),
      glassOut: mesh(dome.out.build(true), mats.glassOut, 1),
      dome: mesh(dome.up.build(true), mats.dome, 5),
      win: mesh(glass.build(), mats.win, 3),
      holo: mesh(holo.build(), mats.holo, 4),
      eng: mesh(eng.build(), mats.eng),
    };
    // 自動ドア（左右に開く2枚の戸）
    const dmb = new MB();
    dmb.box(0, 0, 0, 3.6, DOOR_TOP - FL1, 0.25, [0.85, 0.87, 0.9], 1);
    dmb.box(0, 0, -0.14, 0.12, DOOR_TOP - FL1 - 0.6, 0.04, [0.3, 0.9, 1.0], 2);
    const dg = dmb.build();
    SK.doors = [new THREE.Mesh(dg, mats.main), new THREE.Mesh(dg, mats.main)];
    SK.doors.forEach(function (d) { root.add(d); });
    SK.setDoor(0);
    buildWater(root, mats);
    buildFlora(root);
    buildFish(root);
    buildJelly(root);
    buildHolos(root);
    SK.root = root;
    return root;
  };
  // 自動ドアの開き具合 k（0 閉 〜 1 開）
  SK.DOOR_PZ = DOOR_Z + 1.2;
  SK.setDoor = function (k) {
    if (!SK.doors) return;
    SK.doors.forEach(function (d, i) {
      const sd = i === 0 ? -1 : 1;
      d.position.set(sd * (1.8 + 3.5 * k), (FL1 + DOOR_TOP) / 2, SK.DOOR_PZ);
    });
  };
  // 海面: 球を y = 0 で切った楕円（ビーチの砂の下へ少しはみ出してよい）
  function buildWater(root, mats) {
    const NU = 64, NW = 90, pos = [], k0 = Math.sqrt(1 - sq(SYC / SB));
    const pt = function (i, j) { const u = -1 + 2 * i / NU, w = -1 + 2 * j / NW, k = Math.sqrt(Math.max(0, 1 - w * w)); return [u * SA * k0 * k, 0, SZC + w * SC * k0]; };
    for (let i = 0; i < NU; i++) for (let j = 0; j < NW; j++) {
      const a = pt(i, j), b = pt(i + 1, j), c = pt(i + 1, j + 1), d = pt(i, j + 1);
      [a, d, c, a, c, b].forEach(function (p) { pos.push(p[0], p[1], p[2]); });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.Mesh(g, mats.water);
    m.renderOrder = 2; m.frustumCulled = false;
    root.add(m);
    SK.meshes.water = m;
  }

  // ---- サンゴとヤシ（city.js の形） ----
  const CORAL_C = [[1.0, 0.45, 0.55], [0.98, 0.55, 0.25], [0.68, 0.38, 0.88], [0.98, 0.85, 0.35], [0.35, 0.82, 0.76], [0.92, 0.30, 0.32], [0.88, 0.82, 0.70], [0.45, 0.62, 0.98]];
  const CORAL_KIND = [['coralBrain', 0.15], ['coralBranch', 0.20], ['coralTable', 0.11], ['coralTube', 0.07], ['coralFan', 0.08], ['anemone', 0.06], ['rock', 0.08],
                      ['coralSoft', 0.08], ['coralLeaf', 0.09], ['clam', 0.02], ['seaweed', 0.06]];
  function floraMat(lmode) {
    return shipMaterial(FLORA_VS, FLORA_FS, { vertexColors: true, side: THREE.DoubleSide, uniforms: { lmode: { value: lmode } } });
  }
  function instanced(root, geo, mat, list) {
    if (!list.length || !geo) return null;
    const m = new THREE.InstancedMesh(geo, mat, list.length), M = new THREE.Matrix4(), c = new THREE.Color();
    list.forEach(function (q, k) {
      M.copy(SK.mat(q.x, q.y, q.z, 0, q.yaw || 0, 0, q.sx, q.sy, q.sz));
      m.setMatrixAt(k, M);
      c.setRGB(q.col[0], q.col[1], q.col[2]); m.setColorAt(k, c);
    });
    m.frustumCulled = false;
    root.add(m);
    SK.near.push(m);
    return m;
  }
  function buildFlora(root) {
    const Kit = COL.CityKit;
    if (!Kit || !Kit.UNIT) return;
    SU.leafMap.value = Kit.MAT.palm && Kit.MAT.palm.uniforms ? Kit.MAT.palm.uniforms.leafMap.value : null;
    const sea = floraMat(0), room = floraMat(1), r = COL.rng(8086), lists = {};
    CORAL_KIND.forEach(function (k) { lists[k[0]] = []; });
    for (let x = -82; x < 82; x += 2.0) for (let z = -128; z < 30; z += 2.0) {
      const px = x + r() * 2, pz = z + r() * 2, v = r(), v2 = r(), v3 = r(), v4 = r(), v5 = r(), v6 = r();
      const g = floorY(px, pz), dep = -g;
      if (dep < 1.2 || glassK(px, pz) > 0.05 || dep > 16 || domeVal(px, g, pz, 2) > 1) continue;
      if (Math.abs(px + 26) < 4 && pz > -36 && pz < 32) continue;           // 桟橋の下はあける
      const dens = Math.max(0, COL.fbm2 ? COL.fbm2(px / 30, pz / 30, 3, 77) - 0.42 : 0.2) * 5;
      const lagoon = pz > -22 ? 1.6 : 1;                                    // 遠浅の海（サンゴ礁）はとくに多く
      if (v > Math.min(0.9, dens * lagoon) * (dep < 1.6 ? 0.6 : 1)) continue;
      let kind = 'rock', acc = 0;
      for (let k = 0; k < CORAL_KIND.length; k++) { acc += CORAL_KIND[k][1]; if (v2 < acc) { kind = CORAL_KIND[k][0]; break; } }
      let s0 = 1;
      const s = (kind === 'coralTable' ? 0.7 + 1.0 * v3 : 0.55 + 1.0 * v3) * Math.min(1, dep / 2.6);
      if (kind === 'rock') s0 = 0.6; if (kind === 'clam') s0 = 0.8; if (kind === 'coralLeaf') s0 = 0.65;
      const col = kind === 'rock' ? [0.74, 0.70, 0.62] : kind === 'anemone' ? [0.95, 0.80, 0.55] : kind === 'clam' ? [0.92, 0.90, 0.84]
                : kind === 'seaweed' ? [0.22 + 0.2 * v4, 0.62, 0.22] : CORAL_C[Math.floor(v4 * CORAL_C.length) % CORAL_C.length];
      lists[kind].push({ x: px, y: g - 0.05, z: pz, sx: s * s0, sy: s * s0 * (0.8 + 0.4 * v5), sz: s * s0, col: col, yaw: v6 * TAU });
    }
    for (const k in lists) instanced(root, Kit.UNIT[k], sea, lists[k]);
    // ヤシ: 高さを 9〜12m にそろえる
    const palm = Kit.UNIT.palm;
    if (palm) {
      palm.computeBoundingBox();
      const h = Math.max(1, palm.boundingBox.max.y - palm.boundingBox.min.y), list = [];
      for (let k = 0; k < 120 && list.length < 14; k++) {
        const z = 22 + r() * 18, x = (r() * 2 - 1) * 60;
        if (floorY(x, z) < 0.8 || domeVal(x, floorY(x, z) + 11, z, 2) > 1) continue;
        if (Math.abs(x) < 6 || (Math.abs(x - 9) < 3 && z > 32) || Math.abs(x + 26) < 4) continue;   // ドアの前・案内台・桟橋
        if (list.some(function (q) { return Math.hypot(q.x - x, q.z - z) < 7; })) continue;
        const s = (8 + r() * 3) / h;
        list.push({ x: x, y: floorY(x, z) - 0.1, z: z, sx: s, sy: s, sz: s, col: [1, 1, 1], yaw: r() * TAU });
        solid(0, x - 0.4, x + 0.4, floorY(x, z), floorY(x, z) + 6, z - 0.4, z + 0.4);
      }
      instanced(root, palm, sea, list);
    }
    // 2階の植木
    const shrub = Kit.UNIT.shrub;
    if (shrub && SK.planters) instanced(root, shrub, room, SK.planters.map(function (q) { return { x: q[0], y: q[1], z: q[2], sx: 1.3, sy: 1.3, sz: 1.3, col: [1, 1, 1], yaw: q[0] }; }));
  }

  // ---- 魚（コロニーの海と同じ6種類）。光の当たり方だけ船の照明に差し替える ----
  const FISH_SCHOOLS = 14, FPER = 12;
  const fish = { sp: [], schools: [] };
  function buildFish(root) {
    const FP = COL.fishParts;
    if (!FP) return;
    const pre = COL.GL.FS_HEAD + `
      uniform vec3 sunCol, ambCol, sunW, upW;
      uniform float time;
      uniform mat4 shipInv;
      vec3 sunDirAt(vec3 wp) { return sunW; }
      vec3 lightAt(vec3 wp, vec3 n) { return ambCol * (0.76 + 0.24 * dot(n, upW)) + sunCol * max(dot(n, sunW), 0.0); }
    ` + COMMON.replace('uniform float time, wmode, dayK;', 'uniform float wmode, dayK;') + COL.GL.NOISE2 + COL.GL.CAUSTIC;
    let body = FP.BODY;
    body = body.replace('float dpt = length(vWorld.xy) - COL_R;', 'vec3 locP = (shipInv * vec4(vWorld, 1.0)).xyz;\n      float dpt = -locP.y;');
    body = body.replace('caustic(vWorld.xz / 9.0, time * 0.7) * ck * 0.6 * max(dot(N, -normalize(vec3(vWorld.xy, 0.0))), 0.0)', 'caustic(locP.xz / 9.0, time * 0.7) * ck * 0.6 * max(dot(N, upW), 0.0)');
    body = body.replace(/gl_FragColor = vec4\(c, 1\.0\);/, 'gl_FragColor = vec4(waterTint(c, (shipInv * vec4(vWorld, 1.0)).xyz), 1.0);');
    fish.u = { sunCol: { value: new THREE.Color() }, ambCol: { value: new THREE.Color() }, sunW: { value: new THREE.Vector3(0, 1, 0) }, upW: { value: new THREE.Vector3(0, 1, 0) },
               shipInv: { value: new THREE.Matrix4() } };
    FP.FISH.forEach(function (sp, k) {
      const S = FP.SHAPE[k], geo = FP.geo(S), n = FISH_SCHOOLS * FPER;
      const parm = new Float32Array(n * 4);
      geo.setAttribute('iparm', new THREE.InstancedBufferAttribute(parm, 4));
      const u = { amp: { value: S.amp }, eye: { value: new THREE.Vector3(FP.fishZ(S.eye[0]), S.eye[1], S.eye[2]) } };
      for (const q in fish.u) u[q] = fish.u[q];
      const mat = shipMaterial(FP.VS, pre + body, { vertexColors: true, side: THREE.DoubleSide, defines: { SP: k }, uniforms: u });
      const mesh = new THREE.InstancedMesh(geo, mat, n);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const white = new THREE.Color(1, 1, 1);
      for (let q = 0; q < n; q++) mesh.setColorAt(q, white);
      mesh.count = 0; mesh.frustumCulled = false;
      root.add(mesh);
      fish.sp.push({ mesh: mesh, parm: parm, s: sp.s, n: sp.n, freq: S.freq });
    });
    // 群れの居場所: サンゴのあたりと、ガラスの上
    const r = COL.rng(5150);
    for (let k = 0; k < FISH_SCHOOLS; k++) {
      let x = 0, z = 0, g = 0;
      for (let t = 0; t < 40; t++) {
        z = -110 + r() * 125; x = (r() * 2 - 1) * 68; g = floorY(x, z);
        if (-g > 1.8 && domeVal(x, g / 2, z, 4) < 1 && Math.abs(x + 26) > 6) break;
      }
      const si = k % FP.FISH.length, sp = FP.FISH[si];
      fish.schools.push({ x: x, z: z, si: si, cnt: Math.min(FPER, sp.n + Math.floor(r() * 3)), rad: 2 + r() * (sp.n > 6 ? 6 : 3),
                          w: (0.25 + r() * 0.3) * (r() < 0.5 ? 1 : -1) * (sp.s > 0.45 ? 0.6 : 1), ph: r() * TAU,
                          y: Math.min(-0.6, g + 0.6 + r() * Math.max(0, Math.min(6, -g - 1.4))), dz: 0, drift: (r() - 0.5) * 0.02 });
    }
  }
  const _M = new THREE.Matrix4();
  function updateFish(t) {
    if (!fish.sp.length) return;
    const cnt = fish.sp.map(function () { return 0; });
    fish.schools.forEach(function (sc, k) {
      const sp = fish.sp[sc.si], sg = Math.sign(sc.w);
      for (let f = 0; f < sc.cnt; f++) {
        const a = sc.ph + t * sc.w - f * 0.22 * sg + Math.sin(f * 2.3) * 0.15;
        const rad = sc.rad * (0.7 + 0.3 * Math.sin(f * 1.9)) + Math.sin(t * 0.6 + f) * 0.3;
        const x = sc.x + Math.cos(a) * rad, z = sc.z + Math.sin(a) * rad;
        const dy = Math.cos(t * 0.8 + f) * 0.2, y = Math.min(-0.5, sc.y + Math.sin(f * 1.7) * 0.5 + Math.sin(t * 0.8 + f) * 0.25);
        const Zc = V.norm([-Math.sin(a) * sg, dy * 0.25, Math.cos(a) * sg]), X0 = V.norm(V.cross([0, 1, 0], Zc));
        const bank = 0.18 * sg, Y = V.norm(V.add(V.mul(V.cross(Zc, X0), Math.cos(bank)), V.mul(X0, Math.sin(bank)))), X = V.cross(Y, Zc);
        const s = sp.s * (0.85 + 0.3 * Math.abs(Math.sin(f * 3.7))), n = cnt[sc.si]++;
        _M.set(X[0] * s, Y[0] * s, Zc[0] * s, x, X[1] * s, Y[1] * s, Zc[1] * s, y, X[2] * s, Y[2] * s, Zc[2] * s, z, 0, 0, 0, 1);
        sp.mesh.setMatrixAt(n, _M);
        const id = k * FPER + f;
        sp.parm[n * 4 + 1] = (id * 0.6180339) % 1; sp.parm[n * 4 + 2] = sp.freq * (0.9 + 0.2 * ((id * 0.37) % 1));
      }
    });
    fish.sp.forEach(function (sp, k) {
      sp.mesh.count = cnt[k];
      sp.mesh.instanceMatrix.needsUpdate = true;
      sp.mesh.geometry.attributes.iparm.needsUpdate = true;
    });
  }

  // ---- 光るレアクラゲ ----
  const JELLY_N = 26, jelly = { list: [] };
  function jellyGeo() {
    const pos = [], nrm = [], info = [];
    const put = function (p, n, a, b) { pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); info.push(a, b); };
    // かさ: 上が丸く、ふちが少し広がる
    const NA = 28, NV = 10;
    const bell = function (v, a) {
      const ph = v * Math.PI * 0.55, r = Math.sin(ph) * (1 + 0.15 * v * v), y = Math.cos(ph) * 0.8 - 0.1;
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    };
    for (let i = 0; i < NV; i++) for (let j = 0; j < NA; j++) {
      const v0 = i / NV, v1 = (i + 1) / NV, a0 = j / NA * TAU, a1 = (j + 1) / NA * TAU;
      const q = [[v0, a0], [v1, a0], [v1, a1], [v0, a0], [v1, a1], [v0, a1]];
      q.forEach(function (e) { const p = bell(e[0], e[1]); put(p, V.norm([p[0], p[1] + 0.3, p[2]]), 0, e[0]); });
    }
    // 触手 10本（細い帯を2枚交差）
    for (let k = 0; k < 10; k++) {
      const a = k / 10 * TAU, r = k % 2 ? 0.9 : 0.55, L = k % 2 ? 3.2 : 2.2, x0 = Math.cos(a) * r, z0 = Math.sin(a) * r, y0 = -0.15, M = 8;
      for (let s = 0; s < 2; s++) {
        const w = 0.05, ox = s ? w : 0, oz = s ? 0 : w;
        for (let m = 0; m < M; m++) {
          const t0 = m / M, t1 = (m + 1) / M, ya = y0 - L * t0, yb = y0 - L * t1;
          const A = [x0 - ox, ya, z0 - oz], B = [x0 + ox, ya, z0 + oz], C = [x0 + ox, yb, z0 + oz], D = [x0 - ox, yb, z0 - oz], n = s ? [0, 0, 1] : [1, 0, 0];
          [[A, t0], [B, t0], [C, t1], [A, t0], [C, t1], [D, t1]].forEach(function (e) { put(e[0], n, 1, e[1]); });
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('jinfo', new THREE.Float32BufferAttribute(info, 2));
    return g;
  }
  function buildJelly(root) {
    const g = jellyGeo(), ph = new Float32Array(JELLY_N);
    const r = COL.rng(31337), COLS = [[0.3, 0.9, 1.0], [1.0, 0.4, 0.9], [0.6, 0.45, 1.0], [0.4, 1.0, 0.6]];
    for (let k = 0; k < JELLY_N; k++) ph[k] = r();
    g.setAttribute('iph', new THREE.InstancedBufferAttribute(ph, 1));
    const m = new THREE.InstancedMesh(g, shipMaterial(JELLY_VS, JELLY_FS, { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), JELLY_N);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let k = 0; k < JELLY_N; k++) {
      const c = COLS[k % COLS.length];
      m.setColorAt(k, new THREE.Color(c[0], c[1], c[2]));
      const p = jellyTarget(r);
      jelly.list.push({ p: p, to: jellyTarget(r), s: 0.8 + r() * 0.9, tilt: r() * TAU, sp: 0.25 + r() * 0.35 });
    }
    m.frustumCulled = false; m.renderOrder = 1; m.visible = false;
    root.add(m);
    jelly.mesh = m; jelly.r = r;
  }
  function jellyTarget(r) {
    for (let t = 0; t < 30; t++) {
      const z = -110 + r() * 95, x = (r() * 2 - 1) * 68, g = floorY(x, z);
      if (-g < 5 || domeVal(x, g / 2, z, 4) > 1) continue;
      return [x, g + 2 + r() * (-g - 4), z];
    }
    return [0, -8, -60];
  }
  function updateJelly(dt, t) {
    if (!jelly.mesh || !jelly.mesh.visible) return;
    jelly.list.forEach(function (j, k) {
      const d = V.sub(j.to, j.p), l = V.len(d);
      if (l < 1) j.to = jellyTarget(jelly.r);
      else j.p = V.add(j.p, V.mul(d, Math.min(1, j.sp * dt * (0.6 + 0.4 * Math.sin(t * 1.6 + k)) / l)));
      const s = j.s, tx = Math.sin(t * 0.3 + j.tilt) * 0.15, tz = Math.cos(t * 0.27 + j.tilt) * 0.15;
      _M.copy(SK.mat(j.p[0], j.p[1] + Math.sin(t * 1.6 + k) * 0.2, j.p[2], tx, j.tilt, tz, s, s, s));
      jelly.mesh.setMatrixAt(k, _M);
    });
    jelly.mesh.instanceMatrix.needsUpdate = true;
  }
  SK.setJelly = function (on) { if (jelly.mesh) jelly.mesh.visible = !!on; };

  // ---- ホログラム（1階のラウンジの惑星、2階の星図、ワープドライブ） ----
  const holos = {};
  function buildHolos(root) {
    const mat = SK.mats.holo;
    const mk = function (geo, col) {
      const n = geo.index ? geo.toNonIndexed() : geo, cnt = n.attributes.position.count, c = new Float32Array(cnt * 3), s = new Float32Array(cnt);
      for (let k = 0; k < cnt; k++) { c[k * 3] = col[0]; c[k * 3 + 1] = col[1]; c[k * 3 + 2] = col[2]; }
      n.setAttribute('color', new THREE.BufferAttribute(c, 3)); n.setAttribute('sty', new THREE.BufferAttribute(s, 1));
      const m = new THREE.Mesh(n, mat); m.renderOrder = 4; m.frustumCulled = false; root.add(m); return m;
    };
    holos.globe = mk(new THREE.SphereGeometry(1.8, 24, 16), [0.3, 0.8, 1.0]);
    holos.globeRing = mk(new THREE.TorusGeometry(2.8, 0.05, 6, 64), [0.9, 0.7, 0.4]);
    holos.galaxy = mk(new THREE.RingGeometry(0.3, 3.6, 64, 4), [0.6, 0.5, 1.0]);
    holos.galaxyCore = mk(new THREE.SphereGeometry(0.45, 16, 10), [1.0, 0.9, 0.6]);
    holos.warp = mk(new THREE.TorusGeometry(2.2, 0.18, 8, 48), [0.3, 0.7, 1.0]);
    holos.warp2 = mk(new THREE.TorusGeometry(1.6, 0.10, 8, 48), [0.6, 0.9, 1.0]);
    holos.warp.visible = holos.warp2.visible = false;
  }
  SK.setWarpHolo = function (on) { if (holos.warp) holos.warp.visible = holos.warp2.visible = !!on; };
  function updateHolos(t) {
    if (!holos.globe) return;
    const g = SK.loungeHolo, m = SK.mapHolo, w = SK.warpHolo;
    holos.globe.position.set(g[0], g[1], g[2]); holos.globe.rotation.set(0.3, t * 0.4, 0);
    holos.globeRing.position.set(g[0], g[1], g[2]); holos.globeRing.rotation.set(Math.PI / 2 + 0.35, 0, t * 0.1);
    holos.galaxy.position.set(m[0], m[1], m[2]); holos.galaxy.rotation.set(-Math.PI / 2 + 0.25, 0, -t * 0.25);
    holos.galaxyCore.position.set(m[0], m[1], m[2]);
    holos.warp.position.set(w[0], w[1], w[2]); holos.warp.rotation.set(Math.PI / 2, 0, t * 1.5);
    holos.warp2.position.set(w[0], w[1], w[2]); holos.warp2.rotation.set(Math.PI / 2 + Math.sin(t) * 0.4, t * 0.9, 0);
  }

  // ---- 毎フレーム: 1階の生き物（カメラが船の中か近いときだけ）とホログラム ----
  SK.update = function (dt, t, near1, shipM) {
    updateHolos(t);
    if (near1) { updateFish(t); updateJelly(dt, t); }
    fish.sp.forEach(function (sp) { sp.mesh.visible = near1; });
    SK.near.forEach(function (m) { m.visible = near1; });
    if (fish.u && shipM) {
      fish.u.shipInv.value.copy(shipM).invert();
      const e = shipM.elements, R3 = new THREE.Matrix3().setFromMatrix4(shipM);
      fish.u.sunW.value.copy(SU.skySunL.value).applyMatrix3(R3).normalize();
      fish.u.upW.value.set(e[4], e[5], e[6]).normalize();
      fish.u.sunCol.value.copy(SU.skySunC.value);
      fish.u.ambCol.value.copy(SU.skyAmbC.value);
    }
  };
})();
