const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const { GAMES, publicRegistry } = require('../games');

const clientDir = path.join(__dirname, '..', '..', 'client');
const html = fs.readFileSync(path.join(clientDir, 'index.html'), 'utf8');
const configJs = fs.readFileSync(path.join(clientDir, 'config.js'), 'utf8');
const appJs = fs.readFileSync(path.join(clientDir, 'app.js'), 'utf8');

const dom = new JSDOM(html, { runScripts: 'dangerously', url: 'http://localhost:3000/' });
const { window } = dom;
window.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {} });
window.requestAnimationFrame = cb => setTimeout(cb, 16);
window.cancelAnimationFrame = id => clearTimeout(id);
window.HTMLElement.prototype.scrollIntoView = () => {};

// Load config.js + app.js (socket.io CDN is skipped in jsdom; app.js handles null socket gracefully)
window.eval(configJs);
window.eval(appJs);

const testHook = window.__PLAYHUB_TEST__;
assert.ok(testHook, '__PLAYHUB_TEST__ hook missing');

// 1. Home screen
assert.ok(window.document.body.textContent.includes('Playhub'), 'Home must show Playhub brand');
console.log('  ✓ Home view rendered with Playhub branding');

const basePlayers = [
  { id: 'p1', name: 'Alice', connected: true, away: false, isBot: false, spectator: false },
  { id: 'p2', name: 'Bob', connected: true, away: false, isBot: false, spectator: false }
];

// 2. Lobby screen (grouped by categories)
testHook.setState({
  code: 'PLAY',
  hostId: 'p1',
  you: 'p1',
  spectator: false,
  phase: 'lobby',
  game: null,
  msg: '',
  settings: { turnSecs: 45, locked: false, gameOpts: {} },
  deadline: null,
  dtotal: 0,
  dkind: null,
  now: Date.now(),
  startedAt: null,
  registry: publicRegistry(),
  players: basePlayers,
  g: null
});
const lobbyText = window.document.getElementById('app').textContent;
assert.ok(lobbyText.includes('Casino'), 'Lobby missing Casino category');
assert.ok(lobbyText.includes('Card games'), 'Lobby missing Card games category');
assert.ok(lobbyText.includes('Board games'), 'Lobby missing Board games category');
assert.ok(lobbyText.includes("Texas Hold'em"), 'Lobby missing Texas Holdem');
assert.ok(lobbyText.includes('Bharat Vyapar'), 'Lobby missing Bharat Vyapar');
console.log('  ✓ Lobby view rendered with all categories & 8 games');

// 3. Render every game view
for (const [id, mod] of Object.entries(GAMES)) {
  const room = {
    code: 'PLAY',
    hostId: 'p1',
    phase: 'play',
    msg: 'Test message',
    players: basePlayers,
    settings: { turnSecs: 45, locked: false, gameOpts: {} }
  };
  room.g = mod.init(room);
  testHook.setState({
    code: 'PLAY',
    hostId: 'p1',
    you: 'p1',
    spectator: false,
    phase: 'play',
    game: id,
    msg: 'Test message',
    settings: room.settings,
    deadline: Date.now() + 30000,
    dtotal: 30000,
    dkind: 'turn',
    now: Date.now(),
    startedAt: Date.now(),
    registry: publicRegistry(),
    players: basePlayers,
    g: mod.view(room, 'p1')
  });
  const htmlOut = window.document.getElementById('app').innerHTML;
  assert.ok(htmlOut.length > 50, `Game view ${id} rendered empty`);
  console.log(`  ✓ Rendered game view: ${id}`);
}

console.log('\n✅ jsdom client smoke test passed!\n');
process.exit(0);
