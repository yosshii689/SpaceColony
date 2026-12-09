// テレビ: 家・ホテル・宇宙船のテレビで同じ動画（Noraemon.mp4）を映す
//  - どちらかのテレビをつけると再生し、両方消すと止める（つけ直すと続きから）
//  - 画面は動画の縦横比に合わせて、テレビの枠の中に収める
//  - 音は、ついているテレビに近いほど大きく聞こえる
//  - 映し方は2通り:
//      gl  … 動画を 3D の画面（WebGL のテクスチャ）に貼る。ローカルサーバー（http://）で開いたとき
//      dom … index.html を直接開いた（file://）ときは、ブラウザの決まりで動画を WebGL に貼れないので、
//            動画の要素そのものを、画面上のテレビの枠の位置へ遠近をつけて重ねる
//    gl で読み込めなかったときも dom に切りかえて試す。それでも読めなければ「信号なし」と理由を出す
//  - 宇宙船のテレビは「空中の大画面」（ホログラム）: つけると、壁のテレビから光の筋が伸びて、画面が前の空中へ浮き出て
//    大きく広がる（縁が青く光る半透明の画面。ゆっくり上下に漂う）。消すと、テレビへ吸い込まれるように縮んで消える
//  - インターネットも見られる（このファイルの下の「テレビのブラウザ」）: テレビの近くで Y → Brave の画面がテレビに映り、
//    マウスとキーボードでふつうのブラウザと同じように操作できる（YouTube も、ほかのサイトも）
(function () {
  'use strict';
  const COL = window.COL, V = COL.V;
  const SRC = 'Noraemon.mp4';
  let video = null, tex = null, noSig = null, failed = false, mode = location.protocol === 'file:' ? 'dom' : 'gl', reason = '';
  const sets = {};                                 // テレビごと { on, screens: [{ mesh, w, h, pos }] }
  // 映す物: 'video' = 動画ファイル（Noraemon.mp4）, 'web' = テレビのブラウザ。どのテレビも同じ物を映す（ブラウザに覚える）
  let src = 'video';
  try { const s0 = localStorage.getItem('colTvSrc'); if (s0 === 'web' || s0 === 'yt') src = 'web'; } catch (e) {}

  function makeVideo() {
    if (video) { video.pause(); video.removeAttribute('src'); video.load(); if (video.parentNode) video.parentNode.removeChild(video); }
    video = document.createElement('video');
    video.loop = true;
    video.playsInline = true;
    video.preload = 'auto';
    if (mode === 'gl') video.crossOrigin = 'anonymous';
    video.volume = 0;
    video.addEventListener('loadedmetadata', fitAll);
    video.addEventListener('error', onError);
    if (mode === 'dom') {
      // 画面に重ねる動画（位置と形は毎フレーム updateTV で決める）
      video.style.cssText = 'position:fixed;left:0;top:0;transform-origin:0 0;pointer-events:none;display:none;z-index:1;background:#000;object-fit:fill;';
      document.body.appendChild(video);
    }
    video.src = SRC;
    tex = mode === 'gl' ? new THREE.VideoTexture(video) : null;
    if (tex) {
      tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
      if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    }
    refresh();
  }
  function onError() {
    const code = video && video.error ? video.error.code : 0;
    if (mode === 'gl') { mode = 'dom'; makeVideo(); return; }      // WebGL に貼れない読み方だった → 重ねて映す方法で試す
    failed = true;
    reason = code === 4 ? SRC + ' が見つからないか、読めない形式です' : SRC + ' を読み込めませんでした（エラー ' + code + '）';
    drawNoSignal();
    refresh();
  }
  // 信号なしの画面（理由つき）
  function drawNoSignal() {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 288;
    const c = cv.getContext('2d');
    const bars = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'];
    bars.forEach(function (b, k) { c.fillStyle = b; c.fillRect(k * 512 / 7, 0, 512 / 7 + 1, 200); });
    c.fillStyle = '#111'; c.fillRect(0, 200, 512, 88);
    c.fillStyle = '#fff'; c.textAlign = 'center';
    c.font = 'bold 34px sans-serif'; c.fillText('信号なし', 256, 240);
    c.font = '18px sans-serif'; c.fillText(reason, 256, 272);
    noSig = new THREE.CanvasTexture(cv);
  }
  // 動画の縦横比に合わせて、枠（w × h）の中に収まる大きさにする
  function fitAll() {
    const ar = src !== 'web' && video && video.videoWidth ? video.videoWidth / video.videoHeight : 16 / 9;
    for (const id in sets) sets[id].screens.forEach(function (s) {
      const sw = Math.min(s.w, s.h * ar), sh = sw / ar;
      s.sw = sw; s.sh = sh;
      if (s.holo) { s.holo.w0 = Math.min(s.holo.tw, s.holo.th * ar); s.holo.h0 = s.holo.w0 / ar; return; }     // 空中の画面は毎フレーム動かす
      s.mesh.scale.set(sw, sh, 1);
      s.mesh.updateMatrixWorld(true);
    });
  }
  function anyOn() { for (const id in sets) if (sets[id].on) return true; return false; }
  function refresh() {
    const any = anyOn(), isWeb = src === 'web';
    const map = isWeb ? webTex() : failed ? noSig : tex;
    for (const id in sets) {
      const on = sets[id].on;
      sets[id].screens.forEach(function (s) {
        if (s.holo) {
          const u = s.mesh.material.uniforms;
          u.map.value = map; u.vid.value = isWeb || failed || mode === 'gl' ? 1 : 0;
          return;
        }
        // gl・ブラウザ: 3D の画面に映す。dom: 3D の画面は黒いまま（動画を上に重ねる）。読めないとき: 信号なし
        s.mesh.visible = on && (isWeb || failed || mode === 'gl');
        s.mesh.material.map = map;
        s.mesh.material.needsUpdate = true;
      });
    }
    webRefresh(any);
    if (!video || failed) { if (video && mode === 'dom') video.style.display = 'none'; return; }
    const play = any && !isWeb;
    if (play && video.paused) { const pr = video.play(); if (pr && pr.catch) pr.catch(function () {}); }
    if (!play && !video.paused) video.pause();
    if (!play && mode === 'dom') video.style.display = 'none';
  }

  // テレビの画面を作る。parent: 置く先（家・ホテルの Group）, id: テレビの名前, w / h: 枠の中の大きさ [m]
  //  pos: 画面の中心（parent の座標）, ny: 画面の向き（y 軸まわりの回転。0 で +z を向く）, world: 画面の中心の世界の位置（音の大きさを測る。
  //  null なら毎フレーム画面の位置から測る。宇宙船のように動く物に付けるとき）
  //  holo: { w, h, pos } を渡すと空中の大画面（w × h の枠・中心 pos）。そのときの w / h / pos は、光が出てくる壁のテレビの画面
  COL.addTV = function (parent, id, w, h, pos, ny, world, holo) {
    if (!video) makeVideo();
    if (holo) return addHolo(parent, id, w, h, pos, ny, world, holo);
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.y = ny;
    mesh.visible = false;
    parent.add(mesh);
    mesh.updateMatrixWorld(true);
    if (!sets[id]) sets[id] = { on: false, screens: [] };
    sets[id].screens.push({ mesh: mesh, w: w, h: h, pos: world });
    fitAll();
    return mesh;
  };
  // ---- 空中の大画面（ホログラム） ----
  const HVS = 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  // 画面: 動画（少し透ける）・青く光る縁・ゆっくり流れる光の帯。裏から見ると薄い青のガラス
  const SCREEN_FS = [
    'uniform sampler2D map; uniform float k, time, vid; varying vec2 vU;',
    'void main() {',
    '  vec2 e2 = min(vU, 1.0 - vU); float e = min(e2.x, e2.y);',
    '  float rim = 1.0 - smoothstep(0.0, 0.012, e);',
    '  float band = exp(-pow((fract(vU.y * 0.6 - time * 0.07) - 0.5) * 7.0, 2.0)) * 0.05;',
    '  if (!gl_FrontFacing) { gl_FragColor = vec4(vec3(0.30, 0.80, 1.0) * (0.10 + rim), (0.10 + 0.6 * rim) * k); return; }',
    '  vec3 c = vid > 0.5 ? texture2D(map, vU).rgb : vec3(0.0);',
    '  c = c * (0.95 + band) + vec3(0.35, 0.85, 1.0) * (rim * 0.9 + band * 0.6);',
    '  float fl = k < 0.98 ? 0.82 + 0.18 * sin(time * 63.0) : 1.0;',
    '  gl_FragColor = vec4(c, (0.9 + 0.1 * rim) * k * fl);',
    '}'].join('\n');
  // 画面のまわりの光（加算）と、四隅の L 字の光
  const HALO_FS = [
    'uniform float k; varying vec2 vU;',
    'void main() {',
    '  vec2 q = abs(vU - 0.5) * 2.0, inner = vec2(1.0 / 1.12, 1.0 / 1.2);',
    '  vec2 o = (q - inner) / (1.0 - inner);',
    '  float d = max(o.x, o.y);',
    '  if (d < 0.0) discard;',
    '  float g = exp(-d * 5.0) * (1.0 - d) * 0.5;',
    '  float corner = step(0.86, min(q.x / inner.x, 1.0)) * step(0.86, min(q.y / inner.y, 1.0)) * (1.0 - smoothstep(0.18, 0.3, d)) * step(0.1, d);',
    '  gl_FragColor = vec4(vec3(0.30, 0.80, 1.0) * (g + corner * 1.2) * k, 1.0);',
    '}'].join('\n');
  // 壁のテレビから画面へ伸びる光の筋（四角すい台の側面と、テレビの面の光。a: 0 テレビ 〜 1 画面）
  const BEAM_VS = 'attribute float a; varying float vA; void main() { vA = a; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const BEAM_FS = 'uniform float k, pop; varying float vA; void main() { gl_FragColor = vec4(vec3(0.30, 0.80, 1.0) * (0.035 + 0.22 * pop) * (1.0 - 0.6 * vA) * k, 1.0); }';
  function addHolo(parent, id, w, h, pos, ny, world, holo) {
    const sm = new THREE.ShaderMaterial({ uniforms: { map: { value: tex }, k: { value: 0 }, time: { value: 0 }, vid: { value: mode === 'gl' ? 1 : 0 } },
      vertexShader: HVS, fragmentShader: SCREEN_FS, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), sm);
    mesh.rotation.y = ny; mesh.visible = false; mesh.renderOrder = 6; mesh.frustumCulled = false;
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ uniforms: { k: { value: 0 } }, vertexShader: HVS, fragmentShader: HALO_FS,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    halo.scale.set(1.12, 1.2, 1); halo.position.z = -0.005; halo.renderOrder = 7; halo.frustumCulled = false;
    mesh.add(halo);
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(30 * 3), 3));
    const av = new Float32Array(30);
    for (let q = 0; q < 4; q++) { const b = q * 6; av[b] = 0; av[b + 1] = 0; av[b + 2] = 1; av[b + 3] = 0; av[b + 4] = 1; av[b + 5] = 1; }
    bg.setAttribute('a', new THREE.BufferAttribute(av, 1));
    const beam = new THREE.Mesh(bg, new THREE.ShaderMaterial({ uniforms: { k: { value: 0 }, pop: { value: 0 } }, vertexShader: BEAM_VS, fragmentShader: BEAM_FS,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    beam.visible = false; beam.renderOrder = 7; beam.frustumCulled = false;
    parent.add(mesh); parent.add(beam);
    if (!sets[id]) sets[id] = { on: false, screens: [] };
    const s = { mesh: mesh, w: holo.w, h: holo.h, pos: world,
      holo: { from: pos.slice(), to: holo.pos.slice(), tw: w, th: h, ny: ny, k: 0, halo: halo, beam: beam, ph: Object.keys(sets).length * 1.7 } };
    sets[id].screens.push(s);
    fitAll(); refresh();
    return mesh;
  }
  const smooth = function (a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const lerp = function (a, b, t) { return a + (b - a) * t; };
  const _camL = new THREE.Vector3();
  let holoT = 0;
  // 毎フレーム: 空中の画面を浮き出させる・しまう・漂わせる
  //  テレビの近くに立っているときは、画面が頭の後ろへ突き抜けないよう手前で止まり、見やすい大きさと目線の高さへ自動で合わせる
  function animHolo(camera) {
    const now = performance.now() / 1000, dt = holoT ? Math.min(0.1, now - holoT) : 0;
    holoT = now;
    for (const id in sets) {
      const on = sets[id].on;
      sets[id].screens.forEach(function (s) {
        const H = s.holo;
        if (!H) return;
        const wasOff = H.k <= 0.002;
        H.k = Math.max(0, Math.min(1, H.k + (on ? 1.55 : -2.2) * dt));
        const vis = H.k > 0.001;
        s.mesh.visible = H.beam.visible = vis;
        if (!vis) return;

        // 近づいたときの自動位置・サイズ調整（壁から飛び出しすぎてカメラの後ろに行かないように）
        const nx = Math.sin(H.ny), nz = Math.cos(H.ny), rx = Math.cos(H.ny), rz = -Math.sin(H.ny);
        const dx = H.to[0] - H.from[0], dz = H.to[2] - H.from[2];
        const popD = Math.max(0.1, dx * nx + dz * nz);
        let wantPush = 1, wantScale = 1, wantY = H.to[1], wantLat = 0;
        if (camera && s.mesh.parent) {
          _camL.copy(camera.position);
          s.mesh.parent.worldToLocal(_camL);
          const relX = _camL.x - H.from[0], relY = _camL.y - H.from[1], relZ = _camL.z - H.from[2];
          const camFwd = relX * nx + relZ * nz;
          const camLatSigned = relX * rx + relZ * rz;
          const camLat = Math.abs(camLatSigned);
          const nearRange = Math.max(popD + 4.5, s.sw * 1.15);
          if (camFwd > -0.2 && camFwd < nearRange && camLat < Math.max(s.sw * 0.72, 4.2) && Math.abs(relY) < Math.max(s.sh * 0.85, 4.5)) {
            const margin = Math.min(1.05, Math.max(0.38, camFwd * 0.72));
            const allowD = Math.max(0.10, Math.min(popD, camFwd - margin));
            wantPush = Math.min(1, allowD / popD);
            const viewD = Math.max(0.38, camFwd - allowD);
            const fitH = viewD * (panel && panelScreen === s ? 0.88 : 1.05);
            const minSc = Math.min(0.95, Math.max(0.08, 0.85 / Math.max(s.sw, 1)));
            wantScale = Math.max(minSc, Math.min(1, fitH / Math.max(s.sh, 0.5)));
            if (wantScale < 0.98) {
              const closeK = Math.min(1, (1 - wantScale) * 1.35);
              const eyeY = Math.max(H.from[1] - 2.2, Math.min(H.to[1], _camL.y + 0.04));
              wantY = lerp(H.to[1], eyeY, closeK);
              const maxShift = Math.max(0, (s.sw - s.sw * wantScale) * 0.45);
              wantLat = Math.max(-maxShift, Math.min(maxShift, camLatSigned)) * closeK;
            }
          }
        }
        if (wasOff || H.push === undefined) { H.push = wantPush; H.sc = wantScale; H.cy = wantY; H.lat = wantLat; }
        else {
          const sm = Math.min(1, dt * 8.5);
          H.push += (wantPush - H.push) * sm;
          H.sc += (wantScale - H.sc) * sm;
          H.cy += (wantY - H.cy) * sm;
          H.lat += (wantLat - H.lat) * sm;
        }

        const k = H.k, e1 = smooth(0, 0.7, k), e2 = smooth(0.25, 1, k);
        const pop = e1 + Math.sin(Math.PI * e1) * 0.10 * H.push;             // 近いときは行きすぎを抑える
        const bob = 0.035 * Math.sin(now * 1.1 + H.ph) * e2 * H.sc;
        const tx = lerp(H.from[0], H.to[0], H.push) + rx * H.lat, tz = lerp(H.from[2], H.to[2], H.push) + rz * H.lat;
        const px = lerp(H.from[0], tx, e1), py = lerp(H.from[1], H.cy, e1) + bob, pz = lerp(H.from[2], tz, e1);
        const tw = s.sw * H.sc, th = s.sh * H.sc;
        const w = lerp(Math.min(H.w0, tw), tw, pop), h = lerp(Math.min(H.h0, th), th, pop) * (0.03 + 0.97 * e2);
        s.mesh.position.set(px, py, pz);
        s.mesh.scale.set(w, h, 1);
        s.mesh.updateMatrixWorld();
        const u = s.mesh.material.uniforms;
        u.k.value = e2; u.time.value = now;
        H.halo.material.uniforms.k.value = e2;
        const bu = H.beam.material.uniforms;
        bu.k.value = smooth(0, 0.25, k); bu.pop.value = 1 - smooth(0.6, 1, k);
        // 光の筋: テレビの四隅 → 画面の四隅（4つの側面）と、テレビの面
        const P = H.beam.geometry.attributes.position, A = P.array;
        const cn = function (cx, cy, cz, hw, hh, i) { const sx = i === 1 || i === 2 ? 1 : -1, sy = i >= 2 ? -1 : 1; return [cx + rx * hw * sx, cy + hh * sy, cz + rz * hw * sx]; };
        const T = [0, 1, 2, 3].map(function (i) { return cn(H.from[0], H.from[1], H.from[2], H.w0 / 2, H.h0 / 2, i); });
        const S = [0, 1, 2, 3].map(function (i) { return cn(px, py, pz, w / 2, h / 2, i); });
        let o = 0;
        const put = function (p) { A[o++] = p[0]; A[o++] = p[1]; A[o++] = p[2]; };
        for (let q = 0; q < 4; q++) { const q1 = (q + 1) % 4; put(T[q]); put(T[q1]); put(S[q1]); put(T[q]); put(S[q1]); put(S[q]); }
        put(T[0]); put(T[1]); put(T[2]); put(T[0]); put(T[2]); put(T[3]);
        P.needsUpdate = true;
      });
    }
  }

  COL.tvVideo = function () { return video; };     // 確認用
  COL.tvMode = function () { return failed ? 'failed' : mode; };
  COL.tvOn = function (id) { return !!(sets[id] && sets[id].on); };
  COL.anyTVOn = function () { for (const id in sets) if (sets[id] && sets[id].on) return true; return false; };
  COL.setTV = function (id, on) {
    if (!sets[id]) return;
    sets[id].on = !!on;
    refresh();
  };

  // 単位正方形 → 画面上の四角形（四隅 p0 左上, p1 右上, p2 右下, p3 左下）の射影変換を、CSS の matrix3d にする
  function quadMatrix(w, h, p) {
    const x0 = p[0][0], y0 = p[0][1], x1 = p[1][0], y1 = p[1][1], x2 = p[2][0], y2 = p[2][1], x3 = p[3][0], y3 = p[3][1];
    const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
    const den = dx1 * dy2 - dx2 * dy1;
    const g = (sx * dy2 - dx2 * sy) / den, k = (dx1 * sy - sx * dy1) / den;
    const a = x1 - x0 + g * x1, b = x3 - x0 + k * x3, c = x0, d = y1 - y0 + g * y1, e = y3 - y0 + k * y3, f = y0;
    return 'matrix3d(' + [a / w, d / w, 0, g / w, b / h, e / h, 0, k / h, 0, 0, 1, 0, c, f, 0, 1].join(',') + ')';
  }
  const _v = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3(), _w = new THREE.Vector3();
  // 毎フレーム（カメラを動かした後）: 音の大きさと、dom のときは動画を重ねる位置。ブラウザのときは webTick
  COL.updateTV = function (p, camera) {
    lastCam = camera;
    animHolo(camera);
    const isWeb = src === 'web';
    if (!isWeb && (!video || failed)) return;
    const e = camera ? [camera.position.x, camera.position.y, camera.position.z] : COL.eyePos(p);
    let best = null, bd = 1e9;
    for (const id in sets) if (sets[id].on) sets[id].screens.forEach(function (s) {
      // 動く物（宇宙船）に付けた画面は、毎フレームその位置を測る
      let w = s.pos;
      if (!w) { _w.setFromMatrixPosition(s.mesh.matrixWorld); w = [_w.x, _w.y, _w.z]; }
      const d = V.len(V.sub(e, w)) / Math.max(1, s.w / 2);       // 大きな画面ほど遠くまで聞こえる
      if (d < bd) { bd = d; best = s; }
    });
    // 音: ついているテレビとの距離で決める（ふつうの大きさの画面なら 12m 先でほぼ聞こえない。シアターの大画面は もっと遠くまで）
    const vol = COL.muted ? 0 : Math.max(0, Math.min(1, 1.15 - bd / 11)) * 0.8;
    if (isWeb) { webTick(vol / 0.8, bd); return; }
    video.volume += (vol - video.volume) * 0.2;
    // dom のとき: 動画をテレビの画面の位置に重ねる
    const el = mode === 'dom' ? video : null;
    if (!el) return;
    // 重ねて映す: 近くのテレビが見えている（前に立っていて、画面がカメラの前にある）ときだけ
    let show = false;
    if (best && camera && bd < 30 && !(COL.mapOpen && COL.mapOpen())) {
      const m = best.mesh.matrixWorld;
      _c.setFromMatrixPosition(m);
      _n.set(0, 0, 1).transformDirection(m);
      if (_n.dot(_v.copy(camera.position).sub(_c)) > 0) {
        const W = window.innerWidth, H = window.innerHeight, pts = [];
        const corners = [[-0.5, 0.5], [0.5, 0.5], [0.5, -0.5], [-0.5, -0.5]];
        show = true;
        for (let k = 0; k < 4 && show; k++) {
          _v.set(corners[k][0], corners[k][1], 0).applyMatrix4(m);
          const inFront = _v.clone().applyMatrix4(camera.matrixWorldInverse).z < -camera.near;
          if (!inFront) { show = false; break; }
          _v.project(camera);
          pts.push([(_v.x + 1) / 2 * W, (1 - _v.y) / 2 * H]);
        }
        if (show) {
          const vw = video.videoWidth || 1280, vh = video.videoHeight || 720;
          el.style.width = vw + 'px'; el.style.height = vh + 'px';
          el.style.transform = quadMatrix(vw, vh, pts);
        }
      }
    }
    el.style.display = show ? 'block' : 'none';
  };

  // ================= テレビのブラウザ =================
  //  - テレビの近くで Y（app.js）: そのテレビをつけてブラウザに切りかえ、下に操作の欄（アドレス・戻る・タブ）を出してマウスを使えるようにする
  //  - ブラウザの中身は、ゲームのサーバー（tools/serve.py）が動かす「見えない Brave」。その画面を受け取って（スクリーンキャスト）、
  //    テレビの画面（WebGL のテクスチャ）に貼る。だから手前の家具に隠れるし、宇宙船の空中の画面にもそのまま映る
  //  - テレビの画面の上でのクリック・ドラッグ・ホイールと、キーボード（日本語の入力・Ctrl+V の貼り付け・Ctrl+C の写しも）を、そのままブラウザへ送る
  //    （どこを押したかは、マウスの位置からテレビの画面へ線を飛ばして決める）
  //  - Esc・「ゲームに戻る」・テレビの外のクリックで歩けるように戻る。ページはテレビに映ったまま、音は距離で小さくなる
  //  - タブ: テレビに映すタブを、ブラウザの中でも前に出す（ページが全画面にできるのは、前に出ているタブだけ。showTab）。
  //    タブを替えるキー（Ctrl+数字など）も、ブラウザへ送らずにここで替える。F11 はブラウザへ送らない（ゲームの窓の全画面になる）
  //  - テレビを消すと、ページの動画と音を止める（つけ直すと続きから）。ゲームのタブを閉じたときも止める
  //  - 広告: Brave のシールド（広告ブロック）がそのまま効く（起動したばかりのときは、効き始めるのを待ってから最初のページを開く: adblockWait）。
  //    Brave が無いパソコンでは Chrome などで動く（そのときは広告も出る）
  //  - ログイン・履歴は、ふだんのブラウザとは別（テレビ用の置き場）。一度ログインすれば次からも残る
  //  - ゲームを start.sh・アイコン（http://localhost:8765）で開いたときだけ使える。index.html を直接開いたときは案内を出す
  const BW = 1280, BH = 720;                         // テレビのブラウザの画面の大きさ（CSS の画素）
  const HOME = 'https://www.youtube.com/';           // はじめて開いたときのページ
  const ls = function (k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; };
  // state: off まだ / starting 起動中 / ready 使える / fail 使えない（why に理由）
  const W = { state: 'off', name: '', why: '', tabs: {}, order: [], cur: null, cast: null, want: false, frames: 0, k: -1, kAt: 0, power: -1 };
  const ui = {};
  let wcv = null, wctx = null, wtex = null, ws = null, seq = 0, lastCam = null, kb = null;
  let panel = false, panelScreen = null, hooked = false, downIn = false, btn = null, lastH = null, moveQ = null, decoding = false, nextFrame = null;
  const pend = {};

  // 入れた文字 → 開く URL（URL らしくなければ検索）。name: ブラウザの名前（Brave なら Brave Search で探す）
  function toUrl(s, name) {
    s = String(s || '').trim();
    if (!s) return null;
    if (/^(https?:\/\/|about:|brave:\/\/|chrome:\/\/)/i.test(s)) return s;
    if (!/\s/.test(s)) {
      if (/^(localhost|(\d{1,3}\.){3}\d{1,3})(:\d+)?([/?#]|$)/i.test(s)) return 'http://' + s;
      if (/^[^/?#:@]+\.[a-z]{2,}(:\d+)?([/?#]|$)/i.test(s)) return 'https://' + s;
    }
    return (name && name !== 'Brave' ? 'https://www.google.com/search?q=' : 'https://search.brave.com/search?q=') + encodeURIComponent(s);
  }
  function newTabUrl() { return W.name && W.name !== 'Brave' ? 'https://www.google.com/' : 'https://search.brave.com/'; }
  // 欄の下の行: 知らせ。知らせが無いときは使い方
  const HINT = 'テレビの画面をクリック・ホイールで操作。クリックした後は、キーボードもテレビに入ります（日本語の入力・Ctrl+V の貼り付けも）。テレビの外をクリックしてもゲームに戻ります';
  function msg(t, bad) { if (ui.tvMsg) { ui.tvMsg.textContent = t || HINT; ui.tvMsg.style.color = bad ? '#ffb4a8' : t ? '#cfe8ff' : '#9ab'; } }

  // テレビに貼る絵（ブラウザの画面を描く。つながる前は案内を描く）
  function webTex() {
    if (!wtex) {
      wcv = document.createElement('canvas');
      wcv.width = BW; wcv.height = BH;
      wctx = wcv.getContext('2d');
      wtex = new THREE.CanvasTexture(wcv);
      wtex.minFilter = THREE.LinearFilter; wtex.magFilter = THREE.LinearFilter; wtex.generateMipmaps = false;
      drawStatus('テレビのブラウザ', 'テレビの近くで Y を押すと、インターネットを見られます');
    }
    return wtex;
  }
  function drawStatus(title, sub) {
    if (!wctx) return;
    const c = wctx, g = c.createLinearGradient(0, 0, 0, BH);
    g.addColorStop(0, '#0e1d33'); g.addColorStop(1, '#04070d');
    c.fillStyle = g; c.fillRect(0, 0, BW, BH);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#fff'; c.font = 'bold 64px sans-serif'; c.fillText(title, BW / 2, BH / 2 - 70);
    c.fillStyle = '#b9cbe4'; c.font = '34px sans-serif';
    // 長い説明は、幅に収まるところで折り返す
    const lines = [];
    let line = '';
    for (const ch of String(sub || '')) { if (c.measureText(line + ch).width > BW - 160) { lines.push(line); line = ''; } line += ch; }
    if (line) lines.push(line);
    lines.slice(0, 5).forEach(function (l, i) { c.fillText(l, BW / 2, BH / 2 + 20 + i * 50); });
    wtex.needsUpdate = true;
  }
  // 受け取ったブラウザの画面（JPEG）を描く。描いている間に来た画面は、最新の1枚だけ残す
  function frame(b64) {
    if (decoding) { nextFrame = b64; return; }
    decoding = true;
    const bin = atob(b64), n = bin.length, u = new Uint8Array(n);
    for (let i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    createImageBitmap(new Blob([u], { type: 'image/jpeg' })).then(function (bm) {
      wctx.drawImage(bm, 0, 0, BW, BH);
      if (bm.close) bm.close();
      wtex.needsUpdate = true;
      W.frames++;
    }).catch(function () {}).then(function () {
      decoding = false;
      if (nextFrame) { const d = nextFrame; nextFrame = null; frame(d); }
    });
  }

  // ---- ブラウザを操作する口（DevTools の約束ごと。ひとつの WebSocket で、タブごとの会話は sessionId で分ける） ----
  function send(method, params, sid) {
    return new Promise(function (res) {
      if (!ws || ws.readyState !== 1) { res({ error: 'closed' }); return; }
      const id = ++seq;
      pend[id] = res;
      const m = { id: id, method: method, params: params || {} };
      if (sid) m.sessionId = sid;
      ws.send(JSON.stringify(m));
    });
  }
  function fail(title, why) { W.state = 'fail'; W.why = why; webTex(); drawStatus(title, why); msg(why, true); }
  function webStart() {
    if (W.state === 'starting' || W.state === 'ready') return;
    webTex();
    if (!/^https?:$/.test(location.protocol)) { fail('このままでは使えません', 'ゲームを start.sh かアイコン（Windows は start.bat）で開き直すと、テレビでインターネットを見られます'); return; }
    W.state = 'starting'; W.why = '';
    drawStatus('起動中…', 'テレビのブラウザを起動しています');
    msg('テレビのブラウザを起動しています…');
    fetch('tv/start', { method: 'POST', headers: { 'X-Colony': '1' } })
      .then(function (r) { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then(function (j) {
        if (!j.ok) { fail('起動できませんでした', j.reason || ''); return; }
        W.name = j.name || '';
        ws = new WebSocket(j.ws);
        ws.onopen = function () { onOpen(j.fresh).catch(function (e) { fail('つながりません', 'テレビのブラウザとうまく話せませんでした（' + e + '）'); }); };
        ws.onmessage = onMsg;
        ws.onclose = onClose;
      })
      .catch(function () { fail('つながりません', 'ゲームのサーバーにつながりません。ゲームを start.sh かアイコン（Windows は start.bat）で開き直してください'); });
  }
  function onClose() {
    const was = W.state;
    ws = null;
    for (const k in pend) { pend[k]({ error: 'closed' }); delete pend[k]; }
    W.tabs = {}; W.order = []; W.cur = null; W.cast = null; W.power = -1;
    if (was === 'fail') return;
    W.state = 'off';
    drawStatus('止まりました', 'テレビのブラウザが止まりました。テレビの近くで Y を押すと、もう一度起動します');
    msg('テレビのブラウザが止まりました（Y でもう一度起動します）', true);
    renderTabs();
  }
  function isTab(t) { return t && t.type === 'page' && !/^(devtools|chrome-extension|brave-extension):/.test(t.url || ''); }
  // つないだとき: 開いているタブを全部つかむ。起動し直したばかりなら、タブを1つにして最後に見ていたページを開く
  async function onOpen(fresh) {
    await send('Target.setDiscoverTargets', { discover: true });
    const r = await send('Target.getTargets');
    const pages = (r.targetInfos || []).filter(isTab);
    const last = ls('colTvUrl') || HOME;
    if (!pages.length) {
      await newTab(last);
    } else {
      if (fresh) { pages.slice(1).forEach(function (t) { send('Target.closeTarget', { targetId: t.targetId }); }); pages.length = 1; }
      for (const t of pages) await addTab(t);
      if (fresh) await adblockWait(W.tabs[pages[0].targetId]);
      const keep = ls('colTvTab');
      showTab(W.tabs[keep] ? keep : pages[0].targetId);
      const cur = W.tabs[W.cur];
      if (cur && (fresh || cur.url === 'about:blank')) go(last, true);
    }
    W.state = 'ready';
    W.power = -1;
    webRefresh(anyOn());
    msg(W.name && W.name !== 'Brave' ? 'Brave が見つからないので ' + W.name + ' で開いています（広告は消えません）' : '');
    updAddr();
  }
  // Brave の広告ブロックは、起動してすぐはまだ効かない（リストを読み込むまで 1 秒ほど。はじめての起動では、リストを取ってくるので 10 秒ほど）。
  // 効く前に開いたページは、広告が出たままになる（YouTube はページを切り替えても読み直さないので、ずっと出る）。
  // そこで、起動したばかりのときは、最初のページを開く前に、効き始めるまで待つ（最大 ADWAIT ミリ秒）。
  // 確かめ方: 広告ブロックのリストにある広告サーバーへの問い合わせを、まだ何も開いていないタブから出す。
  //   効いていれば、Brave が止める（blocked）。効いていなければ、DevTools の Fetch で横取りしてその場で返す（open。外へは出ない）
  const ADWAIT = 30000;
  const ADCHECK = 'https://ib.adnxs.com/colony-adblock-check';
  const within = function (p, ms, v) { return Promise.race([p, new Promise(function (r) { setTimeout(function () { r(v); }, ms); })]); };
  async function adblockWait(tab) {
    if (W.name !== 'Brave' || !tab || !tab.sid) return;
    drawStatus('起動中…', '広告ブロックの準備をしています（はじめての起動では 10 秒ほどかかります）');
    msg('広告ブロックの準備をしています…');
    const probe = "Promise.race([fetch('" + ADCHECK + "?' + Math.random(), { mode: 'no-cors', cache: 'no-store' })" +
      ".then(function () { return 'open'; }, function () { return 'blocked'; }), new Promise(function (r) { setTimeout(function () { r('slow'); }, 1500); })])";
    await within(send('Fetch.enable', { patterns: [{ urlPattern: '*colony-adblock-check*', requestStage: 'Request' }] }, tab.sid), 3000);
    const t0 = Date.now();
    while (ws && Date.now() - t0 < ADWAIT) {
      const r = await within(send('Runtime.evaluate', { expression: probe, awaitPromise: true, returnByValue: true }, tab.sid), 3000, {});
      if (r.error === 'closed') return;
      if (r.result && r.result.value === 'blocked') break;
      await new Promise(function (res) { setTimeout(res, 500); });
    }
    send('Fetch.disable', {}, tab.sid);
  }
  async function addTab(t) {
    if (W.tabs[t.targetId]) return W.tabs[t.targetId];
    const tab = { id: t.targetId, url: t.url || '', title: t.title || '', sid: null, frames: [], loading: false };
    W.tabs[tab.id] = tab;
    W.order.push(tab.id);
    const a = await send('Target.attachToTarget', { targetId: tab.id, flatten: true });
    if (!a.sessionId) { removeTab(tab.id); return null; }
    tab.sid = a.sessionId;
    send('Page.enable', {}, tab.sid);
    send('Emulation.setDeviceMetricsOverride', { width: BW, height: BH, deviceScaleFactor: 1, mobile: false, screenWidth: BW, screenHeight: BH }, tab.sid);
    send('Emulation.setFocusEmulationEnabled', { enabled: true }, tab.sid);                    // 入力欄にカーソルが出るように
    send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, tab.sid);   // 別のサイトの埋め込み（中の動画の音も変える）
    renderTabs();
    return tab;
  }
  async function newTab(url) {
    const r = await send('Target.createTarget', { url: url || newTabUrl() });
    if (!r.targetId) return;
    const tab = await addTab({ targetId: r.targetId, type: 'page', url: url || '' });
    if (tab) showTab(tab.id);
  }
  function removeTab(id) {
    const t = W.tabs[id];
    if (!t) return;
    delete W.tabs[id];
    W.order = W.order.filter(function (x) { return x !== id; });
    if (W.cast === t.sid) W.cast = null;
    if (W.cur === id) {
      W.cur = null;
      const last = W.order[W.order.length - 1];
      if (last) showTab(last); else if (W.state === 'ready') newTab(newTabUrl());
    }
    renderTabs();
  }
  function showTab(id) {
    if (!W.tabs[id]) return;
    W.cur = id;
    ls('colTvTab', id);
    // ブラウザの中でも、このタブを前に出す。ページが全画面にできるのは前に出ているタブだけなので、
    // 映すタブだけを替えると、YouTube の全画面ボタンなどが効かなくなる（裏に回ったタブの動画は止まらない）
    send('Target.activateTarget', { targetId: id });
    syncCast();
    updAddr(); renderTabs();
  }
  function curTab() { return W.cur ? W.tabs[W.cur] : null; }
  function tabOf(sid) { for (const id in W.tabs) { const t = W.tabs[id]; if (t.sid === sid) return t; } return null; }
  // テレビに映すタブの画面だけを受け取る（テレビが消えている・遠いときは受け取らない。音は流れたまま）
  function syncCast() {
    const t = curTab(), want = W.state !== 'off' && W.want && t && t.sid ? t.sid : null;
    if (want === W.cast) return;
    if (W.cast) send('Page.stopScreencast', {}, W.cast);
    W.cast = want;
    if (want) send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: BW, maxHeight: BH, everyNthFrame: 1 }, want);
  }
  function onMsg(m) {
    let d;
    try { d = JSON.parse(m.data); } catch (e) { return; }
    if (d.id) { const f = pend[d.id]; if (f) { delete pend[d.id]; f(d.error ? { error: d.error.message || 'error' } : d.result || {}); } return; }
    const p = d.params || {}, sid = d.sessionId;
    const t = sid ? tabOf(sid) : null;
    switch (d.method) {
      case 'Page.screencastFrame':
        send('Page.screencastFrameAck', { sessionId: p.sessionId }, sid);
        if (sid === W.cast) frame(p.data);
        break;
      case 'Target.targetCreated':                    // ページが新しいタブ（別の窓）を開いた → そのタブを映す
        if (W.state === 'ready' && isTab(p.targetInfo) && !W.tabs[p.targetInfo.targetId]) addTab(p.targetInfo).then(function (tab) { if (tab) showTab(tab.id); });
        break;
      case 'Target.targetInfoChanged': {
        const tab = W.tabs[p.targetInfo.targetId];
        if (!tab) break;
        tab.url = p.targetInfo.url; tab.title = p.targetInfo.title;
        if (tab.id === W.cur) { updAddr(); if (/^https?:/.test(tab.url)) ls('colTvUrl', tab.url); }
        renderTabs();
        break;
      }
      case 'Target.targetDestroyed': removeTab(p.targetId); break;
      case 'Target.attachedToTarget':                 // タブの中の、別のサイトの埋め込み
        if (t && p.targetInfo && p.targetInfo.type === 'iframe') t.frames.push(p.sessionId);
        break;
      case 'Target.detachedFromTarget':
        for (const id in W.tabs) W.tabs[id].frames = W.tabs[id].frames.filter(function (x) { return x !== p.sessionId; });
        break;
      case 'Fetch.requestPaused':                     // 広告ブロックを確かめる問い合わせ（adblockWait）は、外へ出さずにその場で返す
        send('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: 204, responseHeaders: [] }, sid);
        break;
      case 'Page.javascriptDialogOpening':            // ページの「お知らせ」「確認」の窓は、はいで閉じて、文を欄に出す
        send('Page.handleJavaScriptDialog', { accept: true }, sid);
        if (p.message) msg('ページからの知らせ: ' + p.message);
        break;
      case 'Page.frameStartedLoading': case 'Page.frameStoppedLoading':
        if (t && p.frameId === t.id) { t.loading = d.method === 'Page.frameStartedLoading'; if (t.id === W.cur) updAddr(); }
        break;
    }
  }

  // ---- 音と電源（ページの中の動画・音声の要素を直接さわる。別のサイトの埋め込みの中も） ----
  //  k >= 0: 距離で音を小さくする（ページや人が音量を変えたら、それを元の大きさとして覚える）
  //  power 0: 再生中の物を止めて印を付ける / 1: 印を付けた物だけ続きから再生する
  function MEDIA(k, power) {
    const docs = [document];
    for (let i = 0; i < docs.length; i++) {
      const fr = docs[i].querySelectorAll('iframe,frame');
      for (let j = 0; j < fr.length; j++) { try { if (fr[j].contentDocument) docs.push(fr[j].contentDocument); } catch (e) {} }
    }
    docs.forEach(function (d) {
      d.querySelectorAll('video,audio').forEach(function (m) {
        if (power === 0 && !m.paused) { m.__colOff = true; m.pause(); }
        if (power === 1 && m.__colOff) { m.__colOff = false; const pr = m.play(); if (pr && pr.catch) pr.catch(function () {}); }
        if (k >= 0) {
          if (m.__colSet === undefined || Math.abs(m.volume - m.__colSet) > 0.004) m.__colU = m.volume;
          const v = Math.max(0, Math.min(1, m.__colU * k));
          if (Math.abs(m.volume - v) > 0.004) m.volume = v;
          m.__colSet = m.volume;
        }
      });
    });
  }
  function media(k, power) {
    const ex = '(' + MEDIA.toString() + ')(' + k + ',' + power + ')';
    for (const id in W.tabs) {
      const t = W.tabs[id];
      [t.sid].concat(t.frames).forEach(function (s) { if (s) send('Runtime.evaluate', { expression: ex }, s); });
    }
  }
  // テレビをつけた・消したとき（refresh から）
  function webRefresh(any) {
    const on = src === 'web' && any;
    if (on && (W.state === 'off' || W.state === 'fail')) webStart();
    if (W.state === 'ready' && W.power !== (on ? 1 : 0)) { W.power = on ? 1 : 0; media(-1, W.power); }
    if (!on) { W.want = false; if (W.state === 'ready') syncCast(); }
  }
  // 毎フレーム（updateTV から）: k 音の大きさ（0〜1）, bd 一番近いついているテレビまでの近さ
  function webTick(k, bd) {
    W.want = anyOn() && (panel || bd < 30);
    if (W.state === 'ready') {
      syncCast();
      const now = performance.now(), kk = Math.round(k * 40) / 40;
      if (now - W.kAt > (kk !== W.k ? 200 : 2000)) { W.kAt = now; W.k = kk; media(kk, -1); }    // 新しく出てきた動画にも効くように、ときどき送り直す
    }
    if (panel) { placeKb(); placePanel(); }
  }
  // 操作の欄を、テレビを隠さない側（画面の上か下）に出す。両方とも狭ければ広い方
  function placePanel() {
    if (!ui.panel || !panelScreen || !lastCam) return;
    let top = 1e9, bot = -1e9;
    for (let i = 0; i < 4; i++) {
      _v.set(i & 1 ? 0.5 : -0.5, i & 2 ? 0.5 : -0.5, 0).applyMatrix4(panelScreen.mesh.matrixWorld).project(lastCam);
      const y = (1 - _v.y) / 2 * window.innerHeight;
      top = Math.min(top, y); bot = Math.max(bot, y);
    }
    const need = ui.panel.offsetHeight + 16, below = window.innerHeight - bot;
    const where = top >= need || top >= below ? 'top' : 'bottom';
    if (ui.panel.dataset.at === where) return;
    ui.panel.dataset.at = where;
    ui.panel.style.top = where === 'top' ? '8px' : 'auto';
    ui.panel.style.bottom = where === 'top' ? 'auto' : '8px';
  }

  // ---- 操作の欄 ----
  function makePanel() {
    if (ui.panel) return;
    const P = document.createElement('div');
    P.id = 'tvPanel';
    // 画面の上か下の、テレビを隠さない側に出す（placePanel）
    P.style.cssText = 'position:fixed;left:50%;top:8px;transform:translateX(-50%);z-index:6;display:none;width:min(920px,96vw);padding:8px 10px;border-radius:12px;' +
      'background:rgba(12,16,24,0.92);color:#eef;font:14px sans-serif;box-shadow:0 6px 30px rgba(0,0,0,0.5);box-sizing:border-box;';
    P.innerHTML =
      '<div style="display:flex;gap:6px;align-items:center">' +
      '<button id="tvBack" title="戻る">◀</button><button id="tvFwd" title="進む">▶</button><button id="tvReload" title="読み込み直す">⟳</button>' +
      '<input id="tvAddr" type="text" spellcheck="false" autocomplete="off" placeholder="URL か、調べたい言葉 → Enter" style="flex:1;min-width:80px;padding:6px 9px;border-radius:7px;border:1px solid #567;background:#0b0f16;color:#fff;font-size:14px">' +
      '<button id="tvYT">YouTube</button></div>' +
      '<div style="display:flex;gap:6px;align-items:center;margin-top:6px">' +
      '<div id="tvTabs" style="display:flex;gap:4px;flex:1;min-width:0;overflow:hidden"></div>' +
      '<button id="tvNew" title="新しいタブ">＋</button><button id="tvFile">元の動画に戻す</button><button id="tvExit">ゲームに戻る（Esc）</button></div>' +
      '<div id="tvMsg" style="margin-top:5px;font-size:12px;line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></div>';
    document.body.appendChild(P);
    ui.panel = P;
    ['tvBack', 'tvFwd', 'tvReload', 'tvAddr', 'tvYT', 'tvTabs', 'tvNew', 'tvFile', 'tvExit', 'tvMsg'].forEach(function (k) { ui[k] = P.querySelector('#' + k); });
    msg('');
    P.querySelectorAll('button').forEach(function (b) { b.style.cssText += ';padding:5px 11px;border-radius:7px;border:1px solid #567;background:' + (b.id === 'tvExit' ? '#2d6cdf' : '#1c2533') + ';color:#fff;cursor:pointer;font-size:13px;white-space:nowrap'; });
    P.addEventListener('click', function (ev) { ev.stopPropagation(); });
    P.addEventListener('mousedown', function (ev) { ev.stopPropagation(); });
    ui.tvAddr.addEventListener('keydown', function (ev) {
      ev.stopPropagation();
      if (ev.key === 'Enter' && !ev.isComposing) { go(ui.tvAddr.value); kbFocus(); }
      if (ev.key === 'Escape') COL.tvClosePanel(true);
    });
    ui.tvAddr.addEventListener('focus', function () { ui.tvAddr.select(); });
    ui.tvAddr.addEventListener('blur', updAddr);
    const act = function (el, f) { el.addEventListener('click', function () { f(); if (el !== ui.tvExit && el !== ui.tvFile) kbFocus(); }); };
    act(ui.tvBack, function () { hist(-1); });
    act(ui.tvFwd, function () { hist(1); });
    act(ui.tvReload, function () { const t = curTab(); if (t) send(t.loading ? 'Page.stopLoading' : 'Page.reload', {}, t.sid); });
    act(ui.tvYT, function () { go(HOME); });
    act(ui.tvNew, function () { if (W.state === 'ready') newTab(newTabUrl()); });
    act(ui.tvFile, function () { setSrc('video'); msg('元の動画（' + SRC + '）に戻しました。Y でまたブラウザにできます'); });
    act(ui.tvExit, function () { COL.tvClosePanel(true); });
  }
  function updAddr() {
    if (!ui.tvAddr || document.activeElement === ui.tvAddr) return;
    const t = curTab();
    ui.tvAddr.value = t && t.url !== 'about:blank' ? t.url : '';
    ui.tvReload.textContent = t && t.loading ? '✕' : '⟳';
  }
  function renderTabs() {
    if (!ui.tvTabs) return;
    ui.tvTabs.innerHTML = '';
    W.order.forEach(function (id) {
      const t = W.tabs[id];
      const b = document.createElement('span');
      b.style.cssText = 'display:inline-flex;align-items:center;gap:3px;min-width:0;max-width:190px;padding:3px 4px 3px 9px;border-radius:7px;cursor:pointer;font-size:12px;' +
        'white-space:nowrap;border:1px solid #456;background:' + (id === W.cur ? '#2d4a72' : '#1c2533');
      const s = document.createElement('span');
      s.style.cssText = 'overflow:hidden;text-overflow:ellipsis';
      s.textContent = t.title || t.url || '新しいタブ';
      b.title = t.title || t.url || '';
      const x = document.createElement('span');
      x.textContent = '×'; x.title = 'タブを閉じる';
      x.style.cssText = 'padding:0 4px;color:#bcd;font-size:14px';
      x.addEventListener('click', function (ev) { ev.stopPropagation(); send('Target.closeTarget', { targetId: id }); });
      b.addEventListener('click', function () { showTab(id); kbFocus(); });
      b.appendChild(s); b.appendChild(x);
      ui.tvTabs.appendChild(b);
    });
  }
  function go(text, quiet) {
    const u = toUrl(text, W.name);
    if (!u) return;
    if (W.state !== 'ready' && !quiet) { msg('テレビのブラウザを起動中です。少し待ってからもう一度どうぞ', true); return; }
    const t = curTab();
    if (!t) { newTab(u); return; }
    send('Page.navigate', { url: u }, t.sid).then(function (r) {
      if (r && r.errorText && !/ERR_ABORTED/.test(r.errorText)) msg('開けませんでした（' + r.errorText + '）: ' + u, true);
      else if (!quiet) msg('');
    });
  }
  async function hist(d) {
    const t = curTab();
    if (!t) return;
    const h = await send('Page.getNavigationHistory', {}, t.sid);
    const e = h.entries && h.entries[h.currentIndex + d];
    if (e) send('Page.navigateToHistoryEntry', { entryId: e.id }, t.sid);
  }

  // ---- マウス: テレビの画面のどこか（ゲームの画面の上の位置から、テレビの画面へ線を飛ばす） ----
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function hitTV(ev) {
    if (!panelScreen || !lastCam || !COL.gameCanvas) return null;
    panelScreen.mesh.updateMatrixWorld();
    const r = COL.gameCanvas.getBoundingClientRect();
    ndc.set((ev.clientX - r.left) / r.width * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, lastCam);
    const h = ray.intersectObject(panelScreen.mesh, false)[0];
    if (!h || !h.uv) return null;
    if (_n.set(0, 0, 1).transformDirection(panelScreen.mesh.matrixWorld).dot(ray.ray.direction) > 0) return null;   // 裏から見ている
    return { x: Math.max(0, Math.min(BW - 1, h.uv.x * BW)), y: Math.max(0, Math.min(BH - 1, (1 - h.uv.y) * BH)) };
  }
  const BTN = ['left', 'middle', 'right'];
  function mods(ev) { return (ev.altKey ? 1 : 0) | (ev.ctrlKey ? 2 : 0) | (ev.metaKey ? 4 : 0) | (ev.shiftKey ? 8 : 0); }
  function mouse(type, h, ev, b) {
    const t = curTab();
    if (!t || !t.sid || !h) return;
    send('Input.dispatchMouseEvent', { type: type, x: h.x, y: h.y, button: b || 'none', buttons: ev.buttons || 0,
      clickCount: type === 'mouseMoved' ? 0 : Math.max(1, ev.detail || 1), modifiers: mods(ev) }, t.sid);
  }
  function hookCanvas() {
    if (hooked || !COL.gameCanvas) return;
    hooked = true;
    const cv = COL.gameCanvas;
    cv.addEventListener('mousedown', function (ev) {
      if (!panel) return;
      const h = hitTV(ev);
      downIn = !!h;
      if (!h) return;                                    // テレビの外 → click でゲームに戻る（app.js）
      ev.preventDefault();
      if (ev.button === 3 || ev.button === 4) { hist(ev.button === 3 ? -1 : 1); return; }   // マウスの戻る・進むボタン
      kbFocus();
      btn = BTN[ev.button] || 'left';
      lastH = h;
      mouse('mousePressed', h, ev, btn);
    }, true);
    window.addEventListener('mouseup', function (ev) {
      if (!btn) return;
      mouse('mouseReleased', hitTV(ev) || lastH, ev, btn);
      btn = null;
    }, true);
    cv.addEventListener('mousemove', function (ev) {
      if (!panel) return;
      const h = hitTV(ev);
      if (!h && !btn) return;
      lastH = h || lastH;
      if (!moveQ) requestAnimationFrame(function () { const q = moveQ; moveQ = null; if (q) mouse('mouseMoved', q.h, q.ev, btn); });
      moveQ = { h: lastH, ev: ev };
    }, true);
    cv.addEventListener('wheel', function (ev) {
      if (!panel) return;
      const h = hitTV(ev);
      if (!h) return;
      ev.preventDefault();
      const t = curTab(), f = ev.deltaMode === 1 ? 40 : ev.deltaMode === 2 ? BH : 1;
      if (t && t.sid) send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: h.x, y: h.y, deltaX: ev.deltaX * f, deltaY: ev.deltaY * f, modifiers: mods(ev) }, t.sid);
    }, { capture: true, passive: false });
    // テレビの上のクリックは、ゲームに戻る合図（app.js の click）にしない
    cv.addEventListener('click', function (ev) { if (panel && downIn) ev.stopImmediatePropagation(); }, true);
    cv.addEventListener('contextmenu', function (ev) { if (panel) ev.preventDefault(); });
  }

  // ---- キーボード: 見えない入力欄で受けて、ブラウザへ送る（日本語の入力は、確定した文字を送る） ----
  function keyEv(type, ev) {
    const p = { type: type, modifiers: mods(ev), key: ev.key, code: ev.code, windowsVirtualKeyCode: ev.keyCode, nativeVirtualKeyCode: ev.keyCode, autoRepeat: ev.repeat, location: ev.location };
    if (type === 'keyDown') {
      const text = ev.ctrlKey || ev.metaKey || ev.altKey ? '' : ev.key === 'Enter' ? '\r' : ev.key.length === 1 ? ev.key : '';
      if (text) { p.text = text; p.unmodifiedText = text; } else p.type = 'rawKeyDown';
    }
    return p;
  }
  // タブを替えるキー → 'next' / 'prev' / 'last' / 番号（0〜7）。ほかは null
  //  （ブラウザへ送ると、ブラウザの中だけでタブが替わって、テレビに映るタブとずれる。Alt+数字は Linux のブラウザでタブを替える）
  const LINUX = /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent);
  function tabKey(ev) {
    if (ev.ctrlKey && ev.altKey) return null;          // AltGr（キーボードによっては、これで記号を打つ）
    const c = ev.ctrlKey || ev.metaKey;
    if (c && ev.key === 'Tab') return ev.shiftKey ? 'prev' : 'next';
    if (c && !ev.shiftKey && (ev.key === 'PageDown' || ev.key === 'PageUp')) return ev.key === 'PageDown' ? 'next' : 'prev';
    const m = /^Digit([1-9])$/.exec(ev.code || '');
    if (m && !ev.shiftKey && (c || (ev.altKey && LINUX))) return m[1] === '9' ? 'last' : +m[1] - 1;
    return null;
  }
  function switchTab(k) {
    const n = W.order.length;
    let i = W.order.indexOf(W.cur);
    if (!n) return;
    if (k === 'next') i = (i + 1) % n;
    else if (k === 'prev') i = (i - 1 + n) % n;
    else if (k === 'last') i = n - 1;
    else if (k < n) i = k;
    else return;
    showTab(W.order[i]);
  }
  // Ctrl+C / Ctrl+X: テレビのページで選んでいる文字を、このパソコンのクリップボードへ写す
  const SEL = '(function(){var a=document.activeElement;if(a&&(a.tagName==="INPUT"||a.tagName==="TEXTAREA")&&a.selectionStart!=null)return a.value.substring(a.selectionStart,a.selectionEnd);return String(getSelection())})()';
  function makeKb() {
    kb = document.createElement('textarea');
    kb.setAttribute('autocomplete', 'off'); kb.setAttribute('autocorrect', 'off'); kb.spellcheck = false;
    kb.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:26px;opacity:0;border:0;padding:0;margin:0;resize:none;z-index:0;pointer-events:none;font-size:20px;';
    document.body.appendChild(kb);
    const sid = function () { const t = curTab(); return t && t.sid; };
    kb.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') return;                     // ゲームに戻る（app.js）
      // F11 はゲームの窓の全画面（ブラウザのいつもの働き）。テレビのブラウザへ送ると、見えない窓ごと全画面になって、テレビの映像の形が崩れる
      if (ev.key === 'F11') return;
      ev.stopPropagation();
      if (ev.isComposing || ev.keyCode === 229) return;    // 日本語の入力の途中
      const tk = tabKey(ev);
      if (tk !== null) { ev.preventDefault(); switchTab(tk); return; }
      const c = ev.ctrlKey || ev.metaKey;
      if (c && /^[vV]$/.test(ev.key)) return;              // 貼り付けは paste で
      if (c && /^[cCxX]$/.test(ev.key) && sid()) {
        send('Runtime.evaluate', { expression: SEL, returnByValue: true }, sid()).then(function (r) {
          const v = r && r.result && r.result.value;
          if (v && navigator.clipboard) navigator.clipboard.writeText(v).then(function () { msg('写しました: ' + v.slice(0, 40)); }, function () {});
        });
      }
      ev.preventDefault();
      if (sid()) send('Input.dispatchKeyEvent', keyEv('keyDown', ev), sid());
    });
    kb.addEventListener('keyup', function (ev) {
      if (ev.key === 'Escape' || ev.key === 'F11') return;
      ev.stopPropagation();
      if (ev.isComposing || ev.keyCode === 229) return;
      ev.preventDefault();
      if (tabKey(ev) !== null) return;                     // タブを替えるキー（押したときに、ここで替えた）
      if (sid()) send('Input.dispatchKeyEvent', keyEv('keyUp', ev), sid());
    });
    kb.addEventListener('compositionend', function (ev) { if (ev.data && sid()) send('Input.insertText', { text: ev.data }, sid()); kb.value = ''; });
    kb.addEventListener('input', function (ev) {                 // 変換を通らずに入った文字（絵文字の選択など）
      if (ev.isComposing) return;
      if (kb.value && sid()) send('Input.insertText', { text: kb.value }, sid());
      kb.value = '';
    });
    kb.addEventListener('paste', function (ev) {
      ev.preventDefault();
      const t = ev.clipboardData && ev.clipboardData.getData('text');
      if (t && sid()) send('Input.insertText', { text: t }, sid());
    });
  }
  function kbFocus() { if (!kb) makeKb(); placeKb(); kb.focus({ preventScroll: true }); }
  // 見えない入力欄をテレビの左下に置く（日本語の変換の候補が、テレビの近くに出るように）
  function placeKb() {
    if (!kb || !panelScreen || !lastCam) return;
    _v.set(-0.42, -0.36, 0).applyMatrix4(panelScreen.mesh.matrixWorld).project(lastCam);
    const x = Math.max(0, Math.min(window.innerWidth - 40, (_v.x + 1) / 2 * window.innerWidth));
    const y = Math.max(0, Math.min(window.innerHeight - 40, (1 - _v.y) / 2 * window.innerHeight));
    kb.style.left = x + 'px'; kb.style.top = y + 'px';
  }

  function setSrc(s) {
    if (src === s) return;
    src = s; ls('colTvSrc', s);
    fitAll(); refresh();
  }
  // 目の位置から一番近いテレビ（壁のテレビ本体・飛び出す先の両方で測り、すぐ近くでも確実に反応する）→ { id, s: 画面 }
  const _w2 = new THREE.Vector3(), _fwd = new THREE.Vector3();
  function nearestTV(p) {
    const e = lastCam ? [lastCam.position.x, lastCam.position.y, lastCam.position.z] : COL.eyePos(p);
    let hasCamDir = false;
    if (lastCam) { lastCam.getWorldDirection(_fwd); hasCamDir = true; }
    // 宇宙船の個室・船長室にいる場合は、別の部屋の壁越しテレビを誤選択しない
    let shipRooms = null, shipLoc = null;
    if (COL.aboard && COL.SHIPK && COL.SHIPK.rooms && COL.SHIPK.toLocal) {
      shipRooms = COL.SHIPK.rooms;
      shipLoc = COL.SHIPK.toLocal(e);
    }
    let best = null, bd = 1e9;
    for (const id in sets) sets[id].screens.forEach(function (s) {
      let dist = 1e9, refPos = null;
      if (s.holo) {
        if (shipRooms && shipLoc) {
          // プレイヤーがいる部屋とテレビの部屋が違うときは除外
          const fx = s.holo.from[0], fz = s.holo.from[2];
          let tvRoom = null, plRoom = null;
          for (let i = 0; i < shipRooms.length; i++) {
            const rm = shipRooms[i];
            if (fx >= rm.x0 - 0.5 && fx <= rm.x1 + 0.5 && fz >= rm.z0 - 0.5 && fz <= rm.z1 + 0.5) tvRoom = rm;
            if (shipLoc[0] >= rm.x0 && shipLoc[0] <= rm.x1 && shipLoc[2] >= rm.z0 && shipLoc[2] <= rm.z1) plRoom = rm;
          }
          if (tvRoom !== plRoom) return;
        }
        // 壁のテレビ本体と、飛び出る先の両方の距離のうち近い方を使う（すぐ近くでも遠めでもOK）
        _w.set(s.holo.from[0], s.holo.from[1], s.holo.from[2]);
        _w2.set(s.holo.to[0], s.holo.to[1], s.holo.to[2]);
        if (s.mesh.parent) { s.mesh.parent.localToWorld(_w); s.mesh.parent.localToWorld(_w2); }
        const dFrom = Math.hypot(e[0] - _w.x, e[1] - _w.y, e[2] - _w.z);
        const dTo = Math.hypot(e[0] - _w2.x, e[1] - _w2.y, e[2] - _w2.z);
        dist = Math.min(dFrom, dTo);
        refPos = dFrom < dTo ? [_w.x, _w.y, _w.z] : [_w2.x, _w2.y, _w2.z];
      } else {
        let w = s.pos;
        if (!w) { _w.setFromMatrixPosition(s.mesh.matrixWorld); w = [_w.x, _w.y, _w.z]; }
        dist = V.len(V.sub(e, w));
        refPos = w;
      }
      const normD = dist / Math.max(1, s.w / 3);
      if (normD >= 7.5 && dist >= 8.5) return;
      // 画面の方を向いているテレビをわずかに優先
      let score = normD;
      if (hasCamDir && refPos && dist > 0.1) {
        const toX = (refPos[0] - e[0]) / dist, toY = (refPos[1] - e[1]) / dist, toZ = (refPos[2] - e[2]) / dist;
        const lookDot = toX * _fwd.x + toY * _fwd.y + toZ * _fwd.z;
        score -= Math.max(0, lookDot) * 0.6;
      }
      if (score < bd) { bd = score; best = { id: id, s: s }; }
    });
    return best;
  }
  // 操作の欄を開く（Y）。近くにテレビが無ければ false
  COL.tvOpenPanel = function (p) {
    const n = nearestTV(p);
    if (!n) { COL.toast('テレビの近くで Y を押すと、テレビでインターネットを見られます', 3); return false; }
    makePanel(); hookCanvas();
    panelScreen = n.s;
    sets[n.id].on = true;
    // 飛び出るテレビを Y で開いたときは、すぐ操作できるよう出始めを少し進めてその場で位置調整する
    if (n.s.holo && n.s.holo.k < 0.45) n.s.holo.k = 0.45;
    setSrc('web'); refresh();
    panel = true;
    animHolo(lastCam);
    ui.panel.style.display = 'block';
    if (document.pointerLockElement) document.exitPointerLock();
    updAddr(); renderTabs();
    if (W.state === 'fail') msg(W.why, true);
    kbFocus();
    return true;
  };
  // 操作の欄を閉じて、ゲームに戻る（lock: マウスをゲームに戻す）
  COL.tvClosePanel = function (lock) {
    if (!panel) return;
    panel = false;
    if (btn) { mouse('mouseReleased', lastH, { buttons: 0, detail: 1 }, btn); btn = null; }
    if (ui.panel) ui.panel.style.display = 'none';
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    if (lock && COL.gameCanvas) COL.gameCanvas.requestPointerLock();
  };
  COL.tvPanelOpen = function () { return panel; };
  COL.tvSource = function () { return src; };       // 確認用
  COL.tvUrl = toUrl;                                 // 確認用（テスト）
  COL.tvState = function () { const t = curTab(); return { state: W.state, name: W.name, why: W.why, tabs: W.order.length, url: t ? t.url : '', title: t ? t.title : '', cast: !!W.cast, frames: W.frames, power: W.power, k: W.k }; };   // 確認用
  COL.tvBrowserSend = send;                          // 確認用
  COL.tvScreenPoint = function (u, v) {              // 確認用: 操作中のテレビの画面の (u 左0〜右1, v 上0〜下1) が、ゲームの画面のどこか
    if (!panelScreen || !lastCam) return null;
    _v.set(u - 0.5, 0.5 - v, 0).applyMatrix4(panelScreen.mesh.matrixWorld).project(lastCam);
    const r = COL.gameCanvas.getBoundingClientRect();
    return [r.left + (_v.x + 1) / 2 * r.width, r.top + (1 - _v.y) / 2 * r.height];
  };

  // ゲームのページが開いている間、サーバーに知らせ続ける（全部閉じられたら、サーバーがテレビのブラウザを止める）
  // 閉じるときは、すぐにテレビのブラウザの動画と音を止めてもらう
  if (/^https?:$/.test(location.protocol)) {
    try { if (window.EventSource) new window.EventSource('tv/alive'); } catch (e) {}
    if (window.addEventListener) window.addEventListener('pagehide', function () {
      try { fetch('tv/pause', { method: 'POST', headers: { 'X-Colony': '1' }, keepalive: true }); } catch (e) {}
    });
  }
})();
