// 13.055: green thumbs (likes / dislikes) on chat messages, World Feed posts, episodes and talks; member-made chat rooms;
// UnionRadio presence + shared talk queue cap. Build first: `npx.cmd tsc --project tsconfig.server.json` in uhub-api, then
// node --experimental-vm-modules --test tests/community-votes.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { HIDE_AT, REPORT_AT, DELETE_AT, netDislikes, voteLevel, applyVote } from '../dist/server/community-votes.js';

const src = (file) => readFileSync(new URL(`../server/${file}`, import.meta.url), 'utf8');

test('net = dislikes minus likes: 5 hides, 10 reports to the admin, 30 deletes', () => {
  assert.deepEqual([HIDE_AT, REPORT_AT, DELETE_AT], [5, 10, 30]);
  assert.equal(netDislikes(28, 30), 2);
  assert.equal(voteLevel(28, 30), 'ok');        // Salem's example: 28 up / 30 down → nothing happens
  assert.equal(voteLevel(24, 30), 'hidden');    // Salem's example: 24 up / 30 down → net 6 → hidden
  assert.equal(voteLevel(0, 4), 'ok');
  assert.equal(voteLevel(0, 5), 'hidden');
  assert.equal(voteLevel(0, 9), 'hidden');
  assert.equal(voteLevel(0, 10), 'reported');
  assert.equal(voteLevel(3, 32), 'reported');   // net 29
  assert.equal(voteLevel(0, 30), 'deleted');
  assert.equal(voteLevel(50, 0), 'ok');         // many likes never do anything bad
  assert.equal(voteLevel(null, undefined), 'ok');
});

test('one member, one vote: same thumb again takes it back, the other thumb switches', () => {
  assert.deepEqual(applyVote(0, 1), { next: 1, up: 1, down: 0 });
  assert.deepEqual(applyVote(0, -1), { next: -1, up: 0, down: 1 });
  assert.deepEqual(applyVote(1, 1), { next: 0, up: -1, down: 0 });
  assert.deepEqual(applyVote(-1, -1), { next: 0, up: 0, down: -1 });
  assert.deepEqual(applyVote(1, -1), { next: -1, up: -1, down: 1 });
  assert.deepEqual(applyVote(-1, 1), { next: 1, up: 1, down: -1 });
});

test('member-made chat rooms: only signed-in people, only real room numbers', async () => {
  const rooms = await import('../dist/server/chat-rooms.js');
  assert.equal(rooms.chatRoomAccess('userroom-5', true), 'ok');
  assert.equal(rooms.chatRoomAccess('userroom-5', false), 'login');
  for (const bad of ['userroom-0', 'userroom-', 'userroom-05', 'userroom-1x', 'userroom-1234567890']) {
    assert.equal(rooms.chatRoomAccess(bad, true), 'unknown', bad);
  }
  assert.equal(rooms.userRoomId('userroom-42'), 42);
  const chat = src('chat.ts');
  assert.match(chat, /userRoomRefusal/);            // a room's ban list is checked on join and on send
  assert.match(chat, /roomBanned/);                 // a banned person is pushed out at once
  assert.match(chat, /voteMessage/);
  const made = src('user-chatrooms.ts');
  assert.match(made, /requireAuth|authenticate/);
});

test('likes, dislikes, replies and reports need an account; bans are checked', () => {
  const feed = src('social-posts.ts');
  // ~~assert.match(feed, /loginRequired: true/);~~ (out of date, 13.059 Quest 115: visitors may read the World Feed; viewer 0 has no votes)
  assert.match(feed, /const viewerId = req\.user\?\.userId \?\? 0;/);
  assert.match(feed, /worldFeedBanned/);
  const chat = src('chat.ts');
  assert.match(chat, /chatsBanned/);
  const bans = src('site-bans.ts');
  assert.match(bans, /is_banned_from_chats/);
  assert.match(bans, /is_banned_from_worldfeed/);
  const radio = src('broadcasts.ts');
  assert.match(radio, /voteEpisode/);
  assert.match(radio, /autoReport/);
});

test('UnionRadio: shared talk queue holds 500; presence counts tabs for 75 s', async () => {
  const rules = await import('../dist/server/unionradio-rules.js');
  assert.equal(rules.MAX_SHARED_TALKS, 500);
  const audience = await import('../dist/server/unionradio-audience.js');
  audience.resetAudienceForTests();
  const t = Date.parse('2026-12-14T20:00:00Z');
  audience.notePresence('tabaaaaa1', 1, 7, t);
  audience.notePresence('tabbbbbb2', 2, null, t);
  audience.notePresence('tabccccc3', 0, null, t - 80_000);   // too old: no longer on the site
  const now = audience.audienceNow(t);
  assert.equal(now.onSite, 2);
  assert.equal(now.listening, 1);
  audience.resetAudienceForTests();
});
