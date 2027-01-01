// README-UnionWaterfall11.md W.009 (v5.01.09 SOOOSMALLPATCH): the roles, the Min and the window's new look.
//   1. The pure rules: roles (3 a member), notes (7 bullets, 2,400 characters, scrubbed), the Min (base × highest multiplier, then the extra
//      percentages), the "Looking for Work?" 30 days + sharing streak, the Resumé first-bytes check, the ranks and their prices.
//   2. The browser side: header like umiRO's (label, logo, one big line, the "*", the big button), the switch left of a plain X, share on
//      the left, "Your unionSpot in "Looking for Work"" on the right, the tile's Resumé / mail / robot buttons, every box readable.
//   The end-to-end checks (Resumés, umiMail, AI agents' 100 unionTokens, user id 1's log, the Min editor) are in waterfall-v501.test.mjs.
// Build first (`npm run build` here), then: node --experimental-vm-modules --test tests/waterfall-v509.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(root, '..');
const src = file => readFile(path.join(repo, 'includes', 'uhub', 'src', file), 'utf8');

test('rules: the Min = the base × the highest multiplier, then the extra percentages (Salem)', async () => {
  const { roleMinimum, cleanRole, MIN_BASE_DEFAULT, multiplierLines } = await import('../dist/server/waterfall-rules.js');
  const role = extra => cleanRole({ role: 'Nurse', years: 0, months: 0, notes: [], ...extra });
  assert.equal(roleMinimum(role({})).text, '$30.22/hr and/or $62,500+', 'nothing ticked: the floor');
  assert.equal(MIN_BASE_DEFAULT.yearlyCents, 6_250_000, 'Salem: $62,500 (modifiable in the Admin Hub)');
  assert.equal(roleMinimum(role({ degrees: [{ level: 'associates' }] })).multiplier, 1.5);
  assert.equal(roleMinimum(role({ trades: [{ name: 'Welder' }] })).multiplier, 2);
  assert.equal(roleMinimum(role({ degrees: [{ level: 'bachelors' }] })).multiplier, 3);
  assert.equal(roleMinimum(role({ degrees: [{ level: 'masters' }] })).multiplier, 4);
  assert.equal(roleMinimum(role({ degrees: [{ level: 'phd' }] })).multiplier, 5);
  assert.equal(roleMinimum(role({ degrees: [{ level: 'phdplus' }, { level: 'associates' }] })).multiplier, 6, 'the highest counts');
  assert.equal(roleMinimum(role({ trades: [{ name: 'A' }, { name: 'B' }, { name: 'C' }] })).percent, 20, '+10% for each trade after the first');
  assert.equal(roleMinimum(role({ degrees: [{ level: 'masters' }, { level: 'bachelors' }, { level: 'associates' }] })).percent, 45, '+15% × rank for each extra degree (30 + 15)');
  assert.equal(roleMinimum(role({ years: 8, months: 4 })).percent, 10, '+5% for every full 50 months (100 months = 10%)');
  const m = roleMinimum(role({ years: 8, months: 4, degrees: [{ level: 'bachelors' }] }));
  assert.equal(m.hourlyCents, Math.round(3022 * 3 * 1.1));
  assert.equal(roleMinimum(role({}), { hourlyCents: 3100, yearlyCents: 6_400_000 }).text, '$31/hr and/or $64,000+', 'user id 1 can change the base');
  assert.deepEqual(multiplierLines(role({ trades: [{ name: 'Welder', years: 2 }], degrees: [{ level: 'phd', field: 'Nursing' }], mainLanguage: 'Spanish', multilingual: true, languages: 'English' })),
    ['Trade: Welder (2 yrs)', 'PhD: Nursing', 'Main language: Spanish', 'Multilingual: English']);
});

test('rules: notes, roles, "Looking for Work?", Resumés and the ranks', async () => {
  const rules = await import('../dist/server/waterfall-rules.js');
  const notes = rules.cleanNotes(Array.from({ length: 10 }, (_, i) => `note ${i} a@b.com 614-555-0100`));
  assert.equal(notes.length, 7, 'up to 7 bullets');
  assert.ok(notes.every(n => !n.includes('a@b.com') && !n.includes('614-555-0100')));
  assert.ok(rules.cleanNotes(['x'.repeat(3000)])[0].length <= 2400, '2,400 characters in all');
  assert.equal(rules.cleanNotes(['line one\nline two'])[0], 'line one\nline two', 'a soft return stays inside its bullet');
  assert.equal(rules.ROLES_PER_MEMBER, 3);
  assert.equal(rules.cleanRole({ role: 'X', degrees: Array.from({ length: 12 }, () => ({ level: 'bachelors' })) }).degrees.length, 8, 'one degree + 7 "Another Degree"');
  assert.equal(rules.LOOKING_DAYS, 30, 'Salem: 30 days');
  const soon = new Date(Date.now() + 86_400_000).toISOString();
  const past = new Date(Date.now() - 86_400_000).toISOString();
  assert.equal(rules.listedNow({ looking: 0, looking_until: soon }, 0), false, 'off = never listed');
  assert.equal(rules.listedNow({ looking: 1, looking_until: soon }, 0), true);
  assert.equal(rules.listedNow({ looking: 1, looking_until: past }, 0), false, 'the 30 days ran out');
  assert.equal(rules.listedNow({ looking: 1, looking_until: past }, 10), true, 'a sharing streak keeps the tiles up');
  assert.equal(rules.resumeKind('cv.pdf', Buffer.from('%PDF-1.7')), 'pdf');
  assert.equal(rules.resumeKind('cv.pdf', Buffer.from('MZ\x90\x00')), null, 'a renamed program is refused');
  assert.equal(rules.resumeKind('cv.exe', Buffer.from('%PDF-1.7')), null);
  assert.equal(rules.resumeKind('cv.png', Buffer.from('x')), 'picture', 'pictures are checked by safe-picture.ts');
  const t = rules.BUSINESS_TIERS;
  assert.deepEqual([t.high.priceCents, t.high.per, t.high_high.priceCents, t.high_high.per, t.high_high_high.priceCents, t.high_high_high.per],
    [2000, 'day', 10000, 'week', 20000, 'month'], 'Salem (2027-01-01): $20 a day, $100 a week, $200 a month');
  // W.010 (Salem, 01:42 UTC): 25 a month (each up 7 days), 50 a week, 100 a week; every paid rank opens Resumés; AI agents from High-High
  assert.deepEqual([t.high.posts, t.high.postsPer, t.high_high.posts, t.high_high.postsPer, t.high_high_high.posts, t.high_high_high.postsPer], [25, 'month', 50, 'week', 100, 'week']);
  assert.equal(rules.HIGH_POST_DAYS, 7);
  assert.equal(rules.tierAtLeast('free'), false);
  assert.equal(rules.tierAtLeast('high'), true, 'High opens Resumés and umiMail');
  assert.equal(rules.tierAtLeast('high', rules.AI_TILES_MIN_TIER), false, 'but not AI agents');
  assert.equal(rules.tierAtLeast('high_high', rules.AI_TILES_MIN_TIER), true);
});

test('rules (W.010): High-High-High shows 100 times a day, and a short day catches up for up to 30 days per payment', async () => {
  const { featuredOwed, FEATURED_SHOWINGS_PER_DAY, FEATURED_OVERFLOW_DAYS } = await import('../dist/server/waterfall-rules.js');
  const DAY = 86_400_000;
  const start = Date.UTC(2027, 0, 1, 12);
  const pay = [{ startsAt: new Date(start).toISOString(), endsAt: new Date(start + 30 * DAY).toISOString() }];
  assert.equal(FEATURED_SHOWINGS_PER_DAY, 100);
  assert.deepEqual(featuredOwed(pay, 0, start + 1000), { owed: 100, featured: true }, 'day 1 owes 100');
  assert.deepEqual(featuredOwed(pay, 60, start + DAY + 1000), { owed: 140, featured: true }, 'day 1 showed 60: day 2 owes 100 + 40');
  assert.equal(featuredOwed(pay, 3000, start + 29 * DAY).owed, 0, 'caught up');
  assert.deepEqual(featuredOwed(pay, 2500, start + 35 * DAY), { owed: 500, featured: true }, 'after the month: still catching up');
  assert.deepEqual(featuredOwed(pay, 3000, start + 35 * DAY), { owed: 0, featured: false }, 'nothing owed after the month: no more places');
  assert.deepEqual(featuredOwed(pay, 0, start + (30 + FEATURED_OVERFLOW_DAYS) * DAY + 1000), { owed: 0, featured: false }, 'no catch-up after 30 days of it');
  assert.deepEqual(featuredOwed([], 0, start), { owed: 0, featured: false });
  const { orderJobs } = await import('../dist/server/waterfall-rules.js');
  const cards = [...Array.from({ length: 12 }, (_, i) => ({ id: i + 1, isAi: false, featured: false, createdAt: `2027-01-${String(10 + i).padStart(2, '0')}`, featuredToday: 0 })),
    { id: 80, isAi: false, featured: true, createdAt: '2027-01-01', featuredToday: 0, owed: 10 }, { id: 90, isAi: false, featured: true, createdAt: '2027-01-01', featuredToday: 0, owed: 400 }];
  assert.equal(orderJobs(cards, 10)[4], 90, 'the business owed the most showings goes first');
});

test('the window: umiRO-style header, switch left of a plain X, share left, unionSpot right, readable boxes', async () => {
  const modal = await src('features/waterfall/WaterfallModal.tsx');
  for (const piece of ['This is a Job Board for $30.22+ and/or $62,500+ work', 'Post any work you see of that range here:', 'Find Ppl Looking For Work In That Range+',
    'Those Who Share More Work:> "Will Show Up More"', "Here\\'s how- automatically:", 'data-waterfall-star', 'Looking for Work?', 'role="switch" aria-checked={looking}',
    "gridTemplateColumns: 'auto minmax(0,1fr)'", 'data-waterfall-left', 'data-waterfall-right', 'data-waterfall-tile-modal', 'I saw your unionTile; would you be interested in:',
    'offerUnionTokens', 'CHECKOUT_CLOSED_EVENT']) assert.ok(modal.includes(piece), piece);
  assert.ok(modal.indexOf('data-waterfall-looking') < modal.indexOf('data-waterfall-close'), 'the switch sits left of the X');
  assert.doesNotMatch(modal, /rounded-full bg-black text-white ring-1 ring-white\/20 hover:bg-gray-800" data-waterfall-close/, 'no circle behind the X');
  assert.match(await src('features/waterfall/waterfall-look.ts'), /rounded-full border-0 bg-transparent shadow-none/, "the X like umiRO's");
  const spot = await src('features/waterfall/WaterfallUnionSpot.tsx');
  for (const piece of ['Your unionSpot in:<br />Looking for Work', 'placeholder="Role?"', 'Years', 'Months', 'Notes (Max: ${MAX_NOTES}; to get a Hirer to look at your Resumé). Pro-Tip: Shift+Enter = a new line. Enter = New Note.', 'Upload Resumé',
    'Wage Multipliers:', 'Add a role', 'How many Trades?', 'Which Trade?', 'Degree/Field of Study?', 'Another Degree?', 'Main Language:', 'Multilingual?', 'Which Languages?', 'Save my Tile',
    "I'm an AI agent looking for work", 'if (event.shiftKey)', 'Desired Location To Work:', 'placeholder="Town/City/State"', 'Looking For:', "['onscene', 'On-Scene']"]) assert.ok(spot.includes(piece), piece);
  for (const gone of ['Kind of place', 'Skills, licences, certificates', 'Your CV in a few lines']) assert.ok(!spot.includes(gone) && !modal.includes(gone), `removed: ${gone}`);
  const tiles = await src('features/waterfall/WaterfallTiles.tsx');
  for (const piece of ['data-waterfall-resume', 'data-waterfall-mail', 'data-waterfall-ai-mail', 'Only for Businesses. Apply to be a Business Today:', 'data-waterfall-tile-min', 'data-waterfall-more'])
    assert.ok(tiles.includes(piece), piece);
  const share = await src('features/waterfall/WaterfallSharePanel.tsx');
  assert.ok(share.includes('Share work you found') && share.includes('data-waterfall-business-card') && share.includes('Pick Your Package'));
  assert.ok(share.includes("me.business.status !== 'refused' && <div"), 'W.010: packages show before approval');
  assert.ok(tiles.includes('data-waterfall-purple-check') && tiles.includes('text-purple-300'), 'W.010: the purple check by the name');
  const adminPanel = await src('features/waterfall/WaterfallAdminPanel.tsx');
  for (const piece of ["['packages', 'Packages']", 'Bought BEFORE you approved the business', '/api/waterfall/admin/tier-payments/', 'Pull back approval']) assert.ok(adminPanel.includes(piece), piece);
  const css = await src('index.css');
  assert.match(css, /\[data-waterfall-window\] input:not\(\[type="checkbox"\]\)[\s\S]*?background-color: #000 !important/, 'no white boxes');
  assert.match(css, /\[data-waterfall-window\] button:not\(\[class\*="bg-"\]\):not\(\[class\*="uhub-"\]\)/, 'no white buttons');
  assert.match(css, /::placeholder \{ color: #d1d5db !important/, 'readable hints');
  const admin = await src('features/waterfall/WaterfallAdminPanel.tsx');
  assert.ok(admin.includes("['resumes', 'Resumés'], ['min', 'Min']") && admin.includes('/api/waterfall/admin/min-base'));
});

test('W.011 (v5.01.11 MinatureeeePatch, Salem A–O): the window pieces and the 10,000-button page arrows', async () => {
  const modal = await src('features/waterfall/WaterfallModal.tsx');
  const header = modal.slice(modal.indexOf('data-waterfall-header'), modal.indexOf('data-waterfall-info'));
  assert.ok(header.indexOf('data-waterfall-title') < header.indexOf('data-waterfall-intro') && header.indexOf('<div className="min-w-0">') < header.indexOf('data-waterfall-intro'), 'A: beside the logo, under the title');
  assert.ok(modal.indexOf('data-waterfall-close') < modal.indexOf('data-waterfall-messages') && modal.includes('data-waterfall-unread'), 'F: Messages under the X with its tick');
  const share = await src('features/waterfall/WaterfallSharePanel.tsx');
  assert.ok(!share.includes('<p className={`mb-1 ${note}`}>Pictures are cleaned'), 'B: the pictures note is gone');
  assert.ok(share.includes("const need = business ? '(Required:)' : '(Optional:)'") && share.includes('placeholder={`${need} Company website`}'), 'C');
  assert.ok(share.includes('(me.postsLeft < 10 || me.appliesLeft < 10)'), 'D');
  assert.ok(share.includes('text-sm text-pink-300" onClick'), 'E: the ticker in the label pink');
  assert.ok(!share.includes('data-waterfall-messages') && !share.includes('data-waterfall-hide-shares'), 'F, G: moved out');
  assert.ok(share.includes('Hiring? Your Business Card:') && share.includes('mt-auto flex flex-col-reverse'), 'H: bottom left, opening upward');
  assert.ok(share.indexOf('5. my postings') < share.indexOf('data-waterfall-business-card'), 'H: after My postings, at the bottom');
  const setting = await src('features/waterfall/WaterfallSharesSetting.tsx');
  assert.ok(setting.includes('checked={hide ?? true}') && (await src('features/profile/MainUhubFeatureV001ForSettingsView.tsx')).includes('<WaterfallSharesSetting />'), 'G: in Settings, on by default');
  const spot = await src('features/waterfall/WaterfallUnionSpot.tsx');
  assert.ok(spot.includes('No picture, name, or gender; just what you do and have done.') && !spot.includes('me.profile.code'), 'J');
  assert.ok(spot.includes("notesOf(role).length >= MAX_NOTES - 1 || notesLeft(role) <= 200"), 'L');
  assert.ok(spot.indexOf('data-waterfall-months') < spot.indexOf('data-waterfall-upload-resume') && spot.indexOf('data-waterfall-upload-resume') < spot.indexOf('data-waterfall-notes'), 'M: Resumé beside Months');
  assert.ok(spot.includes('className={tabLike} data-waterfall-multipliers-button') && spot.includes('className={tabLike} data-waterfall-add-role'), 'N');
  assert.ok(!spot.includes("each umiMail to you costs them"), 'O');
  // the notes box: bullets inside it
  const { notesToText, textToNotes } = await import('data:text/javascript,' + encodeURIComponent(
    spot.slice(spot.indexOf("const BULLET = '"), spot.indexOf('const WORK_MODES')).replace(/export /g, '').replace(/: string\[\]/g, '').replace(/\(text: string\)/, '(text)').replace(/\(notes\)/, '(notes)')
    + '\nexport { notesToText, textToNotes };'));
  assert.equal(notesToText(['one', 'two\nmore']), '• one\n• two\n  more');
  assert.deepEqual(textToNotes('• one\n• two\n  more\n• '), ['one', 'two\nmore']);
  assert.deepEqual(textToNotes('typed without a bullet'), ['typed without a bullet']);
  // the 10,000-button page arrows start from the page on screen and always scroll there
  const grid = await src('features/custom-buttons/CustomButtonGrid.tsx');
  assert.ok(grid.includes('const goTo = (target: number)') && grid.includes('const step = (delta: number) => goTo(store.get() + delta);'));
  const hub = await src('features/profile/MainUhubFeatureV001ForMyProfileModal.tsx');
  assert.ok(hub.includes('setCustomizableButtonPage: customButtonPager.goTo') && hub.includes('onActivate={slot => activateCustomButton(slot, page)') && hub.includes('customButtonPager.step(1)'));
  assert.ok((await src('features/auth/AuthModal.tsx')).includes('UNIONWATERFALL#11:> Job pictures and screenshots'), 'B: in the terms');
});

test('W.012 (v5.01.12 OneMorePatch, Salem): the Picture / screenshot button takes up to 10 pictures, each its own 7-day tile', async () => {
  const share = await src('features/waterfall/WaterfallSharePanel.tsx');
  for (const piece of ['const PHOTO_DUMP_MAX = 10;', 'const PHOTO_DUMP_DAYS = 7;', 'multiple className="hidden"', 'files.slice(0, PHOTO_DUMP_MAX)', "form.append('photoDump', '1')",
    'const photoDump = pictures.length > 1;', '{!photoDump && <>', 'data-waterfall-photo-dump', 'Picture / screenshot (up to ${PHOTO_DUMP_MAX})'])
    assert.ok(share.includes(piece), piece);
  const dump = share.slice(share.indexOf('const shareDump'), share.indexOf('const saveBusiness'));
  assert.ok(dump.includes('for (const file of pictures)') && !dump.includes("form.append('title'") && !dump.includes("form.append('url'"), 'one request per picture, nothing typed with it');
  const rules = await readFile(path.join(root, 'server/waterfall-rules.ts'), 'utf8');
  assert.ok(rules.includes('export const PHOTO_DUMP_MAX = 10;') && rules.includes('export const PHOTO_DUMP_DAYS = 7;'), 'the browser numbers match the server');
});
