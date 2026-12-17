// README 22.029 (Salem, 2026-12-16): the big platinum Share-A-Thought record button at the top of the phone layout
// ("front page button version"). Checks:
//   1. The button: in the phone header, UnionRadio's record emoji, platinum, microphone asked for, tap again to stop, 7 s / 10 min,
//      "Repeat?" and "Put it LIVE ON AIR!!", and what it sends (talk, recorded, 18+, anonymous, postedFrom=frontpage, no title/description).
//   2. The start-up step adds UserBroadcastEpisodes.posted_from (and the schema list knows it).
//   3. Against a running API (needs ffmpeg): a front page upload lands in the Share-A-Thought queue as anonymous + 18+ with no title or
//      description even when the request says otherwise; posted_from = 'frontpage'; too short is refused; not a talk is refused;
//      a normal Share-A-Thought keeps posted_from empty.
// Build first: `npm run build` (the test runs dist/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const uhub = path.join(root, '..', 'includes', 'uhub', 'src');
const SECRET = 'front-page-thought-fixture-secret-that-is-long-enough';
const hasFfmpeg = spawnSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-version']).status === 0;
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};

test('the phone header has the big platinum Share-A-Thought record button', async () => {
  const hub = await readFile(path.join(uhub, 'features', 'profile', 'MainUhubFeatureV001ForMyProfileModal.tsx'), 'utf8');
  const button = await readFile(path.join(uhub, 'features', 'unionradio', 'FrontPageThoughtButton.tsx'), 'utf8');
  const css = await readFile(path.join(uhub, 'index.css'), 'utf8');

  // Placed once, inside the phone-only header (move = one line).
  const header = hub.slice(hub.indexOf('<header className="uhub-mobile-identity">'), hub.indexOf('</header>', hub.indexOf('<header className="uhub-mobile-identity">')));
  assert.equal((hub.match(/<FrontPageThoughtButton\b/g) || []).length, 1);
  // Salem's white circle: in the account row, after "Uminion Union" / Log In and right before the sound button.
  const row = header.slice(header.indexOf('uhub-mobile-account-row'), header.indexOf('uhub-mobile-account-actions'));
  assert.ok(row.indexOf('uhub-mobile-thought-slot') > row.indexOf('uhub-mobile-brand'));
  assert.ok(row.indexOf('uhub-mobile-thought-slot') < row.indexOf('uhub-mobile-sound'));
  assert.match(header, /<div className="uhub-mobile-thought-slot"><FrontPageThoughtButton onNeedLogin=\{\(\) => onOpenAuthModal\('login'\)\} \/><\/div>/);

  // Looks: platinum + UnionRadio's own record emoji.
  assert.match(button, /uhub-radio-top-button uhub-radio-platinum uhub-thought-button/);
  assert.match(button, /<RadioIcon name="record"/);
  assert.match(css, /\.uhub-root \.uhub-thought-button \{/);
  assert.match(css, /\.uhub-root \.uhub-mobile-account-row \.uhub-thought-button \{ grid-column: 3; grid-row: 1 \/ 3;/, 'in the account row (Salem\'s white circle)');
  assert.match(css, /\.uhub-mobile-account-row > \.uhub-mobile-sound,\n\s*\.uhub-root \.uhub-mobile-account-row > \.uhub-mobile-login-status \{ grid-column: 4; \}/);

  // Behaviour: asks for the microphone, the same button stops, 7 s minimum, stops by itself at 10:00, the two choices.
  assert.match(button, /getUserMedia\(\{ audio: true \}\)/);
  assert.match(button, /if \(phase === 'recording'\) stop\(\);/);
  assert.match(button, /FRONT_PAGE_THOUGHT_MIN_SECONDS = 7;/);
  assert.match(button, /FRONT_PAGE_THOUGHT_MAX_SECONDS = 10 \* 60;/);
  assert.match(button, /if \(s >= FRONT_PAGE_THOUGHT_MAX_SECONDS\) stop\(\);/);
  assert.match(button, />Repeat\?<\/button>/);
  assert.match(button, />Put it LIVE ON AIR!!<\/button>/);
  assert.match(button, /request\.open\('POST', '\/api\/unionradio\/upload'\)/, 'the same upload route as the UnionRadio form');
  assert.match(button, /!user && settings\.frontPageMicNeedsLogin/, 'its own visitor switch (22.030), not the Share-a-Thought form\'s');

  // What it sends, run for real (TypeScript stripped, FormData from Node).
  const start = button.indexOf('export function frontPageThoughtForm');
  const end = button.indexOf('\n}\n', start) + 2;
  const ts = (await import('typescript')).default;
  const js = ts.transpileModule(button.slice(start, end).replace('export ', ''), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const make = new Function('FRONT_PAGE_SOURCE', `${js}; return frontPageThoughtForm;`)('frontpage');
  const form = make(new Blob([Buffer.from('sound')], { type: 'audio/webm' }), 'take.webm', '{"recorder":"microphone"}');
  assert.equal(form.get('kind'), 'talk');
  assert.equal(form.get('source'), 'recorded');
  assert.equal(form.get('adult'), '1');
  assert.equal(form.get('anonymous'), '1');
  assert.equal(form.get('postedFrom'), 'frontpage');
  assert.equal(form.get('name'), null, 'no title');
  assert.equal(form.get('description'), null, 'no description');
  assert.equal(form.get('media').name, 'take.webm');
});

test('22.030: the Admin Hub switch (everyone by default) and the AnonymousRecording time stamp + votes', async () => {
  const serverSettings = await readFile(path.join(root, 'server', 'site-settings.ts'), 'utf8');
  assert.match(serverSettings, /frontPageMicNeedsLogin: false,/, 'everyone can use it at the start');
  const browserSettings = await readFile(path.join(uhub, 'lib', 'site-settings.ts'), 'utf8');
  assert.match(browserSettings, /frontPageMicNeedsLogin: false,/);
  const panel = await readFile(path.join(uhub, 'features', 'profile', 'SiteSettingsPanel.tsx'), 'utf8');
  assert.match(panel, /toggle\('frontPageMicNeedsLogin', 'Only Logged in Users can use: the front page microphone'/, 'Admin Hub → Site settings → Posting');
  const radio = await readFile(path.join(root, 'server', 'unionradio.ts'), 'utf8');
  assert.match(radio, /frontPage \? !settings\.frontPageMicNeedsLogin/, 'the upload route uses the new switch for this button');
  assert.match(radio, /`\$\{FRONT_PAGE_NAME\} \$\{await nextFrontPageNumber\(trx\)\}`/, 'AnonymousRecording N, counted inside the upload transaction');
  const ui = await readFile(path.join(uhub, 'features', 'unionradio', 'radio-ui.tsx'), 'utf8');
  assert.match(ui, /export function FrontPageStamp/);
  assert.match(ui, /posted_from !== 'frontpage'\) return null/, 'only front-page recordings get the stamp');
  assert.match(ui, /Recorded \{formatAirTime\(episode\.created_at/, 'when it was recorded, in the listener\'s own time zone');
  assert.match(ui, /👍 \{episode\.upvotes \|\| 0\} · 👎 \{episode\.downvotes \|\| 0\}/, 'and the votes it got');
  assert.equal((ui.match(/<FrontPageStamp /g) || []).length, 2, 'on the card and on the tile');
});

test('posted_from is added at start-up and listed for the schema check', async () => {
  const sweep = await readFile(path.join(root, 'scripts', 'init-sweep-batches.cjs'), 'utf8');
  assert.match(sweep, /addColumn\('UserBroadcastEpisodes', 'posted_from', 'TEXT'\)/);
  const types = await readFile(path.join(root, 'server', 'db-types.ts'), 'utf8');
  assert.match(types, /posted_from: string \| null;/);
  const expected = await readFile(path.join(root, 'server', 'schema-expected.ts'), 'utf8');
  assert.match(expected, /"posted_from"/);
});

test('a front page Share-A-Thought airs anonymous, 18+, untitled, marked frontpage', { skip: !hasFfmpeg && 'ffmpeg is not installed', timeout: 120000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-front-thought-'));
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  let child;
  let errors = '';
  try {
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    for (let id = 1; id <= 4; id += 1) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, `uthought${id}`, 'not-a-real-password');
    fixture.close();
    const apiPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
    const sound = seconds => {
      const out = path.join(directory, `take-${seconds}.webm`);
      const made = spawnSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', `sine=frequency=330:duration=${seconds}`, '-c:a', 'libopus', '-y', out]);
      assert.equal(made.status, 0, `ffmpeg made a ${seconds} s WebM (${made.stderr})`);
      return readFile(out);
    };
    const eightSeconds = await sound(8);
    const threeSeconds = await sound(3);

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
    const upload = async (user, buffer, fields) => {
      const form = new FormData();
      for (const [key, value] of Object.entries(fields)) form.append(key, value);
      form.append('media', new Blob([buffer], { type: 'audio/webm' }), 'front-page-thought.webm');
      const token = user ? jwt.sign({ userId: user, username: `uthought${user}`, tv: 0 }, SECRET, { expiresIn: '1h' }) : '';
      const headers = token ? { Cookie: `token=${token}`, Origin: base } : { Origin: base }; // user 0 = a logged-out visitor
      const response = await fetch(`${base}/api/unionradio/upload`, { method: 'POST', headers, body: form });
      return { status: response.status, body: await response.json().catch(() => ({})) };
    };
    const db = new Database(path.join(directory, 'database.sqlite'), { readonly: true });
    const columns = db.prepare('PRAGMA table_info(UserBroadcastEpisodes)').all().map(c => c.name);
    assert.ok(columns.includes('posted_from'), 'start-up added posted_from');

    // The browser button's own fields, plus fields it never sends (the server must ignore them for a front page post).
    const sent = await upload(2, eightSeconds, { kind: 'talk', source: 'recorded', adult: '0', anonymous: '0', postedFrom: 'frontpage',
      name: 'A title that must not stick', description: 'A description that must not stick' });
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    assert.equal(sent.body.kind, 'talk');
    assert.ok(sent.body.scheduled_at, 'it got a place in the queue');
    const row = db.prepare('SELECT * FROM UserBroadcastEpisodes WHERE id = ?').get(sent.body.id);
    assert.equal(row.kind, 'talk');
    assert.equal(row.broadcast_id, 0);
    assert.equal(row.posted_from, 'frontpage');
    assert.equal(row.is_adult, 1, '18+');
    assert.equal(row.is_anonymous, 1, 'anonymous');
    assert.equal(row.description, null, 'no description');
    // ~~"Anonymous's thoughts"~~ (out of date, 22.030: Salem wants "AnonymousRecording N", N counting up)
    assert.equal(row.name, 'AnonymousRecording 1', 'no title of its own: AnonymousRecording N');
    assert.equal(sent.body.name, 'AnonymousRecording 1', 'the button is told its name');
    assert.ok(row.duration_seconds >= 7 && row.duration_seconds <= 600);
    assert.match(row.media_url, /^\/api\/uploads\/unionradio\/[0-9a-f-]{36}\.m4a$/);

    // Others never see who posted it.
    const look = await fetch(`${base}/api/unionradio/episodes/${row.id}`);
    assert.equal(look.status, 200);
    {
      const text = await look.text();
      assert.doesNotMatch(text, /uthought2/);
      // 22.030: the time stamp goes to the browser as UTC (with the Z), marked as a front-page recording.
      assert.match(text, /"posted_from":"frontpage"/);
      assert.match(text, /"created_at":"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ"/);
    }

    // 22.030 (Salem): everyone can use the front page microphone by default, logged-out visitors too.
    const visitor = await upload(0, eightSeconds, { kind: 'talk', source: 'recorded', adult: '1', anonymous: '1', postedFrom: 'frontpage' });
    assert.equal(visitor.status, 201, JSON.stringify(visitor.body));
    assert.equal(visitor.body.name, 'AnonymousRecording 2', 'N counts up');
    const visitorRow = db.prepare('SELECT * FROM UserBroadcastEpisodes WHERE id = ?').get(visitor.body.id);
    assert.equal(visitorRow.user_id, 0);
    assert.ok(visitorRow.anon_poster_id > 0, 'kept as an anonymous visitor');
    assert.equal(visitorRow.posted_from, 'frontpage');
    // The UnionRadio form's Share-a-Thought switch is separate (still members only by default).
    const visitorForm = await upload(0, eightSeconds, { kind: 'talk', source: 'recorded', name: 'From the form' });
    assert.equal(visitorForm.status, 401);

    // The Admin Hub switch: only logged-in members.
    const adminToken = jwt.sign({ userId: 1, username: 'uthought1', tv: 0 }, SECRET, { expiresIn: '1h' });
    const saved = await fetch(`${base}/api/site-settings`, { method: 'PUT', headers: { Cookie: `token=${adminToken}`, Origin: base, 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings: { frontPageMicNeedsLogin: true } }) });
    assert.equal(saved.status, 200, await saved.clone().text());
    assert.equal((await saved.json()).settings.frontPageMicNeedsLogin, true);
    const blocked = await upload(0, eightSeconds, { kind: 'talk', source: 'recorded', postedFrom: 'frontpage' });
    assert.equal(blocked.status, 401);
    assert.match(blocked.body.error, /front page microphone/);
    const member = await upload(3, eightSeconds, { kind: 'talk', source: 'recorded', postedFrom: 'frontpage' });
    assert.equal(member.status, 201, JSON.stringify(member.body));
    assert.equal(member.body.name, 'AnonymousRecording 3');
    assert.equal(db.prepare("SELECT value FROM SiteSettings WHERE key = 'frontPageRecordingCounter'").get().value, '3', 'the counter is kept (a deleted one never frees its number)');
    const notAdmin = await fetch(`${base}/api/site-settings`, { method: 'PUT', headers: { Cookie: `token=${jwt.sign({ userId: 2, username: 'uthought2', tv: 0 }, SECRET, { expiresIn: '1h' })}`, Origin: base, 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings: { frontPageMicNeedsLogin: false } }) });
    assert.equal(notAdmin.status, 403, 'only user id 1 flips it');
    const publicSettings = await (await fetch(`${base}/api/site-settings`)).text();
    assert.doesNotMatch(publicSettings, /frontPageRecordingCounter/, 'the counter is never sent to browsers');

    // Too short, and anything but a talk, are refused.
    const short = await upload(3, threeSeconds, { kind: 'talk', source: 'recorded', adult: '1', anonymous: '1', postedFrom: 'frontpage' });
    assert.equal(short.status, 400);
    assert.equal(short.body.error, 'Min Upload Time: 7-Seconds Please');
    const notTalk = await upload(3, eightSeconds, { kind: 'golive', source: 'recorded', postedFrom: 'frontpage' });
    assert.equal(notTalk.status, 400);
    assert.match(notTalk.body.error, /only makes Share-A-Thoughts/);

    // A normal Share-A-Thought from the UnionRadio form is unchanged.
    const normal = await upload(4, eightSeconds, { kind: 'talk', source: 'recorded', adult: '0', anonymous: '0', name: 'My own title' });
    assert.equal(normal.status, 201, JSON.stringify(normal.body));
    const plain = db.prepare('SELECT * FROM UserBroadcastEpisodes WHERE id = ?').get(normal.body.id);
    assert.equal(plain.posted_from, null);
    assert.equal(plain.name, 'My own title');
    assert.equal(plain.is_adult, 0);
    assert.equal(plain.is_anonymous, 0);
    db.close();
  } finally {
    if (child && child.exitCode === null) { child.kill(); await new Promise(resolve => child.once('exit', resolve)); }
    if (fixture.open) fixture.close();
    if (seed.open) seed.close();
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
