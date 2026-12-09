// 起動・入力・メインループ
//  タイトル画面を先に表示してから、重い準備を始める（準備中もボタンが反応するように）
function appMain() {
  'use strict';
  const COL = window.COL, V = COL.V, BOOT = window.COL_BOOT;
  const $ = function (id) { return document.getElementById(id); };

  const q = new URLSearchParams(location.search);
  // GPU の名前（画質の自動選択と、画質設定の画面に出す）。WebGL が使えなければここで止める
  const GPU = (function () {
    try {
      const c = document.createElement('canvas'), gl = c.getContext('webgl') || c.getContext('experimental-webgl');
      if (!gl) return null;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const n = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      return n;
    } catch (e) { return null; }
  })();
  if (GPU === null) throw new Error(
    'WebGL（3D 描画）が使えません。\n\n' +
    '主な原因と対処法:\n' +
    '1. Linux等でGPUドライバ更新直後にバージョン不一致が起きている → PCを再起動すると解消し、高画質・60fpsで動きます。\n' +
    '2. 再起動せず今すぐ開きたい場合 → このフォルダの start.sh（またはデスクトップアイコン）から起動すると、自動でソフトウェアWebGL対応ウィンドウを開きます（Firefox でも開けます）。\n' +
    '3. ブラウザの設定で「ハードウェアアクセラレーション（グラフィック アクセラレーション）」が無効になっている → 有効にしてブラウザを再起動してください。'
  );
  function detectQuality() {
    if (/SwiftShader|llvmpipe|softpipe|Basic Render|Software/i.test(GPU)) return 0;     // GPU を使えていない
    if (/NVIDIA|GeForce|Radeon RX|Radeon Pro|Arc\(?TM\)? [AB]\d/i.test(GPU)) return 3;
    if (/Intel/i.test(GPU) && /HD Graphics|UHD Graphics 6\d\d|Iris.*(5\d\d|6[0-3]\d)|Mesa (DRI )?Intel/i.test(GPU)) return 1;   // 古い内蔵 GPU
    return 2;
  }
  let savedMode = 'auto';
  try { savedMode = localStorage.getItem('colQualityMode') || 'auto'; } catch (e) {}
  if (!/^(auto|[0-4])$/.test(savedMode)) savedMode = 'auto';
  // 軽い画質（最軽量・低）では、縁のギザギザを消す処理（アンチエイリアス）を使わない。これは作るときにしか決められない
  const resolveMode = function (m) { return m === 'auto' ? detectQuality() : parseInt(m, 10); };
  const AA = q.get('q') ? parseInt(q.get('q'), 10) >= 2 : resolveMode(savedMode) >= 2;

  // 奥行きの対数バッファは「隠れた画素も全部計算する」原因になるので使わない（?logz=1 で元に戻せる）
  const renderer = new THREE.WebGLRenderer({ antialias: AA, logarithmicDepthBuffer: q.get('logz') === '1', powerPreference: 'high-performance' });
  const baseDpr = AA ? Math.min(window.devicePixelRatio || 1, 2) : 1;
  renderer.setPixelRatio(baseDpr);
  document.body.appendChild(renderer.domElement);
  COL.gameCanvas = renderer.domElement;           // テレビのブラウザの操作からゲームに戻るとき、マウスを戻す先（テレビの画面のクリックも、ここで受ける）
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 1, 0.25, 60000);
  COL.buildWorld(scene);
  COL.buildCity(scene, renderer);
  COL.buildPort(scene);
  COL.buildVehicles(scene);
  COL.buildLife(scene);
  COL.buildWhales(scene);
  if (COL.buildAtmosphere) COL.buildAtmosphere(scene);
  // お金と持ち物。セーブデータはタイトル画面で選ぶ（それまでは何も持っていない状態で作っておく）
  //  確認用: ?money=金額 &own=1 &lamps=0|1（?auto=1 のときはセーブデータを使わず、保存もしない）
  COL.loadSave();
  if (q.get('money') !== null) COL.save.money = parseFloat(q.get('money')) || 0;
  if (q.get('own') === '1') COL.save.owned = true;
  if (q.get('lamps') !== null) for (let k = 0; k < COL.save.lamps.length; k++) COL.save.lamps[k] = q.get('lamps') === '1' ? 1 : 0;
  COL.buildSpace(scene);
  COL.buildMansion(scene);
  COL.buildHotel(scene);
  if (COL.buildMino) COL.buildMino(scene);  // 浜のテトトリ屋さん（落ちものパズル。js/mino.js）
  COL.buildStarship(scene);              // 宇宙船アクアリス号（js/starship.js）

  // ---- 画質の設定（タイトル画面で選ぶ。localStorage に覚える） ----
  let qAuto = true;
  const QNOTE = {
    auto: 'パソコンに合わせて選び、重いときは自動で軽くします。',
    0: '遠くを描かず、影・窓の中・水中の光の網目を切り、人や車を大きく減らし、クジラ・鳥・魚を出しません。解像度も下げます。',
    1: '描く距離を短くし、影を切り、人や車を半分にします。',
    2: '標準の画質です。',
    3: '遠くまで描き、影も広く出します。',
    4: '高性能なパソコン向け。砂・芝・壁の細かな凹凸、ガラスや車体・濡れた砂への映り込み、波打ち際の泡、物の隅の陰り、光のにじみを加えます。',
  };
  function chooseQuality(mode) {
    qAuto = mode === 'auto';
    try { localStorage.setItem('colQualityMode', String(mode)); } catch (e) {}
    COL.setQuality(resolveMode(String(mode)));
    refreshQButtons();
  }
  function refreshQButtons() {
    const cur = qAuto ? 'auto' : String(COL.getQuality());
    const bs = document.querySelectorAll('#qpanel [data-q]');
    for (let k = 0; k < bs.length; k++) bs[k].classList.toggle('sel', bs[k].getAttribute('data-q') === cur);
    $('qnote').textContent = QNOTE[cur] + '\n（このパソコンの GPU: ' + GPU + '）';
  }
  const qbs = document.querySelectorAll('#qpanel [data-q]');
  for (let k = 0; k < qbs.length; k++) {
    const b = qbs[k];
    b.addEventListener('click', function (e) {
      e.stopPropagation();
      const m = b.getAttribute('data-q');
      // アンチエイリアスの有無が変わるときは、作り直すためにページを読み込み直す
      if ((resolveMode(m) >= 2) !== AA) {
        try { localStorage.setItem('colQualityMode', m); } catch (err) {}
        $('qnote').textContent = '画質を切り替えています…';
        setTimeout(function () { location.reload(); }, 50);
        return;
      }
      chooseQuality(m);
    });
  }
  // 遊び方のモード: 開発者モード（キーで移動・高速飛行ができる）／ 普通にプレイ（歩く・車・乗り物だけ）
  //  確認用: ?auto=1 のときは開発者モード。?mode=normal で普通にプレイ
  function setMode(dev) {
    COL.devMode = dev;
    document.body.classList.toggle('dev', dev);
    if (!dev) player.fly = COL.inHubZone(player.pos);
  }
  // 選んだセーブデータを世界に反映する: モード・豪邸・最後にいた場所・時刻
  function applySave() {
    const s = COL.save;
    setMode(!!s.dev);
    COL.syncMansion();
    COL.clock = s.clock;
    if (s.pos) {
      const c = COL.toCyl(s.pos.p);
      player.pos = s.pos.p.slice(); player.vel = [0, 0, 0]; player.up = COL.frameAt(c.theta).up;
      player.fwd = s.pos.f.slice(); player.pitch = s.pos.pitch;
      player.fly = COL.devMode ? s.pos.fly : COL.inHubZone(player.pos);
      COL.stepPlayer(player, {}, 0);
    }
    COL.syncShip(player);                 // 宇宙船に乗ったまま保存していたら、船の中から
  }
  // 今いる場所を覚える（乗り物・採掘船に乗っている間は、乗る前の場所のまま）
  function recordPos() {
    if (!COL.saveId) return;
    COL.save.clock = COL.clock;
    if (COL.aboard) { COL.shipRecord(); return; }
    if (COL.pilot || COL.ride || COL.driving || COL.onTrain || COL.isFading()) return;
    COL.save.pos = { p: player.pos.slice(), f: player.fwd.slice(), pitch: player.pitch, fly: !!player.fly };
  }
  // 保存のしかた: お金・家・明かりが変わったときは、その場で自動で保存する（場所と時刻は書き換えない）。
  //  場所と時刻も含めた全部は、一時停止の画面の「上書き保存」で保存する
  const two = function (n) { return ('0' + n).slice(-2); };
  function showSaved() {
    const t = COL.save.updated ? new Date(COL.save.updated) : null;
    $('saveNote').textContent = !COL.saveId ? '（確認用の起動なので保存しません）'
      : '「' + COL.save.name + '」のセーブデータ　最後の保存 ' + (t ? (t.getMonth() + 1) + '/' + t.getDate() + ' ' + two(t.getHours()) + ':' + two(t.getMinutes()) : '—');
  }
  function manualSave() {
    if (!COL.saveId) return false;
    recordPos();
    const ok = COL.storeSave();
    showSaved();
    COL.toast(ok ? '上書き保存しました' : '保存できませんでした（ブラウザの保存領域がいっぱいかもしれません）', 3);
    return ok;
  }
  BOOT.start = function () {
    applySave();
    BOOT.titleOn = false;
    $('title').style.display = 'none';
    COL.initSound(); renderer.domElement.requestPointerLock();
  };
  // 最軽量: 描く距離の先は霧で隠し、カメラもそこまでしか描かない
  COL.onQuality = function (Q) {
    reapplyRes();
    const far = Q.far ? Q.far * 1.15 : 60000;
    if (camera.far !== far) { camera.far = far; camera.updateProjectionMatrix(); }
  };

  function resize() {
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  resize();

  // 開始位置: 陸地Aの中央、宇宙港側から3km、ガラスの端の方を向く
  // （確認用に URL で上書き可: ?th=度&z=m&h=m&yaw=度&pitch=度&fly=1&auto=1）
  const num = function (k, d) { const v = parseFloat(q.get(k)); return isFinite(v) ? v : d; };
  const rad = Math.PI / 180;
  // h は地面からの高さ
  const player = COL.createPlayer(num('th', -90) * rad, num('z', 3000), num('h', 0) + COL.groundH(num('th', -90) * rad, num('z', 3000)));
  player.fly = q.get('fly') === '1';
  if (q.get('q')) COL.QUALITY_START = parseInt(q.get('q'), 10);
  player.pitch = num('pitch', 0) * rad;
  COL.stepPlayer(player, { yaw: num('yaw', 0) * rad }, 0);
  COL.player = player;
  COL.clock = num('t', 10);
  if (q.get('ride') !== null) COL.startRide(0, q.get('down') !== '1', num('ride', 0));
  COL.initMap(player, function () { renderer.domElement.requestPointerLock(); });
  // 確認用: ?veh=car&spd=40 / ?veh=train&st=3 / ?veh=plat&st=3 / ?map=1
  if (q.get('veh') === 'plat' || q.get('veh') === 'train') COL.debugVehicle(player, 'plat', num('st', 0));
  if (q.get('veh') === 'train') COL.debugVehicle(player, 'train', num('st', 0), { lz: num('lz', 0), lx: num('lx', 0), yaw: num('tyaw', 0) * rad });
  if (q.get('veh') === 'car') COL.debugVehicle(player, 'car', num('spd', 0));
  if (q.get('map') === '1') COL.toggleMap();
  if (q.get('people') === '1') COL.debugPeople = true;
  // 確認用: ?pilot=1&sx=&sy=&sz=&syaw=&spitch=&rare=1&cargo=数 / ?home=1
  if (q.get('pilot') === '1') COL.debugPilot(player, { pos: q.get('sz') !== null ? [num('sx', 0), num('sy', 0), num('sz', -2000)] : null, yaw: num('syaw', 0) * rad, pitch: num('spitch', 0) * rad, rare: q.get('rare') === '1', cargo: num('cargo', 0) });
  // 確認用: &at=x,床からの高さ,z,向き（度）で、家・ホテルの部屋の中の好きな所から始める（部屋の座標。向き 0 = +z）
  const at = q.get('at') ? q.get('at').split(',').map(Number) : null;
  if (q.get('home') === '1') COL.goHome(player, at);
  if (q.get('hotel') === '1') COL.goHotel(player, at);          // 確認用: ホテルの部屋から始める
  // 確認用: 宇宙船の中から始める ?ship=1&deck=0（ガラスの球のビーチ）|1|2&sfly=1&region=0〜5&warp=1&jelly=1&sdx=&sdz=&syaw2=度&sy=&helm=1&craft=1
  // 惑星（js/planet.js）: &planet=番号&palt=地面からの高さ&plat=緯度&plon=経度&pyaw=向き&ppitch=機首の上下&pspeed=速さ&landed=1&foot=1&fyaw=&fpitch=
  //  &pgen=sync で地形をその場で全部作る（画面写真を撮るとき）
  if (q.get('pgen') === 'sync' && COL.PLANET) COL.PLANET.setSync(true);
  if (q.get('ship') === '1') COL.debugShip(player, { fly: q.get('sfly') === '1', deck: num('deck', 0), region: num('region', 0), warp: q.get('warp') === '1', jelly: q.get('jelly') === '1',
    dx: num('sdx', 0), dz: num('sdz', 0), yaw: q.get('syaw2') !== null ? num('syaw2', 0) * rad : undefined, pitch: num('spitch2', 0) * rad,
    y: q.get('sy') !== null ? num('sy', 0) : undefined, helm: q.get('helm') === '1', craft: q.get('craft') === '1' || q.get('planet') !== null,
    shogi: q.get('shogi') === '1', shogiDemo: q.get('shogidemo') === '1',
    planet: q.get('planet') !== null ? num('planet', 0) : undefined, palt: q.get('palt') !== null ? num('palt', 0) : undefined, plat: num('plat', 0), plon: num('plon', 0),
    pyaw: num('pyaw', 0), ppitch: num('ppitch', 0), psun: q.get('psun') !== null ? num('psun', 30) : undefined, pspeed: q.get('pspeed') !== null ? num('pspeed', 0) : undefined, landed: q.get('landed') === '1', foot: q.get('foot') === '1',
    fyaw: q.get('fyaw') !== null ? num('fyaw', 0) : undefined, fpitch: q.get('fpitch') !== null ? num('fpitch', 0) : undefined });
  // &simt=秒: 命令のあと、その秒数ぶん宇宙船の動きを一気に進める（&simt2=秒: 暗転の後にさらに進める）
  if (q.get('tvon')) setTimeout(function () { q.get('tvon').split(',').forEach(function (id) { COL.setTV(id, true); }); }, 300);   // 確認用: テレビをつけて始める
  if (q.get('hcam')) COL.shipCamOffset = q.get('hcam').split(',').map(Number);
  if (q.get('shipcmd')) setTimeout(function () {
    COL.debugShipCmd(q.get('shipcmd'));
    const run = function (sec) { for (let k = 0; k < sec / 0.05; k++) COL.shipStep(player, { f: num('sinf', 0), s: num('sins', 0), ud: num('sinud', 0), yaw: 0, pitch: num('sinp', 0), down: q.get('sinb') === '1', up: q.get('sinj') === '1' }, 0.05, false, false); };   // &sinf=1: 前へ進み続ける（&sinb=1 ブースト &sinp=機首を上げる量 &sinj=1 Space）
    run(num('simt', 0));
    if (COL.debugShipPos) console.log('SHIPPOS ' + JSON.stringify(COL.debugShipPos()));
    if (q.get('simt2')) setTimeout(function () { run(num('simt2', 0)); }, 2500);
  }, 1500);
  if (q.get('whale') === '1') COL.debugWhale(player, num('wt', 0), num('wd', 40), num('wh', 3), num('ws', 0) * rad);
  COL.thirdPerson = q.get('cam3') === '1';
  if (q.get('fw') === '1' && COL.launchFireworkSalvo) setTimeout(function () { COL.launchFireworkSalvo(player, camera); }, 600);

  // ---- 入力 ----
  const keys = {};
  let mouseX = 0, mouseY = 0, jumpQueued = false, usePressed = false, callPressed = false, skipPressed = false, uiHidden = false, shotQueued = false;
  // ---- H キーの行き先: ホーム（豪邸を買ってから）・ホテル（一度泊まってから）。開発者モードではどちらも ----
  let tpOpen = false;
  const tpTargets = function () {
    const t = [];
    if (COL.devMode || COL.save.owned) t.push('home');
    if (COL.devMode || COL.save.hotelVisited) t.push('hotel');
    if (COL.devMode || COL.save.shipOwned) t.push('ship');
    return t;
  };
  function openTp() {
    const t = tpTargets();
    $('tpHome').style.display = t.indexOf('home') >= 0 ? '' : 'none';
    $('tpHotel').style.display = t.indexOf('hotel') >= 0 ? '' : 'none';
    $('tpShip').style.display = t.indexOf('ship') >= 0 ? '' : 'none';
    tpOpen = true; $('tpMenu').style.display = 'block';
  }
  function closeTp() { tpOpen = false; $('tpMenu').style.display = 'none'; }
  function teleportTo(k) {
    closeTp();
    if (tpTargets().indexOf(k) < 0) return;
    if (k === 'ship') { if (!COL.aboard) { COL.ride = null; COL.driving = false; COL.onTrain = null; } COL.goShip(player); return; }
    if (!COL.shipLeaveForTeleport(player)) return;        // 宇宙船の中なら、降りてから
    COL.ride = null; COL.driving = false; COL.onTrain = null;
    if (k === 'home') COL.goHome(player); else COL.hotelTeleport(player);
  }
  $('tpHome').addEventListener('click', function (e) { e.stopPropagation(); teleportTo('home'); renderer.domElement.requestPointerLock(); });
  $('tpHotel').addEventListener('click', function (e) { e.stopPropagation(); teleportTo('hotel'); renderer.domElement.requestPointerLock(); });
  $('tpShip').addEventListener('click', function (e) { e.stopPropagation(); teleportTo('ship'); renderer.domElement.requestPointerLock(); });
  // 二回押し: W を素早く2回 → 2回目を押している間ずっと高速。Space を素早く2回 → 飛行と徒歩の切り替え
  const DOUBLE_TAP = 0.3;
  let lastW = -9, lastSpace = -9, sprint = false;
  const locked = function () { return document.pointerLockElement === renderer.domElement; };
  window.addEventListener('keydown', function (e) {
    if (BOOT.titleOn || (e.target && e.target.tagName === 'INPUT')) return;      // タイトル画面で名前を打っている間など
    // テレビのブラウザを操作している間（マウスが出ている）: Esc でゲームに戻る。ほかのキーはテレビへ（js/tv.js）か、使わない
    if (COL.tvPanelOpen && COL.tvPanelOpen()) {
      if (e.code === 'Escape') { e.preventDefault(); COL.tvClosePanel(true); }
      return;
    }
    if (COL.shipKey(e)) { e.preventDefault(); return; }                         // 宇宙船の星図を開いている間
    if (e.code === 'Space' || e.code.indexOf('Arrow') === 0) e.preventDefault();
    if (e.repeat) return;
    keys[e.code] = true;
    // 行き先を選ぶ画面を開いている間: 1 ホーム, 2 ホテル, H / Esc でやめる（ほかのキーの働きは止める）
    if (tpOpen) {
      if (e.code === 'Digit1' || e.code === 'Numpad1') teleportTo('home');
      else if (e.code === 'Digit2' || e.code === 'Numpad2') teleportTo('hotel');
      else if (e.code === 'Digit3' || e.code === 'Numpad3') teleportTo('ship');
      else if (e.code === 'KeyH' || e.code === 'Escape') closeTp();
      return;
    }
    const t = performance.now() / 1000;
    if (e.code === 'KeyW' || e.code === 'ArrowUp') {
      if (t - lastW < DOUBLE_TAP) sprint = true;
      lastW = t;
    }
    if (e.code === 'Space') {
      // 採掘艇（パルスエンジン）と惑星の上（ジャンプ・ジェットパック）では、二回押しを別の働きにしない
      if (t - lastSpace < DOUBLE_TAP && !COL.pilot && COL.devMode && !(COL.shipWantsSpace && COL.shipWantsSpace())) { if (COL.aboard) COL.shipToggleFly(); else player.fly = !player.fly; lastSpace = -9; }
      else { jumpQueued = true; lastSpace = t; }
    }
    if (e.code === 'KeyF' && !COL.pilot && COL.devMode) { if (COL.aboard) COL.shipToggleFly(); else player.fly = !player.fly; }
    if (e.code === 'KeyV') { qAuto = false; COL.cycleQuality(); try { localStorage.setItem('colQualityMode', String(COL.getQuality())); } catch (err) {} }
    if (e.code === 'KeyR') { resMode = (resMode + 1) % RES_MODES.length; applyRes(RES_MODES[resMode] || 1); resCeil = 1; }
    // 数字キーで見どころへ移動
    if (e.code === 'KeyE') usePressed = true;
    // Y: 近くのテレビでインターネット（テレビにブラウザを映して、マウスとキーボードで操作できるようにする）
    if (e.code === 'KeyY' && !COL.pilot && !COL.mapOpen() && COL.tvOpenPanel && COL.tvOpenPanel(player)) { for (const k in keys) keys[k] = false; sprint = false; return; }
    if (e.code === 'KeyC' && !COL.pilot) callPressed = true;                // 車を呼ぶ（惑星の上では、自分の船を呼ぶ）
    if (e.code === 'KeyQ') skipPressed = true;                // 時間を飛ばす（モノレール・ベッド）
    if ((COL.pilot || COL.aboard) && /^Digit\d$/.test(e.code)) return;       // 操縦中・宇宙船の中は場所の移動をしない
    // H: ホーム（豪邸を買ってから）かホテル（一度泊まってから）へ移動。両方行けるときは選ぶ画面を出す
    if (e.code === 'KeyH' && !COL.pilot && !COL.isFading()) {
      const t2 = tpTargets();
      if (t2.length >= 2) openTp();
      else if (t2.length === 1) teleportTo(t2[0]);
      else COL.toast('H キーで移動できるのは、豪邸を買うか、ホテルに一度泊まるか、宇宙船を買ってからです\n売地は M の地図の黄色い家、ホテルは金色の塔、宇宙船は宇宙港ドックです', 5);
    }
    COL.initSound();
    if (e.code === 'KeyN') COL.toggleMute();
    if (e.code === 'KeyJ' && COL.toggleLoungeBGM) {
      const on = COL.toggleLoungeBGM();
      COL.toast('ラウンジBGM（豪邸・ホテル・アクアリス号）: ' + (on ? 'ON ♪' : 'OFF'), 3);
    }
    if ((e.code === 'KeyO' || e.code === 'F5') && !COL.pilot && !COL.aboard) {
      if (e.code === 'F5') e.preventDefault();
      COL.thirdPerson = !COL.thirdPerson;
      COL.toast(COL.thirdPerson ? '三人称視点に切り替えました（O / F5 で一人称に戻す）' : '一人称視点に戻しました', 3);
    }
    if (e.code === 'KeyB' && !COL.pilot && !COL.aboard && COL.launchFireworkSalvo) {
      if (COL.launchFireworkSalvo(player, camera)) COL.toast('打ち上げ花火を発射しました！', 3);
    }
    // 撮影: P で画面の文字を消す／戻す、K で今の画面を画像として保存
    if (e.code === 'KeyP') { uiHidden = !uiHidden; document.body.classList.toggle('photo', uiHidden); }
    if (e.code === 'KeyK') shotQueued = true;
    if (e.code === 'KeyM' && COL.shipInRegion()) { COL.toast('地図はコロニーのそばでだけ見られます', 3); return; }
    if (e.code === 'KeyM' || (e.code === 'Escape' && COL.mapOpen())) {
      if (COL.toggleMap()) document.exitPointerLock(); else renderer.domElement.requestPointerLock();
    }
    if (!COL.devMode) return;                                 // ここから下は開発者モードだけ（キーで移動）
    // 8: 一番近い駅のホームへ、9: 次の駅へ、0: 前の駅へ
    if (e.code === 'Digit8') COL.stationWarp(player, 'near');
    if (e.code === 'Digit9') COL.stationWarp(player, 1);
    if (e.code === 'Digit0') COL.stationWarp(player, -1);
    if (e.code === 'Digit6' || e.code === 'Digit7') {         // 6: 宇宙港ドックの入口、7: エレベーターの麓の駅
      COL.ride = null; COL.driving = false; COL.onTrain = null;
      const th = -90 * rad, hub = e.code === 'Digit6';
      const np = hub ? COL.createPlayer(th, 120, COL.R - 150) : COL.createPlayer(th, 2090, COL.groundH(th, 2090) + 0.1);
      player.pos = np.pos; player.vel = [0, 0, 0]; player.up = np.up; player.fwd = [0, 0, -1]; player.pitch = 0; player.fly = hub;
    }
    const spot = { Digit1: [-90, 12000, 0], Digit2: [-90, 24890, 0], Digit3: [26, 4300, 0], Digit4: [-90, 3000, 0], Digit5: [-90, 11200, 500] }[e.code];
    if (spot) {
      COL.ride = null; COL.driving = false; COL.onTrain = null;
      const th = spot[0] * rad, np = COL.createPlayer(th, spot[1], COL.groundH(th, spot[1]) + spot[2] + 0.1);
      player.pos = np.pos; player.vel = [0, 0, 0]; player.up = np.up; player.fwd = np.fwd; player.pitch = spot[2] ? -0.35 : 0;
      player.fly = spot[2] > 0;
    }
  });
  window.addEventListener('keyup', function (e) {
    keys[e.code] = false;
    if (e.code === 'KeyW' || e.code === 'ArrowUp') sprint = false;
  });
  window.addEventListener('blur', function () { for (const k in keys) keys[k] = false; sprint = false; });
  document.addEventListener('mousemove', function (e) {
    if (!locked()) return;
    mouseX += e.movementX; mouseY += e.movementY;
  });
  $('start').style.display = 'none';
  // 一時停止の画面から: 上書き保存 ／ タイトルへ（別のプレイヤーに替わるとき）
  $('saveBtn').addEventListener('click', function (e) { e.stopPropagation(); manualSave(); });
  // 開発者モード: 一時停止の画面で所持金を自由に決める（「1,000万」「1.5億」「30000000」などと打てる）
  function parseCr(t) {
    t = String(t).replace(/[,，\s]|Cr/gi, '').replace(/[０-９．]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); });
    const m = /^(\d+(?:\.\d+)?)(億|万)?$/.exec(t);
    if (!m) return null;
    return Math.round(parseFloat(m[1]) * (m[2] === '億' ? 1e8 : m[2] === '万' ? 1e4 : 1));
  }
  function setMoney() {
    if (!COL.devMode) return;
    const v = parseCr($('moneyIn').value);
    if (v === null || v > 1e15) { $('moneyNote').textContent = '数字を読み取れませんでした（例: 30000000 ／ 3,000万 ／ 1.5億）'; return; }
    COL.save.money = v;
    COL.storeSave();
    $('moneyIn').value = String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    $('moneyNote').textContent = '所持金を ' + COL.fmtCr(v) + ' にしました';
  }
  ['moneyIn', 'moneyBar'].forEach(function (id) { $(id).addEventListener('click', function (e) { e.stopPropagation(); }); });
  $('moneySet').addEventListener('click', function (e) { e.stopPropagation(); setMoney(); });
  $('moneyIn').addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') setMoney(); });
  $('toTitle').addEventListener('click', function (e) {
    e.stopPropagation();
    if (COL.saveId && !confirm('タイトルにもどります。\n上書き保存していない「今いる場所と時刻」は元に戻ります（お金・家・明かりは保存済みです）。')) return;
    location.href = location.pathname;
  });
  $('start').addEventListener('click', function () { COL.initSound(); renderer.domElement.requestPointerLock(); });
  renderer.domElement.addEventListener('click', function () {
    if (COL.tvPanelOpen && COL.tvPanelOpen()) COL.tvClosePanel(false);           // テレビのブラウザの操作中に、テレビの外をクリック → ゲームに戻る
    if (COL.shipMenuOpen && COL.shipMenuOpen()) return;                          // 星図・将棋対局中はマウスカーソルのまま操作する
    if (!locked()) renderer.domElement.requestPointerLock();
  });
  document.addEventListener('pointerlockchange', function () {
    $('start').style.display = (locked() || COL.mapOpen() || COL.shipMenuOpen() || (COL.tvPanelOpen && COL.tvPanelOpen()) || (COL.minoMenuOpen && COL.minoMenuOpen()) || $('title').style.display !== 'none') ? 'none' : '';
    if ($('start').style.display === '') {
      showSaved();
      $('moneyIn').value = String(Math.round(COL.save.money)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      $('moneyNote').textContent = '数字を打って Enter か「決定」（カンマ・「万」「億」も使えます）';
    }
  });
  setMode(q.get('mode') !== 'normal');
  if (q.get('auto') === '1') { $('start').style.display = 'none'; $('title').style.display = 'none'; BOOT.titleOn = false; }
  if (q.get('photo') === '1') document.body.classList.add('photo');     // 確認用: 文字を消して始める（P と同じ）

  // ---- 解像度の自動調整: fps が足りないときは描く画素数を減らす（R キーで 自動 / 100% / 75% / 50%） ----
  const RES_MODES = [0, 1, 0.75, 0.5];           // 0 = 自動
  let resMode = q.get('auto') === '1' ? 1 : 0, resScale = 1, resCeil = 1, resHold = 0, accT = 0, accN = 0;
  function reapplyRes() {                        // 画質の上限が変わったとき
    const cur = resMode === 0 ? Math.max(resScale, 0.5) : RES_MODES[resMode];
    resScale = -1; resCeil = 1; applyRes(cur);
  }
  function applyRes(sc) {
    sc = Math.min(sc, COL.resCap || 1);
    if (sc === resScale) return;
    resScale = sc;
    renderer.setPixelRatio(baseDpr * resScale);
  }
  let lowStreak = 0;
  function autoRes(rawDt) {
    if (rawDt > 0.5 || !locked()) { accT = accN = 0; return; }
    accT += rawDt; accN++;
    if (accT < 1) return;
    const f = accN / accT;
    accT = accN = 0;
    // 画質が「自動」で、解像度を下げ切っても 30fps に届かない状態が続くなら、画質をひとつ軽くする
    if (qAuto && f < 30 && (resMode !== 0 || resScale <= 0.62 * (COL.resCap || 1) + 0.02) && COL.getQuality() > 0) {
      if (++lowStreak >= 4) { lowStreak = 0; COL.setQuality(COL.getQuality() - 1); }
    } else lowStreak = 0;
    if (resMode !== 0) return;
    resHold--;
    if (f < 50) {
      // 上げた直後に足りなくなったら、その手前を当面の上限にする
      resCeil = Math.max(0.5, resScale * 0.92);
      applyRes(Math.max(0.5, resScale * (f < 36 ? 0.80 : 0.90)));
      resHold = 6;
    } else if (f > 57.5 && resHold <= 0 && resScale < 1) {
      if (resScale * 1.07 <= resCeil) applyRes(Math.min(1, resScale * 1.07));
      else if (resHold < -30) resCeil = 1;         // しばらく安定していたら、上限を外して試す
      else return;
      resHold = 3;
    }
  }

  chooseQuality(savedMode);

  const SENS = 0.0022;
  function readInput() {
    const k = keys;
    const inp = {
      f: (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0),
      s: (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0),
      ud: (k.Space ? 1 : 0) - (k.ShiftLeft || k.ShiftRight ? 1 : 0),      // 飛行中: Space 上昇 / Shift 下降
      up: !!k.Space, down: !!(k.ShiftLeft || k.ShiftRight),               // 採掘艇: Shift ブースト / 惑星の上: Space 長押しでジェットパック
      run: sprint,
      jump: jumpQueued,
      pulseKey: jumpQueued,                                              // 採掘艇: Space を押した瞬間（パルスエンジン・離陸）
      yaw: mouseX * SENS,
      pitch: -mouseY * SENS,
    };
    mouseX = mouseY = 0; jumpQueued = false;
    return inp;
  }

  // ---- 画面表示 ----
  const hud = $('hud');
  let hudT = 0, fps = 60;
  function updateHud(dt) {
    fps += (1 / Math.max(dt, 1e-4) - fps) * 0.05;
    hudT -= dt;
    if (hudT > 0) return;
    hudT = 0.15;
    const c = COL.toCyl(player.pos), st = COL.stripAt(c.theta);
    const deg = ((c.theta - COL.THETA0) * 180 / Math.PI % 360 + 360) % 360;
    const sp = V.len(player.vel) * 3.6;
    if (COL.aboard) {
      hud.textContent = (COL.saveId ? 'プレイヤー ' + COL.save.name + '\n' : '') + '所持金 ' + COL.fmtCr(COL.save.money) + '\n' + COL.shipHudText() + '\n' +
        '時刻　 ' + ('0' + Math.floor(COL.clock)).slice(-2) + ':' + ('0' + Math.floor(COL.clock % 1 * 60)).slice(-2) + '（T 早送り）\n' +
        '描画　 ' + COL.qualityName() + (qAuto ? '（自動）' : '') + '（V）　解像度 ' + (resMode === 0 ? '自動 ' : '') + Math.round(resScale * 100) + '%（R）\n' +
        'モード ' + COL.shipModeName() + (sprint ? '（高速）' : '') + '　' + fps.toFixed(0) + ' fps';
      return;
    }
    hud.textContent =
      (COL.saveId ? 'プレイヤー ' + COL.save.name + '\n' : '') +
      '所持金 ' + COL.fmtCr(COL.save.money) + (COL.save.owned ? '　（' + COL.save.day + ' 日目）' : '') + '\n' +
      '場所　 ' + (c.z < -COL.DOCK_LEN || c.r > COL.R + 80 ? '宇宙' : c.z < 0 ? '宇宙港ドック' : st.name + (st.land ? '・' + COL.placeName(c.theta, c.z) : '')) + (COL.ride ? '（エレベーター）' : '') + '\n' +
      '周方向 ' + deg.toFixed(1) + '°（' + (deg / 360 * 2 * Math.PI * COL.R / 1000).toFixed(2) + ' km）\n' +
      '軸方向 ' + (c.z / 1000).toFixed(2) + ' km / 30 km\n' +
      '標高　 ' + c.h.toFixed(Math.abs(c.h) < 100 ? 1 : 0) + ' m（地面から ' + Math.max(0, c.h - COL.groundH(c.theta, c.z)).toFixed(0) + ' m）\n' +
      '重力　 ' + (COL.gravityAt(c.r) / COL.G).toFixed(2) + ' G\n' +
      '速度　 ' + sp.toFixed(0) + ' km/h\n' +
      '時刻　 ' + ('0' + Math.floor(COL.clock)).slice(-2) + ':' + ('0' + Math.floor(COL.clock % 1 * 60)).slice(-2) + '\n' +
      '描画　 ' + COL.qualityName() + (qAuto ? '（自動）' : '') + '（V）　解像度 ' + (resMode === 0 ? '自動 ' : '') + Math.round(resScale * 100) + '%（R）\n' +
      '負荷　 ' + (renderer.info.render.triangles / 1e6).toFixed(2) + ' 百万三角形・' + renderer.info.render.calls + ' 回\n' +
      (COL.devMode ? '［開発者］' : '') + 'モード ' + (COL.vehicleNoteSpace() || COL.vehicleSpeedNote() || (player.fly ? '飛行' : player.swim ? '水泳' : player.inPool ? player.inPool.name : '徒歩')) + (sprint ? '（高速）' : '') + (COL.thirdPerson && !COL.pilot ? '［三人称］' : '') + '　' + fps.toFixed(0) + ' fps';
  }

  const _look = new THREE.Vector3();
  let curFov = 70;
  function updateCamera(dt) {
    if (COL.aboard) {
      if (Math.abs(camera.fov - 70) > 0.1) { curFov = 70; camera.fov = 70; camera.updateProjectionMatrix(); }
      COL.shipCamera(camera);
      return;
    }
    if (COL.pilot) {
      if (Math.abs(camera.fov - 70) > 0.1) { curFov = 70; camera.fov = 70; camera.updateProjectionMatrix(); }
      COL.pilotCamera(camera);
      return;
    }
    // 速度に応じたダイナミックFOV（運転中・ダッシュ中のスピード感を演出）
    const spd = V.len(player.vel);
    const wantFov = COL.driving ? 70 + Math.min(8.5, spd / 5.8) : (sprint && spd > 6 ? 73.5 : 70);
    curFov += (wantFov - curFov) * Math.min(1, (dt || 0.016) * 5);
    if (Math.abs(camera.fov - curFov) > 0.08) { camera.fov = curFov; camera.updateProjectionMatrix(); }
    // 車運転中の三人称カメラ
    if (COL.driving && COL.thirdPerson && COL.driveCamera && COL.driveCamera(camera, player)) return;
    const e = COL.eyePos(player), d = COL.lookDir(player);
    if (COL.thirdPerson && !COL.driving && !COL.onTrain && !COL.ride) {
      // 徒歩・水泳・飛行の三人称フォローカメラ（壁・地面めり込み防止つき）
      let cp = V.add(V.sub(e, V.mul(d, 4.1)), V.mul(player.up, 0.55));
      const cc = COL.toCyl(cp), gh = COL.groundH(cc.theta, cc.z) + 0.4;
      if (cc.z > COL.TERRAIN_Z0 && cc.h < gh) cp = COL.toWorld(cc.theta, cc.z, gh);
      if (COL.pushOut) COL.pushOut(cp);
      camera.position.set(cp[0], cp[1], cp[2]);
      camera.up.set(player.up[0], player.up[1], player.up[2]);
      const tgt = V.add(e, V.mul(d, 4.0));
      camera.lookAt(_look.set(tgt[0], tgt[1], tgt[2]));
      const near3 = 0.25;
      if (Math.abs(near3 - camera.near) > 0.02) { camera.near = near3; camera.updateProjectionMatrix(); }
      return;
    }
    camera.position.set(e[0], e[1], e[2]);
    // 高く飛ぶほど手前の描画限界を遠ざけて、遠景の奥行きの精度をかせぐ
    //  （足もとの高さは、地面か、屋上・ホテルの部屋の床など乗れる面の高い方から測る）
    const ce = COL.toCyl(e), floor = Math.max(COL.groundH(ce.theta, ce.z), COL.solidTop ? COL.solidTop(ce.theta, ce.z, ce.h) : -1e9);
    const near = COL.onTrain ? 0.15 : Math.min(12, 0.35 + 0.03 * Math.max(0, ce.h - floor));
    if (Math.abs(near - camera.near) > 0.02) { camera.near = near; camera.updateProjectionMatrix(); }
    camera.up.set(player.up[0], player.up[1], player.up[2]);
    camera.lookAt(_look.set(e[0] + d[0], e[1] + d[1], e[2] + d[2]));
  }

  // 画面の真ん中の案内（E: … など）。テレビをつけて見ている間の案内は、視点を動かさないで PROMPT_IDLE 秒たつと消える（動かすと、また出る）。
  // テレビのブラウザを操作している間（マウスが出ている）は、どの案内も出さない（キーはテレビへ行くので、案内のキーは使えない）
  const PROMPT_IDLE = 3;
  let promptText = '', promptMoved = 0;
  let last = performance.now();
  let benchN = 0, benchT = 0;
  function frame(now) {
    if (BOOT.titleOn) { last = now; requestAnimationFrame(frame); return; }
    if (q.get('bench')) {                                 // 確認用: 1フレームの実時間を測る（?bench=1）
      if (++benchN === 1) {
        for (let k = 0; k < 4; k++) { COL.updateCity(0.2, scene, camera); COL.updateLife(0.05, player); COL.updateWhales(0.05, player, camera, renderer); }
        const gl = renderer.getContext(), px = new Uint8Array(4);
        benchT = performance.now();
        for (let k = 0; k < 8; k++) { renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
        const d = document.createElement('div');
        d.style.cssText = 'position:fixed;right:10px;top:10px;background:#000;color:#ff0;font:20px monospace;padding:6px;z-index:99';
        d.textContent = 'BENCH ' + ((performance.now() - benchT) / 8).toFixed(1) + ' ms/frame ' + renderer.info.render.calls + ' calls ' + (renderer.info.render.triangles / 1e6).toFixed(2) + ' Mtri';
        document.body.appendChild(d); console.log(d.textContent);
        if (q.get('bench') === '2') {                     // 部品ごとの重さ（その部品だけを描いた時間）
          const kids = scene.children.filter(function (c) { return c.visible; }), vis = kids.map(function () { return true; }), res = [];
          kids.forEach(function (c) { c.visible = false; });
          const t0 = performance.now(); for (let k = 0; k < 3; k++) { renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
          const base = (performance.now() - t0) / 3;
          kids.forEach(function (c, i) {
            c.visible = true;
            const t1 = performance.now(); for (let k = 0; k < 3; k++) { renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }
            res.push([(performance.now() - t1) / 3 - base, i, c.type, c.name || '', c.children.length, renderer.info.render.triangles]);
            c.visible = false;
          });
          kids.forEach(function (c, i) { c.visible = vis[i]; });
          res.sort(function (a, b) { return b[0] - a[0]; });
          console.log('BENCHPARTS base ' + base.toFixed(1) + ' | ' + res.slice(0, 14).map(function (r) { return r[0].toFixed(1) + 'ms #' + r[1] + ' ' + r[2] + ' ch' + r[4] + ' tri' + r[5]; }).join(' | '));
        }
      }
    }
    autoRes((now - last) / 1000);
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    const inp = readInput();
    // テトトリ屋さんの盤を「まわりから見る」間は、足を止める（マウスはカメラを回すのに使う）
    if (COL.minoFreeze && COL.minoFreeze()) { inp.f = inp.s = inp.ud = 0; inp.jump = inp.run = false; }
    const aboard = !!COL.aboard;
    let shipRes = null;
    if (aboard) shipRes = COL.shipStep(player, inp, dt, usePressed, skipPressed, callPressed);
    else if (COL.pilot) COL.pilotStep(player, inp, dt);
    else if (COL.ride) COL.rideStep(player, inp, dt);
    else if (COL.driving) COL.driveStep(player, inp, dt);
    else if (COL.onTrain) COL.trainStep(player, inp, dt);
    else if (COL.devMode) COL.stepPlayer(player, inp, dt);
    else {
      // 普通にプレイ: 飛べない。ただし宇宙港の無重力の区域では漂って動け、そこから外へは出られない
      const zin = COL.inHubZone(player.pos), old = player.pos.slice();
      player.fly = zin;
      COL.stepPlayer(player, inp, dt);
      if (zin && !COL.inHubZone(player.pos)) { player.pos = old; player.vel = [0, 0, 0]; }
    }
    if (!aboard && !COL.pilot && player.pos[2] < 0) COL.shipPushOut(player.pos, 1.2);    // ドックに停泊している宇宙船にめり込まない
    // E キーは、車 → モノレール → エレベーターの順で、当てはまる物に使う
    //  宇宙船に乗っている間は、コロニーの物に E を使わない（ワープした先では、コロニーの動きも止める）
    const away = COL.shipInRegion();
    const none = { text: '', used: false };
    const vh = away ? none : COL.updateVehicles(dt, player, usePressed && !aboard, callPressed && !aboard, player.pos, skipPressed && !aboard);
    const busy = COL.driving || COL.onTrain;
    const pt = away ? '' : COL.updatePort(dt, player, usePressed && !aboard && !vh.used && !busy);
    // 続いて採掘船、宇宙船（買う・乗る）、豪邸（看板・スイッチ・ベッド）
    const sp = aboard ? none : COL.updateSpace(dt, player, usePressed && !vh.used && !busy && !pt, camera);
    const ss = aboard ? none : COL.updateStarshipOutside(dt, player, usePressed && !vh.used && !busy && !pt && !sp.used && !sp.text, camera);
    const free = !aboard && !vh.used && !busy && !pt && !sp.used && !sp.text && !ss.used && !ss.text;
    const ht = aboard ? none : COL.updateHotel(dt, player, usePressed && free, skipPressed && free);
    const mn = aboard ? none : COL.updateMansion(dt, player, usePressed && free && !ht.used, skipPressed && free && !ht.used);
    const mo = aboard || !COL.updateMino ? none : COL.updateMino(dt, player, usePressed && free && !ht.used && !mn.used);
    COL.updateToast(dt);
    // 案内: 当てはまる物の順に、最初の1つ。fade（テレビを見ている間の案内）は、視点を動かさないでいると消す
    const pr = (aboard ? [shipRes] : [vh, { text: busy ? '' : pt }, sp, ss, ht, mn, mo]).find(function (r) { return r.text; }) || none;
    if (pr.text !== promptText || inp.yaw || inp.pitch || inp.f || inp.s || inp.ud || inp.jump) promptMoved = now;
    promptText = pr.text;
    $('prompt').textContent = pr.text;
    $('prompt').classList.toggle('idle', (COL.tvPanelOpen && COL.tvPanelOpen()) || (!!pr.fade && now - promptMoved > PROMPT_IDLE * 1000));
    usePressed = callPressed = skipPressed = false;
    const eye = COL.toCyl(COL.eyePos(player)), wat = COL.waterAt(eye.theta, eye.z);
    const poolEye = COL.poolAtCyl ? COL.poolAtCyl(eye.theta, eye.z, eye.h) : null;
    COL.underwater = (!!wat && eye.h < wat.level) || (!!poolEye && eye.h < poolEye.level);
    COL.underwaterSea = !!wat && eye.h < wat.level && wat.kind === '海';
    if (aboard) COL.underwater = COL.underwaterSea = COL.shipUnderwater();
    const clock0 = COL.clock;
    COL.updateEnv(dt, keys.KeyT ? (aboard ? COL.shipTimeScale() : 90) : 1);   // T を押している間は時刻を早送り（宇宙船の中はずっと速い）
    if (COL.clock < clock0) { COL.save.day++; COL.storeSave(); }     // 0時をまたいだら日付を進める
    updateCamera(dt);
    if (COL.minoCamera) COL.minoCamera(camera, dt);       // テトトリ屋さん: まわりから見るときのカメラと、画面の揺れ（js/mino.js）
    COL.updateTV(player, camera);                       // テレビの音・空中の画面の動き・重ねて映す動画の位置（js/tv.js。ワープ先の船の中でも）
    if (!away) {
      COL.updateLife(dt, player);
      COL.updateWhales(dt, player, camera, renderer);
      if (COL.updateMirrors) COL.updateMirrors(camera);
    }
    COL.updateSound(dt, player);
    if (!away) COL.updateCity(dt, scene, camera);
    COL.shipPreRender(camera, dt);
    const rs = COL.shipRenderScene(scene);              // ワープした先では、その宙域の場面を描く
    if (COL.updateAtmosphere) COL.updateAtmosphere(dt, player, camera, away, rs);
    // 惑星のある宙域は、遠い順に距離を区切って描く（js/planet.js）。最高画質は、画面全体の仕上げ（js/post.js）を通して描く
    if (COL.planetRender && COL.planetRender(renderer, rs, camera)) { /* 描いた */ }
    else if (COL.postOn && COL.renderPost) COL.renderPost(renderer, rs, camera);
    else { renderer.info.autoReset = true; renderer.render(rs, camera); }
    if (shotQueued) {                                     // 描いた直後でないと画像を取り出せない
      shotQueued = false;
      renderer.domElement.toBlob(function (blob) {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'colony-' + new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19) + '.png';
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000);
      });
    }
    updateHud(dt);
    requestAnimationFrame(frame);
  }
  // 準備の終わり: シェーダーを先に作っておく（始めた直後に固まらないように）
  updateCamera();
  try { renderer.compile(scene, camera); } catch (e) {}
  BOOT.ready = true;
  if (!BOOT.errors.length) $('tstat').textContent = '準備ができました';
  requestAnimationFrame(frame);
}
setTimeout(function () {
  try { appMain(); } catch (e) { window.COL_BOOT.fail(e && e.message ? e.message : e); }
}, 30);
