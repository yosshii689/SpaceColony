// アクアリス号のヒューマノイドロボット群（19体・多彩な役職）と3D将棋サロンを Node で確かめる:  node tests/ship_robots.test.cjs
const path = require('path');
globalThis.self = globalThis; globalThis.window = globalThis;
globalThis.THREE = require(path.join(__dirname, '..', 'vendor', 'three.min.js'));
require(path.join(__dirname, '..', 'js', 'core.js'));
require(path.join(__dirname, '..', 'js', 'game.js'));
const COL = globalThis.COL;
COL.GL = COL.GL || { CAUSTIC: '', FS_HEAD: '', NOISE2: '' };
require(path.join(__dirname, '..', 'js', 'craft_data.js'));
require(path.join(__dirname, '..', 'js', 'ship_build.js'));
require(path.join(__dirname, '..', 'js', 'shogi_engine.js'));
require(path.join(__dirname, '..', 'js', 'humanoid_data.js'));
require(path.join(__dirname, '..', 'js', 'ship_robots.js'));

const SK = COL.SHIPK, RB = COL.SHIP_ROBOTS, SH = COL.SHOGI;
let fail = 0;
function ok(name, cond, info) {
  if (!cond) fail++;
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined ? '  (' + info + ')' : ''));
}

const HD = window.COL_HUMANOID_DATA;
const reqParts = ['head', 'torso', 'pelvis', 'upperArm', 'forearm', 'hand', 'thigh', 'shin'];
ok('Blender生成 Tesla Optimus×SF ヒューマノイド8部品が揃う', !!HD && reqParts.every(function (k) { return !!HD[k] && HD[k].slots && HD[k].slots.length >= 4; }),
   HD ? Object.keys(HD).join(',') : 'missing');

const root = SK.build();
const pg = RB.partGeos();
let totTri = 0, badN = 0;
reqParts.forEach(function (k) {
  const g = pg && pg[k];
  if (!g) { badN++; return; }
  totTri += g.index.count / 3;
  const N = g.attributes.normal;
  for (let i = 0; i < N.count; i++) if (Math.abs(Math.hypot(N.getX(i), N.getY(i), N.getZ(i)) - 1) > 0.03) badN++;
});
ok('ヒューマノイド造形メッシュが高精細・法線正常（15,000三角形以上）', totTri >= 15000 && badN === 0, Math.round(totTri) + ' tris, badN=' + badN);
ok('母船アクアリス号にヒューマノイドロボットが15体以上配置されている', RB.list.length >= 15, RB.list.length + ' 体');

const roles = new Set(RB.list.map(function (r) { return r.spec.role; }));
const mustRoles = ['bartender', 'barista', 'clerk', 'mechanic', 'chef', 'concierge', 'spa', 'dealer', 'doctor', 'navigator', 'shogi'];
ok('店員・バーテンダー・整備士・シェフ・受付・スパ・カジノ・医療・航海士・将棋師範が全て揃う',
   mustRoles.every(function (k) { return roles.has(k); }), Array.from(roles).join(', '));

ok('将棋師範ヒューマノイド「棋導」が1階和モダン将棋サロンに着座配置されている',
   !!RB.shogiMaster && RB.shogiMaster.spec.seated && RB.shogiMaster.spec.deck === 1);

const shogiSpot = SK.spots.find(function (s) { return s.id === 'shogi'; });
const robotSpots = SK.spots.filter(function (s) { return s.id === 'robot'; });
ok('話しかけられるスポット（ロボット会話＋将棋対局）が全ロボット分登録されている',
   !!shogiSpot && robotSpots.length === RB.list.length - 1, 'robot=' + robotSpots.length + ' shogi=' + (shogiSpot ? 1 : 0));

// すべてのロボットが船体の内側に収まり、個室や採掘艦の胴体にめり込んでいない
let allClear = true;
RB.list.forEach(function (r) {
  const p = r.spec.pos;
  if (r.spec.deck === 1 && Math.abs(p[0]) < 10.2 && p[2] > 189 && p[2] < 224) allClear = false;
  if (r.spec.deck === 2 && Math.abs(p[0]) > 44 && p[2] > 102 && p[2] < 162) allClear = false;
});
ok('全ロボットが採掘艦・個室扉の干渉領域外に正しく配置されている', allClear);

// アニメーション更新と会話テキストがエラーなく動く
RB.update(0.016, 1.5, [24.5, SK.FL1, 67.5], { active: true, thinking: true, robotMoving: false });
const sampleTalk = RB.talk(RB.list[0]);
ok('ロボットの会話応答とアニメーション更新が正常に動作する', typeof sampleTalk === 'string' && sampleTalk.includes('「'), sampleTalk.split('\n')[0]);

ok('将棋のレベルが5段階定義されている', Array.isArray(SH.LEVELS) && SH.LEVELS.length === 5, SH.LEVELS.length + ' 段階');

console.log(fail ? '\n' + fail + ' 件 失敗' : '\nすべて成功');
process.exit(fail ? 1 : 0);
