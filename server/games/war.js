const { RK, rk, lbl, deck, shuf, ids, nm } = require('./util');

const warRk = c => (rk(c) === 0 ? 13 : rk(c)); // Ace high (13), 2 low (1)

function recycleWar(g, pid) {
  if (!g.draw[pid].length && g.won[pid].length) {
    g.draw[pid] = shuf(g.won[pid].slice());
    g.won[pid] = [];
  }
}

const war = {
  min: 2,
  max: 2,
  disconnectForfeit: true,
  init(r) {
    const [p1, p2] = ids(r), d = shuf(deck());
    return {
      draw: { [p1]: d.splice(0, 26), [p2]: d },
      won: { [p1]: [], [p2]: [] },
      bounty: [],
      played: {},
      history: null,
      isWar: false,
      round: 1,
      win: null
    };
  },
  waiting(r) {
    const g = r.g;
    if (g.win) return null;
    const [p1, p2] = ids(r);
    if (g.played[p1] === undefined) return p1;
    if (g.played[p2] === undefined) return p2;
    return null;
  },
  auto() {
    return { type: 'flip' };
  },
  act(r, id, a) {
    const g = r.g;
    if (g.win || a.type !== 'flip') return null;
    const [p1, p2] = ids(r);
    if (id !== p1 && id !== p2) return null;
    if (g.played[id] !== undefined) return null;

    recycleWar(g, id);
    if (!g.draw[id].length) {
      g.win = id === p1 ? p2 : p1;
      return `${nm(r, id)} has no cards left! ${nm(r, g.win)} wins the War!`;
    }

    const card = g.draw[id].pop();
    g.played[id] = card;
    g.bounty.push(card);

    if (g.played[p1] === undefined || g.played[p2] === undefined) {
      return `${nm(r, id)} flipped a battle card!`;
    }

    const c1 = g.played[p1], c2 = g.played[p2];
    const v1 = warRk(c1), v2 = warRk(c2);
    g.round++;

    if (v1 > v2) {
      const count = g.bounty.length;
      g.won[p1].push(...g.bounty);
      g.history = { p1, p2, c1, c2, winner: p1, count, isWar: g.isWar };
      g.bounty = [];
      g.played = {};
      g.isWar = false;
      recycleWar(g, p2);
      if (!g.draw[p2].length) g.win = p1;
      return `${nm(r, p1)}'s ${lbl(c1)} beats ${nm(r, p2)}'s ${lbl(c2)}! (+${count} cards)`;
    }
    if (v2 > v1) {
      const count = g.bounty.length;
      g.won[p2].push(...g.bounty);
      g.history = { p1, p2, c1, c2, winner: p2, count, isWar: g.isWar };
      g.bounty = [];
      g.played = {};
      g.isWar = false;
      recycleWar(g, p1);
      if (!g.draw[p1].length) g.win = p2;
      return `${nm(r, p2)}'s ${lbl(c2)} beats ${nm(r, p1)}'s ${lbl(c1)}! (+${count} cards)`;
    }
    g.isWar = true;
    g.history = { p1, p2, c1, c2, winner: null, isWar: true, count: g.bounty.length };
    [p1, p2].forEach(p => {
      recycleWar(g, p);
      for (let k = 0; k < 3; k++) {
        recycleWar(g, p);
        if (g.draw[p].length > 1) {
          g.bounty.push(g.draw[p].pop());
        }
      }
    });
    g.played = {};
    return `⚔️ WAR! Tie on ${RK[rk(c1)]}! 3 cards face down, flip the deciding card!`;
  },
  view(r) {
    const g = r.g, [p1, p2] = ids(r);
    const counts = {};
    [p1, p2].forEach(p => {
      counts[p] = { draw: g.draw[p].length, won: g.won[p].length, total: g.draw[p].length + g.won[p].length };
    });
    return {
      counts,
      played: g.played,
      bountyN: g.bounty.length,
      history: g.history,
      isWar: g.isWar,
      round: g.round,
      ready: { [p1]: g.played[p1] !== undefined, [p2]: g.played[p2] !== undefined },
      win: g.win
    };
  }
};

module.exports = war;
