// 宇宙船アクアリス号の形と見た目（動かす仕組みは js/starship.js）
//  - 船の座標: x = 横, y = 上, z = 前（船首が +z、船尾が -z）。原点は海面の高さ
//  - 外の形は「ガラスの球（楕円体）」と「流線形の本体」を、継ぎ目なくなめらかにつないだ一つの殻
//    ・球の前の下側（ビーチと遠浅の海の下）と、前の端（ビーチの上の入り江）は本体の金属
//    ・そこから斜めの継ぎ目で、球の上の大部分と、深い海の下（底）はガラスに変わる
//  - 球の中は海とビーチ。ビーチの奥の壁（本体の後ろの面）の自動ドアから本体の1階へ
//  - 本体は2階建て
//    1階: 吹き抜けの大広間（左右の大階段・シャンデリア）、ラウンジとバー、主寝室と浴室（ジャグジー）、採掘艇の格納庫
//    2階: 吹き抜けを囲む回廊と展望ラウンジ、ダイニング、書斎と星図、ブリッジ（頭上はガラス）
//  - 外から見る面と中から見る面は別に作る（どちらも片面だけ描く）。ガラスは両面
(function () {
  'use strict';
  const COL = window.COL, V = COL.V, TAU = Math.PI * 2;
  const SK = COL.SHIPK = COL.SHIPK || {};
  const clamp = function (x, a, b) { return Math.min(b, Math.max(a, x)); };
  const smooth = function (a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const sq = function (x) { return x * x; };
  const f = function (x) { return (+x).toFixed(4); };                 // GLSL に埋める数

  // ================= 寸法 =================
  // ガラスの球（楕円体）: 横の半径 SA・高さの半径 SB・前後の半径 SC、中心 (0, SYC, SZC)
  const SA = 84, SB = 40, SC = 92, SYC = 10, SZC = -42;
  const BY = 0;
  // 本体の後ろの壁（ビーチの奥）。ビーチ側の面が DOOR_Z、部屋の側の面が IN_Z
  const DOOR_Z = 40, WALL_T = 0.8, IN_Z = DOOR_Z + WALL_T, DOOR_PZ = DOOR_Z + WALL_T / 2;
  const FL1 = 2, CE1 = 10, FL2 = 11, CE2 = 19, DOOR_TOP = 6.5, DOOR_HW = 3.6;
  const Z_STERN = SZC - SC, Z_BOW = 240, ZB0 = -12;
  const HT = 1.6, KBL = 6, NTOP = 2.8, NBOT = 2.4;                     // 外板の厚さ・つなぎ目の丸み・断面の角ばり（上・下）
  const SEAM = { y0: -2, z0: 18, y1: 34, z1: 32 };                      // 上の継ぎ目（ガラスと金属の境）
  const HOLE = { x: 14, z1: 62 };                                       // 吹き抜け（|x| < 14, DOOR_Z < z < 62）
  const Z1_END = 230, Z2_END = 226;                                     // 1階・2階の前の端
  const WIN1 = [3.2, 8.8], WIN2 = [12.2, 18.2], WIN_Z0 = DOOR_Z + 3, WIN1_Z1 = 227, WIN2_Z1 = 209, SCREEN_Z0 = 194, SCREEN_Z1 = 232;
  const LS = 6;                                                         // 天井の灯りの間隔
  // 2階の乗員の個室（書斎の両わきの窓ぎわ。|x| > x、z0 から幅 w を n 室）と船長室（右の前。x > x0、z0〜z1、zb より前は寝室）
  const CAB = { x: 44, z0: 102, w: 10, n: 6, door: [7.0, 9.2], dh: 3.0 };
  const SUITE = { x0: 24, z0: 162, z1: 194, zb: 180, door: [32.4, 35.6], dh: 3.6 };
  const ENG = { x: 62, y: -8, z0: 34, z1: 162, r: 8.6 };                // 両わきのエンジン
  // 海底の高さ: ドアの前のビーチ（y = 2）→ 波打ちぎわ → ひざの深さの浅瀬 → サンゴの斜面 → 深い所（底はガラス）
  const SAND = [[2.0, 33, 24], [1.6, 24, 12], [9, 14, -6], [12, -2, -22], [12, -18, -34]];
  const sandY = function (z) { let y = 2; for (let k = 0; k < SAND.length; k++) y -= SAND[k][0] * smooth(SAND[k][1], SAND[k][2], z); return y; };
  Object.assign(SK, { BY: BY, SA: SA, SB: SB, SC: SC, SYC: SYC, SZC: SZC, FL1: FL1, CE1: CE1, FL2: FL2, CE2: CE2, DOOR_TOP: DOOR_TOP, DOOR_Z: DOOR_Z,
                      DOOR_PZ: DOOR_PZ, IN_Z: IN_Z, WALL_T: WALL_T, Z_STERN: Z_STERN, Z_BOW: Z_BOW, HOLE: HOLE, Z1_END: Z1_END, Z2_END: Z2_END, ENG: ENG,
                      ROOF: CE2 + 6 });

  // ---- ガラスの球 ----
  function shellLow(x, z) { const r2 = sq(x / SA) + sq((z - SZC) / SC); return r2 >= 1 ? SYC : SYC - SB * Math.sqrt(1 - r2); }
  function shellHigh(x, z) { const r2 = sq(x / SA) + sq((z - SZC) / SC); return r2 >= 1 ? SYC : SYC + SB * Math.sqrt(1 - r2); }
  function floorY(x, z) { return Math.max(shellLow(x, z), sandY(z)); }
  const glassK = function (x, z) { return smooth(-0.3, 0.3, shellLow(x, z) - sandY(z)); };
  function domeVal(x, y, z, m) { m = m || 0; return sq(x / (SA - m)) + sq((y - SYC) / (SB - m)) + sq((z - SZC) / (SC - m)); }
  // 上の継ぎ目の z（高さ y の所で。これより後ろがガラス）
  function seamZ(y) {
    if (y < SEAM.y0) return SEAM.z0 + (SEAM.y0 - y) * 3;
    const u = clamp((y - SEAM.y0) / (SEAM.y1 - SEAM.y0), 0, 1);
    return SEAM.z0 + (SEAM.z1 - SEAM.z0) * (1 - (1 - u) * (1 - u));
  }
  // 殻の上の点がガラスか（> 0 ならガラス。砂より下と、継ぎ目より前は金属）
  const glassG = function (x, y, z) { return Math.min(y - sandY(z) - 0.25, seamZ(y) - z); };

  // ---- 本体: 側面の上の線 T・下の線 B・いちばん広い所の半分の幅 W（z ごと）。断面は超楕円 ----
  const NOSE_Z = 170, YN = 6;                                          // 船首の丸みの始まりと、船首の先の高さ
  function noseK(z) { const u = clamp((z - NOSE_Z) / (Z_BOW - NOSE_Z), 0, 1); return Math.sqrt(Math.max(0, 1 - u * u)); }
  function bodyW(z) {
    if (z >= 120) { const u = clamp((z - 120) / (Z_BOW - 120), 0, 1); return 66 * Math.pow(Math.max(0, 1 - Math.pow(u, 2.2)), 0.6); }
    return 66 - 11 * smooth(120, 40, z) - 17 * smooth(40, 12, z);
  }
  function bodyT(z) { const t = 27 - 4.5 * smooth(40, 205, z) - 20 * smooth(38, 8, z); return YN + (t - YN) * noseK(z); }
  function bodyB(z) { const b = -20 + 6 * smooth(40, 205, z); return YN + (b - YN) * noseK(z); }
  function bodyYB(z) { const T = bodyT(z), B = bodyB(z); return B + 0.62 * (T - B); }          // いちばん広い所の高さ
  // 断面の中か（1 未満なら中）。ins: 内側へのずれ（外板の厚さなど）
  function secF(x, y, z, ins) {
    const W = bodyW(z) - ins, yb = bodyYB(z), T = bodyT(z) - ins, B = bodyB(z) + ins;
    if (W <= 0 || T <= yb || B >= yb) return 9;
    const up = y >= yb, n = up ? NTOP : NBOT, H = up ? T - yb : yb - B;
    return Math.pow(Math.abs(x) / W, n) + Math.pow(Math.abs(y - yb) / H, n);
  }
  // 部屋の内側の壁の、高さ y での半分の幅
  function xIn(y, z) {
    const T0 = bodyT(z), B0 = bodyB(z), yb = B0 + 0.62 * (T0 - B0), W = bodyW(z) - HT, T = T0 - HT, B = B0 + HT;
    if (W <= 0 || y >= T || y <= B) return 0;
    const up = y >= yb, n = up ? NTOP : NBOT, H = up ? T - yb : yb - B;
    return W * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(y - yb) / H, n)), 1 / n);
  }
  // 断面の超楕円の上の点（角度 phi: -π/2 = 下 〜 π/2 = 上、右側）
  function secPoint(phi, z, ins) {
    const W = bodyW(z) - ins, yb = bodyYB(z), up = phi >= 0, n = up ? NTOP : NBOT, H = up ? bodyT(z) - ins - yb : yb - bodyB(z) - ins;
    return [W * Math.pow(Math.abs(Math.cos(phi)), 2 / n), yb + Math.sign(phi) * H * Math.pow(Math.abs(Math.sin(phi)), 2 / n)];
  }
  function secPhi(y, z, ins) {
    const yb = bodyYB(z), up = y >= yb, n = up ? NTOP : NBOT, H = up ? bodyT(z) - ins - yb : yb - bodyB(z) - ins;
    return Math.sign(y - yb) * Math.asin(Math.pow(Math.min(1, Math.abs(y - yb) / H), n / 2));
  }

  // ---- 外の殻: 中心の線 (0, centerY(z)) から見た半径を、ドームと本体のなめらかな大きい方にする ----
  function centerY(z) { const yb = bodyYB(Math.max(z, ZB0)); return yb + (SYC - yb) * smooth(20, -40, z); }
  function domeRay(th, z) {
    const w = (z - SZC) / SC;
    if (Math.abs(w) >= 1) return -1e9;
    const k = Math.sqrt(1 - w * w), a = SA * k, b = SB * k, o = centerY(z) - SYC, dx = Math.sin(th), dy = Math.cos(th);
    const C0 = sq(o / b) - 1;
    if (C0 >= 0) return -1e9;
    const A = sq(dx / a) + sq(dy / b), B = 2 * o * dy / (b * b);
    return (-B + Math.sqrt(B * B - 4 * A * C0)) / (2 * A);
  }
  function bodyRay(th, z) {
    if (z < ZB0 || z > Z_BOW) return -1e9;
    const yc = centerY(z), dx = Math.sin(th), dy = Math.cos(th);
    if (secF(0, yc, z, 0) >= 1) return -1e9;
    let lo = 0, hi = 150;
    for (let i = 0; i < 34; i++) { const m = (lo + hi) / 2; if (secF(m * dx, yc + m * dy, z, 0) < 1) lo = m; else hi = m; }
    return lo;
  }
  const smax = function (a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };
  // 半径の表: z は両端ほど細かく、角度 th（0 = 真上、π/2 = +x）は 192 等分
  const NTH = 192, ZS = [], RU = new Float32Array(321 * NTH);
  (function () {
    const n = 320;
    for (let i = 0; i <= n; i++) { const t = i / n, s = 0.5 - 0.5 * Math.cos(Math.PI * t); ZS.push(Z_STERN + (Z_BOW - Z_STERN) * (0.4 * t + 0.6 * s)); }
    for (let i = 0; i <= n; i++) for (let j = 0; j < NTH; j++) {
      const th = j / NTH * TAU;
      RU[i * NTH + j] = Math.max(0, smax(domeRay(th, ZS[i]), bodyRay(th, ZS[i]), KBL));
    }
  })();
  function zIndex(z) {
    let lo = 0, hi = ZS.length - 1;
    if (z <= ZS[0]) return [0, 0];
    if (z >= ZS[hi]) return [hi - 1, 1];
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ZS[m] <= z) lo = m; else hi = m; }
    return [lo, (z - ZS[lo]) / (ZS[lo + 1] - ZS[lo])];
  }
  // 外の殻の半径（角度 th・z の所。中心は (0, centerY(z))）
  function hullR(th, z) {
    const zi = zIndex(z), i = zi[0], t = zi[1];
    let a = th / TAU * NTH; a = ((a % NTH) + NTH) % NTH;
    const j = Math.floor(a), u = a - j, j1 = (j + 1) % NTH;
    const r0 = RU[i * NTH + j] * (1 - u) + RU[i * NTH + j1] * u, r1 = RU[(i + 1) * NTH + j] * (1 - u) + RU[(i + 1) * NTH + j1] * u;
    return r0 * (1 - t) + r1 * t;
  }
  // 船の外の点 lp（船の座標）を、殻とエンジンの外へ押し出す（m: 余裕）。押したら true
  function hullPush(lp, m) {
    const x = lp[0], y = lp[1], z = lp[2];
    let hit = false;
    if (z > Z_STERN - m && z < Z_BOW + m) {
      const zc = clamp(z, Z_STERN, Z_BOW), yc = centerY(zc), dy = y - yc, rho = Math.hypot(x, dy);
      const th = Math.atan2(x, dy), r = hullR(th, zc) + m;
      const endD = Math.min(z - Z_STERN, Z_BOW - z);
      if (rho < r && endD > -m) {
        // 両端の近くは前後へ、ほかは横へ（中心から外へ）押す
        if (endD < m * 0.6 && rho < m) lp[2] = z < 0 ? Z_STERN - m : Z_BOW + m;
        else { const k = r / Math.max(rho, 1e-3); lp[0] = rho < 1e-3 ? 0 : x * k; lp[1] = rho < 1e-3 ? yc + r : yc + dy * k; }
        hit = true;
      }
    }
    for (let sd = -1; sd <= 1; sd += 2) {
      const ex = lp[0] - sd * ENG.x, ey = lp[1] - ENG.y, rr = Math.hypot(ex, ey);
      if (lp[2] > ENG.z0 - m && lp[2] < ENG.z1 + m && rr < ENG.r + m) {
        const k = (ENG.r + m) / Math.max(rr, 1e-3); lp[0] = sd * ENG.x + ex * k; lp[1] = ENG.y + ey * k; hit = true;
      }
    }
    return hit;
  }
  // 本体の部屋: 階 d（1, 2）の、z の所で歩ける半分の幅（足もとから頭まで）。0 なら歩けない
  function deckHalf(d, z) {
    const fl = d === 1 ? FL1 : FL2, zEnd = d === 1 ? Z1_END : Z2_END;
    if (z < IN_Z || z > zEnd) return 0;
    return Math.max(0, Math.min(xIn(fl + 0.2, z), xIn(fl + 1.9, z)));
  }
  const deckTop = function (z) { return bodyT(z) - HT; };
  const holeAt = function (x, z) { return Math.abs(x) < HOLE.x && z < HOLE.z1 && z > DOOR_Z; };
  // 船の中か（ガラスの球の中・本体の部屋の中）
  function insideShip(x, y, z) {
    if (z < DOOR_Z) return domeVal(x, y, z, 0) < 1;
    return z < Z1_END && y > FL1 - 1 && y < Math.min(CE2 + 0.5, deckTop(z)) && Math.abs(x) < xIn(clamp(y, FL1, CE2), z);
  }
  Object.assign(SK, { shellLow: shellLow, shellHigh: shellHigh, sandY: sandY, floorY: floorY, glassK: glassK, domeVal: domeVal, glassG: glassG,
                      bodyW: bodyW, bodyT: bodyT, bodyB: bodyB, xIn: xIn, centerY: centerY, hullR: hullR, hullPush: hullPush, deckHalf: deckHalf,
                      deckTop: deckTop, holeAt: holeAt, insideShip: insideShip });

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
  // 格子状の面。P[i][j] の位置、法線は格子のとなりから求め、sign で表裏を選ぶ。opt: { col(i,j,p), sty, skip(i,j), ex(i,j,p), want }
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
  const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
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
    G.sphLo = new THREE.SphereGeometry(0.5, 10, 6);
    G.dome = new THREE.SphereGeometry(0.5, 24, 8, 0, TAU, 0, Math.PI / 2);
    G.torus = new THREE.TorusGeometry(0.5, 0.06, 8, 40);
    G.ring = new THREE.TorusGeometry(0.5, 0.008, 6, 64);
    G.ringThin = new THREE.TorusGeometry(0.5, 0.012, 4, 96);
    G.oct = new THREE.OctahedronGeometry(0.5, 0);
    G.rbox = roundBox();
  }
  // 角の丸い箱（球を押し広げた形。大きさ 1）
  function roundBox() {
    const g = new THREE.SphereGeometry(0.5, 20, 14), p = g.attributes.position, e = 0.28;
    for (let i = 0; i < p.count; i++) {
      const v = [p.getX(i) * 2, p.getY(i) * 2, p.getZ(i) * 2].map(function (a) { return Math.sign(a) * Math.pow(Math.abs(a), e) * 0.5; });
      p.setXYZ(i, v[0], v[1], v[2]);
    }
    g.computeVertexNormals();
    return g;
  }
  // 半径 R・太さ t の輪（xy 面。床に寝かせるときは x 軸まわりに π/2 回す）
  const ringCache = {};
  function ringOf(R, t) { const k = R.toFixed(2) + '_' + t.toFixed(3); return ringCache[k] || (ringCache[k] = new THREE.TorusGeometry(R, t, 8, Math.max(24, Math.round(R * 14)))); }
  // よく使う置き方: 中心 (x, y, z)・大きさ (sx, sy, sz)・y 軸まわりの回転 ry
  MB.prototype.box = function (x, y, z, sx, sy, sz, col, sty, ry) { this.geo(G.box, mat(x, y, z, 0, ry || 0, 0, sx, sy, sz), col, sty); };
  MB.prototype.cyl = function (x, y, z, d, h, col, sty, rx, rz, lo) { this.geo(lo ? G.cyl8 : G.cyl, mat(x, y, z, rx || 0, 0, rz || 0, d, h, d), col, sty); };
  MB.prototype.sph = function (x, y, z, sx, sy, sz, col, sty) { this.geo(G.sph, mat(x, y, z, 0, 0, 0, sx, sy, sz), col, sty); };
  MB.prototype.rbox = function (x, y, z, sx, sy, sz, col, sty, ry) { this.geo(G.rbox, mat(x, y, z, 0, ry || 0, 0, sx, sy, sz), col, sty); };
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

  // ================= シェーダーの部品 =================
  //  船の中の物は船の座標のまま描く（ワールドへは modelMatrix = 船の位置と向き）。光の向きやカメラの位置も船の座標で渡す
  SK.near = [];                     // 船のすぐ近くでだけ描く物（サンゴ・ヤシ・植木）
  const SU = SK.U = {
    camL: { value: new THREE.Vector3() },                     // カメラの位置（船の座標）
    envSunL: { value: new THREE.Vector3(0, 0, 1) },           // 船の外の恒星の向き（船の座標）
    envSunC: { value: new THREE.Color(1, 1, 1) },
    envAmbC: { value: new THREE.Color(0.2, 0.22, 0.26) },
    skySunL: { value: new THREE.Vector3(0, 1, 0) },           // ガラスの球の中の空の太陽の向き
    skySunC: { value: new THREE.Color(1, 1, 1) },
    skyAmbC: { value: new THREE.Color(0.5, 0.55, 0.65) },
    wfogC: { value: new THREE.Color(0.05, 0.32, 0.42) },      // 海の中の色
    time: { value: 0 },
    wmode: { value: 0 },                                      // 0: 船の外, 1: 船の中の水の上, 2: 水の中
    dayK: { value: 1 },                                       // 球の中の昼の度合い
    fx: { value: 1 },
    engineK: { value: 0.3 },
    leafMap: { value: null },
    inDomeK: { value: 0 },                                    // カメラが船の中（球か本体の部屋）か
    lampK: { value: 1 },                                      // 部屋の灯りの明るさ
    lampTint: { value: new THREE.Color(1.0, 0.89, 0.74) },    // 船内ムード照明の色（操作盤で切替可能）
  };
  const COMMON = `
    uniform vec3 camL, envSunL, envSunC, envAmbC, skySunL, skySunC, skyAmbC, wfogC;
    uniform float time, wmode, dayK, inDomeK;
    float sh21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float svn(vec2 p) {
      vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(sh21(i), sh21(i + vec2(1.0, 0.0)), f.x), mix(sh21(i + vec2(0.0, 1.0)), sh21(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    float sh31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    // 水を通して見たときの色。カメラが水の中なら距離で、水の上から水中の物を見るなら水の中を通る長さで、青く霞ませる
    //  船の外から見るときは、球の中の水面より下の物を深さで霞ませる
    vec3 waterTint(vec3 col, vec3 p) {
      if (wmode < 0.5) {
        if (p.y > 0.0 || p.z > ${f(DOOR_Z)}) return col;
        vec3 q = (p - vec3(0.0, ${f(SYC)}, ${f(SZC)})) / vec3(${f(SA)}, ${f(SB)}, ${f(SC)});
        if (dot(q, q) > 0.995) return col;
        float k = 1.0 - exp(-(-p.y * 1.4 + 5.0) * 0.045);
        return mix(col * exp(-(-p.y + 4.0) * vec3(0.10, 0.035, 0.022)), wfogC, k);
      }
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
  // 球の中の空（向き d に見える色）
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
  // 形の計算（JS の関数と同じ式）
  const sandGL = SAND.map(function (s) { return ' - ' + f(s[0]) + ' * sstep(' + f(s[1]) + ', ' + f(s[2]) + ', z)'; }).join('');
  const SHAPE = `
    float sstep(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
    float sandY(float z) { return 2.0${sandGL}; }
    float seamZ(float y) {
      if (y < ${f(SEAM.y0)}) return ${f(SEAM.z0)} + (${f(SEAM.y0)} - y) * 3.0;
      float u = clamp((y - ${f(SEAM.y0)}) / ${f(SEAM.y1 - SEAM.y0)}, 0.0, 1.0);
      return ${f(SEAM.z0)} + ${f(SEAM.z1 - SEAM.z0)} * (1.0 - (1.0 - u) * (1.0 - u));
    }
    float glassG(vec3 p) { return min(p.y - sandY(p.z) - 0.25, seamZ(p.y) - p.z); }
    float noseK(float z) { float u = clamp((z - ${f(NOSE_Z)}) / ${f(Z_BOW - NOSE_Z)}, 0.0, 1.0); return sqrt(max(0.0, 1.0 - u * u)); }
    float bodyW(float z) {
      if (z >= 120.0) { float u = clamp((z - 120.0) / ${f(Z_BOW - 120)}, 0.0, 1.0); return 66.0 * pow(max(1e-5, 1.0 - pow(max(u, 1e-5), 2.2)), 0.6); }
      return 66.0 - 11.0 * sstep(120.0, 40.0, z) - 17.0 * sstep(40.0, 12.0, z);
    }
    float bodyT(float z) { float t = 27.0 - 4.5 * sstep(40.0, 205.0, z) - 20.0 * sstep(38.0, 8.0, z); return ${f(YN)} + (t - ${f(YN)}) * noseK(z); }
    float bodyB(float z) { float b = -20.0 + 6.0 * sstep(40.0, 205.0, z); return ${f(YN)} + (b - ${f(YN)}) * noseK(z); }
    float xIn(float y, float z) {
      float T0 = bodyT(z), B0 = bodyB(z), yb = B0 + 0.62 * (T0 - B0);
      float W = bodyW(z) - ${f(HT)}, T = T0 - ${f(HT)}, B = B0 + ${f(HT)};
      if (W <= 0.0 || y >= T || y <= B) return 0.0;
      float n = y >= yb ? ${f(NTOP)} : ${f(NBOT)}, H = y >= yb ? T - yb : yb - B;
      return W * pow(max(1e-5, 1.0 - pow(abs(y - yb) / H, n)), 1.0 / n);
    }
    bool holeAt(vec2 xz) { return abs(xz.x) < ${f(HOLE.x)} && xz.y < ${f(HOLE.z1)} && xz.y > ${f(DOOR_Z)}; }
    // 本体の窓（> 0: ガラスの中。値は窓の縁までの距離）
    float winMask(vec3 p) {
      float m = -9.0, za = p.z - ${f(WIN_Z0)};
      m = max(m, min(min(p.y - ${f(WIN1[0])}, ${f(WIN1[1])} - p.y), min(za, ${f(WIN1_Z1)} - p.z)));
      m = max(m, min(min(p.y - ${f(WIN2[0])}, ${f(WIN2[1])} - p.y), min(za, ${f(WIN2_Z1)} - p.z)));
      m = max(m, min(p.y - ${f(WIN2[0])}, min(p.z - ${f(SCREEN_Z0)}, ${f(SCREEN_Z1)} - p.z)));
      return m;
    }
    // 窓の桟（縦の桟は 4.5m ごと。ブリッジの頭上は真ん中にも）
    float mullion(vec3 p) {
      float q = fract(p.z / 4.5), d = min(q, 1.0 - q) * 4.5;
      if (p.z > ${f(SCREEN_Z0)} && p.y > ${f(WIN2[1])}) d = min(d, abs(p.x));
      return d;
    }
    // 本体の後ろの壁の開口（ドア・吹き抜けのガラスの壁・窓）
    bool bulkOpen(vec2 q) {
      float ax = abs(q.x);
      if (ax < ${f(DOOR_HW)} && q.y < ${f(DOOR_TOP)}) return true;
      if (ax < 13.4 && q.y > ${f(FL1 + 0.15)} && q.y < ${f(CE2 - 0.5)} && !(ax < 4.3 && q.y < ${f(DOOR_TOP + 0.6)})) return true;
      if (ax > 16.0 && ax < 33.0 && q.y > ${f(WIN1[0])} && q.y < ${f(WIN1[1])}) return true;
      if (ax > 16.0 && ax < 31.5 && q.y > ${f(WIN2[0])} && q.y < ${f(WIN2[1])}) return true;
      return false;
    }`;
  // 球の中の照明: 金属の部分（入り江の壁とひさし）や本体の後ろの壁が、空の太陽と空の光をさえぎる
  const LAMPS = [[-12, 3.0, 30.8], [12, 3.0, 30.8], [-30, 3.0, 29.5], [30, 3.0, 29.5], [0, 7.0, 37.0], [-30, 1.8, 2.0]];
  const lampGL = LAMPS.map(function (q) { return '      lamp(p, N, vec3(' + q.map(f).join(', ') + '), dif);'; }).join('\n');
  const DOMELIGHT = `
    // 点 p から向き d へ進んだとき、球の金属の部分か本体にさえぎられるか（1 = 光が届く）
    float domeVis(vec3 p, vec3 d) {
      vec3 o = (p - vec3(0.0, ${f(SYC)}, ${f(SZC)})) / vec3(${f(SA)}, ${f(SB)}, ${f(SC)}), dd = d / vec3(${f(SA)}, ${f(SB)}, ${f(SC)});
      float a = dot(dd, dd), b = dot(o, dd), c = dot(o, o) - 1.0, disc = b * b - a * c;
      if (disc < 0.0) return 1.0;
      float t = (-b + sqrt(disc)) / a;
      if (d.z > 0.0 && (${f(DOOR_Z)} - p.z) / d.z < t) return 0.0;
      vec3 h = p + d * t;
      return smoothstep(-0.8, 0.8, glassG(h));
    }
    void lamp(vec3 p, vec3 N, vec3 lp, inout vec3 dif) {
      vec3 L = lp - p; float d2 = dot(L, L); L *= inversesqrt(d2);
      dif += vec3(1.0, 0.72, 0.42) * max(dot(N, L), 0.0) * 9.0 / (d2 + 4.0);
    }
    void domeLight(vec3 p, vec3 N, vec3 Vd, float shin, out vec3 dif, out vec3 spc) {
      float sh = skySunL.y > 0.0 ? domeVis(p + N * 0.08, skySunL) : 0.0;
      float sky = mix(0.45, 1.0, domeVis(p + N * 0.08, normalize(N + vec3(0.0, 1.5, 0.0))));
      float ndl = max(dot(N, skySunL), 0.0);
      dif = skyAmbC * (0.62 + 0.30 * N.y) * sky + skySunC * ndl * sh;
      dif += (skyAmbC * 0.45 + skySunC * 0.40) * 0.42 * clamp(0.55 - 0.55 * N.y, 0.0, 1.0);      // 明るい砂と海からの照り返し
      spc = skySunC * pow(max(dot(N, normalize(skySunL + Vd)), 0.0), shin) * sh * ndl * (shin + 8.0) / 60.0;
      float nk = 1.0 - dayK;
      if (nk > 0.01) {
        vec3 l0 = dif;
${lampGL}
        dif = l0 + (dif - l0) * nk;
      }
    }`;
  // 本体の部屋の照明: 天井の格子の灯り（下向きのスポット）とシャンデリア
  const LCOL = 'lampTint';
  const ROOMLIGHT = `
    uniform vec3 chandP, lampTint;
    uniform float lampK;
    bool lightOn(vec2 q, float cy) {
      if (q.y < ${f(IN_Z + 1)}) return false;
      bool upper = cy > ${f(CE1 + 0.5)};
      if (!upper && holeAt(q)) return false;
      if (upper && q.y > ${f(SCREEN_Z0 - 1)}) return false;
      if (!upper && q.y > ${f(Z1_END - 1)}) return false;
      return abs(q.x) < xIn(cy - 0.3, q.y) - 1.6;
    }
    float ceilOf(vec3 p) { return (p.y > ${f(CE1 + 0.3)} || holeAt(p.xz)) ? ${f(CE2)} : ${f(CE1)}; }
    void roomLight(vec3 p, vec3 N, vec3 Vd, float shin, out vec3 dif, out vec3 spc) {
      dif = vec3(0.0); spc = vec3(0.0);
      float cy = ceilOf(p);
      vec2 c = floor(p.xz / ${f(LS)});
      for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
        vec2 q = (c + vec2(float(i), float(j)) + 0.5) * ${f(LS)};
        if (!lightOn(q, cy)) continue;
        vec3 L = vec3(q.x, cy - 0.15, q.y) - p; float d2 = dot(L, L); L *= inversesqrt(d2);
        float cone = smoothstep(0.84, 0.985, L.y);
        // 3×3 の灯りの外側の列は、外へ出る手前で弱めてから外す（格子の境目で光がいきなり切れて筋になるのを防ぐ）
        vec2 o = abs(q - p.xz) / ${f(LS)};
        float win = (1.0 - smoothstep(1.0, 1.5, o.x)) * (1.0 - smoothstep(1.0, 1.5, o.y));
        float a = 34.0 / (d2 + 3.0) * (0.08 + 0.92 * cone) * win;
        float nl = max(dot(N, L), 0.0);
        dif += nl * a;
        spc += pow(max(dot(N, normalize(L + Vd)), 0.0), shin) * a * nl * (shin + 8.0) / 40.0;
      }
      // シャンデリア（吹き抜けと2階だけ）
      if (holeAt(p.xz) || p.y > ${f(CE1 + 0.3)}) {
        vec3 L = chandP - p; float d2 = dot(L, L); L *= inversesqrt(d2);
        float a = 70.0 / (d2 + 8.0) * (0.15 + 0.85 * smoothstep(-0.3, 0.5, L.y)), nl = max(dot(N, L), 0.0);
        dif += nl * a * vec3(1.0, 0.92, 0.78);
        spc += pow(max(dot(N, normalize(L + Vd)), 0.0), shin) * a * nl * (shin + 8.0) / 40.0;
      }
      vec3 amb = vec3(0.14, 0.135, 0.13) + vec3(0.04) * (0.5 + 0.5 * N.y) + vec3(0.28, 0.25, 0.20) * max(-N.y, 0.0) + vec3(0.06, 0.055, 0.045) * (1.0 - abs(N.y));
      dif = (amb + dif * ${LCOL}) * lampK;
      spc *= ${LCOL} * lampK;
    }
    // 磨いた床や金に映る天井（灯りの丸い光と、シャンデリア）
    vec3 roomRefl(vec3 p, vec3 R, float rough) {
      float cy = ceilOf(p);
      vec3 c = vec3(0.10, 0.09, 0.085);
      // 上へ向かう反射に天井が映る。水平の所でいきなり切り替わらないように、なめらかに混ぜる
      float up = smoothstep(0.0, 0.1, R.y);
      float t = (cy - 0.15 - p.y) / max(R.y, 0.02);
      vec3 h = p + R * t;
      vec2 fp = fwidth(h.xz);
      vec2 q = (floor(h.xz / ${f(LS)}) + 0.5) * ${f(LS)};
      float r = 0.3 + rough * t * 0.5, d = length(h.xz - q);
      vec3 ce = mix(vec3(0.34, 0.31, 0.27), vec3(0.18, 0.16, 0.14), smoothstep(0.0, 25.0, t));
      // 灯りの丸い光。1つの画素に映る天井が光の大きさより広い所（遠く・斜め）は、ならした明るさにする（縞のちらつきを防ぐ）
      float spot = lightOn(q, cy) ? exp(-d * d / (r * r)) * 4.0 * 0.09 / (r * r) : 0.0;
      float avg = 4.0 * 0.09 * 3.1416 / ${f(LS * LS)};
      ce += ${LCOL} * mix(spot, avg, smoothstep(0.25, 1.0, max(fp.x, fp.y) / r)) * smoothstep(70.0, 20.0, t);
      c = mix(c, ce, up);
      if (holeAt(p.xz) || p.y > ${f(CE1 + 0.3)}) {
        vec3 d = chandP - p; float tc = dot(d, R);
        if (tc > 0.0) { float m2 = dot(d, d) - tc * tc, r2 = 4.0 + rough * tc * tc * 0.05; c += vec3(1.0, 0.9, 0.7) * 2.5 * exp(-m2 / r2); }
      }
      return c * lampK;
    }`;
  SK.GLSL = { COMMON: COMMON, SKY: SKY, SHAPE: SHAPE };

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
  const GRIDLINE = `
    float gridLine(vec2 p, float per, float w) {
      vec2 g = abs(fract(p / per - 0.5) - 0.5) * per;
      vec2 fw = fwidth(p) + 1e-4;
      vec2 a = (1.0 - smoothstep(vec2(w) - fw, vec2(w) + fw, g)) * clamp(w * 2.0 / fw, 0.0, 1.0);
      return max(a.x, a.y);
    }
    float lineAA(float d, float w) { float fw = fwidth(d) + 1e-4; return (1.0 - smoothstep(w - fw, w + fw, abs(d))) * clamp(w * 2.0 / fw, 0.0, 1.0); }`;
  // 部屋の中と、ガラスの球の中の物（見た目の種類 sty で描き分ける。光は場所で決まる: 本体の部屋 = 天井の灯り、球の中 = 空）
  //  0 つや消し, 1 壁（仕切り）, 2 光る物, 3 塗装, 4 つや消し（白）, 5 床（場所で 大理石・寄木・絨毯・石・格納庫）, 6 黒い金属,
  //  7 木（くるみ・チーク）, 8 画面, 9 金, 10 布・ベルベット, 11 黒い漆, 12 クロム, 13 天井, 14 水（ジャグジー）, 15 クリスタル,
  //  16 革, 18 石の外壁, 19 光るオニキス, 21 外板の内側の壁（窓を抜く）, 22 天井（窓と吹き抜けを抜く）, 23 後ろの壁の内側, 24 大理石（抜かない）, 25 額の絵
  // 画面の色は 8 ビットの段なので、広い壁のなめらかな明るさの変化が等高線のような縞に見える。画素ごとの動かない細かなざらつきを足して消す
  const DITHER = `
    vec3 dither(vec3 c) { float n = sh21(gl_FragCoord.xy) + sh21(gl_FragCoord.xy + vec2(17.31, 9.73)) - 1.0; return c + n * ${f(1.2 / 255)}; }`;
  const FS = COMMON + SKY + SHAPE + DOMELIGHT + ROOMLIGHT + COL.GL.CAUSTIC + GRIDLINE + DITHER + `
    varying vec3 vL, vN, vC;
    varying float vS;
    int floorZone(vec3 p) {
      if (p.y < ${f(CE1)}) {
        if (p.z > 171.5) return 4;
        if (p.z > 121.0 && p.z < 171.0 && p.x > 18.0) return 2;
        if (p.z > 121.0 && p.z < 171.0 && p.x < -18.0) return 3;
        return 0;
      }
      if (abs(p.x) > ${f(CAB.x + 0.2)} && p.z > ${f(CAB.z0)} && p.z < ${f(CAB.z0 + CAB.n * CAB.w)}) return 6;
      if (p.x > ${f(SUITE.x0 + 0.1)} && p.z > ${f(SUITE.z0)} && p.z < ${f(SUITE.z1)}) return p.z > ${f(SUITE.zb)} ? 7 : 1;
      if (p.z > 76.0 && p.z < 121.0) return 1;
      if (p.z > 166.0) return 5;
      if (p.z > 121.0) return 2;
      return 0;
    }
    bool woodWall(vec3 p) {
      if (p.y < ${f(CE1)}) return p.z > 76.0 && p.z < 120.0 && abs(p.x) > 24.0;
      return (p.z > 76.0 && p.z < 166.0) || (p.x > ${f(SUITE.x0)} && p.z > ${f(SUITE.z0)} && p.z < ${f(SUITE.z1)});
    }
    float fbm3(vec2 p) { return svn(p) * 0.55 + svn(p * 2.03 + 3.1) * 0.28 + svn(p * 4.11 + 7.7) * 0.17; }
    vec3 marble(vec2 q, float k) {
      vec2 id = floor(q / 1.5);
      vec2 r = q + sh21(id) * 7.0;
      float m1 = sin(r.x * 0.55 + r.y * 0.32 + 6.0 * fbm3(r * 0.22));
      float m2 = sin(r.x * -0.21 + r.y * 0.61 + 5.0 * fbm3(r * 0.31 + 4.0));
      float m3 = sin(r.x * 1.3 - r.y * 0.9 + 7.0 * fbm3(r * 0.5 + 9.0));
      float w1 = 0.05 * (0.4 + svn(r * 0.3)), v1 = 1.0 - smoothstep(0.0, w1, abs(m1)), v2 = 1.0 - smoothstep(0.0, 0.012, abs(m2)), v3 = 1.0 - smoothstep(0.0, 0.02, abs(m3));
      vec3 b = vec3(0.93, 0.93, 0.92) * (0.95 + 0.06 * fbm3(r * 0.6)) - vec3(0.05) * smoothstep(0.55, 0.9, fbm3(r * 0.12 + 2.0));
      b = mix(b, vec3(0.55, 0.56, 0.58), v1 * 0.42 * k);
      b = mix(b, vec3(0.70, 0.71, 0.72), v3 * 0.25 * k);
      return mix(b, vec3(0.80, 0.66, 0.40), v2 * 0.30 * k);
    }
    void main() {
      vec3 N = normalize(vN), Vd = normalize(camL - vL);
      int s = int(vS + 0.5);
      bool inB = vL.z > ${f(DOOR_Z + 0.3)};
      // 場所で決まる見た目（吹き抜けの中か・木の壁か・どの天井の灯りか）は、面の少し手前の点で決める
      //  （階段の端や吹き抜けの縁のように面がちょうど境目にあると、画素ごとに判定が入れ替わって砂嵐のようにちらつく）
      vec3 pc = vL + N * 0.02;
      if ((s == 21 || s == 22) && winMask(vL) > 0.0) discard;
      if ((s == 5 || s == 22) && inB && holeAt(vL.xz) && vL.y > ${f(CE1 - 0.1)} && vL.y < ${f(FL2 + 0.1)}) discard;
      if ((s == 18 || s == 23) && bulkOpen(vL.xy)) discard;
      if (s == 2) { gl_FragColor = vec4(waterTint(vC * 2.2, vL), 1.0); return; }
      if (s == 8) {
        float scan = 0.85 + 0.15 * sin(vL.y * 90.0 + time * 4.0);
        float blk = step(0.45, svn(vL.xz * 3.0 + vec2(floor(time * 2.0), 0.0)));
        gl_FragColor = vec4(vC * (0.7 + 0.8 * blk) * scan, 1.0); return;
      }
      if (s == 15) {
        float sp = sh31(floor(vL * 24.0) + floor(time * 3.0) * 0.0);
        float tw = pow(max(dot(reflect(-Vd, N), normalize(vec3(0.3, 1.0, 0.2))), 0.0), 12.0);
        float fr = pow(1.0 - abs(dot(N, Vd)), 2.0);
        vec3 c = vC * (0.30 + 0.75 * fr) + vec3(1.0, 0.95, 0.85) * (step(0.86, sp) * 1.4 + tw * 1.6);
        gl_FragColor = vec4(c * lampK, 1.0); return;
      }
      vec3 base = vC, emis = vec3(0.0);
      float shin = 24.0, ks = 0.03, metal = 0.0, gloss = 0.0, sheen = 0.0, rough = 0.5;
      float dk = clamp(1.0 - length(fwidth(vL)) * 3.0, 0.0, 1.0);          // 遠い所は細かい模様を消す
      if (s == 5 || s == 24) {
        int zone = s == 5 ? floorZone(pc) : 0;
        vec2 q = (s == 24 && abs(N.y) < 0.5) ? (abs(N.x) > abs(N.z) ? vL.zy : vL.xy) : vL.xz;     // 壁の大理石は壁の面の模様
        if (zone == 0) {
          base = marble(q, dk) * (s == 24 ? vC : vec3(1.0));
          base *= 1.0 - 0.30 * gridLine(q, 1.5, 0.005);
          gloss = 0.8; rough = 0.04; ks = 0.05; shin = 160.0;
        } else if (zone == 1) {
          vec2 id = floor(vec2(q.x / 0.22, (q.y + floor(q.x / 0.22) * 0.9) / 2.4));
          float h = sh21(id);
          base = mix(vec3(0.36, 0.22, 0.12), vec3(0.52, 0.34, 0.19), h);
          base *= 0.9 + 0.12 * sin(q.y * 9.0 + svn(q * vec2(2.0, 0.3) + id) * 8.0) * dk;
          float sx = abs(fract(q.x / 0.22) - 0.5) * 0.22, sz = abs(fract((q.y + floor(q.x / 0.22) * 0.9) / 2.4) - 0.5) * 2.4;
          base *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.006 + fwidth(q.x), 0.11 - sx)) * dk;
          base *= 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.01 + fwidth(q.y), 1.2 - sz)) * dk;
          gloss = 0.45; rough = 0.12; ks = 0.04; shin = 60.0;
        } else if (zone == 2 || zone == 5) {
          vec2 d = abs(fract(vec2(q.x + q.y, q.x - q.y) / 2.4) - 0.5);
          float pat = lineAA((d.x - 0.25) * 2.4, 0.096) + lineAA((d.y - 0.25) * 2.4, 0.096);
          base = zone == 2 ? vec3(0.10, 0.13, 0.22) : vec3(0.12, 0.13, 0.19);
          base = mix(base, vec3(0.62, 0.50, 0.30), clamp(pat, 0.0, 1.0) * 0.25 * dk) * (0.9 + 0.15 * svn(q * 9.0) * dk);
          shin = 6.0; ks = 0.0; sheen = 0.35;
        } else if (zone == 6 || zone == 7) {
          // 個室の絨毯（細かい格子の織り）と、船長室の寝室の毛足の長い絨毯
          vec2 g = abs(fract(q / 0.6) - 0.5);
          float pat = zone == 6 ? lineAA((max(g.x, g.y) - 0.42) * 0.6, 0.012) : 0.0;
          base = zone == 6 ? vec3(0.58, 0.52, 0.45) : vec3(0.80, 0.76, 0.69);
          base = mix(base, base * 0.8, pat * dk) * (0.92 + 0.12 * svn(q * 15.0) * dk);
          shin = 6.0; ks = 0.0; sheen = zone == 6 ? 0.3 : 0.6;
        } else if (zone == 3) {
          vec2 id = floor(q / 1.2);
          base = vec3(0.22, 0.23, 0.24) * (0.85 + 0.25 * sh21(id)) * (0.92 + 0.1 * svn(q * 4.0));
          base *= 1.0 - 0.5 * gridLine(q, 1.2, 0.01);
          gloss = 0.55; rough = 0.08; ks = 0.05; shin = 90.0;
        } else {
          base = vec3(0.25, 0.27, 0.29) * (0.92 + 0.1 * svn(q * 0.8));
          base *= 1.0 - 0.3 * gridLine(q, 3.0, 0.02);
          gloss = 0.3; rough = 0.2; ks = 0.04; shin = 50.0;
        }
      } else if (s == 1 || s == 21 || s == 23) {
        vec3 Na = abs(N);
        float u = Na.x > Na.z ? vL.z : vL.x;
        float fl = vL.y < ${f(CE1 + 0.5)} ? ${f(FL1)} : ${f(FL2)}, ce = vL.y < ${f(CE1 + 0.5)} && !holeAt(pc.xz) ? ${f(CE1)} : ${f(CE2)};
        if (inB && woodWall(pc) && s != 1) {
          base = vec3(0.33, 0.20, 0.11) * (0.86 + 0.2 * svn(vec2(u * 0.7, vL.y * 9.0)) * dk);
          base *= 1.0 - 0.5 * lineAA(fract(u / 1.2 + 0.5) - 0.5, 0.004);
          gloss = 0.35; rough = 0.1; ks = 0.04; shin = 70.0;
        } else {
          base = vC * (0.97 + 0.03 * svn(vec2(u, vL.y) * 2.0));
          base *= 1.0 - 0.25 * lineAA((fract(u / 2.4 + 0.5) - 0.5) * 2.4, 0.012);
          gloss = 0.18; rough = 0.2; ks = 0.04; shin = 50.0;
        }
        // 金の幅木と、天井近くの間接照明の光
        float bb = lineAA(vL.y - fl - 0.12, 0.06);
        base = mix(base, vec3(0.85, 0.66, 0.36), bb);
        if (inB) emis += ${LCOL} * smoothstep(ce - 1.6, ce - 0.05, vL.y) * 0.22 * lampK;
      } else if (s == 13 || s == 22) {
        float cyl = ceilOf(pc);
        vec2 q = (floor(vL.xz / ${f(LS)}) + 0.5) * ${f(LS)};
        float d = length(vL.xz - q);
        base = vC * (1.0 - 0.18 * gridLine(vL.xz, ${f(LS)}, 0.05)) * (1.0 - 0.10 * gridLine(vL.xz + ${f(LS / 2)}, ${f(LS / 2)}, 0.02));
        if (lightOn(q, cyl)) {
          emis += ${LCOL} * (smoothstep(0.30, 0.22, d) * 4.0 + smoothstep(1.4, 0.3, d) * 0.12) * lampK;
          base = mix(base, vec3(0.85, 0.66, 0.36), lineAA(d - 0.38, 0.045));
        }
        // 壁ぎわの光の溝
        float edge = xIn(cyl - 0.3, vL.z) - abs(vL.x);
        emis += ${LCOL} * smoothstep(2.2, 0.4, edge) * 0.35 * lampK * step(cyl - 0.5, vL.y);
        shin = 10.0; ks = 0.01;
      } else if (s == 7) {
        float g = sin((vL.x + vL.z) * 3.0 + svn(vec2(vL.x + vL.z, vL.y) * vec2(0.6, 6.0)) * 6.0);
        base = vC * (0.88 + 0.12 * g * dk);
        gloss = 0.3; rough = 0.12; ks = 0.04; shin = 70.0;
      } else if (s == 9) {
        metal = 1.0; gloss = 0.7; rough = 0.12; shin = 90.0; ks = 0.9;
      } else if (s == 10) {
        shin = 6.0; ks = 0.01; sheen = 1.3;
        base = vC * (0.93 + 0.07 * svn(vL.xz * 14.0 + vL.y * 9.0) * dk);
      } else if (s == 11) {
        gloss = 0.9; rough = 0.025; ks = 0.06; shin = 220.0;
      } else if (s == 12) {
        metal = 1.0; gloss = 0.95; rough = 0.04; shin = 160.0; ks = 0.95;
      } else if (s == 14) {
        float cs = caustic(vL.xz / 3.0, time * 0.9);
        base = vec3(0.10, 0.55, 0.62);
        emis = vec3(0.15, 0.75, 0.85) * (0.35 + 0.9 * cs) * lampK;
        gloss = 0.8; rough = 0.03; ks = 0.05; shin = 200.0;
      } else if (s == 16) {
        base = vC * (0.9 + 0.12 * svn(vL.xz * 6.0 + vL.y * 5.0) * dk);
        gloss = 0.15; rough = 0.25; ks = 0.06; shin = 30.0;
      } else if (s == 18) {
        vec2 q = vL.xy;
        base = vec3(0.90, 0.87, 0.81) * (0.93 + 0.07 * svn(q * 0.6) + 0.04 * svn(q * 5.0) * dk);
        base *= 1.0 - 0.22 * max(lineAA((fract(q.x / 3.0 + 0.5) - 0.5) * 3.0, 0.02), lineAA((fract(q.y / 1.5 + 0.5) - 0.5) * 1.5, 0.02));
        shin = 30.0; ks = 0.03;
      } else if (s == 19) {
        vec2 q = vL.xy + vL.zz;
        float t = svn(q * 0.9) * 0.6 + svn(q * 2.7) * 0.4;
        base = vC * 0.4;
        emis = vC * (0.55 + 0.9 * smoothstep(0.3, 0.8, t)) * lampK;
        gloss = 0.6; rough = 0.05; ks = 0.05; shin = 120.0;
      } else if (s == 25) {
        // 額の中の絵（宇宙の抽象画: 夜の青・青緑の雲・金の光・星）。模様は置いた場所で変わる
        vec2 q = vec2(abs(N.x) > abs(N.z) ? vL.z : vL.x, vL.y) * 0.9;
        float a = fbm3(q * 0.8), b = fbm3(q * 2.1 + 5.0), st = sh21(floor(q * 46.0));
        base = mix(vec3(0.03, 0.05, 0.16), vec3(0.08, 0.40, 0.50), smoothstep(0.32, 0.68, a));
        base = mix(base, vec3(0.92, 0.62, 0.28), smoothstep(0.58, 0.82, b) * 0.8);
        base = mix(base, vec3(0.96, 0.92, 0.84), smoothstep(0.42, 0.62, a * b * 1.5) * 0.7);
        base += vec3(0.9) * step(0.993, st) * dk;
        shin = 12.0; ks = 0.03;
      } else if (s == 3) {
        gloss = 0.4; rough = 0.08; ks = 0.08; shin = 120.0;
      } else if (s == 6) {
        gloss = 0.3; rough = 0.15; ks = 0.2; shin = 70.0;
      } else {
        shin = 16.0; ks = 0.02;
      }
      vec3 dif, spc;
      if (inB) roomLight(pc, N, Vd, shin, dif, spc); else domeLight(vL, N, Vd, shin, dif, spc);
      vec3 c = base * dif * (1.0 - metal) + spc * mix(vec3(ks), base, metal);
      if (gloss > 0.0) {
        float F = mix(ks, 1.0, pow(1.0 - max(dot(N, Vd), 0.0), 5.0));
        vec3 R = reflect(-Vd, N);
        vec3 env = inB ? roomRefl(pc, R, rough) : skyCol(R) * (0.25 + 0.75 * domeVis(vL + N * 0.1, R));
        c += env * gloss * mix(vec3(F), base, metal);
      }
      if (sheen > 0.0) c += base * dif * sheen * pow(1.0 - max(dot(N, Vd), 0.0), 2.0);
      c += emis;
      gl_FragColor = vec4(dither(waterTint(c, vL)), 1.0);
    }`;
  // 外から見る船の部品（エンジン・灯り・アンテナ）: 外の恒星と、まわりの光で照らす
  const ENVREFL = `
    vec3 envRefl(vec3 R) {
      float up = R.y * 0.5 + 0.5, sd = max(dot(R, envSunL), 0.0);
      vec3 c = envAmbC * (0.30 + 0.70 * up) * 0.85 + vec3(0.03, 0.035, 0.05) * exp(-R.x * R.x * 6.0);
      return c + envSunC * (pow(sd, 6.0) * 0.22 + pow(sd, 60.0) * 0.9 + pow(sd, 900.0) * 6.0);
    }`;
  const EXT_FS = COMMON + ENVREFL + `
    varying vec3 vL, vN, vC;
    varying float vS;
    void main() {
      vec3 N = normalize(vN), Vd = normalize(camL - vL);
      int s = int(vS + 0.5);
      if (s == 2) { gl_FragColor = vec4(vC * 2.4, 1.0); return; }
      float shin = 160.0, ks = 0.06, metal = 0.0, gloss = 0.5;
      if (s == 6) { shin = 60.0; ks = 0.25; gloss = 0.3; }
      if (s == 9 || s == 12) { metal = 1.0; shin = 120.0; ks = 0.9; gloss = 0.9; }
      float ndl = max(dot(N, envSunL), 0.0);
      vec3 H = normalize(envSunL + Vd);
      vec3 c = vC * (envAmbC * (0.55 + 0.45 * N.y) + envSunC * ndl) * (1.0 - metal);
      c += envSunC * pow(max(dot(N, H), 0.0), shin) * ndl * mix(vec3(ks), vC, metal) * (shin + 8.0) / 25.0;
      float F = mix(ks, 1.0, pow(1.0 - max(dot(N, Vd), 0.0), 5.0));
      c += envRefl(reflect(-Vd, N)) * gloss * mix(vec3(F), vC, metal);
      gl_FragColor = vec4(c, 1.0);
    }`;
  // 外の殻（ドームと本体をつないだ面）。PART 0: 金属の外板, 1: ガラスの球, 2: 本体の窓ガラス
  const HULL_VS = `
    varying vec3 vL, vN;
    void main() { vL = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const DIAGRID = `
    // ガラスの球の骨組み（斜めの格子）
    float diagrid(vec3 p) {
      float az = atan(p.x, (p.z - ${f(SZC)}) * ${f(SA / SC)}) / 6.2831853 * 36.0;
      float hv = (p.y - ${f(SYC)}) / 10.0;
      vec2 q = vec2(az + hv, az - hv);
      vec2 e = min(fract(q), 1.0 - fract(q)), fw = fwidth(q) + 1e-4;
      vec2 ln = (1.0 - smoothstep(vec2(0.006), vec2(0.006) + fw * 1.5, e)) * clamp(0.014 / fw, 0.0, 1.0);
      return max(ln.x, ln.y);
    }`;
  const HULL_FS = COMMON + SKY + SHAPE + ENVREFL + GRIDLINE + DIAGRID + `
    varying vec3 vL, vN;
    // 中から見たガラスの球: 昼は空色の膜と人工の太陽、夜は透けて星
    vec4 domeIn(vec3 p, vec3 N) {
      vec3 d = normalize(p - camL);
      float fres = pow(1.0 - abs(dot(N, d)), 3.0);
      float fr = diagrid(p) * 0.7;
      vec3 c = skyCol(d);
      float a = 0.05 + dayK * 0.30 + fres * 0.2;
      float s = max(dot(d, skySunL), 0.0);
      a = max(a, min(1.0, smoothstep(0.9993, 0.9996, s) + pow(s, 300.0) * 0.5) * step(0.0, skySunL.y));
      c += skySunC * smoothstep(0.9993, 0.9996, s) * 4.0;
      vec3 metal = vec3(0.62, 0.52, 0.38) * (skyAmbC * 0.55 + skySunC * 0.2);
      return vec4(mix(c, metal, fr), max(a, fr));
    }
    void main() {
      vec3 N = normalize(vN), Vd = normalize(camL - vL);
      float g = glassG(vL);
      bool body = vL.z > ${f(DOOR_Z + 2)};
      float w = body ? winMask(vL) : -9.0;
      bool wg = w > 0.07 && mullion(vL) > 0.11;
      #if PART == 1
        if (g <= 0.45 || body) discard;
        if (inDomeK > 0.5) {
          if (vL.y < 0.02) discard;
          gl_FragColor = domeIn(vL, N); return;
        }
        float cv = abs(dot(N, Vd)), F = 0.03 + 0.97 * pow(1.0 - cv, 5.0);
        vec3 R = reflect(-Vd, N);
        vec3 c = mix(vec3(0.02, 0.06, 0.08), envRefl(R), F);
        float a = clamp(0.08 + 0.85 * F, 0.0, 0.96);
        float fr = diagrid(vL);
        float ndl = max(dot(N, envSunL), 0.0);
        vec3 fc = vec3(0.86, 0.80, 0.68) * (envAmbC * 1.1 + envSunC * ndl) + envSunC * pow(max(dot(N, normalize(envSunL + Vd)), 0.0), 60.0) * 0.8;
        gl_FragColor = vec4(mix(c, fc, fr), max(a, fr));
      #elif PART == 2
        if (!wg) discard;
        float cv = abs(dot(N, Vd)), F = 0.04 + 0.96 * pow(1.0 - cv, 5.0);
        vec3 R = reflect(-Vd, N);
        if (gl_FrontFacing) {
          vec3 c = mix(vec3(0.012, 0.02, 0.03), envRefl(R) * 1.2, F);
          gl_FragColor = vec4(c, clamp(0.30 + 0.65 * F, 0.0, 0.97));
        } else {
          gl_FragColor = vec4(mix(vec3(0.02, 0.025, 0.03), vec3(0.25, 0.22, 0.2), F), 0.08 + 0.5 * F);
        }
      #else
        if (g > 0.45 && !body) discard;
        if (wg) discard;
        if (!gl_FrontFacing) {
          if (vL.z < ${f(DOOR_Z + 0.5)}) discard;
          // 窓の内側の縁（本体の部屋から窓ごしに見える外板の裏）
          gl_FragColor = vec4(vec3(0.20, 0.17, 0.14) * (0.7 + 0.3 * max(-N.y, 0.0)), 1.0); return;
        }
        float aa = fwidth(vL.y) + 1e-3;
        vec3 base = vec3(0.90, 0.91, 0.93);
        float boot = -10.5 + 0.02 * (vL.z - 40.0);
        float lower = smoothstep(boot + aa, boot - aa, vL.y);
        base = mix(base, vec3(0.16, 0.18, 0.23), lower);
        float metal = 0.0, shin = 220.0, ks = 0.06, gloss = 0.55;
        vec3 emis = vec3(0.0);
        // 金の細い線（喫水の上と、1階と2階の間）、継ぎ目の縁、窓枠
        float pin = lineAA(vL.y - boot - 0.35, 0.07);
        if (body) pin = max(pin, lineAA(vL.y - 10.5, 0.09) * step(vL.z, ${f(WIN1_Z1)}));
        float trim = 1.0 - smoothstep(0.32, 0.45, abs(g));
        if (body && w > -0.35) { base = vec3(0.05, 0.055, 0.065); shin = 150.0; ks = 0.08; }
        base = mix(base, vec3(0.95, 0.74, 0.40), pin);
        metal = max(pin, trim);
        base = mix(base, vec3(0.92, 0.90, 0.86), trim);
        // 外板の継ぎ目（うっすら）
        if (body || g < -0.5) base *= 1.0 - 0.10 * gridLine(vec2(vL.z, vL.y), 9.0, 0.015) * (1.0 - metal);
        // 窓の下の灯りの線（夜にきれい）
        if (body) emis += vec3(0.55, 0.85, 1.0) * lineAA(vL.y - 2.35, 0.05) * step(vL.z, 224.0) * 1.6;
        float ndl = max(dot(N, envSunL), 0.0);
        vec3 H = normalize(envSunL + Vd);
        vec3 tint = mix(vec3(ks), base, metal);
        vec3 fill = vec3(0.12, 0.125, 0.14) + envAmbC * 0.35 * max(-N.y, 0.0) + envAmbC * 0.25;
        vec3 c = base * (envAmbC * (0.55 + 0.45 * N.y) + fill + envSunC * ndl) * (1.0 - metal * 0.85);
        c += envSunC * (pow(max(dot(N, H), 0.0), shin) * (shin + 8.0) / 25.0 + pow(max(dot(N, H), 0.0), 18.0) * 0.08) * ndl * tint;
        float F = mix(0.04, 1.0, pow(1.0 - max(dot(N, Vd), 0.0), 5.0));
        c += envRefl(reflect(-Vd, N)) * gloss * mix(vec3(F), base, metal);
        // 金属の細かいきらめき（光の当たる所）
        c += envSunC * step(0.995, sh31(floor(vL * 9.0))) * pow(max(dot(N, H), 0.0), 8.0) * ndl * 0.25 * (1.0 - lower);
        gl_FragColor = vec4(c + emis, 1.0);
      #endif
    }`;
  // ガラスの球の内側の金属（入り江の壁と、ビーチの上のひさし）: チークの羽目板と白い壁、継ぎ目に沿った金の縁と灯り
  const SHELLIN_FS = COMMON + SKY + SHAPE + DOMELIGHT + GRIDLINE + DITHER + `
    varying vec3 vL, vN;
    void main() {
      if (vL.z > ${f(DOOR_Z - 0.02)}) discard;
      float g = glassG(vL);
      if (g > 0.45 || vL.y < sandY(vL.z) - 0.6) discard;
      vec3 N = normalize(vN), Vd = normalize(camL - vL);
      vec3 base; float shin = 30.0, ks = 0.04, metal = 0.0;
      vec3 emis = vec3(0.0);
      if (N.y < -0.35) {
        // ひさしの裏: チークの羽目板
        float sl = fract(vL.x / 0.42);
        base = mix(vec3(0.50, 0.33, 0.19), vec3(0.16, 0.10, 0.06), smoothstep(0.82, 0.88, sl));
        base *= 0.9 + 0.15 * svn(vec2(vL.x * 3.0, vL.z * 0.4));
      } else {
        base = vec3(0.93, 0.91, 0.87) * (1.0 - 0.15 * gridLine(vec2(vL.z + vL.x, vL.y), 4.0, 0.02));
      }
      float trim = 1.0 - smoothstep(0.30, 0.45, abs(g));
      base = mix(base, vec3(0.95, 0.74, 0.40), trim); metal = trim;
      // 継ぎ目の少し手前に、間接照明の光の帯
      float led = (1.0 - smoothstep(0.0, 0.12, abs(g + 0.85))) * step(vL.y, sandY(vL.z) + 30.0) * step(sandY(vL.z) + 0.5, vL.y);
      emis += vec3(1.0, 0.80, 0.55) * led * (0.8 + 1.6 * (1.0 - dayK));
      vec3 dif, spc;
      domeLight(vL, N, Vd, shin, dif, spc);
      vec3 c = base * dif * (1.0 - metal) + spc * mix(vec3(ks), base, metal);
      c += skyCol(reflect(-Vd, N)) * metal * base * 0.6;
      gl_FragColor = vec4(dither(waterTint(c + emis, vL)), 1.0);
    }`;
  // 球の中の床（砂とガラス）
  const BED_VS = `
    attribute float ex;
    varying vec3 vL, vN;
    varying float vG;
    void main() { vL = position; vN = normal; vG = ex; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const BED_FS = COMMON + SKY + SHAPE + DOMELIGHT + COL.GL.CAUSTIC + GRIDLINE + DIAGRID + DITHER + `
    varying vec3 vL, vN;
    varying float vG;
    void main() {
      if (vL.z > ${f(DOOR_Z)}) discard;
      #ifdef GLASS
        if (vG < 0.5 || inDomeK < 0.5 || vL.y > 0.05) discard;
        vec3 d = vL - camL;
        float dist = length(d) + 1e-3;
        float path = wmode > 1.5 ? dist : min(dist, -vL.y / max(0.05, -d.y / dist));
        float a = clamp(1.0 - exp(-path * 0.016), 0.12, 0.85);
        float fr = diagrid(vL);
        vec3 metal = waterTint(vec3(0.62, 0.58, 0.50) * (skyAmbC * 0.9 + skySunC * 0.3), vL);
        gl_FragColor = vec4(mix(wfogC * 0.9, metal, fr), max(a, fr));
      #else
        if (vG > 0.5) discard;
        vec3 N = normalize(vN), Vd = normalize(camL - vL);
        float y = vL.y;
        float dk = clamp(1.0 - length(fwidth(vL)) * 4.0, 0.0, 1.0);
        float n1 = svn(vL.xz * 0.35), n2 = svn(vL.xz * 2.1);
        vec3 sand = mix(vec3(0.86, 0.80, 0.68), vec3(0.76, 0.69, 0.56), n1) * (0.93 + 0.10 * n2 * dk);
        float rip = sin(vL.x * 1.7 + sin(vL.z * 0.45) * 2.0 + n1 * 3.0);
        sand *= 1.0 + 0.05 * rip * (1.0 - smoothstep(-0.6, -0.2, y));
        float wet = 1.0 - smoothstep(0.0, 0.55, y);
        sand = mix(sand, sand * vec3(0.70, 0.68, 0.64), wet * 0.75);
        sand = mix(sand, vec3(0.52, 0.58, 0.55), (1.0 - smoothstep(-22.0, -6.0, y)) * 0.55);
        sand = mix(sand, vec3(0.62, 0.58, 0.50), smoothstep(0.28, 0.45, vG));        // ガラスとの境の金の縁
        vec3 dif, spc;
        domeLight(vL, N, Vd, 40.0, dif, spc);
        vec3 c = sand * dif * 0.82;
        // 乾いた砂のきらめき・濡れた砂の照り返し
        float sp = step(0.992, sh21(floor(vL.xz * 22.0))) * dk * (1.0 - wet);
        c += skySunC * sp * pow(max(dot(reflect(-Vd, N), skySunL), 0.0), 4.0) * 1.5 * domeVis(vL + N * 0.1, skySunL);
        c += spc * wet * 0.6;
        if (y < 0.0) {
          float ck = smoothstep(0.0, 1.0, -y) * exp(y / 18.0);
          c += skySunC * caustic(vL.xz / 9.0, time * 0.7) * ck * 0.9 * domeVis(vL, skySunL) * sand;
        }
        // 波打ちぎわの泡
        float foam = (1.0 - smoothstep(0.0, 0.25, abs(y - 0.02 - 0.06 * sin(time * 1.3 + vL.x * 0.3)))) * (0.5 + 0.5 * svn(vL.xz * 3.0 + time * 0.4));
        c = mix(c, (skyAmbC + skySunC * 0.6) * 1.05, foam * 0.6);
        gl_FragColor = vec4(dither(waterTint(c, vL)), 1.0);
      #endif
    }`;
  // 海面（上からも下からも見える）
  const WATER_VS = `
    varying vec3 vL;
    void main() { vL = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const WATER_FS = COMMON + SKY + SHAPE + DOMELIGHT + `
    varying vec3 vL;
    void main() {
      if (vL.z > ${f(DOOR_Z)}) discard;
      vec3 d = normalize(vL - camL);
      vec2 p = vL.xz; float t = time;
      float gx = 0.06 * cos(p.x * 0.35 + t * 1.1) + 0.04 * cos((p.x + p.y) * 0.61 - t * 1.6) + 0.02 * cos(p.x * 1.7 - p.y * 0.9 + t * 2.3) + 0.012 * cos(p.x * 4.1 + p.y * 3.3 - t * 3.1);
      float gz = 0.06 * cos(p.y * 0.29 - t * 0.9) + 0.04 * cos((p.x + p.y) * 0.61 - t * 1.6) + 0.02 * cos(p.y * 1.9 + p.x * 0.7 - t * 2.0) + 0.012 * cos(p.y * 4.7 - p.x * 2.9 + t * 2.7);
      vec3 n = normalize(vec3(-gx, 1.0, -gz));
      vec3 c; float a;
      float depth = -sandY(vL.z);
      if (camL.y > 0.0) {
        float cosv = max(dot(-d, n), 0.0);
        float fres = 0.02 + 0.98 * pow(1.0 - cosv, 5.0);
        vec3 r = reflect(d, n); r.y = abs(r.y);
        float sh = domeVis(vL + vec3(0.0, 0.1, 0.0), skySunL);
        vec3 rc = skyCol(r) * (0.35 + 0.65 * domeVis(vL + vec3(0.0, 0.1, 0.0), r));
        vec3 deep = mix(vec3(0.10, 0.62, 0.62), wfogC * 0.55, smoothstep(0.5, 7.0, depth));
        c = mix(deep * (skyAmbC + skySunC * 0.5), rc, fres) + skySunC * pow(max(dot(r, skySunL), 0.0), 600.0) * 4.0 * sh;
        c += skySunC * step(0.82, svn(p * 6.0 + t * vec2(0.7, 0.4)) * svn(p * 11.0 - t * 0.5)) * pow(max(dot(r, skySunL), 0.0), 18.0) * 0.8 * sh;
        a = mix(mix(0.12, 0.35, smoothstep(0.3, 6.0, depth)), 1.0, fres);
        float foam = (1.0 - smoothstep(0.0, 0.5, depth - 0.05 * sin(t * 1.3 + vL.x * 0.3))) * (0.45 + 0.55 * svn(p * 2.5 + t * 0.3));
        c = mix(c, (skyAmbC + skySunC * 0.7) * 1.1, foam * 0.7); a = max(a, foam * 0.8);
        if (inDomeK < 0.5) a = max(a, 0.35);
      } else {
        float win = smoothstep(0.62, 0.72, d.y + 0.05 * gx);
        vec3 sky = skyCol(normalize(vec3(d.x * 0.6, max(d.y, 0.3), d.z * 0.6))) * 1.1;
        c = waterTint(mix(wfogC * 0.8, sky, win), vL);
        a = mix(0.9, 0.55, win);
      }
      gl_FragColor = vec4(c, a);
    }`;
  // 屋内プール・ジャグジー・浴槽の半透明の水面（上からも水中からも透けて底のタイルや階段が見える。vS > 0.5 で泡立つジャグジー）
  const POOL_FS = COMMON + COL.GL.CAUSTIC + `
    uniform float lampK;
    varying vec3 vL, vN, vC;
    varying float vS;
    void main() {
      vec3 N = normalize(vN), Vd = normalize(camL - vL);
      float cv = abs(dot(N, Vd)), F = 0.04 + 0.96 * pow(1.0 - cv, 4.0);
      vec2 p = vL.xz; float t = time;
      float w = 0.88 + 0.12 * sin(p.x * 3.1 + t * 2.1) * cos(p.y * 2.9 - t * 1.8);
      float c1 = caustic(p * 0.42, t * 0.85);
      vec3 aqua = mix(vec3(0.08, 0.58, 0.78), vec3(0.24, 0.84, 0.96), clamp(c1 * 0.75 + 0.25, 0.0, 1.0)) * w;
      vec3 env = vec3(0.42, 0.44, 0.48) * (0.65 + 0.35 * lampK);
      vec3 col = mix(aqua * (0.85 + 0.35 * lampK), env, F * 0.45);
      float a = mix(0.46, 0.86, F);
      if (vS > 0.5) {
        float b1 = smoothstep(0.60, 0.90, svn(p * 6.5 + vec2(t * 1.1, -t * 0.9)));
        float b2 = smoothstep(0.66, 0.92, svn(p * 13.0 + vec2(-t * 1.4, t * 1.2)));
        float foam = clamp(b1 * 0.50 + b2 * 0.72, 0.0, 1.0);
        col = mix(col + vec3(0.08, 0.22, 0.30), vec3(0.95, 0.99, 1.0), foam * 0.58);
        a = clamp(a + foam * 0.26, 0.0, 0.92);
      }
      if (camL.y < vL.y) {
        col = mix(col, vec3(0.32, 0.82, 0.95), 0.35);
        a = min(a, 0.52);
      }
      gl_FragColor = vec4(col, a);
    }`;
  // ガラス（後ろの壁の窓・手すり・エレベーターの筒）
  const WIN_FS = COMMON + SKY + ENVREFL + `
    varying vec3 vL, vN, vC;
    varying float vS;
    void main() {
      vec3 N = normalize(vN), Vd = normalize(camL - vL);
      float cv = abs(dot(N, Vd)), F = 0.04 + 0.96 * pow(1.0 - cv, 5.0);
      vec3 R = reflect(-Vd, N * sign(dot(N, Vd)));
      vec3 env = vL.z > ${f(DOOR_Z + 0.3)} ? vec3(0.30, 0.27, 0.23) : skyCol(R) * 0.8;
      vec3 c = mix(vec3(0.03, 0.04, 0.05), env, F);
      gl_FragColor = vec4(c, 0.06 + 0.6 * F);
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
    void main() {
      float r = length(vL.xy - vec2(sign(vL.x) * ${f(ENG.x)}, ${f(ENG.y)}));
      float core = 1.0 - smoothstep(0.0, 6.5, r);
      gl_FragColor = vec4(vC * (0.4 + 2.4 * engineK) * (0.6 + 0.8 * core) * (0.9 + 0.1 * sin(time * 40.0 + vL.x)), 1.0);
    }`;
  // 球の中・部屋の植物とサンゴ（city.js の木とサンゴの形を使う。光は 球の空 か 室内）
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
  const FLORA_FS = COMMON + SHAPE + DOMELIGHT + COL.GL.CAUSTIC + `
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
      vec3 amb = lmode > 0.5 ? vec3(0.42, 0.40, 0.36) : skyAmbC;
      vec3 sc = lmode > 0.5 ? vec3(0.55, 0.46, 0.34) : skySunC;
      float sh = lmode > 0.5 ? 1.0 : (skySunL.y > 0.0 ? domeVis(vL + N * 0.1, skySunL) : 0.0);
      float ndl = dot(N, Ld);
      vec3 light = amb * (0.70 + 0.30 * N.y) + sc * mix(max(ndl, 0.0), 0.25 + 0.75 * max(ndl * 0.7 + 0.3, 0.0), leaf) * sh;
      light += leaf * sc * pow(max(dot(normalize(vL - camL), Ld), 0.0), 3.0) * 0.6 * vec3(1.0, 1.1, 0.7) * sh;
      if (vL.y < -0.1 && lmode < 0.5) {
        float dpt = -vL.y;
        float ck = smoothstep(0.1, 1.0, dpt) * exp(-dpt / 16.0) * clamp(1.0 - length(fwidth(vL)) * 2.0, 0.0, 1.0);
        light += sc * caustic(vL.xz / 9.0, time * 0.7) * ck * 0.7 * sh;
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
  SU.chandP = { value: new THREE.Vector3(0, 14, 51) };

  // ================= 外の殻（ドームと本体をつないだ一枚の面） =================
  //  半径の表から、位置と法線（外向き）を作る。金属・ガラスの球・窓ガラスの3つで、同じ頂点を使う（描く範囲は index で分ける）
  function buildHullGeos() {
    const NZ = ZS.length, NJ = NTH + 1, pos = new Float32Array(NZ * NJ * 3), nrm = new Float32Array(NZ * NJ * 3);
    const P = function (i, j) {
      i = clamp(i, 0, NZ - 1);
      const jj = ((j % NTH) + NTH) % NTH, z = ZS[i], th = jj / NTH * TAU, r = RU[i * NTH + jj], yc = centerY(z);
      return [r * Math.sin(th), yc + r * Math.cos(th), z];
    };
    for (let i = 0; i < NZ; i++) for (let j = 0; j < NJ; j++) {
      const p = P(i, j), k = (i * NJ + j) * 3;
      const du = V.sub(P(i, j + 1), P(i, j - 1)), dv = V.sub(P(i + 1, j), P(i - 1, j));
      let n = V.cross(du, dv);
      const out = [p[0], p[1] - centerY(ZS[i]), 0];
      if (V.len(n) < 1e-8) n = [0, 0, i < NZ / 2 ? -1 : 1];
      else { n = V.norm(n); if (V.dot(n, out) < 0 || (V.len(out) < 1e-6 && n[2] * (i < NZ / 2 ? -1 : 1) < 0)) n = V.mul(n, -1); }
      pos[k] = p[0]; pos[k + 1] = p[1]; pos[k + 2] = p[2];
      nrm[k] = n[0]; nrm[k + 1] = n[1]; nrm[k + 2] = n[2];
    }
    const posA = new THREE.BufferAttribute(pos, 3), nrmA = new THREE.BufferAttribute(nrm, 3);
    const make = function (z0, z1) {
      const idx = [];
      for (let i = 0; i + 1 < NZ; i++) {
        if (ZS[i + 1] < z0 || ZS[i] > z1) continue;
        for (let j = 0; j < NTH; j++) {
          const a = i * NJ + j, b = (i + 1) * NJ + j, c = (i + 1) * NJ + j + 1, d = i * NJ + j + 1;
          [[a, b, c], [a, c, d]].forEach(function (t) {
            const A = [pos[t[0] * 3], pos[t[0] * 3 + 1], pos[t[0] * 3 + 2]], B = [pos[t[1] * 3], pos[t[1] * 3 + 1], pos[t[1] * 3 + 2]], C = [pos[t[2] * 3], pos[t[2] * 3 + 1], pos[t[2] * 3 + 2]];
            const fn = V.cross(V.sub(B, A), V.sub(C, A));
            if (V.len(fn) < 1e-10) return;
            const avg = [nrm[t[0] * 3] + nrm[t[1] * 3] + nrm[t[2] * 3], nrm[t[0] * 3 + 1] + nrm[t[1] * 3 + 1] + nrm[t[2] * 3 + 1], nrm[t[0] * 3 + 2] + nrm[t[1] * 3 + 2] + nrm[t[2] * 3 + 2]];
            if (V.dot(fn, avg) >= 0) idx.push(t[0], t[1], t[2]); else idx.push(t[0], t[2], t[1]);
          });
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', posA); g.setAttribute('normal', nrmA); g.setIndex(idx);
      g.computeBoundingSphere();
      return g;
    };
    return { hull: make(-1e9, 1e9), glass: make(-1e9, SEAM.z1 + 2), win: make(WIN_Z0 - 2, SCREEN_Z1 + 2) };
  }

  // ---- ガラスの球の内側（金属の所だけ描く）と、球の中の床（砂・ガラス）----
  //  (u, w) の格子: x = u·SA·√(1−w²), z = SZC + w·SC。u = ±1 が赤道（y = SYC）
  function buildDome() {
    const NU = 110, NW = 130, Pin = [], Pa = [], Pb = [];
    for (let i = 0; i <= NU; i++) {
      const a = [], b = [], c = [];
      for (let j = 0; j <= NW; j++) {
        const u = -1 + 2 * i / NU, w = -1 + 2 * j / NW, k = Math.sqrt(Math.max(0, 1 - w * w));
        const x = u * SA * k, z = SZC + w * SC;
        a.push([x, floorY(x, z), z]);
      }
      Pin.push(a);
    }
    // 内側の金属: 前の方（z > 8）だけ。上半分と下半分
    const W0 = (8 - SZC) / SC, NW2 = 60;
    for (let i = 0; i <= NU; i++) {
      const a = [], b = [];
      for (let j = 0; j <= NW2; j++) {
        const u = -1 + 2 * i / NU, w = W0 + (1 - W0) * j / NW2, k = Math.sqrt(Math.max(0, 1 - w * w));
        const x = u * SA * k, z = SZC + w * SC, r = Math.sqrt(Math.max(0, 1 - (u * u * k * k + w * w)));
        a.push([x, SYC + SB * r, z]); b.push([x, SYC - SB * r, z]);
      }
      Pa.push(a); Pb.push(b);
    }
    const bed = new MB(), inA = new MB(), inB = new MB();
    bed.grid(Pin, 1, { col: [1, 1, 1], sty: 0, ex: function (i, j, p) { return glassK(p[0], p[2]); }, fallback: [0, 1, 0], want: [0, 1, 0] });
    inA.grid(Pa, 1, { col: [1, 1, 1], sty: 0, fallback: [0, -1, 0], want: [0, -1, 0] });
    inB.grid(Pb, 1, { col: [1, 1, 1], sty: 0, fallback: [0, 1, 0], want: [0, 1, 0] });
    // 内向きの法線にそろえる（中心の方を向く）
    [inA, inB].forEach(function (m) {
      for (let k = 0; k < m.n.length; k += 3) {
        const x = m.p[k], y = m.p[k + 1], z = m.p[k + 2], gx = x / (SA * SA), gy = (y - SYC) / (SB * SB), gz = (z - SZC) / (SC * SC), l = Math.hypot(gx, gy, gz) || 1;
        m.n[k] = -gx / l; m.n[k + 1] = -gy / l; m.n[k + 2] = -gz / l;
      }
      for (let k = 0; k < m.p.length; k += 9) {
        const A = [m.p[k], m.p[k + 1], m.p[k + 2]], B = [m.p[k + 3], m.p[k + 4], m.p[k + 5]], C = [m.p[k + 6], m.p[k + 7], m.p[k + 8]];
        const fn = V.cross(V.sub(B, A), V.sub(C, A)), nn = [m.n[k] + m.n[k + 3] + m.n[k + 6], m.n[k + 1] + m.n[k + 4] + m.n[k + 7], m.n[k + 2] + m.n[k + 5] + m.n[k + 8]];
        if (V.dot(fn, nn) < 0) for (let q = 0; q < 3; q++) { const t = m.p[k + 3 + q]; m.p[k + 3 + q] = m.p[k + 6 + q]; m.p[k + 6 + q] = t; const tn = m.n[k + 3 + q]; m.n[k + 3 + q] = m.n[k + 6 + q]; m.n[k + 6 + q] = tn; }
      }
    });
    inA.p = inA.p.concat(inB.p); inA.n = inA.n.concat(inB.n); inA.c = inA.c.concat(inB.c); inA.s = inA.s.concat(inB.s); inA.e = inA.e.concat(inB.e);
    return { bed: bed, shellIn: inA };
  }

  // ================= 本体の部屋（床・天井・外板の内側の壁・前の端の壁）と、後ろの壁（ビーチ側の外壁と部屋の側） =================
  const IVORY = [0.93, 0.91, 0.87], GOLD = [0.95, 0.74, 0.40], CEIL = [0.95, 0.94, 0.91], BLACK_L = [0.025, 0.025, 0.03];
  function buildDecks(mb) {
    [[1, FL1, CE1, Z1_END], [2, FL2, CE2, Z2_END]].forEach(function (D) {
      const fl = D[1], ce = D[2], zEnd = D[3], zs = [];
      for (let z = IN_Z; z < zEnd - 0.2; z += 1.0) zs.push(z);
      zs.push(zEnd);
      const NX = 44, NWL = 18, F = [], C = [], WR = [], WL = [];
      zs.forEach(function (z) {
        const topI = deckTop(z), xf = xIn(fl, z), yTop = Math.min(ce, topI), xc = topI > ce + 0.05 ? xIn(ce, z) : 0;
        const rf = [], rc = [], rr = [], rl = [];
        for (let k = 0; k <= NX; k++) { const s = -1 + 2 * k / NX; rf.push([s * xf, fl, z]); rc.push([s * xc, ce, z]); }
        const p0 = secPhi(fl, z, HT), p1 = topI > ce + 0.05 ? secPhi(yTop, z, HT) : Math.PI / 2;
        for (let k = 0; k <= NWL; k++) { const pt = secPoint(p0 + (p1 - p0) * k / NWL, z, HT); rr.push([pt[0], pt[1], z]); rl.push([-pt[0], pt[1], z]); }
        F.push(rf); C.push(rc); WR.push(rr); WL.push(rl);
      });
      mb.grid(F, 1, { col: [1, 1, 1], sty: 5, want: [0, 1, 0] });
      mb.grid(C, 1, { col: CEIL, sty: 22, want: [0, -1, 0] });
      mb.grid(WR, 1, { col: IVORY, sty: 21, want: [-1, -0.3, 0] });
      mb.grid(WL, 1, { col: IVORY, sty: 21, want: [1, -0.3, 0] });
      // 前の端の壁（1階は格納庫の発進口、2階はブリッジの足もと）
      const top = Math.min(ce, deckTop(zEnd)), Pc = [];
      for (let k = 0; k <= 12; k++) { const y = fl + (top - fl) * k / 12, x = xIn(Math.min(y, top - 0.01), zEnd), row = []; for (let q = 0; q <= 16; q++) row.push([-x + 2 * x * q / 16, y, zEnd]); Pc.push(row); }
      mb.grid(Pc, 1, { col: D[0] === 1 ? [0.30, 0.32, 0.36] : [0.22, 0.20, 0.19], sty: D[0] === 1 ? 6 : 7, want: [0, 0, -1] });
    });
    // 吹き抜けの縁（1階の天井と2階の床の間の帯）と、その下の灯りの線
    const zA = IN_Z, zB = HOLE.z1, hx = HOLE.x;
    for (let sd = -1; sd <= 1; sd += 2) {
      mb.quad([sd * hx, CE1, zA], [sd * hx, CE1, zB], [sd * hx, FL2, zB], [sd * hx, FL2, zA], GOLD, 9, [-sd, 0, 0]);
      mb.box(sd * (hx - 0.05), CE1 - 0.06, (zA + zB - 0.01) / 2, 0.1, 0.08, zB - zA - 0.01, [1.0, 0.85, 0.6], 2);   // 階段の端の面の 1cm 手前で止める
    }
    mb.quad([-hx, CE1, zB], [hx, CE1, zB], [hx, FL2, zB], [-hx, FL2, zB], GOLD, 9, [0, 0, -1]);
    mb.box(0, CE1 - 0.06, zB - 0.05, 2 * hx, 0.08, 0.1, [1.0, 0.85, 0.6], 2);
  }

  // ---- 本体の後ろの壁: ビーチ側（石の外壁）と部屋の側。開口の縁は金、窓にはガラス ----
  function buildBulkhead(mb, glass) {
    // ビーチ側: 球の断面（z = DOOR_Z）の、砂より上
    const k0 = Math.sqrt(1 - sq((DOOR_Z - SZC) / SC)), a0 = SA * k0, b0 = SB * k0, yTop = SYC + b0;
    const xd = function (y) { return a0 * Math.sqrt(Math.max(0, 1 - sq((y - SYC) / b0))); };
    const P = [];
    for (let i = 0; i <= 56; i++) { const y = FL1 + (yTop - FL1) * i / 56, x = xd(y), row = []; for (let j = 0; j <= 72; j++) row.push([-x + 2 * x * j / 72, y, DOOR_Z]); P.push(row); }
    mb.grid(P, 1, { col: [1, 1, 1], sty: 18, want: [0, 0, -1] });
    // 部屋の側（1階の床から2階の天井まで）
    const Q = [];
    for (let i = 0; i <= 40; i++) { const y = FL1 + (CE2 - FL1) * i / 40, x = xIn(y, IN_Z), row = []; for (let j = 0; j <= 72; j++) row.push([-x + 2 * x * j / 72, y, IN_Z]); Q.push(row); }
    mb.grid(Q, 1, { col: IVORY, sty: 23, want: [0, 0, 1] });
    // 開口の縁（壁の厚み）。r = [x0, x1, y0, y1], 下の縁を付けるか
    const jamb = function (x0, x1, y0, y1, bottom) {
      const z0 = DOOR_Z, z1 = IN_Z;
      mb.quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], GOLD, 9, [0, -1, 0]);
      if (bottom) mb.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], GOLD, 9, [0, 1, 0]);
      mb.quad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], GOLD, 9, [1, 0, 0]);
      mb.quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], GOLD, 9, [-1, 0, 0]);
    };
    const zp = DOOR_Z + WALL_T / 2;
    const pane = function (x0, x1, y0, y1) { glass.quad([x0, y0, zp], [x1, y0, zp], [x1, y1, zp], [x0, y1, zp], [1, 1, 1], 0, [0, 0, 1]); };
    // ドア（足もとは大理石の敷居）
    mb.box(0, FL1 - 0.057, DOOR_PZ, 2 * DOOR_HW + 0.2, 0.12, WALL_T + 0.3, [1, 1, 1], 24);     // 床と砂より 3mm 高く
    mb.quad([-DOOR_HW, DOOR_TOP, DOOR_Z], [DOOR_HW, DOOR_TOP, DOOR_Z], [DOOR_HW, DOOR_TOP, IN_Z], [-DOOR_HW, DOOR_TOP, IN_Z], GOLD, 9, [0, -1, 0]);
    for (let sd = -1; sd <= 1; sd += 2) mb.quad([sd * DOOR_HW, FL1, DOOR_Z], [sd * DOOR_HW, DOOR_TOP, DOOR_Z], [sd * DOOR_HW, DOOR_TOP, IN_Z], [sd * DOOR_HW, FL1, IN_Z], GOLD, 9, [-sd, 0, 0]);
    // 吹き抜けのガラスの壁（ドアの枠をよけた形）
    const ax = 13.4, ay0 = FL1 + 0.15, ay1 = CE2 - 0.5, dx = 4.3, dy = DOOR_TOP + 0.6;
    mb.quad([-ax, ay1, DOOR_Z], [ax, ay1, DOOR_Z], [ax, ay1, IN_Z], [-ax, ay1, IN_Z], GOLD, 9, [0, -1, 0]);
    for (let sd = -1; sd <= 1; sd += 2) {
      mb.quad([sd * ax, ay0, DOOR_Z], [sd * ax, ay1, DOOR_Z], [sd * ax, ay1, IN_Z], [sd * ax, ay0, IN_Z], GOLD, 9, [-sd, 0, 0]);
      mb.quad([sd * dx, ay0, DOOR_Z], [sd * ax, ay0, DOOR_Z], [sd * ax, ay0, IN_Z], [sd * dx, ay0, IN_Z], GOLD, 9, [0, 1, 0]);
      mb.quad([sd * dx, ay0, DOOR_Z], [sd * dx, dy, DOOR_Z], [sd * dx, dy, IN_Z], [sd * dx, ay0, IN_Z], GOLD, 9, [sd, 0, 0]);
      pane(sd < 0 ? -ax : dx, sd < 0 ? -dx : ax, ay0, ay1);
      // 桟（縦・横）
      mb.box(sd * 8.85, (ay0 + ay1) / 2, zp, 0.22, ay1 - ay0, WALL_T + 0.1, GOLD, 9);
      mb.box(sd * (dx + ax) / 2, 10.5, zp, ax - dx, 0.22, WALL_T + 0.1, GOLD, 9);
    }
    mb.quad([-dx, dy, DOOR_Z], [dx, dy, DOOR_Z], [dx, dy, IN_Z], [-dx, dy, IN_Z], GOLD, 9, [0, 1, 0]);
    pane(-dx, dx, dy, ay1);
    for (const zz of [DOOR_Z - 0.06, IN_Z + 0.06]) {
      for (let sd = -1; sd <= 1; sd += 2) mb.box(sd * (DOOR_HW + 0.354), (FL1 + dy) / 2, zz, 0.7, dy - FL1, 0.12, BLACK_L, 11);   // 金の戸枠の面から 4mm 外
      mb.box(0, DOOR_TOP + 0.3, zz, 2 * DOOR_HW + 1.4, 0.6, 0.12, BLACK_L, 11);
      for (let sd = -1; sd <= 1; sd += 2) mb.box(sd * (DOOR_HW + 0.03), (FL1 + DOOR_TOP) / 2, zz + Math.sign(zz - DOOR_PZ) * 0.04, 0.06, DOOR_TOP - FL1, 0.1, GOLD, 9);
      mb.box(0, DOOR_TOP + 0.03, zz + Math.sign(zz - DOOR_PZ) * 0.04, 2 * DOOR_HW, 0.06, 0.1, GOLD, 9);
    }
    mb.box(0, 10.5, zp, 2 * dx, 0.22, WALL_T + 0.1, GOLD, 9);
    // 両わきの窓（1階・2階）
    [[16, 33, WIN1[0], WIN1[1]], [16, 31.5, WIN2[0], WIN2[1]]].forEach(function (r) {
      for (let sd = -1; sd <= 1; sd += 2) {
        const x0 = sd < 0 ? -r[1] : r[0], x1 = sd < 0 ? -r[0] : r[1];
        jamb(x0, x1, r[2], r[3], true);
        pane(x0, x1, r[2], r[3]);
        const n = Math.round((r[1] - r[0]) / 4.2);
        for (let k = 1; k < n; k++) mb.box(x0 + (x1 - x0) * k / n, (r[2] + r[3]) / 2, zp, 0.16, r[3] - r[2], WALL_T + 0.1, GOLD, 9);
      }
    });
    // ビーチ側の飾り: 階の境の金の帯、柱型、壁の灯り
    for (let sd = -1; sd <= 1; sd += 2) {
      mb.box(sd * 25, 10.5, DOOR_Z - 0.08, 18, 0.5, 0.16, GOLD, 9);
      mb.box(sd * 14.6, 10.5, DOOR_Z - 0.3, 1.6, 17.4, 0.6, [0.95, 0.93, 0.89], 18);
      [[sd * 14.6, 6.0], [sd * 14.6, 15.2], [sd * 34.0, 15.0]].forEach(function (q) {
        if (Math.abs(q[0]) > xd(q[1]) - 1) return;
        mb.box(q[0], q[1], DOOR_Z - 0.75, 0.5, 1.3, 0.3, [1.0, 0.82, 0.55], 2);
        mb.box(q[0], q[1] - 0.8, DOOR_Z - 0.7, 0.7, 0.12, 0.4, GOLD, 9);
      });
    }
    mb.box(0, CE2 + 0.6, DOOR_Z - 0.1, 2 * 13.6, 0.5, 0.3, GOLD, 9);
    mb.box(0, CE2 + 1.6, DOOR_Z - 0.2, 10, 0.12, 0.3, [1.0, 0.85, 0.6], 2);
  }

  // ================= 部屋の中の物と、当たり判定・使える場所 =================
  //  場所の番号: 0 = ガラスの球（海とビーチ）, 1 = 本体の1階, 2 = 本体の2階
  //  solids[場所] = [{ x0, x1, y0, y1, z0, z1 }]（乗れる上面と、ぶつかる横の面）。spots = [{ id, deck, p: [x, y, z], r }]
  const solids = { 0: [], 1: [], 2: [] }, spots = [], waterZones = [];
  const solid = function (deck, x0, x1, y0, y1, z0, z1) { solids[deck].push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), y0: y0, y1: y1, z0: Math.min(z0, z1), z1: Math.max(z0, z1) }); };
  const spot = function (id, deck, x, y, z, r) { spots.push({ id: id, deck: deck, p: [x, y, z], r: r }); };
  const addWaterZone = function (z) { waterZones.push(z); return z; };
  SK.solids = solids; SK.spots = spots; SK.waterZones = waterZones;
  // Blender で作った家具（js/furniture.js）。ry: 家具の正面（座った人の向き）を +z から回す角度
  let FB = null, poolW = null;
  function fur(deck, name, x, y, z, ry, opt, noSolid) {
    if (!FB || !COL.FURN.has(name)) return null;
    const r = FB.put(name, x, y, z, ry, opt);
    if (r && !noSolid) r.boxes.forEach(function (b) { solid(deck, b[0], b[1], b[2], b[3], b[4], b[5]); });
    return r;
  }
  SK.tvList = [];
  function sbox(mb, deck, x, y0, z, sx, sy, sz, col, sty) {
    mb.box(x, y0 + sy / 2, z, sx, sy, sz, col, sty);
    solid(deck, x - sx / 2, x + sx / 2, y0, y0 + sy, z - sz / 2, z + sz / 2);
  }
  // 色
  const TEAK = [0.56, 0.36, 0.20], WALNUT = [0.34, 0.21, 0.12], CREAM = [0.95, 0.93, 0.88], LINEN = [0.97, 0.96, 0.93];
  const VELVET_T = [0.05, 0.36, 0.29], VELVET_N = [0.08, 0.12, 0.32], VELVET_R = [0.50, 0.07, 0.11], LEATHER = [0.50, 0.26, 0.12], BLACK = [0.025, 0.025, 0.03];
  const MARBLE = [1, 1, 1], ONYX = [1.0, 0.72, 0.38], WARM = [1.0, 0.82, 0.55];
  SK.planters = []; SK.palms = [];
  // エレベーターの箱（ガラスの筒と金の枠）。facing: 乗り場の向き（0 = +z）
  SK.ELEV = {};
  function elevator(mb, glass, deck, x, y, z, facing) {
    mb.cyl(x, y + 0.08, z, 5.2, 0.16, GOLD, 9);
    mb.cyl(x, y + 3.5, z, 5.2, 0.5, BLACK, 11);
    mb.geo(ringOf(2.6, 0.12), mat(x, y + 3.25, z, Math.PI / 2, 0, 0), GOLD, 9);
    mb.geo(G.ring, mat(x, y + 3.05, z, Math.PI / 2, 0, 0, 5.15, 5.15, 5.15), WARM, 2);
    for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + 0.3; mb.box(x + Math.cos(a) * 2.5, y + 1.75, z + Math.sin(a) * 2.5, 0.12, 3.4, 0.12, GOLD, 9); }
    glass.geo(new THREE.CylinderGeometry(2.45, 2.45, 3.3, 40, 1, true), mat(x, y + 1.8, z), [1, 1, 1], 0);
    solid(deck, x - 2.6, x + 2.6, y, y + 3.8, z - 2.6, z + 2.6);
    spot('elev', deck, x + Math.sin(facing) * 3.8, y, z + Math.cos(facing) * 3.8, 2.6);
    SK.ELEV[deck] = [x, z];
  }
  // 低い植木鉢（植木は buildFlora で）。palm: ヤシを植える
  function planter(mb, deck, x, y, z, r, palm) {
    mb.cyl(x, y + 0.45, z, r * 2, 0.9, [0.92, 0.90, 0.86], deck === 0 ? 18 : 24);
    mb.geo(ringOf(r + 0.02, 0.07), mat(x, y + 0.9, z, Math.PI / 2, 0, 0), GOLD, 9);
    mb.cyl(x, y + 0.86, z, r * 1.9, 0.04, [0.20, 0.14, 0.09], 0);
    solid(deck, x - r, x + r, y, y + 0.9, z - r, z + r);
    if (palm) SK.palms.push([x, y + 0.85, z, deck, palm]); else SK.planters.push([x, y + 0.9, z, deck]);
  }
  // 寝椅子（チークの板と白いクッション）。頭は ry の向きの +z 側
  function lounger(mb, deck, x, y, z, ry) { fur(deck, 'chaise', x, y, z, ry + Math.PI); }
  // ソファ（長いものは何台かに分けて並べる）。ry: 向き（0 = 座った人が -z を向く）
  function sofa(mb, deck, x, y, z, w, ry, col) {
    const n = Math.max(1, Math.round(w / 2.4)), seg = w / n, c = Math.cos(ry), s = Math.sin(ry);
    for (let k = 0; k < n; k++) {
      const dx = -w / 2 + seg * (k + 0.5);
      fur(deck, 'sofa', x + c * dx, y, z - s * dx, ry + Math.PI, { s: [seg / 2.32, 1, 1], pal: { fabric: [col[0], col[1], col[2], 10] } });
    }
  }
  // ひじ掛け椅子（革か、ベルベット）
  function armchair(mb, deck, x, y, z, ry, col) {
    const lea = col === LEATHER;
    fur(deck, 'armchair', x, y, z, ry + Math.PI, { pal: { fabric: [col[0], col[1], col[2], lea ? 16 : 10], pillow: lea ? [0.86, 0.80, 0.68, 10] : null } });
  }
  // 床置きの灯り（金の柱と布の笠）
  function floorLamp(mb, deck, x, y, z, h) { fur(deck, 'standLamp', x, y, z, 0, { s: (h + 0.45) / 1.65 }); }
  // 丸いテーブル（小さいものは大理石と金の脚のテーブル。大きいものは黒い漆と金の縁）
  function roundTable(mb, deck, x, y, z, r, h) {
    if (r <= 1.0 && fur(deck, 'sideTable', x, y, z, 0, { s: [r / 0.26, h / 0.57, r / 0.26] })) return;
    mb.cyl(x, y + h - 0.04, z, 2 * r, 0.08, BLACK, 11);
    mb.geo(ringOf(r + 0.01, 0.05), mat(x, y + h - 0.04, z, Math.PI / 2, 0, 0), GOLD, 9);
    mb.cyl(x, y + h / 2, z, 0.18, h, GOLD, 9, 0, 0, true);
    mb.cyl(x, y + 0.03, z, r * 1.1, 0.06, GOLD, 9);
    solid(deck, x - r, x + r, y, y + h, z - r, z + r);
  }
  // シャンデリア（金の輪に、段ごとにクリスタル）。top: 天井の高さ、y0: いちばん下
  function chandelier(mb, x, top, y0, z, R) {
    mb.cyl(x, top - 0.15, z, 1.6, 0.3, GOLD, 9);
    mb.cyl(x, (top + y0 + 3) / 2, z, 0.08, top - y0 - 3, GOLD, 9, 0, 0, true);
    const tiers = [[y0 + 3.0, R], [y0 + 2.1, R * 0.78], [y0 + 1.3, R * 0.56], [y0 + 0.6, R * 0.34]];
    tiers.forEach(function (t, k) {
      mb.geo(ringOf(t[1], 0.09), mat(x, t[0], z, Math.PI / 2, 0, 0), GOLD, 9);
      const n = Math.round(t[1] * 9);
      for (let q = 0; q < n; q++) {
        const a = q / n * TAU + k * 0.2, cx = x + Math.cos(a) * t[1], cz = z + Math.sin(a) * t[1];
        for (let d = 0; d < 3; d++) mb.geo(G.oct, mat(cx, t[0] - 0.35 - d * 0.42, cz, 0, a, 0, 0.22, 0.42, 0.22), [1.0, 0.97, 0.9], 15);
        if (q % 3 === 0) mb.geo(G.sphLo, mat(cx, t[0] + 0.2, cz, 0, 0, 0, 0.18, 0.26, 0.18), [0.75, 0.6, 0.42], 2);
      }
    });
    mb.geo(G.oct, mat(x, y0, z, 0, 0, 0, 0.5, 1.1, 0.5), [1.0, 0.97, 0.9], 15);
  }

  // ---- ガラスの球の中: ビーチクラブ（入口のひさし・チークの床・カバナ・寝椅子とパラソル）、桟橋と飛込み板、夜の灯り、クラゲの案内台 ----
  function buildDomeProps(mb, glass, holo) {
    // 入口のひさし（ドアの上）と、その下の灯り
    mb.box(0, DOOR_TOP + 1.1, DOOR_Z - 3.2, 12, 0.32, 6.4, [0.96, 0.95, 0.92], 4);
    mb.box(0, DOOR_TOP + 1.1, DOOR_Z - 6.45, 12.2, 0.4, 0.12, GOLD, 9);
    for (let sd = -1; sd <= 1; sd += 2) mb.box(sd * 6.05, DOOR_TOP + 1.1, DOOR_Z - 3.2, 0.12, 0.4, 6.4, GOLD, 9);
    for (let k = -1; k <= 1; k++) mb.box(k * 3.6, DOOR_TOP + 0.93, DOOR_Z - 3.4, 0.6, 0.03, 0.6, WARM, 2);
    // チークの床（ドアの前）。ほんの少し高い
    sbox(mb, 0, 0, FL1 - 0.25, DOOR_Z - 3.6, 30, 0.43, 7.2, TEAK, 7);
    for (let x = -14.5; x <= 14.6; x += 0.5) mb.box(x, FL1 + 0.185, DOOR_Z - 3.6, 0.03, 0.01, 7.2, [0.30, 0.18, 0.09], 0);
    // 入口の両わきの鉢とヤシ
    for (let sd = -1; sd <= 1; sd += 2) planter(mb, 0, sd * 7.6, FL1 + 0.18, DOOR_Z - 1.6, 1.0, 6.5);
    // カバナ（天蓋つきの寝台）
    [-34, -21, 21, 34].forEach(function (x) {
      const z = 35.5, y = floorY(x, z);
      sbox(mb, 0, x, y, z, 3.4, 0.45, 2.6, TEAK, 7);
      mb.rbox(x, y + 0.6, z, 3.2, 0.32, 2.4, LINEN, 10);
      for (let k = -1; k <= 1; k++) mb.rbox(x + k * 0.9, y + 0.95, z + 0.95, 0.75, 0.5, 0.28, k ? [0.20, 0.52, 0.56] : CREAM, 10);
      for (let a = -1; a <= 1; a += 2) for (let b = -1; b <= 1; b += 2) {
        mb.cyl(x + a * 1.75, y + 1.7, z + b * 1.35, 0.14, 3.4, GOLD, 9, 0, 0, true);
        solid(0, x + a * 1.75 - 0.1, x + a * 1.75 + 0.1, y, y + 3.4, z + b * 1.35 - 0.1, z + b * 1.35 + 0.1);
      }
      mb.box(x, y + 3.45, z, 3.8, 0.12, 3.0, LINEN, 10);
      mb.box(x, y + 2.0, z + 1.42, 3.5, 2.8, 0.04, [0.96, 0.95, 0.92], 10);
      for (let a = -1; a <= 1; a += 2) mb.box(x + a * 1.82, y + 2.2, z + 0.5, 0.04, 2.4, 1.2, [0.96, 0.95, 0.92], 10);
    });
    // 寝椅子とパラソル（波打ちぎわの少し上）
    [-42, -17, -9, 9, 17, 42].forEach(function (x, k) {
      const z = 30.0, y = floorY(x, z);
      lounger(mb, 0, x - 0.9, y, z, Math.PI);
      lounger(mb, 0, x + 0.9, y, z, Math.PI);
      mb.cyl(x, y + 1.5, z + 1.3, 0.1, 3.0, GOLD, 9, 0, 0, true);
      mb.geo(G.cone, mat(x, y + 3.1, z + 1.3, 0, Math.PI / 4, 0, 4.4, 0.6, 4.4), k % 2 ? [0.95, 0.93, 0.88] : [0.85, 0.80, 0.70], 10);
      mb.cyl(x + 1.9, y + 0.25, z - 1.6, 0.6, 0.5, TEAK, 7);
      solid(0, x - 0.1, x + 0.1, y, y + 3, z + 1.2, z + 1.4);
    });
    // 桟橋（x = -30。ビーチから深い所の手前まで）と飛込み板
    const PX = -30, PZ0 = -6, PZ1 = 27;
    sbox(mb, 0, PX, -4, (PZ0 + PZ1) / 2, 4, 4 + 1.3, PZ1 - PZ0, TEAK, 7);
    for (let z = PZ0 + 1; z <= PZ1; z += 5.5) for (let sd = -1; sd <= 1; sd += 2) {
      const yb = floorY(PX + sd * 2.1, z);
      mb.box(PX + sd * 2.1, (yb + 1.0) / 2, z, 0.4, 1.0 - yb, 0.4, [0.30, 0.20, 0.12], 7);
    }
    for (let sd = -1; sd <= 1; sd += 2) {
      mb.box(PX + sd * 1.9, 2.25, (PZ0 + PZ1) / 2, 0.1, 0.1, PZ1 - PZ0, GOLD, 9);
      for (let z = PZ0 + 1; z <= PZ1; z += 4) mb.box(PX + sd * 1.9, 1.78, z, 0.08, 0.95, 0.08, GOLD, 9);
      for (let z = PZ0 + 3; z <= PZ1; z += 8) { mb.box(PX + sd * 1.9, 2.45, z, 0.3, 0.3, 0.3, WARM, 2); }
      solid(0, PX + sd * 1.9 - 0.15, PX + sd * 1.9 + 0.15, 1.3, 3.6, PZ0, PZ1);
    }
    sbox(mb, 0, PX, 1.3, PZ0 - 2.5, 1.0, 0.25, 5, [0.95, 0.95, 0.95], 4);
    mb.box(PX, 1.0, PZ0 - 0.4, 0.5, 0.6, 0.5, [0.5, 0.5, 0.55], 6);
    // 夜の灯り（低い灯籠）
    LAMPS.forEach(function (q, k) {
      if (k >= 4) return;
      const x = q[0], z = q[2], y = floorY(x, z);
      mb.cyl(x, y + 0.5, z, 0.5, 1.0, [0.92, 0.90, 0.86], 18);
      mb.cyl(x, y + 1.15, z, 0.42, 0.3, WARM, 2);
      mb.cyl(x, y + 1.36, z, 0.6, 0.1, GOLD, 9);
      solid(0, x - 0.3, x + 0.3, y, y + 1.4, z - 0.3, z + 0.3);
    });
    // クラゲの案内台（ドアの左手前）
    const KX = -9, KZ = 31.6, yK = floorY(KX, KZ);
    sbox(mb, 0, KX, yK, KZ, 1.4, 1.1, 0.9, [0.92, 0.90, 0.86], 18);
    mb.box(KX, yK + 1.15, KZ, 1.5, 0.08, 1.0, GOLD, 9);
    holo.geo(G.sph, mat(KX, yK + 2.3, KZ, 0, 0, 0, 1.2, 0.8, 1.2), [0.9, 0.4, 1.0], 0);
    holo.geo(new THREE.CylinderGeometry(0.02, 0.02, 1.2, 4), mat(KX - 0.2, yK + 1.6, KZ), [0.9, 0.4, 1.0], 0);
    holo.geo(new THREE.CylinderGeometry(0.02, 0.02, 1.1, 4), mat(KX + 0.2, yK + 1.65, KZ + 0.1), [0.5, 0.9, 1.0], 0);
    spot('jelly', 0, KX, yK, KZ - 2.2, 2.4);
  }

  // ---- 1階: 吹き抜けの大広間（大階段・シャンデリア・受付）、ラウンジ（ピアノ・ソファ）とバー、主寝室と浴室、格納庫 ----
  SK.STAIRS = { z0: 44, z1: 62, x0: 10, x1: 14 };
  function buildDeck1Props(mb, glass, holo) {
    const y = FL1, hx = HOLE.x;
    // 床の金の飾り（コンパス）
    const CZ = 52;
    [[9.0, 1.4], [8.2, 0.8], [3.2, 1.0]].forEach(function (r) { mb.geo(G.ringThin, mat(0, y + 0.012, CZ, Math.PI / 2, 0, 0, r[0], r[0], r[1]), GOLD, 9); });
    for (let k = 0; k < 8; k++) { const a = k / 8 * TAU, L = k % 2 ? 2.6 : 4.0; mb.geo(G.box, mat(Math.sin(a) * L / 2, y + 0.006, CZ + Math.cos(a) * L / 2, 0, a, 0, 0.1, 0.012, L), GOLD, 9); }
    // 大階段（左右。ドアの近くから前へ上がり、吹き抜けの前の端で2階へ）
    const ST = SK.STAIRS, NS = 36, run = (ST.z1 - ST.z0) / NS, rise = (FL2 - FL1) / NS;
    for (let sd = -1; sd <= 1; sd += 2) {
      const xc = sd * (ST.x0 + ST.x1) / 2, w = ST.x1 - ST.x0;
      for (let k = 0; k < NS; k++) {
        const z0 = ST.z0 + k * run, top = FL1 + (k + 1) * rise;
        mb.box(xc, (FL1 + top) / 2, z0 + run / 2, w, top - FL1, run, MARBLE, 24);
        mb.box(xc, top - 0.012, z0 + 0.027, w + 0.006, 0.03, 0.06, GOLD, 9);     // 段の上面・前面・横から 3mm 出す（同じ面に重なるとちらつく）
        solid(1, xc - w / 2, xc + w / 2, FL1, top, z0, z0 + run); solid(2, xc - w / 2, xc + w / 2, FL1, top, z0, z0 + run);
      }
      // 内側の手すり（ガラスと金の手すり）
      const xi = sd * ST.x0, L = Math.hypot(ST.z1 - ST.z0, FL2 - FL1), ang = Math.atan2(FL2 - FL1, ST.z1 - ST.z0);
      glass.quad([xi, FL1 + rise, ST.z0], [xi, FL2, ST.z1], [xi, FL2 + 1.0, ST.z1], [xi, FL1 + rise + 1.0, ST.z0], [1, 1, 1], 0, [sd, 0, 0]);
      mb.geo(G.box, mat(xi, (FL1 + FL2) / 2 + 1.05, (ST.z0 + ST.z1) / 2, -ang, 0, 0, 0.14, 0.1, L + 0.2), GOLD, 9);
      for (let k = 0; k <= 6; k++) { const z = ST.z0 + (ST.z1 - ST.z0) * k / 6, yy = FL1 + (FL2 - FL1) * k / 6; mb.box(xi, yy + 0.55, z, 0.08, 1.1, 0.08, GOLD, 9); }
      mb.cyl(xi, FL1 + 0.6, ST.z0 - 0.3, 0.5, 1.2, GOLD, 9);
      mb.sph(xi, FL1 + 1.4, ST.z0 - 0.3, 0.5, 0.5, 0.5, WARM, 2);
      solid(1, xi - 0.15, xi + 0.15, FL1, FL2 + 1.1, ST.z0 - 0.6, ST.z1); solid(2, xi - 0.15, xi + 0.15, FL1, FL2 + 1.1, ST.z0 - 0.6, ST.z1);
      // 階段の外側（1階から見える側面）は大理石の壁
      mb.quad([sd * (ST.x1 + 0.04), FL1, ST.z0], [sd * (ST.x1 + 0.04), FL1, ST.z1], [sd * (ST.x1 + 0.04), CE1, ST.z1], [sd * (ST.x1 + 0.04), CE1, ST.z0], MARBLE, 24, [sd, 0, 0]);
    }
    // シャンデリア（吹き抜けの真ん中）
    chandelier(mb, 0, CE2, 12.2, CZ, 4.2);
    SU.chandP.value.set(0, 14.2, CZ);
    // 丸いソファ（シャンデリアの下）と、真ん中の花台
    for (let k = 0; k < 16; k++) {
      const a = k / 16 * TAU, x = Math.sin(a) * 2.6, z = 58 + Math.cos(a) * 2.6;
      mb.rbox(x, y + 0.24, z, 1.15, 0.48, 1.05, VELVET_T, 10, a);
    }
    mb.cyl(0, y + 0.75, 58, 2.6, 1.0, VELVET_T, 10);
    mb.cyl(0, y + 1.3, 58, 0.5, 0.2, GOLD, 9);
    mb.sph(0, y + 1.75, 58, 0.8, 0.8, 0.8, GOLD, 9);
    solid(1, -3.3, 3.3, y, y + 1.2, 54.7, 61.3);
    // 受付（光るオニキス）
    for (let sd = -1; sd <= 1; sd += 2) {
      sbox(mb, 1, sd * 24, y, 50, 1.4, 1.1, 7, ONYX, 19);
      mb.box(sd * 24, y + 1.15, 50, 1.6, 0.08, 7.2, BLACK, 11);
      mb.box(sd * 24, y + 1.12, 50, 1.65, 0.04, 7.25, GOLD, 9);
      planter(mb, 1, sd * 20, y, 43.5, 1.0, 5);
      floorLamp(mb, 1, sd * 28, y, 45, 2.2);
    }
    elevator(mb, glass, 1, 0, y, 72, Math.PI);
    // ---- ラウンジ: 丸い絨毯、輪の形のソファ（大広間の方を開ける）、ホログラムの地球、グランドピアノ、ひじ掛け椅子 ----
    const LC = [0, 98];
    mb.cyl(LC[0], y + 0.01, LC[1], 24, 0.02, [0.07, 0.09, 0.17], 10);
    mb.geo(G.ringThin, mat(LC[0], y + 0.03, LC[1], Math.PI / 2, 0, 0, 23.6, 23.6, 2), GOLD, 9);
    for (let k = 0; k < 13; k++) {
      const a = (k / 13) * (TAU - 1.1) + 0.55 + Math.PI, x = LC[0] + Math.sin(a) * 8.5, z = LC[1] + Math.cos(a) * 8.5;
      mb.rbox(x, y + 0.24, z, 2.3, 0.44, 1.4, VELVET_T, 10, a);
      mb.rbox(x, y + 0.52, z, 2.15, 0.18, 1.3, VELVET_T, 10, a);
      mb.rbox(LC[0] + Math.sin(a) * 9.35, y + 0.86, LC[1] + Math.cos(a) * 9.35, 2.35, 0.95, 0.34, VELVET_T, 10, a);
      if (k % 3 === 1) mb.rbox(LC[0] + Math.sin(a) * 8.95, y + 0.85, LC[1] + Math.cos(a) * 8.95, 0.7, 0.55, 0.22, k % 2 ? [0.80, 0.62, 0.32] : CREAM, 10, a);
      mb.box(x, y + 0.02, z, 2.35, 0.04, 1.45, GOLD, 9, a);
      solid(1, x - 1.0, x + 1.0, y, y + 0.55, z - 1.0, z + 1.0);
    }
    roundTable(mb, 1, LC[0], y, LC[1], 2.6, 0.75);
    SK.loungeHolo = [LC[0], y + 3.4, LC[1]];
    // グランドピアノ（黒い漆。鍵盤は大広間の側）と椅子
    fur(1, 'piano', 24, y, 84, Math.PI, { s: 1.15 });
    // ひじ掛け椅子のまとまり（左右）
    [[32, 108], [-26, 112], [36, 92]].forEach(function (g) {
      roundTable(mb, 1, g[0], y, g[1], 0.7, 0.55);
      for (let k = 0; k < 4; k++) { const a = k / 4 * TAU + 0.785; armchair(mb, 1, g[0] + Math.sin(a) * 2.0, y, g[1] + Math.cos(a) * 2.0, a + Math.PI, LEATHER); }
      floorLamp(mb, 1, g[0] + 3.2, y, g[1] + 0.5, 1.9);
    });
    // バー（左）: 光るオニキスのカウンター、金の天板、後ろの棚の光る瓶と鏡、スツール
    const BX = -40, BZ0 = 84, BZ1 = 112, BZ = (BZ0 + BZ1) / 2;
    sbox(mb, 1, BX, y, BZ, 1.6, 1.15, BZ1 - BZ0, ONYX, 19);
    mb.box(BX, y + 1.2, BZ, 2.1, 0.1, BZ1 - BZ0 + 0.4, BLACK, 11);
    mb.box(BX + 1.06, y + 1.2, BZ, 0.04, 0.12, BZ1 - BZ0 + 0.4, GOLD, 9);
    mb.box(BX + 0.82, y + 0.08, BZ, 0.06, 0.16, BZ1 - BZ0, GOLD, 9);
    sbox(mb, 1, BX - 7, y, BZ, 1.0, 4.0, BZ1 - BZ0, WALNUT, 7);
    mb.box(BX - 6.47, y + 2.6, BZ, 0.04, 2.4, BZ1 - BZ0 - 2, [0.7, 0.72, 0.75], 12);
    for (let row = 0; row < 3; row++) {
      mb.box(BX - 6.3, y + 1.4 + row * 0.95, BZ, 0.5, 0.05, BZ1 - BZ0 - 1, [0.85, 0.7, 0.45], 2);
      for (let k = 0; k < 22; k++) {
        const z = BZ0 + 1.5 + k * 1.15 + (row % 2) * 0.4, c = [[1, 0.55, 0.25], [0.55, 1, 0.6], [0.5, 0.7, 1], [1, 0.85, 0.35], [1, 0.4, 0.6]][(k + row) % 5];
        mb.box(BX - 6.25, y + 1.75 + row * 0.95, z, 0.16, 0.55, 0.16, c, 2);
      }
    }
    for (let k = 0; k < 9; k++) fur(1, 'barStool', BX + 1.75, y, BZ0 + 2 + k * 3.0, -Math.PI / 2, { s: 1.15, pal: { chrome: [0.95, 0.74, 0.40, 9] } });
    fur(1, 'espresso', BX - 0.3, y + 1.25, BZ1 - 1.2, -Math.PI / 2, null, true);
    [[-48, 80], [48, 80], [52, 116], [-14, 116], [14, 116]].forEach(function (q) { planter(mb, 1, q[0], y, q[1], 1.1, q[0] === 52 ? 0 : 0); });
    // ---- 仕切り（z = 121 と 171。真ん中と寝室・浴室に戸口） ----
    const PART = IVORY;
    const wallX = function (z) { return xIn(y + 1, z) + 0.3; };
    for (let sd = -1; sd <= 1; sd += 2) {
      // 寝室・浴室の内側の壁（x = ±18。戸口 z 142〜148）
      sbox(mb, 1, sd * 18, y, 131.5, 0.6, CE1 - y, 21, PART, 1);
      sbox(mb, 1, sd * 18, y, 159.5, 0.6, CE1 - y, 23, PART, 1);
      mb.box(sd * 17.68, y + 3.4, 145, 0.06, 0.12, 6, GOLD, 9);
      // z = 121 と 171 の壁（x = 18 から外板まで）
      const w1 = wallX(121), w2 = wallX(171);
      sbox(mb, 1, sd * (18 + w1) / 2, y, 121, w1 - 18, CE1 - y, 0.6, PART, 1);
      sbox(mb, 1, sd * (18 + w2) / 2, y, 171, w2 - 18, CE1 - y, 0.6, PART, 1);
      // 真ん中の通路の壁（z = 171 は格納庫の口 |x| < 6 をあける）
      sbox(mb, 1, sd * 12, y, 171, 12, CE1 - y, 0.6, [0.82, 0.84, 0.88], 1);
    }
    mb.box(0, y + 6.75, 171, 12, 2.5, 0.6, [0.82, 0.84, 0.88], 1);
    mb.box(0, y + 5.45, 170.65, 12, 0.12, 0.08, WARM, 2);
    // 通路の飾り: 長椅子と、台の上の金の球
    for (let sd = -1; sd <= 1; sd += 2) {
      sbox(mb, 1, sd * 9, y, 136, 1.0, 0.45, 4, VELVET_N, 10);
      sbox(mb, 1, sd * 9, y, 156, 1.0, 0.45, 4, VELVET_N, 10);
      sbox(mb, 1, sd * 13, y, 146, 1.2, 1.2, 1.2, [0.92, 0.9, 0.86], 24);
      mb.sph(sd * 13, y + 1.85, 146, 1.2, 1.2, 1.2, GOLD, 9);
    }
    // ---- 主寝室（右）: 丸いベッド、頭の側の木の壁、ナイトテーブルの灯り、長椅子 ----
    const BDX = 40, BDZ = 148;
    mb.cyl(BDX, y + 0.25, BDZ, 9.4, 0.5, VELVET_N, 10);
    mb.geo(ringOf(4.75, 0.12), mat(BDX, y + 0.5, BDZ, Math.PI / 2, 0, 0), GOLD, 9);
    mb.cyl(BDX, y + 0.72, BDZ, 8.8, 0.45, LINEN, 10);
    mb.geo(G.sph, mat(BDX, y + 0.95, BDZ - 1.2, 0, 0, 0, 7.6, 0.32, 5.2), [0.80, 0.72, 0.60], 10);
    for (let k = 0; k < 4; k++) mb.rbox(BDX - 3 + k * 2, y + 1.22, BDZ + 3.0, 1.7, 0.55, 0.7, k % 3 ? CREAM : VELVET_N, 10, 0.1 * (k - 1.5));
    solid(1, BDX - 4.4, BDX + 4.4, y, y + 0.95, BDZ - 4.4, BDZ + 4.4);
    sbox(mb, 1, BDX, y, BDZ + 5.6, 14, 4.2, 0.5, WALNUT, 7);
    mb.box(BDX, y + 4.3, BDZ + 5.5, 14.2, 0.1, 0.6, GOLD, 9);
    for (let sd = -1; sd <= 1; sd += 2) {
      sbox(mb, 1, BDX + sd * 6.2, y, BDZ + 4.3, 1.4, 0.7, 1.0, WALNUT, 7);
      mb.cyl(BDX + sd * 6.2, y + 1.2, BDZ + 4.3, 0.7, 0.8, WARM, 2);
      mb.cyl(BDX + sd * 6.2, y + 0.75, BDZ + 4.3, 0.2, 0.1, GOLD, 9);
    }
    sofa(mb, 1, 30, y, 132, 4.5, Math.PI, VELVET_R);
    roundTable(mb, 1, 30, y, 135.6, 0.9, 0.5);
    spot('bed', 1, BDX, y, BDZ - 6, 4.5);
    // ---- 浴室（左）: 歩いて入れる丸い大理石ジャグジー（階段・水中ベンチ・半透明の泡立つ湯・水中ライト）、寝椅子、鉢 ----
    const JX = -40, JZ = 146;
    {
      const RO = 5.0, RI = 4.35, RS = 5.55, H = 0.90, WY = 0.82, SEG = 64;
      // 外周ステップリングと外縁（中が空洞）
      mb.geo(new THREE.CylinderGeometry(RS, RS, 0.28, SEG, 1, true), mat(JX, y + 0.14, JZ), MARBLE, 24);
      mb.geo(new THREE.RingGeometry(RO, RS, SEG, 1), mat(JX, y + 0.28, JZ, -Math.PI / 2, 0, 0), MARBLE, 24);
      mb.geo(ringOf(RS, 0.04), mat(JX, y + 0.28, JZ, Math.PI / 2, 0, 0), GOLD, 9);
      // 外壁・内壁・上面リム
      mb.geo(new THREE.CylinderGeometry(RO, RO, H - 0.28, SEG, 1, true), mat(JX, y + 0.28 + (H - 0.28) / 2, JZ), MARBLE, 24);
      mb.geo(new THREE.RingGeometry(RI, RO, SEG, 1), mat(JX, y + H, JZ, -Math.PI / 2, 0, 0), MARBLE, 24);
      mb.geo(ringOf(RO, 0.08), mat(JX, y + H + 0.02, JZ, Math.PI / 2, 0, 0), GOLD, 9);
      mb.geo(ringOf(RI, 0.04), mat(JX, y + H + 0.01, JZ, Math.PI / 2, 0, 0), GOLD, 9);
      for (let k = 0; k < SEG; k++) {
        const a0 = k / SEG * TAU, a1 = (k + 1) / SEG * TAU, am = (a0 + a1) / 2;
        const p = function (a, yy) { return [JX + Math.cos(a) * RI, yy, JZ + Math.sin(a) * RI]; };
        mb.quad(p(a0, y + 0.04), p(a1, y + 0.04), p(a1, y + H), p(a0, y + H), [0.36, 0.70, 0.82], 24, [-Math.cos(am), 0, -Math.sin(am)]);
      }
      // 沈み込んだアクア大理石の底・水中ベンチ・水中シアン光輪
      mb.geo(new THREE.CircleGeometry(RI, SEG), mat(JX, y + 0.04, JZ, -Math.PI / 2, 0, 0), [0.34, 0.72, 0.84], 24);
      mb.geo(ringOf(RI - 0.06, 0.035), mat(JX, y + 0.36, JZ, Math.PI / 2, 0, 0), [0.35, 0.92, 1.0], 2);
      for (let k = 8; k < 24; k++) {
        const a = k / 32 * TAU, bx = JX + Math.cos(a) * 3.85, bz = JZ + Math.sin(a) * 3.85;
        mb.box(bx, y + 0.21, bz, 0.82, 0.34, 0.82, [0.78, 0.88, 0.92], 24, -a);
      }
      // +x 側（部屋入口向き）の歩行用出入り階段（外ステップ＋縁またぎ段＋水中ステップ＋金手すり）
      sbox(mb, 1, JX + 5.30, y, JZ, 0.9, 0.42, 2.4, MARBLE, 24);
      solid(1, JX + 4.35, JX + 5.00, y, y + 0.86, JZ - 1.1, JZ + 1.1);
      sbox(mb, 1, JX + 4.02, y, JZ, 0.85, 0.44, 2.2, [0.46, 0.78, 0.88], 24);
      for (const sd of [-1, 1]) mb.geo(new THREE.TorusGeometry(0.45, 0.032, 8, 20, Math.PI), mat(JX + 4.68, y + H, JZ + sd * 1.15, 0, Math.PI / 2, 0), GOLD, 9);
      // 入口（+x 側 |a| < 0.36）以外の外周リムだけに当たり判定を置き、中は空洞で自由に入れる
      for (let k = 0; k < 16; k++) {
        const a = (k + 0.5) / 16 * TAU;
        if (Math.cos(a) > 0.82) continue;
        const rx = JX + Math.cos(a) * 4.68, rz = JZ + Math.sin(a) * 4.68;
        solid(1, rx - 0.48, rx + 0.48, y, y + H, rz - 0.48, rz + 0.48);
      }
      // 半透明で泡立つ水面
      poolW.geo(new THREE.CircleGeometry(RI - 0.02, SEG), mat(JX, y + WY, JZ, -Math.PI / 2, 0, 0), [1, 1, 1], 1);
      addWaterZone({ deck: 1, shape: 'cyl', x: JX, z: JZ, r: RI - 0.05, yBot: y + 0.04, yWat: y + WY, name: 'ロイヤル・ジャグジー' });
    }
    for (let k = 0; k < 3; k++) lounger(mb, 1, -26 - k * 2.4, y, 132, 0);
    planter(mb, 1, -52, y, 160, 1.2, 4.5);
    planter(mb, 1, -24, y, 164, 1.0, 0);
    // ---- 格納庫: 大型発進パッド、拡幅された船首発進口、積み荷、双対操作盤、大型重採掘艦（機首は船首の方） ----
    mb.box(0, y + 0.015, 205, 38.4, 0.03, 40.4, [0.95, 0.72, 0.14], 0);
    mb.box(0, y + 0.032, 205, 36.8, 0.03, 38.8, [0.18, 0.20, 0.24], 6);
    for (let sd = -1; sd <= 1; sd += 2) {
      // 発進パッド両脇の光るシアン誘導ライン＆格納庫スタンション灯
      mb.box(sd * 18.0, y + 0.05, 205, 0.28, 0.03, 37.6, [0.28, 0.90, 1.0], 2);
      mb.box(sd * 11.2, y + 0.048, 205, 0.18, 0.02, 34.0, [0.95, 0.72, 0.14], 0);
      [186, 204, 222].forEach(function (pz) {
        sbox(mb, 1, sd * 21.8, y, pz, 0.7, 3.2, 0.7, [0.22, 0.24, 0.28], 6);
        mb.box(sd * 21.42, y + 1.8, pz, 0.12, 2.2, 0.26, [0.28, 0.90, 1.0], 2);
      });
    }
    for (let z = 178; z <= 228; z += 5) mb.box(0, y + 0.05, z, 0.55, 0.03, 2.6, [1.0, 0.74, 0.18], 2);
    // 船首の大型発進口フレーム（幅 36.4m・高さ 7.4m に拡幅。大型重採掘艦の翼幅 34m が余裕で通る）
    mb.box(0, CE1 - 0.5, Z1_END - 0.3, 36.8, 0.55, 0.4, [1.0, 0.56, 0.14], 2);
    for (let sd = -1; sd <= 1; sd += 2) {
      mb.box(sd * 18.2, y + 3.75, Z1_END - 0.3, 0.55, 7.5, 0.4, [1.0, 0.56, 0.14], 2);
      mb.box(sd * 17.5, y + 3.75, Z1_END - 0.26, 0.16, 7.1, 0.24, [0.28, 0.90, 1.0], 2);
    }
    for (let k = -3; k <= 3; k++) mb.box(k * 4.8, y + 3.75, Z1_END - 0.12, 0.32, 7.2, 0.2, [0.16, 0.18, 0.22], 6);
    // 積み荷コンテナ（大型翼の邪魔にならないよう両壁ぎわ x = ±33..41 へ配置）
    for (let k = 0; k < 8; k++) {
      const sd = k % 2 ? 1 : -1, z = 178 + Math.floor(k / 2) * 6.5, n = 1 + (k * 7) % 3;
      for (let q = 0; q < n; q++) sbox(mb, 1, sd * (33 + (k % 3) * 3.5), y + q * 2.2, z, 3.4, 2.2, 3.4, q % 2 ? [0.65, 0.42, 0.18] : [0.24, 0.44, 0.58], 0);
    }
    // 双対の格納庫管制コンソール（後部タラップの左右）
    for (let sd = -1; sd <= 1; sd += 2) {
      sbox(mb, 1, sd * 13.5, y, 179.5, 3.4, 1.15, 1.25, [0.26, 0.28, 0.33], 6);
      mb.box(sd * 13.5, y + 1.38, 179.15, 3.1, 1.05, 0.08, [0.3, 0.9, 1.0], 8);
      mb.box(sd * 13.5, y + 1.18, 179.5, 3.5, 0.06, 1.32, GOLD, 9);
    }
    // 大型重採掘艦の当たり判定（胴体・鉱石ポッド・高い外翼。外翼の下 y < 2.3m は歩いてくぐれる！）
    solid(1, -5.2, 5.2, y, y + 6.6, 189.2, 223.8);
    solid(1, -10.2, -4.8, y, y + 5.2, 194.2, 213.0);
    solid(1, 4.8, 10.2, y, y + 5.2, 194.2, 213.0);
    solid(1, -17.0, -10.0, y + 2.3, y + 5.6, 191.8, 212.2);
    solid(1, 10.0, 17.0, y + 2.3, y + 5.6, 191.8, 212.2);
    spot('craft', 1, 0, y, 184.5, 8.0);
    SK.CRAFT_STAND = [0, y + 0.02, 182.5];
  }

  // ---- 2階: 吹き抜けを囲む回廊（ガラスの手すり）、展望ラウンジ、ダイニング、書斎と星図、ブリッジ ----
  function buildDeck2Props(mb, glass, holo) {
    const y = FL2, hx = HOLE.x, ST = SK.STAIRS;
    // 吹き抜けの手すり（両わき x = ±14 と、前 z = 62 の |x| < 10）
    const rail = function (x0, z0, x1, z1) {
      glass.quad([x0, y, z0], [x1, y, z1], [x1, y + 1.05, z1], [x0, y + 1.05, z0], [1, 1, 1], 0, [z1 - z0, 0, x0 - x1]);
      const L = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(x1 - x0, z1 - z0);
      mb.geo(G.box, mat((x0 + x1) / 2, y + 1.1, (z0 + z1) / 2, 0, a, 0, 0.14, 0.1, L), GOLD, 9);
      const n = Math.max(1, Math.round(L / 3));
      for (let k = 0; k <= n; k++) mb.box(x0 + (x1 - x0) * k / n, y + 0.55, z0 + (z1 - z0) * k / n, 0.09, 1.1, 0.09, GOLD, 9);
      solid(2, Math.min(x0, x1) - 0.15, Math.max(x0, x1) + 0.15, y - 0.5, y + 1.1, Math.min(z0, z1) - 0.15, Math.max(z0, z1) + 0.15);
    };
    for (let sd = -1; sd <= 1; sd += 2) rail(sd * hx, IN_Z + 0.2, sd * hx, HOLE.z1);
    rail(-ST.x0, HOLE.z1, ST.x0, HOLE.z1);
    elevator(mb, glass, 2, 0, y, 72, 0);
    // 展望ラウンジ: 後ろの窓（ビーチと海）を向いたソファ
    for (let sd = -1; sd <= 1; sd += 2) {
      sofa(mb, 2, sd * 21, y, 46, 5, 0, VELVET_T);
      sofa(mb, 2, sd * 29, y, 46, 5, 0, VELVET_T);
      roundTable(mb, 2, sd * 25, y, 43.2, 0.9, 0.45);
      armchair(mb, 2, sd * 34, y, 52, -sd * 0.6, LEATHER);
      floorLamp(mb, 2, sd * 17, y, 50, 1.8);
      planter(mb, 2, sd * 40, y, 58, 1.1, 4);
    }
    // 回廊の前（吹き抜けを見下ろす）の椅子
    for (let sd = -1; sd <= 1; sd += 2) armchair(mb, 2, sd * 5, y, 65, Math.PI, VELVET_R);
    // ---- ダイニング: 長いテーブルと椅子16脚、テーブルの上のシャンデリア2つ、壁ぎわの飾り棚 ----
    const DZ0 = 88, DZ1 = 110, DZ = (DZ0 + DZ1) / 2;
    sbox(mb, 2, 0, y + 0.7, DZ, 3.2, 0.08, DZ1 - DZ0, BLACK, 11);
    mb.box(0, y + 0.66, DZ, 3.3, 0.06, DZ1 - DZ0 + 0.1, GOLD, 9);
    for (let k = 0; k < 4; k++) mb.box(0, y + 0.35, DZ0 + 2 + k * (DZ1 - DZ0 - 4) / 3, 1.2, 0.7, 0.5, WALNUT, 7);
    solid(2, -1.6, 1.6, y, y + 0.78, DZ0, DZ1);
    for (let k = 0; k < 8; k++) for (let sd = -1; sd <= 1; sd += 2) {
      const z = DZ0 + 1.6 + k * (DZ1 - DZ0 - 3.2) / 7, x = sd * 2.25;
      fur(2, 'diningChair', x, y, z, -sd * Math.PI / 2, { s: 1.12, pal: { fabric: [VELVET_R[0], VELVET_R[1], VELVET_R[2], 10] } });
      if (k % 2 === 0) { mb.cyl(sd * 0.6, y + 0.95, z + 1.2, 0.08, 0.4, GOLD, 9, 0, 0, true); mb.sph(sd * 0.6, y + 1.2, z + 1.2, 0.12, 0.2, 0.12, WARM, 2); }
    }
    for (let k = -1; k <= 1; k++) fur(2, 'vaseFlowers', 0, y + 0.78, DZ + k * 7, k, { s: 1.3 }, true);
    chandelier(mb, 0, CE2, 14.6, DZ - 5, 2.0);
    chandelier(mb, 0, CE2, 14.6, DZ + 5, 2.0);
    for (let sd = -1; sd <= 1; sd += 2) {
      sbox(mb, 2, sd * 30, y, DZ, 1.2, 1.0, 14, WALNUT, 7);
      mb.box(sd * 30, y + 1.03, DZ, 1.3, 0.06, 14.1, BLACK, 11);
      for (let k = -1; k <= 1; k++) { mb.cyl(sd * 30, y + 1.4, DZ + k * 5, 0.5, 0.7, GOLD, 9); mb.sph(sd * 30, y + 1.95, DZ + k * 5, 0.5, 0.4, 0.5, WARM, 2); }
    }
    // ---- 書斎と星図: 革の椅子、星図の台（本棚は両わきの個室の壁に。buildCabins） ----
    for (let sd = -1; sd <= 1; sd += 2) {
      armchair(mb, 2, sd * 30, y, 136, sd * 1.2, LEATHER);
      armchair(mb, 2, sd * 30, y, 154, sd * 1.9, LEATHER);
      roundTable(mb, 2, sd * 32, y, 145, 0.8, 0.55);
      floorLamp(mb, 2, sd * 34, y, 140, 1.8);
    }
    mb.cyl(0, y + 0.5, 145, 6.4, 1.0, BLACK, 11);
    mb.geo(ringOf(3.2, 0.1), mat(0, y + 1.0, 145, Math.PI / 2, 0, 0), GOLD, 9);
    mb.geo(G.ring, mat(0, y + 1.06, 145, Math.PI / 2, 0, 0, 5.6, 5.6, 5.6), [0.3, 0.9, 1.0], 2);
    solid(2, -3.2, 3.2, y, y + 1.0, 141.8, 148.2);
    SK.mapHolo = [0, y + 2.6, 145];
    spot('map', 2, 0, y, 145, 4.8);
    // ---- ブリッジ: 操縦席（前を向く。頭上はガラス）、扇形の計器、左右の計器 ----
    const HZ = 200;
    sbox(mb, 2, 0, y, HZ, 1.9, 0.7, 1.9, LEATHER, 16);
    mb.box(0, y + 1.5, HZ - 0.95, 1.9, 1.8, 0.35, LEATHER, 16);
    mb.box(0, y + 0.06, HZ, 2.4, 0.12, 2.4, GOLD, 9);
    for (let sd = -1; sd <= 1; sd += 2) { mb.box(sd * 1.1, y + 1.05, HZ + 0.3, 0.3, 0.2, 1.5, BLACK, 11); mb.box(sd * 1.1, y + 1.17, HZ + 0.9, 0.24, 0.04, 0.3, [0.3, 0.9, 1.0], 2); }
    spot('helm', 2, 0, y, HZ - 3, 2.6);
    SK.helmSeat = [0, y + 0.7, HZ];
    SK.HELM_STAND = [0, y + 0.02, HZ - 3];
    for (let k = -5; k <= 5; k++) {
      const a = k * 0.17, x = Math.sin(a) * 9.0, z = HZ + 2 + Math.cos(a) * 9.0;
      mb.box(x, y + 0.55, z, 1.8, 1.1, 1.3, BLACK, 11, a);
      mb.geo(G.box, mat(x, y + 1.25, z - Math.cos(a) * 0.2, -0.6, a, 0, 1.6, 0.06, 0.9), k % 3 ? [0.3, 0.9, 1.0] : [1.0, 0.6, 0.2], 8);
      mb.geo(G.box, mat(x, y + 1.12, z - Math.cos(a) * 0.62, 0, a, 0, 1.8, 0.05, 0.06), GOLD, 9);
      solid(2, x - 1.0, x + 1.0, y, y + 1.1, z - 0.8, z + 0.8);
    }
    for (let sd = -1; sd <= 1; sd += 2) {
      sbox(mb, 2, sd * 18, y, 184, 1.3, 1.05, 14, BLACK, 11);
      mb.geo(G.box, mat(sd * 17.6, y + 1.2, 184, 0, 0, sd * 0.6, 0.06, 0.9, 13), [0.3, 0.9, 1.0], 8);
      if (sd < 0) planter(mb, 2, sd * 21.5, y, 162.5, 0.9, 0);        // 左舷天文台・バイオラボ入口わき（右 +x は船長室）
    }
    SK.warpHolo = [0, y + 4.7, 182];
  }


  // ---- 足した部屋と設備: シアター・遊びの部屋（2階）、ジム・キッチン（1階）、寝室のテレビ、浴室の洗面台と浴槽 ----
  function buildExtras(mb) {
    const P = Math.PI, H2 = P / 2;
    // holo: 空中の大画面 [幅, 中心 x, y, z]（js/tv.js）
    const tv = function (deck, id, x, y, z, ry, s, sx, sz, r, holo) {
      const t = fur(deck, 'tv', x, y, z, ry, { s: s }, true);
      if (!t) return;
      SK.tvList.push({ id: id, a: t.anchor('screen'), ny: ry, holo: holo });
      spots.push({ id: 'tv', tv: id, deck: deck, p: [sx, deck === 2 ? FL2 : FL1, sz], r: r, wall: [x, z] });
    };
    // 2階の右: ホームシアター（7m の画面・2列の革の椅子・大きなスピーカー）
    let y = FL2;
    mb.box(31, y + 0.012, 79.5, 13, 0.02, 15, [0.09, 0.07, 0.11], 10);
    // 画面の後ろの壁（布張り）と、遊びの部屋の後ろの壁（くるみの板）
    sbox(mb, 2, 31, y, 86.75, 15, CE2 - y, 0.3, [0.07, 0.06, 0.09], 10);
    sbox(mb, 2, -31, y, 86.75, 15, CE2 - y, 0.3, WALNUT, 7);
    for (let sd = -1; sd <= 1; sd += 2) mb.box(sd * 31, CE2 - 0.6, 86.55, 15, 0.08, 0.1, WARM, 2);
    fur(2, 'tvConsole', 31, y, 85.9, P, { s: [3.0, 1, 1.2] });
    tv(2, 'ship', 31, y + 3.0, 86.15, P, 5.0, 31, 79, 7.5, [11.0, 31, y + 3.95, 84.0]);
    for (let sd = -1; sd <= 1; sd += 2) fur(2, 'speaker', 31 + sd * 5.6, y, 85.7, P, { s: 1.5 });
    for (let row = 0; row < 2; row++) for (let k = 0; k < 5; k++) fur(2, 'recliner', 31 + (k - 2) * 1.12, y, 77.5 - row * 3.4, 0);
    fur(2, 'plantPalm', 24.5, y, 85.5, 0, { s: 1.3 }); fur(2, 'plantPalm', 37.5, y, 85.5, 2, { s: 1.3 });
    // 2階の左: 遊びの部屋（ビリヤード台と下がる灯り、カードの丸テーブル、革のソファ、酒の棚、柱時計）
    fur(2, 'poolTable', -31, y, 77, 0);
    for (let k = -1; k <= 1; k++) {
      fur(2, 'pendant', -31 + k * 0.95, y + 3.4, 77, 0, { s: 1.2 }, true);
      mb.cyl(-31 + k * 0.95, (y + 3.4 + CE2) / 2, 77, 0.012, CE2 - y - 3.4, BLACK, 11, 0, 0, true);
    }
    fur(2, 'roundDining', -39, y, 71.5, 0);
    for (let k = 0; k < 4; k++) { const a = k / 4 * 2 * P + P / 4; fur(2, 'diningChair', -39 + Math.sin(a) * 1.05, y, 71.5 + Math.cos(a) * 1.05, a + P); }
    fur(2, 'chesterfield', -23.6, y, 77, -H2);
    fur(2, 'sideTable', -23.6, y, 79.6, 0); fur(2, 'tableLamp', -23.6, y + 0.57, 79.6, 0, null, true);
    for (let k = 0; k < 2; k++) fur(2, 'wineRack', -36.2 + k * 1.35, y, 85.75, P);
    fur(2, 'clock', -33.6, y, 85.8, P);
    fur(2, 'globe', -26, y, 71.5, 0.6);
    // 1階の右の前: ジム（窓を向いて走る台・自転車・ダンベルとベンチ・マッサージ椅子）
    y = FL1;
    mb.box(47, y + 0.012, 71, 14, 0.02, 18, [0.13, 0.13, 0.14], 6);
    for (let k = 0; k < 3; k++) fur(1, 'treadmill', 50.5, y, 64 + k * 2.1, -H2);
    for (let k = 0; k < 2; k++) fur(1, 'exerciseBike', 50.8, y, 71.0 + k * 1.6, H2);
    fur(1, 'weightRack', 44, y, 79.4, P); fur(1, 'weightBench', 44, y, 76.6, H2);
    for (let k = 0; k < 2; k++) fur(1, 'massageChair', 41.2, y, 64.2 + k * 2.2, -H2);
    fur(1, 'plantFig', 40.5, y, 79.2, 0, { s: 1.2 });
    // 1階の左の前: キッチン（壁ぎわの台所2つ・冷蔵庫2台・アイランドと椅子）
    const kx = -(xIn(FL1 + 0.3, 70) - 0.4);
    fur(1, 'kitchenRun', kx + 0.31, y, 68.2, H2); fur(1, 'kitchenRun', kx + 0.31, y, 71.8, H2);
    fur(1, 'fridge', kx + 0.36, y, 74.1, H2); fur(1, 'fridge', kx + 0.36, y, 75.02, H2);
    fur(1, 'espresso', kx + 0.24, y + 0.92, 69.65, H2, { s: 0.9 }, true);
    fur(1, 'island', kx + 3.0, y, 70, H2);
    for (let k = 0; k < 3; k++) fur(1, 'barStool', kx + 4.05, y, 69.2 + k * 0.8, -H2);
    fur(1, 'plantPalm', kx + 0.8, y, 77, 0);
    // 主寝室: ベッドに向いたテレビ、たんす2つ、鏡台、鉢植え
    fur(1, 'tvConsole', 40, y, 136.8, 0, { s: [1.6, 1, 1] });
    tv(1, 'shipBed', 40, y + 1.17, 136.85, 0, 1.5, 40, 139.2, 2.6, [4.8, 40, y + 2.55, 138.3]);
    fur(1, 'wardrobe', 47, y, 121.62, 0, { s: [1, 1.3, 1] }); fur(1, 'wardrobe', 49.05, y, 121.62, 0, { s: [1, 1.3, 1] });
    fur(1, 'dresser', 23.8, y, 121.56, 0);
    fur(1, 'plantFig', 53, y, 124, 0, { s: 1.2 }); fur(1, 'plantFig', 21, y, 168, 1, { s: 1.2 });
    // 浴室: 洗面台・中に入れる置き型浴槽（お湯つき）・マッサージ椅子・鉢植え
    fur(1, 'vanity', -26, y, 121.6, 0, { s: 1.3 });
    fur(1, 'bathtub', -28, y, 160, 0.25, { s: 1.15 }, true);
    poolW.geo(new THREE.CircleGeometry(1, 32), mat(-28, y + 0.56, 160, -H2, 0.25, 0, 0.86, 0.42, 1), [1, 1, 1], 1);
    addWaterZone({ deck: 1, shape: 'cyl', x: -28, z: 160, r: 0.95, yBot: y + 0.14, yWat: y + 0.56, name: 'ロイヤル・バスタブ' });
    fur(1, 'massageChair', -50, y, 128, P * 0.75); fur(1, 'massageChair', -47.6, y, 126.6, P * 0.85);
    fur(1, 'plantPalm', -31.5, y, 122.6, 0, { s: 1.2 });
    // 2階 書斎: 机と画面、地球儀
    y = FL2;
    for (let sd = -1; sd <= 1; sd += 2) {
      fur(2, 'desk', sd * 24, y, 158, 0); fur(2, 'officeChair', sd * 24, y, 158.9, P); fur(2, 'computer', sd * 24, y + 0.76, 158, 0, null, true);
      fur(2, 'globe', sd * 25.5, y, 129, sd);
    }
  }

  // ---- アクアリス号 豪華設備アップグレード ----
  //  ドーム: 海上シャンパン・ガゼボ＆サンセットバー、ビーチ焚き火ラウンジ
  //  1階:    美術館クリスタルギャラリー、植物園3段噴水アトリウム、2連床〜天井巨大サンゴ水槽、パティスリー＆シャンパンサロン、
  //          ピアノ特設ステージ、フィンランド式シダーサウナ＆屋内温水プール、彫刻プロムナード、主寝室暖炉ラウンジ、格納庫管制・電源ポッド
  //  2階:    モンテカルロ・カジノ（ルーレット・ポーカー・未来アーケード）、VIP個室ダイニング＆ワインギャラリー、
  //          図書館リーディング・アルコーブ＆黄金天球儀、左舷・大型天文台＆太陽系オーラリー、未来メディカル再生ポッド＆水耕バイオラボ、
  //          旗艦ブリッジ副官コマンドステーション＆ムード照明コンソール
  SK.MOODS = [
    { name: 'シャンパン・ラグジュアリー（標準暖色）', c: [1.00, 0.89, 0.74], k: 1.00 },
    { name: 'サンセット・ローズ（夕映えラウンジ）',   c: [1.00, 0.68, 0.56], k: 0.94 },
    { name: 'オーシャン・アクア（深海リゾート）',     c: [0.64, 0.92, 1.00], k: 0.92 },
    { name: 'スターライト・ナイト（ムーディー夜景）', c: [0.68, 0.76, 1.00], k: 0.72 },
  ];
  SK.setMood = function (idx) {
    const m = SK.MOODS[((idx || 0) % SK.MOODS.length + SK.MOODS.length) % SK.MOODS.length];
    SU.lampTint.value.setRGB(m.c[0], m.c[1], m.c[2]);
    SU.lampK.value = m.k;
    return m;
  };
  function buildLuxuryFacilities(mb, glass, holo) {
    const P = Math.PI, H2 = P / 2;
    const CYAN = [0.28, 0.90, 1.0];

    // =========================================================================
    // 0. ガラスの球（海とビーチ）: 右舷の海上シャンパン・ガゼボ＆バー ＋ 焚き火ラウンジ
    // =========================================================================
    {
      const GX = 32, GZ = 10, GY = 1.3;
      // 砂浜(z=27.5)から海上ガゼボ(z=15.5)へのチーク桟橋と黄金手すり
      sbox(mb, 0, GX, -3.5, 21.6, 3.4, 3.5 + GY, 11.8, TEAK, 7);
      for (let z = 16.5; z <= 27.0; z += 3.5) for (let sd = -1; sd <= 1; sd += 2) {
        const yb = floorY(GX + sd * 1.6, z);
        mb.box(GX + sd * 1.6, (yb + GY) / 2, z, 0.34, Math.max(0.5, GY - yb), 0.34, WALNUT, 7);
        mb.box(GX + sd * 1.55, GY + 0.48, z, 0.08, 0.95, 0.08, GOLD, 9);
        mb.sph(GX + sd * 1.55, GY + 1.04, z, 0.24, 0.24, 0.24, WARM, 2);
      }
      for (let sd = -1; sd <= 1; sd += 2) {
        mb.box(GX + sd * 1.55, GY + 0.94, 21.6, 0.10, 0.08, 11.4, GOLD, 9);
        solid(0, GX + sd * 1.55 - 0.14, GX + sd * 1.55 + 0.14, GY, GY + 1.1, 15.8, 27.4);
      }
      // 半径 6.2m の円形水上パビリオン床＋水中ターコイズ光輪＋8本の黄金柱とリゾート屋根
      const GR = 6.2;
      mb.cyl(GX, GY - 0.35, GZ, GR * 2, 0.7, TEAK, 7);
      mb.geo(ringOf(GR + 0.04, 0.09), mat(GX, GY, GZ, H2, 0, 0), GOLD, 9);
      mb.geo(ringOf(GR + 0.25, 0.05), mat(GX, 0.08, GZ, H2, 0, 0), CYAN, 2);
      solid(0, GX - GR + 0.6, GX + GR - 0.6, -4, GY, GZ - GR + 0.6, GZ + GR - 0.6);
      for (let k = 0; k < 8; k++) {
        const a = k / 8 * TAU + 0.39, px = GX + Math.cos(a) * (GR - 0.45), pz = GZ + Math.sin(a) * (GR - 0.45);
        const yb = floorY(px, pz);
        mb.cyl(px, (yb + GY) / 2, pz, 0.42, Math.max(1, GY - yb), WALNUT, 7, 0, 0, true);
        mb.cyl(px, GY + 1.8, pz, 0.20, 3.6, GOLD, 9, 0, 0, true);
        mb.sph(px, GY + 3.45, pz, 0.30, 0.30, 0.30, WARM, 2);
        solid(0, px - 0.18, px + 0.18, GY, GY + 3.6, pz - 0.18, pz + 0.18);
      }
      mb.geo(G.cone, mat(GX, GY + 4.45, GZ, 0, 0, 0, (GR + 0.9) * 2, 1.75, (GR + 0.9) * 2), LINEN, 10);
      mb.geo(ringOf(GR - 0.1, 0.10), mat(GX, GY + 3.6, GZ, H2, 0, 0), GOLD, 9);
      mb.geo(ringOf(GR - 0.55, 0.05), mat(GX, GY + 3.55, GZ, H2, 0, 0), WARM, 2);
      // 中央の光るオニキス円形バー＆バースツール6脚＆エスプレッソ＋海向きデイベッド
      mb.cyl(GX, GY + 0.56, GZ, 3.2, 1.12, ONYX, 19);
      mb.cyl(GX, GY + 1.15, GZ, 3.6, 0.08, BLACK, 11);
      mb.geo(ringOf(1.82, 0.045), mat(GX, GY + 1.15, GZ, H2, 0, 0), GOLD, 9);
      solid(0, GX - 1.8, GX + 1.8, GY, GY + 1.2, GZ - 1.8, GZ + 1.8);
      fur(0, 'espresso', GX, GY + 1.20, GZ - 0.35, 0, { s: 0.95 }, true);
      fur(0, 'vaseFlowers', GX, GY + 1.20, GZ + 0.45, 0.4, { s: 1.2 }, true);
      for (let k = 0; k < 6; k++) {
        const a = k / 6 * TAU + 0.25;
        fur(0, 'barStool', GX + Math.sin(a) * 2.45, GY, GZ + Math.cos(a) * 2.45, a + P, { s: 1.1, pal: { chrome: [0.95, 0.74, 0.40, 9] } });
      }
      fur(0, 'chaise', GX - 3.6, GY, GZ - 2.6, -0.4);
      fur(0, 'chaise', GX + 3.6, GY, GZ - 2.6, 0.4);
      spot('bar', 0, GX, GY, GZ + 3.2, 3.5);
      // 砂浜の焚き火ファイヤーピット・ラウンジ（x = 27.5, z = 31.2）
      const FX = 27.5, FZ = 31.2, fy = floorY(FX, FZ);
      mb.cyl(FX, fy + 0.22, FZ, 2.3, 0.44, [0.90, 0.88, 0.84], 18);
      mb.geo(ringOf(1.16, 0.05), mat(FX, fy + 0.44, FZ, H2, 0, 0), GOLD, 9);
      mb.cyl(FX, fy + 0.42, FZ, 1.5, 0.14, [1.0, 0.48, 0.14], 2);
      mb.sph(FX, fy + 0.62, FZ, 0.75, 0.65, 0.75, [1.0, 0.68, 0.22], 2);
      solid(0, FX - 1.2, FX + 1.2, fy, fy + 0.7, FZ - 1.2, FZ + 1.2);
      for (let k = 0; k < 4; k++) {
        const a = k * H2 + 0.4;
        fur(0, 'armchair', FX + Math.sin(a) * 2.55, fy, FZ + Math.cos(a) * 2.55, a + P, { pal: { fabric: [0.95, 0.93, 0.88, 10] } });
      }
    }

    // =========================================================================
    // 1. 1階（y = FL1 = 2）: ギャラリー・植物園噴水・巨大水槽・パティスリー・ピアノ舞台・サウナ＆屋内プール・彫刻回廊・格納庫
    // =========================================================================
    let y = FL1;

    // (1A) 左アトリウム翼（x = -45..-31, z = 45..60）: 美術＆希少鉱石ギャラリー
    mb.box(-38, y + 0.012, 52.5, 13.5, 0.02, 14.5, [0.08, 0.10, 0.18], 10);
    mb.geo(G.box, mat(-38, y + 0.025, 45.25, 0, 0, 0, 13.6, 0.014, 0.08), GOLD, 9);
    mb.geo(G.box, mat(-38, y + 0.025, 59.75, 0, 0, 0, 13.6, 0.014, 0.08), GOLD, 9);
    fur(1, 'armillary', -38, y, 52.5, 0.3, { s: 1.35 });
    [[-43, 47], [-33, 47], [-43, 58], [-33, 58]].forEach(function (q, k) {
      fur(1, 'displayVitrine', q[0], y, q[1], k * H2);
    });
    fur(1, 'bedBench', -38, y, 46.6, 0, { s: [1.4, 1, 1.1], pal: { fabric2: [VELVET_R[0], VELVET_R[1], VELVET_R[2], 10] } });
    fur(1, 'bedBench', -38, y, 58.4, P, { s: [1.4, 1, 1.1], pal: { fabric2: [VELVET_R[0], VELVET_R[1], VELVET_R[2], 10] } });
    fur(1, 'plantFig', -45.5, y, 52.5, 0, { s: 1.3 });

    // (1B) 右アトリウム翼（x = +31..+46, z = 45..60）: 植物園コンサバトリー＆3段大理石噴水
    fur(1, 'fountainTier', 38.5, y, 52.5, 0, { s: 1.25 });
    [[32.5, 46.5], [44.5, 46.5], [32.5, 58.5], [44.5, 58.5]].forEach(function (q, k) {
      fur(1, 'hydroPod', q[0], y, q[1], k * 0.8, { s: 1.05 });
    });
    fur(1, 'bedBench', 38.5, y, 46.2, 0, { s: [1.5, 1, 1.1], pal: { fabric2: [VELVET_T[0], VELVET_T[1], VELVET_T[2], 10] } });
    fur(1, 'bedBench', 38.5, y, 58.8, P, { s: [1.5, 1, 1.1], pal: { fabric2: [VELVET_T[0], VELVET_T[1], VELVET_T[2], 10] } });
    fur(1, 'plantPalm', 31.5, y, 52.5, 0.5, { s: 1.35 });
    fur(1, 'plantPalm', 45.5, y, 52.5, 2.2, { s: 1.35 });
    // 噴水の上を飾る黄金ボタニカル・アーチ
    for (let k = 0; k < 4; k++) {
      const a = k * H2 + 0.785;
      mb.geo(ringOf(5.8, 0.08), mat(38.5, y + 0.6, 52.5, 0, a, 0), GOLD, 9);
    }

    // (1C) 受付横のムード照明コントロール卓（E で船内ライティング雰囲気を切替）
    sbox(mb, 1, 21.8, y, 50, 0.85, 1.12, 0.85, BLACK, 11);
    mb.box(21.8, y + 1.16, 50, 0.92, 0.05, 0.92, GOLD, 9);
    mb.geo(G.box, mat(21.55, y + 1.32, 50, 0, 0, 0.45, 0.06, 0.48, 0.62), CYAN, 8);
    spot('mood', 1, 20.2, y, 50, 2.8);

    // (1D) エレベーター左右（x = ±14, z = 72）: 床から天井までそびえる巨大発光サンゴ水槽コラム（2基）
    for (let sd = -1; sd <= 1; sd += 2) {
      const ax = sd * 14, az = 72;
      mb.cyl(ax, y + 0.45, az, 4.1, 0.90, MARBLE, 24);
      mb.geo(ringOf(2.08, 0.08), mat(ax, y + 0.90, az, H2, 0, 0), GOLD, 9);
      mb.cyl(ax, CE1 - 0.35, az, 4.1, 0.70, MARBLE, 24);
      mb.geo(ringOf(2.08, 0.08), mat(ax, CE1 - 0.70, az, H2, 0, 0), GOLD, 9);
      mb.geo(ringOf(1.78, 0.05), mat(ax, y + 1.0, az, H2, 0, 0), CYAN, 2);
      mb.geo(ringOf(1.78, 0.05), mat(ax, CE1 - 0.8, az, H2, 0, 0), CYAN, 2);
      // 透明な大型ガラス水槽の中: 底のアクアマリン水盤＋細い光の気泡柱＋色鮮やかなサンゴ礁・光る泡群
      mb.geo(new THREE.CircleGeometry(1.78, 36), mat(ax, y + 0.92, az, -H2, 0, 0), [1, 1, 1], 14);
      mb.cyl(ax, (y + 0.9 + CE1 - 0.7) / 2, az, 0.56, CE1 - y - 1.6, [0.14, 0.72, 0.84], 14);
      mb.cyl(ax, y + 2.8, az, 1.35, 3.8, [0.76, 0.66, 0.52], 18, 0, 0, true);
      const reef = [
        [0.85, 1.5, 0.45, 0.95, 0.55, 0.85, [0.96, 0.42, 0.54]],
        [-0.82, 2.2, 0.52, 0.90, 0.65, 0.90, [0.28, 0.86, 0.78]],
        [0.45, 3.0, -0.82, 0.85, 0.75, 0.80, [0.98, 0.76, 0.28]],
        [-0.65, 3.7, -0.68, 0.78, 0.60, 0.78, [0.72, 0.44, 0.94]],
        [0.72, 4.4, 0.35, 0.68, 0.55, 0.68, [0.98, 0.52, 0.24]],
        [-0.45, 5.1, 0.58, 0.58, 0.50, 0.58, [0.38, 0.92, 0.68]],
      ];
      reef.forEach(function (q) { mb.sph(ax + q[0], y + q[1], az + q[2], q[3], q[4], q[5], q[6], 3); });
      for (let b = 0; b < 14; b++) {
        const ba = b * 2.1, br = 0.55 + (b % 3) * 0.32, by = y + 1.5 + b * 0.44;
        mb.sph(ax + Math.cos(ba) * br, by, az + Math.sin(ba) * br, 0.14, 0.14, 0.14, CYAN, 2);
      }
      glass.geo(new THREE.CylinderGeometry(1.82, 1.82, CE1 - y - 1.6, 36, 1, true), mat(ax, (y + 0.9 + CE1 - 0.7) / 2, az), [1, 1, 1], 0);
      solid(1, ax - 2.1, ax + 2.1, y, CE1, az - 2.1, az + 2.1);
    }

    // (1E) 左プロムナード（x = -30..-18, z = 65..80）: グルメ・パティスリー＆シャンパンカフェサロン
    mb.box(-24, y + 0.012, 72.5, 12.2, 0.02, 14.5, [0.16, 0.12, 0.14], 10);
    fur(1, 'pastryCase', -28.6, y, 72.5, H2, { s: 1.12 });
    fur(1, 'espresso', -28.6, y + 0.96, 75.0, H2, { s: 0.95 }, true);
    [68.0, 72.5, 77.0].forEach(function (cz, k) {
      fur(1, 'roundDining', -21.8, y, cz, 0, { s: 0.78 });
      fur(1, 'vaseFlowers', -21.8, y + 0.60, cz, k, { s: 0.9 }, true);
      fur(1, 'diningChair', -23.0, y, cz, H2, { pal: { fabric: [VELVET_R[0], VELVET_R[1], VELVET_R[2], 10] } });
      fur(1, 'diningChair', -20.6, y, cz, -H2, { pal: { fabric: [VELVET_R[0], VELVET_R[1], VELVET_R[2], 10] } });
      fur(1, 'pendant', -21.8, y + 3.4, cz, 0, { s: 1.1 }, true);
      mb.cyl(-21.8, (y + 3.4 + CE1) / 2, cz, 0.014, CE1 - y - 3.4, GOLD, 9, 0, 0, true);
    });

    // (1F) グランドピアノ特設コンサートステージ（x = 24, z = 84）
    mb.cyl(24, y + 0.02, 84, 6.8, 0.04, BLACK, 11);
    mb.geo(ringOf(3.42, 0.05), mat(24, y + 0.04, 84, H2, 0, 0), GOLD, 9);
    mb.geo(ringOf(3.2, 0.06), mat(24, CE1 - 1.1, 84, H2, 0, 0), GOLD, 9);
    mb.geo(ringOf(3.05, 0.03), mat(24, CE1 - 1.15, 84, H2, 0, 0), WARM, 2);
    sbox(mb, 1, 24, y, 87.6, 5.4, 3.6, 0.25, WALNUT, 7);
    mb.box(24, y + 3.65, 87.6, 5.5, 0.08, 0.30, GOLD, 9);
    fur(1, 'artFrame', 24, y + 2.1, 87.45, P, { s: [3.2, 1.9, 1], pal: ART, ao: 0.1 }, true);
    spot('piano', 1, 24, y, 80.5, 3.2);

    // (1G) 右舷ラグジュアリー・ウェルネススパ（x = 45..58, z = 84..116）: フィンランド式シダーサウナ＆屋内温水プール
    // フィンランド式シダーサウナ（x = 50..57.5, z = 84.5..92.5）
    sbox(mb, 1, 57.4, y, 88.5, 0.25, 3.6, 8.0, TEAK, 7);
    sbox(mb, 1, 53.7, y, 84.5, 7.4, 3.6, 0.25, TEAK, 7);
    sbox(mb, 1, 53.7, y, 92.5, 7.4, 3.6, 0.25, TEAK, 7);
    mb.box(53.7, y + 3.65, 88.5, 7.6, 0.22, 8.2, TEAK, 7);
    mb.box(53.7, y + 3.52, 88.5, 6.8, 0.04, 7.2, [1.0, 0.72, 0.36], 2);
    // 前面パノラマガラス壁（細い金の枠＋クリアガラスで外から赤い熱石ストーブと木製ベンチが見える。戸口 z = 87.2..89.8）
    for (const pz of [84.6, 87.2, 89.8, 92.4]) sbox(mb, 1, 50.0, y, pz, 0.14, 3.6, 0.14, GOLD, 9);
    mb.box(50.0, y + 0.08, 85.9, 0.14, 0.16, 2.6, GOLD, 9);
    mb.box(50.0, y + 3.52, 85.9, 0.14, 0.16, 2.6, GOLD, 9);
    mb.box(50.0, y + 0.08, 91.1, 0.14, 0.16, 2.6, GOLD, 9);
    mb.box(50.0, y + 3.52, 91.1, 0.14, 0.16, 2.6, GOLD, 9);
    mb.box(50.0, y + 3.52, 88.5, 0.14, 0.16, 2.6, GOLD, 9);
    solid(1, 49.9, 50.1, y, y + 3.6, 84.55, 87.2);
    solid(1, 49.9, 50.1, y, y + 3.6, 89.8, 92.45);
    glass.quad([50.0, y + 0.16, 84.66], [50.0, y + 0.16, 87.14], [50.0, y + 3.44, 87.14], [50.0, y + 3.44, 84.66], [1, 1, 1], 0, [-1, 0, 0]);
    glass.quad([50.0, y + 0.16, 89.86], [50.0, y + 0.16, 92.34], [50.0, y + 3.44, 92.34], [50.0, y + 3.44, 89.86], [1, 1, 1], 0, [-1, 0, 0]);
    // 2段シダーベンチ＆熱石サウナストーブ
    sbox(mb, 1, 56.4, y, 88.5, 1.3, 1.05, 7.2, TEAK, 7);
    sbox(mb, 1, 55.2, y, 88.5, 1.1, 0.52, 7.2, TEAK, 7);
    fur(1, 'saunaStove', 52.0, y, 85.9, 0.4, { s: 1.15 });
    spot('sauna', 1, 52.6, y, 88.6, 3.6);
    // 屋内温水リラクゼーションプール（x = 46..56, z = 96..113。水深約1.0m・階段で歩いて入って泳げるインフィニティプール！）
    const PX = 51.0, PZ = 104.5, PW = 9.2, PL = 15.6, PH = 1.12, PWY = 1.04;
    // 外周の大理石プール壁（西 -x 側の階段口 z = 98.0..100.8 だけ空けて歩きやすく）
    sbox(mb, 1, PX, y, PZ - PL / 2 + 0.4, PW, PH, 0.8, MARBLE, 24);
    sbox(mb, 1, PX, y, PZ + PL / 2 - 0.4, PW, PH, 0.8, MARBLE, 24);
    sbox(mb, 1, PX + PW / 2 - 0.4, y, PZ, 0.8, PH, PL - 1.6, MARBLE, 24);
    // 西側の壁を階段口の上下に分割（z = 97.5..98.0 と z = 100.8..111.5）
    sbox(mb, 1, PX - PW / 2 + 0.4, y, 97.75, 0.8, PH, 0.5, MARBLE, 24);
    sbox(mb, 1, PX - PW / 2 + 0.4, y, 106.15, 0.8, PH, 10.7, MARBLE, 24);
    // 階段口（外側2段＋縁踊り場＋水中2段でスムーズに水の中へ降りられる）
    sbox(mb, 1, PX - PW / 2 - 0.65, y, 99.4, 0.7, 0.40, 2.8, MARBLE, 24);
    sbox(mb, 1, PX - PW / 2 - 0.05, y, 99.4, 0.5, 0.78, 2.8, MARBLE, 24);
    sbox(mb, 1, PX - PW / 2 + 0.40, y, 99.4, 0.8, 0.96, 2.8, MARBLE, 24);
    sbox(mb, 1, PX - PW / 2 + 1.15, y, 99.4, 0.7, 0.64, 2.8, [0.42, 0.78, 0.88], 24);
    sbox(mb, 1, PX - PW / 2 + 1.85, y, 99.4, 0.7, 0.32, 2.8, [0.42, 0.78, 0.88], 24);
    // プール底のターコイズ大理石＆水中LED光輪＆金の縁
    mb.box(PX, y + 0.03, PZ, PW - 1.5, 0.06, PL - 1.5, [0.30, 0.70, 0.82], 24);
    mb.box(PX, y + 0.48, PZ - PL / 2 + 0.82, PW - 1.6, 0.06, 0.05, CYAN, 2);
    mb.box(PX, y + 0.48, PZ + PL / 2 - 0.82, PW - 1.6, 0.06, 0.05, CYAN, 2);
    mb.box(PX + PW / 2 - 0.82, y + 0.48, PZ, 0.05, 0.06, PL - 1.6, CYAN, 2);
    mb.box(PX, y + PH + 0.02, PZ - PL / 2 + 0.04, PW + 0.1, 0.05, 0.08, GOLD, 9);
    mb.box(PX, y + PH + 0.02, PZ + PL / 2 - 0.04, PW + 0.1, 0.05, 0.08, GOLD, 9);
    mb.box(PX + PW / 2 - 0.04, y + PH + 0.02, PZ, 0.08, 0.05, PL, GOLD, 9);
    // 半透明の揺らめく温水プール水面（中央のブロック判定なし＝自由に泳げる！）
    poolW.geo(new THREE.PlaneGeometry(PW - 1.5, PL - 1.5), mat(PX, y + PWY, PZ, -H2, 0, 0), [1, 1, 1], 0);
    addWaterZone({ deck: 1, shape: 'box', x0: PX - PW / 2 + 0.75, x1: PX + PW / 2 - 0.75, z0: PZ - PL / 2 + 0.75, z1: PZ + PL / 2 - 0.75, yBot: y + 0.06, yWat: y + PWY, name: '屋内温水プール' });
    // プールサイドの金手すり＆寝椅子3脚＆ヤシ
    for (const dz of [-1.45, 1.45]) mb.geo(new THREE.TorusGeometry(0.45, 0.03, 8, 20, P), mat(PX - PW / 2 + 0.4, y + PH, 99.4 + dz, 0, H2, 0), GOLD, 9);
    [98.5, 104.5, 110.5].forEach(function (cz) { fur(1, 'chaise', 43.2, y, cz, H2); });
    fur(1, 'plantPalm', 44.5, y, 95.5, 0.3, { s: 1.3 });
    fur(1, 'plantPalm', 44.5, y, 114.0, 1.8, { s: 1.3 });

    // (1H) 1階中央50mギャラリー回廊（|x| < 18, z = 122..170）: スターライト彫刻プロムナード
    [128, 140, 152, 164].forEach(function (gz) {
      mb.box(0, CE1 - 0.35, gz, 35.4, 0.32, 0.35, GOLD, 9);
      mb.box(0, CE1 - 0.54, gz, 34.0, 0.06, 0.14, WARM, 2);
      for (let sd = -1; sd <= 1; sd += 2) {
        mb.box(sd * 17.5, y + 4.0, gz, 0.34, CE1 - y, 0.38, GOLD, 9);
      }
    });
    for (let sd = -1; sd <= 1; sd += 2) {
      fur(1, 'displayVitrine', sd * 13.0, y, 130, sd < 0 ? H2 : -H2);
      fur(1, 'displayVitrine', sd * 13.0, y, 162, sd < 0 ? H2 : -H2);
      fur(1, 'artFrame', sd * 17.64, y + 4.2, 134, sd < 0 ? H2 : -H2, { s: [3.2, 2.2, 1], pal: ART, ao: 0.1 }, true);
      fur(1, 'artFrame', sd * 17.64, y + 4.2, 158, sd < 0 ? H2 : -H2, { s: [3.2, 2.2, 1], pal: ART, ao: 0.1 }, true);
    }

    // (1I) 1階 主寝室＆ロイヤル浴室のさらなる豪華化
    chandelier(mb, 40, CE1, 6.9, 148, 2.1);
    // 主寝室 窓辺の暖炉プライベートラウンジ
    fur(1, 'fireplace', 56.5, y, 146, -H2, { s: 1.25 });
    fur(1, 'rug', 52.8, y, 146, H2, { s: [1.8, 1, 2.2] }, true);
    fur(1, 'chesterfield', 50.8, y, 146, H2);
    fur(1, 'coffeeTable', 53.3, y, 146, H2);
    fur(1, 'floorMirror', 46.8, y, 124.2, 0.3, { s: 1.2 });
    fur(1, 'bedBench', 48.0, y, 128.0, 0, { s: 1.2 });
    // ロイヤル浴室: 禅の噴水・レインシャワー・スチームサウナコーナー
    fur(1, 'fountainTier', -48.0, y, 162.0, 0, { s: 0.78 });
    fur(1, 'shower', -22.2, y, 154.0, H2, { s: 1.2 });
    fur(1, 'saunaStove', -53.5, y, 145.0, H2, { s: 1.1 });
    sbox(mb, 1, -55.8, y, 145.0, 1.2, 0.55, 6.2, TEAK, 7);

    // (1J) 1階 格納庫のハイテク整備設備（採掘艦の翼幅 |x| < 24 の外側へ配置）
    for (let sd = -1; sd <= 1; sd += 2) {
      fur(1, 'commandChair', sd * 27.5, y, 184.5, sd > 0 ? -H2 : H2, { s: 1.05 });
      [194, 202].forEach(function (cz) {
        mb.cyl(sd * 30.0, y + 1.4, cz, 2.2, 2.8, [0.20, 0.24, 0.30], 6);
        mb.cyl(sd * 30.0, y + 1.4, cz, 1.5, 2.3, CYAN, 2);
        mb.geo(ringOf(1.16, 0.08), mat(sd * 30.0, y + 2.75, cz, H2, 0, 0), GOLD, 9);
        solid(1, sd * 30.0 - 1.2, sd * 30.0 + 1.2, y, y + 2.9, cz - 1.2, cz + 1.2);
      });
    }
    [188, 206].forEach(function (gz) {
      mb.box(0, CE1 - 0.55, gz, 46, 0.45, 0.65, [0.22, 0.24, 0.28], 6);
      mb.box(0, CE1 - 0.82, gz, 42, 0.08, 0.16, [1.0, 0.72, 0.18], 2);
    });

    // =========================================================================
    // 2. 2階（y = FL2 = 11）: カジノ・VIPダイニング・図書館・天文台・メディカル＆水耕ラボ・旗艦ブリッジ
    //    ※ tests/cabins.test.cjs 準拠: 個室12室(|x|>44, z=102..162)・船長室(x>24, z=162..194)・導線・外板マージン完全保持
    // =========================================================================
    y = FL2;

    // (2A) 2階左舷 モンテカルロ・カジノ＆VIPゲームクラブ（x = -47..-21, z = 63..86）
    mb.box(-34.5, y + 0.012, 75.0, 27.5, 0.02, 23.0, [0.16, 0.05, 0.08], 10);
    fur(2, 'rouletteTable', -42.6, y, 79.5, H2, { s: 1.08 });
    fur(2, 'pendant', -42.6, y + 3.5, 79.5, 0, { s: 1.3 }, true);
    mb.cyl(-42.6, (y + 3.5 + CE2) / 2, 79.5, 0.014, CE2 - y - 3.5, GOLD, 9, 0, 0, true);
    spot('roulette', 2, -40.4, y, 79.5, 3.0);
    fur(2, 'pokerTable', -31.5, y, 67.6, 0, { s: 1.08 });
    fur(2, 'pendant', -31.5, y + 3.5, 67.6, 0, { s: 1.3 }, true);
    mb.cyl(-31.5, (y + 3.5 + CE2) / 2, 67.6, 0.014, CE2 - y - 3.5, GOLD, 9, 0, 0, true);
    for (let k = 0; k < 5; k++) {
      const a = -P * 0.36 + P * 0.72 * k / 4;
      fur(2, 'barStool', -31.5 + Math.sin(a) * 1.65, y, 67.1 + Math.cos(a) * 1.65, a + P, { s: 1.0, pal: { chrome: [0.95, 0.74, 0.40, 9] } });
    }
    fur(2, 'arcadePod', -45.2, y, 67.2, H2, { s: 1.05 });
    fur(2, 'arcadePod', -45.2, y, 71.0, H2, { s: 1.05 });
    chandelier(mb, -31.5, CE2, 15.6, 77.0, 1.7);

    // (2B) 2階 グランドダイニング拡充（VIP円卓4ブース・パティスリーカウンター・ソムリエワインギャラリー）
    [[15, 92], [15, 107], [-15, 92], [-15, 107]].forEach(function (q, idx) {
      fur(2, 'roundDining', q[0], y, q[1], 0, { s: 1.05 });
      fur(2, 'vaseFlowers', q[0], y + 0.78, q[1], idx, { s: 1.15 }, true);
      for (let k = 0; k < 4; k++) {
        const a = k * H2 + 0.785;
        fur(2, 'diningChair', q[0] + Math.sin(a) * 1.15, y, q[1] + Math.cos(a) * 1.15, a + P, { pal: { fabric: [VELVET_R[0], VELVET_R[1], VELVET_R[2], 10] } });
      }
      fur(2, 'chandelierS', q[0], y + 5.2, q[1], 0, { s: 1.25 }, true);
      mb.cyl(q[0], (y + 5.2 + CE2) / 2, q[1], 0.03, CE2 - y - 5.2, GOLD, 9, 0, 0, true);
    });
    fur(2, 'pastryCase', -24.5, y, 99.5, H2, { s: 1.15 });
    for (let k = 0; k < 4; k++) fur(2, 'wineRack', 24.5, y, 97.5 + k * 1.35, -H2, { s: 1.1 });

    // (2C) 2階 中央大図書館＆星図アトリウム（|x| < 42, z = 122..160。通路と個室扉 |x|=44 を広く確保）
    for (let sd = -1; sd <= 1; sd += 2) {
      fur(2, 'armillary', sd * 13.5, y, 145, sd * 0.4, { s: 1.25 });
      [131, 155].forEach(function (lz) {
        fur(2, 'rug', sd * 17.5, y, lz, 0, { s: [1.9, 1, 1.6] }, true);
        fur(2, 'chesterfield', sd * 19.5, y, lz, sd > 0 ? -H2 : H2);
        fur(2, 'coffeeTable', sd * 16.8, y, lz, H2);
        fur(2, 'standLamp', sd * 20.0, y, lz + 2.0, 0);
      });
    }

    // (2D) 2階左舷 大型天文台＆未来メディカル・水耕バイオラボ（x = -46..-22, z = 164..190、船長室の向かい！）
    //  前方（z = 178..190）: 大型天文台＆太陽系ホログラム・オーラリー
    const OX = -34.0, OZ = 184.0;
    mb.cyl(OX, y + 0.12, OZ, 10.6, 0.24, [0.06, 0.09, 0.18], 10);
    mb.geo(ringOf(5.32, 0.07), mat(OX, y + 0.24, OZ, H2, 0, 0), GOLD, 9);
    mb.geo(ringOf(5.05, 0.03), mat(OX, y + 0.26, OZ, H2, 0, 0), CYAN, 2);
    fur(2, 'astroTelescope', OX, y + 0.24, OZ + 0.6, -0.75, { s: 1.35 });
    spot('scope', 2, OX + 2.6, y, OZ - 1.8, 3.6);
    // 太陽系オーラリー台座（浮遊する太陽＆惑星リングは buildHolos / updateHolos で回転アニメーション）
    mb.cyl(-25.8, y + 0.48, 184.0, 3.2, 0.96, BLACK, 11);
    mb.geo(ringOf(1.62, 0.06), mat(-25.8, y + 0.96, 184.0, H2, 0, 0), GOLD, 9);
    mb.geo(ringOf(1.38, 0.03), mat(-25.8, y + 1.00, 184.0, H2, 0, 0), CYAN, 2);
    solid(2, -27.4, -24.2, y, y + 1.0, 182.4, 185.6);
    SK.orreryHolo = [-25.8, y + 2.6, 184.0];
    fur(2, 'chaise', -41.5, y, 180.5, -0.8);
    fur(2, 'chaise', -41.5, y, 187.2, -1.1);
    fur(2, 'sideTable', -41.2, y, 183.8, 0);
    fur(2, 'armillary', -25.2, y, 189.2, 0.5, { s: 1.15 });

    //  後方（z = 164..176）: 未来メディカル再生ポッド＆縦型水耕栽培バイオラボ
    mb.box(-34.0, y + 0.012, 170.0, 20.5, 0.02, 11.8, MARBLE, 24);
    for (const sz of [164.1, 175.9]) mb.box(-34.0, y + 0.03, sz, 20.6, 0.03, 0.08, CYAN, 2);
    fur(2, 'medPod', -30.0, y, 168.4, 0, { s: 1.08 });
    fur(2, 'medPod', -36.0, y, 168.4, 0, { s: 1.08 });
    SK.medScanPos = [[-30.0, y + 1.05, 168.4], [-36.0, y + 1.05, 168.4]];
    spot('medpod', 2, -33.0, y, 172.2, 3.6);
    [[-42.2, 166.0], [-42.2, 170.0], [-42.2, 174.0], [-25.0, 166.2]].forEach(function (q, k) {
      fur(2, 'hydroPod', q[0], y, q[1], k * 0.7, { s: 1.05 });
    });
    fur(2, 'commandChair', -25.8, y, 172.5, -H2, { s: 1.0 });

    // (2E) 2階 旗艦コマンドブリッジ拡充（副官コマンドステーション2基・戦術ホロ台座・ムード照明制御卓）
    fur(2, 'commandChair', -6.8, y, 202.2, 0.22, { s: 1.12 });
    fur(2, 'commandChair',  6.8, y, 202.2, -0.22, { s: 1.12 });
    for (let sd = -1; sd <= 1; sd += 2) {
      mb.cyl(sd * 9.5, y + 0.50, 193.5, 2.2, 1.0, BLACK, 11);
      mb.geo(ringOf(1.12, 0.05), mat(sd * 9.5, y + 1.00, 193.5, H2, 0, 0), GOLD, 9);
      mb.geo(ringOf(0.92, 0.025), mat(sd * 9.5, y + 1.04, 193.5, H2, 0, 0), CYAN, 2);
      holo.geo(G.sph, mat(sd * 9.5, y + 1.95, 193.5, 0, 0, 0, 1.15, 1.15, 1.15), sd < 0 ? CYAN : [1.0, 0.78, 0.35], 0);
      holo.geo(G.ring, mat(sd * 9.5, y + 1.95, 193.5, 1.1, sd * 0.5, 0, 1.7, 1.7, 1.7), CYAN, 0);
      solid(2, sd * 9.5 - 1.15, sd * 9.5 + 1.15, y, y + 1.1, 192.35, 194.65);
    }
    spot('mood', 2, -16.0, y, 184.0, 3.0);
  }

  // ================= 乗員の個室（2階の両わきに6室ずつ）と、船長室（2階の右の前。ブリッジのとなり） =================
  //  個室: 書斎の両わきの窓ぎわ。書斎の側の壁（|x| = CAB.x。くるみの板と本棚）から外板の窓まで。z は CAB.z0 から CAB.w ずつ
  //    入口の側は低い天井の下に玄関・クローゼット・浴室（シャワー・洗面台・トイレ）、窓の側は高い天井の寝室
  //    （ベッドとナイトテーブル・テレビ・ミニバー・机・窓辺の椅子）
  //  船長室: x = SUITE.x0 の壁から外板まで、z = SUITE.z0〜SUITE.z1。玄関とバー・居間（暖炉と大きなテレビ・ピアノ）・食卓・
  //    船長の机・寝室（z > SUITE.zb）と、窓辺の浴槽・洗面台・シャワー・トイレ
  //  部屋の中の物は部屋ごとの形にまとめ、部屋の中にいるか戸が開いているときだけ描く（SK.update → updateRooms）
  SK.CAB = CAB; SK.SUITE = SUITE;
  SK.rooms = []; SK.cabDoors = [];
  const ROOM_IV = [0.90, 0.88, 0.84];
  const ART = { canvas: [1, 1, 1, 25] };                                 // 額の絵（シェーダーで宇宙の抽象画）
  // 部屋ごとの布の色（頭板 fabric・ベッドの台とスロー fabric2・クッション pillow・椅子 chair）
  const CAB_PAL = [
    [[0.86, 0.83, 0.78], [0.10, 0.16, 0.34], [0.80, 0.62, 0.32], [0.10, 0.16, 0.34]],      // 紺と金
    [[0.84, 0.82, 0.78], [0.06, 0.32, 0.30], [0.88, 0.80, 0.66], [0.06, 0.32, 0.30]],      // 青緑
    [[0.80, 0.74, 0.66], [0.42, 0.08, 0.12], [0.86, 0.72, 0.50], [0.42, 0.08, 0.12]],      // ワイン色
    [[0.82, 0.82, 0.80], [0.30, 0.38, 0.28], [0.92, 0.88, 0.80], [0.30, 0.38, 0.28]],      // セージ
    [[0.78, 0.72, 0.64], [0.20, 0.20, 0.23], [0.72, 0.50, 0.30], [0.50, 0.26, 0.12]],      // 炭と革
    [[0.88, 0.85, 0.80], [0.55, 0.40, 0.24], [0.96, 0.94, 0.90], [0.55, 0.40, 0.24]],      // キャメル
  ];
  // 天井の高さ（外板が低く曲がってくる所では外板の高さ）
  function ceilAt(x, z) {
    if (xIn(CE2, z) > Math.abs(x)) return CE2;
    let lo = FL2, hi = CE2;
    for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (xIn(m, z) > Math.abs(x)) lo = m; else hi = m; }
    return lo;
  }
  function buildCabins(mb, glass) {
    const P = Math.PI, y = FL2, mainFB = FB;
    let R = null;                                                  // 今作っている部屋（中の物はその部屋の形へ）
    const put = function (name, x, yy, z, ry, opt, noSolid) { if (R) FB = R.fb; const o = fur(2, name, x, yy, z, ry, opt, noSolid); FB = mainFB; return o; };
    const tvAt = function (id, x, yy, z, ry, s, sx, sz, r, holo) {
      const t = put('tv', x, yy, z, ry, { s: s }, true);
      if (!t) return;
      SK.tvList.push({ id: id, a: t.anchor('screen'), ny: ry, holo: holo });
      spots.push({ id: 'tv', tv: id, deck: 2, p: [sx, FL2, sz], r: r, wall: [x, z], room: R });
    };
    // シャワーのガラスの仕切り（家具の anchor 'glass' = [中心, 幅, 高さ]）
    const showerGlass = function (t, ry) {
      const a = t && t.anchor('glass');
      if (!a) return;
      const dx = Math.cos(ry) * a[3] / 2, dz = -Math.sin(ry) * a[3] / 2, h = a[4] / 2;
      glass.quad([a[0] - dx, a[1] - h, a[2] - dz], [a[0] + dx, a[1] - h, a[2] + dz], [a[0] + dx, a[1] + h, a[2] + dz], [a[0] - dx, a[1] + h, a[2] - dz], [1, 1, 1], 0, [Math.sin(ry), 0, Math.cos(ry)]);
    };
    // 吊り下げの灯り（棒は天井か外板まで）
    const hang = function (x, z, s, drop) {
      const top = ceilAt(x, z) - 0.02, yb = Math.min(top - 0.6, y + drop);
      put('chandelierS', x, yb, z, 0, { s: s }, true);
      R.mb.cyl(x, (yb + top) / 2, z, 0.035, top - yb, GOLD, 9, 0, 0, true);
      R.mb.cyl(x, top - 0.04, z, 0.3, 0.08, GOLD, 9);
    };
    // 外板まで届く壁（z の所、厚さ t、|x| = xa から xb か外板まで）。-z の側の面と +z の側の面で色と見た目を変えられる
    function sectWall(m, sd, z, t, xa, xb, cA, sA, cB, sB) {
      const N = 18, M = 6, FA = [], FZ = [], E = [];
      for (let i = 0; i <= N; i++) {
        const yy = FL2 + (CE2 - FL2) * i / N, xe = Math.max(xa, Math.min(xb, xIn(yy, z) + 0.25)), ra = [], rb = [];
        for (let j = 0; j <= M; j++) { const x = sd * (xa + (xe - xa) * j / M); ra.push([x, yy, z - t / 2]); rb.push([x, yy, z + t / 2]); }
        FA.push(ra); FZ.push(rb); E.push([[sd * xe, yy, z - t / 2], [sd * xe, yy, z + t / 2]]);
      }
      m.grid(FA, 1, { col: cA, sty: sA, want: [0, 0, -1] });
      m.grid(FZ, 1, { col: cB, sty: sB, want: [0, 0, 1] });
      m.grid(E, 1, { col: cA, sty: sA, want: [sd, 0, 0] });
      m.quad([sd * xa, FL2, z - t / 2], [sd * xa, CE2, z - t / 2], [sd * xa, CE2, z + t / 2], [sd * xa, FL2, z + t / 2], cA, sA, [-sd, 0, 0]);
      solid(2, sd * xa, sd * Math.min(xb, xIn(FL2 + 1, z) + 0.3), FL2, CE2, z - t / 2, z + t / 2);
    }
    const newRoom = function (id, name, x0, x1, z0, z1) {
      R = { id: id, name: name, deck: 2, x0: x0, x1: x1, z0: z0, z1: z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, mb: new MB(), pw: new MB(), fb: COL.FURN ? new COL.FURN.Bag(COL.FURN.PAL_SHIP, 'sty') : null, doors: [],
            holos: [] };                                  // holos: トイレの上のホログラムのクラゲ [トイレの前の床の点, 向き, 天井の高さ]（roomMeshes で付ける）
      SK.rooms.push(R);
      return R;
    };
    const pal3 = function (c, st) { return [c[0], c[1], c[2], st || 10]; };

    // 大きな丸いジャグジー（直径 5.2m。中は空洞で金の手すりの間から歩いて入れる！）
    function jacuzzi(m, cx, cz) {
      const RO = 2.6, RI = 2.22, RS = 3.05, H = 0.72, WY = 0.64, SEG = 72, CHROME = [0.90, 0.90, 0.92];
      // 外周ステップリング（中は沈み込んで水深 0.59m）
      m.geo(new THREE.CylinderGeometry(RS, RS, 0.22, SEG, 1, true), mat(cx, y + 0.11, cz), MARBLE, 24);
      m.geo(new THREE.RingGeometry(RO, RS, SEG, 1), mat(cx, y + 0.22, cz, -Math.PI / 2, 0, 0), MARBLE, 24);
      m.geo(ringOf(RS, 0.03), mat(cx, y + 0.22, cz, Math.PI / 2, 0, 0), GOLD, 9);
      m.geo(new THREE.CylinderGeometry(RO, RO, H - 0.22, SEG, 1, true), mat(cx, y + 0.22 + (H - 0.22) / 2, cz), MARBLE, 24);
      m.geo(new THREE.RingGeometry(RI, RO, SEG, 1), mat(cx, y + H, cz, -Math.PI / 2, 0, 0), MARBLE, 24);
      m.geo(ringOf(RO, 0.035), mat(cx, y + H, cz, Math.PI / 2, 0, 0), GOLD, 9);
      m.geo(ringOf((RI + RO) / 2, 0.018), mat(cx, y + H + 0.004, cz, Math.PI / 2, 0, 0), GOLD, 9);
      // 内側の壁（底から縁まで。内向きの面）と、水色のタイルの底・水ぎわの青い光の帯
      for (let k = 0; k < SEG; k++) {
        const a0 = k / SEG * TAU, a1 = (k + 1) / SEG * TAU, am = (a0 + a1) / 2;
        const p = function (a, yy) { return [cx + Math.cos(a) * RI, yy, cz + Math.sin(a) * RI]; };
        m.quad(p(a0, y + 0.05), p(a1, y + 0.05), p(a1, y + H), p(a0, y + H), [0.36, 0.70, 0.82], 24, [-Math.cos(am), 0, -Math.sin(am)]);
      }
      m.geo(new THREE.CircleGeometry(RI, SEG), mat(cx, y + 0.05, cz, -Math.PI / 2, 0, 0), [0.34, 0.72, 0.84], 24);
      m.geo(ringOf(RI - 0.012, 0.018), mat(cx, y + 0.34, cz, Math.PI / 2, 0, 0), [0.45, 0.85, 1.0], 2);
      // 半透明の泡立つ湯（部屋といっしょに表示切替）
      if (R && R.pw) R.pw.geo(new THREE.CircleGeometry(RI - 0.01, SEG), mat(cx, y + WY, cz, -Math.PI / 2, 0, 0), [1, 1, 1], 1);
      // 入る所の金の手すり（部屋の側 -x）と、窓の側の湯の出口
      for (const s of [-1, 1]) m.geo(new THREE.TorusGeometry(0.32, 0.022, 8, 20, Math.PI), mat(cx - RO + 0.19, y + H, cz + s * 0.75, 0, Math.PI / 2, 0), GOLD, 9);
      m.box(cx + RO - 0.12, y + H + 0.08, cz, 0.3, 0.16, 0.7, CHROME, 12);
      m.box(cx + RO - 0.3, y + H + 0.02, cz, 0.08, 0.05, 0.6, [0.45, 0.85, 1.0], 2);
      // 縁の上: 巻いたタオル3つと小さな鉢、ろうそく
      const rm2 = (RI + RO) / 2;
      for (let i = 0; i < 3; i++) {
        const a = 3.95, rr = rm2 + (i === 2 ? 0 : (i - 0.5) * 0.18), top = i === 2 ? 0.15 : 0;
        m.geo(G.cyl, mat(cx + Math.cos(a) * rr, y + H + 0.085 + top, cz + Math.sin(a) * rr, 0, Math.PI / 2 - a, Math.PI / 2, 0.17, 0.42, 0.17), LINEN, 10);
      }
      put('plantSmall', cx + Math.cos(-0.82) * rm2, y + H, cz + Math.sin(-0.82) * rm2, 0.5, null, true);
      for (let i = 0; i < 3; i++) {
        const a = 2.2 + i * 0.22, x = cx + Math.cos(a) * (RI + RO) / 2, z = cz + Math.sin(a) * (RI + RO) / 2;
        m.cyl(x, y + H + 0.06 + i * 0.02, z, 0.07, 0.12 + i * 0.04, [0.96, 0.94, 0.88], 4);
        m.cyl(x, y + H + 0.13 + i * 0.04, z, 0.03, 0.03, WARM, 2);
      }
      // 当たり判定: 入口（-x 側）は開けて、外周リムのみ空洞リングで配置（全ブロックが r <= RO の内側＝外板の内側）
      for (let k = 0; k < 14; k++) {
        const a = (k + 0.5) / 14 * TAU;
        if (Math.cos(a) < -0.68) continue;
        const rx = cx + Math.cos(a) * 2.38, rz = cz + Math.sin(a) * 2.38;
        solid(2, rx - 0.20, rx + 0.20, y, y + H, rz - 0.20, rz + 0.20);
      }
      addWaterZone({ deck: 2, shape: 'cyl', x: cx, z: cz, r: RI - 0.04, yBot: y + 0.05, yWat: y + WY, name: '船長室ジャグジー' });
    }

    // ---- 個室 1つ（sd: 右 +1 / 左 -1、k: 後ろから何番目） ----
    function cabin(sd, k) {
      const X = CAB.x, z0 = CAB.z0 + k * CAB.w, W = CAB.w, num = 201 + k * 2 + (sd < 0 ? 1 : 0);
      const L = function (u) { return sd * (X + u); }, Z = function (v) { return z0 + v; };
      const F = function (du, dv) { return Math.atan2(sd * du, dv); };
      const cp = CAB_PAL[(k * 2 + (sd < 0 ? 3 : 0)) % CAB_PAL.length];
      const pal = { fabric: pal3(cp[0]), fabric2: pal3(cp[1]), pillow: pal3(cp[2]) }, chair = { fabric: pal3(cp[3]), pillow: pal3(cp[2]) };
      const d0 = CAB.door[0], d1 = CAB.door[1], DH = CAB.dh;
      // ---- 書斎の側の壁（戸口をあける）。書斎の側は くるみの腰板・金の線・本棚・絵 ----
      sbox(mb, 2, L(0.15), y, Z((0.15 + d0) / 2), 0.3, CE2 - y, d0 - 0.15, ROOM_IV, 1);
      sbox(mb, 2, L(0.15), y, Z((d1 + W - 0.15) / 2), 0.3, CE2 - y, W - 0.15 - d1, ROOM_IV, 1);
      mb.box(L(0.15), (y + DH + CE2) / 2, Z((d0 + d1) / 2), 0.3, CE2 - y - DH, d1 - d0, ROOM_IV, 1);
      const px = L(-0.03), HW = 3.6;
      mb.box(px, y + HW / 2, Z((0 + d0 - 0.1) / 2), 0.06, HW, d0 - 0.1, WALNUT, 7);
      mb.box(px, y + HW / 2, Z((d1 + 0.1 + W) / 2), 0.06, HW, W - d1 - 0.1, WALNUT, 7);
      mb.box(px, y + (DH + 0.1 + HW) / 2, Z((d0 + d1) / 2), 0.06, HW - DH - 0.1, d1 - d0 + 0.2, WALNUT, 7);
      mb.box(L(-0.05), y + HW + 0.03, Z(W / 2), 0.1, 0.06, W, GOLD, 9);
      mb.box(L(-0.05), y + 0.06, Z(W / 2), 0.1, 0.12, W, GOLD, 9);
      // 戸の枠（金）・部屋の番号の札・札の上の灯り
      for (const v of [d0 - 0.05, d1 + 0.05]) mb.box(L(-0.06), y + (DH + 0.1) / 2, Z(v), 0.12, DH + 0.1, 0.1, GOLD, 9);
      mb.box(L(-0.06), y + DH + 0.05, Z((d0 + d1) / 2), 0.12, 0.1, d1 - d0 + 0.2, GOLD, 9);
      mb.box(L(-0.07), y + 1.6, Z(d1 + 0.45), 0.03, 0.2, 0.34, GOLD, 9);
      mb.box(L(-0.085), y + 1.6, Z(d1 + 0.45), 0.01, 0.12, 0.26, BLACK, 11);
      put('wallSconce', L(-0.06), y + 2.3, Z(d1 + 0.45), F(-1, 0), null, true);
      // 本棚4つと、その上の大きな絵
      for (let i = 0; i < 4; i++) put('bookshelf', L(-0.06 - 0.19), y, Z(1.1 + 0.6 + i * 1.2), F(-1, 0), { s: [1, 1.4, 1] });
      put('artFrame', L(-0.06), y + 5.7, Z(3.5), F(-1, 0), { s: [3.2, 2.6, 1], pal: ART, ao: 0.1 }, true);

      const room = newRoom('cab' + num, 'クルー個室 ' + num + (sd > 0 ? '（右舷）' : '（左舷）'), Math.min(L(0.3), L(26)), Math.max(L(0.3), L(26)), Z(0.15), Z(W - 0.15));
      const door = { x: L(0.15), z: Z((d0 + d1) / 2), k: 0, kind: 0, sd: sd, w: d1 - d0, room: room };
      room.doors.push(door); SK.cabDoors.push(door);
      const rm = room.mb;
      // ---- 玄関・クローゼット・浴室（大理石の床、低い天井と縁の光） ----
      rm.box(L(3.05), y + 0.01, Z(W / 2), 5.5, 0.02, W - 0.3, MARBLE, 24);
      rm.box(L(3.05), y + 3.32, Z(W / 2), 5.5, 0.24, W - 0.3, CEIL, 13);
      rm.box(L(5.82), y + 3.17, Z(W / 2), 0.04, 0.03, W - 0.3, WARM, 2);
      rm.box(L(5.81), y + 3.45, Z(W / 2), 0.06, 0.04, W - 0.3, GOLD, 9);
      // 浴室の壁（大理石。高さは低い天井まで）と戸口
      sbox(rm, 2, L(5.5), y, Z(2.475), 0.2, 3.2, 4.65, MARBLE, 24);
      sbox(rm, 2, L(0.95), y, Z(4.7), 1.3, 3.2, 0.2, MARBLE, 24);
      sbox(rm, 2, L(4.2), y, Z(4.7), 2.8, 3.2, 0.2, MARBLE, 24);
      rm.box(L(2.2), y + 2.9, Z(4.7), 1.2, 0.6, 0.2, MARBLE, 24);
      const sh = put('shower', L(1.05), y, Z(0.15 + 0.475), F(0, 1));
      showerGlass(sh, F(0, 1));
      // トイレ（袖壁つき・幅 1.84m）: 浴室の奥の壁（となりの部屋との壁）を背に、入口の方を向く（シャワーと洗面台の間）。両わきにゴムの木。
      //  天井の丸い灯り（LS ごとの格子の点）から離れているので、真ん中の天井の下にクラゲの光の輪を置ける
      const wc = put('toilet', L(3.4), y, Z(0.45), F(0, 1));
      put('plantFig', L(2.11), y, Z(0.5), F(0, 1) + 0.4); put('plantFig', L(4.65), y, Z(0.5), F(0, 1) + 2.2);
      if (wc) R.holos.push([wc.anchor('holo'), F(0, 1), 3.2]);
      put('vanity', L(5.1), y, Z(2.45), F(-1, 0), { s: [0.9, 1, 1] });
      // 玄関: クローゼット・姿見・スーツケース・壁の灯り
      put('wardrobe', L(3.6), y, Z(W - 0.15 - 0.36), F(0, -1), { s: [1, 1.2, 1] });
      put('artFrame', L(4.2), y + 1.65, Z(4.8 + 0.01), F(0, 1), { s: [1.1, 1.4, 1], pal: ART, ao: 0.1 }, true);
      put('suitcase', L(5.15), y, Z(W - 0.5), F(-1, 0.3));
      put('wallSconce', L(0.3), y + 2.1, Z(6.1), F(1, 0), null, true);
      // ---- 寝室: ベッド（頭は隣との壁）・ナイトテーブルと灯り・足もとの長椅子・敷物・頭の上の絵 ----
      const BU = 9.6, bv = 0.15 + 1.21;
      put('bedHotel', L(BU), y, Z(bv), F(0, 1), { pal: pal });
      for (const s of [-1, 1]) {
        put('nightstand', L(BU + s * 1.32), y, Z(0.57), F(0, 1));
        put('tableLamp', L(BU + s * 1.32), y + 0.64, Z(0.55), 0, null, true);
      }
      put('bedBench', L(BU), y, Z(bv + 1.07 + 0.31), F(0, 1), { pal: pal });
      put('rug', L(BU), y, Z(2.4), 0, { s: [1.6, 1, 1.7], pal: pal }, true);
      put('artFrame', L(BU), y + 2.95, Z(0.2), F(0, 1), { s: [2.2, 1.5, 1], pal: ART, ao: 0.1 }, true);
      // ベッドの後ろの壁: くるみの板と金の線（頭板の高さの上まで）
      rm.box(L(BU), y + 1.8, Z(0.17), 7.4, 3.6, 0.04, WALNUT, 7);
      rm.box(L(BU), y + 3.62, Z(0.18), 7.5, 0.05, 0.06, GOLD, 9);
      for (const s of [-1, 1]) rm.box(L(BU + s * 3.72), y + 1.8, Z(0.18), 0.05, 3.6, 0.06, GOLD, 9);
      put('plantFig', L(6.6), y, Z(0.75), 0.5);
      for (const v of [1.3, 3.6]) put('wallSconce', L(5.6), y + 2.1, Z(v), F(1, 0), null, true);
      // テレビ（向かいの壁）・ミニバー・机と椅子
      put('tvConsole', L(BU), y, Z(W - 0.15 - 0.27), F(0, -1), { s: [1.3, 1, 1] });
      tvAt('cab' + num, L(BU), y + 1.55, Z(W - 0.15 - 0.06), F(0, -1), 1.7, L(BU), Z(5.6), 2.0, [4.6, L(BU), y + 2.5, Z(W - 1.9)]);
      put('minibar', L(12.5), y, Z(W - 0.15 - 0.27), F(0, -1));
      put('desk', L(14.6), y, Z(W - 0.15 - 0.42), F(0, -1));
      put('diningChair', L(14.6), y, Z(W - 0.15 - 1.28), F(0, 1), { pal: chair });
      put('tableLamp', L(15.2), y + 0.76, Z(W - 0.4), 0, { s: 0.8 }, true);
      // 窓辺: ひじ掛け椅子と足のせ・小さな丸テーブルと鉢・床の灯り
      put('armchair', L(14.3), y, Z(2.3), F(1, 0.45), { pal: chair });
      put('ottoman', L(15.2), y, Z(2.75), F(1, 0.45), { pal: { velvet: chair.fabric } });
      put('sideTable', L(14.0), y, Z(0.75), 0);
      put('plantSmall', L(14.0), y + 0.56, Z(0.75), 1.0, null, true);
      put('standLamp', L(15.4), y, Z(0.7), 0);
      hang(L(12.0), Z(5.0), 1.3, 5.8);
      spot('bed', 2, L(7.3), y, Z(2.0), 1.3);
      R = null;
    }

    // ---- 船長室（右 +x の前。ブリッジのとなり） ----
    function suite() {
      const x0 = SUITE.x0, z0 = SUITE.z0, z1 = SUITE.z1, zb = SUITE.zb, d0 = SUITE.door[0], d1 = SUITE.door[1], DH = SUITE.dh;
      // 後ろの壁（書斎の側。両開きの戸）・内側の壁（ブリッジの側）・前の壁（ブリッジの側、外板まで）
      sbox(mb, 2, (x0 - 0.15 + d0) / 2, y, z0, d0 - x0 + 0.15, CE2 - y, 0.3, ROOM_IV, 1);
      sbox(mb, 2, (d1 + CAB.x) / 2, y, z0, CAB.x - d1, CE2 - y, 0.3, ROOM_IV, 1);
      mb.box((d0 + d1) / 2, (y + DH + CE2) / 2, z0, d1 - d0, CE2 - y - DH, 0.3, ROOM_IV, 1);
      sbox(mb, 2, x0, y, (z0 + z1) / 2, 0.3, CE2 - y, z1 - z0 - 0.3, ROOM_IV, 1);
      sectWall(mb, 1, z1, 0.3, x0 - 0.15, 99, ROOM_IV, 1, ROOM_IV, 1);
      // 外から見える面: くるみの腰板と金の線、戸の枠、札、舵輪
      const HW = 3.6, zp = z0 - 0.18, xp = x0 - 0.18;
      mb.box((x0 - 0.21 + d0 - 0.1) / 2, y + HW / 2, zp, d0 - 0.1 - x0 + 0.21, HW, 0.06, WALNUT, 7);
      mb.box((d1 + 0.1 + CAB.x) / 2, y + HW / 2, zp, CAB.x - d1 - 0.1, HW, 0.06, WALNUT, 7);
      mb.box((x0 - 0.2 + CAB.x) / 2, y + HW + 0.03, z0 - 0.2, CAB.x - x0 + 0.2, 0.06, 0.1, GOLD, 9);
      mb.box((x0 - 0.2 + CAB.x) / 2, y + 0.06, z0 - 0.2, CAB.x - x0 + 0.2, 0.12, 0.1, GOLD, 9);
      mb.box(xp, y + HW / 2, (z0 + z1) / 2, 0.06, HW, z1 - z0 + 0.12, WALNUT, 7);
      mb.box(x0 - 0.2, y + HW + 0.03, (z0 + z1) / 2, 0.1, 0.06, z1 - z0 + 0.12, GOLD, 9);
      mb.box(x0 - 0.2, y + 0.06, (z0 + z1) / 2, 0.1, 0.12, z1 - z0 + 0.12, GOLD, 9);
      for (const x of [d0 - 0.06, d1 + 0.06]) mb.box(x, y + (DH + 0.12) / 2, z0 - 0.21, 0.12, DH + 0.12, 0.12, GOLD, 9);
      mb.box((d0 + d1) / 2, y + DH + 0.06, z0 - 0.21, d1 - d0 + 0.24, 0.12, 0.12, GOLD, 9);
      mb.box((d0 + d1) / 2, y + DH + 0.5, z0 - 0.22, 1.4, 0.32, 0.04, GOLD, 9);
      mb.box((d0 + d1) / 2, y + DH + 0.5, z0 - 0.245, 1.25, 0.2, 0.01, BLACK, 11);
      for (const x of [d0 - 0.6, d1 + 0.6]) put('wallSconce', x, y + 2.4, z0 - 0.15, P, null, true);
      for (const x of [d0 - 1.6, d1 + 1.6]) put('plantFig', x, y, z0 - 0.8, 0.4);
      put('shipWheel', xp - 0.03, y + 2.0, 168, -P / 2, { s: 1.3 }, true);

      const room = newRoom('suite', '船長室（スイート）', x0 + 0.15, 70, z0 + 0.15, z1 - 0.15);
      const door = { x: (d0 + d1) / 2, z: z0, k: 0, kind: 1, w: d1 - d0, room: room };
      room.doors.push(door); SK.cabDoors.push(door);
      const rm = room.mb;
      // 寝室との仕切り（戸口 x 29〜32.5）
      sbox(rm, 2, (x0 + 29) / 2, y, zb, 29 - x0, CE2 - y, 0.3, ROOM_IV, 1);
      rm.box(30.75, (y + 3.4 + CE2) / 2, zb, 3.5, CE2 - y - 3.4, 0.3, ROOM_IV, 1);
      sectWall(rm, 1, zb, 0.3, 32.5, 99, ROOM_IV, 1, ROOM_IV, 1);
      // 金の枠は壁の端の面をまたいで覆う（端の面と枠の面が同じ所にあると、画素ごとに入れ替わってちらつく）
      for (const x of [29.0, 32.5]) rm.box(x, y + 1.75, zb, 0.1, 3.5, 0.42, GOLD, 9);
      rm.box(30.75, y + 3.36, zb, 3.7, 0.1, 0.42, GOLD, 9);
      // 部屋の中の腰板（くるみ・高さ 3.6m）と金の線: 内側の壁・後ろの壁・仕切りの両面・前の壁
      const wain = function (x, z, sx, sz) {
        rm.box(x, y + 1.8, z, sx, 3.6, sz, WALNUT, 7);
        rm.box(x, y + 3.63, z, sx + (sx < sz ? 0.03 : 0), 0.06, sz + (sz < sx ? 0.03 : 0), GOLD, 9);
      };
      wain(x0 + 0.17, (z0 + z1) / 2, 0.04, z1 - z0 - 0.3);
      wain((x0 + 0.15 + d0) / 2, z0 + 0.17, d0 - x0 - 0.15, 0.04);
      wain((d1 + CAB.x) / 2, z0 + 0.17, CAB.x - d1, 0.04);
      const wxe = function (z) { return xIn(y + 3.65, z) - 0.05; };
      for (const sz of [-1, 1]) {
        wain((x0 + 0.15 + 29) / 2, zb + sz * 0.17, 29 - x0 - 0.15, 0.04);
        wain((32.5 + wxe(zb)) / 2, zb + sz * 0.17, wxe(zb) - 32.5, 0.04);
      }
      wain((x0 + 0.15 + wxe(z1)) / 2, z1 - 0.17, wxe(z1) - x0 - 0.15, 0.04);
      // 壁の高い所の大きな絵と、壁の灯り
      put('artFrame', 28.6, y + 5.6, z0 + 0.2, 0, { s: [3.4, 2.6, 1], pal: ART, ao: 0.1 }, true);
      put('artFrame', 40.0, y + 5.6, zb - 0.2, P, { s: [3.4, 2.6, 1], pal: ART, ao: 0.1 }, true);
      put('artFrame', x0 + 0.2, y + 5.4, 186.4, P / 2, { s: [3.0, 2.4, 1], pal: ART, ao: 0.1 }, true);
      for (const z of [170.0, 178.0]) put('wallSconce', x0 + 0.19, y + 2.6, z, P / 2, null, true);
      for (const x of [38.0, 42.0]) put('wallSconce', x, y + 2.6, zb - 0.19, P, null, true);
      // ---- 玄関（大理石の床・丸いテーブルと花・灯り）とバー（ワインの棚・カウンターとスツール） ----
      rm.box((x0 + 0.15 + CAB.x) / 2, y + 0.01, (z0 + 0.15 + 167.5) / 2, CAB.x - x0 - 0.15, 0.02, 167.5 - z0 - 0.15, MARBLE, 24);
      put('roundDining', 34, y, 166.2, 0, { s: [0.8, 1.05, 0.8] });
      put('vaseFlowers', 34, y + 0.8, 166.2, 0.3, { s: 1.4 }, true);
      hang(34, 166.2, 1.5, 5.2);
      for (let i = 0; i < 2; i++) put('wineRack', 25.0 + i * 1.25, y, z0 + 0.15 + 0.21, 0);
      put('island', 26.3, y, 165.0, 0);
      put('espresso', 25.6, y + 0.92, 164.9, 0, { s: 0.9 }, true);
      for (let i = 0; i < 3; i++) put('barStool', 25.4 + i * 0.9, y, 166.1, P);
      put('shipWheel', x0 + 0.15, y + 2.4, 164.0, P / 2, { s: 1.1 }, true);
      // ---- 居間: 暖炉とその上の大きなテレビ・チェスターフィールド・ひじ掛け椅子2つ・低いテーブル・敷物・灯り ----
      put('fireplace', x0 + 0.21, y, 174, P / 2, { s: 1.3 });
      tvAt('suite', x0 + 0.25, y + 2.75, 174, P / 2, 1.9, 30.0, 174, 2.2, [5.6, x0 + 2.6, y + 2.95, 174]);
      put('rug', 28.6, y, 174, P / 2, { s: [2.0, 1, 2.4], pal: { fabric: [0.82, 0.76, 0.64, 10], fabric2: [0.10, 0.16, 0.34, 10], pillow: [0.80, 0.62, 0.32, 10] } }, true);
      put('chesterfield', 31.2, y, 174, -P / 2);
      for (const s of [-1, 1]) {
        put('armchair', 28.2, y, 174 + s * 3.0, s < 0 ? 0 : P, { pal: { fabric: [0.10, 0.16, 0.34, 10] } });
        put('sideTable', 31.4, y, 174 + s * 1.55, 0);
        put('tableLamp', 31.4, y + 0.57, 174 + s * 1.55, 0, null, true);
      }
      put('coffeeTable', 28.3, y, 174, P / 2);
      put('standLamp', 25.0, y, 170.6, 0);
      put('plantPalm', 25.2, y, 178.6, 0.7, { s: 1.2 });
      hang(29.0, 174, 2.2, 5.0);
      // グランドピアノ（窓ぎわ。鍵盤は居間の側）
      put('piano', 44.0, y, 168.6, -P / 2);
      // 食卓（4人）と灯り
      put('roundDining', 38.5, y, 176.2, 0);
      for (let i = 0; i < 4; i++) { const a = i / 4 * 2 * P + P / 4; put('diningChair', 38.5 + Math.sin(a) * 1.05, y, 176.2 + Math.cos(a) * 1.05, a + P, { pal: { fabric: [0.10, 0.16, 0.34, 10] } }); }
      hang(38.5, 176.2, 1.2, 5.0);
      // 船長の机（窓を背に）・地球儀・望遠鏡・船の模型・本棚
      put('execDesk', 48.0, y, 175.0, -P / 2);
      put('officeChair', 49.15, y, 175.0, -P / 2);
      put('globe', 50.6, y, 178.3, 0.5);
      put('telescope', 51.2, y, 171.6, P / 2 + 0.3);
      put('shipModel', 45.2, y, 179.2, 0.3);
      for (let i = 0; i < 3; i++) put('bookshelf', 35.0 + i * 1.2, y, zb - 0.15 - 0.19, P, { s: [1, 1.4, 1] });
      // 寝室の戸口の両わきのカーテン（居間の側）
      for (const x of [28.2, 33.3]) put('curtain', x, y, zb - 0.15, P, { s: [0.8, 1.27, 1], pal: { fabric: [0.10, 0.16, 0.34, 10] } }, true);
      // ---- 寝室: 大きなベッド（頭は前の壁）・ナイトテーブル・足もとの長椅子・壁のテレビ・鏡台・衣装だんす・窓辺の寝椅子・敷物 ----
      const bx = 27.4, bz = z1 - 0.15 - 1.42, bpal = { fabric: [0.82, 0.78, 0.70, 10], fabric2: [0.10, 0.16, 0.34, 10], pillow: [0.80, 0.62, 0.32, 10] };
      put('rug', bx, y, bz - 2.6, 0, { s: [2.0, 1, 2.0], pal: bpal }, true);
      put('bed', bx, y, bz, P, { s: 1.15, pal: bpal });
      for (const s of [-1, 1]) {
        put('nightstand', bx + s * 1.95, y, z1 - 0.15 - 0.25, P);
        put('tableLamp', bx + s * 1.95, y + 0.64, z1 - 0.15 - 0.25, 0, null, true);
      }
      put('artFrame', bx, y + 2.9, z1 - 0.19, P, { s: [2.6, 1.6, 1], pal: ART, ao: 0.1 }, true);
      put('bedBench', bx, y, bz - 1.42 - 0.3, P, { s: 1.15, pal: bpal });
      put('tvConsole', 26.6, y, zb + 0.15 + 0.27, 0, { s: [1.25, 1, 1] });
      tvAt('suiteBed', 26.6, y + 1.75, zb + 0.15 + 0.1, 0, 2.0, bx, bz - 3.2, 1.4, [5.4, bx + 0.2, y + 2.75, zb + 3.3]);
      put('dresser', 36.6, y, zb + 0.15 + 0.27, 0);
      for (let i = 0; i < 2; i++) put('wardrobe', x0 + 0.15 + 0.36, y, 183.0 + i * 2.06, P / 2, { s: [1, 1.2, 1] });
      put('chaise', 42.4, y, 182.6, P / 2 + 0.5, { pal: { linen: [0.82, 0.78, 0.70, 10] } });
      put('sideTable', 41.6, y, 181.0, 0);
      put('plantSmall', 41.6, y + 0.56, 181.0, 0.4, null, true);
      put('standLamp', 34.4, y, 181.0, 0);
      put('plantPalm', 33.2, y, 189.4, 2.0, { s: 1.0 });
      hang(bx, bz - 2.4, 1.8, 5.0);
      spot('bed', 2, 30.4, y, bz - 0.2, 1.2);
      // 浴室（窓辺）: 大理石の床・置き型の浴槽・2つの鉢の洗面台・シャワー・トイレの小部屋
      rm.box(43.5, y + 0.01, 189.2, 10, 0.02, 9.3, MARBLE, 24);
      jacuzzi(rm, 45.2, 188.2);
      hang(45.2, 188.2, 1.5, 4.8);
      put('vanity', 40.4, y, z1 - 0.15 - 0.3, P);
      const sh = put('shower', 44.3, y, z1 - 0.15 - 0.475, P);
      showerGlass(sh, P);
      put('plantPalm', 47.6, y, 184.6, 1.2);
      sbox(rm, 2, 34.08, y, 192.3, 0.15, 2.8, 3.1, MARBLE, 24);
      sbox(rm, 2, 37.43, y, 192.3, 0.15, 2.8, 3.1, MARBLE, 24);
      sbox(rm, 2, 34.6, y, 190.68, 1.2, 2.8, 0.15, MARBLE, 24);
      sbox(rm, 2, 37.0, y, 190.68, 1.0, 2.8, 0.15, MARBLE, 24);
      rm.box(35.85, y + 2.55, 190.68, 1.3, 0.5, 0.15, MARBLE, 24);
      rm.box(35.75, y + 2.86, 192.25, 3.5, 0.12, 3.3, CEIL, 13);
      const wc = put('toilet', 35.85, y, z1 - 0.19 - 0.3, P);              // 後ろの壁はくるみの腰板（z1 - 0.19）
      put('plantFig', 34.6, y, z1 - 1.7, 0.8); put('plantFig', 37.0, y, z1 - 1.7, 2.4);   // 袖壁の前の両すみ
      if (wc) R.holos.push([wc.anchor('holo'), P, 2.8]);
      R = null;
    }

    for (let sd = -1; sd <= 1; sd += 2) {
      for (let k = 0; k <= CAB.n; k++) sectWall(mb, sd, CAB.z0 + k * CAB.w, 0.3, CAB.x, 99, ROOM_IV, 1, ROOM_IV, 1);
      for (let k = 0; k < CAB.n; k++) cabin(sd, k);
      // 個室の列の両はしの壁ぎわの灯り
      put('wallSconce', sd * (CAB.x - 0.06), y + 2.3, CAB.z0 - 0.6, sd > 0 ? -P / 2 : P / 2, null, true);
    }
    suite();
  }
  // 戸と部屋の形（buildCabins の後に SK.build から）
  const DOOR_GEO = {};
  function roomMeshes(root, mats) {
    SK.rooms.forEach(function (r) {
      const g = new THREE.Group();
      if (r.mb.p.length) g.add(new THREE.Mesh(r.mb.build(), mats.main));
      if (r.fb && r.fb.count()) g.add(new THREE.Mesh(r.fb.build(), mats.main));
      if (r.pw && r.pw.p.length) { const pm = new THREE.Mesh(r.pw.build(), mats.poolWater); pm.renderOrder = 3; g.add(pm); }
      g.visible = false;
      root.add(g); r.grp = g; r.mb = null; r.fb = null; r.pw = null;
      // トイレの上、天井のすぐ下のホログラムのクラゲ（部屋といっしょに見せる・隠す）
      if (COL.HOLOJELLY) r.holos.forEach(function (h, i) { COL.HOLOJELLY.add(g, [h[0][0], h[0][1] + h[2] - 0.005, h[0][2]], h[1], (SK.rooms.indexOf(r) * 0.37 + i * 0.5) % 1); });
    });
    // 引き戸（くるみの板・金の線と取っ手）。個室: 壁の中へ -z に引き込む。船長室: 両開き（x の向き）
    const leaf = function (w, h, axis) {
      const m = new MB(), T = 0.08, bx = function (a, yy, b, sa, sy, sb, c, s) { if (axis === 'z') m.box(b, yy, a, sb, sy, sa, c, s); else m.box(a, yy, b, sa, sy, sb, c, s); };
      bx(0, 0, 0, w, h, T, WALNUT, 7);
      for (const sdf of [-1, 1]) {
        const o = sdf * (T / 2 + 0.004);
        bx(0, h / 2 - 0.25, o, w - 0.3, 0.03, 0.008, GOLD, 9);
        bx(0, -h / 2 + 0.25, o, w - 0.3, 0.03, 0.008, GOLD, 9);
        bx(-w / 2 + 0.15, 0, o, 0.03, h - 0.5, 0.008, GOLD, 9);
        bx(w / 2 - 0.15, 0, o, 0.03, h - 0.5, 0.008, GOLD, 9);
        bx(w / 2 - 0.28, -0.3, sdf * (T / 2 + 0.03), 0.04, 0.7, 0.04, GOLD, 9);
      }
      return m.build();
    };
    DOOR_GEO.cab = leaf(CAB.door[1] - CAB.door[0], CAB.dh, 'z');
    DOOR_GEO.suite = leaf((SUITE.door[1] - SUITE.door[0]) / 2, SUITE.dh, 'x');
    const nc = SK.cabDoors.filter(function (d) { return d.kind === 0; }).length;
    SK.doorMesh = [new THREE.InstancedMesh(DOOR_GEO.cab, mats.main, nc), new THREE.InstancedMesh(DOOR_GEO.suite, mats.main, 2)];
    SK.doorMesh.forEach(function (m) { m.frustumCulled = false; root.add(m); });
    let ic = 0;
    SK.cabDoors.forEach(function (d) { d.idx = d.kind === 0 ? ic++ : 0; setDoorLeaf(d); });
    SK.doorMesh.forEach(function (m) { m.instanceMatrix.needsUpdate = true; });
  }
  const _dm = new THREE.Matrix4();
  function setDoorLeaf(d) {
    const e = d.k * d.k * (3 - 2 * d.k);
    if (d.kind === 0) {
      _dm.makeTranslation(d.x, FL2 + CAB.dh / 2, d.z - e * d.w);
      SK.doorMesh[0].setMatrixAt(d.idx, _dm);
    } else {
      const hw = d.w / 4;
      _dm.makeTranslation(d.x - hw - e * d.w / 2, FL2 + SUITE.dh / 2, d.z);
      SK.doorMesh[1].setMatrixAt(0, _dm);
      _dm.makeRotationY(Math.PI).setPosition(d.x + hw + e * d.w / 2, FL2 + SUITE.dh / 2, d.z);
      SK.doorMesh[1].setMatrixAt(1, _dm);
    }
  }
  // 戸は人（カメラ）が近づくと開く。部屋の中の物は、部屋の中にいるか、戸が開いているか、船の外の近くからだけ描く
  function updateRooms(dt) {
    if (!SK.doorMesh) return;
    const c = SU.camL.value, on2 = c.y > FL2 - 0.3 && c.y < CE2 + 0.3, out = !insideShip(c.x, c.y, c.z);
    let moved = false;
    SK.cabDoors.forEach(function (d) {
      const near = on2 && Math.abs(c.x - d.x) < (d.kind ? 4.2 : 3.4) && Math.abs(c.z - d.z) < (d.kind ? 3.4 : 4.2);
      const k = clamp(d.k + (near ? 2.6 : -1.3) * dt, 0, 1);
      if (k !== d.k) { d.k = k; setDoorLeaf(d); moved = true; }
    });
    if (moved) SK.doorMesh.forEach(function (m) { m.instanceMatrix.needsUpdate = true; });
    SK.rooms.forEach(function (r) {
      let vis = on2 && c.x > r.x0 - 0.3 && c.x < r.x1 + 0.3 && c.z > r.z0 - 0.3 && c.z < r.z1 + 0.3;
      if (!vis && on2) for (let i = 0; i < r.doors.length; i++) if (r.doors[i].k > 0.004) vis = true;
      if (!vis && out) vis = Math.hypot(c.x - r.cx, c.y - 15, c.z - r.cz) < 260;
      r.grp.visible = vis;
    });
  }
  // 足もとの点 p（船の座標）がどの部屋の中か（なければ null）
  SK.roomAt = function (p) {
    if (p[1] < FL2 - 1 || p[1] > CE2) return null;
    for (let i = 0; i < SK.rooms.length; i++) { const r = SK.rooms[i]; if (p[0] > r.x0 && p[0] < r.x1 && p[2] > r.z0 && p[2] < r.z1) return r; }
    return null;
  };

  // ---- 外の部品: エンジン（流線形の筒と噴射口）・それを支える腕・アンテナ・航行灯 ----
  function buildExterior(ext, eng) {
    const prof = [];
    const L = ENG.z1 - ENG.z0;
    for (let k = 0; k <= 40; k++) {
      const t = k / 40, z = ENG.z0 + L * t;
      // 後ろ（噴射口）は少し細く、前はとがる
      const r = ENG.r * (t < 0.12 ? 0.80 + 0.2 * smooth(0, 0.12, t) : t > 0.62 ? Math.sqrt(Math.max(0, 1 - sq((t - 0.62) / 0.38))) : 1);
      prof.push(new THREE.Vector2(Math.max(0.001, r), z));
    }
    const lathe = new THREE.LatheGeometry(prof, 48);
    for (let sd = -1; sd <= 1; sd += 2) {
      // LatheGeometry は y 軸まわり。その y を船の z に倒す
      const Mz = new THREE.Matrix4().set(1, 0, 0, sd * ENG.x, 0, 0, -1, ENG.y, 0, 1, 0, 0, 0, 0, 0, 1);
      ext.geo(lathe, Mz, [0.90, 0.91, 0.93], 3);
      ext.geo(ringOf(ENG.r * 0.80, 0.35), mat(sd * ENG.x, ENG.y, ENG.z0 + 0.4), [0.95, 0.74, 0.40], 9);
      ext.geo(ringOf(ENG.r + 0.08, 0.22), mat(sd * ENG.x, ENG.y, ENG.z0 + 30), [0.95, 0.74, 0.40], 9);
      ext.cyl(sd * ENG.x, ENG.y, ENG.z0 + 1.2, ENG.r * 1.5, 2.4, [0.05, 0.055, 0.065], 6, Math.PI / 2, 0);
      eng.geo(new THREE.CircleGeometry(ENG.r * 0.72, 40), mat(sd * ENG.x, ENG.y, ENG.z0 - 0.05, 0, Math.PI, 0), [0.45, 0.80, 1.0], 2);
      // 腕（本体とエンジンをつなぐ、平たい流線形）
      ext.geo(G.sph, mat(sd * (ENG.x - 7.5), ENG.y + 0.5, 92, 0, 0, sd * 0.25, 16, 4.2, 96), [0.90, 0.91, 0.93], 3);
      // 航行灯（左 赤・右 緑）
      ext.sph(sd * (bodyW(110) + 0.4), bodyYB(110), 110, 0.8, 0.8, 0.8, sd < 0 ? [1, 0.12, 0.1] : [0.1, 1, 0.25], 2);
      ext.sph(sd * (ENG.x + ENG.r * 0.6), ENG.y + ENG.r * 0.6, ENG.z0 + 40, 0.5, 0.5, 0.5, [1, 1, 1], 2);
    }
    // 屋根のアンテナと赤い灯り、船首と船尾の白い灯り
    ext.cyl(0, bodyT(150) + 2.6, 150, 0.35, 5.5, [0.05, 0.055, 0.065], 6, 0, 0, true);
    ext.sph(0, bodyT(150) + 5.6, 150, 0.7, 0.7, 0.7, [1, 0.2, 0.15], 2);
    ext.sph(0, bodyYB(Z_BOW - 1) , Z_BOW + 0.3, 0.8, 0.8, 0.8, [1, 1, 1], 2);
    ext.sph(0, SYC, Z_STERN - 0.4, 0.8, 0.8, 0.8, [1, 1, 1], 2);
  }
  // ================= 大型重採掘艦（Blender 生成 js/craft_data.js） =================
  const CRAFT_PAL = {
    hull:       { c: [0.93, 0.95, 0.98], sty: 3,  id: 0, em: 0 },
    armor:      { c: [0.22, 0.26, 0.33], sty: 6,  id: 1, em: 0 },
    dark:       { c: [0.07, 0.08, 0.11], sty: 6,  id: 2, em: 0 },
    accent:     { c: [0.96, 0.48, 0.09], sty: 3,  id: 3, em: 0 },
    gold:       { c: [0.95, 0.74, 0.40], sty: 9,  id: 4, em: 0 },
    chrome:     { c: [0.90, 0.92, 0.96], sty: 12, id: 5, em: 0 },
    glass:      { c: [0.04, 0.15, 0.30], sty: 11, id: 6, em: 0 },
    glow_cyan:  { c: [0.30, 0.94, 1.00], sty: 2,  id: 7, em: 1 },
    glow_amber: { c: [1.00, 0.62, 0.14], sty: 2,  id: 8, em: 1 },
    glow_red:   { c: [1.00, 0.14, 0.10], sty: 2,  id: 9, em: 1 },
    glow_green: { c: [0.12, 1.00, 0.34], sty: 2,  id: 9, em: 1 },
  };
  const CRAFT_ANCHORS_DEF = {
    beamL: [-3.25, 2.75, 18.85], beamR: [3.25, 2.75, 18.85], beamC: [0.0, 1.95, 17.55],
    gunL1: [-13.55, 2.50, 7.20], gunL2: [-14.35, 2.50, 6.80], gunR1: [13.55, 2.50, 7.20], gunR2: [14.35, 2.50, 6.80],
    engInL: [-3.15, 3.25, -16.85], engInR: [3.15, 3.25, -16.85], engOutL: [-9.65, 3.35, -14.70], engOutR: [9.65, 3.35, -14.70],
  };
  SK.CRAFT_ANCHORS = (window.COL_CRAFT_DATA && window.COL_CRAFT_DATA.a) || CRAFT_ANCHORS_DEF;
  function decodeCraftBytes(s) {
    if (typeof atob === 'function') {
      const bin = atob(s), u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      return u.buffer;
    }
    const buf = Buffer.from(s, 'base64');
    return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  }
  let craftRaw = null;
  function getCraftRaw() {
    if (craftRaw) return craftRaw;
    const d = window.COL_CRAFT_DATA;
    if (!d) return null;
    const qp = new Int16Array(decodeCraftBytes(d.p)), qn = new Int8Array(decodeCraftBytes(d.n));
    const n = qp.length / 3, P = new Float32Array(n * 3), N = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
      P[i * 3 + k] = d.b[k] + (qp[i * 3 + k] + 32767) * d.sc[k];
      N[i * 3 + k] = qn[i * 3 + k] / 127;
    }
    craftRaw = {
      n: n, P: P, N: N,
      S: new Uint8Array(decodeCraftBytes(d.s)), O: new Uint8Array(decodeCraftBytes(d.o)),
      I: d.i32 ? new Uint32Array(decodeCraftBytes(d.i)) : new Uint16Array(decodeCraftBytes(d.i)),
      slots: d.slots, b: d.b, a: d.a || CRAFT_ANCHORS_DEF,
    };
    SK.CRAFT_ANCHORS = craftRaw.a;
    return craftRaw;
  }
  // mode: 'hangar'（船内 FS シェーダー用の sty・AO 焼き込み・位置オフセット込み）| 'space'（宇宙・惑星専用 PBR シェーダー用の cslot・ao 付き）
  SK.buildCraftGeo = function (opt) {
    opt = opt || {};
    const raw = getCraftRaw();
    if (!raw) {
      const mb = new MB();
      SK.craftParts(mb, opt.offset ? mat(opt.offset[0], opt.offset[1], opt.offset[2]) : new THREE.Matrix4(), 3);
      const fb = mb.build();
      if (opt.mode === 'space') {
        const n = fb.attributes.position.count, cs = new Float32Array(n), ao = new Float32Array(n).fill(1);
        const st = fb.attributes.sty.array;
        for (let i = 0; i < n; i++) cs[i] = st[i] === 2 ? 7 : st[i] === 6 ? 1 : 0;
        fb.setAttribute('cslot', new THREE.BufferAttribute(cs, 1));
        fb.setAttribute('ao', new THREE.BufferAttribute(ao, 1));
      }
      return fb;
    }
    const n = raw.n, off = opt.offset || [0, 0, 0], isSpace = opt.mode === 'space';
    const P = new Float32Array(n * 3), C = new Float32Array(n * 3);
    const A = new Float32Array(n), AO = isSpace ? new Float32Array(n) : null;
    const looks = raw.slots.map(function (name) { return CRAFT_PAL[name] || CRAFT_PAL.hull; });
    for (let i = 0; i < n; i++) {
      const k = i * 3, lk = looks[raw.S[i]], ao = raw.O[i] / 255;
      P[k] = raw.P[k] + off[0]; P[k + 1] = raw.P[k + 1] + off[1]; P[k + 2] = raw.P[k + 2] + off[2];
      if (isSpace) {
        C[k] = lk.c[0]; C[k + 1] = lk.c[1]; C[k + 2] = lk.c[2];
        A[i] = lk.id;
        AO[i] = lk.em ? 1.0 : Math.pow(ao, 1.15);
      } else {
        const a = lk.em ? 1.0 : 1.0 - 0.72 * (1.0 - Math.pow(ao, 1.15));
        C[k] = lk.c[0] * a; C[k + 1] = lk.c[1] * a; C[k + 2] = lk.c[2] * a;
        A[i] = lk.sty;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(raw.N.slice(), 3));
    g.setAttribute('color', new THREE.BufferAttribute(C, 3));
    if (isSpace) {
      g.setAttribute('cslot', new THREE.BufferAttribute(A, 1));
      g.setAttribute('ao', new THREE.BufferAttribute(AO, 1));
    } else {
      g.setAttribute('sty', new THREE.BufferAttribute(A, 1));
    }
    g.setIndex(new THREE.BufferAttribute(raw.I.slice(), 1));
    g.computeBoundingSphere();
    return g;
  };
  SK.craftParts = function (mb, M, styOut) {
    unitGeos();
    const s = styOut === undefined ? 3 : styOut;
    const add = function (m) { return new THREE.Matrix4().multiplyMatrices(M, m); };
    const P = function (geo, x, y, z, rx, ry, rz, sx, sy, sz, col, st) { mb.geo(geo, add(mat(x, y, z, rx, ry, rz, sx, sy, sz)), col, st); };
    const W = [0.93, 0.95, 0.98], O = [0.96, 0.48, 0.09], D = [0.14, 0.15, 0.18], GL = [0.06, 0.16, 0.30];
    P(G.box, 0, 3.4, 0, 0, 0, 0, 9.6, 3.8, 28, W, s);
    P(G.cone, 0, 3.0, 16.5, Math.PI / 2, 0, 0, 7.0, 7.0, 4.5, W, s);
    P(G.box, 0, 5.6, 6.5, -0.14, 0, 0, 4.8, 1.5, 7.0, GL, 6);
    for (let sd = -1; sd <= 1; sd += 2) {
      P(G.box, sd * 7.5, 3.3, -2.0, 0, 0, 0, 4.6, 3.0, 16.5, O, s);
      P(G.box, sd * 13.0, 3.0, -5.0, 0, sd * 0.42, 0, 8.0, 0.7, 9.0, W, s);
      P(G.cyl, sd * 13.9, 2.5, 2.0, Math.PI / 2, 0, 0, 0.7, 10.5, 0.7, D, 6);
      P(G.cyl, sd * 3.15, 3.25, -16.0, Math.PI / 2, 0, 0, 3.2, 2.8, 3.2, D, 6);
      P(G.cyl, sd * 3.15, 3.25, -16.9, Math.PI / 2, 0, 0, 2.4, 0.4, 2.4, [0.30, 0.94, 1.0], 2);
    }
  };

  // ================= 組み立て =================
  SK.build = function () {
    unitGeos();
    const root = new THREE.Group();
    root.matrixAutoUpdate = false;
    const mats = SK.mats = {};
    mats.main = shipMaterial(VS, FS, { vertexColors: true });
    mats.ext = shipMaterial(VS, EXT_FS, { vertexColors: true });
    mats.hull = shipMaterial(HULL_VS, HULL_FS, { defines: { PART: 0 }, side: THREE.DoubleSide });
    mats.domeGlass = shipMaterial(HULL_VS, HULL_FS, { defines: { PART: 1 }, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    mats.hullWin = shipMaterial(HULL_VS, HULL_FS, { defines: { PART: 2 }, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    mats.shellIn = shipMaterial(BED_VS, SHELLIN_FS, {});
    mats.bed = shipMaterial(BED_VS, BED_FS, {});
    mats.glassBed = shipMaterial(BED_VS, BED_FS, { defines: { GLASS: 1 }, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    mats.water = shipMaterial(WATER_VS, WATER_FS, { transparent: true, side: THREE.DoubleSide, depthWrite: false });
    mats.poolWater = shipMaterial(VS, POOL_FS, { vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    mats.win = shipMaterial(VS, WIN_FS, { vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    mats.holo = shipMaterial(VS, HOLO_FS, { vertexColors: true, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    mats.eng = shipMaterial(VS, ENG_FS, { vertexColors: true });

    const inn = new MB(), glass = new MB(), holo = new MB(), eng = new MB(), ext = new MB();
    poolW = new MB();
    waterZones.length = 0;
    FB = COL.FURN ? new COL.FURN.Bag(COL.FURN.PAL_SHIP, 'sty') : null;
    const hg = buildHullGeos(), dome = buildDome();
    buildDecks(inn);
    buildBulkhead(inn, glass);
    buildExterior(ext, eng);
    buildDomeProps(inn, glass, holo);
    buildDeck1Props(inn, glass, holo);
    buildDeck2Props(inn, glass, holo);
    buildExtras(inn);
    buildLuxuryFacilities(inn, glass, holo);
    buildCabins(inn, glass);

    const mesh = function (geo, m, order) { const o = new THREE.Mesh(geo, m); o.renderOrder = order || 0; root.add(o); return o; };
    SK.meshes = {
      hull: mesh(hg.hull, mats.hull),
      ext: mesh(ext.build(), mats.ext),
      inn: mesh(inn.build(), mats.main),
      shellIn: mesh(dome.shellIn.build(true), mats.shellIn),
      bed: mesh(dome.bed.build(true), mats.bed),
      glassBed: mesh(dome.bed.build(true), mats.glassBed, 1),
      poolWater: mesh(poolW.build(), mats.poolWater, 3),
      win: mesh(glass.build(), mats.win, 3),
      hullWin: mesh(hg.win, mats.hullWin, 3),
      holo: mesh(holo.build(), mats.holo, 4),
      domeGlass: mesh(hg.glass, mats.domeGlass, 5),
      eng: mesh(eng.build(), mats.eng),
    };
    if (FB) SK.meshes.furn = mesh(FB.build(), mats.main);
    SK.meshes.craft = mesh(SK.buildCraftGeo({ offset: [0, FL1, 205], mode: 'hangar' }), mats.main);
    roomMeshes(root, mats);
    // テレビの画面（動画。js/tv.js）。船といっしょに動く
    if (COL.addTV) SK.tvList.forEach(function (t) {
      const a = t.a, off = 0.003;
      const h = t.holo;
      COL.addTV(root, t.id, a[3], a[4], [a[0] + Math.sin(t.ny) * off, a[1], a[2] + Math.cos(t.ny) * off], t.ny, null, h ? { w: h[0], h: h[0] * 9 / 16, pos: [h[1], h[2], h[3]] } : null);
    });
    // 自動ドア（左右に開く2枚のガラスの戸。金の枠）
    const dmb = new MB(), dgl = new MB(), DH = DOOR_TOP - FL1;
    dmb.box(-1.75, 0, 0, 0.1, DH, 0.14, GOLD, 9);
    dmb.box(1.75, 0, 0, 0.1, DH, 0.14, GOLD, 9);
    dmb.box(0, DH / 2 - 0.05, 0, 3.6, 0.1, 0.14, GOLD, 9);
    dmb.box(0, -DH / 2 + 0.06, 0, 3.6, 0.12, 0.14, GOLD, 9);
    dmb.box(0, 0, -0.08, 0.06, 1.4, 0.04, GOLD, 9);
    dgl.quad([-1.7, -DH / 2, 0], [1.7, -DH / 2, 0], [1.7, DH / 2, 0], [-1.7, DH / 2, 0], [1, 1, 1], 0, [0, 0, 1]);
    const dg = dmb.build(), dg2 = dgl.build();
    SK.doors = [0, 1].map(function () { const g = new THREE.Group(), gm = new THREE.Mesh(dg2, mats.win); gm.renderOrder = 3; g.add(new THREE.Mesh(dg, mats.main)); g.add(gm); root.add(g); return g; });
    SK.setDoor(0);
    buildWater(root, mats);
    buildFlora(root);
    buildFish(root);
    buildJelly(root);
    buildHolos(root);
    if (COL.SHIP_ROBOTS && COL.SHIP_ROBOTS.build) COL.SHIP_ROBOTS.build(root, SK);
    if (COL.SHIP_SHOGI && COL.SHIP_SHOGI.build) COL.SHIP_SHOGI.build(root, SK);
    SK.root = root;
    return root;
  };
  // 自動ドアの開き具合 k（0 閉 〜 1 開）。開くと壁の厚みの中へ引き込まれる
  SK.setDoor = function (k) {
    if (!SK.doors) return;
    SK.doors.forEach(function (d, i) {
      const sd = i === 0 ? -1 : 1;
      d.position.set(sd * (1.8 + 3.6 * k), (FL1 + DOOR_TOP) / 2, DOOR_PZ);
    });
  };
  // 海面: 球を y = 0 で切った楕円（ビーチの砂の下へ少しはみ出してよい）
  function buildWater(root, mats) {
    const NU = 72, NW = 100, pos = [], k0 = Math.sqrt(1 - sq(SYC / SB));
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
      if (dep < 1.2 || glassK(px, pz) > 0.05 || dep > 18 || domeVal(px, g, pz, 2) > 1) continue;
      if (Math.abs(px + 30) < 4 && pz > -10 && pz < 30) continue;           // 左桟橋の下はあける
      if (px > 24 && px < 40 && pz > 2 && pz < 29) continue;                // 右海上パビリオンの下はあける
      const dens = Math.max(0, COL.fbm2 ? COL.fbm2(px / 30, pz / 30, 3, 77) - 0.40 : 0.2) * 5;
      const lagoon = dep < 12 ? 1.7 : 1;                                    // 浅い斜面（サンゴ礁）はとくに多く
      if (v > Math.min(0.92, dens * lagoon) * (dep < 1.6 ? 0.6 : 1)) continue;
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
    // ヤシ: ビーチ（ドアの前とパラソルをよけて）と、鉢のヤシ（球の中は空の光、部屋は室内の光）
    const palm = Kit.UNIT.palm;
    if (palm) {
      palm.computeBoundingBox();
      const h = Math.max(1, palm.boundingBox.max.y - palm.boundingBox.min.y), list = [], listR = [];
      for (let k = 0; k < 200 && list.length < 16; k++) {
        const z = 27 + r() * 12, x = (r() * 2 - 1) * 48;
        if (floorY(x, z) < 0.6 || domeVal(x, floorY(x, z) + 11, z, 3) > 1) continue;
        if (Math.abs(x) < 17 && z > 31) continue;                              // ドアの前とチークの床
        if (Math.abs(x + 9) < 2.5 && Math.abs(z - 31.6) < 2.5) continue;      // クラゲの案内台
        if (Math.abs(x + 30) < 4) continue;                                    // 左桟橋
        if (x > 24 && x < 39 && z < 34) continue;                              // 右海上パビリオンと焚き火ラウンジ
        if (z > 33 && [21, 34].some(function (c) { return Math.abs(Math.abs(x) - c) < 3.5; })) continue;   // カバナ
        if (Math.abs(z - 30.5) < 3 && [9, 17, 42].some(function (c) { return Math.abs(Math.abs(x) - c) < 3.2; })) continue;   // 寝椅子
        if (Math.abs(z - 30.8) < 2 && [12, 30].some(function (c) { return Math.abs(Math.abs(x) - c) < 1.5; })) continue;
        if (list.some(function (q) { return Math.hypot(q.x - x, q.z - z) < 7; })) continue;
        const s = (9 + r() * 3) / h;
        list.push({ x: x, y: floorY(x, z) - 0.1, z: z, sx: s, sy: s, sz: s, col: [1, 1, 1], yaw: r() * TAU });
        solid(0, x - 0.4, x + 0.4, floorY(x, z), floorY(x, z) + 6, z - 0.4, z + 0.4);
      }
      SK.palms.forEach(function (q) {
        const s = q[4] / h, it = { x: q[0], y: q[1], z: q[2], sx: s, sy: s, sz: s, col: [1, 1, 1], yaw: q[0] * 1.7 + q[2] };
        if (q[3] === 0) list.push(it); else listR.push(it);
      });
      instanced(root, palm, sea, list);
      instanced(root, palm, room, listR);
    }
    // 部屋の植木
    const shrub = Kit.UNIT.shrub;
    if (shrub && SK.planters) instanced(root, shrub, room, SK.planters.map(function (q) { const s = q[4] || 1.3; return { x: q[0], y: q[1], z: q[2], sx: s, sy: s, sz: s, col: [1, 1, 1], yaw: q[0] }; }));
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
    ` + COMMON.replace('uniform float time, wmode, dayK, inDomeK;', 'uniform float wmode, dayK, inDomeK;') + COL.GL.NOISE2 + COL.GL.CAUSTIC;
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
    // 群れの居場所: サンゴの斜面のあたりと、ガラスの上
    const r = COL.rng(5150);
    for (let k = 0; k < FISH_SCHOOLS; k++) {
      let x = 0, z = 0, g = 0;
      for (let t = 0; t < 40; t++) {
        z = -110 + r() * 125; x = (r() * 2 - 1) * 68; g = floorY(x, z);
        if (-g > 2.2 && domeVal(x, g / 2, z, 4) < 1 && Math.abs(x + 30) > 6) break;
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
      const z = -110 + r() * 100, x = (r() * 2 - 1) * 68, g = floorY(x, z);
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
    // 2階天文台の太陽系ホログラム・オーラリー（太陽・3本の黄金軌道輪・公転する3惑星）
    holos.orrSun = mk(new THREE.SphereGeometry(0.38, 18, 12), [1.0, 0.82, 0.35]);
    holos.orrRings = [0.85, 1.35, 1.85].map(function (r) { return mk(new THREE.TorusGeometry(r, 0.025, 6, 48), [0.92, 0.74, 0.42]); });
    holos.orrPlanets = [
      { m: mk(new THREE.SphereGeometry(0.12, 12, 8), [0.35, 0.85, 1.0]), r: 0.85, w: 1.1, ph: 0.4 },
      { m: mk(new THREE.SphereGeometry(0.18, 14, 10), [1.0, 0.56, 0.34]), r: 1.35, w: 0.65, ph: 2.3 },
      { m: mk(new THREE.SphereGeometry(0.15, 12, 8), [0.55, 0.96, 0.74]), r: 1.85, w: 0.38, ph: 4.1 },
    ];
    // メディカル再生ポッドの生体スキャンリング（上下にやさしく往復）
    holos.medScans = [0, 1].map(function () { return mk(new THREE.TorusGeometry(0.62, 0.022, 6, 36), [0.25, 0.96, 0.78]); });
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
    if (SK.orreryHolo && holos.orrSun) {
      const o = SK.orreryHolo;
      holos.orrSun.position.set(o[0], o[1], o[2]); holos.orrSun.rotation.y = t * 0.5;
      holos.orrRings.forEach(function (rg, k) {
        rg.position.set(o[0], o[1], o[2]);
        rg.rotation.set(Math.PI / 2 + 0.12 * (k - 1), 0.10 * k, t * (0.15 - 0.03 * k));
      });
      holos.orrPlanets.forEach(function (pl, k) {
        const a = t * pl.w + pl.ph;
        pl.m.position.set(o[0] + Math.cos(a) * pl.r, o[1] + Math.sin(a) * 0.14 * (k - 1), o[2] + Math.sin(a) * pl.r);
      });
    }
    if (SK.medScanPos && holos.medScans) {
      SK.medScanPos.forEach(function (mp, k) {
        const sc = holos.medScans[k];
        if (!sc) return;
        sc.position.set(mp[0], mp[1] + 0.14 * Math.sin(t * 1.4 + k * 2.0), mp[2] + Math.sin(t * 0.8 + k * 1.6) * 0.72);
        sc.rotation.set(0, 0, 0);
      });
    }
  }

  // ---- 毎フレーム: 球の中の生き物（カメラが船の中か近いときだけ）とホログラム・ヒューマノイド・将棋 ----
  SK.update = function (dt, t, near1, shipM, playerPosL) {
    updateHolos(t);
    updateRooms(dt);
    if (near1) {
      updateFish(t); updateJelly(dt, t);
      if (COL.SHIP_SHOGI && COL.SHIP_SHOGI.update) COL.SHIP_SHOGI.update(dt, t);
      if (COL.SHIP_ROBOTS && COL.SHIP_ROBOTS.update) COL.SHIP_ROBOTS.update(dt, t, playerPosL, COL.SHIP_SHOGI ? COL.SHIP_SHOGI.robotAnimState() : null);
    }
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
