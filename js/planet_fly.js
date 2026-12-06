// 惑星へ降りる: 採掘艇の飛び方・パルスエンジン・大気圏への突入・着陸と離陸・惑星の上を歩く
//  飛ぶ: マウス 機首の向き ／ W 前進 ／ S ブレーキ・後退（宇宙ではキーを離すと自動でピタッと停止） ／ A D 横に傾ける（ロール）
//        Shift+W（または W二回押し）ブースト ／ Space パルスエンジン（宇宙でだけ。もう一度 Space か S で止まる。惑星や母船に近づくと自動で止まる）
//        E 着陸（地面の近くで）・着艦（母船の近くで）・船を降りる ／ Q 自動着艦（母船の近くで） ／ W 長押し（または Space）離陸
//  歩く: WASD ／ W二回押し・Shift 走る ／ Space ジャンプ、長押しでジェットパック ／ E 船に乗る ／ C 船を呼ぶ
//  速さ（大気の中: 巡航 100・最高 220・ブースト 460 m/s、宇宙: 停止 0・後退 -75・最高 520・ブースト 3,600 m/s、パルス 65,000 m/s）
//  採掘艇の状態 C: frame（その中にいる惑星。無ければ宙域の座標）, lp / lv（frame の座標での位置と速度）, lf / lu（前と上）, speed, state（fly / land / landed / takeoff）
(function () {
  'use strict';
  const COL = window.COL, V = COL.V, P = COL.PLANET;
  const F = COL.PFLY = {};
  const clamp = function (x, a, b) { return Math.min(b, Math.max(a, x)); };
  const smooth = function (a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const ease = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

  const SPD = F.SPD = {
    atmo: { min: 20, cruise: 100, max: 220, boost: 460 },
    space: { min: -75, cruise: 0, max: 520, boost: 3600 },
    pulse: 65000,
  };
  const PULSE_CHARGE = 0.65, LAND_ALT = 280, CLEAR = 5.5;
  F.LAND_ALT = LAND_ALT;

  // ---- 小さな道具 ----
  function rot(v, a, ang) {
    const c = Math.cos(ang), s = Math.sin(ang), d = (a[0] * v[0] + a[1] * v[1] + a[2] * v[2]) * (1 - c), x = V.cross(a, v);
    return [v[0] * c + x[0] * s + a[0] * d, v[1] * c + x[1] * s + a[1] * d, v[2] * c + x[2] * s + a[2] * d];
  }
  function perp(u) { return V.norm(V.cross(u, Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])); }
  function ortho(C) {
    C.lf = V.norm(C.lf);
    let r = V.cross(C.lf, C.lu);
    if (V.len(r) < 1e-6) r = perp(C.lf);
    r = V.norm(r);
    C.lu = V.norm(V.cross(r, C.lf));
  }
  const tangent = function (v, up) { const t = V.sub(v, V.mul(up, V.dot(v, up))); return V.len(t) > 1e-6 ? V.norm(t) : perp(up); };
  const _m = new THREE.Matrix4(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
  function quatOf(f, u) {
    const x = V.cross(u, f);
    _m.set(x[0], u[0], f[0], 0, x[1], u[1], f[1], 0, x[2], u[2], f[2], 0, 0, 0, 0, 1);
    return new THREE.Quaternion().setFromRotationMatrix(_m);
  }
  function basisOf(q) {
    _m.makeRotationFromQuaternion(q);
    const e = _m.elements;
    return { u: [e[4], e[5], e[6]], f: [e[8], e[9], e[10]] };
  }
  function slerpDir(a, b, t) {
    const d = clamp(V.dot(a, b), -1, 1), w = Math.acos(d);
    if (w < 1e-6) return b.slice();
    const s = Math.sin(w), ka = Math.sin((1 - t) * w) / s, kb = Math.sin(t * w) / s;
    return V.norm(V.add(V.mul(a, ka), V.mul(b, kb)));
  }
  const km = function (d) { return d < 1000 ? Math.round(d) + ' m' : d < 100000 ? (d / 1000).toFixed(1) + ' km' : Math.round(d / 1000) + ' km'; };
  F.km = km;

  // ================= 準備（採掘艇が出るとき） =================
  F.init = function (C, f, u) {
    C.frame = null; C.lp = C.pos.slice(); C.lv = C.vel.slice();
    C.lf = V.norm(f); C.lu = V.norm(u); ortho(C);
    C.speed = V.len(C.vel); C.state = 'fly'; C.pulse = 0; C.pulseT = 0; C.heat = 0; C.holdW = 0; C.stopPause = 0; C.alt = 1e9; C.atmo = false; C.scrape = 0; C.msgT = 0;
    F.syncRC(C);
  };
  // 宙域の座標（RC）での位置・速度・向きを決める（採掘・機関砲・着艦・描く物はこちらを使う）
  F.syncRC = function (C) {
    const pl = C.frame;
    if (pl) { C.pos = P.toRC(pl, C.lp); C.vel = P.dirToRC(pl, C.lv); C.f = P.dirToRC(pl, C.lf); C.u = P.dirToRC(pl, C.lu); }
    else { C.pos = C.lp.slice(); C.vel = C.lv.slice(); C.f = C.lf.slice(); C.u = C.lu.slice(); }
    C.r = V.norm(V.cross(C.f, C.u));
  };
  // 惑星の自転にいっしょに乗る（近づいたら惑星の座標、離れたら宙域の座標）
  function enterFrame(C, pl) {
    C.frame = pl; C.lp = P.toPL(pl, C.pos); C.lv = P.dirToPL(pl, C.vel); C.lf = P.dirToPL(pl, C.f); C.lu = P.dirToPL(pl, C.u); ortho(C);
  }
  function leaveFrame(C) {
    const pl = C.frame;
    if (P.list.indexOf(pl) >= 0) { C.lp = P.toRC(pl, C.lp); C.lv = P.dirToRC(pl, C.lv); C.lf = P.dirToRC(pl, C.lf); C.lu = P.dirToRC(pl, C.lu); ortho(C); }
    else { C.lp = C.pos.slice(); C.lv = C.vel.slice(); }
    C.frame = null;
  }
  function frameUpdate(C) {
    if (C.frame) {
      if (P.list.indexOf(C.frame) < 0 || V.len(C.lp) > C.frame.soi * 1.04) leaveFrame(C);
      return;
    }
    if (!P.active()) return;
    const nb = P.nearest(C.lp);
    if (nb && nb.d < nb.pl.soi) { C.pos = C.lp.slice(); C.vel = C.lv.slice(); C.f = C.lf.slice(); C.u = C.lu.slice(); enterFrame(C, nb.pl); }
  }
  // 高さ・大気の中か
  function where(C) {
    const pl = C.frame;
    if (!pl) { C.alt = 1e9; C.atmo = false; C.dir = null; return; }
    const r = V.len(C.lp);
    C.dir = V.mul(C.lp, 1 / r); C.rr = r;
    C.floorR = P.floorR(pl, C.dir);
    C.alt = r - C.floorR;
    C.atmo = r < pl.Ra;
  }

  // ================= パルスエンジン =================
  function pulseBlocked(C) {
    const SH = COL.SHIP;
    if (SH && V.len(V.sub(C.pos, SH.P)) < 1500) return 'パルスエンジン: 母船に近すぎます（1.5 km 離れてから）';
    const rocks = COL.SHIPS.rocks || [];
    for (let k = 0; k < rocks.length; k++) if (V.len(V.sub(C.pos, rocks[k].pos)) < rocks[k].rad + 350) return 'パルスエンジン: 隕石に近すぎます';
    return '';
  }
  // 進む先に惑星（大気の少し外）・母船・隕石があれば止める
  function pulseAhead(C) {
    const v = C.speed, look = v * 1.1 + 3000, f = C.f;
    for (let k = 0; k < P.list.length; k++) {
      const pl = P.list[k], d = V.len(V.sub(C.pos, pl.center)), lim = pl.Ra + 12000;
      if (d < lim + v * 0.5) return pl.name + 'に近づいたので、パルスエンジンを止めました';
      const to = V.sub(pl.center, C.pos), along = V.dot(to, f);
      if (along > 0 && along < look + pl.Ra) { const side = V.len(V.sub(to, V.mul(f, along))); if (side < lim && d - lim < look) return pl.name + 'に近づいたので、パルスエンジンを止めました'; }
    }
    const SH = COL.SHIP;
    if (SH && V.len(V.sub(C.pos, SH.P)) < 2500 + v * 0.6) return '母船に近づいたので、パルスエンジンを止めました';
    return '';
  }
  function stopPulse(C, msg) {
    if (C.pulse >= 1) C.speed = Math.min(C.speed, 1400);
    C.pulse = 0; C.pulseT = 0;
    if (msg) say(C, msg);
  }
  function say(C, msg) { C.msg = msg; C.msgT = 3.5; }

  // ================= 飛ぶ =================
  function autoLevel(C, dt, k) {
    const U = V.norm(C.lp), fu = V.dot(U, C.lf);
    if (Math.abs(fu) > 0.97) return;
    const w = V.norm(V.sub(U, V.mul(C.lf, fu)));
    const ang = Math.atan2(V.dot(V.cross(C.lu, w), C.lf), V.dot(C.lu, w));
    C.lu = rot(C.lu, C.lf, ang * Math.min(1, dt * k));
    ortho(C);
  }
  function groundAvoid(C, dt) {
    const pl = C.frame, r = V.len(C.lp), dir = V.mul(C.lp, 1 / r), fl = P.floorR(pl, dir);
    // 少し先の地面を見て、ぶつかりそうなら機首を上げる
    const ahead = V.add(C.lp, V.mul(C.lv, 0.9)), ar = V.len(ahead), af = P.floorR(pl, V.mul(ahead, 1 / ar));
    if (ar < af + 14 && V.dot(C.lf, dir) < 0.4) {
      const right = V.norm(V.cross(C.lf, C.lu)), k = clamp((af + 14 - ar) / 30, 0, 1) * 2.2 * dt;
      C.lf = rot(C.lf, right, k); C.lu = rot(C.lu, right, k); ortho(C);
    }
    if (r < fl + CLEAR) {
      C.lp = V.mul(dir, fl + CLEAR);
      const vn = V.dot(C.lv, dir);
      if (vn < 0) C.lv = V.sub(C.lv, V.mul(dir, vn));
      const fd = V.dot(C.lf, dir);
      if (fd < 0.02) { const right = V.norm(V.cross(C.lf, C.lu)), k = Math.min(0.5, (0.02 - fd) * 0.9 + dt); C.lf = rot(C.lf, right, k); C.lu = rot(C.lu, right, k); ortho(C); }
      C.scrape = 0.35;
      if (C.speed > 60) C.speed *= Math.max(0, 1 - dt * 1.5);
    }
  }
  function flyStep(C, inp, dt) {
    const pl = C.frame, space = !C.atmo;
    // ---- パルスエンジン ----
    if (inp.pulseKey) {
      if (C.pulse > 0) stopPulse(C, '');
      else if (!space) say(C, 'パルスエンジンは宇宙でだけ使えます（大気の外へ出てから）');
      else { const why = pulseBlocked(C); if (why) say(C, why); else { C.pulse = 0.01; C.pulseT = 0; if (COL.sfx) COL.sfx('pulse', 0); } }
    }
    if (C.pulse > 0) {
      C.pulseT += dt;
      C.pulse = C.pulseT < PULSE_CHARGE ? 0.01 + C.pulseT / PULSE_CHARGE * 0.5 : 1;
      if (inp.f < 0) stopPulse(C, '');
      else if (!space) stopPulse(C, '大気に入ったので、パルスエンジンを止めました');
      else if (C.pulse >= 1) { const why = pulseAhead(C); if (why) stopPulse(C, why); }
    }
    // ---- 向き（マウスで機首、A D でロール） ----
    const turn = C.pulse >= 1 ? 0.35 : 1, mr = 3.0 * dt;
    const yaw = clamp(-(inp.yaw || 0) * 0.95, -mr, mr) * turn, pitch = clamp((inp.pitch || 0) * 0.95, -mr, mr) * turn;
    const roll = (inp.s || 0) * 2.2 * dt * (C.pulse >= 1 ? 0.5 : 1);
    C.lf = rot(C.lf, C.lu, yaw);
    const right = V.norm(V.cross(C.lf, C.lu));
    C.lf = rot(C.lf, right, pitch); C.lu = rot(C.lu, right, pitch);
    C.lu = rot(C.lu, C.lf, roll);
    ortho(C);
    // 大気の中（とその少し上）では、傾けていないとき水平に戻る
    if (pl && C.rr < pl.Ra + 6000 && Math.abs(inp.s || 0) < 0.1) autoLevel(C, dt, C.atmo ? 1.8 : 0.6);
    // ---- 速さ（宇宙ではキーを離すとピタッと停止・S で強ブレーキと後退。大気の中では滑空巡航） ----
    const S = C.atmo ? SPD.atmo : SPD.space;
    const fIn = inp.f || 0;
    const boost = (inp.down || inp.run) && fIn > 0;
    let target, acc;
    if (C.pulse >= 1) {
      target = SPD.pulse; acc = 26000;
    } else if (C.pulse > 0) {
      target = Math.max(C.speed, S.cruise); acc = 100;
    } else if (space) {
      if (fIn > 0) {
        C.stopPause = 0;
        target = boost ? S.boost : S.max;
        if (C.mineLock) target = Math.min(target, 3);
        if (C.speed < 0) acc = 600;
        else if (boost) acc = 1400;
        else acc = C.speed < 35 ? 75 : C.speed < 150 ? 175 : 280;
      } else if (fIn < 0) {
        if (C.speed > 1.0) {
          target = 0;
          acc = Math.max(800, C.speed * 3.0);
          if (C.speed > 5) C.stopPause = 0.28;
        } else if ((C.stopPause || 0) > 0) {
          target = 0; C.speed = 0; acc = 900;
          C.stopPause = Math.max(0, C.stopPause - dt);
        } else {
          target = S.min;
          acc = Math.abs(C.speed) < 30 ? 85 : 165;
        }
      } else {
        C.stopPause = 0;
        target = 0;
        // キーを離すと慣性制御で狙った場所に停止（Shift 単独押しはさらに急停止）
        acc = inp.down ? Math.max(950, Math.abs(C.speed) * 4.0) : Math.max(260, Math.abs(C.speed) * 1.8);
      }
    } else {
      C.stopPause = 0;
      target = boost ? S.boost : fIn > 0 ? S.max : fIn < 0 ? S.min : S.cruise;
      if (C.speed > target) acc = C.speed > SPD.atmo.boost + 20 ? 950 : fIn < 0 ? 360 : 140;
      else acc = boost ? 280 : 135;
    }
    C.speed += clamp(target - C.speed, -acc * dt, acc * dt);
    if (space && C.pulse === 0 && target === 0 && Math.abs(C.speed) < 0.35) C.speed = 0;
    C.boost = boost && C.pulse === 0;
    // 大気圏突入の熱（大気の中で、大気の中の最高速より速いと出る）
    const hot = C.atmo && C.speed > SPD.atmo.boost + 40 ? clamp((C.speed - SPD.atmo.boost) / 1400, 0.25, 1) * (pl.T.atmo ? 1 : 0.15) : 0;
    C.heat += (hot - C.heat) * Math.min(1, dt * 3);
    // ---- 進む（宇宙で停止・微調整のときは横滑りもすぐ止める） ----
    const lvRate = C.pulse >= 1 ? 8 : (space && target === 0) ? 12 : (space && Math.abs(C.speed) < 80) ? 9 : 4.5;
    C.lv = V.lerp(C.lv, V.mul(C.lf, C.speed), Math.min(1, dt * lvRate));
    if (space && C.pulse === 0 && C.speed === 0 && target === 0 && V.len(C.lv) < 0.35) C.lv = [0, 0, 0];
    C.lp = V.add(C.lp, V.mul(C.lv, dt));
    if (pl) groundAvoid(C, dt);
  }

  // ================= 着陸・離陸 =================
  function startLand(C, dir1) {
    const pl = C.frame, s = P.surface(pl, dir1);
    if (s.water) return 'ここは水の上なので着陸できません。陸の上で E を押してください';
    if (s.lava) return '溶岩の上には着陸できません';
    const g = P.groundR(pl, dir1);
    let n = P.normalAt(pl, dir1, 3);
    const tilt = Math.acos(clamp(V.dot(n, dir1), -1, 1)), lim = 0.24;
    if (tilt > lim) n = slerpDir(dir1, n, lim / tilt);
    const f1 = tangent(C.lf, n);
    const r0 = V.len(C.lp);
    C.land = { t: 0, T: clamp((r0 - g) / 30 + 1.4, 2.2, 7), p0: C.lp.slice(), d0: V.mul(C.lp, 1 / r0), r0: r0, dir1: dir1, g1: g,
               q0: quatOf(C.lf, C.lu), q1: quatOf(f1, n), v0: C.speed };
    C.state = 'land'; C.pulse = 0; C.heat = 0;
    return '';
  }
  F.startLand = function (C) {
    const pl = C.frame;
    if (!pl) return '着陸できる地面がありません';
    const up = V.norm(C.lp), fw = tangent(C.lf, up), ahead = Math.min(70, Math.max(0, C.speed) * 0.6);
    return startLand(C, V.norm(V.add(up, V.mul(fw, ahead / pl.R))));
  };
  function landStep(C, dt) {
    const L = C.land, pl = C.frame;
    L.t += dt;
    const k = Math.min(1, L.t / L.T), e = ease(k);
    const dir = slerpDir(L.d0, L.dir1, ease(Math.min(1, k * 1.25)));
    const rEnd = L.g1 + 0.02;
    let r = L.r0 + (rEnd - L.r0) * (1 - Math.pow(1 - k, 2.2));
    const gr = P.groundR(pl, dir) + 0.02;
    if (r < gr) r = gr;
    const np = V.mul(dir, r);
    C.lv = V.mul(V.sub(np, C.lp), 1 / Math.max(dt, 1e-4));
    C.lp = np;
    const q = _qa.copy(L.q0).slerp(L.q1, e), b = basisOf(q);
    C.lf = b.f; C.lu = b.u; ortho(C);
    C.speed = L.v0 * (1 - e);
    if (k >= 1) {
      C.state = 'landed'; C.lv = [0, 0, 0]; C.speed = 0; C.lp = V.mul(L.dir1, L.g1 + 0.02);
      const b1 = basisOf(L.q1); C.lf = b1.f; C.lu = b1.u; ortho(C);
      if (COL.sfx) COL.sfx('land', 0);
    }
  }
  F.startTakeoff = function (C) {
    if (C.state !== 'landed') return;
    const up = V.norm(C.lp);
    C.to = { t: 0, r0: V.len(C.lp), dir: up, q0: quatOf(C.lf, C.lu), q1: quatOf(tangent(C.lf, up), up) };
    C.state = 'takeoff';
    if (COL.sfx) COL.sfx('takeoff', 0);
  };
  function takeoffStep(C, dt) {
    const T = C.to, pl = C.frame;
    T.t += dt;
    const k = Math.min(1, T.t / 2.6), e = ease(k);
    const np = V.mul(T.dir, Math.max(T.r0 + 30 * e, P.floorR(pl, T.dir) + 0.02));
    C.lv = V.mul(V.sub(np, C.lp), 1 / Math.max(dt, 1e-4));
    C.lp = np;
    const b = basisOf(_qb.copy(T.q0).slerp(T.q1, e));
    C.lf = b.f; C.lu = b.u; ortho(C);
    C.speed = 0;
    if (k >= 1) { C.state = 'fly'; C.speed = 40; C.lv = V.mul(C.lf, 40); }
  }

  // ================= 毎フレーム（採掘艇に乗っているとき） =================
  //  inp に足す物: pulseKey（Space を押した瞬間）, up（Space を押している）, down（Shift）
  //  戻り値 { text: 画面の案内, act: 'exit'（降りる）| '' }
  F.step = function (C, inp, dt, use) {
    if (!C.frame) { C.lp = C.pos.slice(); C.lv = C.vel.slice(); C.lf = C.f ? C.f.slice() : C.lf; C.lu = C.u ? C.u.slice() : C.lu; }
    frameUpdate(C);
    where(C);
    C.msgT = Math.max(0, (C.msgT || 0) - dt);
    C.scrape = Math.max(0, (C.scrape || 0) - dt);
    let text = '', act = '';
    if (C.state === 'land') { landStep(C, dt); text = '着陸中…'; }
    else if (C.state === 'takeoff') { takeoffStep(C, dt); text = '離陸中…'; }
    else if (C.state === 'landed') {
      C.lv = [0, 0, 0]; C.speed = 0;
      C.holdW = inp.f > 0 ? C.holdW + dt : 0;
      if (C.holdW > 0.35 || inp.pulseKey) F.startTakeoff(C);
      else if (use) act = 'exit';
      text = 'E: 船を降りる　／　W 長押し（または Space）: 離陸';
    } else {
      flyStep(C, inp, dt);
      where(C);
      if (C.frame && C.alt < LAND_ALT && C.pulse === 0) {
        if (use) { const why = F.startLand(C); if (why) say(C, why); }
        else text = 'E: 着陸する（高度 ' + Math.round(C.alt) + ' m）';
      }
    }
    F.syncRC(C);
    if (C.msgT > 0 && C.msg) text = C.msg;
    else if (!text && C.pulse > 0 && C.pulse < 1) text = 'パルスエンジン 起動中…';
    return { text: text, act: act };
  };

  // ================= 画面の表示 =================
  F.modeName = function (C) {
    if (C.state === 'landed') return '着陸中（停止）';
    if (C.state === 'land') return '着陸中';
    if (C.state === 'takeoff') return '離陸中';
    if (C.pulse >= 1) return 'パルスエンジン';
    if (C.pulse > 0) return 'パルス起動中';
    if (C.frame && C.atmo) return C.frame.T.atmo ? '大気圏内の飛行' : '低空の飛行';
    if (Math.abs(C.speed) < 0.5) return '宇宙（停止中）';
    return C.speed < -0.5 ? '宇宙（後退）' : '宇宙の飛行';
  };
  F.hudLines = function (C) {
    const L = [];
    const pl = C.frame;
    if (pl) {
      L.push('惑星　　 ' + pl.name + '（' + pl.T.label + '）');
      L.push('高度　　 ' + (C.alt < 100000 ? Math.round(C.alt).toLocaleString() + ' m' : km(C.alt)) + (C.atmo ? '' : '（宇宙）'));
    } else {
      const nb = P.active() ? P.nearest(C.pos) : null;
      if (nb) L.push('近くの惑星 ' + nb.pl.name + '（地表まで ' + km(Math.max(0, nb.d - nb.pl.R)) + '）');
    }
    L.push('飛び方　 ' + F.modeName(C));
    const spAbs = Math.abs(C.speed);
    const spTag = C.speed < -0.5 ? '（後退）' : (!C.atmo && C.state === 'fly' && spAbs < 0.5 ? '（停止）' : '');
    L.push('速度　　 ' + Math.round(spAbs).toLocaleString() + ' m/s（時速 ' + Math.round(spAbs * 3.6).toLocaleString() + ' km）' + spTag);
    return L;
  };
  F.helpText = function (C) {
    if (C.state === 'landed') return 'E 船を降りる ／ W 長押し・Space 離陸';
    if (C.frame && C.atmo) return 'マウス 向き ／ W 加速 ／ S 減速 ／ A D ロール ／ Shift+W ブースト ／ 地面の近くで E 着陸';
    return 'マウス 向き ／ W 前進 ／ S ブレーキ・後退（離すと自動停止） ／ A D ロール ／ Shift+W ブースト ／ Space パルス';
  };

  // ================= 惑星の上を歩く =================
  //  Fo: { pl, p（足もと。惑星の座標）, v, fwd（水平の前）, pitch, fuel（ジェットパック 0〜1）, swim, grounded }
  F.makeFoot = function (C) {
    const pl = C.frame, up = V.norm(C.lp), right = V.norm(V.cross(tangent(C.lf, up), up));
    // 大型重採掘艦（翼幅 34m）の左翼の外 20.5m の地面に降りる（降りられなければ右）
    let d = V.norm(V.add(up, V.mul(right, -20.5 / pl.R)));
    if (P.surface(pl, d).lava || P.surface(pl, d).water) d = V.norm(V.add(up, V.mul(right, 20.5 / pl.R)));
    const p = V.mul(d, P.groundR(pl, d) + 0.05);
    return { pl: pl, p: p, v: [0, 0, 0], fwd: tangent(C.lf, d), pitch: 0, fuel: 1, swim: false, grounded: true, spaceT: 0, hot: 0 };
  };
  const HEAD = 1.85, FLOAT = 1.45;
  F.EYE = 1.7;
  F.footStep = function (Fo, inp, dt) {
    const pl = Fo.pl;
    let up = V.norm(Fo.p);
    if (inp.yaw) { const rt = V.cross(Fo.fwd, up); Fo.fwd = V.norm(V.add(V.mul(Fo.fwd, Math.cos(inp.yaw)), V.mul(rt, Math.sin(inp.yaw)))); }
    Fo.pitch = clamp(Fo.pitch + (inp.pitch || 0), -1.55, 1.55);
    Fo.fwd = tangent(Fo.fwd, up);
    const right = V.cross(Fo.fwd, up);
    const r0 = V.len(Fo.p), s0 = P.surface(pl, up), g0 = P.groundR(pl, up), grounded = r0 <= g0 + 0.03;
    const seaR = pl.R + (pl.sea || 0);
    Fo.swim = s0.water && s0.depth > FLOAT && r0 <= seaR - FLOAT + 0.3;
    // 動き（走る: W二回押しか Shift。泳いでいるとき Shift は潜る）
    const run = inp.run || (inp.down && !Fo.swim);
    const sp = Fo.swim ? (run ? 5 : 2.5) : (run ? 10 : 5);
    let t = V.add(V.mul(Fo.fwd, inp.f || 0), V.mul(right, inp.s || 0));
    const tl = V.len(t);
    t = V.mul(t, tl > 1 ? sp / tl : sp);
    let vUp = V.dot(Fo.v, up);
    const hz = V.sub(Fo.v, V.mul(up, vUp));
    // ジェットパック: Space を押し続けると上がる（燃料は約4秒、地面で約2秒で戻る）
    Fo.spaceT = inp.up && !Fo.swim ? Fo.spaceT + dt : 0;
    const jet = Fo.spaceT > 0.16 && Fo.fuel > 0;
    Fo.jet = jet;
    const h2 = V.lerp(hz, jet ? V.mul(t, 1.6) : t, Math.min(1, dt * (Fo.swim ? 4 : grounded ? 12 : jet ? 2.2 : 1.2)));
    let jumped = false;
    if (Fo.swim) {
      const wantV = inp.down ? -2 : clamp((seaR - FLOAT - r0) * 4, -2, 2);
      vUp += (wantV - vUp) * Math.min(1, dt * 6);
    } else {
      vUp -= pl.g * dt;
      if (jet) { vUp += (pl.g + 15) * dt; if (vUp > 9) vUp = 9; Fo.fuel = Math.max(0, Fo.fuel - dt / 4); }
      if (grounded) { if (vUp < 0) vUp = 0; if (inp.jump) { vUp = 5; jumped = true; } }
    }
    if (grounded && !jet) Fo.fuel = Math.min(1, Fo.fuel + dt / 2.2);
    Fo.v = V.add(h2, V.mul(up, vUp));
    const old = Fo.p.slice();
    let np = V.add(Fo.p, V.mul(Fo.v, dt));
    let r1 = V.len(np), d1 = V.mul(np, 1 / r1);
    const s1 = P.surface(pl, d1);
    // 溶岩には入れない
    if (s1.lava) {
      np = V.add(old, V.mul(up, Math.max(0, vUp) * dt)); Fo.v = V.mul(up, Math.max(0, vUp));
      Fo.hot = 2; r1 = V.len(np); d1 = V.mul(np, 1 / r1);
    }
    let g1 = P.groundR(pl, d1);
    // 急すぎる上り坂（約51°）は登れない
    const hd = V.len(V.sub(np, old));
    if (!jet && g1 > g0 && g1 - Math.max(g0, r0) > hd * 1.25 + 0.05 && r1 < g1) {
      np = V.add(old, V.mul(up, vUp * dt)); r1 = V.len(np); d1 = V.mul(np, 1 / r1); g1 = P.groundR(pl, d1);
      Fo.v = V.mul(up, vUp);
    }
    // 地面より下へは行かない。下り坂は地面に沿って降りる
    let onG = r1 <= g1;
    if (!onG && grounded && !jumped && !jet && !Fo.swim && r1 - g1 < hd * 1.5 + 0.1) onG = true;
    if (onG) {
      np = V.mul(d1, g1);
      const nu = d1, vn = V.dot(Fo.v, nu);
      if (vn < 0) Fo.v = V.sub(Fo.v, V.mul(nu, vn));
    }
    // 岩や木の幹、着陸している自分の船にはめり込まない
    if (P.propPush) P.propPush(pl, np);
    if (Fo.ship) shipPush(Fo.ship, np);
    Fo.p = np;
    Fo.grounded = onG;
    Fo.hot = Math.max(0, (Fo.hot || 0) - dt);
    return Fo;
  };
  // 大型重採掘艦の当たり判定から押し出す（胴体＋鉱石ポッド。高い外翼の下は歩ける）。C の座標は惑星の座標
  function shipPush(C, np) {
    if (C.state !== 'landed' || !C.lp) return;
    const d = V.sub(np, C.lp), rt = V.cross(C.lf, C.lu);
    const x = V.dot(d, rt), y = V.dot(d, C.lu), z = V.dot(d, C.lf), m = 0.35;
    // 胴体と両舷鉱石ポッド（幅 ±10.2m・長さ -16.8〜+18.9m・高さ 7.4m）。高所（ジェットパック中）は外翼 ±17m も押し出す
    const inWing = y > 2.1 && y < 5.8 && z > -13.2 - m && z < 5.0 + m;
    const X = (inWing ? 17.0 : 10.2) + m, Z0 = -16.8 - m, Z1 = 18.9 + m;
    if (y > 7.4 || y < -1 || Math.abs(x) > X || z < Z0 || z > Z1) return;
    const ex = X - Math.abs(x), e0 = z - Z0, e1 = Z1 - z;
    let nx = x, nz = z;
    if (ex <= e0 && ex <= e1) nx = Math.sign(x || 1) * X; else if (e0 < e1) nz = Z0; else nz = Z1;
    const out = V.add(C.lp, V.add(V.add(V.mul(rt, nx), V.mul(C.lu, y)), V.mul(C.lf, nz)));
    np[0] = out[0]; np[1] = out[1]; np[2] = out[2];
  }
  F.footEye = function (Fo) { const up = V.norm(Fo.p); return V.add(Fo.p, V.mul(up, F.EYE)); };
  F.footLook = function (Fo) { const up = V.norm(Fo.p); return V.add(V.mul(Fo.fwd, Math.cos(Fo.pitch)), V.mul(up, Math.sin(Fo.pitch))); };

  // 船を呼ぶ: 目の前に飛んできて着陸する
  F.summon = function (C, Fo) {
    const pl = Fo.pl, up = V.norm(Fo.p);
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4, dirH = V.add(V.mul(Fo.fwd, Math.cos(a)), V.mul(V.cross(Fo.fwd, up), Math.sin(a)));
      const d = V.norm(V.add(up, V.mul(dirH, 30 / pl.R))), s = P.surface(pl, d);
      if (s.water || s.lava) continue;
      if (C.frame !== pl) { C.frame = pl; }
      const g = P.groundR(pl, d), from = V.mul(V.norm(V.add(d, V.mul(dirH, 260 / pl.R))), g + 220);
      C.lp = from; C.lf = tangent(V.mul(dirH, -1), d); C.lu = V.norm(from); ortho(C);
      C.speed = 120; C.state = 'fly';
      const why = startLand(C, d);
      if (!why) { C.land.T = 5; return ''; }
    }
    return 'ここには船を降ろせる地面がありません';
  };

  // 惑星の目印（宇宙を飛んでいるとき）: [{ pos, label }]
  F.planetMarks = function (C) {
    const out = [];
    P.list.forEach(function (pl) {
      if (C.frame === pl && C.atmo) return;
      const d = V.len(V.sub(C.pos, pl.center));
      out.push({ pos: pl.center, label: '◯ ' + pl.name + '（' + pl.T.label + '） ' + km(Math.max(0, d - pl.R)) });
    });
    return out;
  };
})();
