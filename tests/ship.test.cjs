// 宇宙船アクアリス号の形と当たり判定を Node で確かめる:  node tests/ship.test.cjs
//  （three.js を読み、ブラウザの window と描画の部品だけまねる）
const path = require('path');
globalThis.self = globalThis; globalThis.window = globalThis;
globalThis.THREE = require(path.join(__dirname, '..', 'vendor', 'three.min.js'));
require(path.join(__dirname, '..', 'js', 'core.js'));
const COL = globalThis.COL;
COL.GL = COL.GL || { CAUSTIC: '', FS_HEAD: '', NOISE2: '' };
require(path.join(__dirname, '..', 'js', 'ship_build.js'));
const SK = COL.SHIPK;
let fail = 0;
function ok(name, cond, info) {
  if (!cond) fail++;
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined ? '  (' + info + ')' : ''));
}

// 本体の部屋（1階・2階の床と天井の端）は、外の殻の内側に外板の厚さ以上の余裕がある
let worst = 1e9, wp = null;
for (let z = SK.IN_Z; z < SK.Z1_END; z += 2) for (const y of [SK.FL1, SK.CE1, SK.FL2, Math.min(SK.CE2, SK.deckTop(z))]) {
  const x = SK.xIn(y, z);
  if (x <= 0) continue;
  const yc = SK.centerY(z), r = SK.hullR(Math.atan2(x, y - yc), z), m = r - Math.hypot(x, y - yc);
  if (m < worst) { worst = m; wp = [x.toFixed(1), y.toFixed(1), z]; }
}
ok('部屋の壁は外の殻の内側', worst > 0.8, worst.toFixed(2) + ' m at ' + wp);

// ガラスの所では、外の殻はガラスの球そのもの（中から見る球と外から見る殻がずれない）
let gw = 0;
for (let z = -130; z < 38; z += 1) for (let t = 0; t < 360; t += 3) {
  const th = t * Math.PI / 180, yc = SK.centerY(z), r = SK.hullR(th, z), x = r * Math.sin(th), y = yc + r * Math.cos(th);
  if (SK.glassG(x, y, z) > 0.45) gw = Math.max(gw, Math.abs(Math.sqrt(SK.domeVal(x, y, z, 0)) - 1) * SK.SB);
}
ok('ガラスの所の殻は球の上', gw < 0.6, gw.toFixed(3) + ' m');

// ガラスと金属: ビーチの下は金属、深い海の底はガラス、球の上の大部分はガラス、本体の上は金属
const bottom = function (z) { return SK.shellLow(0, z); };
ok('ビーチの下は金属', SK.glassG(0, bottom(30), 30) < 0);
ok('深い海の底はガラス', SK.glassG(0, bottom(-60), -60) > 0);
ok('球のてっぺんはガラス', SK.glassG(0, SK.SYC + SK.SB, SK.SZC) > 0);
ok('本体の屋根は金属', SK.glassG(0, SK.bodyT(100), 100) < 0);

// 外から船体にめり込まない（本体・ガラスの球・エンジン）
const p1 = [0, 10, 100], p2 = [0, 10, -40], p3 = [SK.ENG.x, SK.ENG.y, 100];
ok('本体の中の点は外へ押し出される', SK.hullPush(p1, 1) && !SK.hullPush(p1.slice(), 0.5));
ok('ガラスの球の中の点も外へ', SK.hullPush(p2, 1) && !SK.hullPush(p2.slice(), 0.5));
ok('エンジンの中も外へ', SK.hullPush(p3, 1));
ok('遠い点はそのまま', !SK.hullPush([0, 300, 0], 1));

// 歩くための形
ok('ドアの前の砂は 1階の床と同じ高さ', Math.abs(SK.floorY(0, SK.DOOR_Z - 0.5) - SK.FL1) < 0.01);
ok('吹き抜けは大広間だけ', SK.holeAt(0, 50) && !SK.holeAt(0, 70) && !SK.holeAt(20, 50) && !SK.holeAt(0, 30));
ok('1階・2階の歩ける幅', SK.deckHalf(1, 100) > 50 && SK.deckHalf(2, 100) > 50 && SK.deckHalf(2, SK.Z2_END - 1) > 3 && SK.deckHalf(1, SK.Z1_END + 1) === 0,
   [SK.deckHalf(1, 100), SK.deckHalf(2, 100), SK.deckHalf(2, SK.Z2_END - 1)].map(function (v) { return v.toFixed(1); }).join(' / '));
ok('ブリッジの天井（ガラスの屋根）は頭より上', SK.deckTop(200) - SK.FL2 > 2.3 && SK.deckTop(SK.Z2_END) - SK.FL2 > 2.3);
ok('船の中かどうか', SK.insideShip(0, 5, 0) && SK.insideShip(0, 5, 100) && !SK.insideShip(0, 60, 100) && !SK.insideShip(0, 5, -200));

console.log(fail ? '\n' + fail + ' 件 失敗' : '\nすべて成功');
process.exitCode = fail ? 1 : 0;
