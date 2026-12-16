// README 21.020 (V3.06): sign-up, the login cookie, account settings and the umiMail queue, against a real uhub-api.
//   21.002: 7-day cookie for all of www.uminion.com (Path=/, HttpOnly, SameSite=Strict, no Domain), token_version.
//   21.004: sign-up saves email + phone; only the owner sees them; changes need the password; log out everywhere.
//   21.006: 3 hidden immediates per week; the number is never sent to the browser; queued mail is delivered.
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

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

test('V3.06 accounts and umiMail: cookie, contact details, log out everywhere, hidden immediates', { timeout: 120000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-v306-account-'));
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  let child;
  let errors = '';
  try {
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    fixture.close();
    const probe = net.createServer();
    await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
    const port = probe.address().port;
    await new Promise(resolve => probe.close(resolve));
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', UMINION_STORE_SYNC: 'off',
      JWT_SECRET: 'v306-account-fixture-secret-that-is-long-enough', UMIMAIL_QUIET_REQUESTS: '100000' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const entry = pathToFileURL(path.join(root, 'dist', 'server', 'index.js')).href;
    child = spawn(process.execPath, ['--input-type=module', '-e', `const {startServer}=await import(${JSON.stringify(entry)}); await startServer(${port});`],
      { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stderr.on('data', chunk => { errors = (errors + chunk.toString()).slice(-16000); });
    await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error(`API startup timed out: ${output}\n${errors}`)), 45000);
      child.stdout.on('data', chunk => { output = (output + chunk.toString()).slice(-8000); if (output.includes('API Server running')) { clearTimeout(timer); resolve(); } });
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`API exited ${code}: ${errors}`)); });
    });
    const base = `http://127.0.0.1:${port}`;
    const send = (pathname, { cookie, method = 'GET', body } = {}) => fetch(base + pathname, {
      method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
    });
    const cookieOf = response => (response.headers.get('set-cookie') || '').split(';')[0];

    // ---- sign-up: the "u" prefix stays, email + phone are saved, and the cookie is right ----
    const badEmail = await send('/api/auth/signup', { method: 'POST', body: { username: 'Typo', password: 'a-long-password-1', email: 'not-an-email' } });
    assert.equal(badEmail.status, 400, 'a broken email is refused');
    // 22.013 (Quest 87): at least one of email or phone is required at sign-up.
    const neither = await send('/api/auth/signup', { method: 'POST', body: { username: 'NoContact', password: 'a-long-password-1' } });
    assert.equal(neither.status, 400, 'a sign-up with neither email nor phone is refused');
    assert.match((await neither.json()).error, /email or a phone/);
    const signup = await send('/api/auth/signup', { method: 'POST', body: { username: 'Alice', password: 'a-long-password-1', email: 'Alice@Example.COM', phoneNumber: '+1 (555) 010-2030' } });
    assert.ok(signup.status === 200 || signup.status === 201, `sign-up answered ${signup.status}`);
    const raw = signup.headers.get('set-cookie') || '';
    assert.match(raw, /^token=/);
    assert.match(raw, /Max-Age=604800/, 'the login lasts 7 days and survives closing the browser');
    assert.match(raw, /Path=\//);
    assert.match(raw, /HttpOnly/);
    assert.match(raw, /SameSite=Strict/);
    assert.doesNotMatch(raw, /Domain=/i, 'the cookie belongs to www.uminion.com only');
    const alice = cookieOf(signup);
    const db = new Database(path.join(directory, 'database.sqlite'));
    const row = db.prepare("SELECT id, username, email, phone_number FROM users WHERE username = 'uAlice'").get();
    assert.ok(row, 'stored with the "u" prefix');
    assert.equal(row.email, 'Alice@example.com', 'email saved (domain lower-cased)');
    assert.equal(row.phone_number, '+1 (555) 010-2030');
    const bob = cookieOf(await send('/api/auth/signup', { method: 'POST', body: { username: 'Bob', password: 'another-long-pass-2', phoneNumber: '555 010 9999' } }));

    // ---- contact details: only the owner sees them; changing needs the password ----
    assert.equal((await (await send('/api/account/contact', { cookie: alice })).json()).email, 'Alice@example.com');
    assert.notEqual((await (await send('/api/account/contact', { cookie: bob })).json()).email, 'Alice@example.com', 'another member never sees them');
    assert.equal((await send('/api/account/contact')).status, 401);
    assert.notEqual((await send('/api/account/contact', { cookie: alice, method: 'PUT', body: { email: 'new@example.com', currentPassword: 'wrong' } })).status, 200, 'wrong password refused');
    assert.equal(db.prepare('SELECT email FROM users WHERE id = ?').get(row.id).email, 'Alice@example.com');

    // ---- umiMail: three hidden immediates, then the switch just turns off; the count is never sent ----
    const answers = [];
    for (let i = 1; i <= 4; i++) {
      const response = await send('/api/umimail', { cookie: alice, method: 'POST', body: { to: 'uBob', subject: `Hi ${i}`, body: 'hello', immediate: true } });
      assert.equal(response.status, 201, await response.clone().text());
      answers.push(await response.json());
    }
    assert.deepEqual(answers.map(a => a.immediate), [true, true, true, false], '3 immediates per week');
    assert.deepEqual(answers.map(a => a.immediate_available), [true, true, false, false]);
    assert.ok(answers.every(a => !JSON.stringify(a).match(/remaining|left|count|used/i)), 'the number of immediates is never shown');
    // The fourth waits in the queue and is delivered by the worker (every 15 s when quiet).
    await sleep(17000);
    const queued = db.prepare("SELECT count(*) AS n FROM UmiMailQueue WHERE delivered_at IS NULL").get().n;
    assert.equal(queued, 0, 'the queue delivered everything');
    const inbox = await (await send('/api/umimail', { cookie: bob })).json();
    for (let i = 1; i <= 4; i++) assert.ok(JSON.stringify(inbox).includes(`Hi ${i}`), `Bob received "Hi ${i}"`);

    // ---- log out everywhere: the old cookie stops working at once; the browser that asked stays logged in ----
    const everywhere = await send('/api/account/logout-everywhere', { cookie: alice, method: 'POST' });
    assert.equal(everywhere.status, 200);
    const fresh = cookieOf(everywhere);
    assert.equal((await send('/api/auth/me', { cookie: alice })).status, 401, 'the old login ended');
    assert.equal((await send('/api/auth/me', { cookie: fresh })).status, 200, 'this browser got a new login');
    db.close();
  } finally {
    if (child && child.exitCode === null) { child.kill(); await new Promise(resolve => child.once('exit', resolve)); }
    if (fixture.open) fixture.close();
    if (seed.open) seed.close();
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
