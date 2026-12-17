// README 22.036 (2026-12-17, Salem B + C + answers 2–3): 14px text in the Admin Hub and Traffic only, a readable Chatroom 3 room picker,
// Traffic's run/change buttons shown to the top admins only, and uA reading the Reports box without its buttons.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, '..', 'includes', 'uhub', 'src');
const read = file => readFile(path.join(src, file), 'utf8');

test('14px text only inside the Admin Hub and Traffic', async () => {
  const css = await read('index.css');
  assert.match(css, /\.uhub-root \.uhub-admin-text14 \{ font-size: 14px; \}/);
  assert.match(css, /\.uhub-admin-text14 :is\(\.text-xs, \.text-sm, [^)]*\.text-\\\[11px\\\][^)]*\) \{\s*font-size: 14px;/);
  assert.doesNotMatch(css, /\.uhub-admin-text14 \{[^}]*display: contents/, 'the class is also on fixed windows, so it must not change display');
  const hub = await read('features/profile/AdminHub.tsx');
  assert.match(hub, /return <div className="uhub-admin-text14 contents">/, 'the Admin Hub and every window it opens');
  assert.equal((hub.match(/uhub-admin-text14 fixed inset-0/g) || []).length, 2, 'uHome-Hub button and carousel editors too');
  const traffic = await read('features/hub/TrafficModal.tsx');
  assert.match(traffic, /className="uhub-admin-text14 fixed inset-0/);
});

test('the Chatroom 3 room picker and password box read white on dark', async () => {
  const store = await read('features/store/StoreAdminPanel.tsx');
  assert.match(store, /<select id="chatroom3-room" className="[^"]*text-white[^"]*"/);
  assert.match(store, /<option value="all" className="bg-gray-900 text-white">/);
  assert.match(store, /<input id="chatroom3-password" type="password" className="[^"]*text-white placeholder:text-gray-300/);
  const css = await read('index.css');
  assert.match(css, /:where\(\.uhub-admin-text14 :is\(option, optgroup\)\) \{ color: #fff; background-color: #111827; \}/);
});

test('uA watches Traffic: run/change buttons are the top admins\'; reports read-only', async () => {
  const pages = await read('features/hub/HealthPages.tsx');
  for (const label of ["'Check now'", 'Clean up now', 'Mark as looked at', 'I made a backup today', 'Check health', "'Check everything now'"]) {
    const at = pages.indexOf(label);
    assert.ok(at > 0, label);
    assert.match(pages.slice(Math.max(0, at - 700), at), /topAdmin/, `${label} is shown to the top admins only`);
  }
  assert.match(pages, /const canReadReports = topAdmin \|\| authUser\?\.is_radio_moderator === 1;/);
  const reports = await read('features/friends/FriendReportsPanel.tsx');
  assert.match(reports, /\{!readOnly && <div className="flex flex-wrap gap-2">/);
  const help = await read('features/admin-help/admin-help-pages.ts');
  assert.match(help, /Ban whoever posted it \+ delete/);
  assert.match(help, /uA reads every report/);
});
