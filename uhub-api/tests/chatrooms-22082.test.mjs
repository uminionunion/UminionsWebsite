// README 22.082 (Salem, 2026-12-30): the uHome-Hub chatrooms #01–#30 upgrade, tested against a running API (raw Socket.IO over WebSocket),
// with the chatrooms' clock set by UMINION_TEST_NOW (only honoured when NODE_ENV=test):
//   A/C  only today's messages show (newest 10, then 50 at a time); the midnight sweeper moves earlier days into the archive
//   D/G  the archive keeps names (anonymous stays anonymous), pages back 50 at a time; the old JSON archive is copied once with names
//   E    each page's time zone (#01–#04 Eastern, #05–#06 Central, #07 Mountain, #08 Pacific, #09–#30 Eastern), daylight saving included
//   F    green dots: one read time per member per page, notes only to sockets that watch, mark-as-read clears the dot
//   B    Salem 2026-12-30: 3 messages a minute (per member, connection, and a visitor's address), then a one-minute wait (shortened here
//        to 2.5 s with UMINION_CHAT_SEND_WAIT_MS, only honoured when NODE_ENV=test); refused tries cost nothing
//   H    motions in chatroom 7: made 25th–30th (closed once voting starts), 3 per member per month, the two approvals, voting day (the maker
//        votes on their own motion once), the secret tally, the results, Admin Hub → 🗳 Motions
//   I.6  Admin Hub → 💬 Chatrooms: user id 1 only, picture addresses checked, uploads through safe-picture.ts, the one-time fill from the stores
// Build first: `npm run build` (the test runs dist/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(root, '..');
const SECRET = 'chatrooms-22082-fixture-secret-that-is-long-enough';
const dist = file => pathToFileURL(path.join(root, 'dist', 'server', file)).href;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const SEND_WAIT_MS = 2500; // stands in for the real minute
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};
function chatClient(base, token) {
  const events = [];
  const ws = new WebSocket(`${base.replace('http', 'ws')}/socket.io/?EIO=4&transport=websocket`);
  let ready;
  const connected = new Promise(resolve => { ready = resolve; });
  ws.addEventListener('message', ({ data }) => {
    const text = String(data);
    if (text.startsWith('0')) ws.send(`40${JSON.stringify(token ? { token } : {})}`);
    else if (text === '2') ws.send('3');
    else if (text.startsWith('40')) ready();
    else if (text.startsWith('42')) events.push(JSON.parse(text.slice(2)));
  });
  return {
    events, connected,
    emit: (...args) => ws.send(`42${JSON.stringify(args)}`),
    last: name => [...events].reverse().find(e => e[0] === name)?.[1],
    all: name => events.filter(e => e[0] === name).map(e => e[1]),
    close: () => ws.close(),
  };
}
const waitFor = async (check, what) => {
  for (let i = 0; i < 100; i += 1) { if (check()) return; await sleep(100); }
  assert.fail(`timed out waiting for ${what}`);
};
const sqliteTime = date => date.toISOString().slice(0, 19).replace('T', ' ');

test('chat clock rules: time zones, local midnight with daylight saving, the motion calendar', async () => {
  const d = await import(dist('chat-days.js'));
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 15, 30].map(d.pageTimeZone), [
    'America/New_York', 'America/New_York', 'America/New_York', 'America/New_York', 'America/Chicago', 'America/Chicago', 'America/Denver',
    'America/Los_Angeles', 'America/New_York', 'America/New_York', 'America/New_York']);
  assert.equal(d.roomTimeZone('SisterUnion008NorthWest-chatroom-4'), 'America/Los_Angeles', 'every room of a page shares its zone (rooms 4–7 too)');
  assert.equal(d.roomTimeZone('userroom-12'), 'America/New_York', 'member-made rooms: Eastern');
  // Local midnight follows daylight saving (Eastern = UTC−5 in winter, UTC−4 in summer).
  assert.equal(d.dayStart(new Date('2026-12-30T18:00:00Z'), 'America/New_York').toISOString(), '2026-12-30T05:00:00.000Z');
  assert.equal(d.dayStart(new Date('2026-07-04T18:00:00Z'), 'America/New_York').toISOString(), '2026-07-04T04:00:00.000Z');
  assert.equal(d.dayStart(new Date('2026-12-31T07:30:00Z'), 'America/Los_Angeles').toISOString(), '2026-12-30T08:00:00.000Z', 'still the 30th in Pacific');
  assert.equal(d.dayStart(new Date('2026-03-08T15:00:00Z'), 'America/New_York').toISOString(), '2026-03-08T05:00:00.000Z', 'the day clocks spring forward');
  assert.equal(d.dayStart(new Date('2026-11-01T15:00:00Z'), 'America/Denver').toISOString(), '2026-11-01T06:00:00.000Z', 'the day clocks fall back');
  assert.equal(d.isoTimestamp('2026-12-30 18:04:05'), '2026-12-30T18:04:05Z', 'SQLite text is sent as UTC with a Z');
  const at = (iso, zone = 'America/New_York') => d.motionClock(new Date(iso), zone);
  assert.deepEqual([at('2026-12-25T05:00:30Z').phase, at('2026-12-25T05:00:30Z').makeOpen], ['closed', false], '12:00am on the 25th: not yet');
  assert.deepEqual([at('2026-12-25T05:01:00Z').phase, at('2026-12-25T05:01:00Z').makeOpen], ['table', true], '12:01am on the 25th');
  assert.deepEqual([at('2026-12-31T04:59:00Z').phase, at('2026-12-31T04:59:00Z').makeOpen], ['table', true], '11:59pm on the 30th: still open');
  assert.deepEqual([at('2026-12-31T05:00:00Z').phase, at('2026-12-31T05:00:00Z').makeOpen], ['closed', false], 'midnight on the 31st: Make a Motion has closed');
  assert.deepEqual([at('2026-12-31T05:01:00Z').phase, at('2026-12-31T05:01:00Z').makeOpen], ['vote', false], '12:01am on the 31st: voting, no new motions (Salem 2026-12-30)');
  assert.deepEqual([at('2027-01-01T04:58:59Z').phase, at('2027-01-01T04:59:00Z').phase, at('2027-01-01T04:59:00Z').makeOpen], ['vote', 'closed', false], '11:59pm ends it');
  assert.deepEqual([at('2026-11-27T15:00:00Z').phase, at('2026-11-27T15:00:00Z').makeOpen], ['closed', false], 'November has no 31st: nothing opens');
  assert.equal(at('2026-11-27T15:00:00Z').nextOpensAt, '2026-12-25T05:01:00.000Z');
  assert.equal(at('2027-01-31T20:00:00Z').nextOpensAt, '2027-03-25T04:01:00.000Z', 'February has no 31st: the next is March (daylight saving by then)');
  assert.equal(at('2026-12-25T15:00:00Z', 'America/Los_Angeles').voteEndsAt, '2027-01-01T07:59:00.000Z', 'Pacific pages end at their own 11:59pm');
  assert.equal(d.cycleVoteOver('2026-11', new Date('2026-11-29T00:00:00Z'), 'America/New_York'), true, 'a month with no 31st never has an open vote');
  assert.deepEqual([d.motionPassed(3, 2), d.motionPassed(2, 2), d.motionPassed(0, 0)], [true, false, false], 'more ✓ than ✗ passes; a tie does not');
  assert.equal(d.FIRST_MOTION_NUMBER, 301);
  // Salem 2026-12-30: 3 messages a minute, then a one-minute wait.
  const limiter = d.makeChatSendLimiter();
  const t0 = Date.parse('2026-12-30T12:00:00Z');
  assert.deepEqual([0, 10_000, 20_000].map(s => limiter.trySend(['u:9'], t0 + s).ok), [true, true, true], 'three in a minute');
  assert.deepEqual(limiter.trySend(['u:9'], t0 + 30_000), { ok: false, waitMs: 50_000 }, 'the 4th waits one minute from the 3rd');
  assert.equal(limiter.trySend(['u:9'], t0 + 79_999).ok, false);
  assert.equal(limiter.trySend(['u:9'], t0 + 80_000).ok, true, 'after the minute they can send again');
  assert.deepEqual([0, 61_000, 122_000].map(s => limiter.trySend(['u:8'], t0 + s).ok), [true, true, true]);
  assert.equal(limiter.trySend(['u:8'], t0 + 123_000).ok, true, 'three spread over more than a minute never trigger the wait');
  assert.equal(limiter.trySend(['u:7', 'c:a'], t0).ok, true);
  limiter.trySend(['u:7', 'c:a'], t0 + 1); limiter.trySend(['u:7', 'c:a'], t0 + 2);
  assert.equal(limiter.trySend(['u:7', 'c:b'], t0 + 3).ok, false, 'any waiting key stops the send (member across connections)');
  assert.equal(limiter.trySend(['u:6', 'c:b'], t0 + 4).ok, true, 'a refused try did not count against the other key');
  assert.equal(d.CHAT_SENDS_PER_MINUTE, 3);
});

test('chatrooms #01–#30 against a running API: today only, archive, dots, motions, Admin Hub', { timeout: 300000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-chatrooms-'));
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  let child = null;
  let errors = '';
  const clients = [];
  const start = async testNow => {
    const port = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET, UMINION_STORE_SYNC: 'off', UMINION_TEST_NOW: testNow, UMINION_CHAT_SEND_WAIT_MS: String(SEND_WAIT_MS), UMINION_CHAT_ARCHIVE_KEEP_DAYS: '3650',
      UMINION_CHAT_GUEST_WAIT_MS: '0' }; // 22.083: keep the sample days (7-day clean-up); guests' 5-minute slow mode off here, so this test still checks the 3-a-minute limit for visitors (chatrooms-22083 tests slow mode)
    child = spawn(process.execPath, ['--input-type=module', '-e', `const {startServer}=await import(${JSON.stringify(dist('index.js'))}); await startServer(${port});`],
      { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stderr.on('data', chunk => { errors = (errors + chunk.toString()).slice(-16000); });
    await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error(`API startup timed out: ${output}\n${errors}`)), 45000);
      child.stdout.on('data', chunk => { output = (output + chunk.toString()).slice(-8000); if (output.includes('API Server running')) { clearTimeout(timer); resolve(); } });
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`API exited ${code}: ${errors}`)); });
    });
    return `http://127.0.0.1:${port}`;
  };
  const stop = async () => {
    clients.splice(0).forEach(c => c.close());
    if (child && child.exitCode === null) { child.kill('SIGTERM'); await sleep(400); }
    child = null;
  };
  try {
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    const names = { 1: 'uadmin', 2: 'umember', 3: 'uthird', 4: 'ufourth', 5: 'ufifth' };
    for (const [id, name] of Object.entries(names)) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(Number(id), name, 'not-a-real-password');
    fixture.close();
    const initEnv = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env: initEnv });
    // The products table gets its store columns from the first start; then the store pictures and an old archive blob are put in and the
    // two one-time jobs are made to run again, as on the day this upgrade reaches a site that already has both.
    const prep = new Database(path.join(directory, 'database.sqlite'));
    // Store #05's pictures (the Mountain button's store) fill page #05's chat backgrounds ONCE; a trashed one and an empty one are skipped.
    const product = (name, store, image, trash = 0) => prep.prepare(`INSERT INTO MainHubUpgradeV001ForProducts (name, price, image_url, store_type, store_id, user_id, is_in_trash)
      VALUES (?, 10, ?, 'main', ?, 1, ?)`).run(name, image, store, trash);
    product('Shirt', 5, '/includesUserPictures/shirt.webp');
    product('Hat', 5, '/api/uploads/hat.png');
    product('Old', 5, '/api/uploads/old.png', 1);
    product('No picture', 5, null);
    product('Mug', 8, '/includesUserPictures/mug,2.webp');
    // The old archive: one JSON blob per room per day, members shown as "Anonymous" before 22.082.
    prep.exec(`CREATE TABLE IF NOT EXISTS chat_message_archives (id INTEGER PRIMARY KEY AUTOINCREMENT, room TEXT NOT NULL, archived_messages TEXT NOT NULL, archived_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
    prep.prepare('INSERT INTO chat_message_archives (room, archived_messages, archived_at) VALUES (?, ?, ?)').run('SisterUnion001NewEngland-chatroom-1', JSON.stringify([
      { id: 7, content: 'old named hello', room: 'SisterUnion001NewEngland-chatroom-1', user_id: 2, is_anonymous: 0, timestamp: '2026-12-01 15:00:00', anonymous_username: null },
      { id: 8, content: 'old secret hello', room: 'SisterUnion001NewEngland-chatroom-1', user_id: 3, is_anonymous: 1, timestamp: '2026-12-01 15:01:00', anonymous_username: 'Anonymous_abc123' },
    ]), '2026-12-02 05:00:00');
    prep.exec("DELETE FROM ChatInitMarkers; DELETE FROM ChatroomLooks; DELETE FROM ChatArchiveMessages;");
    prep.close();
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env: initEnv });

    let db = new Database(path.join(directory, 'database.sqlite'));
    db.prepare('UPDATE users SET is_high_high_high_admin = 1 WHERE id = 1').run();
    const look5 = db.prepare('SELECT * FROM ChatroomLooks WHERE page = 5').get();
    assert.deepEqual(JSON.parse(look5.bg1).sort(), ['/api/uploads/hat.png', '/includesUserPictures/shirt.webp'], 'store #05 pictures, no trashed or empty ones');
    assert.equal(look5.merge_mode, 'all', 'shown as one picture over the whole window (Salem: "treated as full page (all 1-4)")');
    assert.ok(db.prepare("SELECT 1 FROM ChatInitMarkers WHERE name = 'chatroom-backgrounds-v1'").get());
    const copied = db.prepare('SELECT content, username, is_anonymous, anonymous_username, local_day FROM ChatArchiveMessages ORDER BY id').all();
    assert.deepEqual(copied, [
      { content: 'old named hello', username: 'umember', is_anonymous: 0, anonymous_username: null, local_day: '2026-12-01' },
      { content: 'old secret hello', username: null, is_anonymous: 1, anonymous_username: 'Anonymous_abc123', local_day: '2026-12-01' },
    ], 'the old archive keeps names now; anonymous stays anonymous');
    // Messages: two from earlier days (one named, one anonymous) and 65 from "today" (the test's Dec 27, Eastern) in page #01 room 1.
    const room1 = 'SisterUnion001NewEngland-chatroom-1';
    const insert = db.prepare('INSERT INTO messages (content, room, user_id, is_anonymous, anonymous_username, timestamp) VALUES (?, ?, ?, ?, ?, ?)');
    insert.run('yesterday named', room1, 2, 0, null, '2026-12-26 20:00:00');
    insert.run('yesterday anon', room1, 3, 1, 'Anonymous_zzz999', '2026-12-26 21:00:00');
    insert.run('Pacific late evening', 'SisterUnion008NorthWest-chatroom-1', 2, 0, null, '2026-12-27 07:30:00'); // 11:30pm on the 26th in Pacific
    const todayBase = new Date('2026-12-27T06:00:00Z'); // 1:00am Eastern on the 27th
    for (let i = 1; i <= 65; i += 1) insert.run(`today ${i}`, room1, 2, 0, null, sqliteTime(new Date(todayBase.getTime() + i * 60_000)));
    db.close();

    // ---------- Day 1: Saturday, Dec 27, 10:00am Eastern (motions are on the table) ----------
    let base = await start('2026-12-27T15:00:00Z');
    const tokenFor = userId => jwt.sign({ userId, username: names[userId], tv: 0 }, SECRET, { expiresIn: '1h' });
    const call = (pathname, { user, method = 'GET', body, form } = {}) => fetch(base + pathname, {
      method,
      headers: { ...(user ? { Cookie: `token=${tokenFor(user)}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...(method !== 'GET' ? { Origin: base } : {}) },
      body: form || (body ? JSON.stringify(body) : undefined),
    });
    await sleep(800); // the sweeper's first run at start
    db = new Database(path.join(directory, 'database.sqlite'), { readonly: true });
    assert.equal(db.prepare('SELECT count(*) n FROM messages WHERE room = ?').get(room1).n, 65, 'yesterday moved out of today (C)');
    const moved = db.prepare("SELECT content, username, is_anonymous, anonymous_username, local_day FROM ChatArchiveMessages WHERE content LIKE 'yesterday%' ORDER BY id").all();
    assert.deepEqual(moved, [
      { content: 'yesterday named', username: 'umember', is_anonymous: 0, anonymous_username: null, local_day: '2026-12-26' },
      { content: 'yesterday anon', username: null, is_anonymous: 1, anonymous_username: 'Anonymous_zzz999', local_day: '2026-12-26' },
    ], 'the archive keeps the name (D)');
    assert.equal(db.prepare("SELECT local_day FROM ChatArchiveMessages WHERE content = 'Pacific late evening'").get()?.local_day, '2026-12-26', 'page #08 uses Pacific time (E)');
    db.close();

    const member = chatClient(base, tokenFor(2));
    const third = chatClient(base, tokenFor(3));
    const fourth = chatClient(base, tokenFor(4));
    const visitor = chatClient(base, null);
    clients.push(member, third, fourth, visitor);
    await Promise.all(clients.map(c => c.connected));
    member.emit('joinRoom', room1);
    await waitFor(() => member.last('loadMessages'), 'the first messages');
    const first = member.last('loadMessages');
    assert.equal(first.messages.length, 10, 'newest 10 of today (A)');
    assert.deepEqual([first.messages[0].content, first.messages[9].content, first.hasMore], ['today 56', 'today 65', true]);
    assert.match(first.messages[0].timestamp, /Z$/, 'times are sent as UTC');
    member.emit('loadPreviousMessages', { room: room1, beforeId: first.messages[0].id });
    await waitFor(() => member.last('loadedPreviousMessages'), 'View More');
    const more = member.last('loadedPreviousMessages');
    assert.deepEqual([more.messages.length, more.messages[0].content, more.messages[49].content, more.hasMore], [50, 'today 6', 'today 55', true], '50 more of today');
    member.emit('loadPreviousMessages', { room: room1, beforeId: more.messages[0].id });
    await waitFor(() => member.all('loadedPreviousMessages').length === 2, 'View More again');
    const rest = member.last('loadedPreviousMessages');
    assert.deepEqual([rest.messages.length, rest.messages[0].content, rest.hasMore], [5, 'today 1', false], 'today ends there; yesterday is NOT here');
    member.emit('loadArchivedMessages', { room: room1 });
    await waitFor(() => member.last('loadedArchivedMessages'), 'earlier days');
    const archive = member.last('loadedArchivedMessages');
    assert.deepEqual(archive.messages.map(m => [m.content, m.username, m.day]), [
      ['old named hello', 'umember', '2026-12-01'], ['old secret hello', 'Anonymous_abc123', '2026-12-01'],
      ['yesterday named', 'umember', '2026-12-26'], ['yesterday anon', 'Anonymous_zzz999', '2026-12-26'],
    ], 'earlier days, oldest first, with names (D, G)');
    assert.equal(archive.hasMore, false);

    // ---------- F: green dots ----------
    const dots = async user => (await call('/api/chat/unread-status', { user })).json();
    const before = await dots(4);
    assert.deepEqual(before.unread, [], 'a first look starts with everything read (no 30 old dots)');
    assert.equal(Object.keys(before.reads).length, 30);
    fourth.emit('watchChatDots');
    await sleep(200);
    member.emit('sendMessage', { room: room1, content: 'a new one', isAnonymous: false });
    await waitFor(() => fourth.last('chatPageActivity'), 'the dot note');
    assert.equal(fourth.last('chatPageActivity').page, 1);
    assert.equal(visitor.last('chatPageActivity'), undefined, 'a socket that does not watch the dots gets no note');
    assert.equal(member.all('chatroomUnreadNotification').length, 0, 'the old note to everyone is gone');
    assert.deepEqual((await dots(4)).unread, [1], 'page #01 lit for ufourth');
    const marked = await call('/api/chat/mark-as-read', { user: 4, method: 'POST', body: { chatroomNumber: 1 } });
    assert.equal(marked.status, 200);
    assert.deepEqual((await dots(4)).unread, [], 'opening it cleared the dot');
    assert.equal((await call('/api/chat/mark-as-read', { user: 4, method: 'POST', body: { chatroomNumber: 31 } })).status, 400);
    assert.equal((await call('/api/chat/unread-status')).status, 401);
    const activity = await (await call('/api/chat/page-activity')).json();
    assert.ok(activity.latest[1], 'visitors read the newest times');
    db = new Database(path.join(directory, 'database.sqlite'), { readonly: true });
    assert.equal(db.prepare('SELECT count(*) n FROM ChatPageReads WHERE user_id = 4').get().n, 30, 'never more than 30 rows per member');
    assert.equal(db.prepare('SELECT count(*) n FROM chatroom_unread_status').get().n, 0, 'the old table stays empty');
    db.close();

    // ---------- H: motions on the table (Dec 27) ----------
    const room7 = 'SisterUnion001NewEngland-chatroom-7';
    for (const c of [member, third, fourth]) c.emit('joinRoom', room7);
    await waitFor(() => member.all('loadMessages').some(m => m.room === room7), 'room 7');
    const refusal = async (client, payload) => {
      const count = client.all('error').length;
      client.emit('sendMessage', payload);
      await waitFor(() => client.all('error').length > count, 'a refusal');
      return client.last('error');
    };
    const pause = () => sleep(SEND_WAIT_MS + 200); // after 3 sends the chat makes you wait (a minute; 2.5 s here)
    assert.match((await refusal(member, { room: room1, content: 'x', isAnonymous: false, motion: { title: 'Wrong room' } })).message, /chatroom 7/);
    assert.match((await refusal(member, { room: room7, content: 'x', isAnonymous: true, motion: { title: 'Hidden' } })).message, /not posting anonymously/);
    assert.match((await refusal(member, { room: room7, content: 'x', isAnonymous: false, motion: { title: 'A title that is far too long' } })).message, /24 characters/);
    assert.match((await refusal(member, { room: room7, content: 'x', isAnonymous: false, motion: { title: '' } })).message, /title/);
    assert.match((await refusal(member, { room: room7, content: 'x'.repeat(10_001), isAnonymous: false, motion: { title: 'Long' } })).message, /10,000/);
    assert.match((await refusal(member, { room: room7, content: 'x'.repeat(2001), isAnonymous: false })).message, /2,000/, 'a normal message keeps 2,000');
    await pause(); // the refused tries above cost nothing; this only clears the 'a new one' send's minute
    member.emit('sendMessage', { room: room7, content: 'Fund a community fridge in every Sister Union.\nSecond line.', isAnonymous: false, motion: { title: 'Community fridges' } });
    await waitFor(() => third.all('receiveMessage').some(m => m.motionNumber), 'the motion message');
    const motionMessage = third.all('receiveMessage').find(m => m.motionNumber);
    assert.deepEqual([motionMessage.motionNumber, motionMessage.motionTitle, motionMessage.username], [301, 'Community fridges', 'umember'], 'Motion 301 is the first');
    await waitFor(() => third.last('motionsChanged'), 'everyone in room 7 reloads the lists');
    member.emit('sendMessage', { room: room7, content: 'Second motion text', isAnonymous: false, motion: { title: 'Free wifi' } });
    await waitFor(() => third.all('receiveMessage').filter(m => m.motionNumber).length === 2, 'Motion 302');
    // Cap (Salem 2026-12-30): 3 motions per member per month in this chatroom 7. 301 and 302 are 2 sends; a third send starts the wait.
    member.emit('sendMessage', { room: room7, content: 'Third motion text', isAnonymous: false, motion: { title: 'Bike racks' } });
    await waitFor(() => third.all('receiveMessage').filter(m => m.motionNumber).length === 3, 'Motion 303 (the third and last this month)');
    const capped = await refusal(member, { room: room7, content: 'Fourth', isAnonymous: false, motion: { title: 'One too many' } });
    assert.deepEqual([capped.code, /up to 3 motions/.test(capped.message)], ['motion-refused', true], 'a 4th motion this month is refused before the send count');
    let view = await (await call('/api/chat/motions/1', { user: 3 })).json();
    assert.equal(view.clock.phase, 'table');
    assert.deepEqual(view.onTable.map(m => m.number), [303, 302, 301], 'newest first on the table');
    assert.deepEqual(view.toVote, []);
    const m301 = view.onTable.find(m => m.number === 301);
    const approve = (id, user, step) => call(`/api/chat/motions/${id}/approve`, { user, method: 'POST', body: { step } });
    assert.equal((await approve(m301.id, 2, 1)).status, 403, 'the maker cannot approve their own motion');
    assert.equal((await approve(m301.id, 3, 2)).status, 409, 'the second checkmark waits for the first');
    assert.equal((await approve(m301.id, 3, 1)).status, 200, 'uthird gives the first approval');
    assert.equal((await approve(m301.id, 4, 1)).status, 409, 'only one first approval');
    assert.equal((await approve(m301.id, 3, 2)).status, 403, 'the same member cannot give both');
    assert.equal((await approve(m301.id, 2, 2)).status, 403);
    view = await (await approve(m301.id, 4, 2)).json();
    assert.deepEqual([view.onTable.map(m => m.number), view.toVote.map(m => m.number)], [[303, 302], [301]], '301 moved up to "Motions to Vote on"');
    assert.equal((await call(`/api/chat/motions/${m301.id}/vote`, { user: 3, method: 'POST', body: { vote: 1 } })).status, 409, 'no voting before the 31st');
    assert.equal((await call('/api/chat/motions/10', { user: 3 })).status, 400, 'page #10 has no chatroom 7');
    assert.equal((await call('/api/chat/motions/1')).status, 401);
    const m302 = view.onTable.find(m => m.number === 302);
    assert.equal((await approve(m302.id, 3, 1)).status, 200, '302 gets one approval only');

    // ---------- B: 3 messages a minute, then a one-minute wait ----------
    const fifth = chatClient(base, tokenFor(5));
    const fifthAgain = chatClient(base, tokenFor(5));
    clients.push(fifth, fifthAgain);
    await Promise.all([fifth.connected, fifthAgain.connected]);
    for (const c of [fifth, fifthAgain, visitor]) c.emit('joinRoom', room1);
    await waitFor(() => fifth.last('loadMessages') && fifthAgain.last('loadMessages'), 'room 1 for ufifth');
    const sent = c => c.all('receiveMessage').length;
    for (const n of [1, 2, 3]) fifth.emit('sendMessage', { room: room1, content: `fifth ${n}`, isAnonymous: false });
    await waitFor(() => fifthAgain.all('receiveMessage').filter(m => /^fifth \d$/.test(m.content)).length === 3, 'three sends go through');
    const tooFast = await refusal(fifth, { room: room1, content: 'fifth 4', isAnonymous: false });
    assert.equal(tooFast.code, 'too-fast');
    assert.ok(tooFast.waitMs > 0 && tooFast.waitMs <= SEND_WAIT_MS, `waits about one (shortened) minute: ${tooFast.waitMs}`);
    assert.match(tooFast.message, /3 messages a minute\. Please wait \d+ seconds?\./);
    assert.equal((await refusal(fifthAgain, { room: room1, content: 'other tab', isAnonymous: false })).code, 'too-fast', 'a second connection of the same member waits too');
    const beforeRetry = await refusal(fifth, { room: room1, content: 'again', isAnonymous: false });
    assert.ok(beforeRetry.waitMs <= tooFast.waitMs, 'refused tries never make the wait longer');
    for (const n of [1, 2, 3]) visitor.emit('sendMessage', { room: room1, content: `guest ${n}`, isAnonymous: true });
    await waitFor(() => fifthAgain.all('receiveMessage').filter(m => /^guest \d$/.test(m.content)).length === 3, 'a visitor sends three');
    assert.equal((await refusal(visitor, { room: room1, content: 'guest 4', isAnonymous: true })).code, 'too-fast', 'visitors wait too');
    await pause();
    const count = sent(fifthAgain);
    fifth.emit('sendMessage', { room: room1, content: 'after the wait', isAnonymous: false });
    await waitFor(() => sent(fifthAgain) > count && fifthAgain.last('receiveMessage').content === 'after the wait', 'after the minute they can send again');
    await stop();

    // ---------- Day 2: Thursday, Dec 31, 3:00pm Eastern (voting day) ----------
    base = await start('2026-12-31T20:00:00Z');
    view = await (await call('/api/chat/motions/1', { user: 5 })).json();
    assert.equal(view.clock.phase, 'vote');
    assert.deepEqual([view.onTable, view.voting.map(m => m.number), view.toVote.map(m => m.number)], [[], [301], [301]], '"Time To Vote!" replaces the table');
    assert.equal(view.voting[0].liveYes, undefined, 'members never see the tally');
    const vote = (user, value) => call(`/api/chat/motions/${m301.id}/vote`, { user, method: 'POST', body: { vote: value } });
    assert.equal((await vote(5, -1)).status, 200);
    assert.equal((await vote(5, 1)).status, 200, 'a member can change their vote');
    view = await (await vote(5, 1)).json();
    assert.equal(view.voting[0].myVote, 1);
    for (const [user, value] of [[3, 1], [4, -1], [2, 1]]) assert.equal((await vote(user, value)).status, 200);
    // Salem 2026-12-30: the maker (umember) votes on their own motion "Yes. Once." — it can't be changed.
    assert.equal((await vote(2, -1)).status, 409, 'the maker cannot change their vote on their own motion');
    const makerView = await (await call('/api/chat/motions/1', { user: 2 })).json();
    assert.deepEqual([makerView.voting[0].mine, makerView.voting[0].myVote, makerView.voting[0].locked], [true, 1, true]);
    assert.equal(view.voting[0].locked, false, 'other members can still change theirs');
    assert.equal((await call(`/api/chat/motions/${m302.id}/vote`, { user: 3, method: 'POST', body: { vote: 1 } })).status, 409, 'a motion that missed its approvals is not voted on');
    const owner = await (await call('/api/chat/motions/1', { user: 1 })).json();
    assert.deepEqual([owner.voting[0].liveYes, owner.voting[0].liveNo], [3, 1], 'user id 1 sees the live tally (each member once)');
    const refused = chatClient(base, tokenFor(2));
    clients.push(refused);
    await refused.connected;
    refused.emit('joinRoom', room7);
    await waitFor(() => refused.last('loadMessages'), 'room 7 on the 31st');
    const late = await new Promise(resolve => {
      const count = refused.all('error').length;
      refused.emit('sendMessage', { room: room7, content: 'A motion on the 31st', isAnonymous: false, motion: { title: 'Late one' } });
      waitFor(() => refused.all('error').length > count, 'the 31st refusal').then(() => resolve(refused.last('error')));
    });
    assert.match(late.message, /until the 30th ends/, 'Salem 2026-12-30: Make a Motion closes when voting begins');
    assert.equal(view.clock.makeOpen, false);
    await stop();

    // ---------- Day 3: Friday, Jan 1, 12:10am Eastern (the vote is over) ----------
    base = await start('2027-01-01T05:10:00Z');
    await sleep(800); // the minute sweeper's first run closes the vote
    view = await (await call('/api/chat/motions/1', { user: 3 })).json();
    assert.equal(view.clock.phase, 'closed');
    assert.deepEqual(view.results.motions.map(m => [m.number, m.yes, m.no, m.result]), [[301, 3, 1, 'passed']], 'the results replace the buttons');
    assert.equal(view.results.name, 'December 2026');
    assert.equal(view.clock.nextOpensAt, '2027-01-25T05:01:00.000Z', 'January has a 31st: next 25th');
    assert.equal((await call('/api/admin/motions', { user: 2 })).status, 403, 'only user id 1');
    const board = await (await call('/api/admin/motions', { user: 1 })).json();
    const december = board.cycles.find(c => c.cycle === '2026-12');
    const log301 = december.motions.find(m => m.number === 301);
    assert.deepEqual([log301.maker, log301.seconder, log301.thirder, log301.result, log301.yes, log301.no], ['umember', 'uthird', 'ufourth', 'passed', 3, 1]);
    assert.deepEqual(december.motions.filter(m => m.number !== 301).map(m => m.result), ['not-seconded', 'not-seconded'], '302 and 303 never reached the vote');
    assert.deepEqual(december.voters.map(v => v.username), ['umember', 'ufifth', 'ufourth', 'uthird'].sort(), 'who voted, never how');
    assert.ok(!JSON.stringify(december.voters).includes('vote'), 'no way of voting in the list');
    assert.deepEqual(board.mostMotions[0], { username: 'umember', count: 3 });
    assert.deepEqual(board.mostPassed, [{ username: 'umember', count: 1 }]);
    assert.deepEqual([board.totals.passed, board.totals.notSeconded, board.totals.open], [1, 2, 0]);

    // ---------- I.6: Admin Hub → 💬 Chatrooms ----------
    const look = await (await call('/api/chatroom-looks/5')).json();
    assert.equal(look.look.merge, 'all');
    assert.equal((await call('/api/admin/chatroom-looks', { user: 2 })).status, 403);
    const put = (body, user = 1) => call('/api/admin/chatroom-looks/5', { user, method: 'PUT', body });
    const good = { title: 'Central South Hall', roomTitles: { 7: 'Votes' }, bg1: ['/includesUserPictures/shirt.webp'], bg2: '', bg3: '/api/uploads/a.png', bg4: '', merge: '1and3' };
    assert.equal((await put(good, 2)).status, 403);
    for (const bad of ['javascript:alert(1).png', '//evil.example/a.png', '/a.png") ; x', 'https://evil.example/a.png', '/../secret.png', '/a.txt']) {
      assert.equal((await put({ ...good, bg1: [bad] })).status, 400, bad);
    }
    assert.equal((await put({ ...good, merge: 'sideways' })).status, 400);
    assert.equal((await put({ ...good, title: 'x'.repeat(61) })).status, 400);
    const saved = await (await put(good)).json();
    assert.deepEqual([saved.look.title, saved.look.roomTitles['7'], saved.look.bg1, saved.look.merge], ['Central South Hall', 'Votes', ['/includesUserPictures/shirt.webp'], '1and3']);
    const sharp = (await import('sharp')).default;
    const png = await sharp({ create: { width: 40, height: 30, channels: 3, background: '#2a6' } }).png().toBuffer();
    const upload = async (bytes, name, user = 1) => {
      const form = new FormData();
      form.append('picture', new Blob([bytes], { type: 'image/png' }), name);
      return call('/api/admin/chatroom-looks/picture', { user, method: 'POST', form });
    };
    const uploaded = await upload(png, 'bg.png');
    assert.equal(uploaded.status, 201, await uploaded.clone().text());
    assert.match((await uploaded.json()).url, /^\/api\/uploads\/chatroom-backgrounds\/[0-9a-f-]+\.png$/);
    assert.equal((await upload(Buffer.from('not a picture at all'), 'fake.png')).status, 400, 'a fake picture is refused');
    assert.equal((await upload(png, 'bg.png', 2)).status, 403);
    await stop();
    // A restart never fills the removed pictures back in (Salem: "it shouldnt happen again").
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env: initEnv });
    db = new Database(path.join(directory, 'database.sqlite'), { readonly: true });
    assert.deepEqual(JSON.parse(db.prepare('SELECT bg1 FROM ChatroomLooks WHERE page = 5').get().bg1), ['/includesUserPictures/shirt.webp']);
    assert.equal(db.prepare('SELECT count(*) n FROM ChatArchiveMessages WHERE content LIKE ?').get('old %').n, 2, 'the old archive was copied once, not again');
    db.close();
  } finally {
    await stop();
    await rm(directory, { recursive: true, force: true });
  }
});

test('the chat window, the hub and the Admin Hub carry the 22.082 pieces', async () => {
  const src = path.join(repo, 'includes', 'uhub', 'src');
  const chat = await readFile(path.join(src, 'features', 'uminion', 'MainUhubFeatureV001ForChatModal.tsx'), 'utf8');
  for (const piece of ['data-make-motion', 'data-post-anonymously', 'data-chat-more-options', 'data-chat-look="A"', 'data-chat-look="size-up"', 'data-chat-look="size-down"',
    'data-chat-look="T"', 'data-chat-look="palette"', 'data-chat-look="B"', 'data-chat-room-menu', 'data-chat-room-prev', 'data-chat-room-next', 'data-chat-archive-open',
    'data-chat-empty', '<ChatMotionsPanel', 'motion: { title }', 'data-chat-area="1"', 'data-chat-area="2"', 'data-chat-area="3"', 'data-chat-area="4"']) {
    assert.ok(chat.includes(piece), piece);
  }
  assert.ok(!chat.includes('setModalOptionPage'), 'the < > option pages are gone (Salem I.2)');
  assert.ok(chat.includes('{modalNumber === 10 && <div className="overflow-x-auto flex border-b'), 'only page #10 keeps its tab row (Salem I.5)');
  const panel = await readFile(path.join(src, 'features', 'uminion', 'ChatMotionsPanel.tsx'), 'utf8');
  for (const words of ['Motions to Vote on: (on the 31st:)', 'Motions on the Table:', 'Time To Vote!', '&lt;&lt;&lt;']) assert.ok(panel.includes(words), words);
  const hub = await readFile(path.join(src, 'features', 'profile', 'MainUhubFeatureV001ForMyProfileModal.tsx'), 'utf8');
  assert.ok(hub.includes("socket.emit('watchChatDots')") && !hub.includes("socket.on('chatroomUnreadNotification'"), 'the hub watches the dots; the old note is gone');
  assert.ok(hub.includes('[2, 4, 5, 6, 7].includes(chat.room)'), 'a shared link to chatroom 7 asks to log in');
  const admin = await readFile(path.join(src, 'features', 'profile', 'AdminHub.tsx'), 'utf8');
  assert.ok(admin.includes('data-admin-chatrooms>💬 Chatrooms</Button>') && admin.includes('data-admin-motions>🗳 Motions</Button>'));
  const css = await readFile(path.join(src, 'index.css'), 'utf8');
  assert.ok(css.includes('.uhub-root .uhub-chat-modal .uhub-chat-ink') && css.includes('calc(16px * var(--uhub-chat-scale, 1))'));
});
