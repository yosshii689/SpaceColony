// 惑星の地表の物: 木・針葉樹・草・花・岩・結晶・サボテン・キノコの木・光る球根・枯れ木・噴気孔・古代の残骸
//  - 立方体の面の格子（一辺 約48m の区画）ごとに、惑星と区画の番号から決まる乱数で置く（何度来ても同じ場所に同じ物）
//  - 近くの区画だけ作り、種類ごとに1つの使い回し描画（InstancedMesh）でまとめて描く。草と花はもっと近くだけ
//  - 岩・木の幹・サボテン・残骸には、歩いているときぶつかる
(function () {
  'use strict';
  const COL = window.COL, V = COL.V, PM = COL.PM, P = COL.PLANET, TAU = Math.PI * 2;
  const clamp = function (x, a, b) { return Math.min(b, Math.max(a, x)); };

  // ================= 形 =================
  //  頂点ごとに: 色 col, 色を種類ごとの色で染めるか tint（0/1）, 光る emit, 風で揺れる sway
  const _v = new THREE.Vector3(), _nm = new THREE.Matrix3(), _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
  function M(x, y, z, rx, ry, rz, sx, sy, sz) {
    _e.set(rx || 0, ry || 0, rz || 0); _q.setFromEuler(_e);
    return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz));
  }
  function Bag() { this.p = []; this.n = []; this.c = []; this.t = []; this.e = []; this.w = []; }
  Bag.prototype.add = function (geo, m, col, tint, emit, sway, H) {
    const g = geo.index ? geo.toNonIndexed() : geo, pa = g.attributes.position, na = g.attributes.normal;
    _nm.getNormalMatrix(m);
    for (let k = 0; k < pa.count; k++) {
      _v.set(pa.getX(k), pa.getY(k), pa.getZ(k)).applyMatrix4(m);
      this.p.push(_v.x, _v.y, _v.z);
      this.w.push(sway ? sway * clamp(_v.y / (H || 1), 0, 1) : 0);
      _v.set(na.getX(k), na.getY(k), na.getZ(k)).applyMatrix3(_nm).normalize();
      this.n.push(_v.x, _v.y, _v.z);
      this.c.push(col[0], col[1], col[2]); this.t.push(tint ? 1 : 0); this.e.push(emit || 0);
    }
  };
  Bag.prototype.tri = function (a, b, c, n, col, tint, sway, H) {
    [a, b, c].forEach(function (p) {
      this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.c.push(col[0], col[1], col[2]);
      this.t.push(tint ? 1 : 0); this.e.push(0); this.w.push(sway ? sway * clamp(p[1] / H, 0, 1) : 0);
    }, this);
  };
  Bag.prototype.build = function () {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('col', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('tint', new THREE.Float32BufferAttribute(this.t, 1));
    g.setAttribute('emit', new THREE.Float32BufferAttribute(this.e, 1));
    g.setAttribute('sway', new THREE.Float32BufferAttribute(this.w, 1));
    g.computeBoundingSphere();
    return g;
  };
  // でこぼこの球（葉の塊・岩）
  function blob(detail, seed, rough) {
    const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const d = 1 + rough * (0.6 * Math.sin(x * 3.1 + seed) * Math.sin(y * 2.7 + seed * 2) + 0.4 * Math.sin(z * 4.3 + seed * 3) * Math.sin(x * 5.1 + y * 3.3));
      p.setXYZ(i, x * d, y * d, z * d);
    }
    g.computeVertexNormals();
    return g;
  }
  const BARK = [0.34, 0.24, 0.16], WHITE = [1, 1, 1];
  const GEO = {};
  function buildGeos() {
    if (GEO.tree) return;
    const cyl = function (r0, r1, h, n) { return new THREE.CylinderGeometry(r0, r1, h, n || 7, 1, false); };
    let b;
    // 広葉樹（高さ 約7m）
    b = new Bag();
    b.add(cyl(0.2, 0.36, 4.4), M(0, 2.2, 0), BARK, 0);
    b.add(cyl(0.08, 0.13, 2.2, 5), M(0.6, 3.6, 0.2, 0, 0, -0.8), BARK, 0);
    b.add(blob(1, 1.3, 0.22), M(0, 5.3, 0, 0, 0, 0, 2.7, 2.1, 2.6), WHITE, 1, 0, 0.8, 7);
    b.add(blob(0, 2.9, 0.25), M(1.3, 4.5, 0.5, 0, 0.5, 0, 1.8, 1.5, 1.8), [0.9, 0.95, 0.88], 1, 0, 0.8, 7);
    b.add(blob(0, 4.1, 0.25), M(-1.0, 4.7, -0.9, 0, 1, 0, 1.7, 1.5, 1.7), [0.86, 0.9, 0.84], 1, 0, 0.8, 7);
    GEO.tree = b.build();
    // 針葉樹（高さ 約10m）
    b = new Bag();
    b.add(cyl(0.16, 0.3, 3.4, 6), M(0, 1.7, 0), BARK, 0);
    b.add(new THREE.ConeGeometry(2.3, 3.8, 8), M(0, 3.9, 0), [0.92, 0.96, 0.92], 1, 0, 0.5, 10);
    b.add(new THREE.ConeGeometry(1.75, 3.2, 8), M(0, 6.0, 0, 0, 0.4, 0), WHITE, 1, 0, 0.5, 10);
    b.add(new THREE.ConeGeometry(1.1, 2.8, 8), M(0, 8.1, 0, 0, 0.8, 0), [1.05, 1.08, 1.05], 1, 0, 0.5, 10);
    GEO.pine = b.build();
    // 低木
    b = new Bag();
    b.add(blob(0, 5.5, 0.28), M(0, 0.55, 0, 0, 0, 0, 1.3, 0.9, 1.2), WHITE, 1, 0, 0.5, 1.5);
    b.add(blob(0, 6.5, 0.2), M(0.7, 0.45, 0.3, 0, 0, 0, 0.8, 0.7, 0.8), [0.9, 0.95, 0.9], 1, 0, 0.5, 1.5);
    GEO.bush = b.build();
    // 岩（半分くらい埋まる）
    b = new Bag();
    b.add(blob(1, 7.7, 0.3), M(0, 0.2, 0, 0, 0, 0, 1.1, 0.75, 1.0), WHITE, 1, 0);
    GEO.rock = b.build();
    // そびえる岩の柱（砂漠・衛星）
    b = new Bag();
    b.add(blob(1, 9.1, 0.32), M(0, 3.5, 0, 0, 0, 0, 1.6, 4.2, 1.5), WHITE, 1, 0);
    b.add(blob(1, 3.3, 0.3), M(0.4, 7.6, 0.2, 0, 0, 0.15, 1.9, 1.2, 1.7), [0.92, 0.9, 0.88], 1, 0);
    GEO.spire = b.build();
    // 草の株: 細い葉を何枚か（両面）
    b = new Bag();
    const r = COL.rng(42);
    for (let k = 0; k < 9; k++) {
      const a = r() * TAU, d = r() * 0.35, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.35 + r() * 0.45, lean = (r() - 0.5) * 0.5, w = 0.035 + r() * 0.03;
      const ta = a + Math.PI / 2, tx = Math.cos(ta) * w, tz = Math.sin(ta) * w, la = r() * TAU;
      const top = [x + Math.cos(la) * lean * h, h, z + Math.sin(la) * lean * h];
      const n = V.norm([Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3]), sh = 0.75 + r() * 0.35;
      b.tri([x - tx, 0, z - tz], [x + tx, 0, z + tz], top, n, [sh, sh, sh], 1, 1, 0.8);
    }
    GEO.grass = b.build();
    // 花: 茎と丸い花
    b = new Bag();
    b.add(cyl(0.012, 0.02, 0.45, 4), M(0, 0.22, 0), [0.25, 0.45, 0.15], 0, 0, 0.6, 0.5);
    b.add(new THREE.IcosahedronGeometry(0.09, 0), M(0, 0.47, 0), WHITE, 1, 0.15, 0.6, 0.5);
    GEO.flower = b.build();
    // 結晶の群れ（光る）
    b = new Bag();
    for (let k = 0; k < 6; k++) {
      const a = k * 1.13, t = k === 0 ? 0 : 0.35 + 0.15 * Math.sin(k * 2.7), h = k === 0 ? 2.4 : 0.9 + 0.8 * Math.abs(Math.sin(k * 3.1));
      b.add(new THREE.OctahedronGeometry(1, 0), M(Math.cos(a) * 0.35 * (k ? 1 : 0), h * 0.45, Math.sin(a) * 0.35 * (k ? 1 : 0), Math.sin(a) * t, a, Math.cos(a) * t, 0.22, h * 0.6, 0.22), WHITE, 1, 0.55);
    }
    GEO.crystal = b.build();
    // サボテン
    b = new Bag();
    b.add(cyl(0.32, 0.38, 3.2, 8), M(0, 1.6, 0), WHITE, 1);
    b.add(new THREE.SphereGeometry(0.32, 8, 4, 0, TAU, 0, Math.PI / 2), M(0, 3.2, 0), WHITE, 1);
    b.add(cyl(0.18, 0.2, 0.8, 6), M(0.5, 1.4, 0, 0, 0, Math.PI / 2), WHITE, 1);
    b.add(cyl(0.18, 0.2, 1.1, 6), M(0.85, 1.9, 0), WHITE, 1);
    b.add(cyl(0.16, 0.18, 0.6, 6), M(-0.42, 2.0, 0, 0, 0, Math.PI / 2), WHITE, 1);
    b.add(cyl(0.16, 0.18, 0.8, 6), M(-0.68, 2.35, 0), WHITE, 1);
    GEO.cactus = b.build();
    // キノコの木（異星）: 太い軸と平たい傘、傘の下に光る粒
    b = new Bag();
    b.add(cyl(0.3, 0.55, 5.2, 8), M(0, 2.6, 0), [0.92, 0.86, 0.80], 0);
    b.add(new THREE.SphereGeometry(2.8, 14, 6, 0, TAU, 0, Math.PI / 2), M(0, 5.0, 0, 0, 0, 0, 1, 0.45, 1), WHITE, 1, 0, 0.3, 6);
    b.add(new THREE.CylinderGeometry(2.8, 2.6, 0.25, 14, 1, true), M(0, 4.95, 0), [0.7, 0.7, 0.7], 1);
    for (let k = 0; k < 7; k++) { const a = k * TAU / 7; b.add(new THREE.IcosahedronGeometry(0.16, 0), M(Math.cos(a) * 1.9, 4.75, Math.sin(a) * 1.9), [0.6, 1.0, 0.9], 0, 1.4); }
    GEO.mush = b.build();
    // 光る球根の草（異星）
    b = new Bag();
    b.add(cyl(0.03, 0.05, 1.2, 5), M(0, 0.6, 0, 0.1, 0, 0.05), [0.35, 0.55, 0.3], 0, 0, 0.7, 1.4);
    b.add(new THREE.IcosahedronGeometry(0.22, 1), M(0.06, 1.25, 0), WHITE, 1, 1.0, 0.7, 1.4);
    b.add(cyl(0.025, 0.04, 0.8, 5), M(0.25, 0.4, 0.1, 0, 0, -0.3), [0.35, 0.55, 0.3], 0, 0, 0.7, 1.4);
    b.add(new THREE.IcosahedronGeometry(0.15, 1), M(0.37, 0.82, 0.1), WHITE, 1, 1.0, 0.7, 1.4);
    GEO.bulb = b.build();
    // 枯れ木（火山）
    b = new Bag();
    b.add(cyl(0.14, 0.3, 4.6, 6), M(0, 2.3, 0, 0.05, 0, 0.04), [0.12, 0.1, 0.09], 0);
    b.add(cyl(0.05, 0.1, 2.2, 5), M(0.7, 3.4, 0, 0, 0, -0.9), [0.12, 0.1, 0.09], 0);
    b.add(cyl(0.05, 0.09, 1.8, 5), M(-0.5, 3.9, 0.3, 0.4, 0, 0.8), [0.12, 0.1, 0.09], 0);
    b.add(cyl(0.04, 0.07, 1.4, 5), M(0.1, 4.6, -0.5, -0.7, 0, 0.1), [0.12, 0.1, 0.09], 0);
    b.add(new THREE.IcosahedronGeometry(0.06, 0), M(0.05, 4.65, 0.05), [1.0, 0.45, 0.1], 0, 1.5);
    GEO.dead = b.build();
    // 噴気孔（火山）: 低い円錐と、光る口
    b = new Bag();
    b.add(new THREE.CylinderGeometry(0.5, 1.6, 1.1, 9, 1, true), M(0, 0.5, 0), WHITE, 1);
    b.add(new THREE.CircleGeometry(0.5, 9), M(0, 1.02, 0, -Math.PI / 2), [1.0, 0.5, 0.12], 0, 1.6);
    GEO.vent = b.build();
    // 古代の船の残骸（難破船の墓場の惑星）
    b = new Bag();
    const rr = COL.rng(99);
    b.add(new THREE.BoxGeometry(1, 1, 1), M(0, 0.4, 0, 0.1, 0, 0.3, 1.6, 0.7, 4.6), [0.36, 0.31, 0.27], 0);
    b.add(new THREE.BoxGeometry(1, 1, 1), M(0.2, 1.0, -0.8, 0.2, 0.1, 0.25, 1.0, 0.5, 2.0), [0.30, 0.26, 0.24], 0);
    for (let k = 0; k < 10; k++) b.add(new THREE.BoxGeometry(1, 1, 1), M((rr() - 0.5) * 1.6, 0.3 + rr() * 1.2, (rr() - 0.5) * 4, rr(), rr(), rr(), 0.08 + rr() * 0.3, 0.06, 0.4 + rr() * 0.8), rr() < 0.3 ? [1.0, 0.5, 0.2] : [0.22, 0.2, 0.2], 0, rr() < 0.3 ? 0.6 : 0);
    b.add(new THREE.CylinderGeometry(0.5, 0.6, 1.4, 8, 1, true), M(0, 0.5, 2.6, Math.PI / 2 - 0.2, 0, 0), [0.2, 0.18, 0.18], 0);
    GEO.wreck = b.build();
  }

  // ================= 惑星の種類ごとの物 =================
  //  g: 形, n: 1区画（約48m四方）あたりの数, s: 大きさ, col: 色の候補, h: 置ける高さ（海面から）, slope: 置ける区画の傾きの上限
  //  m: しめり気の範囲（多い所ほど増える）, ring: 描く範囲（near 草 / mid 岩・低木 / far 木）, coll: ぶつかる半径（大きさ 1 のとき）
  const FLORA = {
    lush: [
      { g: 'tree', n: 5, s: [0.75, 1.7], col: [[0.20, 0.42, 0.12], [0.30, 0.50, 0.14], [0.16, 0.34, 0.10], [0.36, 0.46, 0.12]], h: [2, 800], slope: 0.3, m: [0.3, 1], ring: 'far', coll: 0.42 },
      { g: 'pine', n: 3, s: [0.8, 1.5], col: [[0.10, 0.24, 0.12], [0.14, 0.30, 0.14]], h: [280, 1400], slope: 0.34, ring: 'far', coll: 0.32 },
      { g: 'bush', n: 6, s: [0.6, 1.5], col: [[0.24, 0.44, 0.14], [0.32, 0.46, 0.16], [0.42, 0.40, 0.14]], h: [1, 900], slope: 0.36, ring: 'mid' },
      { g: 'rock', n: 2.5, s: [0.4, 2.6], col: [[0.46, 0.44, 0.41], [0.38, 0.36, 0.33], [0.52, 0.49, 0.44]], h: [-60, 3000], slope: 2, ring: 'mid', coll: 0.95 },
      { g: 'grass', n: 240, s: [0.7, 1.5], col: [[0.30, 0.52, 0.15], [0.42, 0.56, 0.18], [0.26, 0.44, 0.12]], h: [1.2, 950], slope: 0.32, ring: 'near' },
      { g: 'flower', n: 14, s: [0.8, 1.3], col: [[0.95, 0.30, 0.30], [1.0, 0.85, 0.20], [0.97, 0.97, 0.97], [0.70, 0.42, 0.95]], h: [2, 600], slope: 0.25, m: [0.2, 1], ring: 'near' },
    ],
    frozen: [
      { g: 'pine', n: 4, s: [0.7, 1.4], col: [[0.80, 0.86, 0.90], [0.62, 0.72, 0.70], [0.30, 0.42, 0.38]], h: [-2, 900], slope: 0.3, m: [0.35, 1], ring: 'far', coll: 0.32 },
      { g: 'crystal', n: 1.2, s: [0.6, 2.4], col: [[0.55, 0.85, 1.0], [0.75, 0.95, 1.0]], h: [-5, 2000], slope: 2, ring: 'mid', coll: 0.5 },
      { g: 'rock', n: 2.5, s: [0.5, 2.8], col: [[0.34, 0.37, 0.44], [0.26, 0.29, 0.36]], h: [-60, 3000], slope: 2, ring: 'mid', coll: 0.95 },
    ],
    desert: [
      { g: 'cactus', n: 1.6, s: [0.6, 1.4], col: [[0.30, 0.45, 0.22], [0.38, 0.50, 0.26]], h: [-100, 400], slope: 0.25, ring: 'far', coll: 0.42 },
      { g: 'rock', n: 3, s: [0.4, 2.4], col: [[0.62, 0.38, 0.24], [0.52, 0.31, 0.20], [0.70, 0.46, 0.30]], h: [-300, 3000], slope: 2, ring: 'mid', coll: 0.95 },
      { g: 'spire', n: 0.25, s: [1.5, 4.5], col: [[0.66, 0.40, 0.25], [0.56, 0.33, 0.21]], h: [-300, 3000], slope: 2, ring: 'far', coll: 1.3 },
      { g: 'bush', n: 2, s: [0.4, 0.9], col: [[0.50, 0.44, 0.26], [0.42, 0.38, 0.22]], h: [-300, 400], slope: 0.3, ring: 'mid' },
      { g: 'wreck', n: 0.05, s: [4, 14], col: [[1, 1, 1]], h: [-300, 3000], slope: 0.4, ring: 'far', coll: 1.6, region: 4 },
    ],
    exotic: [
      { g: 'mush', n: 3.5, s: [0.7, 1.8], col: [[0.95, 0.40, 0.70], [0.40, 0.85, 0.85], [0.95, 0.65, 0.30], [0.75, 0.45, 0.95]], h: [2, 900], slope: 0.3, m: [0.25, 1], ring: 'far', coll: 0.5 },
      { g: 'bulb', n: 10, s: [0.7, 1.5], col: [[0.40, 1.0, 0.85], [1.0, 0.55, 0.85], [0.95, 0.95, 0.45]], h: [1, 900], slope: 0.35, ring: 'mid' },
      { g: 'crystal', n: 1, s: [0.6, 2.0], col: [[0.75, 0.45, 1.0], [0.45, 0.95, 0.9]], h: [-30, 3000], slope: 2, ring: 'mid', coll: 0.5 },
      { g: 'rock', n: 1.5, s: [0.5, 2.2], col: [[0.36, 0.26, 0.40], [0.28, 0.20, 0.32]], h: [-60, 3000], slope: 2, ring: 'mid', coll: 0.95 },
      { g: 'grass', n: 200, s: [0.7, 1.6], col: [[0.80, 0.42, 0.62], [0.66, 0.36, 0.70], [0.88, 0.55, 0.60]], h: [1.2, 900], slope: 0.32, ring: 'near' },
    ],
    barren: [
      { g: 'rock', n: 4, s: [0.4, 3.0], col: [[0.46, 0.45, 0.44], [0.36, 0.36, 0.36], [0.54, 0.53, 0.52]], h: [-400, 3000], slope: 2, ring: 'mid', coll: 0.95 },
      { g: 'crystal', n: 0.8, s: [0.7, 2.6], col: [[0.45, 0.75, 1.0], [0.6, 0.9, 1.0]], h: [-400, 3000], slope: 2, ring: 'far', coll: 0.5 },
      { g: 'spire', n: 0.12, s: [1.2, 3.2], col: [[0.42, 0.41, 0.40]], h: [-400, 3000], slope: 2, ring: 'far', coll: 1.3 },
    ],
    volcanic: [
      { g: 'dead', n: 2.2, s: [0.7, 1.4], col: [[1, 1, 1]], h: [3, 900], slope: 0.3, ring: 'far', coll: 0.3 },
      { g: 'rock', n: 4, s: [0.4, 2.8], col: [[0.16, 0.14, 0.13], [0.24, 0.20, 0.18], [0.12, 0.11, 0.11]], h: [-10, 3000], slope: 2, ring: 'mid', coll: 0.95 },
      { g: 'vent', n: 0.5, s: [0.8, 2.2], col: [[0.20, 0.17, 0.15]], h: [2, 600], slope: 0.3, ring: 'far', coll: 1.0 },
    ],
  };
  P.FLORA = FLORA;

  // ================= シェーダー（地形と同じ光と大気） =================
  const VS = `
    attribute vec3 col;
    attribute float tint, emit, sway;
    uniform vec3 propOrigin, camPL, sunNear, fogB, skyR;
    uniform float time;
    varying vec3 vCol, vN, vT, vS, vSun, vPL;
    varying float vEmit;
    void main() {
      vec4 lp = vec4(position, 1.0);
      float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
      lp.x += sin(time * 1.7 + ph) * sway * 0.10 * position.y;
      lp.z += cos(time * 1.3 + ph * 1.3) * sway * 0.08 * position.y;
      vec4 ip = instanceMatrix * lp;
      vN = normalize(mat3(instanceMatrix) * normal);
      vPL = propOrigin + ip.xyz;
      vec3 ic = vec3(1.0);
      #ifdef USE_INSTANCING_COLOR
        ic = instanceColor;
      #endif
      vCol = mix(col, col * ic, tint); vEmit = emit;
      vT = exp(-fogB * length(vPL - camPL));
      vS = skyR * (vec3(1.0) - vT);
      vSun = sunNear;
      gl_Position = projectionMatrix * modelViewMatrix * ip;
    }`;
  const FS = `
    uniform vec3 camPL, sunPL, ambC, nightC, uwC;
    uniform float camUnder;
    varying vec3 vCol, vN, vT, vS, vSun, vPL;
    varying float vEmit;
    ` + P.GLSL.LAMP + `
    void main() {
      vec3 N = normalize(vN), up = normalize(vPL);
      if (!gl_FrontFacing) N = -N;
      float mu = dot(up, sunPL), ndl = max(dot(N, sunPL), 0.0) + 0.25 * max(dot(-N, sunPL), 0.0);
      vec3 amb = mix(nightC, ambC, smoothstep(-0.22, 0.25, mu)) * (0.62 + 0.38 * dot(N, up));
      vec3 c = vCol * (vSun * ndl * 0.95 + amb + lampLight(vPL, N)) + vCol * vEmit;
      c = c * vT + vS;
      if (camUnder > 0.5) c = mix(c, uwC, 1.0 - exp(-length(vPL - camPL) / 26.0));
      gl_FragColor = vec4(c, 1.0);
    }`;

  // ================= 区画 =================
  const CELL = 48;                                    // 区画の一辺のおおよその長さ [m]
  function ringR() {
    const q = COL.getQuality ? COL.getQuality() : 2;
    return { near: [35, 50, 70, 90, 90][q], mid: [110, 170, 250, 330, 330][q], far: [180, 320, 500, 680, 680][q] };
  }
  function setupProps(pl) {
    buildGeos();
    const list = (FLORA[pl.type] || []).filter(function (f) { return !f.region || f.region === P.region; });
    const lvl = Math.round(Math.log2(pl.R * Math.PI / 2 / CELL));
    const U = Object.assign({ propOrigin: { value: new THREE.Vector3() } }, pl.U);
    const solid = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VS, fragmentShader: FS, fog: false });
    const thin = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VS, fragmentShader: FS, fog: false, side: THREE.DoubleSide });
    const grp = new THREE.Group();
    pl.group.add(grp);
    const kinds = list.map(function (f) {
      const cap = f.ring === 'near' ? 7000 : f.ring === 'mid' ? 4000 : 3500;
      const m = new THREE.InstancedMesh(GEO[f.g], f.g === 'grass' || f.g === 'flower' ? thin : solid, cap);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.setColorAt(0, new THREE.Color(1, 1, 1));
      m.count = 0; m.frustumCulled = false;
      grp.add(m);
      return { f: f, mesh: m, cap: cap };
    });
    pl.props = { lvl: lvl, n: 1 << lvl, cells: new Map(), kinds: kinds, grp: grp, U: U, mats: [solid, thin], origin: null, dirty: true, lastCam: null, t: 0 };
  }
  P.disposeProps = function (pl) {
    const S = pl.props;
    S.kinds.forEach(function (k) { k.mesh.dispose ? k.mesh.dispose() : null; });
    S.mats.forEach(function (m) { m.dispose(); });
    pl.props = null;
  };
  // 区画 (f, i, j) の中身を作る。near: 草と花も作るか
  function hashCell(seed, f, i, j) { return (Math.imul(seed, 2654435761) ^ Math.imul(f + 1, 97531) ^ Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) >>> 0; }
  function makeCell(pl, f, i, j, near) {
    const S = pl.props, n = S.n, du = 2 / n, u0 = -1 + i * du, v0 = -1 + j * du, tmp = [0, 0, 0], sea = pl.sea === null ? 0 : pl.sea;
    const cell = { key: f + ':' + i + ':' + j, f: f, i: i, j: j, items: [], near: [], hasNear: false, solids: [] };
    // 区画の傾き（四隅と真ん中の高さから）
    const hc = function (a, b) { PM.faceDir(f, u0 + a * du, v0 + b * du, tmp); return { d: tmp.slice(), h: pl.math.h(tmp[0], tmp[1], tmp[2], 6) }; };
    const c = hc(0.5, 0.5), c1 = hc(0, 0), c2 = hc(1, 0), c3 = hc(0, 1), c4 = hc(1, 1);
    const span = V.len(V.sub(V.mul(c1.d, pl.R), V.mul(c4.d, pl.R))) || CELL;
    const slope = Math.max(Math.abs(c1.h - c4.h), Math.abs(c2.h - c3.h), Math.abs(c.h * 2 - c1.h - c4.h)) / span;
    cell.center = V.mul(c.d, pl.R + c.h);
    cell.slope = slope;
    const mo = pl.math.moist(c.d[0], c.d[1], c.d[2]);
    cell.moist = mo;
    S.kinds.forEach(function (k, ki) {
      if (k.f.ring === 'near') return;
      fill(pl, cell, k, ki, f, u0, v0, du, sea, mo, slope, cell.items);
    });
    if (near) addNear(pl, cell);
    return cell;
  }
  function addNear(pl, cell) {
    const S = pl.props, n = S.n, du = 2 / n, u0 = -1 + cell.i * du, v0 = -1 + cell.j * du, sea = pl.sea === null ? 0 : pl.sea;
    S.kinds.forEach(function (k, ki) { if (k.f.ring === 'near') fill(pl, cell, k, ki, cell.f, u0, v0, du, sea, cell.moist, cell.slope, cell.near); });
    cell.hasNear = true;
  }
  function fill(pl, cell, k, ki, f, u0, v0, du, sea, mo, slope, out) {
    const F = k.f;
    if (slope > F.slope * 1.6) return;
    const r = COL.rng(hashCell(pl.def.seed + ki * 7919, f, cell.i, cell.j));
    let want = F.n * (F.m ? clamp((mo - F.m[0]) / Math.max(0.05, F.m[1] - F.m[0]), 0, 1) * 1.6 : 1) * (slope > F.slope ? 0.35 : 1);
    let cnt = Math.floor(want) + (r() < want - Math.floor(want) ? 1 : 0);
    const tmp = [0, 0, 0];
    for (let q = 0; q < cnt; q++) {
      PM.faceDir(f, u0 + r() * du, v0 + r() * du, tmp);
      const h = pl.math.h(tmp[0], tmp[1], tmp[2], 0), hs = h - sea;
      const s = F.s[0] + (F.s[1] - F.s[0]) * Math.pow(r(), 1.6), yaw = r() * TAU, ci = Math.floor(r() * F.col.length), jit = 0.88 + r() * 0.24;
      if (hs < F.h[0] || hs > F.h[1]) continue;
      if (pl.liquid === 'lava' && h < sea + 1) continue;
      if (pl.liquid === 'water' && h < sea - 0.3 && F.g !== 'rock') continue;
      const hh = pl.liquid === 'ice' && h < sea ? sea : h;
      const it = { k: ki, p: V.mul(tmp, pl.R + hh - 0.05), up: tmp.slice(), s: s, yaw: yaw, c: F.col[ci].map(function (v) { return v * jit; }) };
      out.push(it);
      if (F.coll) cell.solids.push({ p: it.p, rad: F.coll * s, top: s * (F.g === 'rock' ? 0.9 : F.g === 'spire' ? 8.5 : F.g === 'wreck' ? 1.4 : 30) });
    }
  }
  // 地表の点（惑星の座標）の区画
  function cellOf(pl, d) {
    const fc = PM.dirFace(d[0], d[1], d[2]), n = pl.props.n;
    return { f: fc.f, i: clamp(Math.floor((fc.u + 1) / 2 * n), 0, n - 1), j: clamp(Math.floor((fc.v + 1) / 2 * n), 0, n - 1), u: fc.u, v: fc.v };
  }
  // 半径 rad の中の区画（面の端をまたぐときは、となりの面の区画になる）
  function cellsAround(pl, d, rad) {
    const S = pl.props, n = S.n, du = 2 / n, c = cellOf(pl, d), K = Math.ceil(rad / CELL) + 1, out = new Map(), tmp = [0, 0, 0], F = PM.FACES[c.f];
    for (let a = -K; a <= K; a++) for (let b = -K; b <= K; b++) {
      const u = -1 + (c.i + a + 0.5) * du, v = -1 + (c.j + b + 0.5) * du;
      let i = c.i + a, j = c.j + b, f = c.f;
      if (u < -1 || u > 1 || v < -1 || v > 1) {
        const tu = Math.tan(clamp(u, -1.4, 1.4) * Math.PI / 4), tv = Math.tan(clamp(v, -1.4, 1.4) * Math.PI / 4);
        const x = F.ax[0] + tu * F.u[0] + tv * F.v[0], y = F.ax[1] + tu * F.u[1] + tv * F.v[1], z = F.ax[2] + tu * F.u[2] + tv * F.v[2], l = Math.hypot(x, y, z);
        const cc = cellOf(pl, [x / l, y / l, z / l]); f = cc.f; i = cc.i; j = cc.j;
        PM.faceDir(f, -1 + (i + 0.5) * du, -1 + (j + 0.5) * du, tmp);
      } else PM.faceDir(f, u, v, tmp);
      const dd = Math.acos(clamp(V.dot(tmp, d), -1, 1)) * pl.R;
      if (dd > rad + CELL) continue;
      out.set(f + ':' + i + ':' + j, { f: f, i: i, j: j, d: dd });
    }
    return out;
  }

  // ================= 毎フレーム =================
  //  カメラが地表の近く（高度 1.5km 以内）のときだけ作って描く。作るのは1フレームに少しずつ
  P.updateProps = function (pl, dt) {
    if (!pl.props) setupProps(pl);
    const S = pl.props, cam = pl.camPL, cr = pl.camR;
    const gR = pl.R + (pl.hMax + pl.hMin) * 0.5, alt = cr - (pl.R + Math.max(pl.sea === null ? -1e9 : pl.sea, pl.math.h(cam[0] / cr, cam[1] / cr, cam[2] / cr, 40)));
    const on = alt < 1500;
    S.grp.visible = on;
    if (!on) { if (S.cells.size && alt > 4000) S.cells.clear(); return; }
    S.t -= dt;
    const d = V.mul(cam, 1 / cr), R = ringR();
    // 作る区画・捨てる区画
    if (!S.lastCam || V.len(V.sub(cam, S.lastCam)) > 8 || S.t < -2) {
      const need = cellsAround(pl, d, R.far);
      S.need = need;
      S.cells.forEach(function (c, key) { if (!need.has(key)) { S.cells.delete(key); S.dirty = true; } });
      S.lastCam = cam.slice();
    }
    const t0 = performance.now(), budget = P.syncProps ? 1e9 : 3;
    if (S.need) {
      const list = [];
      S.need.forEach(function (c, key) {
        const cell = S.cells.get(key);
        if (!cell) list.push(c);
        else if (!cell.hasNear && c.d < R.near + CELL) list.push(c);
      });
      list.sort(function (a, b) { return a.d - b.d; });
      for (let k = 0; k < list.length; k++) {
        const c = list[k], key = c.f + ':' + c.i + ':' + c.j, cell = S.cells.get(key);
        if (cell) addNear(pl, cell); else S.cells.set(key, makeCell(pl, c.f, c.i, c.j, c.d < R.near + CELL));
        S.dirty = true;
        if (performance.now() - t0 > budget) break;
      }
    }
    // 使い回し描画の中身を作り直す（区画が変わったか、少し動いたとき）
    S.rt = (S.rt || 0) - dt;
    if ((S.dirty || !S.origin || V.len(V.sub(cam, S.builtAt || cam)) > 12) && (S.rt <= 0 || P.syncProps)) { rebuild(pl, R); S.rt = 0.1; }
  };
  const _m4 = new THREE.Matrix4(), _c = new THREE.Color(), _up = new THREE.Vector3(), _qy = new THREE.Quaternion(), _qu = new THREE.Quaternion(), _Y = new THREE.Vector3(0, 1, 0);
  function rebuild(pl, R) {
    const S = pl.props, cam = pl.camPL;
    if (!S.origin || V.len(V.sub(cam, S.origin)) > 1500) {
      S.origin = cam.map(function (v) { return Math.round(v); });
      S.U.propOrigin.value.set(S.origin[0], S.origin[1], S.origin[2]);
      S.grp.position.set(S.origin[0], S.origin[1], S.origin[2]);
    }
    const o = S.origin, cnt = S.kinds.map(function () { return 0; });
    const lim = S.kinds.map(function (k) { const r = R[k.f.ring]; return r * r; });
    const put = function (it) {
      const k = S.kinds[it.k];
      if (cnt[it.k] >= k.cap) return;
      const dx = it.p[0] - cam[0], dy = it.p[1] - cam[1], dz = it.p[2] - cam[2];
      if (dx * dx + dy * dy + dz * dz > lim[it.k]) return;
      _up.set(it.up[0], it.up[1], it.up[2]);
      _qu.setFromUnitVectors(_Y, _up);
      _qy.setFromAxisAngle(_Y, it.yaw);
      _qu.multiply(_qy);
      _m4.compose(_p.set(it.p[0] - o[0], it.p[1] - o[1], it.p[2] - o[2]), _qu, _s.set(it.s, it.s, it.s));
      k.mesh.setMatrixAt(cnt[it.k], _m4);
      k.mesh.setColorAt(cnt[it.k], _c.setRGB(it.c[0], it.c[1], it.c[2]));
      cnt[it.k]++;
    };
    S.cells.forEach(function (cell) { cell.items.forEach(put); cell.near.forEach(put); });
    S.kinds.forEach(function (k, i) {
      k.mesh.count = cnt[i]; k.mesh.visible = cnt[i] > 0;
      k.mesh.instanceMatrix.needsUpdate = true;
      if (k.mesh.instanceColor) k.mesh.instanceColor.needsUpdate = true;
    });
    S.dirty = false; S.builtAt = cam.slice();
  }

  // ================= ぶつかる（歩いているとき） =================
  //  np: 足もとの位置（惑星の座標）。横へ押し出す
  P.propPush = function (pl, np) {
    const S = pl.props;
    if (!S) return;
    const r = V.len(np), d = V.mul(np, 1 / r), c = cellOf(pl, d);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const cell = S.cells.get(c.f + ':' + (c.i + a) + ':' + (c.j + b));
      if (!cell) continue;
      for (let k = 0; k < cell.solids.length; k++) {
        const s = cell.solids[k], dx = np[0] - s.p[0], dy = np[1] - s.p[1], dz = np[2] - s.p[2];
        // 横の距離（上の向きの成分を除く）
        const vu = dx * d[0] + dy * d[1] + dz * d[2];
        if (vu > s.top || vu < -2) continue;
        const hx = dx - d[0] * vu, hy = dy - d[1] * vu, hz = dz - d[2] * vu, hl = Math.sqrt(hx * hx + hy * hy + hz * hz), lim = s.rad + 0.35;
        if (hl < lim && hl > 1e-4) { const m = (lim - hl) / hl; np[0] += hx * m; np[1] += hy * m; np[2] += hz * m; }
      }
    }
  };
})();
