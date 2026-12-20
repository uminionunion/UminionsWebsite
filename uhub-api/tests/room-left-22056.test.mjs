// README 22.056 (Salem): "Make sure the traffic logs also shares with me how much database room there still is." Traffic page 6 "Room left",
// user id 1 only. Real server with a throwaway database (deleted at the end). Build first: `npm run build` (this runs dist/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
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
const SECRET = 'room-left-22056-fixture-secret-long-enough-xy';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};

test('Room left: user id 1 sees free disk, every database and every uploads folder; nobody else does', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22056-'));
  let child;
  let errors = '';
  try {
    const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
    const fixture = new Database(path.join(directory, 'database.sqlite'));
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    for (const [id, name] of [[1, 'uadmin'], [2, 'uminion'], [10, 'uA']]) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
    fixture.close();
    // Two uploads folders with known sizes.
    await mkdir(path.join(directory, 'uploads', 'memes'), { recursive: true });
    await mkdir(path.join(directory, 'uploads', 'gardenbux'), { recursive: true });
    await writeFile(path.join(directory, 'uploads', 'memes', 'a.jpg'), Buffer.alloc(300_000, 1));
    await writeFile(path.join(directory, 'uploads', 'memes', 'b.jpg'), Buffer.alloc(200_000, 1));
    await writeFile(path.join(directory, 'uploads', 'gardenbux', 'c.png'), Buffer.alloc(50_000, 1));
    const apiPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET,
      UMINION_WP_INTERNAL: 'http://127.0.0.1:9', UMIMAIL_QUIET_REQUESTS: '100000', UMINION_STORE_SYNC: 'off', UMINION_SIZES_FIRST_MS: '500' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));
    db.prepare('UPDATE users SET is_high_high_high_admin = 1 WHERE id IN (1, 2)').run();
    db.prepare('UPDATE users SET is_high_high_admin = 1, is_limited_admin = 1, is_traffic_viewer = 1 WHERE id = 10').run();
    db.close();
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
    const get = user => fetch(`${base}/api/monitor/room-left`, { headers: user ? { Cookie: `token=${tokenFor(user)}` } : {} });

    assert.equal((await get(null)).status, 401, 'a visitor');
    assert.equal((await get(2)).status, 403, 'a top admin who is not user id 1');
    assert.equal((await get(10)).status, 403, 'uA, a Traffic viewer');
    let body;
    for (let tries = 0; tries < 40; tries += 1) {
      const response = await get(1);
      assert.equal(response.status, 200);
      body = await response.json();
      if (body.uploads.folders.length) break;
      await sleep(250);
    }
    assert.ok(body.disks.length >= 1, 'at least the data disk');
    for (const disk of body.disks) {
      assert.ok(disk.total > 0 && disk.free >= 0 && disk.used >= 0 && Math.abs(disk.total - disk.used - disk.free) < 1);
      assert.ok(disk.freePercent >= 0 && disk.freePercent <= 100);
    }
    assert.match(body.disks[0].label, /Databases \+ uploads/);
    const names = body.databases.map(d => d.name);
    for (const file of ['database.sqlite', 'memebox.sqlite', 'logs.sqlite']) assert.ok(names.includes(file), file);
    assert.ok(body.databases.every(d => d.bytes > 0));
    assert.equal(body.databasesBytes, body.databases.reduce((a, d) => a + d.bytes, 0));
    const memes = body.uploads.folders.find(f => f.name === 'memes');
    const garden = body.uploads.folders.find(f => f.name === 'gardenbux');
    assert.deepEqual({ bytes: memes.bytes, files: memes.files }, { bytes: 500_000, files: 2 });
    assert.deepEqual({ bytes: garden.bytes, files: garden.files }, { bytes: 50_000, files: 1 });
    assert.ok(body.uploads.bytes >= 550_000);
    assert.equal(body.uploads.folders[0].name, 'memes', 'biggest folder first');
    assert.ok('daysOfDisk' in body && typeof body.growthPerDay === 'number');
  } finally {
    if (child && child.exitCode === null) { child.kill('SIGTERM'); await sleep(300); }
    await rm(directory, { recursive: true, force: true });
  }
});

test('the card is user id 1 only in the page too, and README 26 covers the growth steps', async () => {
  const page = await readFile(path.join(repo, 'includes', 'uhub', 'src', 'features', 'hub', 'HealthPages.tsx'), 'utf8');
  assert.ok(page.includes("const userOne = useAuth().user?.id === 1;") && page.includes('{userOne && <RoomLeftCard />}'));
  assert.ok(page.includes("useMonitor<RoomLeft>('room-left')"));
  const readme = await readFile(path.join(repo, 'README.md'), 'utf8');
  assert.match(readme, /^## 26\. Growing past one server/m);
  for (const heading of ['### 26.1 How it works today', '### 26.2 Step 1', '### 26.3 Step 2', '### 26.4 Step 3', '### 26.5 Step 4', '### 26.6 Redundancy', '### 26.7 Sharding', '### 26.8 Checklist']) {
    assert.ok(readme.includes(heading), heading);
  }
});
