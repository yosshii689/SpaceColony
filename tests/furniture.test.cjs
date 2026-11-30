// 家具（Blender で作った形）を読んで並べる仕組みを Node で確かめる:  node tests/furniture.test.cjs
const path = require('path');
globalThis.self = globalThis; globalThis.window = globalThis;
globalThis.atob = globalThis.atob || function (s) { return Buffer.from(s, 'base64').toString('binary'); };
globalThis.THREE = require(path.join(__dirname, '..', 'vendor', 'three.min.js'));
require(path.join(__dirname, '..', 'js', 'core.js'));
require(path.join(__dirname, '..', 'js', 'furniture_data.js'));
require(path.join(__dirname, '..', 'js', 'furniture.js'));
const F = globalThis.COL.FURN;
let fail = 0;
function ok(name, cond, info) {
  if (!cond) fail++;
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined ? '  (' + info + ')' : ''));
}

const names = F.names();
ok('家具の形がたくさんある', names.length >= 50, names.length + ' 種類');
// どの形も読めて、法線は長さ 1、三角形の番号は頂点の数の中、材料の役にはパレットの色がある
let bad = [];
names.forEach(function (n) {
  const bag = new F.Bag(F.PAL_HOME, 'iparm');
  bag.put(n, 0, 0, 0, 0);
  const g = bag.build(), P = g.attributes.position, N = g.attributes.normal, I = g.index;
  let nmax = 0, imax = 0;
  for (let i = 0; i < N.count; i++) nmax = Math.max(nmax, Math.abs(Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) - 1));
  for (let i = 0; i < I.count; i++) imax = Math.max(imax, I.getX(i));
  const data = window.COL_FURN_DATA[n];
  const noPal = data.slots.filter(function (s) { return !F.PAL_HOME[s] || !F.PAL_SHIP[s]; });
  if (nmax > 0.02 || imax >= P.count || noPal.length) bad.push(n + (noPal.length ? ' 色なし:' + noPal : ''));
});
ok('どの形も正しく読める', bad.length === 0, bad.join(', '));

// 床に置く物は床（y = 0）から立っている。天井から下げる物と壁に掛ける物は除く
const hang = { pendant: 1, chandelierS: 1, tv: 1, artFrame: 1, computer: 1, espresso: 1, plantSmall: 1, vaseFlowers: 1, vanity: 1, wallSconce: 1, shipWheel: 1 };   // vanity: 壁に付ける浮いた洗面台、wallSconce・shipWheel: 壁に掛ける
const floating = names.filter(function (n) { const b = window.COL_FURN_DATA[n].b; return !hang[n] && Math.abs(b[1]) > 0.025; });
ok('床に置く物は床から立つ', floating.length === 0, floating.join(', '));

// 置いた位置・向き・大きさが、当たり判定の箱と目じるしの点に反映される
const bx = F.boxes('sofa', 10, 2, 5, Math.PI / 2);
ok('ソファを 90° 回すと、奥行きが x 方向になる', bx.length > 0 && Math.abs((bx[0][1] - bx[0][0]) - 0.95) < 0.05 && Math.abs((bx[0][5] - bx[0][4]) - 2.3) < 0.05,
  bx[0].map(function (v) { return v.toFixed(2); }).join(','));
ok('当たり判定の高さは置いた床から', Math.abs(bx[0][2] - 2) < 1e-6);
const scr = F.anchor('tv', 'screen', 0, 1.5, 0, Math.PI, 2);
ok('テレビの画面: 2倍の大きさ・後ろ向きなら -z の側に出る', scr && Math.abs(scr[3] - 2.84) < 0.01 && Math.abs(scr[4] - 1.6) < 0.01 && scr[2] < 0, scr && scr.map(function (v) { return v.toFixed(3); }).join(','));

// まとめた形: 頂点の数は足し算、色は陰りで暗くなっても 0 以上
const bag = new F.Bag(F.PAL_SHIP, 'sty');
bag.put('bed', 0, 0, 0, 0); bag.put('piano', 5, 0, 0, 1); bag.put('bookshelf', -5, 0, 0, 0, { pal: { wood: [0.5, 0.3, 0.2, 7] } });
const g = bag.build(), C = g.attributes.color;
let cmin = 1e9;
for (let i = 0; i < C.count * 3; i++) cmin = Math.min(cmin, C.array[i]);
ok('3つまとめて1つの形にできる', g.attributes.sty.count === g.attributes.position.count && g.index.count % 3 === 0, g.attributes.position.count + ' 頂点');
ok('色は 0 以上', cmin >= 0, cmin.toFixed(3));

console.log(fail ? '\n' + fail + ' 件 失敗' : '\nすべて成功');
process.exit(fail ? 1 : 0);
