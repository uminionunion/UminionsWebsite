// 13.056 (Salem's round 4): cleaning what members type into UnionRadio (FF), the cover-picture upload route, site settings
// (F/GG/BB/QQ/JJ), deletions kept in DeletedContent (MM) and no read receipts (NN). Build first:
// `npx.cmd tsc --project tsconfig.server.json` in uhub-api, then node --experimental-vm-modules --test tests/round4-13056.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cleanRadioText, cleanWebsite, parseTags, lengthProblem } from '../dist/server/unionradio-rules.js';
import { isStreamedUploadPath } from '../dist/server/streamed-uploads.js';

const src = (file) => readFileSync(new URL(`../server/${file}`, import.meta.url), 'utf8');

test('typed text: control characters, direction-flipping characters and HTML tags are removed, then cut', () => {
  assert.equal(cleanRadioText('  Hello\u0007 <b>world</b>  ', 100), 'Hello world');
  assert.equal(cleanRadioText('abc‮evil', 100), 'abcevil');
  assert.equal(cleanRadioText('<script>alert(1)</script>Hi', 100), 'alert(1)Hi');
  assert.equal(cleanRadioText('I <3 radio', 100), 'I <3 radio'); // not a tag: kept
  assert.equal(cleanRadioText('x'.repeat(50), 10), 'x'.repeat(10));
});

test('website links: only real http(s) links; www. gets https://', () => {
  assert.equal(cleanWebsite(''), '');
  assert.equal(cleanWebsite('www.uminion.com'), 'https://www.uminion.com/');
  assert.equal(cleanWebsite('https://uminion.com/a?b=1'), 'https://uminion.com/a?b=1');
  assert.equal(cleanWebsite('javascript:alert(1)'), null);
  assert.equal(cleanWebsite('https://user:pass@uminion.com'), null);
  assert.equal(cleanWebsite('http://localhost'), null);
  assert.equal(cleanWebsite('https://uminion .com'), null);
});

test('tags are cleaned too', () => {
  assert.deepEqual(parseTags('#News, <b>music</b>, "quotes"'), ['news', 'music', 'quotes']);
});

test('the cover-picture upload reads its own stream and redraws the picture with sharp', () => {
  assert.equal(isStreamedUploadPath('POST', '/api/unionradio/cover'), true);
  const radio = src('unionradio.ts');
  assert.match(radio, /router\.post\('\/api\/unionradio\/cover', requireAuth, parseCoverUpload/);
  assert.match(radio, /sharp\(file\.tempFilePath, \{ limitInputPixels: 50_000_000/);
  assert.match(radio, /\.webp\(\{ quality: 82 \}\)/);
  // The older episode route only takes files uploaded here (no outside links) and cleans every field.
  const broadcasts = src('broadcasts.ts');
  assert.match(broadcasts, /OWN_MEDIA\.test\(item\.url\)/);
  assert.match(broadcasts, /cleanRadioText\(getString\(req\.body\?\.content \|\| ''\), 1000\)/);
});

test('site settings: user id 1 only; checked values; members do not see account numbers by default', () => {
  const settings = src('site-settings.ts');
  assert.match(settings, /const SETTINGS_ADMIN_ID = 1;/);
  assert.match(settings, /if \(userId !== SETTINGS_ADMIN_ID\) return res\.status\(403\)/);
  assert.match(settings, /showAccountNumbers: false/);
  assert.match(settings, /n >= 1 && n <= 30/);
});

test('deleting by votes or by an admin keeps a copy (DeletedContent, is_deleted 1); flipping it to 0 restores', () => {
  const soft = src('soft-delete.ts');
  assert.match(soft, /insertInto\('DeletedContent'\)/);
  assert.match(soft, /where\('is_deleted', '=', 0\)\.where\('restored_at', 'is', null\)/);
  assert.match(src('chat.ts'), /softDelete\('chat', messageId/);
  assert.match(src('social-posts.ts'), /removeWorldFeedPost\(postId, \{ reason:/);
  assert.match(src('broadcasts.ts'), /deleteEpisodeById\(episodeId, \{ reason:/);
  assert.match(src('friends.ts'), /softDelete\('chat', removedId, soft\)/);
});

test('no read receipts: the sender never gets read_at for their own messages', () => {
  assert.match(src('friends.ts'), /row\.sender_id === me \? \{ \.\.\.row, read_at: null \} : row/);
});

test('soft delete never asks the main connection while its transaction holds SQLite (the 30th dislike hung, 13.056 big test)', () => {
  const s = src('soft-delete.ts');
  assert.match(s, /tableExists\(table, trx\)/);
  assert.doesNotMatch(s, /tableExists\(table\)\)/);
});

test('the old episode route refuses outside sound links instead of saving an episode without sound', () => {
  assert.match(src('broadcasts.ts'), /media\.length < Math\.min\(sentMedia\.length, 10\)/);
});

test('every episode and talk is at least 7 seconds (Salem D, 13.056)', () => {
  assert.equal(lengthProblem('episode', 6.9), 'Min Upload Time: 7-Seconds Please');
  assert.equal(lengthProblem('talk', 3), 'Min Upload Time: 7-Seconds Please');
  assert.equal(lengthProblem('talk', 7), null);
  assert.equal(lengthProblem('episode', 240), null);
  assert.match(src('broadcasts.ts'), /durationSeconds < MIN_UPLOAD_SECONDS/);
});

test('once an admin brings something back it is never auto-deleted again (Salem C, 13.056)', () => {
  assert.match(src('soft-delete.ts'), /export async function keptByAdmin/);
  assert.match(src('chat.ts'), /level === 'deleted' && !\(await keptByAdmin\('chat', messageId\)\)/);
  assert.match(src('social-posts.ts'), /level === 'deleted' && !\(await keptByAdmin\('worldfeed', postId\)\)/);
  assert.match(src('broadcasts.ts'), /level === 'deleted' && !\(await keptByAdmin\('episode', episodeId\)\)/);
});

test('"I\'m here" and browser-health notes are counted in totals only, never one raw log row each (Salem F, 13.056)', () => {
  assert.match(src('monitor.ts'), /QUIET_ROUTES = new Set\(\['\/api\/unionradio\/presence', '\/api\/monitor\/beacon'(, '\/api\/umimail\/unread')?(, '\/api\/features-open')?(, '\/api\/waterfall\/seen')?\]\)/); // 13.058: + umiMail unread; 22.042: + features-open; 32.001: + UnionWaterfall#11 seen beacon
  assert.match(src('monitor.ts'), /if \(!QUIET_ROUTES\.has\(route\)\) logRequest/);
});
