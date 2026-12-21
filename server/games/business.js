const { shuf, ids, nm, rnd } = require('./util');
const D = require('./business-data');

const { BOARD, GROUPS, CURRENCY, STARTING_CASH, SALARY, JAIL_FINE, MAX_HOUSES, MAX_HOTELS, CHANCE_CARDS, CHEST_CARDS, TOKEN_COLORS, TOKEN_ICONS } = D;

const isOwnable = sq => sq.type === 'prop' || sq.type === 'rail' || sq.type === 'util';

function groupSquares(groupKey) {
  return BOARD.filter(s => s.type === 'prop' && s.group === groupKey);
}

function ownsFullGroup(g, pid, groupKey) {
  const sqs = groupSquares(groupKey);
  return sqs.length > 0 && sqs.every(s => g.props[s.i] && g.props[s.i].owner === pid);
}

function groupHasBuildings(g, groupKey) {
  return groupSquares(groupKey).some(s => g.props[s.i] && g.props[s.i].houses > 0);
}

function countOwnedType(g, pid, type) {
  return BOARD.filter(s => s.type === type && g.props[s.i] && g.props[s.i].owner === pid).length;
}

function playerProps(g, pid) {
  return Object.entries(g.props)
    .filter(([, p]) => p.owner === pid)
    .map(([i]) => Number(i))
    .sort((a, b) => a - b);
}

function netWorth(g, pid) {
  let w = g.cash[pid] || 0;
  for (const idx of playerProps(g, pid)) {
    const sq = BOARD[idx];
    const p = g.props[idx];
    w += p.mortgaged ? Math.floor(sq.price / 2) : sq.price;
    if (sq.type === 'prop' && p.houses > 0) {
      const hc = GROUPS[sq.group].houseCost;
      w += p.houses * Math.floor(hc / 2);
    }
  }
  return w;
}

function livingPlayers(g) {
  return g.seatIds.filter(id => !g.bankrupt[id] && !g.left[id]);
}

function nextLiving(g, fromId) {
  const list = livingPlayers(g);
  if (!list.length) return null;
  const n = g.seatIds.length;
  const start = Math.max(0, g.seatIds.indexOf(fromId));
  for (let i = 1; i <= n; i++) {
    const id = g.seatIds[(start + i) % n];
    if (list.includes(id)) return id;
  }
  return list[0];
}

function pushLog(g, text) {
  if (!text) return;
  g.log.unshift({ text, t: Date.now() });
  if (g.log.length > 40) g.log.pop();
}

function calcRent(g, sqIdx, diceTotal) {
  const sq = BOARD[sqIdx];
  const p = g.props[sqIdx];
  if (!p || !p.owner || p.mortgaged) return 0;
  if (sq.type === 'rail') {
    const n = countOwnedType(g, p.owner, 'rail');
    return sq.rents[Math.max(0, Math.min(3, n - 1))];
  }
  if (sq.type === 'util') {
    const n = countOwnedType(g, p.owner, 'util');
    return (diceTotal || 7) * (n >= 2 ? 10 : 4);
  }
  if (sq.type === 'prop') {
    if (p.houses > 0) return sq.rents[Math.min(5, p.houses)];
    const base = sq.rents[0];
    return ownsFullGroup(g, p.owner, sq.group) ? base * 2 : base;
  }
  return 0;
}

function sendToJail(r, g, pid, reason) {
  g.pos[pid] = 10;
  g.inJail[pid] = true;
  g.jailTurns[pid] = 0;
  g.doubles = 0;
  g.canRollAgain = false;
  const msg = `${nm(r, pid)} was sent to Jail${reason ? ' (' + reason + ')' : ''}!`;
  pushLog(g, msg);
  return msg;
}

function drawCard(g, kind) {
  const deckKey = kind === 'chance' ? 'chanceDeck' : 'chestDeck';
  const source = kind === 'chance' ? CHANCE_CARDS : CHEST_CARDS;
  if (!g[deckKey].length) g[deckKey] = shuf(source.map(c => c.id));
  const id = g[deckKey].pop();
  return source.find(c => c.id === id) || source[0];
}

function checkWinner(r, g) {
  const alive = livingPlayers(g);
  if (alive.length === 1) {
    g.win = alive[0];
    g.stage = 'over';
    g.turn = null;
    g.auction = null;
    g.trade = null;
    g.debt = null;
    const msg = `${nm(r, g.win)} wins with ${CURRENCY}${netWorth(g, g.win)} net worth!`;
    pushLog(g, msg);
    return msg;
  }
  if (g.endAt && Date.now() >= g.endAt && alive.length > 1) {
    const ranked = alive.slice().sort((a, b) => netWorth(g, b) - netWorth(g, a));
    g.win = ranked[0];
    g.stage = 'over';
    g.turn = null;
    g.auction = null;
    g.trade = null;
    g.debt = null;
    const msg = `Time's up! ${nm(r, g.win)} wins with ${CURRENCY}${netWorth(g, g.win)} net worth!`;
    pushLog(g, msg);
    return msg;
  }
  return null;
}

function charge(r, g, pid, amount, creditorId, reason) {
  if (amount <= 0) return '';
  if (g.cash[pid] >= amount) {
    g.cash[pid] -= amount;
    if (creditorId && !g.bankrupt[creditorId] && !g.left[creditorId]) {
      g.cash[creditorId] += amount;
    }
    const msg = `${nm(r, pid)} paid ${CURRENCY}${amount}${creditorId ? ' to ' + nm(r, creditorId) : ''}${reason ? ' (' + reason + ')' : ''}`;
    pushLog(g, msg);
    return msg;
  }
  // Not enough cash -> enter debt stage so player can raise funds or declare bankruptcy
  g.debt = { pid, amount, creditor: creditorId || null, reason: reason || 'payment' };
  g.stage = 'debt';
  const msg = `${nm(r, pid)} owes ${CURRENCY}${amount}${creditorId ? ' to ' + nm(r, creditorId) : ''} (${reason || 'payment'}) — raise cash or declare bankruptcy!`;
  pushLog(g, msg);
  return msg;
}

function startAuction(r, g, propIdx, queueRest) {
  const sq = BOARD[propIdx];
  const bidders = livingPlayers(g);
  if (!bidders.length) return '';
  g.auction = {
    prop: propIdx,
    bid: 0,
    leader: null,
    passed: [],
    turn: bidders.includes(g.turn) ? g.turn : bidders[0],
    queue: queueRest || []
  };
  g.stage = 'auction';
  const msg = `Auction started for ${sq.name} (value ${CURRENCY}${sq.price})`;
  pushLog(g, msg);
  return msg;
}

function finishAuction(r, g) {
  const auc = g.auction;
  if (!auc) return '';
  const sq = BOARD[auc.prop];
  const queue = auc.queue || [];
  let msg = '';
  if (auc.leader && auc.bid > 0 && !g.bankrupt[auc.leader] && !g.left[auc.leader] && g.cash[auc.leader] >= auc.bid) {
    g.cash[auc.leader] -= auc.bid;
    g.props[auc.prop] = { owner: auc.leader, houses: 0, mortgaged: false };
    msg = `${nm(r, auc.leader)} won ${sq.name} at auction for ${CURRENCY}${auc.bid}!`;
  } else {
    msg = `No bids for ${sq.name}; it stays with the bank.`;
  }
  pushLog(g, msg);
  g.auction = null;
  if (queue.length) {
    return msg + ' · ' + startAuction(r, g, queue[0], queue.slice(1));
  }
  // Return to debt stage if player still has debt, otherwise manage/roll
  if (g.debt) g.stage = 'debt';
  else if (g.bankrupt[g.turn] || g.left[g.turn]) advanceTurn(r, g);
  else g.stage = g.canRollAgain ? 'roll' : 'manage';
  return msg;
}

function nextAuctionBidder(g) {
  const auc = g.auction;
  const eligible = livingPlayers(g).filter(id => !auc.passed.includes(id));
  if (eligible.length === 0) return null;
  if (eligible.length === 1 && auc.leader === eligible[0]) return null;
  if (eligible.length === 1 && auc.leader === null) return eligible[0]; // last remaining player can still bid
  const n = g.seatIds.length;
  const start = Math.max(0, g.seatIds.indexOf(auc.turn));
  for (let i = 1; i <= n; i++) {
    const id = g.seatIds[(start + i) % n];
    if (eligible.includes(id)) return id;
  }
  return null;
}

function resolveSquare(r, g, pid, diceTotal, depth = 0) {
  if (depth > 4) {
    g.stage = g.canRollAgain ? 'roll' : 'manage';
    return '';
  }
  const sq = BOARD[g.pos[pid]];
  const n = nm(r, pid);

  if (sq.type === 'start') {
    return `${n} landed on ${sq.name}`;
  }
  if (sq.type === 'jail' || sq.type === 'parking') {
    g.stage = g.canRollAgain ? 'roll' : 'manage';
    return `${n} is visiting ${sq.name}`;
  }
  if (sq.type === 'gojail') {
    return sendToJail(r, g, pid, 'landed on Seedha Jail');
  }
  if (sq.type === 'tax') {
    const m = charge(r, g, pid, sq.amount, null, sq.name);
    if (!g.debt) g.stage = g.canRollAgain ? 'roll' : 'manage';
    return m;
  }
  if (sq.type === 'chance' || sq.type === 'chest') {
    const card = drawCard(g, sq.type);
    g.lastCard = { kind: sq.type, text: card.text, pid };
    const head = `${n} drew ${sq.type === 'chance' ? 'Kismat' : 'Samaj'}: "${card.text}"`;
    pushLog(g, head);

    if (card.act === 'collect') {
      g.cash[pid] += card.amount;
      g.stage = g.canRollAgain ? 'roll' : 'manage';
      return head;
    }
    if (card.act === 'pay') {
      const m = charge(r, g, pid, card.amount, null, card.text);
      if (!g.debt) g.stage = g.canRollAgain ? 'roll' : 'manage';
      return `${head} · ${m}`;
    }
    if (card.act === 'jailCard') {
      g.jailCards[pid]++;
      g.stage = g.canRollAgain ? 'roll' : 'manage';
      return head;
    }
    if (card.act === 'jail') {
      return `${head} · ${sendToJail(r, g, pid, 'card')}`;
    }
    if (card.act === 'moveTo') {
      const old = g.pos[pid];
      g.pos[pid] = card.to;
      if (card.collectStart && (card.to < old || card.to === 0)) {
        g.cash[pid] += SALARY;
        pushLog(g, `${n} passed Start and collected ${CURRENCY}${SALARY}`);
      }
      return `${head} · ${resolveSquare(r, g, pid, diceTotal, depth + 1)}`;
    }
    if (card.act === 'moveRel') {
      g.pos[pid] = (g.pos[pid] + card.delta + 40) % 40;
      return `${head} · ${resolveSquare(r, g, pid, diceTotal, depth + 1)}`;
    }
    if (card.act === 'repairs') {
      let houses = 0, hotels = 0;
      for (const idx of playerProps(g, pid)) {
        const h = g.props[idx].houses;
        if (h === 5) hotels++;
        else houses += h;
      }
      const total = houses * card.house + hotels * card.hotel;
      if (total > 0) {
        const m = charge(r, g, pid, total, null, 'building repairs');
        if (!g.debt) g.stage = g.canRollAgain ? 'roll' : 'manage';
        return `${head} · ${m}`;
      }
      g.stage = g.canRollAgain ? 'roll' : 'manage';
      return head;
    }
    if (card.act === 'payAll') {
      const others = livingPlayers(g).filter(id => id !== pid);
      const total = others.length * card.amount;
      if (g.cash[pid] >= total) {
        g.cash[pid] -= total;
        others.forEach(o => (g.cash[o] += card.amount));
        g.stage = g.canRollAgain ? 'roll' : 'manage';
      } else {
        // Simplified: owe total to bank if unable to pay all at once
        charge(r, g, pid, total, null, 'chai meetup');
      }
      return head;
    }
    if (card.act === 'collectAll') {
      const others = livingPlayers(g).filter(id => id !== pid);
      others.forEach(o => {
        const pay = Math.min(g.cash[o], card.amount);
        g.cash[o] -= pay;
        g.cash[pid] += pay;
      });
      g.stage = g.canRollAgain ? 'roll' : 'manage';
      return head;
    }
    g.stage = g.canRollAgain ? 'roll' : 'manage';
    return head;
  }

  if (isOwnable(sq)) {
    const owned = g.props[sq.i];
    if (!owned) {
      g.pendingBuy = sq.i;
      g.stage = 'buy';
      return `${n} landed on ${sq.name} (${CURRENCY}${sq.price})`;
    }
    if (owned.owner === pid) {
      g.stage = g.canRollAgain ? 'roll' : 'manage';
      return `${n} landed on their own property ${sq.name}`;
    }
    if (owned.mortgaged) {
      g.stage = g.canRollAgain ? 'roll' : 'manage';
      return `${n} landed on ${sq.name} (mortgaged — no rent)`;
    }
    const rent = calcRent(g, sq.i, diceTotal);
    const m = charge(r, g, pid, rent, owned.owner, `rent for ${sq.name}`);
    if (!g.debt) g.stage = g.canRollAgain ? 'roll' : 'manage';
    return m;
  }

  g.stage = g.canRollAgain ? 'roll' : 'manage';
  return '';
}

function advanceTurn(r, g) {
  const winMsg = checkWinner(r, g);
  if (winMsg) return winMsg;
  const nxt = nextLiving(g, g.turn);
  g.turn = nxt;
  g.doubles = 0;
  g.canRollAgain = false;
  g.pendingBuy = null;
  g.debt = null;
  g.stage = 'roll';
  return `${nm(r, nxt)}'s turn`;
}

function bankruptPlayer(r, g, pid, creditorId, auctionBankProps) {
  g.bankrupt[pid] = true;
  const props = playerProps(g, pid);
  const auctionQueue = [];

  if (creditorId && !g.bankrupt[creditorId] && !g.left[creditorId]) {
    g.cash[creditorId] += g.cash[pid];
    g.jailCards[creditorId] += g.jailCards[pid];
    props.forEach(idx => {
      g.props[idx].owner = creditorId;
    });
    pushLog(g, `${nm(r, pid)} went bankrupt! Assets transferred to ${nm(r, creditorId)}.`);
  } else {
    props.forEach(idx => {
      const p = g.props[idx];
      if (p.houses === 5) g.hotelsLeft++;
      else g.housesLeft += p.houses;
      delete g.props[idx];
      if (auctionBankProps) auctionQueue.push(idx);
    });
    pushLog(g, `${nm(r, pid)} went bankrupt! Properties returned to the bank.`);
  }
  g.cash[pid] = 0;
  g.jailCards[pid] = 0;
  g.debt = null;
  g.pendingBuy = null;
  if (g.trade && (g.trade.from === pid || g.trade.to === pid)) g.trade = null;

  const winMsg = checkWinner(r, g);
  if (winMsg) return winMsg;

  if (auctionQueue.length) {
    return startAuction(r, g, auctionQueue[0], auctionQueue.slice(1));
  }
  return advanceTurn(r, g);
}

function canBuildHouse(g, pid, sqIdx) {
  const sq = BOARD[sqIdx];
  if (!sq || sq.type !== 'prop') return false;
  const p = g.props[sqIdx];
  if (!p || p.owner !== pid || p.mortgaged) return false;
  if (!ownsFullGroup(g, pid, sq.group)) return false;
  const grp = groupSquares(sq.group);
  if (grp.some(s => g.props[s.i].mortgaged)) return false;
  if (p.houses >= 5) return false;
  const cost = GROUPS[sq.group].houseCost;
  if (g.cash[pid] < cost) return false;
  // Even building rule: cannot build if another property in group has fewer houses
  const minH = Math.min(...grp.map(s => g.props[s.i].houses));
  if (p.houses > minH) return false;
  // Finite bank supply
  if (p.houses === 4) {
    if (g.hotelsLeft <= 0) return false;
  } else {
    if (g.housesLeft <= 0) return false;
  }
  return true;
}

function canSellHouse(g, pid, sqIdx) {
  const sq = BOARD[sqIdx];
  if (!sq || sq.type !== 'prop') return false;
  const p = g.props[sqIdx];
  if (!p || p.owner !== pid || p.houses <= 0) return false;
  const grp = groupSquares(sq.group);
  // Even selling rule: cannot sell if another property in group has more houses
  const maxH = Math.max(...grp.map(s => g.props[s.i].houses));
  if (p.houses < maxH) return false;
  // Converting a hotel back to 4 houses needs 4 houses available in bank
  if (p.houses === 5 && g.housesLeft < 4) return false;
  return true;
}

function validateTradeSide(g, pid, offer) {
  if (!offer || typeof offer !== 'object') return null;
  const cash = Math.max(0, Math.floor(Number(offer.cash) || 0));
  if (cash > (g.cash[pid] || 0)) return null;
  const jailCards = Math.max(0, Math.floor(Number(offer.jailCards) || 0));
  if (jailCards > (g.jailCards[pid] || 0)) return null;
  const rawProps = Array.isArray(offer.props) ? offer.props : [];
  const props = [...new Set(rawProps.map(Number))];
  for (const idx of props) {
    const sq = BOARD[idx];
    if (!sq || !isOwnable(sq)) return null;
    const p = g.props[idx];
    if (!p || p.owner !== pid) return null;
    if (sq.type === 'prop' && groupHasBuildings(g, sq.group)) return null;
  }
  return { cash, props, jailCards };
}

function applyTrade(g, trade) {
  g.cash[trade.from] -= trade.give.cash;
  g.cash[trade.to] += trade.give.cash;
  g.cash[trade.to] -= trade.want.cash;
  g.cash[trade.from] += trade.want.cash;

  g.jailCards[trade.from] -= trade.give.jailCards;
  g.jailCards[trade.to] += trade.give.jailCards;
  g.jailCards[trade.to] -= trade.want.jailCards;
  g.jailCards[trade.from] += trade.want.jailCards;

  trade.give.props.forEach(idx => {
    if (g.props[idx]) g.props[idx].owner = trade.to;
  });
  trade.want.props.forEach(idx => {
    if (g.props[idx]) g.props[idx].owner = trade.from;
  });
}

function trySettleDebt(r, g) {
  if (!g.debt) return '';
  if (g.cash[g.debt.pid] >= g.debt.amount) {
    const { pid, amount, creditor, reason } = g.debt;
    g.debt = null;
    const m = charge(r, g, pid, amount, creditor, reason);
    g.stage = g.canRollAgain ? 'roll' : 'manage';
    return m;
  }
  return '';
}

const business = {
  min: 2,
  max: 6,
  options: [
    { id: 'startingCash', label: 'Starting cash (₹)', choices: [1000, 1500, 2000, 3000], default: STARTING_CASH },
    {
      id: 'timeLimitMins',
      label: 'Time limit',
      choices: [
        { value: 0, label: 'No limit' },
        { value: 15, label: '15 min' },
        { value: 30, label: '30 min' },
        { value: 45, label: '45 min' },
        { value: 60, label: '60 min' }
      ],
      default: 0
    }
  ],
  init(r, opts = {}) {
    const P = ids(r);
    const startingCash = [1000, 1500, 2000, 3000].includes(opts.startingCash) ? opts.startingCash : STARTING_CASH;
    const timeLimitMins = [0, 15, 30, 45, 60].includes(opts.timeLimitMins) ? opts.timeLimitMins : 0;
    const cash = {}, pos = {}, inJail = {}, jailTurns = {}, jailCards = {}, bankrupt = {}, left = {}, tokens = {};
    P.forEach((id, idx) => {
      cash[id] = startingCash;
      pos[id] = 0;
      inJail[id] = false;
      jailTurns[id] = 0;
      jailCards[id] = 0;
      bankrupt[id] = false;
      left[id] = false;
      tokens[id] = { color: TOKEN_COLORS[idx % TOKEN_COLORS.length], icon: TOKEN_ICONS[idx % TOKEN_ICONS.length] };
    });
    const g = {
      seatIds: P.slice(),
      cash,
      pos,
      inJail,
      jailTurns,
      jailCards,
      bankrupt,
      left,
      tokens,
      props: {},
      housesLeft: MAX_HOUSES,
      hotelsLeft: MAX_HOTELS,
      chanceDeck: shuf(CHANCE_CARDS.map(c => c.id)),
      chestDeck: shuf(CHEST_CARDS.map(c => c.id)),
      turn: P[0],
      stage: 'roll',
      dice: [1, 1],
      doubles: 0,
      canRollAgain: false,
      pendingBuy: null,
      auction: null,
      debt: null,
      trade: null,
      lastCard: null,
      log: [{ text: `Bharat Vyapar started! Each player gets ${CURRENCY}${startingCash}.`, t: Date.now() }],
      startingCash,
      endAt: timeLimitMins > 0 ? Date.now() + timeLimitMins * 60 * 1000 : null,
      win: null,
      note: `${nm(r, P[0])} rolls first!`
    };
    return g;
  },
  waiting(r) {
    const g = r.g;
    if (g.win) return null;
    if (g.trade) return g.trade.to;
    if (g.stage === 'auction' && g.auction) return g.auction.turn;
    if (g.stage === 'debt' && g.debt) return g.debt.pid;
    return g.turn;
  },
  turnMs(r) {
    const g = r.g;
    if (g.trade) return 30000;
    if (g.stage === 'auction') return 15000;
    return null; // use room default
  },
  auto(r, id) {
    const g = r.g;
    if (g.trade && g.trade.to === id) return { type: 'trade_reject' };
    if (g.stage === 'auction' && g.auction && g.auction.turn === id) return { type: 'auction_pass' };
    if (g.stage === 'buy' && g.turn === id) return { type: 'decline' };
    if (g.stage === 'roll' && g.turn === id) return { type: 'roll' };
    if (g.stage === 'debt' && g.debt && g.debt.pid === id) {
      // Auto-liquidate houses or mortgage before declaring bankruptcy
      const owned = playerProps(g, id);
      const sellable = owned.find(i => canSellHouse(g, id, i));
      if (sellable !== undefined) return { type: 'sell_house', prop: sellable };
      const mortgageable = owned.find(i => !g.props[i].mortgaged && (BOARD[i].type !== 'prop' || !groupHasBuildings(g, BOARD[i].group)));
      if (mortgageable !== undefined) return { type: 'mortgage', prop: mortgageable };
      return { type: 'bankrupt' };
    }
    return { type: 'end' };
  },
  botAction(r, id) {
    const g = r.g;
    if (g.trade && g.trade.to === id) {
      // Accept only if clearly favorable
      const giveVal = g.trade.want.cash + g.trade.want.props.reduce((s, i) => s + BOARD[i].price, 0);
      const getVal = g.trade.give.cash + g.trade.give.props.reduce((s, i) => s + BOARD[i].price, 0);
      return getVal >= giveVal * 1.1 ? { type: 'trade_accept' } : { type: 'trade_reject' };
    }
    if (g.stage === 'auction' && g.auction && g.auction.turn === id) {
      const sq = BOARD[g.auction.prop];
      const maxBid = Math.min(g.cash[id] - 50, Math.floor(sq.price * 0.9));
      const nextBid = g.auction.bid + 10;
      return nextBid <= maxBid && rnd(2) === 0 ? { type: 'bid', amount: nextBid } : { type: 'auction_pass' };
    }
    if (g.stage === 'roll' && g.turn === id) {
      if (g.inJail[id] && g.jailCards[id] > 0) return { type: 'jail_card' };
      if (g.inJail[id] && g.jailTurns[id] >= 2 && g.cash[id] >= JAIL_FINE) return { type: 'jail_pay' };
      return { type: 'roll' };
    }
    if (g.stage === 'buy' && g.turn === id) {
      const sq = BOARD[g.pendingBuy];
      return sq && g.cash[id] >= sq.price + 100 ? { type: 'buy' } : { type: 'decline' };
    }
    if (g.stage === 'debt' && g.debt && g.debt.pid === id) {
      return this.auto(r, id);
    }
    if (g.stage === 'manage' && g.turn === id) {
      // Build houses evenly if wealthy
      const buildable = playerProps(g, id).find(i => canBuildHouse(g, id, i) && g.cash[id] >= GROUPS[BOARD[i].group].houseCost + 250);
      if (buildable !== undefined) return { type: 'build', prop: buildable };
      return { type: 'end' };
    }
    return { type: 'end' };
  },
  onLeave(r, p) {
    const g = r.g;
    if (!g || g.win) return;
    const id = p.id;
    if (!g.seatIds.includes(id) || g.left[id]) return;
    g.left[id] = true;
    // Leaving player's properties go back to the bank immediately (no soft-lock)
    const msg = bankruptPlayer(r, g, id, null, false);
    if (g.win) r.phase = 'over';
    r.msg = `${p.name} left the game. ${msg}`;
  },
  act(r, id, a) {
    const g = r.g;
    if (g.win) return null;
    if (!g.seatIds.includes(id) || g.bankrupt[id] || g.left[id]) return null;
    const n = nm(r, id);

    // Check time limit on any action
    const timeWin = checkWinner(r, g);
    if (timeWin) return timeWin;

    // Trade responses can happen while trade is pending
    if (a.type === 'trade_reject' && g.trade && g.trade.to === id) {
      const from = g.trade.from;
      g.trade = null;
      const msg = `${n} rejected ${nm(r, from)}'s trade offer`;
      pushLog(g, msg);
      return msg;
    }
    if (a.type === 'trade_cancel' && g.trade && g.trade.from === id) {
      g.trade = null;
      const msg = `${n} cancelled the trade offer`;
      pushLog(g, msg);
      return msg;
    }
    if (a.type === 'trade_accept' && g.trade && g.trade.to === id) {
      const tr = g.trade;
      const giveOk = validateTradeSide(g, tr.from, tr.give);
      const wantOk = validateTradeSide(g, tr.to, tr.want);
      g.trade = null;
      if (!giveOk || !wantOk) return 'Trade is no longer valid';
      applyTrade(g, { from: tr.from, to: tr.to, give: giveOk, want: wantOk });
      const msg = `${nm(r, tr.from)} and ${nm(r, tr.to)} completed a trade!`;
      pushLog(g, msg);
      if (g.debt) trySettleDebt(r, g);
      return msg;
    }
    if (a.type === 'trade_counter' && g.trade && g.trade.to === id) {
      const prevFrom = g.trade.from;
      const give = validateTradeSide(g, id, a.give);
      const want = validateTradeSide(g, prevFrom, a.want);
      if (!give || !want) return null;
      g.trade = { from: id, to: prevFrom, give, want };
      const msg = `${n} sent a counter-offer to ${nm(r, prevFrom)}`;
      pushLog(g, msg);
      return msg;
    }
    if (a.type === 'trade_offer') {
      if (g.trade || g.stage === 'auction') return null;
      const to = String(a.to || '');
      if (to === id || !g.seatIds.includes(to) || g.bankrupt[to] || g.left[to]) return null;
      const give = validateTradeSide(g, id, a.give);
      const want = validateTradeSide(g, to, a.want);
      if (!give || !want) return null;
      if (!give.cash && !give.props.length && !give.jailCards && !want.cash && !want.props.length && !want.jailCards) return null;
      g.trade = { from: id, to, give, want };
      const msg = `${n} sent a trade offer to ${nm(r, to)}`;
      pushLog(g, msg);
      return msg;
    }

    // If a trade is open, block other gameplay actions until resolved
    if (g.trade) return null;

    // Auction actions
    if (g.stage === 'auction' && g.auction) {
      const auc = g.auction;
      if (auc.turn !== id) return null;
      if (a.type === 'bid') {
        const amt = Math.floor(Number(a.amount));
        if (!Number.isFinite(amt) || amt <= auc.bid || amt > g.cash[id]) return null;
        auc.bid = amt;
        auc.leader = id;
        const msg = `${n} bid ${CURRENCY}${amt} for ${BOARD[auc.prop].name}`;
        pushLog(g, msg);
        const nxt = nextAuctionBidder(g);
        if (!nxt) return msg + ' · ' + finishAuction(r, g);
        auc.turn = nxt;
        return msg;
      }
      if (a.type === 'auction_pass') {
        if (!auc.passed.includes(id)) auc.passed.push(id);
        const msg = `${n} passed the auction`;
        const nxt = nextAuctionBidder(g);
        if (!nxt) return msg + ' · ' + finishAuction(r, g);
        auc.turn = nxt;
        return msg;
      }
      return null;
    }

    // Property management actions allowed on own turn (manage/roll/debt)
    if (a.type === 'build' || a.type === 'sell_house' || a.type === 'mortgage' || a.type === 'unmortgage') {
      const isDebtActor = g.stage === 'debt' && g.debt && g.debt.pid === id;
      if (!isDebtActor && g.turn !== id) return null;
      const idx = Number(a.prop);
      const sq = BOARD[idx];
      if (!sq || !isOwnable(sq)) return null;
      const p = g.props[idx];
      if (!p || p.owner !== id) return null;

      if (a.type === 'build') {
        if (isDebtActor || !canBuildHouse(g, id, idx)) return null;
        const cost = GROUPS[sq.group].houseCost;
        g.cash[id] -= cost;
        if (p.houses === 4) {
          g.housesLeft += 4;
          g.hotelsLeft--;
          p.houses = 5;
          const msg = `${n} built a HOTEL on ${sq.name}!`;
          pushLog(g, msg);
          return msg;
        }
        g.housesLeft--;
        p.houses++;
        const msg = `${n} built house #${p.houses} on ${sq.name}`;
        pushLog(g, msg);
        return msg;
      }
      if (a.type === 'sell_house') {
        if (!canSellHouse(g, id, idx)) return null;
        const refund = Math.floor(GROUPS[sq.group].houseCost / 2);
        if (p.houses === 5) {
          g.hotelsLeft++;
          g.housesLeft -= 4;
          p.houses = 4;
        } else {
          g.housesLeft++;
          p.houses--;
        }
        g.cash[id] += refund;
        const msg = `${n} sold a building on ${sq.name} (+${CURRENCY}${refund})`;
        pushLog(g, msg);
        if (isDebtActor) trySettleDebt(r, g);
        return msg;
      }
      if (a.type === 'mortgage') {
        if (p.mortgaged) return null;
        if (sq.type === 'prop' && groupHasBuildings(g, sq.group)) return null;
        const val = Math.floor(sq.price / 2);
        p.mortgaged = true;
        g.cash[id] += val;
        const msg = `${n} mortgaged ${sq.name} (+${CURRENCY}${val})`;
        pushLog(g, msg);
        if (isDebtActor) trySettleDebt(r, g);
        return msg;
      }
      if (a.type === 'unmortgage') {
        if (!p.mortgaged) return null;
        const cost = Math.ceil(Math.floor(sq.price / 2) * 1.1);
        if (g.cash[id] < cost) return null;
        p.mortgaged = false;
        g.cash[id] -= cost;
        const msg = `${n} unmortgaged ${sq.name} (-${CURRENCY}${cost})`;
        pushLog(g, msg);
        return msg;
      }
    }

    // Debt stage actions
    if (g.stage === 'debt' && g.debt) {
      if (g.debt.pid !== id) return null;
      if (a.type === 'pay_debt') {
        const m = trySettleDebt(r, g);
        return m || null;
      }
      if (a.type === 'bankrupt') {
        return bankruptPlayer(r, g, id, g.debt.creditor, true);
      }
      return null;
    }

    if (g.turn !== id) return null;

    // Jail options before rolling
    if (g.stage === 'roll' && g.inJail[id]) {
      if (a.type === 'jail_pay') {
        if (g.cash[id] < JAIL_FINE) return null;
        g.cash[id] -= JAIL_FINE;
        g.inJail[id] = false;
        g.jailTurns[id] = 0;
        const msg = `${n} paid ${CURRENCY}${JAIL_FINE} to leave Jail`;
        pushLog(g, msg);
        return msg;
      }
      if (a.type === 'jail_card') {
        if (g.jailCards[id] <= 0) return null;
        g.jailCards[id]--;
        g.inJail[id] = false;
        g.jailTurns[id] = 0;
        const msg = `${n} used a Get Out of Jail Free card!`;
        pushLog(g, msg);
        return msg;
      }
    }

    if (a.type === 'roll' && g.stage === 'roll') {
      const d1 = rnd(6) + 1, d2 = rnd(6) + 1;
      const isDouble = d1 === d2;
      const total = d1 + d2;
      g.dice = [d1, d2];

      if (g.inJail[id]) {
        if (isDouble) {
          g.inJail[id] = false;
          g.jailTurns[id] = 0;
          g.doubles = 0;
          g.canRollAgain = false;
          pushLog(g, `${n} rolled doubles (${d1}+${d2}) and escaped Jail!`);
        } else {
          g.jailTurns[id]++;
          if (g.jailTurns[id] >= 3) {
            g.inJail[id] = false;
            g.jailTurns[id] = 0;
            const fineMsg = charge(r, g, id, JAIL_FINE, null, '3rd turn Jail bail');
            if (g.debt) return fineMsg;
          } else {
            g.stage = 'manage';
            const msg = `${n} rolled ${d1}+${d2} — stays in Jail (turn ${g.jailTurns[id]}/3)`;
            pushLog(g, msg);
            return msg;
          }
        }
      } else {
        if (isDouble) {
          g.doubles++;
          if (g.doubles >= 3) {
            return sendToJail(r, g, id, 'rolled 3 doubles in a row');
          }
          g.canRollAgain = true;
        } else {
          g.doubles = 0;
          g.canRollAgain = false;
        }
      }

      const oldPos = g.pos[id];
      const newPos = (oldPos + total) % 40;
      g.pos[id] = newPos;
      let msg = `${n} rolled ${d1}+${d2} (${total})${isDouble ? ' DOUBLES!' : ''}`;
      if (newPos < oldPos) {
        g.cash[id] += SALARY;
        msg += ` · passed Start (+${CURRENCY}${SALARY})`;
      }
      pushLog(g, msg);
      const resMsg = resolveSquare(r, g, id, total, 0);
      return resMsg ? `${msg} · ${resMsg}` : msg;
    }

    if (g.stage === 'buy' && g.pendingBuy !== null) {
      const sq = BOARD[g.pendingBuy];
      if (a.type === 'buy') {
        if (g.cash[id] < sq.price) return null;
        g.cash[id] -= sq.price;
        g.props[sq.i] = { owner: id, houses: 0, mortgaged: false };
        g.pendingBuy = null;
        g.stage = g.canRollAgain ? 'roll' : 'manage';
        const msg = `${n} bought ${sq.name} for ${CURRENCY}${sq.price}`;
        pushLog(g, msg);
        return msg;
      }
      if (a.type === 'decline') {
        const propIdx = g.pendingBuy;
        g.pendingBuy = null;
        return startAuction(r, g, propIdx, []);
      }
      return null;
    }

    if (a.type === 'end' && g.stage === 'manage') {
      return advanceTurn(r, g);
    }

    return null;
  },
  view(r, id) {
    const g = r.g;
    const isPlayer = id && g.seatIds.includes(id) && !g.left[id];
    const players = g.seatIds.map(pid => ({
      id: pid,
      cash: g.cash[pid],
      pos: g.pos[pid],
      inJail: g.inJail[pid],
      jailTurns: g.jailTurns[pid],
      jailCards: g.jailCards[pid],
      bankrupt: g.bankrupt[pid],
      left: g.left[pid],
      token: g.tokens[pid],
      netWorth: netWorth(g, pid),
      props: playerProps(g, pid)
    }));

    return {
      board: BOARD,
      groups: GROUPS,
      currency: CURRENCY,
      players,
      props: g.props,
      housesLeft: g.housesLeft,
      hotelsLeft: g.hotelsLeft,
      turn: g.turn,
      stage: g.stage,
      dice: g.dice,
      doubles: g.doubles,
      canRollAgain: g.canRollAgain,
      pendingBuy: g.pendingBuy,
      auction: g.auction,
      debt: g.debt,
      trade: g.trade,
      lastCard: g.lastCard,
      log: g.log.slice(0, 18),
      endAt: g.endAt,
      win: g.win,
      spectator: !isPlayer
    };
  },
  // Export helpers for testing
  _test: { BOARD, GROUPS, calcRent, ownsFullGroup, canBuildHouse, canSellHouse, netWorth, sendToJail, applyTrade, bankruptPlayer }
};

module.exports = business;
