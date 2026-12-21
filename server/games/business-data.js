// Original India-themed board data for Playhub Business ("Bharat Vyapar").
// To re-theme the board, edit only this file (names, colours, prices, rents, cards).

const CURRENCY = '₹';
const STARTING_CASH = 1500;
const SALARY = 200;
const JAIL_FINE = 50;
const MAX_HOUSES = 32;
const MAX_HOTELS = 12;

const GROUPS = {
  terracotta: { name: 'Heritage East', color: '#9a5b32', houseCost: 50, size: 2 },
  sky: { name: 'Golden West', color: '#38bdf8', houseCost: 50, size: 3 },
  magenta: { name: 'Garden Circuit', color: '#e879f9', houseCost: 100, size: 3 },
  saffron: { name: 'Trade Hubs', color: '#f97316', houseCost: 100, size: 3 },
  crimson: { name: 'Resort Belt', color: '#ef4444', houseCost: 150, size: 3 },
  gold: { name: 'Tech Corridors', color: '#eab308', houseCost: 150, size: 3 },
  emerald: { name: 'Metro Stars', color: '#10b981', houseCost: 200, size: 3 },
  indigo: { name: 'Crown Capitals', color: '#6366f1', houseCost: 200, size: 2 }
};

// rents array: [base, 1 house, 2 houses, 3 houses, 4 houses, hotel]
const BOARD = [
  { i: 0, type: 'start', name: 'Aarambh', short: 'START', emoji: '🚩', sub: 'Collect ₹200' },
  { i: 1, type: 'prop', group: 'terracotta', name: 'Bhubaneswar', short: 'BBI', price: 60, rents: [2, 10, 30, 90, 160, 250] },
  { i: 2, type: 'chest', name: 'Samaj Fund', short: 'SAMAJ', emoji: '🎁' },
  { i: 3, type: 'prop', group: 'terracotta', name: 'Lucknow', short: 'LKO', price: 60, rents: [4, 20, 60, 180, 320, 450] },
  { i: 4, type: 'tax', name: 'Income Tax', short: 'TAX', emoji: '🧾', amount: 200 },
  { i: 5, type: 'rail', name: 'Howrah Jn.', short: 'HWH', emoji: '🚆', price: 200, rents: [25, 50, 100, 200] },
  { i: 6, type: 'prop', group: 'sky', name: 'Indore', short: 'IDR', price: 100, rents: [6, 30, 90, 270, 400, 550] },
  { i: 7, type: 'chance', name: 'Kismat Card', short: 'KISMAT', emoji: '🎲' },
  { i: 8, type: 'prop', group: 'sky', name: 'Surat', short: 'STV', price: 100, rents: [6, 30, 90, 270, 400, 550] },
  { i: 9, type: 'prop', group: 'sky', name: 'Jaipur', short: 'JAI', price: 120, rents: [8, 40, 100, 300, 450, 600] },
  { i: 10, type: 'jail', name: 'Jail / Visiting', short: 'JAIL', emoji: '🔒' },
  { i: 11, type: 'prop', group: 'magenta', name: 'Nagpur', short: 'NAG', price: 140, rents: [10, 50, 150, 450, 625, 750] },
  { i: 12, type: 'util', name: 'Bharat Bijli', short: 'BIJLI', emoji: '⚡', price: 150 },
  { i: 13, type: 'prop', group: 'magenta', name: 'Chandigarh', short: 'IXC', price: 140, rents: [10, 50, 150, 450, 625, 750] },
  { i: 14, type: 'prop', group: 'magenta', name: 'Kochi', short: 'COK', price: 160, rents: [12, 60, 180, 500, 700, 900] },
  { i: 15, type: 'rail', name: 'Chennai Central', short: 'MAS', emoji: '🚆', price: 200, rents: [25, 50, 100, 200] },
  { i: 16, type: 'prop', group: 'saffron', name: 'Pune', short: 'PNQ', price: 180, rents: [14, 70, 200, 550, 750, 950] },
  { i: 17, type: 'chest', name: 'Samaj Fund', short: 'SAMAJ', emoji: '🎁' },
  { i: 18, type: 'prop', group: 'saffron', name: 'Ahmedabad', short: 'AMD', price: 180, rents: [14, 70, 200, 550, 750, 950] },
  { i: 19, type: 'prop', group: 'saffron', name: 'Kolkata', short: 'CCU', price: 200, rents: [16, 80, 220, 600, 800, 1000] },
  { i: 20, type: 'parking', name: 'Vishram Chowk', short: 'REST', emoji: '☕' },
  { i: 21, type: 'prop', group: 'crimson', name: 'Goa', short: 'GOA', price: 220, rents: [18, 90, 250, 700, 875, 1050] },
  { i: 22, type: 'chance', name: 'Kismat Card', short: 'KISMAT', emoji: '🎲' },
  { i: 23, type: 'prop', group: 'crimson', name: 'Udaipur', short: 'UDR', price: 220, rents: [18, 90, 250, 700, 875, 1050] },
  { i: 24, type: 'prop', group: 'crimson', name: 'Shimla', short: 'SLV', price: 240, rents: [20, 100, 300, 750, 925, 1100] },
  { i: 25, type: 'rail', name: 'New Delhi Jn.', short: 'NDLS', emoji: '🚆', price: 200, rents: [25, 50, 100, 200] },
  { i: 26, type: 'prop', group: 'gold', name: 'Hyderabad', short: 'HYD', price: 260, rents: [22, 110, 330, 800, 975, 1150] },
  { i: 27, type: 'prop', group: 'gold', name: 'Chennai', short: 'MAA', price: 260, rents: [22, 110, 330, 800, 975, 1150] },
  { i: 28, type: 'util', name: 'Jal Shakti', short: 'WATER', emoji: '💧', price: 150 },
  { i: 29, type: 'prop', group: 'gold', name: 'Gurugram', short: 'GGN', price: 280, rents: [24, 120, 360, 850, 1025, 1200] },
  { i: 30, type: 'gojail', name: 'Seedha Jail', short: 'GO JAIL', emoji: '🚔' },
  { i: 31, type: 'prop', group: 'emerald', name: 'Bengaluru', short: 'BLR', price: 300, rents: [26, 130, 390, 900, 1100, 1275] },
  { i: 32, type: 'prop', group: 'emerald', name: 'Noida', short: 'NOI', price: 300, rents: [26, 130, 390, 900, 1100, 1275] },
  { i: 33, type: 'chest', name: 'Samaj Fund', short: 'SAMAJ', emoji: '🎁' },
  { i: 34, type: 'prop', group: 'emerald', name: 'Navi Mumbai', short: 'NMM', price: 320, rents: [28, 150, 450, 1000, 1200, 1400] },
  { i: 35, type: 'rail', name: 'Mumbai Central', short: 'MMCT', emoji: '🚆', price: 200, rents: [25, 50, 100, 200] },
  { i: 36, type: 'chance', name: 'Kismat Card', short: 'KISMAT', emoji: '🎲' },
  { i: 37, type: 'prop', group: 'indigo', name: 'New Delhi', short: 'DEL', price: 350, rents: [35, 175, 500, 1100, 1300, 1500] },
  { i: 38, type: 'tax', name: 'Luxury Tax', short: 'LUX', emoji: '💎', amount: 100 },
  { i: 39, type: 'prop', group: 'indigo', name: 'Mumbai', short: 'BOM', price: 400, rents: [50, 200, 600, 1400, 1700, 2000] }
];

// Kismat (Chance) deck
const CHANCE_CARDS = [
  { id: 'c1', text: 'Advance to Aarambh (Start). Collect ₹200.', act: 'moveTo', to: 0, collectStart: true },
  { id: 'c2', text: 'Shatabdi Express to New Delhi Jn. Collect ₹200 if passing Start.', act: 'moveTo', to: 25, collectStart: true },
  { id: 'c3', text: 'Weekend trip to Goa! Collect ₹200 if passing Start.', act: 'moveTo', to: 21, collectStart: true },
  { id: 'c4', text: 'Head to Mumbai Central. Collect ₹200 if passing Start.', act: 'moveTo', to: 35, collectStart: true },
  { id: 'c5', text: 'Big deal in Bengaluru! Collect ₹200 if passing Start.', act: 'moveTo', to: 31, collectStart: true },
  { id: 'c6', text: 'Go directly to Jail. Do not pass Start.', act: 'jail' },
  { id: 'c7', text: 'Get Out of Jail Free — keep this card.', act: 'jailCard' },
  { id: 'c8', text: 'UPI cashback bonanza! Collect ₹100.', act: 'collect', amount: 100 },
  { id: 'c9', text: 'Startup dividend pays out ₹150.', act: 'collect', amount: 150 },
  { id: 'c10', text: 'Speeding challan! Pay ₹50.', act: 'pay', amount: 50 },
  { id: 'c11', text: 'Go back 3 spaces.', act: 'moveRel', delta: -3 },
  { id: 'c12', text: 'Monsoon repairs: pay ₹25 per house, ₹100 per hotel.', act: 'repairs', house: 25, hotel: 100 },
  { id: 'c13', text: 'You hosted a chai meetup! Pay every player ₹25.', act: 'payAll', amount: 25 },
  { id: 'c14', text: 'Elected market president! Collect ₹50 from each player.', act: 'collectAll', amount: 50 }
];

// Samaj Fund (Community Chest) deck
const CHEST_CARDS = [
  { id: 's1', text: 'Advance to Aarambh (Start). Collect ₹200.', act: 'moveTo', to: 0, collectStart: true },
  { id: 's2', text: 'Diwali bonus arrived! Collect ₹200.', act: 'collect', amount: 200 },
  { id: 's3', text: 'Income tax refund! Collect ₹100.', act: 'collect', amount: 100 },
  { id: 's4', text: 'Bank interest credited: ₹50.', act: 'collect', amount: 50 },
  { id: 's5', text: 'Festival gift! Collect ₹25 from every player.', act: 'collectAll', amount: 25 },
  { id: 's6', text: 'Hospital bill: pay ₹100.', act: 'pay', amount: 100 },
  { id: 's7', text: 'Society maintenance: pay ₹50.', act: 'pay', amount: 50 },
  { id: 's8', text: 'Road development cess: pay ₹40 per house, ₹115 per hotel.', act: 'repairs', house: 40, hotel: 115 },
  { id: 's9', text: 'Get Out of Jail Free — keep this card.', act: 'jailCard' },
  { id: 's10', text: 'Go directly to Jail. Do not pass Start.', act: 'jail' },
  { id: 's11', text: 'Mutual fund maturity! Collect ₹150.', act: 'collect', amount: 150 },
  { id: 's12', text: 'Charity cricket match win! Collect ₹75.', act: 'collect', amount: 75 }
];

const TOKEN_COLORS = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#a855f7', '#ec4899'];
const TOKEN_ICONS = ['🐘', '🦚', '🐅', '🛺', '🚀', '💎'];

module.exports = {
  CURRENCY,
  STARTING_CASH,
  SALARY,
  JAIL_FINE,
  MAX_HOUSES,
  MAX_HOTELS,
  GROUPS,
  BOARD,
  CHANCE_CARDS,
  CHEST_CARDS,
  TOKEN_COLORS,
  TOKEN_ICONS
};
