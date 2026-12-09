// 豪邸: 陸地A・港町のいちばんガラス寄りの空き区画（砂浜のとなり）に建てる 3階建て + 屋上
//  - 買うまでは「売地」の看板だけ。ECON.PRICE を払うとその場に建つ
//  - 中を歩ける（床・壁・階段・屋上に当たり判定）。部屋ごとの明かりを E でつけたり消したりできる
//  - ベッドで E を押すと眠って、次の日の朝 7:00 になる
//  - 建物は敷地の中心での水平面にまっすぐ建てる。座標は x: 周方向（海の側が +）, y: 上, z: 軸方向（ガラスの端の側が +）
(function () {
  'use strict';
  const COL = window.COL, GL = COL.GL, V = COL.V, ECON = COL.ECON;
  const U0 = -1324, Z0 = 29936;                    // 建物の中心（陸地A の u, z）
  const FH = 3.6, SLAB = 0.3;                      // 階の高さ、床の厚み
  const BAND = 8.6;                                // これより北（z が大きい側）は階段の通路
  const CORR = 6.5;                                // 2・3階: これより北は廊下
  const STAIR_X = [-7, 0.5, 8], STEPS = 18, TREAD = 0.28, RISE = FH / STEPS;
  const ROOMS = ['居間', '台所・食堂', '2階の廊下', '客用寝室', '書斎', '浴室', '3階の廊下', '主寝室', 'ラウンジ', '屋上とテラス'];

  let Kit = null, sceneRef = null, Y0 = 0, TH0 = 0, E = null, UP = null, O = null;
  let signGrp = null, built = false;
  const lampU = { lampA: { value: new THREE.Vector4() }, lampB: { value: new THREE.Vector4() }, lampC: { value: new THREE.Vector4() } };
  const switches = [], beds = [], tvs = [];

  function syncLamps() {
    const l = COL.save.lamps;
    lampU.lampA.value.set(l[0], l[1], l[2], l[3]);
    lampU.lampB.value.set(l[4], l[5], l[6], l[7]);
    lampU.lampC.value.set(l[8], l[9], 0, 0);
  }

  // ================= 材料 =================
  const VS = GL.VS_HEAD + `
    attribute vec4 iparm;           // x: 模様, y: 乱数の種, z: 明かりの部屋を直接指定（部屋番号 + 1。0 なら場所から決める）, w: 光る強さ
    varying vec3 vWorld, vLocal, vN, vNL, vCol;
    varying vec4 vParm;
    void main() {
      mat4 im = mat4(1.0);
      #ifdef USE_INSTANCING
        im = instanceMatrix;
      #endif
      vec3 sc = vec3(length(im[0].xyz), length(im[1].xyz), length(im[2].xyz));
      vec4 lp = im * vec4(position, 1.0);
      vLocal = lp.xyz;
      vNL = normalize(mat3(im) * (normal / (sc * sc)));
      vec4 wp = modelMatrix * lp;
      vWorld = wp.xyz;
      vN = normalize(mat3(modelMatrix) * vNL);
      vCol = vec3(1.0);
      #ifdef USE_INSTANCING_COLOR
        vCol = instanceColor;
      #endif
      #ifdef USE_COLOR
        vCol = color;
      #endif
      vParm = iparm;
      vec4 mvPosition = viewMatrix * wp;
      gl_Position = projectionMatrix * mvPosition;` + GL.VS_TAIL + `
    }`;
  // 模様: 0 無地 / 1 床と天井（上面は部屋に合わせて板張り・タイル・石） / 2 タイル / 3 照明（その部屋の明かりで光る） / 4 いつも光る / 5 本棚
  const FS = GL.FS_HEAD + GL.COMMON + GL.NOISE2 + GL.SHADOW + COL.FURN.GLSL + `
    uniform vec4 lampA, lampB, lampC;
    varying vec3 vWorld, vLocal, vN, vNL, vCol;
    varying vec4 vParm;
    float lampOf(float i) {
      if (i < 3.5) return i < 0.5 ? lampA.x : i < 1.5 ? lampA.y : i < 2.5 ? lampA.z : lampA.w;
      if (i < 7.5) return i < 4.5 ? lampB.x : i < 5.5 ? lampB.y : i < 6.5 ? lampB.z : lampB.w;
      return i < 8.5 ? lampC.x : lampC.y;
    }
    // その場所がどの部屋か（外なら -1）
    float roomAt(vec3 q) {
      if (abs(q.x) > 16.0 || abs(q.z) > 11.0 || q.y < 0.0 || q.y > 10.8) return -1.0;
      float f = floor(q.y / 3.6);
      if (f < 0.5) return (q.x > 3.1 && q.z < 6.5) ? 1.0 : 0.0;
      if (f < 1.5) return q.z > 6.5 ? 2.0 : (q.x < -5.2 ? 3.0 : (q.x < 5.2 ? 4.0 : 5.0));
      return q.z > 6.5 ? 6.0 : (q.x < 0.0 ? 7.0 : 8.0);
    }
    void main() {
      #include <logdepthbuf_fragment>
      vec3 N = normalize(vN), NL = normalize(vNL);
      if (!gl_FrontFacing) { N = -N; NL = -NL; }
      float room = vParm.z > 0.5 ? vParm.z - 1.0 : roomAt(vLocal + NL * 0.08);
      float lamp = room < -0.5 ? 0.0 : lampOf(room);
      int pat = int(vParm.x + 0.5);
      vec3 base = vCol * (0.95 + 0.10 * vnoise(vLocal.xz * 0.9 + vLocal.y * 1.7 + vParm.y));
      float top = step(0.5, NL.y);
      float fk = clamp(1.0 - (fwidth(vLocal.x) + fwidth(vLocal.z) + fwidth(vLocal.y)) * 5.0, 0.0, 1.0);   // 近いほど 1（細かい線を描く）
      float gloss = 0.0, metal = 0.0, shin = 30.0, sheen = 0.0;
      if (pat == 1 && top > 0.5) {
        if (room < -0.5) {
          // 屋上とテラス: 石張り
          vec2 g = abs(fract(vLocal.xz / 1.2) - 0.5) * 1.2;
          base = vec3(0.72, 0.71, 0.68) * (0.92 + 0.14 * hash(floor(vLocal.xz / 1.2 - 0.5)))
               * (1.0 - 0.28 * fk * (1.0 - smoothstep(0.0, 0.03, 0.6 - max(g.x, g.y))));
        } else if (abs(room - 1.0) < 0.5 || abs(room - 5.0) < 0.5) {
          // 台所と浴室: タイル
          vec2 g = abs(fract(vLocal.xz / 0.6) - 0.5) * 0.6;
          base = vec3(0.86, 0.87, 0.88) * (0.95 + 0.08 * hash(floor(vLocal.xz / 0.6 - 0.5)))
               * (1.0 - 0.30 * fk * (1.0 - smoothstep(0.0, 0.015, 0.3 - max(g.x, g.y))));
        } else {
          // 板張りの床
          float row = floor(vLocal.z / 0.16), off = hash(vec2(row, 3.0)) * 2.0;
          float seg = floor((vLocal.x + off) / 1.8);
          vec2 e = vec2(fract(vLocal.z / 0.16), fract((vLocal.x + off) / 1.8));
          float gap = 1.0 - step(0.05, e.x) * step(0.008, e.y);
          base = vec3(0.60, 0.42, 0.27) * (0.80 + 0.35 * hash(vec2(row, seg))) * (1.0 - 0.30 * gap * fk);
        }
      } else if (pat == 2) {
        vec2 p = top > 0.5 ? vLocal.xz : vec2(vLocal.x + vLocal.z, vLocal.y);
        vec2 g = abs(fract(p / 0.3) - 0.5) * 0.3;
        base *= (0.94 + 0.10 * hash(floor(p / 0.3 - 0.5))) * (1.0 - 0.25 * fk * (1.0 - smoothstep(0.0, 0.012, 0.15 - max(g.x, g.y))));
      } else if (pat == 5 && top < 0.5) {
        // 本棚: 色とりどりの背表紙と棚板
        vec2 p = vec2(vLocal.x + vLocal.z, vLocal.y);
        float shelf = step(0.06, fract(p.y / 0.36));
        vec2 id = vec2(floor(p.x / 0.055), floor(p.y / 0.36));
        vec3 book = 0.30 + 0.45 * cos(6.2831853 * (hash(id) + vec3(0.0, 0.33, 0.67)));
        base = mix(vCol, mix(vCol * 0.6, book, step(fract(p.y / 0.36), 0.80 + 0.14 * hash(id + 7.0))), shelf * fk);
      } else if (pat >= 10) {
        furnLook(pat, vLocal, NL, fk, vParm.y, base, gloss, metal, shin, sheen);
      }
      vec3 light;
      if (room < -0.5) {
        vec3 up = normalize(vec3(-vWorld.xy, 1e-3)), ld = sunDirAt(vWorld);
        light = ambCol * (0.76 + 0.24 * dot(N, up)) + sunCol * max(dot(N, ld), 0.0) * shadowAt(vWorld, N, 0.4);
        // 屋上とテラスの明かり
        float nearLamp = min(1.0, step(10.6, vLocal.y) + step(15.9, vLocal.x) * step(vLocal.y, 1.3));
        light += lampC.y * nearLamp * vec3(1.0, 0.82, 0.58) * 0.45 * (0.3 + 0.7 * night);
      } else {
        light = (ambCol * 0.55 + sunCol * 0.18) * (0.85 + 0.15 * NL.y) + lamp * vec3(1.0, 0.88, 0.70) * (0.58 + 0.14 * NL.y);
      }
      vec3 col = base * light;
      if (pat >= 10) {
        vec3 Vv = normalize(cameraPosition - vWorld), upw = normalize(vec3(-vWorld.xy, 1e-3));
        col = furnSpec(col, base, N, Vv, upw, light, lamp * vec3(1.0, 0.88, 0.70) * 0.8 + ambCol * 0.2, sunDirAt(vWorld), sunCol * (room < -0.5 ? 1.0 : 0.4), gloss, metal, shin, sheen);
        if (pat == 16) col = base * light * 0.5 + base * lamp * 1.3;
        else if (pat == 17) col = base * (1.1 + 0.5 * vnoise(vec2(vLocal.x * 14.0, vLocal.y * 6.0 - time * 5.0)));
        else if (pat == 18) col = mix(base * light * 0.5, ambCol * 1.1 + sunCol * 0.2 + lamp * 0.3, 0.3);
      }
      if (pat == 3) col = base * light * 0.5 + lamp * vec3(1.0, 0.93, 0.78) * 1.5;
      else if (pat == 4) col = base * light * 0.6 + base * vParm.w * (0.4 + 0.8 * night);
      gl_FragColor = vec4(col, 1.0);
      #include <fog_fragment>
    }`;
  // ガラス（窓・手すり）と水面（プール・ジャグジー・浴槽）
  const GFS = GL.FS_HEAD + GL.COMMON + GL.NOISE2 + `
    uniform vec4 lampC;
    varying vec3 vWorld, vLocal, vN, vNL, vCol;
    varying vec4 vParm;
    void main() {
      #include <logdepthbuf_fragment>
      vec3 N = normalize(vN), Vv = normalize(cameraPosition - vWorld);
      float fres = 0.05 + 0.95 * pow(1.0 - abs(dot(N, Vv)), 4.0);
      vec3 sky = ambCol * 1.25 + sunCol * 0.35;
      #ifdef USE_FOG
        sky = fogColor;
      #endif
      vec3 col; float a;
      if (vParm.x > 0.5) {
        float w = 0.90 + 0.10 * sin(vLocal.x * 2.5 + time * 1.5) * sin(vLocal.z * 2.1 - time * 1.2);
        vec3 base = vec3(0.10, 0.58, 0.76) * w * (ambCol * 0.92 + sunCol * 0.68 + lampC.y * vec3(0.32, 0.74, 0.86) * (0.45 + 0.65 * night) + vec3(0.10, 0.24, 0.30));
        if (vParm.x > 1.5) {
          float b1 = smoothstep(0.62, 0.92, vnoise(vLocal.xz * 7.5 + vec2(time * 0.9, -time * 0.7)));
          float b2 = smoothstep(0.68, 0.94, vnoise(vLocal.xz * 15.0 + vec2(-time * 1.3, time * 1.1)));
          float foam = clamp(b1 * 0.55 + b2 * 0.70, 0.0, 1.0);
          base = mix(base + vec3(0.08, 0.24, 0.32), vec3(0.92, 0.98, 1.0), foam * 0.52);
          col = mix(base, sky, fres * 0.45);
          a = clamp(0.56 + 0.28 * fres + foam * 0.24, 0.0, 0.92);
        } else {
          col = mix(base, sky, fres * 0.55);
          a = 0.54 + 0.32 * fres;
        }
      } else {
        col = mix(vCol * 0.25 * (ambCol + sunCol * 0.3), sky, fres);
        a = 0.10 + 0.55 * fres;
      }
      gl_FragColor = vec4(col, a);
      #include <fog_fragment>
    }`;

  // ================= 建てる =================
  function build() {
    if (built) return;
    built = true;
    const bag = new Kit.Bag(), glass = new Kit.Bag();
    const WALL = [0.95, 0.94, 0.91], INNER = [0.93, 0.91, 0.87], FRAME = [0.16, 0.17, 0.19], STONE = [0.62, 0.61, 0.58], WOOD = [0.48, 0.33, 0.22];
    const CEIL = [0.95, 0.95, 0.94], GTINT = [0.55, 0.75, 0.85];
    let seed = 0;
    const m16 = function (x0, x1, y0, y1, z0, z1) { return [x1 - x0, 0, 0, 0, 0, y1 - y0, 0, 0, 0, 0, z1 - z0, 0, (x0 + x1) / 2, y0, (z0 + z1) / 2, 1]; };
    // 箱を置く。pat: 模様, room: 明かりの部屋を直接指定するとき, glow: 光る強さ
    const B = function (x0, x1, y0, y1, z0, z1, col, pat, room, glow) {
      bag.addM('box', m16(x0, x1, y0, y1, z0, z1), col, pat || 0, (seed++) % 97, room === undefined ? 0 : room + 1, glow || 0);
    };
    const C = function (kind, x, y, z, d, h, col, pat, room, glow) {       // 円柱・半球（dome は h が高さ）
      bag.addM(kind, [d, 0, 0, 0, 0, kind === 'dome' ? h * 2 : h, 0, 0, 0, 0, d, 0, x, y, z, 1], col, pat || 0, (seed++) % 97, room === undefined ? 0 : room + 1, glow || 0);
    };
    const G = function (x0, x1, y0, y1, z0, z1, water) { glass.addM('box', m16(x0, x1, y0, y1, z0, z1), GTINT, water === true ? 1 : (water || 0), 0, 0, 0); };
    // 当たり判定（箱）
    const S = function (x0, x1, y0, y1, z0, z1) { Kit.addSolid(0, U0 + x0, U0 + x1, Z0 + z0, Z0 + z1, Y0 + y0, Y0 + y1); };
    const BS = function (x0, x1, y0, y1, z0, z1, col, pat, room, glow) { B(x0, x1, y0, y1, z0, z1, col, pat, room, glow); S(x0, x1, y0, y1, z0, z1); };

    // 壁。axis 'x': x 方向に a0〜a1 へ延び、厚みは z の c0〜c1。axis 'z' はその逆。
    // ops: 開口 { a0, a1, sill: 下端, head: 上端（どちらも壁の下からの高さ）, door: 通れるか }
    const wall = function (axis, c0, c1, a0, a1, yb, yt, ops, col) {
      const put = function (p0, p1, y0, y1, c, d0, d1) {
        if (p1 - p0 < 1e-3 || y1 - y0 < 1e-3) return;
        const e0 = d0 === undefined ? c0 : d0, e1 = d1 === undefined ? c1 : d1;
        if (axis === 'x') B(p0, p1, y0, y1, e0, e1, c); else B(e0, e1, y0, y1, p0, p1, c);
      };
      const sol = function (p0, p1, y0, y1) {
        if (p1 - p0 < 1e-3 || y1 - y0 < 1e-3) return;
        if (axis === 'x') S(p0, p1, y0, y1, c0, c1); else S(c0, c1, y0, y1, p0, p1);
      };
      let cur = a0;
      (ops || []).slice().sort(function (p, q) { return p.a0 - q.a0; }).forEach(function (op) {
        put(cur, op.a0, yb, yt, col); sol(cur, op.a0, yb, yt);
        const lo = yb + (op.sill || 0), hi = yb + op.head;
        put(op.a0, op.a1, yb, lo, col);
        put(op.a0, op.a1, hi, yt, col);
        if (op.door) sol(op.a0, op.a1, hi, yt);
        else {
          sol(op.a0, op.a1, yb, yt);
          const cm = (c0 + c1) / 2;
          if (axis === 'x') G(op.a0, op.a1, lo, hi, cm - 0.02, cm + 0.02); else G(cm - 0.02, cm + 0.02, lo, hi, op.a0, op.a1);
        }
        // 枠と方立て（壁より少し出す）
        const f0 = c0 - 0.025, f1 = c1 + 0.025, t = 0.07;
        put(op.a0, op.a0 + t, lo, hi, FRAME, f0, f1);
        put(op.a1 - t, op.a1, lo, hi, FRAME, f0, f1);
        put(op.a0 + t, op.a1 - t, hi - t, hi, FRAME, f0, f1);
        if (!op.door) {
          put(op.a0 + t, op.a1 - t, lo, lo + t, FRAME, f0, f1);
          const n = Math.ceil((op.a1 - op.a0) / 2.6);
          for (let k = 1; k < n; k++) { const m = op.a0 + (op.a1 - op.a0) * k / n; put(m - t / 2, m + t / 2, lo + t, hi - t, FRAME, f0, f1); }
        }
        cur = op.a1;
      });
      put(cur, a1, yb, yt, col); sol(cur, a1, yb, yt);
    };
    const W = function (a0, a1, sill, head) { return { a0: a0, a1: a1, sill: sill, head: head }; };
    const D = function (a0, a1, head) { return { a0: a0, a1: a1, head: head, door: true }; };

    // ---- 土台とテラス、プール ----
    BS(-17, 16, -4, 0, -12, 12, STONE, 1);
    BS(16, 19, -4, 0, -10, 10, STONE, 1); BS(27, 31, -4, 0, -10, 10, STONE, 1);
    BS(19, 27, -4, 0, -10, -6, STONE, 1); BS(19, 27, -4, 0, 6, 10, STONE, 1);
    BS(19, 27, -4, -1.2, -6, 6, [0.55, 0.80, 0.88], 2);                      // プールの底
    BS(19, 20.6, -1.2, -0.8, -6, -3.2, [0.55, 0.80, 0.88], 2);               // 水中の階段（3段で楽に出入り）
    BS(19, 20.0, -0.8, -0.4, -6, -3.2, [0.55, 0.80, 0.88], 2);
    G(19, 27, -0.24, -0.20, -6, 6, 1);                                       // 水面
    if (COL.addPool) COL.addPool({ i: 0, shape: 'box', u0: U0 + 19, u1: U0 + 27, z0: Z0 - 6, z1: Z0 + 6, yBot: Y0 - 1.2, yWat: Y0 - 0.22, name: 'テラスプール' });
    // テラスの手すり（ガラス）
    [[31, 31.08, -10, 10], [16, 31, -10.08, -10], [16, 31, 10, 10.08]].forEach(function (q) {
      G(q[0], q[1], 0, 1.1, q[2], q[3]); S(q[0], q[1], 0, 3.5, q[2], q[3]);   // 判定はジャンプで越えられない高さ
      B(q[0] - 0.02, q[1] + 0.02, 1.1, 1.15, q[2] - 0.02, q[3] + 0.02, FRAME);
    });
    for (let k = 0; k < 2; k++) {                                            // テラスの灯り
      const z = k ? 9.4 : -9.4;
      B(30.3, 30.5, 0, 1.5, z - 0.1, z + 0.1, FRAME);
      B(30.2, 30.6, 1.5, 1.9, z - 0.2, z + 0.2, [1, 0.9, 0.7], 3, 9);
    }
    // 玄関前: ポーチと階段、ひさし
    BS(-3, 3, -4, 0, -14, -12, STONE, 1);
    for (let k = 1; k <= 9; k++) BS(-3, 3, -4, -0.17 * k, -14 - 0.32 * k, -14 - 0.32 * (k - 1), STONE, 1);
    BS(-2.8, 2.8, 2.95, 3.12, -13.8, -11, FRAME);
    B(-2.6, -2.4, 0, 2.95, -13.6, -13.4, FRAME); B(2.4, 2.6, 0, 2.95, -13.6, -13.4, FRAME);
    B(-2.2, 2.2, 2.9, 2.95, -13.5, -11.2, [1, 0.92, 0.75], 3, 0);
    // 開いたままの玄関ドア
    B(1.3, 1.36, 0, 2.5, -10.7, -9.5, WOOD);

    // ---- 外壁（3階ぶん） ----
    const south = [[W(-14.5, -2.6, 0.3, 2.9), D(-1.3, 1.3, 2.5), W(2.6, 14.5, 0.3, 2.9)],
                   [W(-14.5, -6.5, 0.9, 2.8), W(-4, 4, 0.9, 2.8), W(6.5, 14.5, 0.9, 2.8)],
                   [W(-14.5, -1.5, 0.3, 2.9), W(1.5, 14.5, 0.3, 2.9)]];
    const east = [[W(-9.5, -3.2, 0.3, 2.9), D(-2.2, 0.2, 2.5), W(1.2, 6, 0.3, 2.9)],
                  [W(-9.5, 5.8, 0.9, 2.8)],
                  [W(-9.5, 6, 0.2, 2.9), W(7.2, 10.2, 0.9, 2.8)]];
    const west = [[W(-9.5, -4.5, 0.9, 2.8)], [W(-8, 4, 0.9, 2.8)], [W(-8, -4.5, 0.9, 2.8), W(1, 5, 0.9, 2.8)]];
    const north = [[W(3, 14, 1.0, 2.8)], [W(-14, -8, 1.0, 2.8), W(7, 14, 1.0, 2.8)], [W(-14, -0.5, 1.0, 2.8)]];
    for (let f = 0; f < 3; f++) {
      const yb = f * FH, yt = yb + FH;
      wall('x', -11, -10.7, -16, 16, yb, yt, south[f], WALL);
      wall('x', 10.7, 11, -16, 16, yb, yt, north[f], WALL);
      wall('z', 15.7, 16, -10.7, 10.7, yb, yt, east[f], WALL);
      wall('z', -16, -15.7, -10.7, 10.7, yb, yt, west[f], WALL);
      // 階の境目の帯
      if (f > 0) {
        B(-16.06, 16.06, yb - 0.3, yb, -11.06, -11, FRAME); B(-16.06, 16.06, yb - 0.3, yb, 11, 11.06, FRAME);
        B(16, 16.06, yb - 0.3, yb, -11, 11, FRAME); B(-16.06, -16, yb - 0.3, yb, -11, 11, FRAME);
      }
    }
    // ---- 床（2階・3階・屋上）。階段の上は吹き抜け ----
    for (let lv = 1; lv <= 3; lv++) {
      const yt = lv * FH, yb = yt - SLAB, hx0 = STAIR_X[lv - 1] - 0.3, hx1 = STAIR_X[lv - 1] + STEPS * TREAD;
      BS(-15.7, 15.7, yb, yt, -10.7, BAND, CEIL, 1);
      BS(-15.7, hx0, yb, yt, BAND, 10.7, CEIL, 1);
      BS(hx1, 15.7, yb, yt, BAND, 10.7, CEIL, 1);
      if (lv < 3) {
        // 吹き抜けの手すり
        G(hx0, hx1, yt, yt + 1.1, BAND - 0.08, BAND - 0.02); S(hx0 - 0.1, hx1, yt, yt + 1.1, BAND - 0.1, BAND);
        B(hx0 - 0.1, hx1, yt + 1.1, yt + 1.15, BAND - 0.1, BAND, FRAME);
        G(hx0 - 0.08, hx0 - 0.02, yt, yt + 1.1, BAND, 10.7); S(hx0 - 0.1, hx0, yt, yt + 1.1, BAND, 10.7);
        B(hx0 - 0.1, hx0, yt + 1.1, yt + 1.15, BAND, 10.7, FRAME);
      }
    }
    // ---- 階段 3本（北の壁ぞいに、1階→2階→3階→屋上と順に東へずれていく） ----
    for (let s = 0; s < 3; s++) for (let k = 1; k <= STEPS; k++) {
      const x0 = STAIR_X[s] + (k - 1) * TREAD;
      BS(x0, x0 + TREAD, s * FH, s * FH + k * RISE, BAND, 10.7, k % 2 ? WOOD : [0.52, 0.36, 0.24]);
    }
    // ---- 屋上: 立ち上がりの壁と、階段の出口の小屋 ----
    const RY = 3 * FH;
    wall('x', -11, -10.7, -16, 16, RY, RY + 1.1, null, WALL);
    wall('z', 15.7, 16, -10.7, 10.7, RY, RY + 1.1, null, WALL);
    wall('z', -16, -15.7, -10.7, 10.7, RY, RY + 1.1, null, WALL);
    wall('x', 10.7, 11, -16, 7.4, RY, RY + 1.1, null, WALL);
    wall('x', 10.7, 11, 13.34, 16, RY, RY + 1.1, null, WALL);
    // 屋上の縁の柵は、ジャンプでも越えられないよう高く判定する（外壁の判定は 1.1m までなので、その上に重ねる）
    S(-16, 16, RY + 1.1, RY + 3.5, -11, -10.7); S(-16, 16, RY + 1.1, RY + 3.5, 10.7, 11);
    S(15.7, 16, RY + 1.1, RY + 3.5, -11, 11); S(-16, -15.7, RY + 1.1, RY + 3.5, -11, 11);
    wall('x', 10.7, 11, 7.4, 13.34, RY, RY + 2.6, null, WALL);
    wall('x', BAND - 0.2, BAND, 7.4, 13.04, RY, RY + 2.6, [W(8.6, 11.8, 1.0, 2.2)], WALL);
    wall('z', 7.4, 7.6, BAND, 10.7, RY, RY + 2.6, null, WALL);
    BS(7.2, 13.7, RY + 2.6, RY + 2.8, BAND - 0.4, 11.2, FRAME);
    B(13.1, 13.5, RY + 2.5, RY + 2.6, 9.3, 10.0, [1, 0.92, 0.75], 3, 9);
    // 屋上の灯り・寝いす・ジャグジー・テーブル
    [[-15.85, -10.85], [0, -10.85], [15.85, -10.85], [-15.85, 10.85], [15.85, 10.85], [-15.85, 0], [15.85, 0]].forEach(function (q) {
      B(q[0] - 0.14, q[0] + 0.14, RY + 1.1, RY + 1.5, q[1] - 0.14, q[1] + 0.14, [1, 0.9, 0.7], 3, 9);
    });
    // 屋上の丸いジャグジー（中が空洞で歩いて入れる: 階段ステップ・大理石の丸い縁・水色タイルの底・泡立つ半透明の湯・水中ジェット灯）
    {
      const jx = -10, jz = -5, NR = 20, RR = 1.94, T = 0.28, JH = 0.72;
      C('cyl', jx, RY, jz, 3.88, 0.06, [0.52, 0.80, 0.88], 2);
      BS(jx + 1.95, jx + 2.65, RY, RY + 0.34, jz - 1.0, jz + 1.0, [0.88, 0.88, 0.86], 1);
      for (let k = 0; k < NR; k++) {
        const a = (k + 0.5) / NR * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), L = 2 * Math.PI * RR / NR + 0.07;
        bag.addM('box', [-sn * L, 0, c * L, 0, 0, JH, 0, 0, -c * T, 0, -sn * T, 0, jx + c * RR, RY, jz + sn * RR, 1], [0.92, 0.92, 0.90], 1, (seed++) % 97, 0, 0);
      }
      for (let k = 0; k < 6; k++) {
        const a = k / 6 * Math.PI * 2;
        C('cyl', jx + Math.cos(a) * 1.75, RY + 0.28, jz + Math.sin(a) * 1.75, 0.14, 0.08, [0.45, 0.90, 1.0], 4, 9, 0.9);
      }
      glass.addM('cyl', [3.62, 0, 0, 0, 0, 0.02, 0, 0, 0, 0, 3.62, 0, jx, RY + 0.62, jz, 1], GTINT, 2, 0, 0, 0);
      if (COL.addPool) COL.addPool({ i: 0, shape: 'cyl', cu: U0 + jx, cz: Z0 + jz, r: 1.82, yBot: Y0 + RY + 0.06, yWat: Y0 + RY + 0.62, name: '屋上ジャグジー' });
    }
    C('cyl', -4, RY + 0.72, 2, 0.08, 1.9, FRAME); C('cone', -4, RY + 2.3, 2, 3.6, 0.7, [0.90, 0.30, 0.25]);

    // ---- 間仕切り ----
    wall('z', 3.0, 3.2, -10.7, CORR, 0, 3.3, [D(-3, 0, 2.6)], INNER);
    wall('x', CORR - 0.1, CORR + 0.1, -15.7, 15.7, FH, FH + 3.3, [D(-11.8, -10, 2.3), D(-0.9, 0.9, 2.3), D(9.7, 11.5, 2.3)], INNER);
    wall('z', -5.3, -5.1, -10.7, CORR - 0.1, FH, FH + 3.3, null, INNER);
    wall('z', 5.1, 5.3, -10.7, CORR - 0.1, FH, FH + 3.3, null, INNER);
    wall('x', CORR - 0.1, CORR + 0.1, -15.7, 15.7, 2 * FH, 2 * FH + 3.3, [D(-9.3, -7.5, 2.3), D(9.7, 11.5, 2.3)], INNER);
    wall('z', -0.1, 0.1, -10.7, CORR - 0.1, 2 * FH, 2 * FH + 3.3, null, INNER);

    // ---- 天井の照明 ----
    const lampAt = function (f, x, z) { B(x - 0.5, x + 0.5, f * FH + 3.3 - 0.07, f * FH + 3.3, z - 0.5, z + 0.5, [1, 0.95, 0.85], 3); };
    [[0, -10, -5], [0, -10, 2], [0, -3, -5], [0, -3, 2], [0, -12, 8.2], [0, 9, 8.2], [0, 9, -6], [0, 9, 1],
     [1, -10, 7.5], [1, -1, 7.5], [1, 10, 7.5], [1, -10.5, -2], [1, 0, -2], [1, 10.5, -2],
     [2, -10, 7.5], [2, -1, 7.5], [2, 10, 7.5], [2, -8, -5], [2, -8, 2], [2, 8, -5], [2, 8, 2]].forEach(function (q) { lampAt(q[0], q[1], q[2]); });

    // ---- 明かりのスイッチ（壁の小さな板） ----
    const sw = function (room, x, y, z) {
      B(x - 0.07, x + 0.07, y - 0.1, y + 0.1, z - 0.07, z + 0.07, [0.96, 0.96, 0.94]);
      switches.push({ room: room, p: [x, y, z] });
    };
    sw(0, 1.7, 1.25, -10.68); sw(1, 3.22, 1.25, -3.5);
    sw(2, -2.5, FH + 1.25, CORR + 0.12); sw(3, -9.8, FH + 1.25, CORR - 0.12); sw(4, 1.1, FH + 1.25, CORR - 0.12); sw(5, 11.7, FH + 1.25, CORR - 0.12);
    sw(6, 3, 2 * FH + 1.25, CORR + 0.12); sw(7, -7.3, 2 * FH + 1.25, CORR - 0.12); sw(8, 11.7, 2 * FH + 1.25, CORR - 0.12);
    sw(9, 13.1, RY + 1.25, BAND - 0.22); sw(9, 15.68, 1.25, 0.6);

    // ================= 家具（Blender で作った形。js/furniture.js） =================
    const fb = new COL.FURN.Bag(COL.FURN.PAL_HOME, 'iparm');
    const F = function (name, x, y, z, ry, opt, solid) {
      const r = fb.put(name, x, y, z, ry, opt);
      if (r && solid !== false) r.boxes.forEach(function (b) { S(b[0], b[1], b[2], b[3], b[4], b[5]); });
      return r;
    };
    const P = Math.PI, H2 = P / 2, F2 = FH, F3 = 2 * FH, CEIL_H = 3.3;
    const bedAt = function (x, y, z) { F('bed', x, y, z, H2); beds.push({ p: [x, y + 0.6, z] });
      for (let sd = -1; sd <= 1; sd += 2) { F('nightstand', -15.4, y, z + sd * 1.62, H2); F('tableLamp', -15.4, y + 0.64, z + sd * 1.62, 0, { s: 0.85 }, false); } };
    // ---- 1階 居間: テレビ（西の壁）・ソファ・ひじ掛け椅子・低いテーブル・暖炉・本棚・グランドピアノ・柱時計 ----
    B(-14.6, -8.6, 0, 0.02, -3.4, 3.4, [0.55, 0.30, 0.28], 10);                                      // 敷物
    F('tvConsole', -15.45, 0, 0, H2, { s: [1.2, 1, 1] });
    tvs.push({ id: 'home', a: F('tv', -15.62, 1.6, 0, H2, { s: 1.7 }, false).anchor('screen'), ny: H2, p: [-12.0, 0], r: 3.6, y: 0 });
    F('speaker', -15.4, 0, -1.65, H2); F('speaker', -15.4, 0, 1.65, H2);
    F('sofa', -10.3, 0, 0, -H2);
    F('armchair', -12.9, 0, -2.6, 0.2); F('armchair', -12.9, 0, 2.6, P - 0.2);
    F('coffeeTable', -12.9, 0, 0, H2);
    F('sideTable', -10.3, 0, -1.9, 0); F('tableLamp', -10.3, 0.57, -1.9, 0, { s: 0.85 }, false);
    F('sideTable', -10.3, 0, 1.9, 0); F('plantSmall', -10.3, 0.57, 1.9, 0, null, false);
    F('fireplace', 3.0, 0, 3.5, -H2);
    F('artFrame', 2.98, 1.95, 3.5, -H2, { s: 1.3 }, false);
    F('chesterfield', -0.4, 0, 3.5, H2);
    F('bookshelf', 2.82, 0, 5.4, -H2); F('bookshelf', 2.82, 0, -5.0, -H2); F('bookshelf', 2.82, 0, -6.25, -H2);
    F('piano', -4.5, 0, -6.8, 0.15);
    F('clock', -8.4, 0, 8.25, P);
    F('plantFig', -14.6, 0, 9.4, 0); F('plantPalm', 1.6, 0, -9.6, 0.7); F('plantFig', -15.0, 0, -9.8, 2.0);
    F('standLamp', -15.1, 0, 3.4, 0);
    // ---- 1階 台所・食堂: 壁ぎわの台所・冷蔵庫・アイランドと椅子・下がる灯り・丸い食卓・酒の棚 ----
    F('kitchenRun', 3.53, 0, 2.2, H2);
    F('fridge', 3.58, 0, 4.95, H2);
    F('espresso', 3.42, 0.92, 3.62, H2, { s: 0.9 }, false);
    F('island', 7.6, 0, 0.8, H2);
    for (let k = 0; k < 3; k++) { F('barStool', 8.6, 0, 0.0 + k * 0.8, -H2); F('pendant', 7.6, CEIL_H, 0.0 + k * 0.8, 0, { s: 0.7 }, false); }
    F('roundDining', 11.4, 0, -6.2, 0);
    for (let k = 0; k < 6; k++) { const a = k / 6 * 2 * P + 0.3; F('diningChair', 11.4 + Math.sin(a) * 1.05, 0, -6.2 + Math.cos(a) * 1.05, a + P); }
    F('chandelierS', 11.4, CEIL_H, -6.2, 0, null, false);
    F('vaseFlowers', 11.4, 0.76, -6.2, 0, { s: 0.8 }, false);
    F('wineRack', 15.45, 0, 8.6, -H2);
    F('plantPalm', 14.8, 0, -9.8, 0);
    // ---- 2階 客用寝室: ベッド・そで机・たんす・鏡台・ひじ掛け椅子 ----
    bedAt(-14.45, F2, -2.0);
    F('wardrobe', -7.4, F2, -10.38, 0);
    F('dresser', -13.6, F2, 6.1, P);
    F('armchair', -7.2, F2, 3.6, -2.4); F('standLamp', -6.0, F2, 5.4, 0);
    // ---- 2階 書斎: 窓ぎわの机・事務の椅子・画面、壁いっぱいの本棚、革のソファ、地球儀 ----
    F('desk', 0, F2, -9.6, 0); F('officeChair', 0, F2, -8.5, P); F('computer', 0, F2 + 0.76, -9.6, 0, null, false);
    for (let k = 0; k < 9; k++) { const z = -5.4 + k * 1.22; F('bookshelf', -4.9, F2, z, H2); F('bookshelf', 4.9, F2, z, -H2); }
    F('chesterfield', 0, F2, 4.6, P); F('coffeeTable', 0, F2, 3.1, 0); F('globe', -3.4, F2, -8.6, 0.5);
    F('standLamp', 3.6, F2, -9.2, 0);
    // ---- 2階 浴室: 置き型の浴槽・2つの鉢の洗面台・トイレ・洗濯機2台・鉢植え ----
    //  トイレは西の壁（書斎との壁。東の壁は窓）。2倍の大きさの便器を黒い漆の袖壁で囲み、両わきにゴムの木。天井の下にホログラムのクラゲ（js/holojelly.js）
    // 置き型の浴槽（中に入って入浴可能・半透明のお湯つき）
    F('bathtub', 13.4, F2, -9.4, 0, null, false);
    S(12.75, 14.05, F2, F2 + 0.12, -9.70, -9.10);
    G(12.68, 14.12, F2 + 0.45, F2 + 0.47, -9.70, -9.10, 2);
    if (COL.addPool) COL.addPool({ i: 0, shape: 'box', u0: U0 + 12.65, u1: U0 + 14.15, z0: Z0 - 9.75, z1: Z0 - 9.05, yBot: Y0 + F2 + 0.12, yWat: Y0 + F2 + 0.47, name: 'バスタブ入浴中' });
    F('vanity', 8.0, F2, -10.42, 0);
    const wc = F('toilet', 5.6, F2, -1.5, H2);
    F('plantFig', 5.66, F2, -2.8, 0.4); F('plantFig', 5.66, F2, -0.2, 2.1);
    F('washer', 15.38, F2, 1.6, -H2); F('washer', 15.38, F2, 2.25, -H2);
    F('plantPalm', 6.2, F2, 5.4, 0, { s: 0.9 });
    // ---- 3階 主寝室: ベッド・そで机・たんす・テレビ（仕切りの壁）・安楽椅子 ----
    bedAt(-14.45, F3, -2.2);
    F('wardrobe', -1.75, F3, -10.38, 0, { s: [1.4, 1, 1] });
    F('tvConsole', -0.33, F3, -2.2, -H2);
    tvs.push({ id: 'home2', a: F('tv', -0.13, F3 + 1.45, -2.2, -H2, { s: 1.2 }, false).anchor('screen'), ny: -H2, p: [-3.0, -2.2], r: 2.6, y: F3 });
    F('loungeChair', -11.0, F3, 4.2, P - 0.6); F('standLamp', -12.3, F3, 5.6, 0);
    F('plantFig', -1.2, F3, 5.6, 0);
    // ---- 3階 ラウンジ: バー（酒の棚・背の高い椅子）、ビリヤード台と灯り、革のソファ、運動の器具、マッサージ椅子 ----
    for (let k = 0; k < 3; k++) F('wineRack', 2.6 + k * 1.4, F3, -10.48, 0);
    for (let k = 0; k < 3; k++) F('barStool', 2.8 + k * 1.2, F3, -7.6, P);
    F('poolTable', 7.6, F3, 0.6, 0);
    for (let k = -1; k <= 1; k++) F('pendant', 7.6 + k * 0.9, F3 + CEIL_H, 0.6, 0, { s: 0.7 }, false);
    F('chesterfield', 14.4, F3, -4.2, -H2); F('coffeeTable', 12.9, F3, -4.2, H2);
    F('armchair', 11.5, F3, -6.0, 0.9); F('armchair', 11.5, F3, -2.4, P - 0.9);
    F('treadmill', 14.3, F3, 3.6, -H2); F('exerciseBike', 14.5, F3, 5.6, H2);
    F('weightRack', 6.6, F3, 6.1, P); F('weightBench', 6.6, F3, 4.7, H2);
    F('massageChair', 12.1, F3, 5.6, P);
    F('plantPalm', 1.0, F3, 5.5, 0);
    // ---- 屋上: 寝椅子・丸いテーブルと椅子・望遠鏡 ----
    for (let k = 0; k < 4; k++) F('chaise', 5 + k * 2.4, RY, -8.6, P);
    F('roundDining', -4, RY, 2, 0, { s: [1.0, 1, 1.0] });
    for (let k = 0; k < 4; k++) { const a = k / 4 * 2 * P + P / 4; F('diningChair', -4 + Math.sin(a) * 1.05, RY, 2 + Math.cos(a) * 1.05, a + P); }
    F('telescope', 2, RY, 8, 0.8);
    // ---- テラス（プールの横）: 寝椅子 ----
    for (let k = 0; k < 3; k++) F('chaise', 29.0, 0, -4 + k * 4, -H2);
    // ---- まとめて描く ----
    const mat = GL.material(VS, FS, null, {}), gmat = GL.material(VS, GFS, null, { transparent: true, depthWrite: false, side: THREE.DoubleSide });
    for (const k in lampU) { mat.uniforms[k] = lampU[k]; gmat.uniforms[k] = lampU[k]; }
    const grp = new THREE.Group();
    grp.matrixAutoUpdate = false;
    grp.matrix.set(E[0], UP[0], 0, O[0], E[1], UP[1], 0, O[1], E[2], UP[2], 1, O[2], 0, 0, 0, 1);
    bag.build(grp, true, { box: mat, cyl: mat, dome: mat, cone: mat });
    const n0 = grp.children.length;
    glass.build(grp, false, { box: gmat, cyl: gmat });
    for (let k = n0; k < grp.children.length; k++) grp.children[k].renderOrder = 3;
    const fmat = GL.material(VS, FS, null, { vertexColors: true });
    for (const k in lampU) fmat.uniforms[k] = lampU[k];
    const fmesh = new THREE.Mesh(fb.build(), fmat);
    fmesh.layers.enable(1);
    grp.add(fmesh);
    sceneRef.add(grp);
    grp.updateMatrixWorld(true);
    // テレビの画面（動画）。居間と主寝室。E でつけたり消したりする（js/tv.js）
    tvs.forEach(function (t) {
      const a = t.a, off = 0.002;
      COL.addTV(grp, t.id, a[3], a[4], [a[0] + Math.sin(t.ny) * off, a[1], a[2] + Math.cos(t.ny) * off], t.ny, V.add(O, V.add(V.mul(E, a[0]), V.add(V.mul(UP, a[1]), [0, 0, a[2]]))));
    });
    // トイレの真ん中の上、天井のすぐ下に浮かぶホログラムのクラゲ
    if (COL.HOLOJELLY && wc) { const a = wc.anchor('holo'); COL.HOLOJELLY.add(grp, [a[0], a[1] + CEIL_H - 0.005, a[2]], H2, 0.2); }
    syncLamps();
  }

  // ================= 売地の看板 =================
  function buildSign() {
    const cv = document.createElement('canvas');
    cv.width = 1024; cv.height = 512;
    const c = cv.getContext('2d');
    c.fillStyle = '#f7f5ee'; c.fillRect(0, 0, 1024, 512);
    c.fillStyle = '#c62828'; c.fillRect(0, 0, 1024, 150);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#fff'; c.font = 'bold 118px sans-serif'; c.fillText('売　地', 512, 78);
    c.fillStyle = '#222'; c.font = 'bold 54px sans-serif'; c.fillText('豪邸 建設用地（3階建て・屋上つき）', 512, 215);
    c.fillStyle = '#c62828'; c.font = 'bold 100px sans-serif'; c.fillText(COL.fmtCr(ECON.PRICE), 512, 330);
    c.fillStyle = '#333'; c.font = '40px sans-serif'; c.fillText('海と宇宙が見える角地 ／ E キーで購入', 512, 440);
    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 8;
    const su = -1358, sz = 29892, th = COL.landTheta(0, su), f = COL.frameAt(th), g = COL.groundH(th, sz), p = COL.toWorld(th, sz, g);
    const k = Math.SQRT1_2, X = [(0 - f.east[0]) * k, (0 - f.east[1]) * k, k], Yv = f.up, Zv = V.cross(X, Yv);
    signGrp = new THREE.Group();
    signGrp.matrixAutoUpdate = false;
    signGrp.matrix.set(X[0], Yv[0], Zv[0], p[0], X[1], Yv[1], Zv[1], p[1], X[2], Yv[2], Zv[2], p[2], 0, 0, 0, 1);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 3.6), new THREE.MeshBasicMaterial({ map: tex }));
    board.position.set(0, 3.9, 0.09);
    const dark = COL.objectMaterial(0x3a3d42);
    const back = new THREE.Mesh(new THREE.BoxGeometry(7.5, 3.9, 0.16), dark);
    back.position.set(0, 3.9, 0);
    signGrp.add(board); signGrp.add(back);
    for (let s = -1; s <= 1; s += 2) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.25, 6.4, 0.25), dark);
      post.position.set(s * 3.2, 2.2, -0.2);
      signGrp.add(post);
    }
    sceneRef.add(signGrp);
    signGrp.updateMatrixWorld(true);
    signGrp.userData.pos = COL.toWorld(th, sz, g + 1.5);
  }

  // 世界の位置 → 建物の座標
  function toLocal(w) {
    const d = V.sub(w, O);
    return [V.dot(d, E), V.dot(d, UP), d[2]];
  }

  COL.buildMansion = function (scene) {
    Kit = COL.CityKit; sceneRef = scene;
    TH0 = COL.landTheta(0, U0);
    // 床の高さ: 敷地でいちばん高い地面より少し上
    let mx = -1e9;
    for (let x = -17; x <= 31; x += 2) for (let z = -12; z <= 12; z += 2) mx = Math.max(mx, COL.groundH(COL.landTheta(0, U0 + x), Z0 + z));
    Y0 = mx + 0.3;
    const f = COL.frameAt(TH0);
    E = f.east; UP = f.up; O = COL.toWorld(TH0, Z0, Y0);
    syncLamps();
    if (COL.save.owned) build(); else buildSign();
  };

  // セーブデータを選んだあと: そのデータの状態（建っているか・明かり）に合わせる
  //  （起動時は売地の看板で作っておく。一度建てた家は、そのページでは消さない）
  COL.syncMansion = function () {
    if (COL.save.owned && !built) { if (signGrp) { sceneRef.remove(signGrp); signGrp = null; } build(); }
    syncLamps();
  };

  // H キー: 自宅（買う前は売地の看板の前）へ移動
  COL.goHome = function (p, at) {
    let u, z, fw;
    if (at && COL.save.owned) {
      const a = (at[3] || 0) * Math.PI / 180, th = COL.landTheta(0, U0 + at[0]), np = COL.createPlayer(th, Z0 + at[2], Y0 + (at[1] || 0) + 0.05);
      p.pos = np.pos; p.vel = [0, 0, 0]; p.up = np.up; p.fwd = V.norm(V.add(V.mul(E, Math.sin(a)), [0, 0, Math.cos(a)])); p.pitch = 0; p.fly = false;
      COL.stepPlayer(p, {}, 0);
      return;
    }
    if (COL.save.owned) { u = U0; z = Z0 - 34; fw = [0, 0, 1]; }
    else { u = -1358 - 9; z = 29892 - 9; const f = COL.frameAt(COL.landTheta(0, u)); fw = V.norm([f.east[0], f.east[1], 1]); }
    const th = COL.landTheta(0, u), np = COL.createPlayer(th, z, COL.groundH(th, z) + 0.1);
    p.pos = np.pos; p.vel = [0, 0, 0]; p.up = np.up; p.fwd = fw; p.pitch = COL.save.owned ? 0.12 : 0.1; p.fly = false;
    COL.stepPlayer(p, {}, 0);
  };

  function buy() {
    COL.save.money -= ECON.PRICE; COL.save.owned = true;
    COL.save.lamps[0] = 1;
    COL.storeSave();
    if (signGrp) { sceneRef.remove(signGrp); signGrp = null; }
    build();
    COL.toast('豪邸が建ちました！\n玄関は道路の側です。明かりのスイッチとベッドは E キーで使えます\n（H キーでいつでも自宅へ戻れます）', 9);
  }

  // 眠る: 暗くなる → 時刻を進める（0時をまたげば日付も進む） → 明るくなる
  //  wake: 7 = 次の朝、18 = 夜のはじまり（日の入り）
  function sleep(wake) {
    COL.fadeThen(function () {
      COL.setClock(wake);
      COL.toast(wake === 7 ? 'おはようございます\n' + COL.save.day + ' 日目の朝 7:00'
                           : 'よく眠れました\n' + COL.save.day + ' 日目の夕方 18:00　これから夜です', 5);
    }, 700);
  }

  COL.inMansion = function (pos) {
    if (!built || !COL.save.owned || !pos) return false;
    const e = toLocal(pos);
    return Math.abs(e[0]) <= 18 && Math.abs(e[2]) <= 13 && e[1] >= -0.5 && e[1] <= 14.5;
  };

  // 毎フレーム。use: E キー, alt: Q キー。戻り値 { text: 案内の文, used: E を使ったか }
  COL.updateMansion = function (dt, p, use, alt) {
    if (COL.isFading()) return { text: '', used: false };
    if (COL.pilot || COL.ride || COL.driving || COL.onTrain) return { text: '', used: false };
    if (!COL.save.owned) {
      if (!signGrp || V.len(V.sub(p.pos, signGrp.userData.pos)) > 20) return { text: '', used: false };
      const lack = ECON.PRICE - COL.save.money;
      if (lack > 0) return { text: '売地: 豪邸の建設用地 ' + COL.fmtCr(ECON.PRICE) + '　（あと ' + COL.fmtCr(lack) + ' 足りません。宇宙港の採掘船で稼げます）', used: false };
      if (use) { buy(); return { text: '', used: true }; }
      return { text: 'E: この土地に豪邸を建てる（' + COL.fmtCr(ECON.PRICE) + '）', used: false };
    }
    const e = toLocal(COL.eyePos(p));
    if (Math.abs(e[0]) > 40 || Math.abs(e[2]) > 30 || e[1] < -3 || e[1] > 18) return { text: '', used: false };
    // 明かりのスイッチ
    let best = null, bd = 1.9;
    for (let k = 0; k < switches.length; k++) {
      const s = switches[k], d = Math.hypot(e[0] - s.p[0], e[1] - s.p[1], e[2] - s.p[2]);
      if (d < bd) { bd = d; best = s; }
    }
    if (best) {
      const on = COL.save.lamps[best.room];
      if (use) { COL.save.lamps[best.room] = on ? 0 : 1; syncLamps(); COL.storeSave(); return { text: '', used: true }; }
      return { text: 'E: ' + ROOMS[best.room] + 'の明かりを' + (on ? '消す' : 'つける'), used: false };
    }
    // テレビ（居間のテレビ前〜ソファ・主寝室のテレビ前〜ベッドの足もと）
    for (let k = 0; k < tvs.length; k++) {
      const t = tvs[k];
      if (e[1] < t.y || e[1] > t.y + FH) continue;
      const ax = t.a[0], az = t.a[2], bx = t.p[0], bz = t.p[1];
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
      const u = l2 > 1e-6 ? Math.max(0, Math.min(1, ((e[0] - ax) * dx + (e[2] - az) * dz) / l2)) : 0;
      const d = Math.hypot(e[0] - (ax + dx * u), e[2] - (az + dz * u));
      if (d > Math.max(t.r, 3.0)) continue;
      const on = COL.tvOn(t.id);
      if (use) { COL.setTV(t.id, !on); return { text: '', used: true }; }
      return { text: 'E: テレビを' + (on ? '消す' : 'つける') + '　Y: ネットを見る', used: false, fade: on };     // fade: 見ている間の案内は、じっとしていると消す（app.js）
    }
    // ベッド
    for (let k = 0; k < beds.length; k++) {
      const b = beds[k];
      if (Math.hypot(e[0] - b.p[0], e[2] - b.p[2]) > 2.4 || Math.abs(e[1] - 1.7 - (b.p[1] - 0.6)) > 1.2) continue;
      if (use) { sleep(7); return { text: '', used: true }; }
      if (alt) { sleep(18); return { text: '', used: true }; }
      return { text: 'ベッド　E: 朝 7:00 まで眠る　／　Q: 夜のはじまり（18:00）まで眠る', used: false };
    }
    // プール・屋上ジャグジー・バスタブに入っているとき: E で湯船に浸かる／立ち上がる
    if (p.inPool) {
      if (use) { p.soak = !p.soak; return { text: '', used: true }; }
      return { text: p.inPool.name + '　E: ' + (p.soak ? '立ち上がる' : '湯船に浸かる') + '（Shift で深く潜る）', used: false };
    }
    return { text: '', used: false };
  };
})();
