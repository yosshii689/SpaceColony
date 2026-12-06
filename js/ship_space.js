// ワープ先の宙域: 背景の景色（惑星・星雲・中性子星・難破船の墓場・ブラックホール）、隕石、宇宙人の船、弾と爆発、ワープの光
//  宙域にいる間は、コロニーの景色の代わりにこの場面（regionScene）を描く。座標はワールド座標（母船は原点に止まる）
(function () {
  'use strict';
  const COL = window.COL, V = COL.V, ECON = COL.ECON, TAU = Math.PI * 2;
  const SK = COL.SHIPK;
  const SS = COL.SHIPS = {};
  const clamp = function (x, a, b) { return Math.min(b, Math.max(a, x)); };

  // 宙域ごとの光: 恒星の向き・色、まわりの明るさ（0 はコロニーのそば。太陽は宇宙港の口の先 -z）
  const LIGHT = [
    { sun: [0, 0, -1], sunC: [1.0, 0.98, 0.94], amb: [0.14, 0.15, 0.18] },
    { sun: [0.8, 0.35, 0.5], sunC: [1.0, 0.96, 0.90], amb: [0.12, 0.12, 0.15] },
    { sun: [-0.5, 0.6, -0.6], sunC: [0.95, 0.82, 0.92], amb: [0.22, 0.14, 0.24] },
    { sun: [0.3, 0.2, -1.0], sunC: [0.85, 0.95, 1.25], amb: [0.07, 0.09, 0.15] },
    { sun: [-0.7, 0.25, -0.4], sunC: [1.0, 0.55, 0.40], amb: [0.11, 0.07, 0.06] },
    { sun: [0.0, 0.05, -1.0], sunC: [1.0, 0.70, 0.40], amb: [0.07, 0.06, 0.08] },
  ];
  LIGHT.forEach(function (L) { L.sun = V.norm(L.sun); });
  SS.LIGHT = LIGHT;

  const NOISE3 = `
    float h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float n3(vec3 p) {
      vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
                 mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
    }
    float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * n3(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }`;
  const WARP = `
    uniform float warpK;
    uniform vec3 warpDir;
    vec3 warpStreak(vec3 d) {
      vec3 F = warpDir;
      vec3 a1 = normalize(cross(F, abs(F.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
      vec3 a2 = cross(F, a1);
      float cf = clamp(dot(d, F), -1.0, 1.0), th = acos(cf);
      float az = atan(dot(d, a2), dot(d, a1));
      float ln = (az / 6.2831853 + 0.5) * 140.0, id = floor(ln), lf = fract(ln);
      float h = fract(sin(id * 12.9898) * 43758.5453), h2 = fract(h * 91.7);
      float wid = exp(-pow((lf - 0.5) * 6.0, 2.0));
      float seg = fract(th * 2.0 - time * (1.5 + 2.5 * h) * (0.6 + warpK) + h2 * 30.0);
      float along = smoothstep(0.0, 0.08, seg) * (1.0 - smoothstep(0.08, 0.55, seg));
      float on = step(0.55, fract(h * 13.7));
      float k = wid * along * on * smoothstep(0.05, 0.5, th) * (1.0 - smoothstep(2.4, 3.0, th));
      return (mix(vec3(0.45, 0.65, 1.0), vec3(1.0), along) * k * 1.6 + vec3(0.5, 0.7, 1.0) * pow(max(cf, 0.0), 30.0) * 1.5) * warpK;
    }`;
  const SKY_VS = `
    varying vec3 vDir;
    void main() {
      vDir = position;
      gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0);
      gl_Position.z = gl_Position.w * 0.99999;
    }`;
  const SKY_FS = `
    uniform float region, time;
    varying vec3 vDir;
    ` + NOISE3 + WARP + `
    vec3 stars(vec3 d, float dens) {
      vec3 p = d * 240.0, ip = floor(p), fp = fract(p) - 0.5;
      float h = h31(ip);
      float st = step(1.0 - dens, h) * (1.0 - smoothstep(0.06, 0.28, length(fp)));
      return st * mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.9, 0.75), fract(h * 37.0)) * (0.5 + fract(h * 91.0) * 0.9);
    }
    vec3 glow(vec3 d, vec3 sd, vec3 c) {
      float s = max(dot(d, sd), 0.0);
      return c * (smoothstep(0.99985, 0.99993, s) * 25.0 + pow(s, 800.0) * 2.0 + pow(s, 60.0) * 0.3 + pow(s, 8.0) * 0.06);
    }
    void main() {
      vec3 d = normalize(vDir);
      vec3 c = vec3(0.003, 0.004, 0.010);
      int R = int(region + 0.5);
      if (R == 1) {
        c += stars(d, 0.012) + vec3(0.01, 0.015, 0.03) * fbm(d * 3.0);
        vec3 S = normalize(vec3(0.8, 0.35, 0.5));
        c += glow(d, S, vec3(1.0, 0.95, 0.85));
        vec3 C = normalize(vec3(-0.4, -0.15, -1.0)), A = normalize(vec3(0.25, 1.0, 0.1));
        float Rp = 0.40;
        float b = dot(d, C), disc = b * b - (1.0 - Rp * Rp);
        float tP = disc > 0.0 ? b - sqrt(disc) : 1e9;
        float den = dot(d, A), tR = abs(den) > 1e-4 ? dot(C, A) / den : -1.0;
        vec3 Q = d * tR - C;
        float rr = length(Q) / Rp;
        vec4 ring = vec4(0.0);
        if (tR > 0.0 && rr > 1.3 && rr < 2.5) {
          float band = n3(vec3(rr * 30.0, 0.0, 0.0)) * 0.6 + n3(vec3(rr * 90.0, 3.0, 0.0)) * 0.4;
          float gap = smoothstep(1.85, 1.9, rr) * (1.0 - smoothstep(1.93, 1.98, rr));
          float dens = smoothstep(1.3, 1.4, rr) * (1.0 - smoothstep(2.35, 2.5, rr)) * (0.35 + 0.65 * band) * (1.0 - 0.8 * gap);
          float along = dot(Q, S);
          float sh = (along < 0.0 && length(Q - S * along) < Rp) ? 0.15 : 1.0;
          ring = vec4(vec3(0.85, 0.80, 0.70) * (0.25 + 0.9 * sh), dens * 0.85);
        }
        if (tP < 1e8) {
          vec3 n = (d * tP - C) / Rp;
          float lat = dot(n, A);
          float bands = sin(lat * 22.0 + fbm(n * 4.0) * 3.0) * 0.5 + 0.5;
          vec3 pc = mix(vec3(0.85, 0.70, 0.50), vec3(0.62, 0.42, 0.28), bands);
          pc = mix(pc, vec3(0.95, 0.90, 0.80), smoothstep(0.6, 0.9, fbm(n * 9.0)) * 0.4);
          float lit = clamp(dot(n, S) * 1.2 + 0.04, 0.0, 1.0);
          vec3 pcol = pc * lit + vec3(0.25, 0.35, 0.6) * pow(1.0 - max(dot(n, -d), 0.0), 3.0) * 0.4 * lit;
          c = (tR > 0.0 && tR < tP) ? mix(pcol, ring.rgb, ring.a) : pcol;
        } else if (ring.a > 0.0) c = mix(c, ring.rgb, ring.a);
      } else if (R == 2) {
        float f1 = fbm(d * 2.2), f2 = fbm(d * 4.5 + 7.0), f3 = fbm(d * 1.2 + 3.0);
        vec3 neb = mix(vec3(0.9, 0.25, 0.6), vec3(0.2, 0.7, 0.9), smoothstep(0.35, 0.65, f2));
        neb = mix(neb, vec3(0.55, 0.3, 0.95), smoothstep(0.4, 0.7, f3) * 0.6);
        float den = smoothstep(0.35, 0.8, f1);
        c += neb * den * 0.55 + neb * pow(den, 3.0) * 0.6;
        c += stars(d, 0.02) * (1.0 - den * 0.6);
        c += glow(d, normalize(vec3(-0.5, 0.6, -0.6)), vec3(1.0, 0.85, 0.95));
        c += glow(d, normalize(vec3(0.6, -0.2, -0.7)), vec3(0.6, 0.8, 1.0)) * 0.5;
      } else if (R == 3) {
        c += stars(d, 0.014);
        vec3 S = normalize(vec3(0.3, 0.2, -1.0));
        float f = fbm(d * 3.0 + 2.0);
        c += vec3(0.45, 0.25, 0.8) * (1.0 - smoothstep(0.0, 0.08, abs(dot(d, S) - 0.93))) * f * 0.35;
        c += glow(d, S, vec3(0.75, 0.85, 1.3)) * 1.3;
        vec3 K = normalize(vec3(0.2, 1.0, 0.3)), U = normalize(cross(K, vec3(0.0, 0.0, 1.0))), W = cross(K, U);
        float w = time * 2.5;
        vec3 B = normalize(K * cos(0.5) + (U * cos(w) + W * sin(w)) * sin(0.5));
        float ang = acos(clamp(dot(d, S), -1.0, 1.0));
        for (int i = 0; i < 2; i++) {
          vec3 Bi = i == 0 ? B : -B;
          vec3 Np = normalize(cross(S, Bi)), tdir = normalize(Bi - S * dot(Bi, S));
          float side = max(dot(d, tdir), 0.0), wdt = dot(d, Np) / (0.01 + ang * 0.06);
          c += vec3(0.6, 0.75, 1.0) * exp(-wdt * wdt) * smoothstep(0.0, 0.05, side) * exp(-ang * 1.5) * 0.9;
        }
      } else if (R == 4) {
        float f1 = fbm(d * 2.0 + 11.0), f2 = fbm(d * 5.0);
        c += vec3(0.35, 0.10, 0.06) * smoothstep(0.35, 0.8, f1) * 0.5 + vec3(0.25, 0.15, 0.08) * smoothstep(0.5, 0.8, f2) * 0.2;
        c += stars(d, 0.008);
        c += glow(d, normalize(vec3(-0.7, 0.25, -0.4)), vec3(1.0, 0.45, 0.30)) * 1.2;
      } else if (R == 5) {
        vec3 Bd = normalize(vec3(0.0, 0.05, -1.0));
        float rs = 0.10, a = acos(clamp(dot(d, Bd), -1.0, 1.0));
        vec3 ax = cross(Bd, d);
        float axl = length(ax);
        vec3 dl = d;
        if (axl > 1e-5) {
          ax /= axl;
          float defl = rs * rs * 1.6 / max(a, rs);
          dl = normalize(d * cos(defl) + cross(ax, d) * sin(defl));
        }
        c += stars(dl, 0.014) + vec3(0.02, 0.015, 0.03) * fbm(dl * 3.0);
        vec3 Nd = normalize(vec3(0.15, 1.0, 0.25));
        float Rb = sin(rs);
        float den = dot(d, Nd), tD = abs(den) > 1e-4 ? dot(Bd, Nd) / den : -1.0;
        vec3 Q = d * tD - Bd;
        float rr = length(Q) / Rb;
        vec3 disk = vec3(0.0);
        float da = 0.0;
        if (tD > 0.0 && rr > 1.6 && rr < 7.0) {
          vec3 e1 = normalize(cross(Nd, vec3(0.0, 0.0, 1.0))), e2 = cross(Nd, e1);
          float ang = atan(dot(Q, e2), dot(Q, e1));
          float sw = n3(vec3(rr * 3.0, ang * 3.0 - time * 1.5 / rr, 0.0)) * 0.6 + n3(vec3(rr * 9.0, ang * 7.0 - time * 3.0 / rr, 5.0)) * 0.4;
          float heat = 1.0 - smoothstep(1.6, 7.0, rr);
          disk = mix(vec3(0.9, 0.25, 0.05), vec3(1.0, 0.95, 0.8), heat) * (0.4 + 1.2 * sw) * (0.5 + 1.5 * heat);
          disk *= 1.0 + 0.8 * dot(normalize(Q), normalize(cross(Nd, Bd)));
          da = smoothstep(1.6, 2.0, rr) * (1.0 - smoothstep(5.5, 7.0, rr));
        }
        c += vec3(1.0, 0.6, 0.25) * exp(-pow((a - rs * 1.55) / (rs * 0.35), 2.0)) * 0.9;
        c += vec3(1.0, 0.85, 0.6) * exp(-pow((a - rs * 1.05) / (rs * 0.04), 2.0)) * 1.5;
        bool front = tD > 0.0 && tD < 1.0;
        if (a < rs) c = vec3(0.0);
        if (da > 0.0 && (front || a >= rs)) c = mix(c, disk, da);
      }
      c += warpStreak(d);
      gl_FragColor = vec4(c, 1.0);
    }`;
  // コロニーのそばでワープするとき用: 星の流れだけを重ねる
  const FX_FS = `
    uniform float time;
    varying vec3 vDir;
    ` + WARP + `
    void main() { gl_FragColor = vec4(warpStreak(normalize(vDir)), 1.0); }`;

  // 隕石（space.js と同じ考え方。光は宙域の恒星から）
  const ROCK_VS = `
    varying vec3 vN, vObj;
    void main() {
      vObj = position;
      vN = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);     // 母船から遠く（惑星のそば）でも震えないように
    }`;
  const ROCK_FS = `
    uniform vec3 oreCol, rockCol, sunW, sunC, ambC;
    uniform float rare, vein, time;
    varying vec3 vN, vObj;
    ` + NOISE3 + `
    void main() {
      vec3 N = normalize(vN);
      float n = n3(vObj * 2.3) * 0.6 + n3(vObj * 6.0) * 0.4;
      vec3 rock = rockCol * (0.55 + 0.9 * n);
      float v = smoothstep(0.52, 0.62, n3(vObj * 3.7 + 11.0)) * vein;
      vec3 col = mix(rock, oreCol, v * 0.9);
      float ndl = max(dot(N, sunW), 0.0);
      vec3 lit = col * (ambC * 1.6 + sunC * ndl) + oreCol * v * 0.25;
      lit += oreCol * rare * (v * (0.9 + 0.6 * sin(time * 4.0)) + 0.22);
      gl_FragColor = vec4(lit, 1.0);
    }`;
  // 採掘艇・宇宙人の船・難破船（ワールド座標で光を当てる）
  const OBJ_VS = `
    attribute float sty;
    varying vec3 vW, vN, vC;
    varying float vS;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vW = wp.xyz; vN = normalize(mat3(modelMatrix) * normal); vS = sty;
      vC = vec3(1.0);
      #ifdef USE_COLOR
        vC = color;
      #endif
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);     // 宙域の原点から遠くても震えないように
    }`;
  const OBJ_FS = `
    uniform vec3 sunW, sunC, ambC;
    uniform float time;
    varying vec3 vW, vN, vC;
    varying float vS;
    void main() {
      vec3 N = normalize(vN), Vd = normalize(cameraPosition - vW);
      int s = int(vS + 0.5);
      vec3 c;
      if (s == 2) c = vC * 1.6;
      else {
        float ndl = max(dot(N, sunW), 0.0);
        vec3 H = normalize(sunW + Vd);
        c = vC * (ambC * 1.5 * (0.7 + 0.3 * N.y) + sunC * ndl) + sunC * pow(max(dot(N, H), 0.0), 60.0) * (s == 6 ? 0.2 : 0.5);
        c += ambC * pow(1.0 - max(dot(N, Vd), 0.0), 4.0) * 0.6;
      }
      gl_FragColor = vec4(c, 1.0);
    }`;
  // 大型重採掘艦の専用 PBR 宇宙・惑星シェーダー（cslot 0:外装白 1:チタン装甲 2:黒機構 3:工業オレンジ 4:金 5:クロム 6:サファイアガラス 7:シアン発光 8:アンバー発光 9:航行灯）
  const CRAFT_VS = `
    attribute float cslot;
    attribute float ao;
    varying vec3 vL, vN, vC, vVd;
    varying float vSlot, vAo;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vec3 mvNeg = -mv.xyz;
      // viewMatrix^T * (-mv.xyz) で惑星上（数十万m先）でも誤差ゼロの視線ベクトルを得る
      vVd = vec3(dot(viewMatrix[0].xyz, mvNeg), dot(viewMatrix[1].xyz, mvNeg), dot(viewMatrix[2].xyz, mvNeg));
      vL = position;
      vN = normalize(mat3(modelMatrix) * normal);
      vSlot = cslot; vAo = ao;
      vC = vec3(1.0);
      #ifdef USE_COLOR
        vC = color;
      #endif
      gl_Position = projectionMatrix * mv;
    }`;
  const CRAFT_FS = `
    uniform vec3 sunW, sunC, ambC;
    uniform float time, craftThrust, craftMining;
    varying vec3 vL, vN, vC, vVd;
    varying float vSlot, vAo;
    float panelGrid(vec2 p, float per, float w) {
      vec2 g = abs(fract(p / per - 0.5) - 0.5) * per;
      vec2 fw = fwidth(p) + 1e-4;
      vec2 a = (1.0 - smoothstep(vec2(w) - fw, vec2(w) + fw, g)) * clamp(w * 2.0 / fw, 0.0, 1.0);
      return max(a.x, a.y);
    }
    vec3 craftEnv(vec3 R) {
      float up = R.y * 0.5 + 0.5, sd = max(dot(R, sunW), 0.0);
      vec3 sky = mix(ambC * 0.55 + vec3(0.03, 0.04, 0.07), ambC * 1.85 + vec3(0.10, 0.16, 0.28), up);
      sky += vec3(0.08, 0.14, 0.24) * exp(-abs(R.y) * 5.0);
      return sky + sunC * (pow(sd, 8.0) * 0.22 + pow(sd, 64.0) * 1.1 + pow(sd, 600.0) * 5.0);
    }
    void main() {
      vec3 N = normalize(vN), Vd = normalize(vVd);
      int s = int(vSlot + 0.5);
      // 発光系（推進炉・パルスリング・採掘コイル・航行灯）
      if (s == 7) {
        float pulse = 0.88 + 0.12 * sin(time * 7.0 + vL.z * 0.6);
        float boost = 1.0 + craftThrust * 0.72;
        vec3 c = mix(vC, vec3(0.82, 0.97, 1.0), clamp(craftThrust * 0.28, 0.0, 0.75)) * (1.75 * pulse * boost);
        gl_FragColor = vec4(c, 1.0); return;
      }
      if (s == 8) {
        float m = 0.88 + 0.12 * sin(time * (6.0 + craftMining * 22.0) + vL.z * 1.2);
        vec3 c = mix(vC, vec3(1.0, 0.94, 0.68), craftMining * 0.55) * (1.7 + craftMining * 1.8) * m;
        gl_FragColor = vec4(c, 1.0); return;
      }
      if (s == 9) {
        float strobe = 0.65 + 0.55 * pow(max(0.0, sin(time * 4.2)), 6.0);
        gl_FragColor = vec4(vC * (1.65 * strobe), 1.0); return;
      }
      vec3 base = vC;
      float metal = 0.0, gloss = 0.55, shin = 140.0, ks = 0.05;
      // 遠方でチラつかない微細な航空宇宙パネルライン
      vec3 na = abs(N);
      vec2 pq = na.y > 0.55 ? vL.xz : (na.x > na.z ? vL.zy : vL.xy);
      float seam = panelGrid(pq, 2.6, 0.018) * clamp(1.0 - length(fwidth(vL)) * 1.4, 0.0, 1.0);
      if (s == 0) {
        base *= 1.0 - 0.11 * seam;
        metal = 0.14; gloss = 0.68; shin = 190.0; ks = 0.06;
      } else if (s == 1) {
        base *= 1.0 - 0.14 * seam;
        metal = 0.68; gloss = 0.58; shin = 100.0; ks = 0.25;
      } else if (s == 2) {
        metal = 0.55; gloss = 0.35; shin = 65.0; ks = 0.18;
      } else if (s == 3) {
        base *= 1.0 - 0.10 * seam;
        metal = 0.28; gloss = 0.65; shin = 160.0; ks = 0.08;
      } else if (s == 4) {
        metal = 0.96; gloss = 0.92; shin = 180.0; ks = 0.92;
      } else if (s == 5) {
        metal = 1.0; gloss = 1.0; shin = 320.0; ks = 0.98;
      } else if (s == 6) {
        // サファイア装甲キャノピー: 強い鏡面フレネル反射＋微かな内部ホロ計器光
        metal = 0.18; gloss = 1.0; shin = 360.0; ks = 0.12;
      }
      float ao = mix(0.26, 1.0, vAo);
      float ndl = max(dot(N, sunW), 0.0);
      float fill = max(dot(N, normalize(-sunW + vec3(0.0, 0.55, 0.25))), 0.0);
      float nv = max(dot(N, Vd), 0.0);
      vec3 H = normalize(sunW + Vd);
      vec3 amb = (ambC * 1.85 + vec3(0.07, 0.09, 0.13)) * (0.65 + 0.35 * N.y) + ambC * 0.45 * fill;
      vec3 diff = base * (amb * ao + sunC * ndl * (0.35 + 0.65 * ao)) * (1.0 - metal * 0.82);
      vec3 F0 = mix(vec3(ks), base, metal);
      vec3 F = F0 + (1.0 - F0) * pow(1.0 - nv, 5.0);
      vec3 spec = sunC * pow(max(dot(N, H), 0.0), shin) * (shin + 8.0) / 38.0 * ndl * F * (0.4 + 0.6 * ao);
      vec3 env = craftEnv(reflect(-Vd, N)) * gloss * F * (0.35 + 0.65 * ao);
      vec3 c = diff + spec + env;
      // 宇宙空間でシルエットが引き立つ微かなリム光
      c += (ambC * 0.9 + vec3(0.12, 0.22, 0.34)) * pow(1.0 - nv, 3.2) * (0.28 + 0.25 * ao);
      if (s == 6) {
        c += vec3(0.06, 0.32, 0.46) * (0.35 + 0.65 * pow(1.0 - nv, 2.2));
        c += vec3(0.10, 0.48, 0.62) * smoothstep(9.0, 11.4, vL.z) * 0.35;
      }
      gl_FragColor = vec4(c, 1.0);
    }`;
  // 4基エンジンのボリューム風プラズマ推進炎シェーダー
  const PLUME_VS = `
    varying vec2 vUv;
    varying vec3 vN, vV;
    void main() {
      vUv = uv;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal);
      vV = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }`;
  const PLUME_FS = `
    uniform float time, craftThrust;
    varying vec2 vUv;
    varying vec3 vN, vV;
    void main() {
      // vUv.y: 1.0 = ノズル出口 → 0.0 = 炎の先端
      float tip = smoothstep(0.0, 0.88, vUv.y);
      float root = smoothstep(1.0, 0.86, vUv.y);
      float rim = pow(abs(dot(normalize(vN), normalize(vV))), 0.65);
      float wave = 0.78 + 0.22 * sin(vUv.y * 26.0 - time * 42.0) * sin(vUv.x * 18.85 + time * 19.0);
      float core = pow(vUv.y, 2.4) * pow(rim, 1.4);
      vec3 col = mix(vec3(0.12, 0.58, 1.0), vec3(0.82, 0.97, 1.0), clamp(core * 1.4 + craftThrust * 0.2, 0.0, 1.0));
      float inten = tip * root * rim * wave * (0.45 + 0.65 * craftThrust);
      gl_FragColor = vec4(col * inten * 1.45, 1.0);
    }`;
  // 3連収束採掘プラズマレーザーのアニメーションシェーダー
  const BEAM_VS = `
    varying vec2 vUv;
    varying vec3 vN, vV;
    void main() {
      vUv = uv;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vN = normalize(normalMatrix * normal);
      vV = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }`;
  const BEAM_FS = `
    uniform float time;
    varying vec2 vUv;
    varying vec3 vN, vV;
    void main() {
      float core = pow(abs(dot(normalize(vN), normalize(vV))), 0.85);
      float flow = 0.72 + 0.28 * sin(vUv.y * 38.0 - time * 32.0);
      float ends = smoothstep(0.0, 0.04, vUv.y) * smoothstep(1.0, 0.95, vUv.y);
      vec3 col = mix(vec3(1.0, 0.42, 0.06), vec3(1.0, 0.96, 0.72), pow(core, 1.8));
      gl_FragColor = vec4(col * (0.65 + 1.15 * core) * flow * ends, 1.0);
    }`;

  const UL = { sunW: { value: new THREE.Vector3(0, 0, -1) }, sunC: { value: new THREE.Color(1, 1, 1) }, ambC: { value: new THREE.Color(0.1, 0.1, 0.1) } };
  const UT = { time: { value: 0 }, warpK: { value: 0 }, warpDir: { value: new THREE.Vector3(0, 0, -1) }, region: { value: 1 },
               craftThrust: { value: 0.4 }, craftMining: { value: 0.0 } };
  function sm(vs, fs, extra, opts) {
    const u = {};
    for (const k in UL) u[k] = UL[k];
    for (const k in UT) u[k] = UT[k];
    for (const k in (extra || {})) u[k] = extra[k];
    return new THREE.ShaderMaterial(Object.assign({ uniforms: u, vertexShader: vs, fragmentShader: fs, fog: false }, opts || {}));
  }
  SS.objMat = null;

  // ================= 準備 =================
  let scene = null, fieldGrp = null, enemyGrp = null, rockGeos = [], wreckGeo = null, deadMat = null, boltPool = [], boomPool = [];
  SS.rocks = []; SS.enemies = []; SS.rare = null; SS.region = 0;
  function rockGeo(s) {
    const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const d = 1 + 0.22 * Math.sin(x * 2.1 + s) * Math.sin(y * 1.7 + 2 * s) + 0.15 * Math.sin(z * 3.3 + 3 * s) * Math.sin(x * 2.9 + s)
                  + 0.09 * Math.sin(y * 5.1 + z * 4.3 + s) + 0.06 * Math.sin(x * 7.7 + y * 6.1 + 2 * s);
      p.setXYZ(i, x * d, y * d, z * d);
    }
    g.computeVertexNormals();
    return g;
  }
  // 難破船のかけら（箱を寄せ集めた形。大きさ 約1）
  function wreckPieceGeo() {
    const mb = new SK.MB(), r = COL.rng(99);
    SK.unitGeos();
    for (let k = 0; k < 7; k++) mb.box((r() - 0.5) * 1.0, (r() - 0.5) * 0.7, (r() - 0.5) * 1.2, 0.3 + r() * 0.7, 0.2 + r() * 0.4, 0.4 + r() * 0.9, [1, 1, 1], 0, r() * 3);
    const g = mb.build();
    g.deleteAttribute('color'); g.deleteAttribute('sty');
    return g;
  }
  // 宇宙人の船（船の座標: z が前。直径 約16m）
  function alienGeo() {
    const mb = new SK.MB();
    SK.unitGeos();
    const G = SK.G, M = SK.mat, P = [0.30, 0.14, 0.42], D = [0.10, 0.08, 0.14];
    mb.geo(G.sph, M(0, 0, 0, 0, 0, 0, 16, 3.0, 16), P, 3);
    mb.geo(G.sph, M(0, 1.4, 1.5, 0, 0, 0, 5.5, 3.2, 6.5), [0.25, 1.0, 0.55], 2);
    mb.geo(G.torus, M(0, 0, 0, Math.PI / 2, 0, 0, 16.4, 16.4, 12), [1.0, 0.25, 0.75], 2);
    for (let sd = -1; sd <= 1; sd += 2) {
      mb.geo(G.box, M(sd * 3.2, -0.4, 8, 0, 0, 0, 1.0, 1.0, 7), D, 6);
      mb.geo(G.sph, M(sd * 3.2, -0.4, 11.6, 0, 0, 0, 1.3, 1.3, 1.3), [1.0, 0.2, 0.5], 2);
      mb.geo(G.box, M(sd * 7.5, 0, -4, 0, sd * 0.5, 0, 1.2, 0.6, 6), D, 6);
    }
    mb.geo(G.cyl, M(0, 0, -7.8, Math.PI / 2, 0, 0, 4, 1.2, 4), [1.0, 0.35, 0.8], 2);
    return mb.build();
  }
  SS.init = function () {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0, 0, 0);
    SS.scene = scene;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 20), sm(SKY_VS, SKY_FS, null, { side: THREE.BackSide, depthWrite: false }));
    sky.frustumCulled = false; sky.renderOrder = 9;
    scene.add(sky);
    SS.sky = sky; SS.UL = UL;
    // ワープの光（どちらの場面にも置ける。コロニーのそばでは COL.spaceSky の上に重ねる）
    SS.warpFX = new THREE.Mesh(new THREE.SphereGeometry(990, 32, 20), sm(SKY_VS, FX_FS, null, { side: THREE.BackSide, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }));
    SS.warpFX.frustumCulled = false; SS.warpFX.renderOrder = 10; SS.warpFX.visible = false;
    fieldGrp = new THREE.Group(); enemyGrp = new THREE.Group();
    scene.add(fieldGrp); scene.add(enemyGrp);
    // 惑星へ降りて遠く離れたら、母船のまわりの隕石・宇宙人の船は描かない（js/planet.js）
    SS.setFieldVisible = function (on) { fieldGrp.visible = on; enemyGrp.visible = on; };
    for (let k = 0; k < 5; k++) rockGeos.push(rockGeo(1.3 + k * 2.17));
    wreckGeo = wreckPieceGeo();
    deadMat = sm(ROCK_VS, ROCK_FS, { oreCol: { value: new THREE.Color(0.3, 0.3, 0.3) }, rockCol: { value: new THREE.Color(0.3, 0.3, 0.3) }, rare: { value: 0 }, vein: { value: 0 } });
    SS.objMat = sm(OBJ_VS, OBJ_FS, null, { vertexColors: true });
    SS.craftMat = sm(CRAFT_VS, CRAFT_FS, null, { vertexColors: true, extensions: { derivatives: true } });
    SS.alienGeo = alienGeo();
    // 大型重採掘艦（Blender 生成メッシュ＋専用 PBR シェーダー＋4基エンジンのプラズマ推進炎）
    SS.craft = new THREE.Mesh(SK.buildCraftGeo({ mode: 'space' }), SS.craftMat);
    SS.craft.matrixAutoUpdate = false; SS.craft.visible = false; SS.craft.frustumCulled = false;
    scene.add(SS.craft);
    // 4基の推進炎コーン（ノズルから -z 向きに伸びる。速度・ブースト・パルスに応じて伸縮）
    const plumeGeo = new THREE.CylinderGeometry(1.0, 0.06, 1.0, 16, 1, true);
    plumeGeo.rotateX(Math.PI / 2); plumeGeo.translate(0, 0, -0.5);
    const plumeMat = sm(PLUME_VS, PLUME_FS, null, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const A = SK.CRAFT_ANCHORS;
    SS.plumes = [
      { pos: A.engInL,  r: 1.18, len: 10.5 },
      { pos: A.engInR,  r: 1.18, len: 10.5 },
      { pos: A.engOutL, r: 0.86, len: 8.2 },
      { pos: A.engOutR, r: 0.86, len: 8.2 },
    ].map(function (cfg) {
      const m = new THREE.Mesh(plumeGeo, plumeMat);
      m.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
      m.renderOrder = 12; m.frustumCulled = false;
      SS.craft.add(m);
      return { mesh: m, r: cfg.r, len: cfg.len };
    });
    SS.setCraftFx = function (thrust, mining, flying) {
      UT.craftThrust.value = thrust;
      UT.craftMining.value = mining;
      const on = flying && thrust > 0.04;
      const scLen = 0.25 + thrust * 0.95;
      const scRad = 0.82 + Math.min(0.45, thrust * 0.16);
      for (let i = 0; i < SS.plumes.length; i++) {
        const pl = SS.plumes[i];
        pl.mesh.visible = on;
        if (on) pl.mesh.scale.set(pl.r * scRad, pl.r * scRad, pl.len * scLen);
      }
    };
    // 3連収束採掘プラズマレーザーと火花・衝撃リング
    const bg = new THREE.CylinderGeometry(0.45, 0.65, 1, 10, 1, true); bg.translate(0, 0.5, 0);
    const bm = sm(BEAM_VS, BEAM_FS, null, { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    SS.beams = [0, 1, 2].map(function () {
      const m = new THREE.Mesh(bg, bm);
      m.matrixAutoUpdate = false; m.frustumCulled = false; m.visible = false; m.renderOrder = 12;
      scene.add(m);
      return m;
    });
    SS.beam = SS.beams[0];
    const spMat = new THREE.MeshBasicMaterial({ color: 0xffb84d, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    SS.spark = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), spMat); SS.spark.visible = false; SS.spark.renderOrder = 12;
    SS.sparkRing = new THREE.Mesh(new THREE.RingGeometry(0.72, 1.0, 24), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }));
    SS.sparkRing.visible = false; SS.sparkRing.renderOrder = 12;
    scene.add(SS.spark); scene.add(SS.sparkRing);
    SS.setBeams = function (on, fromList, to, t) {
      SS.spark.visible = SS.sparkRing.visible = on;
      for (let k = 0; k < SS.beams.length; k++) {
        const m = SS.beams[k];
        if (!on || !fromList || !fromList[k]) { m.visible = false; continue; }
        m.visible = true;
        const from = fromList[k], d = V.sub(to, from), len = V.len(d), y = V.mul(d, 1 / Math.max(len, 1e-4));
        let x = V.cross(y, [0, 1, 0]); if (V.len(x) < 1e-3) x = [1, 0, 0]; x = V.norm(x);
        const z = V.cross(x, y), baseW = k === 2 ? 0.95 : 0.62, w = baseW + 0.22 * Math.sin(t * 42 + k * 2.1);
        m.matrix.set(x[0] * w, y[0] * len, z[0] * w, from[0], x[1] * w, y[1] * len, z[1] * w, from[1], x[2] * w, y[2] * len, z[2] * w, from[2], 0, 0, 0, 1);
        m.matrixWorldNeedsUpdate = true;
      }
      if (on) {
        SS.spark.position.set(to[0], to[1], to[2]);
        SS.spark.scale.setScalar(3.4 + 1.5 * Math.sin(t * 33));
        SS.sparkRing.position.set(to[0], to[1], to[2]);
        const ph = (t * 2.6) % 1;
        SS.sparkRing.scale.setScalar(2.4 + ph * 8.5);
        SS.sparkRing.material.opacity = (1 - ph) * 0.85;
        if (fromList && fromList[2]) SS.sparkRing.lookAt(fromList[2][0], fromList[2][1], fromList[2][2]);
      }
    };
    // 弾と爆発（大型採掘艦の連装重プラズマ機関砲向けにプレイヤー弾枠を 80 に拡張）
    const boltGeo = new THREE.BoxGeometry(0.75, 0.75, 1); boltGeo.translate(0, 0, -0.5);
    const pm = new THREE.MeshBasicMaterial({ color: 0x78f0ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const em = new THREE.MeshBasicMaterial({ color: 0xff40c0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    for (let k = 0; k < 120; k++) {
      const m = new THREE.Mesh(boltGeo, k < 80 ? pm : em);
      m.matrixAutoUpdate = false; m.visible = false; m.frustumCulled = false; m.renderOrder = 12;
      scene.add(m);
      boltPool.push({ mesh: m, on: false, player: k < 80, p: [0, 0, 0], v: [0, 0, 0], life: 0, dmg: 1 });
    }
    const sg = new THREE.IcosahedronGeometry(1, 2);
    for (let k = 0; k < 8; k++) {
      const m = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ color: 0xffa050, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      m.visible = false; m.renderOrder = 13; m.frustumCulled = false;
      scene.add(m);
      boomPool.push({ mesh: m, t: 9, size: 1, p: [0, 0, 0] });
    }
  };

  // 宙域の光を船の外の物に当てる。sunW: ワールドでの恒星の向き
  SS.setLight = function (k, inDock) {
    const L = LIGHT[k] || LIGHT[0];
    UL.sunW.value.set(L.sun[0], L.sun[1], L.sun[2]);
    UL.sunC.value.setRGB(L.sunC[0], L.sunC[1], L.sunC[2]);
    UL.ambC.value.setRGB(L.amb[0], L.amb[1], L.amb[2]);
    if (inDock) { UL.sunC.value.multiplyScalar(0.25); UL.ambC.value.setRGB(0.45, 0.47, 0.52); }
    return L;
  };

  // ================= 宙域を作る =================
  function clearGroup(g) { while (g.children.length) g.remove(g.children[0]); }
  SS.enter = function (k, seed) {
    SS.region = k;
    UT.region.value = k;
    clearGroup(fieldGrp); clearGroup(enemyGrp);
    SS.rocks = []; SS.enemies = []; SS.rare = null; SS.wrecks = [];
    boltPool.forEach(function (b) { b.on = false; b.mesh.visible = false; });
    boomPool.forEach(function (b) { b.t = 9; b.mesh.visible = false; });
    const R = ECON.REGIONS[k];
    if (COL.PLANET) COL.PLANET.enterRegion(k, scene);         // この宙域の惑星（js/planet.js）
    if (!R || k === 0) return;
    SS.setLight(k);
    const r = COL.rng(seed >>> 0);
    const oreMats = R.ores.map(function (o) {
      return sm(ROCK_VS, ROCK_FS, { oreCol: { value: new THREE.Color(o.col[0], o.col[1], o.col[2]) }, rockCol: { value: new THREE.Color(R.rock[0], R.rock[1], R.rock[2]) },
                                    rare: { value: 0 }, vein: { value: 1 } });
    });
    const rareMat = sm(ROCK_VS, ROCK_FS, { oreCol: { value: new THREE.Color(R.rare.col[0], R.rare.col[1], R.rare.col[2]) }, rockCol: { value: new THREE.Color(R.rock[0], R.rock[1], R.rock[2]) },
                                           rare: { value: 1 }, vein: { value: 1 } });
    const free = function (p, rad) {
      if (V.len(p) < 480 + rad) return false;
      for (let q = 0; q < SS.rocks.length; q++) if (V.len(V.sub(SS.rocks[q].pos, p)) < SS.rocks[q].rad + rad + 40) return false;
      return true;
    };
    const dir = function () { let d; do { d = [r() * 2 - 1, (r() * 2 - 1) * 0.45, r() * 2 - 1]; } while (V.len(d) < 0.2 || V.len(d) > 1); return V.norm(d); };
    const add = function (pos, rad, ore, units, rare) {
      const wreck = k === 4 && !rare && r() < 0.6;
      const mesh = new THREE.Mesh(wreck ? wreckGeo : rockGeos[SS.rocks.length % rockGeos.length], rare ? rareMat : oreMats[ore]);
      mesh.position.set(pos[0], pos[1], pos[2]);
      mesh.scale.set(rad * (0.85 + 0.3 * r()), rad * (0.85 + 0.3 * r()), rad * (0.85 + 0.3 * r()));
      mesh.rotation.set(r() * TAU, r() * TAU, r() * TAU);
      fieldGrp.add(mesh);
      const a = { pos: pos, rad: rad, ore: ore, left: units, rare: !!rare, mesh: mesh, spin: (r() - 0.5) * 0.08 };
      SS.rocks.push(a);
      return a;
    };
    for (let q = 0; q < 16; q++) for (let t = 0; t < 10; t++) {
      const rad = 18 + 40 * r() * r(), pos = V.mul(dir(), 700 + 3100 * r());
      if (!free(pos, rad)) continue;
      add(pos, rad, COL.pickRegionOre(R, r()), clamp(Math.round(rad / 18), 1, 3), false);
      break;
    }
    for (let t = 0; t < 40 && !SS.rare; t++) {
      const pos = V.mul(dir(), 2800 + 600 * r());
      if (free(pos, 14)) SS.rare = add(pos, 14, 0, 1, true);
    }
    // 難破船の墓場: 遠くに巨大な残骸（掘れない。ぶつかる）
    if (k === 4) for (let q = 0; q < 4; q++) {
      const pos = V.mul(dir(), 1800 + 3000 * r()), s = 120 + 160 * r();
      const mb = new SK.MB(), rr = COL.rng(seed + q * 17);
      SK.unitGeos();
      mb.box(0, 0, 0, 1.6, 0.45, 5, [0.35, 0.30, 0.27], 3);
      mb.box(0, 0.35, -0.8, 1.0, 0.4, 2.2, [0.30, 0.26, 0.24], 3);
      for (let w = 0; w < 14; w++) mb.box(0.81 * (rr() < 0.5 ? -1 : 1), (rr() - 0.5) * 0.3, (rr() - 0.5) * 4.6, 0.02, 0.04, 0.12, rr() < 0.3 ? [1.0, 0.5, 0.2] : [0.2, 0.2, 0.22], rr() < 0.3 ? 2 : 6);
      mb.box(0, -0.1, 2.9, 1.2, 0.3, 1.0, [0.25, 0.22, 0.2], 3, 0.4);
      const m = new THREE.Mesh(mb.build(), SS.objMat);
      m.position.set(pos[0], pos[1], pos[2]); m.scale.setScalar(s); m.rotation.set(r() * 0.8, r() * TAU, r() * 0.8);
      fieldGrp.add(m);
      SS.wrecks.push({ pos: pos, rad: s * 2.3, mesh: m });
    }
    // 宇宙人の船: レア隕石を見張る
    const home = SS.rare ? SS.rare.pos : [0, 0, -3000];
    for (let q = 0; q < (R.enemies || 0); q++) {
      const m = new THREE.Mesh(SS.alienGeo, SS.objMat);
      m.matrixAutoUpdate = false; m.frustumCulled = false;
      enemyGrp.add(m);
      const off = V.mul(dir(), 200 + 200 * r());
      SS.enemies.push({ mesh: m, home: home, pos: V.add(home, off), vel: [0, 0, 0], fwd: V.norm(dir()), hp: R.hp, alive: true, cool: 1 + r() * 2,
                        orbit: r() * TAU, orbR: 180 + r() * 120, mode: 'patrol', hitT: 0 });
    }
  };

  // ================= 弾・爆発 =================
  SS.fire = function (from, dir, player, speed, dmg) {
    const pool = boltPool.filter(function (b) { return b.player === player && !b.on; });
    if (!pool.length) return;
    const b = pool[0];
    b.on = true; b.p = from.slice(); b.v = V.mul(dir, speed || (player ? 1600 : 480)); b.life = player ? 2.0 : 3.2; b.dmg = dmg || 1;
    b.mesh.visible = true;
  };
  SS.boom = function (p, size) {
    let b = boomPool[0];
    for (let k = 1; k < boomPool.length; k++) if (boomPool[k].t > b.t) b = boomPool[k];
    b.t = 0; b.size = size || 30; b.p = p.slice();
    b.mesh.visible = true;
    if (COL.sfx) COL.sfx('boom', 0);
  };
  const _m4 = new THREE.Matrix4();
  function placeAlong(mesh, p, dir, len, w) {
    let x = V.cross(dir, [0, 1, 0]); if (V.len(x) < 1e-3) x = [1, 0, 0]; x = V.norm(x);
    const y = V.cross(x, dir);
    // 箱は -z の向きに伸ばしてあるので、z 列を -dir にする
    mesh.matrix.set(x[0] * w, y[0] * w, -dir[0] * len, p[0], x[1] * w, y[1] * w, -dir[1] * len, p[1], x[2] * w, y[2] * w, -dir[2] * len, p[2], 0, 0, 0, 1);
    mesh.matrixWorldNeedsUpdate = true;
  }
  // 線分 a→b と、中心 c・半径 r の球が触れるか
  function segHit(a, b, c, r) {
    const ab = V.sub(b, a), t = clamp(V.dot(V.sub(c, a), ab) / Math.max(1e-6, V.dot(ab, ab)), 0, 1);
    return V.len(V.sub(V.add(a, V.mul(ab, t)), c)) < r;
  }

  // ================= 毎フレーム =================
  //  craft: { pos, vel, fwd } または null（採掘艇が出ていない）。戻り値 { dmg: 受けた傷, kills: 落とした数 }
  SS.update = function (dt, t, craft) {
    UT.time.value = t;
    const res = { dmg: 0, kills: 0 };
    for (let k = 0; k < SS.rocks.length; k++) { const a = SS.rocks[k]; a.mesh.rotation.y += a.spin * dt; a.mesh.rotation.x += a.spin * 0.6 * dt; }
    const R = ECON.REGIONS[SS.region] || {};
    // 宇宙人の船
    SS.enemies.forEach(function (e) {
      if (!e.alive) return;
      e.hitT = Math.max(0, e.hitT - dt);
      const toC = craft ? V.sub(craft.pos, e.pos) : null, dC = toC ? V.len(toC) : 1e9;
      const fromHome = craft ? V.len(V.sub(craft.pos, e.home)) : 1e9;
      if (e.mode === 'patrol' && dC < 1600 && fromHome < 2600) { e.mode = 'attack'; if (COL.toast && !SS.warned) { SS.warned = true; COL.toast('⚠ 宇宙人の船が近づいてきます！\n右クリック（または G）で撃ち返せます', 4); } }
      if (e.mode === 'attack' && (dC > 3200 || fromHome > 3800)) e.mode = 'patrol';
      let want;
      if (e.mode === 'attack') {
        e.orbit += dt * 0.6;
        const side = V.norm(V.cross(toC, [0, 1, 0])), up = [0, 1, 0];
        want = V.add(craft.pos, V.add(V.mul(side, Math.cos(e.orbit) * e.orbR), V.mul(up, Math.sin(e.orbit * 0.7) * 120)));
        if (dC > 700) want = craft.pos;
      } else {
        e.orbit += dt * 0.15;
        want = V.add(e.home, [Math.cos(e.orbit) * e.orbR * 1.5, Math.sin(e.orbit * 0.5) * 60, Math.sin(e.orbit) * e.orbR * 1.5]);
      }
      const dw = V.sub(want, e.pos), dl = V.len(dw);
      if (dl > 1) {
        const tgt = V.mul(dw, 1 / dl), turn = Math.min(1, dt * (e.mode === 'attack' ? 1.6 : 0.8));
        e.fwd = V.norm(V.lerp(e.fwd, tgt, turn));
      }
      const sp = e.mode === 'attack' ? (dC < 400 ? 110 : 170) : 60;
      e.vel = V.lerp(e.vel, V.mul(e.fwd, sp), Math.min(1, dt * 1.5));
      e.pos = V.add(e.pos, V.mul(e.vel, dt));
      // 撃つ: 前を向いていて、近いとき（先回りしてねらう。少しばらつく）
      e.cool -= dt;
      if (e.mode === 'attack' && craft && e.cool <= 0 && dC < 1000) {
        const lead = V.add(craft.pos, V.mul(craft.vel, dC / 480 * 0.8));
        const aim = V.norm(V.sub(lead, e.pos));
        if (V.dot(aim, e.fwd) > 0.93) {
          const jit = [(Math.random() - 0.5) * 0.05, (Math.random() - 0.5) * 0.05, (Math.random() - 0.5) * 0.05];
          SS.fire(V.add(e.pos, V.mul(e.fwd, 12)), V.norm(V.add(aim, jit)), false);
          e.cool = (SS.region >= 5 ? 0.55 : 0.85) + Math.random() * 0.5;
          if (COL.sfx) COL.sfx('elaser', dC);
        }
      }
      // 向きを表す行列（z = 前）。撃たれた直後は少し傾ける
      const f = e.fwd;
      let x = V.cross([0, 1, 0], f); if (V.len(x) < 1e-3) x = [1, 0, 0]; x = V.norm(x);
      let y = V.cross(f, x);
      if (e.hitT > 0) { const w = Math.sin(e.hitT * 40) * 0.3; y = V.norm(V.add(y, V.mul(x, w))); x = V.norm(V.cross(y, f)); }
      e.mesh.matrix.set(x[0], y[0], f[0], e.pos[0], x[1], y[1], f[1], e.pos[1], x[2], y[2], f[2], e.pos[2], 0, 0, 0, 1);
      e.mesh.matrixWorldNeedsUpdate = true;
    });
    // 弾
    boltPool.forEach(function (b) {
      if (!b.on) return;
      const a = b.p, nb = V.add(a, V.mul(b.v, dt));
      b.life -= dt;
      let hit = b.life <= 0;
      if (!hit) for (let q = 0; q < SS.rocks.length && !hit; q++) if (segHit(a, nb, SS.rocks[q].pos, SS.rocks[q].rad * 0.85)) hit = true;
      if (!hit && b.player) SS.enemies.forEach(function (e) {
        if (hit || !e.alive || !segHit(a, nb, e.pos, 18)) return;
        hit = true; e.hp -= (b.dmg || 1); e.hitT = 0.4;
        if (COL.sfx) COL.sfx('hit', 0);
        if (e.mode === 'patrol') e.mode = 'attack';
        if (e.hp <= 0) { e.alive = false; e.mesh.visible = false; SS.boom(e.pos, 55); res.kills++; }
      });
      if (!hit && !b.player && craft && segHit(a, nb, craft.pos, 14)) { hit = true; res.dmg += R.dmg || 8; }
      if (hit) { b.on = false; b.mesh.visible = false; return; }
      b.p = nb;
      placeAlong(b.mesh, nb, V.norm(b.v), b.player ? 26 : 12, b.player ? 1.35 : 1.6);
    });
    // 爆発
    boomPool.forEach(function (b) {
      if (b.t > 1.2) { b.mesh.visible = false; return; }
      b.t += dt;
      const k = b.t / 1.2;
      b.mesh.position.set(b.p[0], b.p[1], b.p[2]);
      b.mesh.scale.setScalar(b.size * (0.3 + k));
      b.mesh.material.opacity = Math.max(0, 1 - k);
      b.mesh.material.color.setRGB(1, 0.6 - 0.4 * k, 0.3 - 0.25 * k);
    });
    return res;
  };
  SS.enemiesLeft = function () { return SS.enemies.filter(function (e) { return e.alive; }).length; };
  SS.deadMat = function () { return deadMat; };
  // ワープの光: k 0〜1、dir ワールドでの進む向き
  SS.setWarp = function (k, dir) {
    UT.warpK.value = k;
    if (dir) UT.warpDir.value.set(dir[0], dir[1], dir[2]);
    SS.warpFX.visible = k > 0.001;
  };
  SS.time = function (t) { UT.time.value = t; };
})();
