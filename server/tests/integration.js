const assert = require('assert');
const { io: Client } = require('socket.io-client');
const { server } = require('../index');

const PORT = 3099;

function waitEvent(sock, ev, pred) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timeout waiting for ${ev}`)), 6000);
    const handler = data => {
      if (!pred || pred(data)) {
        clearTimeout(t);
        sock.off(ev, handler);
        resolve(data);
      }
    };
    sock.on(ev, handler);
  });
}

function emitAck(sock, ev, data) {
  return new Promise(resolve => sock.emit(ev, data, resolve));
}

server.listen(PORT, async () => {
  const url = `http://localhost:${PORT}`;
  const s1 = Client(url, { transports: ['websocket'] });
  const s2 = Client(url, { transports: ['websocket'] });
  const s3 = Client(url, { transports: ['websocket'] });
  const s4 = Client(url, { transports: ['websocket'] });

  try {
    await Promise.all([
      waitEvent(s1, 'connect'),
      waitEvent(s2, 'connect'),
      waitEvent(s3, 'connect'),
      waitEvent(s4, 'connect')
    ]);
    console.log('  ✓ 4 Socket.IO clients connected');

    // 1. Create room & join
    const tok1 = 'tok_host_0123456789abcdef';
    const tok2 = 'tok_p2___0123456789abcdef';
    const tok3 = 'tok_p3___0123456789abcdef';
    const tok4 = 'tok_spec_0123456789abcdef';

    const created = await emitAck(s1, 'create', { name: 'Host', token: tok1 });
    assert.strictEqual(created.ok, true);
    const code = created.code;

    const j2 = await emitAck(s2, 'join', { code, name: 'Bob', token: tok2 });
    const j3 = await emitAck(s3, 'join', { code, name: 'Cara', token: tok3 });
    assert.strictEqual(j2.ok, true);
    assert.strictEqual(j3.ok, true);
    console.log(`  ✓ Room ${code} created and joined by 3 players`);

    // 2. Host configures Poker options and starts
    await emitAck(s1, 'settings', { turnSecs: 20, gameId: 'poker', gameOpts: { startingChips: 500, blindSpeed: 3 } });
    const pState1 = waitEvent(s1, 'state', s => s.phase === 'play' && s.game === 'poker');
    const started = await emitAck(s1, 'start', { game: 'poker' });
    assert.strictEqual(started.ok, true);

    const state1 = await pState1;
    assert.strictEqual(state1.g.seats.length, 3);
    assert.strictEqual(state1.g.hand.length, 2);
    console.log('  ✓ Poker started with custom host options');

    // 3. Late joiner becomes spectator (no private hole cards!)
    const pSpec = waitEvent(s4, 'state', s => s.spectator === true);
    const j4 = await emitAck(s4, 'join', { code, name: 'Watch', token: tok4 });
    assert.strictEqual(j4.ok, true);
    assert.strictEqual(j4.spectator, true);
    const specState = await pSpec;
    assert.strictEqual(specState.g.hand.length, 0, 'Spectator must never receive private cards');
    console.log('  ✓ Late joiner became spectator with private hands hidden');

    // 4. Mid-game leave (onLeave folds Cara out without ending Poker!)
    const pLeave = waitEvent(s1, 'state', s => s.players.filter(p => !p.spectator).length === 2);
    s3.emit('leave');
    const afterLeave = await pLeave;
    assert.strictEqual(afterLeave.phase, 'play', 'Poker must continue after 1 of 3 leaves');
    console.log('  ✓ Mid-game leave folded player out cleanly');

    // 5. Reconnect host with token
    s1.disconnect();
    await new Promise(r => setTimeout(r, 200));
    s1.connect();
    await waitEvent(s1, 'connect');
    const rej = await emitAck(s1, 'join', { code, name: 'Host', token: tok1 });
    assert.strictEqual(rej.ok, true);
    console.log('  ✓ Host reconnected with token');

    // 6. Verify host failed over to s2 on s1 disconnect; s2 returns to lobby, adds bot, starts Business
    const pLobby = waitEvent(s2, 'state', s => s.phase === 'lobby');
    s2.emit('lobby');
    await pLobby;
    const botRes = await emitAck(s2, 'addbot', {});
    assert.strictEqual(botRes.ok, true);
    const pBiz = waitEvent(s2, 'state', s => s.game === 'business' && s.phase === 'play');
    const bizStart = await emitAck(s2, 'start', { game: 'business' });
    assert.strictEqual(bizStart.ok, true);
    const bizState = await pBiz;
    assert.ok(bizState.g.board.length === 40);
    console.log('  ✓ Business (Bharat Vyapar) started with bot (host failover verified)');

    // Kick bot mid-game
    const kickRes = await emitAck(s2, 'kick', { id: botRes.id });
    assert.strictEqual(kickRes.ok, true);
    console.log('  ✓ Kick mid-game succeeded');

    // Report chat
    const rep = await emitAck(s1, 'report', { targetId: 'fake', text: 'test report' });
    assert.strictEqual(rep.ok, true);
    console.log('  ✓ Chat report logged');

    console.log('\n✅ Socket.IO integration test passed!\n');
  } catch (err) {
    console.error('  ✗ Integration test failed:', err);
    process.exitCode = 1;
  } finally {
    s1.disconnect();
    s2.disconnect();
    s3.disconnect();
    s4.disconnect();
    server.close();
    setTimeout(() => process.exit(process.exitCode || 0), 50);
  }
});
