// UmiMatch#22 (Quest 62, README 13.040 + section 17). Build first: `npm.cmd run build` in uhub-api, then
// node --experimental-vm-modules --test tests/umimatch.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  snapToArea, distanceMiles, roundedDistance, mutualInterest, withinDistance, orderedPhotos, discoverOrder, clampDistance, pickOne, GENDERS,
} from '../dist/server/umimatch-rules.js';

const apiRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('location: the exact spot is never kept; everyone in the same ~1.7 mile square gets the same point', () => {
  const a = snapToArea(42.36012, -71.05891);
  const b = snapToArea(42.37001, -71.05502);
  assert.deepEqual(a, b);
  assert.notEqual(a.lat, 42.36012);
  assert.ok(distanceMiles({ lat: 42.36012, lng: -71.05891 }, a) < 1.3, 'the stored point stays inside the square');
  assert.equal(snapToArea('abc', 1), null);
  assert.equal(snapToArea(91, 0), null);
  assert.equal(snapToArea(10, 181), null);
});

test('distance shown to others is rounded and never closer than "under 2 miles"', () => {
  assert.equal(roundedDistance(0.2), 1);
  assert.equal(roundedDistance(1.9), 1);
  assert.equal(roundedDistance(12.6), 13);
  assert.equal(roundedDistance(null), null);
  const boston = { lat: 42.3601, lng: -71.0589 };
  const nyc = { lat: 40.7128, lng: -74.006 };
  assert.ok(Math.abs(distanceMiles(boston, nyc) - 190) < 5);
});

test('Discover: both people must fit what the other is looking for', () => {
  const man = (interested_in) => ({ gender: 'Male', interested_in });
  const woman = (interested_in) => ({ gender: 'Female', interested_in });
  assert.equal(mutualInterest(man('Female'), woman('Male')), true);
  assert.equal(mutualInterest(man('Female'), woman('Female')), false);
  assert.equal(mutualInterest(man('Everyone'), woman('Male')), true);
  assert.equal(mutualInterest(man(''), woman('')), true);
  assert.equal(mutualInterest({ gender: 'EveryoneElse', interested_in: 'Everyone' }, woman('EveryoneElse')), true);
  assert.equal(mutualInterest({ gender: '', interested_in: '' }, woman('Male')), false, 'no gender set does not match a specific wish');
});

test('Discover: within BOTH people\'s chosen distance; unknown location is allowed', () => {
  const here = { ...snapToArea(42.36, -71.06), max_distance: 300 };
  const me = { area_lat: here.lat, area_lng: here.lng, max_distance: 50 };
  const near = { ...snapToArea(42.5, -71.2) };
  const far = { ...snapToArea(40.71, -74.0) };
  assert.equal(withinDistance(me, { area_lat: near.lat, area_lng: near.lng, max_distance: 100 }), true);
  assert.equal(withinDistance(me, { area_lat: far.lat, area_lng: far.lng, max_distance: 300 }), false);
  assert.equal(withinDistance({ ...me, max_distance: 300 }, { area_lat: far.lat, area_lng: far.lng, max_distance: 100 }), false, 'their limit counts too');
  assert.equal(withinDistance(me, { area_lat: null, area_lng: null }), true);
  assert.equal(clampDistance(0), 100);
  assert.equal(clampDistance(999), 300);
  assert.equal(clampDistance('25'), 25);
});

test('photos: the chosen first photo leads, then the others in slot order', () => {
  assert.deepEqual(orderedPhotos({ priority_image: 'image3', image1: 'a', image2: 'b', image3: 'c' }), ['c', 'a', 'b']);
  assert.deepEqual(orderedPhotos({ priority_image: 'bogus', image1: 'a', image2: null }), ['a']);
  assert.deepEqual(orderedPhotos(null), []);
  assert.equal(pickOne('Male', GENDERS), 'Male');
  assert.equal(pickOne('<script>', GENDERS), '');
});

test('Discover order: nearby people first (shuffled), people without a city after', () => {
  const cards = [{ id: 1, distance: null }, { id: 2, distance: 5 }, { id: 3, distance: 9 }, { id: 4, distance: null }];
  const order = discoverOrder(cards, () => 0.5).map(c => c.id);
  assert.deepEqual(order.slice(0, 2).sort(), [2, 3]);
  assert.deepEqual(order.slice(2).sort(), [1, 4]);
});

test('init-data adds the missing UmiMatch columns and tables to an old database, and can run twice', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'umimatch-schema-'));
  let db;
  t.after(() => { db?.close(); try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows may hold the file a moment longer */ } });
  const file = path.join(dir, 'database.sqlite');
  const old = new Database(file);
  // The shape production had before 13.040 (no priority_image, no lat/lng, no read_at).
  // 13.041: user 7 signed up, user 8 only OPENED UmiMatch (the old code made a row anyway), user 9 signed up and later left.
  old.exec(`CREATE TABLE UmiMatchProfiles (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER UNIQUE NOT NULL, bio TEXT DEFAULT '', city TEXT DEFAULT '',
      gender TEXT DEFAULT '', interested_in TEXT DEFAULT '', max_distance INTEGER DEFAULT 100, allow_anyone INTEGER NOT NULL DEFAULT 0,
      image1 TEXT, image2 TEXT, image3 TEXT, image4 TEXT, image5 TEXT, is_enrolled INTEGER NOT NULL DEFAULT 0, deleted_at TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE UmiMatchMessages (id INTEGER PRIMARY KEY AUTOINCREMENT, sender_id INTEGER NOT NULL, receiver_id INTEGER NOT NULL, content TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE UmiMatchSwipes (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, target_user_id INTEGER NOT NULL, action TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(user_id, target_user_id));
    INSERT INTO UmiMatchProfiles (user_id, city, is_enrolled) VALUES (7, 'Testville', 1);
    INSERT INTO UmiMatchProfiles (user_id) VALUES (8);
    INSERT INTO UmiMatchProfiles (user_id, is_enrolled, deleted_at) VALUES (9, 0, '2026-01-01');
    INSERT INTO UmiMatchSwipes (user_id, target_user_id, action) VALUES (8, 7, 'like'), (7, 9, 'like');
    INSERT INTO UmiMatchMessages (sender_id, receiver_id, content) VALUES (8, 7, 'hi');`);
  old.close();
  const run = () => execFileSync(process.execPath, ['scripts/init-data.cjs'], { cwd: apiRoot, env: { ...process.env, DATA_DIRECTORY: dir }, stdio: 'pipe' });
  run();
  run();
  db = new Database(file, { readonly: true });
  const columns = table => db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
  for (const column of ['priority_image', 'area_lat', 'area_lng', 'adult_confirmed_at', 'terms_accepted_at', 'is_enrolled', 'deleted_at']) {
    assert.ok(columns('UmiMatchProfiles').includes(column), column);
  }
  assert.ok(columns('UmiMatchMessages').includes('read_at'));
  assert.ok(columns('UmiMatchBlocks').includes('blocked_user_id'));
  assert.ok(columns('UmiMatchReports').includes('messages_json'));
  assert.equal(db.prepare('SELECT city, priority_image FROM UmiMatchProfiles WHERE user_id = 7').get().city, 'Testville', 'existing rows are kept');
  // 13.041: nobody who never signed up stays in any UmiMatch table; people who signed up (and left) are untouched.
  assert.deepEqual(db.prepare('SELECT user_id FROM UmiMatchProfiles ORDER BY user_id').all().map(r => r.user_id), [7, 9]);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM UmiMatchSwipes WHERE user_id = 8 OR target_user_id = 8').get().c, 0);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM UmiMatchMessages WHERE sender_id = 8 OR receiver_id = 8').get().c, 0);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM UmiMatchSwipes').get().c, 1);
  for (const column of ['notify_opt_in', 'last_swipe_id', 'last_ip']) assert.ok(columns('UmiMatchProfiles').includes(column), column);
  for (const column of ['status', 'packed']) assert.ok(columns('UmiMatchReports').includes(column), column);
  assert.ok(columns('UmiMatchBans').includes('ip'));
  assert.ok(columns('UmiMatchModerationLog').includes('action'));
  // 13.042
  for (const column of ['prompts', 'voice_file', 'photo_backs', 'interest_tags', 'intention', 'intention_filter', 'search_mode', 'search_shape', 'region', 'hide_town', 'hide_marker', 'onscreen_keys']) {
    assert.ok(columns('UmiMatchProfiles').includes(column), column);
  }
  for (const column of ['note', 'prompt_index']) assert.ok(columns('UmiMatchSwipes').includes(column), column);
  assert.ok(columns('UmiMatchMessages').includes('scam_warning'));
  for (const table of ['UmiMatchPhotoFlips', 'UmiMatchReactions', 'UmiMatchPairs', 'UmiMatchGames']) assert.ok(columns(table).length > 0, table);
  const words = db.prepare('SELECT word FROM UmiMatchScamWords').all().map(r => r.word);
  assert.ok(words.includes('gift card') && words.includes('whatsapp'), 'starting scam words are put in once');
});

test('13.042 rules: prompts, interests, drawn area, intention, scam words, tic-tac-toe, play time, voice files, reactions', async () => {
  const r = await import('../dist/server/umimatch-rules.js');
  // prompts + interests
  assert.deepEqual(r.cleanPrompts([{ q: ' Q1 ', a: 'A1' }, { q: '', a: 'x' }, { q: 'Q2', a: 'A2' }, { q: 'Q3', a: 'A3' }, { q: 'Q4', a: 'A4' }]), [{ q: 'Q1', a: 'A1' }, { q: 'Q2', a: 'A2' }, { q: 'Q3', a: 'A3' }]);
  assert.deepEqual(r.cleanTags(['🎸 Guitar playing all day', '', '🌮', '4th']), ['🎸 Guitar playin', '🌮', '4th']);
  assert.equal(Array.from(r.cleanTags(['😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀'])[0]).length, 15, 'an emoji counts as one character');
  assert.deepEqual(r.cleanIntentionFilter(['friends', 'nope']), ['friends']);
  // drawn area: a square around (42, -71)
  const square = [[41.9, -71.1], [41.9, -70.9], [42.1, -70.9], [42.1, -71.1]];
  assert.ok(r.pointInShape({ lat: 42, lng: -71 }, square));
  assert.ok(!r.pointInShape({ lat: 42.3, lng: -71 }, square));
  assert.equal(r.cleanShape([[1, 2], [3, 4]]), null, 'needs at least 3 points');
  const me = { area_lat: 42, area_lng: -71, max_distance: 300, search_mode: 'shape', search_shape: JSON.stringify(square) };
  const near = { area_lat: 42.05, area_lng: -71.05, max_distance: 300 };
  const outside = { area_lat: 42.5, area_lng: -71, max_distance: 300 };
  assert.ok(r.withinSearchAreas(me, near));
  assert.ok(!r.withinSearchAreas(me, outside), 'outside my drawn area even though within distance');
  assert.ok(!r.withinSearchAreas({ ...near, max_distance: 1 }, outside), 'their distance still counts');
  assert.ok(r.intentionFits({ intention_filter: '["friends"]' }, { intention: 'friends' }));
  assert.ok(!r.intentionFits({ intention_filter: '["friends"]' }, { intention: 'dating' }));
  assert.ok(r.intentionFits({ intention_filter: '["friends"]' }, { intention: null }), 'no intention chosen = always shown');
  // scam words: whole words, case and punctuation ignored
  assert.deepEqual(r.scamMatches('Send me a GIFT-CARD pls, or Venmo!', ['gift card', 'venmo', 'cash']), ['gift card', 'venmo']);
  assert.deepEqual(r.scamMatches('I love cashews', ['cash']), []);
  // tic-tac-toe
  let game = r.newTicTacToe(7, 9);
  assert.equal(r.ticTacToeMove(game, 9, 7, 0), "It's not your turn.");
  for (const [user, cell] of [[7, 0], [9, 3], [7, 1], [9, 4]]) game = r.ticTacToeMove(game, user, user, cell);
  assert.equal(r.ticTacToeMove(game, 7, 7, 0), 'That square is taken.');
  game = r.ticTacToeMove(game, 7, 7, 2);
  assert.equal(r.ticTacToeResult(game.board), 'X');
  assert.equal(r.ticTacToeResult(['X', 'O', 'X', 'X', 'O', 'O', 'O', 'X', 'X']), 'draw');
  // play time: gaps count, long pauses at most PLAY_GAP_CAP_SECONDS
  const t0 = Date.parse('2026-12-13T10:00:00Z');
  assert.equal(r.playSecondsAfterMove(10, new Date(t0 - 5000).toISOString(), t0), 15);
  assert.equal(r.playSecondsAfterMove(10, new Date(t0 - 600000).toISOString(), t0), 10 + r.PLAY_GAP_CAP_SECONDS);
  assert.equal(r.CHAT_UNLOCK_SECONDS, 90);
  assert.equal(r.SUPAH_PER_DAY, 3);
  // ~~assert.equal(r.PERMABAN_ENABLED, false, 'PermaBan stays off until Quest 66');~~ (out of date: Salem switched it on in 13.044)
  assert.equal(r.PERMABAN_ENABLED, true, 'PermaBan switched on (13.044)');
  assert.ok(r.isLikeAction('game'));
  // voice files are recognised by their first bytes
  assert.equal(r.voiceFormat(Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0])).ext, '.webm');
  assert.equal(r.voiceFormat(Buffer.from('\0\0\0\x20ftypM4A \0\0\0\0', 'latin1')).ext, '.m4a');
  assert.equal(r.voiceFormat(Buffer.from('<html><body>hi</body>')), null);
  // reactions: the page's list and the server's list must match
  const client = readFileSync(path.join(apiRoot, '..', 'includes', 'uhub', 'src', 'features', 'umimatch', 'umimatch-reactions.ts'), 'utf8');
  const clientKeys = [...client.matchAll(/\{ key: '([a-z]+)'/g)].map(m => m[1]);
  assert.deepEqual(clientKeys, [...r.REACTION_KEYS]);
});

test('13.042 server source: voice only through the checked route, chat lock, scam flag, games end with the match', () => {
  const source = readFileSync(path.join(apiRoot, 'server', 'umimatch.ts'), 'utf8');
  assert.match(source, /path\.dirname\(uploadsDirectory\(\)\), 'umimatch-voice'/, 'voice clips are outside the public uploads folder');
  assert.match(source, /voice_file: voice, \.\.\.rest/, 'the voice file name is not sent to the page');
  const send = source.slice(source.indexOf("router.post('/api/umimatch/messages/:userId'"), source.indexOf("router.post('/api/umimatch/messages/:userId/read'"));
  assert.match(send, /chatLocked/);
  assert.match(send, /scam_warning: scam/);
  const extras = source.slice(source.indexOf('async function endPairExtras'), source.indexOf('async function endPairExtras') + 900);
  for (const table of ['UmiMatchReactions', 'UmiMatchMessages', 'UmiMatchGames', 'UmiMatchPairs']) assert.match(extras, new RegExp(table), table);
  const flip = source.slice(source.indexOf("router.post('/api/umimatch/flip'"), source.indexOf("router.post('/api/umimatch/flip'") + 400);
  assert.match(flip, /isMatch\(userId, ownerId\)/, 'only matches can flip');
  assert.match(source, /action === 'permaban' && !PERMABAN_ENABLED/);
  assert.match(source, /supahLeft\(userId\)\) < 1/);
});

test('13.043 schema: photo likes, art once per match, voice notes, uploaded reaction emojis (init-data runs twice)', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'umimatch-13043-'));
  let db;
  t.after(() => { db?.close(); try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* Windows */ } });
  const run = () => execFileSync(process.execPath, ['scripts/init-data.cjs'], { cwd: apiRoot, env: { ...process.env, DATA_DIRECTORY: dir }, stdio: 'pipe' });
  run();
  run();
  db = new Database(path.join(dir, 'database.sqlite'), { readonly: true });
  const columns = table => db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
  assert.ok(columns('UmiMatchSwipes').includes('photo_index'));
  assert.ok(columns('UmiMatchPairs').includes('art_done'));
  for (const column of ['sender_id', 'receiver_id', 'file', 'status', 'heard_at', 'report_id', 'created_at']) assert.ok(columns('UmiMatchVoiceNotes').includes(column), column);
  for (const column of ['label', 'file', 'hidden']) assert.ok(columns('UmiMatchCustomReactions').includes(column), column);
});

test('13.043 rules: random games (art once per match), the shared drawing page, fog, one voice note a day', async () => {
  const r = await import('../dist/server/umimatch-rules.js');
  // games are random; Make Art Together only while the pair hasn't done it
  assert.deepEqual(r.availableGames(false), ['tictactoe', 'art']);
  assert.deepEqual(r.availableGames(true), ['tictactoe']);
  assert.equal(r.pickGame(false, () => 0.99), 'art');
  assert.equal(r.pickGame(true, () => 0.99), 'tictactoe', 'never art twice');
  // the drawing page: 10 minutes, checked lines
  const t0 = Date.parse('2026-12-13T10:00:00Z');
  const page = r.newArt(7, 9, t0);
  assert.equal(Date.parse(page.endsAt) - t0, 600000);
  const line = { c: '#ef4444', w: 8, p: [[10, 10], [500.4, 350.6]] };
  const next = r.artStroke(page, 7, line, t0 + 1000);
  assert.deepEqual(next.strokes[0], { by: 7, c: '#ef4444', w: 8, p: [[10, 10], [500, 351]] });
  assert.equal(r.artStroke(page, 7, { ...line, c: 'url(javascript:1)' }, t0), 'Pick one of the colours.');
  assert.equal(r.artStroke(page, 7, { ...line, w: 999 }, t0), 'Pick one of the brush sizes.');
  assert.equal(r.artStroke(page, 7, { ...line, p: [[-5, 3]] }, t0), 'That line went off the page.');
  assert.equal(r.artStroke(page, 7, { ...line, p: Array.from({ length: 301 }, () => [1, 1]) }, t0), 'That line was too long. Lift and draw again.');
  assert.equal(r.artStroke(page, 7, line, t0 + 600001), "Time's up: this drawing is finished.");
  // fog: clear only when everyone in the town who can show up for you has been swiped; a newcomer brings it back
  assert.equal(r.townCleared([1, 2], new Set([1, 2, 3])), true);
  assert.equal(r.townCleared([1, 2, 4], new Set([1, 2, 3])), false, 'a new person there = misty again');
  assert.equal(r.townCleared([], new Set([1])), false, 'nobody to swipe through = still misty');
  assert.equal(r.VOICE_NOTES_PER_DAY, 1);
  assert.equal(r.VOICE_NOTE_KEEP_DAYS, 7);
  assert.ok(r.REPORT_REASONS.includes('voice'));
});

test('13.043 server source: voice notes are a like, heard only by a match, gone after 7 days; reactions upload is admin-only', () => {
  const source = readFileSync(path.join(apiRoot, 'server', 'umimatch.ts'), 'utf8');
  const send = source.slice(source.indexOf("router.post('/api/umimatch/voice-note'"), source.indexOf('const VOICE_NOTE_ALIVE'));
  assert.match(send, /voiceNotesLeft\(userId\)\) < 1/, 'one a day');
  assert.match(send, /swipe\(req, res, 'like'/, 'sending one is the like');
  const play = source.slice(source.indexOf("router.get('/api/umimatch/voice-note/:id/audio'"), source.indexOf("router.post('/api/umimatch/voice-note/:id'"));
  assert.match(play, /isMatch\(userId, note\.sender_id\)/, 'only after they like back');
  assert.match(play, /private, no-store/);
  assert.match(source, /eb\('v\.status', '!=', 'reported'\), eb\('v\.created_at', '<', VOICE_NOTE_ALIVE\)/, 'deleted after 7 days');
  const upload = source.slice(source.indexOf("router.post('/api/umimatch/reaction-emojis'"), source.indexOf("router.post('/api/umimatch/reaction-emojis/:id'"));
  assert.match(upload, /userId !== TOP_ADMIN_ID\) return fail\(res, 403/);
  assert.match(source, /withGameLock\(latest\.id/, 'two people drawing at once do not overwrite each other');
  const extras = source.slice(source.indexOf('async function endPairExtras'), source.indexOf('async function endPairExtras') + 1400);
  assert.match(extras, /UmiMatchVoiceNotes/, 'voice notes end with the match');
});

test('13.041: no read receipts, reports only for user 1, undo only the previous person, notifications need a Yes', () => {
  const source = readFileSync(path.join(apiRoot, 'server', 'umimatch.ts'), 'utf8');
  const send = source.slice(source.indexOf("router.post('/api/umimatch/messages/:userId'"), source.indexOf("router.post('/api/umimatch/messages/:userId/read'"));
  assert.doesNotMatch(send.replace(/outgoing\(message\)/g, ''), /\{ message \}|json\(\{ message \}\)/, 'messages leave the server only through outgoing() (no read_at)');
  assert.match(source, /messages: latest\.reverse\(\)\.map\(m => \(\{ \.\.\.outgoing\(m\)/, '13.042: still through outgoing(), plus reactions');
  assert.match(source, /const TOP_ADMIN_ID = 1;/);
  for (const route of ["router.get('/api/umimatch/reports'", "router.post('/api/umimatch/reports/:id/action'"]) {
    const body = source.slice(source.indexOf(route), source.indexOf(route) + 400);
    assert.match(body, /req\.user!\.userId !== TOP_ADMIN_ID|adminId !== TOP_ADMIN_ID/, route);
  }
  assert.doesNotMatch(source, /is_high_high_high_admin/, 'reports are no longer for every top admin');
  assert.match(source, /me\.last_swipe_id/);
  assert.match(source, /notify_opt_in\) !== 1\) return/);
  const own = source.slice(source.indexOf('const ownProfile'), source.indexOf('const outgoing'));
  assert.match(own, /last_ip/, 'the address is removed before the profile is sent');
});

test('client address: the right-most public address wins, a made-up first entry is ignored', async () => {
  const { clientAddress } = await import('../dist/server/client-address.js');
  const req = (xff, remote = '172.18.0.5') => ({ headers: xff ? { 'x-forwarded-for': xff } : {}, socket: { remoteAddress: remote } });
  assert.equal(clientAddress(req('1.2.3.4, 203.0.113.9, 172.18.0.2')), '203.0.113.9');
  assert.equal(clientAddress(req('203.0.113.9')), '203.0.113.9');
  assert.equal(clientAddress(req(undefined, '::ffff:198.51.100.7')), '198.51.100.7');
  assert.equal(clientAddress(req(undefined, '127.0.0.1')), null, 'never a proxy/private address: banning it would ban everyone behind it');
  assert.equal(clientAddress(req('10.0.0.4, 172.18.0.2')), null);
});

test('server rules in the source: messages need a match, the map never sends single members\' coordinates', () => {
  const source = readFileSync(path.join(apiRoot, 'server', 'umimatch.ts'), 'utf8');
  const send = source.slice(source.indexOf("router.post('/api/umimatch/messages/:userId'"), source.indexOf("router.post('/api/umimatch/messages/:userId/read'"));
  assert.match(send, /isMatch\(senderId, receiverId\)/);
  const read = source.slice(source.indexOf("router.get('/api/umimatch/messages/:userId'"), source.indexOf("router.post('/api/umimatch/messages/:userId'"));
  assert.match(read, /isMatch\(userId, otherUserId\)/);
  const markers = source.slice(source.indexOf("router.get('/api/umimatch/all-markers'"), source.indexOf('// ---------- discover'));
  assert.match(markers, /count/);
  assert.doesNotMatch(source.slice(source.indexOf('function publicCard'), source.indexOf('const ownProfile')), /area_lat|area_lng|interested_in/);
});

// 13.050 (Salem): Undiscoverable, default off; a break from UmiMatch that keeps matches and chats.
test('13.050: Undiscoverable leaves Discover, the map and new swipes, never matches or messages', () => {
  const source = readFileSync(path.join(apiRoot, 'server', 'umimatch.ts'), 'utf8');
  const pool = source.slice(source.indexOf('async function discoverPool'), source.indexOf('async function waitingVoiceFrom'));
  assert.match(pool, /where\('p\.undiscoverable', '=', 0\)/);
  const markers = source.slice(source.indexOf("router.get('/api/umimatch/all-markers'"), source.indexOf('// ---------- discover'));
  assert.match(markers, /where\('undiscoverable', '=', 0\)/);
  const discover = source.slice(source.indexOf("router.get('/api/umimatch/discover'"), source.indexOf('type SwipeAction'));
  assert.match(discover, /isUndiscoverable\(me\)/);
  const swipe = source.slice(source.indexOf('async function swipe('), source.indexOf("router.post('/api/umimatch/skip'"));
  assert.match(swipe, /action !== 'skip' && !\(await isMatch\(userId, targetUserId\)\)/);
  assert.match(swipe, /isUndiscoverable\(them\)/);
  // messages, games and matches never look at it
  for (const route of ["router.post('/api/umimatch/messages/:userId'", "router.post('/api/umimatch/games/:userId/move'", "router.get('/api/umimatch/matches'"]) {
    const start = source.indexOf(route);
    assert.ok(start > 0, route);
    assert.doesNotMatch(source.slice(start, source.indexOf('router.', start + 20)), /undiscoverable|isUndiscoverable/i, route);
  }
  const init = readFileSync(path.join(apiRoot, 'scripts', 'init-data.cjs'), 'utf8');
  assert.match(init, /\['undiscoverable', 'INTEGER NOT NULL DEFAULT 0'\]/);
});

// 13.044: friends, chat-room lock-down, talking bans, site health
test('13.044: friends, chat rooms and reports are locked to their own people', async () => {
  const fs = await import('node:fs');
  const friends = fs.readFileSync(new URL('../server/friends.ts', import.meta.url), 'utf8');
  assert.match(friends, /You can only read messages with your friends/);
  assert.match(friends, /Only the top admin can see reports/);
  assert.match(friends, /eitherBlocked\(me, other\)/);
  const chat = await import('../dist/server/chat-rooms.js');
  assert.equal(chat.chatRoomAccess('SisterUnion001NewEngland-chatroom-1', false), 'ok');
  assert.equal(chat.chatRoomAccess('SisterUnion030HousingAndHealthcare-chatroom-7', true), 'ok');
  assert.equal(chat.chatRoomAccess('SisterUnion004TheGreatLakesAndAppalachia-chatroom-2', false), 'login');
  for (const bad of ['umimatch:1', 'friends:1', 'SisterUnion999Nope-chatroom-1', 'SisterUnion001NewEngland-chatroom-8', 42, null]) assert.equal(chat.chatRoomAccess(bad, true), 'unknown');
  const code = chat.anonymousCode(57, 'SisterUnion001NewEngland-chatroom-1', '2026-12-13');
  assert.match(code, /^[A-Za-z0-9]{6}$/);
  assert.ok(!code.includes('57') || code !== '57');
  assert.equal(code, chat.anonymousCode(57, 'SisterUnion001NewEngland-chatroom-1', '2026-12-13'), 'same person, room and day = same name');
  assert.notEqual(code, chat.anonymousCode(57, 'SisterUnion001NewEngland-chatroom-1', '2026-12-14'), 'a new day = a new name');
});

test('13.044: site health keeps raw logs 7 days, errors 90 days, graphs for good', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'logs44-'));
  process.env.UMINION_LOGS_DB = path.join(dir, 'logs.sqlite');
  const m = await import('../dist/server/monitor-db.js');
  assert.equal(m.RAW_KEEP_DAYS, 7);
  assert.equal(m.ERROR_KEEP_DAYS, 90);
  const now = Date.now();
  const old = now - 8 * 86400000;
  m.logsDb.prepare('INSERT INTO requests (ts, method, route, status, ms, who) VALUES (?, ?, ?, ?, ?, ?)').run(old, 'GET', '/x', 200, 1, 'guest');
  m.logsDb.prepare('INSERT INTO errors (ts, source, message, fingerprint) VALUES (?, ?, ?, ?)').run(old, 'api', 'eight days old', 'a');
  m.logsDb.prepare('INSERT INTO errors (ts, source, message, fingerprint) VALUES (?, ?, ?, ?)').run(now - 91 * 86400000, 'api', 'ninety-one days old', 'b');
  m.stat('req_all', 'all', 12);
  m.flushLogs();
  const deleted = m.cleanupLogs(now);
  assert.equal(deleted.requests, 1, 'a raw request older than 7 days goes');
  assert.equal(deleted.errors, 1, 'only the error older than 90 days goes');
  assert.equal(m.logsDb.prepare('SELECT COUNT(*) AS n FROM errors').get().n, 1);
  assert.equal(m.logsDb.prepare("SELECT n FROM monthly WHERE metric = 'req_all'").get().n, 1, 'graph numbers stay');
  m.logsDb.close();
});
