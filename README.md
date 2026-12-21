# 🎮 Playhub

Real-time multiplayer games hub — **Casino**, **Card games** and **Board games** — built with Node, Express, Socket.IO, and zero-build static HTML/CSS/JS.

- `server/` – Server-authoritative Node + Express + Socket.IO backend with modular games, bots, turn timers, spectators, and persistence.
- `client/` – Static site with no build step. Deploy directly on Vercel.

---

## Games

### 🎰 Casino
- **♠️ Texas Hold'em (2–6 players):** No-limit tournament with 1000 starting chips (configurable), rising blinds, dealer button rotation, heads-up rules, all-ins, side pots, split pots (odd chip left of button), showdown reveal, board run-out, bots, and `onLeave` folding.
- **🃏 Blackjack Duel (2 players):** Head-to-head 21 showdown. Hit or stand in a best-of-5 rounds duel.

### 🃏 Card games
- **🌈 UNO (2–6 players):** Classic rules, multi-card plays, Wild +4 challenge, UNO call + catch window, 500-point match scoring.
- **🎭 Bluff (2–6 players):** Shed your cards, lie about what you play, call out bluffs, or pass.
- **🎱 Crazy Eights (2–6 players):** Match suit or rank. Eights are wild.
- **⚡ Speed (2 players):** Real-time card slinging one rank above or below center piles.
- **⚔️ War (2 players):** Classic card battle duel with high-stakes WAR ties.

### 🎲 Board games
- **🏙️ Bharat Vyapar / Business (2–6 players):** Original India-themed 40-square property trading game (₹ currency, Indian cities, railways, utilities, Kismat & Samaj card decks). Full rules: doubles/3rd-double-to-jail, buy or open auction, full-set double rent, houses/hotels with even-building and finite bank supply (32 houses, 12 hotels), mortgage/unmortgage (10% interest), jail exits, player-to-player trades (offer/counter/accept/reject), creditor & bank bankruptcy, bots, and optional time limit.

---

## Platform Features
- **Single Brand Config:** Edit `window.BRAND` (`name`, `emoji`, `tagline`) in `client/config.js` to rebrand the entire site.
- **Category Lobby & Registry:** Server exports a single game registry (`server/games/index.js`) with categories, options, bot support, and flags.
- **Spectators:** Late joiners during an active game watch public state only (private hands are never sent) and can chat.
- **`onLeave` Hook:** Games like Poker and Business continue smoothly when a player leaves or is kicked mid-game.
- **Play Again:** Host button restarts the same game with the same seated players.
- **Host Controls & Game Options:** Kick/ban, transfer host, lock room, turn timer (20–90 s), end game, add/remove bots, and per-game options (Poker starting chips & blind speed; Business starting cash & time limit).
- **Persistence:** Snapshots rooms after every state change to **Upstash Redis REST** (if env vars are set) or an **atomic JSON file** (`PERSIST_FILE`, default `server/data/rooms.json`), with graceful in-memory fallback.
- **Chat, Reactions & QoL:** Rate-limited chat with mute (client-side) and report (logged to server console), floating emoji reactions, Web Audio SFX + mute toggle, confetti, reconnect "Back online!" banner, and background-tab title flash when it's your turn.

---

## Run Locally

```bash
cd server
npm install
npm start          # http://localhost:3001
```

In a second terminal:
```bash
cd client
npx serve .        # or: python3 -m http.server 3000
```

## Run Tests
```bash
cd server
npm test           # runs sim.js, integration.js, and client-smoke.js
```

---

## Deploy

### 1. Server → Render / Railway / Fly.io
- Root directory: `server`
- Build command: `npm install`
- Start command: `npm start`
- Environment variables:
  - `PORT` (set automatically by Render)
  - `CLIENT_ORIGIN` — comma-separated allowed client URLs, e.g. `https://your-app.vercel.app`
  - **Persistence (optional, recommended for Render free tier):**
    - `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` — enables serverless Redis persistence across restarts/sleeps.
    - `PERSIST_REDIS_KEY` — optional Redis key (default `playhub:rooms:v1`).
    - `PERSIST_FILE` — optional local JSON snapshot path (default `server/data/rooms.json`).

### 2. Client → Vercel
- Root directory: `client`
- Framework preset: `Other` (no build command)
- Update `window.SERVER_URL` in `client/config.js` to point at your deployed server URL.

---

## How to Add a Game
1. Create `server/games/<id>.js` exporting `{ min, max, init(room, opts), act(room, id, action), view(room, id) }` plus optional `waiting(room)`, `auto(room, id)`, `turnMs(room)`, `between(room)`, `nextRound(room)`, `onLeave(room, player)`, `botAction(room, id)`, `disconnectForfeit`, and `options`.
2. Register it in `server/games/index.js` (`REGISTRY`).
3. Add a view function and entry to `GAME_VIEWS` in `client/app.js`.

## How to Re-Theme Business (Bharat Vyapar)
All board data lives in a single file: `server/games/business-data.js`. Edit city names, colours, prices, rents, currency symbol, railway/utility names, token icons/colors, and `CHANCE_CARDS` / `CHEST_CARDS` decks there — the server sends the board definition directly to clients with zero duplication.
