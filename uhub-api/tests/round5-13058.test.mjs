// README 13.058 (Salem A–Q, CC, D/R): checks that the rules stay as Salem set them. The live behaviour (umiMail, edits, deletes, Play All,
// channel 2) is checked against the preview by the big test; these read the source so they run in a second without a database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const api = file => readFileSync(path.join(root, 'uhub-api', 'server', file), 'utf8');
const web = file => readFileSync(path.join(root, 'includes', 'uhub', 'src', file), 'utf8');

test('umiMail: username@umiMail.com, kept 3 days, saved = 3 years, a block stops it both ways (Salem N)', () => {
  const src = api('umimail.ts');
  assert.match(src, /UMIMAIL_DOMAIN = 'umiMail\.com'/);
  assert.match(src, /KEEP_DAYS = 3;/);
  assert.match(src, /SAVED_KEEP_DAYS = 3 \* 365;/);
  assert.match(src, /blockedEitherWay\(userId, to\.id\)/);
  assert.match(src, /insertInto\('blocked_users'\)/, 'Block in umiMail = the same block list as Friends');
  assert.match(api('index.ts'), /app\.use\(umiMailRouter\)/);
  assert.match(api('index.ts'), /startUmiMailCleanup\(\)/);
  assert.match(readFileSync(path.join(root, 'uhub-api', 'scripts', 'init-data.cjs'), 'utf8'), /CREATE TABLE IF NOT EXISTS UmiMail/);
});

test('followers get an umiMail for new episodes, broadcasts, World Feed + MemeBox posts, store items and broadcast renames', () => {
  // 22.010 (Quest 114): this used to match the old commented-out upload route (now deleted). The live route tells followers
  // through notifyNewInShow (umimail.ts), which calls notifyFollowers unless the episode was posted anonymously.
  assert.match(api('unionradio.ts'), /else if \(isShowKind\(kind\)\) void notifyNewInShow\(/);
  assert.match(api('umimail.ts'), /if \(!anonymous\) sent \+= await notifyFollowers\(hostId, what, title, link\)/);
  assert.match(api('unionradio.ts'), /void notifyBroadcastRenamed\(/);
  assert.match(api('broadcasts.ts'), /notifyFollowers\(Number\(userId\), medium === 'tv' \? 'unionTV#15 show' : 'UnionRadio broadcast'/);
  assert.match(api('social-posts.ts'), /notifyFollowers\(userId, 'World Feed post'/);
  assert.match(api('memes.ts'), /notifyFollowers\(userId, 'MemeBox post'/);
  assert.match(api('products.ts'), /'store item'/);
});

test('Edit Br. & Ep. Imagery rules: 3 title changes, nothing while live, aired = description + picture only (Salem N)', () => {
  const src = api('unionradio.ts');
  assert.match(src, /MAX_TITLE_EDITS = 3;/);
  assert.equal((src.match(/if \(await liveNow\(/g) || []).length, 3, 'broadcast edit, broadcast delete and episode edit all refuse while live');
  assert.match(src, /if \(aired\) return res\.status\(400\)\.json\(\{ error: 'After it aired, only the description and the picture can change\.' \}\)/);
  assert.match(src, /if \(aired\) changes\.description_edited_at = nowIso\(\)/);
  assert.match(api('soft-delete.ts'), /broadcast: \{ main: 'UserBroadcasts'/, 'a deleted broadcast can be brought back like everything else');
});

test('site settings: phone upTop switch, phone banners (https links only, max 20), store titles 1-30 (Salem E, H)', () => {
  const src = api('site-settings.ts');
  assert.match(src, /advertiseUpTopMobile: true/);
  assert.match(src, /value\.length > 20/);
  assert.match(src, /\^https:/);
  assert.match(src, /number < 1 \|\| number > 30/);
  assert.match(web('lib/site-settings.ts'), /export function storeTitle/);
});

test('channel 2 fix: one retry before skipping, "up next" warmed with fetch (no second <audio>), errors from the old file ignored (Salem D/R)', () => {
  const src = web('lib/radio-engine.ts');
  assert.match(src, /retriedOnce/);
  assert.match(src, /if \(!episode \|\| episode\.media_url !== src\) return;/);
  assert.match(src, /void fetch\(url, \{ credentials: 'include' \}\)/);
  assert.doesNotMatch(src, /^\s*preload = document\.createElement\('audio'\)/m, 'the second <audio> element is commented out');
});

test('UnionRadio layout: controls left of a turning title, LIVE NOW bar only on the far-right #15, filter commented out (Salem D, F, J)', () => {
  const hub = web('features/profile/MainUhubFeatureV001ForMyProfileModal.tsx');
  assert.match(hub, /<RadioControlGroup \/>\s*<h3[^>]*><RadioHeaderTicker/);
  assert.match(hub, /centerRightView\.number === 15 && <RadioLiveBar/);
  assert.match(hub, /onPlay=\{showRadioStore\}/);
  assert.match(hub, /OUT OF DATE, COMMENTED OUT \(README 13\.058, Salem J\)/);
  assert.match(web('features/unionradio/radio-takeover.tsx'), /\['schedule', 'Schedule', 'calendar'\], \['archive', 'Archive', 'radio'\], \['favorites', 'Favorites', 'stars3'\]/);
});
