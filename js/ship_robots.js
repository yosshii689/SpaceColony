// 宇宙船アクアリス号のヒューマノイドロボット群（Tesla Optimus Gen-2/3 × ハイコンセプトSF 造形）
//  - Blender で造形・AOベイクした8つの関節パーツ（js/humanoid_data.js: head/torso/pelvis/upperArm/forearm/hand/thigh/shin）を使用
//  - 自動車品質のパール白クリアコート装甲・マット黒カーボン内骨格・フルフェイス黒鏡面バイザー・露出チタン駆動ピストン・SF発光ラインを備える
//  - 役職ごとのアクセントカラー＆装備品（シェイカー・スパナ・コック帽・トレー・スキャナー等）＋視線追従＋E会話＋将棋師範「棋導」
(function () {
  'use strict';
  const COL = window.COL;
  const RB = COL.SHIP_ROBOTS = {};

  // ---- Tesla Optimus × ハイSF 自動車クリアコート＆カーボン＆鏡面バイザー＆発光シェーダー ----
  const HUM_VS = `
    attribute float ao;
    attribute float hslot;
    varying vec3 vN, vPos, vView;
    varying float vAo, vSlot;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vPos = position;
      vN = normalize(normalMatrix * normal);
      vView = normalize(-mv.xyz);
      vAo = ao;
      vSlot = hslot;
      gl_Position = projectionMatrix * mv;
    }`;
  const HUM_FS = `
    uniform vec3 uShell, uCarbon, uAccent, uTrim, uGlow, uTint;
    uniform float uLampK, uPulse;
    varying vec3 vN, vPos, vView;
    varying float vAo, vSlot;
    void main() {
      vec3 N = normalize(vN);
      vec3 V = normalize(vView);
      int sl = int(floor(vSlot + 0.5));

      // スタジオ・アトリウム3点ソフトボックス照明（滑らかな有機曲面の立体感を最大限に引き出す）
      vec3 L1 = normalize(vec3(0.45, 0.80, 0.44));
      vec3 L2 = normalize(vec3(-0.66, 0.42, 0.50));
      vec3 L3 = normalize(vec3(-0.18, 0.52, -0.82));
      // 自動車曲面向けの滑らかなハーフランバート＋ラップ拡散（陰影の段差をゼロに！）
      float d1 = smoothstep(-0.22, 1.0, dot(N, L1));
      float d2 = max(dot(N, L2) * 0.5 + 0.5, 0.0);
      float d3 = max(dot(N, L3), 0.0);
      float ndv = max(dot(N, V), 0.0);
      float fres = pow(1.0 - ndv, 3.2);
      float fresSoft = pow(1.0 - ndv, 1.8);
      vec3 H1 = normalize(L1 + V);
      vec3 H2 = normalize(L2 + V);

      vec3 base = uShell;
      float metal = 0.14;
      float clearcoat = 0.85;
      float roughExp = 52.0;
      vec3 emit = vec3(0.0);

      if (sl == 0) {
        // 0: shell — Tesla Optimus パールホワイト自動車多層クリアコート（曲面に真珠光沢と鋭いハイライト）
        base = mix(uShell, uShell * vec3(0.95, 0.98, 1.04), fresSoft * 0.35);
        metal = 0.14; clearcoat = 1.05; roughExp = 54.0;
      } else if (sl == 1) {
        // 1: carbon — サテン・マット黒エラストマー＆カーボン内骨格（曲面の立体感が綺麗に読める）
        float weave = 0.94 + 0.06 * sin((vPos.x + vPos.y) * 240.0) * sin((vPos.y - vPos.z) * 240.0);
        base = uCarbon * weave;
        metal = 0.30; clearcoat = 0.36; roughExp = 26.0;
      } else if (sl == 2) {
        // 2: visor — 漆黒フルフェイス鏡面ガラスバイザー（スタジオ反射帯が滑らかに映り込む）
        base = vec3(0.008, 0.012, 0.022);
        metal = 0.95; clearcoat = 1.75; roughExp = 156.0;
      } else if (sl == 3) {
        // 3: accent — 役職別メタリック・アナダイズド塗装
        base = uAccent;
        metal = 0.60; clearcoat = 0.92; roughExp = 60.0;
      } else if (sl == 4) {
        // 4: metal — ブラッシュド・エアロスペースチタン
        base = vec3(0.76, 0.81, 0.87);
        metal = 0.92; clearcoat = 0.65; roughExp = 78.0;
      } else if (sl == 5) {
        // 5: trim — シャンパンゴールド鏡面トリム
        base = uTrim;
        metal = 0.92; clearcoat = 0.85; roughExp = 76.0;
      } else {
        // 6: glow — SFサイバーオプティクス＆Vシェブロン・プラズマ発光
        base = uGlow;
        metal = 0.08; clearcoat = 0.25; roughExp = 24.0;
        emit = uGlow * (1.12 + 0.30 * uPulse);
      }

      float ao = mix(0.48, 1.0, clamp(vAo, 0.0, 1.0));
      vec3 lightCol = mix(vec3(1.0), uTint, 0.24) * (0.56 + 0.52 * uLampK);
      // 滑らかな半球グラデーション拡散光
      float hemi = 0.5 + 0.5 * N.y;
      vec3 hemiCol = mix(vec3(0.24, 0.28, 0.36), vec3(1.0, 0.99, 0.97), hemi);
      float diff = (d1 * 0.58 + d2 * 0.26 + d3 * 0.16) * ao;

      // 自動車ショールーム風のプロシージャル環境マップ反射（滑らかな曲面ほど美しく光が流れる！）
      vec3 R = reflect(-V, N);
      float horiz = smoothstep(-0.06, 0.08, R.y);
      float softbox1 = pow(max(dot(R, normalize(vec3(0.42, 0.68, 0.60))), 0.0), sl == 2 ? 26.0 : 14.0);
      float softbox2 = pow(max(dot(R, normalize(vec3(-0.56, 0.52, 0.64))), 0.0), sl == 2 ? 22.0 : 12.0);
      float ceilingStrip = smoothstep(0.48, 0.88, R.y) * 0.55;
      vec3 envGrad = mix(vec3(0.14, 0.18, 0.26), vec3(0.86, 0.93, 1.00), horiz) * 0.42;
      vec3 envRefl = envGrad
                   + vec3(1.00, 0.98, 0.94) * (softbox1 * 0.85 + ceilingStrip)
                   + vec3(0.76, 0.90, 1.00) * (softbox2 * 0.55);

      vec3 specCol = mix(vec3(1.0, 0.98, 0.95), base, metal * 0.62);
      float sp1 = pow(max(dot(N, H1), 0.0), roughExp) * mix(0.24, 0.90, metal);
      float spCoat = pow(max(dot(N, H1), 0.0), 135.0) * clearcoat * 0.62
                   + pow(max(dot(N, H2), 0.0), 95.0)  * clearcoat * 0.34;
      float envStrength = (sl == 2) ? (0.42 + 0.72 * fres)
                        : (sl == 0) ? (0.09 + 0.34 * fres)
                        : (0.08 + mix(0.18, 0.50, metal) * fres);

      vec3 col = base * (diff * lightCol + hemiCol * 0.24 * ao * lightCol) * (1.0 - metal * 0.30)
               + specCol * sp1 * lightCol * ao
               + vec3(1.0, 0.99, 0.96) * spCoat * ao
               + envRefl * envStrength * ao
               + emit;
      gl_FragColor = vec4(col, 1.0);
    }`;

  // 小道具・ヘッドギア用の軽量シェーダー
  const PROP_VS = `
    varying vec3 vN, vView;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal);
      vView = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }`;
  const PROP_FS = `
    uniform vec3 uColor, uEmit, uTint;
    uniform float uMetal, uLampK;
    varying vec3 vN, vView;
    void main() {
      vec3 N = normalize(vN), V = normalize(vView);
      vec3 L = normalize(vec3(0.45, 0.85, 0.35));
      float d = max(dot(N, L), 0.0) * 0.72 + 0.32;
      float sp = pow(max(dot(N, normalize(L + V)), 0.0), mix(18.0, 64.0, uMetal)) * mix(0.22, 0.85, uMetal);
      vec3 col = uColor * d * mix(vec3(1.0), uTint, 0.28) * (0.50 + 0.55 * uLampK) + vec3(1.0, 0.96, 0.90) * sp + uEmit;
      gl_FragColor = vec4(col, 1.0);
    }`;

  function tintUni() {
    const SK = COL.SHIPK;
    return {
      uTint:  (SK && SK.U && SK.U.lampTint) ? SK.U.lampTint : { value: new THREE.Color(1, 0.92, 0.82) },
      uLampK: (SK && SK.U && SK.U.lampK)    ? SK.U.lampK    : { value: 1.0 },
    };
  }
  function makeHumanoidMat(spec) {
    const u = tintUni();
    const sh = spec.shell  || [0.95, 0.96, 0.98];
    const cb = spec.carbon || [0.065, 0.072, 0.095];
    const ac = spec.accent || [0.16, 0.42, 0.78];
    const tr = spec.trim   || [0.88, 0.74, 0.42];
    const gl = spec.glow   || [0.22, 0.94, 1.0];
    return new THREE.ShaderMaterial({
      vertexShader: HUM_VS,
      fragmentShader: HUM_FS,
      uniforms: {
        uShell:  { value: new THREE.Color(sh[0], sh[1], sh[2]) },
        uCarbon: { value: new THREE.Color(cb[0], cb[1], cb[2]) },
        uAccent: { value: new THREE.Color(ac[0], ac[1], ac[2]) },
        uTrim:   { value: new THREE.Color(tr[0], tr[1], tr[2]) },
        uGlow:   { value: new THREE.Color(gl[0], gl[1], gl[2]) },
        uTint:   u.uTint,
        uLampK:  u.uLampK,
        uPulse:  { value: 0.0 },
      },
    });
  }
  function makePropMat(col, metal, emit) {
    const u = tintUni();
    return new THREE.ShaderMaterial({
      vertexShader: PROP_VS,
      fragmentShader: PROP_FS,
      uniforms: {
        uColor: { value: new THREE.Color(col[0], col[1], col[2]) },
        uEmit:  { value: new THREE.Color(emit ? emit[0] : 0, emit ? emit[1] : 0, emit ? emit[2] : 0) },
        uMetal: { value: metal || 0.3 },
        uTint:  u.uTint,
        uLampK: u.uLampK,
      },
    });
  }

  // ---- Blender 出力データ（window.COL_HUMANOID_DATA）のデコード＆左右反転キャッシュ ----
  const SLOT_IDX = { shell: 0, carbon: 1, visor: 2, accent: 3, metal: 4, trim: 5, glow: 6 };
  function b64Bytes(s) {
    if (typeof Buffer !== 'undefined' && typeof atob === 'undefined') {
      const buf = Buffer.from(s, 'base64');
      return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    }
    const bin = atob(s), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function decodePartGeo(entry) {
    const pb = b64Bytes(entry.p), nb = b64Bytes(entry.n), sb = b64Bytes(entry.s), ob = b64Bytes(entry.o), ib = b64Bytes(entry.i);
    const qp = new Int16Array(pb.buffer, pb.byteOffset, pb.byteLength / 2);
    const qn = new Int8Array(nb.buffer, nb.byteOffset, nb.byteLength);
    const nv = qp.length / 3;
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), ao = new Float32Array(nv), hslot = new Float32Array(nv);
    const b = entry.b, sc = entry.sc;
    const slotMap = entry.slots.map(function (name) { return SLOT_IDX[name] !== undefined ? SLOT_IDX[name] : 0; });
    for (let i = 0; i < nv; i++) {
      pos[i * 3]     = b[0] + (qp[i * 3]     + 32767) * sc[0];
      pos[i * 3 + 1] = b[1] + (qp[i * 3 + 1] + 32767) * sc[1];
      pos[i * 3 + 2] = b[2] + (qp[i * 3 + 2] + 32767) * sc[2];
      const nx = qn[i * 3] / 127, ny = qn[i * 3 + 1] / 127, nz = qn[i * 3 + 2] / 127;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nor[i * 3] = nx / nl; nor[i * 3 + 1] = ny / nl; nor[i * 3 + 2] = nz / nl;
      ao[i] = ob[i] / 255;
      hslot[i] = slotMap[sb[i]] || 0;
    }
    const idx = entry.i32 ? new Uint32Array(ib.buffer, ib.byteOffset, ib.byteLength / 4)
                          : new Uint16Array(ib.buffer, ib.byteOffset, ib.byteLength / 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal',   new THREE.BufferAttribute(nor, 3));
    g.setAttribute('ao',       new THREE.BufferAttribute(ao, 1));
    g.setAttribute('hslot',    new THREE.BufferAttribute(hslot, 1));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    return g;
  }
  function mirrorGeoX(src) {
    const pos = new Float32Array(src.attributes.position.array);
    const nor = new Float32Array(src.attributes.normal.array);
    for (let i = 0; i < pos.length; i += 3) { pos[i] = -pos[i]; nor[i] = -nor[i]; }
    const sIdx = src.index.array;
    const idx = sIdx instanceof Uint32Array ? new Uint32Array(sIdx.length) : new Uint16Array(sIdx.length);
    for (let i = 0; i < sIdx.length; i += 3) { idx[i] = sIdx[i]; idx[i + 1] = sIdx[i + 2]; idx[i + 2] = sIdx[i + 1]; }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal',   new THREE.BufferAttribute(nor, 3));
    g.setAttribute('ao',       src.attributes.ao);
    g.setAttribute('hslot',    src.attributes.hslot);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    return g;
  }

  let PART_GEOS = null;
  function getPartGeos() {
    if (PART_GEOS) return PART_GEOS;
    const D = window.COL_HUMANOID_DATA;
    if (!D) return null;
    PART_GEOS = {};
    ['head', 'torso', 'pelvis', 'upperArm', 'forearm', 'hand', 'thigh', 'shin'].forEach(function (k) {
      if (D[k]) PART_GEOS[k] = decodePartGeo(D[k]);
    });
    ['upperArm', 'forearm', 'hand', 'thigh', 'shin'].forEach(function (k) {
      if (PART_GEOS[k]) PART_GEOS[k + 'L'] = mirrorGeoX(PART_GEOS[k]);
    });
    return PART_GEOS;
  }
  RB.partGeos = getPartGeos;

  // 小道具用の共有ジオメトリ
  let PGEOS = null;
  function pgeos() {
    if (PGEOS) return PGEOS;
    PGEOS = {
      sph:  new THREE.SphereGeometry(1, 14, 10),
      cyl:  new THREE.CylinderGeometry(1, 1, 1, 14),
      box:  new THREE.BoxGeometry(1, 1, 1),
      ring: new THREE.TorusGeometry(1, 0.16, 8, 22),
      cone: new THREE.ConeGeometry(1, 1, 14),
    };
    return PGEOS;
  }
  function propMesh(geo, mat, px, py, pz, sx, sy, sz, rx, ry, rz) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(px || 0, py || 0, pz || 0);
    m.scale.set(sx === undefined ? 1 : sx, sy === undefined ? 1 : sy, sz === undefined ? 1 : sz);
    if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
    return m;
  }

  // ---- 1体の Optimus × ハイSF ヒューマノイドを組み立てる ----
  function buildHumanoid(spec) {
    const PG = getPartGeos();
    const G = pgeos();
    const hMat = makeHumanoidMat(spec);
    const mChrome = makePropMat([0.84, 0.88, 0.93], 0.95, null);
    const mGold   = makePropMat(spec.trim   || [0.90, 0.75, 0.38], 0.88, null);
    const mDark   = makePropMat([0.10, 0.12, 0.16], 0.72, null);
    const mAccent = makePropMat(spec.accent || [0.18, 0.44, 0.78], 0.52, null);
    const ec = spec.glow || [0.22, 0.94, 1.0];
    const mGlow   = makePropMat(ec, 0.20, [ec[0] * 1.1, ec[1] * 1.1, ec[2] * 1.1]);

    const root = new THREE.Group();
    root.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    root.rotation.y = spec.yaw || 0;
    const seated = !!spec.seated;
    if (!seated) root.scale.setScalar(1.03);

    // 骨盤基準高さ（立ち姿勢: 股関節0.055 + 太もも0.415 + すね・靴底0.470 = 0.940m で床に厳密接地！）
    const pelvisY = seated ? 0.54 : 0.940;
    const body = new THREE.Group();
    body.position.y = pelvisY;
    root.add(body);
    if (PG && PG.pelvis) body.add(new THREE.Mesh(PG.pelvis, hMat));

    // 両脚（sd = -1: 右脚 -X / sd = +1: 左脚 +X）
    for (let sd = -1; sd <= 1; sd += 2) {
      const hip = new THREE.Group();
      hip.position.set(sd * 0.108, -0.055, 0);
      body.add(hip);
      const thighGeo = PG ? (sd > 0 ? PG.thigh : PG.thighL) : null;
      const shinGeo  = PG ? (sd > 0 ? PG.shin  : PG.shinL)  : null;
      const thigh = new THREE.Group();
      hip.add(thigh);
      if (thighGeo) thigh.add(new THREE.Mesh(thighGeo, hMat));
      const knee = new THREE.Group();
      knee.position.set(0, -0.415, 0);
      thigh.add(knee);
      if (shinGeo) knee.add(new THREE.Mesh(shinGeo, hMat));
      if (seated) {
        thigh.rotation.x = -Math.PI * 0.47;
        knee.rotation.x  =  Math.PI * 0.48;
      }
    }

    // 上半身（呼吸・お辞儀・対局の前傾用）
    const torso = new THREE.Group();
    torso.position.set(0, 0.045, 0);
    body.add(torso);
    if (PG && PG.torso) torso.add(new THREE.Mesh(PG.torso, hMat));

    // 役職別の胸アクセント（滑らかな有機造形に合わせた曲線装飾）
    if (spec.role === 'bartender' || spec.role === 'sommelier' || spec.role === 'dealer') {
      const mBow = makePropMat([0.84, 0.14, 0.20], 0.28, null);
      torso.add(propMesh(G.sph, mBow, -0.036, 0.482, 0.088, 0.034, 0.017, 0.011, 0, 0, 0.20));
      torso.add(propMesh(G.sph, mBow,  0.036, 0.482, 0.088, 0.034, 0.017, 0.011, 0, 0, -0.20));
      torso.add(propMesh(G.sph, mGold, 0, 0.482, 0.094, 0.014, 0.014, 0.012));
    } else if (spec.role === 'shogi') {
      const mVerm = makePropMat([0.78, 0.16, 0.13], 0.32, null);
      torso.add(propMesh(G.cyl, mVerm, 0, 0.070, -0.002, 0.122, 0.068, 0.094));
      torso.add(propMesh(G.sph, mGold, 0, 0.070,  0.092, 0.028, 0.016, 0.010));
    } else if (spec.role === 'doctor') {
      const mCross = makePropMat([0.16, 0.90, 0.58], 0.2, [0.10, 0.70, 0.45]);
      torso.add(propMesh(G.sph, mCross, 0.092, 0.398, 0.126, 0.024, 0.007, 0.006));
      torso.add(propMesh(G.sph, mCross, 0.092, 0.398, 0.126, 0.007, 0.024, 0.006));
    }

    // 頭部（首の付け根 y = 0.505）
    const head = new THREE.Group();
    head.position.set(0, 0.505, 0);
    torso.add(head);
    if (PG && PG.head) head.add(new THREE.Mesh(PG.head, hMat));

    // 役職ヘッドギア（シェフのみコック帽。整備士・将棋師範の頭上リング装飾は外し純粋な流線型ヘッドに統一）
    if (spec.role === 'chef') {
      const mHat = makePropMat([0.98, 0.98, 0.99], 0.1, null);
      head.add(propMesh(G.cyl, mHat, 0, 0.355, -0.01, 0.088, 0.16, 0.088));
      head.add(propMesh(G.sph, mHat, 0, 0.440, -0.01, 0.118, 0.072, 0.118));
    }

    // 両腕（sdi = 0: -X 側 [解剖学的右腕] / sdi = 1: +X 側 [解剖学的左腕]）
    const arms = [];
    for (let sdi = 0; sdi < 2; sdi++) {
      const sd = sdi === 0 ? -1 : 1;
      const sh = new THREE.Group();
      sh.position.set(sd * 0.215, 0.435, 0);
      torso.add(sh);
      const uGeo = PG ? (sd > 0 ? PG.upperArm : PG.upperArmL) : null;
      const fGeo = PG ? (sd > 0 ? PG.forearm  : PG.forearmL)  : null;
      const hGeo = PG ? (sd > 0 ? PG.hand     : PG.handL)     : null;
      if (uGeo) sh.add(new THREE.Mesh(uGeo, hMat));

      const el = new THREE.Group();
      el.position.set(0, -0.275, 0);
      sh.add(el);
      if (fGeo) el.add(new THREE.Mesh(fGeo, hMat));

      const hand = new THREE.Group();
      hand.position.set(0, -0.255, 0);
      el.add(hand);
      if (hGeo) hand.add(new THREE.Mesh(hGeo, hMat));
      arms.push({ sh: sh, el: el, hand: hand });
    }

    // 役職ごとの小道具（手に持たせる）
    const Lh = arms[0].hand, Rh = arms[1].hand;
    if (spec.role === 'bartender') {
      Rh.add(propMesh(G.cyl,  mChrome, 0, -0.02, 0.06, 0.036, 0.18, 0.036, 0.25, 0, 0));
      Rh.add(propMesh(G.cone, mChrome, 0,  0.08, 0.08, 0.034, 0.05, 0.034, 0.25, 0, 0));
      Lh.add(propMesh(G.cone, mGlow,   0,  0.02, 0.06, 0.048, 0.07, 0.048, Math.PI, 0, 0));
      Lh.add(propMesh(G.cyl,  mChrome, 0, -0.04, 0.06, 0.008, 0.08, 0.008));
    } else if (spec.role === 'sommelier') {
      const mBot = makePropMat([0.10, 0.36, 0.18], 0.7, null);
      Rh.add(propMesh(G.cyl, mBot,    0, -0.02, 0.06, 0.035, 0.22, 0.035));
      Rh.add(propMesh(G.cyl, mGold,   0,  0.11, 0.06, 0.014, 0.08, 0.014));
      Lh.add(propMesh(G.cyl, mChrome, 0, -0.04, 0.09, 0.13,  0.012, 0.13));
    } else if (spec.role === 'mechanic') {
      Rh.add(propMesh(G.box,  mChrome, 0, -0.04, 0.13, 0.026, 0.020, 0.34));
      Rh.add(propMesh(G.ring, mChrome, 0, -0.04, 0.31, 0.046, 0.046, 0.046, Math.PI / 2, 0, 0));
      Lh.add(propMesh(G.box,  mDark,   0, -0.03, 0.12, 0.18, 0.012, 0.24, -0.35, 0, 0));
      Lh.add(propMesh(G.box,  mGlow,   0, -0.03, 0.12, 0.155, 0.016, 0.205, -0.35, 0, 0));
    } else if (spec.role === 'chef') {
      const mPan = makePropMat([0.16, 0.16, 0.18], 0.85, null);
      Lh.add(propMesh(G.cyl, mPan,    0, -0.05, 0.25, 0.15,  0.044, 0.15));
      Lh.add(propMesh(G.box, mGold,   0, -0.04, 0.09, 0.024, 0.018, 0.18));
      Rh.add(propMesh(G.box, mChrome, 0, -0.05, 0.15, 0.015, 0.014, 0.28));
      Rh.add(propMesh(G.sph, mChrome, 0, -0.07, 0.29, 0.044, 0.024, 0.044));
    } else if (spec.role === 'barista' || spec.role === 'clerk') {
      const mCup = makePropMat([0.96, 0.94, 0.90], 0.3, null);
      const mMac = makePropMat([0.96, 0.56, 0.68], 0.15, null);
      Lh.add(propMesh(G.cyl, mGold, 0,    -0.04, 0.12, 0.17,  0.014, 0.17));
      Lh.add(propMesh(G.cyl, mCup, -0.05,  0.01, 0.11, 0.036, 0.072, 0.036));
      Lh.add(propMesh(G.sph, mMac,  0.06, -0.01, 0.14, 0.030, 0.020, 0.030));
    } else if (spec.role === 'doctor') {
      Rh.add(propMesh(G.box, mChrome, 0, -0.04, 0.11, 0.058, 0.034, 0.20));
      Rh.add(propMesh(G.cyl, mGlow,   0, -0.04, 0.22, 0.030, 0.024, 0.030, Math.PI / 2, 0, 0));
    } else if (spec.role === 'spa') {
      const mTow = makePropMat([0.98, 0.96, 0.92], 0.05, null);
      Lh.add(propMesh(G.cyl, mTow,  0, -0.02, 0.11, 0.044, 0.22, 0.044, 0, 0, Math.PI / 2));
      Rh.add(propMesh(G.cyl, mGlow, 0, -0.01, 0.06, 0.024, 0.11, 0.024));
    } else if (spec.role === 'dealer') {
      const mCard = makePropMat([0.96, 0.95, 0.92], 0.2, null);
      for (let k = -1; k <= 1; k++) Rh.add(propMesh(G.box, mCard, k * 0.025, -0.02, 0.08, 0.055, 0.085, 0.005, 0, 0, k * 0.25));
    } else if (spec.role === 'concierge' || spec.role === 'navigator' || spec.role === 'tactical') {
      Lh.add(propMesh(G.box, mDark, 0, -0.03, 0.12, 0.18, 0.012, 0.24, -0.35, 0, 0));
      Lh.add(propMesh(G.box, mGlow, 0, -0.03, 0.12, 0.155, 0.016, 0.205, -0.35, 0, 0));
    }

    return {
      spec: spec,
      root: root,
      body: body,
      torso: torso,
      head: head,
      armL: arms[0],
      armR: arms[1],
      hMat: hMat,
      pelvisY: pelvisY,
      talkIdx: 0,
      greetT: 0,
    };
  }

  // ---- アクアリス号 全19体のヒューマノイド配置定義（すべて Optimus × ハイSF 仕様） ----
  function makeSpecs(SK) {
    const F1 = SK.FL1, F2 = SK.FL2, P = Math.PI, H2 = P / 2;
    const kx = -(SK.xIn(F1 + 0.3, 70) - 0.4);
    const fy = function (x, z) { return SK.floorY ? SK.floorY(x, z) : 0; };
    return [
      // === ドーム（海とビーチ） ===
      {
        id: 'beach_concierge', deck: 0, role: 'concierge', name: 'ビーチ・コンシェルジュ「マリン」',
        pos: [-6.8, fy(-6.8, 34.8), 34.8], yaw: 0.45,
        shell: [0.96, 0.98, 1.00], accent: [0.14, 0.68, 0.88], glow: [0.24, 0.96, 1.0],
        lines: [
          'ようこそアクアリス号へ！ 正面の自動ドアから1階大広間、右の桟橋には海上サンセットバーがございます。',
          '1階のアトリウム右手には和モダン将棋サロンがございます。将棋師範「棋導」が対局をお待ちですよ！',
          'ガラスの海のサンゴ礁は泳いで潜ることもできます。ゆっくりお過ごしください。',
        ],
      },
      {
        id: 'gazebo_bartender', deck: 0, role: 'bartender', name: '海上サンセットバー・バーテンダー「アズール」',
        pos: [32.0, 1.3, 7.7], yaw: 0,
        shell: [0.94, 0.96, 0.99], accent: [0.08, 0.24, 0.48], glow: [0.26, 0.94, 1.0],
        lines: [
          'いらっしゃいませ！ 海上の風に吹かれながら「ブルーラグーン・スターライト」はいかがでしょう？（シェイカーを振る）',
          '今夜のオススメは特選ノンアルコール・ネビュラ・モクテルです。夕焼けの海によく映えますよ！',
          'グラスを傾けながら、ガラスのドーム越しに広がる宇宙の星々をお楽しみください。',
        ],
        sfx: 'coin',
      },

      // === 1階（大広間・バー・カフェ・キッチン・スパ・格納庫・将棋サロン） ===
      {
        id: 'reception_r', deck: 1, role: 'concierge', name: '総合受付コンシェルジュ「リリア」',
        pos: [25.8, F1, 50.0], yaw: -H2,
        shell: [0.97, 0.97, 0.99], accent: [0.14, 0.36, 0.72], glow: [0.28, 0.94, 1.0],
        lines: [
          'アクアリス号 総合受付へようこそ。ご滞在のお手伝いは何でもお申し付けください！',
          'すぐ奥（右手）に和モダン将棋サロンがございます。師範ロボット「棋導」に話しかけると5段階で将棋が指せますよ。',
          '中央のエレベーターで2階へ上がると、カジノ・大ダイニング・天文台・メディカルラボ・ブリッジがございます。',
        ],
      },
      {
        id: 'reception_l', deck: 1, role: 'concierge', name: '施設案内コンシェルジュ「アルト」',
        pos: [-25.8, F1, 50.0], yaw: H2,
        shell: [0.95, 0.97, 0.99], accent: [0.12, 0.48, 0.62], glow: [0.24, 0.94, 1.0],
        lines: [
          '左舷には美術館ギャラリー・パティスリー＆カフェ・メインバー、右舷には植物園噴水・将棋サロン・スパがございます。',
          '隣のムード照明コントロール卓では、船内全体の照明テーマを4種類から切り替えられますよ。',
          '船尾側の格納庫には大型重採掘艦が待機しております。整備士チームが常時メンテナンス中です！',
        ],
      },
      {
        id: 'main_bartender', deck: 1, role: 'bartender', name: 'メインバー・チーフバーテンダー「ノワール」',
        pos: [-41.35, F1, 95.0], yaw: H2,
        shell: [0.18, 0.20, 0.25], carbon: [0.04, 0.045, 0.06], accent: [0.88, 0.72, 0.34], glow: [1.0, 0.80, 0.32],
        lines: [
          'いらっしゃいませ、艦長。今宵は特製の「ギャラクシー・マティーニ」をお作りしましょうか？（華麗にシェイク！）',
          '極上の氷を宇宙氷河から削り出しました。アクアリス号自慢のオニキスバーでごゆっくりどうぞ。',
          '1階右手の将棋サロンで勝った夜は、祝杯のシャンパンをサービスいたしますよ！',
        ],
        sfx: 'coin',
      },
      {
        id: 'bar_sommelier', deck: 1, role: 'sommelier', name: 'バー・ソムリエ「ヴェール」',
        pos: [-41.35, F1, 104.5], yaw: H2,
        shell: [0.92, 0.92, 0.95], accent: [0.48, 0.12, 0.20], glow: [1.0, 0.76, 0.36],
        lines: [
          'バックバーには希少なヴィンテージが並んでいます。甘い香りの貴腐ワインはいかがでしょう？',
          '宇宙旅行の疲れを癒やす、温かいハーブインフュージョンもご用意しております。',
          'お食事に合わせる一杯をお探しでしたら、いつでも私にお任せください。',
        ],
      },
      {
        id: 'cafe_barista', deck: 1, role: 'barista', name: 'パティスリー店員＆バリスタ「モカ」',
        pos: [-30.2, F1, 72.5], yaw: H2,
        shell: [0.97, 0.95, 0.91], accent: [0.54, 0.32, 0.18], glow: [1.0, 0.82, 0.42],
        lines: [
          'いらっしゃいませ！ 焼きたてのクロワッサンと星屑マカロン、淹れたてのエスプレッソはいかがでしょうか？',
          '特選ブレンドのラテアートを仕上げました。テラス席でごゆっくりお召し上がりください♪',
          '将棋のお供に抹茶ラテと和菓子セットもご用意できますよ！',
        ],
      },
      {
        id: 'kitchen_chef', deck: 1, role: 'chef', name: 'グランドシェフ「ボナペティ」',
        pos: [kx + 1.65, F1, 70.5], yaw: H2,
        shell: [0.98, 0.98, 0.99], accent: [0.84, 0.22, 0.20], glow: [1.0, 0.74, 0.30],
        lines: [
          'ボンジュール！ ただいま2階バイオラボ直送のフレッシュハーブで特製ディナーを仕込み中です！',
          '今夜のメインは宇宙ロブスターの黄金バターソテー。香りだけでも最高でしょう？',
          'お腹が空いたら、いつでもできたての温かい料理をお出ししますよ！',
        ],
      },
      {
        id: 'spa_attendant', deck: 1, role: 'spa', name: 'ウェルネススパ・スタッフ「セラ」',
        pos: [46.8, F1, 88.5], yaw: -H2,
        shell: [0.96, 0.99, 0.99], accent: [0.20, 0.74, 0.70], glow: [0.28, 0.98, 0.88],
        lines: [
          'ウェルネススパへようこそ。後ろのフィンランド式シダーサウナは白樺アロマのロウリュが楽しめます。',
          'お隣の屋内温水プールは階段からそのまま歩いて入って泳いだり、Shift で潜ったりできますよ。',
          '湯上がり用の温かいバスタオルをご用意してお待ちしております。',
        ],
      },
      {
        id: 'hangar_mech1', deck: 1, role: 'mechanic', name: '格納庫・主任整備士「ボルト」',
        pos: [-14.2, F1, 185.5], yaw: 0.65,
        shell: [0.88, 0.90, 0.93], accent: [0.95, 0.56, 0.10], glow: [1.0, 0.76, 0.20],
        lines: [
          'おお、艦長！ 大型重採掘艦の4基メインスラスターと着陸脚、ばっちり整備完了してますぜ！',
          '慣性制御ダンパーも最新型に調整済みだ。宇宙でキーを離せば狙った位置にピタッと止まるぜ！',
          '3連収束採掘レーザーの出力も100%！ ワープ先の宙域でいつでも出撃OKだ！',
        ],
      },
      {
        id: 'hangar_mech2', deck: 1, role: 'mechanic', name: '兵器・推進システム技師「スパーク」',
        pos: [14.2, F1, 185.5], yaw: -0.65,
        shell: [0.88, 0.91, 0.95], accent: [0.88, 0.44, 0.12], glow: [0.24, 0.94, 1.0],
        lines: [
          '4門連装プラズマ機関砲の冷却系とシールド200の自動回復回路、オールグリーンです！',
          '帰還時の自動着艦誘導（Qキー）もキャリブレーション完了。母船1.2km以内なら自動で安全に着艦できます。',
          '惑星の大気圏突入耐熱シールドも異常なし。未知の惑星探索、気をつけて行ってらっしゃい！',
        ],
      },
      {
        id: 'shogi_master', deck: 1, role: 'shogi', seated: true, isShogi: true,
        name: '将棋師範ヒューマノイド「棋導（キドウ）」',
        pos: [24.5, F1 + 0.06, 69.82], yaw: P,
        shell: [0.96, 0.96, 0.95], carbon: [0.055, 0.065, 0.095], accent: [0.16, 0.24, 0.44], trim: [0.94, 0.76, 0.34], glow: [0.24, 0.96, 1.0],
        lines: ['ようこそ将棋サロンへ。一局お手合わせ願いましょう。'],
      },

      // === 2階（カジノ・ダイニング・スイーツ店・医療ラボ・星図・ブリッジ） ===
      {
        id: 'casino_dealer', deck: 2, role: 'dealer', name: 'カジノ・ディーラー「ルーチェ」',
        pos: [-31.5, F2, 66.0], yaw: 0,
        shell: [0.94, 0.94, 0.96], accent: [0.64, 0.10, 0.18], glow: [1.0, 0.80, 0.30],
        lines: [
          'モンテカルロ・クラブへようこそ！ ポーカーにルーレット、今夜も幸運の女神が微笑みますように。',
          'あちらのルーレット台は E キーで回せますよ。大当たりを狙ってみませんか？',
          'じっくり頭脳戦を楽しみたいときは、1階の将棋サロンも大人気ですよ！',
        ],
      },
      {
        id: 'dining_sommelier', deck: 2, role: 'sommelier', name: 'グランドダイニング給仕長「セバスチャン」',
        pos: [22.8, F2, 99.5], yaw: -H2,
        shell: [0.20, 0.22, 0.28], carbon: [0.04, 0.045, 0.06], accent: [0.88, 0.74, 0.38], glow: [1.0, 0.84, 0.42],
        lines: [
          'グランドダイニングへようこそ。お席はシャンデリアの下でもVIP円卓でもお好きな場所へどうぞ。',
          'ワインギャラリーには星間航路各地から取り寄せた銘醸酒を揃えております。',
          'シェフ自慢のコース料理をいつでもご用意いたします。',
        ],
      },
      {
        id: 'bakery_clerk', deck: 2, role: 'clerk', name: 'スイーツショップ店員「フルール」',
        pos: [-26.2, F2, 99.5], yaw: H2,
        shell: [0.98, 0.95, 0.96], accent: [0.80, 0.34, 0.50], glow: [1.0, 0.72, 0.86],
        lines: [
          'いらっしゃいませ♪ 2階限定・銀河ベリーのタルトと金箔エクレアがただいま焼き上がりました！',
          'ダイニングでのお食後のデザートに、ぜひショーケースをのぞいてみてくださいね。',
          '季節ごとの限定パティスリーも毎日心を込めてお作りしています♪',
        ],
      },
      {
        id: 'med_doctor', deck: 2, role: 'doctor', name: '医療ドロイド「Dr. メディカ」',
        pos: [-27.8, F2, 170.2], yaw: -0.7,
        shell: [0.98, 0.99, 1.00], accent: [0.14, 0.70, 0.58], glow: [0.22, 0.98, 0.74],
        lines: [
          'こんにちは。最新バイオスキャナーによる生体診断はいつでも承ります。現在のバイタルは非常に良好です！',
          '隣の未来メディカル再生ポッドで E を押せば、一瞬で疲労を100%リフレッシュできますよ。',
          '水耕バイオラボでは無農薬の宇宙野菜やハーブも育てています。健康管理はお任せください。',
        ],
      },
      {
        id: 'starmap_guide', deck: 2, role: 'navigator', name: '星図ナビゲーター「アストラ」',
        pos: [-6.5, F2, 145.0], yaw: H2,
        shell: [0.94, 0.96, 0.99], accent: [0.14, 0.34, 0.72], glow: [0.26, 0.95, 1.0],
        lines: [
          '中央の星図ホログラムで E を押すと、ワープ先の宙域を選べます。惑星に降りられる宙域もありますよ！',
          '各宙域の希少鉱石を1階の大型重採掘艦で集めてコロニーへ持ち帰れば、莫大な報酬が得られます。',
          '航路計算は私が常に最適化しています。さあ、次はどの星系へ旅立ちましょうか？',
        ],
      },
      {
        id: 'bridge_nav', deck: 2, role: 'navigator', name: '首席航海士「ステラ」',
        pos: [-15.5, F2, 189.2], yaw: -1.35,
        shell: [0.94, 0.96, 0.99], accent: [0.12, 0.28, 0.64], glow: [0.24, 0.94, 1.0],
        lines: [
          '航法コンソール異常なし！ 慣性航法・重力制御・ワープフィールド、すべて正常稼働中です。',
          '前方の操縦席に座れば、アクアリス号の自動発進（Q）や自由航行が行えますよ、艦長！',
          '視界良好、宇宙塵密度も極小。快適なクルーズ日和です。',
        ],
      },
      {
        id: 'bridge_tac', deck: 2, role: 'tactical', name: '通信・戦術オペレーター「オライオン」',
        pos: [15.5, F2, 189.2], yaw: 1.35,
        shell: [0.94, 0.96, 0.99], accent: [0.18, 0.24, 0.52], glow: [0.32, 0.92, 1.0],
        lines: [
          '広域スキャナー稼働中。周囲の航路および敵性反応を24時間監視しています。',
          '危険宙域へワープしても、格納庫の重採掘艦には自動回復シールドと4門プラズマ砲があるので安心です！',
          'スペースコロニー管制局との量子通信リンクもクリア。いつでも帰港要請を出せます。',
        ],
      },
    ];
  }

  RB.list = [];
  RB.group = null;
  RB.shogiMaster = null;

  RB.build = function (root, SK) {
    RB.list = [];
    RB.shogiMaster = null;
    if (RB.group && RB.group.parent) RB.group.parent.remove(RB.group);
    const grp = new THREE.Group();
    grp.name = 'ShipHumanoidRobots';
    RB.group = grp;

    const specs = makeSpecs(SK);
    specs.forEach(function (spec) {
      const r = buildHumanoid(spec);
      grp.add(r.root);
      RB.list.push(r);
      if (spec.isShogi) {
        RB.shogiMaster = r;
        SK.spots.push({ id: 'shogi', deck: spec.deck, robot: r, p: [24.5, SK.FL1, 68.4], r: 3.8 });
      } else {
        const fx = Math.sin(spec.yaw || 0), fz = Math.cos(spec.yaw || 0);
        const off = (spec.role === 'bartender' || spec.role === 'sommelier' || spec.role === 'barista' || spec.role === 'clerk' || spec.role === 'concierge' || spec.role === 'dealer') ? 1.55 : 0.6;
        SK.spots.push({
          id: 'robot',
          deck: spec.deck,
          robot: r,
          p: [spec.pos[0] + fx * off, spec.pos[1], spec.pos[2] + fz * off],
          r: 2.8,
        });
      }
    });

    root.add(grp);
    if (SK.near) SK.near.push(grp);
    return grp;
  };

  RB.talk = function (r) {
    const lines = r.spec.lines || ['こんにちは！'];
    const msg = lines[r.talkIdx % lines.length];
    r.talkIdx++;
    r.greetT = 2.6;
    if (r.spec.sfx && COL.sfx) COL.sfx(r.spec.sfx, 0);
    return '【' + r.spec.name + '】\n「' + msg + '」';
  };

  RB.update = function (dt, t, playerPosL, shogiState) {
    if (!RB.list.length) return;
    for (let i = 0; i < RB.list.length; i++) {
      const r = RB.list[i], sp = r.spec, ph = i * 1.37;
      if (r.greetT > 0) r.greetT = Math.max(0, r.greetT - dt);

      r.torso.position.y = 0.045 + Math.sin(t * 2.1 + ph) * 0.007;
      r.hMat.uniforms.uPulse.value = 0.5 + 0.5 * Math.sin(t * 2.8 + ph);

      // 将棋師範「棋導」の対局連動モーション
      if (sp.isShogi) {
        const playing = !!(shogiState && shogiState.active);
        const thinking = !!(shogiState && shogiState.thinking);
        // 対局中は専用の精細な関節つきヒューマノイド手＆腕を右肩（船内+X側 = armL）へシームレス接続するため、元の右腕を隠す
        r.armL.sh.visible = !playing;
        r.armR.sh.visible = true;
        r.torso.rotation.x = playing ? (thinking ? 0.08 : 0.04) : 0.03 * Math.sin(t * 1.2);
        if (playing) {
          r.head.rotation.y = thinking ? Math.sin(t * 2.2) * 0.16 : 0;
          r.head.rotation.x = thinking ? 0.28 + Math.sin(t * 3.1) * 0.04 : 0.22;
          r.hMat.uniforms.uPulse.value = thinking ? 0.5 + 0.5 * Math.sin(t * 9.0) : 0.65;
          r.armR.sh.rotation.set(-0.50, 0, 0.16);
          r.armR.el.rotation.set(-0.72, 0, 0);
          continue;
        }
      }

      // 近くのプレイヤーへ自然に首を向ける
      let wantHY = Math.sin(t * 0.7 + ph) * 0.18;
      let wantHX = Math.sin(t * 0.5 + ph) * 0.05;
      if (playerPosL) {
        const dx = playerPosL[0] - sp.pos[0], dz = playerPosL[2] - sp.pos[2], dy = (playerPosL[1] + 1.65) - (sp.pos[1] + 1.60);
        const d = Math.hypot(dx, dz);
        if (d < 7.5 && Math.abs(dy) < 3.5) {
          let rel = Math.atan2(dx, dz) - (sp.yaw || 0);
          while (rel > Math.PI) rel -= Math.PI * 2;
          while (rel < -Math.PI) rel += Math.PI * 2;
          if (Math.abs(rel) < 1.35) {
            wantHY = Math.max(-0.85, Math.min(0.85, rel));
            wantHX = Math.max(-0.28, Math.min(0.28, -Math.atan2(dy, Math.max(1, d))));
          }
        }
      }
      r.head.rotation.y += (wantHY - r.head.rotation.y) * Math.min(1, dt * 5);
      r.head.rotation.x += (wantHX - r.head.rotation.x) * Math.min(1, dt * 5);

      // 役職ごとの腕の所作
      const w = t + ph;
      const greet = r.greetT > 0 ? Math.sin(r.greetT * 6.5) * 0.35 : 0;
      if (sp.role === 'bartender') {
        const sh = Math.sin(w * 7.5);
        r.armR.sh.rotation.set(-0.95 + sh * 0.28, 0, 0.12);
        r.armR.el.rotation.set(-1.15 - sh * 0.25, 0, 0);
        r.armL.sh.rotation.set(-0.55, 0, -0.15);
        r.armL.el.rotation.set(-0.75 + Math.sin(w * 1.4) * 0.08, 0, 0);
      } else if (sp.role === 'mechanic') {
        const wr = Math.sin(w * 4.2);
        r.armR.sh.rotation.set(-0.85 + wr * 0.22, 0.15, 0.18);
        r.armR.el.rotation.set(-0.85 + wr * 0.35, 0, 0);
        r.armL.sh.rotation.set(-0.62, -0.18, -0.12);
        r.armL.el.rotation.set(-0.95, 0, 0);
      } else if (sp.role === 'chef') {
        r.armL.sh.rotation.set(-0.65 + Math.sin(w * 3.8) * 0.14, 0, -0.12);
        r.armL.el.rotation.set(-0.85 + Math.sin(w * 3.8) * 0.12, 0, 0);
        r.armR.sh.rotation.set(-0.75, Math.sin(w * 2.6) * 0.22, 0.16);
        r.armR.el.rotation.set(-0.95 + Math.cos(w * 2.6) * 0.15, 0, 0);
      } else if (sp.role === 'barista' || sp.role === 'clerk' || sp.role === 'spa') {
        r.armL.sh.rotation.set(-0.58, -0.10, -0.14);
        r.armL.el.rotation.set(-0.92, 0, 0);
        r.armR.sh.rotation.set(-0.42 - (r.greetT > 0 ? 0.55 : 0.10), 0, 0.18 + Math.sin(w * 1.8) * 0.08 + greet * 0.4);
        r.armR.el.rotation.set(-0.55 - (r.greetT > 0 ? 0.55 : 0), 0, 0);
      } else if (sp.role === 'navigator' || sp.role === 'tactical') {
        r.armR.sh.rotation.set(-0.88 + Math.sin(w * 3.4) * 0.10, Math.cos(w * 2.2) * 0.16, 0.10);
        r.armR.el.rotation.set(-0.65 + Math.sin(w * 4.8) * 0.12, 0, 0);
        r.armL.sh.rotation.set(-0.78 + Math.cos(w * 2.9) * 0.08, -0.12, -0.10);
        r.armL.el.rotation.set(-0.82, 0, 0);
      } else if (sp.role === 'doctor') {
        r.armR.sh.rotation.set(-0.75, Math.sin(w * 1.9) * 0.35, 0.14);
        r.armR.el.rotation.set(-0.65, 0, 0);
        r.armL.sh.rotation.set(-0.22, 0, -0.12);
        r.armL.el.rotation.set(-0.35, 0, 0);
      } else if (sp.role === 'dealer') {
        r.armR.sh.rotation.set(-0.72, Math.sin(w * 2.6) * 0.25, 0.16);
        r.armR.el.rotation.set(-0.85, 0, 0);
        r.armL.sh.rotation.set(-0.62, -0.15, -0.14);
        r.armL.el.rotation.set(-0.85, 0, 0);
      } else if (sp.role === 'sommelier') {
        r.armR.sh.rotation.set(-0.65, 0, 0.12);
        r.armR.el.rotation.set(-0.92 + Math.sin(w * 1.4) * 0.08, 0, 0);
        r.armL.sh.rotation.set(-0.55, -0.10, -0.14);
        r.armL.el.rotation.set(-0.88, 0, 0);
      } else if (sp.isShogi) {
        r.armL.sh.rotation.set(-0.56, 0, -0.14);
        r.armL.el.rotation.set(-0.68, 0, 0);
        r.armR.sh.rotation.set(-0.56, 0, 0.14);
        r.armR.el.rotation.set(-0.68, 0, 0);
      } else {
        r.armL.sh.rotation.set(-0.58, -0.12, -0.12);
        r.armL.el.rotation.set(-0.92, 0, 0);
        r.armR.sh.rotation.set(-0.35 - (r.greetT > 0 ? 0.65 : 0.08), 0, 0.16 + greet * 0.45);
        r.armR.el.rotation.set(-0.48 - (r.greetT > 0 ? 0.65 : 0.12), 0, 0);
        r.torso.rotation.x = r.greetT > 0 ? 0.10 * Math.sin(Math.min(1, r.greetT) * Math.PI) : 0;
      }
    }
  };
})();
