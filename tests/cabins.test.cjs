// 宇宙船の2階の乗員の個室と船長室を Node で確かめる:  node tests/cabins.test.cjs
//  （船を組み立てて、部屋の数・家具が外板の内側にあるか・エレベーターから各部屋のベッドとテレビまで歩いて行けるかを見る）
const path = require('path');
globalThis.self = globalThis; globalThis.window = globalThis;
globalThis.atob = globalThis.atob || function (s) { return Buffer.from(s, 'base64').toString('binary'); };
globalThis.THREE = require(path.join(__dirname, '..', 'vendor', 'three.min.js'));
require(path.join(__dirname, '..', 'js', 'core.js'));
const COL = globalThis.COL;
COL.GL = COL.GL || { CAUSTIC: '', FS_HEAD: '', NOISE2: '' };
require(path.join(__dirname, '..', 'js', 'furniture_data.js'));
require(path.join(__dirname, '..', 'js', 'furniture.js'));
require(path.join(__dirname, '..', 'js', 'ship_build.js'));
const SK = COL.SHIPK;
SK.build();
let fail = 0;
function ok(name, cond, info) {
  if (!cond) fail++;
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined ? '  (' + info + ')' : ''));
}

const cabins = SK.rooms.filter(function (r) { return r.id.indexOf('cab') === 0; }), suite = SK.rooms.find(function (r) { return r.id === 'suite'; });
ok('乗員の個室が 12 室と船長室', cabins.length === 12 && !!suite, cabins.length + ' 室');
ok('部屋ごとに戸がある', SK.rooms.every(function (r) { return r.doors.length === 1; }));
ok('部屋は重ならない', SK.rooms.every(function (a, i) {
  return SK.rooms.every(function (b, j) { return i === j || a.x1 <= b.x0 || b.x1 <= a.x0 || a.z1 <= b.z0 || b.z1 <= a.z0; });
}));
const inRoom = function (r, x, z) { return x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1; };
ok('部屋ごとにベッドとテレビ', SK.rooms.every(function (r) {
  const sp = SK.spots.filter(function (s) { return s.deck === 2 && inRoom(r, s.p[0], s.p[2]); });
  return sp.some(function (s) { return s.id === 'bed'; }) && sp.some(function (s) { return s.id === 'tv'; });
}));
ok('部屋のテレビの画面', SK.rooms.every(function (r) { return SK.tvList.some(function (t) { return t.a && inRoom(r, t.a[0], t.a[2]); }); }));

// 2階の当たり判定の箱は、その高さで外板の内側（窓ぎわの家具が外板にめり込まない）
const L2 = SK.solids[2], FL2 = SK.FL2;
let worst = 1e9, wb = null;
L2.forEach(function (s) {
  if (s.y1 - s.y0 > 7.5) return;                                    // 外板まで届く壁は除く
  const top = Math.min(s.y1, FL2 + 2.2), ax = Math.max(Math.abs(s.x0), Math.abs(s.x1));
  for (const z of [s.z0, s.z1]) { const m = SK.xIn(top, z) - ax; if (m < worst) { worst = m; wb = s; } }
});
ok('2階の家具は外板の内側', worst > 0.02, worst.toFixed(2) + ' m' + (wb ? ' at x ' + wb.x0.toFixed(1) + '..' + wb.x1.toFixed(1) + ' z ' + wb.z0.toFixed(1) : ''));

// エレベーターの前から 0.25m の格子で歩ける所を広げ、各部屋のベッドとテレビの前まで行けるか（人の半径 0.35m、ひざより高い物はぶつかる）
const G = 0.25, X0 = -66, Z0 = SK.IN_Z, NX = Math.ceil(132 / G), NZ = Math.ceil((SK.Z2_END - Z0) / G);
const blocked = new Uint8Array(NX * NZ);
for (let j = 0; j < NZ; j++) {
  const z = Z0 + (j + 0.5) * G, hw = SK.deckHalf(2, z) - 0.45;
  for (let i = 0; i < NX; i++) {
    const x = X0 + (i + 0.5) * G;
    if (Math.abs(x) > hw || SK.holeAt(x, z)) blocked[j * NX + i] = 1;
  }
}
L2.forEach(function (s) {
  if (s.y1 <= FL2 + 0.6 || s.y0 >= FL2 + 1.8) return;
  const i0 = Math.max(0, Math.floor((s.x0 - 0.35 - X0) / G)), i1 = Math.min(NX - 1, Math.floor((s.x1 + 0.35 - X0) / G));
  const j0 = Math.max(0, Math.floor((s.z0 - 0.35 - Z0) / G)), j1 = Math.min(NZ - 1, Math.floor((s.z1 + 0.35 - Z0) / G));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) blocked[j * NX + i] = 1;
});
const seen = new Uint8Array(NX * NZ), cell = function (x, z) { return Math.floor((z - Z0) / G) * NX + Math.floor((x - X0) / G); };
const el = SK.spots.find(function (s) { return s.id === 'elev' && s.deck === 2; });
const q = [cell(el.p[0], el.p[2])];
seen[q[0]] = 1;
while (q.length) {
  const c = q.pop(), i = c % NX, j = (c - i) / NX;
  [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
    const ii = i + d[0], jj = j + d[1];
    if (ii < 0 || jj < 0 || ii >= NX || jj >= NZ) return;
    const k = jj * NX + ii;
    if (!seen[k] && !blocked[k]) { seen[k] = 1; q.push(k); }
  });
}
// 使う場所（半径 r の中のどこか）まで行けるか
const reach = function (s) {
  for (let dz = -s.r; dz <= s.r; dz += G) for (let dx = -s.r; dx <= s.r; dx += G) {
    if (dx * dx + dz * dz > s.r * s.r) continue;
    const k = cell(s.p[0] + dx, s.p[2] + dz);
    if (k >= 0 && k < seen.length && seen[k]) return true;
  }
  return false;
};
const far = SK.spots.filter(function (s) { return s.deck === 2 && (s.id === 'bed' || s.id === 'tv') && !reach(s); });
ok('エレベーターから各部屋のベッドとテレビまで歩いて行ける', far.length === 0, far.map(function (s) { return s.id + '@' + s.p[0].toFixed(1) + ',' + s.p[2].toFixed(1); }).join(' '));
// 部屋の中の床の、行ける所の広さ（家具で埋まっていない）
const open = SK.rooms.map(function (r) {
  let n = 0;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) if (seen[j * NX + i] && inRoom(r, X0 + (i + 0.5) * G, Z0 + (j + 0.5) * G)) n++;
  return n * G * G;
});
ok('部屋の中に歩ける床がある', open.every(function (a) { return a > 40; }), open.map(function (a) { return a.toFixed(0); }).join(' ') + ' m²');

console.log(fail ? '\n' + fail + ' 件 失敗' : '\nすべて成功');
process.exitCode = fail ? 1 : 0;
