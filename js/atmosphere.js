// 大気演出・生きている空と海:
//  - コロニーの窓と雲の切れ間から差し込む「光の柱（ゴッドレイ）」
//  - 南国の海の上空にかかる「巨大な虹」（雨なし・海霧と日差しのアーチ）
//  - 海中の「光のカーテン（サンシャフト）」と「上昇する泡パーティクル」
//  - 空を巡航する「ネオン付き未来飛行船」、海と湖を航行する「NPCヨット＆豪華クルーザー（航跡つき）」
//  - 夜の高層ビル屋上から伸びる「サーチライト」
//  - 夜空の「打ち上げ花火」（夜に海上で自動開催 ＋ B キーでいつでも発射、反響音つき）
(function () {
  'use strict';
  const COL = window.COL, GL = COL.GL, U = GL.U, V = COL.V;
  const R = COL.R, L = COL.L, TAU = Math.PI * 2;
  const clamp = function (x, a, b) { return Math.min(b, Math.max(a, x)); };

  let mainScene = null, atmoGrp = null;
  let godGrp = null, godShafts = [], rainbowMesh = null, rainbowMat = null;
  let uwGrp = null, uwCurtainMat = null, uwBubMat = null, uwBubPts = null, uwBubPos = null, uwBubPhase = null;
  let blimps = [], blimpGrp = null, blimpNeonMat = null;
  let boats = [], boatGrp = null, wakeMat = null;
  let searchlights = [], searchGrp = null, searchMat = null;
  let fwGrp = null, fwShells = [], fwPts = null, fwPosAttr = null, fwColAttr = null, fwSizeAttr = null;
  let fwFlashMesh = null, fwAutoT = 4;
  let elapsed = 0;

  // 行列の組み立てヘルパー（X=右, Y=上, Z=前, P=原点）
  function setBasis(obj, X, Y, Z, P) {
    obj.matrix.set(
      X[0], Y[0], Z[0], P[0],
      X[1], Y[1], Z[1], P[1],
      X[2], Y[2], Z[2], P[2],
      0, 0, 0, 1
    );
    obj.matrixWorldNeedsUpdate = true;
  }

  // =========================================================================
  // 1. 光の柱（ゴッドレイ）: 3枚の巨大な窓と雲の切れ間から斜めに差し込む
  // =========================================================================
  const godVS = GL.VS_HEAD + `
    varying vec2 vUv;
    varying vec3 vWorld, vN;
    void main() {
      vUv = uv;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorld = wp.xyz;
      vN = normalize(mat3(modelMatrix) * normal);
      vec4 mvPosition = viewMatrix * wp;
      gl_Position = projectionMatrix * mvPosition;` + GL.VS_TAIL + `
    }`;
  const godFS = GL.FS_HEAD + GL.COMMON + GL.NOISE2 + `
    uniform float beamAlpha;
    uniform vec3 beamTint;
    varying vec2 vUv;
    varying vec3 vWorld, vN;
    void main() {
      #include <logdepthbuf_fragment>
      vec3 V = normalize(cameraPosition - vWorld);
      float edge = pow(abs(dot(normalize(vN), V)), 1.55);
      // 軸方向（根元＝窓側 vUv.y=1 → 先端＝地表側 vUv.y=0）のなめらかな減衰
      float along = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
      // 雲の切れ目による光の筋のゆらぎ
      float streak = 0.55 + 0.45 * vnoise(vec2(vUv.x * 12.0 + cloudT * 1.8, vUv.y * 2.2 - cloudT * 0.4));
      float dCam = distance(cameraPosition, vWorld);
      float nearFade = smoothstep(80.0, 420.0, dCam);
      float a = edge * along * streak * nearFade * beamAlpha;
      if (a < 0.002) discard;
      gl_FragColor = vec4(beamTint * a, a);
    }`;

  function buildGodRays(parent) {
    godGrp = new THREE.Group();
    const mat = GL.material(godVS, godFS, {
      beamAlpha: { value: 0.14 },
      beamTint: { value: new THREE.Color(1.0, 0.92, 0.76) },
    }, {
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    // ゆるやかに広がる巨大な光の円錐筒（上端 r=360m, 下端 r=920m, 長さ 1 → scale で 5400m に）
    const geo = new THREE.CylinderGeometry(360, 920, 1, 20, 1, true);
    geo.translate(0, -0.5, 0);               // y=0 が窓側の根元、y=-1 が地表側の先端
    const zStops = [5200, 9800, 14200, 18600, 23200, 27400];
    for (let w = 0; w < 3; w++) {
      const winTh = COL.THETA0 + (w * 2 + 1.5) * COL.STRIP;
      for (let k = 0; k < zStops.length; k++) {
        const thOff = ((k % 3) - 1) * 0.14;
        const th = winTh + thOff;
        const mesh = new THREE.Mesh(geo, mat);
        mesh.matrixAutoUpdate = false;
        mesh.frustumCulled = false;
        mesh.renderOrder = 9;
        godGrp.add(mesh);
        godShafts.push({
          mesh: mesh,
          th: th,
          winTh: winTh,
          z: zStops[k],
          len: 4600 + (k % 2) * 700,
          wScale: 0.78 + ((k * 7 + w * 3) % 5) * 0.14,
          mat: mat,
        });
      }
    }
    parent.add(godGrp);
  }

  function updateGodRays(camPos) {
    if (!godGrp) return;
    const sunVis = U.sunVis.value;
    const show = sunVis > 0.03 && !COL.underwater && camPos.z > -50 && camPos.z < L + 50 && !COL.drawFar;
    godGrp.visible = show;
    if (!show) return;
    const elev = U.sunElev.value;
    const h = COL.clock;
    // 朝焼け・夕焼けほどオレンジがかったドラマチックな光の柱になる
    const dusk = Math.max(0, 1 - Math.min(Math.abs(h - 7.0), Math.abs(h - 17.0)) / 2.2);
    const mat = godShafts[0].mat;
    mat.uniforms.beamTint.value.setRGB(
      1.0,
      0.92 - 0.36 * dusk,
      0.74 - 0.52 * dusk
    );
    mat.uniforms.beamAlpha.value = sunVis * (0.11 + 0.18 * dusk) * (U.ultra.value > 0.5 ? 1.20 : 1.0);
    const sE = Math.sin(elev), cE = Math.cos(elev);
    for (let k = 0; k < godShafts.length; k++) {
      const s = godShafts[k];
      // 光源は窓側（r ≈ R - 180）、そこから対岸へ向かって太陽の傾きで斜めに差し込む
      const cs = Math.cos(s.th), sn = Math.sin(s.th);
      const origin = [(R - 220) * cs, (R - 220) * sn, s.z];
      // 光が進む向き（窓から内側へ + 朝は +z, 夕方は -z に斜めに貫く）
      const ray = V.norm([-cs * Math.max(0.38, sE), -sn * Math.max(0.38, sE), cE * 0.85]);
      // CylinderGeometry は -Y 方向に伸びるので、Y 軸 = -ray にする
      const Y = V.mul(ray, -1);
      let ref = [0, 0, 1];
      if (Math.abs(V.dot(Y, ref)) > 0.92) ref = [1, 0, 0];
      const X = V.norm(V.cross(ref, Y));
      const Z = V.cross(Y, X);
      const ws = s.wScale;
      setBasis(s.mesh, V.mul(X, ws), V.mul(Y, s.len), V.mul(Z, ws), origin);
    }
  }

  // =========================================================================
  // 2. 巨大な虹（雨なし: 南国の海霧と太陽が円筒の空に描くダブルレインボー）
  // =========================================================================
  const rainbowVS = GL.VS_HEAD + `
    varying vec2 vUv;
    varying vec3 vWorld;
    void main() {
      vUv = uv;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorld = wp.xyz;
      vec4 mvPosition = viewMatrix * wp;
      gl_Position = projectionMatrix * mvPosition;` + GL.VS_TAIL + `
    }`;
  const rainbowFS = GL.FS_HEAD + GL.COMMON + `
    uniform float rbAlpha;
    varying vec2 vUv;
    varying vec3 vWorld;
    vec3 spectrum(float t) {
      // 0 = 紫 → 青 → シアン → 緑 → 黄 → 橙 → 1 = 赤
      vec3 c = clamp(abs(mod(t * 6.0 + vec3(4.2, 2.2, 0.2), 6.0) - 3.0) - 1.0, 0.0, 1.0);
      return c * c * (3.0 - 2.0 * c);
    }
    void main() {
      #include <logdepthbuf_fragment>
      float arch = sin(vUv.x * 3.14159265);
      float endFade = smoothstep(0.0, 0.22, arch);
      // 主虹（vUv.y: 0.16..0.52）＋ 淡い副虹（vUv.y: 0.68..0.92、色順が逆）
      float p1 = smoothstep(0.14, 0.24, vUv.y) * smoothstep(0.54, 0.44, vUv.y);
      float t1 = clamp((vUv.y - 0.16) / 0.36, 0.0, 1.0);
      float p2 = smoothstep(0.66, 0.74, vUv.y) * smoothstep(0.94, 0.86, vUv.y);
      float t2 = 1.0 - clamp((vUv.y - 0.68) / 0.24, 0.0, 1.0);
      vec3 col = spectrum(t1) * p1 * 1.0 + spectrum(t2) * p2 * 0.34;
      float a = (p1 + p2 * 0.32) * endFade * rbAlpha;
      if (a < 0.002) discard;
      gl_FragColor = vec4(col * a * 1.15, a);
    }`;

  function buildRainbow(parent) {
    // 陸地A・南国の海上（z = 26900）の空に大きくかかるアーチ
    const th0 = COL.landCenter(0);
    const f = COL.frameAt(th0);
    const center = COL.toWorld(th0, 26900, -90);
    const segs = 64, radIn = 880, radOut = 1220;
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const ang = Math.PI * t;               // 0（東の海面）→ π/2（頂上）→ π（西の海面）
      const cx = Math.cos(ang), sy = Math.sin(ang);
      for (let j = 0; j < 2; j++) {
        const rad = j === 0 ? radIn : radOut;
        const p = V.add(center, V.add(V.mul(f.east, cx * rad), V.mul(f.up, sy * rad)));
        pos.push(p[0], p[1], p[2]);
        uv.push(t, j);
      }
      if (i < segs) {
        const k = i * 2;
        idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    rainbowMat = GL.material(rainbowVS, rainbowFS, { rbAlpha: { value: 0 } }, {
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    rainbowMesh = new THREE.Mesh(geo, rainbowMat);
    rainbowMesh.frustumCulled = false;
    rainbowMesh.renderOrder = 9;
    parent.add(rainbowMesh);
  }

  function updateRainbow(camPos) {
    if (!rainbowMesh) return;
    const sunVis = U.sunVis.value;
    const h = COL.clock;
    // 午前〜夕方の太陽がある時間帯にふんわり輝く（昼下がり〜夕方がいちばん映える）
    const glow = sunVis * (0.45 + 0.55 * Math.sin(Math.max(0, Math.min(1, (h - 6.5) / 11)) * Math.PI));
    const show = glow > 0.04 && !COL.underwater && !COL.drawFar && camPos.z > 8000;
    rainbowMesh.visible = show;
    if (show) rainbowMat.uniforms.rbAlpha.value = glow * 0.24;
  }

  // =========================================================================
  // 3. 海中の「光のカーテン（サンシャフト）」と「上昇する泡パーティクル」
  // =========================================================================
  const uwCurtainVS = `
    varying vec2 vUv;
    varying vec3 vN, vV;
    void main() {
      vUv = uv;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal);
      vV = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }`;
  const uwCurtainFS = `
    uniform float time, intensity;
    uniform vec3 tint;
    varying vec2 vUv;
    varying vec3 vN, vV;
    void main() {
      float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.1);
      float sway = 0.55 + 0.45 * sin(vUv.x * 18.85 + time * 1.45 + vUv.y * 2.5) * cos(vUv.x * 9.42 - time * 0.95);
      float vert = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
      float a = edge * sway * vert * intensity;
      if (a < 0.002) discard;
      gl_FragColor = vec4(tint * a * 1.35, a);
    }`;
  const uwBubVS = `
    attribute float aPhase;
    uniform float time, sizeScale;
    varying float vAlpha;
    void main() {
      vec3 p = position;
      // 上方向(+Y)へ連続上昇しつつ、水中らしくゆらゆら揺れる
      float h = mod(p.y + time * (0.95 + 0.55 * fract(aPhase * 3.17)) + aPhase * 16.0, 18.0) - 9.0;
      p.y = h;
      p.x += sin(time * 2.1 + aPhase * 19.0 + h * 0.7) * 0.28;
      p.z += cos(time * 1.8 + aPhase * 13.0 + h * 0.6) * 0.28;
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      float dist = max(1.0, -mv.z);
      gl_PointSize = clamp((16.0 + 18.0 * fract(aPhase * 7.3)) * sizeScale / dist, 2.0, 26.0);
      vAlpha = smoothstep(9.0, 6.0, abs(h)) * smoothstep(22.0, 5.0, dist);
      gl_Position = projectionMatrix * mv;
    }`;
  const uwBubFS = `
    uniform vec3 tint;
    varying float vAlpha;
    void main() {
      vec2 q = gl_PointCoord * 2.0 - 1.0;
      float r = length(q);
      if (r > 1.0) discard;
      // 泡の輪郭リング＋左上のハイライト粒
      float rim = smoothstep(0.42, 0.92, r) * (1.0 - smoothstep(0.92, 1.0, r));
      float spec = exp(-dot(q - vec2(-0.34, -0.34), q - vec2(-0.34, -0.34)) * 18.0);
      float a = (rim * 0.55 + spec * 0.95 + (1.0 - r) * 0.08) * vAlpha * 0.78;
      gl_FragColor = vec4(mix(tint, vec3(1.0), spec * 0.85), a);
    }`;

  function buildUnderwater(parent) {
    uwGrp = new THREE.Group();
    uwGrp.matrixAutoUpdate = false;
    uwGrp.visible = false;

    // 光のカーテン（18本の傾いた半透明サンシャフト円錐＋頭上のスネルの窓グロウ）
    uwCurtainMat = new THREE.ShaderMaterial({
      uniforms: {
        time: U.time,
        intensity: { value: 0.22 },
        tint: { value: new THREE.Color(0.52, 0.95, 1.0) },
      },
      vertexShader: uwCurtainVS,
      fragmentShader: uwCurtainFS,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
    });
    const shaftGeo = new THREE.CylinderGeometry(0.9, 3.6, 26, 12, 1, true);
    const rand = COL.rng(9102);
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * TAU + (rand() - 0.5) * 0.25;
      const dist = 5.5 + (k % 3) * 8.5 + rand() * 4.5;
      const m = new THREE.Mesh(shaftGeo, uwCurtainMat);
      m.position.set(Math.cos(a) * dist, 3.5, Math.sin(a) * dist);
      m.rotation.set(0.14 + (rand() - 0.5) * 0.08, a, 0.10 + (rand() - 0.5) * 0.08);
      m.scale.set(0.8 + rand() * 0.9, 1.0 + rand() * 0.4, 0.8 + rand() * 0.9);
      m.frustumCulled = false;
      m.renderOrder = 10;
      uwGrp.add(m);
    }

    // 気泡パーティクル（240個）
    const N = 240;
    uwBubPos = new Float32Array(N * 3);
    uwBubPhase = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const a = rand() * TAU, rr = 1.6 + Math.sqrt(rand()) * 17.5;
      uwBubPos[i * 3] = Math.cos(a) * rr;
      uwBubPos[i * 3 + 1] = (rand() - 0.5) * 18.0;
      uwBubPos[i * 3 + 2] = Math.sin(a) * rr;
      uwBubPhase[i] = rand();
    }
    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute('position', new THREE.BufferAttribute(uwBubPos, 3));
    bGeo.setAttribute('aPhase', new THREE.BufferAttribute(uwBubPhase, 1));
    uwBubMat = new THREE.ShaderMaterial({
      uniforms: {
        time: U.time,
        sizeScale: { value: 1.0 },
        tint: { value: new THREE.Color(0.75, 0.97, 1.0) },
      },
      vertexShader: uwBubVS,
      fragmentShader: uwBubFS,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    uwBubPts = new THREE.Points(bGeo, uwBubMat);
    uwBubPts.frustumCulled = false;
    uwBubPts.renderOrder = 11;
    uwGrp.add(uwBubPts);

    parent.add(uwGrp);
  }

  function updateUnderwater(camera, renderScene) {
    if (!uwGrp) return;
    const on = !!COL.underwater && !COL.drawFar;
    uwGrp.visible = on;
    if (!on) return;
    // ワープ先宇宙船の海の中なら、描画中のシーンへ一時的に付け替える
    if (renderScene && uwGrp.parent !== renderScene) renderScene.add(uwGrp);
    const up = [camera.up.x, camera.up.y, camera.up.z];
    const Uv = V.len(up) > 1e-4 ? V.norm(up) : [0, 1, 0];
    let ref = [0, 0, 1];
    if (Math.abs(V.dot(Uv, ref)) > 0.92) ref = [1, 0, 0];
    const X = V.norm(V.cross(ref, Uv));
    const Z = V.cross(Uv, X);
    setBasis(uwGrp, X, Uv, Z, [camera.position.x, camera.position.y, camera.position.z]);
    const day = 1 - U.night.value;
    const sea = !!COL.underwaterSea;
    // 昼は明るく降り注ぐ南国アクア、夜はほのかな月光・水中ライト調
    uwCurtainMat.uniforms.intensity.value = (sea ? 0.22 : 0.14) * (0.28 + 0.72 * day);
    uwCurtainMat.uniforms.tint.value.setRGB(
      sea ? 0.50 : 0.42,
      sea ? 0.96 : 0.85,
      sea ? 1.00 : 0.92
    );
    uwBubMat.uniforms.sizeScale.value = Math.min(window.devicePixelRatio || 1, 2);
  }

  // =========================================================================
  // 4. 生きている空: ネオン付き未来飛行船（6機）
  // =========================================================================
  const blimpHullVS = GL.VS_HEAD + GL.COMMON + `
    varying vec3 vWorld, vN, vCol;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorld = wp.xyz;
      vN = normalize(mat3(modelMatrix) * normal);
      #ifdef USE_COLOR
        vCol = color;
      #else
        vCol = vec3(0.88, 0.90, 0.94);
      #endif
      vec4 mvPosition = viewMatrix * wp;
      gl_Position = projectionMatrix * mvPosition;` + GL.VS_TAIL + `
    }`;
  const blimpHullFS = GL.FS_HEAD + GL.COMMON + `
    varying vec3 vWorld, vN, vCol;
    void main() {
      #include <logdepthbuf_fragment>
      vec3 N = normalize(vN), V = normalize(cameraPosition - vWorld);
      vec3 lit = vCol * lightAt(vWorld, N);
      vec3 H = normalize(sunDirAt(vWorld) + V);
      lit += sunCol * pow(max(dot(N, H), 0.0), 42.0) * 0.45;
      gl_FragColor = vec4(lit, 1.0);
      #include <fog_fragment>
    }`;
  const blimpNeonVS = GL.VS_HEAD + `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mvPosition;` + GL.VS_TAIL + `
    }`;
  const blimpNeonFS = GL.FS_HEAD + GL.COMMON + `
    uniform vec3 neonA, neonB;
    varying vec2 vUv;
    void main() {
      #include <logdepthbuf_fragment>
      // 船体側面を流れるネオンウェーブ＆イコライザーLED帯
      float scroll = fract(vUv.x * 6.0 - time * 0.25);
      float bar = smoothstep(0.15, 0.35, sin(vUv.x * 38.0 - time * 3.0) * 0.5 + 0.5);
      float wave = 0.5 + 0.5 * sin(vUv.x * 12.566 - time * 1.4);
      float stripe = smoothstep(0.08, 0.22, vUv.y) * smoothstep(0.92, 0.78, vUv.y);
      vec3 c = mix(neonA, neonB, wave) * (0.75 + 0.55 * bar) + vec3(1.0) * smoothstep(0.86, 0.98, scroll) * 0.5;
      float boost = mix(1.05, 2.15, night);
      gl_FragColor = vec4(c * boost * (0.35 + 0.65 * stripe), 1.0);
      #include <fog_fragment>
    }`;

  function makeBlimpMesh(neonA, neonB) {
    const g = new THREE.Group();
    const hullMat = GL.material(blimpHullVS, blimpHullFS, null, { vertexColors: false });
    // 流線形の飛行船エンベロープ（全長 68m、直径 20m、+Z が前）
    const pts = [];
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;                              // 0(尾) 〜 1(機首)
      const z = (t - 0.5) * 68;
      // 機首がふっくら丸く、尾部がシャープに絞られるティアドロップ曲線
      const r = 10.2 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.78)), 0.85);
      pts.push(new THREE.Vector2(Math.max(0.05, r), z));
    }
    const envGeo = new THREE.LatheGeometry(pts, 24);
    envGeo.rotateX(Math.PI / 2);
    g.add(new THREE.Mesh(envGeo, hullMat));

    // 側面の光るネオンLEDディスプレイ帯
    const neonMat = GL.material(blimpNeonVS, blimpNeonFS, {
      neonA: { value: new THREE.Color(neonA[0], neonA[1], neonA[2]) },
      neonB: { value: new THREE.Color(neonB[0], neonB[1], neonB[2]) },
    }, { side: THREE.DoubleSide });
    const bandGeo = new THREE.CylinderGeometry(10.25, 10.05, 26, 24, 1, true);
    bandGeo.rotateX(Math.PI / 2);
    const band = new THREE.Mesh(bandGeo, neonMat);
    band.position.z = 2.5;
    g.add(band);

    // 尾翼（4枚）
    const finGeo = new THREE.BoxGeometry(0.55, 12.0, 12.5);
    const finMat = GL.material(blimpHullVS, blimpHullFS);
    for (let k = 0; k < 4; k++) {
      const fin = new THREE.Mesh(finGeo, finMat);
      const a = k * Math.PI / 2 + Math.PI / 4;
      fin.position.set(Math.cos(a) * 6.8, Math.sin(a) * 6.8, -24.5);
      fin.rotation.z = a - Math.PI / 2;
      g.add(fin);
    }

    // パノラマ・ガラスゴンドラ（下部に吊り下げ）＋夜間発光窓
    const gondGeo = new THREE.BoxGeometry(5.6, 3.6, 20.0);
    const gondMat = new THREE.MeshBasicMaterial({ color: 0x1b2838 });
    const gond = new THREE.Mesh(gondGeo, gondMat);
    gond.position.set(0, -10.8, 4.0);
    g.add(gond);

    const winGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd78a });
    const winStrip = new THREE.Mesh(new THREE.BoxGeometry(5.85, 1.35, 17.5), winGlowMat);
    winStrip.position.set(0, -10.6, 4.0);
    g.add(winStrip);

    // 両サイドの推進ポッド＋発光リング＋翼端ナビライト
    const ringGeo = new THREE.TorusGeometry(1.7, 0.25, 8, 18);
    const ringMat = new THREE.MeshBasicMaterial({ color: 0x55e8ff });
    for (let sd = -1; sd <= 1; sd += 2) {
      const pod = new THREE.Mesh(ringGeo, ringMat);
      pod.position.set(sd * 5.2, -9.8, -4.5);
      g.add(pod);
      const nav = new THREE.Mesh(new THREE.SphereGeometry(0.65, 8, 6), new THREE.MeshBasicMaterial({ color: sd < 0 ? 0xff2840 : 0x28ff78 }));
      nav.position.set(sd * 10.6, 0, -2.0);
      g.add(nav);
    }

    g.matrixAutoUpdate = false;
    g.frustumCulled = false;
    return g;
  }

  function buildBlimps(parent) {
    blimpGrp = new THREE.Group();
    const specs = [
      // 陸地A: 中心市街〜商業区〜ビーチの空を優雅に周回
      { land: 0, cu: 0, cz: 13500, ru: 950, rz: 4800, h: 340, speed: 0.011, ph: 0.2, cA: [0.18, 0.92, 1.0], cB: [1.0, 0.28, 0.72] },
      { land: 0, cu: 120, cz: 24200, ru: 920, rz: 3600, h: 290, speed: -0.012, ph: 2.1, cA: [1.0, 0.78, 0.22], cB: [0.22, 0.96, 0.80] },
      { land: 0, cu: -180, cz: 7800, ru: 860, rz: 3400, h: 420, speed: 0.010, ph: 4.0, cA: [0.60, 0.42, 1.0], cB: [0.22, 0.88, 1.0] },
      // 陸地B: 湖と山岳リゾートの上空
      { land: 1, cu: -100, cz: 11000, ru: 920, rz: 5200, h: 480, speed: 0.009, ph: 1.1, cA: [0.28, 1.0, 0.68], cB: [0.25, 0.75, 1.0] },
      { land: 1, cu: 80, cz: 23500, ru: 850, rz: 4000, h: 360, speed: -0.010, ph: 3.4, cA: [1.0, 0.56, 0.28], cB: [1.0, 0.88, 0.36] },
      // 陸地C: 公園・住宅街の上空
      { land: 2, cu: 0, cz: 14500, ru: 900, rz: 4800, h: 360, speed: 0.010, ph: 5.0, cA: [0.30, 0.86, 1.0], cB: [0.95, 0.48, 1.0] },
    ];
    specs.forEach(function (s) {
      const mesh = makeBlimpMesh(s.cA, s.cB);
      blimpGrp.add(mesh);
      blimps.push({ spec: s, mesh: mesh });
    });
    parent.add(blimpGrp);
  }

  function updateBlimps(t) {
    if (!blimpGrp) return;
    blimpGrp.visible = !COL.drawFar;
    if (!blimpGrp.visible) return;
    for (let k = 0; k < blimps.length; k++) {
      const b = blimps[k], s = b.spec;
      const a = s.ph + t * s.speed;
      const u = s.cu + Math.cos(a) * s.ru;
      const z = s.cz + Math.sin(a) * s.rz;
      const du = -Math.sin(a) * s.ru * s.speed;
      const dz = Math.cos(a) * s.rz * s.speed;
      const h = s.h + Math.sin(t * 0.45 + k * 1.7) * 14;
      const th = COL.landTheta(s.land, u);
      const f = COL.frameAt(th);
      const P = COL.toWorld(th, z, h);
      const Z = V.norm(V.add(V.mul(f.east, du), [0, 0, dz]));
      const X = V.norm(V.cross(f.up, Z));
      const Y = V.cross(Z, X);
      setBasis(b.mesh, X, Y, Z, P);
    }
  }

  // =========================================================================
  // 5. 生きている海と湖: NPCヨット＆豪華クルーザー（14隻・白い航跡つき）
  // =========================================================================
  const wakeVS = GL.VS_HEAD + `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mvPosition;` + GL.VS_TAIL + `
    }`;
  const wakeFS = GL.FS_HEAD + GL.COMMON + GL.NOISE2 + `
    varying vec2 vUv;
    void main() {
      #include <logdepthbuf_fragment>
      // vUv.y: 1 = 船尾のすぐ後ろ, 0 = 遠く消えていく側 / vUv.x: 0..1 横幅
      float back = 1.0 - vUv.y;
      float lat = abs(vUv.x - 0.5) * 2.0;
      // 船尾から V 字に広がる白い波しぶき＋中央の泡の筋
      float arm = exp(-pow((lat - (0.08 + back * 0.72)) * 8.5, 2.0));
      float center = exp(-pow(lat * 4.5, 2.0)) * (1.0 - back) * 0.65;
      float foam = (arm + center) * smoothstep(0.0, 0.14, back) * smoothstep(1.0, 0.12, back);
      float tex = 0.55 + 0.45 * vnoise(vec2(vUv.x * 12.0, vUv.y * 22.0 - time * 2.2));
      float a = clamp(foam * tex * 0.72, 0.0, 0.85);
      if (a < 0.01) discard;
      vec3 col = vec3(0.92, 0.98, 1.0) * (ambCol * 0.95 + sunCol * 0.75 + vec3(0.18) * night);
      gl_FragColor = vec4(col, a);
      #include <fog_fragment>
    }`;

  function addWake(grp, width, length, sternZ) {
    const geo = new THREE.PlaneGeometry(width, length);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, wakeMat);
    m.position.set(0, 0.12, sternZ - length * 0.5);
    m.renderOrder = 3;
    grp.add(m);
  }

  function makeSailboatMesh(hullCol, sailCol) {
    const g = new THREE.Group();
    const hullMat = GL.material(blimpHullVS, blimpHullFS);
    const whiteMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(sailCol[0], sailCol[1], sailCol[2]), side: THREE.DoubleSide });
    const hullColorMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(hullCol[0], hullCol[1], hullCol[2]) });
    const deckMat = new THREE.MeshBasicMaterial({ color: 0xb68a58 });

    // 船体（全長 14m）
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.3, 11.0), hullColorMat);
    hull.position.set(0, 0.55, -0.5);
    g.add(hull);
    const bow = new THREE.Mesh(new THREE.ConeGeometry(2.1, 4.2, 4), hullColorMat);
    bow.rotation.set(Math.PI / 2, Math.PI / 4, 0);
    bow.scale.set(1.15, 1.0, 0.55);
    bow.position.set(0, 0.6, 7.0);
    g.add(bow);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.18, 10.2), deckMat);
    deck.position.set(0, 1.24, -0.4);
    g.add(deck);
    // キャビン＆夜間光る窓
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.95, 4.4), hullMat);
    cab.position.set(0, 1.65, -1.2);
    g.add(cab);
    const win = new THREE.Mesh(new THREE.BoxGeometry(2.28, 0.35, 3.2), new THREE.MeshBasicMaterial({ color: 0xffe29a }));
    win.position.set(0, 1.72, -1.2);
    g.add(win);

    // マスト＆メインセイル・ジブセイル（三角帆）
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 15.5, 8), hullMat);
    mast.position.set(0, 8.8, 0.8);
    g.add(mast);
    const mainShape = new THREE.Shape();
    mainShape.moveTo(0, 0); mainShape.lineTo(5.6, 0.3); mainShape.lineTo(0, 13.4); mainShape.closePath();
    const mainSail = new THREE.Mesh(new THREE.ShapeGeometry(mainShape), whiteMat);
    mainSail.rotation.y = Math.PI / 2 + 0.12;
    mainSail.position.set(0.1, 2.3, 0.7);
    g.add(mainSail);
    const jibShape = new THREE.Shape();
    jibShape.moveTo(0, 0); jibShape.lineTo(-4.8, 0.2); jibShape.lineTo(0, 11.4); jibShape.closePath();
    const jibSail = new THREE.Mesh(new THREE.ShapeGeometry(jibShape), whiteMat);
    jibSail.rotation.y = Math.PI / 2 - 0.10;
    jibSail.position.set(-0.1, 2.4, 1.1);
    g.add(jibSail);

    addWake(g, 9.5, 28, -5.8);
    g.matrixAutoUpdate = false;
    g.frustumCulled = false;
    return g;
  }

  function makeCruiserMesh(accentCol) {
    const g = new THREE.Group();
    const white = new THREE.MeshBasicMaterial({ color: 0xf4f6f9 });
    const dark = new THREE.MeshBasicMaterial({ color: 0x162234 });
    const accent = new THREE.MeshBasicMaterial({ color: new THREE.Color(accentCol[0], accentCol[1], accentCol[2]) });
    const glow = new THREE.MeshBasicMaterial({ color: 0xffd98a });

    // 流線形の豪華モータークルーザー（全長 24m）
    const hull = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.0, 18.0), white);
    hull.position.set(0, 0.9, -1.0);
    g.add(hull);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(5.72, 0.48, 17.6), accent);
    stripe.position.set(0, 0.65, -1.0);
    g.add(stripe);
    const bow = new THREE.Mesh(new THREE.ConeGeometry(3.4, 7.2, 4), white);
    bow.rotation.set(Math.PI / 2, Math.PI / 4, 0);
    bow.scale.set(1.18, 1.0, 0.56);
    bow.position.set(0, 1.0, 11.4);
    g.add(bow);
    // 1階サロン＋2階フライブリッジ＋光るパノラマ窓
    const sal = new THREE.Mesh(new THREE.BoxGeometry(4.6, 2.1, 12.2), white);
    sal.position.set(0, 2.8, -1.2);
    g.add(sal);
    const win1 = new THREE.Mesh(new THREE.BoxGeometry(4.74, 1.05, 10.6), glow);
    win1.position.set(0, 2.85, -0.8);
    g.add(win1);
    const fly = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.4, 7.2), white);
    fly.position.set(0, 4.45, -1.5);
    g.add(fly);
    const win2 = new THREE.Mesh(new THREE.BoxGeometry(3.74, 0.65, 5.8), dark);
    win2.position.set(0, 4.52, -1.2);
    g.add(win2);
    // 航海灯（左赤・右緑）＋マスト白灯
    const navL = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff2838 }));
    navL.position.set(-2.5, 3.8, 3.8); g.add(navL);
    const navR = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 6), new THREE.MeshBasicMaterial({ color: 0x28ff70 }));
    navR.position.set(2.5, 3.8, 3.8); g.add(navR);

    addWake(g, 14.0, 44, -9.8);
    g.matrixAutoUpdate = false;
    g.frustumCulled = false;
    return g;
  }

  function buildBoats(parent) {
    boatGrp = new THREE.Group();
    wakeMat = GL.material(wakeVS, wakeFS, null, {
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    // 陸地A・南国の海（8隻: ビーチ沖〜クジラ海域の手前まで安全に周回）
    const seaSpecs = [
      { land: 0, cu: -160, cz: 25620, ru: 240, rz: 190, sp: 0.025, ph: 0.4, type: 'sail', c1: [0.95, 0.96, 0.98], c2: [0.98, 0.96, 0.90] },
      { land: 0, cu: 220,  cz: 25880, ru: 280, rz: 240, sp: -0.022, ph: 1.8, type: 'cruiser', c1: [0.10, 0.24, 0.48] },
      { land: 0, cu: -120, cz: 26850, ru: 480, rz: 420, sp: 0.017, ph: 3.1, type: 'cruiser', c1: [0.76, 0.16, 0.22] },
      { land: 0, cu: 520,  cz: 27450, ru: 280, rz: 460, sp: 0.024, ph: 4.5, type: 'sail', c1: [0.16, 0.36, 0.62], c2: [1.0, 0.98, 0.94] },
      { land: 0, cu: -580, cz: 27350, ru: 260, rz: 500, sp: -0.020, ph: 0.9, type: 'sail', c1: [0.92, 0.92, 0.90], c2: [0.98, 0.88, 0.72] },
      { land: 0, cu: 40,   cz: 25480, ru: 260, rz: 140, sp: 0.023, ph: 2.6, type: 'cruiser', c1: [0.12, 0.48, 0.56] },
      { land: 0, cu: -240, cz: 28450, ru: 480, rz: 360, sp: -0.015, ph: 5.2, type: 'cruiser', c1: [0.85, 0.66, 0.24] },
      { land: 0, cu: 340,  cz: 28650, ru: 320, rz: 340, sp: 0.021, ph: 1.2, type: 'sail', c1: [0.94, 0.95, 0.97], c2: [0.88, 0.96, 1.0] },
    ];
    // 陸地B・4つの湖（6隻）— 実際に waterAt で水面が確認できる中心を探して安全に周回させる
    const lakeGuesses = [
      { z: 5000, ru: 160, rz: 280, sp: 0.026, ph: 0.3, type: 'sail', c1: [0.94, 0.95, 0.96], c2: [1, 0.97, 0.92] },
      { z: 5000, ru: 110, rz: 210, sp: -0.022, ph: 3.5, type: 'cruiser', c1: [0.14, 0.32, 0.54] },
      { z: 9800, ru: 130, rz: 200, sp: 0.024, ph: 1.4, type: 'sail', c1: [0.22, 0.44, 0.38], c2: [0.98, 0.98, 0.95] },
      { z: 21800, ru: 210, rz: 340, sp: 0.019, ph: 2.2, type: 'cruiser', c1: [0.78, 0.60, 0.22] },
      { z: 21800, ru: 140, rz: 240, sp: -0.025, ph: 5.1, type: 'sail', c1: [0.95, 0.95, 0.96], c2: [0.96, 0.92, 0.84] },
      { z: 27300, ru: 150, rz: 220, sp: 0.023, ph: 0.8, type: 'cruiser', c1: [0.12, 0.40, 0.52] },
    ];
    const lakeSpecs = [];
    lakeGuesses.forEach(function (lg) {
      // 陸地Bの湖の中心 u をスキャンして一番水深の深い所を見つける
      let bestU = -300, bestD = -1;
      for (let u = -1200; u <= 600; u += 40) {
        const w = COL.waterAt(COL.landTheta(1, u), lg.z);
        if (w && w.depth > bestD) { bestD = w.depth; bestU = u; }
      }
      if (bestD > 3) {
        lakeSpecs.push({ land: 1, cu: bestU, cz: lg.z, ru: lg.ru, rz: lg.rz, sp: lg.sp, ph: lg.ph, type: lg.type, c1: lg.c1, c2: lg.c2 });
      }
    });

    seaSpecs.concat(lakeSpecs).forEach(function (s) {
      const mesh = s.type === 'sail' ? makeSailboatMesh(s.c1, s.c2) : makeCruiserMesh(s.c1);
      boatGrp.add(mesh);
      boats.push({ spec: s, mesh: mesh });
    });
    parent.add(boatGrp);
  }

  function updateBoats(t) {
    if (!boatGrp) return;
    boatGrp.visible = !COL.drawFar;
    if (!boatGrp.visible) return;
    for (let k = 0; k < boats.length; k++) {
      const b = boats[k], s = b.spec;
      const a = s.ph + t * s.sp;
      const u = s.cu + Math.cos(a) * s.ru;
      const z = s.cz + Math.sin(a) * s.rz;
      const du = -Math.sin(a) * s.ru * s.sp;
      const dz = Math.cos(a) * s.rz * s.sp;
      const th = COL.landTheta(s.land, u);
      const f = COL.frameAt(th);
      const level = COL.WATER[s.land].level;
      const bob = Math.sin(t * 1.6 + k * 2.3) * 0.16;
      const roll = Math.sin(t * 1.15 + k * 1.7) * 0.045;
      const P = COL.toWorld(th, z, level + bob);
      const Z = V.norm(V.add(V.mul(f.east, du), [0, 0, dz]));
      const X0 = V.norm(V.cross(f.up, Z));
      const X = V.norm(V.add(V.mul(X0, Math.cos(roll)), V.mul(f.up, Math.sin(roll))));
      const Y = V.cross(Z, X);
      setBasis(b.mesh, X, Y, Z, P);
    }
  }

  // =========================================================================
  // 6. 夜の高層ビル屋上サーチライト（18本: 中心市街〜ベイフロント）
  // =========================================================================
  const searchVS = GL.VS_HEAD + `
    varying vec2 vUv;
    varying vec3 vWorld, vN;
    void main() {
      vUv = uv;
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorld = wp.xyz;
      vN = normalize(mat3(modelMatrix) * normal);
      vec4 mvPosition = viewMatrix * wp;
      gl_Position = projectionMatrix * mvPosition;` + GL.VS_TAIL + `
    }`;
  const searchFS = GL.FS_HEAD + GL.COMMON + `
    uniform vec3 beamCol;
    uniform float power;
    varying vec2 vUv;
    varying vec3 vWorld, vN;
    void main() {
      #include <logdepthbuf_fragment>
      vec3 V = normalize(cameraPosition - vWorld);
      float edge = pow(abs(dot(normalize(vN), V)), 1.6);
      // 屋上側(vUv.y=0)が最も明るく、上空(vUv.y=1)へなだらかに溶ける
      float along = smoothstep(0.0, 0.04, vUv.y) * pow(1.0 - vUv.y, 1.65);
      float a = edge * along * power;
      if (a < 0.002) discard;
      gl_FragColor = vec4(beamCol * a * 2.2, a);
    }`;

  function buildSearchlights(parent) {
    searchGrp = new THREE.Group();
    const coneGeo = new THREE.CylinderGeometry(68, 2.2, 1, 14, 1, true);
    coneGeo.translate(0, 0.5, 0);               // y=0 が屋上、y=1 が上空
    const palette = [
      [0.35, 0.90, 1.00], [1.00, 0.86, 0.54], [0.85, 0.94, 1.00],
      [0.62, 0.48, 1.00], [0.30, 1.00, 0.85], [1.00, 0.50, 0.78],
    ];
    // 陸地A・中心市街(z=9500..14800)と商業区・ビーチ沿いホテル街(z=24500..25600)の高層屋上付近
    const spots = [
      [-625, 10250], [-250, 10750], [125, 11125], [500, 11500], [-500, 11875], [0, 12125],
      [375, 12500], [-375, 12875], [125, 13125], [625, 13500], [-250, 13875], [250, 14250],
      [-500, 8625], [375, 8875], [-125, 9250],
      [625, 24875], [-500, 24750], [250, 25125],
    ];
    spots.forEach(function (pt, idx) {
      const c = palette[idx % palette.length];
      const mat = GL.material(searchVS, searchFS, {
        beamCol: { value: new THREE.Color(c[0], c[1], c[2]) },
        power: { value: 0 },
      }, {
        transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false,
      });
      const mesh = new THREE.Mesh(coneGeo, mat);
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 9;
      searchGrp.add(mesh);
      const th = COL.landTheta(0, pt[0]);
      const baseH = Math.max(COL.groundH(th, pt[1]) + 115, COL.solidTop ? COL.solidTop(th, pt[1], 320) : 120);
      searchlights.push({
        mesh: mesh,
        mat: mat,
        th: th,
        z: pt[1],
        h: baseH > 40 ? baseH : 125,
        len: 1050 + (idx % 4) * 220,
        ph: idx * 1.17,
        spA: 0.22 + (idx % 5) * 0.055,
        spB: 0.16 + (idx % 3) * 0.06,
      });
    });
    parent.add(searchGrp);
  }

  function updateSearchlights(t) {
    if (!searchGrp) return;
    const night = U.night.value;
    const on = night > 0.10 && !COL.underwater && !COL.drawFar;
    searchGrp.visible = on;
    if (!on) return;
    const pwr = Math.min(1, (night - 0.10) / 0.45) * (U.ultra.value > 0.5 ? 0.44 : 0.34);
    for (let k = 0; k < searchlights.length; k++) {
      const s = searchlights[k];
      s.mat.uniforms.power.value = pwr;
      const f = COL.frameAt(s.th);
      const P = COL.toWorld(s.th, s.z, s.h);
      // ゆっくり夜空をなめるように揺らす
      const tiltE = Math.sin(t * s.spA + s.ph) * 0.42;
      const tiltZ = Math.cos(t * s.spB + s.ph * 1.7) * 0.42;
      const Y = V.norm(V.add(f.up, V.add(V.mul(f.east, tiltE), [0, 0, tiltZ])));
      const X = V.norm(V.cross([0, 0, 1], Y));
      const Z = V.cross(Y, X);
      setBasis(s.mesh, X, V.mul(Y, s.len), Z, P);
    }
  }

  // =========================================================================
  // 7. 夜空の打ち上げ花火（自動開催 ＋ B キーでいつでも発射、反響音つき）
  // =========================================================================
  const FW_MAX_SHELLS = 10, FW_SPARKS_PER = 110, FW_TOTAL = FW_MAX_SHELLS * (FW_SPARKS_PER + 8);
  const fwVS = `
    attribute float aSize;
    attribute vec3 aCol;
    varying vec3 vCol;
    void main() {
      vCol = aCol;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      float dist = max(8.0, -mv.z);
      gl_PointSize = clamp(aSize * 520.0 / dist, 1.5, 42.0);
      gl_Position = projectionMatrix * mv;
    }`;
  const fwFS = `
    varying vec3 vCol;
    void main() {
      vec2 q = gl_PointCoord * 2.0 - 1.0;
      float r2 = dot(q, q);
      if (r2 > 1.0) discard;
      float core = exp(-r2 * 5.2);
      float halo = (1.0 - r2) * 0.45;
      gl_FragColor = vec4(vCol * (core * 2.4 + halo), core + halo * 0.6);
    }`;
  const FW_PAL = [
    [[1.0, 0.32, 0.46], [1.0, 0.85, 0.32]],   // ルビー＆ゴールド
    [[0.22, 0.88, 1.0], [0.90, 0.96, 1.0]],   // シアン＆プラチナ
    [[1.0, 0.72, 0.20], [1.0, 0.44, 0.14]],   // 黄金の柳
    [[0.78, 0.36, 1.0], [0.30, 0.95, 0.82]],  // ヴァイオレット＆エメラルド
    [[0.36, 1.0, 0.56], [1.0, 0.94, 0.40]],   // ミント＆レモン
    [[1.0, 0.42, 0.86], [0.45, 0.72, 1.0]],   // 桜ピンク＆ブルー
  ];

  function buildFireworks(parent) {
    fwGrp = new THREE.Group();
    const pos = new Float32Array(FW_TOTAL * 3);
    const col = new Float32Array(FW_TOTAL * 3);
    const size = new Float32Array(FW_TOTAL);
    const geo = new THREE.BufferGeometry();
    fwPosAttr = new THREE.BufferAttribute(pos, 3);
    fwColAttr = new THREE.BufferAttribute(col, 3);
    fwSizeAttr = new THREE.BufferAttribute(size, 1);
    fwPosAttr.setUsage(THREE.DynamicDrawUsage);
    fwColAttr.setUsage(THREE.DynamicDrawUsage);
    fwSizeAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', fwPosAttr);
    geo.setAttribute('aCol', fwColAttr);
    geo.setAttribute('aSize', fwSizeAttr);
    const mat = new THREE.ShaderMaterial({
      vertexShader: fwVS,
      fragmentShader: fwFS,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    });
    fwPts = new THREE.Points(geo, mat);
    fwPts.frustumCulled = false;
    fwPts.renderOrder = 12;
    fwGrp.add(fwPts);
    parent.add(fwGrp);
  }

  function spawnFireworkAt(basePos, upDir, camPos) {
    if (fwShells.length >= FW_MAX_SHELLS) fwShells.shift();
    const pal = FW_PAL[Math.floor(Math.random() * FW_PAL.length)];
    const kind = Math.floor(Math.random() * 3); // 0: 菊(球状), 1: 二重輪, 2: 黄金の柳
    const dist = camPos ? Math.hypot(basePos[0] - camPos.x, basePos[1] - camPos.y, basePos[2] - camPos.z) : 400;
    if (COL.sfxFirework) COL.sfxFirework('launch', dist);
    fwShells.push({
      phase: 'rise',
      t: 0,
      riseDur: 1.05 + Math.random() * 0.45,
      burstDur: kind === 2 ? 3.4 : 2.7,
      origin: basePos.slice(),
      up: V.norm(upDir),
      alt: 120 + Math.random() * 110,
      pal: pal,
      kind: kind,
      sparks: [],
    });
  }

  // プレイヤーの前方上空へ花火を3連スターマインで打ち上げる（B キー）
  COL.launchFireworkSalvo = function (player, camera) {
    if (!player || COL.aboard || COL.pilot) return false;
    const c = COL.toCyl(player.pos);
    if (c.z < 50) return false;
    const right = V.cross(player.fwd, player.up);
    for (let i = 0; i < 3; i++) {
      const delay = i * 280;
      const spread = (i - 1) * 58 + (Math.random() - 0.5) * 18;
      const ahead = 190 + i * 32;
      const p0 = V.add(player.pos, V.add(V.mul(player.fwd, ahead), V.mul(right, spread)));
      const cc = COL.toCyl(p0);
      const gh = Math.max(COL.groundH(cc.theta, cc.z), 0);
      const base = COL.toWorld(cc.theta, cc.z, gh + 4);
      const up = COL.frameAt(cc.theta).up;
      setTimeout(function () { spawnFireworkAt(base, up, camera ? camera.position : null); }, delay);
    }
    return true;
  };

  function explodeShell(sh, camPos) {
    sh.phase = 'burst';
    sh.t = 0;
    const center = V.add(sh.origin, V.mul(sh.up, sh.alt));
    let ref = [0, 0, 1];
    if (Math.abs(V.dot(sh.up, ref)) > 0.9) ref = [1, 0, 0];
    const E1 = V.norm(V.cross(ref, sh.up));
    const E2 = V.cross(sh.up, E1);
    const n = FW_SPARKS_PER;
    sh.sparks = [];
    for (let i = 0; i < n; i++) {
      let dir, spd, col;
      if (sh.kind === 1 && i < 36) {
        // 内側のリング
        const a = (i / 36) * TAU;
        dir = V.add(V.mul(E1, Math.cos(a)), V.mul(E2, Math.sin(a)));
        spd = 28 + Math.random() * 5;
        col = sh.pal[1];
      } else {
        // 黄金比フィボナッチ球＋ランダムゆらぎ
        const u = Math.random() * 2 - 1, phi = Math.random() * TAU, s = Math.sqrt(Math.max(0, 1 - u * u));
        dir = V.add(V.add(V.mul(E1, s * Math.cos(phi)), V.mul(E2, s * Math.sin(phi))), V.mul(sh.up, u));
        spd = (sh.kind === 2 ? 36 : 44) + Math.random() * 22;
        col = (i % 3 === 0) ? sh.pal[1] : sh.pal[0];
      }
      sh.sparks.push({
        p: center.slice(),
        v: V.mul(dir, spd),
        col: col,
        twinkle: Math.random() * TAU,
        sz: (sh.kind === 2 ? 2.4 : 2.9) + Math.random() * 1.4,
      });
    }
    const dist = camPos ? Math.hypot(center[0] - camPos.x, center[1] - camPos.y, center[2] - camPos.z) : 400;
    if (COL.sfxFirework) COL.sfxFirework('burst', dist);
  }

  function updateFireworks(dt, player, camera) {
    if (!fwGrp) return;
    // 夜間の海辺・中心市街・豪邸・ホテル付近では自動で定期的に海上花火が上がる
    if (U.night.value > 0.55 && !COL.underwater && !COL.drawFar && player && !COL.aboard && !COL.pilot) {
      fwAutoT -= dt;
      if (fwAutoT <= 0) {
        fwAutoT = 4.5 + Math.random() * 4.5;
        const c = COL.toCyl(player.pos);
        const lc = COL.landCoord(c.theta);
        if (lc && lc.index === 0 && c.z > 8000 && c.z < 29800) {
          // ビーチ・豪邸付近なら海上、市街地なら少し離れた空へ
          const u = c.z > 22000 ? (Math.random() - 0.5) * 900 : lc.u + (Math.random() - 0.5) * 600;
          const z = c.z > 22000 ? 26200 + Math.random() * 2200 : c.z + 320 + (Math.random() - 0.5) * 400;
          const th = COL.landTheta(0, u);
          const base = COL.toWorld(th, clamp(z, 3000, L - 300), Math.max(0, COL.groundH(th, z)) + 10);
          spawnFireworkAt(base, COL.frameAt(th).up, camera ? camera.position : null);
        }
      }
    }

    const pos = fwPosAttr.array, col = fwColAttr.array, sz = fwSizeAttr.array;
    let ptr = 0;
    for (let s = fwShells.length - 1; s >= 0; s--) {
      const sh = fwShells[s];
      sh.t += dt;
      if (sh.phase === 'rise') {
        const k = clamp(sh.t / sh.riseDur, 0, 1);
        const ease = 1 - (1 - k) * (1 - k);
        const head = V.add(sh.origin, V.mul(sh.up, sh.alt * ease));
        // 上昇中の光の尾（8粒）
        for (let i = 0; i < 8 && ptr < FW_TOTAL; i++) {
          const bk = Math.max(0, ease - i * 0.025);
          const q = V.add(sh.origin, V.mul(sh.up, sh.alt * bk));
          const fade = (1 - i / 8);
          pos[ptr * 3] = q[0]; pos[ptr * 3 + 1] = q[1]; pos[ptr * 3 + 2] = q[2];
          col[ptr * 3] = 1.0 * fade; col[ptr * 3 + 1] = 0.86 * fade; col[ptr * 3 + 2] = 0.50 * fade;
          sz[ptr] = 2.8 * fade + 0.6;
          ptr++;
        }
        if (k >= 1) explodeShell(sh, camera ? camera.position : null);
      } else {
        const life = sh.t / sh.burstDur;
        if (life >= 1) { fwShells.splice(s, 1); continue; }
        const drag = Math.exp(-dt * (sh.kind === 2 ? 1.15 : 1.75));
        const grav = sh.kind === 2 ? 14.5 : 9.5;
        const fade = Math.pow(1 - life, 1.35);
        for (let i = 0; i < sh.sparks.length && ptr < FW_TOTAL; i++) {
          const sp = sh.sparks[i];
          sp.v[0] = sp.v[0] * drag - sh.up[0] * grav * dt;
          sp.v[1] = sp.v[1] * drag - sh.up[1] * grav * dt;
          sp.v[2] = sp.v[2] * drag - sh.up[2] * grav * dt;
          sp.p[0] += sp.v[0] * dt; sp.p[1] += sp.v[1] * dt; sp.p[2] += sp.v[2] * dt;
          const tw = 0.72 + 0.28 * Math.sin(sh.t * 24 + sp.twinkle);
          const br = fade * tw * (life < 0.12 ? 1.8 : 1.25);
          pos[ptr * 3] = sp.p[0]; pos[ptr * 3 + 1] = sp.p[1]; pos[ptr * 3 + 2] = sp.p[2];
          col[ptr * 3] = sp.col[0] * br; col[ptr * 3 + 1] = sp.col[1] * br; col[ptr * 3 + 2] = sp.col[2] * br;
          sz[ptr] = sp.sz * (0.45 + 0.55 * fade);
          ptr++;
        }
      }
    }
    // 残りのスロットはサイズ 0 で隠す
    for (let i = ptr; i < FW_TOTAL; i++) sz[i] = 0;
    fwPts.visible = ptr > 0;
    if (ptr > 0) {
      fwPosAttr.needsUpdate = true;
      fwColAttr.needsUpdate = true;
      fwSizeAttr.needsUpdate = true;
    }
  }

  // =========================================================================
  // 公開API
  // =========================================================================
  COL.buildAtmosphere = function (scene) {
    mainScene = scene;
    atmoGrp = new THREE.Group();
    scene.add(atmoGrp);
    buildGodRays(atmoGrp);
    buildRainbow(atmoGrp);
    buildUnderwater(scene);
    buildBlimps(atmoGrp);
    buildBoats(atmoGrp);
    buildSearchlights(atmoGrp);
    buildFireworks(atmoGrp);
  };

  COL.updateAtmosphere = function (dt, player, camera, away, renderScene) {
    elapsed += dt;
    if (atmoGrp) atmoGrp.visible = !away;
    updateUnderwater(camera, renderScene || mainScene);
    if (away) return;
    updateGodRays(camera.position);
    updateRainbow(camera.position);
    updateBlimps(elapsed);
    updateBoats(elapsed);
    updateSearchlights(elapsed);
    updateFireworks(dt, player, camera);
  };

  // 確認用・テスト用エクスポート
  COL.ATMO = {
    stats: function () {
      return {
        godShafts: godShafts.length,
        hasRainbow: !!rainbowMesh,
        hasUnderwater: !!uwGrp,
        blimps: blimps.length,
        boats: boats.length,
        searchlights: searchlights.length,
        activeFireworks: fwShells.length,
      };
    },
  };
})();
