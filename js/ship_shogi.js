// 母船アクアリス号 1階・和モダン将棋サロン ＋ 3D将棋盤・本榧駒・人間の手＆ヒューマノイドの手によるリアルタイム対局システム
//  - 1階アトリウム右（x = 24.5, y = FL1, z = 69.0）に畳敷きの和モダン将棋サロン・本榧将棋盤・両駒台・40枚の3D五角形駒を常設
//  - 将棋師範ヒューマノイド「棋導（キドウ）」に E で話しかけるとレベル1〜5を選んで3D対局を開始
//  - 対局中は盤面を見下ろす視点へ切り替わり、人間の手（手前）とヒューマノイドの手（奥）が実際に駒をつまんで持ち上げ、成りの裏返し・持ち駒打ち・パチッという駒音まで再現する
(function () {
  'use strict';
  const COL = window.COL, SH = COL.SHOGI;
  const SG = COL.SHIP_SHOGI = {};

  // ---- 座標定数（アクアリス号 1階・和モダン将棋サロン） ----
  const CX = 24.5, CZ = 69.0;
  const BW = 0.72, BD = 0.78, BH = 0.15;
  const DX = 0.072, DZ = 0.078;             // 9×9 の1マス間隔
  const BOARD_OFF_Y = 0.84;                 // 床(FL1)から盤面上面までの高さ
  let FL1 = 2.0, BY = 2.84;

  // 駒台の中心（先手＝プレイヤー右 -x 手前、後手＝ロボット右 +x 奥）
  const KOMA_SENTE = { x: CX - 0.52, z: CZ - 0.20 };
  const KOMA_GOTE  = { x: CX + 0.52, z: CZ + 0.20 };

  SG.CENTER = { x: CX, z: CZ };

  // 盤面 (row 0..8, col 0..8) → 船内ローカル座標
  //  プレイヤーは z < CZ から +z（ロボット側）を向くため、-x が右（1筋）、+x が左（9筋）
  function squarePos(idx) {
    const r = (idx / 9) | 0, c = idx % 9;
    return [CX + (4 - c) * DX, BY, CZ + (4 - r) * DZ];
  }
  function handSlotPos(side, baseType) {
    const order = SH.HAND_ORDER.indexOf(baseType);
    const k = order >= 0 ? order : 0;
    const col = k % 4, row = (k / 4) | 0;
    if (side === SH.SENTE) {
      return [KOMA_SENTE.x + (1.5 - col) * 0.068, BY - 0.02, KOMA_SENTE.z + (0.5 - row) * 0.085];
    }
    return [KOMA_GOTE.x + (col - 1.5) * 0.068, BY - 0.02, KOMA_GOTE.z + (row - 0.5) * 0.085];
  }

  // ---- カスタムシェーダー（シーンに Three.js Light が無い環境でも木目・肌・金属が美しく立体的に光る） ----
  const LIT_VS = `
    varying vec3 vN, vV;
    varying vec2 vUv;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal);
      vV = normalize(-mv.xyz);
      vUv = uv;
      gl_Position = projectionMatrix * mv;
    }`;
  const TEX_FS = `
    uniform sampler2D uMap;
    uniform vec3 uTint;
    uniform float uLampK, uGloss;
    varying vec3 vN, vV;
    varying vec2 vUv;
    void main() {
      vec3 N = normalize(vN), V = normalize(vV);
      vec3 L1 = normalize(vec3(0.32, 0.90, -0.28));
      vec3 L2 = normalize(vec3(-0.55, 0.50, 0.45));
      float d = max(dot(N, L1), 0.0) * 0.65 + max(dot(N, L2), 0.0) * 0.25 + 0.34;
      vec3 H = normalize(L1 + V);
      float sp = pow(max(dot(N, H), 0.0), 28.0) * uGloss;
      vec4 tx = texture2D(uMap, vUv);
      vec3 col = tx.rgb * d * mix(vec3(1.0), uTint, 0.22) * (0.62 + 0.44 * uLampK) + vec3(1.0, 0.96, 0.88) * sp;
      gl_FragColor = vec4(col, tx.a);
    }`;
  const SOLID_FS = `
    uniform vec3 uColor, uEmit, uTint;
    uniform float uLampK, uMetal, uSub;
    varying vec3 vN, vV;
    void main() {
      vec3 N = normalize(vN), V = normalize(vV);
      vec3 L1 = normalize(vec3(0.35, 0.88, -0.32));
      vec3 L2 = normalize(vec3(-0.55, 0.48, 0.48));
      float ndl1 = dot(N, L1);
      float wrap = max((ndl1 + uSub) / (1.0 + uSub), 0.0);
      float d = wrap * 0.68 + max(dot(N, L2), 0.0) * 0.26 + 0.30;
      vec3 H = normalize(L1 + V);
      float sp = pow(max(dot(N, H), 0.0), mix(16.0, 56.0, uMetal)) * mix(0.18, 0.82, uMetal);
      float rim = pow(1.0 - max(dot(N, V), 0.0), 2.6) * mix(0.16, 0.45, uMetal);
      vec3 subTint = uSub > 0.05 ? vec3(1.0, 0.72, 0.60) * (max(0.0, 0.5 - abs(ndl1)) * uSub * 0.26) : vec3(0.0);
      vec3 col = uColor * d * mix(vec3(1.0), uTint, 0.24) * (0.60 + 0.45 * uLampK) + subTint
               + vec3(1.0, 0.96, 0.90) * sp + vec3(0.66, 0.86, 1.0) * rim * 0.42 + uEmit;
      gl_FragColor = vec4(col, 1.0);
    }`;

  function tintUni() {
    const SK = COL.SHIPK;
    return {
      uTint:  (SK && SK.U && SK.U.lampTint) ? SK.U.lampTint : { value: new THREE.Color(1, 0.92, 0.82) },
      uLampK: (SK && SK.U && SK.U.lampK)    ? SK.U.lampK    : { value: 1.0 },
    };
  }
  function makeSolidMat(col, metal, emit, sub) {
    const u = tintUni();
    return new THREE.ShaderMaterial({
      vertexShader: LIT_VS, fragmentShader: SOLID_FS,
      uniforms: {
        uColor: { value: new THREE.Color(col[0], col[1], col[2]) },
        uEmit:  { value: new THREE.Color(emit ? emit[0] : 0, emit ? emit[1] : 0, emit ? emit[2] : 0) },
        uMetal: { value: metal || 0.2 },
        uSub:   { value: sub || 0.0 },
        uTint:  u.uTint,
        uLampK: u.uLampK,
      },
    });
  }
  function makeTexMat(tex, gloss) {
    const u = tintUni();
    return new THREE.ShaderMaterial({
      vertexShader: LIT_VS, fragmentShader: TEX_FS,
      uniforms: { uMap: { value: tex }, uGloss: { value: gloss || 0.22 }, uTint: u.uTint, uLampK: u.uLampK },
    });
  }

  // ---- 本榧将棋盤テクスチャ（1024×1024） ----
  function makeBoardTexture() {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 1024;
    const c = cv.getContext('2d');
    // 温かな本榧の黄金木目
    const grad = c.createLinearGradient(0, 0, 1024, 1024);
    grad.addColorStop(0, '#e3b868');
    grad.addColorStop(0.5, '#d6a452');
    grad.addColorStop(1, '#c99342');
    c.fillStyle = grad;
    c.fillRect(0, 0, 1024, 1024);
    // 繊細な柾目ライン
    for (let x = 0; x < 1024; x += 3) {
      const a = 0.03 + 0.04 * Math.sin(x * 0.09) + 0.025 * Math.sin(x * 0.27);
      c.fillStyle = x % 6 === 0 ? 'rgba(110,65,18,' + a.toFixed(3) + ')' : 'rgba(255,235,185,' + (a * 0.7).toFixed(3) + ')';
      c.fillRect(x, 0, 2, 1024);
    }
    // 盤面の9×9マス座標（外枠マージンを実寸比 BW/BD に厳密一致）
    const mx = ((BW - 9 * DX) * 0.5 / BW) * 1024;
    const my = ((BD - 9 * DZ) * 0.5 / BD) * 1024;
    const cw = (DX / BW) * 1024, ch = (DZ / BD) * 1024;

    c.strokeStyle = '#1b140c';
    c.lineWidth = 4.5;
    c.strokeRect(mx, my, cw * 9, ch * 9);
    c.lineWidth = 2.8;
    for (let i = 1; i < 9; i++) {
      c.beginPath(); c.moveTo(mx + cw * i, my); c.lineTo(mx + cw * i, my + ch * 9); c.stroke();
      c.beginPath(); c.moveTo(mx, my + ch * i); c.lineTo(mx + cw * 9, my + ch * i); c.stroke();
    }
    // 星（4点）
    c.fillStyle = '#1b140c';
    for (const gx of [3, 6]) for (const gy of [3, 6]) {
      c.beginPath(); c.arc(mx + cw * gx, my + ch * gy, 6.2, 0, Math.PI * 2); c.fill();
    }
    // 筋・段の表記（9..1, 一..九）
    c.fillStyle = 'rgba(42, 26, 12, 0.75)';
    c.font = 'bold 24px "Yu Mincho", "Hiragino Mincho ProN", serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const cols = ['９', '８', '７', '６', '５', '４', '３', '２', '１'];
    const rows = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
    for (let i = 0; i < 9; i++) {
      c.fillText(cols[i], mx + cw * (i + 0.5), my * 0.52);
      c.fillText(rows[i], 1024 - mx * 0.52, my + ch * (i + 0.5));
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 4;
    return tex;
  }

  // ---- 金屏風テクスチャ（和モダン将棋サロン背景: 金箔＋松＋満月＋「棋道」） ----
  function makeByobuTexture() {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512;
    const c = cv.getContext('2d');
    const g = c.createLinearGradient(0, 0, 1024, 512);
    g.addColorStop(0, '#d8b25a'); g.addColorStop(0.5, '#c49840'); g.addColorStop(1, '#ae8230');
    c.fillStyle = g; c.fillRect(0, 0, 1024, 512);
    // 金箔の繊細な格子模様
    c.strokeStyle = 'rgba(255,236,170,0.22)'; c.lineWidth = 2;
    for (let x = 0; x <= 1024; x += 64) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 512); c.stroke(); }
    for (let y = 0; y <= 512; y += 64) { c.beginPath(); c.moveTo(0, y); c.lineTo(1024, y); c.stroke(); }
    // 屏風の折り目（4曲）
    c.strokeStyle = 'rgba(72,46,16,0.35)'; c.lineWidth = 4;
    for (const x of [256, 512, 768]) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 512); c.stroke(); }
    // 満月
    const mg = c.createRadialGradient(690, 160, 10, 690, 160, 108);
    mg.addColorStop(0, 'rgba(255,250,224,0.96)');
    mg.addColorStop(0.75, 'rgba(255,238,185,0.85)');
    mg.addColorStop(1, 'rgba(255,230,160,0.0)');
    c.fillStyle = mg; c.beginPath(); c.arc(690, 160, 108, 0, Math.PI * 2); c.fill();
    // 遠山のシルエット
    c.fillStyle = 'rgba(72,58,34,0.38)';
    c.beginPath(); c.moveTo(0, 512); c.lineTo(0, 390); c.quadraticCurveTo(210, 290, 440, 370);
    c.quadraticCurveTo(720, 265, 1024, 360); c.lineTo(1024, 512); c.closePath(); c.fill();
    // 墨絵風の松の枝
    c.strokeStyle = '#2d2318'; c.lineWidth = 14; c.lineCap = 'round';
    c.beginPath(); c.moveTo(40, 480); c.quadraticCurveTo(180, 360, 360, 310); c.quadraticCurveTo(460, 285, 530, 295); c.stroke();
    c.lineWidth = 8;
    c.beginPath(); c.moveTo(190, 380); c.quadraticCurveTo(260, 260, 390, 225); c.stroke();
    // 松葉の房
    c.fillStyle = '#253c24';
    [[370, 215, 78, 28], [460, 275, 86, 30], [280, 260, 68, 24], [525, 295, 62, 24], [190, 320, 64, 24]].forEach(function (q) {
      c.beginPath(); c.ellipse(q[0], q[1], q[2], q[3], -0.1, 0, Math.PI * 2); c.fill();
    });
    // 右端に気品ある筆文字「棋道」と朱印
    c.fillStyle = '#1b140d';
    c.font = 'bold 72px "Yu Mincho", "Hiragino Mincho ProN", serif';
    c.textAlign = 'center';
    c.fillText('棋', 915, 165);
    c.fillText('道', 915, 255);
    c.fillStyle = '#b8241c';
    c.fillRect(896, 286, 38, 38);
    c.fillStyle = '#f8e6c2'; c.font = 'bold 18px serif';
    c.fillText('艦', 915, 311);
    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 4;
    return tex;
  }

  // ---- 駒面の漢字テクスチャ（黄楊木目＋漆黒/朱赤の毛筆書体） ----
  const pieceTexCache = {};
  function getPieceTexture(kanji, isRed) {
    const key = kanji + (isRed ? '_r' : '_b');
    if (pieceTexCache[key]) return pieceTexCache[key];
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256;
    const c = cv.getContext('2d');
    const g = c.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, '#f3d89c');
    g.addColorStop(0.5, '#e8c47a');
    g.addColorStop(1, '#d8af60');
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 4) {
      c.fillStyle = 'rgba(128,82,24,' + (0.04 + 0.03 * Math.sin(x * 0.21)).toFixed(3) + ')';
      c.fillRect(x, 0, 2, 256);
    }
    // 五角形のうっすらとした縁取り
    c.strokeStyle = 'rgba(110,70,22,0.35)';
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(128, 12); c.lineTo(222, 62); c.lineTo(240, 240); c.lineTo(16, 240); c.lineTo(34, 62); c.closePath();
    c.stroke();

    c.fillStyle = isRed ? '#c61e16' : '#18110a';
    c.font = 'bold 138px "Yu Mincho", "Hiragino Mincho ProN", "MS PMincho", serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(kanji, 128, 144);
    const tex = new THREE.CanvasTexture(cv);
    tex.anisotropy = 4;
    pieceTexCache[key] = tex;
    return tex;
  }

  // ---- 本格五角形くさび形状の3D将棋駒ジオメトリ（表面=+Y, 裏面(成り)=-Y, 側面=木肌） ----
  //  表(group 0), 裏(group 1), 側面(group 2) の3マテリアル構成
  function buildKomaGeo(w, len, thick) {
    const hw = w * 0.5, hl = len * 0.5;
    const tBack = thick, tTip = thick * 0.62;
    // 5頂点（反時計回り・上から見て +z が先端、-x が右）
    // v0: 先端, v1: 左肩(+x), v2: 左下(+x,-z), v3: 右下(-x,-z), v4: 右肩(-x)
    const pts = [
      [0,        hl],
      [ hw * 0.78,  hl * 0.50],
      [ hw,        -hl],
      [-hw,        -hl],
      [-hw * 0.78,  hl * 0.50],
    ];
    const hOf = function (z) { const f = (z + hl) / len; return (tBack * (1 - f) + tTip * f) * 0.5; };
    const top = pts.map(function (p) { return [p[0],  hOf(p[1]), p[1]]; });
    const bot = pts.map(function (p) { return [p[0], -hOf(p[1]), p[1]]; });

    const pos = [], nor = [], uv = [];
    const geo = new THREE.BufferGeometry();
    function addTri(a, b, c, n, uva, uvb, uvc) {
      pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      nor.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
      uv.push(uva[0], uva[1], uvb[0], uvb[1], uvc[0], uvc[1]);
    }
    const uvTop = function (p) { return [0.5 - p[0] / w, 0.5 + p[2] / len]; };
    // 裏面: rotation.z = PI で裏返したあと、元の (x, -h, z) が (-x, +h, z) に来るので u = 0.5 + x / w
    const uvBot = function (p) { return [0.5 + p[0] / w, 0.5 + p[2] / len]; };

    // グループ 0: 表面（+Y 向き・反時計回り法線 +Y）
    const g0Start = 0;
    const nt = [0, 1, 0];
    // 三角分割 (0,1,2), (0,2,3), (0,3,4)
    [[0, 1, 2], [0, 2, 3], [0, 3, 4]].forEach(function (t) {
      addTri(top[t[0]], top[t[1]], top[t[2]], nt, uvTop(top[t[0]]), uvTop(top[t[1]]), uvTop(top[t[2]]));
    });
    const g0Count = 9;

    // グループ 1: 裏面（-Y 向き）
    const g1Start = g0Start + g0Count;
    const nb = [0, -1, 0];
    [[0, 2, 1], [0, 3, 2], [0, 4, 3]].forEach(function (t) {
      addTri(bot[t[0]], bot[t[1]], bot[t[2]], nb, uvBot(bot[t[0]]), uvBot(bot[t[1]]), uvBot(bot[t[2]]));
    });
    const g1Count = 9;

    // グループ 2: 側面5面
    const g2Start = g1Start + g1Count;
    for (let i = 0; i < 5; i++) {
      const j = (i + 1) % 5;
      const a = top[i], b = top[j], c = bot[j], d = bot[i];
      const ex = b[0] - a[0], ez = b[2] - a[2], el = Math.hypot(ex, ez) || 1;
      const sn = [-ez / el, 0, ex / el];
      addTri(a, d, c, sn, [0, 1], [0, 0], [1, 0]);
      addTri(a, c, b, sn, [0, 1], [1, 0], [1, 1]);
    }
    const g2Count = 30;

    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.addGroup(g0Start, g0Count, 0);
    geo.addGroup(g1Start, g1Count, 1);
    geo.addGroup(g2Start, g2Count, 2);
    return geo;
  }

  // 駒種ごとの本物らしい大きさ比
  const KOMA_SIZE = {
    1: [0.044, 0.052, 0.011], // 歩
    2: [0.046, 0.055, 0.012], // 香
    3: [0.048, 0.057, 0.012], // 桂
    4: [0.051, 0.060, 0.013], // 銀
    5: [0.052, 0.061, 0.013], // 金
    6: [0.055, 0.064, 0.014], // 角
    7: [0.056, 0.065, 0.014], // 飛
    8: [0.058, 0.068, 0.015], // 玉/王
  };
  const komaGeoCache = {};
  function getKomaGeo(baseType) {
    if (!komaGeoCache[baseType]) {
      const sz = KOMA_SIZE[baseType] || KOMA_SIZE[1];
      komaGeoCache[baseType] = buildKomaGeo(sz[0], sz[1], sz[2]);
    }
    return komaGeoCache[baseType];
  }

  // ---- 本格WebAudio駒音（「パチッ！」と本榧盤に響く木製インパクト） ----
  let sfxCtx = null;
  function playKomaSound(strong) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!sfxCtx) sfxCtx = new AC();
      if (sfxCtx.state === 'suspended') sfxCtx.resume();
      const t0 = sfxCtx.currentTime;
      // 1) 硬質な木の打撃ノイズ（バンドパス 2.2kHz）
      const len = Math.floor(sfxCtx.sampleRate * 0.055);
      const buf = sfxCtx.createBuffer(1, len, sfxCtx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const env = Math.exp(-i / (sfxCtx.sampleRate * 0.0075));
        d[i] = (Math.random() * 2 - 1) * env;
      }
      const src = sfxCtx.createBufferSource(); src.buffer = buf;
      const bp = sfxCtx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = strong ? 2450 : 2100; bp.Q.value = 2.4;
      const ng = sfxCtx.createGain(); ng.gain.setValueAtTime(strong ? 0.55 : 0.42, t0); ng.gain.exponentialRampToValueAtTime(0.001, t0 + 0.055);
      src.connect(bp); bp.connect(ng); ng.connect(sfxCtx.destination);
      src.start(t0);
      // 2) 本榧盤の木の響き（880Hz + 190Hz）
      [[strong ? 940 : 860, 0.24, 0.042], [195, 0.28, 0.085]].forEach(function (q) {
        const osc = sfxCtx.createOscillator(), g = sfxCtx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(q[0], t0);
        osc.frequency.exponentialRampToValueAtTime(q[0] * 0.62, t0 + q[2]);
        g.gain.setValueAtTime(q[1] * (strong ? 1.2 : 1.0), t0);
        g.gain.exponentialRampToValueAtTime(0.0005, t0 + q[2]);
        osc.connect(g); g.connect(sfxCtx.destination);
        osc.start(t0); osc.stop(t0 + q[2] + 0.01);
      });
    } catch (e) {}
  }

  // ================= 関節つき3D「人間の手」＆3D「ヒューマノイドロボットの手」 =================
  // どちらも (0, 0, 0) が「人差し指と中指で駒をつまむ先端点」になるよう設計！
  const HAND_G = {};
  function hgeo(k, fn) { if (!HAND_G[k]) HAND_G[k] = fn(); return HAND_G[k]; }

  function buildArticulatedHand(isRobot) {
    const sph = hgeo('s', function () { return new THREE.SphereGeometry(1, 14, 10); });
    const cyl = hgeo('c', function () { return new THREE.CylinderGeometry(0.88, 1.0, 1, 12); });
    const box = hgeo('b', function () { return new THREE.BoxGeometry(1, 1, 1); });
    const ring = hgeo('r', function () { return new THREE.TorusGeometry(1, 0.16, 8, 22); });

    const mMain   = isRobot ? makeSolidMat([0.94, 0.96, 0.99], 0.42, null, 0.0) : makeSolidMat([0.92, 0.72, 0.59], 0.08, null, 0.55);
    const mJoint  = isRobot ? makeSolidMat([0.16, 0.18, 0.24], 0.78, null, 0.0) : makeSolidMat([0.87, 0.65, 0.53], 0.06, null, 0.50);
    const mDetail = isRobot ? makeSolidMat([0.90, 0.74, 0.36], 0.88, null, 0.0) : makeSolidMat([0.97, 0.86, 0.82], 0.25, null, 0.20);
    const mGlow   = isRobot ? makeSolidMat([0.26, 0.95, 1.0],  0.20, [0.28, 0.96, 1.0], 0.0) : null;
    const mSleeve = isRobot ? makeSolidMat([0.16, 0.19, 0.28], 0.55, null, 0.0) : makeSolidMat([0.13, 0.18, 0.29], 0.12, null, 0.0);
    const mCuff   = isRobot ? makeSolidMat([0.92, 0.75, 0.36], 0.85, null, 0.0) : makeSolidMat([0.96, 0.96, 0.98], 0.08, null, 0.0);

    const mk = function (geo, mat, px, py, pz, sx, sy, sz, rx, ry, rz) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(px || 0, py || 0, pz || 0);
      m.scale.set(sx || 1, sy || 1, sz || 1);
      if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
      return m;
    };

    const root = new THREE.Group();
    // 向き: プレイヤー手は手前(-z)から+z方向へ伸び、ロボット手は奥(+z)から-z方向へ伸びる
    const dir = isRobot ? -1 : 1;
    // 手首・手のひらベース（先端ピンチ点 (0,0,0) から後ろ・上にオフセット）
    const wrist = new THREE.Group();
    wrist.position.set(0, 0.082, -0.105 * dir);
    root.add(wrist);

    // 手のひら（人間は自然でスリムな甲＆指の付け根、ロボットは流線型セラミック装甲プレート）
    if (isRobot) {
      wrist.add(mk(box, mMain,   0,  0.002, 0.015 * dir, 0.086, 0.026, 0.092));
      wrist.add(mk(box, mJoint,  0, -0.010, 0.012 * dir, 0.074, 0.014, 0.080));
      wrist.add(mk(cyl, mGlow,   0,  0.016, 0.012 * dir, 0.016, 0.006, 0.016));
      wrist.add(mk(ring, mDetail,0,  0.016, 0.012 * dir, 0.020, 0.020, 0.020, Math.PI / 2, 0, 0));
      wrist.add(mk(ring, mGlow,  0,  0.002, -0.040 * dir, 0.036, 0.036, 0.036));
    } else {
      // すっきりした人間の手の甲・手首・母指球・4つのナックル
      wrist.add(mk(sph, mMain, 0.002 * dir, 0.002, 0.012 * dir, 0.044, 0.015, 0.048));
      wrist.add(mk(sph, mMain, 0.026 * dir, -0.005, 0.004 * dir, 0.024, 0.015, 0.030));
      wrist.add(mk(cyl, mMain, 0, 0.000, -0.036 * dir, 0.030, 0.052, 0.020, Math.PI / 2, 0, 0));
      wrist.add(mk(cyl, mCuff, 0, 0.001, -0.068 * dir, 0.034, 0.026, 0.026, Math.PI / 2, 0, 0));
    }

    // 腕チェーン（salonGrp に追加し、毎フレーム肩→肘→手首を2関節IKで自然につなぐ！途切れ・浮き・二重腕ゼロ！）
    const armGrp = new THREE.Group();
    const forearm = new THREE.Mesh(cyl, isRobot ? mMain : mSleeve);
    const upperArm = new THREE.Mesh(cyl, isRobot ? mMain : mSleeve);
    const elbowJoint = new THREE.Mesh(sph, isRobot ? mJoint : mSleeve);
    const cuffRing = new THREE.Mesh(isRobot ? ring : cyl, isRobot ? mGlow : mCuff);
    elbowJoint.scale.setScalar(isRobot ? 0.042 : 0.044);
    armGrp.add(forearm, upperArm, elbowJoint, cuffRing);
    if (isRobot) {
      const shCap = new THREE.Mesh(sph, mJoint);
      shCap.scale.setScalar(0.050);
      armGrp.add(shCap);
      armGrp._shCap = shCap;
    }

    // 5本の関節つき指を作るヘルパー
    function makeFinger(ox, oy, oz, segs, radius, sideAngle) {
      const base = new THREE.Group();
      base.position.set(ox, oy, oz);
      base.rotation.y = sideAngle || 0;
      wrist.add(base);
      const joints = [];
      let parent = base;
      for (let i = 0; i < segs.length; i++) {
        const len = segs[i];
        const jg = new THREE.Group();
        if (i > 0) jg.position.set(0, 0, segs[i - 1] * dir);
        parent.add(jg);
        const r = radius * (1 - i * 0.13);
        jg.add(mk(sph, mJoint, 0, 0, 0, r * 1.05, r * 1.05, r * 1.05));
        jg.add(mk(isRobot ? box : cyl, mMain, 0, 0, len * 0.5 * dir,
          isRobot ? r * 1.65 : r, isRobot ? r * 1.45 : len, isRobot ? len * 0.92 : r,
          isRobot ? 0 : Math.PI / 2, 0, 0));
        if (i === segs.length - 1) {
          jg.add(mk(sph, isRobot ? mJoint : mMain, 0, 0, len * dir, r * 0.92, r * 0.85, r * 0.95));
          jg.add(mk(box, mDetail, 0, r * 0.72, len * 0.78 * dir, r * 1.15, r * 0.22, r * 1.25));
        }
        joints.push(jg);
        parent = jg;
      }
      return { base: base, joints: joints };
    }

    // 右手（先手: +x が親指側・左、-x が小指側・右 / 後手ロボット: -x が親指側、+x が小指側）
    const s = dir;
    const fThumb  = makeFinger( 0.038 * s, -0.008,  0.018 * s, [0.038, 0.032], 0.0108, -0.56 * s);
    const fIndex  = makeFinger( 0.025 * s,  0.002,  0.052 * s, [0.044, 0.031, 0.024], 0.0096, -0.07 * s);
    const fMiddle = makeFinger( 0.004 * s,  0.004,  0.056 * s, [0.047, 0.033, 0.025], 0.0098,  0.02 * s);
    const fRing   = makeFinger(-0.017 * s,  0.001,  0.051 * s, [0.042, 0.029, 0.022], 0.0092,  0.12 * s);
    const fPinky  = makeFinger(-0.035 * s, -0.003,  0.043 * s, [0.035, 0.025, 0.020], 0.0082,  0.22 * s);

    function curlFinger(f, a0, a1, a2) {
      f.joints[0].rotation.x = a0 * dir;
      if (f.joints[1]) f.joints[1].rotation.x = a1 * dir;
      if (f.joints[2]) f.joints[2].rotation.x = a2 * dir;
    }

    function setPose(pinch, splay, pitchTilt) {
      const p = Math.max(0, Math.min(1, pinch || 0));
      const sp = Math.max(0, Math.min(1, splay || 0));
      wrist.rotation.x = ((0.18 + p * 0.22 - sp * 0.14) + (pitchTilt || 0)) * dir;
      wrist.rotation.z = (isRobot ? 0.12 : -0.10) * (1 - p * 0.45);
      // 人差し指と中指: つまむときにスッと揃えて下向きに挟み、待機時は全5指が優雅に見える
      curlFinger(fIndex,  0.16 + p * 0.40 - sp * 0.20, 0.14 + p * 0.46 - sp * 0.16, 0.14 + p * 0.26);
      curlFinger(fMiddle, 0.15 + p * 0.42 - sp * 0.18, 0.14 + p * 0.48 - sp * 0.14, 0.14 + p * 0.26);
      curlFinger(fRing,   0.26 + p * 0.52, 0.24 + p * 0.48, 0.18 + p * 0.28);
      curlFinger(fPinky,  0.32 + p * 0.52, 0.28 + p * 0.48, 0.20 + p * 0.28);
      curlFinger(fThumb,  0.24 + p * 0.30, 0.20 + p * 0.30, 0);
      fIndex.base.rotation.y  = (-0.07 + p * 0.10) * s;
      fMiddle.base.rotation.y = ( 0.02 - p * 0.07) * s;
    }
    setPose(0, 0, 0);

    const _vA = new THREE.Vector3(), _vB = new THREE.Vector3(), _vD = new THREE.Vector3(), _vU = new THREE.Vector3(0, 1, 0);
    function alignSeg(mesh, a, b, rad) {
      _vA.set(a[0], a[1], a[2]); _vB.set(b[0], b[1], b[2]);
      _vD.subVectors(_vB, _vA);
      const len = Math.max(0.01, _vD.length());
      mesh.position.addVectors(_vA, _vB).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(_vU, _vD.normalize());
      mesh.scale.set(rad, len, rad);
    }

    function updateArm(shoulderPos) {
      // 手首の後ろ付け根位置（salonGrp ローカル）
      const hx = root.position.x, hy = root.position.y + 0.084, hz = root.position.z - 0.150 * dir;
      const W = [hx, hy, hz];
      const S = shoulderPos;
      // 自然に外へ張り出した肘位置
      const mx = W[0] + (S[0] - W[0]) * 0.50 + (isRobot ? 0.14 : -0.13);
      const my = Math.max(BY + 0.06, W[1] + (S[1] - W[1]) * 0.48 - 0.04);
      const mz = W[2] + (S[2] - W[2]) * 0.50;
      const E = [mx, my, mz];
      alignSeg(forearm, W, E, isRobot ? 0.036 : 0.042);
      alignSeg(upperArm, E, S, isRobot ? 0.044 : 0.048);
      elbowJoint.position.set(E[0], E[1], E[2]);
      if (isRobot) {
        cuffRing.position.set(W[0] + (E[0] - W[0]) * 0.16, W[1] + (E[1] - W[1]) * 0.16, W[2] + (E[2] - W[2]) * 0.16);
        cuffRing.lookAt(E[0], E[1], E[2]);
        cuffRing.scale.setScalar(0.038);
        if (armGrp._shCap) armGrp._shCap.position.set(S[0], S[1], S[2]);
      } else {
        alignSeg(cuffRing, W, [W[0] + (E[0] - W[0]) * 0.12, W[1] + (E[1] - W[1]) * 0.12, W[2] + (E[2] - W[2]) * 0.12], 0.036);
      }
    }

    return { root: root, wrist: wrist, armGrp: armGrp, setPose: setPose, updateArm: updateArm, mGlow: mGlow };
  }

  // ================= 3D将棋サロン＆盤・駒の組み立て =================
  let salonGrp = null, pieceGrp = null, hiGrp = null;
  let boardHitMesh = null, komadaiHitSente = null;
  let humanHand = null, robotHand = null;
  let piecePool = [];        // 40枚の3D駒インスタンス（盤上・持ち駒を自在に配置）
  let woodSideMat = null;
  let hiSelect = null, hiHover = null, hiLastFrom = null, hiLastTo = null, hiCheck = null, hiMoves = [];

  function buildSalon(root, SK) {
    FL1 = SK.FL1;
    BY = FL1 + BOARD_OFF_Y;
    if (salonGrp && salonGrp.parent) salonGrp.parent.remove(salonGrp);
    salonGrp = new THREE.Group();
    salonGrp.name = 'ShipShogiSalon';

    const mk = function (geo, mat, px, py, pz, rx, ry, rz) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(px, py, pz);
      if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
      salonGrp.add(m);
      return m;
    };

    // マテリアル群
    const mTatami = makeSolidMat([0.46, 0.55, 0.34], 0.05, null, 0.0);
    const mHeri   = makeSolidMat([0.14, 0.18, 0.28], 0.12, null, 0.0);
    const mHinoki = makeSolidMat([0.82, 0.68, 0.44], 0.18, null, 0.0);
    const mWalnut = makeSolidMat([0.32, 0.20, 0.12], 0.28, null, 0.0);
    const mGold   = makeSolidMat([0.92, 0.74, 0.34], 0.85, null, 0.0);
    const mPaper  = makeSolidMat([0.98, 0.92, 0.78], 0.05, [0.42, 0.32, 0.16], 0.0);
    const mZabS   = makeSolidMat([0.14, 0.20, 0.38], 0.10, null, 0.0);
    const mZabG   = makeSolidMat([0.56, 0.14, 0.16], 0.10, null, 0.0);
    const mKayaSide = makeSolidMat([0.82, 0.62, 0.30], 0.25, null, 0.0);
    woodSideMat = makeSolidMat([0.88, 0.72, 0.42], 0.22, null, 0.0);

    // 1) 和モダン畳プラットフォーム（5.4m × 5.4m・高さ6cm）
    const TY = FL1 + 0.06;
    mk(new THREE.BoxGeometry(5.6, 0.06, 5.6), mHinoki, CX, FL1 + 0.03, CZ);
    mk(new THREE.BoxGeometry(5.1, 0.02, 5.1), mTatami, CX, TY + 0.005, CZ);
    // 畳の縁（濃い藍色の縁ライン）
    for (const o of [-2.52, -0.84, 0.84, 2.52]) {
      mk(new THREE.BoxGeometry(5.1, 0.024, 0.06), mHeri, CX, TY + 0.006, CZ + o);
      mk(new THREE.BoxGeometry(0.06, 0.024, 5.1), mHeri, CX + o, TY + 0.006, CZ);
    }

    // 2) 四隅の和風行灯（あんどん）ピラー（優しい光で将棋サロンを浮かび上がらせる）
    for (const sx of [-2.55, 2.55]) for (const sz of [-2.55, 2.55]) {
      mk(new THREE.BoxGeometry(0.32, 0.18, 0.32), mWalnut, CX + sx, TY + 0.09, CZ + sz);
      mk(new THREE.BoxGeometry(0.24, 1.35, 0.24), mPaper,  CX + sx, TY + 0.85, CZ + sz);
      mk(new THREE.BoxGeometry(0.30, 0.06, 0.30), mWalnut, CX + sx, TY + 1.55, CZ + sz);
      mk(new THREE.BoxGeometry(0.32, 0.025, 0.32), mGold,  CX + sx, TY + 1.59, CZ + sz);
    }
    // 東側（x = CX + 2.62）に松と満月・筆文字「棋道」の金屏風パネル
    mk(new THREE.BoxGeometry(0.10, 2.25, 4.4), mWalnut, CX + 2.62, TY + 1.12, CZ);
    const byobuMat = makeTexMat(makeByobuTexture(), 0.32);
    const byobu = new THREE.Mesh(new THREE.PlaneGeometry(4.15, 2.04), byobuMat);
    byobu.position.set(CX + 2.55, TY + 1.14, CZ);
    byobu.rotation.y = -Math.PI / 2;
    salonGrp.add(byobu);

    // 3) 対局テーブル台座 ＋ 本榧将棋盤（脚つき）
    //    テーブル台座（床から高さ 0.58m）の上に、クチナシ脚つきの本榧将棋盤を乗せ、上面を BY (FL1+0.84) に揃える
    const pedH = 0.56;
    mk(new THREE.BoxGeometry(1.55, 0.07, 1.05), mWalnut, CX, TY + pedH, CZ);
    mk(new THREE.BoxGeometry(1.58, 0.02, 1.08), mGold,   CX, TY + pedH + 0.03, CZ);
    for (const lx of [-0.66, 0.66]) for (const lz of [-0.42, 0.42]) {
      mk(new THREE.BoxGeometry(0.09, pedH, 0.09), mWalnut, CX + lx, TY + pedH * 0.5, CZ + lz);
    }
    // クチナシ脚（4本）＋厚い本榧将棋盤
    const boardBotY = BY - BH;
    const legH = Math.max(0.04, boardBotY - (TY + pedH + 0.035));
    for (const lx of [-0.26, 0.26]) for (const lz of [-0.28, 0.28]) {
      mk(new THREE.CylinderGeometry(0.036, 0.046, legH, 8), mWalnut, CX + lx, boardBotY - legH * 0.5, CZ + lz);
    }
    // 盤の側面（厚み BH）
    mk(new THREE.BoxGeometry(BW, BH, BD), mKayaSide, CX, BY - BH * 0.5, CZ);
    // 盤の上面（9×9 マス目・星・筋段つき高精細テクスチャ）
    const topMat = makeTexMat(makeBoardTexture(), 0.26);
    const topPlane = new THREE.Mesh(new THREE.PlaneGeometry(BW, BD), topMat);
    topPlane.position.set(CX, BY + 0.001, CZ);
    topPlane.rotation.order = 'YXZ';
    topPlane.rotation.set(-Math.PI / 2, Math.PI, 0);
    salonGrp.add(topPlane);
    boardHitMesh = topPlane;

    // 4) 両側の木製駒台（先手・後手）
    const kdH = (BY - 0.02) - (TY + pedH + 0.035);
    [KOMA_SENTE, KOMA_GOTE].forEach(function (kp, idx) {
      const ky = BY - 0.02;
      mk(new THREE.BoxGeometry(0.32, 0.032, 0.24), mKayaSide, kp.x, ky - 0.016, kp.z);
      mk(new THREE.BoxGeometry(0.11, Math.max(0.04, kdH - 0.03), 0.11), mWalnut, kp.x, ky - 0.032 - Math.max(0.02, (kdH - 0.03) * 0.5), kp.z);
      if (idx === 0) {
        const hit = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.26), new THREE.MeshBasicMaterial({ visible: false }));
        hit.position.set(kp.x, ky + 0.003, kp.z);
        hit.rotation.x = -Math.PI / 2;
        salonGrp.add(hit);
        komadaiHitSente = hit;
      }
    });

    // 5) 対局用ロースツール・座布団（先手＝藍・手前、後手＝朱・奥）
    mk(new THREE.CylinderGeometry(0.34, 0.38, 0.42, 18), mWalnut, CX, TY + 0.21, CZ - 0.88);
    mk(new THREE.CylinderGeometry(0.35, 0.35, 0.09, 18), mZabS,   CX, TY + 0.46, CZ - 0.88);
    mk(new THREE.CylinderGeometry(0.34, 0.38, 0.42, 18), mWalnut, CX, TY + 0.21, CZ + 0.86);
    mk(new THREE.CylinderGeometry(0.35, 0.35, 0.09, 18), mZabG,   CX, TY + 0.46, CZ + 0.86);

    // 6) 盤上のハイライトタイル群（選択・ホバー・合法手・直前の手・王手）
    hiGrp = new THREE.Group();
    salonGrp.add(hiGrp);
    const tileGeo = new THREE.PlaneGeometry(DX * 0.90, DZ * 0.90);
    const mkHi = function (hex, op) {
      const m = new THREE.Mesh(tileGeo, new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide }));
      m.rotation.x = -Math.PI / 2;
      m.position.y = BY + 0.003;
      m.visible = false;
      hiGrp.add(m);
      return m;
    };
    hiHover    = mkHi(0x88f4ff, 0.26);
    hiSelect   = mkHi(0xffd84a, 0.52);
    hiLastFrom = mkHi(0xffa838, 0.24);
    hiLastTo   = mkHi(0xffb838, 0.40);
    hiCheck    = mkHi(0xff2c38, 0.55);
    hiMoves = [];
    for (let i = 0; i < 81; i++) hiMoves.push(mkHi(0x28f0c8, 0.38));

    // 7) 40枚の3D将棋駒プールを作成
    pieceGrp = new THREE.Group();
    salonGrp.add(pieceGrp);
    piecePool = [];
    const baseSpec = [
      [SH.K, 1], [SH.R, 1], [SH.B, 1], [SH.G, 2], [SH.S, 2], [SH.N, 2], [SH.L, 2], [SH.P, 9],
    ];
    for (let side = 0; side < 2; side++) {
      baseSpec.forEach(function (bs) {
        const bt = bs[0], cnt = bs[1];
        for (let k = 0; k < cnt; k++) {
          const frontKanji = SH.kanjiOf(bt, side);
          const promKanji  = SH.canPromoteType(bt) ? SH.kanjiOf(bt + SH.PROM, side) : frontKanji;
          const mats = [
            makeTexMat(getPieceTexture(frontKanji, false), 0.28),
            makeTexMat(getPieceTexture(promKanji, SH.canPromoteType(bt)), 0.28),
            woodSideMat,
          ];
          const outer = new THREE.Group();
          const flip = new THREE.Group();
          const mesh = new THREE.Mesh(getKomaGeo(bt), mats);
          flip.add(mesh);
          outer.add(flip);
          pieceGrp.add(outer);
          piecePool.push({
            id: piecePool.length,
            base: bt,
            origSide: side,
            outer: outer,
            flip: flip,
            mesh: mesh,
            thick: (KOMA_SIZE[bt] || KOMA_SIZE[1])[2],
            loc: 'board', // 'board' | 'hand'
            sq: -1,
            owner: side,
            promoted: false,
          });
        }
      });
    }

    // 8) 3D 人間の手（手前・右）＆ 3D ヒューマノイドロボットの手（奥・左・右肩と2関節IK連結）
    humanHand = buildArticulatedHand(false);
    robotHand = buildArticulatedHand(true);
    humanHand.root.visible = humanHand.armGrp.visible = false;
    robotHand.root.visible = robotHand.armGrp.visible = false;
    salonGrp.add(humanHand.root, humanHand.armGrp);
    salonGrp.add(robotHand.root, robotHand.armGrp);

    // テーブル中央のみ軽い当たり判定（人が将棋盤を突き抜けないよう。畳の上は自由に歩ける）
    if (SK.solids && SK.solids[1]) {
      SK.solids[1].push({ x0: CX - 0.85, x1: CX + 0.85, y0: FL1, y1: FL1 + 1.3, z0: CZ - 0.58, z1: CZ + 0.58 });
    }

    root.add(salonGrp);
    if (SK.near) SK.near.push(salonGrp);

    // 初期の40枚を3D盤面へ並べる（歩いているだけで美しい将棋盤が見える）
    game = SH.createGame(1);
    syncPiecesToBoard();
    return salonGrp;
  }

  // ---- 40枚の3D駒を現在の game.board / game.hands に厳密同期 ----
  let game = null;
  function syncPiecesToBoard() {
    if (!game || !piecePool.length) return;
    const used = new Uint8Array(piecePool.length);
    function takePiece(base, preferSide) {
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < piecePool.length; i++) {
          if (used[i]) continue;
          const p = piecePool[i];
          if (p.base !== base) continue;
          if (pass === 0 && p.origSide !== preferSide) continue;
          used[i] = 1;
          return p;
        }
      }
      return null;
    }
    // 盤上の駒を配置
    for (let sq = 0; sq < 81; sq++) {
      const v = game.board[sq];
      if (v === 0) continue;
      const side = v > 0 ? SH.SENTE : SH.GOTE;
      const t = v > 0 ? v : -v;
      const base = SH.baseType(t), prom = SH.isPromoted(t);
      const p = takePiece(base, side);
      if (!p) continue;
      const pos = squarePos(sq);
      p.loc = 'board'; p.sq = sq; p.owner = side; p.promoted = prom;
      p.outer.visible = true;
      p.outer.position.set(pos[0], pos[1] + p.thick * 0.5 + 0.001, pos[2]);
      p.outer.rotation.set(0, side === SH.SENTE ? 0 : Math.PI, 0);
      p.flip.rotation.set(0, 0, prom ? Math.PI : 0);
    }
    // 持ち駒（駒台の上へ少し重ねて綺麗に並べる）
    for (let side = 0; side < 2; side++) {
      for (let oi = 0; oi < SH.HAND_ORDER.length; oi++) {
        const bt = SH.HAND_ORDER[oi];
        const cnt = game.hands[side][bt];
        const basePos = handSlotPos(side, bt);
        for (let k = 0; k < cnt; k++) {
          const p = takePiece(bt, side);
          if (!p) continue;
          p.loc = 'hand'; p.sq = -1; p.owner = side; p.promoted = false;
          p.outer.visible = true;
          // 枚数が多い歩などは綺麗に段重ね
          const stackY = k * (p.thick * 0.72);
          const jitterX = (k % 2) * 0.004 * (side === SH.SENTE ? -1 : 1);
          p.outer.position.set(basePos[0] + jitterX, basePos[1] + p.thick * 0.5 + stackY + 0.001, basePos[2]);
          p.outer.rotation.set(0, side === SH.SENTE ? 0 : Math.PI, 0);
          p.flip.rotation.set(0, 0, 0);
        }
      }
    }
    for (let i = 0; i < piecePool.length; i++) if (!used[i]) piecePool[i].outer.visible = false;
  }

  // ================= 対局状態・手アニメーション・UI =================
  let uiBuilt = false, menuEl = null, barEl = null, handsEl = null, promoEl = null, resEl = null;
  let menuOpen = false, playing = false;
  let selectedSq = -1, selectedDrop = 0, hoverSq = -1;
  let legalCache = [], pendingPromo = null;
  let aiTimer = null, robotThinking = false;
  let anim = null;          // 現在の手＆駒移動アニメーション
  let animT = 0;
  let hoverWorld = [CX, BY, CZ];
  let raycaster = null, ndc = null, lastCam = null;

  // ---- 対局中の自由カメラ（右ドラッグ / ホイール / WASD・矢印 / 視点プリセット切替） ----
  const CAM_PRESETS = [
    { name: '標準',       yaw:  0.00, pitch: 0.72, dist: 1.14 },
    { name: '真上（俯瞰）', yaw:  0.00, pitch: 1.44, dist: 1.04 },
    { name: '横斜め',     yaw: -0.64, pitch: 0.56, dist: 0.98 },
    { name: 'ロボット側',  yaw:  0.88, pitch: 0.62, dist: 1.06 },
  ];
  const CAM_MIN_PITCH = 0.28, CAM_MAX_PITCH = 1.48; // 約 16°（手元ローアングル）〜 85°（ほぼ真上）
  const CAM_MIN_DIST = 0.66, CAM_MAX_DIST = 1.75;
  let camPresetIdx = 0;
  let camYaw = 0, camPitch = 0.72, camDist = 1.14;
  let camTgtYaw = 0, camTgtPitch = 0.72, camTgtDist = 1.14;
  let camDrag = false, camLastX = 0, camLastY = 0;
  const camKeys = {};

  function setCamPreset(idx, instant) {
    camPresetIdx = ((idx % CAM_PRESETS.length) + CAM_PRESETS.length) % CAM_PRESETS.length;
    const p = CAM_PRESETS[camPresetIdx];
    camTgtYaw = p.yaw; camTgtPitch = p.pitch; camTgtDist = p.dist;
    if (instant) { camYaw = p.yaw; camPitch = p.pitch; camDist = p.dist; }
    renderBar();
  }
  function clampCamTarget() {
    if (camTgtYaw > Math.PI) camTgtYaw -= Math.PI * 2;
    if (camTgtYaw < -Math.PI) camTgtYaw += Math.PI * 2;
    camTgtPitch = Math.max(CAM_MIN_PITCH, Math.min(CAM_MAX_PITCH, camTgtPitch));
    camTgtDist = Math.max(CAM_MIN_DIST, Math.min(CAM_MAX_DIST, camTgtDist));
  }

  function restPos(side) {
    return side === SH.SENTE ? [CX - 0.34, BY + 0.13, CZ - 0.49] : [CX + 0.34, BY + 0.14, CZ + 0.49];
  }
  function ease(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
  function lerp3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

  function findPieceOnSquare(sq) {
    for (let i = 0; i < piecePool.length; i++) if (piecePool[i].outer.visible && piecePool[i].loc === 'board' && piecePool[i].sq === sq) return piecePool[i];
    return null;
  }
  function findPieceInHand(side, base) {
    let best = null;
    for (let i = 0; i < piecePool.length; i++) {
      const p = piecePool[i];
      if (p.outer.visible && p.loc === 'hand' && p.owner === side && p.base === base) best = p; // 一番上に積まれた駒を取る
    }
    return best;
  }

  // 指し手の3D物理アニメーション開始（取る駒があれば先に駒台へ運ぶ→自分の駒をつまんでパチッと指す！）
  function startMoveAnim(mv, side, onDone) {
    const phases = [];
    const capPiece = mv.cap ? findPieceOnSquare(mv.to) : null;
    const movePiece = mv.drop ? findPieceInHand(side, mv.drop) : findPieceOnSquare(mv.from);
    const dst = squarePos(mv.to);

    if (capPiece) {
      const capDst = handSlotPos(side, capPiece.base);
      const existing = game.hands[side][capPiece.base] || 0;
      phases.push({
        kind: 'capture',
        piece: capPiece,
        src: [capPiece.outer.position.x, capPiece.outer.position.y, capPiece.outer.position.z],
        dst: [capDst[0], capDst[1] + capPiece.thick * 0.5 + existing * capPiece.thick * 0.72 + 0.002, capDst[2]],
        flip: capPiece.promoted,        // 成り駒を取ったら表に戻す
        rotY0: capPiece.outer.rotation.y,
        rotY1: side === SH.SENTE ? 0 : Math.PI,
        dur: 0.56,
        clacked: false,
      });
    }
    if (movePiece) {
      phases.push({
        kind: 'move',
        piece: movePiece,
        src: [movePiece.outer.position.x, movePiece.outer.position.y, movePiece.outer.position.z],
        dst: [dst[0], dst[1] + movePiece.thick * 0.5 + 0.001, dst[2]],
        promote: !!mv.promote,
        rotY0: movePiece.outer.rotation.y,
        rotY1: side === SH.SENTE ? 0 : Math.PI,
        dur: 0.88,
        clacked: false,
        strongClack: !!mv.promote || !!mv.cap,
      });
    }
    if (!phases.length) { onDone(); return; }
    const hand = side === SH.SENTE ? humanHand : robotHand;
    anim = {
      side: side,
      hand: hand,
      phases: phases,
      idx: 0,
      t: 0,
      startHandPos: [hand.root.position.x, hand.root.position.y, hand.root.position.z],
      onDone: onDone,
    };
  }

  function stepMoveAnim(dt) {
    if (!anim) return;
    const ph = anim.phases[anim.idx];
    anim.t += dt;
    const k = Math.min(1, anim.t / ph.dur);
    const H = anim.hand;
    const rp = restPos(anim.side);
    const isLast = anim.idx === anim.phases.length - 1;
    const fromHand = anim.idx === 0 ? anim.startHandPos : anim.phases[anim.idx - 1].dst;
    const arcH = ph.kind === 'capture' ? 0.11 : 0.135;

    if (k < 0.24) {
      // 1) 駒の上へスッと手が伸びる
      const u = ease(k / 0.24);
      const above = [ph.src[0], ph.src[1] + 0.085, ph.src[2]];
      const p = lerp3(fromHand, above, u);
      H.root.position.set(p[0], p[1] + Math.sin(u * Math.PI) * 0.04, p[2]);
      H.setPose(u * 0.35, 0, -0.05);
    } else if (k < 0.35) {
      // 2) 下りて人差し指と中指で駒をつまむ
      const u = ease((k - 0.24) / 0.11);
      H.root.position.set(ph.src[0], ph.src[1] + 0.085 * (1 - u) + 0.008, ph.src[2]);
      H.setPose(0.35 + u * 0.65, 0, 0.05 * u);
    } else if (k < 0.68) {
      // 3) 駒を持ち上げて弧を描きながら目的地へ運ぶ（成り・捕獲時は空中で鮮やかに裏返す！）
      const u = ease((k - 0.35) / 0.33);
      const p = lerp3(ph.src, ph.dst, u);
      const lift = Math.sin(u * Math.PI) * arcH;
      const py = p[1] + lift;
      ph.piece.outer.position.set(p[0], py, p[2]);
      ph.piece.outer.rotation.y = ph.rotY0 + (ph.rotY1 - ph.rotY0) * u;
      if (ph.promote) ph.piece.flip.rotation.z = u * Math.PI;
      else if (ph.flip) ph.piece.flip.rotation.z = (1 - u) * Math.PI;
      H.root.position.set(p[0], py + 0.010, p[2]);
      H.setPose(1.0, 0, Math.sin(u * Math.PI) * 0.12);
    } else if (k < 0.77) {
      // 4) パチッ！と盤へ鋭く指し下ろす
      const u = ease((k - 0.68) / 0.09);
      const snap = (1 - u) * 0.020;
      ph.piece.outer.position.set(ph.dst[0], ph.dst[1] + snap * 0.35, ph.dst[2]);
      ph.piece.outer.rotation.y = ph.rotY1;
      if (ph.promote) ph.piece.flip.rotation.z = Math.PI;
      else if (ph.flip) ph.piece.flip.rotation.z = 0;
      H.root.position.set(ph.dst[0], ph.dst[1] + 0.008 + snap, ph.dst[2]);
      H.setPose(1.0 - u * 0.45, u * 0.55, 0.14 * (1 - u));
      if (!ph.clacked && u > 0.55) {
        ph.clacked = true;
        playKomaSound(!!ph.strongClack);
      }
    } else {
      // 5) 指先を開いて余韻を残しつつ待機位置へ戻る
      const u = ease((k - 0.77) / 0.23);
      const endPos = isLast ? rp : [anim.phases[anim.idx + 1].src[0], anim.phases[anim.idx + 1].src[1] + 0.085, anim.phases[anim.idx + 1].src[2]];
      const p = lerp3([ph.dst[0], ph.dst[1] + 0.014, ph.dst[2]], endPos, u);
      H.root.position.set(p[0], p[1] + Math.sin(u * Math.PI) * 0.055, p[2]);
      H.setPose(0.55 * (1 - u), (1 - u) * 0.65, -0.08 * (1 - u));
    }

    if (k >= 1) {
      anim.idx++;
      anim.t = 0;
      if (anim.idx >= anim.phases.length) {
        const done = anim.onDone;
        anim = null;
        done();
      }
    }
  }

  // ---- ハイライト更新 ----
  function refreshHighlights() {
    if (!hiGrp) return;
    hiHover.visible = hiSelect.visible = hiLastFrom.visible = hiLastTo.visible = hiCheck.visible = false;
    for (let i = 0; i < 81; i++) hiMoves[i].visible = false;
    if (!playing || !game) return;

    const place = function (m, sq) {
      const p = squarePos(sq);
      m.position.set(p[0], BY + 0.003, p[2]);
      m.visible = true;
    };
    if (game.lastMove) {
      if (game.lastMove.from >= 0) place(hiLastFrom, game.lastMove.from);
      place(hiLastTo, game.lastMove.to);
    }
    if (SH.inCheck(game, game.turn)) {
      const ki = SH.findKing(game.board, game.turn);
      if (ki >= 0) place(hiCheck, ki);
    }
    if (hoverSq >= 0 && !anim && !robotThinking && game.turn === SH.SENTE && game.status === 'play') {
      place(hiHover, hoverSq);
    }
    if (selectedSq >= 0) place(hiSelect, selectedSq);
    if (selectedSq >= 0 || selectedDrop > 0) {
      const seen = new Uint8Array(81);
      for (let i = 0; i < legalCache.length; i++) {
        const m = legalCache[i];
        if (selectedSq >= 0 && m.from === selectedSq && !seen[m.to]) { seen[m.to] = 1; place(hiMoves[m.to], m.to); }
        else if (selectedDrop > 0 && m.drop === selectedDrop && !seen[m.to]) { seen[m.to] = 1; place(hiMoves[m.to], m.to); }
      }
    }
  }

  // ---- 対局の進行制御 ----
  function executeMove(mv) {
    const side = game.turn;
    selectedSq = -1; selectedDrop = 0; pendingPromo = null;
    if (promoEl) promoEl.style.display = 'none';
    refreshHighlights();

    startMoveAnim(mv, side, function () {
      SH.applyMove(game, mv);
      syncPiecesToBoard();
      legalCache = game.status === 'play' ? SH.legalMoves(game, game.turn) : [];
      refreshHighlights();
      renderBar();

      if (game.status !== 'play') {
        onGameFinished();
        return;
      }
      if (game.turn === SH.GOTE) scheduleRobotTurn();
    });
  }

  function scheduleRobotTurn() {
    if (aiTimer) clearTimeout(aiTimer);
    robotThinking = true;
    renderBar();
    // 盤面描画を1フレーム進めてロボットの思考ポーズを見せてから AI を計算
    aiTimer = setTimeout(function () {
      aiTimer = null;
      if (!playing || !game || game.status !== 'play' || game.turn !== SH.GOTE) { robotThinking = false; return; }
      const mv = SH.chooseMove(game, game.level);
      robotThinking = false;
      if (!mv) {
        game.status = 'sente_win';
        onGameFinished();
        return;
      }
      executeMove(mv);
    }, 360);
  }

  function onGameFinished() {
    robotThinking = false;
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    const win = game.status === 'sente_win';
    const lvInfo = SH.LEVELS[(game.level || 1) - 1];
    let bonusLine = '';
    if (win) {
      COL.save.shogiWins = COL.save.shogiWins || {};
      COL.save.shogiWins[game.level] = (COL.save.shogiWins[game.level] || 0) + 1;
      COL.save.money += lvInfo.reward;
      COL.storeSave();
      if (COL.sfx) COL.sfx('coin', 0);
      bonusLine = '<div class="rw">対局勝利報酬 +' + COL.fmtCr(lvInfo.reward) + '（累計 ' + COL.save.shogiWins[game.level] + ' 勝）</div>';
    }
    if (resEl) {
      resEl.innerHTML =
        '<h3>' + (win ? '★ 勝利！ 詰み！ ★' : '敗北… 詰みとなりました') + '</h3>' +
        '<p>' + lvInfo.name + '　全 ' + game.moveNum + ' 手' + (game.lastMove ? '（最終手: ' + game.lastMove.label + '）' : '') + '</p>' +
        bonusLine +
        '<p class="quote">棋導ロボット「' + (win ? 'お見事でした！ 素晴らしい指し回しです。' : '良い対局でした。ぜひまた挑戦してください。') + '」</p>' +
        '<div class="acts">' +
        '<button data-act="again">もう一局指す</button>' +
        '<button data-act="level">レベルを変える</button>' +
        '<button data-act="leave">席を立つ</button>' +
        '</div>';
      resEl.style.display = 'block';
    }
    renderBar();
  }

  function undoTurn() {
    if (!playing || !game || anim || robotThinking) return;
    if (game.history.length === 0) return;
    if (resEl) resEl.style.display = 'none';
    if (promoEl) promoEl.style.display = 'none';
    pendingPromo = null;
    // 後手番の返答を含めて自分の手番まで戻す（最大2手戻し）
    SH.undoMove(game);
    if (game.turn === SH.GOTE && game.history.length > 0) SH.undoMove(game);
    syncPiecesToBoard();
    selectedSq = -1; selectedDrop = 0;
    legalCache = SH.legalMoves(game, game.turn);
    refreshHighlights();
    renderBar();
    COL.toast('一手戻しました（待った）', 2);
  }

  // ---- クリック・ホバーの3Dレイキャスト ----
  function hitSquare(clientX, clientY) {
    if (!lastCam || !boardHitMesh) return { sq: -1, komadai: false, pt: null };
    const cv = document.querySelector('canvas:not(#map)');
    if (!cv) return { sq: -1, komadai: false, pt: null };
    const rect = cv.getBoundingClientRect();
    if (!raycaster) { raycaster = new THREE.Raycaster(); ndc = new THREE.Vector2(); }
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, lastCam);
    const hits = raycaster.intersectObjects([boardHitMesh, komadaiHitSente].filter(Boolean), false);
    if (!hits.length) return { sq: -1, komadai: false, pt: null };
    const h = hits[0];
    const lp = COL.SHIPK && COL.SHIPK.toLocal ? COL.SHIPK.toLocal([h.point.x, h.point.y, h.point.z]) : [h.point.x, h.point.y, h.point.z];
    if (h.object === komadaiHitSente) {
      // 駒台のどの持ち駒に近いか判定
      let bestT = 0, bestD = 0.08;
      for (let i = 0; i < SH.HAND_ORDER.length; i++) {
        const bt = SH.HAND_ORDER[i];
        if (!game.hands[SH.SENTE][bt]) continue;
        const sp = handSlotPos(SH.SENTE, bt);
        const d = Math.hypot(lp[0] - sp[0], lp[2] - sp[2]);
        if (d < bestD) { bestD = d; bestT = bt; }
      }
      return { sq: -1, komadai: true, dropType: bestT, pt: lp };
    }
    const c = Math.round(4 - (lp[0] - CX) / DX);
    const r = Math.round(4 - (lp[2] - CZ) / DZ);
    if (r >= 0 && r < 9 && c >= 0 && c < 9) return { sq: r * 9 + c, komadai: false, pt: lp };
    return { sq: -1, komadai: false, pt: lp };
  }

  function handleBoardClick(e) {
    if (!playing || !game || anim || robotThinking || pendingPromo || game.status !== 'play' || game.turn !== SH.SENTE) return;
    if (e.target && e.target.tagName !== 'CANVAS') return;
    const h = hitSquare(e.clientX, e.clientY);
    if (h.komadai) {
      if (h.dropType > 0) {
        selectedSq = -1;
        selectedDrop = (selectedDrop === h.dropType) ? 0 : h.dropType;
        refreshHighlights(); renderBar();
      }
      return;
    }
    if (h.sq < 0) { selectedSq = -1; selectedDrop = 0; refreshHighlights(); renderBar(); return; }

    // 1) 持ち駒を打つ
    if (selectedDrop > 0) {
      const mv = legalCache.find(function (m) { return m.drop === selectedDrop && m.to === h.sq; });
      if (mv) { executeMove(mv); return; }
      // 自分の盤上駒をクリックしたら持ち駒選択を解除してそちらを選択
      if (game.board[h.sq] > 0) { selectedDrop = 0; selectedSq = h.sq; refreshHighlights(); renderBar(); return; }
      selectedDrop = 0; refreshHighlights(); renderBar(); return;
    }
    // 2) 盤上の駒を動かす
    if (selectedSq >= 0) {
      const cands = legalCache.filter(function (m) { return m.from === selectedSq && m.to === h.sq; });
      if (cands.length === 1) { executeMove(cands[0]); return; }
      if (cands.length === 2) {
        // 成る / 成らない を選ぶポップアップを表示
        const pMv = cands.find(function (m) { return m.promote; });
        const nMv = cands.find(function (m) { return !m.promote; });
        pendingPromo = { promote: pMv, stay: nMv };
        const pName = SH.kanjiOf(pMv.piece + SH.PROM, SH.SENTE);
        const nName = SH.kanjiOf(nMv.piece, SH.SENTE);
        promoEl.innerHTML =
          '<div class="pt">成りますか？</div>' +
          '<div class="pb">' +
          '<button class="yes" data-p="1">成る（' + pName + '）</button>' +
          '<button class="no"  data-p="0">成らない（' + nName + '）</button>' +
          '</div>';
        promoEl.style.display = 'block';
        return;
      }
    }
    // 3) 自分の駒を選択
    if (game.board[h.sq] > 0) {
      selectedSq = (selectedSq === h.sq) ? -1 : h.sq;
      selectedDrop = 0;
    } else {
      selectedSq = -1; selectedDrop = 0;
    }
    refreshHighlights(); renderBar();
  }

  function handleBoardMove(e) {
    if (!playing || !game) return;
    const h = hitSquare(e.clientX, e.clientY);
    if (h.pt) hoverWorld = [h.pt[0], BY, h.pt[2]];
    if (h.sq !== hoverSq) { hoverSq = h.sq; refreshHighlights(); }
  }

  // ================= DOM UI（レベル選択・対局バー・成り選択・結果） =================
  const CSS = `
    #shogiMenu {
      position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(680px, 94vw);
      display: none; z-index: 8; padding: 20px 24px 18px; box-sizing: border-box;
      background: rgba(14, 16, 26, 0.94); color: #f6efe2; border: 1px solid rgba(232, 192, 108, 0.55);
      border-radius: 14px; font-family: "Yu Gothic UI", "Meiryo", sans-serif; box-shadow: 0 18px 50px rgba(0,0,0,0.65);
    }
    #shogiMenu h2 { margin: 0 0 4px; font-size: 24px; color: #f4d38a; letter-spacing: 0.08em; }
    #shogiMenu .sub { margin: 0 0 12px; font-size: 14px; color: #cfd6e0; line-height: 1.5; }
    #shogiMenu button {
      display: block; width: 100%; margin: 8px 0 0; padding: 10px 14px; text-align: left; font: inherit; color: #fff;
      background: rgba(255,255,255,0.06); border: 1px solid rgba(232,192,108,0.28); border-radius: 10px; cursor: pointer;
    }
    #shogiMenu button:hover { background: rgba(232,192,108,0.20); border-color: #f4d38a; }
    #shogiMenu .key { display: inline-block; min-width: 1.5em; margin-right: 8px; border-radius: 4px; background: #f4d38a; color: #1a140c; font-weight: bold; text-align: center; }
    #shogiMenu .rk { float: right; font-size: 13px; color: #9fe8ff; }
    #shogiMenu small { display: block; margin-top: 2px; font-size: 12.5px; color: #c4ccd6; }
    #shogiMenu .close { text-align: center; background: rgba(255,255,255,0.10); margin-top: 12px; }
    #shogiBar {
      position: fixed; left: 50%; top: 6px; transform: translateX(-50%); display: none; z-index: 7;
      padding: 5px 14px; background: rgba(12, 16, 26, 0.78); color: #f6efe2;
      border: 1px solid rgba(232, 192, 108, 0.45); border-radius: 10px;
      font: 13.5px/1.35 "Yu Gothic UI", "Meiryo", sans-serif; min-width: min(820px, 95vw); box-sizing: border-box;
    }
    #shogiBar .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
    #shogiBar .turn { font-size: 15px; font-weight: bold; color: #f4d38a; }
    #shogiBar .turn.ai { color: #7ceeff; }
    #shogiBar .turn.chk { color: #ff6b72; }
    #shogiBar .btns { display: flex; gap: 6px; }
    #shogiBar button {
      padding: 4px 10px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.28); cursor: pointer;
      background: rgba(255,255,255,0.10); color: #fff; font: 12.5px "Yu Gothic UI", sans-serif;
    }
    #shogiBar button:hover { background: rgba(232,192,108,0.28); }
    #shogiHands {
      position: fixed; left: 50%; bottom: 8px; transform: translateX(-50%); display: none; z-index: 7;
      padding: 5px 14px; background: rgba(12, 16, 26, 0.78); color: #f6efe2;
      border: 1px solid rgba(232, 192, 108, 0.42); border-radius: 10px;
      font: 13px/1.35 "Yu Gothic UI", "Meiryo", sans-serif; min-width: min(680px, 92vw); box-sizing: border-box;
    }
    #shogiHands .hands { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    #shogiHands .hchip {
      padding: 3px 9px; border-radius: 6px; border: 1px solid rgba(244,211,138,0.45);
      background: rgba(244,211,138,0.14); color: #ffe7b0; font-weight: bold; cursor: pointer;
    }
    #shogiHands .hchip.sel { background: #f4d38a; color: #1b130a; border-color: #fff; }
    #shogiHands .hchip.gote { background: rgba(124,238,255,0.12); border-color: rgba(124,238,255,0.35); color: #b8f4ff; cursor: default; }
    #shogiPromo {
      position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%); display: none; z-index: 9;
      padding: 16px 22px; background: rgba(14, 16, 26, 0.95); color: #fff;
      border: 2px solid #f4d38a; border-radius: 12px; text-align: center; box-shadow: 0 12px 40px rgba(0,0,0,0.7);
    }
    #shogiPromo .pt { font-size: 18px; font-weight: bold; color: #f4d38a; margin-bottom: 12px; }
    #shogiPromo .pb { display: flex; gap: 12px; }
    #shogiPromo button { padding: 10px 18px; border-radius: 8px; border: 0; font-size: 16px; font-weight: bold; cursor: pointer; }
    #shogiPromo .yes { background: #d63228; color: #fff; }
    #shogiPromo .yes:hover { background: #ef4236; }
    #shogiPromo .no  { background: #3b4a62; color: #fff; }
    #shogiPromo .no:hover  { background: #4d607e; }
    #shogiResult {
      position: fixed; left: 50%; top: 52%; transform: translate(-50%, -50%); display: none; z-index: 9;
      padding: 20px 28px; background: rgba(12, 16, 26, 0.94); color: #f6efe2; text-align: center;
      border: 2px solid #f4d38a; border-radius: 14px; min-width: 340px; box-shadow: 0 16px 50px rgba(0,0,0,0.75);
    }
    #shogiResult h3 { margin: 0 0 8px; font-size: 24px; color: #ffd85c; }
    #shogiResult .rw { color: #7effb2; font-weight: bold; margin: 8px 0; font-size: 16px; }
    #shogiResult .quote { color: #b9e8ff; font-size: 14px; margin: 8px 0 14px; }
    #shogiResult .acts { display: flex; gap: 10px; justify-content: center; }
    #shogiResult button { padding: 9px 16px; border-radius: 8px; border: 1px solid rgba(244,211,138,0.5); background: rgba(255,255,255,0.10); color: #fff; cursor: pointer; font-size: 15px; }
    #shogiResult button:hover { background: rgba(244,211,138,0.28); }
  `;

  function ensureUI() {
    if (uiBuilt || typeof document === 'undefined') return;
    uiBuilt = true;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);

    menuEl = document.createElement('div'); menuEl.id = 'shogiMenu';
    document.body.appendChild(menuEl);
    menuEl.addEventListener('click', function (e) {
      e.stopPropagation();
      const b = e.target.closest ? e.target.closest('button') : null;
      if (!b) return;
      const lv = parseInt(b.getAttribute('data-lv'), 10);
      if (lv >= 1 && lv <= 5) startMatch(lv);
      else if (b.getAttribute('data-act') === 'close') closeAll();
    });

    barEl = document.createElement('div'); barEl.id = 'shogiBar';
    document.body.appendChild(barEl);
    barEl.addEventListener('click', function (e) {
      e.stopPropagation();
      const b = e.target.closest ? e.target.closest('button') : null;
      if (!b) return;
      const act = b.getAttribute('data-act');
      if (act === 'undo') undoTurn();
      else if (act === 'cam') setCamPreset(camPresetIdx + 1, false);
      else if (act === 'resign') {
        if (game && game.status === 'play' && !anim) { game.status = 'gote_win'; onGameFinished(); }
      } else if (act === 'level') {
        openMenu();
      } else if (act === 'leave') {
        closeAll();
      }
    });

    handsEl = document.createElement('div'); handsEl.id = 'shogiHands';
    document.body.appendChild(handsEl);
    handsEl.addEventListener('click', function (e) {
      e.stopPropagation();
      const b = e.target.closest ? e.target.closest('button') : null;
      if (!b) return;
      const drop = parseInt(b.getAttribute('data-drop'), 10);
      if (drop >= 1 && drop <= 7 && !anim && !robotThinking && game && game.turn === SH.SENTE && game.status === 'play') {
        selectedSq = -1;
        selectedDrop = (selectedDrop === drop) ? 0 : drop;
        refreshHighlights(); renderBar();
      }
    });

    promoEl = document.createElement('div'); promoEl.id = 'shogiPromo';
    document.body.appendChild(promoEl);
    promoEl.addEventListener('click', function (e) {
      e.stopPropagation();
      const b = e.target.closest ? e.target.closest('button') : null;
      if (!b || !pendingPromo) return;
      const yes = b.getAttribute('data-p') === '1';
      executeMove(yes ? pendingPromo.promote : pendingPromo.stay);
    });

    resEl = document.createElement('div'); resEl.id = 'shogiResult';
    document.body.appendChild(resEl);
    resEl.addEventListener('click', function (e) {
      e.stopPropagation();
      const b = e.target.closest ? e.target.closest('button') : null;
      if (!b) return;
      const act = b.getAttribute('data-act');
      if (act === 'again') startMatch(game ? game.level : 1);
      else if (act === 'level') openMenu();
      else if (act === 'leave') closeAll();
    });

    window.addEventListener('mousedown', function (e) {
      if (!playing) return;
      if (e.button === 0) handleBoardClick(e);
      else if ((e.button === 2 || e.button === 1) && (!e.target || e.target.tagName === 'CANVAS')) {
        camDrag = true; camLastX = e.clientX; camLastY = e.clientY;
        e.preventDefault();
      }
    });
    window.addEventListener('mouseup', function (e) {
      if (e.button === 2 || e.button === 1) camDrag = false;
    });
    window.addEventListener('mousemove', function (e) {
      if (!playing) return;
      if (camDrag) {
        const dx = e.clientX - camLastX, dy = e.clientY - camLastY;
        camLastX = e.clientX; camLastY = e.clientY;
        camTgtYaw += dx * 0.0075;
        camTgtPitch += dy * 0.0065;
        clampCamTarget();
        return;
      }
      handleBoardMove(e);
    });
    window.addEventListener('wheel', function (e) {
      if (!playing || menuOpen) return;
      if (e.target && e.target.tagName !== 'CANVAS') return;
      e.preventDefault();
      camTgtDist += (e.deltaY > 0 ? 0.08 : -0.08);
      clampCamTarget();
    }, { passive: false });
    window.addEventListener('keyup', function (e) { camKeys[e.code] = false; });
    window.addEventListener('blur', function () { camDrag = false; for (const k in camKeys) camKeys[k] = false; });
  }

  function renderMenu() {
    ensureUI();
    const wins = (COL.save && COL.save.shogiWins) || {};
    const h = [];
    h.push('<h2>将棋対局 ― 棋導ロボット「キドウ」</h2>');
    h.push('<p class="sub">「ようこそ和モダン将棋サロンへ。お好みの強さをお選びください。盤面ではあなたと私の手が駒を指す様子をご覧いただけます。」</p>');
    SH.LEVELS.forEach(function (L) {
      const w = wins[L.lv] || 0;
      h.push('<button data-lv="' + L.lv + '"><span class="key">' + L.lv + '</span><b>' + L.name + '</b>' +
        '<span class="rk">' + L.rank + ' ／ 賞金 ' + COL.fmtCr(L.reward) + (w ? ' ★' + w + '勝' : '') + '</span>' +
        '<small>' + L.desc + '</small></button>');
    });
    h.push('<button data-act="close" class="close">やめる（Esc）</button>');
    menuEl.innerHTML = h.join('');
  }

  function renderBar() {
    if (!barEl || !game) return;
    const lv = SH.LEVELS[(game.level || 1) - 1];
    const chk = game.status === 'play' && SH.inCheck(game, game.turn);
    let turnText = '', turnCls = 'turn';
    if (game.status === 'sente_win') { turnText = '終局：あなたの勝利！'; }
    else if (game.status === 'gote_win') { turnText = '終局：棋導ロボットの勝利'; turnCls += ' ai'; }
    else if (robotThinking || (anim && anim.side === SH.GOTE)) { turnText = '棋導ロボット（後手・Lv.' + lv.lv + '）思考・着手中…'; turnCls += ' ai'; }
    else if (anim && anim.side === SH.SENTE) { turnText = 'あなた（先手）着手中…'; }
    else { turnText = (chk ? '【王手！】 ' : '') + 'あなた（先手）の手番 ― 駒をクリックして指してください'; if (chk) turnCls += ' chk'; }

    const lastStr = game.lastMove ? (game.moveNum + '手目 ' + game.lastMove.label) : '対局開始';
    // 持ち駒チップ（先手クリック可能・後手表示）
    const sChips = [], gChips = [];
    SH.HAND_ORDER.forEach(function (bt) {
      const ns = game.hands[SH.SENTE][bt], ng = game.hands[SH.GOTE][bt];
      if (ns > 0) sChips.push('<button class="hchip' + (selectedDrop === bt ? ' sel' : '') + '" data-drop="' + bt + '">' + SH.kanjiOf(bt, SH.SENTE) + (ns > 1 ? '×' + ns : '') + '</button>');
      if (ng > 0) gChips.push('<span class="hchip gote">' + SH.kanjiOf(bt, SH.GOTE) + (ng > 1 ? '×' + ng : '') + '</span>');
    });

    barEl.innerHTML =
      '<div class="row">' +
        '<div><span class="' + turnCls + '">' + turnText + '</span>　<span style="color:#cfd6e0">' + lv.name + ' ／ ' + lastStr + '</span></div>' +
        '<div class="btns">' +
          '<button data-act="cam">視点: ' + CAM_PRESETS[camPresetIdx].name + ' (C)</button>' +
          '<button data-act="undo">待った (Z)</button>' +
          '<button data-act="resign">投了</button>' +
          '<button data-act="level">レベル変更</button>' +
          '<button data-act="leave">席を立つ (Esc)</button>' +
        '</div>' +
      '</div>';
    if (handsEl) {
      handsEl.innerHTML =
        '<div class="hands">' +
          '<span style="color:#f4d38a;font-size:12.5px">あなたの持ち駒:</span>' + (sChips.length ? sChips.join('') : '<span style="color:#8f9aa8;font-size:12.5px">なし</span>') +
          '<span style="margin:0 auto;color:#aab8c8;font-size:11.5px">右ドラッグ・WASD/矢印: 角度変更 ／ ホイール: ズーム ／ C: 視点切替 ／ R: リセット</span>' +
          '<span style="color:#7ceeff;font-size:12.5px">棋導の持ち駒:</span>' + (gChips.length ? gChips.join('') : '<span style="color:#8f9aa8;font-size:12.5px">なし</span>') +
        '</div>';
    }
  }

  function openMenu() {
    ensureUI();
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    robotThinking = false; anim = null; pendingPromo = null;
    if (promoEl) promoEl.style.display = 'none';
    if (resEl) resEl.style.display = 'none';
    menuOpen = true;
    renderMenu();
    menuEl.style.display = 'block';
    if (document.exitPointerLock) document.exitPointerLock();
  }

  function startMatch(lv) {
    ensureUI();
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    menuOpen = false;
    playing = true;
    menuEl.style.display = 'none';
    resEl.style.display = 'none';
    promoEl.style.display = 'none';
    barEl.style.display = 'block';
    if (handsEl) handsEl.style.display = 'block';

    game = SH.createGame(lv);
    selectedSq = -1; selectedDrop = 0; hoverSq = -1; pendingPromo = null;
    robotThinking = false; anim = null; camDrag = false;
    for (const k in camKeys) camKeys[k] = false;
    setCamPreset(0, true);
    legalCache = SH.legalMoves(game, SH.SENTE);
    syncPiecesToBoard();

    // 人間の手・ヒューマノイドロボットの手を盤の両端に構えて表示（肩→肘→手首IK連動）
    const shH = [CX - 0.36, BY + 0.30, CZ - 1.06];
    const shR = [CX + 0.215, FL1 + 1.08, CZ + 0.86];
    if (humanHand) {
      const p0 = restPos(SH.SENTE);
      humanHand.root.position.set(p0[0], p0[1], p0[2]);
      humanHand.setPose(0, 0, 0);
      humanHand.updateArm(shH);
      humanHand.root.visible = humanHand.armGrp.visible = true;
    }
    if (robotHand) {
      const p1 = restPos(SH.GOTE);
      robotHand.root.position.set(p1[0], p1[1], p1[2]);
      robotHand.setPose(0, 0, 0);
      robotHand.updateArm(shR);
      robotHand.root.visible = robotHand.armGrp.visible = true;
    }
    refreshHighlights();
    renderBar();
    if (COL.SHIP) COL.SHIP.mode = 'shogi';
    if (document.exitPointerLock) document.exitPointerLock();
  }

  function closeAll() {
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    const wasPlaying = playing;
    menuOpen = false; playing = false; robotThinking = false; anim = null; pendingPromo = null; camDrag = false;
    for (const k in camKeys) camKeys[k] = false;
    if (menuEl) menuEl.style.display = 'none';
    if (barEl) barEl.style.display = 'none';
    if (handsEl) handsEl.style.display = 'none';
    if (promoEl) promoEl.style.display = 'none';
    if (resEl) resEl.style.display = 'none';
    if (humanHand) humanHand.root.visible = humanHand.armGrp.visible = false;
    if (robotHand) robotHand.root.visible = robotHand.armGrp.visible = false;
    refreshHighlights();
    if (COL.SHIP && COL.SHIP.mode === 'shogi') {
      COL.SHIP.mode = 'walk';
      COL.SHIP.w.p = [CX, FL1 + 0.02, CZ - 1.55];
      COL.SHIP.w.yaw = 0; COL.SHIP.w.pitch = -0.18;
    }
    if (wasPlaying || typeof document !== 'undefined') {
      const cv = document.querySelector('canvas:not(#map)');
      try { const r = cv && cv.requestPointerLock ? cv.requestPointerLock() : null; if (r && r.catch) r.catch(function () {}); } catch (e) {}
    }
  }

  // ================= 公開 API（starship.js / ship_build.js から呼ぶ） =================
  SG.build = buildSalon;
  SG.openMenu = openMenu;
  SG.startMatch = startMatch;
  SG.close = closeAll;
  SG.isActive = function () { return menuOpen || playing; };
  SG.isPlaying = function () { return playing; };
  SG.debugDemoMove = function () {
    if (!playing || !game || anim) return;
    const mv = SH.legalMoves(game, game.turn).find(function (m) { return m.from === 6 * 9 + 2 && m.to === 5 * 9 + 2; }) || SH.legalMoves(game, game.turn)[0];
    if (mv) executeMove(mv);
  };
  SG.robotAnimState = function () {
    return { active: playing, thinking: robotThinking, robotMoving: !!(anim && anim.side === SH.GOTE) };
  };

  SG.setCameraAngle = function (yaw, pitch, dist, instant) {
    if (yaw !== undefined) camTgtYaw = yaw;
    if (pitch !== undefined) camTgtPitch = pitch;
    if (dist !== undefined) camTgtDist = dist;
    clampCamTarget();
    if (instant) { camYaw = camTgtYaw; camPitch = camTgtPitch; camDist = camTgtDist; }
  };
  SG.setCameraPreset = setCamPreset;
  SG.getCameraAngle = function () { return { yaw: camYaw, pitch: camPitch, dist: camDist, preset: camPresetIdx }; };

  SG.handleKey = function (e) {
    if (!menuOpen && !playing) return false;
    if (menuOpen) {
      if (e.repeat) return true;
      const m = /^(Digit|Numpad)([1-5])$/.exec(e.code);
      if (m) startMatch(parseInt(m[2], 10));
      else if (e.code === 'Escape' || e.code === 'KeyE') closeAll();
      return true;
    }
    camKeys[e.code] = true;
    if (e.repeat) return true;
    if (e.code === 'Escape') { closeAll(); return true; }
    if (e.code === 'KeyZ') { undoTurn(); return true; }
    if (e.code === 'KeyC') { setCamPreset(camPresetIdx + 1, false); return true; }
    if (e.code === 'KeyR') { setCamPreset(0, false); return true; }
    return true;
  };

  // 対局中の専用カメラ（右ドラッグ・WASD/矢印・ホイール・Cプリセットで自由に回転・仰角・ズーム可能！）
  SG.camera = function (camera, toW, upW) {
    lastCam = camera;
    const topK = Math.max(0, Math.min(1, (camPitch - 0.85) / 0.55));
    const tx = CX;
    const ty = BY + 0.08 * (1 - topK);
    const tz = CZ + 0.14 * (1 - topK);
    const cp = Math.cos(camPitch), sp = Math.sin(camPitch);
    const sy = Math.sin(camYaw), cy = Math.cos(camYaw);
    const eye = toW([tx + sy * cp * camDist, ty + sp * camDist, tz - cy * cp * camDist]);
    const tgt = toW([tx, ty, tz]);
    camera.position.set(eye[0], eye[1], eye[2]);
    camera.up.set(upW[0], upW[1], upW[2]);
    camera.lookAt(tgt[0], tgt[1], tgt[2]);
    return 0.04; // 近接クリッピング near = 4cm（手や駒が絶対に欠けない）
  };

  // 毎フレームのアニメーション更新
  SG.update = function (dt, t) {
    animT = t;
    if (!playing) return;
    // キーボード（WASD・矢印・Q/E）での滑らかな視点回転＆ズーム
    const yawIn   = (camKeys.KeyD || camKeys.ArrowRight ? 1 : 0) - (camKeys.KeyA || camKeys.ArrowLeft ? 1 : 0);
    const pitchIn = (camKeys.KeyW || camKeys.ArrowUp ? 1 : 0) - (camKeys.KeyS || camKeys.ArrowDown ? 1 : 0);
    const zoomIn  = (camKeys.KeyE ? 1 : 0) - (camKeys.KeyQ ? 1 : 0);
    if (yawIn || pitchIn || zoomIn) {
      camTgtYaw -= yawIn * 1.45 * dt;
      camTgtPitch += pitchIn * 1.15 * dt;
      camTgtDist += zoomIn * 0.75 * dt;
      clampCamTarget();
    }
    // 角度の最短経路スムーズ補間
    let dy = camTgtYaw - camYaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    const kCam = Math.min(1, dt * 11);
    camYaw += dy * kCam;
    camPitch += (camTgtPitch - camPitch) * kCam;
    camDist += (camTgtDist - camDist) * kCam;
    if (anim) {
      stepMoveAnim(dt);
    } else {
      // 待機中の両手：人間の手はカーソルに合わせて穏やかに構え、ロボットの手は静かに呼吸＆思考時に発光
      if (humanHand && humanHand.root.visible) {
        const rp = restPos(SH.SENTE);
        const tx = rp[0] + Math.max(-0.14, Math.min(0.14, (hoverWorld[0] - CX) * 0.22));
        const tz = rp[2] + Math.max(-0.04, Math.min(0.10, (hoverWorld[2] - CZ + 0.25) * 0.14));
        const ty = rp[1] + Math.sin(t * 2.2) * 0.006;
        humanHand.root.position.x += (tx - humanHand.root.position.x) * Math.min(1, dt * 6);
        humanHand.root.position.y += (ty - humanHand.root.position.y) * Math.min(1, dt * 6);
        humanHand.root.position.z += (tz - humanHand.root.position.z) * Math.min(1, dt * 6);
        humanHand.setPose(selectedSq >= 0 || selectedDrop > 0 ? 0.35 : 0.06, 0, 0);
      }
      if (robotHand && robotHand.root.visible) {
        const rp = restPos(SH.GOTE);
        const wobble = robotThinking ? Math.sin(t * 5.0) * 0.012 : Math.sin(t * 1.8 + 1.0) * 0.005;
        robotHand.root.position.x += (rp[0] + wobble - robotHand.root.position.x) * Math.min(1, dt * 5);
        robotHand.root.position.y += (rp[1] + Math.sin(t * 2.4) * 0.006 - robotHand.root.position.y) * Math.min(1, dt * 5);
        robotHand.root.position.z += (rp[2] - robotHand.root.position.z) * Math.min(1, dt * 5);
        robotHand.setPose(robotThinking ? 0.25 + 0.15 * Math.sin(t * 4.5) : 0.08, 0, 0);
      }
    }
    // 両手の肩→肘→手首 2関節IKを毎フレーム同期（絶対に浮かない＆ロボットの右肩と自然連結！）
    if (humanHand && humanHand.root.visible) humanHand.updateArm([CX - 0.36, BY + 0.30, CZ - 1.06]);
    if (robotHand && robotHand.root.visible) robotHand.updateArm([CX + 0.215, FL1 + 1.08, CZ + 0.86]);
    // 王手ハイライトの脈動
    if (hiCheck && hiCheck.visible) hiCheck.material.opacity = 0.35 + 0.30 * (0.5 + 0.5 * Math.sin(t * 7.0));
  };
})();
