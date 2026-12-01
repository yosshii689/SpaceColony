// テレビのブラウザのアドレス欄（入れた文字 → 開く URL）を Node で確かめる:  node tests/tv.test.cjs
const path = require('path');
globalThis.self = globalThis; globalThis.window = globalThis;
globalThis.location = { protocol: 'http:', origin: 'http://localhost:8765' };
globalThis.THREE = require(path.join(__dirname, '..', 'vendor', 'three.min.js'));
require(path.join(__dirname, '..', 'js', 'core.js'));
require(path.join(__dirname, '..', 'js', 'tv.js'));
const toUrl = globalThis.COL.tvUrl;
let fail = 0;
function ok(name, cond, info) {
  if (!cond) fail++;
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined ? '  (' + info + ')' : ''));
}
const BS = 'https://search.brave.com/search?q=', G = 'https://www.google.com/search?q=';
const cases = [
  // [入れた文字, ブラウザの名前, 開く URL]
  ['https://www.youtube.com/watch?v=M7lc1UVf-VE', 'Brave', 'https://www.youtube.com/watch?v=M7lc1UVf-VE'],
  ['http://example.com/a?b=1', 'Brave', 'http://example.com/a?b=1'],
  ['youtube.com', 'Brave', 'https://youtube.com'],
  ['youtu.be/M7lc1UVf-VE', 'Brave', 'https://youtu.be/M7lc1UVf-VE'],
  ['www.nhk.or.jp/news/', 'Brave', 'https://www.nhk.or.jp/news/'],
  ['example.com:8080/x', 'Brave', 'https://example.com:8080/x'],
  ['localhost:3000', 'Brave', 'http://localhost:3000'],
  ['192.168.1.10/admin', 'Brave', 'http://192.168.1.10/admin'],
  ['about:blank', 'Brave', 'about:blank'],
  ['brave://settings/shields', 'Brave', 'brave://settings/shields'],
  ['  ねこ 動画  ', 'Brave', BS + encodeURIComponent('ねこ 動画')],
  ['ねこ', 'Brave', BS + encodeURIComponent('ねこ')],
  ['3.14', 'Brave', BS + '3.14'],
  ['how to cook rice', 'Chrome', G + encodeURIComponent('how to cook rice')],
  ['ねこ', '', BS + encodeURIComponent('ねこ')],
  ['user@example.com', 'Brave', BS + encodeURIComponent('user@example.com')],
];
cases.forEach(function (c) { const r = toUrl(c[0], c[1]); ok('「' + c[0] + '」（' + (c[1] || '不明') + '）', r === c[2], r); });
['', '   ', null].forEach(function (s) { ok('空なら開かない: ' + JSON.stringify(s), toUrl(s, 'Brave') === null); });
console.log(fail ? '\n' + fail + ' 件 失敗' : '\nすべて成功');
process.exitCode = fail ? 1 : 0;
