// README-UnionWaterfall11.md (V5.01.01 ItBegins): UnionWaterfall#11 (TheWaterfallButton's job board).
//   1. The pure rules: pay reader + floor ($30.22/hr and/or $62,500/yr), link cleaning, private addresses, tiers, the grids' order, tile scrubbing.
//   2. End to end on a real server with a throwaway database (deleted at the end): posting, rejection + umiMail with Contest, contest → admin
//      decides, limits (100 posts / 100 applies per 3 hours), bans, tiles, seen/clicks/traffic, businesses (verify, waiting postings, the
//      10-per-title rule, applying inside, anonymous candidate + Reveal), paid tiers (off by default, then unionDollars once per key),
//      examples on the development server only, and the production server showing none.
//   3. The browser side is wired: phone rotation, button 20 (v5.01.02; was 24), the umiMail Contest button, Admin Hub, Traffic page 22, adminHelp.
// Build first (`npm run build` here; `npm.cmd run build` in includes/uhub), then: node --experimental-vm-modules --test tests/waterfall-v501.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { existsSync } from 'node:fs';
import net from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(root, '..');
const uhubSrc = path.join(repo, 'includes', 'uhub', 'src');
const SECRET = 'waterfall-v501-fixture-secret-long-enough-x';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};

test('rules: the pay reader and the $30.22/hr and/or $62,500/yr floor', async () => {
  const { parsePay, payMeetsFloor, payLabel, payFromBaseSalary } = await import('../dist/server/waterfall-rules.js');
  const cases = [
    ['$30.22/hr', true], ['$30.21 an hour', false], ['$28 - $35 per hour', true], ['$62,500 a year', true], ['$62,499/yr', false],
    ['$70k–$90k', true], ['USD 95,000 per annum', true], ['$5,500/month', true], ['$5,000 a month', false], ['$250 a day', true], ['$200/day', false],
    ['Pays $18/hour plus tips', false], ['no pay here', null], ['$45', true], ['$29', false],
  ];
  for (const [text, meets] of cases) {
    const pay = parsePay(text);
    if (meets === null) assert.equal(pay, null, text);
    else assert.equal(payMeetsFloor(pay), meets, `${text} → ${JSON.stringify(pay)}`);
  }
  assert.equal(parsePay('$28 - $35 per hour').lowCents, 2800);
  assert.equal(parsePay('$28 - $35 per hour').highCents, 3500);
  assert.equal(payLabel(parsePay('$70k–$90k')), '$70k–$90k/yr');
  assert.equal(payLabel(parsePay('$30.22/hr')), '$30.22/hr');
  const base = payFromBaseSalary({ '@type': 'MonetaryAmount', value: { minValue: 31, maxValue: 36, unitText: 'HOUR' } });
  assert.equal(base.unit, 'hour');
  assert.equal(payMeetsFloor(base), true);
});

test('rules: links are cleaned before anyone can click them; private addresses are refused', async () => {
  const { sanitizeJobLink, cleanCompanyWebsite, sourceOfHost } = await import('../dist/server/waterfall-rules.js');
  const { isPrivateAddress, readJobPage } = await import('../dist/server/waterfall-links.js');
  const ok = sanitizeJobLink('http://www.linkedin.com/jobs/view/123?utm_source=x&trk=abc&refId=9&keep=1#frag');
  assert.equal(ok.url, 'https://www.linkedin.com/jobs/view/123?keep=1');
  assert.equal(ok.source, 'linkedin');
  assert.equal(sanitizeJobLink('indeed.com/viewjob?jk=1').source, 'indeed');
  for (const bad of ['javascript:alert(1)', 'data:text/html,<b>', 'https://user:pass@example.com/x', 'https://127.0.0.1/admin', 'https://localhost/x',
    'https://example.com:8080/x', 'https://xn--pple-43d.com/', 'ftp://example.com/', 'https://intranet.corp/', '', 'https://[::1]/']) {
    assert.ok('error' in sanitizeJobLink(bad), `refused: ${bad}`);
  }
  assert.equal(cleanCompanyWebsite('acme.example.com/careers?x=1'), 'https://acme.example.com');
  assert.equal(sourceOfHost('boards.greenhouse.io'), 'greenhouse');
  assert.equal(sourceOfHost('careers.acme.com'), 'company');
  for (const address of ['127.0.0.1', '10.1.2.3', '172.20.0.5', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1']) {
    assert.equal(isPrivateAddress(address), true, address);
  }
  for (const address of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) assert.equal(isPrivateAddress(address), false, address);
  const page = readJobPage(`<html><head><title>x</title><script type="application/ld+json">{"@context":"https://schema.org","@type":"JobPosting","title":"Nurse",
    "hiringOrganization":{"name":"Riverside","sameAs":"https://riverside.example.com"},"jobLocation":{"address":{"addressLocality":"Dayton","addressRegion":"OH"}},
    "baseSalary":{"value":{"minValue":42,"maxValue":55,"unitText":"HOUR"}}}</script></head><body><script>var pay="$1/hr"</script></body></html>`);
  assert.equal(page.title, 'Nurse');
  assert.equal(page.company, 'Riverside');
  assert.equal(page.location, 'Dayton, OH');
  assert.equal(page.pay.highCents, 5500);
  assert.equal(readJobPage('<p>Pay: $40.00 per hour</p>').pay.hourlyCents, 4000);
});

test('rules: tiers and the order of the endless grids', async () => {
  const { contributorTier, orderWorkers, orderJobs, scrubTileText, jobTitleKey } = await import('../dist/server/waterfall-rules.js');
  assert.deepEqual([0, 9, 10, 24, 25, 99, 100].map(contributorTier), ['base', 'base', 'blue10', 'blue10', 'purple25', 'purple25', 'gold100']);
  const cards = [
    ...Array.from({ length: 30 }, (_, i) => ({ id: i + 1, tier: 'base', isAi: false, todayTop3: 0, weekTop3: 0, owedFromYesterday: 0 })),
    { id: 101, tier: 'blue10', isAi: false, todayTop3: 0, weekTop3: 0, owedFromYesterday: 0 },
    { id: 102, tier: 'purple25', isAi: false, todayTop3: 3, weekTop3: 20, owedFromYesterday: 4 },
    { id: 103, tier: 'purple25', isAi: false, todayTop3: 10, weekTop3: 70, owedFromYesterday: 0 },
    { id: 104, tier: 'gold100', isAi: false, todayTop3: 0, weekTop3: 0, owedFromYesterday: 0 },
    { id: 900, tier: 'base', isAi: true, todayTop3: 0, weekTop3: 0, owedFromYesterday: 0 },
  ];
  const order = orderWorkers(cards, 'seed-a', 36);
  assert.equal(order[0], 102, 'the 25+ member who is owed showings from yesterday comes first');
  assert.ok(order.slice(0, 3).every(id => id > 100), 'places 1–3 are 10+ members');
  assert.equal(order.indexOf(900), 34, 'the AI agent comes after every person');
  assert.deepEqual(orderWorkers(cards, 'seed-a', 36), order, 'the same seed keeps the same order');
  assert.equal(new Set(order.slice(0, 34)).size, 34, 'nobody twice in one pass');
  const goldOnly = orderWorkers([...cards.slice(0, 20), { id: 104, tier: 'gold100', isAi: false, todayTop3: 0, weekTop3: 0, owedFromYesterday: 0 }], 's', 21);
  assert.ok([0, 1, 2, 4].includes(goldOnly.indexOf(104)), 'a 100+ member is in the top 3 or the 5th place');
  const jobs = orderJobs([
    ...Array.from({ length: 20 }, (_, i) => ({ id: i + 1, isAi: false, featured: false, createdAt: `2026-12-${String(10 + i).padStart(2, '0')}T00:00:00Z`, featuredToday: 0 })),
    { id: 50, isAi: true, featured: false, createdAt: '2026-12-31T00:00:00Z', featuredToday: 0 },
    { id: 60, isAi: false, featured: true, createdAt: '2026-12-01T00:00:00Z', featuredToday: 0 },
  ], 30);
  assert.equal(jobs[4], 60, 'the 5th place is the $100/day business posting');
  assert.equal(jobs[14], 60, 'and the 15th');
  assert.equal(jobs[0], 20, 'people first, newest first');
  assert.ok(jobs.indexOf(50) > jobs.indexOf(1), 'the AI-shared job comes after the people-shared ones');
  assert.equal(scrubTileText('Call me 614-555-0100 or a@b.com, see https://x.com', 200), 'Call me [phone removed] or [email removed], see [link removed]');
  assert.equal(jobTitleKey('Sr. Project Manager!!'), jobTitleKey('senior project manager'));
});

function freshDatabase(directory) {
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
  seed.close();
  for (const [id, name] of [[1, 'uadmin'], [5, 'usharer'], [6, 'ulimits'], [7, 'uapplier'], [8, 'ubusiness'], [9, 'unobody']]) {
    fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
  }
  fixture.close();
}

async function startApi(directory, environment) {
  freshDatabase(directory);
  const apiPort = await freePort();
  const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET, UMINION_WP_INTERNAL: 'http://127.0.0.1:9',
    UMIMAIL_QUIET_REQUESTS: '100000', UMINION_STORE_SYNC: 'off', WATERFALL_NO_FETCH: '1', UMINION_ENVIRONMENT: environment };
  await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
  const entry = pathToFileURL(path.join(root, 'dist', 'server', 'index.js')).href;
  const child = spawn(process.execPath, ['--input-type=module', '-e', `const {startServer}=await import(${JSON.stringify(entry)}); await startServer(${apiPort});`],
    { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let errors = '';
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
  return { child, base, headers, call, json: async (...args) => (await call(...args)).json(), errors: () => errors };
}

test('UnionWaterfall#11 end to end (development server: examples on)', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-waterfall-'));
  let api;
  try {
    api = await startApi(directory, 'preview');
    const { base, headers, call, json } = api;
    const db = new Database(path.join(directory, 'database.sqlite'));
    const post = (user, fields, picture) => {
      const form = new FormData();
      for (const [k, v] of Object.entries(fields)) form.append(k, String(v));
      if (picture) form.append('picture', new Blob([picture.data], { type: 'image/png' }), picture.name);
      return fetch(`${base}/api/waterfall/posts`, { method: 'POST', headers: headers(user), body: form });
    };
    const mails = (id, like) => db.prepare('SELECT COUNT(*) AS n FROM UmiMail WHERE owner_id = ? AND subject LIKE ?').get(id, like).n;

    // ---- examples (development only) appear by themselves within seconds ----
    let jobsFeed;
    for (let i = 0; i < 40; i += 1) { jobsFeed = await json('/api/waterfall/feed/jobs?seed=t1'); if (jobsFeed.jobs.length) break; await sleep(250); }
    assert.ok(jobsFeed.jobs.length >= 15, `examples present: ${jobsFeed.jobs.length} ${api.errors()}`);
    assert.ok(jobsFeed.jobs.every(j => j.example));
    assert.equal(jobsFeed.jobs[4].featured, true, 'the 5th tile is the High-High-High example');
    assert.equal(jobsFeed.jobs[4].business.tier, 'high_high_high');
    assert.ok(jobsFeed.jobs.some(j => j.business && j.business.verified), 'verified business example');
    const workersFeed = await json('/api/waterfall/feed/workers?seed=t1');
    assert.ok(workersFeed.workers.length >= 14);
    assert.ok(workersFeed.workers.slice(0, 3).every(w => w.tier !== 'base'), 'places 1–3 are 10+ contributors');
    assert.equal(workersFeed.workers[4].tier, 'gold100', 'the 5th place is a 100+ contributor');
    assert.ok(workersFeed.workers.every(w => !('user_id' in w) && !('username' in w)), 'tiles never carry a member');
    const tiers = new Set(workersFeed.workers.map(w => w.tier));
    for (const t of ['base', 'blue10', 'purple25', 'gold100']) assert.ok(tiers.has(t), `example of tier ${t}`);
    const exampleApply = await (await call(`/api/waterfall/posts/${jobsFeed.jobs[0].id}/apply`, { user: 7, method: 'POST' })).json();
    assert.equal(exampleApply.example, true, 'an example says so and sends nothing');

    // ---- logged out: can look, cannot post or apply ----
    assert.equal((await call('/api/waterfall/feed/jobs')).status, 200);
    assert.equal((await post(null, { url: 'https://www.indeed.com/viewjob?jk=1', pay: '$40/hr' })).status, 401);
    assert.equal((await call(`/api/waterfall/posts/${jobsFeed.jobs[0].id}/apply`, { method: 'POST' })).status, 401);

    // ---- posting: a link with a pay over the floor goes live; under it is rejected with a Contest umiMail ----
    const good = await post(5, { url: 'http://www.indeed.com/viewjob?jk=abc&utm_source=x', pay: '$35/hr', title: 'Electrician', company: 'Volt Co', location: 'Akron, OH' });
    assert.equal(good.status, 201, api.errors());
    const goodBody = await good.json();
    assert.equal(goodBody.status, 'live');
    const goodRow = db.prepare('SELECT * FROM WaterfallPosts WHERE id = ?').get(goodBody.id);
    assert.equal(goodRow.url, 'https://www.indeed.com/viewjob?jk=abc');
    assert.equal(goodRow.source, 'indeed');
    const low = await (await post(5, { url: 'https://www.linkedin.com/jobs/view/9', pay: '$20/hr', title: 'Cashier' })).json();
    assert.equal(low.status, 'rejected');
    assert.match(low.reason, /under \$30\.22\+\/hr and\/or \$62,500\+\/yr/);
    const nopay = await (await post(5, { url: 'https://careers.example.org/job/1', title: 'Mystery job' })).json();
    assert.equal(nopay.status, 'rejected');
    assert.match(nopay.reason, /No pay was found/);
    await sleep(300);
    assert.ok(mails(5, 'UnionWaterfall#11: your posting was rejected') >= 2, 'a umiMail for each rejection');
    const link = db.prepare("SELECT link FROM UmiMail WHERE owner_id = 5 AND subject LIKE 'UnionWaterfall#11: your posting was rejected' ORDER BY id DESC LIMIT 1").get().link;
    assert.equal(link, `waterfall-contest:${nopay.id}`, 'the umiMail carries the Contest button');
    for (const bad of ['javascript:alert(1)', 'https://127.0.0.1/x', 'https://a:b@example.com/']) assert.equal((await post(5, { url: bad, pay: '$40/hr' })).status, 400, bad);
    assert.equal((await post(5, { pay: '$40/hr' })).status, 400, 'a link or a picture is required');
    // a picture (cleaned by safe-picture.ts) with a pay
    const { default: sharp } = await import('sharp');
    const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#ec4899' } }).png().toBuffer();
    const pic = await post(5, { pay: '$70,000 a year', title: 'Welder', company: 'Iron Co' }, { data: png, name: 'flyer.png' });
    assert.equal(pic.status, 201, api.errors());
    const picRow = db.prepare('SELECT * FROM WaterfallPosts WHERE id = ?').get((await pic.json()).id);
    assert.equal(picRow.status, 'live');
    assert.match(picRow.picture_url, /^\/api\/uploads\/waterfall\/[a-f0-9-]+\.png$/);
    // uploads are served by static-serve.ts only when NODE_ENV is production, so check the cleaned file on disk
    assert.ok(existsSync(path.join(directory, 'uploads', 'waterfall', path.basename(picRow.picture_url))), 'the cleaned picture is stored');
    const fake = await post(5, { pay: '$40/hr' }, { data: Buffer.from('<script>no</script>'), name: 'x.png' });
    assert.equal(fake.status, 400, 'a fake picture is refused');

    // ---- contest: back up (under review), user id 1 told; keep → live ----
    assert.equal((await call(`/api/waterfall/posts/${low.id}/contest`, { user: 6, method: 'POST' })).status, 403, 'only the poster');
    assert.equal((await call(`/api/waterfall/posts/${goodBody.id}/contest`, { user: 5, method: 'POST' })).status, 400, 'only a rejected one');
    assert.equal((await call(`/api/waterfall/posts/${low.id}/contest`, { user: 5, method: 'POST', body: { note: 'pay is in the page' } })).status, 200);
    await sleep(200);
    assert.ok(mails(1, `UnionWaterfall#11: posting #${low.id} was contested`) >= 1);
    const afterContest = await json('/api/waterfall/feed/jobs?seed=t2&source=linkedin');
    assert.ok(afterContest.jobs.some(j => j.id === low.id && j.underReview), 'contested = back up, marked under review');
    const admin = await json('/api/waterfall/admin', { user: 1 });
    assert.ok(admin.contested.some(p => p.id === low.id));
    assert.equal((await call('/api/waterfall/admin', { user: 5 })).status, 403);
    assert.equal((await call(`/api/waterfall/admin/posts/${low.id}/decide`, { user: 1, method: 'POST', body: { decision: 'take-down' } })).status, 200);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM WaterfallPosts WHERE id = ?').get(low.id).n, 0, 'taken down = moved to DeletedContent');
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM DeletedContent WHERE kind = 'waterfall' AND item_id = ?").get(low.id).n, 1);

    // ---- contributions and the special switches; the member's own corner ----
    const me5 = await json('/api/waterfall/me', { user: 5 });
    assert.equal(me5.contributionsThisWeek, 2);
    for (let i = 0; i < 8; i += 1) assert.equal((await (await post(5, { url: `https://www.ziprecruiter.com/job/${i}`, pay: '$80k/yr' })).json()).status, 'live');
    assert.equal(db.prepare('SELECT is_special_user AS s FROM users WHERE id = 5').get().s, 1, '10 in a week turns on is_special_user');
    assert.equal((await json('/api/waterfall/me', { user: 5 })).tier, 'blue10');

    // ---- limits: 100 posts per 3 hours, 100 applies per 3 hours ----
    const insertPost = db.prepare("INSERT INTO WaterfallPosts (user_id, kind, source, url, status, created_at) VALUES (6, 'link', 'company', 'https://x.example.com', 'live', ?)");
    for (let i = 0; i < 99; i += 1) insertPost.run(new Date().toISOString());
    assert.equal((await post(6, { url: 'https://www.indeed.com/viewjob?jk=z', pay: '$50/hr' })).status, 201, 'the 100th');
    assert.equal((await post(6, { url: 'https://www.indeed.com/viewjob?jk=y', pay: '$50/hr' })).status, 429, 'the 101st waits');
    const insertApply = db.prepare("INSERT INTO WaterfallApplications (post_id, user_id, method, created_at) VALUES (?, 7, 'link', ?)");
    for (let i = 0; i < 100; i += 1) insertApply.run(100000 + i, new Date().toISOString());
    assert.equal((await call(`/api/waterfall/posts/${goodBody.id}/apply`, { user: 7, method: 'POST' })).status, 429, 'the 101st apply waits');
    db.prepare('DELETE FROM WaterfallApplications WHERE user_id = 7').run();
    const applied = await (await call(`/api/waterfall/posts/${goodBody.id}/apply`, { user: 7, method: 'POST' })).json();
    assert.equal(applied.url, 'https://www.indeed.com/viewjob?jk=abc', 'a link apply answers the cleaned link');
    assert.equal((await (await call(`/api/waterfall/posts/${goodBody.id}/apply`, { user: 7, method: 'POST' })).json()).already, true);

    // ---- bans: 7 days ----
    assert.equal((await call('/api/waterfall/admin/users/1/ban', { user: 1, method: 'POST', body: { kind: 'ban' } })).status, 400, 'user id 1 never');
    assert.equal((await call('/api/waterfall/admin/users/6/ban', { user: 1, method: 'POST', body: { kind: 'suspend7' } })).status, 200);
    db.prepare('DELETE FROM WaterfallPosts WHERE user_id = 6').run();
    const banned = await post(6, { url: 'https://www.indeed.com/viewjob?jk=q', pay: '$50/hr' });
    assert.equal(banned.status, 403);
    assert.equal((await banned.json()).banned, true);

    // ---- tiles (v5.01.09: each role is its own tile): scrubbed, anonymous, listed only while "Looking for Work?" is on, seen once a day, opened = a click ----
    const tile = await call('/api/waterfall/roles', { user: 5, method: 'PUT', body: { roles: [{ role: 'Electrician', years: 8, months: 2,
      notes: ['Panels; email me a@b.com', 'Call 614-555-0100 or see https://me.example.com'], trades: [{ name: 'Journeyman', years: 8 }],
      desiredLocation: 'Akron, OH a@b.com', workModes: ['remote', 'onscene', 'teleport'] }] } });
    assert.equal(tile.status, 200, api.errors());
    const profile = db.prepare('SELECT * FROM WaterfallProfiles WHERE user_id = 5').get();
    assert.match(profile.code, /^W-[0-9A-F]{5}$/);
    const roleRow = db.prepare('SELECT * FROM WaterfallRoles WHERE user_id = 5').get();
    assert.equal(roleRow.months, 98);
    assert.ok(!roleRow.notes_json.includes('614-555-0100') && !roleRow.notes_json.includes('https://') && !roleRow.notes_json.includes('a@b.com'));
    const listed = async () => (await json('/api/waterfall/feed/workers?seed=t9&q=electrician')).workers.some(w => w.id === roleRow.id);
    assert.equal(await listed(), false, '"Looking for Work?" is off by default');
    assert.equal((await call('/api/waterfall/looking', { user: 5, method: 'PUT', body: { looking: true } })).status, 200);
    assert.equal(await listed(), true, 'the switch puts the tile in the grid');
    const seen1 = await (await call('/api/waterfall/seen', { method: 'POST', body: { kind: 'role', ids: [roleRow.id], viewer: 'v-abcdefgh12' } })).json();
    const seen2 = await (await call('/api/waterfall/seen', { method: 'POST', body: { kind: 'role', ids: [roleRow.id], viewer: 'v-abcdefgh12' } })).json();
    assert.deepEqual([seen1.counted, seen2.counted], [1, 0], 'one viewer counts once a day');
    const opened = await (await call(`/api/waterfall/roles/${roleRow.id}/open`, { user: 7, method: 'POST', body: {} })).json();
    assert.equal(opened.tile.role, 'Electrician');
    assert.equal(opened.tile.min, '$63.46/hr and/or $131,250+', 'a trade doubles the Min, and 98 months adds 5% (one full 50 months)');
    assert.equal(opened.tile.canMail, false, 'only businesses with access can write');
    // W.011 (Salem J): the desired location and Remote / Hybrid / On-Scene show below the degrees, cleaned
    assert.deepEqual(opened.tile.multipliers.slice(-2), ['Location: Akron, OH [email removed]', 'Looking for: Remote · On-Scene']);
    assert.ok(!JSON.stringify(opened).includes('usharer'), 'no username anywhere in the tile');
    const traffic = await json('/api/waterfall/traffic?days=7', { user: 5 });
    assert.equal(traffic.views, null, 'views stay hidden until more than 10');
    assert.equal(traffic.clicks, 1, 'clicks show from 1');
    assert.ok(traffic.contributions >= 10);

    // ---- businesses: card → waiting; postings wait; verify → live + switch; apply inside; anonymous candidate + Reveal ----
    const bizPost = fields => post(8, { business: '1', ...fields });
    assert.equal((await bizPost({ title: 'Foreman', pay: '$45/hr', location: 'Columbus', description: 'Lead a crew', url: 'https://keystone.example.com/jobs/1' })).status, 400, 'card first');
    const card = new FormData();
    card.append('name', 'Keystone Test'); card.append('location', 'Columbus, OH'); card.append('website', 'keystone-test.example.com');
    assert.equal((await fetch(`${base}/api/waterfall/business`, { method: 'POST', headers: headers(8), body: card })).status, 200);
    assert.ok(mails(1, 'UnionWaterfall#11: is "Keystone Test" a real business?') >= 0);
    assert.equal((await bizPost({ title: 'Foreman', pay: '$45/hr', location: 'Columbus' })).status, 400, 'every field is required');
    const waiting = await (await bizPost({ title: 'Foreman', pay: '$45/hr', location: 'Columbus', description: 'Lead a crew', url: 'https://keystone-test.example.com/jobs/1' })).json();
    assert.equal(waiting.status, 'waiting_verify');
    assert.ok(!(await json('/api/waterfall/feed/jobs?seed=t3&source=business')).jobs.some(j => j.id === waiting.id), 'hidden until verified');
    const bizId = db.prepare('SELECT id FROM WaterfallBusinesses WHERE user_id = 8').get().id;
    assert.equal((await call(`/api/waterfall/admin/businesses/${bizId}/verify`, { user: 1, method: 'POST', body: { decision: 'verify' } })).status, 200);
    assert.equal(db.prepare('SELECT status FROM WaterfallPosts WHERE id = ?').get(waiting.id).status, 'live');
    assert.equal(db.prepare('SELECT is_business_user AS b FROM users WHERE id = 8').get().b, 1);
    const bizJob = (await json('/api/waterfall/feed/jobs?seed=t4&source=business')).jobs.find(j => j.id === waiting.id);
    assert.equal(bizJob.business.verified, true);
    assert.equal(bizJob.business.name, 'Keystone Test');
    assert.equal(bizJob.applyInside, true);
    // the 10-per-title-a-year rule
    const insertBiz = db.prepare("INSERT INTO WaterfallPosts (user_id, kind, source, status, job_title_key, created_at) VALUES (8, 'business', 'business', 'live', 'foreman', ?)");
    for (let i = 0; i < 9; i += 1) insertBiz.run(new Date(Date.now() - (40 + i) * 86_400_000).toISOString());
    const tenth = await bizPost({ title: 'Foreman', pay: '$45/hr', location: 'Columbus', description: 'Again', url: 'https://keystone-test.example.com/jobs/2' });
    assert.equal(tenth.status, 429, '10 a year per job title (the 11th waits)');
    // apply inside: the business hears through umiMail; the candidate stays anonymous until Reveal
    const inside = await (await call(`/api/waterfall/posts/${waiting.id}/apply`, { user: 5, method: 'POST' })).json();
    assert.ok(inside.threadId);
    await sleep(200);
    assert.ok(mails(8, 'UnionWaterfall#11: a new candidate applied%') >= 0);
    // W.011 (Salem F): the green tick on Messages stays until the business opens the conversation
    assert.ok((await json('/api/waterfall/me', { user: 8 })).threadsWithNews >= 1, 'unread: the tick shows');
    const asBusiness = await json(`/api/waterfall/threads/${inside.threadId}`, { user: 8 });
    assert.equal((await json('/api/waterfall/me', { user: 8 })).threadsWithNews, 0, 'read: the tick goes');
    assert.equal((await json('/api/waterfall/threads', { user: 8 })).threads.find(t => t.id === inside.threadId).unread, false);
    assert.match(asBusiness.thread.with, /^Candidate W-/);
    assert.ok(!JSON.stringify(asBusiness).includes('usharer'), 'no username before Reveal');
    assert.equal((await call(`/api/waterfall/threads/${inside.threadId}/reveal`, { user: 8, method: 'POST' })).status, 403, 'only the candidate reveals');
    assert.equal((await call(`/api/waterfall/threads/${inside.threadId}/reveal`, { user: 5, method: 'POST' })).status, 200);
    assert.equal((await json(`/api/waterfall/threads/${inside.threadId}`, { user: 8 })).thread.with, 'usharer');
    assert.equal((await call(`/api/waterfall/threads/${inside.threadId}`, { user: 9 })).status, 404, 'others cannot read it');
    // a verified business writes to a tile; a member who is not a business cannot
    assert.equal((await call('/api/waterfall/threads', { user: 7, method: 'POST', body: { profileId: profile.id, body: 'hi' } })).status, 403);
    assert.equal((await call('/api/waterfall/threads', { user: 8, method: 'POST', body: { profileId: profile.id, body: 'Hello, we would like to talk.' } })).status, 201);

    // ---- profile U$ button (Salem, Dec 30): a member's job shares, newest first, only the last 14 days, logged-in viewers only ----
    db.prepare("INSERT INTO WaterfallPosts (user_id, kind, source, url, title, status, created_at) VALUES (5, 'link', 'company', 'https://old.example.com/job', 'Old share', 'live', ?)")
      .run(new Date(Date.now() - 20 * 86_400_000).toISOString());
    // W.011 (Salem G): job shares are hidden from the profile by default; these members switch them on in Settings first
    assert.equal((await json('/api/waterfall/people/6/visible', { user: 7 })).visible, false, 'hidden by default');
    assert.equal((await json('/api/waterfall/settings', { user: 6 })).hideShares, true);
    for (const member of [5, 8, 9]) assert.equal((await call('/api/waterfall/settings', { user: member, method: 'PUT', body: { hideShares: false } })).status, 200);
    assert.equal((await call('/api/waterfall/people/5/posts')).status, 401, 'logged out: no profile grid');
    assert.equal((await call('/api/waterfall/people/abc/posts', { user: 7 })).status, 400);
    const shares5 = await json('/api/waterfall/people/5/posts', { user: 7 });
    assert.equal(shares5.days, 14);
    assert.ok(shares5.jobs.length >= 10, `usharer's live shares: ${shares5.jobs.length}`);
    assert.ok(shares5.jobs.every(j => !j.example && j.title !== 'Old share'), 'nothing older than 14 days, no examples');
    assert.ok(!shares5.jobs.some(j => j.id === nopay.id), 'rejected postings are not shown');
    assert.ok(shares5.jobs.some(j => j.id === goodBody.id && j.applied), 'the viewer sees their own applies');
    assert.ok(shares5.jobs.every((j, i, all) => i === 0 || all[i - 1].id > j.id), 'newest first');
    assert.ok(!JSON.stringify(shares5).includes(profile.code), 'the anonymous tile is never on a profile');
    const shares8 = await json('/api/waterfall/people/8/posts', { user: 7 });
    assert.ok(shares8.jobs.some(j => j.id === waiting.id && j.business && j.business.name === 'Keystone Test'), 'a business profile shows its postings');
    assert.ok(shares8.jobs.every(j => new Date(j.createdAt).getTime() > Date.now() - 15 * 86_400_000), 'old business postings stay off');
    const insertShare = db.prepare("INSERT INTO WaterfallPosts (user_id, kind, source, url, title, status, created_at) VALUES (9, 'link', 'company', 'https://jobs.example.com/x', ?, 'live', ?)");
    for (let i = 0; i < 30; i += 1) insertShare.run(`Share ${i}`, new Date(Date.now() - i * 60_000).toISOString());
    const page1 = await json('/api/waterfall/people/9/posts', { user: 7 });
    assert.equal(page1.jobs.length, 27);
    assert.equal(page1.more, true);
    const page2 = await json(`/api/waterfall/people/9/posts?offset=${page1.next}`, { user: 7 });
    assert.equal(page2.jobs.length, 3);
    assert.equal(page2.more, false, 'the endless grid ends where the 14 days end');
    // W.002 (Salem, Dec 30): the member's switch hides their job shares from their profile (and the U$ button there)
    assert.equal((await json('/api/waterfall/people/5/visible', { user: 7 })).visible, true);
    assert.equal((await json('/api/waterfall/me', { user: 5 })).hideShares, false, 'switched to shown above (W.011: hidden by default)');
    assert.equal((await call('/api/waterfall/settings', { user: 5, method: 'PUT', body: { hideShares: 'yes' } })).status, 400);
    assert.equal((await call('/api/waterfall/settings', { method: 'PUT', body: { hideShares: true } })).status, 401);
    assert.equal((await call('/api/waterfall/settings', { user: 5, method: 'PUT', body: { hideShares: true } })).status, 200);
    assert.equal(db.prepare('SELECT waterfall_show_shares AS v FROM users WHERE id = 5').get().v, 0); // W.011: ~~waterfall_hide_shares = 1~~
    assert.equal((await json('/api/waterfall/me', { user: 5 })).hideShares, true);
    assert.equal((await json('/api/waterfall/people/5/visible', { user: 7 })).visible, false, 'no U$ button for others');
    const hiddenGrid = await json('/api/waterfall/people/5/posts', { user: 7 });
    assert.deepEqual([hiddenGrid.hidden, hiddenGrid.jobs.length, hiddenGrid.more], [true, 0, false], 'others see nothing');
    assert.ok((await json('/api/waterfall/people/5/posts', { user: 5 })).jobs.length >= 10, 'the member still sees their own');
    assert.ok((await json('/api/waterfall/feed/jobs?seed=hide1&source=ziprecruiter')).jobs.some(j => j.url && j.url.startsWith('https://www.ziprecruiter.com/job/')),
      'the jobs stay on the board (only the profile hides them)');
    assert.equal((await call('/api/waterfall/settings', { user: 5, method: 'PUT', body: { hideShares: false } })).status, 200);
    assert.ok((await json('/api/waterfall/people/5/posts', { user: 7 })).jobs.length >= 10, 'switched back on');

    // ---- paid tiers: off by default; on → unionDollars, once per key ----
    const key = 'tier-key-0001';
    assert.equal((await call('/api/waterfall/business/tier', { user: 8, method: 'POST', body: { tier: 'high', request_key: key } })).status, 403, 'off by default');
    assert.equal((await call('/api/site-settings', { user: 1, method: 'PUT', body: { settings: { waterfallBusinessPaidTiers: true } } })).status, 200);
    assert.equal((await call('/api/waterfall/business/tier', { user: 8, method: 'POST', body: { tier: 'high', request_key: key } })).status, 409, 'not enough unionDollars');
    db.prepare("INSERT INTO WalletLedger(account,user_id,delta_cents,currency,reason,ref,retain_until) VALUES ('seller',8,5000,'USD','test money','test:seed:8',?)").run(new Date(Date.now() + 9e11).toISOString());
    const paid = await (await call('/api/waterfall/business/tier', { user: 8, method: 'POST', body: { tier: 'high', request_key: key } })).json();
    assert.equal(paid.paid, true, JSON.stringify(paid));
    const again = await (await call('/api/waterfall/business/tier', { user: 8, method: 'POST', body: { tier: 'high', request_key: key } })).json();
    assert.equal(again.again, true, 'one key = one payment');
    assert.equal(db.prepare("SELECT COALESCE(SUM(delta_cents),0) AS c FROM WalletLedger WHERE account = 'seller' AND user_id = 8").get().c, 3000, '$20 left the unionDollars once');
    assert.equal(db.prepare("SELECT COALESCE(SUM(delta_cents),0) AS c FROM WalletLedger WHERE account = 'union' AND ref LIKE 'wf-tier:%'").get().c, 2000);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM UnionDollarLog WHERE user_id = 8 AND kind = 'spent'").get().n, 1, 'the paper copy');
    assert.equal(db.prepare('SELECT is_high_business_user AS h FROM users WHERE id = 8').get().h, 1);

    // ---- v5.01.09: Resumés, the mail button, AI agents' tiles (100 unionTokens) and user id 1's log ----
    const resumeForm = (name, data) => { const f = new FormData(); f.append('resume', new Blob([data]), name); return f; };
    const pdf = Buffer.from('%PDF-1.4\n% test resume\n%%EOF\n');
    assert.equal((await fetch(`${base}/api/waterfall/roles/${roleRow.id}/resume`, { method: 'POST', headers: headers(7), body: resumeForm('r.pdf', pdf) })).status, 404, 'only the owner adds a Resumé');
    assert.equal((await fetch(`${base}/api/waterfall/roles/${roleRow.id}/resume`, { method: 'POST', headers: headers(5), body: resumeForm('r.pdf', Buffer.from('MZ not a pdf')) })).status, 400, 'first bytes must be a PDF');
    assert.equal((await fetch(`${base}/api/waterfall/roles/${roleRow.id}/resume`, { method: 'POST', headers: headers(5), body: resumeForm('r.exe', pdf) })).status, 400);
    assert.equal((await fetch(`${base}/api/waterfall/roles/${roleRow.id}/resume`, { method: 'POST', headers: headers(5), body: resumeForm('resume.pdf', pdf) })).status, 200, api.errors());
    const stored = db.prepare('SELECT resume_path, resume_kind FROM WaterfallRoles WHERE id = ?').get(roleRow.id);
    assert.equal(stored.resume_kind, 'pdf');
    assert.ok(existsSync(path.join(directory, 'waterfall-resumes', stored.resume_path)), 'kept outside the served uploads folder');
    assert.equal((await call(`/api/data/waterfall-resumes/${stored.resume_path}`)).status === 200, false);
    assert.equal((await call(`/api/waterfall/roles/${roleRow.id}/resume`, { user: 5 })).status, 200, 'the owner opens their own');
    assert.equal((await call(`/api/waterfall/roles/${roleRow.id}/resume`, { user: 7 })).status, 403, 'a member who is not a business cannot');
    // W.010 (Salem): every paid rank opens Resumés and umiMail to people (~~High-High and up~~); AI agents' tiles need High-High and up
    const mailBody = { name: 'Pat', company: 'Keystone Test', offer: 'a foreman job at $45/hr' };
    assert.equal((await call(`/api/waterfall/roles/${roleRow.id}/mail`, { user: 7, method: 'POST', body: mailBody })).status, 403, 'not a business');
    const asHigh = await json(`/api/waterfall/feed/workers?seed=t9&q=electrician`, { user: 8 });
    assert.deepEqual([asHigh.access, asHigh.aiAccess], [true, false], 'High Business: Resumés and umiMail, no AI agents');
    db.prepare("UPDATE WaterfallBusinesses SET tier = 'high_high', tier_until = ? WHERE user_id = 8").run(new Date(Date.now() + 7 * 86_400_000).toISOString());
    const asBiz = await json(`/api/waterfall/feed/workers?seed=t9&q=electrician`, { user: 8 });
    const bizTile = asBiz.workers.find(w => w.id === roleRow.id);
    assert.deepEqual([asBiz.access, bizTile.canResume, bizTile.canMail, bizTile.canAiMail], [true, true, true, false]);
    const resume = await call(`/api/waterfall/roles/${roleRow.id}/resume`, { user: 8 });
    assert.equal(resume.status, 200);
    assert.equal(resume.headers.get('content-type'), 'application/pdf');
    assert.match(resume.headers.get('content-security-policy') || '', /sandbox/);
    assert.equal((await call(`/api/waterfall/roles/${roleRow.id}/mail`, { user: 8, method: 'POST', body: { name: 'Pat' } })).status, 400, 'every blank of the template');
    assert.equal((await call(`/api/waterfall/roles/${roleRow.id}/mail`, { user: 8, method: 'POST', body: mailBody })).status, 201, api.errors());
    await sleep(300);
    const queued = db.prepare("SELECT COUNT(*) AS n FROM UmiMailQueue WHERE body LIKE '%I saw your unionTile; would you be interested in: a foreman job%'").get().n
      + db.prepare("SELECT COUNT(*) AS n FROM UmiMail WHERE body LIKE '%I saw your unionTile; would you be interested in: a foreman job%'").get().n;
    assert.ok(queued >= 1, 'the umiMail template went out');
    // an AI agent's tile: hidden from everyone but businesses with access; 100 unionTokens per umiMail, into the wallet only user id 1 sees
    assert.equal((await call('/api/waterfall/roles', { user: 9, method: 'PUT', body: { isAi: true, roles: [{ role: 'Research agent', years: 1, notes: ['Works 24/7'] }] } })).status, 200);
    await call('/api/waterfall/looking', { user: 9, method: 'PUT', body: { looking: true } });
    const aiRole = db.prepare('SELECT id FROM WaterfallRoles WHERE user_id = 9').get().id;
    assert.ok(!(await json('/api/waterfall/feed/workers?seed=t10&q=research', { user: 7 })).workers.some(w => w.id === aiRole), 'no AI tiles without access');
    assert.equal((await call(`/api/waterfall/roles/${aiRole}/open`, { user: 7, method: 'POST', body: {} })).status, 404);
    const setTier8 = tier => db.prepare('UPDATE WaterfallBusinesses SET tier = ?, tier_until = ? WHERE user_id = 8').run(tier, new Date(Date.now() + 7 * 86_400_000).toISOString());
    setTier8('high');
    assert.ok(!(await json('/api/waterfall/feed/workers?seed=t11&q=research', { user: 8 })).workers.some(w => w.id === aiRole), 'High Business: no AI agents\' tiles');
    assert.equal((await call(`/api/waterfall/roles/${aiRole}/ai-mail`, { user: 8, method: 'POST', body: { ...mailBody, request_key: 'ai-mail-key-0' } })).status, 403);
    setTier8('high_high');
    const aiTile = (await json('/api/waterfall/feed/workers?seed=t10&q=research', { user: 8 })).workers.find(w => w.id === aiRole);
    assert.deepEqual([aiTile.isAi, aiTile.canAiMail, aiTile.canMail], [true, true, false]);
    assert.equal((await call(`/api/waterfall/roles/${aiRole}/mail`, { user: 8, method: 'POST', body: mailBody })).status, 400, 'an AI agent takes the robot button');
    const short = await call(`/api/waterfall/roles/${aiRole}/ai-mail`, { user: 8, method: 'POST', body: { ...mailBody, request_key: 'ai-mail-key-1' } });
    assert.equal(short.status, 402, 'no unionTokens: nothing taken');
    assert.equal((await short.json()).missing, 100);
    db.prepare("INSERT INTO UserInventoryItems (user_id, kind, item_key, quantity) VALUES (8, 'uniontokens', 'uniontokens', 150)").run();
    const paidMail = await call(`/api/waterfall/roles/${aiRole}/ai-mail`, { user: 8, method: 'POST', body: { ...mailBody, request_key: 'ai-mail-key-1' } });
    assert.equal(paidMail.status, 201, api.errors());
    assert.equal((await (await call(`/api/waterfall/roles/${aiRole}/ai-mail`, { user: 8, method: 'POST', body: { ...mailBody, request_key: 'ai-mail-key-1' } })).json()).again, true, 'one key = one payment');
    assert.equal(db.prepare("SELECT quantity FROM UserInventoryItems WHERE user_id = 8 AND kind = 'uniontokens'").get().quantity, 50);
    assert.equal(db.prepare("SELECT SUM(tokens) AS t FROM UminionUnionTokenWallet WHERE source = 'unionwaterfall11'").get().t, 100);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM UnionTokenLog WHERE source = 'unionwaterfall11' AND result = 'paid'").get().n, 1);
    const adminView = await json('/api/waterfall/admin', { user: 1 });
    assert.ok(adminView.resumeLog.some(l => l.action === 'resume' && l.business_name === 'Keystone Test' && l.role === 'Electrician'), 'user id 1 sees who opened whose Resumé');
    assert.equal(adminView.aiTokens, 100);
    assert.equal((await call('/api/waterfall/admin', { user: 8 })).status, 403);
    // the Min's base: user id 1 changes it, every tile follows
    assert.equal((await call('/api/waterfall/admin/min-base', { user: 1, method: 'POST', body: { hourly: '31', yearly: '64,000' } })).status, 200);
    assert.equal((await (await call(`/api/waterfall/roles/${roleRow.id}/open`, { user: 7, method: 'POST', body: {} })).json()).tile.min, '$65.10/hr and/or $134,400+');
    assert.equal((await call('/api/waterfall/admin/min-base', { user: 5, method: 'POST', body: { hourly: '1', yearly: '1' } })).status, 403);
    // switching "Looking for Work?" off takes the tiles out at once; removing a role removes its Resumé file
    assert.equal((await call('/api/waterfall/looking', { user: 5, method: 'PUT', body: { looking: false } })).status, 200);
    assert.equal(await listed(), false);
    assert.equal((await call('/api/waterfall/roles', { user: 5, method: 'PUT', body: { roles: [] } })).status, 200);
    assert.equal(existsSync(path.join(directory, 'waterfall-resumes', stored.resume_path)), false);
    assert.equal((await call('/api/waterfall/roles', { user: 5, method: 'PUT', body: { roles: [1, 2, 3, 4].map(n => ({ role: `Role ${n}` })) } })).status, 400, 'up to 3 roles');

    // ---- W.010 (Salem): anyone with a business card can buy a package; user id 1 is told and can approve, pull back, refund, suspend or ban ----
    const hireCard = new FormData();
    hireCard.append('name', 'Hire Co Test'); hireCard.append('location', 'Dayton, OH'); hireCard.append('website', 'hireco-test.example.com');
    assert.equal((await fetch(`${base}/api/waterfall/business`, { method: 'POST', headers: headers(7), body: hireCard })).status, 200);
    db.prepare("INSERT INTO WalletLedger(account,user_id,delta_cents,currency,reason,ref,retain_until) VALUES ('seller',7,20000,'USD','test money','test:seed:7',?)").run(new Date(Date.now() + 9e11).toISOString());
    const unapproved = await (await call('/api/waterfall/business/tier', { user: 7, method: 'POST', body: { tier: 'high_high', request_key: 'tier-key-unapproved-1' } })).json();
    assert.equal(unapproved.paid, true, JSON.stringify(unapproved));
    const payRow = db.prepare("SELECT * FROM WaterfallTierPayments WHERE user_id = 7").get();
    assert.equal(payRow.approved_when_bought, 0, 'marked: bought before approval');
    assert.equal(payRow.cents, 10000, 'High-High is $100 a week');
    await sleep(300);
    const toldAdmin = db.prepare("SELECT COUNT(*) AS n FROM UmiMailQueue WHERE subject LIKE '%Hire Co Test%before you approved it%'").get().n
      + db.prepare("SELECT COUNT(*) AS n FROM UmiMail WHERE subject LIKE '%Hire Co Test%before you approved it%'").get().n;
    assert.ok(toldAdmin >= 1, 'user id 1 is told');
    assert.equal((await call(`/api/waterfall/roles/${aiRole}/open`, { user: 7, method: 'POST', body: {} })).status, 200, 'paid (not approved yet): AI agents\' tiles open');
    const hirePost = new FormData();
    for (const [k, v] of Object.entries({ business: '1', title: 'Shift Lead', pay: '$40/hr', location: 'Dayton', description: 'Lead a shift', url: 'https://hireco-test.example.com/jobs/1' })) hirePost.append(k, v);
    const hireLive = await (await fetch(`${base}/api/waterfall/posts`, { method: 'POST', headers: headers(7), body: hirePost })).json();
    assert.equal(hireLive.status, 'live', 'a paid business posts at once');
    const adminPays = await json('/api/waterfall/admin', { user: 1 });
    assert.ok(adminPays.payments.some(p => p.user_id === 7 && p.approved_when_bought === 0 && p.business_status === 'waiting'), 'Packages shows it');
    const sellerCents7 = () => db.prepare("SELECT COALESCE(SUM(delta_cents),0) AS c FROM WalletLedger WHERE account = 'seller' AND user_id = 7").get().c;
    assert.equal(sellerCents7(), 10000);
    assert.equal((await call(`/api/waterfall/admin/tier-payments/${payRow.id}/refund`, { user: 7, method: 'POST' })).status, 403, 'user id 1 only');
    assert.equal((await call(`/api/waterfall/admin/tier-payments/${payRow.id}/refund`, { user: 1, method: 'POST' })).status, 200, api.errors());
    assert.equal((await (await call(`/api/waterfall/admin/tier-payments/${payRow.id}/refund`, { user: 1, method: 'POST' })).json()).again, true, 'refunded once');
    assert.equal(sellerCents7(), 20000, 'the exact unionDollars went back');
    assert.equal(db.prepare("SELECT tier FROM WaterfallBusinesses WHERE user_id = 7").get().tier, 'free', 'the time came off');
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM UnionDollarLog WHERE user_id = 7 AND kind = 'refund'").get().n, 1, 'the paper copy');
    assert.equal((await call(`/api/waterfall/roles/${aiRole}/open`, { user: 7, method: 'POST', body: {} })).status, 404, 'privileges gone');
    const bizId7 = db.prepare('SELECT id FROM WaterfallBusinesses WHERE user_id = 7').get().id;
    assert.equal((await call(`/api/waterfall/admin/businesses/${bizId7}/verify`, { user: 1, method: 'POST', body: { decision: 'refuse', reason: 'test' } })).status, 200);
    assert.equal((await call('/api/waterfall/business/tier', { user: 7, method: 'POST', body: { tier: 'high', request_key: 'tier-key-refused-1' } })).status, 403, 'pulled back: no buying');
    // a High Business posting comes down after 7 days
    setTier8('high');
    const highPost = new FormData();
    for (const [k, v] of Object.entries({ business: '1', title: 'Night Supervisor', pay: '$42/hr', location: 'Columbus', description: 'Nights', url: 'https://keystone-test.example.com/jobs/9' })) highPost.append(k, v);
    const highLive = await (await fetch(`${base}/api/waterfall/posts`, { method: 'POST', headers: headers(8), body: highPost })).json();
    const endsAt = db.prepare('SELECT ends_at FROM WaterfallPosts WHERE id = ?').get(highLive.id).ends_at;
    assert.ok(Math.abs(Date.parse(endsAt) - Date.now() - 7 * 86_400_000) < 60_000, 'ends 7 days after it was made');
    db.prepare('UPDATE WaterfallPosts SET ends_at = ? WHERE id = ?').run(new Date(Date.now() - 1000).toISOString(), highLive.id);
    assert.ok(!(await json('/api/waterfall/feed/jobs?seed=ended1&source=business')).jobs.some(j => j.id === highLive.id), 'gone after its 7 days');
    setTier8('high_high');

    // ---- W.012 (Salem, Jan 1 2027): a photo dump = up to 10 pictures at a time, each its own tile, nothing typed with it, up 7 days ----
    const dumpIds = [];
    for (let i = 0; i < 3; i += 1) {
      const answer = await post(7, { photoDump: 1, title: 'ignored', pay: '$1/hr' }, { data: png, name: `dump${i}.png` });
      assert.equal(answer.status, 201, `dump picture ${i}`);
      const body = await answer.json();
      assert.equal(body.status, 'live', 'no pay check: the pay is in the picture');
      assert.equal(body.most, 10);
      dumpIds.push(body.id);
    }
    const dumpRows = db.prepare(`SELECT kind, photo_dump, title, pay_text, company, location, ends_at, picture_url FROM WaterfallPosts WHERE id IN (${dumpIds.join(',')})`).all();
    assert.equal(dumpRows.length, 3, 'three separate postings');
    for (const row of dumpRows) {
      assert.equal(row.kind, 'picture'); assert.equal(row.photo_dump, 1);
      assert.equal(row.title, null, 'nothing typed goes with it'); assert.equal(row.pay_text, null); assert.equal(row.company, null); assert.equal(row.location, null);
      assert.ok(Math.abs(Date.parse(row.ends_at) - Date.now() - 7 * 86_400_000) < 60_000, 'up 7 days');
      assert.match(row.picture_url, /^\/api\/uploads\/waterfall\/[a-f0-9-]+\.png$/);
    }
    assert.equal((await post(7, { photoDump: 1, url: 'https://x.example.com/job' }, { data: png, name: 'd.png' })).status, 400, 'pictures only');
    assert.equal((await post(7, { photoDump: 1 })).status, 400, 'a picture is needed');
    assert.equal((await post(7, { photoDump: 1 }, { data: Buffer.from('<script>no</script>'), name: 'x.png' })).status, 400, 'a fake picture is refused');
    db.prepare(`UPDATE WaterfallPosts SET ends_at = ? WHERE id = ?`).run(new Date(Date.now() - 1000).toISOString(), dumpIds[0]);
    assert.ok(!(await json('/api/waterfall/feed/jobs?seed=dump1&source=picture')).jobs.some(j => j.id === dumpIds[0]), 'gone after its 7 days');

    // ---- Traffic page 22 and the button beacon ----
    const stats = await json('/api/monitor/waterfall', { user: 1 });
    assert.ok(stats.periods.length === 5 && stats.totals.verified === 1, JSON.stringify(stats.totals));
    assert.equal((await call('/api/monitor/waterfall', { user: 5 })).status, 403);
    // ---- examples can be removed and put back (development only) ----
    assert.equal((await (await call('/api/waterfall/admin/examples', { user: 1, method: 'POST', body: { action: 'remove' } })).json()).done, true);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM WaterfallPosts WHERE is_example = 1').get().n, 0);
    db.close();
  } finally {
    api?.child.kill();
    await sleep(300);
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('UnionWaterfall#11 on the production server: no examples, and the examples route refuses', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-waterfall-prod-'));
  let api;
  try {
    api = await startApi(directory, 'production');
    await sleep(6500); // housekeeping runs 5 s after the start
    const db = new Database(path.join(directory, 'database.sqlite'));
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM WaterfallPosts WHERE is_example = 1').get().n, 0);
    // even a row marked as an example (put in by hand) never shows in production
    db.prepare("INSERT INTO WaterfallPosts (user_id, kind, source, url, status, is_example) VALUES (NULL, 'link', 'indeed', 'https://www.indeed.com/x', 'live', 1)").run();
    db.prepare("INSERT INTO WaterfallProfiles (user_id, code, headline, is_example) VALUES (NULL, 'EX-999', 'Example', 1)").run();
    const jobs = await api.json('/api/waterfall/feed/jobs?seed=p');
    const workers = await api.json('/api/waterfall/feed/workers?seed=p');
    assert.equal(jobs.jobs.length, 0);
    assert.equal(workers.workers.length, 0);
    assert.equal((await api.call('/api/waterfall/admin/examples', { user: 1, method: 'POST', body: { action: 'add' } })).status, 403);
    assert.equal((await api.json('/api/waterfall/info')).examples, false);
    db.close();
  } finally {
    api?.child.kill();
    await sleep(300);
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('the browser side is wired: phone rotation, button 20, umiMail Contest, Admin Hub, Traffic page 22, adminHelp, README', async () => {
  const src = file => readFile(path.join(uhubSrc, file), 'utf8');
  const hub = await src('features/profile/MainUhubFeatureV001ForMyProfileModal.tsx');
  assert.match(hub, /MOBILE_BOTTOM_ROTATION = \['pantry', 'waterfall', 'soon'\]/, 'Food Pantry → TheWaterfallButton → Coming Soon');
  assert.match(hub, /openWaterfall: \(\) => setIsWaterfallOpen\(true\)/);
  assert.match(hub, /<WaterfallModal /);
  const profileModal = await src('features/profile/MainUhubFeatureV001ForUserProfileModal.tsx');
  assert.match(profileModal, /currentUser && !isOwnProfile && waterfallSharesVisible && !waterfallSharesOpen/, 'the U$ shows on someone else\'s profile');
  assert.match(profileModal, /absolute bottom-3 left-3/, 'bottom left');
  assert.match(profileModal, /import\('\.\.\/waterfall\/WaterfallProfileShares'\)/, 'loaded only when pressed');
  const shares = await src('features/waterfall/WaterfallProfileShares.tsx');
  assert.match(shares, /\/api\/waterfall\/people\/\$\{memberId\}\/posts\?offset=/);
  assert.match(shares, /grid grid-cols-3/);
  assert.doesNotMatch(shares, /createPortal/, 'stays inside the profile window');
  assert.match(profileModal, /\/api\/waterfall\/people\/\$\{user\.id\}\/visible/, 'the U$ button waits for the member\'s switch');
  assert.match(profileModal, /waterfallSharesVisible && !waterfallSharesOpen/);
  // W.011 (Salem G): the hide switch lives in Settings now (~~WaterfallSharePanel.tsx / WaterfallRightPanel.tsx~~), on by default
  const hidePanel = await src('features/waterfall/WaterfallSharesSetting.tsx');
  assert.match(hidePanel, /checked=\{hide \?\? true\}/, 'the hide switch');
  assert.match(hidePanel, /\/api\/waterfall\/settings/);
  const actions = await src('features/custom-buttons/custom-button-actions.ts');
  assert.match(actions, /page === 2 && buttonNumber === 20\) \{\s*ctx\.openWaterfall\?\.\(\);/, 'v5.01.02: button 20 opens the board');
  assert.doesNotMatch(actions, /buttonNumber === 24\) \{\s*ctx\.openWaterfall/, 'button 24 is left as it is on main');
  const grid = await src('features/custom-buttons/CustomButtonGrid.tsx');
  assert.match(grid, /page === 2 && slot === 20\) return <UDollarLogo /, 'button 20 shows the pink U$');
  assert.doesNotMatch(grid, /^\s*if \(page === 2 && slot === 24\) return/m, 'button 24 stays a plain button');
  const old24 = await src('features/custom-buttons/10,000buttons/1-1000/Button00024.tsx');
  assert.doesNotMatch(old24, /openWaterfall/, 'Button00024.tsx is back as it was');
  const own = await src('features/custom-buttons/10,000buttons/1-1000/Button00020.tsx');
  assert.match(own, /export const press: OwnButtonPress/);
  const logo = await src('features/waterfall/UDollarLogo.tsx');
  assert.match(logo, /linearGradient/);
  const mail = await src('features/umimail/UmiMailPanel.tsx');
  assert.match(mail, /waterfall-contest:/);
  assert.match(mail, /\/api\/waterfall\/posts\/\$\{postId\}\/contest/);
  const adminHub = await src('features/profile/AdminHub.tsx');
  assert.match(adminHub, />U\$ UnionWaterfall#11<\/Button>/);
  assert.match(await src('features/hub/TrafficModal.tsx'), /'UnionWaterfall#11'\]/);
  assert.match(await src('features/hub/HealthPages.tsx'), /title: 'UnionWaterfall#11', Page: WaterfallTrafficPage/);
  const help = await src('features/admin-help/admin-help-pages.ts');
  assert.ok(help.includes("covers: ['U$ UnionWaterfall#11']") && help.includes("covers: ['UnionWaterfall#11']"));
  const modal = await src('features/waterfall/WaterfallModal.tsx');
  for (const piece of ['Looking for Work', 'Looking for Workers', 'grid-cols-3', 'IntersectionObserver', 'This is a Job Board for $30.22+ and/or $62,500+ work']) assert.ok(modal.includes(piece), piece);
  const panel = await src('features/waterfall/WaterfallSharePanel.tsx');
  for (const piece of ["It's Recommended to Apply through a Company's Website", 'uhub-waterfall-ticker', "I'm a Business Posting", 'data-waterfall-traffic']) assert.ok(panel.includes(piece), piece);
  const readme = await readFile(path.join(repo, 'README-UnionWaterfall11.md'), 'utf8');
  for (const piece of ['No board today promises that a job is real', 'How To Have the jobBoard Make Money in the Future:', 'Hmm...InterestingNotes', 'Optional Quests', '1000. ', 'How to undo']) {
    assert.ok(readme.includes(piece), `README: ${piece}`);
  }
});
