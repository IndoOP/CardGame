const { deck, shuf, ids, top, adj } = require('./util');

const speed = {
  min: 2,
  max: 2,
  disconnectForfeit: true,
  init(r) {
    const P = ids(r), d = shuf(deck()), g = { hand: {}, draw: {}, res: {}, c: [[], []], win: null };
    P.forEach(i => {
      const h = d.splice(0, 26);
      g.hand[i] = h.splice(0, 5);
      g.draw[i] = h.splice(0, 15);
      g.res[i] = h;
    });
    this.settle(r, g);
    return g;
  },
  canMove(r, g) {
    const t = g.c.map(top);
    return ids(r).some(i => g.hand[i].some(c => t.some(x => x !== null && adj(c, x))));
  },
  settle(r, g) {
    const [a, b] = ids(r);
    for (let i = 0; i < 40; i++) {
      if (this.canMove(r, g)) return;
      if (g.res[a].length && g.res[b].length) {
        g.c[0].push(g.res[a].pop());
        g.c[1].push(g.res[b].pop());
      } else {
        const x = g.hand[a].length + g.draw[a].length;
        const y = g.hand[b].length + g.draw[b].length;
        g.win = x < y ? a : y < x ? b : 'tie';
        return;
      }
    }
  },
  act(r, id, a) {
    const g = r.g;
    if (g.win || a.type !== 'play') return null;
    const h = g.hand[id];
    if (!h) return null;
    const pile = g.c[a.pile === 1 ? 1 : 0], t = top(pile);
    if (!Number.isInteger(a.card) || !h.includes(a.card) || t === null || !adj(a.card, t)) return null;
    h.splice(h.indexOf(a.card), 1);
    pile.push(a.card);
    if (g.draw[id].length) h.push(g.draw[id].pop());
    if (!h.length) g.win = id;
    else this.settle(r, g);
    return '';
  },
  view(r, id) {
    const g = r.g, o = {};
    ids(r).forEach(i => (o[i] = { hand: g.hand[i].length, draw: g.draw[i].length, res: g.res[i].length }));
    return { hand: (id && g.hand[id]) || [], counts: o, tops: g.c.map(top), win: g.win };
  }
};

module.exports = speed;
