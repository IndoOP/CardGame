const { SU, rk, su, cmp, lbl, deck, shuf, ids, nm, nextId, rnd, top } = require('./util');

const crazy8 = {
  min: 2,
  max: 6,
  init(r) {
    const P = ids(r), d = shuf(deck()), hands = {};
    P.forEach(i => (hands[i] = d.splice(0, 7).sort(cmp)));
    const k = d.findIndex(c => rk(c) !== 7), t = d.splice(k, 1)[0];
    return { hands, draw: d, disc: [t], suit: su(t), turn: P[0], win: null };
  },
  waiting: r => (r.g.win ? null : r.g.turn),
  auto(r, id) {
    const g = r.g, h = g.hands[id], t = top(g.disc);
    const c = h.find(x => rk(x) === 7 || su(x) === g.suit || rk(x) === rk(t));
    return c === undefined ? { type: 'draw' } : { type: 'play', card: c, suit: rnd(4) };
  },
  act(r, id, a) {
    const g = r.g;
    if (g.win || g.turn !== id) return null;
    const h = g.hands[id], t = top(g.disc), n = nm(r, id);
    if (!h) return null;
    const ok = c => rk(c) === 7 || su(c) === g.suit || rk(c) === rk(t);
    if (a.type === 'play') {
      const c = a.card;
      if (!Number.isInteger(c) || !h.includes(c) || !ok(c)) return null;
      let s = su(c);
      if (rk(c) === 7) {
        if (![0, 1, 2, 3].includes(a.suit)) return null;
        s = a.suit;
      }
      h.splice(h.indexOf(c), 1);
      g.disc.push(c);
      g.suit = s;
      if (!h.length) {
        g.win = id;
        return `${n} went out!`;
      }
      g.turn = nextId(r, id);
      return `${n} played ${lbl(c)}` + (rk(c) === 7 ? ` and chose ${SU[s]}` : '');
    }
    if (a.type === 'draw') {
      if (h.some(ok)) return null;
      if (!g.draw.length && g.disc.length > 1) {
        const x = g.disc.pop();
        g.draw = shuf(g.disc);
        g.disc = [x];
      }
      if (!g.draw.length) {
        g.turn = nextId(r, id);
        return `${n} passed (no cards left to draw)`;
      }
      h.push(g.draw.pop());
      h.sort(cmp);
      return `${n} drew a card`;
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
      top: top(g.disc),
      suit: g.suit,
      drawN: g.draw.length,
      win: g.win
    };
  }
};

module.exports = crazy8;
