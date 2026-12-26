// README 22.042 (Salem 2026-12-18, "soooooTINYYYYYYPatch"): one switch (Admin Hub → Store → Switches → Million-Pixel "Open") opens
// BOTH the palm tree (button 4, Million-Pixel#23) and the bee (button 14, TheGardenBux) for everyone; the uHub learns it from the
// public /api/features-open answer. Checked on a real server with a throwaway database (deleted at the end):
//   closed: only user id 1; open: everyone; closed again: only user id 1; the old gardenbux_open key alone still opens TheGardenBux;
//   opening gives nobody tickets (tickets still come only from paid orders); the coordinates lookup (0–999 only); a coat lands in layer 1.
// Plus source checks for the new layout (layers left, pixel box right with coordinates + colour picker, cash stacks below), the wrench on
// button 24, the yellow palm tree and TheGardenBux's centred header, green X and 14px text.
// Build first: `npm run build` (this runs dist/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(root, '..');
const SECRET = 'million-pixel-22042-fixture-secret-long-enough';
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
  for (const [id, name] of [[1, 'uadmin'], [5, 'upainter'], [6, 'ugardener']]) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
  fixture.close();
}

test('one switch opens the palm tree and the bee for everyone; closed again = user id 1 only; no free tickets; coordinates; layers', { timeout: 120000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22042-'));
  let child;
  let errors = '';
  try {
    freshDatabase(directory);
    const apiPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET,
      UMINION_WP_INTERNAL: 'http://127.0.0.1:9', UMIMAIL_QUIET_REQUESTS: '100000', UMINION_STORE_SYNC: 'off' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));
    const entry = new URL(`file://${path.join(root, 'dist', 'server', 'index.js')}`).href;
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
    const call = (pathname, { user, method = 'GET', body } = {}) => fetch(base + pathname, {
      method, headers: { ...headers(user), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
    });
    const json = async (...args) => (await call(...args)).json();
    const openAnswer = () => json('/api/features-open');
    const flip = (open, user = 1) => call('/api/million-pixel/admin/open', { user, method: 'PUT', body: { open } });
    const key = name => db.prepare('SELECT value FROM SecretSettings WHERE key = ?').get(name)?.value ?? null;
    const tickets = id => db.prepare('SELECT total_pixeltickets AS n FROM MillionPixelUserTickets WHERE user_id = ?').get(id)?.n ?? 0;
    const ledger = id => db.prepare('SELECT COUNT(*) AS n FROM PixelTicketLedger WHERE user_id = ?').get(id).n;

    // ---- Closed (the default): the public answer says no to both; only user id 1 gets in ----
    assert.deepEqual(await openAnswer(), { millionPixel: false, gardenBux: false }, 'logged out, closed');
    assert.equal((await json('/api/million-pixel/inventory', { user: 5 })).open, false);
    assert.equal((await json('/api/million-pixel/inventory', { user: 1 })).open, true, 'user id 1 always');
    assert.equal((await call('/api/gardenbux/posts', { user: 6 })).status, 403, 'the bee is closed to members');
    assert.equal((await call('/api/gardenbux/posts', { user: 1 })).status, 200);
    const shut = await call('/api/million-pixel/pixels/10/10/change', { user: 5, method: 'POST', body: { color: '#ff0000' } });
    assert.notEqual(shut.status, 200, 'a member cannot paint while it is closed');
    assert.equal((await flip(true, 5)).status, 403, 'only user id 1 flips the switch');
    assert.equal(key('million_pixel_open'), null);

    // ---- Open: one press writes both keys; everyone gets both buttons ----
    const opened = await (await flip(true)).json();
    assert.deepEqual(opened, { open: true, gardenBux: true });
    assert.equal(key('million_pixel_open'), 'yes');
    assert.equal(key('gardenbux_open'), 'yes');
    assert.deepEqual(await openAnswer(), { millionPixel: true, gardenBux: true }, 'logged-out visitors see it is open too');
    assert.equal((await json('/api/million-pixel/inventory', { user: 5 })).open, true);
    assert.equal((await call('/api/gardenbux/posts', { user: 6 })).status, 200, 'the bee opens for members');
    // Opening gives nobody tickets: a member with 0 cannot paint (402), and no ledger row was written.
    const poor = await call('/api/million-pixel/pixels/10/10/change', { user: 5, method: 'POST', body: { color: '#ff0000' } });
    assert.equal(poor.status, 402);
    assert.match((await poor.json()).error, /Insufficient/);
    assert.equal(tickets(5), 0);
    assert.equal(ledger(5), 0);

    // ---- The coordinates box: whole numbers 0–999 only ----
    for (const bad of ['1000/0', '0/1000', '-1/5', '1.5/2', 'abc/3']) assert.equal((await call(`/api/million-pixel/pixels/${bad}`)).status, 400, bad);
    const corner = await json('/api/million-pixel/pixels/999/999');
    assert.equal(corner.empty, true);
    assert.equal(corner.nextCost, 1);
    assert.equal(corner.nextLayer, 1);

    // ---- A coat lands in layer 1 and the lookup says "taken" (user id 1, 1 test ticket written straight in, removed with the folder) ----
    db.prepare('INSERT INTO MillionPixelUserTickets(user_id, total_pixeltickets) VALUES (1, 1) ON CONFLICT(user_id) DO UPDATE SET total_pixeltickets = 1').run();
    const painted = await call('/api/million-pixel/pixels/420/122/change', { user: 1, method: 'POST', body: { color: '#22c55e' } });
    assert.equal(painted.status, 200, errors);
    const taken = await json('/api/million-pixel/pixels/420/122', { user: 1 });
    assert.equal(taken.empty, false);
    assert.equal(taken.mine, true);
    assert.equal(taken.pixel.change_count, 1);
    assert.equal(taken.nextCost, 2);
    assert.equal(taken.layers.length, 1);
    const layerOne = await json('/api/million-pixel/pixels?historyPage=1');
    assert.ok(layerOne.pixels.some(p => p.x === 420 && p.y === 122 && p.color === '#22c55e'), 'layer 1 shows the coat');
    assert.equal((await json('/api/million-pixel/pixels?historyPage=2')).pixels.length, 0);

    // ---- Closed again: back to user id 1 only, both buttons ----
    assert.deepEqual(await (await flip(false)).json(), { open: false, gardenBux: false });
    assert.deepEqual(await openAnswer(), { millionPixel: false, gardenBux: false });
    assert.equal((await call('/api/gardenbux/posts', { user: 6 })).status, 403);
    assert.equal((await json('/api/million-pixel/inventory', { user: 5 })).open, false);

    // ---- The older gardenbux_open key alone still opens TheGardenBux (and only it) ----
    db.prepare("UPDATE SecretSettings SET value = 'yes' WHERE key = 'gardenbux_open'").run();
    assert.deepEqual(await openAnswer(), { millionPixel: false, gardenBux: true });
    assert.equal((await call('/api/gardenbux/posts', { user: 6 })).status, 200);
    db.close();
  } finally {
    if (child) child.kill();
    await rm(directory, { recursive: true, force: true });
  }
});

test('the new Million-Pixel layout, the buttons and TheGardenBux header (source checks)', async () => {
  const src = file => readFile(path.join(repo, 'includes', 'uhub', 'src', file), 'utf8');
  const board = await src('features/profile/MillionPixelView.tsx');
  assert.match(board, /data-pixel-layer-column/, 'layers are a column');
  assert.ok(board.indexOf('data-pixel-layer-column') < board.indexOf('data-pixel-board'), 'the layer column comes before (left of) the board');
  assert.ok(board.indexOf('data-pixel-board') < board.indexOf('data-pixel-packs'), 'the packs come after (below) the board');
  assert.ok(board.indexOf('data-pixel-packs') < board.indexOf('data-pixel-side'), 'the pixel box is the right-hand column');
  for (const piece of ['data-pixel-find', 'data-pixel-find-x', 'data-pixel-find-y', 'findPixel', 'is available', '<CashStack', '<PixelColourPicker', 'buy a pack below the board', 'data-pixel-marker', 'isNativeApp']) assert.ok(board.includes(piece), piece);
  assert.ok(!board.includes('>Buy PixelTickets:<'), 'the blue text links are gone');
  assert.match(board, /useInventory\(Boolean\(user\)\)/);
  assert.match(board, /data-pixel-state="empty"/);
  const stack = await src('features/profile/MillionPixelCashStack.tsx');
  assert.match(stack, /stack of cash/);
  const picker = await src('features/profile/PixelColourPicker.tsx');
  for (const piece of ['PIXEL_PALETTE', 'type="color"', 'data-pixel-colour-hex', 'role="radiogroup"']) assert.ok(picker.includes(piece), piece);
  const grid = await src('features/custom-buttons/CustomButtonGrid.tsx');
  // ~~assert.match(grid, /page === 2 && slot === 24\) return <Wrench \/>/, 'the wrench is button 24');~~ (out of date, umiRO 2026-12-23)
  // ~~assert.match(grid, /page === 2 && slot === 24\) return <Swords /, 'button 24 is umiRO (crossed swords)');~~
  // (out of date, Salem 2026-12-25: umiRO is not part of the uHub; button 24 shows its number like other plain buttons)
  assert.doesNotMatch(grid, /^\s*if \(page === 2 && slot === 24\) return/m, 'button 24 is a plain button');
  assert.match(grid, /slot === 4 && !mayUseMillionPixel\(user\?\.id, open\)/, 'the palm tree follows the switch');
  assert.match(grid, /slot === 14 && !mayUseGardenBux\(user\?\.id, open\)/, 'the bee follows the switch');
  assert.match(grid, /uhub-millionpixel-button/);
  assert.match(await src('index.css'), /\.uhub-millionpixel-button \{[^}]*linear-gradient\(45deg, #a16207[^}]*#fde047/, 'bright yellow gradient');
  const actions = await src('features/custom-buttons/custom-button-actions.ts');
  assert.match(actions, /buttonNumber === 4 && !mayUseMillionPixel\(user\?\.id, open\)/);
  const open = await src('lib/features-open.ts');
  assert.match(open, /\/api\/features-open/);
  assert.match(open, /mayUseMillionPixel = \(userId[^\n]*userId === 1 \|\| open\.millionPixel/);
  assert.match(await src('features/store/StoreAdminPanel.tsx'), /setFeaturesOpen\(answer\?\.open === true\)/);
  const modal = await src('features/gardenbux/GardenBuxModal.tsx');
  assert.match(modal, /uhub-gardenbux-text14/);
  assert.match(modal, /className="relative border-b border-green-900 px-14 py-3 text-center" data-gardenbux-header/, 'title + caption centred');
  assert.match(modal, /absolute left-3 top-3[^"]*" data-gardenbux-header-bee>🐝/, 'the bee stays top-left');
  // ~~assert.match(modal, /data-gardenbux-close[\s\S]{0,120}border-green-500 bg-green-900/, 'the X uses the green colours');~~ (22.044: bigger X)
  assert.match(modal, /data-gardenbux-close[\s\S]{0,200}border-yellow-300 bg-gradient-to-b from-green-500 to-green-700/, 'the X uses the green colours');
  assert.match(await src('index.css'), /\.uhub-root \.uhub-gardenbux-text14 \{ font-size: 14px; \}/);
  const server = await readFile(path.join(root, 'server/million-pixel.ts'), 'utf8');
  assert.match(server, /if \(userId !== 1 && !\(await boardOpen\(\)\)\)/, 'the user-1 gate line stays');
  const readme = await readFile(path.join(repo, 'README.md'), 'utf8');
  assert.match(readme, /22\.042/);
});
