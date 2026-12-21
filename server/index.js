const express = require('express');
const http = require('http');
const cors = require('cors');
const crypto = require('crypto');
const { Server } = require('socket.io');
const { GAMES, META, publicRegistry } = require('./games');
const { createStore } = require('./store');

const PORT = process.env.PORT || 3001;
const ORIGIN = process.env.CLIENT_ORIGIN || '*';
const origin = ORIGIN === '*' ? '*' : ORIGIN.split(',').map(s => s.trim());
const TURN_OPTS = [20, 30, 45, 60, 90];
const MAX_ROOMS = 500;
const MAX_PER_IP = 25;
const BOT_NAMES = ['Aarav Bot', 'Meera Bot', 'Rohan Bot', 'Diya Bot', 'Kabir Bot', 'Tara Bot'];

process.on('uncaughtException', e => console.error('uncaught', e));
process.on('unhandledRejection', e => console.error('unhandled', e));

const rooms = new Map();
const ipCount = new Map();
const store = createStore();

const app = express();
app.use(cors({ origin }));
app.get('/', (_, res) => res.json({ ok: true, brand: 'Playhub', rooms: rooms.size, store: store.mode }));
app.get('/registry', (_, res) => res.json({ games: publicRegistry() }));

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin },
  pingInterval: 10000,
  pingTimeout: 15000,
  maxHttpBufferSize: 1e4
});

const clean = (s, n) =>
  String(s == null ? '' : s)
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n);
const gen = () => {
  let c;
  do {
    c = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[crypto.randomInt(24)]).join('');
  } while (rooms.has(c));
  return c;
};
const newPlayer = (name, token, extra = {}) => ({
  id: crypto.randomBytes(4).toString('hex'),
  token,
  name,
  sock: null,
  connected: !!extra.isBot,
  away: false,
  strikes: 0,
  offSince: null,
  isBot: !!extra.isBot,
  spectator: !!extra.spectator
});
const pl = (r, id) => r.players.find(x => x.id === id);
const activePlayers = r => r.players.filter(p => !p.spectator);

/* ---------- state sync ---------- */
function snap(r, p) {
  const def = r.game && GAMES[r.game];
  return {
    code: r.code,
    hostId: r.hostId,
    you: p.id,
    spectator: !!p.spectator,
    phase: r.phase,
    game: r.game,
    msg: r.msg,
    settings: r.settings,
    deadline: r.deadline,
    dtotal: r.dtotal,
    dkind: r.dkind,
    now: Date.now(),
    startedAt: r.startedAt,
    registry: publicRegistry(),
    players: r.players.map(x => ({
      id: x.id,
      name: x.name,
      connected: x.connected,
      away: x.away,
      isBot: !!x.isBot,
      spectator: !!x.spectator
    })),
    g: def && r.g ? def.view(r, p.spectator ? null : p.id) : null
  };
}

function push(r) {
  store.scheduleSave(rooms);
  r.players.forEach(p => p.sock && io.to(p.sock).emit('state', snap(r, p)));
}

const sayAll = (r, ev, d) => r.players.forEach(p => p.sock && io.to(p.sock).emit(ev, d));

/* ---------- turn timer / inactivity / bots ---------- */
function arm(r) {
  r.deadline = null;
  r.dkind = null;
  r.dtotal = 0;
  if (r.phase !== 'play') return;
  const def = GAMES[r.game];
  if (!def) return;
  let ms = 0;
  if (def.between && def.between(r)) {
    ms = 6500;
    r.dkind = 'between';
  } else if (def.waiting) {
    const id = def.waiting(r);
    const p = id && pl(r, id);
    if (!p) return;
    if (p.isBot) {
      ms = 900;
      r.dkind = 'bot';
    } else {
      const gameMs = def.turnMs && def.turnMs(r);
      ms = !p.connected ? 12000 : p.away ? 2500 : gameMs || r.settings.turnSecs * 1000;
      r.dkind = 'turn';
    }
  } else return;
  r.dtotal = ms;
  r.deadline = Date.now() + ms;
}

function timeout(r) {
  const def = GAMES[r.game];
  if (!def) return;
  if (r.dkind === 'between') {
    def.nextRound(r);
    if (r.g.win) r.phase = 'over';
    arm(r);
    return push(r);
  }
  const id = def.waiting && def.waiting(r);
  const p = id && pl(r, id);
  if (!p) {
    r.deadline = null;
    return;
  }
  if (p.isBot && r.dkind === 'bot') {
    const action = def.botAction ? def.botAction(r, id) : def.auto(r, id);
    const m = def.act(r, id, action);
    if (m === null) {
      // Fallback to auto if bot action wasn't accepted
      const fb = def.act(r, id, def.auto(r, id));
      if (fb !== null && fb) r.msg = fb;
    } else if (m) {
      r.msg = m;
    }
    if (r.g.win) r.phase = 'over';
    arm(r);
    return push(r);
  }
  p.strikes++;
  if (p.strikes >= 2) p.away = true;
  const m = def.act(r, id, def.auto(r, id));
  if (m === null) {
    r.deadline = Date.now() + 3000;
    return;
  }
  r.msg = `⏱ ${p.name} ${p.away ? 'is away (auto-played)' : 'ran out of time'}. ${m}`;
  if (r.g.win) r.phase = 'over';
  arm(r);
  push(r);
}

setInterval(() => {
  const now = Date.now();
  for (const r of rooms.values()) {
    try {
      if (r.phase !== 'play' || !r.players.some(p => p.connected && !p.isBot)) continue;
      const meta = META[r.game];
      if (meta && meta.disconnectForfeit) {
        const off = activePlayers(r).find(p => !p.isBot && !p.connected && p.offSince && now - p.offSince > 30000);
        if (off) {
          const other = activePlayers(r).find(p => p !== off);
          if (other) {
            r.g.win = other.id;
            r.phase = 'over';
            r.msg = `${off.name} disconnected: forfeit`;
            arm(r);
            push(r);
            continue;
          }
        }
      }
      if (r.deadline && now >= r.deadline) timeout(r);
    } catch (e) {
      console.error('tick', e);
    }
  }
}, 500).unref();

/* ---------- room helpers ---------- */
function toLobby(r, msg) {
  r.phase = 'lobby';
  r.game = null;
  r.g = null;
  r.msg = msg || '';
  r.deadline = null;
  r.dkind = null;
  r.startedAt = null;
  r.players.forEach(p => {
    p.away = false;
    p.strikes = 0;
    p.spectator = false;
  });
}

function removePlayer(r, p, msg) {
  const wasPlaying = r.phase === 'play';
  const def = r.game && GAMES[r.game];
  const wasActive = !p.spectator;

  r.players = r.players.filter(x => x !== p);
  const humans = r.players.filter(x => !x.isBot);
  if (!humans.length) {
    rooms.delete(r.code);
    store.scheduleSave(rooms);
    return;
  }

  if (wasPlaying && wasActive && def && typeof def.onLeave === 'function') {
    def.onLeave(r, p);
    const remainingActive = activePlayers(r).filter(x => !r.g.left || !r.g.left[x.id]);
    if (remainingActive.length < def.min && !r.g.win && r.phase === 'play') {
      toLobby(r, msg || `${p.name} left, not enough players left`);
    } else if (r.phase === 'play') {
      arm(r);
    }
  } else if (wasPlaying && wasActive) {
    toLobby(r, msg);
  }

  if (r.hostId === p.id) {
    r.hostId = (humans.find(x => x.connected) || humans[0]).id;
  }
  push(r);
}

function attach(socket, r, p) {
  if (socket.data.code && (socket.data.code !== r.code || socket.data.pid !== p.id)) leave(socket);
  p.sock = socket.id;
  p.connected = true;
  p.offSince = null;
  r.emptySince = null;
  socket.data = { code: r.code, pid: p.id };
  socket.emit('chatlog', r.chat);
  if (r.phase === 'play' && GAMES[r.game] && GAMES[r.game].waiting && GAMES[r.game].waiting(r) === p.id) arm(r);
}

function leave(socket) {
  const r = rooms.get(socket.data.code);
  const pid = socket.data.pid;
  socket.data = {};
  const p = r && pl(r, pid);
  if (p) removePlayer(r, p, `${p.name} left, so the game ended`);
}

function startGame(r, gameId, ack) {
  const def = GAMES[gameId];
  if (!def || !Object.prototype.hasOwnProperty.call(GAMES, gameId)) return ack({ error: 'Unknown game' });
  const seated = activePlayers(r);
  const n = seated.length;
  if (n < def.min || n > def.max) {
    return ack({ error: def.min === def.max ? `Needs exactly ${def.min} players` : `Needs ${def.min}–${def.max} players` });
  }
  r.players.forEach(p => {
    p.away = false;
    p.strikes = 0;
  });
  const opts = (r.settings.gameOpts && r.settings.gameOpts[gameId]) || {};
  r.game = gameId;
  r.g = def.init(r, opts);
  r.phase = r.g.win ? 'over' : 'play';
  r.msg = r.g.note || '';
  r.startedAt = Date.now();
  arm(r);
  ack({ ok: true });
  push(r);
}

io.on('connection', socket => {
  const ip = String(socket.handshake.headers['x-forwarded-for'] || socket.handshake.address || '')
    .split(',')[0]
    .trim();
  ipCount.set(ip, (ipCount.get(ip) || 0) + 1);
  if (ipCount.get(ip) > MAX_PER_IP) {
    socket.disconnect(true);
    return;
  }
  socket.data = {};
  socket.emit('registry', publicRegistry());

  const buckets = {};
  let lastWarn = 0;
  const allow = (key, cap, perSec) => {
    const now = Date.now();
    const b = buckets[key] || (buckets[key] = { t: cap, l: now });
    b.t = Math.min(cap, b.t + ((now - b.l) / 1000) * perSec);
    b.l = now;
    if (b.t >= 1) {
      b.t -= 1;
      return true;
    }
    if (now - lastWarn > 2000) {
      lastWarn = now;
      socket.emit('toast', 'Slow down a little');
    }
    return false;
  };
  const on = (ev, cap, perSec, fn) =>
    socket.on(ev, (d, ack) => {
      try {
        ack = typeof ack === 'function' ? ack : () => {};
        d = d && typeof d === 'object' ? d : {};
        if (!allow(ev === 'act' ? 'act' : ev === 'chat' ? 'chat' : 'ctl', cap, perSec)) {
          return ack({ error: 'Too many requests' });
        }
        fn(d, ack);
      } catch (e) {
        console.error(ev, e);
        try {
          ack({ error: 'Server error' });
        } catch {}
      }
    });
  const ctx = () => {
    const r = rooms.get(socket.data.code);
    return [r, r && pl(r, socket.data.pid)];
  };
  const hostCtx = () => {
    const [r, p] = ctx();
    return r && p && p.id === r.hostId ? [r, p] : [];
  };

  on('create', 6, 0.5, (d, ack) => {
    const name = clean(d.name, 16);
    const token = String(d.token || '');
    if (!name) return ack({ error: 'Enter a name' });
    if (token.length < 16 || token.length > 128) return ack({ error: 'Bad session' });
    if (rooms.size >= MAX_ROOMS) return ack({ error: 'Server is busy, try again later' });
    const p = newPlayer(name, token);
    const r = {
      code: gen(),
      hostId: p.id,
      players: [p],
      phase: 'lobby',
      game: null,
      g: null,
      msg: '',
      chat: [],
      banned: new Set(),
      settings: { turnSecs: 45, locked: false, gameOpts: {} },
      deadline: null,
      dtotal: 0,
      dkind: null,
      startedAt: null,
      emptySince: null
    };
    rooms.set(r.code, r);
    attach(socket, r, p);
    ack({ ok: true, code: r.code });
    push(r);
  });

  on('join', 6, 0.5, (d, ack) => {
    const code = clean(d.code, 4).toUpperCase();
    const token = String(d.token || '');
    const r = rooms.get(code);
    if (!r) return ack({ error: 'Room not found' });
    if (token.length < 16 || token.length > 128) return ack({ error: 'Bad session' });
    if (r.banned.has(token)) return ack({ error: 'You were removed from this room' });
    let p = r.players.find(x => x.token === token && !x.isBot);
    if (!p) {
      const name = clean(d.name, 16);
      if (!name) return ack({ error: 'Enter a name' });
      if (r.settings.locked) return ack({ error: 'Room is locked by the host' });
      // Late joiners during an active game become spectators (public view + chat).
      const asSpectator = r.phase !== 'lobby';
      if (!asSpectator && activePlayers(r).length >= 6) return ack({ error: 'Room is full' });
      if (asSpectator && r.players.length >= 12) return ack({ error: 'Room is full' });
      p = newPlayer(name, token, { spectator: asSpectator });
      r.players.push(p);
      if (asSpectator) r.msg = r.msg || `${name} joined as a spectator`;
    }
    attach(socket, r, p);
    ack({ ok: true, code, spectator: !!p.spectator });
    push(r);
  });

  on('start', 8, 2, (d, ack) => {
    const [r] = hostCtx();
    if (!r || r.phase !== 'lobby') return ack({ error: 'Not allowed' });
    startGame(r, String(d.game || ''), ack);
  });

  on('playagain', 6, 1, (d, ack) => {
    const [r] = hostCtx();
    if (!r || r.phase !== 'over' || !r.game) return ack({ error: 'Not allowed' });
    r.players.forEach(p => {
      p.spectator = false;
    });
    startGame(r, r.game, ack);
  });

  on('act', 14, 10, d => {
    const [r, p] = ctx();
    if (!r || !p || p.spectator || r.phase !== 'play') return;
    const m = GAMES[r.game].act(r, p.id, d);
    if (m === null) return;
    p.strikes = 0;
    p.away = false;
    if (m) r.msg = m;
    if (r.g.win) r.phase = 'over';
    arm(r);
    push(r);
  });

  on('lobby', 6, 1, () => {
    const [r] = hostCtx();
    if (r && r.phase !== 'lobby') {
      toLobby(r, '');
      push(r);
    }
  });

  on('settings', 8, 2, (d, ack) => {
    const [r] = hostCtx();
    if (!r) return ack({ error: 'Host only' });
    if (TURN_OPTS.includes(d.turnSecs)) r.settings.turnSecs = d.turnSecs;
    if (typeof d.locked === 'boolean') r.settings.locked = d.locked;
    if (d.gameOpts && typeof d.gameOpts === 'object') {
      const gid = String(d.gameId || '');
      if (META[gid] && Array.isArray(META[gid].options)) {
        if (!r.settings.gameOpts) r.settings.gameOpts = {};
        const next = Object.assign({}, r.settings.gameOpts[gid] || {});
        for (const opt of META[gid].options) {
          if (Object.prototype.hasOwnProperty.call(d.gameOpts, opt.id)) {
            const val = d.gameOpts[opt.id];
            const valid = opt.choices.some(c => (typeof c === 'object' ? c.value : c) === val);
            if (valid) next[opt.id] = val;
          }
        }
        r.settings.gameOpts[gid] = next;
      }
    }
    ack({ ok: true });
    push(r);
  });

  on('addbot', 6, 2, (d, ack) => {
    const [r] = hostCtx();
    if (!r || r.phase !== 'lobby') return ack({ error: 'Can only add bots in the lobby' });
    if (activePlayers(r).length >= 6) return ack({ error: 'Room is full (max 6 players)' });
    const used = new Set(r.players.map(p => p.name));
    const name = BOT_NAMES.find(n => !used.has(n)) || `Bot ${r.players.length + 1}`;
    const bot = newPlayer(name, 'bot_' + crypto.randomBytes(12).toString('hex'), { isBot: true });
    r.players.push(bot);
    ack({ ok: true, id: bot.id });
    push(r);
  });

  on('removebot', 6, 2, (d, ack) => {
    const [r] = hostCtx();
    if (!r || r.phase !== 'lobby') return ack({ error: 'Can only remove bots in the lobby' });
    const p = pl(r, String(d.id || ''));
    if (!p || !p.isBot) return ack({ error: 'Not a bot' });
    r.players = r.players.filter(x => x !== p);
    ack({ ok: true });
    push(r);
  });

  on('kick', 6, 1, (d, ack) => {
    const [r, me] = hostCtx();
    if (!r) return ack({ error: 'Host only' });
    const p = pl(r, String(d.id));
    if (!p || p === me) return ack({ error: 'Cannot kick that player' });
    if (!p.isBot) r.banned.add(p.token);
    if (p.sock) {
      io.to(p.sock).emit('kicked', 'The host removed you from the room');
      const s = io.sockets.sockets.get(p.sock);
      if (s) s.data = {};
    }
    removePlayer(r, p, `${p.name} was removed by the host, so the game ended`);
    ack({ ok: true });
  });

  on('makehost', 6, 1, (d, ack) => {
    const [r, me] = hostCtx();
    if (!r) return ack({ error: 'Host only' });
    const p = pl(r, String(d.id));
    if (!p || p === me || p.isBot || p.spectator) return ack({ error: 'Invalid player' });
    r.hostId = p.id;
    ack({ ok: true });
    push(r);
  });

  on('chat', 5, 1.2, d => {
    const [r, p] = ctx();
    if (!r || !p) return;
    const x = clean(d.text, 200);
    if (!x) return;
    const m = { n: p.name, i: p.id, x, t: Date.now() };
    r.chat.push(m);
    if (r.chat.length > 60) r.chat.shift();
    store.scheduleSave(rooms);
    sayAll(r, 'chat', m);
  });

  on('report', 4, 0.5, (d, ack) => {
    const [r, p] = ctx();
    if (!r || !p) return;
    const targetId = clean(d.targetId, 16);
    const text = clean(d.text, 200);
    const target = pl(r, targetId);
    console.warn('[Playhub REPORT]', {
      room: r.code,
      reporter: p.name,
      target: target ? target.name : targetId,
      text,
      at: new Date().toISOString()
    });
    ack({ ok: true });
  });

  on('reaction', 12, 4, d => {
    const [r, p] = ctx();
    if (!r || !p) return;
    const emoji = clean(d.emoji, 12);
    if (emoji) sayAll(r, 'reaction', { id: p.id, name: p.name, emoji });
  });

  on('leave', 6, 1, () => leave(socket));

  socket.on('disconnect', () => {
    ipCount.set(ip, Math.max(0, (ipCount.get(ip) || 1) - 1));
    try {
      const [r, p] = ctx();
      if (!r || !p || p.sock !== socket.id) return;
      p.connected = false;
      p.sock = null;
      p.offSince = Date.now();
      const live = r.players.filter(x => x.connected && !x.isBot);
      if (!live.length) {
        r.emptySince = Date.now();
        store.scheduleSave(rooms);
        return;
      }
      if (r.hostId === p.id) r.hostId = live[0].id;
      if (r.phase === 'play' && GAMES[r.game] && GAMES[r.game].waiting && GAMES[r.game].waiting(r) === p.id) arm(r);
      push(r);
    } catch (e) {
      console.error('disconnect', e);
    }
  });
});

setInterval(() => {
  for (const [c, r] of rooms) {
    if (r.emptySince && Date.now() - r.emptySince > 30 * 60 * 1000) {
      rooms.delete(c);
      store.scheduleSave(rooms);
    }
  }
}, 60 * 1000).unref();

// Graceful shutdown flush
const flushAndExit = () => {
  store.saveNow(rooms).finally(() => process.exit(0));
};
process.on('SIGTERM', flushAndExit);
process.on('SIGINT', flushAndExit);

async function boot() {
  const restored = await store.load(rooms);
  if (restored > 0) console.log(`Playhub restored ${restored} room(s) from ${store.mode} store`);
  if (require.main === module) {
    server.listen(PORT, () => console.log(`Playhub server on :${PORT} (store: ${store.mode})`));
  }
}

boot();

module.exports = { server, io, rooms, store, boot };
