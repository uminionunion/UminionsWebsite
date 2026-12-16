// README 13.059 (Salem round 6). Rules that run without a database; the live behaviour (uploads, camera, lockout, sign-up limits,
// account delete, CSP header) is checked against the preview by the big test. Build first: `npx.cmd tsc --project tsconfig.server.json`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assignChannels, lengthProblem, KIND_NAMES, TITLE_MAX, DESCRIPTION_MAX, MAX_GOLIVES_PER_WEEK, MAX_TV_SHOWS } from '../dist/server/unionradio-rules.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const api = file => readFileSync(path.join(root, 'uhub-api', 'server', file), 'utf8');
const NOW = Date.parse('2026-12-15T20:00:00Z');
const at = m => new Date(NOW + m * 60_000).toISOString();
const item = (id, kind, startMin, minutes, favoriteCount = 0) => ({ id, kind, broadcast_id: id * 10, scheduled_at: at(startMin), duration_seconds: minutes * 60, favoriteCount });

test('Go-Live! is channel 1 when it is the only thing on, otherwise channel 3 (Salem B.2.1)', () => {
  assert.deepEqual(assignChannels([item(1, 'golive', -1, 5)], NOW, false).map(c => [c.number, c.kind]), [[1, 'golive']]);
  const withShow = assignChannels([item(1, 'golive', -1, 5), item(2, 'episode', -2, 30, 4), item(3, 'tv', -2, 30, 1)], NOW, false);
  assert.deepEqual(withShow.map(c => [c.number, c.kind, c.item?.id]), [[1, 'episode', 2], [3, 'golive', 1], [4, 'tv', 3]]);
  const withTalk = assignChannels([item(1, 'golive', -1, 5), item(2, 'talk', -1, 3)], NOW, false);
  assert.deepEqual(withTalk.map(c => [c.number, c.kind]), [[1, 'talk'], [3, 'golive']]);
  assert.deepEqual(assignChannels([], NOW, false, true).map(c => [c.number, c.kind, c.item]), [[1, 'golive', null]], 'a waiting Go-Live! queue keeps its channel');
});

test('names, lengths and limits are as Salem set them (B.2.8, EE)', () => {
  assert.deepEqual(KIND_NAMES, { talk: 'Share-A-Thought', episode: 'unionRadio#15', golive: 'Go-Live!', tv: 'unionTV#15' });
  assert.equal(TITLE_MAX, 60); assert.equal(DESCRIPTION_MAX, 5000); assert.equal(MAX_GOLIVES_PER_WEEK, 100); assert.equal(MAX_TV_SHOWS, 3);
  assert.equal(lengthProblem('golive', 601), null);
  assert.match(lengthProblem('golive', 700), /Go-Live! can be up to 10 minutes/);
  assert.match(lengthProblem('tv', 3700), /unionTV#15 episode can be up to 60 minutes/);
  assert.match(lengthProblem('golive', 0), /video/);
});

test('login lockout 5 wrong / 3 hours, sign-ups 10 per 30 days and 20 ever per address (Salem FF)', () => {
  const src = api('auth.ts');
  assert.match(src, /LOCK_AFTER_FAILURES = 5;/);
  assert.match(src, /LOCK_MS = 3 \* 60 \* 60 \* 1000;/);
  assert.match(src, /SIGNUPS_PER_30_DAYS = 10;/);
  assert.match(src, /SIGNUPS_EVER = 20;/);
  assert.match(src, /prefixedUsername|'u' \+/, 'the "u" prefix stays');
});

test('body limit 1 MB, security headers, report-only CSP, Socket.IO origin check (Quest 121 / 35)', () => {
  const src = api('index.ts');
  assert.match(src, /express\.json\(\{ limit: '1mb' \}\)|limit: '1mb'/);
  assert.match(src, /X-Content-Type-Options/);
  assert.match(src, /'Content-Security-Policy',/); // 21.002 (V3.06): enforced on the API's own answers (was report-only)
  assert.match(src, /allowRequest/);
  assert.match(src, /UMINION_ENVIRONMENT/);
  assert.match(api('social-posts.ts'), /secure: process\.env\.NODE_ENV === 'production'/);
});

test('account delete keeps the username taken and asks for the password (Salem DD)', () => {
  const src = api('my-stuff.ts');
  assert.match(src, /bcrypt\.compare/);
  assert.match(src, /account_deleted_at/);
  assert.match(src, /DeletedUserAccounts/);
  assert.match(api('auth.ts'), /lower\(username\)/, 'sign-up checks taken names without caring about case');
});

test('13.060: World Feed visitors switch (Salem A) and the +18 badge only on the front page (Salem I)', () => {
  assert.match(api('site-settings.ts'), /worldFeedVisitorsCanRead: true,/);
  assert.match(api('social-posts.ts'), /!\(await siteSettings\(\)\)\.worldFeedVisitorsCanRead\) return res\.json\(\{ items: \[\], hasMore: false, loginRequired: true \}\)/);
  const engine = readFileSync(path.join(root, 'includes', 'uhub', 'src', 'lib', 'radio-engine.ts'), 'utf8');
  assert.match(engine, /const on = isAdultNow\(\) && !state\.hubOpen;/);
  assert.match(engine, /zIndex: '99000'/);
});
