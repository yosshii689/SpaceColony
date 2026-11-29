// 惑星: ワープした先の宙域に浮かぶ、降りて歩ける星（No Man's Sky のように、宇宙から地表まで切れ目なく近づける）
//  - 惑星は宙域ごとに決まっていて（下の CATALOG）、何度来ても同じ形。半径 56〜120 km、母船から 420〜820 km 先
//  - 地形: 立方体の6面を球にふくらませ、面ごとの四分木で近くほど細かい塊（チャンク）にする。計算は js/planet_math.js
//    （Web Worker で作る。Worker が使えないときは、1フレームに少しずつこの場で作る）
//  - 見た目: 大気（太陽の光の散乱。昼の空・夕焼け・遠くのかすみ・宇宙から見た縁の光）、海・氷・溶岩、地面の色分け
//  - 宇宙の端から足もとまでを1枚の奥行きで描くと精度が足りないので、遠い順に距離を区切って何回かに分けて描く
//  - 座標: 宙域の座標（RC。母船の止まる所が原点）と、惑星の座標（PL。惑星の中心が原点で、惑星といっしょに自転する。+Y が自転軸）
//  - 飛び方・着陸・歩き方は js/planet_fly.js、地表の植物や岩は js/planet_props.js
(function () {
  'use strict';
  const COL = window.COL, V = COL.V, PM = COL.PM, TAU = Math.PI * 2;
  const P = COL.PLANET = {};
  const clamp = function (x, a, b) { return Math.min(b, Math.max(a, x)); };
  const smooth = function (a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // ================= 惑星の種類 =================
  //  atmo: 大気（H: 濃さが 1/e になる高さ, top: 大気の上端の高さ, beta: 光の散らばりやすさ（赤・緑・青）, mie: かすみ, sun: 太陽の強さ）
  //  pal: 地面の色（low/low2: 低地（しめり気で混ぜる）, high: 高地, rock: 急な斜面, snow, beach, bed: 水の底）。band: 低地→高地の高さ, snowH: 雪の高さ, polar: 極の雪
  const TYPES = {
    lush: { label: '緑の惑星', sea: 0, liquid: 'water', g: 1.0, temp: '24°C', info: '温暖。草原と森、エメラルドの浅い海', cloud: { alt: 4200, cov: 0.46, col: [1, 1, 1] },
      atmo: { H: 3400, top: 24000, beta: [1.35e-5, 3.2e-5, 7.6e-5], mie: 6e-6, g: 0.76, sun: 30 },
      pal: { low: [0.20, 0.38, 0.11], low2: [0.40, 0.47, 0.16], high: [0.36, 0.33, 0.23], rock: [0.40, 0.38, 0.35], rock2: [0.28, 0.26, 0.24], snow: [0.93, 0.95, 0.98],
             beach: [0.86, 0.80, 0.62], bed: [0.62, 0.64, 0.50], band: [260, 950], snowH: 1250, rockT: 0.30, beachH: 6, polar: 0.88 },
      water: { kind: 0, shallow: [0.10, 0.66, 0.60], deep: [0.02, 0.14, 0.30] } },
    frozen: { label: '氷の惑星', sea: 0, liquid: 'ice', g: 0.85, temp: '-58°C', info: '一面の雪と氷。凍った海の上も歩ける', cloud: { alt: 3600, cov: 0.5, col: [0.95, 0.97, 1.0] },
      atmo: { H: 3400, top: 24000, beta: [1.8e-5, 3.1e-5, 5.2e-5], mie: 9e-6, g: 0.8, sun: 27 },
      pal: { low: [0.84, 0.88, 0.95], low2: [0.76, 0.82, 0.92], high: [0.92, 0.94, 0.98], rock: [0.36, 0.39, 0.45], rock2: [0.24, 0.27, 0.33], snow: [0.97, 0.98, 1.0],
             beach: [0.80, 0.86, 0.93], bed: [0.6, 0.7, 0.8], band: [200, 1000], snowH: 500, rockT: 0.36, beachH: 0, polar: 2.0 },
      water: { kind: 1, shallow: [0.66, 0.84, 0.95], deep: [0.42, 0.62, 0.82] } },
    desert: { label: '砂漠の惑星', sea: null, liquid: null, g: 1.1, temp: '46°C', info: '赤い砂丘と台地。空は砂ぼこりで黄色い', cloud: { alt: 6500, cov: 0.16, col: [1.0, 0.92, 0.82] },
      atmo: { H: 3200, top: 22000, beta: [3.4e-5, 2.6e-5, 1.7e-5], mie: 1.5e-5, g: 0.72, sun: 26 },
      pal: { low: [0.80, 0.52, 0.30], low2: [0.88, 0.64, 0.40], high: [0.72, 0.44, 0.27], rock: [0.62, 0.36, 0.23], rock2: [0.48, 0.28, 0.19], snow: [0.9, 0.8, 0.7],
             beach: [0.86, 0.64, 0.40], bed: [0.5, 0.4, 0.3], band: [140, 520], snowH: 1e9, rockT: 0.22, beachH: 0, polar: 2.0 } },
    exotic: { label: '異星の惑星', sea: 0, liquid: 'water', g: 0.9, temp: '31°C', info: '桃色の大地と、光るキノコの森。海は青緑', cloud: { alt: 4800, cov: 0.36, col: [1.0, 0.9, 0.96] },
      atmo: { H: 3400, top: 24000, beta: [2.2e-5, 4.7e-5, 3.5e-5], mie: 8e-6, g: 0.78, sun: 28 },
      pal: { low: [0.62, 0.28, 0.46], low2: [0.74, 0.42, 0.60], high: [0.46, 0.24, 0.42], rock: [0.34, 0.24, 0.38], rock2: [0.22, 0.16, 0.28], snow: [0.86, 0.95, 0.92],
             beach: [0.92, 0.76, 0.82], bed: [0.40, 0.52, 0.56], band: [200, 820], snowH: 1100, rockT: 0.32, beachH: 5, polar: 0.93 },
      water: { kind: 0, shallow: [0.20, 0.82, 0.72], deep: [0.04, 0.22, 0.30] } },
    barren: { label: '大気のない衛星', sea: null, liquid: null, g: 0.35, temp: '-120°C', info: '大気がない。クレーターと、青く光る結晶',
      atmo: null,
      pal: { low: [0.48, 0.47, 0.46], low2: [0.56, 0.55, 0.53], high: [0.62, 0.61, 0.60], rock: [0.33, 0.32, 0.32], rock2: [0.25, 0.25, 0.26], snow: [0.7, 0.72, 0.75],
             beach: [0.5, 0.5, 0.5], bed: [0.4, 0.4, 0.4], band: [0, 220], snowH: 1e9, rockT: 0.30, beachH: 0, polar: 2.0 } },
    volcanic: { label: '火山の惑星', sea: 0, liquid: 'lava', g: 1.2, temp: '88°C', info: '黒い溶岩の大地。低い所には溶岩の海', cloud: { alt: 3400, cov: 0.42, col: [0.45, 0.41, 0.39] },
      atmo: { H: 3000, top: 21000, beta: [4.0e-5, 2.3e-5, 1.6e-5], mie: 2.2e-5, g: 0.7, sun: 24 },
      pal: { low: [0.17, 0.15, 0.14], low2: [0.25, 0.21, 0.19], high: [0.31, 0.27, 0.25], rock: [0.13, 0.12, 0.12], rock2: [0.21, 0.18, 0.16], snow: [0.5, 0.48, 0.45],
             beach: [0.10, 0.09, 0.09], bed: [0.1, 0.1, 0.1], band: [200, 900], snowH: 1e9, rockT: 0.30, beachH: 0, polar: 2.0 },
      water: { kind: 2, shallow: [1.0, 0.50, 0.10], deep: [0.85, 0.16, 0.03] } },
  };
  const KIND = { lush: 0, frozen: 1, desert: 2, exotic: 3, barren: 4, volcanic: 5 };
  P.TYPES = TYPES;

  // ================= 宙域ごとの惑星 =================
  //  dir: 母船（宙域の原点）から見た向き, dist: 惑星の中心までの距離 [m], R: 半径 [m], tilt: 自転軸の傾き, day: 1日の長さ（コロニーの日数）
  const CATALOG = {
    1: [{ name: 'ミドリア', type: 'lush', R: 110000, dir: [0.62, -0.12, 0.78], dist: 560000, seed: 1101, tilt: 0.35, day: 1.0, phase: 0.8 },
        { name: 'シルヴァ', type: 'frozen', R: 72000, dir: [-0.80, 0.22, 0.42], dist: 820000, seed: 1102, tilt: 0.2, day: 0.8, phase: 2.1 }],
    2: [{ name: 'ローザ', type: 'exotic', R: 120000, dir: [0.74, 0.12, 0.62], dist: 640000, seed: 2101, tilt: 0.5, day: 1.2, phase: 4.0 }],
    3: [{ name: 'クリスタ', type: 'barren', R: 56000, dir: [-0.62, -0.22, 0.76], dist: 420000, seed: 3101, tilt: 0.1, day: 0.7, phase: 1.3 }],
    4: [{ name: 'サブラ', type: 'desert', R: 100000, dir: [0.52, 0.16, 0.84], dist: 580000, seed: 4101, tilt: 0.3, day: 1.0, phase: 3.3 }],
    5: [{ name: 'イグニス', type: 'volcanic', R: 88000, dir: [0.78, -0.12, 0.60], dist: 660000, seed: 5101, tilt: 0.25, day: 0.9, phase: 5.2 }],
  };
  P.CATALOG = CATALOG;

  // ================= シェーダー =================
  //  大気: 1回だけの散乱（視線にそって数か所で、太陽に照らされた空気の明るさを足す）。太陽までの空気の量は Chapman 関数の近似式
  const ATMO = `
    uniform vec3 camPL, sunPL, sunC, betaR;
    uniform float R0, RA, HS, betaM, mieG, atmoOn;
    vec2 rsi(vec3 o, vec3 d, float r) {
      float b = dot(o, d), c = dot(o, o) - r * r, h = b * b - c;
      if (h < 0.0) return vec2(1e20, -1e20);
      h = sqrt(h);
      return vec2(-b - h, -b + h);
    }
    float chap(float X, float h, float mu) {
      float c = sqrt(X + h);
      if (mu >= 0.0) return c / (c * mu + 1.0) * exp(-h);
      float x0 = sqrt(1.0 - mu * mu) * (X + h), c0 = sqrt(x0);
      return 2.0 * c0 * exp(min(X - x0, 80.0)) - c / (1.0 - c * mu) * exp(-h);
    }
    // 地表の点 p に届く太陽の光（大気を通って弱まり、夕方は赤くなる）
    vec3 sunTrans(vec3 p) {
      float r = length(p), mu = dot(p, sunPL) / r;
      if (atmoOn < 0.5) return vec3(smoothstep(-0.012, 0.012, mu));
      float h = max(r - R0, 0.0) / HS;
      return exp(-(betaR + vec3(betaM)) * HS * chap(R0 / HS, h, mu));
    }
    // a から b までの大気: T（向こうの物の光が届く割合）と S（途中の空気が散らした太陽の光）
    void atmoSeg(vec3 a, vec3 b, out vec3 T, out vec3 S) {
      T = vec3(1.0); S = vec3(0.0);
      if (atmoOn < 0.5) return;
      vec3 d = b - a;
      float L = length(d);
      if (L < 0.01) return;
      d /= L;
      vec2 t = rsi(a, d, RA);
      float t0 = max(t.x, 0.0), t1 = min(t.y, L);
      if (t1 <= t0) return;
      float ds = (t1 - t0) / float(ATMO_N), X = R0 / HS, od = 0.0;
      vec3 bext = betaR + vec3(betaM), sum = vec3(0.0), sumM = vec3(0.0);
      for (int i = 0; i < ATMO_N; i++) {
        vec3 p = a + d * (t0 + (float(i) + 0.5) * ds);
        float r = length(p), h = max(r - R0, 0.0) / HS, rho = exp(-h) * ds;
        od += rho * 0.5;
        float mu = dot(p, sunPL) / r;
        vec3 tr = exp(-bext * (od + HS * chap(X, h, mu)));
        sum += tr * rho;
        od += rho * 0.5;
      }
      T = exp(-bext * od);
      float cs = dot(d, sunPL), g = mieG;
      float pr = 0.0597 * (1.0 + cs * cs);
      float pm = 0.1194 * (1.0 - g * g) * (1.0 + cs * cs) / ((2.0 + g * g) * pow(max(1.0 + g * g - 2.0 * g * cs, 1e-4), 1.5));
      S = sunC * sum * (betaR * pr + vec3(betaM * pm));
    }`;
  const NOISE = `
    float hq(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float vn(vec3 p) {
      vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(hq(i), hq(i + vec3(1, 0, 0)), f.x), mix(hq(i + vec3(0, 1, 0)), hq(i + vec3(1, 1, 0)), f.x), f.y),
                 mix(mix(hq(i + vec3(0, 0, 1)), hq(i + vec3(1, 0, 1)), f.x), mix(hq(i + vec3(0, 1, 1)), hq(i + vec3(1, 1, 1)), f.x), f.y), f.z);
    }
    // M 目ごとにくり返すノイズ（カメラの近くを原点にした座標で使う。原点を 2048m 単位で動かしても模様がずれない）
    float vnp(vec3 p, float M) {
      vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
      vec3 a = mod(i, M), b = mod(i + 1.0, M);
      return mix(mix(mix(hq(a), hq(vec3(b.x, a.y, a.z)), f.x), mix(hq(vec3(a.x, b.y, a.z)), hq(vec3(b.x, b.y, a.z)), f.x), f.y),
                 mix(mix(hq(vec3(a.x, a.y, b.z)), hq(vec3(b.x, a.y, b.z)), f.x), mix(hq(vec3(a.x, b.y, b.z)), hq(b), f.x), f.y), f.z);
    }`;
  // 雲: 雲の高さの球（半径 cloudR）を視線が横切る所の模様。形は持たないので、宇宙から見下ろしても、地上から見上げても、
  //  地面に落ちる影でも同じ雲になる。ゆっくり惑星のまわりを流れる
  const CLOUD = `
    uniform float cloudR, cloudCov, cloudOn, cloudT, cloudK;
    uniform vec3 cloudC;
    vec2 rsc(vec3 o, vec3 d, float r) {
      float b = dot(o, d), c = dot(o, o) - r * r, h = b * b - c;
      if (h < 0.0) return vec2(-1.0, -1.0);
      h = sqrt(h);
      return vec2(-b - h, -b + h);
    }
    float cloudAt(vec3 p) {
      vec3 d = normalize(p);
      float ca = cos(cloudT), sa = sin(cloudT);
      vec3 s = vec3(d.x * ca - d.z * sa, d.y, d.x * sa + d.z * ca) * cloudK;
      float n = vn(s) * 0.48 + vn(s * 2.13 + 7.1) * 0.26 + vn(s * 4.37 + 3.3) * 0.14 + vn(s * 9.1 + 1.7) * 0.08 + vn(s * 19.3 + 5.5) * 0.04;
      return smoothstep(1.0 - cloudCov, 1.0 - cloudCov + 0.2, n) * 0.92;
    }
    // 雲の明るさ（太陽の高さで、夕方は赤く、夜は暗い）
    vec3 cloudLit(vec3 p, vec3 sunD, vec3 amb, vec3 night) {
      float mu = dot(normalize(p), sunD);
      vec3 dusk = mix(vec3(1.0, 0.55, 0.32), vec3(1.0), smoothstep(0.02, 0.3, mu));
      return cloudC * (dusk * smoothstep(-0.06, 0.25, mu) * 0.95 + mix(night * 0.8, amb * 1.25, smoothstep(-0.25, 0.2, mu)));
    }
    // a → b の間に雲の層があれば、その雲（rgb）と濃さ（a）
    vec4 cloudBetween(vec3 a, vec3 b, vec3 sunD, vec3 amb, vec3 night) {
      if (cloudOn < 0.5) return vec4(0.0);
      float ra = length(a), rb = length(b);
      if ((ra > cloudR) == (rb > cloudR)) return vec4(0.0);
      vec3 d = b - a; float L = length(d); d /= L;
      vec2 tc = rsc(a, d, cloudR);
      float t = ra > cloudR ? tc.x : tc.y;
      if (t <= 0.0 || t >= L) return vec4(0.0);
      vec3 cp = a + d * t;
      return vec4(cloudLit(cp, sunD, amb, night), cloudAt(cp));
    }
    // p に落ちる雲の影（1 = 影なし）
    float cloudShadow(vec3 p, vec3 sunD) {
      if (cloudOn < 0.5 || length(p) > cloudR) return 1.0;
      vec2 ts = rsc(p, sunD, cloudR);
      return ts.y > 0.0 ? 1.0 - 0.6 * cloudAt(p + sunD * ts.y) : 1.0;
    }`;
  const TERRAIN_VS = `
    #define ATMO_N 5
    attribute vec3 pl;
    attribute vec2 aux;
    varying vec3 vPL, vN, vT, vS, vSun;
    varying vec2 vAux;
    varying float vDist;
    ` + ATMO + `
    void main() {
      vPL = pl; vN = normal; vAux = aux;
      atmoSeg(camPL, pl, vT, vS);
      vSun = sunTrans(pl);
      vDist = length(pl - camPL);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`;
  const LAMP = `
    // 歩いているときの明かり（夜や暗い所で自動で点く）。カメラの向きの円すいを照らす
    uniform float lampOn;
    uniform vec3 lampDir;
    vec3 lampLight(vec3 p, vec3 n) {
      if (lampOn < 0.01) return vec3(0.0);
      vec3 lv = p - camPL; float ld = length(lv); lv /= ld;
      float spot = smoothstep(0.80, 0.94, dot(lv, lampDir));
      return vec3(1.0, 0.94, 0.82) * lampOn * spot * max(dot(n, -lv), 0.0) * 1.8 / (1.0 + ld * ld / 700.0);
    }`;
  const TERRAIN_FS = `
    uniform vec3 camPL, sunPL, cLow, cLow2, cHigh, cRock, cRock2, cSnow, cBeach, cBed, ambC, nightC, anchor, uwC, lavaC;
    uniform vec2 band;
    uniform float snowH, rockT, beachH, polar, kind, camUnder, time;
    varying vec3 vPL, vN, vT, vS, vSun;
    varying vec2 vAux;
    varying float vDist;
    ` + NOISE + CLOUD + LAMP + `
    void main() {
      vec3 N = normalize(vN), up = normalize(vPL);
      float slope = 1.0 - dot(N, up), h = vAux.x, m = vAux.y;
      vec3 q = vPL - anchor;
      float nA = vn(vPL * 0.0023), nB = vnp(q * 0.03125, 64.0), nC = vnp(q * 0.25, 512.0), nD = vnp(q * 2.0, 4096.0);
      float jit = (nA - 0.5) * 0.35 + (nB - 0.5) * 0.25;
      vec3 col = mix(cLow, cLow2, clamp(m + (nB - 0.5) * 0.6 + (nA - 0.5) * 0.4, 0.0, 1.0));
      col = mix(col, cHigh, smoothstep(band.x, band.y, h + jit * 240.0));
      if (beachH > 0.0) col = mix(col, cBeach, (1.0 - smoothstep(beachH * 0.6, beachH * 1.5, h + (nC - 0.5) * 2.5)) * step(-2.5, h) * (1.0 - smoothstep(3000.0, 12000.0, vDist)));
      float rk = smoothstep(rockT - 0.07, rockT + 0.07, slope + jit * 0.14);
      vec3 rock = mix(cRock, cRock2, nC);
      if (kind > 1.5 && kind < 2.5) rock *= 0.84 + 0.16 * sin(h * 0.33 + nB * 2.0);
      col = mix(col, rock, rk);
      float lat = abs(up.y);
      float sn = max(smoothstep(snowH - 140.0, snowH + 140.0, h + jit * 320.0), smoothstep(polar - 0.025, polar + 0.025, lat + jit * 0.04));
      sn *= 1.0 - smoothstep(0.38, 0.62, slope);
      col = mix(col, cSnow, sn);
      if (h < 0.0) col = mix(cBed, col, exp(h / 2.0)) * mix(1.0, 0.5, 1.0 - exp(h / 30.0));
      col *= 0.84 + 0.2 * nC + 0.12 * (nD - 0.5);
      vec3 emit = vec3(0.0);
      if (kind > 4.5) {
        float cr = 1.0 - abs(vnp(q * 0.0625, 128.0) - 0.5) * 2.0;
        emit = lavaC * smoothstep(0.93, 0.99, cr) * (1.0 - smoothstep(0.12, 0.4, slope)) * (1.0 - smoothstep(40.0, 200.0, h)) * (0.75 + 0.25 * sin(time * 1.3 + nB * 9.0));
      } else if (kind > 3.5) {
        col *= 0.9 + 0.2 * smoothstep(0.4, 0.7, vnp(q * 0.0078125, 16.0));
      }
      float mu = dot(up, sunPL), ndl = max(dot(N, sunPL), 0.0);
      vec3 amb = mix(nightC, ambC, smoothstep(-0.22, 0.25, mu)) * (0.62 + 0.38 * dot(N, up));      // 夜は星明かり（月夜くらい）
      vec3 c = col * (vSun * ndl * 1.05 * cloudShadow(vPL, sunPL) + amb + lampLight(vPL, N)) + emit;
      c = c * vT + (vec3(1.0) - exp(-vS));
      vec4 cl = cloudBetween(camPL, vPL, sunPL, ambC, nightC);
      c = mix(c, cl.rgb, cl.a);
      if (camUnder > 0.5) c = mix(c, uwC, 1.0 - exp(-vDist / 26.0));
      gl_FragColor = vec4(c, 1.0);
    }`;
  const WATER_VS = `
    #define ATMO_N 5
    attribute vec3 pl;
    attribute vec2 aux;
    varying vec3 vPL, vT, vS, vSun;
    varying float vDepth, vDist;
    ` + ATMO + `
    void main() {
      vPL = pl; vDepth = aux.x;
      atmoSeg(camPL, pl, vT, vS);
      vSun = sunTrans(pl);
      vDist = length(pl - camPL);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`;
  const WATER_FS = `
    uniform vec3 camPL, sunPL, wShallow, wDeep, skyR, anchor, ambC, nightC, uwC;
    uniform float wKind, time, camUnder;
    varying vec3 vPL, vT, vS, vSun;
    varying float vDepth, vDist;
    ` + NOISE + CLOUD + `
    void main() {
      vec3 up = normalize(vPL), q = vPL - anchor, Vd = normalize(camPL - vPL);
      float d = max(vDepth, 0.0), mu = dot(up, sunPL);
      vec3 sunL = vSun * cloudShadow(vPL, sunPL);
      vec3 amb = mix(nightC, ambC, smoothstep(-0.22, 0.25, mu));
      vec3 t1 = normalize(cross(up, abs(up.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), t2 = cross(up, t1);
      vec3 c; float a = 1.0;
      if (wKind < 0.5) {
        vec3 w = vec3(time * 0.35, time * 0.21, -time * 0.28);
        float e = 0.35;
        vec3 p1 = q * 0.25 + w, p2 = q * 0.5 - w * 1.3;
        float n0 = vnp(p1, 512.0) + 0.5 * vnp(p2, 1024.0);
        float nx = vnp(p1 + t1 * e * 0.25, 512.0) + 0.5 * vnp(p2 + t1 * e * 0.5, 1024.0);
        float nz = vnp(p1 + t2 * e * 0.25, 512.0) + 0.5 * vnp(p2 + t2 * e * 0.5, 1024.0);
        float fade = 1.0 - smoothstep(60.0, 900.0, vDist);
        vec3 N = normalize(up - (t1 * (nx - n0) + t2 * (nz - n0)) * 2.2 * fade);
        if (camUnder > 0.5) N = -N;
        float fres = 0.02 + 0.98 * pow(1.0 - abs(dot(N, Vd)), 5.0);
        vec3 body = mix(wShallow, wDeep, 1.0 - exp(-d / 9.0));
        vec3 Rf = reflect(-Vd, N);
        float spec = pow(max(dot(Rf, sunPL), 0.0), 240.0) * 3.5;
        c = body * (sunL * max(mu, 0.0) * 0.85 + amb);
        c = mix(c, skyR, fres * 0.85) + sunL * spec;
        a = clamp(mix(0.32, 0.94, 1.0 - exp(-d / 4.5)) + fres * 0.45, 0.0, 1.0);
        float foam = (1.0 - smoothstep(0.0, 0.8, d)) * smoothstep(0.42, 0.66, vnp(q * 0.5 + vec3(0.0, time * 0.6, 0.0), 1024.0)) * (1.0 - smoothstep(300.0, 1500.0, vDist));
        c = mix(c, vec3(0.95) * (sunL * max(mu, 0.0) + amb), foam * 0.65);
        a = max(a, foam * 0.85);
        if (camUnder > 0.5) { c = mix(uwC * 1.6, c, 0.35); a = 0.85; }
      } else if (wKind < 1.5) {
        float n1 = vnp(q * 0.03125, 64.0), n2 = vnp(q * 0.25, 512.0);
        float crack = smoothstep(0.47, 0.5, abs(vnp(q * 0.0625, 128.0) - 0.5) * 2.0 < 0.04 ? 0.5 : 0.0);
        vec3 ice = mix(wShallow, wDeep, n1 * 0.6 + d * 0.004) * (0.9 + 0.15 * n2);
        ice = mix(ice, wDeep * 0.6, crack * 0.5);
        float fres = 0.04 + 0.96 * pow(1.0 - max(dot(up, Vd), 0.0), 5.0);
        float spec = pow(max(dot(reflect(-Vd, up), sunPL), 0.0), 80.0) * 1.2;
        c = ice * (sunL * max(mu, 0.0) + amb);
        c = mix(c, skyR, fres * 0.6) + sunL * spec;
      } else {
        // 溶岩: 黒く固まった皮の割れ目から、赤く光る溶岩がのぞく（遠くでは細かい模様をならす）
        float near = 1.0 - smoothstep(150.0, 700.0, vDist);
        float n0 = vnp(q * 0.0078125 + vec3(0.0, time * 0.01, 0.0), 16.0);
        float n1 = vnp(q * 0.0625 + vec3(0.0, time * 0.04, 0.0), 128.0), n2 = vnp(q * 0.5 - vec3(time * 0.1, 0.0, 0.0), 1024.0);
        float m = mix(0.5, n1, 1.0 - smoothstep(1500.0, 5000.0, vDist)) * 0.7 + n0 * 0.45 + (n2 - 0.5) * 0.25 * near;
        float crust = smoothstep(0.40, 0.58, m);
        vec3 hot = mix(wDeep, wShallow, smoothstep(0.2, 0.4, 0.6 - m)) * (0.9 + 0.1 * sin(time * 2.0 + n0 * 9.0));
        c = mix(hot * 1.15, vec3(0.07, 0.055, 0.05) * (sunL * max(mu, 0.0) + amb + 0.1), crust);
      }
      c = c * vT + (vec3(1.0) - exp(-vS));
      vec4 cl = cloudBetween(camPL, vPL, sunPL, ambC, nightC);
      c = mix(c, cl.rgb, cl.a); a = max(a, cl.a);
      if (camUnder > 0.5) c = mix(c, uwC, 1.0 - exp(-vDist / 26.0));
      gl_FragColor = vec4(c, a);
    }`;
  // 大気の殻: 空（地面に当たらない向き）だけを描く。いちばん奥に描くので、手前の物があればそちらが勝つ
  const SHELL_VS = `
    uniform float RA;
    varying vec3 vPL;
    void main() {
      vPL = position * RA;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      gl_Position.z = gl_Position.w * 0.999995;
    }`;
  const SHELL_FS = `
    #define ATMO_N 10
    uniform vec3 ambC, nightC;
    varying vec3 vPL;
    ` + ATMO + NOISE + CLOUD + `
    void main() {
      vec3 d = normalize(vPL - camPL);
      vec2 tg = rsi(camPL, d, R0);
      vec2 ta = rsi(camPL, d, RA);
      float t1 = ta.y;
      if (tg.x > 0.0 && tg.x < t1) t1 = tg.x;
      if (t1 <= 0.0) discard;
      vec3 T, S;
      atmoSeg(camPL, camPL + d * t1, T, S);
      vec3 c = vec3(1.0) - exp(-S);
      float lum = dot(c, vec3(0.3, 0.5, 0.2));
      float tr = (T.r + T.g + T.b) / 3.0 * (1.0 - clamp(lum * 5.0, 0.0, 1.0) * 0.97);
      // 雲（地面に当たらない向きで、雲の層を横切るなら）。遠い雲は霞に溶ける
      if (cloudOn > 0.5) {
        float cr = length(camPL);
        vec2 tc = rsc(camPL, d, cloudR);
        float t = cr < cloudR ? tc.y : tc.x;
        if (t > 0.0 && t < t1) {
          vec3 cp = camPL + d * t;
          float a = cloudAt(cp) * exp(-t / 70000.0);
          c = mix(c, cloudLit(cp, sunPL, ambC, nightC) * 0.85 + c * 0.2, a);
          tr *= 1.0 - a;
        }
      }
      gl_FragColor = vec4(c, 1.0 - tr);
    }`;

  P.GLSL = { ATMO: ATMO, NOISE: NOISE, LAMP: LAMP };

  // ================= 惑星を作る =================
  let scene = null, gen = 0, frameNo = 0, sharedIndex = null, shellGeo = null;
  const N = 32;
  P.list = []; P.region = 0; P.N = N;
  // 細かさ（四分木を分ける距離の倍率）と、地表の物の範囲。画質で変える
  P.K = 2.4;
  function qualityK() { const q = COL.getQuality ? COL.getQuality() : 2; return [1.7, 2.0, 2.4, 2.8, 2.8][q] || 2.4; }

  const v3 = function (a) { return new THREE.Vector3(a[0], a[1], a[2]); };
  function makePlanet(def, idx) {
    const T = TYPES[def.type], A = T.atmo;
    const pl = { idx: idx, def: def, name: def.name, type: def.type, T: T, R: def.R, sea: T.sea, liquid: T.liquid, g: COL.G * T.g, key: P.region + ':' + idx };
    pl.math = PM.prepare({ seed: def.seed, R: def.R, type: def.type, sea: T.sea });
    pl.params = pl.math.params;
    // 高さのおおよその範囲（四分木の見えるかどうかの判定に使う）
    let mn = 1e9, mx = -1e9;
    const r = COL.rng(def.seed);
    for (let k = 0; k < 500; k++) {
      let x = r() * 2 - 1, y = r() * 2 - 1, z = r() * 2 - 1;
      const l = Math.hypot(x, y, z) || 1;
      const h = pl.math.h(x / l, y / l, z / l, 1500);
      if (h < mn) mn = h; if (h > mx) mx = h;
    }
    pl.hMin = mn - 300; pl.hMax = mx + 450;
    pl.R0 = def.R + (T.sea !== null ? T.sea : 0);
    pl.Rv = pl.R0 + (A ? A.top : 12000);              // 大気の見た目の上端
    pl.Ra = pl.R0 + (A ? A.top * 0.62 : 12000);       // ここより上は宇宙（速く飛べる・パルスエンジンが使える）
    pl.soi = pl.Rv + 25000;
    pl.center = V.mul(V.norm(def.dir), def.dist);
    // 自転軸の傾き（惑星の座標の +Y を、宙域の座標で傾けた軸に向ける）
    const ax = V.norm([Math.sin(def.tilt) * Math.cos(def.seed), Math.cos(def.tilt), Math.sin(def.tilt) * Math.sin(def.seed)]);
    pl.qTilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v3(ax));
    pl.q = new THREE.Quaternion(); pl.m = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    pl.maxLevel = Math.max(6, Math.round(Math.log2(def.R * Math.PI / 2 / 40)));
    pl.group = new THREE.Group();
    pl.group.position.set(pl.center[0], pl.center[1], pl.center[2]);
    scene.add(pl.group);
    // 見た目の値（地形・水・大気で共通）
    const pal = T.pal, W = T.water || { kind: 0, shallow: [0, 0, 0], deep: [0, 0, 0] };
    const bR = A ? A.beta : [0, 0, 0], bm = Math.max(bR[0], bR[1], bR[2]) || 1;
    const amb = A ? [0.25 + 0.2 * bR[0] / bm, 0.25 + 0.2 * bR[1] / bm, 0.25 + 0.2 * bR[2] / bm] : [0.05, 0.05, 0.055];
    pl.amb = amb;
    pl.U = {
      camPL: { value: new THREE.Vector3() }, sunPL: { value: new THREE.Vector3(0, 1, 0) }, sunC: { value: new THREE.Vector3(1, 1, 1) },
      betaR: { value: v3(bR) }, R0: { value: pl.R0 }, RA: { value: pl.Rv }, HS: { value: A ? A.H : 1000 }, betaM: { value: A ? A.mie : 0 }, mieG: { value: A ? A.g : 0.7 },
      sunNear: { value: new THREE.Vector3(1, 1, 1) }, fogB: { value: new THREE.Vector3() },             // 地表の物用の軽い大気（カメラの所の値）
      atmoOn: { value: A ? 1 : 0 },
      cLow: { value: v3(pal.low) }, cLow2: { value: v3(pal.low2) }, cHigh: { value: v3(pal.high) }, cRock: { value: v3(pal.rock) }, cRock2: { value: v3(pal.rock2) },
      cSnow: { value: v3(pal.snow) }, cBeach: { value: v3(pal.beach) }, cBed: { value: v3(pal.bed) },
      band: { value: new THREE.Vector2(pal.band[0], pal.band[1]) }, snowH: { value: pal.snowH }, rockT: { value: pal.rockT }, beachH: { value: pal.beachH }, polar: { value: pal.polar },
      kind: { value: KIND[def.type] }, ambC: { value: v3(amb) }, nightC: { value: v3(A ? [0.17, 0.2, 0.3] : [0.12, 0.12, 0.13]) },      // 夜の明るさ（星明かり。月夜くらい）
      anchor: { value: new THREE.Vector3() }, uwC: { value: v3([W.shallow[0] * 0.25, W.shallow[1] * 0.35, W.shallow[2] * 0.4]) }, lavaC: { value: v3([1.0, 0.38, 0.06]) },
      camUnder: { value: 0 }, time: { value: 0 }, lampOn: { value: 0 }, lampDir: { value: new THREE.Vector3(0, 0, 1) },
      cloudR: { value: pl.R0 + (T.cloud ? T.cloud.alt : 0) }, cloudCov: { value: T.cloud ? T.cloud.cov : 0 }, cloudOn: { value: T.cloud ? 1 : 0 }, cloudT: { value: 0 },
      cloudK: { value: def.R / 9000 }, cloudC: { value: v3(T.cloud ? T.cloud.col : [1, 1, 1]) },
      wShallow: { value: v3(W.shallow) }, wDeep: { value: v3(W.deep) }, wKind: { value: W.kind }, skyR: { value: new THREE.Vector3(0.5, 0.6, 0.7) },
    };
    pl.mats = {
      terrain: new THREE.ShaderMaterial({ uniforms: pl.U, vertexShader: TERRAIN_VS, fragmentShader: TERRAIN_FS, fog: false }),
    };
    if (T.liquid) {
      const clear = W.kind === 0;
      pl.mats.water = new THREE.ShaderMaterial({ uniforms: pl.U, vertexShader: WATER_VS, fragmentShader: WATER_FS, fog: false,
        transparent: clear, depthWrite: !clear, side: clear ? THREE.DoubleSide : THREE.FrontSide });
    }
    if (A) {
      pl.shell = new THREE.Mesh(shellGeo, new THREE.ShaderMaterial({ uniforms: pl.U, vertexShader: SHELL_VS, fragmentShader: SHELL_FS, fog: false,
        side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
      pl.shell.scale.setScalar(pl.Rv);
      pl.shell.frustumCulled = false; pl.shell.renderOrder = 20;
      pl.group.add(pl.shell);
    }
    pl.roots = [];
    for (let f = 0; f < 6; f++) pl.roots.push(new Node(pl, f, 0, 0, 0));
    pl.shown = [];
    return pl;
  }
  function disposePlanet(pl) {
    const walk = function (n) { dropMesh(n); if (n.kids) n.kids.forEach(walk); };
    pl.roots.forEach(walk);
    if (pl.shell) pl.shell.material.dispose();
    for (const k in pl.mats) pl.mats[k].dispose();
    if (pl.props && P.disposeProps) P.disposeProps(pl);
    scene.remove(pl.group);
  }

  // ================= 四分木の区画 =================
  function Node(pl, face, level, i, j) {
    this.pl = pl; this.face = face; this.level = level; this.i = i; this.j = j;
    this.kids = null; this.mesh = null; this.water = null; this.state = 0; this.used = 0;
    const n = 1 << level, du = 2 / n;
    this.dir = PM.faceDir(face, -1 + (i + 0.5) * du, -1 + (j + 0.5) * du, [0, 0, 0]);
    this.size = pl.R * Math.PI / 2 / n;
    this.ang = du * Math.PI / 4 * 0.8;
    this.hmin = pl.hMin; this.hmax = pl.hMax;
    this.center = V.mul(this.dir, pl.R);
  }
  function makeKids(n) {
    n.kids = [];
    for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) n.kids.push(new Node(n.pl, n.face, n.level + 1, n.i * 2 + a, n.j * 2 + b));
  }
  // 形を捨てる。三角形の並び（sharedIndex）は全部の区画で共有しているので、外してから捨てる（GPU から消さない）
  function freeGeo(g) { g.index = null; g.dispose(); }
  function dropMesh(n) {
    if (n.mesh) { n.pl.group.remove(n.mesh); freeGeo(n.mesh.geometry); n.mesh = null; }
    if (n.water) { n.pl.group.remove(n.water); freeGeo(n.water.geometry); n.water = null; }
    if (n.state === 2) n.state = 0;
  }
  // 地平線の向こう（惑星の陰）に隠れているか
  function seen(n, cam, cr) {
    const pl = n.pl, rOcc = pl.R + pl.hMin + 200;
    const c = clamp((cam[0] * n.dir[0] + cam[1] * n.dir[1] + cam[2] * n.dir[2]) / cr, -1, 1);
    const a1 = cr > rOcc ? Math.acos(rOcc / cr) : 0, a2 = Math.acos(clamp(rOcc / (pl.R + n.hmax), -1, 1));
    return Math.acos(c) < a1 + a2 + n.ang;
  }
  const dist3 = function (a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); };
  let wanted = [];
  function want(n, cam) {
    if (n.state !== 0) return;
    n.prio = dist3(cam, n.center) / n.size + n.level * 0.02;
    wanted.push(n);
  }
  // 見せる区画を選ぶ（細かい区画は4つともできてから入れ替える）
  function select(n, cam, cr, out) {
    n.used = frameNo;
    if (!seen(n, cam, cr)) return;
    if (n.state !== 2) { want(n, cam); return; }
    if (n.level < n.pl.maxLevel && dist3(cam, n.center) < n.size * P.K + (n.hmax - n.hmin) * 0.5) {
      if (!n.kids) makeKids(n);
      let ready = true;
      for (let k = 0; k < 4; k++) {
        const c = n.kids[k];
        c.used = frameNo;
        if (c.state !== 2 && seen(c, cam, cr)) { want(c, cam); ready = false; }
      }
      if (ready) { for (let k = 0; k < 4; k++) select(n.kids[k], cam, cr, out); return; }
    }
    out.push(n);
  }
  // 長く使っていない区画の形を捨てる
  function prune(n) {
    if (n.kids) {
      let alive = false;
      for (let k = 0; k < 4; k++) { prune(n.kids[k]); if (n.kids[k].kids || n.kids[k].state !== 0) alive = true; }
      if (!alive && frameNo - n.used > 600) n.kids = null;
    }
    if (n.level > 0 && n.state === 2 && frameNo - n.used > 300) dropMesh(n);
  }

  // ================= 区画の形を作る（Web Worker か、この場で少しずつ） =================
  let workers = [], inflight = new Map(), reqId = 1, useWorkers = false, syncGen = false;
  const WORKER_SRC = function () {
    return 'var PM=(' + window.PLANET_MATH.toString() + ')();var PS={};' +
      'onmessage=function(e){var m=e.data;if(m.init){PS={};for(var k in m.init)PS[k]=PM.prepare(m.init[k]);return;}' +
      'var PP=PS[m.key];if(!PP){postMessage({id:m.id,gen:m.gen,err:1});return;}' +
      'var r=PM.buildChunk(PP,m.face,m.level,m.i,m.j,m.N);var tr=[r.pos.buffer,r.nor.buffer,r.aux.buffer,r.pl.buffer];' +
      'if(r.water)tr.push(r.water.pos.buffer,r.water.aux.buffer,r.water.pl.buffer);postMessage({id:m.id,gen:m.gen,r:r},tr);};';
  };
  function startWorkers() {
    if (workers.length || P.noWorker) return;
    try {
      const url = URL.createObjectURL(new Blob([WORKER_SRC()], { type: 'text/javascript' }));
      const n = Math.max(1, Math.min(3, ((navigator.hardwareConcurrency || 2) / 2) | 0));
      for (let k = 0; k < n; k++) {
        const w = new Worker(url);
        w.onmessage = onResult;
        w.onerror = function (e) { if (e && e.preventDefault) e.preventDefault(); failWorkers(); };
        w.busy = 0;
        workers.push(w);
      }
      useWorkers = true;
    } catch (e) { failWorkers(); }
  }
  function failWorkers() {
    workers.forEach(function (w) { try { w.terminate(); } catch (e) {} });
    workers = []; useWorkers = false; P.noWorker = true;
    inflight.forEach(function (rec) { if (rec.node.state === 1) rec.node.state = 0; });
    inflight.clear();
  }
  function initWorkers() {
    if (!useWorkers) return;
    const init = {};
    P.list.forEach(function (pl) { init[pl.key] = pl.params; });
    workers.forEach(function (w) { w.postMessage({ init: init }); w.busy = 0; });
  }
  function onResult(e) {
    const m = e.data, rec = inflight.get(m.id);
    if (rec) { inflight.delete(m.id); rec.w.busy--; }
    if (!rec || m.gen !== gen || m.err) { if (rec && rec.node.state === 1) rec.node.state = 0; return; }
    finish(rec.node, m.r);
  }
  function geo(pos, nor, aux, pl, r) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    if (nor) g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('aux', new THREE.BufferAttribute(aux, 2));
    g.setAttribute('pl', new THREE.BufferAttribute(pl, 3));
    g.setIndex(sharedIndex);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), r);
    return g;
  }
  function finish(n, r) {
    if (n.state !== 1) return;
    const pl = n.pl;
    n.center = r.center; n.hmin = r.hmin; n.hmax = r.hmax;
    const m = new THREE.Mesh(geo(r.pos, r.nor, r.aux, r.pl, r.radius), pl.mats.terrain);
    m.position.set(r.center[0], r.center[1], r.center[2]);
    m.matrixAutoUpdate = false; m.updateMatrix(); m.visible = false;
    pl.group.add(m);
    n.mesh = m;
    if (r.water && pl.mats.water) {
      const w = new THREE.Mesh(geo(r.water.pos, null, r.water.aux, r.water.pl, r.radius + 50), pl.mats.water);
      w.position.copy(m.position); w.matrixAutoUpdate = false; w.updateMatrix(); w.visible = false; w.renderOrder = 2;
      pl.group.add(w);
      n.water = w;
    }
    n.state = 2;
  }
  function dispatch() {
    wanted.sort(function (a, b) { return a.prio - b.prio; });
    if (useWorkers) {
      let k = 0;
      for (const w of workers) {
        while (w.busy < 3 && k < wanted.length) {
          const n = wanted[k++];
          if (n.state !== 0) continue;
          const id = reqId++;
          n.state = 1; w.busy++;
          inflight.set(id, { node: n, w: w });
          w.postMessage({ id: id, gen: gen, key: n.pl.key, face: n.face, level: n.level, i: n.i, j: n.j, N: N });
        }
      }
    } else {
      // Worker が使えないとき: このフレームに使える時間だけ作る
      const t0 = performance.now(), budget = syncGen ? 1e9 : 7;
      for (let k = 0; k < wanted.length; k++) {
        const n = wanted[k];
        if (n.state !== 0) continue;
        n.state = 1;
        finish(n, PM.buildChunk(n.pl.math, n.face, n.level, n.i, n.j, N));
        if (performance.now() - t0 > budget) break;
      }
    }
    wanted = [];
  }

  // ================= 宙域に入ったとき =================
  P.enterRegion = function (k, sc) {
    if (sc) scene = sc;
    if (!scene) return;
    P.list.forEach(disposePlanet);
    P.list = []; P.region = k; gen++;
    inflight.forEach(function (rec) { rec.w.busy = Math.max(0, rec.w.busy - 1); });
    inflight.clear();
    const defs = CATALOG[k];
    if (!defs) return;
    if (!sharedIndex) {
      sharedIndex = new THREE.BufferAttribute(new Uint16Array(PM.chunkIndex(N)), 1);
      shellGeo = new THREE.SphereGeometry(1, 96, 48);
    }
    P.K = qualityK();
    defs.forEach(function (d, i) { P.list.push(makePlanet(d, i)); });
    startWorkers();
    initWorkers();
    P.tick(true);
    if (P.onEnter) P.onEnter();
  };
  P.active = function () { return P.list.length > 0; };

  // ================= 自転と座標の変換 =================
  //  1フレームに1回（宇宙船の動きを計算する前に）回転を決める。そのフレームの中では同じ回転を使う
  const _q = new THREE.Quaternion(), _y = new THREE.Vector3(0, 1, 0), _mm = new THREE.Matrix4();
  P.tick = function () {
    const days = (COL.save ? COL.save.day : 1) + (COL.clock || 0) / 24;
    P.list.forEach(function (pl) {
      _q.setFromAxisAngle(_y, (pl.def.phase || 0) + TAU * days / pl.def.day);
      pl.q.copy(pl.qTilt).multiply(_q);
      pl.group.quaternion.copy(pl.q);
      _mm.makeRotationFromQuaternion(pl.q);
      const e = _mm.elements;
      pl.m = [e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]];        // 行ごと（PL → RC）
    });
  };
  // PL → RC
  P.toRC = function (pl, p) {
    const m = pl.m, c = pl.center;
    return [c[0] + m[0] * p[0] + m[1] * p[1] + m[2] * p[2], c[1] + m[3] * p[0] + m[4] * p[1] + m[5] * p[2], c[2] + m[6] * p[0] + m[7] * p[1] + m[8] * p[2]];
  };
  P.dirToRC = function (pl, d) {
    const m = pl.m;
    return [m[0] * d[0] + m[1] * d[1] + m[2] * d[2], m[3] * d[0] + m[4] * d[1] + m[5] * d[2], m[6] * d[0] + m[7] * d[1] + m[8] * d[2]];
  };
  P.toPL = function (pl, p) {
    const m = pl.m, x = p[0] - pl.center[0], y = p[1] - pl.center[1], z = p[2] - pl.center[2];
    return [m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z];
  };
  P.dirToPL = function (pl, d) {
    const m = pl.m;
    return [m[0] * d[0] + m[3] * d[1] + m[6] * d[2], m[1] * d[0] + m[4] * d[1] + m[7] * d[2], m[2] * d[0] + m[5] * d[1] + m[8] * d[2]];
  };
  // 一番近い惑星（表面までの距離が近い順）
  P.nearest = function (posRC) {
    let best = null, bd = 1e30;
    P.list.forEach(function (pl) {
      const d = V.len(V.sub(posRC, pl.center));
      if (d - pl.R < bd) { bd = d - pl.R; best = { pl: pl, d: d, alt: d - pl.R }; }
    });
    return best;
  };

  // ================= 地表の高さ（当たり判定） =================
  //  dir: 惑星の座標の単位ベクトル
  P.height = function (pl, dir) { return pl.math.h(dir[0], dir[1], dir[2], 0); };
  // 立てる面（地面か、氷の海）の半径。溶岩と水は立てない（水は泳ぐ）
  P.groundR = function (pl, dir) {
    let h = pl.math.h(dir[0], dir[1], dir[2], 0);
    if (pl.liquid === 'ice' && h < pl.sea) h = pl.sea;
    return pl.R + h;
  };
  // 飛んでいるとき越えなければならない面（水・溶岩の上も）
  P.floorR = function (pl, dir) {
    let h = pl.math.h(dir[0], dir[1], dir[2], 0);
    if (pl.liquid && h < pl.sea) h = pl.sea;
    return pl.R + h;
  };
  P.surface = function (pl, dir) {
    const h = pl.math.h(dir[0], dir[1], dir[2], 0), under = pl.liquid && h < pl.sea;
    return { h: h, water: under && pl.liquid === 'water', lava: under && pl.liquid === 'lava', ice: under && pl.liquid === 'ice', depth: under ? pl.sea - h : 0 };
  };
  // 地面の傾き（法線）。e: 調べる幅 [m]
  P.normalAt = function (pl, dir, e) {
    e = e || 2;
    const up = dir, t1 = V.norm(V.cross(up, Math.abs(up[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), t2 = V.cross(up, t1);
    const R = pl.R, k = e / R;
    const at = function (a, b) { const d = V.norm(V.add(up, V.add(V.mul(t1, a * k), V.mul(t2, b * k)))); return V.mul(d, P.groundR(pl, d)); };
    const pa = at(1, 0), pb = at(-1, 0), pc = at(0, 1), pd = at(0, -1);
    let n = V.norm(V.cross(V.sub(pa, pb), V.sub(pc, pd)));
    if (V.dot(n, up) < 0) n = V.mul(n, -1);
    return n;
  };

  // ================= 大気（JS 版: 機体の照明と、水面に映る空の色に使う） =================
  function chap(X, h, mu) {
    const c = Math.sqrt(X + h);
    if (mu >= 0) return c / (c * mu + 1) * Math.exp(-h);
    const x0 = Math.sqrt(1 - mu * mu) * (X + h), c0 = Math.sqrt(x0);
    return 2 * c0 * Math.exp(Math.min(X - x0, 80)) - c / (1 - c * mu) * Math.exp(-h);
  }
  // 惑星の座標の点 p に届く太陽の光の割合 [r, g, b]
  P.sunTrans = function (pl, p, sunPL) {
    const r = V.len(p), mu = V.dot(p, sunPL) / r, A = pl.T.atmo;
    if (!A) { const k = smooth(-0.012, 0.012, mu); return [k, k, k]; }
    const h = Math.max(r - pl.R0, 0) / A.H, od = A.H * chap(pl.R0 / A.H, h, mu);
    return [Math.exp(-(A.beta[0] + A.mie) * od), Math.exp(-(A.beta[1] + A.mie) * od), Math.exp(-(A.beta[2] + A.mie) * od)];
  };
  // 点 a から向き d を見たときの空の色（散乱光）。地面に当たる向きは、そこまで
  P.skyColor = function (pl, a, d, sunPL, n) {
    const A = pl.T.atmo;
    if (!A) return [0, 0, 0];
    n = n || 6;
    const rsi = function (r) { const b = V.dot(a, d), c = V.dot(a, a) - r * r, h = b * b - c; if (h < 0) return null; const s = Math.sqrt(h); return [-b - s, -b + s]; };
    const ta = rsi(pl.Rv);
    if (!ta) return [0, 0, 0];
    let t0 = Math.max(ta[0], 0), t1 = ta[1];
    const tg = rsi(pl.R0);
    if (tg && tg[0] > 0 && tg[0] < t1) t1 = tg[0];
    if (t1 <= t0) return [0, 0, 0];
    const ds = (t1 - t0) / n, X = pl.R0 / A.H, b = A.beta, m = A.mie;
    let od = 0, s0 = 0, s1 = 0, s2 = 0;
    for (let i = 0; i < n; i++) {
      const p = V.add(a, V.mul(d, t0 + (i + 0.5) * ds)), r = V.len(p), h = Math.max(r - pl.R0, 0) / A.H, rho = Math.exp(-h) * ds;
      od += rho * 0.5;
      const so = A.H * chap(X, h, V.dot(p, sunPL) / r);
      s0 += Math.exp(-(b[0] + m) * (od + so)) * rho; s1 += Math.exp(-(b[1] + m) * (od + so)) * rho; s2 += Math.exp(-(b[2] + m) * (od + so)) * rho;
      od += rho * 0.5;
    }
    const cs = V.dot(d, sunPL), g = A.g, pr = 0.0597 * (1 + cs * cs);
    const pm = 0.1194 * (1 - g * g) * (1 + cs * cs) / ((2 + g * g) * Math.pow(Math.max(1 + g * g - 2 * g * cs, 1e-4), 1.5));
    const sun = A.sun;
    return [1 - Math.exp(-sun * s0 * (b[0] * pr + m * pm)), 1 - Math.exp(-sun * s1 * (b[1] * pr + m * pm)), 1 - Math.exp(-sun * s2 * (b[2] * pr + m * pm))];
  };

  // ================= 毎フレーム（描く前） =================
  // 見せる区画を選んで、前のフレームの区画と入れ替える
  function lod(pl) {
    const out = [];
    for (let k = 0; k < 6; k++) select(pl.roots[k], pl.camPL, pl.camR, out);
    pl.shown.forEach(function (n) { if (n.mesh) n.mesh.visible = false; if (n.water) n.water.visible = false; });
    out.forEach(function (n) { n.mesh.visible = true; if (n.water) n.water.visible = true; });
    pl.shown = out;
  }
  P.camPL = null; P.camPlanet = null;
  // 歩いているときの明かり: 太陽が沈むと自動で点く（js/starship.js のカメラから、見ている向きを渡す）
  P.lampK = 0; P.lampDir = null; P.lampPlanet = null;
  P.setLamp = function (pl, dirRC, dt) {
    let want = 0;
    if (pl && dirRC) {
      const cam = pl.camPL, s = pl.sunPL;
      if (cam && s) want = 1 - smooth(-0.12, 0.02, V.dot(V.norm(cam), s));
      P.lampDir = dirRC;
    }
    P.lampK += (want - P.lampK) * Math.min(1, (dt || 0.016) * 2);
    P.lampPlanet = pl;
  };
  P.preRender = function (camera, dt) {
    if (!P.list.length) return;
    frameNo++;
    const K = qualityK();
    if (K !== P.K) P.K = K;
    const cam = [camera.position.x, camera.position.y, camera.position.z];
    const L = COL.SHIPS.LIGHT[P.region] || COL.SHIPS.LIGHT[0], sun = L.sun;
    const t = performance.now() / 1000 % 3600;
    let inside = null;
    P.list.forEach(function (pl) {
      const c = P.toPL(pl, cam), cr = V.len(c), s = P.dirToPL(pl, sun), U = pl.U;
      pl.camPL = c; pl.camR = cr; pl.sunPL = s;
      U.camPL.value.set(c[0], c[1], c[2]);
      U.sunPL.value.set(s[0], s[1], s[2]);
      const A = pl.T.atmo, sk = A ? A.sun : 1;
      U.sunC.value.set(L.sunC[0] * sk, L.sunC[1] * sk, L.sunC[2] * sk);
      U.anchor.value.set(Math.floor(c[0] / 2048) * 2048, Math.floor(c[1] / 2048) * 2048, Math.floor(c[2] / 2048) * 2048);
      U.time.value = t;
      U.lampOn.value = pl === P.lampPlanet ? P.lampK : 0;
      if (P.lampDir && pl === P.lampPlanet) { const ld = P.dirToPL(pl, P.lampDir); U.lampDir.value.set(ld[0], ld[1], ld[2]); }
      U.cloudT.value = (performance.now() / 1000 * 0.0005 + pl.idx) % TAU;      // 雲がゆっくり流れる
      const dir = V.mul(c, 1 / cr);
      let under = 0;
      if (pl.liquid === 'water' && cr < pl.R + pl.sea + 30) under = cr < pl.R + pl.sea && P.height(pl, dir) < pl.sea ? 1 : 0;
      U.camUnder.value = under;
      if (cr < pl.Rv) inside = pl;
      // 地表の物の光と霞（カメラの所の値で近似する）
      if (cr < pl.R + pl.hMax + 3000) {
        const tr = P.sunTrans(pl, c, s);
        U.sunNear.value.set(L.sunC[0] * tr[0], L.sunC[1] * tr[1], L.sunC[2] * tr[2]);
        if (A) { const rho = Math.exp(-Math.max(cr - pl.R0, 0) / A.H); U.fogB.value.set((A.beta[0] + A.mie) * rho, (A.beta[1] + A.mie) * rho, (A.beta[2] + A.mie) * rho); }
      }
      // 水面に映る空の色（地平線の少し上）。地表の物の霞の色にも使う
      if (cr < pl.Rv * 1.5 && pl.T.atmo && frameNo % 6 === pl.idx % 6) {
        const up = dir, f = V.norm(V.cross(up, Math.abs(up[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
        const sc = P.skyColor(pl, c, V.norm(V.add(f, V.mul(up, 0.25))), s, 5);
        U.skyR.value.set(sc[0] * 1.1 + 0.02, sc[1] * 1.1 + 0.02, sc[2] * 1.1 + 0.03);
      }
      if (frameNo % 60 === pl.idx * 7 % 60) pl.roots.forEach(prune);
    });
    // 細かさ（確認用の ?pgen=sync では、要る区画をこのフレームで全部作る）
    for (let it = 0; it < (syncGen ? 40 : 1); it++) {
      P.list.forEach(lod);
      if (!wanted.length) break;
      dispatch();
    }
    if (P.updateProps) P.list.forEach(function (pl) { P.updateProps(pl, dt); });
    P.camPlanet = inside;
    // 機体（採掘艇・宇宙人の船）の照明: 大気の中では、夕方は赤く、空の色で下から照らされる
    const UL = COL.SHIPS.UL;
    if (inside && UL) {
      const pl = inside, tr = P.sunTrans(pl, pl.camPL, pl.sunPL), up = V.norm(pl.camPL), day = smooth(-0.22, 0.25, V.dot(up, pl.sunPL));
      UL.sunC.value.setRGB(L.sunC[0] * tr[0], L.sunC[1] * tr[1], L.sunC[2] * tr[2]);
      const nc = pl.U.nightC.value;
      UL.ambC.value.setRGB((pl.amb[0] * day + nc.x * (1 - day)) * 0.55, (pl.amb[1] * day + nc.y * (1 - day)) * 0.55, (pl.amb[2] * day + nc.z * (1 - day)) * 0.55);
    }
    // 遠くの母船・隕石は描かない
    const far = V.len(cam) > 70000;
    if (COL.SHIPS.setFieldVisible) COL.SHIPS.setFieldVisible(!far);
    P.nearAquaris = V.len(V.sub(cam, COL.SHIP ? COL.SHIP.P : [0, 0, 0])) < 2200;
  };

  // ================= 描く（遠い順に、距離を区切って何回かに分ける） =================
  const _cc = new THREE.Color();
  P.render = function (renderer, sc, camera) {
    if (!P.list.length || sc !== scene) return false;
    const n0 = camera.near, f0 = camera.far;
    const props = P.list.filter(function (pl) { return pl.props && pl.props.grp.visible; }).map(function (pl) { return pl.props.grp; });
    const cuts = P.nearAquaris ? [n0, 2600, 4e7] : props.length ? [n0, 1000, 12000, 4e7] : [n0, 300, 9000, 4e7];
    const SS = COL.SHIPS, sky = [SS.sky, SS.warpFX];
    P.list.forEach(function (pl) { if (pl.shell) sky.push(pl.shell); });
    const vis = sky.map(function (o) { return o.visible; });
    const bg = sc.background, cc = renderer.getClearColor(_cc).getHex(), ca = renderer.getClearAlpha();
    sc.background = null;
    renderer.autoClear = false;
    renderer.info.autoReset = false; renderer.info.reset();
    renderer.setRenderTarget(null);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, true);
    for (let k = cuts.length - 2; k >= 0; k--) {
      const a = cuts[k], b = cuts[k + 1];
      if (b <= n0 * 1.01) continue;
      camera.near = Math.max(a, n0); camera.far = b; camera.updateProjectionMatrix();
      const farPass = k === cuts.length - 2;
      for (let s = 0; s < sky.length; s++) sky[s].visible = farPass && vis[s];
      for (let s = 0; s < props.length; s++) props[s].visible = k === 0;
      renderer.render(sc, camera);
      if (k > 0) renderer.clearDepth();
    }
    for (let s = 0; s < sky.length; s++) sky[s].visible = vis[s];
    for (let s = 0; s < props.length; s++) props[s].visible = true;
    camera.near = n0; camera.far = f0; camera.updateProjectionMatrix();
    sc.background = bg;
    renderer.setClearColor(cc, ca);
    renderer.autoClear = true;
    return true;
  };
  COL.planetRender = function (renderer, sc, camera) { return P.render(renderer, sc, camera); };

  // 確認用: その場で全部作る（画面写真を撮るとき。?pgen=sync）
  P.setSync = function (on) { syncGen = !!on; if (on) { P.noWorker = true; failWorkers(); } };
  P.pending = function () { return wanted.length + inflight.size; };
  P.debugStats = function () {
    const s = { planets: P.list.length, shown: 0, inflight: inflight.size, workers: workers.length };
    P.list.forEach(function (pl) { s.shown += pl.shown.length; });
    return s;
  };
})();
