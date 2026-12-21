const { rk, lbl, deck, shuf, ids, nm } = require('./util');

const bjVal = cs => {
  let sum = 0, aces = 0;
  for (const c of cs) {
    const r = rk(c);
    if (r === 0) {
      aces++;
      sum += 11;
    } else if (r >= 9) sum += 10;
    else sum += r + 1;
  }
  while (sum > 21 && aces > 0) {
    sum -= 10;
    aces--;
  }
  return sum;
};
const isNat = cs => cs.length === 2 && bjVal(cs) === 21;

function bjDeal(r, g) {
  const [p1, p2] = ids(r);
  if (g.deck.length < 15) g.deck = shuf(deck());
  g.hands = {
    [p1]: [g.deck.pop(), g.deck.pop()],
    [p2]: [g.deck.pop(), g.deck.pop()]
  };
  g.stood = { [p1]: false, [p2]: false };
  g.turn = p1;
  g.between = false;
  g.roundResult = null;
  g.roundMsg = '';
}

function bjSettle(r, g) {
  const [p1, p2] = ids(r);
  const v1 = bjVal(g.hands[p1]), v2 = bjVal(g.hands[p2]);
  const b1 = v1 > 21, b2 = v2 > 21;
  const n1 = isNat(g.hands[p1]), n2 = isNat(g.hands[p2]);
  let winner = null, msg = '';

  if (b1 && b2) {
    winner = 'tie';
    msg = `Both busted! (${v1} vs ${v2}) · Push!`;
  } else if (b1) {
    winner = p2;
    msg = `${nm(r, p1)} busted (${v1})! ${nm(r, p2)} wins round!`;
  } else if (b2) {
    winner = p1;
    msg = `${nm(r, p2)} busted (${v2})! ${nm(r, p1)} wins round!`;
  } else if (n1 && !n2) {
    winner = p1;
    msg = `🔥 NATURAL BLACKJACK! ${nm(r, p1)} wins round!`;
  } else if (n2 && !n1) {
    winner = p2;
    msg = `🔥 NATURAL BLACKJACK! ${nm(r, p2)} wins round!`;
  } else if (v1 > v2) {
    winner = p1;
    msg = `${nm(r, p1)} wins with ${v1} against ${v2}!`;
  } else if (v2 > v1) {
    winner = p2;
    msg = `${nm(r, p2)} wins with ${v2} against ${v1}!`;
  } else {
    winner = 'tie';
    msg = `Push! Tie at ${v1}!`;
  }

  if (winner === p1) g.scores[p1]++;
  else if (winner === p2) g.scores[p2]++;

  g.roundResult = { winner, v1, v2, n1, n2, msg };
  g.roundMsg = msg;

  if (g.scores[p1] >= g.target) {
    g.win = p1;
    return `${msg} ${nm(r, p1)} wins the Blackjack Duel match!`;
  }
  if (g.scores[p2] >= g.target) {
    g.win = p2;
    return `${msg} ${nm(r, p2)} wins the Blackjack Duel match!`;
  }
  g.between = true;
  return msg;
}

const blackjack = {
  min: 2,
  max: 2,
  disconnectForfeit: true,
  init(r) {
    const [p1, p2] = ids(r);
    const g = {
      scores: { [p1]: 0, [p2]: 0 },
      target: 3,
      round: 1,
      deck: shuf(deck())
    };
    bjDeal(r, g);
    return g;
  },
  between: r => !!r.g.between && !r.g.win,
  nextRound(r) {
    const g = r.g;
    g.round++;
    bjDeal(r, g);
    r.msg = `Round ${g.round} · Showdown!`;
  },
  waiting: r => {
    const g = r.g;
    return g.win || g.between ? null : g.turn;
  },
  auto(r, id) {
    const g = r.g, hand = g.hands[id] || [];
    return bjVal(hand) >= 17 ? { type: 'stand' } : { type: 'hit' };
  },
  act(r, id, a) {
    const g = r.g;
    if (g.win || g.between || g.turn !== id) return null;
    const [p1, p2] = ids(r), hand = g.hands[id], n = nm(r, id);

    if (a.type === 'hit') {
      if (g.deck.length === 0) g.deck = shuf(deck());
      const card = g.deck.pop();
      hand.push(card);
      const val = bjVal(hand);
      if (val > 21) {
        g.stood[id] = true;
        if (id === p1) {
          g.turn = p2;
          return `${n} hits ${lbl(card)} and busts (${val})! ${nm(r, p2)}'s turn`;
        }
        return bjSettle(r, g);
      }
      if (val === 21) {
        g.stood[id] = true;
        if (id === p1) {
          g.turn = p2;
          return `${n} hits 21! ${nm(r, p2)}'s turn`;
        }
        return bjSettle(r, g);
      }
      return `${n} hit (${lbl(card)})`;
    }

    if (a.type === 'stand') {
      g.stood[id] = true;
      if (id === p1) {
        g.turn = p2;
        return `${n} stands with ${bjVal(hand)}. ${nm(r, p2)}'s turn`;
      }
      return bjSettle(r, g);
    }

    return null;
  },
  view(r, id) {
    const g = r.g, [p1, p2] = ids(r);
    const isSpec = !id || (id !== p1 && id !== p2);
    if (isSpec) {
      const showAll = g.between || !!g.win;
      return {
        spectator: true,
        hand: [],
        oppHand: [],
        handsPublic: showAll ? g.hands : null,
        oppTotalCount: (g.hands[p2] || []).length,
        scores: g.scores,
        target: g.target,
        round: g.round,
        turn: g.turn,
        val: null,
        oppVal: null,
        stood: g.stood,
        between: g.between,
        roundResult: g.roundResult,
        roundMsg: g.roundMsg,
        win: g.win
      };
    }
    const opp = id === p1 ? p2 : p1;
    const showAll = g.between || !!g.win || g.stood[opp];
    return {
      hand: g.hands[id] || [],
      oppHand: showAll ? g.hands[opp] || [] : [(g.hands[opp] || [])[0]],
      oppTotalCount: (g.hands[opp] || []).length,
      scores: g.scores,
      target: g.target,
      round: g.round,
      turn: g.turn,
      val: bjVal(g.hands[id] || []),
      oppVal: showAll ? bjVal(g.hands[opp] || []) : null,
      stood: g.stood,
      between: g.between,
      roundResult: g.roundResult,
      roundMsg: g.roundMsg,
      win: g.win
    };
  }
};

module.exports = blackjack;
