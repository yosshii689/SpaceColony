// 惑星（地形の計算・座標の変換・飛び方・着陸・歩き方）を Node で確かめる:  node tests/planet.test.cjs
const path = require('path');
globalThis.window = globalThis;
globalThis.THREE = require(path.join(__dirname, '..', 'vendor', 'three.min.js'));
require(path.join(__dirname, '..', 'js', 'core.js'));
require(path.join(__dirname, '..', 'js', 'game.js'));
require(path.join(__dirname, '..', 'js', 'planet_math.js'));
const COL = globalThis.COL, V = COL.V;
// 宙域の光・隕石・母船の位置（描画の部品の代わり）
COL.SHIPS = { rocks: [], LIGHT: [0, 1, 2, 3, 4, 5].map(function () { return { sun: [0.6, 0.48, 0.64], sunC: [1, 1, 1], amb: [0.1, 0.1, 0.1] }; }) };
COL.SHIP = { P: [0, 0, 0] };
COL.getQuality = function () { return 2; };
require(path.join(__dirname, '..', 'js', 'planet.js'));
require(path.join(__dirname, '..', 'js', 'planet_props.js'));
require(path.join(__dirname, '..', 'js', 'planet_fly.js'));
const PM = COL.PM, P = COL.PLANET, F = COL.PFLY;
let fail = 0;
function ok(name, cond, info) {
  if (!cond) fail++;
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined ? '  (' + info + ')' : ''));
}
const DT = 1 / 60;

// ---- 地形の計算 ----
const a = PM.prepare({ seed: 1101, R: 110000, type: 'lush', sea: 0 }), b = PM.prepare({ seed: 1101, R: 110000, type: 'lush', sea: 0 });
const dirs = []; const rr = COL.rng(5);
for (let k = 0; k < 200; k++) dirs.push(V.norm([rr() * 2 - 1, rr() * 2 - 1, rr() * 2 - 1]));
ok('同じ種の惑星は同じ地形', dirs.every(function (d) { return a.h(d[0], d[1], d[2], 0) === b.h(d[0], d[1], d[2], 0); }));
let wet = 0; dirs.forEach(function (d) { if (a.h(d[0], d[1], d[2], 0) < 0) wet++; });
ok('緑の惑星の海は 15〜50%', wet / dirs.length > 0.15 && wet / dirs.length < 0.5, (wet / dirs.length * 100).toFixed(0) + '%');
// 面の格子 ⇔ 向き
let maxErr = 0;
dirs.forEach(function (d) { const fc = PM.dirFace(d[0], d[1], d[2]), e = PM.faceDir(fc.f, fc.u, fc.v, [0, 0, 0]); maxErr = Math.max(maxErr, V.len(V.sub(d, e))); });
ok('立方体の面の座標と向きの行き来', maxErr < 1e-9, maxErr.toExponential(1));
// チャンク
const N = 32, ch = PM.buildChunk(a, 2, 4, 5, 7, N), idx = PM.chunkIndex(N), VT = (N + 1) * (N + 1) + 4 * (N + 1);
ok('チャンクの頂点の数', ch.pos.length === VT * 3 && ch.pl.length === VT * 3 && ch.aux.length === VT * 2);
ok('三角形の番号は頂点の中', idx.every(function (i) { return i >= 0 && i < VT; }) && idx.length === (N * N * 2 + 4 * N * 2) * 3);
let posErr = 0, outward = true, hErr = 0;
for (let k = 0; k < (N + 1) * (N + 1); k++) {
  const p = [ch.pl[k * 3], ch.pl[k * 3 + 1], ch.pl[k * 3 + 2]], q = [ch.center[0] + ch.pos[k * 3], ch.center[1] + ch.pos[k * 3 + 1], ch.center[2] + ch.pos[k * 3 + 2]];
  posErr = Math.max(posErr, V.len(V.sub(p, q)));
  if (V.dot([ch.nor[k * 3], ch.nor[k * 3 + 1], ch.nor[k * 3 + 2]], V.norm(p)) < 0.2) outward = false;
}
ok('チャンクの位置 = 中心 + 中心からの位置', posErr < 0.05, posErr.toFixed(3));
ok('地面の向き（法線）は外向き', outward);
// 三角形の表は外向き（格子の真ん中あたり）
let front = 0, tot = 0;
for (let t = 0; t < N * N * 2 * 3; t += 3 * 37) {
  const pa = [0, 1, 2].map(function (o) { const i = idx[t + o]; return [ch.pl[i * 3], ch.pl[i * 3 + 1], ch.pl[i * 3 + 2]]; });
  const n = V.cross(V.sub(pa[1], pa[0]), V.sub(pa[2], pa[0]));
  tot++; if (V.dot(n, pa[0]) > 0) front++;
}
ok('格子の三角形は外から見て表', front === tot, front + '/' + tot);
// 低い解像度でも大きくは変わらない
let lodDiff = 0;
dirs.slice(0, 50).forEach(function (d) { lodDiff = Math.max(lodDiff, Math.abs(a.h(d[0], d[1], d[2], 0) - a.h(d[0], d[1], d[2], 40))); });
ok('粗い区画（40m 未満の凹凸を省く）でも高さの差は数m', lodDiff < 25, lodDiff.toFixed(1) + ' m');

// ---- 宙域と惑星 ----
P.enterRegion(1, new THREE.Scene());
ok('宙域1には惑星が2つ', P.list.length === 2 && P.list[0].name === 'ミドリア');
P.tick();
const pl = P.list[0];
let tErr = 0;
dirs.slice(0, 30).forEach(function (d) { const p = V.mul(d, 123456); tErr = Math.max(tErr, V.len(V.sub(P.toPL(pl, P.toRC(pl, p)), p))); });
ok('惑星の座標 ⇔ 宙域の座標', tErr < 1e-6, tErr.toExponential(1));
ok('惑星の大きさは No Man\'s Sky の目安（半径 50〜130 km）', P.list.every(function (x) { return x.R >= 50000 && x.R <= 130000; }));

// ---- 飛ぶ ----
function craftAt(posRC, fwdRC) {
  const C = { pos: posRC.slice(), vel: [0, 0, 0], cargo: {}, t: 0 };
  F.init(C, fwdRC, V.norm(V.cross(V.cross(fwdRC, [0, 1, 0]), fwdRC)));
  return C;
}
function fly(C, inp, sec, use) {
  const out = { minAlt: 1e9, maxSpeedAtmo: 0 };
  for (let k = 0, n = Math.round(sec / DT); k < n; k++) {
    P.tick();
    const r = F.step(C, Object.assign({ f: 0, s: 0, yaw: 0, pitch: 0 }, inp), DT, use && k === 0);
    if (C.frame && C.state === 'fly') out.minAlt = Math.min(out.minAlt, C.alt);
    if (C.atmo && k > 300) out.maxSpeedAtmo = Math.max(out.maxSpeedAtmo, C.speed);
    out.text = r.text;
  }
  return out;
}
// パルスエンジンで惑星へ: 大気の手前で自動で止まる
const toPl = V.norm(pl.center), start = V.sub(pl.center, V.mul(toPl, pl.R + 400000));
let C = craftAt(start, toPl);
fly(C, { pulseKey: true }, DT);
fly(C, {}, 20);
const dSurf = V.len(V.sub(C.pos, pl.center)) - pl.R;
ok('パルスエンジンで 400km を20秒で進み、大気の手前で止まる', C.pulse === 0 && dSurf > pl.Ra - pl.R && dSurf < 120000, (dSurf / 1000).toFixed(1) + ' km, 速さ ' + Math.round(C.speed));
// ブーストで降りる: 大気に入ると減速する（突入の熱が出る）
let heat = 0;
for (let k = 0; k < 60 * 60 && !C.atmo; k++) { P.tick(); F.step(C, { f: 1, s: 0, yaw: 0, pitch: 0, down: true }, DT, false); }
ok('大気に入った', C.atmo && !!C.frame, C.frame ? C.frame.name : 'なし');
for (let k = 0; k < 60 * 2; k++) { P.tick(); F.step(C, { f: 1, s: 0, yaw: 0, pitch: 0, down: true }, DT, false); heat = Math.max(heat, C.heat); }
ok('突入の熱が出る', heat > 0.2, heat.toFixed(2));
const r1 = fly(C, { f: 1, down: true }, 8);
ok('大気の中ではブーストでも 450 m/s ほどまで', C.speed < 470, Math.round(C.speed) + ' m/s');
// 地面へ向けて突っ込んでも、地面にはぶつからない
const r2 = fly(C, { f: 1, down: true, pitch: -0.02 }, 40);
ok('地面すれすれでも地面の下に入らない', r2.minAlt > 2.5, r2.minAlt.toFixed(1) + ' m');
// 低く飛んで、E で着陸
for (let k = 0; k < 60 * 30 && C.alt > 150; k++) { P.tick(); F.step(C, { f: -1, s: 0, yaw: 0, pitch: -0.01, yawK: 0 }, DT, false); }
ok('高度 150m 以下まで降りた', C.alt <= 150, Math.round(C.alt) + ' m');
let landed = false;
for (let tries = 0; tries < 40 && !landed; tries++) {
  const r = F.step(C, { f: 0, s: 0, yaw: 0, pitch: 0 }, DT, true);
  if (C.state === 'land') { fly(C, {}, 8); landed = C.state === 'landed'; }
  else fly(C, { yaw: 0.02 }, 1.5);
}
const gnd = V.len(C.lp) - P.groundR(C.frame, V.norm(C.lp));
ok('着陸して地面に止まる', landed && Math.abs(gnd) < 0.2, C.state + ' ' + gnd.toFixed(2) + ' m');
// 降りて歩く
const Fo = F.makeFoot(C); Fo.ship = C;
const g0 = V.len(Fo.p) - P.groundR(pl, V.norm(Fo.p));
ok('船を降りると地面に立つ', Math.abs(g0) < 0.2, g0.toFixed(2));
const p0 = Fo.p.slice();
let off = 0;
for (let k = 0; k < 60 * 6; k++) { F.footStep(Fo, { f: 1, s: 0, yaw: 0.004, pitch: 0 }, DT); if (Fo.grounded) off = Math.max(off, Math.abs(V.len(Fo.p) - P.groundR(pl, V.norm(Fo.p)))); }
const walked = V.len(V.sub(Fo.p, p0));
ok('6秒歩いて 20〜32m 進み、地面に沿っている', (walked > 20 && walked < 32) || Fo.swim, walked.toFixed(1) + ' m, ずれ ' + off.toFixed(2));
// ジェットパック
const h0 = V.len(Fo.p) - P.groundR(pl, V.norm(Fo.p));
for (let k = 0; k < 60 * 1.5; k++) F.footStep(Fo, { f: 0, s: 0, yaw: 0, pitch: 0, up: true }, DT);
const h1 = V.len(Fo.p) - P.groundR(pl, V.norm(Fo.p));
ok('Space 長押しでジェットパック（上がる）', h1 - h0 > 3, (h1 - h0).toFixed(1) + ' m, 燃料 ' + Fo.fuel.toFixed(2));
for (let k = 0; k < 60 * 5; k++) F.footStep(Fo, { f: 0, s: 0, yaw: 0, pitch: 0 }, DT);
const h2 = V.len(Fo.p) - P.groundR(pl, V.norm(Fo.p));
ok('離すと落ちて地面に立つ', Fo.grounded && Math.abs(h2) < 0.2, h2.toFixed(2));
// 船にはめり込まない
Fo.p = V.mul(V.norm(C.lp), P.groundR(pl, V.norm(C.lp)) + 0.05); Fo.v = [0, 0, 0];
F.footStep(Fo, { f: 0, s: 0, yaw: 0, pitch: 0 }, DT);
ok('船の真下に立とうとすると外へ押し出される', V.len(V.sub(Fo.p, C.lp)) > 6, V.len(V.sub(Fo.p, C.lp)).toFixed(1) + ' m');
// 遠くまで歩いて、C で船を呼ぶ: 目の前に飛んできて着陸する
for (let k = 0; k < 60 * 14; k++) F.footStep(Fo, { f: 1, s: 0, yaw: 0, pitch: 0, run: true }, DT);
const far0 = V.len(V.sub(C.lp, Fo.p));
const why = F.summon(C, Fo);
fly(C, {}, 7);
const near1 = V.len(V.sub(C.lp, Fo.p)), gnd1 = V.len(C.lp) - P.groundR(pl, V.norm(C.lp));
ok('C で呼ぶと、船が目の前に着陸する', !why && C.state === 'landed' && near1 < 40 && Math.abs(gnd1) < 0.2, Math.round(far0) + ' m → ' + Math.round(near1) + ' m ' + (why || C.state));
// 離陸
C.holdW = 0;
fly(C, { f: 1 }, 0.5);
fly(C, {}, 4);
ok('W 長押しで離陸して飛ぶ', C.state === 'fly' && C.alt > 15, C.state + ' 高度 ' + Math.round(C.alt) + ' m');
// 宇宙へ戻る: 機首を上げてブースト
fly(C, { f: 1, down: true, pitch: 0.03 }, 1.2);
const up = fly(C, { f: 1, down: true }, 120);
ok('上昇して大気を抜けると宇宙の速さになる', !C.atmo && C.speed > 1000, Math.round(C.speed) + ' m/s, ' + F.modeName(C));
fly(C, { f: 1, down: true }, 120);
ok('惑星から遠く離れると、宙域の座標に戻る', !C.frame, C.frame ? C.frame.name : 'なし');

// ---- 宇宙での停止・微調整・後退（キーを離すと勝手に進まず、狙った場所でピタッと止まる） ----
let Cs = craftAt([0, 0, 5000], [0, 0, 1]);
fly(Cs, { f: 1 }, 1.2);
const spdAfterW = Cs.speed;
fly(Cs, {}, 1.8);
const pHold0 = Cs.pos.slice();
fly(Cs, {}, 3.0);
const drift = V.len(V.sub(Cs.pos, pHold0));
ok('宇宙で W を離すと自動で 0 m/s に完全停止し、そのまま流されない', spdAfterW > 60 && Cs.speed === 0 && V.len(Cs.vel) === 0 && drift === 0,
   'W後 ' + Math.round(spdAfterW) + ' m/s → 停止 ' + Cs.speed + ' m/s, ずれ ' + drift.toFixed(3) + ' m');
// 短い W タップで少しずつ狙った位置へ寄せられる
const pTap0 = Cs.pos.slice();
fly(Cs, { f: 1 }, 0.25);
fly(Cs, {}, 1.0);
const tapDist = V.len(V.sub(Cs.pos, pTap0));
ok('宇宙で W を短く押すと数mだけ進んでピタッと止まる', tapDist > 1 && tapDist < 12 && Cs.speed === 0, tapDist.toFixed(1) + ' m');
// S を押すと急停止のあと後退でき、離すとまたピタッと止まる
fly(Cs, { f: 1 }, 1.5);
fly(Cs, { f: -1 }, 0.35);
const afterBrake = Cs.speed;
fly(Cs, { f: -1 }, 0.9);
const revSpeed = Cs.speed;
fly(Cs, {}, 1.0);
ok('S で強ブレーキ→一時停止→後退し、離すと再び完全停止', afterBrake >= -0.1 && afterBrake < 5 && revSpeed < -20 && Cs.speed === 0 && V.len(Cs.vel) === 0,
   'ブレーキ直後 ' + afterBrake.toFixed(1) + ' m/s, 後退 ' + revSpeed.toFixed(1) + ' m/s, 解放後 ' + Cs.speed);
// Shift 単独押しで勝手にブースト発進しない
fly(Cs, { down: true }, 1.0);
ok('宇宙で Shift 単独押しでは勝手に前進しない', Cs.speed === 0 && V.len(Cs.vel) === 0, Cs.speed + ' m/s');

// ---- 溶岩には入れない ----
P.enterRegion(5, new THREE.Scene()); P.tick();
const vol = P.list[0];
let lavaDir = null, landDir = null;
for (let k = 0; k < 4000 && !(lavaDir && landDir); k++) {
  const d = V.norm([rr() * 2 - 1, rr() * 2 - 1, rr() * 2 - 1]), s = P.surface(vol, d);
  if (s.lava && s.depth > 30 && !lavaDir) lavaDir = d;
}
if (lavaDir) {
  // 溶岩の海の縁を探して、陸から溶岩へ歩く
  const side = V.norm(V.cross(lavaDir, [0, 1, 0]));
  let d = lavaDir;
  for (let k = 0; k < 4000 && P.surface(vol, d).lava; k++) d = V.norm(V.add(d, V.mul(side, 25 / vol.R)));
  const Fv = { pl: vol, p: V.mul(d, P.groundR(vol, d) + 0.05), v: [0, 0, 0], fwd: V.mul(side, -1), pitch: 0, fuel: 1, swim: false, grounded: true, spaceT: 0, hot: 0 };
  let inLava = false;
  for (let k = 0; k < 60 * 20; k++) { F.footStep(Fv, { f: 1, s: 0, yaw: 0, pitch: 0, run: true }, DT); if (P.surface(vol, V.norm(Fv.p)).lava) inLava = true; }
  ok('溶岩の海には歩いて入れない', !inLava);
} else ok('溶岩の海が見つかる', false);

console.log(fail ? '\n' + fail + ' 件 失敗' : '\nすべて成功');
process.exit(fail ? 1 : 0);
