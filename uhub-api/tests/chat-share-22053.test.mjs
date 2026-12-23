// README 22.053 (Salem): "lets also make sure the bottom right of each individual chatroom of uHome-Hub (even user created ones from uHub
// chat 10) has a share button that leads back to that specific chatroom." Plus the X on a MemeBox post opened from a shared link.
// Real server with a throwaway database (deleted at the end). Build first: `npm run build` (this runs dist/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(root, '..');
const src = path.join(repo, 'includes', 'uhub', 'src');
const SECRET = 'chat-share-22053-fixture-secret-long-enough-x';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};

async function postShareModule(search) {
  const code = ts.transpileModule(await readFile(path.join(src, 'lib', 'post-share.ts'), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const context = vm.createContext({ window: { location: { origin: 'https://www.uminion.com', search } }, URLSearchParams });
  const module = new vm.SourceTextModule(code, { context });
  await module.link(async () => new vm.SyntheticModule(['shareLink'], function () { this.setExport('shareLink', async () => 'copied'); }, { context }));
  await module.evaluate();
  return module.namespace;
}

test('chat links: ?uhubchat=<page>-<room> and u<member room id>, only real rooms', async () => {
  const cases = [
    ['?uhubchat=1-1', { page: 1, room: 1 }], ['?uhubchat=30-7', { page: 30, room: 7 }], ['?uhubchat=10-3', { page: 10, room: 3 }],
    ['?uhubchat=u42', { page: 10, userRoomId: 42 }], ['?uhubchat=U7', { page: 10, userRoomId: 7 }],
    ['?uhubchat=10-4', null], ['?uhubchat=31-1', null], ['?uhubchat=0-1', null], ['?uhubchat=5-8', null], ['?uhubchat=u0', null],
    ['?uhubchat=abc', null], ['', null],
  ];
  for (const [search, expected] of cases) {
    const lib = await postShareModule(search);
    assert.deepEqual(lib.readSharedChatFromUrl() && { ...lib.readSharedChatFromUrl() }, expected, search);
    if (expected) {
      assert.deepEqual({ ...lib.peekSharedChat() }, expected);
      lib.clearSharedChat();
      assert.equal(lib.peekSharedChat(), null);
    }
  }
  const lib = await postShareModule('');
  assert.equal(lib.chatShareLink({ page: 14, room: 2 }), 'https://www.uminion.com/?uhubchat=14-2');
  assert.equal(lib.chatShareLink({ page: 10, userRoomId: 9 }), 'https://www.uminion.com/?uhubchat=u9');
  assert.equal(lib.postShareLink('meme', 12), 'https://www.uminion.com/?uhubmeme=12');
  assert.equal(lib.postShareLink('garden', 3), 'https://www.uminion.com/?uhubgarden=3');
  assert.equal(lib.postShareLink('meme', 'x'), null);
  const posts = await postShareModule('?uhubmeme=5&uhubgarden=6');
  assert.deepEqual([...posts.readSharedPostsFromUrl()], ['meme', 'garden']);
  assert.equal(posts.peekSharedPost('meme'), 5);
  assert.equal(posts.takeSharedPost('garden'), 6);
  assert.equal(posts.takeSharedPost('garden'), null);
});

test('one member-made room by id: who made it, banned or not, removed = 404', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22053-'));
  let child;
  let errors = '';
  try {
    const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
    const fixture = new Database(path.join(directory, 'database.sqlite'));
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    for (const [id, name] of [[1, 'uadmin'], [5, 'umaker'], [6, 'uguest']]) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
    fixture.close();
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
    const made = await fetch(`${base}/api/chatrooms`, { method: 'POST', headers: { ...headers(5), 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Seed swap' }) });
    assert.equal(made.status, 201, await made.clone().text());
    const roomId = (await made.json()).id;
    const one = async user => { const response = await fetch(`${base}/api/chatrooms/${roomId}`, { headers: headers(user) }); return { status: response.status, body: await response.json() }; };
    const visitor = await one(null);
    assert.equal(visitor.status, 200);
    assert.deepEqual({ id: visitor.body.room.id, title: visitor.body.room.title, creator: visitor.body.room.creator, isMine: visitor.body.room.isMine, bannedMe: visitor.body.room.bannedMe },
      { id: roomId, title: 'Seed swap', creator: 'umaker', isMine: false, bannedMe: false });
    assert.equal((await one(5)).body.room.isMine, true);
    const db = new Database(path.join(directory, 'database.sqlite'));
    const banColumns = db.prepare("PRAGMA table_info('user_chatroom_bans')").all().map(c => c.name);
    const row = { room_id: roomId, user_id: 6 };
    if (banColumns.includes('banned_by')) row.banned_by = 5;
    if (banColumns.includes('created_at')) row.created_at = new Date().toISOString();
    db.prepare(`INSERT INTO user_chatroom_bans (${Object.keys(row).join(',')}) VALUES (${Object.keys(row).map(() => '?').join(',')})`).run(...Object.values(row));
    assert.equal((await one(6)).body.room.bannedMe, true, 'a banned member is told so');
    assert.equal((await fetch(`${base}/api/chatrooms/abc`)).status, 400);
    const missing = await fetch(`${base}/api/chatrooms/999999`);
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).error, 'That chat room was removed.');
    db.prepare('DELETE FROM user_chatroom_bans WHERE room_id = ?').run(roomId);
    db.prepare('DELETE FROM user_chatrooms WHERE id = ?').run(roomId);
    assert.equal((await one(null)).status, 404);
    db.close();
  } finally {
    if (child && child.exitCode === null) { child.kill('SIGTERM'); await sleep(300); }
    await rm(directory, { recursive: true, force: true });
  }
});

test('Share sits at the bottom right of every chatroom; links open that room; the shared MemeBox post has an X', async () => {
  const chat = await readFile(path.join(src, 'features', 'uminion', 'MainUhubFeatureV001ForChatModal.tsx'), 'utf8');
  assert.ok(chat.includes('<div className="flex justify-end" data-chat-share-row>'), 'bottom right, under the message box and buttons');
  assert.ok(chat.includes("? (activeUserRoom ? { page: 10, userRoomId: activeUserRoom.id } : null)"), 'member rooms share their own room, the list shares nothing');
  assert.ok(chat.includes(': { page: modalNumber, room: activeTab + 1 };'));
  assert.ok(chat.includes('if (!(\'userRoomId\' in chat)) { if (chat.room - 1 !== activeTab) openTab(chat.room - 1); return; }'));
  assert.ok(chat.includes('fetch(`/api/chatrooms/${wanted}`') && chat.includes("setRoomNotice('You were banned from that chat room.')"));
  assert.ok(chat.includes("alert('You must be logged in to access this chatroom.');\n     return;\n   }\n   openTab(index);"), 'a click still asks to log in first');
  const hub = await readFile(path.join(src, 'features', 'profile', 'MainUhubFeatureV001ForMyProfileModal.tsx'), 'utf8');
  assert.ok(hub.includes('setActiveChatModal(chat.page);') && hub.includes("showUhubToast('Log in to join this chatroom.'"));
  const app = await readFile(path.join(src, 'App.tsx'), 'utf8');
  assert.ok(app.includes("params.delete('uhubchat');"));
  const meme = await readFile(path.join(src, 'features', 'profile', 'TheMemeBoxImplementation001.jsx'), 'utf8');
  // ~~data-meme-shared-close / "Shared with you" bar~~ (out of date, 22.054: a shared post opens its close-up, X at the top right)
  assert.ok(meme.includes('data-meme-closeup-x') && meme.includes('setIsZoomModalOpen(true); // 22.054'));
  const garden = await readFile(path.join(src, 'features', 'gardenbux', 'GardenBuxModal.tsx'), 'utf8');
  assert.ok(garden.includes('aria-label="Close TheGardenBux"'), 'TheGardenBux already has its X at the top right');
  const readme = await readFile(path.join(repo, 'README.md'), 'utf8');
  assert.match(readme, /^## 25\. Share buttons and their links/m);
  for (const link of ['?uhubproduct=', '?uhubopen=millionpixel', '?uhubmeme=', '?uhubgarden=', '?uhubchat=', '?unionradio=']) assert.ok(readme.includes(link), link);
});
