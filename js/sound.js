// 環境音: 風・街のざわめき・波・鳥のさえずり・エンジン音・モノレールの走行音・ドックの低い音
//  音声ファイルは使わず、ブラウザの音声合成（Web Audio）でその場で作る
(function () {
  'use strict';
  const COL = window.COL;
  let ctx = null, master = null, bgmGain = null, muted = false, bgmOn = true, timer = 0, chirpT = 2, songT = 4, nbuf = null;
  let stepAcc = 0, stepSide = 0, jazzBeatT = 0, jazzStep = 0, loungeLevel = 0;
  const g = {};                       // 音ごとの音量つまみ
  let engine = null, rail = null;

  function noiseBuffer() {
    const len = ctx.sampleRate * 3, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }
  // 雑音にフィルターをかけた持続音
  function noiseLoop(name, buf, type, freq, q) {
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), gain = ctx.createGain();
    src.buffer = buf; src.loop = true;
    f.type = type; f.frequency.value = freq; f.Q.value = q || 0.7;
    gain.gain.value = 0;
    src.connect(f); f.connect(gain); gain.connect(master);
    src.start(0, Math.random() * 2);
    g[name] = gain;
    return f;
  }
  function tone(name, type, freq, cutoff) {
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), gain = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    f.type = 'lowpass'; f.frequency.value = cutoff;
    gain.gain.value = 0;
    o.connect(f); f.connect(gain); gain.connect(master);
    o.start();
    g[name] = gain;
    return o;
  }
  // 最初のクリックやキー操作のときに呼ぶ（ブラウザは操作の前に音を出せない）
  COL.initSound = function () {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.55;
      master.connect(ctx.destination);
      bgmGain = ctx.createGain();
      bgmGain.gain.value = 0;
      const bgmLP = ctx.createBiquadFilter();
      bgmLP.type = 'lowpass'; bgmLP.frequency.value = 2100;
      bgmGain.connect(bgmLP); bgmLP.connect(master);
      const buf = noiseBuffer();
      nbuf = buf;
      noiseLoop('wind', buf, 'lowpass', 380, 0.5);
      noiseLoop('city', buf, 'lowpass', 170, 0.6);
      noiseLoop('waves', buf, 'bandpass', 520, 0.6);
      noiseLoop('rush', buf, 'bandpass', 900, 0.8);      // 速く動いたときの風切り音
      noiseLoop('dock', buf, 'lowpass', 90, 1.2);
      engine = tone('engine', 'sawtooth', 60, 420);
      rail = tone('rail', 'triangle', 90, 600);
    } catch (e) { ctx = null; }
  };
  // クジラの潮吹き: 「シュー」という息の音（近いほど大きい）
  COL.whaleBlowSound = function (dist) {
    if (!ctx || muted || ctx.state !== 'running' || !nbuf) return;
    const k = Math.max(0, 1 - dist / 1200);
    if (k <= 0) return;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t0 = ctx.currentTime;
    src.buffer = nbuf; f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 0.6;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.35 * k * k, t0 + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 2.4);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0, Math.random() * 0.5); src.stop(t0 + 2.5);
  };
  // クジラの歌: 低い音がゆっくり上がって下がる（海の中で、クジラが近いとき）
  function whaleSong(k) {
    const o = ctx.createOscillator(), vib = ctx.createOscillator(), vg = ctx.createGain(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t0 = ctx.currentTime;
    const base = 90 + Math.random() * 110, len = 3 + Math.random() * 2.5;
    o.type = 'sine';
    o.frequency.setValueAtTime(base, t0);
    o.frequency.exponentialRampToValueAtTime(base * (1.6 + Math.random()), t0 + len * 0.4);
    o.frequency.exponentialRampToValueAtTime(base * (0.9 + Math.random() * 0.5), t0 + len);
    vib.frequency.value = 5 + Math.random() * 3; vg.gain.value = base * 0.02;
    vib.connect(vg); vg.connect(o.frequency);
    f.type = 'lowpass'; f.frequency.value = 900;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.09 * k, t0 + 0.6);
    g.gain.linearRampToValueAtTime(0.06 * k, t0 + len * 0.7);
    g.gain.linearRampToValueAtTime(0, t0 + len);
    o.connect(f); f.connect(g); g.connect(master);
    o.start(t0); vib.start(t0); o.stop(t0 + len + 0.1); vib.stop(t0 + len + 0.1);
  }
  // 短い効果音: laser（機関砲）, elaser（敵の弾。距離 d で小さく）, hit（命中）, hurt（被弾）, boom（爆発）, warp（ワープ・購入）, coin（売れた）
  COL.sfx = function (kind, d) {
    if (!ctx || muted || ctx.state !== 'running') return;
    const t0 = ctx.currentTime, g = ctx.createGain();
    g.connect(master);
    const tone1 = function (type, f0, f1, len, vol) {
      const o = ctx.createOscillator();
      o.type = type; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + len);
      g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0005, t0 + len);
      o.connect(g); o.start(t0); o.stop(t0 + len + 0.05);
    };
    const noise1 = function (freq, len, vol) {
      if (!nbuf) return;
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter();
      src.buffer = nbuf; f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t0); f.frequency.exponentialRampToValueAtTime(60, t0 + len);
      g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0005, t0 + len);
      src.connect(f); f.connect(g); src.start(t0, Math.random()); src.stop(t0 + len + 0.05);
    };
    const far = Math.max(0, 1 - (d || 0) / 1500);
    if (kind === 'laser') tone1('square', 1400, 300, 0.09, 0.05);
    else if (kind === 'elaser') { if (far > 0) tone1('sawtooth', 700, 160, 0.16, 0.05 * far); }
    else if (kind === 'hit') tone1('triangle', 900, 1800, 0.07, 0.06);
    else if (kind === 'hurt') noise1(1800, 0.25, 0.25);
    else if (kind === 'boom') noise1(900, 1.4, 0.45);
    else if (kind === 'warp') tone1('sine', 120, 1600, 3.0, 0.12);
    else if (kind === 'coin') { tone1('triangle', 880, 1760, 0.35, 0.08); }
    else if (kind === 'pulse') tone1('sawtooth', 90, 900, 1.2, 0.07);        // パルスエンジンの起動
    else if (kind === 'land') noise1(500, 0.9, 0.18);                        // 着陸（脚が地面に着く）
    else if (kind === 'takeoff') noise1(1400, 1.6, 0.16);                    // 離陸の噴射
    else if (kind === 'thud') { noise1(260, 0.7, 0.40); tone1('sine', 95, 38, 0.5, 0.22); }   // 巨大なミノが一気に落ちて着いた（js/mino.js）
    else if (kind === 'blast') {                                              // そろった段が砕ける（ドンッ。js/mino.js）
      noise1(2600, 0.6, 0.38);
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(150, t0); o.frequency.exponentialRampToValueAtTime(40, t0 + 0.5);
      og.gain.setValueAtTime(0.32, t0); og.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.55);
      o.connect(og); og.connect(master); o.start(t0); o.stop(t0 + 0.6);
    }
    else if (kind === 'fanfare') {                                            // 4行そろえて消した・レベルクリア（ド・ミ・ソ・ド）
      [523, 659, 784, 1047].forEach(function (f, i) {
        const o = ctx.createOscillator(), gg = ctx.createGain(), t1 = t0 + i * 0.11, len = i === 3 ? 0.7 : 0.16;
        o.type = 'square'; o.frequency.value = f;
        gg.gain.setValueAtTime(0.0001, t1); gg.gain.linearRampToValueAtTime(0.06, t1 + 0.01); gg.gain.exponentialRampToValueAtTime(0.0005, t1 + len);
        o.connect(gg); gg.connect(master); o.start(t1); o.stop(t1 + len + 0.05);
      });
    }
  };

  // ---- 花火の打ち上げ音＆ドンッという反響音（距離に応じて減衰） ----
  COL.sfxFirework = function (kind, dist) {
    if (!ctx || muted || ctx.state !== 'running' || !nbuf) return;
    const k = Math.max(0, 1 - (dist || 0) / 2600);
    if (k <= 0.01) return;
    const att = k * k;
    const t0 = ctx.currentTime;
    if (kind === 'launch') {
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(460 + Math.random() * 140, t0);
      o.frequency.exponentialRampToValueAtTime(1650 + Math.random() * 350, t0 + 0.65);
      og.gain.setValueAtTime(0.0001, t0);
      og.gain.linearRampToValueAtTime(0.032 * att, t0 + 0.08);
      og.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.72);
      o.connect(og); og.connect(master); o.start(t0); o.stop(t0 + 0.76);
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), ng = ctx.createGain();
      src.buffer = nbuf; f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 1.6;
      ng.gain.setValueAtTime(0.045 * att, t0); ng.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.65);
      src.connect(f); f.connect(ng); ng.connect(master); src.start(t0, Math.random()); src.stop(t0 + 0.7);
      return;
    }
    // burst: 本体の重低音「ドンッ！」＋ 円筒コロニーに響く2段リバーブ反響 ＋ 火花のパチパチ音
    const boomAt = function (delay, gainScale, cutoff) {
      const tt = t0 + delay;
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(118 + Math.random() * 18, tt);
      o.frequency.exponentialRampToValueAtTime(30, tt + 0.55);
      og.gain.setValueAtTime(0.0001, tt);
      og.gain.linearRampToValueAtTime(0.32 * att * gainScale, tt + 0.012);
      og.gain.exponentialRampToValueAtTime(0.0008, tt + 0.78);
      o.connect(og); og.connect(master); o.start(tt); o.stop(tt + 0.85);

      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), ng = ctx.createGain();
      src.buffer = nbuf; f.type = 'lowpass';
      f.frequency.setValueAtTime(cutoff, tt);
      f.frequency.exponentialRampToValueAtTime(75, tt + 0.9);
      ng.gain.setValueAtTime(0.0001, tt);
      ng.gain.linearRampToValueAtTime(0.42 * att * gainScale, tt + 0.015);
      ng.gain.exponentialRampToValueAtTime(0.0008, tt + 1.05);
      src.connect(f); f.connect(ng); ng.connect(master); src.start(tt, Math.random()); src.stop(tt + 1.1);
    };
    boomAt(0.0, 1.0, 920);
    boomAt(0.28, 0.44, 460);     // コロニー遠景・海面からの反響 1
    boomAt(0.62, 0.22, 280);     // 遅れて返ってくる低い残響 2
    // キラキラはじける火花のパチパチ音
    for (let i = 0; i < 6; i++) {
      const tt = t0 + 0.16 + i * 0.11 + Math.random() * 0.06;
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), ng = ctx.createGain();
      src.buffer = nbuf; f.type = 'highpass'; f.frequency.value = 3600 + Math.random() * 2000;
      ng.gain.setValueAtTime(0.055 * att, tt); ng.gain.exponentialRampToValueAtTime(0.0005, tt + 0.05);
      src.connect(f); f.connect(ng); ng.connect(master); src.start(tt, Math.random()); src.stop(tt + 0.06);
    }
  };

  // ---- 材質ごとの足音（砂浜・御影石/舗装・芝生・木デッキ/床・浅瀬） ----
  function playFootstep(surface, running) {
    if (!ctx || muted || ctx.state !== 'running' || !nbuf) return;
    const t0 = ctx.currentTime, v = running ? 1.25 : 0.85, pitch = 0.92 + Math.random() * 0.16;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    stepSide = 1 - stepSide;
    if (pan) { pan.pan.value = stepSide ? 0.12 : -0.12; pan.connect(master); }
    const dest = pan || master;
    const burst = function (type, freq, q, dur, vol) {
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), gn = ctx.createGain();
      src.buffer = nbuf; f.type = type; f.frequency.value = freq * pitch; f.Q.value = q;
      gn.gain.setValueAtTime(0.0001, t0);
      gn.gain.linearRampToValueAtTime(vol * v, t0 + 0.008);
      gn.gain.exponentialRampToValueAtTime(0.0005, t0 + dur);
      src.connect(f); f.connect(gn); gn.connect(dest);
      src.start(t0, Math.random() * 1.5); src.stop(t0 + dur + 0.02);
    };
    const tap = function (f0, f1, dur, vol) {
      const o = ctx.createOscillator(), gn = ctx.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(f0 * pitch, t0); o.frequency.exponentialRampToValueAtTime(f1 * pitch, t0 + dur);
      gn.gain.setValueAtTime(vol * v, t0); gn.gain.exponentialRampToValueAtTime(0.0005, t0 + dur);
      o.connect(gn); gn.connect(dest); o.start(t0); o.stop(t0 + dur + 0.02);
    };
    if (surface === 'water') {
      burst('bandpass', 1750, 0.7, 0.14, 0.16);
      tap(320, 640, 0.05, 0.04);
    } else if (surface === 'sand') {
      burst('bandpass', 1450, 0.65, 0.11, 0.11);
      burst('lowpass', 360, 0.8, 0.08, 0.06);
    } else if (surface === 'wood') {
      tap(165, 86, 0.07, 0.095);
      burst('bandpass', 720, 1.4, 0.055, 0.045);
    } else if (surface === 'grass') {
      burst('bandpass', 2400, 0.7, 0.085, 0.075);
      burst('lowpass', 280, 0.9, 0.06, 0.045);
    } else {
      // 御影石・アスファルト・大理石（コツッ）
      tap(410, 170, 0.038, 0.055);
      burst('bandpass', 2100, 1.5, 0.042, 0.065);
    }
  }

  // ---- おしゃれなチル／ジャズ風ラウンジBGM（ローズピアノ＋ウッドベース＋ブラシ） ----
  const JAZZ_CHORDS = [
    { bass: 87.31,  notes: [220.00, 261.63, 329.63, 392.00] }, // Fmaj9
    { bass: 82.41,  notes: [196.00, 246.94, 293.66, 369.99] }, // Em9
    { bass: 73.42,  notes: [174.61, 220.00, 261.63, 329.63] }, // Dm9
    { bass: 65.41,  notes: [196.00, 246.94, 293.66, 329.63] }, // Cmaj9
    { bass: 110.00, notes: [196.00, 246.94, 261.63, 329.63] }, // Am9
    { bass: 73.42,  notes: [174.61, 220.00, 261.63, 329.63] }, // Dm9
    { bass: 98.00,  notes: [174.61, 220.00, 246.94, 329.63] }, // G13
    { bass: 65.41,  notes: [164.81, 246.94, 293.66, 392.00] }, // Cmaj9
  ];
  function playRhodes(freq, dur, vol, delay) {
    const t0 = ctx.currentTime + (delay || 0);
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), gn = ctx.createGain();
    o1.type = 'sine'; o1.frequency.value = freq;
    o2.type = 'triangle'; o2.frequency.value = freq * 2.0;
    const g2 = ctx.createGain(); g2.gain.setValueAtTime(0.16, t0); g2.gain.exponentialRampToValueAtTime(0.01, t0 + 0.35);
    gn.gain.setValueAtTime(0.0001, t0);
    gn.gain.linearRampToValueAtTime(vol, t0 + 0.028);
    gn.gain.exponentialRampToValueAtTime(vol * 0.35, t0 + dur * 0.55);
    gn.gain.exponentialRampToValueAtTime(0.0005, t0 + dur);
    o1.connect(gn); o2.connect(g2); g2.connect(gn); gn.connect(bgmGain);
    o1.start(t0); o2.start(t0); o1.stop(t0 + dur + 0.05); o2.stop(t0 + dur + 0.05);
  }
  function playJazzBass(freq, dur, vol) {
    const t0 = ctx.currentTime;
    const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), gn = ctx.createGain();
    o.type = 'triangle'; o.frequency.value = freq;
    f.type = 'lowpass'; f.frequency.value = 340;
    gn.gain.setValueAtTime(0.0001, t0);
    gn.gain.linearRampToValueAtTime(vol, t0 + 0.02);
    gn.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    o.connect(f); f.connect(gn); gn.connect(bgmGain);
    o.start(t0); o.stop(t0 + dur + 0.05);
  }
  function playBrush(vol) {
    if (!nbuf) return;
    const t0 = ctx.currentTime;
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), gn = ctx.createGain();
    src.buffer = nbuf; f.type = 'highpass'; f.frequency.value = 5400;
    gn.gain.setValueAtTime(0.0001, t0);
    gn.gain.linearRampToValueAtTime(vol, t0 + 0.01);
    gn.gain.exponentialRampToValueAtTime(0.0005, t0 + 0.09);
    src.connect(f); f.connect(gn); gn.connect(bgmGain);
    src.start(t0, Math.random()); src.stop(t0 + 0.11);
  }
  function stepLoungeJazz(dt, active) {
    if (!bgmGain) return;
    const tvPlaying = COL.anyTVOn && COL.anyTVOn();
    const target = (active && bgmOn && !muted) ? (tvPlaying ? 0.04 : 0.24) : 0;
    loungeLevel += (target - loungeLevel) * Math.min(1, dt * 1.4);
    bgmGain.gain.setTargetAtTime(loungeLevel, ctx.currentTime, 0.25);
    if (loungeLevel < 0.004) return;
    // 76 BPM（1拍 ≒ 0.79秒）でゆったり奏でる
    jazzBeatT -= dt;
    if (jazzBeatT > 0) return;
    jazzBeatT = 0.79;
    const chord = JAZZ_CHORDS[Math.floor(jazzStep / 4) % JAZZ_CHORDS.length];
    const beat = jazzStep % 4;
    if (beat === 0) {
      // ふんわり分散させたローズピアノ和音＋ベースルート
      chord.notes.forEach(function (n, idx) { playRhodes(n, 2.9, 0.055, idx * 0.045); });
      playJazzBass(chord.bass, 1.45, 0.13);
      playBrush(0.014);
    } else if (beat === 1) {
      playBrush(0.022);
    } else if (beat === 2) {
      // 3拍目: 繊細なトップノートの合いの手＋ベースの5度ウォーキング
      const hi = chord.notes[Math.floor(Math.random() * chord.notes.length)] * 2;
      playRhodes(hi, 1.5, 0.036, 0.02);
      playJazzBass(chord.bass * 1.498, 1.35, 0.105);
      playBrush(0.015);
    } else {
      playBrush(0.024);
      if (Math.random() < 0.55) {
        const comp = chord.notes[(jazzStep + 1) % chord.notes.length];
        playRhodes(comp, 0.9, 0.028, 0.18);
      }
    }
    jazzStep++;
  }

  COL.toggleLoungeBGM = function () {
    bgmOn = !bgmOn;
    COL.loungeBgmOn = bgmOn;
    return bgmOn;
  };
  COL.loungeBgmOn = true;

  COL.toggleMute = function () {
    muted = !muted;
    COL.muted = muted;                             // テレビの音も消す（js/tv.js）
    if (master) master.gain.setTargetAtTime(muted ? 0 : 0.55, ctx.currentTime, 0.1);
    return muted;
  };
  function set(name, v, tc) { g[name].gain.setTargetAtTime(Math.max(0, v), ctx.currentTime, tc || 0.6); }
  // 鳥のさえずり: 高い音を短く2〜4回
  function chirp() {
    const n = 2 + Math.floor(Math.random() * 3), base = 2600 + Math.random() * 1800, pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) { pan.pan.value = Math.random() * 1.6 - 0.8; pan.connect(master); }
    for (let k = 0; k < n; k++) {
      const o = ctx.createOscillator(), gain = ctx.createGain(), t0 = ctx.currentTime + k * (0.09 + Math.random() * 0.05);
      o.type = 'sine';
      o.frequency.setValueAtTime(base * (0.9 + Math.random() * 0.3), t0);
      o.frequency.exponentialRampToValueAtTime(base * (1.2 + Math.random() * 0.4), t0 + 0.06);
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(0.035, t0 + 0.012);
      gain.gain.linearRampToValueAtTime(0, t0 + 0.07);
      o.connect(gain); gain.connect(pan || master);
      o.start(t0); o.stop(t0 + 0.09);
    }
  }
  const NATURE = { park: 1, forest: 1, meadow: 0.7, mountain: 0.5, farm: 0.6, resort: 0.5, beach: 0.3 };

  // 今の足元の材質を判定（足音用）
  function colonySurface(p, c, lc) {
    if (p.inPool) return 'water';
    if (COL.inMansion && COL.inMansion(p.pos)) return 'wood';
    if (COL.inHotel && COL.inHotel(p.pos)) return 'wood';
    if (!lc) return 'stone';
    const w = COL.waterAt(c.theta, c.z);
    if (w && w.depth > 0.02 && w.depth < 1.4) return 'water';
    const top = COL.solidTop ? COL.solidTop(c.theta, c.z, c.h) : -1e9;
    const gh = COL.groundH(c.theta, c.z);
    if (top > gh + 0.3) return c.z > 24000 ? 'wood' : 'stone';
    const zone = COL.zoneOf(lc.index, lc.u, c.z);
    if (zone === 'beach') return 'sand';
    if (zone === 'park' || zone === 'forest' || zone === 'meadow' || zone === 'mountain' || zone === 'farm') return 'grass';
    return 'stone';
  }

  // 毎フレーム: 足音とラウンジBGMは滑らかに更新、環境音は0.2秒ごとに更新
  COL.updateSound = function (dt, p) {
    if (!ctx || ctx.state !== 'running') return;
    const shp = COL.shipSoundInfo ? COL.shipSoundInfo() : null;

    // 1. 材質ごとの足音（毎フレーム歩幅を積算）
    if (shp) {
      if (shp.walkSpeed > 0.4) {
        stepAcc += shp.walkSpeed * dt;
        const stride = shp.walkSpeed > 7 ? 2.25 : 1.75;
        if (stepAcc >= stride) { stepAcc = 0; playFootstep(shp.surface || 'wood', shp.walkSpeed > 7); }
      } else stepAcc *= 0.85;
    } else if (!COL.driving && !COL.pilot && !COL.ride && !COL.onTrain && p.grounded && !p.fly && !p.swim) {
      const vUp = COL.V.dot(p.vel, p.up);
      const hSpd = COL.V.len(COL.V.sub(p.vel, COL.V.mul(p.up, vUp)));
      if (hSpd > 0.4) {
        stepAcc += hSpd * dt;
        const stride = hSpd > 7 ? 2.3 : 1.75;
        if (stepAcc >= stride) {
          stepAcc = 0;
          const cc = COL.toCyl(p.pos);
          const lcc = cc.z > COL.TERRAIN_Z0 ? COL.landCoord(cc.theta) : null;
          playFootstep(colonySurface(p, cc, lcc), hSpd > 7);
        }
      } else stepAcc *= 0.85;
    }

    // 2. ラウンジBGM（豪邸・ホテル・アクアリス号にいる間だけふんわり流れる）
    const inLounge = !!(
      (shp && shp.lounge) ||
      (!shp && ((COL.inMansion && COL.inMansion(p.pos)) || (COL.inHotel && COL.inHotel(p.pos))))
    );
    stepLoungeJazz(dt, inLounge);

    // 3. 環境音（0.2秒ごと）
    timer -= dt;
    if (timer > 0) return;
    timer = 0.2;
    const c = COL.toCyl(p.pos), speed = COL.V.len(p.vel), night = COL.GL.U.night.value;
    const inDock = c.z < 5, lc = (!inDock && c.z > COL.TERRAIN_Z0) ? COL.landCoord(c.theta) : null;
    let urban = 0, nature = 0, water = 0;
    const alt = Math.max(0, c.h - COL.groundH(c.theta, Math.max(c.z, 0))), low = Math.max(0, 1 - alt / 350);
    if (lc) {
      const zone = COL.zoneOf(lc.index, lc.u, c.z), d = COL.waterSdf(lc.index, lc.u, c.z);
      urban = COL.GRID_ZONES[zone] ? (zone === 'downtown' || zone === 'commercial' ? 1 : 0.55) : 0;
      nature = NATURE[zone] || 0;
      water = Math.max(0, 1 - Math.max(0, d) / 180) * (zone === 'beach' || d < 60 ? 1 : 0.6);
    }
    if (shp) {
      set('wind', shp.wind || 0); set('city', 0); set('rail', 0, 0.3);
      set('waves', (0.2 * shp.waves + 0.25 * shp.uw) * (0.75 + 0.25 * Math.sin(ctx.currentTime * 0.9)));
      set('rush', Math.min(0.25, shp.warp * 0.25), 0.3);
      set('dock', shp.dock);
      set('engine', shp.engine ? 0.04 + 0.05 * Math.min(1, shp.speed / 150) : 0, 0.15);
      engine.frequency.setTargetAtTime(45 + shp.speed * 0.6, ctx.currentTime, 0.15);
      return;
    }
    const uw = COL.underwater ? 1 : 0, riding = COL.onTrain ? 1 : 0, driving = (COL.driving || COL.pilot) ? 1 : 0;
    set('wind', (0.05 + 0.10 * (1 - low)) * (1 - uw) * (inDock ? 0.2 : 1));
    set('city', 0.22 * urban * low * (1 - 0.4 * night) * (1 - uw) * (inLounge ? 0.35 : 1));
    set('waves', (0.16 * water * low + 0.25 * uw) * (0.75 + 0.25 * Math.sin(ctx.currentTime * 0.9)));
    set('rush', Math.min(0.22, speed / 400 * 0.22) * (1 - uw) * (riding ? 0.4 : 1), 0.3);
    set('dock', inDock ? 0.5 : 0);
    set('engine', driving ? 0.05 + 0.05 * Math.min(1, speed / 30) : 0, 0.15);
    engine.frequency.setTargetAtTime(55 + speed * 3.4, ctx.currentTime, 0.15);
    set('rail', riding ? 0.02 + 0.07 * Math.min(1, speed / 33) : 0, 0.3);
    rail.frequency.setTargetAtTime(70 + speed * 2.2, ctx.currentTime, 0.3);
    // さえずり: 昼の自然の多い場所で、ときどき
    songT -= 0.2;
    if (songT <= 0) {
      songT = 5 + Math.random() * 9;
      if (!muted && COL.underwaterSea && COL.whaleDist < 2000) whaleSong(1 - COL.whaleDist / 2000);
    }
    chirpT -= 0.2;
    if (chirpT <= 0) {
      chirpT = 0.8 + Math.random() * 3.5;
      if (!muted && night < 0.5 && !uw && Math.random() < (nature * 0.9 + urban * 0.12) * low) chirp();
    }
  };
})();
