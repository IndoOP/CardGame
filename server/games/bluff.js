const { RK, rk, cmp, deck, shuf, ids, nm, nextId, isCards } = require('./util');

const bluff = {
  min: 2,
  max: 6,
  init(r) {
    const P = ids(r), d = shuf(deck()), hands = {};
    P.forEach(i => (hands[i] = []));
    d.forEach((c, i) => hands[P[i % P.length]].push(c));
    P.forEach(i => hands[i].sort(cmp));
    return { hands, turn: P[0], rank: 0, passes: 0, pile: [], last: null, reveal: null, win: null };
  },
  waiting: r => (r.g.win ? null : r.g.turn),
  auto(r, id) {
    const g = r.g, L = g.last;
    if (L) return { type: g.hands[L.uid].length === 0 ? 'accept' : 'pass' };
    const c = g.hands[id][0];
    return { type: 'play', cards: [c], rank: rk(c) };
  },
  act(r, id, a) {
    const g = r.g;
    if (g.win || g.turn !== id) return null;
    const L = g.last, hand = g.hands[id];
    if (!hand) return null;
    if (a.type === 'play') {
      if (!isCards(a.cards, hand, 4)) return null;
      if (L && g.hands[L.uid].length === 0) return null; // must call or accept
      let rank = g.rank;
      if (!L) {
        if (!Number.isInteger(a.rank) || a.rank < 0 || a.rank > 12) return null;
        rank = a.rank;
      }
      g.hands[id] = hand.filter(c => !a.cards.includes(c));
      g.pile.push(...a.cards);
      g.last = { uid: id, n: a.cards.length, rank, cards: a.cards.slice() };
      g.reveal = null;
      g.passes = 0;
      const claimed = RK[rank];
      g.rank = (rank + 1) % 13;
      g.turn = nextId(r, id);
      return `${nm(r, id)} played ${a.cards.length} × ${claimed}`;
    }
    if (!L) return null;
    if (a.type === 'accept') {
      if (g.hands[L.uid].length) return null;
      g.win = L.uid;
      return `${nm(r, L.uid)} went out!`;
    }
    if (a.type === 'pass') {
      if (g.hands[L.uid].length === 0) return null;
      g.passes++;
      g.turn = nextId(r, id);
      if (g.turn === L.uid) {
        const n = g.pile.length;
        g.pile = [];
        g.last = null;
        g.passes = 0;
        g.reveal = null;
        return `Everyone passed: ${n} cards discarded. ${nm(r, L.uid)} leads a new round`;
      }
      return `${nm(r, id)} passed`;
    }
    if (a.type === 'call') {
      const honest = L.cards.every(c => rk(c) === L.rank);
      const loser = honest ? id : L.uid;
      const n = g.pile.length;
      g.reveal = { uid: L.uid, rank: L.rank, cards: L.cards, honest };
      g.hands[loser] = g.hands[loser].concat(g.pile).sort(cmp);
      g.pile = [];
      g.last = null;
      g.passes = 0;
      if (g.hands[L.uid].length === 0) g.win = L.uid;
      return `${nm(r, id)} called ${nm(r, L.uid)}: ${honest ? 'honest' : 'a bluff'}! ${nm(r, loser)} takes ${n} cards`;
    }
    return null;
  },
  view(r, id) {
    const g = r.g, counts = {};
    ids(r).forEach(i => (counts[i] = g.hands[i].length));
    return {
      hand: (id && g.hands[id]) || [],
      counts,
      turn: g.turn,
      rank: g.rank,
      pileN: g.pile.length,
      last: g.last && { uid: g.last.uid, n: g.last.n, rank: g.last.rank },
      reveal: g.reveal,
      win: g.win
    };
  }
};

module.exports = bluff;
