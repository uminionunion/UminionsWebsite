// README 22.083 (MiiiiniPatchUpdate, Salem 2026-12-31) and README section 32: the chatrooms' third batch.
//   1. the pure rules (guests, links, /roll /flip, @mentions, hold words, copy-paste guard, safe-preview address checks, appeal replies,
//      the browser's personal-info warning) from dist/ and the browser's own chat-helpers.ts
//   2. the database helpers in this process, on a throwaway database (7-day archive clean-up, nightly archive copy, follow notices,
//      the pile-on count, one-use reply keys, a link preview fetched once with a fake site, the umiMail guard for closed appeals)
//   3. a running API (raw Socket.IO over WebSocket): room purposes, guests' slow mode and nudge, /roll, copy-paste, pictures, side threads,
//      @mentions + the notification Reply, hold words, raid lock, pile-on, report reasons + member history, follows, invite links, ban appeals,
//      Traffic → Chat, the passed-motions wall (user id 1 only; public route off)
// Build first: `npm run build` (the test runs dist/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, readdir } from 'node:fs/promises';
import { execFileSync, spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import zlib from 'node:zlib';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { after } from 'node:test';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, '..', 'includes', 'uhub', 'src');
const SECRET = 'chatrooms-22083-fixture-secret-that-is-long-enough';
const dist = file => pathToFileURL(path.join(root, 'dist', 'server', file)).href;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};

/** A database with the real schema (from seed/ and init-data.cjs) and members 1–6. */
function makeDatabase(directory) {
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
  seed.close();
  const names = { 1: 'uadmin', 2: 'umember', 3: 'uthird', 4: 'ufourth', 5: 'ufifth', 6: 'ubanned' };
  for (const [id, name] of Object.entries(names)) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(Number(id), name, 'not-a-real-password');
  fixture.close();
  execFileSync(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env: { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET } });
  return names;
}

// Tests 1 and 2 run in this process: the modules open the database named by DATA_DIRECTORY once, so both share one throwaway folder.
const shared = await mkdtemp(path.join(os.tmpdir(), 'uhub-22083-'));
makeDatabase(shared);
Object.assign(process.env, { DATA_DIRECTORY: shared, LOGS_DIRECTORY: shared, NODE_ENV: 'test', JWT_SECRET: SECRET, UMIMAIL_QUEUE: 'off' });
after(async () => { await rm(shared, { recursive: true, force: true }); });

// ---------------------------------------------------------------------------------------------------------------- 1. pure rules
test('chat rules: guests, links, /roll and /flip, mentions, hold words, copy-paste, safe previews, appeals, personal info', async () => {
  {
    const x = await import(dist('chat-extras.js'));
    assert.equal(x.GUEST_WAIT_MS, 300_000, 'guests: one message every 5 minutes');
    assert.equal(x.GUEST_MAX_CHARS, 1000, 'guests: half of 2,000 characters');
    for (const t of ['see https://x.example/a', 'www.scam.biz', 'go to cheap-stuff.com now', 'evil.ru/path']) assert.ok(x.hasLink(t), `link: ${t}`);
    for (const t of ['hello there', 'I am 5.5 ft', 'see you at 3.30', 'e.g. this']) assert.ok(!x.hasLink(t), `no link: ${t}`);
    assert.equal(x.firstUrl('look https://uminion.com/store?x=1). nice'), 'https://uminion.com/store?x=1');
    assert.equal(x.firstUrl('no link'), null);
    const fixed = (min, max) => max - 1; // the highest roll, so the lines are known
    assert.deepEqual(x.parseDiceCommand('/roll', fixed), { kind: 'roll', text: '🎲 rolled a d6: 6' });
    assert.deepEqual(x.parseDiceCommand('/roll d20', fixed), { kind: 'roll', text: '🎲 rolled a d20: 20' });
    assert.deepEqual(x.parseDiceCommand('/roll 3d6', fixed), { kind: 'roll', text: '🎲 rolled 3d6: 6 + 6 + 6 = 18' });
    assert.deepEqual(x.parseDiceCommand('/FLIP', (a, b) => 0), { kind: 'flip', text: '🪙 flipped a coin: Heads' });
    assert.ok('error' in x.parseDiceCommand('/roll 11d6') && 'error' in x.parseDiceCommand('/roll d1') && 'error' in x.parseDiceCommand('/roll dice'));
    assert.equal(x.parseDiceCommand('/rollercoaster'), null, 'another word is an ordinary message');
    assert.equal(x.parseDiceCommand('I will /roll later'), null, 'only a message that IS the command');
    for (let i = 0; i < 200; i += 1) { const r = x.parseDiceCommand('/roll d6'); const n = Number(r.text.split(': ')[1]); assert.ok(n >= 1 && n <= 6); }
    assert.deepEqual(x.findMentions('hi @uSalem and @uBob. also email a@umember.com and @notu and @uSalem'), ['usalem', 'ubob'], 'usernames start with u; e-mails are not tags');
    assert.equal(x.findMentions('@ua @ub @uc @ud @ue @uf @ug').length, 5, 'at most 5 a message');
    assert.equal(x.findHoldWord('This is a SCAM!', ['scam']), 'scam');
    assert.equal(x.findHoldWord('scampi for dinner', ['scam']), null, 'whole words for plain words');
    assert.equal(x.findHoldWord('free b1tcoin x2', ['b1tcoin x2']), 'b1tcoin x2', 'phrases match as parts');
    const guard = x.makeCopyPasteGuard();
    const t0 = 1_000_000;
    for (const [room, at] of [['r1', 0], ['r2', 30_000]]) { assert.equal(guard.check('u:9', room, 'Buy my stuff now!!', t0 + at).ok, true); guard.record('u:9', room, 'Buy my stuff now!!', t0 + at); }
    assert.equal(guard.check('u:9', 'r1', 'buy  MY stuff now!!', t0 + 40_000).ok, true, 'the same room again is not a third room');
    assert.deepEqual(guard.check('u:9', 'r3', 'Buy my stuff now!!', t0 + 60_000), { ok: false, waitMs: 100_000 }, 'a third room within 2 minutes: 100 seconds');
    assert.equal(guard.check('u:9', 'r4', 'something else entirely', t0 + 159_999).ok, false, 'no posting at all for 100 seconds');
    assert.equal(guard.check('u:9', 'r4', 'something else entirely', t0 + 160_000).ok, true);
    for (const room of ['a', 'b']) guard.record('u:8', room, 'Hello all', t0);
    assert.equal(guard.check('u:8', 'c', 'Hello all', t0 + 121_000).ok, true, 'older than 2 minutes does not count');
    for (const room of ['a', 'b']) guard.record('u:7', room, 'lol', t0);
    assert.equal(guard.check('u:7', 'c', 'lol', t0 + 1).ok, true, 'very short messages (under 6 characters) never trigger it');
    assert.equal(x.guestWait(['ga:1.2.3.4'], t0), 0);
    x.noteGuestPost(['gc:s1', 'ga:1.2.3.4'], t0);
    assert.equal(x.guestWait(['gc:s2', 'ga:1.2.3.4'], t0 + 60_000), 240_000, 'a new connection from the same address still waits');
    assert.equal(x.guestWait(['ga:1.2.3.4'], t0 + 300_000), 0);
    assert.equal(x.CHAT_ARCHIVE_KEEP_DAYS, 7, 'earlier days are kept 7 days (README 32.6 says how to change it)');
    assert.equal(x.DOWNVOTES_PER_PERSON_PER_DAY, 10);

    const p = await import(dist('chat-previews.js'));
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.5', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '224.0.0.1'])
      assert.ok(p.isPrivateAddress(ip), `private: ${ip}`);
    for (const ip of ['8.8.8.8', '104.16.1.1', '2606:4700::1111']) assert.ok(!p.isPrivateAddress(ip), `public: ${ip}`);
    for (const bad of ['http://example.com', 'https://127.0.0.1/', 'https://user:pw@example.com', 'https://example.com:8443/', 'https://localhost/', 'https://printer.local/', 'https://intranet/', 'ftp://example.com'])
      assert.equal(p.checkPreviewUrl(bad), null, `refused: ${bad}`);
    assert.equal(p.checkPreviewUrl('https://www.example.com/a#frag').toString(), 'https://www.example.com/a');
    const html = '<html><head><title>Plain</title><meta property="og:title" content="A &amp; B &lt;script&gt;"><meta property="og:image" content="/pic.png"><meta property="og:site_name" content="Example"></head></html>';
    const info = p.readPreviewHtml(html, new URL('https://example.com/page'));
    assert.deepEqual([info.title, info.site, info.image?.toString()], ['A & B script', 'Example', 'https://example.com/pic.png'], 'plain text only, picture made absolute');
    assert.equal(p.readPreviewHtml('<meta property="og:image" content="http://evil.test/x.png"><title>T</title>', new URL('https://example.com/')).image, null, 'an http picture is refused');

    const a = await import(dist('ban-appeals.js'));
    assert.equal(a.APPEAL_MAX, 1000);
    assert.equal(a.cleanAppeal('<b>hi</b>\u0007 there'), 'bhi/b there', 'control characters and < > removed');
    assert.equal(a.memberMayReply([]), false);
    assert.equal(a.memberMayReply([{ from: 'admin', text: 'why?', at: '' }]), true, 'a reply after each answer');
    assert.equal(a.memberMayReply([{ from: 'admin', text: 'why?', at: '' }, { from: 'member', text: 'because', at: '' }]), false, 'only one');

    // The browser's own helpers (chat-helpers.ts), turned into JavaScript the way the admin-help test does it.
    const ts = (await import('typescript')).default;
    const code = ts.transpileModule(await readFile(path.join(src, 'features', 'uminion', 'chat-helpers.ts'), 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
    const h = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
    assert.equal(h.looksPersonal('call me at (555) 123-4567'), 'phone');
    assert.equal(h.looksPersonal('my email is pat@example.com'), 'email');
    assert.equal(h.looksPersonal('I live at 42 Maple Street, come by'), 'address');
    assert.equal(h.looksPersonal('write me at uSalem@umiMail.com'), null, 'umiMail addresses are public on purpose');
    assert.equal(h.looksPersonal('the meeting is on 2026-12-31 at 7'), null);
    assert.equal(h.looksPersonal('we scored 3 goals'), null);
    assert.ok(h.hasLinkText('visit cheap.com') && !h.hasLinkText('hello'));
  }
});

// ---------------------------------------------------------------------------------------------------------------- 2. database helpers
test('chat database helpers: 7-day clean-up, nightly copy, follows, pile-on, reply keys, one preview fetch, closed appeals get no umiMail', { timeout: 120000 }, async () => {
  const directory = shared;
  {
    const x = await import(dist('chat-extras.js'));
    const p = await import(dist('chat-previews.js'));
    const { db } = await import(dist('db.js'));
    const raw = new Database(path.join(directory, 'database.sqlite'));
    const room = 'SisterUnion028Sports-chatroom-1';
    const now = Date.parse('2026-12-31T12:00:00Z');
    const old = d => new Date(now - d * 86_400_000).toISOString().replace('T', ' ').slice(0, 19);
    const archive = raw.prepare('INSERT INTO ChatArchiveMessages (original_id, room, user_id, username, content, is_anonymous, timestamp, local_day) VALUES (?,?,?,?,?,0,?,?)');
    archive.run(1, room, 2, 'umember', 'eight days old', old(8), '2026-12-23');
    archive.run(2, room, 2, 'umember', 'six days old', old(6), '2026-12-25');
    assert.equal(await x.purgeOldChat(now), 1, 'only the day older than 7 days goes');
    assert.deepEqual(raw.prepare('SELECT content FROM ChatArchiveMessages').all().map(r => r.content), ['six days old']);

    const copy = await x.nightlyArchiveCopy(Date.parse('2026-12-31T09:00:00Z'));
    assert.ok(copy && copy.endsWith('chat-archive-2026-12-31.json.gz'), 'after 3am Eastern the night copy is written into backups/');
    const rows = zlib.gunzipSync(fs.readFileSync(copy)).toString('utf8').split('\n').map(line => JSON.parse(line));
    assert.deepEqual(rows.map(r => r.content), ['six days old']);
    assert.equal(await x.nightlyArchiveCopy(Date.parse('2026-12-31T10:00:00Z')), null, 'once a night');
    assert.equal(await x.nightlyArchiveCopy(Date.parse('2027-01-01T06:00:00Z')), null, 'not before 3am Eastern (1am here)');
    for (let d = 1; d <= 16; d += 1) fs.writeFileSync(path.join(directory, 'backups', `chat-archive-2026-11-${String(d).padStart(2, '0')}.json.gz`), 'x');
    await x.nightlyArchiveCopy(Date.parse('2027-01-01T09:00:00Z'));
    assert.equal((await readdir(path.join(directory, 'backups'))).filter(n => n.startsWith('chat-archive-')).length, 14, 'the newest 14 copies are kept');

    // Follows: no phone → one umiMail ("12 new messages in #28 …"), then not again within the hour.
    raw.prepare('INSERT INTO ChatRoomFollows (user_id, room, created_at, notified_at) VALUES (3, ?, ?, ?)').run(room, '2026-12-31T00:00:00.000Z', '2026-12-31T00:00:00.000Z');
    const msg = raw.prepare('INSERT INTO messages (content, room, user_id, is_anonymous, timestamp) VALUES (?, ?, ?, 0, ?)');
    for (let i = 0; i < 12; i += 1) msg.run(`m${i}`, room, 2, '2026-12-31 01:00:00');
    msg.run('my own', room, 3, '2026-12-31 01:00:00');
    assert.equal(await x.runFollowNotices(now), 1);
    await sleep(200);
    const mail = raw.prepare("SELECT subject, link FROM UmiMail WHERE owner_id = 3").all();
    assert.equal(mail.length, 1);
    assert.match(mail[0].subject, /^12 new messages in #28 Sports, Chatroom 1$/, 'their own message is not counted');
    assert.equal(mail[0].link, '/?uhubchat=28-1');
    assert.equal(await x.runFollowNotices(now + 60_000), 0, 'at most once an hour');
    // 22.084 (Salem): members with the app get the umiMail too, with no once-a-day limit; two switches (phone, umiMail).
    assert.deepEqual(await x.followSettingsFor(3), { phone: true, umimail: true }, 'both switches start on');
    raw.prepare("INSERT INTO PushDevices (user_id, token, platform, created_at, last_seen_at) VALUES (3, 'tok-22084', 'android', ?, ?)").run('2026-12-31T00:00:00.000Z', '2026-12-31T00:00:00.000Z');
    for (let i = 0; i < 3; i += 1) msg.run(`later${i}`, room, 2, '2026-12-31 12:30:00');
    const { pushCounts } = await import(dist('push.js'));
    const buzzesBefore = pushCounts.skippedNoKeys; // no phone keys in tests, so each buzz that would go out is counted here
    assert.equal(await x.runFollowNotices(now + 61 * 60_000), 1);
    await sleep(300);
    assert.equal(pushCounts.skippedNoKeys - buzzesBefore, 1, 'one buzz (the follow note), not a second one for its umiMail (Salem: skip it)');
    assert.equal(raw.prepare("SELECT no_phone FROM UmiMailQueue ORDER BY id DESC").get().no_phone, 1, 'the follow umiMail is queued without its buzz');
    assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM UmiMail WHERE owner_id = 3").get().n, 2, 'a phone owner gets the umiMail too, and the same day');
    assert.match(raw.prepare("SELECT subject FROM UmiMail WHERE owner_id = 3 ORDER BY id DESC").get().subject, /^3 new messages in #28 Sports, Chatroom 1$/);
    raw.prepare('INSERT INTO ChatFollowSettings (user_id, mail_on, updated_at) VALUES (3, 0, ?)').run('2026-12-31T00:00:00.000Z');
    raw.prepare('INSERT INTO PushPreferences (user_id, chat_follows) VALUES (3, 0)').run();
    assert.deepEqual(await x.followSettingsFor(3), { phone: false, umimail: false });
    msg.run('quiet', room, 2, '2026-12-31 13:30:00');
    assert.equal(await x.runFollowNotices(now + 122 * 60_000), 0, 'both switches off: nothing is sent');
    await sleep(200);
    assert.equal(raw.prepare("SELECT COUNT(*) AS n FROM UmiMail WHERE owner_id = 3").get().n, 2);
    raw.prepare('UPDATE ChatFollowSettings SET mail_on = 1 WHERE user_id = 3').run();
    assert.equal(await x.runFollowNotices(now + 123 * 60_000), 1, 'turning the umiMail switch back on sends the waiting count');
    await sleep(200);
    assert.match(raw.prepare("SELECT subject FROM UmiMail WHERE owner_id = 3 ORDER BY id DESC").get().subject, /^1 new message in /);
    raw.prepare('DELETE FROM PushDevices WHERE user_id = 3').run();

    // Pile-on: the 11th thumbs-down on the same person in a day is refused; another day starts again.
    for (let i = 0; i < 10; i += 1) assert.equal(await x.takeDownvote(4, 'u:2', '2026-12-31'), true);
    assert.equal(await x.takeDownvote(4, 'u:2', '2026-12-31'), false);
    assert.equal(await x.takeDownvote(4, 'u:3', '2026-12-31'), true, 'another person is counted apart');
    assert.equal(await x.takeDownvote(4, 'u:2', '2027-01-01'), true);

    // Reply keys: one use, the right member and room.
    const token = await x.makeReplyToken(4, room, 7);
    assert.deepEqual(await x.useReplyToken(token), { userId: 4, room, messageId: 7 });
    assert.equal(await x.useReplyToken(token), null, 'used once');
    assert.equal(await x.useReplyToken('short'), null);

    // A link preview is fetched once, with every DNS answer checked; a private answer is refused and remembered.
    let fetches = 0;
    p.setPreviewLookupForTests(async host => (host === 'inside.example' ? ['10.0.0.5'] : ['93.184.216.34']));
    p.setPreviewFetchForTests(async (url) => {
      fetches += 1;
      if (url.pathname === '/pic.png') return { status: 200, type: 'image/png', location: null, body: await (await import('sharp')).default({ create: { width: 400, height: 300, channels: 3, background: '#2a6' } }).png().toBuffer() };
      if (url.pathname === '/go') return { status: 302, type: 'text/html', location: 'https://inside.example/secret', body: Buffer.alloc(0) };
      return { status: 200, type: 'text/html; charset=utf-8', location: null, body: Buffer.from('<title>Union Store</title><meta property="og:image" content="/pic.png">') };
    });
    const first = await p.linkPreview('https://shop.example/item');
    assert.deepEqual([first.title, first.site], ['Union Store', 'shop.example']);
    assert.match(first.image, /^\/api\/uploads\/link-previews\/[0-9a-f]{32}\.webp$/, 'the picture is re-saved here as WebP');
    assert.ok(fs.existsSync(path.join(directory, 'uploads', 'link-previews', path.basename(first.image))));
    const fetchesAfterFirst = fetches;
    assert.deepEqual(await p.linkPreview('https://shop.example/item'), first);
    assert.equal(fetches, fetchesAfterFirst, 'fetched once');
    assert.equal(await p.linkPreview('https://inside.example/'), null, 'a host that points inside is never fetched');
    assert.equal(await p.linkPreview('https://shop.example/go'), null, 'a redirect to an inside address is refused');
    assert.equal(await p.linkPreview('http://shop.example/'), null, 'http is refused');

    // Keep PermaBan closes umiMail both ways for that account.
    raw.prepare('UPDATE users SET ban_appeal_blocked = 1 WHERE id = 6').run();
    const q = await import(dist('umimail-queue.js'));
    assert.equal(await q.queueUmiMail({ kind: 'mail', fromUserId: 6, toUserIds: [1], subject: 's', body: 'b' }), 0, 'they send nothing');
    assert.equal(await q.queueUmiMail({ kind: 'notice', fromUserId: null, toUserIds: [6, 5], subject: 'Hi <b>', body: 'x\u0007y' }), 1, 'they get nothing; others do');
    await sleep(200);
    assert.deepEqual(raw.prepare('SELECT subject, body FROM UmiMail WHERE owner_id = 5').get(), { subject: 'Hi b', body: 'xy' }, 'every umiMail is cleaned');
    raw.close();
    await db.destroy();
  }
});

// ---------------------------------------------------------------------------------------------------------------- 3. a running API
function chatClient(base, token) {
  const events = [];
  const ws = new WebSocket(`${base.replace('http', 'ws')}/socket.io/?EIO=4&transport=websocket`, { headers: { 'X-Forwarded-For': `203.0.113.${Math.floor(Math.random() * 200) + 1}` } });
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

test('chatrooms batch 3 against a running API', { timeout: 300000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22083-api-'));
  let child = null;
  let errors = '';
  const clients = [];
  try {
    const names = makeDatabase(directory);
    const prep = new Database(path.join(directory, 'database.sqlite'));
    prep.prepare('UPDATE users SET is_high_high_high_admin = 1 WHERE id = 1').run();
    prep.close();
    const port = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET, UMINION_STORE_SYNC: 'off',
      UMINION_TEST_NOW: '2026-12-27T15:00:00Z', UMINION_CHAT_SEND_WAIT_MS: '1500', UMINION_CHAT_GUEST_WAIT_MS: '1500', UMINION_CHAT_COPY_BLOCK_MS: '1500',
      UMINION_CHAT_ARCHIVE_KEEP_DAYS: '3650', UMIMAIL_QUEUE: 'off' };
    child = spawn(process.execPath, ['--input-type=module', '-e', `const {startServer}=await import(${JSON.stringify(dist('index.js'))}); await startServer(${port});`],
      { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stderr.on('data', chunk => { errors = (errors + chunk.toString()).slice(-16000); });
    await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error(`API startup timed out: ${output}\n${errors}`)), 45000);
      child.stdout.on('data', chunk => { output = (output + chunk.toString()).slice(-8000); if (output.includes('API Server running')) { clearTimeout(timer); resolve(); } });
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`API exited ${code}: ${errors}`)); });
    });
    const base = `http://127.0.0.1:${port}`;
    const tokenFor = userId => jwt.sign({ userId, username: names[userId], tv: 0 }, SECRET, { expiresIn: '1h' });
    const call = (pathname, { user, method = 'GET', body, form, headers = {} } = {}) => fetch(base + pathname, {
      method,
      headers: { ...(user ? { Cookie: `token=${tokenFor(user)}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...(method !== 'GET' ? { Origin: base } : {}), ...headers },
      body: form || (body ? JSON.stringify(body) : undefined),
    });
    const db = () => new Database(path.join(directory, 'database.sqlite'), { readonly: true });
    const room1 = 'SisterUnion001NewEngland-chatroom-1';
    const room2 = 'SisterUnion001NewEngland-chatroom-2';
    const room4 = 'SisterUnion001NewEngland-chatroom-4';

    // ---------- 1. a name and purpose for every room (user id 1) ----------
    const looks = await (await call('/api/admin/chatroom-looks', { user: 1 })).json();
    const look1 = looks.looks.find(l => l.page === 1);
    const put = (user, roomDescriptions) => call('/api/admin/chatroom-looks/1', { user, method: 'PUT', body: { ...look1, roomTitles: { 4: 'Union Talk' }, roomDescriptions } });
    assert.equal((await put(2, { 4: 'x' })).status, 403, 'only user id 1');
    assert.equal((await put(1, { 4: 'y'.repeat(301) })).status, 400, 'up to 300 characters');
    const saved = await (await put(1, { 4: 'Buy, Sell, Trade', 9: 'ignored' })).json();
    assert.deepEqual([saved.look.roomTitles, saved.look.roomDescriptions], [{ 4: 'Union Talk' }, { 4: 'Buy, Sell, Trade' }]);
    assert.deepEqual((await (await call('/api/chatroom-looks/1')).json()).look?.roomDescriptions ?? (await (await call('/api/chatroom-looks/1')).json()).roomDescriptions, { 4: 'Buy, Sell, Trade' }, 'everyone reads it');

    const member = chatClient(base, tokenFor(2));
    const third = chatClient(base, tokenFor(3));
    const fourth = chatClient(base, tokenFor(4));
    const visitor = chatClient(base, null);
    clients.push(member, third, fourth, visitor);
    await Promise.all(clients.map(c => c.connected));
    for (const c of clients) c.emit('joinRoom', room1);
    await waitFor(() => clients.every(c => c.last('loadMessages')), 'everyone in room 1');
    assert.equal(visitor.last('roomRules').guest, true);
    assert.equal(visitor.last('roomRules').guestMaxChars, 1000);
    assert.equal(member.last('roomRules').guest, false);

    // ---------- 6 + 11. guests: no links, no pictures, half the length, one message every few minutes, the nudge ----------
    const errorsOf = c => c.all('error');
    visitor.emit('sendMessage', { room: room1, content: 'visit cheap-stuff.com', isAnonymous: true });
    visitor.emit('sendMessage', { room: room1, content: 'x'.repeat(1001), isAnonymous: true });
    visitor.emit('sendMessage', { room: room1, content: 'look', isAnonymous: true, pictureId: 1 });
    await waitFor(() => errorsOf(visitor).length >= 3, 'three refusals');
    assert.deepEqual(errorsOf(visitor).map(e => e.code), ['guest-link', 'guest-length', 'guest-picture']);
    visitor.emit('sendMessage', { room: room1, content: 'hello from a guest', isAnonymous: true });
    await waitFor(() => member.all('receiveMessage').some(m => m.content === 'hello from a guest'), "the guest's message");
    await waitFor(() => visitor.last('guestNudge'), 'the Sign Up nudge');
    visitor.emit('sendMessage', { room: room1, content: 'second guest message', isAnonymous: true });
    await waitFor(() => errorsOf(visitor).some(e => e.code === 'guest-wait'), 'slow mode');
    assert.ok(errorsOf(visitor).find(e => e.code === 'guest-wait').message.includes('one message every 5 minutes'));
    await sleep(1600);
    visitor.emit('sendMessage', { room: room1, content: 'after the wait', isAnonymous: true });
    await waitFor(() => member.all('receiveMessage').some(m => m.content === 'after the wait'), 'a guest after the wait');
    assert.equal(visitor.all('guestNudge').length, 1, 'the nudge comes once');

    // ---------- 12. /roll and /flip: made by the server ----------
    member.emit('sendMessage', { room: room1, content: '/roll d20', isAnonymous: false });
    await waitFor(() => member.all('receiveMessage').some(m => m.system === 'roll'), 'the roll');
    const roll = member.all('receiveMessage').find(m => m.system === 'roll');
    assert.match(roll.content, /^🎲 rolled a d20: (\d|1\d|20)$/);
    member.emit('sendMessage', { room: room1, content: '🎲 rolled a d20: 20', isAnonymous: false });
    await waitFor(() => member.all('receiveMessage').some(m => m.content === '🎲 rolled a d20: 20' && !m.system), 'a typed copy');
    member.emit('sendMessage', { room: room1, content: '/roll 50d6', isAnonymous: false });
    await waitFor(() => errorsOf(member).some(e => /up to 10 dice/.test(e.message)), 'a bad roll');
    let d = db();
    assert.equal(d.prepare("SELECT count(*) n FROM messages WHERE system_kind = 'roll'").get().n, 1, 'only the server writes system lines');
    d.close();
    await sleep(1600); // the 3-a-minute wait (1.5 s here)

    // ---------- 17. copy-paste guard ----------
    const spam = 'Cheap union shirts, ask me';
    third.emit('joinRoom', room2); third.emit('joinRoom', room4);
    await sleep(300);
    third.emit('sendMessage', { room: room1, content: spam, isAnonymous: false });
    third.emit('sendMessage', { room: room2, content: spam, isAnonymous: false });
    await waitFor(() => third.all('receiveMessage').filter(m => m.content === spam).length >= 2, 'two rooms');
    third.emit('sendMessage', { room: room4, content: spam, isAnonymous: false });
    await waitFor(() => errorsOf(third).some(e => e.code === 'copy-paste'), 'the copy-paste guard');
    third.emit('sendMessage', { room: room1, content: 'something different', isAnonymous: false });
    await waitFor(() => errorsOf(third).filter(e => e.code === 'copy-paste').length >= 2, 'no posting during the wait');
    await sleep(1700);

    // ---------- 4. one picture per message ----------
    const sharp = (await import('sharp')).default;
    const png = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#c33' } }).png().toBuffer();
    const pictureForm = () => { const f = new FormData(); f.append('picture', new Blob([png], { type: 'image/png' }), 'p.png'); return f; };
    assert.equal((await call('/api/chat/picture', { method: 'POST', form: pictureForm() })).status, 401, 'members only');
    const twoForm = new FormData(); twoForm.append('picture', new Blob([png], { type: 'image/png' }), 'a.png'); twoForm.append('picture', new Blob([png], { type: 'image/png' }), 'b.png');
    assert.equal((await call('/api/chat/picture', { user: 4, method: 'POST', form: twoForm })).status, 400, 'one picture at a time');
    const fakeForm = new FormData(); fakeForm.append('picture', new Blob([Buffer.from('<?php echo 1; ?>')], { type: 'image/png' }), 'x.png');
    assert.equal((await call('/api/chat/picture', { user: 4, method: 'POST', form: fakeForm })).status, 400, 'not a real picture');
    const up = await (await call('/api/chat/picture', { user: 4, method: 'POST', form: pictureForm() })).json();
    assert.ok(up.pictureId > 0 && up.url.startsWith('/api/uploads/chat-pictures/'));
    assert.ok(fs.existsSync(path.join(directory, 'uploads', 'chat-pictures', path.basename(up.url))), 'saved (re-saved by safe-picture.ts) under uploads/chat-pictures (served by the production API)');
    member.emit('sendMessage', { room: room1, content: 'stealing it', isAnonymous: false, pictureId: up.pictureId });
    await waitFor(() => errorsOf(member).some(e => e.code === 'picture-gone'), "someone else's picture");
    fourth.emit('sendMessage', { room: room1, content: 'our banner', isAnonymous: false, pictureId: up.pictureId });
    await waitFor(() => member.all('receiveMessage').some(m => m.content === 'our banner'), 'the picture message');
    assert.equal(member.all('receiveMessage').find(m => m.content === 'our banner').picture, up.url);
    fourth.emit('sendMessage', { room: room1, content: 'again', isAnonymous: false, pictureId: up.pictureId });
    await waitFor(() => errorsOf(fourth).some(e => e.code === 'picture-gone'), 'a picture is used once');

    // ---------- 8. side threads ----------
    const parent = member.all('receiveMessage').find(m => m.content === 'our banner');
    fourth.emit('sendMessage', { room: room1, content: 'thread reply 1', isAnonymous: false, threadParentId: parent.id });
    await waitFor(() => member.last('threadCount')?.id === parent.id, 'the thread count');
    assert.equal(member.last('threadCount').count, 1);
    assert.equal(member.all('receiveMessage').find(m => m.content === 'thread reply 1').threadParentId, parent.id);
    member.emit('loadThread', { room: room1, parentId: parent.id });
    await waitFor(() => member.last('loadedThread'), 'the thread');
    assert.deepEqual(member.last('loadedThread').messages.map(m => m.content), ['thread reply 1']);
    const rejoin = chatClient(base, tokenFor(5)); clients.push(rejoin); await rejoin.connected;
    rejoin.emit('joinRoom', room1);
    await waitFor(() => rejoin.last('loadMessages'), 'room 1 again');
    const shown = rejoin.last('loadMessages').messages;
    assert.ok(!shown.some(m => m.content === 'thread reply 1'), 'thread replies show only in their thread');
    assert.equal(shown.find(m => m.id === parent.id).threadCount, 1, '"1 reply" under the message');
    await sleep(1600);

    // ---------- 2 + 22. @mentions → a notification with a one-use Reply key; the Reply posts as that member ----------
    member.emit('sendMessage', { room: room1, content: 'hey @ufourth look at this', isAnonymous: false });
    await waitFor(() => { const x = db(); const n = x.prepare('SELECT count(*) n FROM ChatReplyTokens WHERE user_id = 4').get().n; x.close(); return n > 0; }, 'the mention key');
    d = db();
    const key = d.prepare('SELECT token, room FROM ChatReplyTokens WHERE user_id = 4').get();
    d.close();
    assert.equal(key.room, room1);
    assert.equal((await call('/api/chat/notification-reply', { method: 'POST', body: { token: 'not-a-real-token-at-all-xx', text: 'hi' } })).status, 403);
    assert.equal((await call('/api/chat/notification-reply', { method: 'POST', body: { token: key.token, text: 'replied from my lock screen' } })).status, 201);
    await waitFor(() => member.all('receiveMessage').some(m => m.content === 'replied from my lock screen' && m.username === 'ufourth'), 'the lock-screen reply');
    assert.equal((await call('/api/chat/notification-reply', { method: 'POST', body: { token: key.token, text: 'twice' } })).status, 403, 'one use');
    await sleep(1600);

    // ---------- 16. hold words ----------
    assert.equal((await call('/api/admin/chat-safety/hold-words', { user: 2, method: 'POST', body: { word: 'scamword' } })).status, 403);
    assert.equal((await call('/api/admin/chat-safety/hold-words', { user: 1, method: 'POST', body: { word: 'ScamWord' } })).status, 201);
    await sleep(100);
    member.emit('sendMessage', { room: room1, content: 'this is a scamword offer', isAnonymous: false });
    await waitFor(() => member.last('messageHeld'), 'held');
    assert.ok(!fourth.all('receiveMessage').some(m => m.content === 'this is a scamword offer'), 'not shown');
    const safety = await (await call('/api/admin/chat-safety', { user: 1 })).json();
    assert.deepEqual(safety.holdWords.map(w => w.word), ['scamword']);
    const heldRow = safety.held.find(h => h.content === 'this is a scamword offer');
    assert.equal(heldRow.word, 'scamword');
    assert.equal((await call(`/api/admin/chat-safety/held/${heldRow.id}/release`, { user: 1, method: 'POST' })).status, 200);
    await waitFor(() => fourth.all('receiveMessage').some(m => m.content === 'this is a scamword offer'), 'let through');
    assert.equal((await call(`/api/admin/chat-safety/held/${heldRow.id}/release`, { user: 1, method: 'POST' })).status, 404, 'once');
    assert.equal((await call('/api/admin/chat-safety/hold-words', { user: 1, method: 'DELETE', body: { word: 'scamword' } })).status, 200);
    await sleep(1600);

    // ---------- 15. raid lock ----------
    assert.equal((await call('/api/admin/chat-safety/raid-lock', { user: 1, method: 'POST', body: { room: room1, minutes: 20 } })).status, 400, '15 minutes or 3 hours');
    assert.equal((await call('/api/admin/chat-safety/raid-lock', { user: 1, method: 'POST', body: { room: room1, minutes: 15 } })).status, 200);
    const late = chatClient(base, null); clients.push(late); await late.connected;
    late.emit('joinRoom', room1);
    await waitFor(() => late.all('error').some(e => e.code === 'raid-locked'), 'members-only');
    assert.equal(late.last('loadMessages'), undefined);
    visitor.emit('sendMessage', { room: room1, content: 'guest during the lock', isAnonymous: true });
    await waitFor(() => errorsOf(visitor).some(e => e.code === 'raid-locked'), 'a guest inside cannot write either');
    const memberJoin = chatClient(base, tokenFor(5)); clients.push(memberJoin); await memberJoin.connected;
    memberJoin.emit('joinRoom', room1);
    await waitFor(() => memberJoin.last('loadMessages'), 'members still come in');
    await call('/api/admin/chat-safety/raid-lock', { user: 1, method: 'POST', body: { room: room1, minutes: 0 } });
    late.emit('joinRoom', room1);
    await waitFor(() => late.last('loadMessages'), 'open again');

    // ---------- 18. pile-on limit ----------
    const prep2 = new Database(path.join(directory, 'database.sqlite'));
    const ids = [];
    for (let i = 0; i < 11; i += 1) ids.push(Number(prep2.prepare('INSERT INTO messages (content, room, user_id, is_anonymous) VALUES (?, ?, 2, 0)').run(`target ${i}`, room1).lastInsertRowid));
    prep2.close();
    for (const id of ids.slice(0, 10)) fourth.emit('voteMessage', { messageId: id, vote: -1 });
    await waitFor(() => fourth.all('myMessageVote').length >= 10, 'ten thumbs-down');
    fourth.emit('voteMessage', { messageId: ids[10], vote: -1 });
    await waitFor(() => errorsOf(fourth).some(e => e.code === 'pile-on'), 'the 11th is refused');
    fourth.emit('voteMessage', { messageId: ids[10], vote: 1 });
    await waitFor(() => fourth.all('myMessageVote').length >= 11, 'a thumbs-up still works');

    // ---------- 13 + 19. report reasons (one tap) and member history (user id 1 only) ----------
    const reported = await call('/api/friends/report', { user: 3, method: 'POST', body: { context: 'chat', messageId: ids[0], reasonKind: 'spam' } });
    assert.equal(reported.status, 201, 'one tap, no words needed');
    assert.equal((await call('/api/friends/report', { user: 3, method: 'POST', body: { context: 'chat', messageId: ids[1], reasonKind: 'other' } })).status, 400, '"Other" needs a few words');
    const list = await (await call('/api/friends/admin/reports?group=chat', { user: 1 })).json();
    const report = list.reports.find(r => r.evidence?.messageId === ids[0]);
    assert.deepEqual([report.reason_kind, report.reason], ['spam', 'Spam']);
    assert.ok(report.history && report.history.totalReports >= 1, 'user id 1 sees the history');
    const promoted = new Database(path.join(directory, 'database.sqlite'));
    promoted.prepare('UPDATE users SET is_high_high_high_admin = 1 WHERE id = 5').run();
    promoted.close();
    await sleep(300);
    const other = await (await call('/api/friends/admin/reports?group=chat', { user: 5 })).json();
    assert.equal(other.reports.find(r => r.id === report.id).history, undefined, 'another top admin does not');

    // 22.084 (Salem: "Modify it in button 9999 too"): the Terms page holds the CHAT ROOMS paragraph after start-up.
    const terms = await (await call('/api/site-pages/terms')).json();
    assert.ok(terms.content.includes('CHAT ROOMS (uHome-Hub chatrooms #01–#30):'), 'the Terms page (button 9999) carries the chat rooms paragraph');
    assert.equal(terms.lastUpdated, 'December 31, 2026');
    // ---------- 3. follow a room ----------
    assert.equal((await call('/api/chat/follows', { user: 3, method: 'POST', body: { room: 'not-a-room' } })).status, 400);
    assert.deepEqual(await (await call('/api/chat/follows', { user: 3, method: 'POST', body: { room: room1 } })).json(), { following: true });
    assert.deepEqual((await (await call('/api/chat/follows', { user: 3 })).json()).rooms, [room1]);
    assert.deepEqual(await (await call('/api/chat/follows', { user: 3, method: 'POST', body: { room: room1, follow: false } })).json(), { following: false });
    // 22.084: Settings → Followed chat rooms (two switches; members only).
    assert.equal((await call('/api/chat/follows/settings')).status, 401);
    assert.deepEqual(await (await call('/api/chat/follows/settings', { user: 3 })).json(), { phone: true, umimail: true });
    assert.deepEqual(await (await call('/api/chat/follows/settings', { user: 3, method: 'PUT', body: { umimail: false } })).json(), { phone: true, umimail: false });
    assert.deepEqual(await (await call('/api/chat/follows/settings', { user: 3, method: 'PUT', body: { phone: false } })).json(), { phone: false, umimail: false });
    assert.equal((await (await call('/api/push/preferences', { user: 3 })).json()).chat_follows, false, 'the phone switch is the same one as Phone notifications');
    assert.deepEqual(await (await call('/api/chat/follows/settings', { user: 3, method: 'PUT', body: { phone: true, umimail: true } })).json(), { phone: true, umimail: true });

    // ---------- 26. invite links for member-made rooms ----------
    const made = await (await call('/api/chatrooms', { user: 2, method: 'POST', body: { title: 'Secret Garden Club' } })).json();
    assert.equal((await call(`/api/chatrooms/${made.id}/invites`, { user: 3, method: 'POST', body: { hours: 24 } })).status, 403, "only the room's maker");
    assert.equal((await call(`/api/chatrooms/${made.id}/invites`, { user: 2, method: 'POST', body: { hours: 5 } })).status, 400);
    const invite = await (await call(`/api/chatrooms/${made.id}/invites`, { user: 2, method: 'POST', body: { hours: 24 } })).json();
    assert.ok(invite.link.startsWith('/?uhubinvite='));
    const roomList = (await (await call('/api/chatrooms', { user: 3 })).json()).rooms.find(r => r.id === made.id);
    assert.deepEqual([roomList.isPrivate, roomList.mayEnter], [true, false], 'a link makes it invite-only');
    const outsider = chatClient(base, tokenFor(3)); clients.push(outsider); await outsider.connected;
    outsider.emit('joinRoom', `userroom-${made.id}`);
    await waitFor(() => outsider.all('error').some(e => /invite-only/.test(e.message)), 'invite-only');
    assert.deepEqual(await (await call(`/api/chatrooms/invites/${invite.token}/join`, { user: 3, method: 'POST' })).json(), { room: { id: made.id, title: 'Secret Garden Club' }, chat: `u${made.id}` });
    outsider.emit('joinRoom', `userroom-${made.id}`);
    await waitFor(() => outsider.all('loadMessages').some(m => m.room === `userroom-${made.id}`), 'in by the link');
    await call(`/api/chatrooms/invites/${invite.token}/revoke`, { user: 2, method: 'POST' });
    assert.equal((await call(`/api/chatrooms/invites/${invite.token}/join`, { user: 4, method: 'POST' })).status, 404, 'an ended link');
    const shortLink = await (await call(`/api/chatrooms/${made.id}/invites`, { user: 2, method: 'POST', body: { hours: 1 } })).json();
    const exp = new Database(path.join(directory, 'database.sqlite'));
    exp.prepare("UPDATE ChatroomInvites SET expires_at = '2000-01-01T00:00:00.000Z' WHERE token = ?").run(shortLink.token);
    exp.close();
    assert.equal((await call(`/api/chatrooms/invites/${shortLink.token}/join`, { user: 4, method: 'POST' })).status, 410, 'a link that ran out');

    // ---------- 20. one appeal per ban ----------
    const setPassword = new Database(path.join(directory, 'database.sqlite'));
    const bcrypt = (await import('bcryptjs')).default;
    setPassword.prepare('UPDATE users SET password = ? WHERE id = 6').run(bcrypt.hashSync('correct horse battery', 4));
    setPassword.close();
    assert.equal((await call('/api/friends/admin/reports', { user: 1 })).status, 200);
    // Member 6 is PermaBanned (as Reports → PermaBan does: the switch plus its start time), then logs in with the right password.
    const banDb = new Database(path.join(directory, 'database.sqlite'));
    banDb.prepare("UPDATE users SET is_permabanned = 1, permabanned_at = '2026-12-27T10:00:00.000Z' WHERE id = 6").run();
    banDb.close();
    // (log in reads the account row itself, so no 30-second ban cache to wait for)
    const login = await call('/api/auth/login', { method: 'POST', body: { username: 'ubanned', password: 'correct horse battery' } });
    const loginBody = await login.json();
    assert.equal(login.status, 403);
    assert.ok(loginBody.permabanned && loginBody.appeal?.token, 'only an appeal chance');
    assert.ok(!login.headers.get('set-cookie')?.includes('token='), 'no login cookie');
    const appealHeaders = { 'X-Ban-Appeal': loginBody.appeal.token };
    assert.equal((await call('/api/ban-appeal', { method: 'POST', body: { message: 'short' }, headers: appealHeaders })).status, 400, 'at least 10 characters');
    assert.equal((await call('/api/ban-appeal', { method: 'POST', body: { message: 'x'.repeat(1001) }, headers: appealHeaders })).status, 400, 'at most 1,000');
    assert.equal((await call('/api/ban-appeal', { method: 'POST', body: { message: 'Please <script>unban</script> me, I was wrong.' }, headers: appealHeaders })).status, 201);
    assert.equal((await call('/api/ban-appeal', { method: 'POST', body: { message: 'A second appeal for the same ban' }, headers: appealHeaders })).status, 409, 'one appeal per ban');
    assert.equal((await call('/api/ban-appeal/reply', { method: 'POST', body: { message: 'more' }, headers: appealHeaders })).status, 409, 'no reply before an answer');
    assert.equal((await call('/api/ban-appeal', { method: 'GET', headers: { 'X-Ban-Appeal': jwt.sign({ userId: 6 }, SECRET) } })).status, 401, 'a login token is not an appeal key');
    d = db();
    assert.equal(d.prepare("SELECT body FROM UmiMail WHERE owner_id = 1 AND from_user_id = 6").get()?.body.startsWith('Please scriptunban/script me'), true, 'sanitized, to user 1 by umiMail');
    d.close();
    const appeals = await (await call('/api/admin/ban-appeals', { user: 1 })).json();
    assert.equal((await call('/api/admin/ban-appeals', { user: 5 })).status, 403, 'user id 1 only');
    const appeal = appeals.appeals[0];
    assert.equal(appeal.username, 'ubanned');
    await call(`/api/admin/ban-appeals/${appeal.id}/answer`, { user: 1, method: 'POST', body: { message: 'What happened?' } });
    assert.equal((await call('/api/ban-appeal/reply', { method: 'POST', body: { message: 'I lost my temper.' }, headers: appealHeaders })).status, 201);
    assert.equal((await call('/api/ban-appeal/reply', { method: 'POST', body: { message: 'again' }, headers: appealHeaders })).status, 409, 'once per answer');
    const status = await (await call('/api/ban-appeal', { headers: appealHeaders })).json();
    assert.deepEqual(status.appeal.turns.map(t => t.from), ['admin', 'member']);
    assert.equal((await call(`/api/admin/ban-appeals/${appeal.id}/keep`, { user: 1, method: 'POST' })).status, 200);
    const closed = await (await call('/api/auth/login', { method: 'POST', body: { username: 'ubanned', password: 'correct horse battery' } })).json();
    assert.deepEqual([closed.permabanned, closed.appealClosed, closed.appeal], [true, true, undefined], 'Keep PermaBan: no login, no appeal');
    assert.equal((await call('/api/ban-appeal', { headers: appealHeaders })).status, 403);

    // ---------- 5. Traffic → Chat (counts only) and 10. the passed-motions wall ----------
    const traffic = await (await call('/api/monitor/chat', { user: 1 })).json();
    // W.009 (Jan 1, 2027, 01:39 UTC): each room counts on its own day (room clocks, chat-days.ts: ET/CT/MT/PT), while the list's days are
    // UTC dates, so between UTC midnight and the room's midnight today's messages sit on the day before the last. Count the last two days.
    // ~~assert.ok(traffic.days.at(-1).messages >= 5, 'messages counted');~~ (failed every evening in the US)
    assert.ok(traffic.days.slice(-2).reduce((sum, d) => sum + d.messages, 0) >= 5, 'messages counted');
    assert.equal(traffic.totalRooms, 210);
    assert.ok(traffic.quietCount >= 205, 'quiet rooms listed');
    assert.ok(traffic.days.some(day => day.firstMessagesMs !== null), 'time until the first messages show');
    assert.ok(!JSON.stringify(traffic).includes('hello from a guest'), 'never what anyone wrote');
    assert.equal((await call('/api/monitor/chat', { user: 2 })).status, 403);
    assert.equal((await call('/api/admin/motions/passed', { user: 1 })).status, 200);
    assert.equal((await call('/api/admin/motions/passed', { user: 5 })).status, 403, 'user id 1 only for now');
    assert.equal((await call('/api/chat/passed-motions')).status, 404, 'the public route stays off until PASSED_WALL_PUBLIC is true');
  } finally {
    clients.forEach(c => c.close());
    if (child && child.exitCode === null) { child.kill('SIGTERM'); await sleep(400); }
    if (errors && /TypeError|ReferenceError/.test(errors)) console.error(errors.slice(-3000));
    await rm(directory, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------------------------------------------- 4. browser + docs wiring
test('the browser, the apps and the docs carry the batch', async () => {
  const read = file => readFile(path.join(root, '..', file), 'utf8');
  const chat = await read('includes/uhub/src/features/uminion/MainUhubFeatureV001ForChatModal.tsx');
  for (const piece of ['data-chat-thread=', 'data-chat-picture', 'data-chat-preview', 'data-chat-system', 'data-chat-personal-ask', 'data-chat-guest-nudge',
    'data-chat-follow', 'data-chat-invites', 'data-chat-look="translate"', 'data-chat-look="easy-font"', 'data-chat-look="contrast"', 'data-chat-look="keys"',
    'data-chat-look="big-taps"', 'data-chat-look="low-data"', 'onChatTouchStart', 'data-chat-split-rooms', 'drafts.set(', 'outbox.add(', 'buzz()', 'data-chat-room-rule'])
    assert.ok(chat.includes(piece), `chat window: ${piece}`);
  // 22.084: Easy font = OpenDyslexic, on the site itself, loaded only when turned on.
  const fontDir = path.join(root, '..', 'includes/uhub/src/assets/fonts/opendyslexic');
  for (const name of ['opendyslexic-latin-400-normal.woff2', 'opendyslexic-latin-700-normal.woff2', 'OFL.txt']) assert.ok(fs.existsSync(path.join(fontDir, name)), `font folder: ${name}`);
  assert.match(fs.readFileSync(path.join(fontDir, 'OFL.txt'), 'utf8'), /SIL Open Font License, Version 1\.1/);
  assert.equal(fs.readFileSync(path.join(fontDir, 'opendyslexic-latin-400-normal.woff2')).subarray(0, 4).toString('latin1'), 'wOF2');
  assert.match(chat, /import\('\.\/open-dyslexic'\)/);
  assert.match(await read('includes/uhub/src/index.css'), /font-family: "OpenDyslexic", Verdana/);
  const built = fs.readdirSync(path.join(root, '..', 'includes/uhub/dist/chunks')).filter(n => n.startsWith('open-dyslexic-'));
  assert.equal(built.length, 1, 'the font is its own chunk');
  assert.match(fs.readFileSync(path.join(root, '..', 'includes/uhub/dist/chunks', built[0]), 'utf8'), /data:font\/woff2;base64,/);
  assert.ok(!fs.readFileSync(path.join(root, '..', 'includes/uhub/dist/uhub.css'), 'utf8').includes('woff2;base64'), 'nobody downloads it with the page');
  // 22.084: the one-time Terms page step adds to what an admin saved (never replaces it), only once, and keeps a missing page hidden.
  const { createRequire } = await import('node:module');
  const terms = createRequire(import.meta.url)('../scripts/init-chat-extras.cjs');
  const table = `CREATE TABLE UhubManagedCarouselItems (id INTEGER PRIMARY KEY AUTOINCREMENT, slot TEXT NOT NULL, image_url TEXT NOT NULL, title TEXT,
    description TEXT, price TEXT, website TEXT, button_number INTEGER, display_order INTEGER NOT NULL DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP)`;
  const has = memory => name => !!memory.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(name);
  const saved = new Database(':memory:'); saved.exec(table);
  saved.prepare("INSERT INTO UhubManagedCarouselItems (slot, image_url, title, description, price) VALUES ('page-terms', '', '1', '<p>Salem terms</p>', 'May 1, 2025')").run();
  assert.equal(terms.addChatRoomsToTermsPage(saved, has(saved)), 'updated');
  assert.equal(terms.addChatRoomsToTermsPage(saved, has(saved)), 'done-before', 'never twice');
  const after = saved.prepare("SELECT title, description, price FROM UhubManagedCarouselItems WHERE slot = 'page-terms'").all();
  assert.equal(after.length, 1);
  assert.ok(after[0].description.startsWith('<p>Salem terms</p><p><strong>CHAT ROOMS'), 'added at the end, the admin text kept');
  assert.equal(after[0].description.split(terms.TERMS_CHAT_ROOMS_MARKER).length, 2);
  assert.equal(after[0].title, '1', 'shown or hidden stays as it was');
  assert.equal(after[0].price, 'December 31, 2026');
  const already = new Database(':memory:'); already.exec(table);
  already.prepare("INSERT INTO UhubManagedCarouselItems (slot, image_url, title, description) VALUES ('page-terms', '', '1', ?)").run(`<p><strong>${terms.TERMS_CHAT_ROOMS_MARKER}</strong> x</p>`);
  assert.equal(terms.addChatRoomsToTermsPage(already, has(already)), 'already');
  const empty = new Database(':memory:'); empty.exec(table);
  assert.equal(terms.addChatRoomsToTermsPage(empty, has(empty)), 'made');
  assert.equal(empty.prepare("SELECT title FROM UhubManagedCarouselItems WHERE slot = 'page-terms'").get().title, '0', 'a new page stays hidden for the admin to finish');
  [saved, already, empty].forEach(memory => memory.close());

  // 22.084 (Salem): the privacy policy and the sign-up terms mention the chat rooms' new pieces.
  const privacy = await read('app-web/privacy-policy.html');
  for (const piece of ['uHome-Hub chat rooms', 'earlier days are kept 7 days', 'last 14 nightly copies', 'Link previews in chat', 'Ban appeals',
    'OpenDyslexic font once, from our own site', "Chrome's built-in translator", 'Sharing into the chat', 'Settings → Followed chat rooms',
    'one-use key (good for 24 hours)', 'reason you picked', 'Last updated: December 31, 2026']) assert.ok(privacy.includes(piece), `privacy policy: ${piece}`);
  const auth = await read('includes/uhub/src/features/auth/AuthModal.tsx');
  assert.match(auth, /CHAT ROOMS:> Everything you write in the uHome-Hub chat rooms is public/);
  assert.match(auth, /-Last Updated: 1\/1\/27`/); // README-UnionWaterfall11.md W.011 added UNIONWATERFALL#11 (~~12/31/26~~)
  const front = await read('wp-content/themes/astra-child/front-page.php');
  assert.match(front, /CHAT ROOMS \(uHome-Hub chatrooms #01-#30\):> Everything you write in the uHome-Hub chat rooms is public/, 'front page terms tooltip (Salem OK)');
  assert.match(front, /as of: 2\/1\/25\+; Last Updated: 12\/31\/26\)"\);/);
  // 22.084: Settings → Followed chat rooms, two switches, on the website and in the app.
  const settings = await read('includes/uhub/src/features/profile/MainUhubFeatureV001ForSettingsView.tsx');
  assert.match(settings, /\{user && <FollowedRoomsPanel \/>\}/);
  const followed = await read('includes/uhub/src/features/profile/FollowedRoomsPanel.tsx');
  for (const piece of ["'/api/chat/follows/settings'", "key: 'phone'", "key: 'umimail'", 'data-followed-rooms-switch']) assert.ok(followed.includes(piece), `followed rooms panel: ${piece}`);
  const traffic = await read('includes/uhub/src/features/hub/TrafficModal.tsx');
  assert.ok(traffic.includes("PAGE_TITLES.push('Chat');"));
  const pages = await read('includes/uhub/src/features/hub/HealthPages.tsx');
  assert.ok(pages.includes("{ title: 'Chat', Page: ChatTrafficPage }"));
  const help = await read('includes/uhub/src/features/admin-help/admin-help-pages.ts');
  for (const covers of ["covers: ['Chat']", "covers: ['🛡 Chat safety']", "covers: ['🏛 Passed motions']", "covers: ['⚖ Ban appeals']"]) assert.ok(help.includes(covers), covers);
  const hub = await read('includes/uhub/src/features/profile/AdminHub.tsx');
  for (const label of ['🛡 Chat safety', '🏛 Passed motions', '⚖ Ban appeals']) assert.ok(hub.includes(`>${label}</Button>`));
  const report = await read('includes/uhub/src/features/friends/ReportDialog.tsx');
  for (const kind of ['spam', 'hate', 'scam', 'personal-info']) assert.ok(report.includes(`kind: '${kind}'`));
  const manifest = JSON.parse(await read('app-web/uminion.webmanifest'));
  assert.equal(manifest.share_target.method, 'GET');
  const android = await read('apps/uminion-app/android/app/src/main/AndroidManifest.xml');
  assert.ok(android.includes('android.intent.action.SEND'));
  const activity = await read('apps/uminion-app/android/app/src/main/java/com/uminion/app/MainActivity.java');
  assert.ok(activity.includes('uhubshare=1&text='));
  const ios = await read('apps/uminion-app/ios/App/App/AppDelegate.swift');
  assert.ok(ios.includes('UNTextInputNotificationAction(identifier: "reply"') && ios.includes('"CHAT_REPLY"'));
  const push = await read('includes/uhub/src/lib/native-push.ts');
  assert.ok(push.includes("action?.actionId === 'reply'") && push.includes('/api/chat/notification-reply'));
  const readme = await read('README.md');
  for (const heading of ['## 32. uHome-Hub chatrooms', '### 32.6', '### 32.10', '### 32.11', '22.083']) assert.ok(readme.includes(heading), `README: ${heading}`);
  assert.ok(readme.includes('CHAT_ARCHIVE_KEEP_DAYS') && readme.includes('PASSED_WALL_PUBLIC'));
  const quests = await read('Quests-To-Tackle-On-Before-3rd-Birthday.md');
  assert.ok(quests.includes('## Part 7, continued: Chatroom ideas to tackle later') && quests.includes('Quest 200') && quests.includes('Home Screen widget'));
  assert.ok(quests.indexOf('Quest 227') < quests.indexOf('## Part 8'), 'Quest 43 stays the very last quest');
  const loadTest = await readFile(path.join(root, 'scripts', 'chat-load-test.mjs'), 'utf8');
  assert.ok(loadTest.includes("['localhost', '127.0.0.1', '::1', '[::1]'].includes(host)"), 'the load test refuses anything but this computer');
});
