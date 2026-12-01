// ホログラムのクラゲ: トイレの真ん中の上、天井のすぐ下に、半透明に光るクラゲが3匹ふわふわ浮かぶ（家具 'toilet' の anchor 'holo' の真上）
//  - 大きな1匹（水色。かさの差し渡し 約 64cm）が、天井の下をゆっくりさまよいながら上下し、かさを脈打たせ、触手と口腕をなびかせる。
//    小さな2匹（桃色・紫）が、そのまわりをゆっくり回る
//  - かさの縁ほど明るく、細かな走査線と、流れる光の帯、かすかなちらつき（ホログラムらしさ）
//  - 天井に光の輪（映し出す所）と、そこから下へ広がる淡い光の筋、ゆっくり降りてくる光の粒
//  - 動きは全部シェーダーの中（毎フレーム変えるのは時刻だけ）。形は全部のトイレで1つを使い回す
//  使い方: COL.HOLOJELLY.add(parent, [x, y, z], ry, seed, size)
//    parent: 置く先（家・ホテルの Group、船の部屋の Group）、[x, y, z]: クラゲの上の天井の点（parent の座標）、
//    ry: トイレの向き（家具と同じ。0 で +z が手前）、seed: 0〜1（トイレごとの動きのずれ）、size: 大きさの倍率（天井の高い所で大きく。既定 1）
(function () {
  'use strict';
  const COL = window.COL, TAU = Math.PI * 2;

  // ---- 形（クラゲはかさの半径 1 の大きさで作り、シェーダーで縮めて置く） ----
  //  aP: x 部品（0 かさ, 1 かさの筋, 2 口腕, 3 触手, 4 光の筋, 5 光の粒, 6 天井の光の輪）, y 部品の中の位置（0〜1）, z 角度など, w クラゲの番号（0〜2。ほかは 0）
  //  aQ: x 乱数（揺れのずれ）, y 帯の幅の向きの位置（-1〜1。ふちをぼかす）
  let geo = null;
  function bell(v, a) {                                 // かさの面の点と、外向きの法線（v: 0 てっぺん 〜 1 ふち）
    const h = 1e-3;
    const pr = function (u) {
      const r = Math.sin(u * Math.PI / 2) * (1 + 0.06 * Math.pow(u, 4)) * (1 + 0.035 * Math.pow(u, 8) * Math.cos(16 * a));
      return [r, 0.68 * Math.cos(u * Math.PI / 2) - 0.05 * Math.pow(u, 6)];
    };
    const p = pr(v), q = pr(Math.min(1, v + h)), o = pr(Math.max(0, v - h));
    let nr = -(q[1] - o[1]), ny = q[0] - o[0];
    const l = Math.hypot(nr, ny) || 1; nr /= l; ny /= l;
    if (v < 1e-4) { nr = 0; ny = 1; }
    return { p: [Math.cos(a) * p[0], p[1], Math.sin(a) * p[0]], n: [Math.cos(a) * nr, ny, Math.sin(a) * nr] };
  }
  function build() {
    const P = [], N = [], A = [], Q = [], I = [];
    const vert = function (p, n, a, q) { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2]); A.push(a[0], a[1], a[2], a[3]); Q.push(q[0], q[1]); return P.length / 3 - 1; };
    const quad = function (a, b, c, d) { I.push(a, b, c, a, c, d); };
    const cross = function (u, v) { return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; };
    const norm = function (u) { const l = Math.hypot(u[0], u[1], u[2]); return l > 1e-6 ? [u[0] / l, u[1] / l, u[2] / l] : [0, 1, 0]; };
    // 点の列に沿った帯。side(i): 幅の向き、w(i): 幅、part / t(i) / ang / k / rnd
    const ribbon = function (pts, side, w, part, ang, k, rnd, tOf) {
      let prev = null;
      for (let i = 0; i < pts.length; i++) {
        const s = side(i), hw = w(i) / 2, t = tOf ? tOf(i) : i / (pts.length - 1), n = norm(cross(s, [0, 1, 0]));
        const a = vert([pts[i][0] - s[0] * hw, pts[i][1] - s[1] * hw, pts[i][2] - s[2] * hw], n, [part, t, ang, k], [rnd, -1]);
        const b = vert([pts[i][0] + s[0] * hw, pts[i][1] + s[1] * hw, pts[i][2] + s[2] * hw], n, [part, t, ang, k], [rnd, 1]);
        if (prev) quad(prev[0], prev[1], b, a);
        prev = [a, b];
      }
    };
    let seed = 1;
    const rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let k = 0; k < 3; k++) {
      // かさ（てっぺんは1点にまとめる）
      const NA = k ? 32 : 48, NV = k ? 9 : 13, top = vert([0, 0.68, 0], [0, 1, 0], [0, 0, 0, k], [0, 0]);
      let prevRow = null;
      for (let i = 1; i <= NV; i++) {
        const v = i / NV, row = [];
        for (let j = 0; j < NA; j++) { const a = j / NA * TAU, b = bell(v, a); row.push(vert(b.p, b.n, [0, v, a, k], [0, 0])); }
        for (let j = 0; j < NA; j++) {
          const j1 = (j + 1) % NA;
          if (!prevRow) I.push(top, row[j1], row[j]); else quad(prevRow[j], prevRow[j1], row[j1], row[j]);
        }
        prevRow = row;
      }
      // かさの筋: 放射状の8本・ふちの輪・てっぺんの四つ葉（生殖腺の輪）。面より少し外に浮かせる
      const onBell = function (v, a, lift) { const b = bell(v, a); return { p: [b.p[0] + b.n[0] * lift, b.p[1] + b.n[1] * lift, b.p[2] + b.n[2] * lift], n: b.n }; };
      for (let c = 0; c < 8; c++) {
        const a = c / 8 * TAU + 0.2, pts = [];
        for (let i = 0; i <= 10; i++) pts.push(onBell(0.12 + 0.86 * i / 10, a, 0.012).p);
        ribbon(pts, function () { return [-Math.sin(a), 0, Math.cos(a)]; }, function () { return 0.035; }, 1, a, k, 0, function (i) { return 0.12 + 0.86 * i / 10; });
      }
      {
        const pts = [];
        for (let j = 0; j <= 48; j++) pts.push(onBell(0.965, j / 48 * TAU, 0.012).p);
        ribbon(pts, function (i) { const a = i / 48 * TAU; return [Math.cos(a) * 0.3, -0.95, Math.sin(a) * 0.3]; }, function () { return 0.05; }, 1, 0, k, 0, function () { return 0.97; });
      }
      for (let g = 0; g < 4; g++) {
        const ga = g / 4 * TAU + Math.PI / 4, pts = [];
        for (let j = 0; j <= 20; j++) {
          const a = j / 20 * TAU, rr = 0.30 + 0.13 * Math.cos(a), aa = ga + 0.42 * Math.sin(a);    // 輪（上から見て、かさの中心からの距離と角度）
          const v = Math.asin(Math.min(0.99, rr)) / (Math.PI / 2);
          pts.push(onBell(v, aa, 0.014).p);
        }
        ribbon(pts, function (i) { const a = i / 20 * TAU; return norm([Math.cos(ga) * Math.cos(a), 0.2, Math.sin(ga) * Math.cos(a)]); }, function () { return 0.045; }, 1, ga, k, 0, function () { return 0.3; });
      }
      // 口腕 4本（かさの下の真ん中から、ひらひらした帯がゆれながら下がる。帯を2枚交差させる）
      for (let g = 0; g < 4; g++) {
        const ga = g / 4 * TAU + 0.6, L = 1.35 + 0.15 * (g % 2), M = 22, r0 = rnd();
        for (let s = 0; s < 2; s++) {
          const pts = [];
          for (let i = 0; i <= M; i++) { const t = i / M; pts.push([Math.cos(ga) * (0.08 + 0.12 * t) + 0.05 * Math.sin(t * 9 + g), -0.02 - L * t, Math.sin(ga) * (0.08 + 0.12 * t) + 0.05 * Math.cos(t * 7 + g)]); }
          ribbon(pts, function (i) { const tw = i / M * 2.2 + ga + s * Math.PI / 2; return [Math.cos(tw), 0, Math.sin(tw)]; },
            function (i) { const t = i / M; return 0.22 * (1 - 0.65 * t) * (0.75 + 0.25 * Math.sin(t * 31 + g)); }, 2, ga, k, r0);
        }
      }
      // 触手（ふちから細い帯を2枚交差させて下げる。長さはばらばら）
      const NT = k ? 12 : 24;
      for (let c = 0; c < NT; c++) {
        const a = (c + 0.5) / NT * TAU, root = bell(0.99, a).p, L = 1.3 + rnd() * (k ? 0.9 : 1.4), M = k ? 12 : 18, r0 = rnd();
        const ph0 = rnd() * TAU, bend = 0.08 + rnd() * 0.14, ca = Math.cos(a), sa = Math.sin(a);          // ゆるい波（触手ごとに違う）
        for (let s = 0; s < 2; s++) {
          const pts = [];
          for (let i = 0; i <= M; i++) {
            const t = i / M, w = Math.sin(t * Math.PI * 1.4 + ph0) * bend * t;
            pts.push([root[0] * (1 - 0.15 * t) - sa * w, root[1] - L * t, root[2] * (1 - 0.15 * t) + ca * w]);
          }
          ribbon(pts, function () { return s ? [-Math.sin(a), 0, Math.cos(a)] : [Math.cos(a), 0, Math.sin(a)]; }, function (i) { return 0.045 * (1 - 0.6 * i / M); }, 3, a, k, r0);
        }
      }
    }
    // 光の筋（天井の光の輪から下へ広がる筒。ここからは m 単位、天井の点が原点）
    {
      const NS = 40, NR = 10, rows = [];
      for (let i = 0; i <= NR; i++) {
        const t = i / NR, y = -0.006 - 1.25 * t, r = 0.17 + 0.45 * t, row = [];
        for (let j = 0; j < NS; j++) { const a = j / NS * TAU; row.push(vert([Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(a), 0, Math.sin(a)], [4, t, a, 0], [0, 0])); }
        rows.push(row);
      }
      for (let i = 0; i < NR; i++) for (let j = 0; j < NS; j++) { const j1 = (j + 1) % NS; quad(rows[i][j], rows[i][j1], rows[i + 1][j1], rows[i + 1][j]); }
    }
    // 天井の光の輪（ここからクラゲを映し出している）
    {
      const NS = 48, c = vert([0, -0.004, 0], [0, -1, 0], [6, 0, 0, 0], [0, 0]), row = [];
      for (let j = 0; j < NS; j++) { const a = j / NS * TAU; row.push(vert([Math.cos(a) * 0.24, -0.004, Math.sin(a) * 0.24], [0, -1, 0], [6, 1, a, 0], [0, 0])); }
      for (let j = 0; j < NS; j++) I.push(c, row[(j + 1) % NS], row[j]);
    }
    // 光の粒（4つの角を同じ点に置き、シェーダーで画面に向けて広げる。光の筋の中を、天井からゆっくり降りてくる）
    for (let s = 0; s < 36; s++) {
      const a = rnd() * TAU, rr = Math.sqrt(rnd()), y0 = rnd(), r0 = rnd();
      const v = [0, 1, 2, 3].map(function (c) { return vert([Math.cos(a) * rr, y0, Math.sin(a) * rr], [0, 1, 0], [5, r0, c, 0], [r0, 0]); });
      quad(v[0], v[1], v[2], v[3]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
    g.setAttribute('aP', new THREE.Float32BufferAttribute(A, 4));
    g.setAttribute('aQ', new THREE.Float32BufferAttribute(Q, 2));
    g.setIndex(I);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, -0.75, 0), 1.6);        // 動いた後の大きさ（大きさの倍率 1.25 まで。画面の外なら描かない）
    return g;
  }

  // ---- 材料 ----
  const VS = `
    #include <common>
    #include <logdepthbuf_pars_vertex>
    attribute vec4 aP;
    attribute vec2 aQ;
    uniform float time, seed, size;
    varying float vPart, vT, vK, vLY;
    varying vec2 vQ;
    varying vec3 vNv, vPv;
    mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
    mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
    mat3 rotZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0.0, -s, c, 0.0, 0.0, 0.0, 1.0); }
    void main() {
      float part = aP.x, t = aP.y, k = aP.w;
      vec3 p = position, n = normal;
      vec3 lp;
      vQ = vec2(aQ.y, 0.0);
      if (part < 3.5) {
        // クラゲのかさの半径 [m]
        float RJ = k < 0.5 ? 0.32 : (k < 1.5 ? 0.13 : 0.10);
        float ph = time * (k < 0.5 ? 1.75 : (k < 1.5 ? 2.5 : 2.9)) + seed * 6.2831 + k * 2.0;
        float con = pow(0.5 + 0.5 * sin(ph), 1.6);                       // かさを縮める強さ（速く縮んで、ゆっくり戻る）
        if (part < 1.5) {
          float v = part < 0.5 ? t : min(t, 1.0);
          p.xz *= 1.0 - 0.17 * con * v * v;
          p.y *= 1.0 + 0.07 * con;
        } else {
          float a = aP.z, r = aQ.x;
          p.xz *= 1.0 - 0.17 * con * (1.0 - t) * (part < 2.5 ? 0.4 : 1.0);
          float w1 = sin(ph - t * 3.4 + r * 6.2831), w2 = sin(time * 0.9 + r * 9.0 + t * 2.0), w3 = cos(time * 0.7 + r * 7.0 + t * 1.5);
          float amp = (part < 2.5 ? 0.8 : 1.6) * pow(t, 1.5);
          p.x += amp * (0.10 * w1 * cos(a) + 0.12 * w2);
          p.z += amp * (0.10 * w1 * sin(a) + 0.08 * w3);
          p.y += 0.16 * t * (con - 0.4);
        }
        // 向き: ゆっくり回り、少し傾いて揺れる
        mat3 R = rotY(time * 0.15 + k * 1.3 + seed * 3.0);
        R = rotX(0.10 * sin(time * 0.5 + k * 1.7 + seed * 3.0)) * rotZ(0.10 * sin(time * 0.43 + k * 2.3 + seed * 5.0)) * R;
        p = R * p; n = R * n;
        // 置き場所（天井の点からの位置）: 大きな1匹は天井の下をゆっくりさまよい、小さな2匹はそのまわりを回る
        vec3 c;
        if (k < 0.5) c = vec3(0.22 * sin(time * 0.13 + seed * 6.0), -0.44 + 0.06 * sin(time * 0.6 + seed * 4.0), 0.12 * sin(time * 0.17 + seed * 3.0));
        else {
          float orb = time * (k < 1.5 ? 0.18 : -0.15) + seed * 6.2831 + k * 1.3;
          vec2 rr = k < 1.5 ? vec2(0.55, 0.35) : vec2(0.45, 0.30);
          c = vec3(rr.x * cos(orb), (k < 1.5 ? -0.95 : -0.70) + 0.04 * sin(time * 0.8 + seed * 4.0 + k * 1.9), rr.y * sin(orb));
        }
        c.y += 0.25 * RJ * (con - 0.4);                                  // かさを縮めると少し上へ進む
        lp = c + p * RJ;
      } else if (part < 4.5 || part > 5.5) {
        lp = p;                                                          // 光の筋・天井の光の輪
      } else {
        // 光の粒: 天井の光の輪から、光の筋の中をゆっくり降りてきて、下で消える
        float r = aQ.x, y = fract(p.y + time * (0.04 + 0.04 * r)), rad = (0.17 + 0.45 * y) * 0.85;
        lp = vec3(p.x * rad + 0.03 * sin(time * 1.3 + r * 20.0), -0.05 - 1.15 * y, p.z * rad + 0.03 * cos(time * 1.1 + r * 17.0));
        t = sin(3.1416 * y) * (0.5 + 0.5 * sin(time * 5.0 + r * 40.0));
      }
      lp *= size;
      // ホログラムの乱れ: ときどき、横に細く切った所が一瞬ずれる
      float glt = step(0.985, fract(sin(floor(time * 9.0) * 12.9898 + seed * 78.233) * 43758.5453));
      lp.x += glt * 0.012 * sign(sin(lp.y * 70.0 + time * 40.0));
      vec4 mv = modelViewMatrix * vec4(lp, 1.0);
      if (part > 4.5 && part < 5.5) {
        float c = aP.z;
        vec2 o = vec2(c > 0.5 && c < 2.5 ? 1.0 : -1.0, c > 1.5 ? 1.0 : -1.0);
        mv.xy += o * 0.008 * size;
        vQ = o;
      }
      vPart = part; vT = t; vK = k; vLY = lp.y;
      vNv = normalize(normalMatrix * n); vPv = mv.xyz;
      gl_Position = projectionMatrix * mv;
      #include <logdepthbuf_vertex>
    }`;
  const FS = `
    #include <common>
    #include <logdepthbuf_pars_fragment>
    uniform float time, seed;
    uniform vec3 cA, cB, cC;
    varying float vPart, vT, vK, vLY;
    varying vec2 vQ;
    varying vec3 vNv, vPv;
    void main() {
      #include <logdepthbuf_fragment>
      vec3 col = vK < 0.5 ? cA : (vK < 1.5 ? cB : cC);
      float a;
      if (vPart < 0.5) {                                   // かさ: 縁ほど明るい。ふちは少し桃色（小さいのは水色）
        float f = 1.0 - abs(dot(normalize(vNv), normalize(-vPv)));
        a = 0.08 + 0.85 * pow(f, 2.2);
        col = mix(col, vec3(1.0), 0.3 * pow(f, 4.0));
        col = mix(col, vK < 0.5 ? cB : cA, 0.45 * smoothstep(0.65, 1.0, vT));
      } else if (vPart < 1.5) {                            // かさの筋
        a = 0.6 * (1.0 - abs(vQ.x));
        col = mix(col, vec3(1.0), 0.35);
      } else if (vPart < 2.5) {                            // 口腕
        a = 0.4 * (1.0 - 0.7 * vT) * (1.0 - vQ.x * vQ.x);
        col = mix(col, cB, 0.25);
      } else if (vPart < 3.5) {                            // 触手
        a = 0.5 * (1.0 - vT) * (1.0 - abs(vQ.x));
      } else if (vPart < 4.5) {                            // 光の筋（天井の近くほど明るい）
        col = cA;
        a = 0.045 * pow(1.0 - vT, 1.3) * (0.6 + 0.4 * sin(vLY * 40.0 + time * 3.0));
      } else if (vPart < 5.5) {                            // 光の粒
        col = mix(cA, vec3(1.0), 0.4);
        float r2 = dot(vQ, vQ);
        if (r2 > 1.0) discard;
        a = (1.0 - r2) * vT * 0.9;
      } else {                                             // 天井の光の輪（明るい輪と、内側のぼんやりした光）
        col = mix(cA, vec3(1.0), 0.2);
        a = 0.95 * exp(-pow((vT - 0.72) * 9.0, 2.0)) + 0.22 * (1.0 - vT);
      }
      float scan = 0.72 + 0.28 * sin(vLY * 700.0 - time * 7.0);                        // 細かな走査線
      float band = 0.85 + 0.4 * pow(0.5 + 0.5 * sin(vLY * 9.0 - time * 2.2), 6.0);     // 下から上へ流れる光の帯
      float flick = 0.93 + 0.07 * sin(time * 53.0 + seed * 17.0) * sin(time * 17.0);
      // 色は足し、うしろは少しだけ暗く透かす（明るい部屋でも水色や桃色が白く飛ばずに見える。暗い所では光って見える）
      float A = a * scan * band * flick;
      gl_FragColor = vec4(col * 1.25 * A, A * 0.5);
    }`;
  const TIME = { value: 0 };
  const tick = function () { TIME.value = (performance.now() / 1000) % 3600; };

  COL.HOLOJELLY = {
    add: function (parent, pos, ry, seed, size) {
      if (!pos) return null;
      if (!geo) geo = build();
      const mat = new THREE.ShaderMaterial({
        uniforms: { time: TIME, seed: { value: seed || 0 }, size: { value: size || 1 }, cA: { value: new THREE.Color(0.35, 0.90, 1.0) }, cB: { value: new THREE.Color(1.0, 0.45, 0.85) }, cC: { value: new THREE.Color(0.62, 0.50, 1.0) } },
        vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.rotation.y = ry || 0;
      mesh.renderOrder = 8;
      mesh.onBeforeRender = tick;
      parent.add(mesh);
      mesh.updateMatrixWorld(true);
      return mesh;
    },
  };
})();
