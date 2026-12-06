// 高層ビル・彫刻塔（Blender で作った形 js/towers_data.js）を Node で確かめる:  node tests/towers.test.cjs
const path = require('path');
globalThis.self = globalThis; globalThis.window = globalThis;
globalThis.atob = globalThis.atob || function (s) { return Buffer.from(s, 'base64').toString('binary'); };
require(path.join(__dirname, '..', 'js', 'towers_data.js'));

const D = window.COL_TOWER_DATA || {};
const REQUIRED = [
  'twTwist', 'twPod', 'twFlare', 'twTri', 'twBlade',
  'twOcta', 'twSail', 'twDiamond', 'twSpiral', 'twBamboo',
  'twArch', 'twLotus', 'twGherkin', 'twSlant', 'twTwinTwist',
  'halo', 'haloG', 'lattice', 'latticeG', 'helixG',
  'crown', 'crownG', 'saucer', 'saucerG', 'ringTilt',
  'exoCage', 'exoCageG', 'spireDeco', 'spireDecoG',
  'skyFin', 'skyFinG', 'diagrid', 'skyGardenRing',
];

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

const missing = REQUIRED.filter(function (k) { return !D[k]; });
ok('高層ビル・外骨格・クラウンのBlender部品33種がすべてそろっている', missing.length === 0, Object.keys(D).length + ' 種類' + (missing.length ? ' 不足:' + missing.join(',') : ''));

const bad = [];
let totalTris = 0;
REQUIRED.forEach(function (name) {
  const d = D[name];
  if (!d) return;
  const qp = new Int16Array(bytes(d.p)), qn = new Int8Array(bytes(d.n)), qu = new Uint16Array(bytes(d.u));
  const qi = d.i32 ? new Uint32Array(bytes(d.i)) : new Uint16Array(bytes(d.i));
  const n = qu.length;
  totalTris += qi.length / 3;
  if (qp.length !== n * 3 || qn.length !== n * 3 || qi.length % 3 !== 0 || n === 0) {
    bad.push(name + ':配列長異常'); return;
  }
  let nmax = 0, imax = 0, umin = 1e9, umax = -1;
  for (let k = 0; k < n; k++) {
    const l = Math.hypot(qn[k * 3] / 127, qn[k * 3 + 1] / 127, qn[k * 3 + 2] / 127);
    nmax = Math.max(nmax, Math.abs(l - 1));
    umin = Math.min(umin, qu[k]); umax = Math.max(umax, qu[k]);
  }
  for (let k = 0; k < qi.length; k++) imax = Math.max(imax, qi[k]);
  if (nmax > 0.04 || imax >= n || !(d.um > 0) || umax <= umin) {
    bad.push(name + ':法線/頂点番号/UV異常');
  }
  if (name.slice(0, 2) === 'tw') {
    // 塔本体は高さ [0, 1]・半径 0.52 以内に収まっていること
    const b = d.b;
    if (Math.abs(b[1]) > 0.02 || Math.abs(b[4] - 1.0) > 0.03 || Math.max(Math.abs(b[0]), Math.abs(b[3]), Math.abs(b[2]), Math.abs(b[5])) > 0.56) {
      bad.push(name + ':正規化範囲外(' + b.map(function (v) { return v.toFixed(2); }).join(',') + ')');
    }
  }
});
ok('すべての高層ビル部品の頂点・法線・周長UV・正規化寸法が正しい', bad.length === 0, bad.join(', ') || (totalTris + ' 三角形'));

// twArch の側面に横方向のUV勾配がある（窓が潰れない）ことを検証
const archD = D.twArch;
const archU = new Uint16Array(bytes(archD.u)), archI = new Uint16Array(bytes(archD.i));
let nonDegU = 0;
for (let k = 0; k < archI.length; k += 3) {
  const u0 = archU[archI[k]], u1 = archU[archI[k + 1]], u2 = archU[archI[k + 2]];
  if (Math.max(u0, u1, u2) - Math.min(u0, u1, u2) > 500) nonDegU++;
}
ok('twArch(スカイゲート塔)の側面周長UVが正常に展開されている', nonDegU >= 30, nonDegU + ' 面');

console.log(fail ? '\n' + fail + ' 件 失敗' : '\nすべて成功');
process.exit(fail ? 1 : 0);
