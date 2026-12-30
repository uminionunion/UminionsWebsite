// README 22.041 (Salem 2026-12-17): TheGardenBux end to end, on a real server with a throwaway database (deleted at the end).
//   Posts of up to 30 pictures/videos, every post starts at +1 (the owner's own 👍, own votes allowed), 1 Black ticket (1 PixelTicket)
//   the first time a post reaches +10, +20, +30 … (each mark once, ever; at most 100 per member), umiMail on each; −5 hidden,
//   −10 reported to user id 1 only, −30 removed; user id 1: +10, remove, ban from TheGardenBux, PermaBan, all with undo and all logged;
//   the Admin Hub switch pauses the tickets; the ledger keeps them apart (source 'gardenbux'); Traffic page 21; 50,000 sign-ups a day.
// Build first: `npm run build` (this runs dist/).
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
const SECRET = 'gardenbux-22041-fixture-secret-long-enough-x';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};
const VOTERS = Array.from({ length: 40 }, (_, i) => 100 + i);

function freshDatabase(directory) {
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
  seed.close();
  const users = [[1, 'uadmin'], [3, 'usalem'], [5, 'ugardener'], [6, 'uneighbour'], [7, 'ulatecomer'], [10, 'uA'], ...VOTERS.map(id => [id, `uvoter${id}`])];
  for (const [id, name] of users) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
  fixture.close();
}

test('TheGardenBux: posts, votes, Black tickets, −5/−10/−30, admin tools with undo, pause switch, ledger, Traffic, sign-up cap', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22041-'));
  let child;
  let errors = '';
  try {
    freshDatabase(directory);
    const apiPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET,
      UMINION_WP_INTERNAL: 'http://127.0.0.1:9', UMIMAIL_QUIET_REQUESTS: '100000', UMINION_STORE_SYNC: 'off' };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const db = new Database(path.join(directory, 'database.sqlite'));
    // uA (user id 10): a limited admin who may watch Traffic.
    db.prepare('UPDATE users SET is_high_high_admin = 1, is_limited_admin = 1, is_traffic_viewer = 1 WHERE id = 10').run();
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
    const call = (pathname, { user, method = 'GET', body } = {}) => fetch(base + pathname, {
      method, headers: { ...headers(user), ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined,
    });
    const json = async (...args) => (await call(...args)).json();
    const { default: sharp } = await import('sharp');
    const png = colour => sharp({ create: { width: 4, height: 4, channels: 3, background: colour } }).png().toBuffer();
    const share = async (user, count = 1, caption = 'My tomatoes') => {
      const form = new FormData();
      form.append('caption', caption);
      for (let i = 0; i < count; i += 1) form.append('media', new Blob([await png(i % 2 ? 'green' : 'red')], { type: 'image/png' }), `plant${i}.png`);
      return fetch(`${base}/api/gardenbux/posts`, { method: 'POST', headers: headers(user), body: form });
    };
    const vote = (postId, user, value) => call(`/api/gardenbux/posts/${postId}/vote`, { user, method: 'POST', body: { vote: value } });
    const tickets = id => db.prepare('SELECT total_pixeltickets AS n FROM MillionPixelUserTickets WHERE user_id = ?').get(id)?.n ?? 0;
    const gardenRows = id => db.prepare("SELECT ref, delta, source FROM PixelTicketLedger WHERE user_id = ? AND source = 'gardenbux' ORDER BY id").all(id);
    const mails = (id, like) => db.prepare('SELECT COUNT(*) AS n FROM UmiMail WHERE owner_id = ? AND subject LIKE ?').get(id, like).n;
    const postRow = id => db.prepare('SELECT * FROM GardenBuxPosts WHERE id = ?').get(id);
    const lastLog = action => db.prepare('SELECT * FROM GardenBuxAdminLog WHERE action = ? ORDER BY id DESC LIMIT 1').get(action);
    const setGiving = on => call('/api/site-settings', { user: 1, method: 'PUT', body: { settings: { gardenBuxGivingTickets: on } } });

    // ---- 1. Closed: only user id 1 for now (everyone else 403); logged out 401 ----
    assert.equal((await call('/api/gardenbux/posts')).status, 401);
    const closed = await call('/api/gardenbux/posts', { user: 5 });
    assert.equal(closed.status, 403);
    assert.equal((await closed.json()).closed, true);
    assert.equal((await share(5)).status, 403, 'a member cannot post while it is closed');
    const first = await json('/api/gardenbux/posts', { user: 1 });
    assert.equal(first.title, 'TheGardenBux');
    assert.equal(first.caption, 'Share your Garden & Self: Gardening for upvotes! For every 10 upvotes? Win a BlackTicket for the MillionPixelBoard!');
    assert.deepEqual(first.me, { ticketsWon: 0, maxTickets: 100, banned: false, admin: true });
    assert.equal(first.maxFiles, 30);
    assert.equal(first.givingTickets, true);
    // The test opens it to members (the same switch Quest 154 will flip).
    db.prepare("INSERT INTO SecretSettings(key, value) VALUES ('gardenbux_open', 'yes')").run();
    const memberView = await json('/api/gardenbux/posts', { user: 5 });
    assert.equal(memberView.me.admin, false);

    // ---- 2. Posts: 1–30 files; the post starts at +1 with the owner's own 👍 ----
    const tooMany = await share(5, 31);
    assert.ok(tooMany.status === 400 || tooMany.status === 413, `31 files refused (${tooMany.status})`);
    const bad = new FormData();
    bad.append('media', new Blob([Buffer.from('this is not a picture at all')], { type: 'image/png' }), 'fake.png');
    assert.equal((await fetch(`${base}/api/gardenbux/posts`, { method: 'POST', headers: headers(5), body: bad })).status, 400, 'a fake picture is refused');
    const made = await share(5, 3);
    assert.equal(made.status, 201, errors);
    const post = (await made.json()).post;
    assert.equal(post.media.length, 3);
    assert.equal(post.score, 1);
    assert.equal(post.upvotes, 1);
    assert.equal(post.myVote, 1);
    assert.ok(post.media.every(m => m.kind === 'picture' && m.url.startsWith('/api/uploads/gardenbux/')));
    // Own votes are allowed: taking back the own 👍 → 0; 👎 → −1; back to 👍 → +1.
    assert.equal((await (await vote(post.id, 5, 1)).json()).post.score, 0);
    assert.equal((await (await vote(post.id, 5, -1)).json()).post.score, -1);
    assert.equal((await (await vote(post.id, 5, 1)).json()).post.score, 1);
    assert.equal((await vote(post.id, 5, 2)).status, 400);

    // ---- 3. −9 then back up to +1 pays nothing; +10 pays 1 Black ticket once; down and back to +10 pays nothing ----
    for (const id of VOTERS.slice(0, 10)) assert.equal((await vote(post.id, id, -1)).status, 200);
    assert.equal(postRow(post.id).downvotes, 10);
    for (const id of VOTERS.slice(0, 10)) await vote(post.id, id, -1); // take them back
    for (const id of VOTERS.slice(0, 8)) await vote(post.id, id, 1); // +9
    assert.equal(postRow(post.id).upvotes - postRow(post.id).downvotes, 9);
    assert.equal(tickets(5), 0);
    const reach = await (await vote(post.id, VOTERS[8], 1)).json(); // +10
    assert.equal(reach.post.score, 10);
    assert.equal(reach.ticketsPaid, 1);
    assert.equal(tickets(5), 1);
    assert.deepEqual(gardenRows(5), [{ ref: `gardenbux:${post.id}:10`, delta: 1, source: 'gardenbux' }]);
    await sleep(200);
    assert.equal(mails(5, 'You earned a BlackTicket%'), 1, 'umiMail to the winner');
    await vote(post.id, VOTERS[9], -1); // +9
    await vote(post.id, VOTERS[10], -1); // +8
    await vote(post.id, VOTERS[10], -1); // taken back: +9
    const again = await (await vote(post.id, VOTERS[9], -1)).json(); // taken back: +10 again
    assert.equal(again.post.score, 10);
    assert.equal(again.ticketsPaid, 0, 'the +10 mark never pays twice');
    assert.equal(tickets(5), 1);
    const feed5 = await json('/api/gardenbux/posts', { user: 5 });
    assert.equal(feed5.me.ticketsWon, 1);
    assert.equal(feed5.posts[0].ticketsEarned, 1);

    // ---- 4. The pause switch (Admin Hub → Site settings): No = no tickets; Yes = the waiting mark is paid at the next vote ----
    assert.equal((await call('/api/site-settings', { user: 5, method: 'PUT', body: { settings: { gardenBuxGivingTickets: false } } })).status, 403);
    assert.equal((await setGiving(false)).status, 200);
    assert.equal((await json('/api/gardenbux/posts', { user: 5 })).givingTickets, false);
    for (const id of VOTERS.slice(11, 21)) await vote(post.id, id, 1); // +20 while paused
    assert.equal(postRow(post.id).upvotes - postRow(post.id).downvotes, 20);
    assert.equal(tickets(5), 1, 'paused: +20 paid nothing');
    assert.equal((await setGiving(true)).status, 200);
    const resumed = await (await vote(post.id, VOTERS[21], 1)).json(); // +21
    assert.equal(resumed.ticketsPaid, 1, 'the +20 mark waited and is paid now');
    assert.equal(tickets(5), 2);

    // ---- 5. user id 1's +10: pays the +30 mark at once; non-admins are refused; undo takes the points off and keeps the ticket ----
    assert.equal((await call(`/api/gardenbux/posts/${post.id}/boost`, { user: 5, method: 'POST' })).status, 403);
    assert.equal((await call(`/api/gardenbux/posts/${post.id}/boost`, { user: 10, method: 'POST' })).status, 403, 'uA cannot use the admin tools');
    const boosted = await (await call(`/api/gardenbux/posts/${post.id}/boost`, { user: 1, method: 'POST' })).json();
    assert.equal(boosted.post.score, 31);
    assert.equal(boosted.ticketsPaid, 1);
    assert.equal(tickets(5), 3);
    const undoBoost = await (await call(`/api/gardenbux/admin-log/${boosted.logId}/undo`, { user: 1, method: 'POST' })).json();
    assert.equal(undoBoost.undone, 'boost');
    assert.equal(postRow(post.id).admin_bonus, 0);
    assert.equal(tickets(5), 3, 'a ticket already given stays given');
    assert.equal((await call(`/api/gardenbux/admin-log/${boosted.logId}/undo`, { user: 1, method: 'POST' })).status, 409, 'undo once');
    assert.equal((await call(`/api/gardenbux/admin-log/${undoBoost.logId}/undo`, { user: 1, method: 'POST' })).status, 400, 'an undo cannot be undone');

    // ---- 6. The 100 limit: a member with 99 gets one more, then nothing ----
    const capPost = (await (await share(6, 1, 'Peppers')).json()).post;
    const seedReward = db.prepare("INSERT INTO GardenBuxRewards(post_id, mark, user_id, ref) VALUES (?, ?, 6, ?)");
    for (let i = 1; i <= 99; i += 1) seedReward.run(900000 + i, 10, `gardenbux:${900000 + i}:10`); // pretend history (no ledger rows; removed below)
    const capBoost = await (await call(`/api/gardenbux/posts/${capPost.id}/boost`, { user: 1, method: 'POST' })).json(); // +11
    assert.equal(capBoost.ticketsPaid, 1, 'the 100th ticket');
    const capBoost2 = await (await call(`/api/gardenbux/posts/${capPost.id}/boost`, { user: 1, method: 'POST' })).json(); // +21
    assert.equal(capBoost2.ticketsPaid, 0, 'never more than 100');
    assert.equal(tickets(6), 1);
    db.prepare('DELETE FROM GardenBuxRewards WHERE post_id > 900000').run();

    // ---- 7. Ban from TheGardenBux: no posting, voting or tickets; posts stay; undo lifts it ----
    assert.equal((await call('/api/gardenbux/users/1/ban', { user: 1, method: 'POST' })).status, 400, 'user id 1 can never be banned');
    const banned = await (await call('/api/gardenbux/users/6/ban', { user: 1, method: 'POST', body: { reason: 'Not gardening' } })).json();
    assert.equal(banned.banned, true);
    assert.equal((await share(6)).status, 403);
    assert.equal((await vote(post.id, 6, 1)).status, 403);
    assert.equal((await json('/api/gardenbux/posts', { user: 6 })).me.banned, true);
    assert.equal((await call(`/api/gardenbux/posts/${capPost.id}/report`, { user: 6, method: 'POST', body: { reason: 'x' } })).status, 403, 'a banned member cannot report either');
    assert.ok((await json('/api/gardenbux/posts', { user: 5 })).posts.some(p => p.id === capPost.id), 'the banned member\'s posts stay up');
    assert.equal((await call(`/api/gardenbux/admin-log/${banned.logId}/undo`, { user: 1, method: 'POST' })).status, 200);
    assert.equal((await vote(post.id, 6, 1)).status, 200, 'after undo they can vote again');

    // ---- 8. PermaBan from the whole site; undo lifts it ----
    const perma = await (await call('/api/gardenbux/users/7/permaban', { user: 1, method: 'POST' })).json();
    assert.equal(perma.permabanned, true);
    assert.equal(db.prepare('SELECT is_permabanned AS b FROM users WHERE id = 7').get().b, 1);
    assert.equal((await call(`/api/gardenbux/admin-log/${perma.logId}/undo`, { user: 1, method: 'POST' })).status, 200);
    assert.equal(db.prepare('SELECT is_permabanned AS b FROM users WHERE id = 7').get().b, 0);

    // ---- 9. Reports go to user id 1 only; −5 hidden, −10 auto-report + umiMail to user id 1, −30 removed; undo brings it back ----
    const badPost = (await (await share(3, 2, 'Not a garden')).json()).post;
    assert.equal((await call(`/api/gardenbux/posts/${badPost.id}/report`, { user: 5, method: 'POST', body: { reason: 'Not a garden' } })).status, 201);
    for (const id of VOTERS.slice(0, 6)) await vote(badPost.id, id, -1); // +1 − 6 = −5
    let shown = (await json('/api/gardenbux/posts', { user: 5 })).posts.find(p => p.id === badPost.id);
    assert.equal(shown.hidden, true, '−5 hides it');
    assert.ok(shown.media.length === 2, 'a hidden post is still sent, so a member can tap it to show it (Salem 2026-12-18)');
    await sleep(100);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM GardenBuxReports WHERE post_id = ? AND auto = 1').get(badPost.id).n, 0, '−5 only hides: no moderation yet');
    assert.equal(mails(1, `TheGardenBux: post #${badPost.id} reached%`), 0, '−5 sends user id 1 nothing');
    assert.equal(postRow(badPost.id).reported_at, null);
    for (const id of VOTERS.slice(6, 11)) await vote(badPost.id, id, -1); // −10
    await sleep(200);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM GardenBuxReports WHERE post_id = ? AND auto = 1').get(badPost.id).n, 1);
    assert.equal(mails(1, `TheGardenBux: post #${badPost.id} reached%`), 1, '−10 umiMails user id 1');
    assert.equal(mails(10, 'TheGardenBux%'), 0, 'nobody else gets the reports');
    assert.equal((await call('/api/gardenbux/admin', { user: 10 })).status, 403, 'reports are user id 1 only');
    const adminView = await json('/api/gardenbux/admin', { user: 1 });
    assert.equal(adminView.reports.filter(r => r.post_id === badPost.id).length, 2);
    let removed;
    for (const id of VOTERS.slice(11, 31)) removed = await (await vote(badPost.id, id, -1)).json(); // −30
    assert.equal(removed.removed, true);
    assert.equal(postRow(badPost.id), undefined, '−30 removes it');
    const autoRemove = lastLog('auto-remove');
    assert.equal(autoRemove.post_id, badPost.id);
    assert.ok(db.prepare("SELECT id FROM DeletedContent WHERE kind = 'gardenbux' AND item_id = ? AND is_deleted = 1").get(badPost.id));
    assert.equal((await call(`/api/gardenbux/admin-log/${autoRemove.id}/undo`, { user: 1, method: 'POST' })).status, 200);
    assert.ok(postRow(badPost.id), 'undo brings it back');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM GardenBuxMedia WHERE post_id = ?').get(badPost.id).n, 2, 'with its pictures');
    await vote(badPost.id, VOTERS[31], -1); // still past −30, but user id 1 brought it back: never removed by itself again
    assert.ok(postRow(badPost.id), 'kept after the undo');
    // user id 1's Remove and its undo.
    const manual = await (await call(`/api/gardenbux/posts/${badPost.id}/remove`, { user: 1, method: 'POST' })).json();
    assert.equal(manual.removed, true);
    assert.equal(postRow(badPost.id), undefined);
    assert.equal((await call(`/api/gardenbux/admin-log/${manual.logId}/undo`, { user: 1, method: 'POST' })).status, 200);
    assert.ok(postRow(badPost.id));
    const actions = db.prepare('SELECT action FROM GardenBuxAdminLog ORDER BY id').all().map(r => r.action);
    for (const action of ['boost', 'undo', 'ban', 'permaban', 'auto-remove', 'remove']) assert.ok(actions.includes(action), `${action} is logged`);

    // ---- 10. The ledger keeps TheGardenBux tickets apart, and a made-up TheGardenBux ref is refused ----
    const sources = db.prepare("SELECT source, SUM(delta) AS n FROM PixelTicketLedger GROUP BY source").all();
    assert.deepEqual(sources.find(s => s.source === 'gardenbux')?.n, 4, '3 for ugardener + 1 for uneighbour');
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM PixelTicketLedger WHERE source = 'purchase'").get().n, 0, 'none of them count as bought');

    // ---- 11. Traffic page 21 (every Traffic viewer, watch only) and page 20's TheGardenBux column ----
    assert.equal((await call('/api/monitor/gardenbux', { user: 5 })).status, 403);
    const page = await json('/api/monitor/gardenbux', { user: 10 });
    assert.equal(page.tickets.fromGardenBux, 4);
    assert.equal(page.tickets.inLedger, 4);
    assert.equal(page.tickets.bought, 0);
    assert.equal(page.check.problemCount, 0, JSON.stringify(page.check.problems));
    assert.equal(page.totals.posts, 3);
    assert.equal(page.totals.reports, 2);
    assert.equal(page.winners[0].user_id, 5);
    assert.equal(page.winners[0].tickets, 3);
    assert.equal(page.periods[0].tickets, 4);
    assert.ok(page.adminLog.length >= 8);
    const pixelPage = await json('/api/monitor/million-pixel', { user: 1 });
    assert.equal(pixelPage.sources.gardenbux.tickets, 4);
    assert.equal(pixelPage.periods[0].tickets.garden, 4);
    assert.equal(pixelPage.check.problemCount, 0, JSON.stringify(pixelPage.check.problems));
    const beacon = await fetch(`${base}/api/monitor/beacon`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: base },
      body: JSON.stringify({ s: 'abcdef0123456789', d: 'desktop', ev: [{ k: 'garden', n: 'open' }, { k: 'garden', n: 'upvote' }, { k: 'garden', n: 'not a button' }] }) });
    assert.ok(beacon.status < 300, `beacon answered ${beacon.status}`);
    // A broken ledger shows up in the ticket check (then put back).
    db.prepare("UPDATE PixelTicketLedger SET delta = 5 WHERE ref = ?").run(`gardenbux:${post.id}:10`);
    assert.ok((await json('/api/monitor/gardenbux', { user: 1 })).check.problemCount >= 1);
    db.prepare("UPDATE PixelTicketLedger SET delta = 1 WHERE ref = ?").run(`gardenbux:${post.id}:10`);

    // ---- 12. My stuff: the owner can delete their own post ----
    const stuff = await json('/api/my-stuff', { user: 3 });
    assert.ok(JSON.stringify(stuff).includes('TheGardenBux'));
    db.close();
  } finally {
    if (child && child.exitCode === null) { child.kill('SIGTERM'); await sleep(300); }
    await rm(directory, { recursive: true, force: true });
  }
});

test('TheGardenBux: the sign-up cap, ledger guard and source wiring', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22041-unit-'));
  try {
    freshDatabase(directory);
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    Object.assign(process.env, { DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, JWT_SECRET: SECRET });
    const db = new Database(path.join(directory, 'database.sqlite'));
    const { signupCapReached, SIGNUPS_PER_DAY_SITE, easternDayStart } = await import(pathToFileURL(path.join(root, 'dist', 'server', 'auth.js')).href);
    assert.equal(SIGNUPS_PER_DAY_SITE, 50000);
    // Salem 2026-12-18: the day starts at midnight Eastern time (daylight saving included), not a rolling 24 hours.
    assert.equal(easternDayStart(Date.parse('2026-12-18T00:31:00Z')).toISOString(), '2026-12-17T05:00:00.000Z', 'winter: 7:31 PM EST belongs to Dec 17');
    assert.equal(easternDayStart(Date.parse('2026-12-18T05:00:00Z')).toISOString(), '2026-12-18T05:00:00.000Z', 'midnight EST starts the new day');
    assert.equal(easternDayStart(Date.parse('2026-12-18T04:59:59Z')).toISOString(), '2026-12-17T05:00:00.000Z', '11:59:59 PM EST is still the old day');
    assert.equal(easternDayStart(Date.parse('2026-07-04T03:30:00Z')).toISOString(), '2026-07-03T04:00:00.000Z', 'summer: midnight EDT = 04:00 UTC');
    assert.equal(easternDayStart(Date.parse('2026-03-08T12:00:00Z')).toISOString(), '2026-03-08T05:00:00.000Z', 'spring-forward day began at midnight EST');
    assert.equal(easternDayStart(Date.parse('2026-11-01T12:00:00Z')).toISOString(), '2026-11-01T04:00:00.000Z', 'fall-back day began at midnight EDT');
    const at = Date.parse('2026-12-18T02:00:00Z'); // 9 PM EST on Dec 17
    db.prepare('UPDATE users SET signed_up_at = ? WHERE id IN (5, 6, 7)').run('2026-12-17T05:00:01.000Z'); // just after midnight EST
    db.prepare('UPDATE users SET signed_up_at = ? WHERE id = 3').run('2026-12-17T04:59:59.000Z'); // 11:59:59 PM EST the day before
    assert.equal(await signupCapReached(3, at), true, '3 sign-ups since midnight Eastern reach a cap of 3');
    assert.equal(await signupCapReached(4, at), false, 'the sign-up one second before midnight Eastern belongs to the day before');
    assert.equal(await signupCapReached(3, Date.parse('2026-12-18T05:00:00Z')), false, 'the count starts again at the next midnight Eastern');
    assert.equal(await signupCapReached(), false);
    // Only a real TheGardenBux reward can add a 'gardenbux' ticket.
    const { creditPixelTickets } = await import(pathToFileURL(path.join(root, 'dist', 'server', 'inventory.js')).href);
    await assert.rejects(creditPixelTickets(5, 1, 'gardenbux:77:10', 'TheGardenBux: post #77 reached +10'));
    db.prepare("INSERT INTO GardenBuxRewards(post_id, mark, user_id, ref) VALUES (77, 10, 5, 'gardenbux:77:10')").run();
    await assert.rejects(creditPixelTickets(6, 1, 'gardenbux:77:10', 'wrong member'));
    await assert.rejects(creditPixelTickets(5, 3, 'gardenbux:77:10', 'wrong amount'));
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM PixelTicketLedger WHERE ref LIKE 'gardenbux:%'").get().n, 0);
    db.close();
    // Source checks: the button, the window, the switch, the Traffic page, the help pages and the README notes.
    const src = file => readFile(path.join(repo, 'includes', 'uhub', 'src', file), 'utf8');
    const grid = await src('features/custom-buttons/CustomButtonGrid.tsx');
    // ~~case 14: user id 1 bee, everyone else the wrench~~ (out of date, 22.042: the bee is button 14 for everyone, lit by the switch;
    // the wrench moved to button 24; million-pixel-22042.test.mjs checks the rest)
    assert.match(grid, /case 14: return <span[^>]*data-gardenbux-bee>🐝<\/span>;/);
    assert.match(grid, /uhub-gardenbux-button/);
    assert.match(await src('index.css'), /\.uhub-gardenbux-button \{[^}]*linear-gradient/);
    const actions = await src('features/custom-buttons/custom-button-actions.ts');
    assert.match(actions, /buttonNumber === 14 && mayUseGardenBux\(user\?\.id, open\) && ctx\.openGardenBux/);
    // ~~assert.match(actions, /page === 2 && buttonNumber === 24\) \{\s*window\.open\('https:\/\/github\.com\/uminionunion\/UminionsWebsite'/, 'the wrench is button 24 now');~~
    // (out of date, umiRO 2026-12-23: button 24 opens umiRO; umiro-button024.test.mjs checks it)
    // ~~assert.match(actions, /page === 2 && buttonNumber === 24\) \{\s*if \(ctx\.openUmiro\) ctx\.openUmiro\(\);/, 'button 24 opens umiRO');~~
    // (out of date, Salem 2026-12-25: umiRO opens from the front page's "Play umiRO?" button; button 24 is a plain button again)
    assert.doesNotMatch(actions, /openUmiro/, 'button 24 no longer opens umiRO');
    const modal = await src('features/gardenbux/GardenBuxModal.tsx');
    // ~~for (const piece of ['/api/gardenbux/posts', '/boost', '/remove', '/ban', '/permaban', '/admin-log/', 'HiddenByVotes']) assert.ok(modal.includes(piece), piece);~~
    // (out of date, 22.044 Salem D: the admin tools moved to Admin Hub → TheGardenBux, GardenBuxAdminPanel.tsx)
    for (const piece of ['/api/gardenbux/posts', 'HiddenByVotes']) assert.ok(modal.includes(piece), piece);
    const adminPanel = await src('features/gardenbux/GardenBuxAdminPanel.tsx');
    for (const piece of ['/boost', '/remove', '/ban', '/permaban', '/admin-log/']) assert.ok(adminPanel.includes(piece), piece);
    // Salem 2026-12-18: one post at a time; a hidden post is tapped to show it, or Next post, or it moves on by itself like MemeBox posts.
    for (const piece of ['Next post', 'data-gardenbux-nav', 'ROTATE_PICTURE_MS = 6000', 'ROTATE_VIDEO_MS = 16000', 'onPointerEnter', "trackGardenBux('next post')", '.gif', 'goNext(false)']) assert.ok(modal.includes(piece), piece);
    assert.match(await src('features/profile/SiteSettingsPanel.tsx'), /toggle\('gardenBuxGivingTickets', 'Bux From TheGardenBux Being Given Out: Yes or No\?'/);
    // ~~assert.match(await src('features/hub/TrafficModal.tsx'), /'TheGardenBux'\]/);~~ (out of date, 32.001: page 22 UnionWaterfall#11 comes after it)
    assert.match(await src('features/hub/TrafficModal.tsx'), /'TheGardenBux', \/\/ 22\.041/);
    assert.match(await src('features/hub/HealthPages.tsx'), /title: 'TheGardenBux', Page: GardenBuxTrafficPage/);
    const readme = await readFile(path.join(repo, 'README.md'), 'utf8');
    assert.match(readme, /22\.041/);
    assert.match(readme, /button 24/);
    assert.match(await readFile(path.join(repo, 'Quests-To-Tackle-On-Before-3rd-Birthday.md'), 'utf8'), /Quest 154/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
