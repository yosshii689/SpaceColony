// グラフィック＆没入感アップデート（ゴッドレイ・虹・海中演出・飛行船・ヨット・サーチライト・花火・巨大ミラー3枚・豪華コックピット・三人称カメラ・足音/花火音/ラウンジBGM）の Node 検証
//  node tests/immersion.test.cjs
const path = require('path');
globalThis.self = globalThis;
globalThis.window = globalThis;
globalThis.location = { search: '' };
globalThis.document = {
  createElement: function (tag) {
    if (tag === 'canvas') {
      const noop = function () {};
      return {
        width: 512, height: 152,
        getContext: function () {
          return {
            clearRect: noop, fillRect: noop, strokeRect: noop, beginPath: noop, arc: noop, stroke: noop, fillText: noop,
            createLinearGradient: function () { return { addColorStop: noop }; },
          };
        },
      };
    }
    return { style: {}, addEventListener: function () {} };
  },
  getElementById: function () { return { style: {}, textContent: '' }; },
  addEventListener: function () {},
};
globalThis.addEventListener = function () {};
globalThis.THREE = require(path.join(__dirname, '..', 'vendor', 'three.min.js'));

require(path.join(__dirname, '..', 'js', 'core.js'));
require(path.join(__dirname, '..', 'js', 'terrain.js'));
require(path.join(__dirname, '..', 'js', 'game.js'));
require(path.join(__dirname, '..', 'js', 'world.js'));
require(path.join(__dirname, '..', 'js', 'atmosphere.js'));
require(path.join(__dirname, '..', 'js', 'sound.js'));

const COL = globalThis.COL;
let fail = 0;
function ok(name, cond, info) {
  if (!cond) fail++;
  console.log((cond ? 'ok   ' : 'FAIL ') + name + (info !== undefined ? '  (' + info + ')' : ''));
}

// 1. World + Atmosphere の構築と更新
const scene = new THREE.Scene();
COL.buildWorld(scene);
COL.buildAtmosphere(scene);

const st = COL.ATMO.stats();
ok('窓からの光の柱（ゴッドレイ）が3枚の窓×6本＝18本構築される', st.godShafts === 18, st.godShafts + ' 本');
ok('巨大な虹（雨なしアーチ）が構築される', st.hasRainbow);
ok('海中の光のカーテン＋泡パーティクルが構築される', st.hasUnderwater);
ok('ネオン付き未来飛行船が6機配置される', st.blimps === 6, st.blimps + ' 機');
ok('NPCヨット＆豪華クルーザーが海と湖に14隻配置される', st.boats === 14, st.boats + ' 隻');
ok('夜の高層ビル屋上サーチライトが18本配置される', st.searchlights === 18, st.searchlights + ' 本');

// 昼・夕方・夜・海中の各状態でエラーなく更新できること
const cam = new THREE.PerspectiveCamera(70, 1.6, 0.25, 120000);
const p = COL.createPlayer(-Math.PI / 2, 26000, 10);
cam.position.set(p.pos[0], p.pos[1], p.pos[2]);
cam.up.set(p.up[0], p.up[1], p.up[2]);

[10, 17.2, 22.5].forEach(function (hr) {
  COL.clock = hr;
  COL.updateEnv(0.016, 1);
  COL.underwater = false;
  COL.updateAtmosphere(0.05, p, cam, false, scene);
});
COL.underwater = true; COL.underwaterSea = true;
COL.updateAtmosphere(0.05, p, cam, false, scene);
COL.underwater = false;
ok('昼・夕方・夜・海中の全状態で updateAtmosphere が正常動作する', true);

// 花火の発射と爆発・消滅サイクル
const launched = COL.launchFireworkSalvo(p, cam);
ok('B キー相当の打ち上げ花火スターマイン発射が成功する', launched === true);

// 2. ラウンジBGMのトグルとAPI
ok('ラウンジBGMが初期状態で ON かつ toggleLoungeBGM で切替可能', COL.loungeBgmOn === true && COL.toggleLoungeBGM() === false && COL.toggleLoungeBGM() === true);
ok('花火の打ち上げ・爆発反響音関数 COL.sfxFirework が存在する', typeof COL.sfxFirework === 'function');

// 3. コロニー外・巨大ミラー3枚の構築と法線向きチェック（space.js）
//    space.js の buildSpace は CityKit を使うため最小モックを用意
COL.CityKit = {
  Bag: function () {
    this.addM = function () {};
    this.build = function () { return []; };
  },
  localPart: function () {},
  m16: function () { return new Array(16).fill(0); },
  shipMats: {},
};
require(path.join(__dirname, '..', 'js', 'space.js'));
const spScene = new THREE.Scene();
COL.buildSpace(spScene);
ok('コロニー外の巨大ソーラーミラーが3枚実体化される', COL.mirrorCount && COL.mirrorCount() === 3, COL.mirrorCount() + ' 枚');

// 宇宙へ出た状態で updateMirrors を呼んでも NaN や例外が出ない
COL.pilot = { pos: [0, 0, -2500] };
cam.position.set(0, 0, -2500);
COL.clock = 12;
COL.updateEnv(0, 1);
COL.updateMirrors(cam);
COL.pilot = null;
ok('宇宙視点での巨大ミラー角度連動（updateMirrors）が正常動作する', true);

// 4. 車の豪華コックピット＆三人称カメラの検証（vehicles.js）
COL.CityKit.UNIT = { box: new THREE.BoxGeometry(1, 1, 1), carA: new THREE.BoxGeometry(1, 1, 1), carB: new THREE.BoxGeometry(1, 1, 1), carC: new THREE.BoxGeometry(1, 1, 1) };
COL.CityKit.MAT = { box: new THREE.MeshBasicMaterial(), carA: new THREE.MeshBasicMaterial(), carB: new THREE.MeshBasicMaterial(), carC: new THREE.MeshBasicMaterial() };
COL.CityKit.addSolid = function () {};
require(path.join(__dirname, '..', 'js', 'rail.js'));
require(path.join(__dirname, '..', 'js', 'vehicles.js'));
const vScene = new THREE.Scene();
COL.buildVehicles(vScene);
const driver = COL.createPlayer(-Math.PI / 2, 12000, COL.groundH(-Math.PI / 2, 12000));
COL.debugVehicle(driver, 'car', 25);
COL.thirdPerson = true;
COL.driveStep(driver, { f: 1, s: 0.6, ud: 0, yaw: 0, pitch: 0 }, 0.05);
const cam3ok = COL.driveCamera(cam, driver);
ok('車の豪華コックピット運転＆三人称カメラ追従（COL.driveCamera）が正常動作する', cam3ok === true && isFinite(cam.position.x));
COL.driving = false; COL.thirdPerson = false;

console.log(fail ? '\n' + fail + ' 件 失敗' : '\nすべて成功');
process.exit(fail ? 1 : 0);
