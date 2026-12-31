// README 22.034 (v3.6.6, 2026-12-17, Salem A): Admin Hub → "adminHelp". Fails when a button or Traffic page has no help page,
// so a new button cannot ship without its explanation. Add the page in includes/uhub/src/features/admin-help/admin-help-pages.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, '..', 'includes', 'uhub', 'src');
const read = file => readFile(path.join(src, file), 'utf8');

async function loadPages() {
  const ts = (await import('typescript')).default;
  const code = ts.transpileModule(await read('features/admin-help/admin-help-pages.ts'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}

test('every Admin Hub button, Store tab and Traffic page has an adminHelp page', async () => {
  const { ADMIN_HELP_PAGES } = await loadPages();
  const covered = new Set(ADMIN_HELP_PAGES.flatMap(p => p.covers || []));

  const hub = await read('features/profile/AdminHub.tsx');
  const modal = hub.slice(hub.indexOf('const AdminHubModal'), hub.indexOf('export const ManagedCarouselAdminModal'));
  const buttons = [...modal.matchAll(/>([^<>{}]+)<\/Button>/g)].map(m => m[1].trim());
  buttons.push('T', '30BKG'); // the welcome-title button and the uHome-Hub button are made elsewhere
  for (const label of buttons) assert.ok(covered.has(label), `Admin Hub button "${label}" has no adminHelp page`);
  assert.ok(buttons.includes('adminHelp') && buttons.includes('UnionRadio#15 moderation'));

  const store = await read('features/store/StoreAdminPanel.tsx');
  // ~~(?:payouts|skus|woo|problems|switches) … assert.equal(tabs.length, 5);~~ (22.047: + the Withdrawals tab)
  const tabs = [...store.matchAll(/\['(?:payouts|withdrawals|skus|woo|problems|switches)', '([^']+)'\]/g)].map(m => m[1]);
  assert.equal(tabs.length, 6);
  for (const label of tabs) assert.ok(covered.has(label), `Store tab "${label}" has no adminHelp page`);
  const woo = await read('features/store/WooItemsEditor.tsx');
  for (const label of ['Fix WooCommerce pictures', 'Check only', 'Send the rest to WooCommerce', 'Copy missing pictures only']) {
    assert.ok(woo.includes(label), `${label} is still a button`);
    assert.ok(covered.has(label), `${label} has no adminHelp page`);
  }

  const traffic = await read('features/hub/TrafficModal.tsx');
  const block = traffic.slice(traffic.indexOf('const PAGE_TITLES'), traffic.indexOf('];', traffic.indexOf('const PAGE_TITLES')));
  const titles = [...block.matchAll(/'([^']+)'/g)].map(m => m[1]);
  // ~~assert.equal(titles.length, 21);~~ (out of date, 32.001: + page 22 UnionWaterfall#11)
  assert.equal(titles.length, 22); // 22.038: + page 20 Million-Pixel; 22.041: + page 21 TheGardenBux; 32.001: + page 22 UnionWaterfall#11
  for (const title of titles) assert.ok(covered.has(title), `Traffic page "${title}" has no adminHelp page`);
});

test('each admin sees only the pages for their own buttons', async () => {
  const { ADMIN_HELP_PAGES, pagesFor } = await loadPages();
  for (const page of ADMIN_HELP_PAGES) {
    assert.ok(page.id && page.title && page.where && page.what && page.who.length, `page ${page.id} is complete`);
  }
  assert.equal(new Set(ADMIN_HELP_PAGES.map(p => p.id)).size, ADMIN_HELP_PAGES.length, 'ids are unique');
  const uA = pagesFor({ isUserOne: false, topAdmin: false, radioModerator: true, trafficViewer: true }).map(p => p.id);
  assert.ok(uA.includes('radio-mod') && uA.includes('t1') && uA.includes('t16') && uA.includes('fix-radio'));
  // ~~'t17', 't18'~~ (out of date, 22.039: Salem "anything traffic related except umimatch he can see"): uA sees 17–20, not 12.
  assert.ok(uA.includes('t17') && uA.includes('t18') && uA.includes('t20'), 'uA sees Traffic pages 17–20');
  for (const hidden of ['store', 'store-woo', 'site-settings', 'reports', 'draft-mail', 't12', 'fix-pictures', 'carousels']) {
    assert.ok(!uA.includes(hidden), `uA does not see ${hidden}`);
  }
  const one = pagesFor({ isUserOne: true, topAdmin: true, radioModerator: true, trafficViewer: true }).map(p => p.id);
  assert.equal(one.length, ADMIN_HELP_PAGES.length, 'user id 1 sees every page');
  const fix = ADMIN_HELP_PAGES.find(p => p.id === 'fix-pictures').howTo[0].steps.join(' | ');
  assert.ok(fix.indexOf('Check only') < fix.indexOf('Press Fix WooCommerce pictures') && fix.indexOf('Press Fix WooCommerce pictures') < fix.indexOf('Send the rest'),
    'the picture fix is told in order: Check only → Fix → Send the rest');
});

test('the Admin Hub shows uA only adminHelp, moderation and Traffic', async () => {
  const hub = await read('features/profile/AdminHub.tsx');
  const limited = hub.slice(hub.indexOf('{limited ? '), hub.indexOf('</div> : <>', hub.indexOf('{limited ? ')));
  assert.match(limited, /\{helpButton\}/);
  assert.match(limited, /\{radioModButton\}/);
  assert.match(limited, /data-admin-traffic>Traffic<\/Button>/);
  assert.doesNotMatch(limited, /setPanel\('(store|settings|reports|mail|alerts|emojis)'\)/);
  const main = await read('features/profile/MainUhubFeatureV001ForMyProfileModal.tsx');
  assert.match(main, /const canTraffic = isAdmin \|\| user\?\.can_view_traffic === 1;/);
  assert.match(main, /limited=\{!isAdmin\}/);
});
