// 本将棋エンジン（ルール・合法手・成り・持ち駒打ち・二歩/打ち歩詰め判定・5段階AI）
//  - ブラウザ（window.COL）と Node.js（tests/shogi.test.cjs）のどちらでもそのまま動く
//  - 盤面: 9×9（row 0 = 一段目・後手奥, row 8 = 九段目・先手手前 / col 0 = 9筋左, col 8 = 1筋右）
//  - マスの値: 0 = 空, +1..+15 = 先手（人間）, -1..-15 = 後手（ヒューマノイドロボット）
(function (g) {
  'use strict';
  const COL = g.COL = g.COL || {};
  const SH = COL.SHOGI = {};

  const SENTE = SH.SENTE = 0;
  const GOTE = SH.GOTE = 1;

  // 駒コード（基本 1〜7 + 玉 8、成りは +8）
  const P = SH.P = 1;   // 歩
  const L = SH.L = 2;   // 香
  const N = SH.N = 3;   // 桂
  const S = SH.S = 4;   // 銀
  const G = SH.G = 5;   // 金
  const B = SH.B = 6;   // 角
  const R = SH.R = 7;   // 飛
  const K = SH.K = 8;   // 玉 / 王
  const PROM = 8;
  const PP = P + PROM;  // 9  と
  const PL = L + PROM;  // 10 杏（成香）
  const PN = N + PROM;  // 11 圭（成桂）
  const PS = S + PROM;  // 12 全（成銀）
  const PB = B + PROM;  // 14 馬
  const PR = R + PROM;  // 15 龍

  SH.PROM = PROM;
  SH.BASE_TYPES = [P, L, N, S, G, B, R, K];
  SH.HAND_ORDER = [R, B, G, S, N, L, P]; // 駒台の表示順（大駒→小駒）

  const KANJI = SH.KANJI = {
    1: '歩', 2: '香', 3: '桂', 4: '銀', 5: '金', 6: '角', 7: '飛', 8: '玉',
    9: 'と', 10: '杏', 11: '圭', 12: '全', 14: '馬', 15: '龍',
  };
  SH.kanjiOf = function (type, side) {
    if (type === K) return side === SENTE ? '玉' : '王';
    return KANJI[type] || '?';
  };
  SH.isPromoted = function (type) { return type > K; };
  SH.baseType = function (type) { return type > K ? type - PROM : type; };
  SH.canPromoteType = function (type) { return type >= P && type <= R && type !== G; };

  SH.LEVELS = [
    { lv: 1, name: 'レベル 1：入門',     rank: '初心者向け', desc: 'のんびり指してくれる優しい相手。まずは気軽に一局',     reward: 30000 },
    { lv: 2, name: 'レベル 2：初級',     rank: '5級相当',    desc: '基本の駒取りを狙う堅実な相手。良い練習になります',     reward: 60000 },
    { lv: 3, name: 'レベル 3：中級',     rank: '初段手前',   desc: '2手先を読み、成り駒や持ち駒を使いこなす本格派',      reward: 120000 },
    { lv: 4, name: 'レベル 4：上級',     rank: '有段クラス', desc: '3手先読みと鋭い攻め・堅い囲いで挑んでくる強敵',      reward: 250000 },
    { lv: 5, name: 'レベル 5：師範（最強）', rank: 'アクアリス師範', desc: '全力探索AI。隙を見せると一気に寄せ切られます', reward: 500000 },
  ];

  // ================= 初期配置 =================
  SH.createGame = function (level) {
    const b = new Int8Array(81);
    const put = function (r, c, side, t) { b[r * 9 + c] = side === SENTE ? t : -t; };
    // 後手（上段 row 0..2）
    const back = [L, N, S, G, K, G, S, N, L];
    for (let c = 0; c < 9; c++) {
      put(0, c, GOTE, back[c]);
      put(2, c, GOTE, P);
      put(6, c, SENTE, P);
      put(8, c, SENTE, back[c]);
    }
    put(1, 1, GOTE, R); put(1, 7, GOTE, B);
    put(7, 1, SENTE, B); put(7, 7, SENTE, R);
    return {
      board: b,
      hands: [new Int8Array(8), new Int8Array(8)],
      turn: SENTE,
      moveNum: 0,
      lastMove: null,
      history: [],
      level: level || 1,
      status: 'play', // 'play' | 'sente_win' | 'gote_win'
    };
  };

  SH.cloneState = function (st) {
    return {
      board: new Int8Array(st.board),
      hands: [new Int8Array(st.hands[0]), new Int8Array(st.hands[1])],
      turn: st.turn,
      moveNum: st.moveNum,
      lastMove: st.lastMove ? Object.assign({}, st.lastMove) : null,
      history: [],
      level: st.level,
      status: st.status,
    };
  };

  // ================= 駒の利き・王手判定 =================
  const STEP_G_S = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, 0]];
  const STEP_G_G = [[1, -1], [1, 0], [1, 1], [0, -1], [0, 1], [-1, 0]];
  const STEP_S_S = [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 1]];
  const STEP_S_G = [[1, -1], [1, 0], [1, 1], [-1, -1], [-1, 1]];
  const STEP_K   = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const STEP_ORTH = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const STEP_DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

  function findKing(board, side) {
    const kv = side === SENTE ? K : -K;
    for (let i = 0; i < 81; i++) if (board[i] === kv) return i;
    return -1;
  }
  SH.findKing = findKing;

  // (kr, kc) が bySide の駒に利かれているか
  function isSquareAttacked(board, kr, kc, bySide) {
    const sgn = bySide === SENTE ? 1 : -1;
    const fwd = bySide === SENTE ? 1 : -1; // bySide から見た「後ろ方向」（攻撃元の位置）
    // 1) 歩（bySide の歩は kr + fwd, kc にいる）
    const pr = kr + fwd;
    if (pr >= 0 && pr < 9 && board[pr * 9 + kc] === sgn * P) return true;
    // 2) 桂（bySide の桂は kr + 2*fwd, kc ± 1 にいる）
    const nr = kr + 2 * fwd;
    if (nr >= 0 && nr < 9) {
      if (kc > 0 && board[nr * 9 + (kc - 1)] === sgn * N) return true;
      if (kc < 8 && board[nr * 9 + (kc + 1)] === sgn * N) return true;
    }
    // 3) 周囲8マスの近接駒（玉・金系・銀・馬・龍）
    for (let dr = -1; dr <= 1; dr++) {
      const r = kr + dr;
      if (r < 0 || r > 8) continue;
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const c = kc + dc;
        if (c < 0 || c > 8) continue;
        const v = board[r * 9 + c];
        if (v * sgn <= 0) continue;
        const t = v > 0 ? v : -v;
        if (t === K) return true;
        const diag = dr !== 0 && dc !== 0;
        if (t === PB && !diag) return true; // 馬の縦横1マス
        if (t === PR && diag) return true;  // 龍の斜め1マス
        // 金・成金系（と・杏・圭・全）: 攻撃元が後ろ(dr === fwd)の斜め以外すべて利く
        if (t === G || t === PP || t === PL || t === PN || t === PS) {
          if (!(dr === -fwd && diag)) return true;
        }
        // 銀: 攻撃元が (dr === fwd で前3方向) または (dr === -fwd で斜め2方向)
        if (t === S) {
          if ((dr === fwd) || (dr === -fwd && diag)) return true;
        }
      }
    }
    // 4) 縦横スライド（飛・龍、および後ろ方向のみの香）
    for (let d = 0; d < 4; d++) {
      const dr = STEP_ORTH[d][0], dc = STEP_ORTH[d][1];
      let r = kr + dr, c = kc + dc;
      while (r >= 0 && r < 9 && c >= 0 && c < 9) {
        const v = board[r * 9 + c];
        if (v !== 0) {
          if (v * sgn > 0) {
            const t = v > 0 ? v : -v;
            if (t === R || t === PR) return true;
            if (t === L && dr === fwd && dc === 0) return true;
          }
          break;
        }
        r += dr; c += dc;
      }
    }
    // 5) 斜めスライド（角・馬）
    for (let d = 0; d < 4; d++) {
      const dr = STEP_DIAG[d][0], dc = STEP_DIAG[d][1];
      let r = kr + dr, c = kc + dc;
      while (r >= 0 && r < 9 && c >= 0 && c < 9) {
        const v = board[r * 9 + c];
        if (v !== 0) {
          if (v * sgn > 0) {
            const t = v > 0 ? v : -v;
            if (t === B || t === PB) return true;
          }
          break;
        }
        r += dr; c += dc;
      }
    }
    return false;
  }

  function inCheck(board, side) {
    const ki = findKing(board, side);
    if (ki < 0) return true;
    return isSquareAttacked(board, (ki / 9) | 0, ki % 9, 1 - side);
  }
  SH.inCheck = function (st, side) { return inCheck(st.board, side === undefined ? st.turn : side); };

  // ================= 合法手生成 =================
  function mustPromote(type, side, toR) {
    if (type === P || type === L) return side === SENTE ? toR === 0 : toR === 8;
    if (type === N) return side === SENTE ? toR <= 1 : toR >= 7;
    return false;
  }
  function canPromoteMove(type, side, fromR, toR) {
    if (!SH.canPromoteType(type)) return false;
    return side === SENTE ? (fromR <= 2 || toR <= 2) : (fromR >= 6 || toR >= 6);
  }
  SH.mustPromote = mustPromote;
  SH.canPromoteMove = canPromoteMove;

  function pushBoardMove(out, board, side, from, to, type) {
    const fromR = (from / 9) | 0, toR = (to / 9) | 0;
    const cap = board[to];
    const canP = canPromoteMove(type, side, fromR, toR);
    const mustP = mustPromote(type, side, toR);
    if (canP) {
      out.push({ from: from, to: to, piece: type, promote: true, drop: 0, cap: cap });
    }
    if (!mustP) {
      out.push({ from: from, to: to, piece: type, promote: false, drop: 0, cap: cap });
    }
  }

  function pseudoMoves(st, side) {
    const board = st.board, out = [];
    const sgn = side === SENTE ? 1 : -1;
    const dir = side === SENTE ? -1 : 1; // 前進方向の row 増分
    // 盤上の駒の移動
    for (let i = 0; i < 81; i++) {
      const v = board[i];
      if (v * sgn <= 0) continue;
      const t = v > 0 ? v : -v;
      const r = (i / 9) | 0, c = i % 9;
      if (t === P) {
        const nr = r + dir;
        if (nr >= 0 && nr < 9 && board[nr * 9 + c] * sgn <= 0) pushBoardMove(out, board, side, i, nr * 9 + c, t);
      } else if (t === N) {
        const nr = r + 2 * dir;
        if (nr >= 0 && nr < 9) {
          if (c > 0 && board[nr * 9 + (c - 1)] * sgn <= 0) pushBoardMove(out, board, side, i, nr * 9 + (c - 1), t);
          if (c < 8 && board[nr * 9 + (c + 1)] * sgn <= 0) pushBoardMove(out, board, side, i, nr * 9 + (c + 1), t);
        }
      } else if (t === L) {
        let nr = r + dir;
        while (nr >= 0 && nr < 9) {
          const idx = nr * 9 + c, tv = board[idx];
          if (tv * sgn > 0) break;
          pushBoardMove(out, board, side, i, idx, t);
          if (tv !== 0) break;
          nr += dir;
        }
      } else if (t === S) {
        const steps = side === SENTE ? STEP_S_S : STEP_S_G;
        for (let k = 0; k < steps.length; k++) {
          const nr = r + steps[k][0], nc = c + steps[k][1];
          if (nr >= 0 && nr < 9 && nc >= 0 && nc < 9 && board[nr * 9 + nc] * sgn <= 0) pushBoardMove(out, board, side, i, nr * 9 + nc, t);
        }
      } else if (t === G || t === PP || t === PL || t === PN || t === PS) {
        const steps = side === SENTE ? STEP_G_S : STEP_G_G;
        for (let k = 0; k < steps.length; k++) {
          const nr = r + steps[k][0], nc = c + steps[k][1];
          if (nr >= 0 && nr < 9 && nc >= 0 && nc < 9 && board[nr * 9 + nc] * sgn <= 0) pushBoardMove(out, board, side, i, nr * 9 + nc, t);
        }
      } else if (t === K) {
        for (let k = 0; k < 8; k++) {
          const nr = r + STEP_K[k][0], nc = c + STEP_K[k][1];
          if (nr >= 0 && nr < 9 && nc >= 0 && nc < 9 && board[nr * 9 + nc] * sgn <= 0) pushBoardMove(out, board, side, i, nr * 9 + nc, t);
        }
      } else if (t === B || t === PB) {
        for (let d = 0; d < 4; d++) {
          let nr = r + STEP_DIAG[d][0], nc = c + STEP_DIAG[d][1];
          while (nr >= 0 && nr < 9 && nc >= 0 && nc < 9) {
            const idx = nr * 9 + nc, tv = board[idx];
            if (tv * sgn > 0) break;
            pushBoardMove(out, board, side, i, idx, t);
            if (tv !== 0) break;
            nr += STEP_DIAG[d][0]; nc += STEP_DIAG[d][1];
          }
        }
        if (t === PB) {
          for (let d = 0; d < 4; d++) {
            const nr = r + STEP_ORTH[d][0], nc = c + STEP_ORTH[d][1];
            if (nr >= 0 && nr < 9 && nc >= 0 && nc < 9 && board[nr * 9 + nc] * sgn <= 0) pushBoardMove(out, board, side, i, nr * 9 + nc, t);
          }
        }
      } else if (t === R || t === PR) {
        for (let d = 0; d < 4; d++) {
          let nr = r + STEP_ORTH[d][0], nc = c + STEP_ORTH[d][1];
          while (nr >= 0 && nr < 9 && nc >= 0 && nc < 9) {
            const idx = nr * 9 + nc, tv = board[idx];
            if (tv * sgn > 0) break;
            pushBoardMove(out, board, side, i, idx, t);
            if (tv !== 0) break;
            nr += STEP_ORTH[d][0]; nc += STEP_ORTH[d][1];
          }
        }
        if (t === PR) {
          for (let d = 0; d < 4; d++) {
            const nr = r + STEP_DIAG[d][0], nc = c + STEP_DIAG[d][1];
            if (nr >= 0 && nr < 9 && nc >= 0 && nc < 9 && board[nr * 9 + nc] * sgn <= 0) pushBoardMove(out, board, side, i, nr * 9 + nc, t);
          }
        }
      }
    }
    // 持ち駒を打つ
    const hand = st.hands[side];
    // 二歩チェック用の筋フラグ
    const pawnCols = new Uint8Array(9);
    if (hand[P] > 0) {
      for (let i = 0; i < 81; i++) if (board[i] === sgn * P) pawnCols[i % 9] = 1;
    }
    for (let pt = P; pt <= R; pt++) {
      if (hand[pt] <= 0) continue;
      for (let i = 0; i < 81; i++) {
        if (board[i] !== 0) continue;
        const r = (i / 9) | 0, c = i % 9;
        if (pt === P && pawnCols[c]) continue; // 二歩禁止
        if (mustPromote(pt, side, r)) continue; // 行き所のない駒禁止
        out.push({ from: -1, to: i, piece: pt, promote: false, drop: pt, cap: 0 });
      }
    }
    return out;
  }

  // 一時的な手適用（探索・合法判定用の超高速版）
  function doMoveRaw(st, mv, side) {
    const sgn = side === SENTE ? 1 : -1;
    const prevTo = st.board[mv.to];
    let prevFrom = 0;
    if (mv.drop) {
      st.hands[side][mv.drop]--;
      st.board[mv.to] = sgn * mv.drop;
    } else {
      prevFrom = st.board[mv.from];
      st.board[mv.from] = 0;
      const nt = mv.promote ? mv.piece + PROM : mv.piece;
      st.board[mv.to] = sgn * nt;
      if (prevTo !== 0) {
        const capBase = SH.baseType(prevTo > 0 ? prevTo : -prevTo);
        if (capBase !== K) st.hands[side][capBase]++;
      }
    }
    return { prevFrom: prevFrom, prevTo: prevTo };
  }
  function undoMoveRaw(st, mv, side, rec) {
    if (mv.drop) {
      st.board[mv.to] = 0;
      st.hands[side][mv.drop]++;
    } else {
      st.board[mv.from] = rec.prevFrom;
      st.board[mv.to] = rec.prevTo;
      if (rec.prevTo !== 0) {
        const capBase = SH.baseType(rec.prevTo > 0 ? rec.prevTo : -rec.prevTo);
        if (capBase !== K) st.hands[side][capBase]--;
      }
    }
  }

  function hasAnyLegalResponse(st, side) {
    const ps = pseudoMoves(st, side);
    for (let i = 0; i < ps.length; i++) {
      const mv = ps[i];
      const rec = doMoveRaw(st, mv, side);
      const ok = !inCheck(st.board, side);
      undoMoveRaw(st, mv, side, rec);
      if (ok) return true;
    }
    return false;
  }

  SH.legalMoves = function (st, side) {
    if (side === undefined) side = st.turn;
    const ps = pseudoMoves(st, side);
    const out = [];
    const opp = 1 - side;
    const oppKing = findKing(st.board, opp);
    const oppKR = oppKing >= 0 ? (oppKing / 9) | 0 : -1;
    const oppKC = oppKing >= 0 ? oppKing % 9 : -1;
    const pawnCheckR = oppKR + (side === SENTE ? 1 : -1);

    for (let i = 0; i < ps.length; i++) {
      const mv = ps[i];
      const rec = doMoveRaw(st, mv, side);
      let ok = !inCheck(st.board, side);
      // 打ち歩詰め判定（歩を相手玉の正面に打って王手になった場合のみチェック）
      if (ok && mv.drop === P && oppKing >= 0 && ((mv.to / 9) | 0) === pawnCheckR && (mv.to % 9) === oppKC) {
        if (!hasAnyLegalResponse(st, opp)) ok = false;
      }
      undoMoveRaw(st, mv, side, rec);
      if (ok) out.push(mv);
    }
    return out;
  };

  // ================= 棋譜表記・実指し・待った =================
  const ZEN_COL = ['９', '８', '７', '６', '５', '４', '３', '２', '１'];
  const ZEN_ROW = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];
  SH.formatMoveJP = function (mv, side) {
    const mark = side === SENTE ? '▲' : '△';
    const r = (mv.to / 9) | 0, c = mv.to % 9;
    const name = SH.kanjiOf(mv.piece, side);
    const suf = mv.drop ? '打' : mv.promote ? '成' : '';
    return mark + ZEN_COL[c] + ZEN_ROW[r] + name + suf;
  };

  SH.applyMove = function (st, mv) {
    const side = st.turn;
    const rec = doMoveRaw(st, mv, side);
    const label = SH.formatMoveJP(mv, side);
    st.history.push({ mv: Object.assign({}, mv), side: side, rec: rec, prevLast: st.lastMove, prevStatus: st.status, label: label });
    st.turn = 1 - side;
    st.moveNum++;
    st.lastMove = Object.assign({ side: side, label: label }, mv);
    const nextMoves = SH.legalMoves(st, st.turn);
    if (nextMoves.length === 0) {
      st.status = side === SENTE ? 'sente_win' : 'gote_win';
    } else {
      st.status = 'play';
    }
    return st.lastMove;
  };

  SH.undoMove = function (st) {
    if (!st.history.length) return false;
    const h = st.history.pop();
    undoMoveRaw(st, h.mv, h.side, h.rec);
    st.turn = h.side;
    st.moveNum--;
    st.lastMove = h.prevLast;
    st.status = 'play';
    return true;
  };

  // ================= 5段階 AI（アルファベータ探索＋静止探索＋評価関数） =================
  // 基本駒価値（盤上）
  const VAL = new Int16Array(16);
  VAL[P] = 100;  VAL[L] = 320;  VAL[N] = 360;  VAL[S] = 520;
  VAL[G] = 580;  VAL[B] = 840;  VAL[R] = 980;  VAL[K] = 15000;
  VAL[PP] = 540; VAL[PL] = 520; VAL[PN] = 540; VAL[PS] = 570;
  VAL[PB] = 1120; VAL[PR] = 1280;

  // 持ち駒価値（打てる自由度があるため少し高め）
  const HAND_VAL = [0, 115, 350, 400, 560, 620, 900, 1050];

  // 簡易ピーススクエアボーナス（先手視点の row 0..8, col 0..8）
  // 歩は前進するほど価値上昇、中央筋の利きを重視、玉は自陣端寄りの囲いを好む
  function posBonus(t, r, c) {
    const center = 4 - Math.abs(4 - c); // 0..4
    if (t === P) return (8 - r) * 14 + center * 3;
    if (t === L) return (8 - r) * 6;
    if (t === N) return (r >= 2 && r <= 6) ? (7 - r) * 10 + center * 4 : -15;
    if (t === S) return (8 - r) * 10 + center * 7;
    if (t === G) return (r >= 6 ? 18 : (8 - r) * 6) + center * 5;
    if (t === B || t === PB) return center * 9 + (r <= 4 ? 16 : 0);
    if (t === R || t === PR) return (r <= 2 ? 42 : r <= 4 ? 16 : 0) + (c === 1 || c === 7 ? 10 : center * 3);
    if (t === K) {
      // 自陣奥（r=7,8）で端寄り（囲い位置）を好む
      const back = r === 8 ? 38 : r === 7 ? 24 : r === 6 ? -10 : -70;
      const sideEdge = (c === 1 || c === 2 || c === 6 || c === 7) ? 26 : (c === 0 || c === 8) ? 10 : -14;
      return back + sideEdge;
    }
    // 成金系は敵陣近くほど強力
    return (8 - r) * 14 + center * 8;
  }

  // 盤面評価（先手プラス・後手マイナス）
  function evaluate(st, detailed) {
    const b = st.board;
    let score = 0;
    let sk = -1, gk = -1;
    for (let i = 0; i < 81; i++) {
      const v = b[i];
      if (v === 0) continue;
      const r = (i / 9) | 0, c = i % 9;
      if (v > 0) {
        score += VAL[v];
        if (detailed) score += posBonus(v, r, c);
        if (v === K) sk = i;
      } else {
        const t = -v;
        score -= VAL[t];
        if (detailed) score -= posBonus(t, 8 - r, 8 - c);
        if (t === K) gk = i;
      }
    }
    const h0 = st.hands[SENTE], h1 = st.hands[GOTE];
    for (let pt = P; pt <= R; pt++) {
      score += h0[pt] * HAND_VAL[pt];
      score -= h1[pt] * HAND_VAL[pt];
    }
    // 上級・師範向け: 玉の周囲の守り（味方の金銀）と敵駒の近接脅威を評価
    if (detailed >= 2) {
      if (sk >= 0) {
        const kr = (sk / 9) | 0, kc = sk % 9;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const r = kr + dr, c = kc + dc;
          if (r < 0 || r > 8 || c < 0 || c > 8) continue;
          const v = b[r * 9 + c];
          if (v === G || v === S) score += 28;
          else if (v > 0) score += 8;
          else if (v < 0) score -= (-v >= S ? 42 : 18);
        }
      }
      if (gk >= 0) {
        const kr = (gk / 9) | 0, kc = gk % 9;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const r = kr + dr, c = kc + dc;
          if (r < 0 || r > 8 || c < 0 || c > 8) continue;
          const v = b[r * 9 + c];
          if (v === -G || v === -S) score -= 28;
          else if (v < 0) score -= 8;
          else if (v > 0) score += (v >= S ? 42 : 18);
        }
      }
    }
    return score;
  }

  function scoreMoveOrder(mv, st, side) {
    let sc = 0;
    if (mv.cap !== 0) {
      const ct = mv.cap > 0 ? mv.cap : -mv.cap;
      sc += 10000 + VAL[ct] * 10 - VAL[mv.piece];
    }
    if (mv.promote) sc += 4000;
    if (mv.drop) sc += 300 + VAL[mv.drop];
    const oppK = findKing(st.board, 1 - side);
    if (oppK >= 0) {
      const kr = (oppK / 9) | 0, kc = oppK % 9;
      const tr = (mv.to / 9) | 0, tc = mv.to % 9;
      const dist = Math.abs(kr - tr) + Math.abs(kc - tc);
      if (dist <= 2) sc += 600 - dist * 150;
    }
    return sc;
  }

  function orderMoves(moves, st, side) {
    for (let i = 0; i < moves.length; i++) moves[i]._ord = scoreMoveOrder(moves[i], st, side);
    moves.sort(function (a, b) { return b._ord - a._ord; });
  }

  function quiesce(st, side, alpha, beta, qdepth, detailed, ctx) {
    ctx.nodes++;
    const stand = (side === SENTE ? 1 : -1) * evaluate(st, detailed);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    if (qdepth <= 0 || ctx.stop) return alpha;

    const moves = pseudoMoves(st, side);
    // 駒を取る手・成り手のみを静止探索
    const caps = [];
    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      if (m.cap !== 0 || (m.promote && m.piece >= S)) caps.push(m);
    }
    orderMoves(caps, st, side);
    for (let i = 0; i < caps.length; i++) {
      if ((ctx.nodes & 511) === 0 && Date.now() >= ctx.deadline) { ctx.stop = true; break; }
      const mv = caps[i];
      const rec = doMoveRaw(st, mv, side);
      if (inCheck(st.board, side)) { undoMoveRaw(st, mv, side, rec); continue; }
      const val = -quiesce(st, 1 - side, -beta, -alpha, qdepth - 1, detailed, ctx);
      undoMoveRaw(st, mv, side, rec);
      if (ctx.stop) break;
      if (val >= beta) return beta;
      if (val > alpha) alpha = val;
    }
    return alpha;
  }

  function negamax(st, side, depth, alpha, beta, detailed, qdepth, ctx) {
    ctx.nodes++;
    if ((ctx.nodes & 511) === 0 && Date.now() >= ctx.deadline) { ctx.stop = true; return 0; }
    if (depth <= 0) {
      if (qdepth > 0) return quiesce(st, side, alpha, beta, qdepth, detailed, ctx);
      return (side === SENTE ? 1 : -1) * evaluate(st, detailed);
    }
    const moves = SH.legalMoves(st, side);
    if (moves.length === 0) {
      // 詰み（早い詰みほど高評価）
      return -20000 - depth * 100;
    }
    orderMoves(moves, st, side);
    let best = -999999;
    for (let i = 0; i < moves.length; i++) {
      const mv = moves[i];
      const rec = doMoveRaw(st, mv, side);
      const val = -negamax(st, 1 - side, depth - 1, -beta, -alpha, detailed, qdepth, ctx);
      undoMoveRaw(st, mv, side, rec);
      if (ctx.stop) return best > -900000 ? best : alpha;
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
    }
    return best;
  }

  // レベル 1〜5 に応じた AI の1手を返す
  SH.chooseMove = function (st, level, opts) {
    const lv = Math.max(1, Math.min(5, level || st.level || 1));
    const side = st.turn;
    const work = SH.cloneState(st);
    const moves = SH.legalMoves(work, side);
    if (!moves.length) return null;
    if (moves.length === 1) return moves[0];

    const rnd = (opts && opts.rnd) || Math.random;
    const now = Date.now();

    // レベル別の探索設定
    const cfg = {
      1: { depth: 1, qdepth: 0, detailed: 0, noise: 260, topK: 5, timeMs: 80 },
      2: { depth: 1, qdepth: 1, detailed: 1, noise: 95,  topK: 3, timeMs: 140 },
      3: { depth: 2, qdepth: 1, detailed: 1, noise: 24,  topK: 2, timeMs: 240 },
      4: { depth: 3, qdepth: 2, detailed: 2, noise: 6,   topK: 1, timeMs: 380 },
      5: { depth: 4, qdepth: 3, detailed: 2, noise: 0,   topK: 1, timeMs: 520 },
    }[lv];

    orderMoves(moves, work, side);

    // 1手詰めチェック（Lv.2 以上なら必ず詰みを逃さない）
    if (lv >= 2) {
      for (let i = 0; i < moves.length; i++) {
        const mv = moves[i];
        const rec = doMoveRaw(work, mv, side);
        const oppCheck = inCheck(work.board, 1 - side);
        const mate = oppCheck && !hasAnyLegalResponse(work, 1 - side);
        undoMoveRaw(work, mv, side, rec);
        if (mate) return mv;
      }
    }

    const ctx = { nodes: 0, deadline: now + ((opts && opts.timeMs) || cfg.timeMs), stop: false };
    let bestMove = moves[0];
    let scored = [];

    // Lv.5 は反復深化（depth 2 → 3 → 4）で時間切れでも最善手を確実に保持
    const startDepth = lv >= 5 ? 2 : cfg.depth;
    for (let d = startDepth; d <= cfg.depth; d++) {
      ctx.stop = false;
      const roundScored = [];
      let alpha = -999999, beta = 999999;
      for (let i = 0; i < moves.length; i++) {
        const mv = moves[i];
        const rec = doMoveRaw(work, mv, side);
        const val = -negamax(work, 1 - side, d - 1, -beta, -alpha, cfg.detailed, cfg.qdepth, ctx);
        undoMoveRaw(work, mv, side, rec);
        if (ctx.stop) break;
        const jitter = cfg.noise ? (rnd() - 0.5) * cfg.noise : 0;
        roundScored.push({ mv: mv, val: val, noisy: val + jitter });
        if (lv >= 4 && val > alpha) alpha = val;
      }
      if (roundScored.length > 0 && (!ctx.stop || d === startDepth)) {
        roundScored.sort(function (a, b) { return b.noisy - a.noisy; });
        scored = roundScored;
        bestMove = roundScored[0].mv;
        // 次の反復深化に向けてルート手を並べ替え
        moves.sort(function (a, b) {
          const sa = roundScored.find(function (x) { return x.mv === a; });
          const sb = roundScored.find(function (x) { return x.mv === b; });
          return (sb ? sb.val : -99999) - (sa ? sa.val : -99999);
        });
      }
      if (ctx.stop || Date.now() >= ctx.deadline) break;
    }

    if (cfg.topK > 1 && scored.length > 1) {
      const k = Math.min(cfg.topK, scored.length);
      // Lv.1 は上位候補からやわらかく選ぶ（ただし大損しすぎない範囲）
      if (lv === 1 && rnd() < 0.45) {
        bestMove = scored[Math.floor(rnd() * k)].mv;
      }
    }
    return bestMove;
  };
})(typeof window !== 'undefined' ? window : globalThis);
