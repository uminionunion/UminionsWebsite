// README 22.018 (batch 4, Quest 5 code side, 2026-12-16): caching.
//   1. uploaded files (unique names) are kept a year, "immutable"; the photo library stays no-store
//   2. public lists are kept a minute by the visitor's own browser ("private"), and an unchanged list answers 304, squeezed or not
// Build first: `npm run build` (the test runs dist/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import express from 'express';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = 'batch-four-fixture-secret-that-is-long-enough';
const dist = file => pathToFileURL(path.join(root, 'dist', 'server', file)).href;
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};

test('uploads are kept a year (immutable); the short-list rule matches only the public lists', async () => {
  const { UPLOAD_CACHE } = await import(dist('static-serve.js'));
  const { isShortList } = await import(dist('public-read-cache.js'));
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-batch4-'));
  await mkdir(path.join(directory, 'memes'), { recursive: true });
  await writeFile(path.join(directory, 'memes', 'a.webp'), 'not really a picture');
  const app = express();
  app.use('/api/uploads', express.static(directory, UPLOAD_CACHE));
  const server = await new Promise(resolve => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  try {
    const answer = await fetch(`http://127.0.0.1:${server.address().port}/api/uploads/memes/a.webp`);
    assert.equal(answer.status, 200);
    assert.equal(answer.headers.get('cache-control'), 'public, max-age=31536000, immutable');
    assert.equal(answer.headers.get('x-content-type-options'), 'nosniff');
  } finally {
    server.close();
    await rm(directory, { recursive: true, force: true });
  }
  for (const yes of ['/api/products/store/5', '/api/uhome-hub-buttons', '/api/site-pages/about', '/api/broadcasts/union-news-14/images']) assert.equal(isShortList(yes), true, yes);
  for (const no of ['/api/products/user/5', '/api/auth/me', '/api/products/store/5/x', '/api/site-settings', '/api/umimail']) assert.equal(isShortList(no), false, no);
});

test('public lists: one minute in the browser, then 304 when unchanged (squeezed and plain)', { timeout: 120000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-batch4-api-'));
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  let child;
  let errors = '';
  try {
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    fixture.prepare('INSERT INTO users(id,username,password) VALUES (1,?,?)').run('uadmin', 'not-a-real-password');
    fixture.close();
    const apiPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));
    for (let i = 0; i < 12; i += 1) {
      db.prepare("INSERT INTO MainHubUpgradeV001ForProducts(name,store_type,store_id,user_id,price,is_in_trash) VALUES (?,'main',5,1,20,0)").run(`Poster number ${i} ${'x'.repeat(200)}`);
    }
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
    const base = `http://127.0.0.1:${apiPort}`;
    for (const encoding of ['br, gzip', 'identity']) {
      const first = await fetch(`${base}/api/products/store/5`, { headers: { 'Accept-Encoding': encoding } });
      assert.equal(first.status, 200, encoding);
      assert.equal(first.headers.get('cache-control'), 'private, max-age=60', encoding);
      if (encoding !== 'identity') assert.match(first.headers.get('content-encoding') || '', /^(br|gzip)$/);
      const tag = first.headers.get('etag');
      assert.ok(tag, `an ETag (${encoding})`);
      assert.equal((await first.json()).length, 12);
      // fetch() adds "Cache-Control: no-cache" to a request with If-None-Match unless one is given; a browser's own check does not
      const again = await fetch(`${base}/api/products/store/5`, { headers: { 'Accept-Encoding': encoding, 'If-None-Match': tag, 'Cache-Control': 'max-age=0' } });
      assert.equal(again.headers.get('etag'), tag);
      assert.equal(again.status, 304, `unchanged = 304 (${encoding})`);
    }
    const forced = await fetch(`${base}/api/products/store/5`, { headers: { 'Accept-Encoding': 'br', 'If-None-Match': '*', 'Cache-Control': 'no-cache' } });
    assert.equal(forced.status, 200, 'no-cache always gets the full answer');
    const plain = await fetch(`${base}/api/products/user/1`);
    assert.notEqual(plain.headers.get('cache-control'), 'private, max-age=60', 'other routes are not changed');
  } finally {
    if (child && child.exitCode === null) { child.kill(); await new Promise(resolve => child.once('exit', resolve)); }
    if (fixture.open) fixture.close();
    if (seed.open) seed.close();
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
