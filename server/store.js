// Persistence layer for Playhub room snapshots.
// Priority:
//   1. Upstash Redis REST API (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN)
//   2. Atomic JSON file (PERSIST_FILE, default: server/data/rooms.json)
//   3. Graceful in-memory fallback if storage is unavailable or read-only.

const fs = require('fs');
const path = require('path');

const DEFAULT_FILE = process.env.PERSIST_FILE || path.join(__dirname, 'data', 'rooms.json');
const REDIS_URL = (process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || '';
const REDIS_KEY = process.env.PERSIST_REDIS_KEY || 'playhub:rooms:v1';

function serializeRooms(roomsMap) {
  const out = [];
  for (const r of roomsMap.values()) {
    out.push({
      code: r.code,
      hostId: r.hostId,
      players: r.players.map(p => ({
        id: p.id,
        token: p.token,
        name: p.name,
        isBot: !!p.isBot,
        spectator: !!p.spectator,
        away: !!p.away,
        strikes: p.strikes || 0
      })),
      phase: r.phase,
      game: r.game,
      g: r.g,
      msg: r.msg,
      chat: Array.isArray(r.chat) ? r.chat.slice(-60) : [],
      banned: Array.from(r.banned || []),
      settings: r.settings || { turnSecs: 45, locked: false, gameOpts: {} },
      deadline: r.deadline || null,
      dtotal: r.dtotal || 0,
      dkind: r.dkind || null,
      startedAt: r.startedAt || null,
      emptySince: r.emptySince || Date.now()
    });
  }
  return JSON.stringify({ version: 1, savedAt: Date.now(), rooms: out });
}

function hydrateRooms(jsonStr, targetMap) {
  if (!jsonStr) return 0;
  const data = typeof jsonStr === 'string' ? JSON.parse(jsonStr) : jsonStr;
  if (!data || !Array.isArray(data.rooms)) return 0;
  let count = 0;
  for (const raw of data.rooms) {
    if (!raw || !raw.code || !Array.isArray(raw.players) || !raw.players.length) continue;
    const r = {
      code: raw.code,
      hostId: raw.hostId,
      players: raw.players.map(p => ({
        id: p.id,
        token: p.token,
        name: p.name,
        isBot: !!p.isBot,
        spectator: !!p.spectator,
        sock: null,
        connected: !!p.isBot, // bots are always connected
        away: !!p.away,
        strikes: p.strikes || 0,
        offSince: p.isBot ? null : Date.now()
      })),
      phase: raw.phase || 'lobby',
      game: raw.game || null,
      g: raw.g || null,
      msg: raw.msg || '',
      chat: Array.isArray(raw.chat) ? raw.chat.slice(-60) : [],
      banned: new Set(Array.isArray(raw.banned) ? raw.banned : []),
      settings: Object.assign({ turnSecs: 45, locked: false, gameOpts: {} }, raw.settings || {}),
      deadline: raw.deadline || null,
      dtotal: raw.dtotal || 0,
      dkind: raw.dkind || null,
      startedAt: raw.startedAt || null,
      emptySince: raw.emptySince || Date.now()
    };
    if (!r.settings.gameOpts || typeof r.settings.gameOpts !== 'object') r.settings.gameOpts = {};
    targetMap.set(r.code, r);
    count++;
  }
  return count;
}

function createStore(opts = {}) {
  const filePath = opts.filePath || DEFAULT_FILE;
  const useRedis = !opts.filePath && Boolean(REDIS_URL && REDIS_TOKEN);
  const mode = useRedis ? 'redis' : 'file';
  let saveTimer = null;
  let failed = false;

  async function saveNow(roomsMap) {
    if (failed && mode === 'file') return false;
    const payload = serializeRooms(roomsMap);
    if (useRedis) {
      try {
        const res = await fetch(`${REDIS_URL}/set/${encodeURIComponent(REDIS_KEY)}`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${REDIS_TOKEN}`,
            'Content-Type': 'text/plain'
          },
          body: payload
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return true;
      } catch (e) {
        console.warn('[store] Redis save failed, keeping in-memory:', e.message);
        return false;
      }
    }
    try {
      const dir = path.dirname(filePath);
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${filePath}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, payload, 'utf8');
      fs.renameSync(tmp, filePath);
      return true;
    } catch (e) {
      failed = true;
      console.warn('[store] File save failed, falling back to in-memory:', e.message);
      return false;
    }
  }

  function scheduleSave(roomsMap, delayMs = 200) {
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      saveNow(roomsMap).catch(() => {});
    }, delayMs);
    if (saveTimer.unref) saveTimer.unref();
  }

  async function load(roomsMap) {
    if (useRedis) {
      try {
        const res = await fetch(`${REDIS_URL}/get/${encodeURIComponent(REDIS_KEY)}`, {
          headers: { Authorization: `Bearer ${REDIS_TOKEN}` }
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        return hydrateRooms(json && json.result, roomsMap);
      } catch (e) {
        console.warn('[store] Redis load failed, starting fresh:', e.message);
        return 0;
      }
    }
    try {
      if (!fs.existsSync(filePath)) return 0;
      const content = fs.readFileSync(filePath, 'utf8');
      return hydrateRooms(content, roomsMap);
    } catch (e) {
      console.warn('[store] File load failed, starting fresh:', e.message);
      return 0;
    }
  }

  return { mode, filePath, saveNow, scheduleSave, load, serializeRooms, hydrateRooms };
}

module.exports = { createStore, serializeRooms, hydrateRooms };
