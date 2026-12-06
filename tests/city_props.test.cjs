// 街の立体部品（Blender で作った形 js/city_props_data.js）を Node で確かめる:  node tests/city_props.test.cjs
const path = require('path');
globalThis.self = globalThis; globalThis.window = globalThis;
globalThis.atob = globalThis.atob || function (s) { return Buffer.from(s, 'base64').toString('binary'); };
require(path.join(__dirname, '..', 'js', 'city_props_data.js'));

const D = window.COL_CITY_PROPS || {};
const KNOWN_SLOTS = {
  iron: 1, steel: 1, chrome: 1, stone: 1, stone2: 1, wood: 1, wood2: 1, soil: 1,
  glass: 1, lamp: 1, lightbox: 1, signblue: 1, water: 1, foam: 1, paint: 1,
  sig_red: 1, sig_amber: 1, sig_green: 1, beacon: 1, foliage: 1, flower: 1,
};

let fail = 0;
function ok(name, cond, info) {
  if (!cond) fail++;
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined ? '  (' + info + ')' : ''));
}
function bytes(s) {
  const bin = atob(s), u = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
  return u.buffer;
}

const names = Object.keys(D);
ok('街のBlender部品が20種類そろっている', names.length >= 20, names.length + ' 種類');

const bad = [];
let totalTris = 0;
names.forEach(function (name) {
  const d = D[name];
  const qp = new Int16Array(bytes(d.p)), qn = new Int8Array(bytes(d.n));
  const qs = new Uint8Array(bytes(d.s)), qo = new Uint8Array(bytes(d.o));
  const qi = d.i32 ? new Uint32Array(bytes(d.i)) : new Uint16Array(bytes(d.i));
  const n = qs.length;
  totalTris += qi.length / 3;
  if (qp.length !== n * 3 || qn.length !== n * 3 || qo.length !== n || qi.length % 3 !== 0) {
    bad.push(name + ':配列長不一致'); return;
  }
  let nmax = 0, imax = 0, smax = 0;
  for (let k = 0; k < n; k++) {
    const l = Math.hypot(qn[k * 3] / 127, qn[k * 3 + 1] / 127, qn[k * 3 + 2] / 127);
    nmax = Math.max(nmax, Math.abs(l - 1));
    smax = Math.max(smax, qs[k]);
  }
  for (let k = 0; k < qi.length; k++) imax = Math.max(imax, qi[k]);
  const unknown = d.slots.filter(function (s) { return !KNOWN_SLOTS[s]; });
  if (nmax > 0.04 || imax >= n || smax >= d.slots.length || unknown.length) {
    bad.push(name + (unknown.length ? ' 未定義スロット:' + unknown : ' 異常値'));
  }
});
ok('すべての部品の頂点・法線・AO・スロット・三角形番号が正しい', bad.length === 0, bad.join(', ') || (totalTris + ' 三角形'));

// 地面に置く部品は y=0 以下に接地している（浮かんでいない）。壁掛け/橋用は除く
const mounted = { canopy: 1, shopAwning: 1, bridgeArch: 1 };
const floating = names.filter(function (n) {
  const b = D[n].b;
  return !mounted[n] && (b[1] > 0.05 || b[4] <= 0.1);
});
ok('地面に置く部品はすべて地面(y<=0.05)に接地している', floating.length === 0, floating.join(', '));

console.log(fail ? '\n' + fail + ' 件 失敗' : '\nすべて成功');
process.exit(fail ? 1 : 0);
