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
  old.exec(`CREATE TABLE UmiMatchProfiles (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER UNIQUE NOT NULL, bio TEXT DEFAULT '', city TEXT DEFAULT '',
      gender TEXT DEFAULT '', interested_in TEXT DEFAULT '', max_distance INTEGER DEFAULT 100, allow_anyone INTEGER NOT NULL DEFAULT 0,
      image1 TEXT, image2 TEXT, image3 TEXT, image4 TEXT, image5 TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE UmiMatchMessages (id INTEGER PRIMARY KEY AUTOINCREMENT, sender_id INTEGER NOT NULL, receiver_id INTEGER NOT NULL, content TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    INSERT INTO UmiMatchProfiles (user_id, city) VALUES (7, 'Testville');`);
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
