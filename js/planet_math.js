// 惑星の地形の計算（描画に依存しない。ブラウザ・Web Worker・Node で同じ物を使う）
//  - 惑星の座標（PL）: 惑星の中心が原点。地形の高さ h は基準の半径 R からの高さ [m]（海面は sea）
//  - 立方体の6面を球にふくらませた格子（面ごとに四分木）で、地形の塊（チャンク）を作る
//  - PLANET_MATH は外の変数を使わない（Web Worker へは関数の文字列ごと渡して、同じ計算をさせる）
(function (g) {
  'use strict';
  function PLANET_MATH() {
    'use strict';
    // ================= 3D シンプレックスノイズ（-1〜1） =================
    const F3 = 1 / 3, G3 = 1 / 6;
    const GRAD = new Float64Array([1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1]);
    function makePerm(seed) {
      const p = new Uint8Array(256);
      for (let i = 0; i < 256; i++) p[i] = i;
      let s = (seed >>> 0) || 1;
      const rnd = function () {
        s = (s + 0x6D2B79F5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), t = p[i]; p[i] = p[j]; p[j] = t; }
      const perm = new Uint8Array(512), pm12 = new Uint8Array(512);
      for (let i = 0; i < 512; i++) { perm[i] = p[i & 255]; pm12[i] = (perm[i] % 12) * 3; }
      return { perm: perm, pm12: pm12 };
    }
    function noise3(T, xin, yin, zin) {
      const perm = T.perm, pm12 = T.pm12;
      const s = (xin + yin + zin) * F3;
      const i = Math.floor(xin + s), j = Math.floor(yin + s), k = Math.floor(zin + s);
      const t = (i + j + k) * G3;
      const x0 = xin - (i - t), y0 = yin - (j - t), z0 = zin - (k - t);
      let i1, j1, k1, i2, j2, k2;
      if (x0 >= y0) {
        if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
        else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; }
        else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; }
      } else {
        if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; }
        else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; }
        else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
      }
      const x1 = x0 - i1 + G3, y1 = y0 - j1 + G3, z1 = z0 - k1 + G3;
      const x2 = x0 - i2 + 2 * G3, y2 = y0 - j2 + 2 * G3, z2 = z0 - k2 + 2 * G3;
      const x3 = x0 - 1 + 3 * G3, y3 = y0 - 1 + 3 * G3, z3 = z0 - 1 + 3 * G3;
      const ii = i & 255, jj = j & 255, kk = k & 255;
      let n = 0, tt, gi;
      tt = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
      if (tt > 0) { gi = pm12[ii + perm[jj + perm[kk]]]; tt *= tt; n += tt * tt * (GRAD[gi] * x0 + GRAD[gi + 1] * y0 + GRAD[gi + 2] * z0); }
      tt = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
      if (tt > 0) { gi = pm12[ii + i1 + perm[jj + j1 + perm[kk + k1]]]; tt *= tt; n += tt * tt * (GRAD[gi] * x1 + GRAD[gi + 1] * y1 + GRAD[gi + 2] * z1); }
      tt = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
      if (tt > 0) { gi = pm12[ii + i2 + perm[jj + j2 + perm[kk + k2]]]; tt *= tt; n += tt * tt * (GRAD[gi] * x2 + GRAD[gi + 1] * y2 + GRAD[gi + 2] * z2); }
      tt = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
      if (tt > 0) { gi = pm12[ii + 1 + perm[jj + 1 + perm[kk + 1]]]; tt *= tt; n += tt * tt * (GRAD[gi] * x3 + GRAD[gi + 1] * y3 + GRAD[gi + 2] * z3); }
      return 32 * n;
    }
    const hash3 = function (T, x, y, z) { const p = T.perm; return p[(x & 255) + p[(y & 255) + p[z & 255]]] / 255; };
    const sat = function (x) { return x < 0 ? 0 : x > 1 ? 1 : x; };
    const smooth = function (a, b, x) { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
    const NORM = [1, 1, 1.5, 1.75, 1.875, 1.9375, 1.96875, 1.984375, 1.9921875];

    // ================= 惑星ごとの地形（高さの関数）を用意する =================
    //  P: { seed, R, type, sea }。戻り値の h(x, y, z, lmin): 単位ベクトルの向きの地形の高さ [m]
    //  lmin: これより短い波長の細かいでこぼこは足さない（遠くの粗い塊用。境目では弱めて足すので、細かさが変わってもほとんど飛ばない）
    function prepare(P) {
      const T1 = makePerm(P.seed), T2 = makePerm(((P.seed * 2654435761) ^ 0x5bd1e995) >>> 0), R = P.R;
      function fbm(T, x, y, z, L, oct, lmin, off) {
        let s = 0, a = 1, f = R / L, wl = L;
        for (let o = 0; o < oct; o++) {
          if (wl < lmin) break;
          const w = wl < lmin * 2 ? (wl - lmin) / lmin : 1;
          s += a * w * noise3(T, x * f + off, y * f - off * 0.7, z * f + off * 1.3);
          a *= 0.5; f *= 2; wl *= 0.5; off += 19.17;
        }
        return s / NORM[oct];
      }
      // 尾根の連なる山（0〜1）
      function ridged(T, x, y, z, L, oct, lmin, off) {
        let s = 0, a = 1, f = R / L, wl = L, wgt = 1;
        for (let o = 0; o < oct; o++) {
          if (wl < lmin) break;
          const w = wl < lmin * 2 ? (wl - lmin) / lmin : 1;
          let n = 1 - Math.abs(noise3(T, x * f + off, y * f + off * 0.3, z * f - off));
          n *= n; n *= wgt;
          wgt = n * 1.8 > 1 ? 1 : n * 1.8;
          s += n * a * w;
          a *= 0.5; f *= 2; wl *= 0.5; off += 23.71;
        }
        return s / NORM[oct];
      }
      // クレーター（すり鉢と縁の盛り上がり。-1〜0.35）
      function crater(T, x, y, z, L, lmin) {
        if (L < lmin * 2) return 0;
        const f = R / L;
        x *= f; y *= f; z *= f;
        const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
        const bx = x - ix < 0.5 ? ix - 1 : ix, by = y - iy < 0.5 ? iy - 1 : iy, bz = z - iz < 0.5 ? iz - 1 : iz;
        let bowl = 0, rim = 0;
        for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) {
          const cx = bx + a, cy = by + b, cz = bz + c, hs = hash3(T, cx, cy, cz);
          if (hs > 0.5) continue;
          const px = cx + 0.2 + 0.6 * hash3(T, cx + 101, cy, cz), py = cy + 0.2 + 0.6 * hash3(T, cx, cy + 37, cz), pz = cz + 0.2 + 0.6 * hash3(T, cx, cy, cz + 71);
          const rad = 0.1 + 0.2 * hs * 2;
          const d = Math.sqrt((x - px) * (x - px) + (y - py) * (y - py) + (z - pz) * (z - pz)) / rad;
          if (d > 1.5) continue;
          if (d < 1 && d * d - 1 < bowl) bowl = d * d - 1;
          const e = (d - 1) / 0.22, rv = 0.35 * Math.exp(-e * e);
          if (rv > rim) rim = rv;
        }
        return bowl + rim;
      }
      const terrace = function (v, st) { const q = v / st, fl = Math.floor(q); return (fl + smooth(0.55, 0.92, q - fl)) * st; };
      const micro = function (x, y, z, lmin) { return lmin < 52 ? fbm(T2, x, y, z, 26, 2, lmin, 5.5) * 0.7 : 0; };
      // 海辺をなだらかに（砂浜）
      const shore = function (h) { return h > 0 ? h * h / (h + 10) : h; };
      // 砂丘の筋の向き
      const DX = 0.48, DY = 0.62, DZ = 0.62;
      let H;
      const t = P.type;
      if (t === 'lush' || t === 'frozen') {
        const big = t === 'frozen' ? 1.25 : 1;
        H = function (x, y, z, lmin) {
          const c = fbm(T1, x, y, z, 52000, 5, lmin, 0);
          let h = c * (t === 'frozen' ? 700 : 950) + (t === 'frozen' ? 90 : 140);
          const msk = sat((fbm(T2, x, y, z, 40000, 2, lmin, 3.3) + 0.15) * 2.2);
          if (msk > 0) h += ridged(T1, x, y, z, 9500, 5, lmin, 7.7) * 1250 * big * msk * smooth(-0.1, 0.3, c);
          h += fbm(T2, x, y, z, 2600, 4, lmin, 11.1) * 90 * big;
          h += fbm(T1, x, y, z, 300, 4, lmin, 13.3) * 8;
          h += micro(x, y, z, lmin);
          return shore(h);
        };
      } else if (t === 'desert') {
        H = function (x, y, z, lmin) {
          let h = fbm(T1, x, y, z, 42000, 4, lmin, 0) * 380 + 60;
          const ms = fbm(T2, x, y, z, 7500, 4, lmin, 2.2), mm = smooth(0.12, 0.3, ms);
          if (mm > 0) h += terrace(mm * 300 + Math.max(0, ms - 0.3) * 600, 60);
          if (lmin < 160 && mm < 0.95) {
            const w = fbm(T1, x, y, z, 2400, 2, lmin, 9.9);
            const al = (x * DX + y * DY + z * DZ) * R / 320 + w * 3.5;
            const s = 1 - Math.abs(Math.sin(al * Math.PI));
            const fade = lmin < 80 ? 1 : (160 - lmin) / 80;
            h += s * s * 22 * (1 - mm) * sat(0.6 + w) * fade;
          }
          h += fbm(T2, x, y, z, 260, 4, lmin, 4.4) * 5 + micro(x, y, z, lmin);
          return h;
        };
      } else if (t === 'exotic') {
        H = function (x, y, z, lmin) {
          const c = fbm(T1, x, y, z, 44000, 4, lmin, 0);
          let h = c * 650 + 90;
          h += ridged(T2, x, y, z, 5200, 5, lmin, 1.7) * 820 * smooth(-0.25, 0.35, c);
          h += Math.abs(fbm(T1, x, y, z, 1600, 3, lmin, 8.1)) * 110;
          h += fbm(T2, x, y, z, 220, 4, lmin, 6.6) * 7 + micro(x, y, z, lmin);
          return shore(h);
        };
      } else if (t === 'volcanic') {
        H = function (x, y, z, lmin) {
          const c = fbm(T1, x, y, z, 40000, 4, lmin, 0);
          let h = c * 720 + 250;
          const msk = sat((fbm(T2, x, y, z, 30000, 2, lmin, 3.9) + 0.25) * 2.0);
          if (msk > 0) h += ridged(T2, x, y, z, 4800, 5, lmin, 5.1) * 1000 * msk * smooth(-0.2, 0.25, c);
          h += fbm(T1, x, y, z, 2000, 4, lmin, 12.4) * 70;
          h += fbm(T2, x, y, z, 240, 4, lmin, 2.6) * 9 + micro(x, y, z, lmin);
          return h;
        };
      } else {
        // 不毛の衛星: クレーターだらけ
        H = function (x, y, z, lmin) {
          let h = fbm(T1, x, y, z, 26000, 3, lmin, 0) * 260;
          h += crater(T1, x, y, z, 9000, lmin) * 300 + crater(T2, x, y, z, 2600, lmin) * 95 + crater(T1, x, y, z, 760, lmin) * 24;
          h += fbm(T2, x, y, z, 1800, 3, lmin, 4.2) * 55 + fbm(T1, x, y, z, 180, 3, lmin, 7.3) * 4 + micro(x, y, z, lmin);
          return h;
        };
      }
      // しめり気（植物の色と量に使う。0〜1）
      const moist = function (x, y, z) { return sat(0.5 + 0.8 * fbm(T2, x, y, z, 16000, 2, 0, 31.7)); };
      return { params: P, h: H, moist: moist, T1: T1, T2: T2 };
    }

    // ================= 立方体の6面 =================
    //  面ごとに ax（外向き）, u, v（u × v = ax）。格子 (u, v) は -1〜1。tan で歪みをならしてから球にする
    const FACES = [
      { ax: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1] },
      { ax: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
      { ax: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0] },
      { ax: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
      { ax: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
      { ax: [0, 0, -1], u: [0, 1, 0], v: [1, 0, 0] },
    ];
    const QP = Math.PI / 4;
    // 面 f の格子 (u, v) → 単位ベクトル（out に入れる）
    function faceDir(f, u, v, out) {
      const F = FACES[f], tu = Math.tan(u * QP), tv = Math.tan(v * QP);
      const x = F.ax[0] + tu * F.u[0] + tv * F.v[0], y = F.ax[1] + tu * F.u[1] + tv * F.v[1], z = F.ax[2] + tu * F.u[2] + tv * F.v[2];
      const l = Math.sqrt(x * x + y * y + z * z);
      out[0] = x / l; out[1] = y / l; out[2] = z / l;
      return out;
    }
    // 単位ベクトル → { f, u, v }
    function dirFace(x, y, z) {
      const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
      let f;
      if (ax >= ay && ax >= az) f = x > 0 ? 0 : 1;
      else if (ay >= az) f = y > 0 ? 2 : 3;
      else f = z > 0 ? 4 : 5;
      const F = FACES[f], d = x * F.ax[0] + y * F.ax[1] + z * F.ax[2];
      const cu = (x * F.u[0] + y * F.u[1] + z * F.u[2]) / d, cv = (x * F.v[0] + y * F.v[1] + z * F.v[2]) / d;
      return { f: f, u: Math.atan(cu) / QP, v: Math.atan(cv) / QP };
    }

    // ================= 地形の塊（チャンク）を作る =================
    //  面 face・段 level・番号 (i, j) の区画を N×N の格子で。返す値（Float32Array は Worker から移せる）:
    //   center: 塊の中心（惑星の座標）, radius: 包む球の半径, hmin/hmax: 高さの範囲
    //   pos: 中心からの位置, nor: 法線, aux: [海面からの高さ, しめり気], pl: 惑星の座標での位置
    //   water: 海面より低い所があれば、海面の格子 { pos, aux: [深さ, 0], pl }
    //  頂点の並び: 格子 (N+1)² のあと、縁のすそ（ひび割れ隠し）4 × (N+1)
    function buildChunk(PP, face, level, i, j, N) {
      const P = PP.params, R = P.R, n = 1 << level, du = 2 / n, u0 = -1 + i * du, v0 = -1 + j * du, st = du / N;
      const W = N + 3, arc = R * Math.PI / 2 / n, lmin = arc / N * 1.6;
      const Hs = new Float64Array(W * W), D = new Float64Array(W * W * 3), tmp = [0, 0, 0];
      for (let b = 0; b < W; b++) for (let a = 0; a < W; a++) {
        const k = b * W + a;
        faceDir(face, u0 + (a - 1) * st, v0 + (b - 1) * st, tmp);
        D[k * 3] = tmp[0]; D[k * 3 + 1] = tmp[1]; D[k * 3 + 2] = tmp[2];
        Hs[k] = PP.h(tmp[0], tmp[1], tmp[2], lmin);
      }
      const NV = (N + 1) * (N + 1), NS = 4 * (N + 1), VT = NV + NS;
      let hmin = 1e9, hmax = -1e9;
      for (let b = 1; b <= N + 1; b++) for (let a = 1; a <= N + 1; a++) { const h = Hs[b * W + a]; if (h < hmin) hmin = h; if (h > hmax) hmax = h; }
      const c = faceDir(face, u0 + du / 2, v0 + du / 2, [0, 0, 0]), hc = (hmin + hmax) / 2;
      const center = [c[0] * (R + hc), c[1] * (R + hc), c[2] * (R + hc)];
      const pos = new Float32Array(VT * 3), nor = new Float32Array(VT * 3), aux = new Float32Array(VT * 2), pl = new Float32Array(VT * 3);
      const sea = P.sea === null || P.sea === undefined ? -1e9 : P.sea;
      let rad = 0, wet = false;
      const PX = function (k, out) { const r = R + Hs[k]; out[0] = D[k * 3] * r; out[1] = D[k * 3 + 1] * r; out[2] = D[k * 3 + 2] * r; return out; };
      const pa = [0, 0, 0], pb = [0, 0, 0], pc = [0, 0, 0], pd = [0, 0, 0], pp = [0, 0, 0];
      for (let b = 0; b <= N; b++) for (let a = 0; a <= N; a++) {
        const k = (b + 1) * W + (a + 1), o = b * (N + 1) + a;
        PX(k, pp); PX(k + 1, pa); PX(k - 1, pb); PX(k + W, pc); PX(k - W, pd);
        const ux = pa[0] - pb[0], uy = pa[1] - pb[1], uz = pa[2] - pb[2], vx = pc[0] - pd[0], vy = pc[1] - pd[1], vz = pc[2] - pd[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        if (nx * D[k * 3] + ny * D[k * 3 + 1] + nz * D[k * 3 + 2] < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const lx = pp[0] - center[0], ly = pp[1] - center[1], lz = pp[2] - center[2];
        pos[o * 3] = lx; pos[o * 3 + 1] = ly; pos[o * 3 + 2] = lz;
        pl[o * 3] = pp[0]; pl[o * 3 + 1] = pp[1]; pl[o * 3 + 2] = pp[2];
        nor[o * 3] = nx; nor[o * 3 + 1] = ny; nor[o * 3 + 2] = nz;
        aux[o * 2] = Hs[k] - (sea > -1e8 ? sea : 0);
        aux[o * 2 + 1] = PP.moist(D[k * 3], D[k * 3 + 1], D[k * 3 + 2]);
        const rr = Math.sqrt(lx * lx + ly * ly + lz * lz); if (rr > rad) rad = rr;
        if (Hs[k] < sea + 0.5) wet = true;
      }
      // 縁のすそ: 下（0行目）・上（N行目）・左（0列目）・右（N列目）の順
      const skirt = arc * 0.03 + 4;
      const edge = function (e, q) { return e === 0 ? q : e === 1 ? N * (N + 1) + q : e === 2 ? q * (N + 1) : q * (N + 1) + N; };
      for (let e = 0; e < 4; e++) for (let q = 0; q <= N; q++) {
        const src = edge(e, q), o = NV + e * (N + 1) + q;
        const px = pl[src * 3], py = pl[src * 3 + 1], pz = pl[src * 3 + 2], l = Math.sqrt(px * px + py * py + pz * pz);
        const sx = px - px / l * skirt, sy = py - py / l * skirt, sz = pz - pz / l * skirt;
        pos[o * 3] = sx - center[0]; pos[o * 3 + 1] = sy - center[1]; pos[o * 3 + 2] = sz - center[2];
        pl[o * 3] = sx; pl[o * 3 + 1] = sy; pl[o * 3 + 2] = sz;
        nor[o * 3] = nor[src * 3]; nor[o * 3 + 1] = nor[src * 3 + 1]; nor[o * 3 + 2] = nor[src * 3 + 2];
        aux[o * 2] = aux[src * 2]; aux[o * 2 + 1] = aux[src * 2 + 1];
      }
      rad += skirt;
      let water = null;
      if (wet && sea > -1e8) {
        const wp = new Float32Array(VT * 3), wa = new Float32Array(VT * 2), wl = new Float32Array(VT * 3), rs = R + sea;
        for (let o = 0; o < VT; o++) {
          let src = o;
          if (o >= NV) { const e = Math.floor((o - NV) / (N + 1)), q = (o - NV) % (N + 1); src = edge(e, q); }
          const b = Math.floor(src / (N + 1)), a = src % (N + 1), k = (b + 1) * W + (a + 1);
          const x = D[k * 3] * rs, y = D[k * 3 + 1] * rs, z = D[k * 3 + 2] * rs;
          wp[o * 3] = x - center[0]; wp[o * 3 + 1] = y - center[1]; wp[o * 3 + 2] = z - center[2];
          wl[o * 3] = x; wl[o * 3 + 1] = y; wl[o * 3 + 2] = z;
          wa[o * 2] = sea - Hs[k]; wa[o * 2 + 1] = 0;
          if (o >= NV) { wp[o * 3] -= D[k * 3] * 0.5; wp[o * 3 + 1] -= D[k * 3 + 1] * 0.5; wp[o * 3 + 2] -= D[k * 3 + 2] * 0.5; }
        }
        water = { pos: wp, aux: wa, pl: wl };
      }
      return { center: center, radius: rad, hmin: hmin, hmax: hmax, pos: pos, nor: nor, aux: aux, pl: pl, water: water };
    }
    // 格子の三角形の並び（どのチャンクでも同じ）。外から見て表になる向き
    function chunkIndex(N) {
      const NV = (N + 1) * (N + 1), idx = [];
      const id = function (a, b) { return b * (N + 1) + a; };
      for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) {
        const p = id(a, b), q = id(a + 1, b), r = id(a + 1, b + 1), s = id(a, b + 1);
        idx.push(p, q, r, p, r, s);
      }
      // すそ: 下と右は並びを逆にすると外向きが表になる
      for (let e = 0; e < 4; e++) {
        const flip = e === 0 || e === 3;
        for (let q = 0; q < N; q++) {
          const A = e === 0 ? id(q, 0) : e === 1 ? id(q, N) : e === 2 ? id(0, q) : id(N, q);
          const B = e === 0 ? id(q + 1, 0) : e === 1 ? id(q + 1, N) : e === 2 ? id(0, q + 1) : id(N, q + 1);
          const SA = NV + e * (N + 1) + q, SB = SA + 1;
          if (flip) idx.push(A, SB, B, A, SA, SB); else idx.push(A, B, SB, A, SB, SA);
        }
      }
      return idx;
    }
    return { prepare: prepare, buildChunk: buildChunk, chunkIndex: chunkIndex, FACES: FACES, faceDir: faceDir, dirFace: dirFace,
             noise3: noise3, makePerm: makePerm, smooth: smooth };
  }
  g.PLANET_MATH = PLANET_MATH;
  const COL = g.COL = g.COL || {};
  COL.PM = PLANET_MATH();
})(typeof window !== 'undefined' ? window : globalThis);
