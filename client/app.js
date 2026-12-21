(() => {
const BRAND = window.BRAND || {
  name: 'Playhub',
  emoji: '🎮',
  tagline: 'Real-time multiplayer games with friends — Casino, Card games & Board games.'
};
const BASE_TITLE = `${BRAND.name} · multiplayer games hub`;
document.title = BASE_TITLE;

const RK = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SU = '♠♥♦♣';
const rk = c => c % 13;
const su = c => (c / 13) | 0;
const adj = (a, b) => {
  const d = Math.abs(rk(a) - rk(b));
  return d === 1 || d === 12;
};
const esc = s => String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
const $ = s => document.querySelector(s);
const app = $('#app');

// Keep existing cr_* localStorage keys so current players stay logged in.
const store = {
  get: k => {
    try { return localStorage.getItem(k) || ''; } catch { return ''; }
  },
  set: (k, v) => {
    try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {}
  }
};

let urlRoom = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
let token = store.get('cr_token');
if (!token) {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  token = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  store.set('cr_token', token);
}

// Client-side chat mute list
let mutedIds = new Set();
try {
  const raw = store.get('ph_muted');
  if (raw) mutedIds = new Set(JSON.parse(raw));
} catch {}
const saveMuted = () => store.set('ph_muted', JSON.stringify([...mutedIds]));

const socket = typeof io === 'function' ? io(window.SERVER_URL, { transports: ['websocket', 'polling'] }) : null;

let registry = [];
let st = null, prevSt = null, skew = 0;
let sel = [], selS = null, eight = null, lead = null, wild = null, usel = [];
let pokerRaise = null;
let bizModal = null; // { kind: 'square', idx } | { kind: 'trade', targetId }
let bizAuctionBid = null;
let tradeDraft = { to: '', giveCash: 0, giveProps: [], giveJail: 0, wantCash: 0, wantProps: [], wantJail: 0, counter: false };
let locked = false, lockT, lastAct = 0, unread = 0, tt, prevTurn = null;
let wasDisconnected = false, backOnlineT = null, titleFlashT = null, titleFlashState = false;
let chatHistory = [];

/* ---------- Background tab title flash ---------- */
function stopTitleFlash() {
  if (titleFlashT) {
    clearInterval(titleFlashT);
    titleFlashT = null;
  }
  document.title = BASE_TITLE;
}
function startTitleFlash() {
  if (titleFlashT || !document.hidden) return;
  titleFlashState = false;
  titleFlashT = setInterval(() => {
    if (!document.hidden) return stopTitleFlash();
    titleFlashState = !titleFlashState;
    document.title = titleFlashState ? `👉 Your turn! · ${BRAND.name}` : BASE_TITLE;
  }, 1000);
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) stopTitleFlash();
});

/* ---------- Sound & Audio FX Engine (Web Audio API) ---------- */
const SFX = {
  enabled: store.get('cr_sfx') !== '0',
  ctx: null,
  getCtx() {
    if (!this.ctx && (window.AudioContext || window.webkitAudioContext)) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  },
  toggle() {
    this.enabled = !this.enabled;
    store.set('cr_sfx', this.enabled ? '1' : '0');
    if (this.enabled) this.chip();
    return this.enabled;
  },
  playCard() {
    if (!this.enabled) return;
    try {
      const ctx = this.getCtx(); if (!ctx) return;
      const now = ctx.currentTime;
      const bufSize = Math.floor(ctx.sampleRate * 0.05);
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.3));
      const src = ctx.createBufferSource(); src.buffer = buf;
      const filter = ctx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.setValueAtTime(1400, now); filter.Q.setValueAtTime(3, now);
      const gain = ctx.createGain(); gain.gain.setValueAtTime(0.4, now); gain.gain.exponentialRampToValueAtTime(0.01, now + 0.05);
      const osc = ctx.createOscillator(); const oscG = ctx.createGain();
      osc.frequency.setValueAtTime(140, now); osc.frequency.exponentialRampToValueAtTime(45, now + 0.06);
      oscG.gain.setValueAtTime(0.35, now); oscG.gain.exponentialRampToValueAtTime(0.01, now + 0.06);
      src.connect(filter); filter.connect(gain); gain.connect(ctx.destination);
      osc.connect(oscG); oscG.connect(ctx.destination);
      src.start(now); osc.start(now); osc.stop(now + 0.07);
    } catch {}
  },
  drawCard() {
    if (!this.enabled) return;
    try {
      const ctx = this.getCtx(); if (!ctx) return;
      const now = ctx.currentTime;
      const bufSize = Math.floor(ctx.sampleRate * 0.08);
      const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufSize);
      const src = ctx.createBufferSource(); src.buffer = buf;
      const filter = ctx.createBiquadFilter(); filter.type = 'bandpass';
      filter.frequency.setValueAtTime(600, now); filter.frequency.exponentialRampToValueAtTime(1800, now + 0.08);
      const gain = ctx.createGain(); gain.gain.setValueAtTime(0.2, now); gain.gain.exponentialRampToValueAtTime(0.01, now + 0.08);
      src.connect(filter); filter.connect(gain); gain.connect(ctx.destination);
      src.start(now);
    } catch {}
  },
  chip() {
    if (!this.enabled) return;
    try {
      const ctx = this.getCtx(); if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator(); const gain = ctx.createGain();
      osc.type = 'sine'; osc.frequency.setValueAtTime(1760, now); osc.frequency.exponentialRampToValueAtTime(880, now + 0.04);
      gain.gain.setValueAtTime(0.25, now); gain.gain.exponentialRampToValueAtTime(0.01, now + 0.04);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(now); osc.stop(now + 0.05);
    } catch {}
  },
  turn() {
    if (!this.enabled) return;
    try {
      const ctx = this.getCtx(); if (!ctx) return;
      const now = ctx.currentTime;
      const playTone = (freq, start, dur) => {
        const osc = ctx.createOscillator(); const gain = ctx.createGain();
        osc.type = 'triangle'; osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.25, start); gain.gain.exponentialRampToValueAtTime(0.01, start + dur);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(start); osc.stop(start + dur);
      };
      playTone(523.25, now, 0.15);
      playTone(659.25, now + 0.12, 0.25);
      if (navigator.vibrate) navigator.vibrate(35);
    } catch {}
  },
  alert() {
    if (!this.enabled) return;
    try {
      const ctx = this.getCtx(); if (!ctx) return;
      const now = ctx.currentTime;
      [440, 554.37, 659.25].forEach((f, i) => {
        const osc = ctx.createOscillator(); const gain = ctx.createGain();
        osc.type = 'sawtooth'; osc.frequency.setValueAtTime(f, now + i * 0.07);
        gain.gain.setValueAtTime(0.18, now + i * 0.07); gain.gain.exponentialRampToValueAtTime(0.01, now + i * 0.07 + 0.25);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(now + i * 0.07); osc.stop(now + i * 0.07 + 0.26);
      });
      if (navigator.vibrate) navigator.vibrate([60, 50, 60]);
    } catch {}
  },
  win() {
    if (!this.enabled) return;
    try {
      const ctx = this.getCtx(); if (!ctx) return;
      const now = ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        const osc = ctx.createOscillator(); const gain = ctx.createGain();
        osc.type = 'triangle'; osc.frequency.setValueAtTime(f, now + i * 0.12);
        gain.gain.setValueAtTime(0.3, now + i * 0.12); gain.gain.exponentialRampToValueAtTime(0.01, now + i * 0.12 + 0.5);
        osc.connect(gain); gain.connect(ctx.destination);
        osc.start(now + i * 0.12); osc.stop(now + i * 0.12 + 0.52);
      });
      if (navigator.vibrate) navigator.vibrate([100, 80, 150]);
    } catch {}
  },
  tick() {
    if (!this.enabled) return;
    try {
      const ctx = this.getCtx(); if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator(); const gain = ctx.createGain();
      osc.type = 'sine'; osc.frequency.setValueAtTime(900, now);
      gain.gain.setValueAtTime(0.1, now); gain.gain.exponentialRampToValueAtTime(0.005, now + 0.03);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(now); osc.stop(now + 0.035);
    } catch {}
  }
};

/* ---------- Confetti Cannon Engine ---------- */
const Confetti = {
  canvas: null, ctx: null, particles: [], animId: null,
  init() {
    this.canvas = document.getElementById('confetti-canvas');
    if (!this.canvas) return;
    try { this.ctx = this.canvas.getContext('2d'); } catch { this.ctx = null; }
    if (!this.ctx) return;
    const resize = () => {
      this.canvas.width = window.innerWidth;
      this.canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', resize);
    resize();
  },
  start() {
    if (!this.canvas) this.init();
    if (!this.ctx) return;
    const colors = ['#f59e0b', '#10b981', '#3b82f6', '#ef4444', '#ec4899', '#fef08a'];
    this.particles = Array.from({ length: 90 }, () => ({
      x: window.innerWidth * (0.3 + Math.random() * 0.4),
      y: window.innerHeight * 0.5 + (Math.random() * 40 - 20),
      vx: (Math.random() - 0.5) * 16,
      vy: -Math.random() * 15 - 5,
      size: Math.random() * 8 + 5,
      color: colors[Math.floor(Math.random() * colors.length)],
      rot: Math.random() * 360,
      vrot: (Math.random() - 0.5) * 12,
      opacity: 1
    }));
    if (this.animId) cancelAnimationFrame(this.animId);
    this.loop();
  },
  loop() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    let alive = 0;
    this.particles.forEach(p => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.35;
      p.vx *= 0.98;
      p.rot += p.vrot;
      p.opacity -= 0.006;
      if (p.opacity > 0 && p.y < window.innerHeight + 20) {
        alive++;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rot * Math.PI) / 180);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = Math.max(0, p.opacity);
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
        ctx.restore();
      }
    });
    if (alive > 0) this.animId = requestAnimationFrame(() => this.loop());
    else ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  }
};

/* ---------- Card & Action Motion Dynamics ---------- */
function shakeTable() {
  const el = $('#layout');
  if (!el) return;
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
  setTimeout(() => el.classList.remove('shake'), 450);
}
function tableImpact() {
  const t = $('.table,.poker-table');
  if (t) {
    t.classList.remove('impact');
    void t.offsetWidth;
    t.classList.add('impact');
    setTimeout(() => t.classList.remove('impact'), 300);
  }
}
function showBanner(text) {
  const layer = $('#fx-layer');
  if (!layer) return;
  const b = document.createElement('div');
  b.className = 'floating-action-banner';
  b.textContent = text;
  layer.appendChild(b);
  setTimeout(() => b.remove(), 1900);
}
function floatReaction(emoji, sourceEl) {
  const layer = $('#fx-layer');
  if (!layer) return;
  const el = document.createElement('div');
  el.className = 'float-emoji';
  el.textContent = emoji;
  const rect = sourceEl ? sourceEl.getBoundingClientRect() : { left: window.innerWidth / 2, top: window.innerHeight / 2 };
  el.style.left = (rect.left + (Math.random() * 30 - 15)) + 'px';
  el.style.top = (rect.top - 10) + 'px';
  layer.appendChild(el);
  setTimeout(() => el.remove(), 2300);
}
function flyCard(cardHtml, fromEl, toEl) {
  const layer = $('#fx-layer');
  if (!layer || !fromEl || !toEl) {
    SFX.playCard();
    tableImpact();
    return;
  }
  const f = fromEl.getBoundingClientRect();
  const t = toEl.getBoundingClientRect();
  const clone = document.createElement('div');
  clone.className = 'fly-card';
  clone.innerHTML = cardHtml;
  clone.style.left = f.left + 'px';
  clone.style.top = f.top + 'px';
  clone.style.transform = 'scale(1) rotate(0deg)';
  layer.appendChild(clone);
  requestAnimationFrame(() => {
    const dx = t.left - f.left;
    const dy = t.top - f.top;
    const rot = Math.random() * 20 - 10;
    clone.style.transform = `translate(${dx}px, ${dy}px) rotate(${rot}deg) scale(1.02)`;
    setTimeout(() => {
      clone.remove();
      SFX.playCard();
      tableImpact();
    }, 280);
  });
}

const name = () => store.get('cr_name');
const nm = id => (st && st.players && (st.players.find(p => p.id === id) || {}).name) || '?';
const mobile = () => matchMedia('(max-width:899px)').matches;

function toast(m) {
  const t = $('#toast');
  if (!t) return;
  t.textContent = m;
  t.classList.add('show');
  clearTimeout(tt);
  tt = setTimeout(() => t.classList.remove('show'), 2800);
}
function copy(text, msg) {
  const done = () => toast(msg || 'Copied');
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, () => toast('Copy failed'));
  else {
    const a = document.createElement('textarea'); a.value = text; document.body.appendChild(a);
    a.select(); try { document.execCommand('copy'); done(); } catch { toast('Copy failed'); } a.remove();
  }
}
const inviteUrl = () => location.origin + location.pathname + '?room=' + st.code;
async function invite() {
  const url = inviteUrl();
  if (navigator.share && matchMedia('(pointer:coarse)').matches) {
    try { await navigator.share({ title: BRAND.name, text: `Join my ${BRAND.name} room!`, url }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  copy(url, 'Invite link copied');
}
function setUrl(code) { try { history.replaceState(null, '', code ? '?room=' + code : location.pathname); } catch {} }

/* ---------- Socket Handlers ---------- */
if (socket) {
  socket.on('registry', list => {
    if (Array.isArray(list)) {
      registry = list;
      if (st && st.phase === 'lobby') render();
    }
  });
  socket.on('connect', () => {
    const c = $('#conn');
    if (wasDisconnected) {
      wasDisconnected = false;
      c.textContent = '✓ Back online!';
      c.classList.remove('show');
      c.classList.add('ok', 'show');
      clearTimeout(backOnlineT);
      backOnlineT = setTimeout(() => c.classList.remove('show', 'ok'), 2600);
    } else {
      c.classList.remove('show', 'ok');
    }
    const saved = store.get('cr_code'), code = urlRoom || saved;
    if (code && (name() || code === saved)) rejoin(code);
  });
  const down = () => {
    wasDisconnected = true;
    clearTimeout(backOnlineT);
    const c = $('#conn');
    c.textContent = 'Reconnecting…';
    c.classList.remove('ok');
    c.classList.add('show');
  };
  socket.on('disconnect', down);
  socket.on('connect_error', down);

  socket.on('state', s => {
    prevSt = st;
    st = s;
    if (Array.isArray(s.registry)) registry = s.registry;
    skew = s.now - Date.now();
    locked = false;

    if (st.phase === 'play' && !st.spectator) {
      const curTurn = waitId();
      if (curTurn === st.you && prevTurn !== st.you) {
        SFX.turn();
        if (document.hidden) startTitleFlash();
      } else if (curTurn !== st.you) {
        stopTitleFlash();
      }
      prevTurn = curTurn;

      if (st.msg && (!prevSt || prevSt.msg !== st.msg)) {
        if (st.msg.includes('WAR!')) { SFX.alert(); shakeTable(); showBanner('⚔️ WAR DECLARED!'); }
        else if (st.msg.includes('BLACKJACK')) { SFX.alert(); shakeTable(); showBanner('🔥 NATURAL BLACKJACK!'); }
        else if (st.msg.includes('busted')) { SFX.alert(); showBanner('💥 BUSTED!'); }
        else if (st.msg.includes('honest')) { SFX.alert(); showBanner('🎯 HONEST! BLUFF CALLED!'); }
        else if (st.msg.includes('a bluff')) { SFX.alert(); showBanner('💥 BLUFF CAUGHT!'); }
        else if (st.msg.includes('shouts UNO')) { SFX.alert(); showBanner('📢 UNO!'); }
        else if (st.msg.includes('HOTEL')) { SFX.win(); showBanner('🏨 HOTEL BUILT!'); }
        else if (st.msg.includes('Jail')) { SFX.alert(); }
      }
    }
    if (st.phase === 'over' && (!prevSt || prevSt.phase !== 'over')) {
      stopTitleFlash();
      SFX.win();
      Confetti.start();
    }
    if (st.phase !== 'play') bizModal = null;
    if (st.game === 'business' && st.g && st.g.stage !== 'auction') bizAuctionBid = null;
    if (st.game === 'poker' && st.g && prevSt && prevSt.g && prevSt.g.turn !== st.g.turn) pokerRaise = null;
    render();
  });

  socket.on('reaction', r => {
    SFX.chip();
    const chipEl = document.querySelector(`.chip[data-pid="${r.id}"]`) || $('.table,.poker-table,.biz-board');
    floatReaction(r.emoji, chipEl);
  });
  socket.on('toast', toast);
  socket.on('kicked', m => { reset(); toast(m); });
  socket.on('chatlog', l => {
    chatHistory = Array.isArray(l) ? l.slice(-80) : [];
    rebuildChat();
  });
  socket.on('chat', m => {
    chatHistory.push(m);
    if (chatHistory.length > 80) chatHistory.shift();
    addChat(m);
  });
}

function rejoin(code) {
  if (!socket) return;
  socket.emit('join', { code, name: name(), token }, r => {
    if (r && r.ok) {
      store.set('cr_code', code);
      setUrl(code);
      if (r.spectator) toast('Joined as a spectator');
    } else if (r && r.error) {
      store.set('cr_code', '');
      if (st) reset();
      setUrl('');
      toast(r.error);
    }
  });
}

function reset() {
  urlRoom = ''; st = null; prevSt = null; sel = []; selS = null; eight = null; usel = []; wild = null; lead = null;
  pokerRaise = null; bizModal = null; bizAuctionBid = null;
  store.set('cr_code', ''); setUrl(''); document.body.classList.remove('side-open');
  stopTitleFlash();
  render();
}

function send(a, fast) {
  if (!socket) return;
  const now = Date.now();
  if (locked && !fast) return;
  if (now - lastAct < (fast ? 60 : 150)) return;
  lastAct = now;
  if (!fast) {
    locked = true;
    clearTimeout(lockT);
    lockT = setTimeout(() => { locked = false; }, 800);
  }
  socket.emit('act', a);
}

/* ---------- Chat ---------- */
function rebuildChat() {
  const log = $('#clog');
  if (!log) return;
  log.innerHTML = '';
  chatHistory.forEach(m => addChat(m, true));
}
function addChat(m, quiet) {
  const log = $('#clog');
  if (!log) return;
  const isMe = st && m.i === st.you;
  const isMuted = !isMe && mutedIds.has(m.i);
  const d = document.createElement('div');
  d.className = 'cm' + (isMe ? ' me' : '') + (isMuted ? ' muted' : '');
  const head = document.createElement('div');
  head.className = 'cm-head';
  const b = document.createElement('b');
  b.textContent = m.n;
  head.appendChild(b);
  if (!isMe && m.i) {
    const acts = document.createElement('span');
    acts.className = 'cm-actions';
    const muteBtn = document.createElement('button');
    muteBtn.type = 'button';
    muteBtn.className = 'cm-ico';
    muteBtn.dataset.a = 'mute';
    muteBtn.dataset.id = m.i;
    muteBtn.title = isMuted ? 'Unmute player' : 'Mute player';
    muteBtn.textContent = isMuted ? '🔊' : '🔇';
    const repBtn = document.createElement('button');
    repBtn.type = 'button';
    repBtn.className = 'cm-ico';
    repBtn.dataset.a = 'report';
    repBtn.dataset.id = m.i;
    repBtn.dataset.txt = m.x;
    repBtn.title = 'Report message';
    repBtn.textContent = '⚑';
    acts.append(muteBtn, repBtn);
    head.appendChild(acts);
  }
  const body = document.createElement('span');
  body.textContent = isMuted ? '(muted)' : m.x;
  d.append(head, body);
  const near = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
  log.appendChild(d);
  while (log.children.length > 80) log.firstChild.remove();
  if (near || isMe) log.scrollTop = log.scrollHeight;
  if (!quiet && !isMuted && mobile() && !document.body.classList.contains('side-open') && !isMe) {
    unread++;
    const bd = $('#badge');
    if (bd) { bd.textContent = unread; bd.hidden = false; }
  }
}
$('#cform').addEventListener('submit', e => {
  e.preventDefault();
  const i = $('#cin'), t = i.value.trim();
  if (!t || !socket) return;
  socket.emit('chat', { text: t });
  i.value = '';
});
$('#fab').addEventListener('click', () => {
  document.body.classList.add('side-open');
  unread = 0;
  $('#badge').hidden = true;
  const l = $('#clog');
  l.scrollTop = l.scrollHeight;
});
$('#sclose').addEventListener('click', () => document.body.classList.remove('side-open'));

/* ---------- Card Renderers ---------- */
const card = (c, o = {}) => {
  const red = su(c) === 1 || su(c) === 2 ? ' red' : '';
  const t = RK[rk(c)] + SU[su(c)];
  const tag = o.btn ? 'button' : 'div';
  const fanStyle = o.fan ? `style="transform: rotate(${o.fan.rot}deg) translateY(${o.fan.y}px);"` : '';
  return `<${tag} class="card${red} ${o.cls || ''}" ${fanStyle} ${o.attrs || ''} aria-label="${t}"><i class="tl">${RK[rk(c)]}\n${SU[su(c)]}</i><b class="mid">${SU[su(c)]}</b><i class="br">${RK[rk(c)]}\n${SU[su(c)]}</i></${tag}>`;
};
const back = (cls = '', style = '') => `<div class="card back ${cls}" style="${style}"></div>`;

const UNO = [];
for (let c = 0; c < 4; c++) { UNO.push({ c, v: 0 }); for (let v = 1; v <= 12; v++) UNO.push({ c, v }, { c, v }); }
for (let i = 0; i < 4; i++) UNO.push({ c: 4, v: 13 }, { c: 4, v: 14 });
const UL = v => (v <= 9 ? String(v) : ['⊘', '⇄', '+2', '★', '+4'][v - 10]);
const UC = ['Red', 'Yellow', 'Green', 'Blue'];
const ucard = (c, o = {}) => {
  const l = UL(UNO[c].v), tag = o.btn ? 'button' : 'div';
  const fanStyle = o.fan ? `style="transform: rotate(${o.fan.rot}deg) translateY(${o.fan.y}px);"` : '';
  return `<${tag} class="card uno u${UNO[c].c} ${o.cls || ''}" ${fanStyle} ${o.attrs || ''}><i class="tl">${l}</i><b class="mid"><span>${l}</span></b><i class="br">${l}</i></${tag}>`;
};
const uPlayable = (g, c) => {
  const u = UNO[c];
  return u.c === 4 || u.c === g.color || u.v === UNO[g.top].v;
};
function cardFan(index, total) {
  if (total <= 1) return { rot: 0, y: 0 };
  const spread = Math.min(2.8, 32 / total);
  const rot = (index - (total - 1) / 2) * spread;
  const y = Math.abs(index - (total - 1) / 2) * 2;
  return { rot: rot.toFixed(1), y: y.toFixed(1) };
}

/* ---------- Shared View Bits ---------- */
function waitId() {
  if (!st) return null;
  const g = st.g;
  if (!g || st.phase !== 'play') return null;
  if (st.game === 'uno') return g.between || g.win ? null : g.pickColor || (g.challenge && g.challenge.by) || g.turn;
  if (st.game === 'speed') return null;
  if (st.game === 'war') return g.ready && !g.ready[st.you] ? st.you : null;
  if (st.game === 'poker') return g.between || g.win ? null : g.turn;
  if (st.game === 'business') {
    if (g.win) return null;
    if (g.trade) return g.trade.to;
    if (g.stage === 'auction' && g.auction) return g.auction.turn;
    if (g.stage === 'debt' && g.debt) return g.debt.pid;
    return g.turn;
  }
  return g.turn;
}

const fmt = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
const tbar = () =>
  st.phase !== 'play'
    ? ''
    : st.game === 'speed'
      ? '<div class="tbar"><span id="ttxt">⏱ 0:00</span></div>'
      : st.deadline
        ? '<div class="tbar"><i id="tfill"></i><span id="ttxt"></span></div>'
        : '';

setInterval(() => {
  if (!st || st.phase !== 'play') return;
  const t = $('#ttxt');
  if (!t) return;
  if (st.game === 'speed') {
    t.textContent = '⏱ ' + fmt(Math.max(0, Math.floor((Date.now() + skew - st.startedAt) / 1000)));
    return;
  }
  const f = $('#tfill');
  if (!f || !st.deadline) return;
  const rem = Math.max(0, st.deadline - (Date.now() + skew));
  const who = waitId();
  f.style.width = (st.dtotal ? (rem / st.dtotal) * 100 : 0) + '%';
  f.parentNode.classList.toggle('low', rem < 8000 && st.dkind === 'turn');
  if (rem < 7000 && rem > 1000 && Math.floor(rem / 1000) !== Math.floor((rem + 250) / 1000)) SFX.tick();
  t.textContent =
    (st.dkind === 'between'
      ? 'Next round in '
      : st.dkind === 'bot'
        ? '🤖 ' + nm(who) + ' thinking… '
        : who === st.you
          ? '👉 Your turn · '
          : who
            ? nm(who) + "'s turn · "
            : '') +
    Math.ceil(rem / 1000) +
    's';
}, 250);

const chips = (turn, info) =>
  `<div class="chips">${st.players
    .filter(p => !p.spectator)
    .map(
      p => `<div class="chip ${p.id === turn ? 'turn' : ''} ${p.connected ? '' : 'off'}" data-pid="${p.id}">
        <span class="dot"></span>${esc(p.name)}${p.isBot ? ' 🤖' : ''}${p.id === st.you ? ' (you)' : ''}${p.away ? ' · away' : ''}
        ${info ? `<b>${info(p.id)}</b>` : ''}
      </div>`
    )
    .join('')}</div>`;

const reactionDock = () => `
  <div class="reaction-bar" aria-label="Quick reactions">
    ${['👏', '🔥', '😮', '😂', '🃏', '💀', '💥', '⚔️'].map(e => `<button class="reaction-btn" data-a="react" data-emoji="${e}" title="React with ${e}">${e}</button>`).join('')}
  </div>`;

const board = () => {
  const g = st.g, sc = g.scores;
  return `<div class="score">${st.players
    .filter(p => !p.spectator && sc[p.id] !== undefined)
    .sort((a, b) => sc[b.id] - sc[a.id])
    .map(p => `<div><span>${esc(p.name)}</span><span class="bar"><i style="width:${Math.min(100, (sc[p.id] / (g.target || 500)) * 100)}%"></i></span><b>${sc[p.id]}</b></div>`)
    .join('')}</div>`;
};

const bizLeaderboard = () => {
  const g = st.g;
  if (!g || !Array.isArray(g.players)) return '';
  const sorted = g.players.slice().sort((a, b) => b.netWorth - a.netWorth);
  return `<div class="score">${sorted
    .map((p, i) => `<div><span>${i === 0 ? '👑 ' : ''}${esc(nm(p.id))}</span><span class="bar"><i style="width:${Math.min(100, sorted[0].netWorth ? (p.netWorth / sorted[0].netWorth) * 100 : 0)}%"></i></span><b>${g.currency}${p.netWorth}</b></div>`)
    .join('')}</div>`;
};

const over = () => {
  if (st.phase !== 'over') return '';
  const w = st.g.win, host = st.hostId === st.you;
  return `<div class="winner">
    <div class="trophy">🏆</div>
    <h2>${w === 'tie' ? "It's a draw!" : !w ? 'Game over!' : w === st.you ? '🎉 You Win!' : esc(nm(w)) + ' Wins!'}</h2>
    ${st.game === 'uno' ? board() : ''}
    ${st.game === 'business' ? bizLeaderboard() : ''}
    ${host
      ? `<div class="row c" style="margin-top:10px"><button class="btn" data-a="playagain">🔁 Play again</button><button class="btn ghost" data-a="lobby">Back to Lobby</button></div>`
      : '<p class="mut">Waiting for the host…</p>'}
  </div>`;
};

const picker = (act, ex = '') => `<div class="picker">${UC.map((n, i) => `<button class="btn u${i} swatch" data-a="${act}" data-k="${i}" style="${ex}">${n}</button>`).join('')}</div>`;

/* ---------- Home View ---------- */
function home() {
  document.body.classList.remove('inroom');
  $('#hdr').innerHTML = `
    <span class="brand">${esc(BRAND.emoji)} ${esc(BRAND.name)}</span>
    <div class="hdr-r">
      <button class="sfx-btn" data-a="toggle-sfx" title="Toggle sound">${SFX.enabled ? '🔊' : '🔇'}</button>
    </div>`;
  app.innerHTML = `
    <section class="hero">
      <h1>${esc(BRAND.name)}</h1>
      <p class="mut">${esc(BRAND.tagline)}</p>
    </section>
    ${urlRoom ? `<div class="panel invite"><h2>You're invited to room <span class="mono">${esc(urlRoom)}</span></h2><p class="mut" style="margin:0">Enter your name to join the game.</p></div>` : ''}
    <div class="panel">
      <label for="name">Your name</label>
      <input id="name" maxlength="16" placeholder="e.g. Alex" value="${esc(name())}" autocomplete="nickname">
      <div class="row" style="margin-top:12px">
        ${urlRoom ? `<button class="btn" data-a="join" data-code="${esc(urlRoom)}">Join Room ${esc(urlRoom)}</button>` : '<button class="btn" data-a="create">Create Room</button>'}
      </div>
    </div>
    <div class="panel">
      <label for="code">${urlRoom ? 'Or enter' : 'Have a'} room code${urlRoom ? '' : '?'}</label>
      <div class="row">
        <input id="code" maxlength="4" placeholder="ABCD" autocomplete="off">
        <button class="btn ghost" data-a="join">Join</button>
      </div>
      ${urlRoom ? '<div class="row" style="margin-top:10px"><button class="btn ghost" data-a="create">Create a new room instead</button></div>' : ''}
    </div>`;
}

/* ---------- Lobby View (registry-driven, grouped by category) ---------- */
const CAT_ORDER = ['Casino', 'Card games', 'Board games'];
const CAT_EMOJI = { Casino: '🎰', 'Card games': '🃏', 'Board games': '🎲' };

function lobby() {
  const host = st.hostId === st.you;
  const activeCount = st.players.filter(p => !p.spectator).length;
  const fit = (a, b) => activeCount >= a && activeCount <= b;
  const gameOpts = (st.settings && st.settings.gameOpts) || {};
  const list = registry.length ? registry : [];
  const cats = [...new Set([...CAT_ORDER, ...list.map(g => g.category)])].filter(c => list.some(g => g.category === c));

  let h = `<div class="panel">
    <h2>Invite Friends</h2>
    <div class="row">
      <input readonly value="${esc(inviteUrl())}" onclick="this.select()" aria-label="Invite link">
      <button class="btn" data-a="invite">${navigator.share && matchMedia('(pointer:coarse)').matches ? 'Share' : 'Copy link'}</button>
    </div>
    <div class="row" style="margin-top:10px; justify-content:space-between">
      <span class="help" style="text-align:left; margin:0">${activeCount} player${activeCount !== 1 ? 's' : ''} in room · up to 6 · timer ${st.settings.turnSecs}s${st.settings.locked ? ' · 🔒 locked' : ''}</span>
      ${host && activeCount < 6 ? '<button class="btn sm ghost" data-a="addbot">🤖 Add Bot</button>' : ''}
    </div>
  </div>`;

  if (st.msg) h += `<p class="msg">${esc(st.msg)}</p>`;

  for (const cat of cats) {
    const items = list.filter(g => g.category === cat);
    h += `<div class="cat-head">${CAT_EMOJI[cat] || '🎮'} ${esc(cat)}</div><div class="games">`;
    for (const g of items) {
      const ok = fit(g.min, g.max);
      const pLabel = g.min === g.max ? `${g.min} players` : `${g.min}–${g.max} players`;
      const savedOpts = gameOpts[g.id] || {};
      const optsHtml =
        host && Array.isArray(g.options) && g.options.length
          ? `<div class="game-opts">${g.options
              .map(o => {
                const cur = savedOpts[o.id] !== undefined ? savedOpts[o.id] : o.default;
                return `<label><span>${esc(o.label)}</span><select data-opt-game="${esc(g.id)}" data-opt-id="${esc(o.id)}">${o.choices
                  .map(ch => {
                    const val = typeof ch === 'object' ? ch.value : ch;
                    const lbl = typeof ch === 'object' ? ch.label : ch;
                    return `<option value="${esc(val)}" ${String(cur) === String(val) ? 'selected' : ''}>${esc(lbl)}</option>`;
                  })
                  .join('')}</select></label>`;
              })
              .join('')}</div>`
          : '';
      h += `<div class="game">
        <h3><span>${esc(g.emoji)} ${esc(g.name)}</span>${g.min === 2 && g.max === 2 ? '<span class="badge-2p">2P</span>' : ''}</h3>
        <p>${esc(g.description)}</p>
        <div class="row" style="gap:6px"><span class="tag">${esc(pLabel)}</span>${g.supportsBots ? '<span class="tag bot">Bots</span>' : ''}</div>
        ${optsHtml}
        <button class="btn" data-a="start" data-g="${esc(g.id)}" ${host && ok ? '' : 'disabled'}>
          ${host ? (ok ? 'Start Game' : 'Need ' + pLabel) : 'Host starts'}
        </button>
      </div>`;
    }
    h += '</div>';
  }
  return h;
}

/* ---------- Existing Game Views ---------- */
function bluff() {
  const g = st.g, me = st.you, myT = st.phase === 'play' && !st.spectator && g.turn === me, L = g.last, lastEmpty = L && g.counts[L.uid] === 0;
  sel = sel.filter(c => g.hand.includes(c)); if (!myT) lead = null;
  let h = tbar() + chips(st.phase === 'play' ? g.turn : null, id => (g.counts[id] || 0) + ' cards');
  h += `<div class="table"><div class="pile">${g.pileN ? back('pop') : '<div class="card empty"></div>'}<span>Pile: ${g.pileN} cards</span></div>
    <div class="status" style="color:#fff">${L ? `${esc(nm(L.uid))} claims: <b>${L.n} × ${RK[L.rank]}</b>` : 'Leading a new round'}</div></div>`;
  if (g.reveal) h += `<div class="reveal">${esc(nm(g.reveal.uid))} had: ${g.reveal.cards.map(c => card(c, { cls: 'mini pop' + (rk(c) === g.reveal.rank ? ' glow' : ' dim') })).join('')}</div>`;
  if (st.phase === 'play') h += `<div class="status ${myT ? 'highlight' : ''}">${myT ? '👉 Your Turn' : esc(nm(g.turn)) + "'s turn"}${L ? ` · claim <b>${RK[g.rank]}</b>` : ' · choose rank to lead'}</div>`;
  if (myT && !L) h += `<p class="help">You lead: pick the rank you will claim</p><div class="row c" style="gap:6px">${RK.map((r, i) => `<button class="btn sm ${lead === i ? '' : 'ghost'}" data-a="brank" data-r="${i}">${r}</button>`).join('')}</div>`;
  const tot = g.hand.length;
  h += `<div class="hand${tot > 12 ? ' dense' : ''}">${g.hand.map((c, idx) => card(c, { btn: 1, fan: cardFan(idx, tot), cls: sel.includes(c) ? 'sel' : '', attrs: `data-a="bsel" data-c="${c}" id="c-${c}"` })).join('')}</div>`;
  if (myT) {
    h += `<div class="row c">${lastEmpty
      ? `<button class="btn warn" data-a="accept">Accept: ${esc(nm(L.uid))} went out</button><button class="btn danger" data-a="call">Call Bluff!</button>`
      : `<button class="btn" data-a="bplay" ${sel.length && (L || lead !== null) ? '' : 'disabled'}>Play ${sel.length || ''} as ${RK[L ? g.rank : lead === null ? 0 : lead]}</button>${L ? '<button class="btn ghost" data-a="pass">Pass</button><button class="btn danger" data-a="call">Call Bluff!</button>' : ''}`}</div>`;
  }
  return h + `<p class="help">Select 1–4 cards and claim they match the rank. Call bluffs if you think they're lying!</p>${reactionDock()}`;
}

function speed() {
  const g = st.g, me = st.you, seated = st.players.filter(p => !p.spectator && g.counts[p.id]);
  const info = (p, c) => `<div class="chips"><div class="chip ${p.connected ? '' : 'off'}" data-pid="${p.id}"><span class="dot"></span>${esc(p.name)}${p.id === me ? ' (you)' : ''} <b>hand: ${c.hand}</b><b>draw: ${c.draw}</b><b>spare: ${c.res}</b></div></div>`;
  if (selS !== null && !g.hand.includes(selS)) selS = null;
  const piles = g.tops.map((c, i) => (c === null ? '<div class="card big empty"></div>' : card(c, { btn: !st.spectator, cls: 'big' + (selS !== null && adj(selS, c) ? ' glow' : ''), attrs: `data-a="spile" data-p="${i}" id="spile-${i}"` }))).join('');
  const tot = g.hand.length;
  const opp = seated.find(p => p.id !== me) || seated[0];
  const self = seated.find(p => p.id === me);
  return `${tbar()}${opp ? info(opp, g.counts[opp.id]) : ''}<div class="table">${piles}</div>${self ? info(self, g.counts[self.id]) : ''}
    <div class="hand">${g.hand.map((c, idx) => card(c, { btn: 1, fan: cardFan(idx, tot), cls: c === selS ? 'sel' : '', attrs: `data-a="scard" data-c="${c}" id="c-${c}"` })).join('')}</div>
    <p class="help">Tap a card to play it on a pile one rank higher or lower (A–K wraps). Be fast!</p>${reactionDock()}`;
}

function crazy8() {
  const g = st.g, me = st.you, myT = st.phase === 'play' && !st.spectator && g.turn === me, t = g.top;
  const ok = c => rk(c) === 7 || su(c) === g.suit || rk(c) === rk(t), stuck = !g.hand.some(ok);
  let h = tbar() + chips(st.phase === 'play' ? g.turn : null, id => (g.counts[id] || 0) + ' cards');
  h += `<div class="table"><div class="pile" id="c8-draw">${g.drawN ? back() : '<div class="card empty"></div>'}<span>Draw (${g.drawN})</span></div>
    <div class="pile" id="c8-disc">${card(t, { cls: 'big pop' })}<span>Suit: <b style="color:${g.suit === 1 || g.suit === 2 ? '#ff8a8a' : '#fff'}">${SU[g.suit]}</b></span></div></div>`;
  if (st.phase === 'play') h += `<div class="status ${myT ? 'highlight' : ''}">${myT ? '👉 Your Turn' : esc(nm(g.turn)) + "'s turn"}</div>`;
  if (eight !== null && myT) h += `<div class="status">Choose Suit for your 8:</div><div class="picker">${[0, 1, 2, 3].map(s => `<button class="btn suit ${s === 1 || s === 2 ? 'red' : ''}" data-a="suit" data-s="${s}">${SU[s]}</button>`).join('')}</div>`;
  const tot = g.hand.length;
  h += `<div class="hand${tot > 12 ? ' dense' : ''}">${g.hand.map((c, idx) => { const legal = myT && ok(c); return card(c, { btn: 1, fan: cardFan(idx, tot), cls: (myT && !ok(c) ? 'dim ' : '') + (c === eight ? 'sel' : ''), attrs: `data-a="c8" data-c="${c}" id="c-${c}" ${legal ? '' : 'data-no="1"'}` }); }).join('')}</div>`;
  if (myT && stuck) h += `<div class="row c"><button class="btn warn" data-a="draw">${g.drawN ? 'Draw a Card' : 'Pass'}</button></div>`;
  return h + `<p class="help">Match the suit or rank. Eights are wild. Draw if you have no playable card.</p>${reactionDock()}`;
}

function unoView() {
  const g = st.g, me = st.you, play = st.phase === 'play' && !g.between;
  const myT = play && !st.spectator && !g.pickColor && !g.challenge && g.turn === me;
  usel = usel.filter(c => g.hand.includes(c)); if (!myT) usel = [];
  if (wild !== null && (!myT || !g.hand.includes(wild))) wild = null;
  const first = usel.length ? UNO[usel[0]] : null;
  const can = c => { if (!myT) return false; if (first) return c === usel[0] || (UNO[c].v === first.v && UNO[c].c !== 4); return g.drawn !== null ? c === g.drawn : uPlayable(g, c); };
  let h = tbar() + chips(play ? waitId() : null, id => (g.counts[id] || 0) + ' cards · ' + (g.scores[id] || 0) + 'pts');
  h += `<div class="table"><div class="pile" id="uno-draw">${g.drawN ? '<div class="card uno u4"><b class="mid"><span>UNO</span></b></div>' : '<div class="card empty"></div>'}<span>Draw (${g.drawN})</span></div>
    <div class="pile" id="uno-disc">${ucard(g.top, { cls: 'big pop' })}<span>Colour <b class="swatch u${g.color}">${UC[g.color]}</b> · ${g.dir === 1 ? '↻ Clockwise' : '↺ Counter'}</span></div></div>`;
  if (g.between) h += `<div class="winner"><h2>${g.roundWin === me ? '🎉 You Win' : esc(nm(g.roundWin)) + ' Wins'} Round ${g.round}!</h2><p class="mut">+${g.roundPts} points · First to ${g.target} wins match</p>${board()}</div>`;
  else if (play) {
    let s;
    if (g.pickColor) s = g.pickColor === me ? '🎨 You are dealer: choose the starting colour' : esc(nm(g.pickColor)) + ' is choosing starting colour';
    else if (g.challenge) s = g.challenge.by === me ? `Wild +4 from ${esc(nm(g.challenge.player))}: challenge it or draw 4?` : `${esc(nm(g.challenge.by))} may challenge Wild +4`;
    else s = myT ? (g.drawn !== null ? '👉 Play drawn card or pass' : '👉 Your Turn') : esc(nm(g.turn)) + "'s turn";
    h += `<div class="status ${myT ? 'highlight' : ''}">${s}</div>`;
    if (g.pickColor === me) h += picker('dealer');
    if (g.challenge && g.challenge.by === me) h += '<div class="row c"><button class="btn danger" data-a="challenge">Challenge</button><button class="btn warn" data-a="accept">Draw 4</button></div>';
    if (wild !== null) h += `<div class="status">Choose Colour:</div>${picker('ucolor')}`;
  }
  const tot = g.hand.length;
  h += `<div class="hand${tot > 10 ? ' dense' : ''}">${g.hand.map((c, idx) => { const ok = can(c); return ucard(c, { btn: 1, fan: cardFan(idx, tot), cls: (myT && !ok ? 'dim ' : '') + (usel.includes(c) || c === wild ? 'sel' : ''), attrs: `data-a="uplay" data-c="${c}" id="c-${c}" ${ok ? '' : 'data-no="1"'}` }); }).join('')}</div>`;
  const risk = g.unoRisk;
  h += `<div class="row c">
    ${myT && usel.length ? `<button class="btn" data-a="uplaysel">Play ${usel.length} Card${usel.length > 1 ? 's' : ''}</button><button class="btn ghost" data-a="uclear">Clear</button>`
      : myT ? (g.drawn === null ? '<button class="btn warn" data-a="udraw">Draw a Card</button>' : '<button class="btn ghost" data-a="upass">Keep &amp; Pass</button>') : ''}
    ${play && !st.spectator && g.hand.length <= 2 && g.hand.length > 0 ? `<button class="btn ${risk === me ? 'danger pulse' : 'ghost'}" data-a="uuno">📢 Say UNO!</button>` : ''}
    ${play && !st.spectator && risk && risk !== me ? `<button class="btn danger pulse" data-a="ucatch">🚨 Catch ${esc(nm(risk))}!</button>` : ''}
  </div>`;
  return h + `<p class="help">Match colour or symbol. Say UNO before your next turn or get caught (+2)!</p>${reactionDock()}`;
}

function warView() {
  const g = st.g, me = st.you, seated = st.players.filter(p => !p.spectator && g.counts[p.id]);
  const p1 = seated.find(p => p.id !== me) || seated[0];
  const p2 = seated.find(p => p.id === me) || seated[1];
  const iReady = p2 && g.ready && g.ready[p2.id];
  const oppReady = p1 && g.ready && g.ready[p1.id];
  let h = tbar() + chips(null, id => g.counts[id] ? `Deck: ${g.counts[id].draw} · Won: ${g.counts[id].won}` : '');
  h += `<div class="table"><div class="duel-arena">
    <div class="duel-side"><span class="duel-label">${p1 ? esc(p1.name) : ''} ${oppReady ? '✓' : '…'}</span>${p1 && g.played[p1.id] !== undefined ? card(g.played[p1.id], { cls: 'pop' }) : oppReady ? back('pop') : '<div class="card empty"></div>'}</div>
    <div class="duel-vs">VS</div>
    <div class="duel-side"><span class="duel-label">${p2 && p2.id === me ? 'You' : p2 ? esc(p2.name) : ''} ${iReady ? '✓' : '…'}</span>${p2 && g.played[p2.id] !== undefined ? card(g.played[p2.id], { cls: 'pop' }) : iReady ? back('pop') : '<div class="card empty"></div>'}</div>
  </div>${g.isWar ? '<div class="war-banner">⚔️ WAR DECLARED! ⚔️</div>' : ''}<div class="pile"><span>Bounty: <b>${g.bountyN} cards</b> · Round ${g.round}</span></div></div>`;
  if (st.phase === 'play' && !st.spectator) {
    if (iReady && !oppReady) h += `<div class="status">Waiting for ${p1 ? esc(p1.name) : 'opponent'}…</div>`;
    else if (!iReady) h += `<div class="status highlight">👉 Ready for battle!</div><div class="row c"><button class="btn warn" data-a="wflip">⚔️ BATTLE! (Flip Card)</button></div>`;
  }
  return h + `<p class="help">High card wins! Aces are high. Ties trigger WAR with 3 face-down spoils cards!</p>${reactionDock()}`;
}

function bjView() {
  const g = st.g, me = st.you, seated = st.players.filter(p => !p.spectator && g.scores[p.id] !== undefined);
  const myT = st.phase === 'play' && !st.spectator && !g.between && g.turn === me;
  const opp = seated.find(p => p.id !== me) || seated[0];
  let h = tbar() + chips(st.phase === 'play' && !g.between ? g.turn : null, id => `${g.scores[id] || 0}/${g.target}`);
  if (g.spectator) {
    h += `<div class="table"><div class="status" style="color:#fff">Round ${g.round} · ${g.roundMsg ? esc(g.roundMsg) : 'Duel in progress'}</div></div>`;
  } else {
    h += `<div class="table"><div class="duel-arena">
      <div class="duel-side"><span class="duel-label">${opp ? esc(opp.name) : 'Opponent'}</span>
        <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center">${g.oppHand.map(c => card(c, { cls: 'pop' })).join('')}${Array.from({ length: Math.max(0, g.oppTotalCount - g.oppHand.length) }).map(() => back('pop')).join('')}</div>
        <div class="bj-val-chip ${g.oppVal > 21 ? 'bust' : ''}">Total: ${g.oppVal !== null ? g.oppVal : '?'}</div>
      </div>
      <div class="duel-vs">21</div>
      <div class="duel-side"><span class="duel-label">Your Hand</span>
        <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center">${g.hand.map(c => card(c, { cls: 'pop' })).join('')}</div>
        <div class="bj-val-chip ${g.val > 21 ? 'bust' : g.val === 21 ? 'nat' : ''}">Total: ${g.val}</div>
      </div>
    </div></div>`;
  }
  if (g.between) h += `<div class="winner"><h2>Round ${g.round} Result</h2><p>${esc(g.roundMsg)}</p></div>`;
  else if (st.phase === 'play' && myT) {
    h += `<div class="status highlight">👉 Hit or Stand?</div><div class="row c"><button class="btn warn" data-a="bjhit">🃏 Hit</button><button class="btn ghost" data-a="bjstand">✋ Stand (${g.val})</button></div>`;
  }
  return h + `<p class="help">Closest to 21 without busting wins the round. First to ${g.target} wins!</p>${reactionDock()}`;
}

/* ---------- STEP 3: Texas Hold'em View ---------- */
function pokerView() {
  const g = st.g, me = st.you;
  const play = st.phase === 'play' && !g.between;
  const myT = play && !g.spectator && g.turn === me;
  const pot = g.pot || 0;

  let h = tbar();
  h += `<div class="poker-table">
    <div class="poker-meta">
      <span>Hand #${g.handNum}</span>
      <span>Blinds ${g.sb}/${g.bb}</span>
      <span>${esc((g.street || '').toUpperCase())}</span>
    </div>
    <div class="poker-seats">
      ${g.seats
        .map(s => {
          const isMe = s.id === me;
          const isTurn = play && g.turn === s.id;
          return `<div class="p-seat ${isTurn ? 'active' : ''} ${s.folded || s.left ? 'folded' : ''} ${isMe ? 'me' : ''}" data-pid="${s.id}">
            <div class="ps-name">${esc(nm(s.id))}${isMe ? ' (you)' : ''}</div>
            <div class="ps-chips">🪙 ${s.chips}</div>
            ${s.bet > 0 ? `<div class="ps-bet">Bet: ${s.bet}</div>` : ''}
            <div class="ps-badges">
              ${s.isBtn ? '<span class="badge-role d">D</span>' : ''}
              ${s.isSb ? '<span class="badge-role sb">SB</span>' : ''}
              ${s.isBb ? '<span class="badge-role bb">BB</span>' : ''}
              ${s.allIn ? '<span class="badge-role allin">ALL-IN</span>' : ''}
              ${s.left ? '<span class="badge-role fold">LEFT</span>' : s.folded ? '<span class="badge-role fold">FOLD</span>' : ''}
            </div>
            ${s.revealed ? `<div style="display:flex;justify-content:center;gap:4px;margin-top:6px">${s.revealed.cards.map(c => card(c, { cls: 'mini pop' })).join('')}</div><div style="font-size:10px;color:var(--gold-light);margin-top:2px">${esc(s.revealed.handName)}</div>` : ''}
          </div>`;
        })
        .join('')}
    </div>
    <div class="poker-pot">
      <div class="pot-main">Pot: ${pot}</div>
      ${g.pots && g.pots.length > 1 ? `<div class="poker-pots-sub">${g.pots.map((p, i) => `<span>${i === 0 ? 'Main' : 'Side ' + i}: ${p.amount}</span>`).join('')}</div>` : ''}
    </div>
    <div class="poker-board">
      ${[0, 1, 2, 3, 4].map(i => (g.board[i] !== undefined ? card(g.board[i], { cls: 'pop' }) : '<div class="card empty"></div>')).join('')}
    </div>
  </div>`;

  if (g.showdown && Array.isArray(g.showdown.results) && g.showdown.results.length) {
    h += `<div class="showdown-box"><h3>🏆 Showdown Results</h3>${g.showdown.results
      .map(res => `<div class="showdown-item"><b>${esc(res.potName)}</b> (${res.amount}): ${res.winners.map(id => esc(nm(id))).join(', ')} — ${esc(res.handName)}</div>`)
      .join('')}</div>`;
  }

  if (!g.spectator && g.hand && g.hand.length) {
    h += `<div class="poker-my-hand">
      <div class="cards">${g.hand.map(c => card(c, { cls: 'pop' })).join('')}</div>
      ${g.handName ? `<div class="poker-hand-label">${esc(g.handName)}</div>` : ''}
    </div>`;
  }

  if (myT) {
    const minR = g.minRaiseTo;
    const maxR = g.maxRaiseTo;
    if (pokerRaise === null || pokerRaise < minR || pokerRaise > maxR) pokerRaise = minR;
    const halfPot = Math.min(maxR, Math.max(minR, g.currentBet + Math.floor(pot / 2)));
    const fullPot = Math.min(maxR, Math.max(minR, g.currentBet + pot));
    h += `<div class="poker-actions">
      <div class="poker-btn-row">
        <button class="btn danger" data-a="pk-fold">Fold</button>
        <button class="btn ${g.toCall === 0 ? 'ghost' : ''}" data-a="pk-call">${g.toCall === 0 ? 'Check' : `Call ${g.toCall}`}</button>
        <button class="btn warn" data-a="pk-raise" ${g.canRaise ? '' : 'disabled'}>${g.canRaise ? `Raise ${pokerRaise}` : 'Raise'}</button>
      </div>
      ${g.canRaise
        ? `<div class="raise-box">
            <div class="raise-slider-row">
              <input type="range" id="pk-slider" min="${minR}" max="${maxR}" step="10" value="${pokerRaise}">
              <span class="raise-val" id="pk-rval">${pokerRaise}</span>
            </div>
            <div class="raise-presets">
              <button class="btn ghost sm" data-a="pk-preset" data-v="${minR}">Min</button>
              <button class="btn ghost sm" data-a="pk-preset" data-v="${halfPot}">½ Pot</button>
              <button class="btn ghost sm" data-a="pk-preset" data-v="${fullPot}">Pot</button>
              <button class="btn danger sm" data-a="pk-preset" data-v="${maxR}">All-in</button>
            </div>
          </div>`
        : ''}
    </div>`;
  } else if (play) {
    h += `<div class="status">${esc(nm(g.turn))}'s turn to act</div>`;
  }
  return h + `<p class="help">No-limit Texas Hold'em. Blinds rise every ${g.blindEvery} hands. Last player with chips wins!</p>${reactionDock()}`;
}

/* ---------- STEP 4: Bharat Vyapar (Business) View ---------- */
function cellGridPos(i) {
  // Perimeter mapping for 11x11 CSS grid (1-indexed)
  if (i >= 0 && i <= 10) return { r: 11, c: 11 - i }; // bottom row: Start (11,11) -> Jail (11,1)
  if (i >= 11 && i <= 20) return { r: 11 - (i - 10), c: 1 }; // left col -> Free Parking (1,1)
  if (i >= 21 && i <= 30) return { r: 1, c: 1 + (i - 20) }; // top row -> Go To Jail (1,11)
  return { r: 1 + (i - 30), c: 11 }; // right col
}

function businessView() {
  const g = st.g, me = st.you, cur = g.currency || '₹';
  const myP = g.players.find(p => p.id === me);
  const myT = st.phase === 'play' && !g.win && !st.spectator && g.turn === me;
  const isAuctionActor = g.stage === 'auction' && g.auction && g.auction.turn === me;
  const isDebtActor = g.stage === 'debt' && g.debt && g.debt.pid === me;
  const isTradeTarget = g.trade && g.trade.to === me;

  const ownerMap = {};
  g.players.forEach(p => { ownerMap[p.id] = p; });

  let h = tbar() + `<div class="biz-wrap">`;

  if (g.endAt && st.phase === 'play') {
    const leftMin = Math.max(0, Math.ceil((g.endAt - (Date.now() + skew)) / 60000));
    h += `<div class="help" style="color:var(--gold-light);margin:0">⏳ Time limit: ~${leftMin} min remaining</div>`;
  }

  // Board
  h += `<div class="biz-board-scroll"><div class="biz-board">`;
  for (const sq of g.board) {
    const pos = cellGridPos(sq.i);
    const owned = g.props[sq.i];
    const owner = owned ? ownerMap[owned.owner] : null;
    const isCorner = sq.i === 0 || sq.i === 10 || sq.i === 20 || sq.i === 30;
    const groupColor = sq.group && g.groups[sq.group] ? g.groups[sq.group].color : '';
    const tokensHere = g.players.filter(p => !p.bankrupt && !p.left && p.pos === sq.i);
    const hBadge = owned && owned.houses > 0 ? (owned.houses === 5 ? '🏨' : '🏠'.repeat(Math.min(4, owned.houses))) : '';
    h += `<button type="button" class="biz-cell ${isCorner ? 'corner' : ''} ${owned && owned.mortgaged ? 'mortgaged' : ''} ${g.pendingBuy === sq.i ? 'pending' : ''}"
      style="grid-row:${pos.r};grid-column:${pos.c}" data-a="biz-sq" data-i="${sq.i}" title="${esc(sq.name)}">
      ${groupColor ? `<span class="biz-stripe" style="background:${groupColor}"></span>` : ''}
      ${hBadge ? `<span class="biz-houses">${hBadge}</span>` : ''}
      <span class="biz-name">${sq.emoji ? sq.emoji + ' ' : ''}${esc(sq.short || sq.name)}</span>
      ${sq.price ? `<span class="biz-price">${cur}${sq.price}</span>` : sq.amount ? `<span class="biz-price">${cur}${sq.amount}</span>` : ''}
      ${owner ? `<span class="biz-owner-bar" style="background:${owner.token.color}"></span>` : ''}
      ${tokensHere.length ? `<span class="biz-tokens">${tokensHere.map(p => `<span class="biz-token" style="background:${p.token.color}">${p.token.icon}</span>`).join('')}</span>` : ''}
    </button>`;
  }

  // Center felt area
  h += `<div class="biz-center">
    <div class="biz-center-title">BHARAT VYAPAR</div>
    <div class="biz-dice">
      <div class="die rolling">${g.dice[0]}</div>
      <div class="die rolling">${g.dice[1]}</div>
    </div>
    <div class="biz-bank-meta">Bank: 🏠 ${g.housesLeft} · 🏨 ${g.hotelsLeft}</div>
    ${g.lastCard ? `<div class="biz-card-flash"><b>${g.lastCard.kind === 'chance' ? 'Kismat' : 'Samaj'}:</b> ${esc(g.lastCard.text)}</div>` : ''}
  </div>`;
  h += `</div></div>`;

  // Trade pending banner
  if (g.trade) {
    const tr = g.trade;
    const fmtSide = s => {
      const parts = [];
      if (s.cash) parts.push(`${cur}${s.cash}`);
      if (s.props.length) parts.push(s.props.map(i => g.board[i].name).join(', '));
      if (s.jailCards) parts.push(`${s.jailCards} Jail card(s)`);
      return parts.length ? parts.join(' + ') : 'Nothing';
    };
    h += `<div class="trade-box">
      <b>🤝 Trade Offer: ${esc(nm(tr.from))} → ${esc(nm(tr.to))}</b>
      <div style="margin:6px 0">Gives: <b>${esc(fmtSide(tr.give))}</b><br>Wants: <b>${esc(fmtSide(tr.want))}</b></div>
      ${isTradeTarget
        ? `<div class="row"><button class="btn sm" data-a="biz-tr-acc">Accept</button><button class="btn sm warn" data-a="biz-tr-cnt">Counter</button><button class="btn sm danger" data-a="biz-tr-rej">Reject</button></div>`
        : tr.from === me
          ? `<div class="row"><button class="btn sm ghost" data-a="biz-tr-can">Cancel Offer</button></div>`
          : ''}
    </div>`;
  }

  // Auction panel
  if (g.stage === 'auction' && g.auction) {
    const auc = g.auction;
    const sq = g.board[auc.prop];
    const minBid = auc.bid + 10;
    if (bizAuctionBid === null || bizAuctionBid < minBid) bizAuctionBid = minBid;
    h += `<div class="trade-box">
      <b>🔨 Auction: ${esc(sq.name)} (value ${cur}${sq.price})</b>
      <div style="margin:6px 0">Current bid: <b>${cur}${auc.bid}</b> ${auc.leader ? `by ${esc(nm(auc.leader))}` : '(no bids yet)'} · Turn: <b>${esc(nm(auc.turn))}</b></div>
      ${isAuctionActor
        ? `<div class="row"><button class="btn sm" data-a="biz-bid" data-v="${minBid}">Bid ${cur}${minBid}</button><button class="btn sm warn" data-a="biz-bid" data-v="${auc.bid + 50}">Bid ${cur}${auc.bid + 50}</button><button class="btn sm ghost" data-a="biz-apass">Pass</button></div>`
        : ''}
    </div>`;
  }

  // Action bar
  if (st.phase === 'play' && !g.win && !st.spectator && myP && !myP.bankrupt) {
    h += `<div class="biz-actions">`;
    if (isDebtActor && g.debt) {
      h += `<div class="status highlight" style="margin:0;color:var(--danger)">⚠️ You owe ${cur}${g.debt.amount}! Sell houses/mortgage to raise cash.</div>
        <div class="row"><button class="btn" data-a="biz-paydebt" ${myP.cash >= g.debt.amount ? '' : 'disabled'}>Pay ${cur}${g.debt.amount}</button><button class="btn danger" data-a="biz-bankrupt">Declare Bankruptcy</button></div>`;
    } else if (g.trade) {
      h += `<div class="help" style="margin:0">Waiting for trade response…</div>`;
    } else if (g.stage === 'auction') {
      h += `<div class="help" style="margin:0">Auction in progress…</div>`;
    } else if (myT) {
      if (g.stage === 'roll') {
        h += `<div class="row">
          <button class="btn warn" data-a="biz-roll">🎲 ${myP.inJail ? 'Roll for Doubles' : 'Roll Dice'}</button>
          ${myP.inJail && myP.cash >= 50 ? '<button class="btn ghost" data-a="biz-jpay">Pay ₹50</button>' : ''}
          ${myP.inJail && myP.jailCards > 0 ? '<button class="btn" data-a="biz-jcard">Use Jail Card</button>' : ''}
        </div>`;
      } else if (g.stage === 'buy' && g.pendingBuy !== null) {
        const sq = g.board[g.pendingBuy];
        h += `<div class="status highlight" style="margin:0">Buy <b>${esc(sq.name)}</b> for ${cur}${sq.price}?</div>
          <div class="row"><button class="btn" data-a="biz-buy" ${myP.cash >= sq.price ? '' : 'disabled'}>Buy (${cur}${sq.price})</button><button class="btn ghost" data-a="biz-decline">Decline → Auction</button></div>`;
      } else if (g.stage === 'manage') {
        h += `<div class="row"><button class="btn" data-a="biz-end">✅ End Turn</button><button class="btn ghost" data-a="biz-open-trade">🤝 Propose Trade</button></div>`;
      }
      if (g.stage !== 'manage' && g.stage !== 'buy') {
        h += `<div class="row"><button class="btn sm ghost" data-a="biz-open-trade">🤝 Trade</button></div>`;
      }
    } else {
      h += `<div class="status" style="margin:0">${esc(nm(g.turn))}'s turn (${esc(g.stage)})</div>`;
    }
    h += `<div class="help" style="margin:0">Tap any square on the board to inspect, build houses, or mortgage!</div></div>`;
  }

  // Players strip
  h += `<div class="biz-players">${g.players
    .map(p => `<div class="bp-card ${g.turn === p.id ? 'turn' : ''} ${p.bankrupt || p.left ? 'bankrupt' : ''}" data-pid="${p.id}">
      <div class="bp-top"><span class="bp-dot" style="background:${p.token.color}">${p.token.icon}</span><span>${esc(nm(p.id))}${p.id === me ? ' (you)' : ''}</span></div>
      <div class="bp-cash">${cur}${p.cash}</div>
      <div class="bp-sub">Net: ${cur}${p.netWorth} · ${p.props.length} props${p.inJail ? ' · 🔒 Jail' : ''}${p.jailCards ? ` · 🎫×${p.jailCards}` : ''}${p.bankrupt ? ' · Bankrupt' : ''}</div>
    </div>`)
    .join('')}</div>`;

  // Event log
  h += `<div class="biz-log">${g.log.map(e => `<div>${esc(e.text)}</div>`).join('')}</div>`;
  h += reactionDock() + `</div>`;
  return h;
}

function renderModal() {
  const root = $('#modal-root');
  if (!root) return;
  if (!bizModal || !st || st.game !== 'business' || !st.g) {
    root.innerHTML = '';
    return;
  }
  const g = st.g, cur = g.currency || '₹', me = st.you;

  if (bizModal.kind === 'square') {
    const sq = g.board[bizModal.idx];
    if (!sq) { root.innerHTML = ''; return; }
    const owned = g.props[sq.i];
    const ownerName = owned ? nm(owned.owner) : 'Bank (Unowned)';
    const isMine = owned && owned.owner === me;
    const isTurnOrDebt = g.turn === me || (g.stage === 'debt' && g.debt && g.debt.pid === me);
    const grp = sq.group ? g.groups[sq.group] : null;
    const mortVal = sq.price ? Math.floor(sq.price / 2) : 0;
    const unmortCost = Math.ceil(mortVal * 1.1);

    root.innerHTML = `<div class="modal-overlay" data-a="modal-close">
      <div class="modal-card" onclick="event.stopPropagation()">
        <div class="modal-head">
          <h3>${sq.emoji ? sq.emoji + ' ' : ''}${esc(sq.name)}</h3>
          <button class="ico" data-a="modal-close">✕</button>
        </div>
        ${grp ? `<div style="height:8px;border-radius:4px;background:${grp.color};margin-bottom:10px"></div>` : ''}
        <p class="mut" style="margin:0 0 8px">Owner: <b>${esc(ownerName)}</b>${owned && owned.mortgaged ? ' · <span style="color:var(--danger)">Mortgaged</span>' : ''}</p>
        ${sq.price ? `<p style="margin:0 0 8px">Price: <b>${cur}${sq.price}</b> · Mortgage value: ${cur}${mortVal}</p>` : ''}
        ${sq.type === 'prop' ? `<div class="help" style="text-align:left">
          Base rent: ${cur}${sq.rents[0]} (×2 full set)<br>
          1–4 houses: ${cur}${sq.rents[1]} / ${cur}${sq.rents[2]} / ${cur}${sq.rents[3]} / ${cur}${sq.rents[4]}<br>
          Hotel: ${cur}${sq.rents[5]} · Build cost: ${cur}${grp.houseCost}
          <br>Current buildings: <b>${owned ? (owned.houses === 5 ? 'Hotel' : owned.houses + ' house(s)') : '—'}</b>
        </div>` : ''}
        ${sq.type === 'rail' ? `<p class="help" style="text-align:left">Rent: ${cur}25 / 50 / 100 / 200 by number of stations owned.</p>` : ''}
        ${sq.type === 'util' ? `<p class="help" style="text-align:left">Rent: 4× dice roll (10× if both utilities owned).</p>` : ''}
        ${sq.type === 'tax' ? `<p class="help" style="text-align:left">Pay ${cur}${sq.amount} to the bank.</p>` : ''}
        ${isMine && isTurnOrDebt
          ? `<div class="row" style="margin-top:12px">
              ${sq.type === 'prop' && !owned.mortgaged && g.stage !== 'debt' ? `<button class="btn sm" data-a="biz-build" data-p="${sq.i}">Build (+${cur}${grp.houseCost})</button>` : ''}
              ${sq.type === 'prop' && owned.houses > 0 ? `<button class="btn sm warn" data-a="biz-sellh" data-p="${sq.i}">Sell Bldg</button>` : ''}
              ${!owned.mortgaged ? `<button class="btn sm ghost" data-a="biz-mort" data-p="${sq.i}">Mortgage (+${cur}${mortVal})</button>` : `<button class="btn sm" data-a="biz-unmort" data-p="${sq.i}">Unmortgage (-${cur}${unmortCost})</button>`}
            </div>`
          : ''}
      </div>
    </div>`;
    return;
  }

  if (bizModal.kind === 'trade') {
    const others = g.players.filter(p => p.id !== me && !p.bankrupt && !p.left);
    if (!others.length) { bizModal = null; root.innerHTML = ''; return; }
    if (!tradeDraft.to || !others.some(o => o.id === tradeDraft.to)) tradeDraft.to = others[0].id;
    const myP = g.players.find(p => p.id === me);
    const them = g.players.find(p => p.id === tradeDraft.to);

    root.innerHTML = `<div class="modal-overlay" data-a="modal-close">
      <div class="modal-card" onclick="event.stopPropagation()">
        <div class="modal-head">
          <h3>${tradeDraft.counter ? 'Counter-Offer' : 'Propose Trade'}</h3>
          <button class="ico" data-a="modal-close">✕</button>
        </div>
        ${tradeDraft.counter
          ? `<p class="mut">To: <b>${esc(nm(tradeDraft.to))}</b></p>`
          : `<label>Trade with<select id="tr-to">${others.map(o => `<option value="${o.id}" ${o.id === tradeDraft.to ? 'selected' : ''}>${esc(nm(o.id))}</option>`).join('')}</select></label>`}
        <div class="trade-grid">
          <div>
            <b>You Give</b>
            <label>Cash (${cur})<input type="number" id="tr-gc" min="0" max="${myP ? myP.cash : 0}" value="${tradeDraft.giveCash}"></label>
            <div class="trade-props-list">${(myP ? myP.props : []).map(i => `<button type="button" class="prop-pill ${tradeDraft.giveProps.includes(i) ? 'on' : ''}" data-a="tr-gp" data-i="${i}">${esc(g.board[i].short || g.board[i].name)}</button>`).join('') || '<span class="mut">No props</span>'}</div>
          </div>
          <div>
            <b>You Want</b>
            <label>Cash (${cur})<input type="number" id="tr-wc" min="0" max="${them ? them.cash : 0}" value="${tradeDraft.wantCash}"></label>
            <div class="trade-props-list">${(them ? them.props : []).map(i => `<button type="button" class="prop-pill ${tradeDraft.wantProps.includes(i) ? 'on' : ''}" data-a="tr-wp" data-i="${i}">${esc(g.board[i].short || g.board[i].name)}</button>`).join('') || '<span class="mut">No props</span>'}</div>
          </div>
        </div>
        <div class="row c"><button class="btn" data-a="biz-tr-send">Send ${tradeDraft.counter ? 'Counter' : 'Offer'}</button><button class="btn ghost" data-a="modal-close">Cancel</button></div>
      </div>
    </div>`;
  }
}

/* ---------- Single View Dispatch Map ---------- */
const GAME_VIEWS = {
  poker: pokerView,
  blackjack: bjView,
  business: businessView,
  uno: unoView,
  bluff,
  crazy8,
  speed,
  war: warView
};

function room() {
  if (st.phase === 'lobby') return lobby();
  const viewFn = GAME_VIEWS[st.game] || (() => '<p>Unknown game</p>');
  const specBanner = st.spectator ? '<div class="spec-banner">👀 You are spectating (public view only · hands are hidden)</div>' : '';
  return specBanner + (st.msg ? `<p class="msg">${esc(st.msg)}</p>` : '') + viewFn() + over();
}

function side() {
  const host = st.hostId === st.you;
  $('#plist').innerHTML = st.players
    .map(p => `<li class="${p.connected ? '' : 'off'}">
      <span class="dot"></span>
      <span class="nm">${esc(p.name)}${p.id === st.you ? ' (you)' : ''}</span>
      ${p.id === st.hostId ? '<span class="tag gold">host</span>' : ''}
      ${p.isBot ? '<span class="tag bot">bot</span>' : ''}
      ${p.spectator ? '<span class="tag spec">watch</span>' : ''}
      ${p.away ? '<span class="tag">away</span>' : ''}
      ${!p.connected && !p.isBot ? '<span class="tag">offline</span>' : ''}
      ${host && p.id !== st.you
        ? `${p.isBot && st.phase === 'lobby' ? `<button class="ico" data-a="removebot" data-id="${p.id}" title="Remove bot">✕</button>` : `${!p.isBot && !p.spectator ? `<button class="ico" data-a="makehost" data-id="${p.id}" title="Make host">👑</button>` : ''}<button class="ico" data-a="kick" data-id="${p.id}" title="Remove player">✕</button>`}`
        : ''}
    </li>`)
    .join('');

  const hc = $('#hostctl');
  if (!host) { hc.innerHTML = ''; return; }
  if (hc.contains(document.activeElement) && hc.firstChild) {
    $('#turnSecs').value = st.settings.turnSecs;
    $('#lock').checked = st.settings.locked;
    $('#endg').hidden = st.phase === 'lobby';
    return;
  }
  hc.innerHTML = `<b>Host Controls</b>
    <label>Turn timer <select id="turnSecs">${[20, 30, 45, 60, 90].map(s => `<option value="${s}" ${st.settings.turnSecs === s ? 'selected' : ''}>${s}s</option>`).join('')}</select></label>
    <label><input type="checkbox" id="lock" ${st.settings.locked ? 'checked' : ''}> Lock room (no new players)</label>
    <button class="btn ghost sm" id="endg" data-a="lobby" ${st.phase === 'lobby' ? 'hidden' : ''}>End game · Back to lobby</button>`;
}

function render() {
  if (!st) {
    home();
    renderModal();
    return;
  }
  document.body.classList.add('inroom');
  $('#hdr').innerHTML = `<span class="brand">${esc(BRAND.emoji)} ${esc(BRAND.name)}</span>
    <div class="hdr-r">
      <button class="sfx-btn" data-a="toggle-sfx" title="Toggle sound">${SFX.enabled ? '🔊' : '🔇'}</button>
      <button class="code-chip" data-a="copycode" title="Copy room code">${esc(st.code)}</button>
      <button class="btn sm" data-a="invite">Invite</button>
      <button class="btn sm ghost" data-a="leave">Leave</button>
    </div>`;
  app.innerHTML = room();
  side();
  renderModal();
}

/* ---------- Events ---------- */
document.addEventListener('input', e => {
  if (e.target.id === 'pk-slider') {
    pokerRaise = Number(e.target.value);
    const rv = $('#pk-rval');
    if (rv) rv.textContent = pokerRaise;
    const rb = document.querySelector('[data-a="pk-raise"]');
    if (rb) rb.textContent = `Raise ${pokerRaise}`;
  }
  if (e.target.id === 'tr-gc') tradeDraft.giveCash = Math.max(0, Math.floor(Number(e.target.value) || 0));
  if (e.target.id === 'tr-wc') tradeDraft.wantCash = Math.max(0, Math.floor(Number(e.target.value) || 0));
});

document.addEventListener('change', e => {
  if (e.target.id === 'turnSecs' && socket) socket.emit('settings', { turnSecs: +e.target.value });
  if (e.target.id === 'lock' && socket) socket.emit('settings', { locked: e.target.checked });
  if (e.target.dataset.optGame && socket) {
    const val = Number(e.target.value);
    socket.emit('settings', { gameId: e.target.dataset.optGame, gameOpts: { [e.target.dataset.optId]: Number.isNaN(val) ? e.target.value : val } });
  }
  if (e.target.id === 'tr-to') {
    tradeDraft.to = e.target.value;
    tradeDraft.wantProps = [];
    renderModal();
  }
});

document.addEventListener('click', e => {
  const t = e.target.closest('[data-a]');
  if (!t || t.disabled) return;
  const a = t.dataset.a, g = st && st.g;

  if (a === 'toggle-sfx') { SFX.toggle(); render(); return; }
  if (a === 'modal-close') { bizModal = null; renderModal(); return; }
  if (a === 'mute') {
    const id = t.dataset.id;
    if (mutedIds.has(id)) mutedIds.delete(id); else mutedIds.add(id);
    saveMuted();
    rebuildChat();
    return;
  }
  if (a === 'report') {
    if (socket) socket.emit('report', { targetId: t.dataset.id, text: t.dataset.txt || '' }, () => toast('Message reported'));
    return;
  }
  if (a === 'react') {
    if (socket) socket.emit('reaction', { emoji: t.dataset.emoji });
    SFX.chip();
    floatReaction(t.dataset.emoji, t);
    return;
  }
  if (a === 'create' || a === 'join') {
    const n = $('#name').value.trim().slice(0, 16), code = (t.dataset.code || $('#code').value).trim().toUpperCase();
    if (!n) return toast('Enter your name first');
    store.set('cr_name', n);
    SFX.chip();
    const cb = r => {
      if (r && r.ok) { store.set('cr_code', r.code || code); setUrl(r.code || code); if (r.spectator) toast('Joined as a spectator'); }
      else if (r && r.error) toast(r.error);
    };
    if (!socket) return toast('Connection unavailable');
    if (a === 'create') socket.emit('create', { name: n, token }, cb);
    else { if (code.length !== 4) return toast('Enter the 4-letter room code'); socket.emit('join', { code, name: n, token }, cb); }
  }
  else if (a === 'leave') { SFX.chip(); if (socket) socket.emit('leave'); reset(); }
  else if (a === 'invite') { SFX.chip(); invite(); }
  else if (a === 'copycode') { SFX.chip(); copy(st.code, 'Room code copied'); }
  else if (a === 'start') { SFX.chip(); socket && socket.emit('start', { game: t.dataset.g }, r => r && r.error && toast(r.error)); }
  else if (a === 'playagain') { SFX.chip(); socket && socket.emit('playagain', {}, r => r && r.error && toast(r.error)); }
  else if (a === 'addbot') { SFX.chip(); socket && socket.emit('addbot', {}, r => r && r.error && toast(r.error)); }
  else if (a === 'removebot') { SFX.chip(); socket && socket.emit('removebot', { id: t.dataset.id }, r => r && r.error && toast(r.error)); }
  else if (a === 'lobby') { SFX.chip(); if (st.phase === 'lobby' || st.phase === 'over' || confirm('End the current game for everyone?')) socket && socket.emit('lobby'); }
  else if (a === 'kick') { if (confirm('Remove this player from the room?')) socket && socket.emit('kick', { id: t.dataset.id }, r => r && r.error && toast(r.error)); }
  else if (a === 'makehost') socket && socket.emit('makehost', { id: t.dataset.id }, r => r && r.error && toast(r.error));

  /* Bluff */
  else if (a === 'bsel') { const c = +t.dataset.c, i = sel.indexOf(c); if (i >= 0) sel.splice(i, 1); else if (sel.length < 4) sel.push(c); SFX.chip(); render(); }
  else if (a === 'brank') { lead = +t.dataset.r; SFX.chip(); render(); }
  else if (a === 'bplay') { const targetEl = $('.table .pile'); if (targetEl && sel.length) flyCard(card(sel[0]), $(`#c-${sel[0]}`), targetEl); send({ type: 'play', cards: sel.slice(), rank: lead }); sel = []; lead = null; }
  else if (a === 'call' || a === 'accept' || a === 'pass') { SFX.chip(); send({ type: a }); }

  /* Speed */
  else if (a === 'scard') { const c = +t.dataset.c, ok = [0, 1].filter(i => g.tops[i] !== null && adj(c, g.tops[i])); if (ok.length === 1) { const targetEl = $(`#spile-${ok[0]}`); if (targetEl) flyCard(card(c), t, targetEl); send({ type: 'play', card: c, pile: ok[0] }, true); selS = null; } else { selS = ok.length ? (selS === c ? null : c) : null; SFX.chip(); } render(); }
  else if (a === 'spile') { if (selS !== null) { flyCard(card(selS), $(`#c-${selS}`), t); send({ type: 'play', card: selS, pile: +t.dataset.p }, true); selS = null; render(); } }

  /* Crazy Eights */
  else if (a === 'c8') { if (t.dataset.no) return; const c = +t.dataset.c; if (rk(c) === 7) { eight = eight === c ? null : c; SFX.chip(); render(); } else { const disc = $('#c8-disc'); if (disc) flyCard(card(c), t, disc); send({ type: 'play', card: c }); } }
  else if (a === 'suit') { const disc = $('#c8-disc'); if (disc && eight !== null) flyCard(card(eight), $(`#c-${eight}`), disc); send({ type: 'play', card: eight, suit: +t.dataset.s }); eight = null; }
  else if (a === 'draw') { SFX.drawCard(); send({ type: 'draw' }); }

  /* UNO */
  else if (a === 'uplay') { if (t.dataset.no) return; const c = +t.dataset.c, u = UNO[c]; if (usel.length) { if (usel.includes(c)) usel = usel[0] === c ? [] : usel.filter(x => x !== c); else usel.push(c); SFX.chip(); return render(); } if (u.c === 4) { wild = wild === c ? null : c; SFX.chip(); return render(); } const same = g.hand.filter(x => x !== c && UNO[x].v === u.v && UNO[x].c !== 4); if (same.length && g.drawn === null && u.v <= 12) { usel = [c]; SFX.chip(); render(); } else { const disc = $('#uno-disc'); if (disc) flyCard(ucard(c), t, disc); send({ type: 'play', cards: [c] }); } }
  else if (a === 'uplaysel') { const disc = $('#uno-disc'); if (disc && usel.length) flyCard(ucard(usel[0]), $(`#c-${usel[0]}`), disc); send({ type: 'play', cards: usel.slice() }); usel = []; }
  else if (a === 'uclear') { usel = []; SFX.chip(); render(); }
  else if (a === 'ucolor') { const disc = $('#uno-disc'); if (disc && wild !== null) flyCard(ucard(wild), $(`#c-${wild}`), disc); send({ type: 'play', cards: [wild], color: +t.dataset.k }); wild = null; }
  else if (a === 'dealer') { SFX.chip(); send({ type: 'color', color: +t.dataset.k }); }
  else if (a === 'udraw') { SFX.drawCard(); send({ type: 'draw' }); }
  else if (a === 'upass') { SFX.chip(); send({ type: 'pass' }); }
  else if (a === 'challenge') { SFX.alert(); send({ type: 'challenge' }); }
  else if (a === 'uuno') { SFX.alert(); send({ type: 'uno' }, true); }
  else if (a === 'ucatch') { SFX.alert(); send({ type: 'catch' }, true); }

  /* War & Blackjack */
  else if (a === 'wflip') { SFX.playCard(); tableImpact(); send({ type: 'flip' }, true); }
  else if (a === 'bjhit') { SFX.drawCard(); send({ type: 'hit' }); }
  else if (a === 'bjstand') { SFX.chip(); send({ type: 'stand' }); }

  /* Texas Hold'em */
  else if (a === 'pk-fold') { SFX.chip(); send({ type: 'fold' }); }
  else if (a === 'pk-call') { SFX.playCard(); send({ type: g.toCall === 0 ? 'check' : 'call' }); }
  else if (a === 'pk-preset') { pokerRaise = Number(t.dataset.v); SFX.chip(); render(); }
  else if (a === 'pk-raise') { SFX.playCard(); send({ type: 'raise', to: pokerRaise }); pokerRaise = null; }

  /* Bharat Vyapar (Business) */
  else if (a === 'biz-sq') { SFX.chip(); bizModal = { kind: 'square', idx: +t.dataset.i }; renderModal(); }
  else if (a === 'biz-roll') { SFX.playCard(); send({ type: 'roll' }); }
  else if (a === 'biz-jpay') { SFX.chip(); send({ type: 'jail_pay' }); }
  else if (a === 'biz-jcard') { SFX.chip(); send({ type: 'jail_card' }); }
  else if (a === 'biz-buy') { SFX.playCard(); send({ type: 'buy' }); }
  else if (a === 'biz-decline') { SFX.chip(); send({ type: 'decline' }); }
  else if (a === 'biz-end') { SFX.chip(); send({ type: 'end' }); }
  else if (a === 'biz-bid') { SFX.chip(); send({ type: 'bid', amount: +t.dataset.v }); }
  else if (a === 'biz-apass') { SFX.chip(); send({ type: 'auction_pass' }); }
  else if (a === 'biz-paydebt') { SFX.chip(); send({ type: 'pay_debt' }); }
  else if (a === 'biz-bankrupt') { if (confirm('Declare bankruptcy and exit the game?')) send({ type: 'bankrupt' }); }
  else if (a === 'biz-build') { SFX.chip(); send({ type: 'build', prop: +t.dataset.p }); }
  else if (a === 'biz-sellh') { SFX.chip(); send({ type: 'sell_house', prop: +t.dataset.p }); }
  else if (a === 'biz-mort') { SFX.chip(); send({ type: 'mortgage', prop: +t.dataset.p }); }
  else if (a === 'biz-unmort') { SFX.chip(); send({ type: 'unmortgage', prop: +t.dataset.p }); }
  else if (a === 'biz-open-trade') { tradeDraft = { to: '', giveCash: 0, giveProps: [], giveJail: 0, wantCash: 0, wantProps: [], wantJail: 0, counter: false }; bizModal = { kind: 'trade' }; renderModal(); }
  else if (a === 'biz-tr-cnt' && g.trade) { tradeDraft = { to: g.trade.from, giveCash: g.trade.want.cash, giveProps: g.trade.want.props.slice(), giveJail: g.trade.want.jailCards || 0, wantCash: g.trade.give.cash, wantProps: g.trade.give.props.slice(), wantJail: g.trade.give.jailCards || 0, counter: true }; bizModal = { kind: 'trade' }; renderModal(); }
  else if (a === 'tr-gp') { const i = +t.dataset.i, k = tradeDraft.giveProps.indexOf(i); if (k >= 0) tradeDraft.giveProps.splice(k, 1); else tradeDraft.giveProps.push(i); renderModal(); }
  else if (a === 'tr-wp') { const i = +t.dataset.i, k = tradeDraft.wantProps.indexOf(i); if (k >= 0) tradeDraft.wantProps.splice(k, 1); else tradeDraft.wantProps.push(i); renderModal(); }
  else if (a === 'biz-tr-send') {
    const payload = {
      type: tradeDraft.counter ? 'trade_counter' : 'trade_offer',
      to: tradeDraft.to,
      give: { cash: tradeDraft.giveCash, props: tradeDraft.giveProps, jailCards: tradeDraft.giveJail },
      want: { cash: tradeDraft.wantCash, props: tradeDraft.wantProps, jailCards: tradeDraft.wantJail }
    };
    send(payload);
    bizModal = null;
    renderModal();
  }
  else if (a === 'biz-tr-acc') { send({ type: 'trade_accept' }); }
  else if (a === 'biz-tr-rej') { send({ type: 'trade_reject' }); }
  else if (a === 'biz-tr-can') { send({ type: 'trade_cancel' }); }
});

app.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.id) {
    const b = app.querySelector(e.target.id === 'code' ? '[data-a="join"]:not([data-code])' : '[data-a="create"],[data-a="join"][data-code]');
    if (b) b.click();
  }
});

// Expose minimal test hook for jsdom smoke test
window.__PLAYHUB_TEST__ = {
  setState(next) { st = next; if (Array.isArray(next.registry)) registry = next.registry; render(); },
  getState: () => st
};

render();
})();
