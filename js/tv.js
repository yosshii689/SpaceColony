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
(function () {
  'use strict';
  const COL = window.COL, V = COL.V;
  const SRC = 'Noraemon.mp4';
  let video = null, tex = null, noSig = null, failed = false, mode = location.protocol === 'file:' ? 'dom' : 'gl', reason = '';
  const sets = {};                                 // テレビごと { on, screens: [{ mesh, w, h, pos }] }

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
    const ar = video && video.videoWidth ? video.videoWidth / video.videoHeight : 16 / 9;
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
    const any = anyOn();
    for (const id in sets) {
      const on = sets[id].on;
      sets[id].screens.forEach(function (s) {
        if (s.holo) {
          const u = s.mesh.material.uniforms;
          u.map.value = failed ? noSig : tex; u.vid.value = failed || mode === 'gl' ? 1 : 0;
          return;
        }
        // gl: 3D の画面に動画。dom: 3D の画面は黒いまま（動画は上に重ねる）。読めないとき: 信号なし
        s.mesh.visible = on && (failed || mode === 'gl');
        s.mesh.material.map = failed ? noSig : tex;
        s.mesh.material.needsUpdate = true;
      });
    }
    if (!video || failed) { if (video && mode === 'dom') video.style.display = 'none'; return; }
    if (any && video.paused) { const pr = video.play(); if (pr && pr.catch) pr.catch(function () {}); }
    if (!any && !video.paused) video.pause();
    if (!any && mode === 'dom') video.style.display = 'none';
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
  let holoT = 0;
  // 毎フレーム: 空中の画面を浮き出させる・しまう・漂わせる
  function animHolo() {
    const now = performance.now() / 1000, dt = holoT ? Math.min(0.1, now - holoT) : 0;
    holoT = now;
    for (const id in sets) {
      const on = sets[id].on;
      sets[id].screens.forEach(function (s) {
        const H = s.holo;
        if (!H) return;
        H.k = Math.max(0, Math.min(1, H.k + (on ? 1.25 : -2.2) * dt));
        const vis = H.k > 0.001;
        s.mesh.visible = H.beam.visible = vis;
        if (!vis) return;
        const k = H.k, e1 = smooth(0, 0.7, k), e2 = smooth(0.3, 1, k);
        const pop = e1 + Math.sin(Math.PI * e1) * 0.12;                     // 少し行きすぎてから戻る
        const bob = 0.035 * Math.sin(now * 1.1 + H.ph) * e2;
        const px = lerp(H.from[0], H.to[0], e1), py = lerp(H.from[1], H.to[1], e1) + bob, pz = lerp(H.from[2], H.to[2], e1);
        const w = lerp(H.w0, s.sw, pop), h = lerp(H.h0, s.sh, pop) * (0.03 + 0.97 * e2);
        s.mesh.position.set(px, py, pz);
        s.mesh.scale.set(w, h, 1);
        s.mesh.updateMatrixWorld();
        const u = s.mesh.material.uniforms;
        u.k.value = e2; u.time.value = now;
        H.halo.material.uniforms.k.value = e2;
        const bu = H.beam.material.uniforms;
        bu.k.value = smooth(0, 0.25, k); bu.pop.value = 1 - smooth(0.6, 1, k);
        // 光の筋: テレビの四隅 → 画面の四隅（4つの側面）と、テレビの面
        const rx = Math.cos(H.ny), rz = -Math.sin(H.ny), P = H.beam.geometry.attributes.position, A = P.array;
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
  // 毎フレーム（カメラを動かした後）: 音の大きさと、dom のときは動画を重ねる位置
  COL.updateTV = function (p, camera) {
    animHolo();
    if (!video || failed) return;
    const e = COL.eyePos(p);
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
    video.volume += (vol - video.volume) * 0.2;
    if (mode !== 'dom') return;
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
          video.style.width = vw + 'px'; video.style.height = vh + 'px';
          video.style.transform = quadMatrix(vw, vh, pts);
        }
      }
    }
    video.style.display = show ? 'block' : 'none';
  };
})();
