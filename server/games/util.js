// Shared helpers for Playhub games.
const RK = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SU = '♠♥♦♣';

const rk = c => c % 13;
const su = c => (c / 13) | 0;
const cmp = (a, b) => rk(a) - rk(b) || su(a) - su(b);
const lbl = c => RK[rk(c)] + SU[su(c)];
const deck = () => [...Array(52).keys()];
const shuf = a => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
// Active (non-spectator) players in the room.
const activePlayers = r => r.players.filter(p => !p.spectator);
const ids = r => (r.g && Array.isArray(r.g.seatIds) ? r.g.seatIds : activePlayers(r).map(p => p.id));
const nm = (r, id) => (r.players.find(p => p.id === id) || {}).name || '?';
const nextId = (r, id) => {
  const P = ids(r);
  return P[(P.indexOf(id) + 1) % P.length];
};
const isCards = (cs, hand, max) =>
  Array.isArray(cs) &&
  cs.length >= 1 &&
  cs.length <= max &&
  new Set(cs).size === cs.length &&
  cs.every(c => Number.isInteger(c) && hand.includes(c));
const rnd = n => Math.floor(Math.random() * n);
const top = p => (p.length ? p[p.length - 1] : null);
const adj = (a, b) => {
  const d = Math.abs(rk(a) - rk(b));
  return d === 1 || d === 12;
};

module.exports = { RK, SU, rk, su, cmp, lbl, deck, shuf, activePlayers, ids, nm, nextId, isCards, rnd, top, adj };
