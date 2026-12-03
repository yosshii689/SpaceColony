// お金・鉱石の値段・保存（描画に依存しない部分は Node でも動く）
//  - 稼ぎ方: 宇宙港の採掘船で隕石から鉱石を採り、宇宙港へ戻ると売れる
//  - 使い道: 陸地A・港町の売地に豪邸を建てる
(function (g) {
  'use strict';
  const COL = g.COL = g.COL || {};

  // ---- 値段の設定（ここを変えれば稼ぐ速さが変わる） ----
  //  ふつうの鉱石で満載にすると約 200万 Cr（豪邸の約 20% → 5往復ほどで買える）
  //  レア鉱石は 5回に1回ほどの出航でだけ現れ、1個で豪邸の 80%
  const ECON = COL.ECON = {
    PRICE: 10000000,            // 豪邸の値段 [Cr]
    HOLD: 10,                   // 採掘船に積める鉱石の数
    RARE_CHANCE: 0.2,           // 1回の出航でレア隕石が現れる確率
    RARE: { id: 'rare', name: '星光石', value: 8000000, col: [0.75, 0.45, 1.0] },
    // w: 隕石がその鉱石である割合
    ORES: [
      { id: 'iron',     name: '鉄鉱石',   value: 160000, w: 0.45, col: [0.62, 0.36, 0.26] },
      { id: 'nickel',   name: 'ニッケル', value: 200000, w: 0.30, col: [0.62, 0.66, 0.60] },
      { id: 'titanium', name: 'チタン',   value: 240000, w: 0.18, col: [0.45, 0.62, 0.80] },
      { id: 'platinum', name: '白金',     value: 300000, w: 0.07, col: [0.95, 0.93, 0.80] },
    ],
  };
  // 0〜1 の乱数 v から鉱石の種類（ORES の番号）を選ぶ
  COL.pickOre = function (v) {
    for (let k = 0; k < ECON.ORES.length; k++) { if (v < ECON.ORES[k].w) return k; v -= ECON.ORES[k].w; }
    return 0;
  };
  // 積み荷 { counts: [鉱石ごとの数], rare: レア鉱石を持っているか } の売値
  COL.cargoValue = function (cargo) {
    let s = cargo.rare ? ECON.RARE.value : 0;
    for (let k = 0; k < ECON.ORES.length; k++) s += (cargo.counts[k] || 0) * ECON.ORES[k].value;
    return s;
  };
  COL.cargoCount = function (cargo) {
    let n = 0;
    for (let k = 0; k < ECON.ORES.length; k++) n += cargo.counts[k] || 0;
    return n;
  };
  COL.newCargo = function () { return { counts: ECON.ORES.map(function () { return 0; }), rare: false }; };
  // ---- 宇宙船アクアリス号（js/starship.js）の値段と、ワープで行ける宙域 ----
  //  船 3,000万 → ワープドライブ 1,000万（これが無いと他の宙域へ行けない）→ 光るレアクラゲ 1億
  //  宙域では 2階の格納庫から採掘艇で出て掘り、母船へ戻ると貨物室へ移す。コロニーのドックに入港すると全部売れる
  ECON.SHIP_PRICE = 30000000;
  ECON.WARP_PRICE = 10000000;
  ECON.JELLY_PRICE = 100000000;
  // テトトリ屋さん（js/mino.js）: レベルごとの、クリアまでに消す行の数・1段落ちる秒数・クリアの賞金 [Cr]
  ECON.MINO = [
    { lines: 6, every: 0.90, reward: 10000 },
    { lines: 8, every: 0.75, reward: 20000 },
    { lines: 10, every: 0.62, reward: 30000 },
    { lines: 12, every: 0.50, reward: 50000 },
    { lines: 14, every: 0.40, reward: 80000 },
    { lines: 16, every: 0.31, reward: 130000 },
    { lines: 18, every: 0.24, reward: 220000 },
    { lines: 20, every: 0.18, reward: 360000 },
    { lines: 22, every: 0.13, reward: 600000 },
    { lines: 25, every: 0.09, reward: 1000000 },
  ];
  ECON.CRAFT_HOLD = 20;          // 大型重採掘艦に1回で積める数（レアは数えない）
  ECON.SHIP_HOLD = 30;           // 母船の貨物室に入る数（レアは数えない）
  // enemies: 現れる宇宙人の船の数, hp: 敵1機を落とすのに要る命中数, dmg: 敵の弾1発で減るシールド, bounty: 1機落とした報酬
  ECON.REGIONS = [
    { id: 'colony', name: 'コロニー周辺', desc: 'ふるさとのスペースコロニー。ドックに入港すると貨物室の採掘物が売れます', fuel: 0, enemies: 0, ores: [], rare: null },
    { id: 'ring', name: '環の巨大ガス惑星', desc: '空の半分をおおう縞模様の惑星と、氷の環。敵はいません', fuel: 100000, enemies: 0,
      rock: [0.70, 0.80, 0.90],
      ores: [{ id: 'ice', name: '氷結晶', value: 150000, w: 0.65, col: [0.55, 0.85, 1.0] },
             { id: 'he3', name: 'ヘリウム3結晶', value: 250000, w: 0.35, col: [1.0, 0.85, 0.35] }],
      rare: { id: 'rainbowIce', name: '虹氷', value: 2000000, col: [0.6, 1.0, 0.8] } },
    { id: 'nebula', name: '虹色の星雲', desc: '色とりどりのガスの雲の中。星が生まれる場所です。敵はいません', fuel: 300000, enemies: 0,
      rock: [0.30, 0.24, 0.34],
      ores: [{ id: 'nebCrystal', name: '星雲結晶', value: 400000, w: 0.6, col: [1.0, 0.45, 0.85] },
             { id: 'gasCore', name: '輝くガス核', value: 600000, w: 0.4, col: [0.35, 1.0, 0.9] }],
      rare: { id: 'starEgg', name: '星の卵', value: 5000000, col: [1.0, 0.95, 0.6] } },
    { id: 'pulsar', name: '中性子星', desc: '青白く光る星が光線を回しています。宇宙人の船が見張っています（2機）', fuel: 600000, enemies: 2, hp: 4, dmg: 7, bounty: 300000,
      rock: [0.26, 0.27, 0.30],
      ores: [{ id: 'heavy', name: '超重元素', value: 800000, w: 0.6, col: [0.45, 0.65, 1.0] },
             { id: 'nIron', name: '中性子鉄', value: 1100000, w: 0.4, col: [0.85, 0.9, 1.0] }],
      rare: { id: 'pulsarGem', name: 'パルサー結晶', value: 10000000, col: [0.5, 0.8, 1.0] } },
    { id: 'wreck', name: '古代の難破船の墓場', desc: '大昔の巨大な船の残骸が漂う宙域。宇宙人の船が3機います', fuel: 1000000, enemies: 3, hp: 5, dmg: 9, bounty: 500000,
      rock: [0.36, 0.26, 0.20],
      ores: [{ id: 'alloy', name: '古代合金', value: 1300000, w: 0.6, col: [1.0, 0.65, 0.25] },
             { id: 'relic', name: '古代遺物', value: 1800000, w: 0.4, col: [0.4, 1.0, 0.5] }],
      rare: { id: 'ancientCore', name: '古代のコア', value: 15000000, col: [1.0, 0.4, 0.3] } },
    { id: 'blackhole', name: 'ブラックホールの縁', desc: '光がゆがむ円盤のそば。いちばん危険で、いちばん珍しい物が採れます。宇宙人の船が4機', fuel: 1500000, enemies: 4, hp: 6, dmg: 11, bounty: 800000,
      rock: [0.10, 0.10, 0.12],
      ores: [{ id: 'darkMatter', name: '暗黒物質結晶', value: 2200000, w: 0.6, col: [0.7, 0.35, 1.0] },
             { id: 'spacetime', name: '時空結晶', value: 3000000, w: 0.4, col: [1.0, 1.0, 1.0] }],
      rare: { id: 'horizon', name: '事象の地平の欠片', value: 25000000, col: [1.0, 0.55, 0.15] } },
  ];
  // 採掘物の id → { name, value }
  ECON.ITEMS = {};
  ECON.REGIONS.forEach(function (R) {
    R.ores.forEach(function (o) { ECON.ITEMS[o.id] = { name: o.name, value: o.value, rare: false }; });
    if (R.rare) ECON.ITEMS[R.rare.id] = { name: R.rare.name, value: R.rare.value, rare: true };
  });
  // 宙域 R の隕石の鉱石を、0〜1 の乱数 v から選ぶ（ores の番号）
  COL.pickRegionOre = function (R, v) {
    for (let k = 0; k < R.ores.length; k++) { if (v < R.ores[k].w) return k; v -= R.ores[k].w; }
    return 0;
  };
  // 採掘物の入れ物は { id: 個数 }。売値と、数（レアは数えない）
  COL.holdValue = function (h) {
    let s = 0;
    for (const id in h) if (ECON.ITEMS[id]) s += ECON.ITEMS[id].value * (h[id] | 0);
    return s;
  };
  COL.holdCount = function (h) {
    let n = 0;
    for (const id in h) if (ECON.ITEMS[id] && !ECON.ITEMS[id].rare) n += h[id] | 0;
    return n;
  };
  // 採掘艇の積み荷 from を母船の貨物室 to へ移す。入りきらない分は捨てる。戻り値: 捨てた数
  COL.holdMove = function (from, to) {
    let lost = 0;
    for (const id in from) {
      const it = ECON.ITEMS[id];
      if (!it) continue;
      let n = from[id] | 0;
      if (!it.rare) { const room = Math.max(0, ECON.SHIP_HOLD - COL.holdCount(to)); if (n > room) { lost += n - room; n = room; } }
      if (n > 0) to[id] = (to[id] | 0) + n;
    }
    return lost;
  };
  // 金額の表示（3桁ごとの区切り）
  COL.fmtCr = function (n) {
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + ' Cr';
  };

  // ---- 保存（ブラウザの localStorage）。プレイヤーごとに別のセーブデータ ----
  //  colSaves1 = { slots: [セーブデータ, …] }。セーブデータは id・名前・モードと、所持金などの中身
  //  （以前の1人ぶんの保存 colSave1 があれば、最初に「これまでのデータ」として取り込む）
  const KEY = 'colSaves1', KEY_OLD = 'colSave1', LAMPS = 10;
  const fresh = function () {
    const lamps = [];
    for (let k = 0; k < LAMPS; k++) lamps.push(k === 0 ? 1 : 0);      // 最初は居間だけ点いている
    return { id: '', name: '', dev: false, created: 0, updated: 0,
             money: 0, owned: false, trips: 0, day: 1, lamps: lamps, clock: 10, pos: null, hotelPaid: false, hotelVisited: false,
             shipOwned: false, warpOwned: false, jelly: false, shipHold: {}, shipAt: null, planetsVisited: {},
             minoClear: 0, minoHi: 0 };                                  // テトトリ屋さん: クリアしたレベル（1つずつのビット）・一番の得点
  };
  const num = function (v, d) { return typeof v === 'number' && isFinite(v) ? v : d; };
  const vec3 = function (a) { return Array.isArray(a) && a.length === 3 && a.every(function (v) { return typeof v === 'number' && isFinite(v); }); };
  // 読み込んだ値を確かめて、足りない所は初期値で埋める
  function clean(d) {
    if (!d || typeof d !== 'object') return null;
    const s = fresh();
    s.id = String(d.id || ''); s.name = String(d.name || '').slice(0, 20); s.dev = !!d.dev;
    s.created = num(d.created, 0); s.updated = num(d.updated, 0);
    s.money = Math.max(0, num(d.money, 0)); s.owned = !!d.owned; s.hotelPaid = !!d.hotelPaid; s.hotelVisited = !!d.hotelVisited || s.hotelPaid;
    s.trips = d.trips | 0; s.day = Math.max(1, d.day | 0);
    if (Array.isArray(d.lamps)) for (let k = 0; k < LAMPS; k++) s.lamps[k] = d.lamps[k] ? 1 : 0;
    s.clock = ((num(d.clock, 10) % 24) + 24) % 24;
    if (d.pos && vec3(d.pos.p) && vec3(d.pos.f)) s.pos = { p: d.pos.p.slice(), f: d.pos.f.slice(), pitch: num(d.pos.pitch, 0), fly: !!d.pos.fly };
    // 宇宙船: 持っている物と、貨物室の中身、船に乗ったまま保存したときの様子
    s.shipOwned = !!d.shipOwned; s.warpOwned = !!d.warpOwned && s.shipOwned; s.jelly = !!d.jelly && s.shipOwned;
    if (d.shipHold && typeof d.shipHold === 'object') for (const id in d.shipHold) if (ECON.ITEMS[id] && (d.shipHold[id] | 0) > 0) s.shipHold[id] = d.shipHold[id] | 0;
    // 降り立ったことのある惑星（'宙域:番号' → 1）
    if (d.planetsVisited && typeof d.planetsVisited === 'object') for (const k in d.planetsVisited) if (/^\d+:\d+$/.test(k)) s.planetsVisited[k] = 1;
    s.minoClear = (d.minoClear | 0) & 1023; s.minoHi = Math.max(0, num(d.minoHi, 0));
    const a = d.shipAt;
    if (s.shipOwned && a && typeof a === 'object' && vec3(a.w) && vec3(a.P) && Array.isArray(a.q) && a.q.length === 4) {
      const reg = Math.max(0, Math.min(ECON.REGIONS.length - 1, a.region | 0));
      s.shipAt = { region: reg, docked: !!a.docked && reg === 0, w: a.w.slice(), yaw: num(a.yaw, 0), pitch: num(a.pitch, 0),
                   P: a.P.slice(), q: a.q.map(function (v) { return num(v, 0); }), seed: a.seed >>> 0 };
    }
    return s;
  }
  const newId = function () { return 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36); };
  function readAll() {
    let all = null;
    try { all = JSON.parse(g.localStorage.getItem(KEY) || 'null'); } catch (e) {}
    if (!all || !Array.isArray(all.slots)) all = { slots: [] };
    all.slots = all.slots.map(clean).filter(function (s) { return s && s.id; });
    // 以前の保存を取り込む（一度だけ）
    try {
      const old = JSON.parse(g.localStorage.getItem(KEY_OLD) || 'null');
      if (old && typeof old.money === 'number') {
        const s = clean(old);
        s.id = newId(); s.name = 'これまでのデータ'; s.dev = true; s.created = s.updated = Date.now();
        all.slots.push(s);
        g.localStorage.setItem(KEY, JSON.stringify(all));
        g.localStorage.removeItem(KEY_OLD);
      }
    } catch (e) {}
    return all;
  }
  function writeAll(all) {
    try { g.localStorage.setItem(KEY, JSON.stringify(all)); return true; } catch (e) { return false; }
  }

  COL.save = fresh();
  COL.saveId = null;                  // 今使っているセーブデータ（null なら保存しない: 確認用の起動など）
  COL.loadSave = function () { COL.save = fresh(); COL.saveId = null; return COL.save; };
  // セーブデータの一覧（最近遊んだ順）
  COL.listSaves = function () {
    return readAll().slots.sort(function (a, b) { return b.updated - a.updated; });
  };
  // あたらしく始める: 何も持っていない状態のセーブデータを作って、それを使う
  COL.newSave = function (name, dev) {
    const all = readAll(), s = fresh();
    s.id = newId(); s.name = String(name || '').trim().slice(0, 20) || 'プレイヤー' + (all.slots.length + 1);
    s.dev = !!dev; s.created = s.updated = Date.now();
    all.slots.push(s);
    writeAll(all);
    COL.save = s; COL.saveId = s.id;
    return s;
  };
  // 続きから始める
  COL.useSave = function (id) {
    const s = readAll().slots.find(function (x) { return x.id === id; });
    if (!s) return null;
    COL.save = s; COL.saveId = id;
    return s;
  };
  COL.deleteSave = function (id) {
    const all = readAll();
    all.slots = all.slots.filter(function (x) { return x.id !== id; });
    writeAll(all);
  };
  COL.storeSave = function () {
    if (!COL.saveId) return false;
    const all = readAll(), k = all.slots.findIndex(function (x) { return x.id === COL.saveId; });
    COL.save.id = COL.saveId; COL.save.updated = Date.now();
    if (k >= 0) all.slots[k] = COL.save; else all.slots.push(COL.save);      // 別の画面で消されていても残す
    return writeAll(all);
  };

  // ---- 時刻を飛ばす（眠る・モノレールの早送り） ----
  //  h 時にする。0時をまたいだら日付を進める
  COL.setClock = function (h) {
    h = ((h % 24) + 24) % 24;
    if (h < COL.clock) { COL.save.day++; COL.storeSave(); }
    COL.clock = h;
  };
  // 画面を暗くしてから fn を実行し、また明るくする（暗転中は true を返す）
  let fading = false;
  COL.isFading = function () { return fading; };
  COL.fadeThen = function (fn, hold) {
    if (fading || !g.document) return false;
    const el = g.document.getElementById('fade');
    fading = true;
    el.style.opacity = '1';
    setTimeout(function () {
      try { fn(); } catch (e) { console.error(e); }
      setTimeout(function () { el.style.opacity = '0'; fading = false; }, hold || 400);
    }, 1150);
    return true;
  };

  // ---- 画面中央のお知らせ（数秒で消える） ----
  let toastT = 0;
  COL.toast = function (text, seconds) {
    if (!g.document) return;
    const el = g.document.getElementById('toast');
    if (!el) return;
    el.textContent = text;
    el.style.opacity = '1';
    toastT = seconds || 4;
  };
  COL.updateToast = function (dt) {
    if (toastT <= 0) return;
    toastT -= dt;
    if (toastT <= 0) g.document.getElementById('toast').style.opacity = '0';
  };
})(typeof window !== 'undefined' ? window : globalThis);
