// 宇宙船アクアリス号: 買う・乗る・船の中を歩く/泳ぐ・操縦する・ワープする・採掘艇で掘る・入港して売る
//  - 宇宙港ドックの壁ぎわ（周方向 112.5°、軸方向 -510〜-880m）に停泊している。ガラスの球の後ろで E を押して買う / 乗る
//  - 船の中は船の座標で動く（重力は船の床の向き）。ガラスの球の海では泳げる・潜れる。ビーチの奥の自動ドアから本体の1階へ。エレベーターで2階へ
//  - 2階: 操縦席（ドックを出る・コロニーへ入港する・自由に飛ぶ）、星図（ワープの行き先。ワープドライブが要る）
//  - 1階の格納庫: 採掘艇で出撃して掘り、母船に戻ると貨物室へ移す。コロニーのドックに入港すると全部売れる
//  - 開発者モードでは、船の中でも飛べる（Space 二回押し か F）
//  - 形と見た目は js/ship_build.js、宙域の景色・隕石・敵は js/ship_space.js
(function () {
  'use strict';
  const COL = window.COL, V = COL.V, ECON = COL.ECON, SK = COL.SHIPK, SS = COL.SHIPS, TAU = Math.PI * 2;
  const PLN = COL.PLANET, PF = COL.PFLY;          // 惑星（js/planet.js）と、採掘艇の飛び方・惑星を歩く（js/planet_fly.js）
  const DL = COL.DOCK_LEN;
  const clamp = function (x, a, b) { return Math.min(b, Math.max(a, x)); };
  const smooth = function (a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const ease = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

  // ---- 停泊の位置と向き ----
  const DOCK_TH = 112.5 * Math.PI / 180, DOCK_R0 = 262, DOCK_Z = -640;
  const DOCK_P = [DOCK_R0 * Math.cos(DOCK_TH), DOCK_R0 * Math.sin(DOCK_TH), DOCK_Z];
  const DOCK_Y = [-Math.cos(DOCK_TH), -Math.sin(DOCK_TH), 0], DOCK_Zv = [0, 0, -1], DOCK_X = V.cross(DOCK_Y, DOCK_Zv);
  const AXIS_P = [0, 0, DOCK_Z], OUT_P = [0, 0, -1900], ARRIVE_P = [0, 0, -2700];
  const BOARD_L = [0, SK.SYC, SK.Z_STERN - 8];   // 乗り場（船の座標。ガラスの球のすぐ後ろ）
  const HANGAR_L = [0, 6, SK.Z_BOW + 90];       // 大型重採掘艦の出入り口（船の座標。船首の前。追いかけるカメラが船の中に入らない距離）
  const qFrom = function (X, Y, Z) {
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(X[0], X[1], X[2]), new THREE.Vector3(Y[0], Y[1], Y[2]), new THREE.Vector3(Z[0], Z[1], Z[2]));
    return new THREE.Quaternion().setFromRotationMatrix(m);
  };
  const Q_DOCK = qFrom(DOCK_X, DOCK_Y, DOCK_Zv), Q_STD = qFrom([-1, 0, 0], [0, 1, 0], [0, 0, -1]);
  // space.js と同じ向きの決め方（yaw 0・pitch 0 で前が -z、上が +y）
  function basis(yaw, pitch) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const f = [cp * sy, sp, -cp * cy], r = [cy, 0, sy];
    return { f: f, r: r, u: V.cross(r, f) };
  }

  // ---- 状態 ----
  const S = COL.SHIP = {
    mode: 'walk', region: 0, docked: true, P: DOCK_P.slice(), q: Q_DOCK.clone(), vel: [0, 0, 0], hyaw: 0, hpitch: 0,
    w: { p: [0, 2.02, 34], v: [0, 0, 0], yaw: Math.PI, pitch: 0, swim: false, fly: false },
    doorK: 0, auto: null, craft: null, foot: null, seed: 1, hold: {}, t: 0, warpK: 0,
  };
  COL.aboard = false;
  let mainScene = null, root = null, X = DOCK_X.slice(), Y = DOCK_Y.slice(), Z = DOCK_Zv.slice();
  const M = new THREE.Matrix4(), Minv = new THREE.Matrix4(), _m = new THREE.Matrix4();
  function updateMatrix() {
    _m.makeRotationFromQuaternion(S.q);
    const e = _m.elements;
    X = [e[0], e[1], e[2]]; Y = [e[4], e[5], e[6]]; Z = [e[8], e[9], e[10]];
    M.set(X[0], Y[0], Z[0], S.P[0], X[1], Y[1], Z[1], S.P[1], X[2], Y[2], Z[2], S.P[2], 0, 0, 0, 1);
    Minv.copy(M).invert();
    if (root) { root.matrix.copy(M); root.matrixWorldNeedsUpdate = true; }
  }
  const toW = function (l) { return [S.P[0] + X[0] * l[0] + Y[0] * l[1] + Z[0] * l[2], S.P[1] + X[1] * l[0] + Y[1] * l[1] + Z[1] * l[2], S.P[2] + X[2] * l[0] + Y[2] * l[1] + Z[2] * l[2]]; };
  const dirW = function (l) { return [X[0] * l[0] + Y[0] * l[1] + Z[0] * l[2], X[1] * l[0] + Y[1] * l[1] + Z[1] * l[2], X[2] * l[0] + Y[2] * l[1] + Z[2] * l[2]]; };
  const toL = function (w) { const d = V.sub(w, S.P); return [V.dot(d, X), V.dot(d, Y), V.dot(d, Z)]; };
  const dirL = function (w) { return [V.dot(w, X), V.dot(w, Y), V.dot(w, Z)]; };
  SK.toWorld = toW; SK.toLocal = toL;

  // ---- 船体の外側にはめり込まない（船の座標 lp を外へ押し出す。m: 余裕）。押したら true ----
  //  ガラスの球と本体をつないだ殻と、両わきのエンジン（形は js/ship_build.js）
  const hullPush = function (lp, m) { return SK.hullPush(lp, m); };
  // ドックの中のプレイヤーや採掘船（ワールド座標 pos）を、停泊中の船体から押し出す
  COL.shipPushOut = function (pos, m) {
    if (COL.aboard || S.region !== 0 || !root) return false;
    if (V.len(V.sub(pos, S.P)) > 420) return false;
    const lp = toL(pos);
    if (!hullPush(lp, m || 1)) return false;
    const w = toW(lp);
    pos[0] = w[0]; pos[1] = w[1]; pos[2] = w[2];
    return true;
  };

  // ================= 画面の部品（目印・星図） =================
  let hudEl = null, marks = {}, mapEl = null, mapOpen = false, mouseL = false, mouseR = false, keyF = false, keyG = false;
  function mkMark(color) {
    const el = document.createElement('div');
    el.className = 'mark'; el.style.color = color;
    document.body.appendChild(el);
    return el;
  }
  const _v = new THREE.Vector3();
  function mark(el, wp, label, camera) {
    _v.set(wp[0], wp[1], wp[2]).applyMatrix4(camera.matrixWorldInverse);
    const behind = _v.z > 0;
    _v.applyMatrix4(camera.projectionMatrix);
    let x = _v.x, y = _v.y;
    if (behind) { x = -x; y = -y; }
    const mm = Math.max(Math.abs(x), Math.abs(y));
    if (behind || mm > 0.9) { const k = 0.9 / (mm || 1); x *= k; y *= k; }
    el.style.display = 'block';
    el.style.left = ((x * 0.5 + 0.5) * 100).toFixed(2) + '%';
    el.style.top = ((-y * 0.5 + 0.5) * 100).toFixed(2) + '%';
    el.textContent = label;
  }
  const hideMarks = function () { for (const k in marks) { if (Array.isArray(marks[k])) marks[k].forEach(function (e) { e.style.display = 'none'; }); else marks[k].style.display = 'none'; } };
  const km = function (d) { return d < 1000 ? Math.round(d / 10) * 10 + ' m' : (d / 1000).toFixed(1) + ' km'; };
  const CSS = `
    #starmap { position: fixed; left: 50%; top: 50%; transform: translate(-50%, -50%); width: min(760px, 94vw); max-height: 90vh; overflow-y: auto; display: none; z-index: 6;
      padding: 18px 22px; box-sizing: border-box; background: rgba(6, 12, 26, 0.92); color: #eef4fb; border: 1px solid rgba(120, 200, 255, 0.35); border-radius: 14px; font-size: 15px; }
    #starmap h2 { margin: 0 0 4px; font-size: 22px; letter-spacing: 0.08em; color: #9fe8ff; }
    #starmap .sub { margin: 0 0 10px; color: #b9c6d4; font-size: 13px; white-space: pre-line; }
    #starmap button { display: block; width: 100%; margin: 8px 0 0; padding: 10px 14px; text-align: left; font: inherit; color: #fff; cursor: pointer;
      background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.18); border-radius: 10px; line-height: 1.5; }
    #starmap button:hover { background: rgba(120, 200, 255, 0.16); }
    #starmap button.off { opacity: 0.45; cursor: default; }
    #starmap button.here { border-color: #9fe8ff; }
    #starmap .key { display: inline-block; min-width: 1.5em; margin-right: 8px; border-radius: 4px; background: #9fe8ff; color: #102030; font-weight: bold; text-align: center; }
    #starmap small { display: block; color: #b9c6d4; font-size: 13px; }
    #starmap .danger { color: #ff9a9a; }
    #starmap .buy { background: rgba(230, 194, 122, 0.18); border-color: #e6c27a; }
    #starmap .close { text-align: center; background: rgba(255, 255, 255, 0.1); }`;
  function buildUI() {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    hudEl = document.getElementById('shiphud');
    marks.ship = mkMark('#9fe8ff'); marks.board = mkMark('#e6c27a'); marks.rare = mkMark('#e2b0ff'); marks.cross = mkMark('#ffffff');
    marks.cross.style.background = 'none'; marks.cross.style.fontSize = '22px';
    marks.enemy = [0, 1, 2, 3].map(function () { return mkMark('#ff8a8a'); });
    marks.planets = [0, 1, 2, 3].map(function () { return mkMark('#b8f0c8'); });       // 惑星（宇宙を飛んでいるとき）
    marks.craft = mkMark('#e6c27a');                                                  // 惑星を歩いているとき: 自分の船
    mapEl = document.createElement('div'); mapEl.id = 'starmap';
    document.body.appendChild(mapEl);
    mapEl.addEventListener('click', function (e) {
      e.stopPropagation();
      const b = e.target.closest ? e.target.closest('button') : null;
      if (!b) return;
      const a = b.getAttribute('data-act');
      if (a === 'close') closeMap();
      else if (a === 'warp') buyWarp();
      else if (a === 'go') chooseDest(parseInt(b.getAttribute('data-k'), 10));
    });
    document.addEventListener('mousedown', function (e) { if (e.button === 0) mouseL = true; if (e.button === 2) mouseR = true; });
    document.addEventListener('mouseup', function (e) { if (e.button === 0) mouseL = false; if (e.button === 2) mouseR = false; });
    document.addEventListener('contextmenu', function (e) { if (COL.aboard) e.preventDefault(); });
    window.addEventListener('keydown', function (e) { if (e.code === 'KeyF') keyF = true; if (e.code === 'KeyG') keyG = true; });
    window.addEventListener('keyup', function (e) { if (e.code === 'KeyF') keyF = false; if (e.code === 'KeyG') keyG = false; });
    window.addEventListener('blur', function () { mouseL = mouseR = keyF = keyG = false; });
  }
  const canvasEl = function () { return document.querySelector('canvas:not(#map)'); };
  function openMap() {
    mapOpen = true; renderMap(); mapEl.style.display = 'block';
    if (document.exitPointerLock) document.exitPointerLock();
  }
  function closeMap() {
    mapOpen = false; mapEl.style.display = 'none';
    const c = canvasEl();
    try { const r = c && c.requestPointerLock ? c.requestPointerLock() : null; if (r && r.catch) r.catch(function () {}); } catch (e) {}
  }
  // その宙域の、降りられる惑星（js/planet.js）。降りたことのある惑星には ✓
  function planetsText(k) {
    const defs = PLN.CATALOG[k];
    if (!defs) return '';
    const vis = COL.save.planetsVisited || {};
    return '<small>降りられる惑星: ' + defs.map(function (d, i) { return (vis[k + ':' + i] ? '✓ ' : '') + d.name + '（' + PLN.TYPES[d.type].label + '・半径 ' + Math.round(d.R / 1000) + ' km）'; }).join('・') + '</small>';
  }
  function itemsText(R) {
    if (!R.ores.length) return '';
    return R.ores.map(function (o) { return o.name + '（' + COL.fmtCr(o.value) + '）'; }).join('・') + '　★ ' + R.rare.name + '（' + COL.fmtCr(R.rare.value) + '）';
  }
  function renderMap() {
    const sv = COL.save, h = [];
    h.push('<h2>星図 ― 行き先を選ぶ</h2>');
    const n = COL.holdCount(S.hold), val = COL.holdValue(S.hold);
    h.push('<p class="sub">所持金 ' + COL.fmtCr(sv.money) + '　／　貨物室 ' + n + ' / ' + ECON.SHIP_HOLD + '（売値の見込み ' + COL.fmtCr(val) + '。コロニーのドックに入港すると売れます）' +
           (sv.warpOwned ? '\nワープドライブ: 取り付け済み' : '\nワープドライブが無いので、まだコロニーの外の宙域へは行けません') + '</p>');
    if (!sv.warpOwned) {
      const lack = ECON.WARP_PRICE - sv.money;
      h.push('<button data-act="warp" class="buy' + (lack > 0 ? ' off' : '') + '"><span class="key">B</span><b>ワープドライブを取り付ける（' + COL.fmtCr(ECON.WARP_PRICE) + '）</b>' +
             '<small>' + (lack > 0 ? 'あと ' + COL.fmtCr(lack) + ' 足りません。宇宙港の採掘船で稼げます' : '取り付けると、下の宙域へワープできるようになります') + '</small></button>');
    }
    ECON.REGIONS.forEach(function (R, k) {
      const here = S.region === k, locked = k > 0 && !sv.warpOwned, poor = k > 0 && sv.money < R.fuel;
      const tag = here ? '（いまここ）' : locked ? '（ワープドライブが必要）' : poor ? '（燃料代が足りません）' : '';
      h.push('<button data-act="go" data-k="' + k + '" class="' + (here ? 'here ' : '') + (locked || poor || (here && k > 0) ? 'off' : '') + '"><span class="key">' + k + '</span><b>' + R.name + '</b>' + tag +
             '<small>' + R.desc + '</small>' +
             (k > 0 ? '<small>採れる物: ' + itemsText(R) + '</small>' + planetsText(k) + '<small>ワープの燃料代 ' + COL.fmtCr(R.fuel) + (R.enemies ? '　<span class="danger">⚠ 宇宙人の船 ' + R.enemies + ' 機</span>' : '　敵なし') + '</small>'
                    : '<small>' + (here && S.docked ? 'ドックに停泊中です' : here ? '選ぶと自動でドックへ入港します' : 'ワープして帰り、自動でドックへ入港します') + '</small>') + '</button>');
    });
    h.push('<button data-act="close" class="close">とじる（Esc）</button>');
    mapEl.innerHTML = h.join('');
  }
  COL.shipMenuOpen = function () { return mapOpen || !!(COL.SHIP_SHOGI && COL.SHIP_SHOGI.isActive()); };
  // 星図・将棋メニュー/対局を開いている間のキー（app.js から先に呼ぶ）。使ったら true
  COL.shipKey = function (e) {
    if (COL.SHIP_SHOGI && COL.SHIP_SHOGI.handleKey(e)) return true;
    if (!mapOpen) return false;
    if (e.repeat) return true;
    const m = /^(Digit|Numpad)(\d)$/.exec(e.code);
    if (m) chooseDest(parseInt(m[2], 10));
    else if (e.code === 'KeyB') buyWarp();
    else if (e.code === 'Escape' || e.code === 'KeyE') closeMap();
    return true;
  };
  function buyWarp() {
    const sv = COL.save;
    if (sv.warpOwned) return;
    if (sv.money < ECON.WARP_PRICE) { COL.toast('ワープドライブには ' + COL.fmtCr(ECON.WARP_PRICE) + ' 必要です（あと ' + COL.fmtCr(ECON.WARP_PRICE - sv.money) + '）', 4); return; }
    sv.money -= ECON.WARP_PRICE; sv.warpOwned = true;
    SK.setWarpHolo(true);
    COL.storeSave();
    if (COL.sfx) COL.sfx('warp', 0);
    COL.toast('ワープドライブを取り付けました！\n星図で行き先を選ぶと、ほかの宙域へワープできます', 6);
    renderMap();
  }
  function chooseDest(k) {
    const R = ECON.REGIONS[k];
    if (!R) return;
    if (S.auto) { COL.toast('いまは移動中です。終わってから選んでください', 3); return; }
    if (k === S.region) {
      if (k === 0 && !S.docked) { closeMap(); startDock(); COL.toast('コロニーのドックへ入港します', 4); }
      return;
    }
    if (k > 0 && !COL.save.warpOwned) { COL.toast('ほかの宙域へ行くには、ワープドライブ（' + COL.fmtCr(ECON.WARP_PRICE) + '）が必要です', 4); return; }
    if (k > 0 && COL.save.money < R.fuel) { COL.toast('ワープの燃料代 ' + COL.fmtCr(R.fuel) + ' が足りません', 4); return; }
    if (S.mode === 'craft' || S.mode === 'foot') return;
    closeMap();
    if (S.docked) { COL.toast('ドックを出てから、' + R.name + 'へワープします', 5); startUndock(function () { startWarp(k); }); }
    else startWarp(k);
  }

  // ================= 売り物の看板（買う前だけ） =================
  let sign = null;
  function buildSign(scene) {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512;
    const c = cv.getContext('2d');
    c.fillStyle = 'rgba(8,16,32,0.88)'; c.fillRect(0, 0, 1024, 512);
    c.strokeStyle = '#9fe8ff'; c.lineWidth = 10; c.strokeRect(14, 14, 996, 484);
    c.fillStyle = '#9fe8ff'; c.font = 'bold 64px sans-serif'; c.textAlign = 'center';
    c.fillText('宇宙船 アクアリス号', 512, 110);
    c.fillStyle = '#ffffff'; c.font = '34px sans-serif';
    c.fillText('海とビーチ・海上バー ／ 1階 大広間・噴水・水槽・サウナ＆温水プール', 512, 190);
    c.fillText('2階 カジノ・VIPダイニング・天文台・バイオラボ・ブリッジ ／ 重採掘艦つき', 512, 245);
    c.fillStyle = '#e6c27a'; c.font = 'bold 100px sans-serif';
    c.fillText(COL.fmtCr(ECON.SHIP_PRICE), 512, 380);
    c.fillStyle = '#b9c6d4'; c.font = '34px sans-serif';
    c.fillText('乗り場の前で E を押して購入', 512, 455);
    const tex = new THREE.CanvasTexture(cv);
    sign = new THREE.Mesh(new THREE.PlaneGeometry(64, 32), new THREE.MeshBasicMaterial({ map: tex, transparent: true, fog: false, side: THREE.DoubleSide }));
    sign.renderOrder = 5;
    scene.add(sign);
  }

  // ================= 組み立て =================
  COL.buildStarship = function (scene) {
    mainScene = scene;
    root = SK.build();
    scene.add(root);
    SS.init();
    scene.add(SS.warpFX);
    buildUI();
    buildSign(scene);
    S.hold = COL.save.shipHold || {};
    updateMatrix();
    // 大気圏に突入したときの炎（採掘艇の前を包む光）
    //  縁ほど明るい炎の膜。前（機首側）ほど熱く、ちらちら揺れる
    heatFX = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.ShaderMaterial({
      uniforms: { heat: { value: 0 }, time: { value: 0 } },
      vertexShader: 'varying vec3 vN, vV; varying float vZ; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vZ = position.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float heat, time; varying vec3 vN, vV; varying float vZ; void main() { float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.5); float front = smoothstep(-0.7, 0.95, vZ); float fl = 0.7 + 0.3 * sin(time * 43.0 + vZ * 11.0 + vN.x * 7.0); vec3 c = mix(vec3(1.0, 0.28, 0.05), vec3(1.0, 0.85, 0.55), front * front) * (f * 1.3 + front * 0.25) * front * fl * heat * 1.7; gl_FragColor = vec4(c, 1.0); }',
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    heatFX.scale.set(18.5, 9.0, 24.0); heatFX.position.set(0, 3.2, 4.0); heatFX.renderOrder = 13; heatFX.visible = false;
    SS.craft.add(heatFX);
  };
  let heatFX = null;
  function placeIn(sc) {
    if (root.parent !== sc) sc.add(root);
    if (SS.warpFX.parent !== sc) sc.add(SS.warpFX);
  }
  COL.shipInRegion = function () { return S.region !== 0; };
  COL.shipRenderScene = function (main) { return S.region !== 0 ? SS.scene : main; };

  // ================= 船の中を歩く・泳ぐ・飛ぶ =================
  //  場所: 0 = ガラスの球（海とビーチ）, 1 = 本体の1階, 2 = 本体の2階。後ろの壁（z = DOOR_Z）より前なら本体（高さで階を決める）
  const zoneOf = function (p) { return p[2] < SK.DOOR_Z ? 0 : p[1] > SK.FL2 - 1 ? 2 : 1; };
  const ZONE_NAME = [
    'ガラスの球（海とビーチ・海上シャンパンバー）',
    '1階（大広間・美術館・植物園噴水・パティスリー・スパ＆サウナ・格納庫）',
    '2階（カジノ・VIPダイニング・図書館・天文台・バイオラボ・個室＆船長室・ブリッジ）',
  ];
  // 天井: 球は殻、1階は天井（吹き抜けは2階の天井）、2階は天井か、ブリッジの前の低い屋根
  const ceilOf = function (z, p) {
    if (z === 0) return SK.shellHigh(p[0], p[2]);
    if (z === 1) return SK.holeAt(p[0], p[2]) ? SK.CE2 : SK.CE1;
    return Math.min(SK.CE2, SK.deckTop(p[2]));
  };
  function groundAt(p, zone) {
    let g = zone === 0 ? SK.floorY(p[0], p[2]) : zone === 1 ? SK.FL1 : (SK.holeAt(p[0], p[2]) ? SK.FL1 : SK.FL2);
    const L = SK.solids[zone];
    for (let k = 0; k < L.length; k++) {
      const s = L[k];
      if (p[0] > s.x0 - 0.05 && p[0] < s.x1 + 0.05 && p[2] > s.z0 - 0.05 && p[2] < s.z1 + 0.05 && s.y1 <= p[1] + 0.6 && s.y1 > g) g = s.y1;
    }
    return g;
  }
  // 自動ドアのすき間を通れるか（戸が開いていて、ドアの幅と高さの中）
  const DOOR_HW = 2.4;
  const doorPass = function (p) { return S.doorK > 0.7 && Math.abs(p[0]) < DOOR_HW && p[1] < SK.DOOR_TOP - 1.85 + 0.3; };
  // 壁・家具から押し出す。solidsOn: false なら家具は無視（飛んでいるとき）
  function pushOutLocal(p, solidsOn) {
    const zone = zoneOf(p), IZ = SK.IN_Z + 0.4, BZ = SK.DOOR_Z - 0.4;
    if (zone === 0) {
      // 球の中: その高さでの楕円の中へ戻す
      const yc = clamp(p[1] + 0.9, SK.SYC - SK.SB + 1, SK.SYC + SK.SB - 1), k = Math.sqrt(Math.max(0.01, 1 - Math.pow((yc - SK.SYC) / SK.SB, 2)));
      const ax = Math.max(1, SK.SA * k - 0.7), cz = Math.max(1, SK.SC * k - 0.7), dz = p[2] - SK.SZC, r = Math.hypot(p[0] / ax, dz / cz);
      if (r > 1) { p[0] /= r; p[2] = SK.SZC + dz / r; }
      if (p[1] < SK.shellLow(p[0], p[2])) p[1] = SK.shellLow(p[0], p[2]);
      // 後ろの壁: ドアのすき間だけ通れる
      if (p[2] > BZ && !doorPass(p)) p[2] = BZ;
      if (p[2] > BZ && Math.abs(p[0]) > DOOR_HW - 0.35) p[0] = Math.sign(p[0]) * (DOOR_HW - 0.35);
    } else {
      // 本体の中: 外板の内側の壁より内側、後ろの壁より前（ドアのすき間は通れる）、前の端より後ろ
      const d = zone, zEnd = (d === 1 ? SK.Z1_END : SK.Z2_END) - 0.4;
      if (p[2] < IZ) {
        if (doorPass(p)) { if (Math.abs(p[0]) > DOOR_HW - 0.35) p[0] = Math.sign(p[0]) * (DOOR_HW - 0.35); }
        else p[2] = IZ;
      }
      if (p[2] > zEnd) p[2] = zEnd;
      for (let it = 0; it < 3; it++) {
        const hw = SK.deckHalf(d, clamp(p[2], SK.IN_Z, zEnd)) - 0.45;
        if (p[2] < IZ) break;
        if (hw < 0.3) { p[2] -= 0.5; continue; }
        if (Math.abs(p[0]) > hw) p[0] = Math.sign(p[0]) * hw;
        break;
      }
    }
    // 閉じている戸
    if (S.doorK < 0.7 && Math.abs(p[0]) < 3.6 && p[1] < SK.DOOR_TOP && Math.abs(p[2] - SK.DOOR_PZ) < 0.8) p[2] = p[2] < SK.DOOR_PZ ? SK.DOOR_PZ - 0.8 : SK.DOOR_PZ + 0.8;
    if (!solidsOn) return;
    const feet = p[1], head = feet + 1.8, R = 0.35, L = SK.solids[zoneOf(p)];
    for (let k = 0; k < L.length; k++) {
      const s = L[k];
      if (s.y1 <= feet + 0.6 || s.y0 >= head) continue;
      const x0 = s.x0 - R, x1 = s.x1 + R, z0 = s.z0 - R, z1 = s.z1 + R;
      if (p[0] <= x0 || p[0] >= x1 || p[2] <= z0 || p[2] >= z1) continue;
      const a = p[0] - x0, b = x1 - p[0], c = p[2] - z0, d = z1 - p[2], m = Math.min(a, b, c, d);
      if (m === a) p[0] = x0; else if (m === b) p[0] = x1; else if (m === c) p[2] = z0; else p[2] = z1;
    }
  }
  const FLOAT = -1.45;
  function waterZoneAt(p) {
    const L = SK.waterZones;
    if (!L || !L.length) return null;
    const d = zoneOf(p);
    for (let k = 0; k < L.length; k++) {
      const w = L[k];
      if (w.deck !== d) continue;
      if (p[1] < w.yBot - 0.55 || p[1] > w.yWat + 0.65) continue;
      const hit = w.shape === 'cyl'
        ? Math.hypot(p[0] - w.x, p[2] - w.z) <= w.r
        : (p[0] >= w.x0 && p[0] <= w.x1 && p[2] >= w.z0 && p[2] <= w.z1);
      if (hit) return w;
    }
    return null;
  }
  function walkStep(inp, dt) {
    const W = S.w;
    W.yaw -= inp.yaw || 0;
    W.pitch = clamp(W.pitch + (inp.pitch || 0), -1.55, 1.55);
    const f = [Math.sin(W.yaw), 0, Math.cos(W.yaw)], r = [-Math.cos(W.yaw), 0, Math.sin(W.yaw)];
    if (W.fly) {
      // 飛行（開発者モード）: 見ている向きへ進む。Space 上昇・Shift 下降。家具は通り抜け、船の外へは出ない
      const cp = Math.cos(W.pitch), look = [f[0] * cp, Math.sin(W.pitch), f[2] * cp], sp = inp.run ? 30 : 10;
      let t = V.add(V.add(V.mul(look, inp.f || 0), V.mul(r, inp.s || 0)), [0, inp.ud || 0, 0]);
      const tl = V.len(t);
      t = tl > 1 ? V.mul(t, sp / tl) : V.mul(t, sp);
      W.v = V.lerp(W.v, t, Math.min(1, dt * 6));
      W.swim = false; W.inPool = null; W.soak = false; W.crouch = 0;
      const d = V.mul(W.v, dt), n = Math.min(60, Math.max(1, Math.ceil(V.len(d) / 0.5))), q = W.p.slice();
      for (let k = 0; k < n; k++) {
        q[0] += d[0] / n; q[1] += d[1] / n; q[2] += d[2] / n;
        pushOutLocal(q, false);
        const z = zoneOf(q);
        if (z === 0) q[1] = Math.max(q[1], SK.floorY(q[0], q[2]));
        else q[1] = clamp(q[1], z === 2 && !SK.holeAt(q[0], q[2]) ? SK.FL2 : SK.FL1, SK.CE2 - 1.9);
        q[1] = Math.min(q[1], ceilOf(z, q) - 1.9);
      }
      W.p = q;
      return;
    }
    const zone0 = zoneOf(W.p), g0 = groundAt(W.p, zone0);
    const deep = zone0 === 0 && SK.floorY(W.p[0], W.p[2]) < FLOAT;
    const wz = waterZoneAt(W.p);
    W.inPool = (wz && W.p[1] < wz.yWat + 0.08) ? wz : null;
    const poolDeep = !!W.inPool && (W.inPool.yWat - W.inPool.yBot) >= 0.90 && W.p[1] <= W.inPool.yWat - 0.55;
    const grounded = W.p[1] <= g0 + 1e-3;
    W.swim = (deep && W.p[1] <= FLOAT + 0.3) || (poolDeep && !grounded && (inp.ud || 0) !== 0);
    // 屋内プール・ジャグジー・浴槽の中で Shift 長押し（または E の入浴切替）で湯船に浸かる・潜る
    const wantCrouch = W.inPool ? ((inp.down || (inp.ud || 0) < 0) ? 1.18 : W.soak ? 0.88 : 0) : 0;
    if (!W.inPool) W.soak = false;
    W.crouch = (W.crouch || 0) + (wantCrouch - (W.crouch || 0)) * Math.min(1, dt * 8);
    const sp = W.swim ? (inp.run ? 5 : 2.5) : W.inPool ? (inp.run ? 4.2 : 2.5) : (inp.run ? 12 : 5);
    let t = V.add(V.mul(f, inp.f || 0), V.mul(r, inp.s || 0));
    const tl = V.len(t);
    t = tl > 1 ? V.mul(t, sp / tl) : V.mul(t, sp);
    let vy = W.v[1];
    const h2 = V.lerp([W.v[0], 0, W.v[2]], t, Math.min(1, dt * (W.swim || W.inPool ? 5 : grounded ? 12 : 3)));
    let jumped = false;
    if (W.swim) {
      const targetY = deep ? FLOAT : (W.inPool ? W.inPool.yWat - 1.12 : FLOAT);
      const want = (inp.ud || 0) < 0 ? -2 : (inp.ud || 0) > 0 && W.inPool ? 2.5 : clamp((targetY - W.p[1]) * 4, -2, 2);
      vy += (want - vy) * Math.min(1, dt * 6);
    } else {
      vy -= COL.G * dt;
      if (grounded) { if (vy < 0) vy = 0; if (inp.jump) { vy = 5; jumped = true; } }
    }
    W.v = [h2[0], vy, h2[2]];
    const old = W.p.slice(), d = V.mul(W.v, dt), n = Math.min(40, Math.max(1, Math.ceil(V.len(d) / 0.3)));
    const q = old.slice();
    for (let k = 0; k < n; k++) { q[0] += d[0] / n; q[1] += d[1] / n; q[2] += d[2] / n; pushOutLocal(q, true); }
    let zone = zoneOf(q);
    // ガラスの殻の急な斜面は登れない（泳いでいるときは別）
    if (zone === 0 && !W.swim) {
      const g1 = groundAt(q, 0), hd = Math.hypot(q[0] - old[0], q[2] - old[2]);
      if (g1 - Math.max(g0, old[1]) > 0.6 + hd * 1.2) { q[0] = old[0]; q[2] = old[2]; zone = zoneOf(q); }
    }
    const ceil = ceilOf(zone, q);
    if (q[1] + 1.85 > ceil) { q[1] = ceil - 1.85; if (W.v[1] > 0) W.v[1] = 0; }
    const g = groundAt(q, zone);
    if (q[1] < g) { q[1] = g; if (W.v[1] < 0) W.v[1] = 0; }
    else if (grounded && !W.swim && !jumped && q[1] - g < 0.6 && W.v[1] <= 0) q[1] = g;
    W.p = q;
  }
  // 開発者モード: 船の中で飛ぶ ⇔ 歩く
  COL.shipToggleFly = function () {
    if (!COL.aboard || S.mode !== 'walk' || !COL.devMode) return false;
    S.w.fly = !S.w.fly; S.w.v = [0, 0, 0];
    COL.toast(S.w.fly ? '飛行モード（Space 上昇・Shift 下降・W二回押し 高速）' : '歩行モード', 2);
    return true;
  };
  // 階を移る（エレベーター。本体の1階 ⇔ 2階）
  function goDeck(d) {
    COL.fadeThen(function () {
      const sp = SK.spots.find(function (s) { return s.id === 'elev' && s.deck === d; }), e = SK.ELEV[d];
      S.w.p = [sp.p[0], (d === 1 ? SK.FL1 : SK.FL2) + 0.02, sp.p[2]]; S.w.v = [0, 0, 0]; S.w.fly = false;
      S.w.yaw = Math.atan2(sp.p[0] - e[0], sp.p[2] - e[1]); S.w.pitch = 0;
      COL.toast(ZONE_NAME[d], 2.5);
    }, 150);
  }
  // 点 (px, pz) から線分 (ax, az)-(bx, bz) までの距離（壁のテレビ本体〜視聴位置のどこにいても操作できるように）
  function segDist(px, pz, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    const t = l2 > 1e-6 ? clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1) : 0;
    return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
  }
  // 近くの使える場所
  function nearSpot() {
    const W = S.w, zone = zoneOf(W.p);
    let best = null, bd = 1e9;
    SK.spots.forEach(function (s) {
      if (s.deck !== zone) return;
      if (Math.abs(W.p[1] - s.p[1]) >= 3) return;
      if (s.room && (W.p[0] < s.room.x0 || W.p[0] > s.room.x1 || W.p[2] < s.room.z0 || W.p[2] > s.room.z1)) return;
      const dd = s.wall ? segDist(W.p[0], W.p[2], s.wall[0], s.wall[1], s.p[0], s.p[2]) : Math.hypot(W.p[0] - s.p[0], W.p[2] - s.p[2]);
      const rad = s.wall ? Math.max(s.r, 2.8) : s.r;
      if (dd < rad && dd < bd) { best = s; bd = dd; }
    });
    return best;
  }
  function spotAction(s, use, alt) {
    const sv = COL.save, busy = !!S.auto;
    if (s.id === 'elev') {
      if (s.deck === 1) {
        const canLeave = S.docked && !busy && S.region === 0;
        if (use) goDeck(2); else if (alt && canLeave) leaveShip(COL.player);
        return 'エレベーター　E: 2階（カジノ・ダイニング・天文台・バイオラボ・個室・船長室・ブリッジ）へ' + (canLeave ? '　／　Q: 下船する（宇宙港ドックへ）' : '');
      }
      if (use || alt) goDeck(1);
      return 'エレベーター　E: 1階（大広間・美術館・噴水・パティスリー・スパ＆サウナ・格納庫）へ　／　海とビーチへは 1階の後ろの自動ドアから';
    }
    if (s.id === 'tv') {
      const on = COL.tvOn(s.tv);
      if (use) COL.setTV(s.tv, !on);
      return (s.tv === 'ship' ? 'シアター（空中の大画面）' : 'テレビ（空中に浮かぶ大画面）') + '　E: ' + (on !== !!use ? '消す' : 'つける') + '　Y: ネットを見る';
    }
    if (s.id === 'bed') {
      if (use || alt) sleep(use ? 7 : 18);
      return 'ベッド　E: 朝 7:00 まで眠る　／　Q: 夕方 18:00 まで眠る';
    }
    if (s.id === 'helm') {
      if (use) sitHelm();
      return 'E: 操縦席に座る';
    }
    if (s.id === 'map') {
      if (use) openMap();
      return 'E: 星図を開く（行き先を選んでワープ）';
    }
    if (s.id === 'craft') {
      if (S.region === 0) return '大型重採掘艦: コロニーのそばでは使えません（ワープした先の宙域で出撃します）';
      if (busy) return '大型重採掘艦: 移動中は出撃できません';
      if (use) launchCraft();
      return 'E: 大型重採掘艦で出撃する（惑星へも降りられます。1回に ' + ECON.CRAFT_HOLD + ' 個まで・3連採掘レーザー／4門連装プラズマ砲・母船の貨物室 ' + COL.holdCount(S.hold) + ' / ' + ECON.SHIP_HOLD + '）';
    }
    if (s.id === 'jelly') {
      if (sv.jelly) return '光るレアクラゲが海を泳いでいます（夜はとくにきれいです）';
      const lack = ECON.JELLY_PRICE - sv.money;
      if (lack > 0) return '光るレアクラゲ ' + COL.fmtCr(ECON.JELLY_PRICE) + '　（あと ' + COL.fmtCr(lack) + ' 足りません）';
      if (use) {
        sv.money -= ECON.JELLY_PRICE; sv.jelly = true; SK.setJelly(true); COL.storeSave();
        COL.toast('光るレアクラゲを海に放ちました！\n夜になると海の中がやさしく光ります（T で時間を早送り）', 7);
      }
      return 'E: 光るレアクラゲを海に放つ（' + COL.fmtCr(ECON.JELLY_PRICE) + '）';
    }
    if (s.id === 'mood') {
      if (use && SK.setMood) {
        S.mood = ((S.mood || 0) + 1) % SK.MOODS.length;
        const m = SK.setMood(S.mood);
        if (COL.sfx) COL.sfx('coin', 0);
        COL.toast('船内ムード照明を切り替えました\n【' + m.name + '】', 4);
      }
      const cur = SK.MOODS ? SK.MOODS[(S.mood || 0) % SK.MOODS.length].name : '';
      return '船内ムード照明コントロール（現在: ' + cur + '）　E: 雰囲気を切り替える';
    }
    if (s.id === 'piano') {
      if (use) {
        playPianoChord();
        COL.toast('グランドピアノの優しい和音が吹き抜けの大広間に響き渡りました ♪', 4);
      }
      return 'グランドピアノ特設ステージ　E: ピアノを奏でる';
    }
    if (s.id === 'sauna') {
      if (use) {
        COL.toast('白樺のアロマ水を熱石に注ぎました（ロウリュ）\n心地よい蒸気とヒノキの香りがサウナに広がります', 4.5);
      }
      return 'フィンランド式シダーサウナ　E: 熱石にアロマ水を注ぐ（ロウリュ）';
    }
    if (s.id === 'bar') {
      if (use) {
        const drinks = ['アクアリス・スターライト・シャンパン', 'ブルーラグーン・モクテル', '銀河の夕映えカクテル', '特選エスプレッソ・マティーニ'];
        const d = drinks[Math.floor(Math.random() * drinks.length)];
        COL.toast('海上サンセットバーで「' + d + '」を楽しみました\n透き通る海と星空を眺めながら優雅なひととき…', 5);
      }
      return '海上シャンパン・ガゼボ＆サンセットバー　E: 特製ドリンクを注文する';
    }
    if (s.id === 'roulette') {
      if (use) {
        const n = Math.floor(Math.random() * 37);
        const reds = { 1:1,3:1,5:1,7:1,9:1,12:1,14:1,16:1,18:1,19:1,21:1,23:1,25:1,27:1,30:1,32:1,34:1,36:1 };
        const col = n === 0 ? 'グリーン 0' : (reds[n] ? 'レッド ' : 'ブラック ') + n;
        if (COL.sfx) COL.sfx('coin', 0);
        COL.toast('VIP モンテカルロ・ルーレット回転中…\n結果は【 ' + col + ' 】！', 4.5);
      }
      return 'VIP モンテカルロ・ルーレット台　E: ルーレットを回す';
    }
    if (s.id === 'scope') {
      if (use) {
        const R = ECON.REGIONS[S.region];
        const defs = PLN && PLN.CATALOG ? PLN.CATALOG[S.region] : null;
        const pinfo = defs && defs.length ? '\n観測中の惑星: ' + defs.map(function (d) { return d.name + '（' + PLN.TYPES[d.type].label + '）'; }).join('・')
                                          : '\n現在の宙域: ' + R.name + '（コロニー近傍の星雲と恒星を鮮明に観測中）';
        COL.toast('大型赤道儀天体望遠鏡で深宇宙を観測しました' + pinfo, 6);
      }
      return '大型赤道儀・天体望遠鏡　E: 宇宙の星々と惑星を観測する';
    }
    if (s.id === 'medpod') {
      if (use) {
        if (COL.sfx) COL.sfx('warp', 0);
        COL.toast('バイオリジェネレーション・スキャン完了\nバイタル正常・疲労回復100%・生体コンディション最適化済みです', 5);
      }
      return '未来メディカル再生ポッド　E: 全身生体スキャン＆リフレッシュを行う';
    }
    if (s.id === 'robot' && s.robot) {
      if (use && COL.SHIP_ROBOTS) {
        COL.toast(COL.SHIP_ROBOTS.talk(s.robot), 6);
      }
      return s.robot.spec.name + '　E: 話しかける';
    }
    if (s.id === 'shogi') {
      if (use && COL.SHIP_SHOGI) COL.SHIP_SHOGI.openMenu();
      return '将棋師範ヒューマノイド「棋導（キドウ）」　E: 話しかけて将棋を対局する（レベル1〜5）';
    }
    return '';
  }
  let pianoCtx = null;
  function playPianoChord() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!pianoCtx) pianoCtx = new AC();
      if (pianoCtx.state === 'suspended') pianoCtx.resume();
      const chords = [[261.63, 329.63, 392.00, 493.88, 587.33], [293.66, 369.99, 440.00, 554.37, 659.25], [220.00, 261.63, 329.63, 392.00, 493.88]];
      const notes = chords[Math.floor(Math.random() * chords.length)];
      const t0 = pianoCtx.currentTime;
      notes.forEach(function (hz, k) {
        const osc = pianoCtx.createOscillator(), g = pianoCtx.createGain();
        osc.type = 'triangle'; osc.frequency.setValueAtTime(hz, t0 + k * 0.11);
        g.gain.setValueAtTime(0.0001, t0 + k * 0.11);
        g.gain.exponentialRampToValueAtTime(0.11, t0 + k * 0.11 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + k * 0.11 + 1.6);
        osc.connect(g); g.connect(pianoCtx.destination);
        osc.start(t0 + k * 0.11); osc.stop(t0 + k * 0.11 + 1.65);
      });
    } catch (e) {}
  }
  function sleep(wake) {
    COL.fadeThen(function () {
      COL.setClock(wake);
      COL.toast(wake === 7 ? 'おはようございます\n' + COL.save.day + ' 日目の朝 7:00' : 'よく眠れました\n' + COL.save.day + ' 日目の夕方 18:00', 4);
    }, 700);
  }
  // 自動ドア: 近くに人がいると開く
  function doorStep(dt) {
    const W = S.w, near = S.mode === 'walk' && Math.abs(W.p[0]) < 8 && Math.abs(W.p[2] - SK.DOOR_PZ) < 7 && W.p[1] < SK.DOOR_TOP + 2 && W.p[1] > SK.FL1 - 3;
    const k = clamp(S.doorK + (near ? 3 : -1.5) * dt, 0, 1);
    if (k !== S.doorK) { S.doorK = k; SK.setDoor(k); }
  }

  // ================= 乗る・降りる・買う =================
  function boardShip(p) {
    COL.fadeThen(function () {
      COL.aboard = true;
      S.mode = 'walk';
      S.w = { p: [0, SK.floorY(0, 34) + 0.02, 34], v: [0, 0, 0], yaw: Math.PI, pitch: 0, swim: false, fly: false };
      hideMarks();
      const md = document.getElementById('markDock'); if (md) md.style.display = 'none';
      if (p) { p.vel = [0, 0, 0]; }
      recordShip();
      COL.toast('アクアリス号にようこそ\n各所でヒューマノイドロボットのクルーがお出迎えします！\n1階右手には和モダン将棋サロン（5段階AI対局）も新設されました', 7);
    }, 300);
  }
  function leaveShip(p, silent) {
    const go = function () {
      COL.aboard = false; S.mode = 'walk';
      closeMapIfOpen();
      if (COL.SHIP_SHOGI && COL.SHIP_SHOGI.isActive()) COL.SHIP_SHOGI.close();
      const w = toW(BOARD_L), r = Math.hypot(w[0], w[1]);
      p.pos = w; p.vel = [0, 0, 0]; p.fly = true; p.up = [-w[0] / r, -w[1] / r, 0]; p.pitch = 0;
      p.fwd = V.norm(V.sub([0, 0, -1], V.mul(p.up, V.dot([0, 0, -1], p.up))));
      COL.stepPlayer(p, {}, 0);
      COL.save.shipAt = null;
      COL.storeSave();
      if (!silent) COL.toast('宇宙港ドックに降りました（無重力です）\nエレベーターでコロニーへ戻れます', 5);
    };
    if (silent) go(); else COL.fadeThen(go, 300);
  }
  function closeMapIfOpen() { if (mapOpen) { mapOpen = false; mapEl.style.display = 'none'; } }
  // H キーの行き先「宇宙船」
  COL.goShip = function (p) {
    if (COL.aboard) { COL.toast('もう宇宙船の中です', 3); return; }
    if (!COL.save.shipOwned && !COL.devMode) { COL.toast('宇宙船はまだ持っていません\n宇宙港ドックで ' + COL.fmtCr(ECON.SHIP_PRICE) + ' で買えます', 5); return; }
    if (!COL.save.shipOwned) COL.save.shipOwned = true;
    boardShip(p);
  };
  // H キーで別の場所へ移るとき: ドックに停泊中なら降りてから
  COL.shipLeaveForTeleport = function (p) {
    if (!COL.aboard) return true;
    if (S.region !== 0 || !S.docked || S.auto) { COL.toast('宇宙船がドックに停泊しているときだけ、H キーで移動できます', 4); return false; }
    leaveShip(p, true);
    return true;
  };

  // 船の外（ドックの中）にいるとき: 買う・乗る。戻り値 { text, used }
  COL.updateStarshipOutside = function (dt, p, use, camera) {
    if (!root || COL.aboard) return { text: '', used: false };
    const bp = toW(BOARD_L), d = V.len(V.sub(p.pos, bp)), inDock = p.pos[2] < 200 && Math.hypot(p.pos[0], p.pos[1]) < COL.HUB_R + 100;
    const owned = COL.save.shipOwned;
    // 看板: 乗り場の上に浮かべて、こちらを向ける
    if (sign) {
      sign.visible = !owned && inDock;
      if (sign.visible) {
        const sp = toW([0, SK.SYC + 48, SK.Z_STERN - 6]);
        sign.position.set(sp[0], sp[1], sp[2]);
        sign.quaternion.copy(camera.quaternion);
      }
    }
    if (inDock && d > 30 && camera.matrixWorldInverse && !COL.pilot && !COL.ride) mark(marks.board, bp, (owned ? '▽ 宇宙船アクアリス号 ' : '▽ 宇宙船（販売中） ') + km(d), camera);
    else marks.board.style.display = 'none';
    if (d > 30 || COL.pilot || COL.ride || COL.driving || COL.onTrain) return { text: '', used: false };
    if (!owned) {
      const lack = ECON.SHIP_PRICE - COL.save.money;
      if (lack > 0) return { text: '宇宙船アクアリス号 ' + COL.fmtCr(ECON.SHIP_PRICE) + '　（あと ' + COL.fmtCr(lack) + ' 足りません）', used: false };
      if (use) {
        COL.save.money -= ECON.SHIP_PRICE; COL.save.shipOwned = true; COL.storeSave();
        if (COL.sfx) COL.sfx('warp', 0);
        COL.toast('宇宙船アクアリス号を手に入れました！\nE で乗れます。H キーからも乗れるようになりました', 7);
        return { text: '', used: true };
      }
      return { text: 'E: 宇宙船アクアリス号を買う（' + COL.fmtCr(ECON.SHIP_PRICE) + '）', used: false };
    }
    if (use) { boardShip(p); return { text: '', used: true }; }
    return { text: 'E: 宇宙船アクアリス号に乗る', used: false };
  };

  // ================= 操縦 =================
  function sitHelm() {
    S.mode = 'helm';
    hudEl.style.display = 'block';
    S.w.fly = false;
    COL.toast(S.docked ? '操縦席に座りました\nQ: 発進（ドックの外へ自動で出ます）　E: 席を立つ' : '操縦席に座りました\nW S 前後　A D 左右　Space Shift 上下　W二回押し 高速　E: 席を立つ', 5);
  }
  function standHelm() {
    S.mode = 'walk';
    hudEl.style.display = 'none';
    S.w.p = SK.HELM_STAND.slice(); S.w.v = [0, 0, 0]; S.w.yaw = 0; S.w.pitch = 0; S.w.fly = false;
  }
  function setPose(P, q) { S.P = P.slice(); S.q.copy(q); updateMatrix(); }
  function startUndock(then) {
    if (S.auto) return;
    S.auto = { kind: 'undock', t: 0, then: then || null };
    COL.toast('発進します', 3);
  }
  function startDock() {
    if (S.auto) return;
    S.auto = { kind: 'dock', t: 0, P0: S.P.slice(), q0: S.q.clone(), TA: clamp(V.len(V.sub(S.P, OUT_P)) / 140, 4, 16) };
  }
  function startWarp(k) {
    if (S.auto) return;
    const R = ECON.REGIONS[k];
    if (k > 0) { COL.save.money -= R.fuel; COL.storeSave(); }
    S.auto = { kind: 'warp', t: 0, to: k, phase: 0, ts: 0 };
    if (COL.sfx) COL.sfx('warp', 0);
    COL.toast('ワープします　→　' + R.name + (k > 0 ? '\n（燃料代 ' + COL.fmtCr(R.fuel) + '）' : ''), 4);
  }
  const _qa = new THREE.Quaternion();
  function autoStep(dt) {
    const A = S.auto;
    A.t += dt;
    if (A.kind === 'undock') {
      const T1 = 8, T2 = 12;
      if (A.t < T1) { const k = ease(A.t / T1); _qa.copy(Q_DOCK).slerp(Q_STD, k); setPose(V.lerp(DOCK_P, AXIS_P, k), _qa); }
      else if (A.t < T1 + T2) { setPose(V.lerp(AXIS_P, OUT_P, ease((A.t - T1) / T2)), Q_STD); }
      else {
        setPose(OUT_P, Q_STD); S.docked = false; S.vel = [0, 0, 0]; S.hyaw = 0; S.hpitch = 0; S.auto = null;
        if (S.mode === 'helm') COL.toast('ドックの外に出ました\nW S 前後　A D 左右　Space Shift 上下　Q: 入港', 5);
        if (A.then) A.then();
      }
    } else if (A.kind === 'dock') {
      const TA = A.TA, TB = 12, TC = 8;
      if (A.t < TA) { const k = ease(A.t / TA); _qa.copy(A.q0).slerp(Q_STD, k); setPose(V.lerp(A.P0, OUT_P, k), _qa); }
      else if (A.t < TA + TB) setPose(V.lerp(OUT_P, AXIS_P, ease((A.t - TA) / TB)), Q_STD);
      else if (A.t < TA + TB + TC) { const k = ease((A.t - TA - TB) / TC); _qa.copy(Q_STD).slerp(Q_DOCK, k); setPose(V.lerp(AXIS_P, DOCK_P, k), _qa); }
      else { setPose(DOCK_P, Q_DOCK); S.docked = true; S.auto = null; S.hyaw = S.hpitch = 0; sellHold(); recordShip(); COL.storeSave(); }
    } else if (A.kind === 'warp') {
      if (A.phase === 0) {
        S.warpK = smooth(0, 3.2, A.t);
        if (A.t > 3.6) {
          A.phase = 1;
          COL.fadeThen(function () { switchRegion(A.to); A.phase = 2; A.ts = A.t; }, 700);
        }
      } else if (A.phase === 2) {
        S.warpK = 1 - smooth(0, 2.5, A.t - A.ts);
        if (A.t - A.ts > 2.6) {
          S.warpK = 0; S.auto = null;
          if (A.to === 0) startDock();
        }
      }
    }
  }
  function switchRegion(k) {
    S.region = k;
    S.seed = (Date.now() ^ (COL.save.trips * 7919) ^ (k * 104729)) >>> 0;
    SS.warned = false;
    if (k === 0) { SS.enter(0, 0); placeIn(mainScene); setPose(ARRIVE_P, Q_STD); }
    else { SS.enter(k, S.seed); placeIn(SS.scene); setPose([0, 0, 0], Q_STD); }
    S.vel = [0, 0, 0]; S.hyaw = 0; S.hpitch = 0; S.docked = false;
    const R = ECON.REGIONS[k];
    COL.toast(k === 0 ? 'コロニーのそばに着きました。自動でドックへ入港します'
                      : R.name + 'に着きました\n1階の格納庫から大型重採掘艦で出撃できます' + (R.enemies ? '\n⚠ 宇宙人の船がいます。気をつけて' : ''), 6);
    recordShip(); COL.storeSave();
  }
  function sellHold() {
    const val = COL.holdValue(S.hold);
    if (val <= 0) { COL.toast('ドックに入港しました', 3); return; }
    const lines = ['ドックに入港しました。採掘物を売却しました'];
    for (const id in S.hold) { const it = ECON.ITEMS[id]; if (it && S.hold[id] > 0) lines.push((it.rare ? '★ ' : '') + it.name + ' × ' + S.hold[id] + '　' + COL.fmtCr(it.value * S.hold[id])); }
    COL.save.money += val; COL.save.trips++;
    lines.push('合計 +' + COL.fmtCr(val) + '　（所持金 ' + COL.fmtCr(COL.save.money) + '）');
    S.hold = {}; COL.save.shipHold = S.hold;
    COL.storeSave();
    if (COL.sfx) COL.sfx('coin', 0);
    COL.toast(lines.join('\n'), 9);
  }
  // 自由に飛ぶ
  function shipConstrain() {
    const rad = 240;
    const rocks = S.region === 0 ? (COL.debugField ? COL.debugField() : []) : SS.rocks.concat(SS.wrecks || []);
    if (S.region === 0 && S.P[2] > -DL - 260) { S.P[2] = -DL - 260; if (S.vel[2] > 0) S.vel[2] = 0; }
    for (let k = 0; k < rocks.length; k++) {
      const a = rocks[k], d = V.sub(S.P, a.pos), l = V.len(d), lim = a.rad + rad;
      if (l < lim && l > 1e-3) { const n = V.mul(d, 1 / l), vn = V.dot(S.vel, n); S.P = V.add(a.pos, V.mul(n, lim)); if (vn < 0) S.vel = V.sub(S.vel, V.mul(n, vn)); }
    }
    if (S.region !== 0 && V.len(S.P) > 9000) S.P = V.mul(V.norm(S.P), 9000);
  }
  function helmStep(inp, dt, use, alt) {
    if (use && !S.auto) { standHelm(); return ''; }
    if (S.auto) return S.auto.kind === 'warp' ? 'ワープ中…' : S.auto.kind === 'undock' ? '発進中…（自動操縦）' : '入港中…（自動操縦）';
    if (S.docked) {
      if (alt) startUndock();
      return 'Q: 発進（ドックの外へ）　／　E: 席を立つ';
    }
    S.hyaw += (inp.yaw || 0) * 0.6;
    S.hpitch = clamp(S.hpitch + (inp.pitch || 0) * 0.6, -1.2, 1.2);
    const b = basis(S.hyaw, S.hpitch), sp = inp.run ? 320 : 90;
    let t = V.add(V.add(V.mul(b.f, inp.f || 0), V.mul(b.r, (inp.s || 0) * 0.6)), V.mul(b.u, (inp.ud || 0) * 0.6));
    const tl = V.len(t);
    t = V.mul(t, tl > 1 ? sp / tl : sp);
    S.vel = V.lerp(S.vel, t, Math.min(1, dt * 0.9));
    S.P = V.add(S.P, V.mul(S.vel, dt));
    shipConstrain();
    S.q.copy(qFrom(V.cross(b.u, b.f), b.u, b.f));
    updateMatrix();
    const nearHome = S.region === 0 && V.len(V.sub(S.P, [0, 0, -1300])) < 3000;
    if (alt && nearHome) { startDock(); return ''; }
    return nearHome ? 'Q: 入港（自動でドックへ）　／　E: 席を立つ' : 'E: 席を立つ　／　行き先は 2階の星図で選べます';
  }

  // ================= 大型重採掘艦（惑星へ降りる船でもある） =================
  //  飛び方は No Man's Sky と同じ（js/planet_fly.js）。3連収束採掘レーザー・4門連装プラズマ機関砲・自動回復シールド 200・高速パルスエンジン
  const CRAFT_MAX_SHIELD = 200;
  function craftLocalToW(C, a) {
    const x = V.cross(C.u, C.f);
    return [
      C.pos[0] + x[0] * a[0] + C.u[0] * a[1] + C.f[0] * a[2],
      C.pos[1] + x[1] * a[0] + C.u[1] * a[1] + C.f[1] * a[2],
      C.pos[2] + x[2] * a[0] + C.u[2] * a[1] + C.f[2] * a[2],
    ];
  }
  function newCraft() {
    const C = { pos: toW(HANGAR_L), vel: dirW([0, 0, 75]), cargo: {}, shield: CRAFT_MAX_SHIELD, maxShield: CRAFT_MAX_SHIELD, shieldDelay: 0,
                mineT: 0, target: null, cool: 0, t: 0, dead: 0, gun: 1, firingMine: false };
    PF.init(C, dirW([0, 0, 1]), dirW([0, 1, 0]));
    return C;
  }
  function launchCraft() {
    COL.fadeThen(function () {
      S.craft = newCraft();
      S.mode = 'craft';
      SS.craft.visible = true;
      hudEl.style.display = 'block';
      const pl = PLN.active() ? PLN.list.map(function (x) { return x.name; }).join('・') : '';
      COL.toast('大型重採掘艦で出撃しました\nマウス 向き ／ W 前進 ／ S ブレーキ・後退（キーを離すと自動でピタッと停止） ／ A D ロール\n' +
                'Shift+W ブースト ／ Space パルスエンジン ／ 左クリック・F 3連採掘レーザー ／ 右クリック・G プラズマ砲\n' +
                (pl ? 'この宙域の惑星（' + pl + '）へ降りられます。地面の近くで E を押すと着陸\n' : '') + '母船の近く（220m以内）で E 着艦 ／ 1.2km以内で Q 自動着艦', 9);
    }, 300);
  }
  function endCraft(lostMsg) {
    const C = S.craft;
    SS.craft.visible = false;
    if (SS.setBeams) SS.setBeams(false); else SS.beam.visible = SS.spark.visible = false;
    if (SS.setCraftFx) SS.setCraftFx(0, 0, false);
    if (heatFX) heatFX.visible = false;
    hudEl.style.display = 'none';
    hideMarks();
    S.mode = 'walk'; S.foot = null;
    S.w.p = SK.CRAFT_STAND.slice(); S.w.v = [0, 0, 0]; S.w.yaw = 0; S.w.pitch = 0; S.w.fly = false;
    S.craft = null;
    if (lostMsg) { COL.toast(lostMsg, 7); return; }
    const before = COL.holdCount(S.hold), lost = COL.holdMove(C.cargo, S.hold);
    COL.save.shipHold = S.hold; COL.storeSave();
    const val = COL.holdValue(C.cargo), lines = ['着艦しました'];
    if (val > 0) {
      for (const id in C.cargo) { const it = ECON.ITEMS[id]; if (it && C.cargo[id] > 0) lines.push((it.rare ? '★ ' : '') + it.name + ' × ' + C.cargo[id]); }
      lines.push('母船の貨物室へ移しました（' + before + ' → ' + COL.holdCount(S.hold) + ' / ' + ECON.SHIP_HOLD + '）');
      if (lost) lines.push('貨物室がいっぱいで ' + lost + ' 個は入りませんでした');
      lines.push('コロニーのドックに入港すると売れます（2階の星図 → 0）');
    }
    COL.toast(lines.join('\n'), 8);
  }
  function landCraft() { COL.fadeThen(function () { endCraft(null); }, 300); }
  // 大型重採掘艦の模型と推進炎・発光演出を、いまの位置と状態に合わせる
  function placeCraft(C) {
    const f = C.f, u = C.u, Xc = V.cross(u, f), p = C.pos;
    SS.craft.matrix.set(Xc[0], u[0], f[0], p[0], Xc[1], u[1], f[1], p[1], Xc[2], u[2], f[2], p[2], 0, 0, 0, 1);
    SS.craft.matrixWorldNeedsUpdate = true;
    if (SS.setCraftFx) {
      let thrust = 0;
      if (C.state === 'takeoff') thrust = 1.25;
      else if (C.state === 'land' || C.autoDock) thrust = 0.50;
      else if (C.state === 'fly') {
        if (C.pulse >= 1) thrust = 2.6;
        else if (C.pulse > 0) thrust = 1.4;
        else if (C.boost) thrust = 1.85;
        else thrust = clamp(0.18 + Math.abs(C.speed) / 360, 0.18, 1.15);
      }
      SS.setCraftFx(thrust, C.firingMine ? 1.0 : 0.0, C.state !== 'landed');
    }
    if (heatFX) {
      heatFX.visible = C.heat > 0.02;
      heatFX.material.uniforms.heat.value = Math.min(1, C.heat);
      heatFX.material.uniforms.time.value = C.t;
    }
  }
  // 惑星に降りる・船に乗る
  function exitCraft() {
    const C = S.craft;
    S.foot = PF.makeFoot(C);
    S.foot.ship = C;
    S.mode = 'foot';
    if (SS.setBeams) SS.setBeams(false); else SS.beam.visible = SS.spark.visible = false;
    if (SS.setCraftFx) SS.setCraftFx(0, 0, false);
    hideMarks();
    const pl = C.frame, T = pl.T;
    if (!COL.save.planetsVisited) COL.save.planetsVisited = {};
    const first = !COL.save.planetsVisited[pl.key];
    COL.save.planetsVisited[pl.key] = 1;
    if (first) COL.storeSave();
    COL.toast((first ? '惑星 ' + pl.name + ' に初めて降り立ちました！' : '惑星 ' + pl.name + ' に降りました') + '\n' + T.label + '・気温 ' + T.temp + '・重力 ' + T.g.toFixed(2) + ' G\n' + T.info +
              '\nSpace 長押しでジェットパック ／ E で船に乗る ／ C で船を呼ぶ', 8);
  }
  function boardCraft() {
    S.mode = 'craft'; S.foot = null;
    hideMarks();
    COL.toast('船に乗りました\nW 長押し（または Space）で離陸', 3);
  }
  const dockDist = function (C) { return V.len(V.sub(C.pos, toW(HANGAR_L))); };
  const nearHangar = function (C) { return !C.frame && C.t > 2.5 && (dockDist(C) < 220 || V.len(V.sub(C.pos, S.P)) < 260); };
  const canAutoDock = function (C) { return !C.frame && C.t > 3 && dockDist(C) < 1200; };
  function startAutoDock(C) {
    const p0 = C.pos.slice(), p1 = toW(HANGAR_L), d = V.len(V.sub(p1, p0));
    const lp0 = toL(p0);
    let pm;
    if (lp0[2] < SK.Z_BOW + 30) {
      const sx = lp0[0] >= 0 ? Math.max(lp0[0], 135) : Math.min(lp0[0], -135);
      const sy = clamp(lp0[1], 25, 110);
      pm = toW([sx, sy, SK.Z_BOW + 125]);
    } else {
      pm = V.lerp(p0, p1, 0.5);
    }
    C.pulse = 0; C.pulseT = 0; C.heat = 0; C.mineLock = false; C.firingMine = false;
    C.autoDock = { t: 0, T: clamp(d / 180 + 1.4, 1.8, 5.2), p0: p0, pm: pm, p1: p1 };
  }
  function autoDockStep(C, dt) {
    const A = C.autoDock;
    A.t += dt;
    const k = Math.min(1, A.t / A.T), e = ease(k), u = 1 - e;
    const np = [
      u * u * A.p0[0] + 2 * u * e * A.pm[0] + e * e * A.p1[0],
      u * u * A.p0[1] + 2 * u * e * A.pm[1] + e * e * A.p1[1],
      u * u * A.p0[2] + 2 * u * e * A.pm[2] + e * e * A.p1[2],
    ];
    const mv = V.sub(np, C.pos), stepD = V.len(mv);
    C.vel = V.mul(mv, 1 / Math.max(dt, 1e-4));
    C.speed = V.len(C.vel);
    C.pos = np;
    const bowW = toW([0, 6, SK.Z_BOW]);
    const toBow = V.sub(bowW, np), toBowD = V.len(toBow);
    const dirMove = stepD > 1e-3 ? V.mul(mv, 1 / stepD) : C.f;
    const dirBow = toBowD > 1e-3 ? V.mul(toBow, 1 / toBowD) : dirW([0, 0, -1]);
    const blend = V.lerp(dirMove, dirBow, smooth(0.45, 0.95, k));
    const wantF = V.len(blend) > 1e-4 ? V.norm(blend) : dirBow;
    const fSeed = V.dot(C.f, wantF) < -0.98 ? V.norm(V.add(C.f, V.mul(C.r, 0.25))) : C.f;
    C.f = V.norm(V.lerp(fSeed, wantF, Math.min(1, dt * 4.5)));
    let wantU = V.sub(Y, V.mul(C.f, V.dot(Y, C.f)));
    if (V.len(wantU) < 1e-4) wantU = V.sub(C.u, V.mul(C.f, V.dot(C.u, C.f)));
    if (V.len(wantU) > 1e-4) {
      const uTgt = V.norm(wantU);
      const uSeed = V.dot(C.u, uTgt) < -0.98 ? V.norm(V.add(C.u, V.mul(C.r, 0.25))) : C.u;
      C.u = V.norm(V.lerp(uSeed, uTgt, Math.min(1, dt * 4.5)));
    }
    C.r = V.norm(V.cross(C.f, C.u));
    C.u = V.norm(V.cross(C.r, C.f));
    C.lp = C.pos.slice(); C.lv = C.vel.slice(); C.lf = C.f.slice(); C.lu = C.u.slice();
    placeCraft(C);
    if (k >= 1) {
      C.autoDock = null; C.vel = [0, 0, 0]; C.lv = [0, 0, 0]; C.speed = 0;
      landCraft();
    }
  }
  function craftStep(inp, dt, use, alt) {
    const C = S.craft;
    C.t += dt;
    if (C.dead) {
      C.dead += dt;
      if (C.dead > 1.6 && C.dead < 100) { C.dead = 100; COL.fadeThen(function () { endCraft('大型重採掘艦が大破しました…\n自動で母船に回収されました（積み荷は失われました）'); }, 400); }
      return '';
    }
    if (C.autoDock) {
      if ((inp.f || 0) !== 0) {
        C.autoDock = null; C.vel = V.mul(C.vel, 0.25); C.lv = C.vel.slice(); C.speed *= 0.25;
        COL.toast('自動着艦を解除しました', 2.5);
      } else {
        if (SS.setBeams) SS.setBeams(false);
        autoDockStep(C, dt);
        return '自動誘導で母船へ着艦中…（W / S で解除）';
      }
    }
    const atHangar = nearHangar(C);
    const autoDockOk = canAutoDock(C);
    // ---- 飛ぶ・着陸・離陸（js/planet_fly.js） ----
    const fl = PF.step(C, inp, dt, use && !atHangar);
    if (fl.act === 'exit') { exitCraft(); return ''; }
    const flying = C.state === 'fly';
    // 隕石・残骸・母船にはめり込まない（大型船体に合わせて余裕 18m）
    if (!C.frame) {
      const obs = SS.rocks.concat(SS.wrecks || []);
      for (let k = 0; k < obs.length; k++) {
        const a = obs[k], d = V.sub(C.pos, a.pos), l = V.len(d), lim = a.rad * (a.left === undefined || a.left > 0 ? 1.05 : 0.7) + 18;
        if (l < lim && l > 1e-3) { const n = V.mul(d, 1 / l), vn = V.dot(C.vel, n); C.pos = V.add(a.pos, V.mul(n, lim)); if (vn < 0) C.vel = V.sub(C.vel, V.mul(n, vn)); if (C.pulse > 0) { C.pulse = 0; C.speed = Math.min(C.speed, 400); } }
      }
      const lp = toL(C.pos);
      if (hullPush(lp, 18)) { C.pos = toW(lp); C.vel = V.mul(C.vel, 0.5); C.speed *= 0.5; if (C.pulse > 0) C.pulse = 0; }
      const lim = PLN.active() ? 3.0e6 : 9000;
      if (V.len(C.pos) > lim) { C.pos = V.mul(V.norm(C.pos), lim); if (C.pulse > 0) C.pulse = 0; }
      C.lp = C.pos.slice(); C.lv = C.vel.slice();
    }
    const b = { f: C.f, u: C.u, r: C.r };
    // ねらう隕石（射程 300m・広角自動ロックオン）
    let best = null, bestA = 1e9;
    if (flying && !C.frame) SS.rocks.forEach(function (a) {
      if (a.left <= 0) return;
      const d = V.sub(a.pos, C.pos), dist = V.len(d);
      if (dist - a.rad > 300) return;
      const ang = Math.acos(clamp(V.dot(d, b.f) / dist, -1, 1));
      if (ang < Math.atan2(a.rad, dist) + 0.30 && ang < bestA) { best = a; bestA = ang; }
    });
    C.target = best;
    const R = ECON.REGIONS[S.region];
    const mining = !!best && ((mouseL && document.pointerLockElement) || keyF);
    C.mineLock = mining;
    let note = '', firing = false;
    if (best) {
      const o = best.rare ? R.rare : R.ores[best.ore];
      const full = !best.rare && COL.holdCount(C.cargo) >= ECON.CRAFT_HOLD;
      if (full) note = '積み荷がいっぱいです。母船（◇）へ戻って着艦しましょう';
      else if (!mining) note = (best.rare ? '★ ' : '') + o.name + '（1個 ' + COL.fmtCr(o.value) + '）残り ' + best.left + ' 個　／　左クリック長押し（または F）で3連高速採掘';
      else {
        firing = true;
        const need = best.rare ? 2.0 : 0.65;
        C.mineT += dt;
        const q = Math.min(10, Math.floor(C.mineT / need * 10));
        note = (best.rare ? '★ ' : '') + o.name + ' を高速採掘中 ' + '■'.repeat(q) + '□'.repeat(10 - q);
        if (C.mineT >= need) {
          C.mineT = 0; best.left--;
          C.cargo[o.id] = (C.cargo[o.id] | 0) + 1;
          if (best.rare) COL.toast('★ ' + o.name + ' を手に入れた！\n母船に持ち帰り、コロニーで売ると ' + COL.fmtCr(o.value), 6);
          if (best.left <= 0) { best.mesh.material = SS.deadMat(); best.mesh.scale.multiplyScalar(0.7); if (best === SS.rare) SS.rare = null; }
        }
      }
    }
    C.firingMine = firing;
    if (!firing) C.mineT = 0;
    // 両翼4門の連装重プラズマ機関砲（左右同時斉射＋軽量オートリード収束）
    C.cool -= dt;
    const shoot = flying && (mouseR || keyG || (mouseL && !best && document.pointerLockElement));
    if (shoot && C.cool <= 0) {
      C.cool = 0.11; C.gun = -C.gun;
      const A = SK.CRAFT_ANCHORS;
      const mL = craftLocalToW(C, C.gun > 0 ? A.gunL1 : A.gunL2);
      const mR = craftLocalToW(C, C.gun > 0 ? A.gunR1 : A.gunR2);
      // 照準付近（6.5°以内・2600m以内）に敵がいれば予測位置へ収束、無ければ前方 900m へ収束
      let aimPt = V.add(C.pos, V.mul(b.f, 900)), bestEA = 0.115;
      SS.enemies.forEach(function (e) {
        if (!e.alive) return;
        const d = V.sub(e.pos, C.pos), dist = V.len(d);
        if (dist > 2600 || dist < 10) return;
        const ang = Math.acos(clamp(V.dot(d, b.f) / dist, -1, 1));
        if (ang < bestEA) { bestEA = ang; aimPt = V.add(e.pos, V.mul(e.vel, dist / 1600 * 0.85)); }
      });
      SS.fire(mL, V.norm(V.sub(aimPt, mL)), true, 1600, 1);
      SS.fire(mR, V.norm(V.sub(aimPt, mR)), true, 1600, 1);
      if (COL.sfx) COL.sfx('laser', 0);
    }
    // 3連収束採掘プラズマレーザー（左右プロング先端＋中央ドリル砲）
    if (firing) {
      const A = SK.CRAFT_ANCHORS;
      const fL = craftLocalToW(C, A.beamL), fR = craftLocalToW(C, A.beamR), fC = craftLocalToW(C, A.beamC);
      const to = V.add(best.pos, V.mul(V.norm(V.sub(fC, best.pos)), best.rad * 0.92));
      SS.setBeams(true, [fL, fR, fC], to, C.t);
    } else if (SS.setBeams) SS.setBeams(false);
    placeCraft(C);
    // 着艦（母船の近くなら E で即着艦、1.2km 以内なら Q で自動誘導着艦）
    if (atHangar && flying) {
      if (use) { landCraft(); return ''; }
      const hasCargo = COL.holdCount(C.cargo) > 0;
      if (C.t < 8 && !hasCargo) return 'W 前進 ／ S 後退（キーを離すと自動停止）　／　E: 母船へ戻る';
      return 'E: 母船に着艦する' + (hasCargo ? '（採掘物を貨物室へ）' : '');
    }
    if (autoDockOk && flying && alt) { startAutoDock(C); return ''; }
    if (fl.text) return fl.text;
    if (note) return note;
    if (autoDockOk && flying && C.t > 6) return '母船に接近中（あと ' + Math.round(dockDist(C)) + ' m）　Q: 自動着艦 ／ キーを離すと停止';
    return !C.frame && COL.holdCount(C.cargo) === 0 && !PLN.active() ? '隕石に近づいて機首を向けると3連採掘レーザーで掘れます' : '';
  }
  // 惑星の上を歩いているとき
  function footStep(inp, dt, use, call) {
    const Fo = S.foot, C = S.craft;
    PF.footStep(Fo, inp, dt);
    // 呼んだ船が飛んでくる途中（着陸の動き）も進める
    if (C.state !== 'landed') PF.step(C, { f: 0, s: 0, yaw: 0, pitch: 0 }, dt, false);
    else PF.syncRC(C);
    C.t += dt;
    placeCraft(C);
    const d = C.frame === Fo.pl ? V.len(V.sub(C.lp, Fo.p)) : 1e9;
    if (Fo.hot > 0) return '溶岩は熱すぎて近づけません';
    if (d < 25 && C.state === 'landed') {
      if (use) { boardCraft(); return ''; }
      return 'E: 大型重採掘艦に乗る';
    }
    if (call) {
      if (C.state === 'land') return '船が向かっています…';
      if (d < 75) return '船はすぐそばにあります';
      const why = PF.summon(C, Fo);
      COL.toast(why || '船を呼びました。目の前に着陸します', 3);
      return '';
    }
    if (C.state === 'land') return '船が向かっています…';
    return '';
  }

  // ================= 毎フレーム（船に乗っているとき） =================
  //  p: プレイヤー（ワールドの位置は船の中の位置に合わせておく。音や周りの動きのため）
  COL.shipStep = function (p, inp, dt, use, alt, call) {
    S.t += dt;
    if (PLN.active()) PLN.tick();                 // 惑星の自転（このフレームの中では同じ回転を使う）
    const shogiActive = !!(COL.SHIP_SHOGI && COL.SHIP_SHOGI.isActive());
    if (mapOpen || shogiActive) { inp = { f: 0, s: 0, ud: 0, yaw: 0, pitch: 0 }; use = alt = call = false; }
    if (S.auto) autoStep(dt);
    if (COL.isFading()) use = alt = call = false;
    let text = '', fade = false;
    doorStep(dt);
    if (S.mode === 'shogi') {
      text = '';
    } else if (S.mode === 'walk') {
      walkStep(inp, dt);
      // 個室・船長室に入ったら名前を出す
      const rm = SK.roomAt ? SK.roomAt(S.w.p) : null;
      if (rm !== S.room) { S.room = rm; if (rm) COL.toast(rm.name, 2.2); }
      const s = nearSpot();
      if (s) { text = spotAction(s, use, alt); fade = s.id === 'tv' && COL.tvOn(s.tv); }     // fade: テレビを見ている間の案内（じっとしていると消える。app.js）
      else if (S.w.inPool) {
        if (use) S.w.soak = !S.w.soak;
        text = S.w.inPool.name + '　E: ' + (S.w.soak ? '立ち上がる' : '湯船に浸かる') + '（Shift で深く潜る）';
      } else if (S.auto) text = S.auto.kind === 'warp' ? 'ワープ中…' : S.auto.kind === 'undock' ? '発進中…' : '入港中…';
    } else if (S.mode === 'helm') text = helmStep(inp, dt, use, alt);
    else if (S.mode === 'craft' && S.craft) text = craftStep(inp, dt, use, alt);
    else if (S.mode === 'foot' && S.foot) text = footStep(inp, dt, use, call);
    // 宙域の動き（敵・弾・爆発）
    if (S.region !== 0) {
      const C = S.craft && !S.craft.dead && S.mode === 'craft' ? S.craft : null;
      const res = SS.update(dt, S.t, C ? { pos: C.pos, vel: C.vel } : null);
      if (C && res.dmg) {
        C.shield -= res.dmg;
        C.shieldDelay = 3.5;
        if (COL.sfx) COL.sfx('hurt', 0);
        if (C.shield <= 0) {
          C.shield = 0; C.dead = 0.001; SS.boom(C.pos, 55); SS.craft.visible = false;
          if (SS.setBeams) SS.setBeams(false); else SS.beam.visible = SS.spark.visible = false;
          if (SS.setCraftFx) SS.setCraftFx(0, 0, false);
        }
      } else if (C && C.shield < C.maxShield) {
        C.shieldDelay = Math.max(0, (C.shieldDelay || 0) - dt);
        if (C.shieldDelay <= 0) C.shield = Math.min(C.maxShield, C.shield + 14 * dt);
      }
      if (res.kills) {
        const R = ECON.REGIONS[S.region], b = (R.bounty || 0) * res.kills;
        COL.save.money += b; COL.storeSave();
        COL.toast('宇宙人の船を撃墜！　報酬 +' + COL.fmtCr(b) + (SS.enemiesLeft() ? '　（残り ' + SS.enemiesLeft() + ' 機）' : '\nこの宙域の敵はいなくなりました'), 4);
      }
    } else SS.time(S.t);
    // プレイヤーのワールドの位置（船の中の目の位置、採掘艇、または惑星の上）
    if (S.mode === 'foot' && S.foot) { p.pos = PLN.toRC(S.foot.pl, S.foot.p); p.vel = PLN.dirToRC(S.foot.pl, S.foot.v); }
    else {
      p.pos = S.mode === 'craft' && S.craft ? S.craft.pos.slice() : toW(S.w.p);
      p.vel = S.mode === 'craft' && S.craft ? S.craft.vel.slice() : (S.mode === 'helm' || S.auto) ? S.vel.slice() : dirW(S.w.v);
    }
    updateHud(dt);
    return { text: text, fade: fade };
  };
  let hudT = 0;
  function updateHud(dt) {
    hudT -= dt;
    if (hudT > 0) return;
    hudT = 0.15;
    if (S.mode === 'helm') {
      hudEl.textContent = '宇宙船アクアリス号　操縦席\n' +
        '宙域　　 ' + ECON.REGIONS[S.region].name + (S.docked ? '（ドックに停泊中）' : '') + '\n' +
        '速度　　 ' + Math.round(V.len(S.vel)) + ' m/s\n' +
        '貨物室　 ' + COL.holdCount(S.hold) + ' / ' + ECON.SHIP_HOLD + '　売値の見込み ' + COL.fmtCr(COL.holdValue(S.hold)) + '\n' +
        (S.docked ? 'Q 発進 ／ E 席を立つ' : 'W S 前後 ／ A D 左右 ／ Space Shift 上下 ／ W二回押し 高速 ／ E 席を立つ');
    } else if (S.mode === 'craft' && S.craft) {
      const C = S.craft, R = ECON.REGIONS[S.region], parts = [];
      for (const id in C.cargo) if (C.cargo[id] > 0) parts.push(ECON.ITEMS[id].name + ' ' + C.cargo[id]);
      const sh = Math.max(0, Math.round(C.shield)), maxSh = C.maxShield || CRAFT_MAX_SHIELD;
      const shBars = Math.ceil(sh / maxSh * 10), regen = sh < maxSh && (C.shieldDelay || 0) <= 0 ? ' ⚡回復中' : '';
      hudEl.textContent = '大型重採掘艦　' + R.name + '\n' +
        PF.hudLines(C).join('\n') + '\n' +
        'シールド ' + '■'.repeat(shBars) + '□'.repeat(10 - shBars) + ' ' + sh + ' / ' + maxSh + regen + '\n' +
        '積み荷　 ' + COL.holdCount(C.cargo) + ' / ' + ECON.CRAFT_HOLD + (parts.length ? '（' + parts.join('・') + '）' : '') + '\n' +
        '売値の見込み ' + COL.fmtCr(COL.holdValue(C.cargo)) + '\n' +
        (C.frame ? '' : 'レア反応 ' + (SS.rare ? 'あり（◆ の方向）' : 'なし') + (R.enemies ? '　敵 ' + SS.enemiesLeft() + ' 機' : '') + '\n') +
        PF.helpText(C) + '\n左クリック長押し・F 3連採掘レーザー ／ 右クリック・G 連装プラズマ砲';
    } else if (S.mode === 'foot' && S.foot) {
      const Fo = S.foot, pl = Fo.pl, T = pl.T, C = S.craft, fuel = Math.round(Fo.fuel * 10);
      const alt = V.len(Fo.p) - pl.R - (pl.sea || 0);
      hudEl.textContent = '惑星 ' + pl.name + '（' + T.label + '）\n' +
        '気温　　 ' + T.temp + '　重力 ' + T.g.toFixed(2) + ' G' + (T.atmo ? '' : '　大気なし') + '\n' +
        (pl.sea !== null ? '海面から ' + Math.round(alt) + ' m\n' : '標高　　 ' + Math.round(alt) + ' m\n') +
        'ジェットパック ' + '■'.repeat(fuel) + '□'.repeat(10 - fuel) + '\n' +
        '船まで　 ' + PF.km(V.len(V.sub(C.lp, Fo.p))) + '\n' +
        T.info + '\n' +
        'WASD 歩く ／ W二回押し・Shift 走る ／ Space ジャンプ（長押しでジェットパック）\nE 船に乗る ／ C 船を呼ぶ';
    }
  }
  // 画面左上の表示に使う
  COL.shipHudText = function () {
    if (S.mode === 'foot' && S.foot) {
      return '場所　 惑星' + S.foot.pl.name + '（' + S.foot.pl.T.label + '）の地表\n' +
             '宙域　 ' + ECON.REGIONS[S.region].name + '\n' +
             '貨物室 ' + COL.holdCount(S.hold) + ' / ' + ECON.SHIP_HOLD + '（' + COL.fmtCr(COL.holdValue(S.hold)) + '）';
    }
    const where = S.mode === 'shogi' ? '1階・和モダン将棋サロン' : S.mode === 'craft' ? '採掘艇' + (S.craft && S.craft.frame ? '・惑星' + S.craft.frame.name + (S.craft.atmo ? 'の空' : 'のそば') : '') : S.mode === 'helm' ? '2階・操縦席' : ZONE_NAME[zoneOf(S.w.p)] + (S.room ? '・' + S.room.name : '') + (S.w.swim ? '・水泳' : S.w.inPool ? '・' + S.w.inPool.name : S.w.fly ? '・飛行' : '');
    return '場所　 宇宙船アクアリス号・' + where + '\n' +
           '宙域　 ' + ECON.REGIONS[S.region].name + (S.docked ? '（宇宙港ドックに停泊中）' : '') + '\n' +
           '貨物室 ' + COL.holdCount(S.hold) + ' / ' + ECON.SHIP_HOLD + '（' + COL.fmtCr(COL.holdValue(S.hold)) + '）';
  };
  COL.shipModeName = function () {
    if (S.mode === 'shogi') return '将棋対局';
    if (S.mode === 'foot' && S.foot) return S.foot.swim ? '水泳' : S.foot.jet ? 'ジェットパック' : '徒歩';
    return S.mode === 'craft' ? '採掘艇・' + (S.craft ? (S.craft.autoDock ? '自動着艦中' : PF.modeName(S.craft)) : '') : S.mode === 'helm' ? '操縦' : S.w.fly ? '飛行' : S.w.swim ? '水泳' : S.w.inPool ? S.w.inPool.name : '徒歩';
  };
  // Space を「二回押し」で別の働きにしない（採掘艇のパルスエンジン・惑星のジェットパック）。app.js から
  COL.shipWantsSpace = function () { return COL.aboard && (S.mode === 'craft' || S.mode === 'foot'); };
  // T の早送りの速さ（船の中はずっと速い。惑星の上と惑星のそばでは、空の動きが見えるくらいに）
  COL.shipTimeScale = function () { return S.mode === 'foot' || (S.mode === 'craft' && S.craft && S.craft.frame) ? 60 : 480; };
  COL.shipUnderwater = function () { return SK.U.wmode.value > 1.5; };
  // 音（sound.js から）
  COL.shipSoundInfo = function () {
    if (!COL.aboard) return null;
    const zone = zoneOf(S.w.p), lp = SK.U.camL.value;
    const nearSea = S.mode === 'walk' && zone === 0 ? Math.max(0.3, 1 - Math.max(0, lp.z - 15) / 40) : 0;
    const C = S.craft, Fo = S.foot;
    const v = S.mode === 'craft' && C ? Math.min(Math.abs(C.speed), 600) : V.len(S.vel);
    // 惑星の風（大気のある星の地表・大気の中を飛んでいるとき。突入の炎の音も）
    let wind = 0;
    if (S.mode === 'foot' && Fo && Fo.pl.T.atmo) wind = 0.1 + 0.08 * Math.min(1, V.len(Fo.v) / 10) + (Fo.jet ? 0.05 : 0);
    else if (S.mode === 'craft' && C && C.frame && C.atmo && C.frame.T.atmo) wind = 0.06 + 0.14 * Math.min(1, C.speed / 450) + C.heat * 0.35;
    const pulse = S.mode === 'craft' && C && C.pulse >= 1 ? 0.7 : 0;
    const walking = S.mode === 'walk' && !S.w.fly && !S.w.swim;
    const walkSpd = walking ? Math.hypot(S.w.v[0], S.w.v[2]) : (S.mode === 'foot' && Fo && !Fo.swim && !Fo.jet ? V.len(Fo.v) : 0);
    const shipSurf = S.mode === 'foot' ? 'sand'
      : S.w.inPool ? 'water'
      : zone === 0 ? (S.w.p[1] < 0.25 ? 'water' : (S.w.p[2] > 26 || Math.abs(S.w.p[0]) < 12 ? 'sand' : 'wood'))
      : 'wood';
    return { waves: nearSea, uw: COL.shipUnderwater() && S.mode !== 'foot' && S.mode !== 'craft' ? 1 : 0, dock: S.docked && S.region === 0 ? 0.3 : 0,
             engine: (S.mode === 'craft' && C && C.state !== 'landed') || S.mode === 'helm' || !!S.auto, speed: v, warp: Math.max(S.warpK, pulse), wind: wind,
             lounge: S.mode === 'walk' || S.mode === 'shogi', walkSpeed: walkSpd, surface: shipSurf };
  };

  // ================= カメラと、描く前の準備 =================
  COL.shipCamera = function (camera) {
    let near = 0.1;
    if (S.mode === 'shogi' && COL.SHIP_SHOGI) {
      near = COL.SHIP_SHOGI.camera(camera, toW, Y);
    } else if (S.mode === 'helm') {
      const o = COL.shipCamOffset;                // 確認用: ?hcam=x,y,z（船の座標でのカメラの位置。船の中心を見る）
      const cp = o ? toW(o) : V.add(V.add(S.P, V.mul(Z, -620)), V.mul(Y, 210)), tg = o ? toW([0, 10, 0]) : V.add(V.add(S.P, V.mul(Z, 200)), V.mul(Y, 20));
      camera.position.set(cp[0], cp[1], cp[2]); camera.up.set(Y[0], Y[1], Y[2]); camera.lookAt(tg[0], tg[1], tg[2]);
      near = 2;
    } else if (S.mode === 'craft' && S.craft) {
      // 大型重採掘艦の後ろ上からダイナミックに追いかける（翼幅 34m と4基エンジン推進炎が映える距離）
      const C = S.craft, pl = C.frame;
      let cp = V.add(V.add(C.lp, V.mul(C.lf, -66)), V.mul(C.lu, 18.5)), tg = V.add(V.add(C.lp, V.mul(C.lf, 80)), V.mul(C.lu, 5)), up = C.lu;
      if (pl) {
        const cr = V.len(cp), cd = V.mul(cp, 1 / cr), g = PLN.floorR(pl, cd) + 2.5;
        if (cr < g) cp = V.mul(cd, g);
        cp = PLN.toRC(pl, cp); tg = PLN.toRC(pl, tg); up = PLN.dirToRC(pl, up);
      }
      if (C.heat > 0.05 || C.scrape > 0) {
        const k = C.heat * 0.35 + C.scrape * 0.5, w = [Math.sin(S.t * 61), Math.sin(S.t * 47 + 1), Math.sin(S.t * 53 + 2)];
        cp = V.add(cp, V.mul(w, k));
      }
      camera.position.set(cp[0], cp[1], cp[2]); camera.up.set(up[0], up[1], up[2]); camera.lookAt(tg[0], tg[1], tg[2]);
      near = 1;
    } else if (S.mode === 'foot' && S.foot) {
      // 惑星の上: 一人称
      const Fo = S.foot, pl = Fo.pl, e = PLN.toRC(pl, PF.footEye(Fo)), d = PLN.dirToRC(pl, PF.footLook(Fo)), up = PLN.dirToRC(pl, V.norm(Fo.p));
      camera.position.set(e[0], e[1], e[2]); camera.up.set(up[0], up[1], up[2]);
      camera.lookAt(e[0] + d[0], e[1] + d[1], e[2] + d[2]);
      near = 0.12;
      PLN.setLamp(pl, d, 1 / 60);                 // 夜は自動で明かりが点く
    } else {
      const W = S.w, cp = Math.cos(W.pitch);
      const e = toW([W.p[0], W.p[1] + COL.EYE - (W.crouch || 0), W.p[2]]), d = dirW([Math.sin(W.yaw) * cp, Math.sin(W.pitch), Math.cos(W.yaw) * cp]);
      let sh = [0, 0, 0];
      if (S.warpK > 0.2) sh = V.mul(dirW([Math.sin(S.t * 53), Math.sin(S.t * 71), 0]), 0.04 * S.warpK);
      camera.position.set(e[0] + sh[0], e[1] + sh[1], e[2] + sh[2]); camera.up.set(Y[0], Y[1], Y[2]);
      camera.lookAt(e[0] + d[0], e[1] + d[1], e[2] + d[2]);
    }
    if (S.mode !== 'foot' && PLN.lampK > 0) PLN.setLamp(null, null, 1 / 60);
    if (Math.abs(camera.near - near) > 1e-3 || camera.far < 120000) { camera.near = near; camera.far = Math.max(camera.far, 120000); camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    // 目印
    if (S.mode === 'craft' && S.craft) {
      const C = S.craft, b = { f: C.f, u: C.u }, hw = toW(HANGAR_L), hd = V.len(V.sub(C.pos, hw));
      if (nearHangar(C)) {
        marks.ship.style.color = '#7effb2';
        mark(marks.ship, hw, '◎ 母船・着艦OK！（E で着艦） ' + PF.km(hd), camera);
      } else {
        marks.ship.style.color = '#9fe8ff';
        mark(marks.ship, hw, '◇ 母船（着艦） ' + PF.km(hd) + (canAutoDock(C) ? ' ［Q 自動着艦］' : ''), camera);
      }
      const pm = PF.planetMarks(C);
      for (let k = 0; k < marks.planets.length; k++) { if (pm[k]) mark(marks.planets[k], pm[k].pos, pm[k].label, camera); else marks.planets[k].style.display = 'none'; }
      marks.craft.style.display = 'none';
      if (SS.rare) mark(marks.rare, SS.rare.pos, '◆ レア反応 ' + km(V.len(V.sub(C.pos, SS.rare.pos))), camera); else marks.rare.style.display = 'none';
      mark(marks.cross, V.add(C.pos, V.mul(b.f, 600)), '＋', camera);
      let n = 0;
      SS.enemies.forEach(function (e) {
        if (!e.alive || n >= marks.enemy.length) return;
        const d = V.len(V.sub(e.pos, C.pos));
        if (d < 3500) mark(marks.enemy[n++], e.pos, '✕ 敵 ' + km(d), camera);
      });
      for (; n < marks.enemy.length; n++) marks.enemy[n].style.display = 'none';
    } else if (S.mode === 'foot' && S.foot && S.craft) {
      const Fo = S.foot, C = S.craft, d = V.len(V.sub(C.lp, Fo.p));
      if (d > 38) mark(marks.craft, V.add(C.pos, V.mul(C.u, 8)), '▽ 大型重採掘艦 ' + PF.km(d), camera); else marks.craft.style.display = 'none';
    } else if (COL.aboard) hideMarks();
  };
  // 描く前に毎フレーム呼ぶ（乗っていなくても）: 照明・水・生き物・ワープの光
  COL.shipPreRender = function (camera, dt) {
    if (!root) return;
    const U = SK.U, cam = [camera.position.x, camera.position.y, camera.position.z], cl = toL(cam);
    U.camL.value.set(cl[0], cl[1], cl[2]);
    U.time.value = S.t + (COL.aboard ? 0 : performance.now() / 1000 % 3600);
    const inDock = S.region === 0 && S.docked;
    const L = SS.setLight(S.region, inDock), sl = dirL(L.sun);
    U.envSunL.value.set(sl[0], sl[1], sl[2]);
    U.envSunC.value.setRGB(L.sunC[0], L.sunC[1], L.sunC[2]).multiplyScalar(inDock ? 0.25 : 1);
    if (inDock) U.envAmbC.value.setRGB(0.42, 0.44, 0.50); else U.envAmbC.value.setRGB(L.amb[0] * 1.4, L.amb[1] * 1.4, L.amb[2] * 1.4);
    // 1階の空の照明（コロニーと同じ時刻。6時に昇り 18時に沈む）
    const h = COL.clock, phi = Math.PI * (h - 6) / 12, elev = Math.sin(phi);
    const sd = V.norm([Math.cos(phi) * 0.9, elev, -0.35]);
    U.skySunL.value.set(sd[0], sd[1], sd[2]);
    const day = smooth(-0.05, 0.25, elev);
    U.dayK.value = day;
    const warm = smooth(0.05, 0.5, elev), sk = 0.95 * smooth(-0.02, 0.2, elev);
    U.skySunC.value.setRGB((1.0) * sk, (0.55 + 0.42 * warm) * sk, (0.30 + 0.60 * warm) * sk);
    U.skyAmbC.value.setRGB(0.05 + 0.45 * day, 0.07 + 0.49 * day, 0.13 + 0.55 * day);
    U.wfogC.value.setRGB(0.05, 0.32, 0.42).multiplyScalar(0.18 + 0.82 * day);
    // カメラが船の中（ガラスの球か本体の部屋）にいるか、水の中か（海または屋内プール・ジャグジー・浴槽）
    const inside = SK.insideShip(cl[0], cl[1], cl[2]);
    const poolEye = inside ? waterZoneAt(cl) : null;
    const inPoolUw = !!poolEye && cl[1] < poolEye.yWat;
    if (inPoolUw) U.wfogC.value.setRGB(0.08, 0.42, 0.56);
    U.inDomeK.value = inside ? 1 : 0;
    U.wmode.value = inside ? ((cl[2] < SK.DOOR_Z && cl[1] < 0 && SK.floorY(cl[0], cl[2]) < 0) || inPoolUw ? 2 : 1) : 0;
    U.engineK.value = S.auto ? 0.8 : clamp(V.len(S.vel) / 120, 0.15, 1);
    const dist = V.len(V.sub(cam, S.P));
    root.visible = (S.region !== 0 || COL.aboard || (dist < 9000 && cam[2] < 200)) && dist < 90000;      // コロニーの中からと、惑星へ降りて遠く離れたときは描かない
    SK.update(dt, U.time.value, dist < 520, M, (COL.aboard && S.mode === 'walk') ? S.w.p : null);
    // ワープの光。採掘艇のパルスエンジンでも、進む向きに星が流れる
    const C = S.mode === 'craft' ? S.craft : null, pk = C && C.pulse > 0 ? (C.pulse >= 1 ? 0.42 : C.pulse * 0.5) : 0;
    if (pk > S.warpK) SS.setWarp(pk, C.f); else SS.setWarp(S.warpK, Z);
    if (PLN.active()) PLN.preRender(camera, dt);          // 惑星: 細かさの切り替え・大気の光（js/planet.js）
  };

  // ================= 保存 =================
  function recordShip() {
    if (!COL.aboard) { COL.save.shipAt = null; return; }
    const w = S.mode === 'craft' || S.mode === 'foot' ? SK.CRAFT_STAND.slice() : S.mode === 'helm' ? SK.HELM_STAND.slice() : S.w.p.slice();
    const docked = S.docked || (S.auto && S.auto.kind === 'dock');
    COL.save.shipAt = { region: S.auto && S.auto.kind === 'warp' ? S.auto.to : S.region, docked: !!docked && S.region === 0, w: w, yaw: S.w.yaw, pitch: S.w.pitch,
                        P: S.P.slice(), q: [S.q.x, S.q.y, S.q.z, S.q.w], seed: S.seed };
    COL.save.shipHold = S.hold;
  }
  COL.shipRecord = recordShip;
  // セーブデータを読んだとき（app.js の applySave から）
  COL.syncShip = function (p) {
    if (!root) return;
    const sv = COL.save;
    S.hold = sv.shipHold || {}; sv.shipHold = S.hold;
    SK.setJelly(sv.jelly); SK.setWarpHolo(sv.warpOwned);
    S.auto = null; S.craft = null; S.foot = null; S.mode = 'walk'; S.warpK = 0; SS.craft.visible = false; if (heatFX) heatFX.visible = false;
    if (COL.SHIP_SHOGI && COL.SHIP_SHOGI.isActive()) COL.SHIP_SHOGI.close();
    if (SS.setBeams) SS.setBeams(false);
    if (SS.setCraftFx) SS.setCraftFx(0, 0, false);
    const a = sv.shipAt;
    if (!a || !sv.shipOwned) {
      COL.aboard = false; S.region = 0; S.docked = true; SS.enter(0, 0); placeIn(mainScene); setPose(DOCK_P, Q_DOCK);
      return;
    }
    S.region = a.region; S.seed = a.seed || 1; S.docked = a.docked;
    if (S.region === 0) { SS.enter(0, 0); placeIn(mainScene); }
    else { SS.enter(S.region, S.seed); placeIn(SS.scene); }
    if (S.docked) setPose(DOCK_P, Q_DOCK);
    else setPose(a.P, new THREE.Quaternion(a.q[0], a.q[1], a.q[2], a.q[3]).normalize());
    _m.makeRotationFromQuaternion(S.q);
    const e = _m.elements;
    S.hyaw = Math.atan2(e[8], -e[10]); S.hpitch = Math.asin(clamp(e[9], -1, 1));
    S.w = { p: a.w.slice(), v: [0, 0, 0], yaw: a.yaw, pitch: a.pitch, swim: false, fly: false };
    S.doorK = 0; SK.setDoor(0);
    COL.aboard = true;
    if (p) { p.pos = toW(S.w.p); p.vel = [0, 0, 0]; }
  };
  // 確認用: ?shipcmd=undock|warpK|dock（起動の少し後に、発進・ワープ・入港を始める）
  COL.debugShipCmd = function (cmd) {
    const m = /^warp(\d)$/.exec(cmd);
    if (cmd === 'undock') { sitHelm(); startUndock(); }
    else if (cmd === 'where') { /* 何もしない（&simt で歩かせて、最後の場所を表示する） */ }
    else if (cmd === 'dock') startDock();
    else if (cmd === 'fight' && S.craft && SS.rare) { S.craft.pos = V.add(SS.rare.pos, [0, 80, 650]); S.craft.lp = S.craft.pos.slice(); }
    else if (cmd === 'land' && S.craft) { const why = PF.startLand(S.craft); if (why) console.log('LAND ' + why); }
    else if (cmd === 'takeoff' && S.craft) PF.startTakeoff(S.craft);
    else if (cmd === 'pulse' && S.craft) { S.craft.pulse = 0.01; S.craft.pulseT = 0; }
    else if (m) { COL.save.warpOwned = true; COL.save.money = Math.max(COL.save.money, 5000000); chooseDest(parseInt(m[1], 10)); }
  };
  // 確認用: ?ship=1（船の中のビーチから）&deck=0（球のビーチ）|1|2 &region=k &warp=1 &jelly=1 &sfly=1
  COL.debugShipPos = function () {
    const C = S.craft, o = { zone: zoneOf(S.w.p), p: S.w.p.map(function (v) { return +v.toFixed(2); }), door: +S.doorK.toFixed(2), mode: S.mode };
    if (C) { o.state = C.state; o.alt = Math.round(C.alt); o.speed = Math.round(C.speed); o.frame = C.frame ? C.frame.name : null; o.pulse = C.pulse; o.atmo = C.atmo; o.pos = C.pos.map(Math.round); }
    if (S.foot) { o.footAlt = +(V.len(S.foot.p) - PLN.groundR(S.foot.pl, V.norm(S.foot.p))).toFixed(2); o.fuel = +S.foot.fuel.toFixed(2); }
    if (PLN.debugStats) o.planet = PLN.debugStats();
    return o;
  };
  COL.debugShip = function (p, o) {
    const sv = COL.save;
    sv.shipOwned = true;
    if (o.warp) sv.warpOwned = true;
    if (o.jelly) sv.jelly = true;
    SK.setJelly(sv.jelly); SK.setWarpHolo(sv.warpOwned);
    COL.aboard = true; S.mode = 'walk';
    if (o.region > 0) { S.region = o.region; S.seed = 777; S.docked = false; SS.enter(o.region, 777); placeIn(SS.scene); setPose([0, 0, 0], Q_STD); }
    const d = o.deck || 0;
    if (d === 0) {
      const x = o.dx || 0, z = 34 + (o.dz || 0);
      S.w = { p: [x, SK.floorY(x, z) + 0.02, z], v: [0, 0, 0], yaw: o.yaw !== undefined ? o.yaw : Math.PI, pitch: o.pitch || 0, swim: false, fly: false };
    } else {
      const sp = SK.spots.find(function (s) { return s.id === 'elev' && s.deck === d; }), e = SK.ELEV[d];
      S.w = { p: [sp.p[0] + (o.dx || 0), (d === 1 ? SK.FL1 : SK.FL2) + 0.02, sp.p[2] + (o.dz || 0)], v: [0, 0, 0],
              yaw: o.yaw !== undefined ? o.yaw : Math.atan2(sp.p[0] - e[0], sp.p[2] - e[1]), pitch: o.pitch || 0, swim: false, fly: false };
    }
    if (o.y !== undefined) S.w.p[1] = o.y;
    if (o.helm) sitHelm();
    if (o.fly) S.w.fly = true;
    if (o.shogi && COL.SHIP_SHOGI) {
      COL.SHIP_SHOGI.startMatch(3);
      if (o.shogiDemo) setTimeout(function () { COL.SHIP_SHOGI.debugDemoMove(); }, 350);
    }
    if (o.craft && S.region) {
      S.craft = newCraft(); S.craft.vel = [0, 0, 0]; S.craft.speed = 0; PF.syncRC(S.craft);
      S.mode = 'craft'; SS.craft.visible = true; hudEl.style.display = 'block';
      if (o.planet !== undefined && PLN.list[o.planet]) debugPlanet(S.craft, PLN.list[o.planet], o);
      placeCraft(S.craft);
    }
    p.pos = S.mode === 'foot' ? PLN.toRC(S.foot.pl, S.foot.p) : S.mode === 'craft' ? S.craft.pos.slice() : toW(S.w.p);
  };
  // 確認用: 採掘艇を惑星の上に置く ?planet=番号&palt=地面からの高さ&plat=緯度&plon=経度&pyaw=向き&ppitch=機首の上下&landed=1&foot=1
  function debugPlanet(C, pl, o) {
    PLN.tick();
    const r = Math.PI / 180, la = (o.plat || 0) * r, lo = (o.plon || 0) * r;
    let dir = [Math.cos(la) * Math.cos(lo), Math.sin(la), Math.cos(la) * Math.sin(lo)];
    let east = V.norm(V.cross([0, 1, 0], dir)), north = V.cross(dir, east), yw = (o.pyaw || 0) * r;
    // &psun=太陽の高さ（度）: 太陽がその高さに見える所に置く。pyaw は太陽の方位からの角度
    if (o.psun !== undefined) {
      const s = PLN.dirToPL(pl, SS.LIGHT[S.region].sun), side = V.norm(V.cross(s, Math.abs(s[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), a = (90 - o.psun) * r;
      dir = V.norm(V.add(V.mul(s, Math.cos(a)), V.mul(side, Math.sin(a))));
      north = V.norm(V.sub(s, V.mul(dir, V.dot(s, dir)))); east = V.cross(north, dir);
      if (V.len(north) < 1e-3) { north = side; east = V.cross(north, dir); }
    }
    let f = V.norm(V.add(V.mul(north, Math.cos(yw)), V.mul(east, Math.sin(yw))));
    const pt = (o.ppitch || 0) * r;
    C.frame = pl;
    C.lf = V.norm(V.add(V.mul(f, Math.cos(pt)), V.mul(dir, Math.sin(pt)))); C.lu = V.norm(V.sub(dir, V.mul(C.lf, V.dot(dir, C.lf))));
    const alt = o.palt === undefined ? 1500 : o.palt;
    C.lp = V.mul(dir, PLN.floorR(pl, dir) + alt);
    C.speed = o.pspeed !== undefined ? o.pspeed : alt > pl.Ra - pl.R ? 300 : 70; C.lv = V.mul(C.lf, C.speed);
    if (o.landed || o.foot) {
      for (let k = 0; k < 200 && PLN.surface(pl, dir).h < (pl.sea === null ? -1e9 : pl.sea) + 3; k++) {
        const a = k * 2.4, st = (k + 1) * 150 / pl.R;
        dir = V.norm(V.add(dir, V.add(V.mul(east, Math.cos(a) * st), V.mul(north, Math.sin(a) * st))));
      }
      C.state = 'landed'; C.speed = 0; C.lv = [0, 0, 0];
      C.lp = V.mul(dir, PLN.groundR(pl, dir) + 0.02); C.lu = PLN.normalAt(pl, dir, 3); C.lf = V.norm(V.sub(f, V.mul(C.lu, V.dot(f, C.lu))));
    }
    PF.syncRC(C);
    if (o.foot) {
      exitCraft();
      if (o.fyaw !== undefined) { const Fo = S.foot, up = V.norm(Fo.p), rt = V.cross(Fo.fwd, up), a = o.fyaw * r; Fo.fwd = V.norm(V.add(V.mul(Fo.fwd, Math.cos(a)), V.mul(rt, Math.sin(a)))); }
      if (o.fpitch !== undefined) S.foot.pitch = o.fpitch * r;
    }
  }
})();
