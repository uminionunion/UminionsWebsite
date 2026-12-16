// README 22.002–22.008 (batch 1 security sweep, 2026-12-16): checks for what the sweep closed.
//   1. private paths (Quest 52): databases, logs, backups, keys and private folders are never handed out by address
//   2. compressed answers (Quest 55): big JSON answers are compressed, sign-in answers and small ones are not
//   3. a running API: the private paths answer 404, compression happens, anonymous chat-room bans never name the poster,
//      someone else's anonymous shows stay hidden, an admin-deleted product can't be restored by its seller (Quests 30, 71)
//   4. the key scan (Quest 70): no live key in any tracked file, built bundles included
// Build first: `npm run build` (the test runs dist/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = 'security-sweep-fixture-secret-that-is-long-enough';
const dist = file => pathToFileURL(path.join(root, 'dist', 'server', file)).href;
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};

test('private paths: databases, logs, backups, keys and private folders are refused by address', async () => {
  const { isPrivatePath } = await import(dist('private-paths.js'));
  const refused = [
    '/data/database.sqlite', '/data/memebox.sqlite-wal', '/data/backups/database-2026.sqlite', '/data/logs/x.txt',
    '/api/uploads/x.sqlite', '/api/uploads/../database.sqlite', '/api/uploads/%2e%2e/database.sqlite', '/data/uploads/%zz',
    '/data/store-proofs/1.jpg', '/api/uploads/store-proofs/1.jpg', '/data/umimatch-voice/1.webm', '/data/store-journal/2026.jsonl',
    '/data/uploads/.env', '/data/.git/config', '/api/uploads/x.pem', '/data/uploads/run.sh', '/data/uploads/a.map',
    '/anything/database.sqlite', '/x/.env', '/api/uploads/a\\b.png', '/api/uploads/a%00.png',
  ];
  for (const address of refused) assert.equal(isPrivatePath(address), true, `${address} is refused`);
  const allowed = [
    '/data/uploads/memes/abc.webp', '/data/profile-images/1.png', '/data/broadcast-images/x.jpg', '/data/originals/x.png',
    '/api/uploads/unionradio/talk.m4a', '/api/uploads/user-photos/9.webp', '/api/unionradio/channels', '/api/auth/me',
    '/.well-known/assetlinks.json', '/api/memes/posts', // (the app checks req.path, which never holds the ?query part)
  ];
  for (const address of allowed) assert.equal(isPrivatePath(address), false, `${address} is allowed`);
});

test('compressed answers: brotli first, then gzip, never something the browser did not offer', async () => {
  const { pickEncoding } = await import(dist('compress-answers.js'));
  assert.equal(pickEncoding('gzip, deflate, br'), 'br');
  assert.equal(pickEncoding('gzip, deflate'), 'gzip');
  assert.equal(pickEncoding('br;q=0, gzip'), 'gzip');
  assert.equal(pickEncoding('identity'), null);
  assert.equal(pickEncoding(undefined), null);
});

test('security sweep against a running API: private paths, compression, anonymity and owner checks', { timeout: 120000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-security-sweep-'));
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  let child;
  let errors = '';
  try {
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    for (const [id, name] of [[1, 'uadmin'], [4, 'uroommaker'], [5, 'uposter'], [6, 'uvisitor']]) {
      fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
    }
    fixture.close();
    const apiPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));
    db.prepare('UPDATE users SET is_high_high_high_admin = 1 WHERE id = 1').run();
    const room = db.prepare("INSERT INTO user_chatrooms(creator_id,title) VALUES (4,'Sweep room')").run().lastInsertRowid;
    const anonMessage = db.prepare("INSERT INTO messages(content,room,user_id,is_anonymous,anonymous_username) VALUES ('hi',?,5,1,'Anonymous_abc')").run(`userroom-${room}`).lastInsertRowid;
    const show = db.prepare("INSERT INTO UserBroadcasts(user_id,name,is_anonymous) VALUES (5,'Hidden show',1)").run().lastInsertRowid;
    db.prepare("INSERT INTO UserBroadcasts(user_id,name,is_anonymous) VALUES (5,'Named show',0)").run();
    const product = db.prepare("INSERT INTO MainHubUpgradeV001ForProducts(name,store_type,user_id,price,is_in_trash,woo_status) VALUES ('Removed mug','user',5,20,1,'deleted')").run().lastInsertRowid;
    const big = 'x'.repeat(3000);
    for (let i = 0; i < 6; i += 1) db.prepare("INSERT INTO UserBroadcasts(user_id,name,is_anonymous) VALUES (6,?,0)").run(`Show ${i} ${big}`);

    child = spawn(process.execPath, ['--input-type=module', '-e', `const {startServer}=await import(${JSON.stringify(dist('index.js'))}); await startServer(${apiPort});`],
      { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stderr.on('data', chunk => { errors = (errors + chunk.toString()).slice(-16000); });
    await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error(`API startup timed out: ${output}\n${errors}`)), 45000);
      child.stdout.on('data', chunk => { output = (output + chunk.toString()).slice(-8000); if (output.includes('API Server running')) { clearTimeout(timer); resolve(); } });
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`API exited ${code}: ${errors}`)); });
    });
    const base = `http://127.0.0.1:${apiPort}`;
    const tokenFor = userId => jwt.sign({ userId, username: `u${userId}`, tv: 0 }, SECRET, { expiresIn: '1h' });
    const call = (pathname, { user, method = 'GET', body, headers = {} } = {}) => fetch(base + pathname, {
      method, headers: { ...(user ? { Cookie: `token=${tokenFor(user)}` } : {}), ...(body ? { 'Content-Type': 'application/json', Origin: base } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });

    // 1. Private paths answer 404 before any folder is looked at.
    for (const address of ['/data/database.sqlite', '/api/uploads/database.sqlite', '/data/backups/x.sqlite', '/data/store-proofs/1.jpg', '/api/uploads/%2e%2e/database.sqlite']) {
      assert.equal((await call(address)).status, 404, `${address} answers 404`);
    }

    // 2. Compression: a big JSON answer is compressed (fetch unpacks it), a sign-in answer never is.
    const compressed = await call('/api/broadcasts/by-user/6', { headers: { 'Accept-Encoding': 'br, gzip' } });
    assert.equal(compressed.status, 200);
    assert.match(compressed.headers.get('content-encoding') || '', /^(br|gzip)$/, 'big JSON is compressed');
    assert.match(compressed.headers.get('vary') || '', /Accept-Encoding/i);
    assert.equal((await compressed.json()).length, 6, 'and still reads as the same JSON');
    const plain = await call('/api/broadcasts/by-user/6', { headers: { 'Accept-Encoding': 'identity' } });
    assert.equal(plain.headers.get('content-encoding'), null, 'no compression when the browser does not offer it');
    const signIn = await call('/api/auth/me', { user: 6, headers: { 'Accept-Encoding': 'br, gzip' } });
    assert.equal(signIn.headers.get('content-encoding'), null, 'sign-in answers are never compressed');

    // 3. Anonymous chat-room ban: the maker can ban by message, but the list never names the poster.
    const ban = await call(`/api/chatrooms/${room}/ban`, { user: 4, method: 'POST', body: { messageId: Number(anonMessage) } });
    assert.equal(ban.status, 200, await ban.clone().text());
    const bans = (await (await call(`/api/chatrooms/${room}/bans`, { user: 4 })).json()).bans;
    assert.equal(bans.length, 1);
    assert.equal(bans[0].userId, null, 'no account number');
    assert.equal(bans[0].anonymous, true);
    assert.ok(!JSON.stringify(bans).includes('uposter'), 'no username');
    assert.equal((await call(`/api/chatrooms/${room}/unban`, { user: 4, method: 'POST', body: { userId: 5 } })).status, 200);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM user_chatroom_bans').get().n, 1, 'guessing the account number does not lift an anonymous ban');
    assert.equal((await call(`/api/chatrooms/${room}/unban`, { user: 4, method: 'POST', body: { banId: bans[0].banId } })).status, 200);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM user_chatroom_bans').get().n, 0, 'the ban number lifts it');
    assert.equal((await call(`/api/chatrooms/${room}/bans`, { user: 6 })).status, 403, "someone else can't read the room's bans");

    // 4. Anonymous shows: hidden from everyone but the owner and the admin.
    const names = async user => (await (await call('/api/broadcasts/by-user/5', { user })).json()).map(b => b.name).sort();
    assert.deepEqual(await names(undefined), ['Named show'], 'a visitor sees only the named show');
    assert.deepEqual(await names(6), ['Named show'], 'another member too');
    assert.deepEqual(await names(5), ['Hidden show', 'Named show'], 'the owner sees both');
    assert.deepEqual(await names(1), ['Hidden show', 'Named show'], 'the admin sees both');
    assert.ok(show > 0);

    // 5. A product an admin deleted can't be brought back from the seller's trash.
    const restore = await call(`/api/products/${product}/restore`, { user: 5, method: 'POST', body: {} });
    assert.equal(restore.status, 403);
    assert.equal(db.prepare('SELECT is_in_trash FROM MainHubUpgradeV001ForProducts WHERE id = ?').get(product).is_in_trash, 1);
    db.close();
  } finally {
    if (child && child.exitCode === null) { child.kill(); await new Promise(resolve => child.once('exit', resolve)); }
    if (fixture.open) fixture.close();
    if (seed.open) seed.close();
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test('key scan: no live key or private key in any tracked file, built bundles (dist/) included', async () => {
  const { scanFiles } = await import(pathToFileURL(path.join(root, 'scripts', 'secret-scan.mjs')).href);
  const findings = scanFiles({ includeChecks: false });
  if (findings === null) return; // not a git checkout (inside a Docker build)
  assert.deepEqual(findings.filter(f => f.level === 'sure').map(f => `${f.kind}: ${f.where}`), []);
});
