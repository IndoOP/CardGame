// Single brand configuration used across the entire site.
window.BRAND = {
  name: 'Playhub',
  emoji: '🎮',
  tagline: 'Real-time multiplayer games with friends — Casino, Card games & Board games.'
};

// Point this at your deployed socket.io server (Render/Railway/Fly), e.g. "https://cardgame-ek3o.onrender.com"
window.SERVER_URL = (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
  ? 'http://localhost:3001'
  : 'https://cardgame-ek3o.onrender.com';
