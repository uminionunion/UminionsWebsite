// README 22.013–22.015 (batch 3, 2026-12-16):
//   1. Quest 75: alert settings are user id 1 only, never in the public site settings, checked before saving; a switched-on alert opens,
//      emails the admin address and the list through WordPress with one-time codes (a used code is refused), quiet hours work over midnight
//   2. Salem 2026-12-16: every page's Chatroom 3 can have its own password; a room without one uses the shared password; unlocks are per room
// (Quest 87's sign-up rule is checked in v306-account-mail.test.mjs.) Build first: `npm run build` (the test runs dist/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = 'batch-three-fixture-secret-that-is-long-enough';
const dist = file => pathToFileURL(path.join(root, 'dist', 'server', file)).href;
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

test('batch 3 against a running API: alert settings + emails, per-room Chatroom 3 passwords', { timeout: 180000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-batch3-'));
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  let child;
  let errors = '';
  let base = '';
  const mails = [];
  // A stand-in for WordPress: it fetches the alert text back with the one-time code, like uminion-traffic.php / uminion-security.php.
  const wordpress = http.createServer((req, res) => {
    let raw = '';
    req.on('data', chunk => { raw += chunk; });
    req.on('end', async () => {
      const route = new URL(req.url, 'http://x').searchParams.get('rest_route') || '';
      if (!route.startsWith('/uminion/v1/alert-mail')) { res.writeHead(404).end('{}'); return; }
      const { id, code } = JSON.parse(raw || '{}');
      const first = await fetch(`${base}/api/monitor/alert-mail?id=${id}&code=${code}`);
      const text = first.ok ? await first.json() : null;
      const again = await fetch(`${base}/api/monitor/alert-mail?id=${id}&code=${code}`);
      mails.push({ route, status: first.status, text, reuse: again.status });
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ sent: true }));
    });
  });
  try {
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    for (const [id, name] of [[1, 'uadmin'], [2, 'umember']]) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
    fixture.close();
    await new Promise(resolve => wordpress.listen(0, '127.0.0.1', resolve));
    const apiPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET,
      UMINION_WP_INTERNAL: `http://127.0.0.1:${wordpress.address().port}` };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));
    db.prepare('UPDATE users SET is_high_high_high_admin = 1 WHERE id = 1').run();
    db.close();

    child = spawn(process.execPath, ['--input-type=module', '-e', `const {startServer}=await import(${JSON.stringify(dist('index.js'))}); await startServer(${apiPort});`],
      { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stderr.on('data', chunk => { errors = (errors + chunk.toString()).slice(-16000); });
    await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error(`API startup timed out: ${output}\n${errors}`)), 45000);
      child.stdout.on('data', chunk => { output = (output + chunk.toString()).slice(-8000); if (output.includes('API Server running')) { clearTimeout(timer); resolve(); } });
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`API exited ${code}: ${errors}`)); });
    });
    base = `http://127.0.0.1:${apiPort}`;
    const tokenFor = userId => jwt.sign({ userId, username: `u${userId}`, tv: 0 }, SECRET, { expiresIn: '1h' });
    const call = (pathname, { user, method = 'GET', body } = {}) => fetch(base + pathname, {
      method, headers: { ...(user ? { Cookie: `token=${tokenFor(user)}` } : {}), ...(body ? { 'Content-Type': 'application/json', Origin: base } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });

    // ---- 1. Quest 75: alert settings ----
    assert.equal((await call('/api/monitor/alert-settings')).status, 401, 'logged out: no');
    assert.equal((await call('/api/monitor/alert-settings', { user: 2 })).status, 403, 'another member: no');
    const start = await (await call('/api/monitor/alert-settings', { user: 1 })).json();
    assert.equal(start.settings.rules.siteChecks.on, true, 'the 13.045 site-check alert stays on by default');
    for (const kind of ['failedLogins', 'disk', 'memory', 'backupAge', 'serverErrors', 'reportJump', 'memeboxQueue']) {
      assert.equal(start.settings.rules[kind].on, false, `${kind} starts off`);
    }
    assert.equal((await call('/api/monitor/alert-settings', { user: 1, method: 'PUT', body: { settings: { addresses: ['not an address'] } } })).status, 400);
    assert.equal((await call('/api/monitor/alert-settings', { user: 1, method: 'PUT', body: { settings: { rules: { disk: { on: true, value: 400 } } } } })).status, 400, 'over 100 % refused');
    assert.equal((await call('/api/monitor/alert-settings', { user: 2, method: 'PUT', body: { settings: {} } })).status, 403);
    const saved = await call('/api/monitor/alert-settings', { user: 1, method: 'PUT', body: { settings: {
      addresses: ['Ops@Example.com', 'second@example.org'], mailsPerProblemPerDay: 3,
      rules: { siteChecks: { on: false }, disk: { on: true, value: 0.001, toAdmin: true, toList: true } },
    } } });
    assert.equal(saved.status, 200, await saved.clone().text());
    assert.deepEqual((await saved.json()).settings.addresses, ['ops@example.com', 'second@example.org']);
    const publicSettings = await (await call('/api/site-settings')).text();
    assert.doesNotMatch(publicSettings, /example\.(com|org)|alertSettings/, 'the address list never shows in the public site settings');

    const checked = await call('/api/monitor/check-now', { user: 1, method: 'POST' });
    assert.equal(checked.status, 200);
    let alert;
    for (let i = 0; i < 60 && !(alert?.mail_open || '').includes('emailed'); i += 1) {
      await sleep(250);
      alert = (await (await call('/api/monitor/alerts', { user: 1 })).json()).alerts.find(a => a.target === 'alert:disk');
    }
    assert.ok(alert, 'the disk alert opened');
    assert.match(alert.mail_open, /admin address emailed/);
    assert.match(alert.mail_open, /list \(2\) emailed/);
    const admin = mails.find(m => m.route === '/uminion/v1/alert-mail');
    const list = mails.find(m => m.route === '/uminion/v1/alert-mail-list');
    assert.equal(admin?.status, 200);
    assert.deepEqual(admin.text.to, [], 'the admin route never gets the list');
    assert.deepEqual(list?.text.to, ['ops@example.com', 'second@example.org']);
    assert.match(list.text.subject, /disk/i);
    assert.equal(admin.reuse, 403, 'a code works once');
    assert.equal(list.reuse, 403);
    assert.equal((await call('/api/monitor/alert-mail?id=1&code=abc', { headers: {} })).status, 403);
    assert.equal((await fetch(`${base}/api/monitor/alert-mail?id=1&code=abc`, { headers: { 'X-Forwarded-For': '1.2.3.4' } })).status, 404, 'from outside Docker: nothing');
    assert.ok(mails.every(m => m.route.startsWith('/uminion/v1/alert-mail')), 'no site-check mail (switched off)');

    // Switching the alert off closes it quietly.
    await call('/api/monitor/alert-settings', { user: 1, method: 'PUT', body: { settings: { rules: { siteChecks: { on: false }, disk: { on: false } } } } });
    await call('/api/monitor/check-now', { user: 1, method: 'POST' });
    const closed = (await (await call('/api/monitor/alerts', { user: 1 })).json()).alerts.find(a => a.target === 'alert:disk');
    assert.ok(closed.closed_ts, 'closed when switched off');

    // ---- 2. Chatroom 3 passwords per room ----
    assert.equal((await call('/api/admin/chatroom3-password', { user: 2 })).status, 403);
    assert.equal((await call('/api/admin/chatroom3-password', { user: 1, method: 'PUT', body: { password: 'shared-pass-1' } })).status, 200);
    const own = await call('/api/admin/chatroom3-password', { user: 1, method: 'PUT', body: { password: 'room-five-pass', page: '5' } });
    assert.deepEqual((await own.json()).roomsWithOwnPassword, [5]);
    assert.equal((await call('/api/admin/chatroom3-password', { user: 1, method: 'PUT', body: { password: 'room-thirty-one', page: 31 } })).status, 400);
    assert.equal((await call('/api/admin/chatroom3-password', { user: 2, method: 'PUT', body: { password: 'room-five-pass', page: 5 } })).status, 403);

    const script = `
      const lock = await import(${JSON.stringify(dist('chatroom-lock.js'))});
      const alerts = await import(${JSON.stringify(dist('alert-settings.js'))});
      const five = 'SisterUnion005CentralSouth-chatroom-3', six = 'SisterUnion006CentralNorth-chatroom-3';
      const out = {
        ownRight: await lock.checkChatroom3Password('room-five-pass', 5),
        sharedInFive: await lock.checkChatroom3Password('shared-pass-1', 5),
        sharedInSix: await lock.checkChatroom3Password('shared-pass-1', 6),
        legacyInSix: await lock.checkChatroom3Password('uminion', 6),
        fiveWithShared: await lock.chatroom3Unlocked(new Set(['shared']), five),
        fiveWithFive: await lock.chatroom3Unlocked(new Set(['5']), five),
        sixWithShared: await lock.chatroom3Unlocked(new Set(['shared']), six),
        sixWithFive: await lock.chatroom3Unlocked(new Set(['5']), six),
        page: [lock.chatroom3Page(five), lock.chatroom3Page('SisterUnion031Nope-chatroom-3'), lock.chatroom3Page('x')],
      };
      await lock.clearChatroom3Password(5);
      out.afterClear = await lock.checkChatroom3Password('shared-pass-1', 5);
      const quiet = { ...alerts.defaultAlertSettings(), quietHours: { on: true, from: 23, to: 7, timeZone: 'UTC' } };
      out.quiet = [0, 6, 7, 12, 22, 23].map(h => alerts.isQuietHour(quiet, new Date(Date.UTC(2026, 11, 16, h, 30))));
      console.log(JSON.stringify(out));
      process.exit(0);`;
    // The API is stopped first: the script opens the same database files (a second writer would meet a locked file).
    child.kill(); await new Promise(resolve => child.once('exit', resolve));
    const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', script], { cwd: root, env });
    const out = JSON.parse(stdout.trim().split('\n').pop());
    assert.equal(out.ownRight, true, "room 5's own password opens room 5");
    assert.equal(out.sharedInFive, false, 'the shared password no longer opens a room with its own');
    assert.equal(out.sharedInSix, true, 'rooms without their own use the shared one');
    assert.equal(out.legacyInSix, false, 'the old public password stopped once a shared one was set');
    assert.equal(out.fiveWithShared, false);
    assert.equal(out.fiveWithFive, true);
    assert.equal(out.sixWithShared, true);
    assert.equal(out.sixWithFive, false, 'unlocking one room does not open another');
    assert.deepEqual(out.page, [5, null, null]);
    assert.equal(out.afterClear, true, 'removing the own password puts the room back on the shared one');
    assert.deepEqual(out.quiet, [true, true, false, false, false, true], 'quiet hours 23:00–07:00 run over midnight');
  } finally {
    if (child && child.exitCode === null) { child.kill(); await new Promise(resolve => child.once('exit', resolve)); }
    wordpress.close();
    if (fixture.open) fixture.close();
    if (seed.open) seed.close();
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
