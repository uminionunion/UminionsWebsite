// README 22.052 (Salem): "Lets make sure all the individual memebox posts and gardenbux posts also have their own share buttons in the very
// bottom right of their posts. So this way if someone wants to share with someone a share link from one of them, if someone clicks that
// share link; it takes em directly to that memebox post or gardenbux post not some random one".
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
const SECRET = 'post-share-22052-fixture-secret-long-enough-x';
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

test('a shared MemeBox or TheGardenBux link opens that exact post; removed posts say so', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22052-'));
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
    const call = (pathname, { user, method = 'GET' } = {}) => fetch(base + pathname, { method, headers: headers(user) });
    const { default: sharp } = await import('sharp');
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: 'green' } }).png().toBuffer();
    const upload = async (pathname, user, fields) => {
      const form = new FormData();
      for (const [name, value] of Object.entries(fields)) form.append(name, value);
      form.append('media', new Blob([png], { type: 'image/png' }), 'leaf.png');
      return fetch(base + pathname, { method: 'POST', headers: headers(user), body: form });
    };

    // ---- MemeBox: anyone (logged in or not) gets the post in the feed's own shape ----
    const posted = await upload('/api/memes/posts', 5, { title: 'Shared meme', description: 'From a link' });
    assert.equal(posted.status, 201, await posted.clone().text());
    const memeId = (await posted.json()).id;
    for (const user of [null, 3]) {
      const shared = await call(`/api/memes/posts/shared/${memeId}`, { user });
      assert.equal(shared.status, 200);
      const { post } = await shared.json();
      assert.equal(post.id, memeId);
      assert.equal(post.title, 'Shared meme');
      assert.equal(post.username, 'ugardener');
      assert.equal(post.images.length, 1);
      assert.equal(typeof post.comment_count, 'number');
    }
    assert.equal((await call('/api/memes/posts/shared/0')).status, 400);
    assert.equal((await call('/api/memes/posts/shared/abc')).status, 400);
    assert.equal((await call('/api/memes/posts/shared/999999')).status, 404);
    assert.equal((await call(`/api/memes/posts/${memeId}`, { user: 5, method: 'DELETE' })).status, 200);
    const gone = await call(`/api/memes/posts/shared/${memeId}`);
    assert.equal(gone.status, 404);
    assert.equal((await gone.json()).error, 'That MemeBox post was removed.');

    // ---- TheGardenBux: logged in only; ?first=<id> puts that post in "shared" ----
    const g1 = await (await upload('/api/gardenbux/posts', 1, { caption: 'Older post' })).json();
    const g2 = await (await upload('/api/gardenbux/posts', 1, { caption: 'Newer post' })).json();
    assert.ok(g1.post?.id && g2.post?.id, JSON.stringify(g1));
    assert.equal((await call(`/api/gardenbux/posts?first=${g1.post.id}`)).status, 401, 'TheGardenBux needs a login');
    const opened = await (await call(`/api/gardenbux/posts?first=${g1.post.id}`, { user: 1 })).json();
    assert.equal(opened.shared.id, g1.post.id);
    assert.equal(opened.shared.caption, 'Older post');
    assert.equal(opened.posts[0].id, g2.post.id, 'the list itself is unchanged (newest first); the window moves the shared one to the front');
    const plain = await (await call('/api/gardenbux/posts', { user: 1 })).json();
    assert.equal('shared' in plain, false);
    const missing = await (await call('/api/gardenbux/posts?first=999999', { user: 1 })).json();
    assert.equal(missing.shared, null, 'a removed post answers null, so the window says it was removed');
    assert.equal((await call(`/api/gardenbux/posts/${g1.post.id}/delete`, { user: 1, method: 'POST' })).status, 200);
    assert.equal((await (await call(`/api/gardenbux/posts?first=${g1.post.id}`, { user: 1 })).json()).shared, null);
    // A member while TheGardenBux is closed: refused like any other look.
    assert.equal((await call(`/api/gardenbux/posts?first=${g2.post.id}`, { user: 3 })).status, 403);
  } finally {
    if (child && child.exitCode === null) { child.kill('SIGTERM'); await sleep(300); }
    await rm(directory, { recursive: true, force: true });
  }
});

test('Share buttons sit at the bottom right of every post and the links open that post', async () => {
  const lib = await readFile(path.join(src, 'lib', 'post-share.ts'), 'utf8');
  assert.ok(lib.includes("meme: 'uhubmeme', garden: 'uhubgarden'"));
  assert.ok(lib.includes("import { shareLink } from './product-share';"), 'same share sheet / copy as the product Share');
  const app = await readFile(path.join(src, 'App.tsx'), 'utf8');
  assert.ok(app.includes('readSharedPostsFromUrl().length') && app.includes("params.delete('uhubmeme')") && app.includes("params.delete('uhubgarden')"));
  const hub = await readFile(path.join(src, 'features', 'profile', 'MainUhubFeatureV001ForMyProfileModal.tsx'), 'utf8');
  assert.ok(hub.includes("if (peekSharedPost('meme'))") && hub.includes("setBroadcastView('UnionNews#14')"));
  assert.ok(hub.includes("showUhubToast('Log in to see this TheGardenBux post.'") && hub.includes('setIsGardenBuxOpen(true)'));
  const meme = await readFile(path.join(src, 'features', 'profile', 'TheMemeBoxImplementation001.jsx'), 'utf8');
  assert.ok(meme.includes('data-meme-share={displayPost.id}') && meme.includes('justifyContent: "flex-end"'));
  assert.ok(meme.includes('fetch(`/api/memes/posts/shared/${sharedId}`') && meme.includes('setPinnedPostId(first.id)'));
  assert.ok(meme.includes('(pinnedPostId != null && displayPost?.id === pinnedPostId)'), 'a shared post does not rotate away by itself');
  assert.ok(meme.includes('"That MemeBox post was removed."'));
  const garden = await readFile(path.join(src, 'features', 'gardenbux', 'GardenBuxModal.tsx'), 'utf8');
  assert.ok(garden.includes('data-gardenbux-share={item.id}') && garden.includes('className="mt-1 flex items-center justify-end gap-2" data-gardenbux-share-row'));
  assert.ok(garden.includes("takeSharedPost('garden')") && garden.includes('?first=${sharedId}') && garden.includes('setPinnedId(first.id)'));
  assert.ok(garden.includes("setNotice('That TheGardenBux post was removed.')"));
  const memeStats = await readFile(path.join(root, 'server', 'memebox-stats.ts'), 'utf8');
  const gardenStats = await readFile(path.join(root, 'server', 'gardenbux-stats.ts'), 'utf8');
  assert.ok(memeStats.includes("'share', // 22.052") && gardenStats.includes("'share link', // 22.052"));
});
