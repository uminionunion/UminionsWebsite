// UnionRadio#15 (README 13.053). Build first: `npx.cmd tsc --project tsconfig.server.json` in uhub-api, then
// node --experimental-vm-modules --test tests/unionradio.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assignChannels, nextTalkSlot, lengthProblem, parseTags, yearRange, isArchiveMode, nextChangeAt, tieBreak,
  TALK_MAX_SECONDS, EPISODE_MAX_SECONDS, AIR_NOW_LEAD_MS, TALK_GAP_MS,
} from '../dist/server/unionradio-rules.js';

const apiRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOW = Date.parse('2026-12-14T20:00:00Z');
const at = (minutesFromNow) => new Date(NOW + minutesFromNow * 60_000).toISOString();
const ep = (id, startMin, minutes, favoriteCount = 0, extra = {}) =>
  ({ id, kind: 'episode', broadcast_id: id * 10, scheduled_at: at(startMin), duration_seconds: minutes * 60, favoriteCount, ...extra });
const talk = (id, startMin, minutes) => ({ id, kind: 'talk', broadcast_id: 0, scheduled_at: at(startMin), duration_seconds: minutes * 60 });

test('channels: most-favorited broadcast is channel 1, then descending; talk channel is 2', () => {
  const channels = assignChannels([ep(1, -5, 30, 2), ep(2, -1, 30, 9), ep(3, -2, 30, 5), talk(4, -1, 3)], NOW, false);
  assert.deepEqual(channels.map(c => [c.number, c.kind, c.item?.id]), [[1, 'episode', 2], [2, 'talk', 4], [3, 'episode', 3], [4, 'episode', 1]]);
});

test('channels: with no broadcast on, the talk channel is channel 1; with no talk, channel 2 stays free', () => {
  assert.deepEqual(assignChannels([talk(4, -1, 3)], NOW, false).map(c => [c.number, c.kind]), [[1, 'talk']]);
  assert.deepEqual(assignChannels([ep(1, -5, 30), ep(2, -5, 30)], NOW, false).map(c => c.number), [1, 3]);
  assert.deepEqual(assignChannels([], NOW, false), []);
});

test('channels: talks waiting keep the talk channel open even while it is silent between talks', () => {
  const silent = assignChannels([ep(1, -5, 30)], NOW, true);
  assert.deepEqual(silent.map(c => [c.number, c.kind, c.item?.id ?? null]), [[1, 'episode', 1], [2, 'talk', null]]);
  assert.deepEqual(assignChannels([], NOW, true).map(c => [c.number, c.kind]), [[1, 'talk']]);
});

test('channels: ties and zero-favorite broadcasts get a fixed random order (same for every listener)', () => {
  const items = [ep(11, -5, 30), ep(12, -5, 30), ep(13, -5, 30), ep(14, -5, 30)];
  const a = assignChannels(items, NOW, false).map(c => c.item.id);
  const b = assignChannels([...items].reverse(), NOW, false).map(c => c.item.id);
  assert.deepEqual(a, b, 'order does not depend on how the rows arrive');
  assert.notDeepEqual(a, [11, 12, 13, 14], 'not simply by id');
  assert.equal(tieBreak(5), tieBreak(5));
});

test('channels disappear when the episode ends; not-yet-started episodes have none', () => {
  const ended = ep(1, -31, 30);
  const later = ep(2, 10, 30);
  assert.deepEqual(assignChannels([ended, later], NOW, false), []);
  assert.equal(assignChannels([ep(3, -29.99, 30)], NOW, false).length, 1, 'the last second still airs');
  assert.equal(assignChannels([ep(3, -30, 30)], NOW, false).length, 0, 'ends exactly now = gone');
  assert.equal(nextChangeAt([ended, later], NOW), at(10));
});

test('talk queue is first in, first out, with a 3 second gap, never sooner than "now + 5 s"', () => {
  assert.equal(nextTalkSlot([], NOW), new Date(NOW + AIR_NOW_LEAD_MS).toISOString());
  const queued = [talk(1, -1, 3), talk(2, 2.05, 4)];
  assert.equal(nextTalkSlot(queued, NOW), new Date(Date.parse(at(2.05)) + 4 * 60_000 + TALK_GAP_MS).toISOString());
  assert.equal(nextTalkSlot([talk(1, -10, 3)], NOW), new Date(NOW + AIR_NOW_LEAD_MS).toISOString(), 'an old talk does not push it back');
});

test('length caps: talks 10 minutes, episodes 60 minutes', () => {
  assert.equal(TALK_MAX_SECONDS, 600);
  assert.equal(EPISODE_MAX_SECONDS, 3600);
  assert.equal(lengthProblem('talk', 600), null);
  assert.match(lengthProblem('talk', 602), /10 minutes/);
  assert.equal(lengthProblem('episode', 3600.5), null);
  assert.match(lengthProblem('episode', 3700), /60 minutes/);
  assert.match(lengthProblem('episode', null), /no sound/);
});

test('tags: up to 10, trimmed, lower-case, no repeats; archive tabs and year ranges', () => {
  assert.deepEqual(parseTags(' News, #Music ,news,, union  hall '), ['news', 'music', 'union hall']);
  assert.equal(parseTags(Array.from({ length: 15 }, (_, i) => `t${i}`).join(',')).length, 10);
  for (const mode of ['all', 'popular', 'random', 'recent', 'this-year', 'last-year']) assert.ok(isArchiveMode(mode));
  assert.ok(!isArchiveMode('drop table'));
  assert.deepEqual(yearRange('last-year', new Date(NOW)), { from: '2025-01-01T00:00:00.000Z', to: '2026-01-01T00:00:00.000Z' });
});

test('server: uploads are checked, cleaned and capped; plays need a login; schema has the new pieces', () => {
  const radio = readFileSync(path.join(apiRoot, 'server', 'unionradio.ts'), 'utf8');
  // 22.010 (Quest 114): the requireAuth line was the old commented-out route (deleted). Since 13.059 the live route lets a logged-out
  // visitor post only when the Admin Hub switch allows it (checked inside the route).
  assert.match(radio, /router\.post\('\/api\/unionradio\/upload', authenticateOptional, parseRadioUpload/);
  assert.match(radio, /'-map_metadata', '-1'/, 'names, places and device details are removed from uploads');
  assert.match(radio, /lengthProblem\(kind, seconds\)/);
  assert.match(radio, /MAX_WAITING_TALKS_PER_MEMBER/);
  const broadcasts = readFileSync(path.join(apiRoot, 'server', 'broadcasts.ts'), 'utf8');
  // 13.054: the old player's /played route is commented out (plays are marked by the server when an episode finishes airing).
  assert.doesNotMatch(broadcasts, /^router\.post\('\/api\/episodes\/:id\/played'/m);
  assert.match(broadcasts, /Episodes can be up to 60 minutes long/);
  const index = readFileSync(path.join(apiRoot, 'server', 'index.ts'), 'utf8');
  // 13.054: the skip list moved to streamed-uploads.ts (checked for every streamed route in streamed-uploads.test.mjs).
  assert.match(index, /if \(isStreamedUploadPath\(req\.method, req\.path\)\) return next\(\)/, 'the general upload handler must skip streamed uploads (it swallowed them: uploads hung)');
  assert.match(index, /app\.use\(unionRadioRouter\)/);
  const init = readFileSync(path.join(apiRoot, 'scripts', 'init-data.cjs'), 'utf8');
  for (const piece of ['UserBroadcastFavorites', 'UserBroadcasterFollows', 'UnionRadioReminders', "['duration_seconds', 'REAL']", "['cover_image_url', 'TEXT']"]) {
    assert.ok(init.includes(piece), piece);
  }
});
