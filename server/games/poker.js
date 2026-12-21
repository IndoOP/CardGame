const { rk, su, deck, shuf, ids, nm, rnd } = require('./util');

const BLIND_LEVELS = [
  [10, 20],
  [15, 30],
  [25, 50],
  [40, 80],
  [60, 120],
  [100, 200],
  [150, 300],
  [250, 500],
  [400, 800],
  [600, 1200]
];

const HAND_NAMES = [
  'High Card',
  'One Pair',
  'Two Pair',
  'Three of a Kind',
  'Straight',
  'Flush',
  'Full House',
  'Four of a Kind',
  'Straight Flush'
];

const PRK_LBL = { 14: 'A', 13: 'K', 12: 'Q', 11: 'J', 10: '10', 9: '9', 8: '8', 7: '7', 6: '6', 5: '5', 4: '4', 3: '3', 2: '2' };
const prk = c => (rk(c) === 0 ? 14 : rk(c) + 1);

function compareScores(a, b) {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d !== 0) return d;
  }
  return 0;
}

function handName(score) {
  if (score[0] === 8 && score[1] === 14) return 'Royal Flush';
  if (score[0] === 8) return `Straight Flush (${PRK_LBL[score[1]]} high)`;
  if (score[0] === 7) return `Four of a Kind (${PRK_LBL[score[1]]}s)`;
  if (score[0] === 6) return `Full House (${PRK_LBL[score[1]]}s over ${PRK_LBL[score[2]]}s)`;
  if (score[0] === 5) return `Flush (${PRK_LBL[score[1]]} high)`;
  if (score[0] === 4) return `Straight (${PRK_LBL[score[1]]} high)`;
  if (score[0] === 3) return `Three of a Kind (${PRK_LBL[score[1]]}s)`;
  if (score[0] === 2) return `Two Pair (${PRK_LBL[score[1]]}s & ${PRK_LBL[score[2]]}s)`;
  if (score[0] === 1) return `Pair of ${PRK_LBL[score[1]]}s`;
  return `High Card (${PRK_LBL[score[1]]})`;
}

// Evaluate exactly 5 cards into a comparable score tuple.
function eval5(cards) {
  const ranks = cards.map(prk).sort((a, b) => b - a);
  const suits = cards.map(su);
  const isFlush = suits.every(s => s === suits[0]);

  // Unique sorted descending ranks for straight detection
  const counts = {};
  for (const r of ranks) counts[r] = (counts[r] || 0) + 1;
  const groups = Object.entries(counts)
    .map(([r, c]) => ({ r: Number(r), c }))
    .sort((a, b) => b.c - a.c || b.r - a.r);

  let straightHigh = 0;
  if (groups.length === 5) {
    if (ranks[0] - ranks[4] === 4) {
      straightHigh = ranks[0];
    } else if (ranks[0] === 14 && ranks[1] === 5 && ranks[2] === 4 && ranks[3] === 3 && ranks[4] === 2) {
      // Wheel straight: A-2-3-4-5
      straightHigh = 5;
    }
  }

  if (isFlush && straightHigh) return [8, straightHigh];
  if (groups[0].c === 4) return [7, groups[0].r, groups[1].r];
  if (groups[0].c === 3 && groups[1].c === 2) return [6, groups[0].r, groups[1].r];
  if (isFlush) return [5, ...ranks];
  if (straightHigh) return [4, straightHigh];
  if (groups[0].c === 3) return [3, groups[0].r, groups[1].r, groups[2].r];
  if (groups[0].c === 2 && groups[1].c === 2) return [2, groups[0].r, groups[1].r, groups[2].r];
  if (groups[0].c === 2) return [1, groups[0].r, groups[1].r, groups[2].r, groups[3].r];
  return [0, ...ranks];
}

// Evaluate best 5-card hand from 5..7 cards.
function evaluate7(cards) {
  const n = cards.length;
  if (n < 5) {
    const ranks = cards.map(prk).sort((a, b) => b - a);
    return { score: [0, ...ranks], bestCards: cards.slice(), name: HAND_NAMES[0] };
  }
  let bestScore = null, bestCards = null;
  const pick = (start, chosen) => {
    if (chosen.length === 5) {
      const sc = eval5(chosen);
      if (!bestScore || compareScores(sc, bestScore) > 0) {
        bestScore = sc;
        bestCards = chosen.slice();
      }
      return;
    }
    for (let i = start; i <= n - (5 - chosen.length); i++) {
      chosen.push(cards[i]);
      pick(i + 1, chosen);
      chosen.pop();
    }
  };
  pick(0, []);
  return { score: bestScore, bestCards, name: handName(bestScore) };
}

// Build main and side pots from total contributions per player.
function buildPots(contrib, eligibleIds) {
  const elig = new Set(eligibleIds);
  const allEntries = Object.entries(contrib).filter(([, v]) => v > 0);
  if (!allEntries.length) return [];
  const levels = [...new Set(allEntries.map(([, v]) => v))].sort((a, b) => a - b);
  const raw = [];
  let prev = 0;
  for (const lvl of levels) {
    const contributors = allEntries.filter(([, v]) => v >= lvl).map(([id]) => id);
    const amount = (lvl - prev) * contributors.length;
    const eligible = contributors.filter(id => elig.has(id));
    if (amount > 0) raw.push({ amount, eligible });
    prev = lvl;
  }
  // Merge consecutive pots with identical eligible sets
  const merged = [];
  for (const p of raw) {
    const key = p.eligible.slice().sort().join(',');
    const last = merged[merged.length - 1];
    if (last && last._key === key) {
      last.amount += p.amount;
    } else {
      merged.push({ amount: p.amount, eligible: p.eligible, _key: key });
    }
  }
  return merged.map(({ amount, eligible }) => ({ amount, eligible }));
}

function liveSeats(g) {
  return g.seatIds.filter(id => !g.left[id] && g.chips[id] > 0);
}

function inHandSeats(g) {
  return g.seatIds.filter(id => g.inHand[id] && !g.folded[id] && !g.left[id]);
}

function canActSeats(g) {
  return g.seatIds.filter(id => g.inHand[id] && !g.folded[id] && !g.allIn[id] && !g.left[id] && g.chips[id] > 0);
}

function nextInList(list, fromId, allOrder) {
  const set = new Set(list);
  const n = allOrder.length;
  const start = allOrder.indexOf(fromId);
  for (let i = 1; i <= n; i++) {
    const id = allOrder[(start + i) % n];
    if (set.has(id)) return id;
  }
  return null;
}

function orderFromLeftOfButton(seats, btnId, winnerIds) {
  const wset = new Set(winnerIds);
  const n = seats.length;
  const start = Math.max(0, seats.indexOf(btnId));
  const out = [];
  for (let i = 1; i <= n; i++) {
    const id = seats[(start + i) % n];
    if (wset.has(id)) out.push(id);
  }
  return out;
}

function postBlind(g, id, amount) {
  const pay = Math.min(g.chips[id], amount);
  g.chips[id] -= pay;
  g.bet[id] += pay;
  g.contrib[id] += pay;
  if (g.chips[id] === 0) g.allIn[id] = true;
  return pay;
}

function totalPot(g) {
  return Object.values(g.contrib).reduce((s, v) => s + v, 0);
}

function finishShowdown(r, g, earlyWinner) {
  g.street = 'showdown';
  g.turn = null;
  const results = [];
  const revealed = {};

  if (earlyWinner) {
    const pot = totalPot(g);
    g.chips[earlyWinner] += pot;
    results.push({ potName: 'Main Pot', amount: pot, winners: [earlyWinner], handName: 'Everyone folded', share: pot });
    g.lastAction = `${nm(r, earlyWinner)} wins ${pot} (everyone else folded)`;
  } else {
    // Run out board to 5 cards if needed
    while (g.board.length < 5) {
      g.board.push(g.deck.pop());
    }
    const contenders = inHandSeats(g);
    const evals = {};
    for (const id of contenders) {
      const ev = evaluate7(g.hands[id].concat(g.board));
      evals[id] = ev;
      revealed[id] = { cards: g.hands[id].slice(), handName: ev.name, bestCards: ev.bestCards };
    }
    const pots = buildPots(g.contrib, contenders);
    pots.forEach((pot, idx) => {
      const potName = idx === 0 ? 'Main Pot' : `Side Pot ${idx}`;
      if (!pot.eligible.length) {
        // Safety fallback: refund proportionally to surviving contenders
        const fb = contenders[0];
        if (fb) g.chips[fb] += pot.amount;
        return;
      }
      let best = null;
      let winners = [];
      for (const id of pot.eligible) {
        const sc = evals[id].score;
        if (!best || compareScores(sc, best) > 0) {
          best = sc;
          winners = [id];
        } else if (compareScores(sc, best) === 0) {
          winners.push(id);
        }
      }
      const share = Math.floor(pot.amount / winners.length);
      let rem = pot.amount - share * winners.length;
      const ordered = orderFromLeftOfButton(g.seatIds, g.buttonId, winners);
      for (const id of ordered) {
        const extra = rem > 0 ? 1 : 0;
        if (rem > 0) rem--;
        g.chips[id] += share + extra;
      }
      results.push({
        potName,
        amount: pot.amount,
        winners: ordered,
        handName: evals[ordered[0]].name,
        share
      });
    });
    const summary = results
      .map(res => `${res.potName} (${res.amount}): ${res.winners.map(id => nm(r, id)).join(', ')} with ${res.handName}`)
      .join(' · ');
    g.lastAction = summary;
  }

  g.showdown = { results, revealed };
  // Clear contributions now that pots have been awarded to winners.
  Object.keys(g.contrib).forEach(k => (g.contrib[k] = 0));
  // Check if tournament is over
  const withChips = liveSeats(g);
  if (withChips.length <= 1) {
    g.win = withChips[0] || null;
    g.between = false;
    return `${g.lastAction}. ${g.win ? nm(r, g.win) + ' wins the tournament!' : 'Game over!'}`;
  }
  g.between = true;
  return g.lastAction;
}

function advanceStreet(r, g) {
  // Check if only one non-folded player remains
  const remaining = inHandSeats(g);
  if (remaining.length === 1) {
    return finishShowdown(r, g, remaining[0]);
  }
  // Check if we can run out the board automatically
  const active = canActSeats(g);
  if (active.length <= 1) {
    // Wait: if 1 player still has chips, they can only be behind if currentBet > their bet,
    // which is already settled before calling advanceStreet.
    return finishShowdown(r, g, null);
  }

  if (g.street === 'preflop') {
    g.board.push(g.deck.pop(), g.deck.pop(), g.deck.pop());
    g.street = 'flop';
  } else if (g.street === 'flop') {
    g.board.push(g.deck.pop());
    g.street = 'turn';
  } else if (g.street === 'turn') {
    g.board.push(g.deck.pop());
    g.street = 'river';
  } else {
    return finishShowdown(r, g, null);
  }

  g.seatIds.forEach(id => (g.bet[id] = 0));
  g.currentBet = 0;
  g.minRaise = g.bb;
  g.acted = {};
  // Postflop: first player left of button who can act
  g.turn = nextInList(active, g.buttonId, g.seatIds);
  return `${g.street[0].toUpperCase() + g.street.slice(1)} dealt`;
}

function startHand(r, g, isFirst) {
  const survivors = liveSeats(g);
  if (survivors.length <= 1) {
    g.win = survivors[0] || null;
    g.between = false;
    return;
  }

  g.handNum = (g.handNum || 0) + 1;
  const lvlIdx = Math.min(BLIND_LEVELS.length - 1, Math.floor((g.handNum - 1) / g.blindEvery));
  [g.sb, g.bb] = BLIND_LEVELS[lvlIdx];

  if (isFirst) {
    g.buttonId = survivors[0];
  } else {
    g.buttonId = nextInList(survivors, g.buttonId, g.seatIds) || survivors[0];
  }

  g.deck = shuf(deck());
  g.board = [];
  g.hands = {};
  g.inHand = {};
  g.folded = {};
  g.allIn = {};
  g.bet = {};
  g.contrib = {};
  g.acted = {};
  g.showdown = null;
  g.between = false;
  g.street = 'preflop';
  g.lastAction = '';

  g.seatIds.forEach(id => {
    g.bet[id] = 0;
    g.contrib[id] = 0;
    g.folded[id] = false;
    g.allIn[id] = false;
    g.inHand[id] = survivors.includes(id);
    g.hands[id] = g.inHand[id] ? [g.deck.pop(), g.deck.pop()] : [];
  });

  if (survivors.length === 2) {
    // Heads-up rule: dealer button is small blind and acts first preflop.
    g.sbId = g.buttonId;
    g.bbId = nextInList(survivors, g.buttonId, g.seatIds);
  } else {
    g.sbId = nextInList(survivors, g.buttonId, g.seatIds);
    g.bbId = nextInList(survivors, g.sbId, g.seatIds);
  }

  postBlind(g, g.sbId, g.sb);
  postBlind(g, g.bbId, g.bb);
  g.currentBet = Math.max(g.bet[g.sbId], g.bet[g.bbId], g.bb);
  g.minRaise = g.bb;

  const active = canActSeats(g);
  if (active.length <= 1) {
    // Both players blinded all-in
    finishShowdown(r, g, null);
    return;
  }

  if (survivors.length === 2) {
    // Heads-up: SB (dealer) acts first preflop (if not all-in)
    g.turn = active.includes(g.sbId) ? g.sbId : active[0];
  } else {
    g.turn = nextInList(active, g.bbId, g.seatIds) || active[0];
  }
  g.note = `Hand #${g.handNum} · Blinds ${g.sb}/${g.bb} · ${nm(r, g.turn)} to act`;
}

function bettingComplete(g) {
  const remaining = inHandSeats(g);
  if (remaining.length <= 1) return true;
  const active = canActSeats(g);
  if (!active.length) return true;
  // Every active player must have acted AND matched currentBet
  return active.every(id => g.acted[id] && g.bet[id] === g.currentBet);
}

const poker = {
  min: 2,
  max: 6,
  options: [
    { id: 'startingChips', label: 'Starting chips', choices: [500, 1000, 2000, 5000], default: 1000 },
    {
      id: 'blindSpeed',
      label: 'Blinds rise every',
      choices: [
        { value: 3, label: '3 hands (Fast)' },
        { value: 5, label: '5 hands (Normal)' },
        { value: 10, label: '10 hands (Slow)' }
      ],
      default: 5
    }
  ],
  init(r, opts = {}) {
    const P = ids(r);
    const startingChips = [500, 1000, 2000, 5000].includes(opts.startingChips) ? opts.startingChips : 1000;
    const blindEvery = [3, 5, 10].includes(opts.blindSpeed) ? opts.blindSpeed : 5;
    const chips = {}, left = {};
    P.forEach(id => {
      chips[id] = startingChips;
      left[id] = false;
    });
    const g = {
      seatIds: P.slice(),
      chips,
      left,
      startingChips,
      blindEvery,
      handNum: 0,
      win: null,
      between: false,
      showdown: null
    };
    startHand(r, g, true);
    return g;
  },
  between: r => !!r.g.between && !r.g.win,
  nextRound(r) {
    const g = r.g;
    startHand(r, g, false);
    r.msg = g.note || `Hand #${g.handNum}`;
  },
  waiting: r => {
    const g = r.g;
    return g.win || g.between ? null : g.turn;
  },
  auto(r, id) {
    const g = r.g;
    const toCall = Math.max(0, g.currentBet - (g.bet[id] || 0));
    return toCall === 0 ? { type: 'check' } : { type: 'fold' };
  },
  botAction(r, id) {
    const g = r.g;
    const hand = g.hands[id] || [];
    const toCall = Math.max(0, g.currentBet - (g.bet[id] || 0));
    const chips = g.chips[id] || 0;
    if (toCall === 0) {
      // Occasionally bet with a decent hand
      const ev = g.board.length >= 3 ? evaluate7(hand.concat(g.board)).score[0] : 0;
      if ((ev >= 1 || (hand.length === 2 && prk(hand[0]) === prk(hand[1]))) && chips > g.bb && rnd(3) === 0) {
        const amt = Math.min(chips, Math.max(g.bb, Math.floor(totalPot(g) * 0.5)));
        return { type: 'raise', to: g.bet[id] + amt };
      }
      return { type: 'check' };
    }
    const highCard = hand.length === 2 && Math.max(prk(hand[0]), prk(hand[1])) >= 12;
    const pair = hand.length === 2 && prk(hand[0]) === prk(hand[1]);
    const ev = g.board.length >= 3 ? evaluate7(hand.concat(g.board)).score[0] : 0;
    if (pair || ev >= 1 || (highCard && toCall <= g.bb * 3) || (toCall <= g.bb && rnd(2) === 0)) {
      return { type: 'call' };
    }
    return { type: 'fold' };
  },
  onLeave(r, p) {
    const g = r.g;
    if (!g || g.win) return;
    const id = p.id;
    if (!g.seatIds.includes(id)) return;
    g.left[id] = true;
    g.folded[id] = true;
    const remaining = inHandSeats(g);
    const survivors = liveSeats(g);
    if (survivors.length <= 1 && !g.between) {
      g.win = survivors[0] || remaining[0] || null;
      if (g.win) {
        const pot = totalPot(g);
        if (pot > 0) g.chips[g.win] += pot;
        g.contrib = {};
      }
      g.turn = null;
      r.phase = 'over';
      r.msg = `${p.name} left. ${g.win ? nm(r, g.win) + ' wins the tournament!' : 'Game ended.'}`;
      return;
    }
    if (remaining.length === 1 && !g.between) {
      r.msg = `${p.name} left and folded. ` + finishShowdown(r, g, remaining[0]);
      if (g.win) r.phase = 'over';
      return;
    }
    if (g.turn === id) {
      if (bettingComplete(g)) {
        r.msg = `${p.name} left and folded. ` + advanceStreet(r, g);
      } else {
        const active = canActSeats(g);
        g.turn = nextInList(active, id, g.seatIds);
        if (!g.turn) r.msg = `${p.name} left. ` + advanceStreet(r, g);
        else r.msg = `${p.name} left and folded`;
      }
      if (g.win) r.phase = 'over';
    }
  },
  act(r, id, a) {
    const g = r.g;
    if (g.win || g.between || g.turn !== id) return null;
    if (!g.inHand[id] || g.folded[id] || g.allIn[id] || g.left[id]) return null;

    const n = nm(r, id);
    const myBet = g.bet[id];
    const myChips = g.chips[id];
    const toCall = Math.max(0, g.currentBet - myBet);
    let msg = '';

    if (a.type === 'fold') {
      g.folded[id] = true;
      g.acted[id] = true;
      msg = `${n} folded`;
    } else if (a.type === 'check') {
      if (toCall !== 0) return null;
      g.acted[id] = true;
      msg = `${n} checked`;
    } else if (a.type === 'call') {
      if (toCall <= 0) {
        g.acted[id] = true;
        msg = `${n} checked`;
      } else {
        const pay = Math.min(myChips, toCall);
        g.chips[id] -= pay;
        g.bet[id] += pay;
        g.contrib[id] += pay;
        if (g.chips[id] === 0) g.allIn[id] = true;
        g.acted[id] = true;
        msg = g.allIn[id] ? `${n} called ${pay} (all-in)` : `${n} called ${pay}`;
      }
    } else if (a.type === 'raise') {
      const target = Math.floor(Number(a.to));
      if (!Number.isFinite(target)) return null;
      const maxTo = myBet + myChips;
      if (target <= g.currentBet || target > maxTo) return null;
      const raiseSize = target - g.currentBet;
      const isAllIn = target === maxTo;
      // Full raise must be >= minRaise unless going all-in
      if (!isAllIn && raiseSize < g.minRaise) return null;
      const pay = target - myBet;
      g.chips[id] -= pay;
      g.bet[id] = target;
      g.contrib[id] += pay;
      if (g.chips[id] === 0) g.allIn[id] = true;
      if (raiseSize >= g.minRaise) {
        g.minRaise = raiseSize;
        // Full raise re-opens action for everyone else
        g.acted = { [id]: true };
      } else {
        // Short all-in raise does not re-open action for players who already acted
        g.acted[id] = true;
      }
      g.currentBet = target;
      msg = isAllIn ? `${n} went all-in (${target})` : `${n} raised to ${target}`;
    } else {
      return null;
    }

    if (bettingComplete(g)) {
      const tail = advanceStreet(r, g);
      return `${msg} · ${tail}`;
    }
    const active = canActSeats(g);
    g.turn = nextInList(active, id, g.seatIds);
    return msg;
  },
  view(r, id) {
    const g = r.g;
    const isPlayer = id && g.seatIds.includes(id) && !g.left[id];
    const myBet = isPlayer ? g.bet[id] || 0 : 0;
    const myChips = isPlayer ? g.chips[id] || 0 : 0;
    const toCall = Math.max(0, g.currentBet - myBet);
    const minRaiseTo = Math.min(myBet + myChips, g.currentBet + Math.max(g.minRaise || g.bb, g.bb));
    const maxRaiseTo = myBet + myChips;
    const contenders = inHandSeats(g);
    const pots = buildPots(g.contrib, contenders);

    const seats = g.seatIds.map(pid => ({
      id: pid,
      chips: g.chips[pid],
      bet: g.bet[pid],
      contrib: g.contrib[pid],
      inHand: g.inHand[pid],
      folded: g.folded[pid],
      allIn: g.allIn[pid],
      left: g.left[pid],
      isBtn: pid === g.buttonId,
      isSb: pid === g.sbId,
      isBb: pid === g.bbId,
      revealed: g.showdown && g.showdown.revealed[pid] ? g.showdown.revealed[pid] : null
    }));

    return {
      hand: isPlayer && g.inHand[id] && !g.folded[id] ? g.hands[id] : [],
      handName: isPlayer && g.inHand[id] && !g.folded[id] && g.board.length >= 3 && g.hands[id].length === 2
        ? evaluate7(g.hands[id].concat(g.board)).name
        : '',
      board: g.board,
      pot: totalPot(g),
      pots: pots.map(p => ({ amount: p.amount, eligible: p.eligible })),
      street: g.street,
      sb: g.sb,
      bb: g.bb,
      handNum: g.handNum,
      blindEvery: g.blindEvery,
      currentBet: g.currentBet,
      toCall,
      minRaiseTo,
      maxRaiseTo,
      canRaise: isPlayer && g.turn === id && myBet + myChips > g.currentBet && !g.allIn[id],
      turn: g.turn,
      seats,
      showdown: g.showdown,
      between: g.between,
      win: g.win,
      spectator: !isPlayer
    };
  },
  // Export helpers for testing
  _test: { eval5, evaluate7, buildPots, compareScores, handName }
};

module.exports = poker;
