// 本将棋エンジン（ルール・合法手・成り・二歩/打ち歩詰め・5段階AI）を Node で確かめる:  node tests/shogi.test.cjs
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'shogi_engine.js'));
const SH = globalThis.COL.SHOGI;
let fail = 0;
function ok(name, cond, info) {
  if (!cond) fail++;
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined ? '  (' + info + ')' : ''));
}

// 1. 初期配置と初手30通り
const g0 = SH.createGame(3);
let cntS = 0, cntG = 0;
for (let i = 0; i < 81; i++) { if (g0.board[i] > 0) cntS++; else if (g0.board[i] < 0) cntG++; }
ok('初期盤面は先手20枚・後手20枚の計40枚', cntS === 20 && cntG === 20, cntS + ' + ' + cntG);
const openMoves = SH.legalMoves(g0, SH.SENTE);
ok('初期局面の先手の合法手はちょうど30通り', openMoves.length === 30, openMoves.length + ' 通り');

// 2. 7六歩 → 3四歩 → 2二角成 の進行と棋譜表記・待った
const m76 = openMoves.find(function (m) { return m.from === 6 * 9 + 2 && m.to === 5 * 9 + 2; });
ok('▲７六歩が合法手に含まれる', !!m76);
const r76 = SH.applyMove(g0, m76);
ok('棋譜表記 ▲７六歩', r76.label === '▲７六歩', r76.label);
const gm1 = SH.legalMoves(g0, SH.GOTE);
const m34 = gm1.find(function (m) { return m.from === 2 * 9 + 6 && m.to === 3 * 9 + 6; });
ok('△３四歩が合法手に含まれる', !!m34);
SH.applyMove(g0, m34);
// 先手角(7,1) → 後手角(1,7) を取って成る/成らないの両方が選べる
const sm2 = SH.legalMoves(g0, SH.SENTE);
const bProm = sm2.find(function (m) { return m.from === 7 * 9 + 1 && m.to === 1 * 9 + 7 && m.promote; });
const bRaw  = sm2.find(function (m) { return m.from === 7 * 9 + 1 && m.to === 1 * 9 + 7 && !m.promote; });
ok('角交換で成る(馬)と成らないの両方が選べる', !!bProm && !!bRaw);
const r22 = SH.applyMove(g0, bProm);
ok('角を取って馬に成り、持ち駒に角が1枚増える', g0.board[1 * 9 + 7] === SH.B + SH.PROM && g0.hands[SH.SENTE][SH.B] === 1 && r22.label === '▲２二角成', r22.label);
SH.undoMove(g0);
ok('待ったで盤面・持ち駒・手番が完全に元に戻る', g0.board[1 * 9 + 7] === -SH.B && g0.board[7 * 9 + 1] === SH.B && g0.hands[SH.SENTE][SH.B] === 0 && g0.turn === SH.SENTE);

// 3. 持ち駒打ち: 二歩禁止・行き所のない駒禁止
const gn = SH.createGame(1);
gn.board.fill(0);
gn.board[8 * 9 + 4] = SH.K;
gn.board[0 * 9 + 4] = -SH.K;
gn.board[5 * 9 + 2] = SH.P; // 7筋に先手の歩がある
gn.hands[SH.SENTE][SH.P] = 1;
gn.hands[SH.SENTE][SH.N] = 1;
const dm = SH.legalMoves(gn, SH.SENTE);
const nifu = dm.some(function (m) { return m.drop === SH.P && (m.to % 9) === 2; });
const badPawnRank = dm.some(function (m) { return m.drop === SH.P && ((m.to / 9) | 0) === 0; });
const badKnightRank = dm.some(function (m) { return m.drop === SH.N && ((m.to / 9) | 0) <= 1; });
ok('二歩の打ち込みが禁止されている', !nifu);
ok('行き所のない歩・桂の打ち込みが禁止されている', !badPawnRank && !badKnightRank);

// 4. 打ち歩詰め禁止（相手玉 5一、先手金 5三、先手歩持ち駒 → 5二歩打は詰みなので反則！）
const gu = SH.createGame(1);
gu.board.fill(0);
gu.board[8 * 9 + 4] = SH.K;
gu.board[0 * 9 + 4] = -SH.K; // 5一後手玉
gu.board[0 * 9 + 3] = -SH.L; // 6一香で逃げ道塞ぐ
gu.board[0 * 9 + 5] = -SH.L; // 4一香で逃げ道塞ぐ
gu.board[2 * 9 + 4] = SH.G;  // 5三先手金（5二・6二・4二に利く）
gu.board[1 * 9 + 3] = -SH.P; // 6二塞ぎ
gu.board[1 * 9 + 5] = -SH.P; // 4二塞ぎ
gu.hands[SH.SENTE][SH.P] = 1;
gu.hands[SH.SENTE][SH.G] = 1;
const um = SH.legalMoves(gu, SH.SENTE);
const uchiPawn = um.some(function (m) { return m.drop === SH.P && m.to === 1 * 9 + 4; });
const uchiGold = um.some(function (m) { return m.drop === SH.G && m.to === 1 * 9 + 4; });
ok('打ち歩詰めが禁止され、金打ち詰みは合法になる', !uchiPawn && uchiGold, '歩打=' + uchiPawn + ' 金打=' + uchiGold);

// 5. 頭金1手詰めを AI Lv.2〜5 が確実に指す
const gm = SH.createGame(2);
gm.board.fill(0);
gm.board[8 * 9 + 4] = SH.K;
gm.board[0 * 9 + 4] = -SH.K;
gm.board[0 * 9 + 3] = -SH.L;
gm.board[0 * 9 + 5] = -SH.L;
gm.board[2 * 9 + 4] = SH.P;  // 5三歩で5二の金を支える
gm.hands[SH.SENTE][SH.G] = 1;
let mateAll = true;
for (let lv = 2; lv <= 5; lv++) {
  const best = SH.chooseMove(gm, lv);
  const test = SH.cloneState(gm);
  SH.applyMove(test, best);
  if (test.status !== 'sente_win') mateAll = false;
}
ok('AI レベル2〜5 が1手詰め（頭金）を確実に発見する', mateAll);

// 6. レベル1〜5 の応答速度と合法性（自己対局）
let aiOk = true, times = [];
for (let lv = 1; lv <= 5; lv++) {
  const g = SH.createGame(lv);
  SH.applyMove(g, SH.legalMoves(g, SH.SENTE)[0]);
  const t0 = Date.now();
  const mv = SH.chooseMove(g, lv);
  const ms = Date.now() - t0;
  times.push('Lv' + lv + ':' + ms + 'ms');
  const leg = SH.legalMoves(g, SH.GOTE);
  const isLeg = !!mv && leg.some(function (x) { return x.from === mv.from && x.to === mv.to && x.drop === mv.drop && x.promote === mv.promote; });
  if (!isLeg || ms > 1500) aiOk = false;
}
ok('AI レベル1〜5 がすべて合法手を高速に返す', aiOk, times.join(', '));

// 7. 20手連続自己対局で盤面破壊・例外なし
const gSelf = SH.createGame(3);
let steps = 0;
while (gSelf.status === 'play' && steps < 20) {
  const mv = SH.chooseMove(gSelf, (steps % 3) + 1);
  if (!mv) break;
  SH.applyMove(gSelf, mv);
  steps++;
}
let totalPieces = 0;
for (let i = 0; i < 81; i++) if (gSelf.board[i] !== 0) totalPieces++;
for (let s = 0; s < 2; s++) for (let p = 1; p <= 7; p++) totalPieces += gSelf.hands[s][p];
ok('20手自己対局後も駒総数40枚が厳密に保存される', steps === 20 && totalPieces === 40, steps + '手・駒' + totalPieces + '枚');

console.log(fail ? '\n' + fail + ' 件 失敗' : '\nすべて成功');
process.exit(fail ? 1 : 0);
