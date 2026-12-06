// 母船の大型重採掘艦（Blender 生成 js/craft_data.js・格納庫への収まり・性能強化）を Node で確かめる:  node tests/craft.test.cjs
const path = require('path');
globalThis.self = globalThis; globalThis.window = globalThis;
globalThis.THREE = require(path.join(__dirname, '..', 'vendor', 'three.min.js'));
require(path.join(__dirname, '..', 'js', 'core.js'));
require(path.join(__dirname, '..', 'js', 'game.js'));
const COL = globalThis.COL;
COL.GL = COL.GL || { CAUSTIC: '', FS_HEAD: '', NOISE2: '' };
COL.SHIPS = { rocks: [], LIGHT: [0, 1, 2, 3, 4, 5].map(function () { return { sun: [0, 0, -1], sunC: [1, 1, 1], amb: [0.1, 0.1, 0.1] }; }) };
COL.SHIP = { P: [0, 0, 0] };
COL.getQuality = function () { return 2; };
require(path.join(__dirname, '..', 'js', 'craft_data.js'));
require(path.join(__dirname, '..', 'js', 'ship_build.js'));
require(path.join(__dirname, '..', 'js', 'planet_math.js'));
require(path.join(__dirname, '..', 'js', 'planet.js'));
require(path.join(__dirname, '..', 'js', 'planet_fly.js'));

const SK = COL.SHIPK, D = window.COL_CRAFT_DATA;
let fail = 0;
function ok(name, cond, info) {
  if (!cond) fail++;
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined ? '  (' + info + ')' : ''));
}

ok('Blender 生成データ window.COL_CRAFT_DATA が読み込める', !!D && Array.isArray(D.slots) && D.slots.length >= 9, D && D.slots.join(','));

const w = D.b[3] - D.b[0], h = D.b[4] - D.b[1], l = D.b[5] - D.b[2];
ok('根本的に大型化されている（幅 32m+・全長 34m+・高さ 6.8〜7.6m）', w >= 32 && l >= 34 && h >= 6.8 && h <= 7.6,
   w.toFixed(2) + 'm × ' + h.toFixed(2) + 'm × ' + l.toFixed(2) + 'm');
ok('着陸脚の底面が床（y = 0）にちょうど接地する', Math.abs(D.b[1]) < 0.02, 'yMin=' + D.b[1]);

const gh = SK.buildCraftGeo({ offset: [0, SK.FL1, 205], mode: 'hangar' });
const gs = SK.buildCraftGeo({ mode: 'space' });
const nv = gs.attributes.position.count, nt = gs.index.count / 3;
ok('高精細メッシュ（20,000 頂点・30,000 三角形以上）', nv >= 20000 && nt >= 30000, nv + ' verts / ' + nt + ' tris');

let nErr = 0, iErr = 0, aoErr = 0;
const N = gs.attributes.normal, I = gs.index, AO = gs.attributes.ao;
for (let i = 0; i < N.count; i++) nErr = Math.max(nErr, Math.abs(Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) - 1));
for (let i = 0; i < I.count; i++) if (I.getX(i) >= nv) iErr++;
for (let i = 0; i < AO.count; i++) { const v = AO.getX(i); if (!(v >= 0 && v <= 1)) aoErr++; }
ok('法線・インデックス・AO が正常', nErr < 0.025 && iErr === 0 && aoErr === 0, 'nErr=' + nErr.toFixed(3));
ok('格納庫用（sty）と宇宙用（cslot・ao）の属性が揃う', !!gh.attributes.sty && !!gs.attributes.cslot && !!gs.attributes.ao);

// アンカー座標
const reqAnchors = ['beamL', 'beamR', 'beamC', 'gunL1', 'gunL2', 'gunR1', 'gunR2', 'engInL', 'engInR', 'engOutL', 'engOutR'];
ok('採掘レーザー・機関砲・4基エンジンのアンカーが全て揃う', reqAnchors.every(function (k) { return Array.isArray(SK.CRAFT_ANCHORS[k]) && SK.CRAFT_ANCHORS[k].length === 3; }));

// 格納庫への収まり（全頂点が 1階の床〜天井と外板の内側に余裕を持って収まる）
const P = gh.attributes.position;
let minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9, minSideClear = 1e9;
for (let i = 0; i < P.count; i++) {
  const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
  minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  const c = SK.xIn(Math.min(Math.max(y, SK.FL1), SK.CE1), z) - Math.abs(x);
  minSideClear = Math.min(minSideClear, c);
}
ok('格納庫の床〜天井に収まり、天井まで 0.5m 以上の余裕', minY >= SK.FL1 - 0.02 && maxY <= SK.CE1 - 0.5,
   'y=' + minY.toFixed(2) + '..' + maxY.toFixed(2) + ' (CE1=' + SK.CE1 + ')');
ok('格納庫の前後・左右の壁に一切めり込まない', minZ > 184 && maxZ < SK.Z1_END - 4 && minSideClear > 10,
   'z=' + minZ.toFixed(1) + '..' + maxZ.toFixed(1) + ' 側壁余裕 ' + minSideClear.toFixed(1) + 'm');

// 組み立てと当たり判定（外翼の下は歩いてくぐれる・胴体は通れない）
SK.build();
const solids1 = SK.solids[1];
const hitAt = function (x, z) {
  const feet = SK.FL1, head = feet + 1.8, R = 0.35;
  return solids1.some(function (s) {
    return !(s.y1 <= feet + 0.6 || s.y0 >= head) && x > s.x0 - R && x < s.x1 + R && z > s.z0 - R && z < s.z1 + R;
  });
};
ok('乗降スポットと外翼の下は歩いて入れる・胴体中央は当たり判定あり', !hitAt(SK.CRAFT_STAND[0], SK.CRAFT_STAND[2]) && !hitAt(13.5, 200) && hitAt(0, 205));

// 性能強化チェック
ok('積載容量が 20 個へ倍増', COL.ECON.CRAFT_HOLD === 20, COL.ECON.CRAFT_HOLD);
ok('宇宙ブースト・パルス速度が大幅強化', COL.PFLY.SPD.space.boost >= 3500 && COL.PFLY.SPD.pulse >= 60000,
   'boost=' + COL.PFLY.SPD.space.boost + ' pulse=' + COL.PFLY.SPD.pulse);

console.log(fail ? '\n' + fail + ' 件 失敗' : '\nすべて成功');
process.exit(fail ? 1 : 0);
