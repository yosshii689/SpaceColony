// テトトリ屋さん（js/mino.js の落ちものパズル）の決まりを Node で確かめる:  node tests/mino.test.cjs
const path = require('path');
globalThis.window = globalThis;
require(path.join(__dirname, '..', 'js', 'core.js'));
require(path.join(__dirname, '..', 'js', 'game.js'));
require(path.join(__dirname, '..', 'js', 'mino.js'));
const COL = globalThis.COL, Game = COL.MinoGame, S = COL.MINO_SIZE, COLS = S.COLS, ROWS = S.ROWS;
let fail = 0;
function ok(name, cond, info) {
  if (!cond) fail++;
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined ? '  (' + info + ')' : ''));
}
const cellsOf = function (g) { const c = g.cur; return g.cells(c.k, c.r, c.x, c.y); };
const run = function (g, sec) { let ev = []; for (let t = 0; t < sec; t += 0.02) ev = ev.concat(g.update(0.02)); return ev; };
const fillRow = function (g, y, holes) { for (let x = 0; x < COLS; x++) g.board[y * COLS + x] = holes.indexOf(x) >= 0 ? 0 : 3; };
// 落ちているミノを、決まった種類に入れかえる（試すため）
const force = function (g, k) { g.cur = { k: k, r: 0, x: Math.floor((COLS - (k === 1 ? 4 : k === 2 ? 2 : 3)) / 2), y: ROWS }; };

// ---- レベルと賞金 ----
const M = COL.ECON.MINO;
ok('レベルは 10 まで', M.length === 10);
ok('レベル 10 のクリアで 1,000,000 Cr', M[9].reward === 1000000, M[9].reward);
ok('レベルが上がるほど賞金が多く、消す行が多く、速い', M.every(function (L, i) { return i === 0 || (L.reward > M[i - 1].reward && L.lines >= M[i - 1].lines && L.every < M[i - 1].every); }));

// ---- ミノの形 ----
ok('ミノは 7 種類', S.SHAPES.filter(Boolean).length === 7);
ok('どのミノも 4 回回すと元に戻り、どの向きも 4 升', S.SHAPES.every(function (rs, k) {
  if (!rs) return true;
  return rs.length === 4 && rs.every(function (cs) { return cs.length === 4 && new Set(cs.map(String)).size === 4; });
}));

// ---- 出てくる順番: 7 種を 1 つずつ（袋） ----
{
  const g2 = new Game(1, 42), order = [];
  for (let i = 0; i < 14; i++) { order.push(g2.cur.k); g2.cur.y = 0; g2.board.fill(0); g2.spawn(); }
  const first7 = new Set(order.slice(0, 7)), next7 = new Set(order.slice(7, 14));
  ok('はじめの 7 個は 7 種類が 1 つずつ、次の 7 個も', first7.size === 7 && next7.size === 7, order.join(''));
}

// ---- 動かす・落とす ----
{
  const g = new Game(1, 7);
  force(g, 3);
  ok('はじめは盤のいちばん上', Math.max.apply(null, cellsOf(g).map(function (c) { return c[1]; })) >= ROWS - 1);
  let n = 0;
  while (g.move(-1)) n++;
  ok('左の壁まで動いて止まる', Math.min.apply(null, cellsOf(g).map(function (c) { return c[0]; })) === 0, n + ' 升');
  const ev = [];
  const d = g.hardDrop();
  ev.push.apply(ev, g.update(0));
  ok('一気に落とすと底に着いて置かれる', d > 10 && g.board.slice(0, COLS).some(function (v) { return v === 3; }), d + ' 段');
  ok('置いたら次のミノが出る', !!g.cur && g.cur.y === ROWS);
}

// ---- 置くまでの待ち（床の上で 0.5 秒） ----
{
  const g = new Game(1, 9);
  force(g, 2);
  g.cur.y = 1;                              // 底のすぐ上（O は 2 段）
  run(g, 0.3);
  ok('床の上で 0.3 秒ではまだ置かれない', g.cur && g.cur.k === 2);
  const ev = run(g, 0.4);
  ok('0.5 秒たつと置かれる', ev.some(function (e) { return e.type === 'lock'; }));
}

// ---- 1 行消し・4 行消し・段が詰まる ----
{
  const g = new Game(3, 5);
  fillRow(g, 0, [3, 4, 5, 6]); g.board[1 * COLS + 0] = 5;     // 1 段目は I の分だけ空き。2 段目に 1 升
  force(g, 1);
  const ev = [];
  g.hardDrop(); ev.push.apply(ev, g.update(0));
  const clr = ev.find(function (e) { return e.type === 'clear'; });
  ok('横一列そろうと消える（1 行）', clr && clr.n === 1 && g.lines === 1, clr && clr.rows.join(','));
  ok('消えている間は次のミノが出ない', !g.cur && !!g.clearing);
  run(g, 0.7);
  ok('消えた後、上の升が 1 段下がる', g.board[0 * COLS + 0] === 5 && g.board[1 * COLS + 0] === 0 && !!g.cur);
  ok('得点が入る（100 × レベル）', g.score >= 300, g.score);
}
{
  const g = new Game(5, 11);
  for (let y = 0; y < 4; y++) fillRow(g, y, [9]);
  force(g, 1);
  g.rotate(1);                                // 縦にする
  while (g.move(1)) {}
  const ev = [];
  g.hardDrop(); ev.push.apply(ev, g.update(0));
  const clr = ev.find(function (e) { return e.type === 'clear'; });
  ok('縦の I を右はしの溝に落とすと 4 行消える', clr && clr.n === 4, clr && clr.n);
  run(g, 0.7);
  ok('4 行消した後の盤は空', g.board.slice(0, COLS * ROWS).every(function (v, i) { return v === 0 || i >= COLS * ROWS; }) && g.board.slice(0, COLS * 4).every(function (v) { return v === 0; }));
}

// ---- 壁ぎわで回す（ずらして入る） ----
{
  const g = new Game(1, 3);
  force(g, 1);
  g.rotate(1);
  while (g.move(-1)) {}
  const r = g.rotate(1);
  ok('左の壁にくっついた縦の I も回せる（ずらして横にする）', r && cellsOf(g).every(function (c) { return c[0] >= 0 && c[0] < COLS; }), cellsOf(g).map(String).join(' '));
}

// ---- ホールド ----
{
  const g = new Game(1, 8);
  const k0 = g.cur.k, next = g.queue[0];
  ok('ホールドすると次のミノに替わる', g.holdPiece() && g.hold === k0 && g.cur.k === next);
  ok('置くまではもう一度ホールドできない', !g.holdPiece());
  g.hardDrop(); g.update(0);
  ok('置いた後はホールドの物と入れかえられる', g.holdPiece() && g.cur.k === k0);
}

// ---- クリアとゲームオーバー ----
{
  const g = new Game(1, 2);
  g.lines = g.target - 1;
  fillRow(g, 0, [3, 4, 5, 6]);
  force(g, 1);
  const ev = [];
  g.hardDrop(); ev.push.apply(ev, g.update(0));
  ok('目標の行数を消すとクリア', g.state === 'won' && ev.some(function (e) { return e.type === 'win'; }));
  run(g, 0.8);
  ok('クリアした後は次のミノが出ない', !g.cur && !g.clearing);
}
{
  const g = new Game(1, 4);
  for (let y = 0; y < ROWS; y++) fillRow(g, y, [y % COLS]);      // 1 升ずつ穴のある段で、上まで埋める
  g.cur = null;
  const ok1 = g.spawn();
  ok('出てくる所がふさがっていたらゲームオーバー', !ok1 && g.state === 'over');
}
{
  const g = new Game(10, 6);
  const t0 = g.interval();
  g.lines = Math.ceil(g.target * 0.75) - 1;
  fillRow(g, 0, [3, 4, 5, 6]);
  force(g, 1);
  const ev = [];
  g.hardDrop(); ev.push.apply(ev, g.update(0));
  ok('目標の 7 割 5 分で、もう一段速くなる', ev.some(function (e) { return e.type === 'speed'; }) && g.interval() < t0 * 0.7, t0.toFixed(3) + ' → ' + g.interval().toFixed(3) + ' 秒');
}

console.log(fail ? '\n' + fail + ' 件 失敗' : '\nすべて成功');
process.exit(fail ? 1 : 0);
