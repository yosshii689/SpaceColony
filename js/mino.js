// テトトリ屋さん: ビーチ（開発者モードの 2 で行く浜）の砂浜の空き地に屋台を出し、その上空に巨大なミノを落として積む落ちものパズル
//  - ふだんは ただのビーチ。屋台の「テトトリ屋さん」に E で話しかけると、盤（枠）が砂の中からせり上がり、レベル 1〜10 を選べる。
//    決まった数の行を消すとクリアで、レベルごとの賞金（レベル 10 は 1,000,000 Cr。js/game.js の ECON.MINO）がもらえる。
//    クリア・ゲームオーバーの後は「続ける（次のレベル・もう一度）」「やめる」を選ぶ。やめると盤は砂の中へ沈んで消える
//  - 盤は 横10 × 縦18 升（1升 7.5m の立方体）。幅 75m、砂浜の上 7m から高さ約 150m まで。空から降ってきたミノを積み、そろった段は
//    白く光って脈打ち、光の帯が走り、衝撃波の輪と火花とかけらを飛ばして砕け散る（3 段以上は画面も光り、4 段は花火）
//  - テトトリ屋さんから離れても遊べる（盤から 700m まで）。見る位置は自由:
//      歩いて見る … 好きな所に立って、好きな向きで（真下から見上げれば大迫力）
//      まわりから見る（G で切りかえ）… マウスで盤のまわりを回り、ホイールで遠く（普通の画面のように全体が見える）〜すぐそばまで
//  - 操作: ← → 移動、↓ 速く落とす、↑ 一気に落とす、左クリック・Z 左回り、右クリック・X 右回り、Enter・C ホールド、Space 一時停止。
//    盤の後ろから見ているときは、左右と回る向きを、見えているままに合わせて入れかえる
//  - 声と効果音・BGM は tetris-game/ の音を小さくしたもの（sounds/mino/）。BGM は 3 曲を 1 → 2 → 3 の順に流してくり返す（遊んでいる間だけ）
(function () {
  'use strict';
  const COL = window.COL, V = COL.V;

  // ================= ゲームの中身（描画には関係しない。tests/mino.test.cjs で確かめる） =================
  const COLS = 10, ROWS = 18, HIDE = 4, H = ROWS + HIDE;          // 見える段は 18。その上に見えない段 4（出てくる所・回す余地）
  const LOCK_T = 0.5, CLEAR_T = 0.55, SOFT_T = 0.035, MAX_RESETS = 15;
  // ミノ 7種（番号 1〜7）。n × n の枠の中の4つの升 [横, 縦（下向き）]。右回りは (x, y) → (n-1-y, x)
  const BOX = [0, 4, 2, 3, 3, 3, 3, 3];
  const SHAPE0 = [null,
    [[0, 1], [1, 1], [2, 1], [3, 1]],      // 1 I
    [[0, 0], [1, 0], [0, 1], [1, 1]],      // 2 O
    [[1, 0], [0, 1], [1, 1], [2, 1]],      // 3 T
    [[1, 0], [2, 0], [0, 1], [1, 1]],      // 4 S
    [[0, 0], [1, 0], [1, 1], [2, 1]],      // 5 Z
    [[0, 0], [0, 1], [1, 1], [2, 1]],      // 6 J
    [[2, 0], [0, 1], [1, 1], [2, 1]],      // 7 L
  ];
  const ROT = SHAPE0.map(function (s, k) {
    if (!s) return null;
    const out = [s];
    for (let r = 1; r < 4; r++) out.push(out[r - 1].map(function (c) { return [BOX[k] - 1 - c[1], c[0]]; }));
    return out;
  });
  // 回したときに壁や積んだミノにぶつかったら、少しずらして入る所を探す（横へ、上へ）
  const KICKS = [[0, 0], [-1, 0], [1, 0], [0, 1], [-2, 0], [2, 0], [-1, 1], [1, 1], [0, 2]];

  // level: 1〜10、seed: 出てくるミノの順番を決める数
  function Game(level, seed) {
    const L = COL.ECON.MINO[level - 1];
    this.level = level; this.target = L.lines; this.base = L.every; this.reward = L.reward;
    this.board = new Uint8Array(COLS * H);
    this.rnd = COL.rng((seed >>> 0) || 1);
    this.bag = []; this.queue = [];
    this.hold = 0; this.canHold = true;
    this.lines = 0; this.score = 0; this.speedStep = 0;
    this.fallT = 0; this.lockT = 0; this.resets = 0; this.soft = false;
    this.clearing = null;                                       // { rows: [段], t: 経過秒 }（光って消えている間）
    this.state = 'play';                                        // 'play' | 'won' | 'over'
    this.cur = null;                                            // 落ちているミノ { k: 種類, r: 向き, x, y: 枠の左上の升 }
    this.events = [];
    this.pieces = 0;
    while (this.queue.length < 3) this.queue.push(this.draw());
    this.spawn();
  }
  // 7種を1つずつ入れた袋から順に出す（同じ種類ばかり続かない）
  Game.prototype.draw = function () {
    if (!this.bag.length) {
      const b = [1, 2, 3, 4, 5, 6, 7];
      for (let i = 6; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)), t = b[i]; b[i] = b[j]; b[j] = t; }
      this.bag = b;
    }
    return this.bag.pop();
  };
  Game.prototype.cells = function (k, r, x, y) {
    return ROT[k][r].map(function (c) { return [x + c[0], y - c[1]]; });
  };
  Game.prototype.fits = function (k, r, x, y) {
    const cs = ROT[k][r];
    for (let i = 0; i < 4; i++) {
      const cx = x + cs[i][0], cy = y - cs[i][1];
      if (cx < 0 || cx >= COLS || cy < 0 || cy >= H || this.board[cy * COLS + cx]) return false;
    }
    return true;
  };
  // 次のミノを上に出す（k を渡せばそのミノ。ホールドと入れかえるとき）
  Game.prototype.spawn = function (k) {
    if (!k) { k = this.queue.shift(); this.queue.push(this.draw()); }
    const x = Math.floor((COLS - BOX[k]) / 2), y = ROWS;
    this.cur = { k: k, r: 0, x: x, y: y };
    this.fallT = 0; this.lockT = 0; this.resets = 0; this.pieces++;
    if (!this.fits(k, 0, x, y)) { this.cur = null; this.state = 'over'; this.events.push({ type: 'over' }); return false; }
    this.events.push({ type: 'spawn', k: k });
    return true;
  };
  Game.prototype.ready = function () { return !!this.cur && this.state === 'play' && !this.clearing; };
  // 床の上で動かせたら、置くまでの待ちを延ばす（回数に上限）
  Game.prototype.touched = function () {
    const c = this.cur;
    if (!this.fits(c.k, c.r, c.x, c.y - 1) && this.resets < MAX_RESETS) { this.lockT = 0; this.resets++; }
  };
  Game.prototype.move = function (dx) {
    if (!this.ready()) return false;
    const c = this.cur;
    if (!this.fits(c.k, c.r, c.x + dx, c.y)) return false;
    c.x += dx; this.touched();
    return true;
  };
  // dir: 1 右回り、-1 左回り
  Game.prototype.rotate = function (dir) {
    if (!this.ready()) return false;
    const c = this.cur, r = (c.r + (dir > 0 ? 1 : 3)) % 4;
    for (let i = 0; i < KICKS.length; i++) {
      const kx = KICKS[i][0] * (dir > 0 ? 1 : -1), ky = KICKS[i][1];
      if (this.fits(c.k, r, c.x + kx, c.y + ky)) { c.r = r; c.x += kx; c.y += ky; this.touched(); return true; }
    }
    return false;
  };
  Game.prototype.dropY = function () {
    const c = this.cur;
    let y = c.y;
    while (this.fits(c.k, c.r, c.x, y - 1)) y--;
    return y;
  };
  Game.prototype.hardDrop = function () {
    if (!this.ready()) return -1;
    const c = this.cur, y = this.dropY(), n = c.y - y;
    c.y = y; this.score += 2 * n;
    this.events.push({ type: 'hard', rows: n, k: c.k, cells: this.cells(c.k, c.r, c.x, y) });
    this.lock();
    return n;
  };
  Game.prototype.holdPiece = function () {
    if (!this.ready() || !this.canHold) return false;
    const k = this.cur.k, h = this.hold;
    this.hold = k; this.canHold = false;
    this.events.push({ type: 'hold' });
    this.spawn(h || 0);
    return true;
  };
  Game.prototype.interval = function () { return this.base * [1, 0.8, 0.62][this.speedStep]; };
  Game.prototype.lock = function () {
    const c = this.cur, cs = this.cells(c.k, c.r, c.x, c.y);
    let above = true;
    for (let i = 0; i < 4; i++) { this.board[cs[i][1] * COLS + cs[i][0]] = c.k; if (cs[i][1] < ROWS) above = false; }
    this.cur = null; this.canHold = true;
    this.events.push({ type: 'lock', k: c.k, cells: cs });
    if (above) { this.state = 'over'; this.events.push({ type: 'over' }); return; }      // 全部が見える所より上で止まった
    const rows = [];
    for (let y = 0; y < H; y++) {
      let full = true;
      for (let x = 0; x < COLS; x++) if (!this.board[y * COLS + x]) { full = false; break; }
      if (full) rows.push(y);
    }
    if (!rows.length) { this.spawn(); return; }
    const n = rows.length;
    this.clearing = { rows: rows, t: 0 };
    this.lines += n;
    this.score += 100 * Math.pow(4, n - 1) * this.level;
    this.events.push({ type: 'clear', rows: rows, n: n });
    if (this.lines >= this.target) { this.state = 'won'; this.events.push({ type: 'win' }); return; }
    // 速さ: 目標の 4割で少し、7割5分でもう一段速く
    const f = this.lines / this.target, step = f >= 0.75 ? 2 : f >= 0.4 ? 1 : 0;
    if (step > this.speedStep) { this.speedStep = step; this.events.push({ type: 'speed', step: step }); }
  };
  // そろった段を抜いて、上の段を詰める
  Game.prototype.collapse = function (rows) {
    const b = this.board, nb = new Uint8Array(COLS * H);
    let i = 0;
    for (let y = 0; y < H; y++) {
      if (rows.indexOf(y) >= 0) continue;
      for (let x = 0; x < COLS; x++) nb[i * COLS + x] = b[y * COLS + x];
      i++;
    }
    this.board = nb;
  };
  // 時間を進める。起きたこと（ミノが出た・置いた・消えた・速くなった・クリア・終わり）の一覧を返す
  Game.prototype.update = function (dt) {
    if (this.clearing) {
      this.clearing.t += dt;
      if (this.clearing.t >= CLEAR_T) {
        const rows = this.clearing.rows;
        this.collapse(rows);
        this.clearing = null;
        this.events.push({ type: 'collapse', rows: rows });
        if (this.state === 'play') this.spawn();
      }
    } else if (this.state === 'play' && this.cur) {
      const c = this.cur, iv = this.soft ? Math.min(this.interval(), SOFT_T) : this.interval();
      if (!this.fits(c.k, c.r, c.x, c.y - 1)) {
        this.fallT = 0; this.lockT += dt;
        if (this.lockT >= LOCK_T) this.lock();
      } else {
        this.lockT = 0; this.fallT += dt;
        while (this.fallT >= iv && this.fits(c.k, c.r, c.x, c.y - 1)) { this.fallT -= iv; c.y--; if (this.soft) this.score += 1; }
      }
    }
    const e = this.events;
    this.events = [];
    return e;
  };
  COL.MinoGame = Game;
  COL.MINO_SIZE = { COLS: COLS, ROWS: ROWS, HIDE: HIDE, SHAPES: ROT };

  // 浜の空き地（屋台と盤の下。city.js がここにパラソルとヤシを置かない）
  COL.minoReserved = function (u, z) { return u > -45 && u < 45 && z > 24930 && z < 24982; };

  if (typeof document === 'undefined') return;                  // ここから下は画面（ブラウザ）

  // ================= 場所と大きさ =================
  const K = 3, CELL = 2.5 * K, BASE_Y = 9;                     // K: 大きさの倍率。1升の大きさ、盤のいちばん下の高さ（地表の円筒からの高さ。砂浜の上 約 7m）
  const SITE = { u: 0, z: 24962 };                              // 盤の真ん中の下（陸地A の u と z）。盤は南（陸の側）を向く
  const SHOP = { u: -18, z: 24944.5 };                          // 屋台（盤の手前、陸から見て右）
  const PLAY_R = 700;                                           // 盤からこの距離までは遊べる
  const SINK = BASE_Y + ROWS * CELL + 10 * K;                   // 盤をしまうときに、砂の中へ沈める深さ（看板まで隠れる）
  // ミノの色（1 I さんご色, 2 O 青緑, 3 T レモン, 4 S すみれ, 5 Z 若草, 6 J みかん, 7 L 海の青）。0 は終わったときの灰色
  const KCOL = [[0.52, 0.53, 0.58], [1.0, 0.42, 0.45], [0.25, 0.85, 0.80], [1.0, 0.86, 0.28], [0.66, 0.46, 1.0], [0.58, 0.90, 0.30], [1.0, 0.60, 0.22], [0.30, 0.55, 1.0]];
  const SND = ['oku', 'kieta', 'otiru', 'single', 'double', 'triple', 'four', 'speed1', 'speed2', 'speed3'];   // four: 4 行消したときの声

  let built = false, site = null, shopSite = null, grp = null, bmesh = null, gmesh = null, smesh = null, deco = null;
  let titleTex = null, boardTex = null, keeper = null, hud = null, pop = null, menu = null;
  let game = null, mode = 'idle', paused = null, view = 'walk', orbitD = 70, menuOpen = false, lastCam = null, player = null;
  let relockEsc = 0;                                            // Esc で画面を閉じた時刻（Esc を離したらマウスをゲームに戻す）
  let byeAfterSink = false;                                     // やめた: 盤が沈みきってから「またね！」（沈むところに文字を重ねない）
  let lastGame = null, lastMode = 'idle';                       // やめたゲーム: 盤が沈みきるまで、最後の積み方と得点の板をそのまま見せる
  let boardG = null, boardK = 0, boardWant = false, pendingLv = 0, resultT = 0;   // 盤のまとまり、出ている割合（0 しまってある 〜 1 出きった）、出したいか、出きったら始めるレベル、結果の画面までの秒
  let pv = { x: 0, y: 0, k: 0, fast: false }, overT = 0, shake = 0, popT = 0, hudT = 0, signKey = '', farNow = false;
  const fall = new Float32Array(COLS * H);                      // 段が詰まったときの、まだ落ちていない分（升）
  const held = {}, das = { dir: 0, t: 0 };
  const shards = [];                                            // 砕けたかけら
  const sounds = {};

  // 盤の座標（x 右、y 上、z 手前）→ 世界の座標
  const frameOf = function (u, z) {
    const th = COL.landTheta(0, u), f = COL.frameAt(th);
    return { th: th, O: COL.toWorld(th, z, 0), X: V.mul(f.east, -1), Y: f.up, Z: [0, 0, -1] };
  };
  const toW = function (s, p) { return V.add(s.O, V.add(V.mul(s.X, p[0]), V.add(V.mul(s.Y, p[1]), V.mul(s.Z, p[2])))); };
  const cellX = function (x) { return (x - (COLS - 1) / 2) * CELL; };
  const cellY = function (y) { return BASE_Y + (y + 0.5) * CELL; };
  const clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };

  // ================= 材料 =================
  const GL = COL.GL;
  // ミノの升: 少し自分でも光る宝石のような立方体。面の縁に溝、辺は明るく光る。iFx: x 白く光る強さ, y 崩れて消える割合
  const BVS = GL.VS_HEAD + `
    attribute vec2 iFx;
    varying vec3 vL, vN, vW, vC;
    varying vec2 vFx;
    void main() {
      mat4 im = mat4(1.0);
      vec3 c = vec3(1.0);
      #ifdef USE_INSTANCING
        im = instanceMatrix;
      #endif
      #ifdef USE_INSTANCING_COLOR
        c = instanceColor;
      #endif
      vec4 wp = modelMatrix * im * vec4(position, 1.0);
      vW = wp.xyz; vL = position; vC = c; vFx = iFx;
      vN = normalize(mat3(modelMatrix) * mat3(im) * normal);
      vec4 mvPosition = viewMatrix * wp;
      gl_Position = projectionMatrix * mvPosition;` + GL.VS_TAIL + `
    }`;
  const BFS_HEAD = GL.FS_HEAD + GL.COMMON + `
    varying vec3 vL, vN, vW, vC;
    varying vec2 vFx;
    float h3(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
    // 面の上の位置（0 真ん中 〜 1 辺）
    float faceR(vec3 N) {
      vec3 a = abs(vL) * 2.0, an = abs(N);
      vec2 q = an.x > 0.5 ? a.yz : (an.y > 0.5 ? a.xz : a.xy);
      return max(q.x, q.y);
    }`;
  const BFS = BFS_HEAD + `
    void main() {
      #include <logdepthbuf_fragment>
      if (vFx.y > 0.0 && h3(floor(vL * 6.0 + 7.0)) < vFx.y) discard;
      vec3 N = normalize(vN), NL = normalize(vL);
      vec3 an = abs(vL);
      vec3 nl = an.x > an.y && an.x > an.z ? vec3(sign(vL.x), 0.0, 0.0) : (an.y > an.z ? vec3(0.0, sign(vL.y), 0.0) : vec3(0.0, 0.0, sign(vL.z)));
      float rr = faceR(nl);
      vec3 Vv = normalize(cameraPosition - vW), ld = sunDirAt(vW);
      vec3 base = vC * (0.92 + 0.16 * (1.0 - rr));
      vec3 col = base * (lightAt(vW, N) * 0.75 + 0.28 + 0.30 * night);
      float groove = smoothstep(0.62, 0.66, rr) * (1.0 - smoothstep(0.70, 0.74, rr));
      col *= 1.0 - 0.28 * groove;
      col += sunCol * pow(max(dot(reflect(-ld, N), Vv), 0.0), 40.0) * 0.35;
      col += (vC * 0.5 + 0.15) * pow(1.0 - max(dot(N, Vv), 0.0), 3.0) * 0.45;
      col = mix(col, vC * 1.7 + 0.25, smoothstep(0.86, 0.97, rr) * 0.85);
      col = mix(col, vec3(2.2, 2.25, 2.4), clamp(vFx.x, 0.0, 1.0));            // 明るすぎるくらいに白く（光がにじむ）
      gl_FragColor = vec4(col, 1.0);
      #include <fog_fragment>
    }`;
  // 落ちる所の影（升の辺だけが光る、透けた立方体）
  const GFS = BFS_HEAD + `
    void main() {
      #include <logdepthbuf_fragment>
      vec3 an = abs(vL);
      vec3 nl = an.x > an.y && an.x > an.z ? vec3(1.0, 0.0, 0.0) : (an.y > an.z ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0));
      float rr = faceR(nl), e = smoothstep(0.80, 0.95, rr);
      gl_FragColor = vec4(vC * (0.7 + 1.1 * e), 0.10 + 0.6 * e);
    }`;
  // 盤の裏の板（濃い紺の半透明。升の目の線）
  const PVS = GL.VS_HEAD + `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mvPosition;` + GL.VS_TAIL + `
    }`;
  const PFS = GL.FS_HEAD + `
    varying vec2 vUv;
    void main() {
      #include <logdepthbuf_fragment>
      vec2 g = vUv * vec2(${COLS.toFixed(1)}, ${ROWS.toFixed(1)}), f = abs(fract(g) - 0.5);
      float line = smoothstep(0.455, 0.49, max(f.x, f.y));
      vec3 c = mix(vec3(0.03, 0.06, 0.13), vec3(0.30, 0.65, 0.95), line * 0.55) + vec3(0.0, 0.03, 0.06) * vUv.y;
      gl_FragColor = vec4(c, 0.62 + 0.2 * line);
      #include <fog_fragment>
    }`;
  // 屋台（頂点の色・日の光）
  const SVS = GL.VS_HEAD + `
    varying vec3 vW, vN, vC;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vW = wp.xyz; vN = normalize(mat3(modelMatrix) * normal);
      vC = vec3(1.0);
      #ifdef USE_COLOR
        vC = color;
      #endif
      vec4 mvPosition = viewMatrix * wp;
      gl_Position = projectionMatrix * mvPosition;` + GL.VS_TAIL + `
    }`;
  const SFS = GL.FS_HEAD + GL.COMMON + `
    varying vec3 vW, vN, vC;
    void main() {
      #include <logdepthbuf_fragment>
      vec3 N = normalize(vN);
      gl_FragColor = vec4(vC * (lightAt(vW, N) * 0.95 + 0.06), 1.0);
      #include <fog_fragment>
    }`;

  function blockGeo(n) {
    const b = new THREE.BoxGeometry(1, 1, 1), g = new THREE.BufferGeometry();
    g.setAttribute('position', b.attributes.position); g.setAttribute('normal', b.attributes.normal); g.setIndex(b.index);
    g.setAttribute('iFx', new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2));
    return g;
  }
  function blockMesh(n, mat) {
    const m = new THREE.InstancedMesh(blockGeo(n), mat, n);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const c = new THREE.Color(1, 1, 1);
    for (let i = 0; i < n; i++) { m.setMatrixAt(i, ZERO); m.setColorAt(i, c); }
    m.frustumCulled = false;
    return m;
  }
  const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
  // 1つ置く（s: 大きさ、col: 色、f0: 白く光る、f1: 崩れる、rot: [x, y, z] の回転）
  function put(mesh, i, x, y, z, s, col, f0, f1, rot) {
    if (rot) _q.setFromEuler(_e.set(rot[0], rot[1], rot[2])); else _q.set(0, 0, 0, 1);
    _m.compose(_v.set(x, y, z), _q, _s.set(s, s, s));
    mesh.setMatrixAt(i, _m);
    mesh.setColorAt(i, _c.setRGB(col[0], col[1], col[2]));
    const fx = mesh.geometry.attributes.iFx.array;
    fx[i * 2] = f0 || 0; fx[i * 2 + 1] = f1 || 0;
  }
  function done(mesh, n) {
    for (let i = n; i < mesh.count; i++) mesh.setMatrixAt(i, ZERO);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.geometry.attributes.iFx.needsUpdate = true;
  }

  // 箱を並べた形（頂点の色つき）。list: [中心 x, y, z, 大きさ x, y, z, 色]
  function boxesGeo(list) {
    const P = [], N = [], C = [], I = [];
    const F = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    list.forEach(function (b) {
      F.forEach(function (n) {
        const u = n[0] ? [0, 1, 0] : [1, 0, 0], w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]], o = P.length / 3;
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (q) {
          for (let k = 0; k < 3; k++) P.push(b[k] + (n[k] + u[k] * q[0] + w[k] * q[1]) * 0.5 * b[3 + k]);
          N.push(n[0], n[1], n[2]); C.push(b[6][0], b[6][1], b[6][2]);
        });
        I.push(o, o + 1, o + 2, o, o + 2, o + 3);
      });
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    g.setIndex(I);
    g.computeBoundingSphere();
    return g;
  }
  // 文字の板（canvas に描いた絵を貼る）
  function textPlane(w, h, px, draw) {
    const cv = document.createElement('canvas');
    cv.width = px; cv.height = Math.round(px * h / w);
    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 4;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    mesh.userData.cv = cv; mesh.userData.draw = draw;
    draw(cv.getContext('2d'), cv.width, cv.height);
    tex.needsUpdate = true;
    return mesh;
  }
  function redraw(mesh) {
    const cv = mesh.userData.cv, g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height);
    mesh.userData.draw(g, cv.width, cv.height);
    mesh.material.map.needsUpdate = true;
  }
  const RAINBOW = ['#ff6b73', '#3fd9cc', '#ffd84a', '#a875ff', '#94e64d', '#ff9a38', '#4d8cff'];
  function roundRect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
  }

  // ================= 組み立て =================
  COL.buildMino = function (scene) {
    site = frameOf(SITE.u, SITE.z);
    shopSite = frameOf(SHOP.u, SHOP.z);
    const mtx = function (s) { const m = new THREE.Matrix4(); m.set(s.X[0], s.Y[0], s.Z[0], s.O[0], s.X[1], s.Y[1], s.Z[1], s.O[1], s.X[2], s.Y[2], s.Z[2], s.O[2], 0, 0, 0, 1); return m; };
    grp = new THREE.Group();
    grp.matrixAutoUpdate = false; grp.matrix.copy(mtx(site));
    scene.add(grp);
    boardG = new THREE.Group(); boardG.visible = false; boardG.position.y = -SINK;
    grp.add(boardG);
    // ---- 盤の枠（光る柱と台）・裏の板 ----
    const W = COLS * CELL, HH = ROWS * CELL, glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.95, 1.0) });
    const bar = function (x, y, z, sx, sy, sz, mat) { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat || glow); m.position.set(x, y, z); boardG.add(m); return m; };
    for (const sx of [-1, 1]) {
      bar(sx * (W / 2 + 0.3 * K), BASE_Y + HH / 2, 0, 0.5 * K, HH + 0.6 * K, CELL + 0.4 * K);
      bar(sx * (W / 2 + 0.3 * K), BASE_Y + HH / 2, -CELL / 2 - 0.25 * K, 0.7 * K, HH + 1.0 * K, 0.25 * K, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.10, 0.18, 0.30) }));
    }
    bar(0, BASE_Y - 0.3 * K, 0, W + 1.1 * K, 0.6 * K, CELL + 0.4 * K);
    bar(0, BASE_Y - 0.75 * K, 0, W + 2.0 * K, 0.3 * K, CELL + 1.2 * K, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.10, 0.18, 0.30) }));
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(W, HH), GL.material(PVS, PFS, null, { transparent: true, depthWrite: false }));
    panel.position.set(0, BASE_Y + HH / 2, -CELL / 2 - 0.08 * K); panel.renderOrder = 2;
    boardG.add(panel);
    // ---- ミノ（盤の中・落ちているミノ・次とホールド）と、落ちる所の影・砕けたかけら ----
    const bmat = GL.material(BVS, BFS, null, {});
    bmesh = blockMesh(COLS * H + 4 + 12 + 8, bmat); boardG.add(bmesh);
    gmesh = blockMesh(4, GL.material(BVS, GFS, null, { transparent: true, depthWrite: false })); gmesh.renderOrder = 3; boardG.add(gmesh);
    smesh = blockMesh(600, bmat); grp.add(smesh);
    buildFx();
    // ---- 文字: 盤の上の看板、横の「つぎ」「ホールド」と得点の板 ----
    const title = textPlane(W + 6 * K, 5.2 * K, 2048, function (g, w, h) {
      g.fillStyle = 'rgba(8,16,34,0.78)'; roundRect(g, 6, 6, w - 12, h - 12, 40); g.fill();
      g.lineWidth = 8; g.strokeStyle = '#8ff0ff'; roundRect(g, 6, 6, w - 12, h - 12, 40); g.stroke();
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = 'bold ' + Math.round(h * 0.46) + 'px sans-serif';
      const s = 'テトトリ屋　空のミノ落とし', tw = g.measureText(s).width;
      let x = w / 2 - tw / 2;
      for (let i = 0; i < s.length; i++) { const ch = s[i], cw = g.measureText(ch).width; g.fillStyle = ch === '　' ? '#fff' : RAINBOW[i % RAINBOW.length]; g.fillText(ch, x + cw / 2, h * 0.52); x += cw; }
    });
    title.position.set(0, BASE_Y + HH + 4.2 * K, 0); boardG.add(title);
    const side = W / 2 + 5.6 * K;
    const label = function (txt, x, y) {
      const p = textPlane(6.5 * K, 1.6 * K, 512, function (g, w, h) {
        g.fillStyle = 'rgba(8,16,34,0.7)'; roundRect(g, 4, 4, w - 8, h - 8, 26); g.fill();
        g.fillStyle = '#bff6ff'; g.font = 'bold ' + Math.round(h * 0.58) + 'px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, w / 2, h * 0.54);
      });
      p.position.set(x, y, 0); boardG.add(p);
    };
    label('つぎ', side, BASE_Y + HH - 1.0 * K);
    label('ホールド', -side, BASE_Y + HH - 1.0 * K);
    const sb = textPlane(9 * K, 9.5 * K, 1024, drawBoardSign);
    sb.position.set(side, BASE_Y + HH - 26.5 * K, 0); boardG.add(sb);
    boardTex = sb;
    // ---- 屋台と店の人 ----
    buildShop(scene, mtx(shopSite));
    // ---- 画面の表示（右上の欄・真ん中の大きな文字・話しかけたときの画面） ----
    hud = document.createElement('pre'); hud.id = 'minoHud'; document.body.appendChild(hud);
    pop = document.createElement('div'); pop.id = 'minoPop'; document.body.appendChild(pop);
    menu = document.createElement('div'); menu.id = 'minoMenu'; document.body.appendChild(menu);
    menu.addEventListener('click', function (e) { e.stopPropagation(); });
    SND.forEach(function (k) { sounds[k] = 'sounds/mino/' + k + '.mp3'; });
    bgmInit();
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    window.addEventListener('mousedown', onMouse, true);
    window.addEventListener('contextmenu', function (e) { if (playing()) e.preventDefault(); }, true);
    window.addEventListener('wheel', onWheel, { capture: true, passive: false });
    built = true;
    // 確認用: ?mino=レベル で、そのレベルを始めた状態から。&minoview=orbit で「まわりから見る」
    const q = new URLSearchParams(location.search);
    if (q.get('mino')) setTimeout(function () { startLevel(clamp(parseInt(q.get('mino'), 10) || 1, 1, 10), { lock: false }); if (q.get('minoview') === 'orbit') setView('orbit'); }, 500);
  };

  function buildShop(scene, M) {
    const g = new THREE.Group();
    g.matrixAutoUpdate = false; g.matrix.copy(M);
    scene.add(g);
    // 床（板張りの台）: 砂浜の坂の高い所に合わせる
    let gmax = -1e9, gmin = 1e9;
    for (const x of [-3.1, 3.1]) for (const z of [-2.3, 2.5]) {
      const w = toW(shopSite, [x, 0, z]), c = COL.toCyl(w), h = COL.groundH(c.theta, c.z);
      gmax = Math.max(gmax, h); gmin = Math.min(gmin, h);
    }
    const yd = gmax + 0.25;
    shopSite.yd = yd;
    const WOOD = [0.66, 0.48, 0.32], WOOD2 = [0.48, 0.33, 0.21], WHITE = [0.95, 0.94, 0.90], NAVY = [0.10, 0.16, 0.32], B = [];
    B.push([0, (yd + gmin - 0.4) / 2, 0.1, 6.2, yd - gmin + 0.4, 4.8, WOOD]);
    for (let k = -2; k <= 2; k++) B.push([k * 1.2, yd + 0.005, 0.1, 0.04, 0.01, 4.8, WOOD2]);                         // 板の継ぎ目
    B.push([0, yd + 1.65, -1.95, 5.5, 3.3, 0.2, WHITE]);                                                            // 奥の壁
    for (const sx of [-1, 1]) B.push([sx * 2.68, yd + 1.65, -1.05, 0.16, 3.3, 1.8, WHITE]);                         // 横の壁
    B.push([0, yd + 0.5, 0.78, 5.1, 1.0, 0.56, NAVY]);                                                              // 売り台
    B.push([0, yd + 1.04, 0.74, 5.4, 0.08, 0.86, WOOD2]);                                                            // 売り台の天板
    for (const sx of [-1, 1]) for (const z of [2.3, -1.95]) B.push([sx * 2.75, yd + (z > 0 ? 1.45 : 1.65), z, 0.14, z > 0 ? 2.9 : 3.3, 0.14, WHITE]);
    // 屋根（ミノの色の縞）と、前の垂れ
    const STRIPE = [[1.0, 0.42, 0.45], [0.97, 0.96, 0.92], [0.25, 0.85, 0.80], [0.97, 0.96, 0.92], [1.0, 0.86, 0.28], [0.97, 0.96, 0.92], [0.66, 0.46, 1.0], [0.97, 0.96, 0.92]];
    for (let k = 0; k < 8; k++) {
      const x = -2.975 + 0.85 * (k + 0.5);
      B.push([x, yd + 3.36, 0.2, 0.85, 0.12, 4.7, STRIPE[k]]);
      B.push([x, yd + 3.1, 2.55, 0.85, 0.42, 0.06, STRIPE[k]]);
    }
    // 売り台の前の飾り（小さな升でミノの形）
    const PIX = [[3, [[0, 0], [1, 0], [2, 0], [1, 1]]], [1, [[0, 0], [1, 0], [2, 0], [3, 0]]], [6, [[0, 0], [0, 1], [1, 0], [2, 0]]], [4, [[1, 0], [2, 0], [0, 1], [1, 1]]], [2, [[0, 0], [1, 0], [0, 1], [1, 1]]]];
    let px = -2.3;
    PIX.forEach(function (p) {
      p[1].forEach(function (c) { B.push([px + c[0] * 0.24 + 0.12, yd + 0.38 + c[1] * 0.24, 1.07, 0.22, 0.22, 0.05, KCOL[p[0]]]); });
      px += (Math.max.apply(null, p[1].map(function (c) { return c[0]; })) + 1) * 0.24 + 0.2;
    });
    const mesh = new THREE.Mesh(boxesGeo(B), GL.material(SVS, SFS, null, { vertexColors: true }));
    g.add(mesh);
    // 看板
    const sg = textPlane(5.2, 1.5, 1024, function (c, w, h) {
      c.fillStyle = '#fbfaf5'; roundRect(c, 4, 4, w - 8, h - 8, 30); c.fill();
      c.lineWidth = 10; c.strokeStyle = '#1a2a52'; roundRect(c, 5, 5, w - 10, h - 10, 30); c.stroke();
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = 'bold ' + Math.round(h * 0.56) + 'px sans-serif';
      const s = 'テトトリ屋', tw = c.measureText(s).width;
      let x = w / 2 - tw / 2;
      for (let i = 0; i < s.length; i++) { const cw = c.measureText(s[i]).width; c.fillStyle = RAINBOW[(i * 2) % RAINBOW.length]; c.fillText(s[i], x + cw / 2, h * 0.53); x += cw; }
    });
    sg.position.set(0, yd + 4.15, 0.25); g.add(sg);
    const sgb = new THREE.Mesh(new THREE.BoxGeometry(5.4, 1.7, 0.12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.12, 0.18, 0.34) }));
    sgb.position.set(0, yd + 4.15, 0.16); g.add(sgb);
    // 屋台の横の、大きなおもちゃのミノ（T と L。1升 1m）
    deco = blockMesh(8, bmesh.material);
    g.add(deco);
    // [種類, 升, いちばん左の升の真ん中の x, z]
    const toy = [[3, [[0, 0], [1, 0], [2, 0], [1, 1]], 3.9, 2.4], [7, [[0, 0], [1, 0], [2, 0], [2, 1]], -6.6, 0.0]];
    let n = 0;
    toy.forEach(function (t) {
      t[1].forEach(function (c) {
        const lx = t[2] + c[0], w = toW(shopSite, [lx, 0, t[3]]), cc = COL.toCyl(w), gh = COL.groundH(cc.theta, cc.z);
        put(deco, n++, lx, gh + 0.5 + c[1], t[3], 0.98, KCOL[t[0]]);
      });
    });
    done(deco, n);
    // 当たり判定: 台の上には乗れる。売り台から奥（店の人のいる所）には入れない。おもちゃのミノ
    const solid = function (x0, x1, z0, z1, b, t) { if (COL.addSolidBox) COL.addSolidBox(0, SHOP.u - x1, SHOP.u - x0, SHOP.z - z1, SHOP.z - z0, b, t); };
    solid(-3.1, 3.1, -2.3, 2.5, gmin - 0.4, yd);
    solid(-2.8, 2.8, -2.1, 1.06, yd, yd + 3.4);
    solid(3.4, 6.4, 1.9, 2.9, gmax - 1, gmax + 2.2); solid(-7.1, -4.1, -0.5, 0.5, gmax - 1, gmax + 2.2);
    // 店の人（売り台の奥に立って、こちらを向く）
    if (COL.Human) {
      keeper = COL.Human.create(scene, 1, false);
      keeper.look(0, { skin: [0.80, 0.60, 0.46], hair: [0.10, 0.07, 0.05], top: [1.0, 0.45, 0.42], bottom: [0.85, 0.78, 0.62], shoe: [0.95, 0.95, 0.92],
        flags: COL.Human.FLAG.SHORTS + COL.Human.FLAG.UNTUCKED, hairVol: 0.006, seed: 0.37, headScale: 1.0, bag: [0, 0, 0], tie: [0, 0, 0], iris: [0.25, 0.16, 0.08] });
      const P = toW(shopSite, [0, yd, -0.55]), X = shopSite.X, Y = shopSite.Y, Z = V.mul(shopSite.Z, 1), m = keeper.m;
      m[0] = X[0]; m[1] = X[1]; m[2] = X[2]; m[4] = Y[0]; m[5] = Y[1]; m[6] = Y[2]; m[8] = Z[0]; m[9] = Z[1]; m[10] = Z[2];
      m[12] = P[0]; m[13] = P[1]; m[14] = P[2]; m[15] = 1;
      keeper.pose(0, 0, 0, 0, 0, 0.03, 0.03, 0.12, 0.12, 0, 0, 0, 0);
      keeper.flush();
    }
    shopSite.counter = toW(shopSite, [0, yd + 1.1, 1.3]);
  }

  // 盤の横の得点の板
  function drawBoardSign(g, w, h) {
    g.fillStyle = 'rgba(8,16,34,0.72)'; roundRect(g, 4, 4, w - 8, h - 8, 30); g.fill();
    g.lineWidth = 6; g.strokeStyle = 'rgba(143,240,255,0.8)'; roundRect(g, 4, 4, w - 8, h - 8, 30); g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const line = function (txt, y, size, col) { g.fillStyle = col || '#eaf8ff'; g.font = 'bold ' + Math.round(size) + 'px sans-serif'; g.fillText(txt, w / 2, y); };
    if (!game) {
      line('レベルを', h * 0.30, h * 0.10);
      line('選んでね', h * 0.44, h * 0.10);
      line('レベル 10 をクリアで', h * 0.64, h * 0.075, '#ffd84a');
      line('1,000,000 Cr', h * 0.76, h * 0.10, '#ffd84a');
      return;
    }
    line('レベル ' + game.level, h * 0.14, h * 0.115, '#8ff0ff');
    line('消した行', h * 0.30, h * 0.065, '#bcd2e6');
    line(Math.min(game.lines, game.target) + ' / ' + game.target, h * 0.42, h * 0.13);
    line('得点', h * 0.58, h * 0.065, '#bcd2e6');
    line(game.score.toLocaleString(), h * 0.69, h * 0.10);
    line(mode === 'won' ? 'クリア！' : mode === 'over' ? 'ゲームオーバー' : '賞金 ' + game.reward.toLocaleString() + ' Cr', h * 0.86, h * 0.075, mode === 'over' ? '#ff8a8a' : '#ffd84a');
  }

  // ================= 音 =================
  function play(k, vol) {
    if (COL.muted || !sounds[k]) return;
    try { const a = new Audio(sounds[k]); a.volume = vol === undefined ? 0.85 : vol; const p = a.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
  }
  // BGM: 1 → 2 → 3 の順に流して、3 曲目が終わったら 1 曲目へ。遊んでいる間だけ鳴らし、止まっている間は止める（続きから）。
  //  テトトリ屋さんの画面からレベルを選んで始めたときは 1 曲目から。「続ける」で次のレベル・もう一度のときは続きから。N（音を消す）にも従う
  const BGM = ['sounds/mino/bgm1.mp3', 'sounds/mino/bgm2.mp3', 'sounds/mino/bgm3.mp3'];
  let bgm = null, bgmIdx = 0, bgmWait = 0;
  function bgmInit() {
    bgm = new Audio();
    bgm.preload = 'auto'; bgm.volume = 0.55;
    bgm.addEventListener('ended', function () { bgmIdx = (bgmIdx + 1) % BGM.length; bgm.src = BGM[bgmIdx]; bgmWait = 0; });
  }
  function bgmRestart() { bgmIdx = 0; bgm.src = BGM[0]; bgmWait = 0; }
  function bgmTick(dt) {
    if (!bgm) return;
    const want = !!game && mode === 'play' && !paused && !COL.aboard;
    bgm.muted = !!COL.muted;
    if (want && bgm.paused) {
      bgmWait -= dt;
      if (bgmWait <= 0) {
        bgmWait = 1.5;                                      // 鳴らせなかったら、少し待ってからもう一度
        if (!bgm.src) bgm.src = BGM[bgmIdx];
        try { const p = bgm.play(); if (p && p.catch) p.catch(function () {}); } catch (e) {}
      }
    } else if (want) bgmWait = 0;                         // 鳴っている（次に止めて、また鳴らすときは すぐ）
    else if (!bgm.paused) { bgm.pause(); bgmWait = 0; }
  }

  // ================= 遊ぶ =================
  const playing = function () { return !!game && mode === 'play' && !COL.aboard && !COL.pilot; };
  // レベルを始める。盤がまだ出きっていなければ、出しきってから始める
  //  opts.fresh: BGM を 1 曲目から（屋台でレベルを選んだとき）、opts.lock: false ならマウスをゲームに戻さない（確認用）
  function startLevel(lv, opts) {
    opts = opts || {};
    if (opts.fresh) bgmRestart();
    closeMenu(opts.lock !== false);
    if (boardK < 1) { showBoard(); pendingLv = lv; return; }
    begin(lv);
  }
  function begin(lv) {
    if (game) burstBoard(); else burstDemo();                // 前のゲームの積み方（初めは飾りの積み方）を砕いてから始める
    game = new Game(lv, (Date.now() ^ (lv * 7919)) >>> 0);
    mode = 'play'; paused = null; overT = 0; farNow = false; resultT = 0;
    fall.fill(0);
    pv.k = 0;
    popup('レベル ' + lv + ' スタート！', '#8ff0ff');
    absorb(game.update(0));
  }
  // やめる: 盤を砂の中へしまう
  function stopGame() {
    lastGame = game; lastMode = mode;
    game = null; mode = 'idle'; paused = null; pendingLv = 0; resultT = 0; fall.fill(0);
    hideBoard();                                             // まわりから見ていたら、沈みきるまでその視点のまま
  }
  // 盤を出す（砂の中からせり上がる。浜を広がる光の輪・地響き・下から噴き上がる光の粒）・しまう（沈む）
  function showBoard() {
    if (boardWant) return;
    boardWant = true; byeAfterSink = false; lastGame = null;
    if (!game) view = 'walk';
    if (COL.sfx) COL.sfx('warp', 0);
    groundFx(1.6, 0);
  }
  function hideBoard() {
    if (!boardWant) return;
    boardWant = false; pendingLv = 0;
    if (COL.sfx) COL.sfx('thud', 0);
    groundFx(1.1, 0.5);
  }
  function groundFx(power, delay) {
    const W = COLS * CELL, gy = 2.4;
    addFx('ring', gy, [0.55, 0.95, 1.0], power, delay, true);
    addFx('ring', gy, [1.0, 0.85, 0.4], power * 0.7, delay + 0.25, true);
    for (let i = 0; i < 220; i++) {
      const x = (Math.random() - 0.5) * (W + 4 * K), z = (Math.random() - 0.5) * CELL * 2.2, s = (8 + Math.random() * 18) * K;
      spark([x, gy, z], [(Math.random() - 0.5) * 3 * K, s, (Math.random() - 0.5) * 3 * K], Math.random() < 0.35 ? [1, 1, 1] : [0.55, 0.95, 1.0], (0.8 + Math.random()) * 0.6 * K, 0.9 + Math.random() * 0.9, delay + Math.random() * 0.9);
    }
  }
  // 続けるとき: 前のゲームの積み方を、下の段から順に砕く（ゲームオーバーの後は灰色のまま）
  function burstBoard() {
    const gray = mode === 'over';
    for (let y = 0; y < H; y++) for (let x = 0; x < COLS; x++) {
      const v = game.board[y * COLS + x];
      if (!v) continue;
      const col = gray ? KCOL[0] : KCOL[v];
      burst(x, y, col, 2, 5, y * 0.015);
      if ((x + y) % 2 === 0) for (let q = 0; q < 3; q++) spark([cellX(x), cellY(y), 0], [(Math.random() - 0.5) * 20 * K, (4 + Math.random() * 10) * K, (Math.random() - 0.2) * 12 * K], col, 0.7 * K, 0.8 + Math.random() * 0.6, y * 0.015);
    }
  }
  // 飾りの積み方（盤を出して、レベルを選んでいる間だけ見える）
  const DEMO = ['1111.33.66', '2.11.3366.', '22.773.44.'];
  function burstDemo() {
    for (let y = 0; y < DEMO.length; y++) for (let x = 0; x < COLS; x++) {
      const ch = DEMO[DEMO.length - 1 - y][x];
      if (ch === '.') continue;
      burst(x, y, KCOL[+ch], 2, 6, 0);
      for (let q = 0; q < 6; q++) spark([cellX(x), cellY(y), 0], [(Math.random() - 0.5) * 20 * K, (4 + Math.random() * 10) * K, (Math.random() - 0.2) * 12 * K], KCOL[+ch], 0.7 * K, 0.8 + Math.random() * 0.6, 0);
    }
  }
  function setView(v) {
    if (v === 'orbit' && player) orbitD = clamp(V.len(V.sub(COL.eyePos(player), boardCenter())), 40, 480);
    view = v;
    popup(v === 'orbit' ? 'まわりから見る（マウスで回る・ホイールで遠く近く）' : '歩いて見る', '#bff6ff', 1.6);
  }
  function boardCenter() { return toW(site, [0, BASE_Y + ROWS * CELL / 2, 0]); }
  // 盤の後ろから見ているか（左右と回る向きを入れかえる）
  function flipped() {
    if (!lastCam) return false;
    const e = lastCam.matrixWorld.elements;
    return e[0] * site.X[0] + e[1] * site.X[1] + e[2] * site.X[2] < 0;
  }
  function act(k) {
    if (!game) return;
    const f = flipped();
    if (mode !== 'play') return;
    if (k === 'Space') {
      if (paused === 'user') paused = null;
      else if (paused === 'far') { if (!farNow) paused = null; }
      else if (!paused) paused = 'user';
      return;
    }
    if (paused) return;
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      const d = (k === 'ArrowLeft' ? -1 : 1) * (f ? -1 : 1);
      game.move(d); das.dir = d; das.t = 0;
    } else if (k === 'ArrowUp') game.hardDrop();
    else if (k === 'KeyZ') game.rotate(f ? 1 : -1);
    else if (k === 'KeyX') game.rotate(f ? -1 : 1);
    else if (k === 'Enter' || k === 'NumpadEnter' || k === 'KeyC') game.holdPiece();
  }
  const MINE = { ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1, Space: 1, Enter: 1, NumpadEnter: 1, KeyZ: 1, KeyX: 1, KeyC: 1, KeyG: 1 };
  function onKey(e) {
    if (!built || (window.COL_BOOT && window.COL_BOOT.titleOn) || (e.target && e.target.tagName === 'INPUT')) return;
    if (COL.tvPanelOpen && COL.tvPanelOpen()) return;
    // Esc で画面を閉じた後: Esc を離したら、マウスをゲームに戻す（その Esc はほかへ回さない）
    if (relockEsc && e.code === 'Escape' && !menuOpen) {
      e.stopPropagation(); e.preventDefault();
      if (e.type === 'keyup') { const ok = performance.now() - relockEsc < 4000; relockEsc = 0; if (ok) setTimeout(relock, 60); }
      return;
    }
    if (menuOpen) {
      e.stopPropagation(); e.preventDefault();
      if (e.type !== 'keydown' || e.repeat) return;
      const m = /^(Digit|Numpad)(\d)$/.exec(e.code), kind = menuKind(), ent = e.code === 'Enter' || e.code === 'NumpadEnter';
      if (kind === 'select') {
        if (m) startLevel(m[2] === '0' ? 10 : +m[2], { fresh: true });
        else if (e.code === 'Escape') closeSelect('esc');
      } else if (kind === 'ingame') {
        if (ent || e.code === 'Escape') { paused = null; closeMenu(ent ? true : 'esc'); }
      } else if (ent) again();
      else if (e.code === 'Escape') quit('esc');
      return;
    }
    if (!game || COL.aboard || COL.pilot || COL.driving || COL.onTrain || !MINE[e.code]) return;
    // 終わった後（続ける・やめるを選ぶまで）は G だけ。ほかのキーは歩くのに使う
    if (mode !== 'play' && e.code !== 'KeyG') return;
    e.stopPropagation(); e.preventDefault();
    if (e.type === 'keyup') {
      held[e.code] = false;
      if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && !held.ArrowLeft && !held.ArrowRight) das.dir = 0;
      return;
    }
    if (e.repeat) return;
    held[e.code] = true;
    if (e.code === 'KeyG') { setView(view === 'orbit' ? 'walk' : 'orbit'); return; }
    act(e.code);
  }
  function onMouse(e) {
    if (!playing() || paused || menuOpen || document.pointerLockElement !== COL.gameCanvas) return;
    if (e.button !== 0 && e.button !== 2) return;
    const f = flipped();
    game.rotate((e.button === 0 ? -1 : 1) * (f ? -1 : 1));
    e.preventDefault();
  }
  function onWheel(e) {
    if (view !== 'orbit' || !game || document.pointerLockElement !== COL.gameCanvas) return;
    orbitD = clamp(orbitD * Math.exp(e.deltaY * 0.0012), 20, 600);
    e.preventDefault();
  }

  // ================= 話しかけたときの画面 =================
  // 画面の種類: 'select' レベルを選ぶ、'ingame' 遊んでいる途中、'result' クリア・ゲームオーバーの後
  function menuKind() { return !game ? 'select' : mode === 'play' ? 'ingame' : 'result'; }
  function openMenu() {
    if (!game) showBoard();                                 // 話しかけると盤が出てくる
    menuOpen = true;
    if (game && mode === 'play' && !paused) paused = 'menu';
    renderMenu();
    menu.style.display = 'block';
    if (document.pointerLockElement) document.exitPointerLock();
  }
  // lock: true ならマウスをゲームに戻す。'esc' なら Esc を離してから戻す
  //  （Chrome は Esc を押したときも離したときも「マウスを離す」操作として扱う。押している間に戻すと、離したときにまた離されて、
  //   一時停止の画面（上書き保存・タイトルにもどる）が出てしまう）
  function closeMenu(lock) {
    if (!menuOpen) return;
    menuOpen = false; menu.style.display = 'none';
    if (paused === 'menu') paused = null;
    if (lock === 'esc') relockEsc = performance.now();
    else if (lock) relock();
  }
  function relock() {
    if (!COL.gameCanvas || document.pointerLockElement === COL.gameCanvas) return;
    try { const r = COL.gameCanvas.requestPointerLock(); if (r && r.catch) r.catch(function () {}); } catch (e) {}
  }
  COL.minoMenuOpen = function () { return menuOpen; };
  COL.minoState = function () {   // 確認用
    return { game: game, mode: mode, paused: paused, view: view, orbitD: orbitD, setOrbit: function (d) { orbitD = d; }, resume: function () { paused = null; },
             board: boardK, boardWant: boardWant, menu: menuOpen && menuKind(), orbiting: orbiting(), relockEsc: relockEsc,
             bgm: bgm && { idx: bgmIdx, src: bgm.src.split('/').pop(), paused: bgm.paused, t: bgm.currentTime, dur: bgm.duration, muted: bgm.muted }, bgmEl: bgm };
  };
  // レベルを選ばずに閉じた: 盤をしまう（出きるのを待って始めるレベルがあるときは、しまわない）
  function closeSelect(how) { closeMenu(how || true); if (!game && !pendingLv) hideBoard(); }
  // 結果の画面: 続ける（クリアなら次のレベル、ゲームオーバーなら同じレベルをもう一度）・やめる
  function again() { if (!game) return; const lv = mode === 'won' ? Math.min(10, game.level + 1) : game.level; startLevel(lv); }
  // やめる: 盤を沈める。沈むところがよく見えるよう、出ている大きな文字も消す
  function quit(how) { stopGame(); closeMenu(how || true); byeAfterSink = true; popT = 0; pop.classList.remove('on'); }
  function renderMenu() {
    const clr = COL.save.minoClear | 0, kind = menuKind(), inGame = kind === 'ingame';
    let h = '<div class="mt">テトトリ屋</div>';
    if (kind === 'result') {
      const won = mode === 'won', lv = game.level, nx = won ? Math.min(10, lv + 1) : lv;
      h = '<div class="mt">' + (won ? 'レベル ' + lv + ' クリア！' : 'ゲームオーバー') + '</div>';
      h += '<div class="say">' + (won ? (lv < 10 ? '「やったね！　賞金 ' + COL.fmtCr(COL.ECON.MINO[lv - 1].reward) + ' を渡したよ。次のレベルもやる？」' : '「全レベル制覇！　すごすぎる！　もう一度やる？」') : '「おしかったね！　もう一度やる？」') + '</div>';
      h += '<div class="opts"><button data-a="again"><span class="key">Enter</span>' + (won && lv < 10 ? '続ける（次のレベル Lv ' + nx + '）' : '続ける（もう一度 Lv ' + nx + '）') + '</button>' +
           '<button data-a="quit2"><span class="key">Esc</span>やめる</button></div>';
      menu.innerHTML = h;
      menu.querySelectorAll('button').forEach(function (b) {
        b.addEventListener('click', function () { if (b.getAttribute('data-a') === 'again') again(); else quit(); });
      });
      return;
    }
    if (inGame) {
      h += '<div class="say">「おっ、がんばってるね！　続ける？」</div>';
      h += '<div class="opts"><button data-a="cont"><span class="key">Enter</span>続ける</button><button data-a="quit">このゲームをやめる（賞金なし）</button></div>';
    } else {
      h += '<div class="say">「いらっしゃい！　空から降ってくる巨大なミノを積んで、横一列をそろえて消すゲームだよ。<br>' +
           '決まった数の行を消したらクリア、賞金をあげるよ。レベル 10 をクリアしたら <b>1,000,000 Cr</b> だ！」</div><div class="lv">';
      COL.ECON.MINO.forEach(function (L, i) {
        h += '<button data-lv="' + (i + 1) + '"><span class="key">' + ((i + 1) % 10) + '</span><b>Lv ' + (i + 1) + '</b><span class="ln">' + L.lines + ' 行消す</span><span class="rw">' + COL.fmtCr(L.reward) + '</span>' + ((clr >> i) & 1 ? '<i>★</i>' : '') + '</button>';
      });
      h += '</div>';
    }
    h += '<div class="note">← → 移動 ／ ↓ 速く落とす ／ ↑ 一気に落とす ／ 左クリック・Z 左回り ／ 右クリック・X 右回り ／ Enter・C ホールド ／ Space 一時停止<br>' +
         'G: 見る位置（歩いて見る ⇔ まわりから見る。ホイールで遠く・近く）／ 盤から ' + PLAY_R + 'm までなら離れても遊べます</div>';
    h += '<button data-a="close" class="close">閉じる（Esc）</button>';
    menu.innerHTML = h;
    menu.querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () {
        const lv = b.getAttribute('data-lv'), a = b.getAttribute('data-a');
        if (lv) startLevel(+lv, { fresh: true });
        else if (a === 'cont') { paused = null; closeMenu(true); }
        else if (a === 'quit') quit();
        else if (inGame) { paused = null; closeMenu(true); }
        else closeSelect();
      });
    });
  }

  // ================= 起きたことへの反応（音・光・かけら・揺れ） =================
  function popup(txt, col, sec, cls) {
    pop.textContent = txt; pop.style.color = col || '#fff';
    pop.className = cls || ''; void pop.offsetWidth; pop.classList.add('on');
    popT = sec || 1.3;
  }
  function burst(x, y, col, n, power, delay) {
    for (let i = 0; i < n && shards.length < 600; i++) {
      const a = Math.random() * Math.PI * 2, s = power * K * (0.4 + Math.random());
      shards.push({ x: cellX(x) + (Math.random() - 0.5) * CELL, y: cellY(y) + (Math.random() - 0.5) * CELL, z: (Math.random() - 0.5) * CELL,
        vx: Math.cos(a) * s, vy: (2 + Math.random() * power * 1.2) * K, vz: Math.sin(a) * s * 0.6 + power * 0.5 * K,
        rx: Math.random() * 6, ry: Math.random() * 6, wx: (Math.random() - 0.5) * 9, wy: (Math.random() - 0.5) * 9,
        s: CELL * (0.18 + Math.random() * 0.22), col: col, t: -(delay || 0), life: 1.3 + Math.random() * 0.6 });
    }
  }
  function absorb(evs) {
    evs.forEach(function (e) {
      if (e.type === 'spawn') { pv.k = e.k; pv.x = game.cur.x; pv.y = game.cur.y + 9; pv.fast = false; }
      else if (e.type === 'hard') {
        e.cells.forEach(function (c) { fall[c[1] * COLS + c[0]] = e.rows; burst(c[0], c[1] - 0.45, [0.95, 0.90, 0.80], 2, 2.5, 0.08); });
        shake = Math.max(shake, 0.35 + e.rows * 0.025);
        if (COL.sfx) COL.sfx('thud', 0);
      }
      else if (e.type === 'lock') play('oku', 0.9);
      else if (e.type === 'clear') clearFx(e.rows, e.n); else if (e.type === 'collapse') {
        play('otiru', 0.8);
        // 抜けた段の数だけ、上の段はまだ上にいる（そこから落ちてくる）
        const rows = e.rows;
        for (let y = 0, i = 0; y < H; y++) {
          if (rows.indexOf(y) >= 0) continue;
          const d = y - i;
          for (let x = 0; x < COLS; x++) fall[i * COLS + x] = d;
          i++;
        }
      } else if (e.type === 'speed') {
        play(e.step === 1 ? 'speed1' : (game.level >= 8 ? 'speed3' : 'speed2'));
        setTimeout(function () { popup(e.step === 1 ? '少し速くなるよ' : (game && game.level >= 8 ? '最高速だぁ！' : 'どんどん速くなるよー'), '#8ff0ff', 1.6); }, 1300);
      } else if (e.type === 'win') win();
      else if (e.type === 'over') { mode = 'over'; overT = 0; resultT = 1.8; popup('ゲームオーバー', '#ff8a8a', 2.5); if (COL.sfx) COL.sfx('boom', 0); }
    });
  }
  function win() {
    mode = 'won'; resultT = 3.2;
    const lv = game.level, L = COL.ECON.MINO[lv - 1], sv = COL.save;
    sv.money += L.reward;
    sv.minoClear = (sv.minoClear | 0) | (1 << (lv - 1));
    sv.minoHi = Math.max(sv.minoHi || 0, game.score);
    if (COL.storeSave) COL.storeSave();
    if (COL.sfx) { COL.sfx('fanfare', 0); setTimeout(function () { COL.sfx('coin', 0); }, 700); }
    setTimeout(function () { popup('レベル ' + lv + ' クリア！', '#ffd84a', 2.8); }, 500);
    if (COL.toast) COL.toast('テトトリ屋さん　レベル ' + lv + ' クリア！\n賞金 ' + COL.fmtCr(L.reward) + ' を受け取りました' + (lv < 10 ? '' : '\n全レベル制覇！'), 6);
    for (let k = 0; k < 90; k++) burst(Math.random() * COLS, ROWS * (0.4 + Math.random() * 0.7), KCOL[1 + (k % 7)], 1, 9, Math.random() * 0.8);
    for (let q = 0; q < 10; q++) firework([(Math.random() * 2 - 1) * COLS * CELL * 0.9, cellY(ROWS * (0.5 + Math.random() * 0.7)), (Math.random() - 0.3) * CELL * 3], KCOL[1 + (q % 7)], 110, 11.5 * K, 0.3 + q * 0.22);
    screenFlash(0.35);
  }
  // そろった段が消えるとき: 声と音、大きな文字、揺れ、段の光の帯、衝撃波の輪、火花、大きなかけら（3 段以上は画面も光る。4 段は花火）
  function clearFx(rows, n) {
    play('kieta');
    play(['', 'single', 'double', 'triple', 'four'][n]);       // 消した行数の声（1〜4 行）
    if (COL.sfx) { COL.sfx('blast', 0); if (n >= 3) setTimeout(function () { COL.sfx('boom', 0); }, 150); if (n === 4) COL.sfx('fanfare', 0); }
    popup(n === 4 ? '4 ライン！！' : ['', 'SINGLE!', 'DOUBLE!', 'TRIPLE!'][n], ['#fff', '#ffffff', '#7ff6ff', '#ff8af0', '#ffd84a'][n], n === 4 ? 2.2 : 1.4, n === 4 ? 'big' : '');
    shake = Math.max(shake, 0.3 + n * 0.3);
    if (n >= 3) screenFlash(n === 4 ? 0.42 : 0.25);
    const yc = cellY((rows[0] + rows[rows.length - 1]) / 2);
    rows.forEach(function (y) {
      addFx('bar', cellY(y), [0.6, 0.95, 1.0], 1.7, 0);
      for (let x = 0; x < COLS; x++) {
        const c = KCOL[game.board[y * COLS + x]] || KCOL[0], hot = [Math.min(1, c[0] * 1.25 + 0.25), Math.min(1, c[1] * 1.25 + 0.25), Math.min(1, c[2] * 1.25 + 0.25)];
        burst(x, y, c, n >= 3 ? 5 : 4, 7 + n * 3, 0.16);
        for (let q = 0; q < 12 + n * 3; q++) {
          const a = Math.random() * Math.PI * 2, s = (7 + Math.random() * (8 + 2 * n)) * K;
          spark([cellX(x) + (Math.random() - 0.5) * CELL, cellY(y) + (Math.random() - 0.5) * CELL, (Math.random() - 0.5) * CELL],
                [Math.cos(a) * s, Math.sin(a) * s * 0.8 + 1.5 * K, (Math.random() - 0.2) * s * 0.9], hot, (1.1 + Math.random() * 1.3) * 0.47 * K, 0.7 + Math.random() * 0.8, 0.12 + Math.random() * 0.06);
        }
      }
    });
    addFx('ring', yc, n === 4 ? [1.0, 0.85, 0.35] : [0.55, 0.95, 1.0], 1.2 + 0.3 * n, 0.12);
    if (n >= 2) addFx('ring', yc, [1.0, 0.55, 0.9], 0.9, 0.24);
    if (n >= 3) addFx('ring', yc, [0.6, 0.95, 1.0], 1.0, 0.14, true);
    if (n === 4) for (let q = 0; q < 6; q++) firework([(Math.random() * 2 - 1) * COLS * CELL * 0.8, cellY(ROWS * (0.45 + Math.random() * 0.6)), (Math.random() - 0.3) * CELL * 3], KCOL[1 + (q % 7)], 100, 11 * K, 0.25 + q * 0.16);
  }

  // ================= 派手な演出の道具: 火花（光る点）・衝撃波の輪・段の光の帯・画面の白い光 =================
  const SPARK_N = 1600, sparks = [], fxs = [];
  let spk = null, ringGeo = null, barGeo = null, flashEl = null;
  const SPK_VS = `
    #include <common>
    #include <logdepthbuf_pars_vertex>
    attribute vec3 sCol;
    attribute vec2 sSA;                       // x: 大きさ [m], y: 明るさ（0 なら描かない）
    uniform float uH;
    varying vec3 vC;
    varying float vA;
    void main() {
      vC = sCol; vA = sSA.y;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      gl_PointSize = sSA.y > 0.0 ? clamp(sSA.x * projectionMatrix[1][1] * uH / max(-mv.z, 0.5), 1.0, 160.0) : 0.0;
      #include <logdepthbuf_vertex>
    }`;
  const SPK_FS = `
    #include <common>
    #include <logdepthbuf_pars_fragment>
    varying vec3 vC;
    varying float vA;
    void main() {
      #include <logdepthbuf_fragment>
      vec2 q = gl_PointCoord * 2.0 - 1.0;
      float d = dot(q, q);
      if (d > 1.0) discard;
      float a = (1.0 - d) * (1.0 - d);
      gl_FragColor = vec4((vC * a + vec3(1.0) * pow(a, 6.0)) * vA, 1.0);       // まわりは色、芯は白く
    }`;
  const GVS = `
    #include <common>
    #include <logdepthbuf_pars_vertex>
    varying vec2 vP;
    void main() {
      vP = position.xy;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      #include <logdepthbuf_vertex>
    }`;
  const RING_FS = `
    #include <common>
    #include <logdepthbuf_pars_fragment>
    uniform vec3 uCol;
    uniform float uA;
    varying vec2 vP;
    void main() {
      #include <logdepthbuf_fragment>
      float r = length(vP);
      float e = exp(-pow((r - 0.93) * 22.0, 2.0)) + 0.45 * exp(-pow((r - 0.82) * 7.0, 2.0));
      gl_FragColor = vec4(uCol * e * uA, 1.0);
    }`;
  const BAR_FS = `
    #include <common>
    #include <logdepthbuf_pars_fragment>
    uniform vec3 uCol;
    uniform float uA;
    varying vec2 vP;
    void main() {
      #include <logdepthbuf_fragment>
      float a = exp(-pow(vP.y * 4.5, 2.0)) * (1.0 - smoothstep(0.42, 0.5, abs(vP.x)));
      gl_FragColor = vec4((uCol * a + vec3(1.0) * pow(a, 4.0)) * uA, 1.0);
    }`;
  function buildFx() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARK_N * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('sCol', new THREE.BufferAttribute(new Float32Array(SPARK_N * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('sSA', new THREE.BufferAttribute(new Float32Array(SPARK_N * 2), 2).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({ uniforms: { uH: { value: 400 } }, vertexShader: SPK_VS, fragmentShader: SPK_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    spk = new THREE.Points(g, mat);
    spk.frustumCulled = false; spk.renderOrder = 9;
    const sz = new THREE.Vector2();
    spk.onBeforeRender = function (r) { r.getDrawingBufferSize(sz); mat.uniforms.uH.value = sz.y * 0.5; };
    grp.add(spk);
    ringGeo = new THREE.RingGeometry(0.7, 1.0, 96, 1);
    barGeo = new THREE.PlaneGeometry(1, 1);
    flashEl = document.createElement('div'); flashEl.id = 'minoFlash'; document.body.appendChild(flashEl);
  }
  // 火花 1 つ: 位置 p（盤の座標）、速さ v [m/s]、色、大きさ [m]、消えるまでの秒、遅れ [秒]
  function spark(p, v, col, size, life, delay) {
    if (sparks.length >= SPARK_N) return;
    sparks.push({ x: p[0], y: p[1], z: p[2], vx: v[0], vy: v[1], vz: v[2], c: col, s: size, t: -(delay || 0), life: life });
  }
  // 花火: 点 p から、まわりへ丸く光の粒を飛ばす（ときどき白）
  function firework(p, col, n, speed, delay) {
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u), s = speed * (0.75 + Math.random() * 0.35);
      spark(p, [r * Math.cos(a) * s, u * s, r * Math.sin(a) * s], Math.random() < 0.25 ? [1, 1, 1] : col, (1.0 + Math.random() * 0.9) * K, 1.4 + Math.random() * 1.0, delay);
    }
  }
  // 衝撃波の輪（盤の面に立てて。horiz なら浜の上を平らに広がる）、段の光の帯（盤の前に横長に）
  function addFx(kind, y, col, strength, delay, horiz) {
    const mat = new THREE.ShaderMaterial({ uniforms: { uCol: { value: new THREE.Color(col[0], col[1], col[2]) }, uA: { value: 0 } },
      vertexShader: GVS, fragmentShader: kind === 'ring' ? RING_FS : BAR_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const m = new THREE.Mesh(kind === 'ring' ? ringGeo : barGeo, mat);
    m.position.set(0, y, kind === 'bar' ? CELL * 0.5 + 0.3 * K : 0);
    if (horiz) m.rotation.x = -Math.PI / 2;
    m.renderOrder = 8; m.frustumCulled = false; m.visible = false;
    grp.add(m);
    fxs.push({ m: m, kind: kind, t: -(delay || 0), life: kind === 'ring' ? (horiz ? 1.1 : 0.85) : 0.55, a: strength, horiz: !!horiz });
  }
  function screenFlash(v) {
    flashEl.style.transition = 'none'; flashEl.style.opacity = String(v);
    void flashEl.offsetWidth;
    flashEl.style.transition = 'opacity 0.5s ease-out'; flashEl.style.opacity = '0';
  }
  function stepFx(dt) {
    // 火花: 速さは空気でだんだん落ち、重さで下へ
    const ga = spk.geometry.attributes, P = ga.position.array, C = ga.sCol.array, SA = ga.sSA.array, gk = 7 * K, dr = Math.exp(-1.4 * dt);
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.t += dt;
      if (s.t > s.life) { sparks[i] = sparks[sparks.length - 1]; sparks.pop(); continue; }
      if (s.t < 0) continue;
      s.vx *= dr; s.vy = s.vy * dr - gk * dt; s.vz *= dr;
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
    }
    let n = 0;
    for (let i = 0; i < sparks.length; i++) {
      const s = sparks[i];
      if (s.t < 0) continue;
      const k = 1 - s.t / s.life, tw = 0.75 + 0.25 * Math.sin(s.t * 40 + i);
      P[n * 3] = s.x; P[n * 3 + 1] = s.y; P[n * 3 + 2] = s.z;
      C[n * 3] = s.c[0]; C[n * 3 + 1] = s.c[1]; C[n * 3 + 2] = s.c[2];
      SA[n * 2] = s.s * (0.5 + 0.5 * k); SA[n * 2 + 1] = k * k * tw * 1.6;
      n++;
    }
    ga.position.needsUpdate = ga.sCol.needsUpdate = ga.sSA.needsUpdate = true;
    spk.geometry.setDrawRange(0, n);
    // 輪と光の帯
    const W = COLS * CELL;
    for (let i = fxs.length - 1; i >= 0; i--) {
      const f = fxs[i];
      f.t += dt;
      if (f.t > f.life) { grp.remove(f.m); f.m.material.dispose(); fxs.splice(i, 1); continue; }
      if (f.t < 0) continue;
      const p = f.t / f.life;
      f.m.visible = true;
      if (f.kind === 'ring') {
        const r = W * (f.horiz ? 0.4 + 2.6 * (1 - Math.pow(1 - p, 3)) : 0.25 + 1.2 * (1 - Math.pow(1 - p, 3)));
        f.m.scale.set(r, r, 1);
        f.m.material.uniforms.uA.value = f.a * Math.pow(1 - p, 1.4);
      } else {
        f.m.scale.set(W + 2.4 * K, CELL * (1 + 5 * p * p), 1);
        f.m.material.uniforms.uA.value = f.a * (p < 0.12 ? p / 0.12 : Math.pow(1 - (p - 0.12) / 0.88, 2));
      }
    }
  }

  // ================= 毎フレーム =================
  // 屋台の前の案内と E（話しかける）。ゲームを進めて、盤を描き直す
  COL.updateMino = function (dt, p, use) {
    const none = { text: '', used: false };
    if (!built) return none;
    player = p;
    const eye = COL.eyePos(p), nearShop = V.len(V.sub(eye, shopSite.counter)) < 4.2;
    let text = '';
    if (nearShop) {
      text = game ? 'E: テトトリ屋さん（続ける・やめる）' : 'E: テトトリ屋さんに話しかける（空のミノ落とし。レベル 10 クリアで 1,000,000 Cr）';
      if (use) { openMenu(); return { text: '', used: true }; }
    }
    // 盤を出す・しまう（出すときは 1.6 秒かけて砂の中からせり上がり、しまうときは 1.2 秒で沈む。動いている間は地面が揺れる）
    const kt = boardWant ? 1 : 0;
    if (boardK !== kt) {
      boardK = boardWant ? Math.min(1, boardK + dt / 1.6) : Math.max(0, boardK - dt / 1.2);
      const e = boardWant ? 1 - Math.pow(1 - boardK, 3) : boardK * boardK * (3 - 2 * boardK);
      boardG.position.y = -(1 - e) * SINK;
      boardG.visible = boardK > 0.002;
      if (boardK > 0 && boardK < 1) shake = Math.max(shake, 0.28);
      if (boardK >= 1 && pendingLv) { const lv = pendingLv; pendingLv = 0; begin(lv); }
      if (boardK <= 0 && !game) {                             // 沈みきったら、歩いて見る視点へ
        view = 'walk'; lastGame = null;
        if (byeAfterSink) { byeAfterSink = false; popup('またね！', '#bcd2e6', 1.6); }
      }
    }
    // 終わった後、少し見せてから「続ける・やめる」の画面を出す（盤から遠い間や、マウスを離している間は、戻るまで待つ）
    if (resultT > 0) {
      resultT -= dt;
      if (resultT <= 0) {
        resultT = 0;
        if (game && mode !== 'play' && !menuOpen) {
          const near = view === 'orbit' || V.len(V.sub(eye, boardCenter())) <= PLAY_R;
          if (near && document.pointerLockElement === COL.gameCanvas) openMenu(); else resultT = 0.5;
        }
      }
    }
    if (game && mode !== 'play' && game.clearing) absorb(game.update(dt));
    // 一時停止: マウスを離した（Esc・地図など）、盤から遠すぎる
    if (game && mode === 'play') {
      const dist = V.len(V.sub(eye, boardCenter()));
      farNow = view === 'walk' && dist > PLAY_R;
      if (farNow && !paused) { paused = 'far'; popup('盤から遠すぎるので一時停止（近づいて Space で続ける）', '#ffd84a', 2.5); }
      const locked = document.pointerLockElement === COL.gameCanvas;
      if (!locked && !paused && !menuOpen) paused = 'unlock';
      if (locked && paused === 'unlock') paused = null;
      if (!paused) {
        game.soft = !!held.ArrowDown;
        if (das.dir && (held.ArrowLeft || held.ArrowRight)) {
          das.t += dt;
          while (das.t > 0.17) { das.t -= 0.05; if (!game.move(das.dir)) { das.t = 0.17; break; } }
        }
        absorb(game.update(dt));
      }
    }
    animate(dt);
    bgmTick(dt);
    // 画面の右上の欄
    hudT -= dt;
    if (hudT <= 0) { hudT = 0.1; drawHud(); }
    if (popT > 0) { popT -= dt; if (popT <= 0) pop.classList.remove('on'); }
    return { text: text, used: false };
  };
  // まわりから見るときは、足を止めて、マウスで向きだけ変える（app.js）
  COL.minoFreeze = function () { return orbiting() && !COL.aboard; };
  // まわりから見ている: ゲーム中と、やめた後に盤が沈みきるまで
  function orbiting() { return view === 'orbit' && (!!game || (!boardWant && boardK > 0)); }
  // カメラ（app.js がプレイヤーの目にカメラを置いた後）: まわりから見るときは盤のまわりへ。揺れ
  COL.minoCamera = function (camera, dt) {
    lastCam = camera;
    if (!built || COL.aboard) return;
    if (orbiting() && player) {
      // 目当て: 盤の真ん中。寄るほど、落ちているミノの方へ。盤が沈んでいく間は、地面の近くまで盤を追う
      let tgt = boardCenter();
      if (!game) tgt = toW(site, [0, Math.max(6, BASE_Y + ROWS * CELL / 2 + boardG.position.y), 0]);
      else if (game.cur) {
        const k = clamp((120 - orbitD) / 95, 0, 1) * 0.75, pc = toW(site, [cellX(pv.x + 1), cellY(pv.y - 1), 0]);
        tgt = V.lerp(tgt, pc, k);
      }
      let cp = V.sub(tgt, V.mul(COL.lookDir(player), orbitD));
      const cc = COL.toCyl(cp), w = COL.waterAt(cc.theta, cc.z), floor = Math.max(COL.groundH(cc.theta, cc.z), w ? w.level : -1e9) + 1.5;
      if (cc.h < floor) cp = COL.toWorld(cc.theta, cc.z, floor);
      camera.position.set(cp[0], cp[1], cp[2]);
      const up = V.norm([-cp[0], -cp[1], 0]);
      camera.up.set(up[0], up[1], up[2]);
      camera.lookAt(tgt[0], tgt[1], tgt[2]);
      if (Math.abs(camera.near - 0.5) > 0.01) { camera.near = 0.5; camera.updateProjectionMatrix(); }
    }
    if (shake > 0.002) {
      const d = V.len(V.sub([camera.position.x, camera.position.y, camera.position.z], boardCenter())), k = shake * 0.6 * K / (1 + d / (35 * K));
      camera.position.x += (Math.random() * 2 - 1) * k; camera.position.y += (Math.random() * 2 - 1) * k; camera.position.z += (Math.random() * 2 - 1) * k;
      shake *= Math.exp(-dt * 7);
    }
  };

  // ミノの升を並べ直す（落ちているミノはなめらかに動かす。消える段は光って崩れる。段が詰まるときは上から落ちてくる）
  function animate(dt) {
    let n = 0;
    const b = game ? game.board : null;
    for (let i = 0; i < fall.length; i++) if (fall[i] > 0) fall[i] = Math.max(0, fall[i] - dt * (5 + fall[i] * 9));
    if (game) {
      const clr = game.clearing, ct = clr ? clr.t : 0;
      if (mode === 'over') overT += dt;
      const grayFrom = mode === 'over' ? ROWS - overT * 26 : 1e9;
      for (let y = 0; y < ROWS + 2; y++) for (let x = 0; x < COLS; x++) {
        const k = b[y * COLS + x];
        if (!k) continue;
        let f0 = 0, f1 = 0, s = CELL * 0.965;
        if (clr && clr.rows.indexOf(y) >= 0) {
          const A = 0.18;                                       // 白く光っている長さ
          f0 = ct < A ? 1 : Math.max(0, 1 - (ct - A) / 0.22);
          f1 = ct < A ? 0 : Math.min(1, (ct - A) / 0.32);
          s *= ct < A ? 1 + 0.22 * Math.sin(ct / A * Math.PI) : 1 + 0.35 * f1;
        }
        put(bmesh, n++, cellX(x), cellY(y + fall[y * COLS + x]), 0, s, y >= grayFrom ? KCOL[0] : KCOL[k], f0, f1);
      }
      const c = game.cur;
      if (c) {
        pv.x += (c.x - pv.x) * Math.min(1, dt * 30);
        pv.y += (c.y - pv.y) * Math.min(1, dt * (pv.fast ? 45 : 20));
        ROT[c.k][c.r].forEach(function (q) { put(bmesh, n++, cellX(pv.x + q[0]), cellY(pv.y - q[1]), 0, CELL * 0.965, KCOL[c.k], 0, 0); });
        // 落ちる所の影
        const gy = game.dropY();
        let gn = 0;
        if (gy < c.y) ROT[c.k][c.r].forEach(function (q) { put(gmesh, gn++, cellX(c.x + q[0]), cellY(gy - q[1]), 0, CELL * 0.97, KCOL[c.k]); });
        done(gmesh, gn);
      } else done(gmesh, 0);
      // つぎ（2つ）とホールド
      const small = function (k, cx, cy, dim) {
        if (!k) return;
        const cs = ROT[k][0], nb = BOX[k], s = CELL * 0.55;
        cs.forEach(function (q) { put(bmesh, n++, cx + (q[0] - (nb - 1) / 2) * s, cy - (q[1] - (k === 1 ? 1 : 0.5)) * s, 0, s * 0.96, dim ? [KCOL[k][0] * 0.45, KCOL[k][1] * 0.45, KCOL[k][2] * 0.45] : KCOL[k]); });
      };
      const side = COLS * CELL / 2 + 5.6 * K, top = BASE_Y + ROWS * CELL;
      small(game.queue[0], side, top - 5.0 * K); small(game.queue[1], side, top - 10.5 * K);
      small(game.hold, -side, top - 5.0 * K, !game.canHold);
    } else if (!boardWant && lastGame) {
      done(gmesh, 0);
      // やめた後、沈みきるまで: 最後の積み方のまま（ゲームオーバーなら灰色）
      const lb = lastGame.board, gray = lastMode === 'over';
      for (let y = 0; y < ROWS + 2; y++) for (let x = 0; x < COLS; x++) {
        const k = lb[y * COLS + x];
        if (k) put(bmesh, n++, cellX(x), cellY(y), 0, CELL * 0.965, gray ? KCOL[0] : KCOL[k]);
      }
    } else {
      done(gmesh, 0);
      // 遊んでいない間（盤を出してレベルを選んでいるとき）: 下の方に飾りの積み方
      for (let y = 0; y < DEMO.length; y++) for (let x = 0; x < COLS; x++) {
        const ch = DEMO[DEMO.length - 1 - y][x];
        if (ch !== '.') put(bmesh, n++, cellX(x), cellY(y), 0, CELL * 0.965, KCOL[+ch]);
      }
    }
    done(bmesh, n);
    // 砕けたかけら
    let m = 0;
    for (let i = shards.length - 1; i >= 0; i--) {
      const s = shards[i];
      s.t += dt;
      if (s.t < 0) continue;
      if (s.t > s.life) { shards[i] = shards[shards.length - 1]; shards.pop(); continue; }
      s.vy -= 14 * K * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; s.rx += s.wx * dt; s.ry += s.wy * dt;
    }
    shards.forEach(function (s) {
      if (s.t < 0 || m >= smesh.count) return;
      const k = 1 - s.t / s.life;
      put(smesh, m++, s.x, s.y, s.z, s.s * (0.4 + 0.6 * k), s.col, 0.35 * k, 0, [s.rx, s.ry, 0]);
    });
    done(smesh, m);
    stepFx(dt);
    // 盤の横の得点の板
    const key = game ? [game.level, game.lines, game.score, mode].join(',') : (!boardWant && lastGame) ? signKey : 'idle';   // 沈む間は書きかえない
    if (key !== signKey) { signKey = key; redraw(boardTex); }
  }

  function drawHud() {
    const show = !!game && !COL.aboard;
    hud.style.display = show ? 'block' : 'none';
    if (!show) return;
    const L = COL.ECON.MINO[game.level - 1], sp = ['ふつう', '少し速い', 'とても速い'][game.speedStep];
    let st = '';
    if (mode === 'won') st = game.level < 10 ? 'クリア！' : '全レベル制覇！　おめでとう！';
    else if (mode === 'over') st = 'ゲームオーバー';
    else if (paused === 'far') st = farNow ? '盤から遠すぎるので一時停止中（' + PLAY_R + 'm より近くへ）' : '一時停止中　Space で続ける';
    else if (paused === 'user') st = '一時停止中　Space で続ける';
    else if (paused === 'unlock') st = '一時停止中（画面をクリックすると続きから）';
    else if (paused === 'menu') st = 'テトトリ屋さんと話し中';
    hud.textContent =
      'テトトリ屋　空のミノ落とし　Lv ' + game.level + '\n' +
      '消した行　' + Math.min(game.lines, game.target) + ' / ' + game.target + '　' + '■'.repeat(Math.min(10, Math.round(10 * game.lines / game.target))) + '□'.repeat(10 - Math.min(10, Math.round(10 * game.lines / game.target))) + '\n' +
      '得点　　　' + game.score.toLocaleString() + '　速さ ' + sp + '\n' +
      '賞金　　　' + COL.fmtCr(L.reward) + '\n' +
      (st ? '▶ ' + st + '\n' : '') +
      '← → 移動 ／ ↓ 速く ／ ↑ 一気に ／ Enter・C ホールド\n' +
      '左クリック・Z 左回り ／ 右クリック・X 右回り ／ Space 一時停止\n' +
      'G 見る位置: ' + (view === 'orbit' ? 'まわりから（ホイールで遠く・近く）' : '歩いて見る');
  }
})();
