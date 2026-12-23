// README 22.057 (Salem: "Id like to move towards app creation next. Is everything for privacy policy and app updated?").
// App-store review needs: a Report button on MemeBox posts (Apple 1.2 / Google Play user content), blocked members' MemeBox posts hidden
// for the member who blocked them, a privacy page that matches the code, and no "buy it on the website" line inside the apps.
// Real server with a throwaway database (deleted at the end). Build first: `npm run build` (this runs dist/).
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
const src = path.join(repo, 'includes', 'uhub', 'src');
const SECRET = 'app-review-22057-fixture-secret-long-enough-x';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};

function freshDatabase(directory) {
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
  seed.close();
  for (const [id, name] of [[1, 'uadmin'], [3, 'usalem'], [5, 'ugardener']]) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
  fixture.close();
}

test('MemeBox posts can be reported, and a blocked poster\'s posts disappear for the member who blocked them', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22057-'));
  let child;
  let errors = '';
  try {
    freshDatabase(directory);
    const apiPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET,
      UMINION_WP_INTERNAL: 'http://127.0.0.1:9', UMIMAIL_QUIET_REQUESTS: '100000', UMINION_STORE_SYNC: 'off' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const entry = pathToFileURL(path.join(root, 'dist', 'server', 'index.js')).href;
    child = spawn(process.execPath, ['--input-type=module', '-e', `const {startServer}=await import(${JSON.stringify(entry)}); await startServer(${apiPort});`],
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
    const headers = user => (user ? { Cookie: `token=${tokenFor(user)}`, Origin: base } : {});
    const call = (pathname, { user, method = 'GET', json } = {}) => fetch(base + pathname, { method,
      headers: { ...headers(user), ...(json ? { 'Content-Type': 'application/json' } : {}) }, body: json ? JSON.stringify(json) : undefined });
    const { default: sharp } = await import('sharp');
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: 'green' } }).png().toBuffer();
    const form = new FormData();
    form.append('title', 'Rude meme');
    form.append('description', 'to be reported');
    form.append('media', new Blob([png], { type: 'image/png' }), 'rude.png');
    const posted = await fetch(base + '/api/memes/posts', { method: 'POST', headers: headers(5), body: form });
    assert.equal(posted.status, 201, await posted.clone().text());
    const memeId = (await posted.json()).id;
    const feedIds = async user => (await (await call('/api/memes/posts/user-submitted?limit=10', { user })).json()).map(post => post.id);
    assert.ok((await feedIds(3)).includes(memeId), 'seen before the block');

    // The poster can't report their own post; a missing post says so.
    assert.equal((await call('/api/friends/report', { user: 5, method: 'POST', json: { context: 'meme', postId: memeId, reason: 'mine' } })).status, 400);
    assert.equal((await call('/api/friends/report', { user: 3, method: 'POST', json: { context: 'meme', postId: 999999, reason: 'gone' } })).status, 404);
    // Someone else reports it and blocks the poster (the box is ticked by default).
    const reported = await call('/api/friends/report', { user: 3, method: 'POST', json: { context: 'meme', postId: memeId, reason: 'Not nice', alsoBlock: true } });
    assert.equal(reported.status, 201, await reported.clone().text());

    const check = new Database(path.join(directory, 'database.sqlite'), { readonly: true });
    const row = check.prepare("SELECT reporter_id, reported_id, context, evidence FROM reports WHERE context = 'meme'").get();
    const blocked = check.prepare('SELECT 1 AS yes FROM blocked_users WHERE blocker_id = 3 AND blocked_id = 5').get();
    check.close();
    assert.equal(row.reporter_id, 3);
    assert.equal(row.reported_id, 5, 'the server finds the poster itself');
    assert.equal(JSON.parse(row.evidence).postId, memeId);
    assert.equal(JSON.parse(row.evidence).content, 'Rude meme');
    assert.ok(blocked, 'alsoBlock blocks the poster');

    // Gone for the member who blocked; still there for others and for visitors.
    assert.ok(!(await feedIds(3)).includes(memeId), 'hidden for the member who blocked the poster');
    assert.ok((await feedIds(1)).includes(memeId));
    assert.ok((await feedIds(null)).includes(memeId));

    // The admin's Reports list has it under MemeBox.
    const admin = new Database(path.join(directory, 'database.sqlite'));
    admin.prepare('UPDATE users SET is_high_high_high_admin = 1 WHERE id = 1').run();
    admin.close();
    const reports = await (await call('/api/friends/admin/reports?group=memebox', { user: 1 })).json();
    assert.ok(JSON.stringify(reports).includes('Not nice'), JSON.stringify(reports).slice(0, 400));
  } finally {
    child?.kill();
    await sleep(300);
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('the MemeBox close-up has a Report button, the apps never point to buying PixelTickets elsewhere, and the privacy page matches the code', async () => {
  const memebox = await readFile(path.join(src, 'features', 'profile', 'TheMemeBoxImplementation001.jsx'), 'utf8');
  assert.match(memebox, /data-meme-closeup-report=\{displayPost\.id\}/);
  assert.match(memebox, /context: "meme", postId: displayPost\.id/);
  assert.match(memebox, /<ReportDialog target=\{reportTarget\}/);
  assert.match(await readFile(path.join(src, 'features', 'friends', 'friends-api.ts'), 'utf8'), /'comment' \| 'meme'/);
  const checkout = await readFile(path.join(src, 'features', 'store', 'CheckoutPanel.tsx'), 'utf8');
  assert.match(checkout, /problem: "PixelTickets aren't sold inside the app yet\." \}/); // Salem: + "yet"
  assert.doesNotMatch(checkout, /problem: 'PixelTickets can be bought on www\.uminion\.com\.'/);

  // Salem: the zero-tolerance line goes where members agree to it (the sign-up box), and the whole site is 18+.
  const auth = await readFile(path.join(src, 'features', 'auth', 'AuthModal.tsx'), 'utf8');
  assert.match(auth, /you agree \(that you are 18\+ & agree:\)/);
  assert.match(auth, /COMMUNITY RULES:> There is no tolerance for objectionable content or abusive members on Uminion/);
  assert.match(auth, /The admin reviews reports within 24 hours/);
  const privacy = await readFile(path.join(repo, 'app-web', 'privacy-policy.html'), 'utf8');
  assert.match(privacy, /You must be 18 or older to make an account/);
  assert.doesNotMatch(privacy, /13 or older/);
  assert.doesNotMatch(privacy, /Your location is not stored\./, 'UmiMatch keeps a rounded spot, so that old line was wrong');
  for (const needed of ['TheGardenBux posts and comments', 'rounded to about 1.7 miles', 'erased after 7 days', 'Million-Pixel paint record',
    'welcome gift', 'Share links:', 'Usage counts:', 'Reports:', 'up to 2 GB each', 'their chat messages and MemeBox posts'])
    assert.ok(privacy.includes(needed), `privacy page mentions: ${needed}`);
});
