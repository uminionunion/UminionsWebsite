// README 22.034 (v3.6.6, 2026-12-17, Salem C): user id 10 ("uA") = a high-high admin limited to the Traffic button and
// Admin Hub → UnionRadio#15 moderation. Checks:
//   1. Pure rules (admin-roles.ts): limited admins get no high-high powers; top admins keep everything.
//   2. Start-up gives the switches only to user id 10 when its username is "uA".
//   3. Against a running API: the moderation lists start at −5, anonymous entries show no poster and cannot lead to a ban,
//      admins cannot be banned, a ban + delete is logged, the banned member cannot post/vote/comment on UnionRadio, lifting works,
//      members without the switch are refused, uA can read Traffic but not user id 1's pages, and /api/auth/me reports it all.
//   4. The protected uminion-traffic.php still answers the top admin only; the new viewer route is in uminion-security.php.
// Build first: `npm run build` (the test runs dist/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = 'admin-roles-22034-fixture-secret-that-is-long-enough';
const RADIO_BAN_TEXT = "You've been banned from sharing on UnionRadio#15. Please Contact an Admin if you think this is Wrong or a Mistake.";
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};

test('limited admins get no high-high powers (pure rules)', async () => {
  const source = await readFile(path.join(root, 'server', 'admin-roles.ts'), 'utf8');
  assert.match(source, /export function powersFromRow/);
  const { powersFromRow, adminFieldsFor } = await import(pathToFileURL(path.join(root, 'dist', 'server', 'admin-roles.js')).href);
  const uA = powersFromRow({ is_high_high_admin: 1, is_limited_admin: 1, is_traffic_viewer: 1, is_radio_moderator: 1 }, 10);
  assert.deepEqual({ ...uA }, { topAdmin: false, userOne: false, limited: true, trafficViewer: true, radioModerator: true, highHigh: false });
  const top = powersFromRow({ is_high_high_high_admin: 1, is_limited_admin: 1 }, 1);
  assert.equal(top.topAdmin, true);
  assert.equal(top.limited, false, 'a top admin is never limited');
  assert.equal(top.trafficViewer, true);
  assert.equal(top.radioModerator, true);
  const regional = powersFromRow({ is_high_high_admin: 1 }, 5);
  assert.equal(regional.highHigh, true, 'an ordinary high-high admin keeps stores 1–30');
  assert.equal(regional.trafficViewer, false);
  const member = powersFromRow({}, 7);
  assert.equal(member.radioModerator || member.trafficViewer || member.highHigh, false);
  assert.deepEqual(adminFieldsFor({ id: 10, is_high_high_admin: 1, is_limited_admin: 1, is_traffic_viewer: 1, is_radio_moderator: 1 }),
    { is_high_high_admin: 0, is_limited_admin: 1, can_view_traffic: 1, is_radio_moderator: 1 });
});

test('the protected Traffic PHP is unchanged in spirit; the viewer route lives in uminion-security.php', async () => {
  const theme = path.join(root, '..', 'wp-content', 'themes', 'astra-child', 'inc');
  const traffic = await readFile(path.join(theme, 'uminion-traffic.php'), 'utf8');
  assert.match(traffic, /return is_array\(\$me\) && \(int\) \(\$me\['is_high_high_high_admin'\] \?\? 0\) === 1;/);
  assert.doesNotMatch(traffic, /traffic-viewer|can_view_traffic/, 'the protected file is not touched');
  const security = await readFile(path.join(theme, 'uminion-security.php'), 'utf8');
  assert.match(security, /register_rest_route\('uminion\/v1', '\/traffic-viewer'/);
  assert.match(security, /\(int\) \(\$me\['can_view_traffic'\] \?\? 0\) === 1/);
  assert.match(security, /'Cache-Control', 'no-store, private'/);
  const sweep = await readFile(path.join(root, 'scripts', 'init-sweep-batches.cjs'), 'utf8');
  assert.match(sweep, /WHERE id = 10 AND username = 'uA'/, 'only user id 10 named uA gets the switches');
});

test('uA moderates UnionRadio#15: deletes, bans logged-in members (anonymous ones too, unnamed), never sees anonymous posters', { timeout: 120000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-admin-roles-'));
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  let child;
  let errors = '';
  try {
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    const users = [[1, 'utop'], [2, 'unamed'], [3, 'usecretposter'], [10, 'uA'], [11, 'uB'], [12, 'uC']];
    for (const [id, name] of users) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
    fixture.close();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET };
    const init = await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    assert.match(init.stdout + init.stderr, /22\.034: limited admin switches added; user id 10 \(uA\)/);

    const db = new Database(path.join(directory, 'database.sqlite'));
    db.prepare('UPDATE users SET is_high_high_high_admin = 1 WHERE id = 1').run();
    const flags = db.prepare('SELECT id, is_traffic_viewer t, is_radio_moderator r, is_limited_admin l, is_high_high_admin h FROM users ORDER BY id').all();
    assert.deepEqual(flags.find(u => u.id === 10), { id: 10, t: 1, r: 1, l: 1, h: 1 }, 'uA: high-high admin, limited');
    assert.ok(flags.filter(u => u.id !== 10).every(u => !u.t && !u.r && !u.l), 'nobody else gets the switches');
    const add = db.prepare(`INSERT INTO UserBroadcastEpisodes (id, broadcast_id, user_id, kind, name, media_url, upvotes, downvotes, is_anonymous, posted_from, created_at)
      VALUES (?, 0, ?, 'talk', ?, ?, ?, ?, ?, ?, datetime('now'))`);
    add.run(101, 2, 'Named bad talk', '/api/uploads/unionradio/a.m4a', 0, 6, 0, null);       // −6, named: bannable
    add.run(102, 3, 'Anonymous bad talk', '/api/uploads/unionradio/b.m4a', 1, 8, 1, null);    // −7, anonymous by a member: bannable, unnamed (22.036)
    add.run(103, 0, 'AnonymousRecording 1', '/api/uploads/unionradio/c.m4a', 0, 5, 1, 'frontpage'); // −5, front page / visitor
    add.run(104, 2, 'Fine talk', '/api/uploads/unionradio/d.m4a', 2, 3, 0, null);            // −1: not flagged
    add.run(105, 1, 'Admin talk', '/api/uploads/unionradio/e.m4a', 0, 9, 0, null);           // −9 by an admin: no ban
    add.run(106, 2, 'Another named talk', '/api/uploads/unionradio/f.m4a', 0, 0, 0, null);
    add.run(107, 3, 'Named talk by the secret poster', '/api/uploads/unionradio/g.m4a', 0, 0, 0, null); // 22.036: must not show "banned"
    db.prepare(`INSERT INTO reports (reporter_id, reported_id, reason, context, evidence) VALUES (12, 3, 'rude', 'talk', ?)`)
      .run(JSON.stringify({ episodeId: 102, name: 'Anonymous bad talk', anonymous: true, host: 'usecretposter' }));
    db.prepare(`INSERT INTO reports (reporter_id, reported_id, reason, context, evidence) VALUES (12, 2, 'mean', 'talk', ?)`)
      .run(JSON.stringify({ episodeId: 101, name: 'Named bad talk' }));

    const apiPort = await freePort();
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
    const call = async (user, method, url, body) => {
      const name = users.find(u => u[0] === user)?.[1];
      const token = jwt.sign({ userId: user, username: name, tv: 0 }, SECRET, { expiresIn: '1h' });
      const response = await fetch(`${base}${url}`, {
        method, headers: { Cookie: `token=${token}`, Origin: base, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      const text = await response.text();
      let json = {};
      try { json = JSON.parse(text); } catch { /* not JSON */ }
      return { status: response.status, body: json, text };
    };

    // /api/auth/me tells the browser what uA may open.
    const me = await call(10, 'GET', '/api/auth/me');
    assert.equal(me.status, 200, me.text);
    assert.equal(me.body.can_view_traffic, 1);
    assert.equal(me.body.is_radio_moderator, 1);
    assert.equal(me.body.is_limited_admin, 1);
    assert.equal(me.body.is_high_high_admin, 0, 'the browser sees no regional-store powers');
    assert.equal(me.body.is_high_high_high_admin ?? 0, 0);
    const meTop = await call(1, 'GET', '/api/auth/me');
    assert.equal(meTop.body.can_view_traffic, 1);
    assert.equal(meTop.body.is_radio_moderator, 1);

    // Members without the switch are refused everywhere (server-side, not just hidden buttons).
    assert.equal((await call(11, 'GET', '/api/radio-mod/entries')).status, 403);
    assert.equal((await call(11, 'POST', '/api/radio-mod/entries/101/delete', { reason: 'x' })).status, 403);
    assert.equal((await call(11, 'GET', '/api/monitor/unionradio')).status, 403);
    assert.equal((await call(11, 'POST', '/api/monitor/unionradio/episodes/101/delete')).status, 403);

    // Flagged = −5 and lower.
    const flagged = await call(10, 'GET', '/api/radio-mod/entries?view=flagged');
    assert.equal(flagged.status, 200, flagged.text);
    assert.deepEqual(flagged.body.entries.map(e => e.id).sort(), [101, 102, 103, 105]);
    assert.equal(flagged.body.shownAt, -5);
    assert.equal(flagged.body.reportAt, -10);
    assert.equal(flagged.body.deleteAt, -30);
    const byId = Object.fromEntries(flagged.body.entries.map(e => [e.id, e]));
    assert.equal(byId[101].score, -6);
    assert.equal(byId[101].recorder.username, 'unamed');
    assert.equal(byId[101].canBan, true);
    assert.equal(byId[102].anonymous, true);
    assert.equal(byId[102].recorder, null);
    assert.equal(byId[102].canBan, true, '22.036: an anonymous entry by a logged-in member can lead to a ban');
    assert.equal(byId[102].hiddenMember, true);
    assert.equal(byId[103].frontPage, true);
    assert.equal(byId[103].loggedOutVisitor, true);
    assert.equal(byId[103].canBan, false, 'logged-out visitors are never banned here');
    assert.equal(byId[105].canBan, false, 'admin accounts are not banned');
    assert.doesNotMatch(flagged.text, /usecretposter/, 'an anonymous poster\'s name never leaves the server');
    const lookup = await call(10, 'GET', '/api/radio-mod/entries?id=102');
    assert.doesNotMatch(lookup.text, /usecretposter/);
    assert.equal(lookup.body.entries[0].id, 102);

    // No logged-out visitor bans, no admin bans. ~~No anonymous bans~~ (out of date, 22.036)
    const visitorBan = await call(10, 'POST', '/api/radio-mod/entries/103/ban', { reason: 'bad', alsoDelete: true });
    assert.equal(visitorBan.status, 400);
    assert.match(visitorBan.body.error, /Logged-out visitors \(no account\) can be deleted, but not banned/);
    assert.equal((await call(10, 'POST', '/api/radio-mod/entries/105/ban', { reason: 'bad' })).status, 400);

    // 22.036: ban the member behind an anonymous entry, without ever naming them.
    const anonBan = await call(10, 'POST', '/api/radio-mod/entries/102/ban', { reason: 'threats' });
    assert.equal(anonBan.status, 200, anonBan.text);
    assert.deepEqual(anonBan.body.banned, { hidden: true });
    assert.doesNotMatch(anonBan.text, /usecretposter|"id":3\b/);
    assert.equal(db.prepare('SELECT is_banned_from_unionradio b FROM users WHERE id = 3').get().b, 1, 'the anonymous poster IS banned');
    const named107 = await call(10, 'GET', '/api/radio-mod/entries?id=107');
    assert.equal(named107.body.entries[0].radioBanned, false, 'their named entry does not give them away');
    const anon102 = await call(10, 'GET', '/api/radio-mod/entries?id=102');
    assert.equal(anon102.body.entries[0].radioBanned, true);
    assert.equal((await call(3, 'POST', '/api/episodes/106/upvote')).body.error, RADIO_BAN_TEXT, 'the ban works on them');

    // Delete an anonymous entry: allowed.
    const del = await call(10, 'POST', '/api/radio-mod/entries/103/delete', { reason: 'hateful' });
    assert.equal(del.status, 200, del.text);
    assert.equal(db.prepare('SELECT count(*) n FROM UserBroadcastEpisodes WHERE id = 103').get().n, 0, 'off the site');
    assert.equal(db.prepare("SELECT count(*) n FROM DeletedContent WHERE kind = 'episode' AND item_id = 103 AND is_deleted = 1").get().n, 1, 'kept, undoable');
    assert.equal((await call(10, 'POST', '/api/radio-mod/entries/103/delete', {})).status, 409);

    // Ban the logged-in member + delete their entry.
    const ban = await call(10, 'POST', '/api/radio-mod/entries/101/ban', { reason: 'slurs', alsoDelete: true });
    assert.equal(ban.status, 200, ban.text);
    assert.equal(ban.body.deletedToo, true);
    assert.equal(db.prepare('SELECT is_banned_from_unionradio b FROM users WHERE id = 2').get().b, 1);

    // The banned member can listen but not post, vote or comment.
    for (const [method, url, body] of [['POST', '/api/broadcasts', { name: 'My show' }], ['POST', '/api/episodes/106/upvote'], ['POST', '/api/episodes/106/comments', { content: 'hi' }]]) {
      const refused = await call(2, method, url, body);
      assert.equal(refused.status, 403, `${url}: ${refused.text}`);
      assert.equal(refused.body.error, RADIO_BAN_TEXT);
    }
    const otherMember = await call(12, 'POST', '/api/episodes/106/upvote');
    assert.notEqual(otherMember.status, 403, 'other members still vote');

    // Bans list + log (anonymous entries never named).
    const bans = await call(10, 'GET', '/api/radio-mod/bans');
    assert.deepEqual(bans.body.bans.map(b => [b.id, b.username, b.hidden, b.episodeId, b.reason]).sort((a, b) => a[3] - b[3]),
      [[2, 'unamed', false, 101, 'slurs'], [null, null, true, 102, 'threats']]);
    assert.doesNotMatch(bans.text, /usecretposter/);
    const log = await call(10, 'GET', '/api/radio-mod/log');
    assert.deepEqual(log.body.log.map(l => [l.action, l.episode_id]).sort(), [['ban', 101], ['ban', 102], ['delete', 101], ['delete', 103]]);
    assert.ok(log.body.log.every(l => l.moderator === 'uA'));
    assert.equal(log.body.log.find(l => l.episode_id === 103).target, null);
    assert.equal(log.body.log.find(l => l.episode_id === 102).target, null);
    assert.doesNotMatch(log.text, /usecretposter/);

    // 22.036: lift the hidden ban by its log line.
    const hiddenBan = bans.body.bans.find(b => b.hidden);
    const liftHidden = await call(10, 'POST', `/api/radio-mod/bans/by-log/${hiddenBan.logId}/lift`, {});
    assert.equal(liftHidden.status, 200, liftHidden.text);
    assert.doesNotMatch(liftHidden.text, /usecretposter/);
    assert.equal(db.prepare('SELECT is_banned_from_unionradio b FROM users WHERE id = 3').get().b, 0);
    assert.equal((await call(10, 'POST', `/api/radio-mod/bans/by-log/${hiddenBan.logId}/lift`, {})).status, 404);
    assert.equal((await call(11, 'POST', `/api/radio-mod/bans/by-log/${hiddenBan.logId}/lift`, {})).status, 403);

    // 22.036 (Salem, answer 2): uA reads every report; anonymous posters stay hidden; the buttons stay the top admins'.
    const reportsForUa = await call(10, 'GET', '/api/friends/admin/reports?status=open');
    assert.equal(reportsForUa.status, 200, reportsForUa.text);
    assert.equal(reportsForUa.body.readOnly, true);
    assert.doesNotMatch(reportsForUa.text, /usecretposter/);
    const anonReport = reportsForUa.body.reports.find(r => r.evidence?.episodeId === 102);
    assert.equal(anonReport.reported_id, null);
    assert.equal(anonReport.reported, 'Anonymous');
    const allForUa = [...reportsForUa.body.reports, ...(await call(10, 'GET', '/api/friends/admin/reports?status=archived')).body.reports]; // 101 was deleted
    assert.equal(allForUa.find(r => r.evidence?.episodeId === 101).reported, 'unamed', 'named reports read as they are');
    assert.equal((await call(10, 'POST', `/api/friends/admin/reports/${anonReport.id}/action`, { action: 'archive' })).status, 403);
    assert.equal((await call(11, 'GET', '/api/friends/admin/reports?status=open')).status, 403);
    const reportsForTop = await call(1, 'GET', '/api/friends/admin/reports?status=open');
    assert.equal(reportsForTop.body.readOnly, false);
    assert.match(reportsForTop.text, /usecretposter/, 'the top admin still sees everything');

    // Lift it: posting works again (not refused by the ban).
    assert.equal((await call(10, 'POST', '/api/radio-mod/bans/2/lift', {})).status, 200);
    const again = await call(2, 'POST', '/api/episodes/106/upvote');
    assert.notEqual(again.body.error, RADIO_BAN_TEXT);
    assert.equal((await call(10, 'POST', '/api/radio-mod/bans/2/lift', {})).status, 404);

    // Traffic: uA reads the health pages, its delete-by-ID is logged as a moderator delete; user id 1's pages stay closed.
    const radioPage = await call(10, 'GET', '/api/monitor/unionradio');
    assert.equal(radioPage.status, 200, radioPage.text);
    // 22.036: usecretposter also posted a NAMED talk (#107), so their name may show for that one; their anonymous talk is not counted.
    const secretTop = radioPage.body.periods[0].top.find(t => t.username === 'usecretposter');
    assert.equal(secretTop.total, 1, 'only the named talk counts for them');
    assert.doesNotMatch(JSON.stringify(radioPage.body.recent) + JSON.stringify(radioPage.body.reports), /usecretposter/);
    const byTraffic = await call(10, 'POST', '/api/monitor/unionradio/episodes/104/delete');
    assert.equal(byTraffic.status, 200, byTraffic.text);
    assert.equal(db.prepare("SELECT count(*) n FROM RadioModerationLog WHERE episode_id = 104 AND action = 'delete' AND moderator_id = 10").get().n, 1);
    assert.equal((await call(10, 'GET', '/api/monitor/endpoints')).status, 200);
    // 22.036 (Salem, answer 3): uA watches Traffic; the buttons that run or change something are the top admins'.
    for (const [url, body] of [['/api/monitor/cleanup-now'], ['/api/monitor/check-now'], ['/api/monitor/databases/check', { file: 'database.sqlite' }],
      ['/api/monitor/errors/seen', { fingerprint: 'x' }], ['/api/monitor/backups/mark', { note: 'x' }]]) {
      const refused = await call(10, 'POST', url, body);
      assert.equal(refused.status, 403, `${url}: ${refused.text}`);
      assert.match(refused.body.error, /only the top admins can press this/);
    }
    assert.equal((await call(1, 'POST', '/api/monitor/cleanup-now')).status, 200, 'the top admin still can');
    // ~~assert.equal((await call(10, 'GET', '/api/monitor/traces')).status, 403, 'error traces: user id 1 only');~~ (out of date, 22.039)
    // 22.039 (Salem): "uA is complete, anything traffic related except umimatch he can see." Pages 17–20 open to watch; UmiMatch stays shut.
    for (const url of ['/api/monitor/traces', '/api/monitor/sales', '/api/monitor/million-pixel']) {
      const seen = await call(10, 'GET', url);
      assert.equal(seen.status, 200, `${url}: ${seen.text}`);
    }
    assert.equal((await call(10, 'POST', '/api/monitor/traces/seen', { fingerprint: 'x' })).status, 403, 'marking traces seen stays with the top admins');
    assert.equal((await call(10, 'GET', '/api/monitor/umimatch')).status, 403, 'no UmiMatch Traffic page for uA');
    assert.equal((await call(1, 'GET', '/api/monitor/umimatch')).status, 200, 'user id 1 still has it');
    assert.equal((await call(3, 'GET', '/api/monitor/sales')).status, 403, 'members without the Traffic button: still no store sales');
    // 22.039: no UmiMatch at all for uA: shown as not signed up, everything else refused.
    const umiProfile = await call(10, 'GET', '/api/umimatch/profile');
    assert.equal(umiProfile.status, 200);
    assert.equal(umiProfile.body.profile.is_enrolled, 0);
    assert.equal(umiProfile.body.off, true);
    for (const [method, url] of [['GET', '/api/umimatch/discover'], ['POST', '/api/umimatch/enroll'], ['GET', '/api/umimatch/all-markers']]) {
      const refused = await call(10, method, url, method === 'POST' ? {} : undefined);
      assert.equal(refused.status, 403, `${url}: ${refused.text}`);
      assert.equal(refused.body.umimatchOff, true);
    }
    assert.notEqual((await call(10, 'GET', '/api/radio-mod/entries?view=removed')).status, 403);

    // No other admin powers for uA.
    assert.equal((await call(10, 'PUT', '/api/site-settings', { bookScrollbar: false })).status, 403, 'no Site settings');
    assert.equal((await call(10, 'GET', '/api/products/high-high-admin/10')).status, 403, 'no regional store lists');
    db.close();
  } finally {
    if (child && child.exitCode === null) { child.kill(); await new Promise(resolve => child.once('exit', resolve)); }
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
