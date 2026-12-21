// Central registry of all Playhub games.
// Adding a new game only requires creating server/games/<id>.js and adding an entry here
// (plus its view renderer in client/app.js).

const poker = require('./poker');
const blackjack = require('./blackjack');
const business = require('./business');
const bluff = require('./bluff');
const speed = require('./speed');
const crazy8 = require('./crazy8');
const uno = require('./uno');
const war = require('./war');

const REGISTRY = [
  {
    id: 'poker',
    name: "Texas Hold'em",
    emoji: '♠️',
    category: 'Casino',
    min: poker.min,
    max: poker.max,
    description: 'No-limit tournament! Blinds rise, side pots, split pots, and showdown action.',
    options: poker.options || [],
    supportsBots: !!poker.botAction,
    hasOnLeave: !!poker.onLeave,
    disconnectForfeit: !!poker.disconnectForfeit,
    module: poker
  },
  {
    id: 'blackjack',
    name: 'Blackjack Duel',
    emoji: '🃏',
    category: 'Casino',
    min: blackjack.min,
    max: blackjack.max,
    description: 'Head-to-head 21 showdown. Hit or stand to beat your opponent in a best-of-5 duel.',
    options: [],
    supportsBots: false,
    hasOnLeave: false,
    disconnectForfeit: !!blackjack.disconnectForfeit,
    module: blackjack
  },
  {
    id: 'business',
    name: 'Bharat Vyapar',
    emoji: '🏙️',
    category: 'Board games',
    min: business.min,
    max: business.max,
    description: 'India-themed property trading! Buy cities, build hotels, auction, mortgage, and trade.',
    options: business.options || [],
    supportsBots: !!business.botAction,
    hasOnLeave: !!business.onLeave,
    disconnectForfeit: !!business.disconnectForfeit,
    module: business
  },
  {
    id: 'uno',
    name: 'UNO',
    emoji: '🌈',
    category: 'Card games',
    min: uno.min,
    max: uno.max,
    description: 'Classic rules, multi-card plays, Wild +4 challenges, and 500-point match scoring.',
    options: [],
    supportsBots: false,
    hasOnLeave: false,
    disconnectForfeit: !!uno.disconnectForfeit,
    module: uno
  },
  {
    id: 'bluff',
    name: 'Bluff',
    emoji: '🎭',
    category: 'Card games',
    min: bluff.min,
    max: bluff.max,
    description: 'Shed your cards. Lie about what you play and call out bluffs before they go out.',
    options: [],
    supportsBots: false,
    hasOnLeave: false,
    disconnectForfeit: !!bluff.disconnectForfeit,
    module: bluff
  },
  {
    id: 'crazy8',
    name: 'Crazy Eights',
    emoji: '🎱',
    category: 'Card games',
    min: crazy8.min,
    max: crazy8.max,
    description: 'Match suit or rank. Eights are wild! First to clear their hand wins.',
    options: [],
    supportsBots: false,
    hasOnLeave: false,
    disconnectForfeit: !!crazy8.disconnectForfeit,
    module: crazy8
  },
  {
    id: 'speed',
    name: 'Speed',
    emoji: '⚡',
    category: 'Card games',
    min: speed.min,
    max: speed.max,
    description: 'Real-time card slinging. Play one rank above or below center piles — be fast!',
    options: [],
    supportsBots: false,
    hasOnLeave: false,
    disconnectForfeit: !!speed.disconnectForfeit,
    module: speed
  },
  {
    id: 'war',
    name: 'War',
    emoji: '⚔️',
    category: 'Card games',
    min: war.min,
    max: war.max,
    description: 'Classic 2-player card duel. Highest card wins; ties trigger high-stakes WAR!',
    options: [],
    supportsBots: false,
    hasOnLeave: false,
    disconnectForfeit: !!war.disconnectForfeit,
    module: war
  }
];

const GAMES = {};
const META = {};
for (const entry of REGISTRY) {
  GAMES[entry.id] = entry.module;
  META[entry.id] = entry;
}

// Serializable catalog sent to clients.
function publicRegistry() {
  return REGISTRY.map(({ module: _m, ...rest }) => rest);
}

module.exports = { REGISTRY, GAMES, META, publicRegistry };
