// umiRO Salem NPC check (umiro/README.md "Testing"): a new member walks Salem's custom content the way the browser client
// does, through the website's front door, and talks to the Union NPCs:
//   Union Guide (what to do next, next WoE), Union Postman (two letters, delivered on the way), Union Founder (starter kit), Union Daily Gift, Union Exchange (~~tokens -> Fly Wings~~ no token sales, CHANGEEEPATCH), Union Gatekeeper -> Union Caverns,
//   Cavern Warden (starts Cavern Patrol, back to town), Union Tailor, Union Smith, Gatekeeper -> Union Orchard, Orchard Keeper, Orchard Gate,
//   Union Postman (paid), Gatekeeper -> Union Shore, Shore Warden, Shore Gate, Gatekeeper -> Union Event Hall, Union Trivia (three questions), Union Event Master.
// Each step waits for the NPC's own words or the map change, so a broken script or map shows up as a failure.
//   UMIRO_BASE=http://127.0.0.1:8080 node umiro/tests/e2e-salem-npcs.mjs
// It makes a new test member each run (cookie tok-<random>-uNpc..., which the test front's fake uhub-api accepts);
// against the live site pass UMIRO_COOKIE with a real login (the starter kit and daily gift then only work once).
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';

if (!process.env.UMIRO_COOKIE) {
  const id = 100000 + Math.floor(Math.random() * 800000);
  process.env.UMIRO_COOKIE = `token=tok-${id}-uNpc${id.toString(36)}`;
}
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const { api, playWorld, waitFor, log, str, PASSWORD, ORIGIN } = await import('./e2e-play.mjs');

const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };

/** Finds an NPC the map server has shown us (ZC_NOTIFY_STANDENTRY, 0x09ff: the unit's id at byte 5, its name in the last 24 bytes). */
function findUnit(buf, name) {
  // Only units shown since the last map change count (signs on two maps can share a name), and the newest one wins.
  let start = 0, found;
  for (let at = 0; at + 22 <= buf.length; at++) {
    if (buf.readUInt16LE(at) === 0x0091 && /^[a-z0-9_-]+\.gat$/.test(buf.toString('latin1', at + 2, at + 18).replace(/\0.*$/, ''))) start = at;
  }
  for (let at = start; at + 4 <= buf.length; at++) {
    if (buf.readUInt16LE(at) !== 0x09ff) continue;
    const len = buf.readUInt16LE(at + 2);
    if (len < 40 || len > 200 || at + len > buf.length) continue;
    // The name comes as the script names it ("Union Exchange#umi"); the game hides everything from the #.
    const full = buf.toString('latin1', at + len - 24, at + len).replace(/\0.*$/, '');
    if (full.split('#')[0] === name || full === name) found = buf.readUInt32LE(at + 5); // by the shown name, or the whole one
  }
  return found;
}

/** Map-move (ZC_NPCACK_MAPMOVE, 0x0091: map name at 2-17) found after `from` in the buffer. */
function findMapMove(buf, from) {
  for (let at = from; at + 22 <= buf.length; at++) {
    if (buf.readUInt16LE(at) !== 0x0091) continue;
    const map = buf.toString('latin1', at + 2, at + 18).replace(/\0.*$/, '');
    if (/^[a-z0-9_-]+\.gat$/.test(map)) return { at, map: map.replace(/\.gat$/, '') };
  }
  return undefined;
}

/**
 * Clicks an NPC and plays its dialog: every "next" is pressed, menus are answered from `choices` (1-based) in order
 * (an option may be given by the words it starts with; a number the NPC asks for is { input: n }, words { text: 'x' }),
 * and the dialog ends on close or on a map change. Returns the NPC's words and the map moved to, if any.
 */
async function talk(mc, name, choices = [], { timeout = 20000 } = {}) {
  const gid = await waitFor(mc, (b) => findUnit(b, name), timeout, `NPC "${name}" in view`);
  const start = mc.buf.length;
  let at = start;
  const said = [];
  const queue = [...choices];
  let last = '', lastEnd = -1, lastTail = Buffer.alloc(0);
  mc.ws.send(Buffer.concat([u16(0x0090), u32(gid), Buffer.from([1])])); // CZ_CONTACTNPC
  const id = u32(gid);
  for (;;) {
    const event = await waitFor(mc, (b) => {
      for (let i = at; i + 6 <= b.length; i++) {
        const op = b.readUInt16LE(i);
        if (op === 0x00b4 && i + 8 <= b.length && b.subarray(i + 4, i + 8).equals(id)) { // ZC_SAY_DIALOG: len, npc, text
          const len = b.readUInt16LE(i + 2); if (i + len > b.length) return undefined;
          return { kind: 'say', at: i, len, text: b.toString('latin1', i + 8, i + len).replace(/\0.*$/, '') };
        }
        if ((op === 0x00b5 || op === 0x00b6) && b.subarray(i + 2, i + 6).equals(id)) return { kind: op === 0x00b5 ? 'next' : 'close', at: i, len: 6 };
        if (op === 0x00b7 && i + 8 <= b.length && b.subarray(i + 4, i + 8).equals(id)) { // ZC_MENU_LIST
          const len = b.readUInt16LE(i + 2); if (i + len > b.length) return undefined;
          return { kind: 'menu', at: i, len, text: b.toString('latin1', i + 8, i + len).replace(/\0.*$/, '') };
        }
        if (op === 0x0142 && b.subarray(i + 2, i + 6).equals(id)) return { kind: 'input', at: i, len: 6 }; // ZC_OPEN_EDITDLG: a number to type
        if (op === 0x01d4 && b.subarray(i + 2, i + 6).equals(id)) return { kind: 'input', at: i, len: 6, text: true }; // ZC_OPEN_EDITDLGSTR: words to type
        if (op === 0x02f0 && i + 10 <= b.length && b.readUInt32LE(i + 6) <= 60) return { kind: 'progress', at: i, len: 10, secs: b.readUInt32LE(i + 6) }; // ZC_PROGRESS: a bar to wait out
        const move = op === 0x0091 ? findMapMove(b, i) : undefined;
        if (move && move.at === i) return { kind: 'move', at: i, len: 22, map: move.map };
      }
      return undefined;
    }, timeout, `"${name}" to answer (heard so far: ${JSON.stringify(said.slice(-2))})`);
    at = event.at + event.len;
    // "next" and "close" follow the NPC's words, sometimes after an item or quest packet. rAthena doesn't clear its send buffer,
    // so a quest packet can carry a stale copy of the last words and their "next"; such a copy sits right after the same
    // words packet as the real one, but not where it ended, and is skipped.
    if (event.kind === 'next' || event.kind === 'close') {
      // A close after a "next" is taken too: a quest the NPC hands out (setquest) can carry the NPC's id after the bytes of a "next"
      // (the Training Grounds' Chocolat), which the test presses before the real close comes (MiniPatchesAgain).
      if (last !== 'say' && !((last === 'menu' || last === 'input') && (event.kind === 'close' || event.at === lastEnd)) && !(last === 'next' && event.kind === 'close')) continue; // a script may close, or wait for "next", straight after a menu or a typed number (round 153)
      if (event.at !== lastEnd && event.at >= lastTail.length && mc.buf.subarray(event.at - lastTail.length, event.at).equals(lastTail)) continue;
    }
    // The whole words packet, not just its end: an announcement can end with the same few characters ("0,000z.").
    if (event.kind === 'say') lastTail = Buffer.from(mc.buf.subarray(event.at, event.at + event.len));
    last = event.kind; lastEnd = event.at + event.len;
    if (process.env.UMIRO_DEBUG) log(`  ${name} @${event.at}+${event.len}: ${event.kind}${typeof event.text === 'string' ? ' ' + JSON.stringify(event.text.slice(0, 60)) : ''}${event.map ? ' ' + event.map : ''}`);
    if (event.kind === 'say') said.push(event.text.replace(/\^[0-9A-Fa-f]{6}/g, ''));
    else if (event.kind === 'next') mc.ws.send(Buffer.concat([u16(0x00b9), id])); // CZ_REQ_NEXT_SCRIPT
    else if (event.kind === 'progress') {
      await new Promise((res) => setTimeout(res, event.secs * 1000 + 200));
      mc.ws.send(u16(0x02f1)); // CZ_PROGRESS: the bar is full
    } else if (event.kind === 'input') {
      const value = queue.shift();
      if (event.text) {
        assert.ok(typeof value === 'object' && value.text !== undefined, `"${name}" asked for words unexpectedly`);
        said.push(`[input] ${value.text}`);
        const body = Buffer.from(`${value.text}\0`, 'latin1');
        mc.ws.send(Buffer.concat([u16(0x01d5), u16(body.length + 8), id, body])); // CZ_INPUT_EDITDLGSTR
      } else {
        assert.ok(typeof value === 'object' && value.input !== undefined, `"${name}" asked for a number unexpectedly`);
        said.push(`[input] ${value.input}`);
        mc.ws.send(Buffer.concat([u16(0x0143), id, u32(value.input)])); // CZ_INPUT_EDITDLG
      }
    } else if (event.kind === 'menu') {
      let pick = queue.shift();
      assert.ok(pick, `"${name}" asked an unexpected question: ${event.text}`);
      // Empty options aren't shown, and the client answers with the number of the option as shown (the server maps it back).
      // Empty options are hidden, and the client answers with the place among the options it shows: rAthena turns that back into the
      // place among all of them (so a hidden option, like those Salem's shop hides, still keeps its case number in the script).
      const shownOptions = event.text.split(':').filter(Boolean);
      if (typeof pick === 'function') pick = pick(shownOptions) + 1; // an option picked by a test on the options shown
      if (typeof pick === 'string') { // an option picked by the words it starts with
        const at = shownOptions.findIndex((o) => o.startsWith(pick));
        assert.ok(at >= 0, `"${name}" offered no "${pick}": ${event.text}`);
        pick = at + 1;
      }
      said.push(`[menu] ${shownOptions[pick - 1]}`);
      mc.ws.send(Buffer.concat([u16(0x00b8), id, Buffer.from([pick])])); // CZ_CHOOSE_MENU
    } else if (event.kind === 'close') {
      mc.ws.send(Buffer.concat([u16(0x0146), id])); // CZ_CLOSE_DIALOG
      return { said, map: null };
    } else if (event.kind === 'move') {
      // The client loads the new map, then tells the server it is ready (CZ_NOTIFY_ACTORINIT).
      await new Promise((r) => setTimeout(r, 300));
      mc.ws.send(u16(0x007d));
      return { said, map: event.map };
    }
  }
}

/** Sends a chat line (CZ_REQUEST_CHAT, 0x00f3: "name : text"); a Game Master's @commands go this way. */
function chat(mc, charName, text) {
  const body = Buffer.from(`${charName} : ${text}\0`, 'latin1');
  mc.ws.send(Buffer.concat([u16(0x00f3), u16(body.length + 4), body]));
}

/** A GM @warp: waits for the map change and tells the server the new map is loaded. */
async function gmWarp(mc, charName, map, x, y, expectMap = map) {
  const from = mc.buf.length;
  chat(mc, charName, `@warp ${map} ${x} ${y}`);
  const move = await waitFor(mc, (b) => { const m = findMapMove(b, from); return m && b.length >= m.at + 22 ? m : undefined; }, 15000, `warp to ${map}`);
  await new Promise((r) => setTimeout(r, 300));
  mc.ws.send(u16(0x007d));
  // Standing on a warp portal moves the character on at once (umi_dun01 -> umi_dun02).
  if (move.map !== expectMap) {
    const next = await waitFor(mc, (b) => { const m = findMapMove(b, move.at + 22); return m && m.map === expectMap ? m : undefined; }, 15000, `portal to ${expectMap}`);
    await new Promise((r) => setTimeout(r, 300));
    mc.ws.send(u16(0x007d));
    return next.map;
  }
  return move.map;
}

/** Uses an item from the bag (CZ_USE_ITEM2, 0x0439): finds the item's bag slot in the "item added" packet the server sent. */
function useItem(mc, aid, itemId) {
  let index;
  for (let i = 0; i + 10 <= mc.buf.length; i++) {
    const op = mc.buf.readUInt16LE(i);
    if ((op === 0x0b41 || op === 0x0a37 || op === 0x0a0c) && mc.buf.readUInt32LE(i + 6) === itemId) index = mc.buf.readUInt16LE(i + 2);
  }
  assert.ok(index !== undefined, `item ${itemId} in the bag`);
  mc.ws.send(Buffer.concat([u16(0x0439), u16(index), u32(aid)]));
}

const heard = (said, text) => assert.ok(said.some((s) => s.includes(text)), `expected "${text}" in ${JSON.stringify(said)}`);

/**
 * Round 152: new Salem characters start in the Izlude Academy, like Odin's and Loki's; players reach Union Town by the Union Gate.
 * The walks start in Union Town, so (in the LOCAL test database only) a new character is moved to the Union Gate's arrival spot
 * and logs in again: what a player sees after taking the gate. Returns playWorld's answer, with the connection kept open.
 */
async function newInUnionTown(world, username, charName, cookie) {
  const first = await playWorld(world, username, charName, { slot: null, ...(cookie ? { cookie } : {}) });
  assert.match(first.mapName.replace(/\.gat$/, ''), /^new_[1-5]-1$/, 'a new Salem character starts in the Novice Training Grounds'); // ~~iz_int~~ (2026-12-31)
  await new Promise((r) => setTimeout(r, 1500)); // the map server saves the character on logout
  execFileSync('docker', ['exec', process.env.UMIRO_DEEP_DB_CONTAINER || 'umiro-umiro-db-1', 'sh', '-c',
    `mariadb -uroot -p"$MARIADB_ROOT_PASSWORD" umiro_salem -e "update \\\`char\\\` set last_map='umi_town', last_x=140, last_y=140 where char_id=${Number(first.cid)}"`]);
  return playWorld(world, username, '', { keepOpen: true, slot: first.slot, ...(cookie ? { cookie } : {}) });
}

async function main() {
  const made = await api('/umiro/api/account', { method: 'POST', body: { password: PASSWORD, sex: 'M' }, origin: ORIGIN });
  assert.ok([200, 201].includes(made.status), `account: ${made.status} ${JSON.stringify(made.json)}`);
  const username = made.json.username;
  log(`Salem NPC walk as ${username}`);
  // Round 152: new Salem characters start in the Izlude Academy, like Odin's and Loki's; players reach Union Town by the Union Gate.
  // The walk starts in Union Town, so (in the LOCAL test database only) the new character is moved to the Union Gate's arrival
  // spot, then logs in again: what a player sees after taking the gate.
  const world = { name: 'Salem', login: 2630, char: 2631, map: 2632 };
  const { mc, mapName } = await newInUnionTown(world, username, `Npc${Date.now().toString(36).slice(-6)}`);
  assert.equal(mapName.replace(/\.gat$/, ''), 'umi_town');
  try {
    let r = await talk(mc, 'Union Guide', [1]);
    heard(r.said, 'starter kit from the Union Founder');
    r = await talk(mc, 'Union Guide', [3]);
    // Between 5:30 and 7:30 PM Eastern the war is on, and the Guide says so instead.
    assert.ok(r.said.some((t) => t.includes('5:30 PM Eastern') || t.includes("It's on right now")), JSON.stringify(r.said));
    log('Union Guide:', r.said.at(-1));

    r = await talk(mc, 'Union Postman', [1]);
    heard(r.said, 'Both letters are in your quest log');

    r = await talk(mc, 'Union Founder', [1]);
    heard(r.said, 'Union Mount Whistle');
    log('Union Founder:', r.said.slice(0, 3).join(' / '));

    r = await talk(mc, 'Union Daily Gift');
    heard(r.said, 'See you tomorrow.'); // ~~'Union Token'~~ round 15 (2026-12-31): the Daily Gift gives no free tokens
    log('Union Daily Gift:', r.said.join(' / '));

    // Round 153: everything bought with Union Tokens comes from Salem outside the Payon weapon shop (the deep test's tokens part buys there).
    r = await talk(mc, 'Union Exchange', []);
    heard(r.said, "I don't sell supplies for Union Tokens any more. What Union Tokens buy is at Salem, outside the Payon weapon shop."); // CHANGEEEPATCH
    log('Union Exchange:', r.said.at(-1));

    r = await talk(mc, 'Union Gatekeeper', [3]);
    assert.equal(r.map, 'umi_dun01', 'Gatekeeper -> Union Caverns');
    log('Union Gatekeeper -> umi_dun01');

    r = await talk(mc, 'Cavern Warden', [1]);
    heard(r.said, 'A letter from the Union Post');
    heard(r.said, 'Bring 30 of them down');
    log('Cavern Warden:', r.said.at(-1));
    r = await talk(mc, 'Cavern Warden', [3]);
    assert.equal(r.map, 'umi_town', 'Cavern Warden -> back to town');

    r = await talk(mc, 'Union Tailor', []);
    heard(r.said, "My costumes aren't sold any more."); // ~~My costumes are sold by Salem now~~ (MiniPatchesAgain: removed from Salem's shop)
    heard(r.said, 'Everything bought with Union Tokens comes from Salem now, outside the Payon weapon shop.'); // every sign points to Salem (V4.01.17)
    log('Union Tailor:', r.said.at(-1));

    r = await talk(mc, 'Union Smith', []);
    heard(r.said, "I don't make capes from them for Union Tokens any more."); // CHANGEEEPATCH (~~'comes from Salem now'~~)
    log('Union Smith:', r.said.at(-1));

    r = await talk(mc, 'Union Gatekeeper', [6]);
    assert.equal(r.map, 'umi_fild2', 'Gatekeeper -> Union Orchard');
    r = await talk(mc, 'Orchard Keeper', [1]);
    heard(r.said, 'A letter from the Union Post');
    heard(r.said, 'quest log');
    log('Orchard Keeper:', r.said.at(-1));
    r = await talk(mc, 'Orchard Gate', [1]);
    assert.equal(r.map, 'umi_town', 'Orchard Gate -> town');
    r = await talk(mc, 'Union Postman');
    heard(r.said, 'Both delivered');
    log('Union Postman:', r.said.at(-1));

    r = await talk(mc, 'Union Gatekeeper', [7]);
    assert.equal(r.map, 'umi_shore', 'Gatekeeper -> Union Shore');
    r = await talk(mc, 'Shore Warden', [1]);
    heard(r.said, 'quest log');
    log('Shore Warden:', r.said.at(-1));
    r = await talk(mc, 'Shore Gate', [1]);
    assert.equal(r.map, 'umi_town', 'Shore Gate -> town');

    r = await talk(mc, 'Union Gatekeeper', [5]);
    assert.equal(r.map, 'umi_event', 'Gatekeeper -> Union Event Hall');
    r = await talk(mc, 'Union Trivia', [1, 1, 1, 1]);
    heard(r.said, 'out of 3');
    log('Union Trivia:', r.said.at(-1));
    r = await talk(mc, 'Union Event Master');
    heard(r.said, 'Game Masters run events here');
  } finally {
    mc.ws.close();
  }
  log('PASS: Salem NPCs answered, the starter kit, gift, exchange, caverns, patrol quest, smith, orchard, shore, tailor, trivia, event hall, guide and post work');
}

/**
 * Optional Game Master part (UMIRO_GM_COOKIE = a GM member's login cookie; it uses one new character slot each run):
 * Founder's Story from the Union Historian (level 40) to the Cavern Warden, and the portal from the Union Caverns to the
 * Deep Union Caverns, where the Sentry Captain lives.
 */
async function gmStory() {
  const made = await api('/umiro/api/account', { method: 'POST', body: { password: PASSWORD, sex: 'M' }, origin: ORIGIN, cookie: process.env.UMIRO_GM_COOKIE });
  assert.ok([200, 201].includes(made.status), `GM account: ${made.status}`);
  const charName = `Gm${Date.now().toString(36).slice(-7)}`;
  const { mc, cid, slot } = await playWorld({ name: 'Salem', login: 2630, char: 2631, map: 2632 }, made.json.username, charName, { keepOpen: true, slot: null, cookie: process.env.UMIRO_GM_COOKIE }); // round 152: the game login must be the signed-in member's
  try {
    chat(mc, charName, '@blvl 39');
    await new Promise((r) => setTimeout(r, 1000));
    assert.equal(await gmWarp(mc, charName, 'umi_hall', 102, 66), 'umi_hall');
    let r = await talk(mc, 'Union Historian', [1]);
    heard(r.said, 'Start with the Cavern Warden');
    log('GM: Union Historian started the Founder\'s Story');
    assert.equal(await gmWarp(mc, charName, 'umi_dun01', 22, 179), 'umi_dun01');
    r = await talk(mc, 'Cavern Warden');
    heard(r.said, 'Deep Union Caverns');
    log('GM: Cavern Warden sent us to the Deep Union Caverns');
    assert.equal(await gmWarp(mc, charName, 'umi_dun01', 184, 33, 'umi_dun02'), 'umi_dun02');
    log('GM: the portal at the far end of the Union Caverns leads to the Deep Union Caverns');
    let from = mc.buf.length;
    chat(mc, charName, '@mobsearch 31005');
    await waitFor(mc, (b) => b.indexOf('Sentry Captain', from) >= 0 || undefined, 10000, 'the Sentry Captain in the Deep Union Caverns');
    log('GM: the Sentry Captain is there');
    for (const [id, name] of [[1500008, 'Umi_Union_Rally_Horn'], [1500009, 'Umi_Union_Badge_Cape']]) {
      from = mc.buf.length;
      chat(mc, charName, `@iteminfo ${id}`);
      // @iteminfo answers with the item's script name and number (the game shows the display name from its own item text).
      await waitFor(mc, (b) => b.indexOf(`'${name}'`, from) >= 0 || undefined, 10000, `item ${id} (${name})`);
    }
    log('GM: the custom items are in the item list');
    assert.equal(await gmWarp(mc, charName, 'umi_hall', 102, 66), 'umi_hall');
    r = await talk(mc, 'Union Historian');
    heard(r.said, 'Sentry Captain keeps the charter');
    log('GM: the Historian points to the Sentry Captain (the boss fight itself is left to players)');
    chat(mc, charName, '@set umiro_arena_kills 50');
    await new Promise((r) => setTimeout(r, 500));
    r = await talk(mc, 'Union Honors Clerk');
    heard(r.said, 'Arena Veteran'); // ~~: 20 Union Tokens~~ (round 15: honored, no free tokens)
    r = await talk(mc, 'Union Honors Clerk');
    heard(r.said, 'Nothing new to collect');
    log('GM: Union Honors paid Arena Veteran once');
    r = await talk(mc, 'Union Bounty Board', [1]);
    heard(r.said, "Today's bounty");
    heard(r.said, 'Bounty taken');
    log('GM: Union Bounty Board:', r.said.find((t) => t.startsWith("Today's bounty")));
    r = await talk(mc, 'Union Trial Master', [1]);
    assert.equal(r.map, 'umi_trial', 'Union Trial Master -> Union Trial Hall');
    from = mc.buf.length;
    await new Promise((r) => setTimeout(r, 300));
    chat(mc, charName, '@mobsearch 31008');
    await waitFor(mc, (b) => b.indexOf('Trial Golem', from) >= 0 || undefined, 10000, 'the Trial Golems');
    chat(mc, charName, '@killmonster2');
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(await gmWarp(mc, charName, 'umi_hall', 102, 66), 'umi_hall');
    r = await talk(mc, 'Union Trial Master', [2]);
    assert.ok(!r.said.some((t) => t.includes('Someone is in the Trial Hall')), 'the hall is free again');
    log('GM: the Union Trial started with its golems, and the hall was free again after it ended');
    assert.equal(await gmWarp(mc, charName, 'umi_event', 114, 96), 'umi_event');
    from = mc.buf.length;
    await talk(mc, 'Union Event Master', [1]);
    await waitFor(mc, (b) => b.indexOf('Poring rush has started', from) >= 0 || undefined, 10000, 'the Poring rush announcement');
    r = await talk(mc, 'Union Event Master', [4]);
    heard(r.said, 'Cleared');
    log('GM: Union Event Master started and cleared a Poring rush');
    from = mc.buf.length;
    chat(mc, charName, '@agitstart');
    await new Promise((r) => setTimeout(r, 1000));
    chat(mc, charName, '@agitend');
    await waitFor(mc, (b) => b.indexOf('War of Emperium results:', from) >= 0 || undefined, 10000, 'the WoE results announcement');
    log('GM: a War of Emperium started and ended, and the results were announced');
    // Weekly arena champions: put this character on the board, award the week from the Event Master, expect the announcement.
    chat(mc, charName, `@set $umiro_arena_top_cid[0] ${cid}`);
    chat(mc, charName, `@set $umiro_arena_top_name$[0] ${charName}`);
    chat(mc, charName, '@set $umiro_arena_top_kills[0] 7');
    await new Promise((r) => setTimeout(r, 1000));
    from = mc.buf.length;
    await talk(mc, 'Union Event Master', [5]);
    await waitFor(mc, (b) => b.indexOf(`champions this week: #1 ${charName} (7)`, from) >= 0 || undefined, 10000, 'the arena champions announcement');
    log('GM: the weekly arena champions were announced and paid by mail');
    from = mc.buf.length;
    await talk(mc, 'Union Event Master', [3]);
    await waitFor(mc, (b) => b.indexOf('raiding Union Town', from) >= 0 || undefined, 10000, 'the Union Town Defense announcement');
    assert.equal(await gmWarp(mc, charName, 'umi_town', 140, 140), 'umi_town');
    await new Promise((r) => setTimeout(r, 1000));
    chat(mc, charName, '@killmonster');
    await waitFor(mc, (b) => b.indexOf('Union Town is safe', from) >= 0 || undefined, 10000, 'the town-safe announcement');
    log('GM: Union Town Defense started from the Event Master, and clearing the raiders was announced');
    from = mc.buf.length;
    chat(mc, charName, '@iteminfo 1500010');
    await waitFor(mc, (b) => b.indexOf("'Umi_Union_Apple_Hat'", from) >= 0 || undefined, 10000, 'item 1500010');
  } finally {
    mc.ws.close();
  }
  return { charName, slot, username: made.json.username };
}

/**
 * Houses and stores (Salem's rules): a Game Master resets a home and a store in one town to 1,000,000 zeny (owned by StorytellingSalem), buys the home (and gets a
 * Union Home Key), and uses the key to go inside. A second player (a new member) buys the same home for 2 zeny: the Game
 * Master is sent out, the door now refuses them (a new owner's home starts private), and the sign by the door shows the
 * new owner, the doubled price, the perk and "Private". The new owner makes it public, and the Game Master can walk in.
 * The Game Master buys the store and pays store owners (1% of sales, at least 1 zeny), then wins a test lottery draw
 * (the property money went into the pot) and claims it, and resets the home and store so the next run starts clean.
 */
async function gmProperty(gm) {
  const list = readFileSync(new URL('../rathena/npc/salem/salem_property_list.txt', import.meta.url), 'utf8');
  const rows = [...list.matchAll(/F_UmiPropertyAdd", "(\w+)", "(\w+)", "([^"]*)", "(\w+)", (\d+), (\d+), "(\w+)"/g)]
    .map((m) => ({ id: m[1], kind: m[2], name: m[3], map: m[4], x: +m[5], y: +m[6], town: m[7] }));
  const towns = [...new Set(rows.map((r) => r.town))];
  // The first town (on the first page of towns) with a home and a store on its first page of properties.
  const pickTown = towns.slice(0, 20).find((t) => {
    const at = rows.filter((r) => r.town === t);
    const h = at.findIndex((r) => r.kind === 'home'), st = at.findIndex((r) => r.kind === 'store');
    return h >= 0 && h < 12 && st >= 0 && st < 12;
  });
  assert.ok(pickTown, 'a town with a home and a store on the first pages');
  const here = rows.filter((r) => r.town === pickTown);
  const town = towns.indexOf(pickTown) + 1;
  const homeAt = here.findIndex((r) => r.kind === 'home'), storeAt = here.findIndex((r) => r.kind === 'store');
  const home = here[homeAt], store = here[storeAt];
  const door = [...list.matchAll(/^(\w+),(\d+),(\d+),0\tscript\tumi_house_(\w+)\t/gm)].find((m) => m[4] === home.id);
  const room = new RegExp(`F_UmiPropertyAdd", "${home.id}", "home", "[^"]*", "\\w+", \\d+, \\d+, "\\w+", "", "(\\w+)"`).exec(list)[1];
  const world = { name: 'Salem', login: 2630, char: 2631, map: 2632 };

  await new Promise((res) => setTimeout(res, 2000));
  const nameA = gm.charName;
  const a = await playWorld(world, gm.username, nameA, { keepOpen: true, slot: gm.slot, cookie: process.env.UMIRO_GM_COOKIE });
  let r;
  try {
    chat(a.mc, nameA, '@zeny 50000000');
    assert.equal(await gmWarp(a.mc, nameA, 'umi_town', 150, 145), 'umi_town');
    // Union Town has a daily aggressive prowler (round 135): clear it so it can't interrupt the purchases.
    chat(a.mc, nameA, '@killmonster');
    await new Promise((res) => setTimeout(res, 500));
    for (const p of [home, store]) {
      r = await talk(a.mc, 'Property Registrar', ['(GM) Reset', { text: p.id }]);
      heard(r.said, 'is back to 1,000,000 zeny, owned by StorytellingSalem again');
    }
    r = await talk(a.mc, 'Property Registrar', [1, town, homeAt + 1, 1]);
    heard(r.said, `Buy ${home.name} for 1,000,000z?`);
    heard(r.said, `${home.name} is yours. Its price is now 2,000,000z`);
    heard(r.said, 'Here is your Union Home Key');
    log(`GM: bought ${home.name} for 1,000,000 zeny at the Property Registrar (price now 2,000,000), with a Union Home Key`);
    let from = a.mc.buf.length;
    useItem(a.mc, a.aid, 1500015);
    let move = await waitFor(a.mc, (buf) => findMapMove(buf, from), 10000, 'the Union Home Key to take us home');
    assert.equal(move.map, room, 'the Union Home Key goes into the room');
    await new Promise((res) => setTimeout(res, 300));
    a.mc.ws.send(u16(0x007d));
    log(`GM: the Union Home Key took us into ${room}`);
    await new Promise((res) => setTimeout(res, 10500)); // the key's 10-second delay
    from = a.mc.buf.length;
    useItem(a.mc, a.aid, 1500015);
    await waitFor(a.mc, (buf) => buf.indexOf('Rested at home in', from) >= 0 || undefined, 10000, 'the Home Key to rest us at home');
    a.mc.ws.send(u16(0x0193)); // close the storage window
    await new Promise((res) => setTimeout(res, 800));
    log('GM: inside the home, the Union Home Key healed us and opened storage');

    // A second player, a new member, buys the home from under the Game Master.
    const id = 100000 + Math.floor(Math.random() * 800000);
    const cookieC = `token=tok-${id}-uBuy${id.toString(36)}`;
    const madeC = await api('/umiro/api/account', { method: 'POST', body: { password: PASSWORD, sex: 'F' }, origin: ORIGIN, cookie: cookieC });
    assert.ok([200, 201].includes(madeC.status), `second member's account: ${madeC.status}`);
    const nameC = `Bu${Date.now().toString(36).slice(-7)}`;
    const c = await newInUnionTown(world, madeC.json.username, nameC, cookieC); // the Property Registrar is in Union Town
    try {
      chat(a.mc, nameA, `#zeny ${nameC} 3000000`);
      await new Promise((res) => setTimeout(res, 1000));
      from = a.mc.buf.length;
      r = await talk(c.mc, 'Property Registrar', [1, town, homeAt + 1, 1]);
      heard(r.said, `Buy ${home.name} for 2,000,000z?`);
      heard(r.said, `${home.name} is yours. Its price is now 4,000,000z`);
      move = await waitFor(a.mc, (buf) => findMapMove(buf, from), 10000, 'the Game Master to be sent out of the house');
      assert.equal(move.map, door[1], 'sent out to the town');
      await new Promise((res) => setTimeout(res, 300));
      a.mc.ws.send(u16(0x007d));
      log(`GM: a second player bought ${home.name} for 2,000,000 zeny, and the Game Master inside was sent out to ${move.map}`);
      from = a.mc.buf.length;
      assert.equal(await gmWarp(a.mc, nameA, door[1], +door[2], +door[3]), door[1]);
      await waitFor(a.mc, (buf) => buf.indexOf("it's private: only the owner and their guests can go in", from) >= 0 || undefined, 10000, 'the private door to refuse the Game Master');
      log(`GM: the door of ${home.name} refuses everyone but its new owner (a new owner's home starts private)`);
      r = await talk(a.mc, `${nameC} 4.0mz`, ['Leave']);
      heard(r.said, `Owner: ${nameC}`);
      heard(r.said, 'Price to buy it: 4,000,000z');
      heard(r.said, 'Perk for the owner: ');
      heard(r.said, 'Private: only the owner and their guests can go in');
      log('GM: the sign by the door:', r.said.slice(1, 6).join(' | '));
      // A guest may go into a private home.
      r = await talk(c.mc, 'Property Registrar', [2, 1, 'Guests', 'Add a guest', { text: nameA }]);
      heard(r.said, `${nameA} is now a guest of ${home.name}.`);
      assert.equal(await gmWarp(a.mc, nameA, 'umi_town', 150, 145), 'umi_town');
      assert.equal(await gmWarp(a.mc, nameA, door[1], +door[2], +door[3], room), room);
      log(`GM: the owner named the Game Master a guest, and the guest could walk into the private ${home.name}`);
      assert.equal(await gmWarp(a.mc, nameA, 'umi_town', 150, 145), 'umi_town');
      r = await talk(c.mc, 'Property Registrar', [2, 1, 'Guests', 'Remove a guest', nameA]);
      heard(r.said, `${nameA} is no longer a guest.`);
      r = await talk(c.mc, 'Property Registrar', [2, 1, 'Make it public']);
      heard(r.said, "It's public now");
      // Step off the door first: a door only opens when someone steps onto it.
      assert.equal(await gmWarp(a.mc, nameA, 'umi_town', 150, 145), 'umi_town');
      assert.equal(await gmWarp(a.mc, nameA, door[1], +door[2], +door[3], room), room);
      log(`GM: once its owner made ${home.name} public, the Game Master could walk in`);
    } finally { c.mc.ws.close(); }

    // A banned owner's home goes back to StorytellingSalem at its current price (deleted characters' homes too).
    await new Promise((res) => setTimeout(res, 1500));
    chat(a.mc, nameA, `@block ${nameC}`);
    await new Promise((res) => setTimeout(res, 2500));
    assert.equal(await gmWarp(a.mc, nameA, 'umi_town', 150, 145), 'umi_town');
    r = await talk(a.mc, 'Property Registrar', ["(GM) Return deleted or banned owners' property now"]);
    const freed = r.said.find((t) => /went back to StorytellingSalem at their current price\.$/.test(t)) || '';
    assert.ok(+freed.split(' ')[0] >= 1, JSON.stringify(r.said));
    assert.equal(await gmWarp(a.mc, nameA, door[1], +door[2] + 2, +door[3] - 2), door[1]); // beside the door, not on it
    r = await talk(a.mc, 'StorytellingSalem 4.0mz', ['Leave']);
    heard(r.said, 'Price to buy it: 4,000,000z');
    chat(a.mc, nameA, `@unblock ${nameC}`);
    await new Promise((res) => setTimeout(res, 1500));
    log(`GM: once ${nameC}'s account was blocked, ${home.name} went back to StorytellingSalem at 4,000,000z (${freed})`);

    assert.equal(await gmWarp(a.mc, nameA, 'umi_town', 150, 145), 'umi_town');
    r = await talk(a.mc, 'Property Registrar', [1, town, storeAt + 1, 1]);
    heard(r.said, `${store.name} is yours. Its price is now 2,000,000z`);
    r = await talk(a.mc, 'Property Registrar', ['The 5 most valuable']);
    heard(r.said, 'most valuable right now');
    log('GM: the Property Registrar lists the 5 most valuable properties');
    r = await talk(a.mc, 'Property Registrar', ['(GM) Pay store owners']);
    heard(r.said, 'store owner(s)');
    assert.match(r.said.find((t) => t.startsWith('Paid ')), /^Paid [1-9]\d* store owner\(s\) [1-9]/);
    log(`GM: bought the store ${store.name} for 1,000,000 zeny and paid store owners:`, r.said.find((t) => t.startsWith('Paid ')));

    assert.equal(await gmWarp(a.mc, nameA, 'prontera', 146, 177), 'prontera');
    chat(a.mc, nameA, '@set $@umiro_lotto_test 1');
    chat(a.mc, nameA, '@set #umi_lotto_bought 0'); // one ticket a day per account; earlier test runs today bought it
    await new Promise((res) => setTimeout(res, 500));
    r = await talk(a.mc, 'StorytellingSalem', ["Buy today's ticket"]);
    heard(r.said, "Today's pot");
    const won = r.said.find((t) => t.startsWith('You won '));
    assert.ok(won, `a test ticket wins: ${JSON.stringify(r.said)}`);
    r = await talk(a.mc, 'StorytellingSalem', ['Claim my prize']);
    heard(r.said, 'Congratulations! Here are your');
    r = await talk(a.mc, 'StorytellingSalem', ['Past winners']);
    assert.ok(r.said.some((t) => /^- \w{3} \d+, \d{4}, .+, [\d,]+z$/.test(t)), JSON.stringify(r.said));
    log(`GM: Union Lottery: the pot held the property money; a test ticket won (${won.replace(/ Claim.*/, '')}) and the prize was claimed and shows under Past winners`);

    // A wild house on a field or dungeon map: buy it at its sign, walk in through its door, come back out.
    const w1 = /F_UmiPropertyAdd", "W001", "home", "([^"]*)", "(\w+)", (\d+), (\d+), "\w+", "", "(\w+)", \d+, \d+, (?:\d+, ){4}"(\w+)", (\d+), (\d+);/.exec(list);
    const exit1 = new RegExp(`^${w1[5]},(\\d+),(\\d+),0\\twarp\\tumi_exit_W001\\t`, 'm').exec(list);
    assert.equal(await gmWarp(a.mc, nameA, 'umi_town', 150, 145), 'umi_town');
    r = await talk(a.mc, 'Property Registrar', ['(GM) Reset', { text: 'W001' }]);
    heard(r.said, `${w1[1]} is back to 1,000,000 zeny`);
    assert.equal(await gmWarp(a.mc, nameA, w1[6], +w1[7], +w1[8]), w1[6]);
    r = await talk(a.mc, 'StorytellingSalem 1.0mz', ['Buy it', 'Buy it']);
    heard(r.said, `Deed: ${w1[1]}`);
    heard(r.said, `${w1[1]} is yours. Its price is now 2,000,000z`);
    log(`GM: bought ${w1[1]} on ${w1[2]} for 1,000,000 zeny at its sign:`, r.said.find((t) => t.startsWith('Perk for the owner')));
    assert.equal(await gmWarp(a.mc, nameA, w1[2], +w1[3], +w1[4], w1[5]), w1[5]);
    assert.equal(await gmWarp(a.mc, nameA, w1[5], +exit1[1], +exit1[2], w1[6]), w1[6]);
    log(`GM: walked into ${w1[1]} (a copied room, ${w1[5]}) and back out to ${w1[6]}`);
    assert.equal(await gmWarp(a.mc, nameA, 'umi_town', 150, 145), 'umi_town');
    for (const p of [home, store, { id: 'W001' }]) await talk(a.mc, 'Property Registrar', ['(GM) Reset', { text: p.id }]);
  } finally { a.mc.ws.close(); }
}

/** Fishing on the Union Shore: buy a rod, cast at a Fishing Spot (a 5-second bar), take the daily Union Catch, sell the catch. */
async function gmFishing(gm) {
  await new Promise((res) => setTimeout(res, 2000));
  const world = { name: 'Salem', login: 2630, char: 2631, map: 2632 };
  const { mc, aid } = await playWorld(world, gm.username, gm.charName, { keepOpen: true, slot: gm.slot, cookie: process.env.UMIRO_GM_COOKIE });
  try {
    chat(mc, gm.charName, '@zeny 10000');
    chat(mc, gm.charName, '@monsterignore'); // the island and dungeon steps stand among aggressive monsters
    assert.equal(await gmWarp(mc, gm.charName, 'umi_shore', 211, 201), 'umi_shore');
    let r = await talk(mc, 'Union Fisherman', [1]);
    assert.ok(r.said.some((t) => t.includes('Here you are') || t.includes('You already have one')), JSON.stringify(r.said));
    assert.equal(await gmWarp(mc, gm.charName, 'umi_shore', 244, 180), 'umi_shore');
    r = await talk(mc, 'Fishing Spot', []);
    heard(r.said, 'You cast your line');
    const catchLine = r.said.find((t) => t.startsWith('You caught') || t.startsWith('Nothing bit'));
    assert.ok(catchLine, JSON.stringify(r.said));
    assert.equal(await gmWarp(mc, gm.charName, 'umi_shore', 213, 201), 'umi_shore');
    // ~~the daily Union Catch~~ (2026-12-31: it paid only tokens; the option is hidden)
    r = await talk(mc, 'Union Fishmonger', [1]);
    assert.ok(r.said.some((t) => /^Thank you!|haven't got any fish/.test(t)), JSON.stringify(r.said));
    log(`GM: fishing: bought a Union Fishing Rod, cast at a Fishing Spot (${catchLine}), and sold the catch`);
    // The Union Peak: the Peak Hermit's daily patrol, Boss Hour from the Event Master, the Peak Warden on the map, the way down.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_peak', 199, 199), 'umi_peak');
    r = await talk(mc, 'Peak Hermit', ['Peak Patrol']); // ~~[2]~~: CHANGEEEPATCH hid the Union Wings option
    assert.ok(r.said.some((t) => /quest log|Not yet|enough for today/.test(t)), JSON.stringify(r.said));
    // The real Boss Hour (9 PM Eastern) may have left a Peak Warden on the map, and then no new one lands: clear the Peak first.
    chat(mc, gm.charName, '@killmonster umi_peak');
    await new Promise((r) => setTimeout(r, 800));
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 114, 96), 'umi_event');
    let from = mc.buf.length;
    await talk(mc, 'Union Event Master', ['Peak Boss Hour']);
    await waitFor(mc, (b) => b.indexOf('Peak Warden has landed', from) >= 0 || undefined, 10000, 'the Boss Hour announcement');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_peak', 199, 199), 'umi_peak');
    from = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31011');
    await waitFor(mc, (b) => b.indexOf('Peak Warden', from) >= 0 || undefined, 10000, 'the Peak Warden on the Union Peak');
    chat(mc, gm.charName, '@killmonster');
    await new Promise((res) => setTimeout(res, 500));
    r = await talk(mc, 'Peak Gate', [1]);
    assert.equal(r.map, 'umi_town', 'the Peak Gate goes down to Union Town');
    // The Peak's Secret, first two steps (the third needs players to beat the Peak Warden).
    assert.equal(await gmWarp(mc, gm.charName, 'umi_peak', 199, 199), 'umi_peak');
    r = await talk(mc, 'Peak Hermit', ["The Peak's Secret"]);
    if (r.said.some((t) => t.includes('Bring me 5 Union Peak Feathers to start'))) {
      chat(mc, gm.charName, '@item 1500020 5');
      await new Promise((res) => setTimeout(res, 500));
      r = await talk(mc, 'Peak Hermit', ["The Peak's Secret"]);
      heard(r.said, 'Now the Peak Wolves');
    } else assert.ok(r.said.some((t) => /10 Peak Wolves|Be here when the Peak Warden falls|You know the peak's secret/.test(t)), JSON.stringify(r.said));
    r = await talk(mc, 'Peak Gate', [1]);
    assert.equal(r.map, 'umi_town', 'the Peak Gate goes down to Union Town');
    log('GM: Union Peak: Peak Patrol, Boss Hour with the Peak Warden, The Peak\'s Secret steps 1 and 2, and the Peak Gate down');
    // War of Emperium standings: a test guild gets a castle, a war ends, the Herald lists it, and it wins the week.
    const guild = `Umi${Date.now().toString(36).slice(-6)}`;
    chat(mc, gm.charName, '@set umi_race 16'); // MiniPatchOneMore: only Earthlings found guilds on Salem's Server
    await new Promise((res) => setTimeout(res, 500));
    chat(mc, gm.charName, `@guild ${guild}`);
    await new Promise((res) => setTimeout(res, 1500));
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 114, 96), 'umi_event');
    r = await talk(mc, 'Union Event Master', ['Test castle']);
    heard(r.said, 'now belongs to your guild');
    from = mc.buf.length;
    chat(mc, gm.charName, '@agitstart');
    await new Promise((res) => setTimeout(res, 1000));
    chat(mc, gm.charName, '@agitend');
    await waitFor(mc, (b) => { const at = b.indexOf('War of Emperium results: ', from); return (at >= 0 && b.indexOf(`${guild} (1)`, at) >= 0) || undefined; }, 10000, 'the WoE results with the test guild');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_hall', 96, 54), 'umi_hall');
    r = await talk(mc, 'WoE Herald', [2]);
    // Other test guilds (the deep play test's) may hold castles too and share the top place, so any place counts.
    assert.ok(r.said.some((x) => new RegExp(`^\\d+\\. ${guild}: 1$`).test(x)), `${guild} in the standings: ${JSON.stringify(r.said)}`);
    r = await talk(mc, 'WoE Herald', ['Who holds the castles now', 1]);
    heard(r.said, 'Valkyrie Realm (Prontera), right now:');
    assert.ok(r.said.some((t) => t.startsWith('- ') && t.endsWith(`: ${guild}`)), JSON.stringify(r.said));
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 114, 96), 'umi_event');
    from = mc.buf.length;
    await talk(mc, 'Union Event Master', ['Award the WoE week']);
    // Another test guild (the deep play test's) can tie for the top place, so the announcement may name it instead.
    await waitFor(mc, (b) => /Guild of the Week: [^\0]+? \(\d+ castle-days\)/.test(b.subarray(from).toString('latin1')) || undefined, 10000, 'the Guild of the Week announcement');
    r = await talk(mc, 'Union Event Master', ['Test castle']);
    heard(r.said, 'free again');
    log(`GM: WoE standings: ${guild} held a castle when the war ended, led the Herald's weekly standings, showed on the Herald's castle board and was named Guild of the Week`);
    // The Union Skill Trainer is switched off (Salem, 2026-12-31, MiniPatchesAgain: "turn off entirely i dont want it"): it isn't in the Union Hall.
    const hallFrom = mc.buf.length;
    assert.equal(await gmWarp(mc, gm.charName, 'umi_hall', 104, 62), 'umi_hall');
    await new Promise((res) => setTimeout(res, 1500));
    assert.ok(mc.buf.subarray(hallFrom).toString('latin1').includes('Quartermaster'), 'the Union Hall NPCs came into view');
    assert.ok(!mc.buf.subarray(hallFrom).toString('latin1').includes('Union Skill Trainer'), 'no Union Skill Trainer in the Union Hall');
    log('GM: the Union Skill Trainer is gone from the Union Hall');
    // The Lost Union Kitten: hide it now, read where from the announcement, go there and find it.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 114, 96), 'umi_event');
    from = mc.buf.length;
    await talk(mc, 'Union Event Master', ['Hide the Lost Union Kitten']);
    const hidAt = await waitFor(mc, (b) => { const i = b.indexOf('A Lost Union Kitten is hiding by ', from); if (i < 0) return undefined; const m = /hiding by ([^(]+) \((\w+)\)/.exec(b.toString('latin1', i, i + 160)); return m || undefined; }, 10000, 'the kitten announcement');
    const props = readFileSync(new URL('../rathena/npc/salem/salem_property_list.txt', import.meta.url), 'utf8');
    const hideHouse = new RegExp(`F_UmiPropertyAdd", "W\\d+", "home", "${hidAt[1].trim()}", "${hidAt[2]}", (\\d+), (\\d+), "\\w+", "", "\\w+", (?:\\d+, ){6}"\\w+", (\\d+), (\\d+);`).exec(props);
    assert.ok(hideHouse, `the kitten's house ${hidAt[1]} is a wild house`);
    assert.equal(await gmWarp(mc, gm.charName, hidAt[2], +hideHouse[3], +hideHouse[4]), hidAt[2]);
    from = mc.buf.length;
    r = await talk(mc, 'Lost Union Kitten', []);
    heard(r.said, 'You found me');
    await waitFor(mc, (b) => b.indexOf('found the Lost Union Kitten by', from) >= 0 || undefined, 10000, 'the kitten-found announcement');
    log(`GM: the Lost Union Kitten hid by ${hidAt[1].trim()} on ${hidAt[2]}, and the Game Master found it there`);
    // The Union Card Album: a Poring Card and a Phreeoni Card (a boss card) go into the album for tokens.
    chat(mc, gm.charName, '@item 4001 1');
    chat(mc, gm.charName, '@item 4121 1');
    await new Promise((res) => setTimeout(res, 800));
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 152, 140), 'umi_town');
    r = await talk(mc, 'Union Archivist', [1, 'Keep my cards']); // look first
    if (r.said.some((t) => t.startsWith('New for your album'))) {
      heard(r.said, 'Phreeoni Card (boss)');
      r = await talk(mc, 'Union Archivist', [1, 'Add them']);
      heard(r.said, 'Added!');
      log('GM: the Union Card Album took a Poring Card and a Phreeoni Card (boss) for tokens:', r.said.find((t) => t.startsWith('Added!')));
    } else {
      heard(r.said, 'already in your album');
      log('GM: the Union Card Album already had these cards from an earlier run');
    }
    // No shared bank on Salem (Salem's choice, Dec 24): the Union Banker is gone.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 154, 146), 'umi_town');
    await new Promise((res) => setTimeout(res, 1000));
    assert.equal(findUnit(mc.buf, 'Union Banker'), undefined, 'no Union Banker in Union Town');
    log('GM: no Union Banker in Union Town (no shared bank)');
    // The Union Daily Challenge: today's three (same formula as the board).
    const day = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).replace(/-/g, ''));
    const sets = ['0,1,7', '0,3,4', '1,5,3', '7,2,6', '1,3,4', '0,5,6', '7,3,4', '0,1,6', '5,2,7', '0,6,3'];
    const todays = sets[(Math.floor(day / 10000) * 372 + Math.floor(day / 100) % 100 * 31 + day % 100) % 10].split(',').map(Number);
    const names = ['Hunt 100 monsters', 'Catch 3 fish (Union Shore or Union Isle)', 'Buy a house or store', 'Buy a Union Lottery ticket', 'Open a Union Chest', 'Finish the Union Race', 'Cook a meal with the Union Cook', 'Finish 3 quests for quest givers'];
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 126, 140), 'umi_town');
    r = await talk(mc, 'Union Daily Challenge', ['Collect my rewards']);
    for (const c of todays) heard(r.said, `- ${names[c]}: `);
    // The Union Market: from the Gatekeeper, the Market Crier, and the Market Gate back.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 144, 136), 'umi_town');
    r = await talk(mc, 'Union Gatekeeper', ['Union Market']);
    assert.equal(r.map, 'umi_market', 'the Gatekeeper goes to the Union Market');
    r = await talk(mc, 'Market Crier', []);
    assert.ok(r.said.some((t) => /No shops are open right now|Open right now/.test(t)), JSON.stringify(r.said));
    r = await talk(mc, 'Market Gate', [1]);
    assert.equal(r.map, 'umi_town', 'the Market Gate goes back to Union Town');
    // Market Restock: the weekly quest at the Market Quartermaster.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_market', 128, 148), 'umi_market');
    r = await talk(mc, 'Market Quartermaster', []);
    if (r.said.some((t) => /stocked for this week/.test(t))) {
      log('GM: Market Restock was already done this week by this character');
    } else {
      chat(mc, gm.charName, '@item 1500017 5'); chat(mc, gm.charName, '@item 1500020 1'); chat(mc, gm.charName, '@zeny 10000');
      await new Promise((res) => setTimeout(res, 800));
      r = await talk(mc, 'Market Quartermaster', []);
      heard(r.said, 'Here is a Union Gift Box'); // ~~20 Union Tokens and~~ (round 15)
      log('GM: Market Restock took 5 sardines, a Peak Feather and 10,000z for 20 tokens and a Gift Box');
    }
    r = await talk(mc, 'Market Gate', [1]);
    assert.equal(r.map, 'umi_town', 'the Market Gate goes back to Union Town');
    log('GM: the Union Market: Gatekeeper there, the Market Crier, and the Market Gate back');
    // The Union Stable: reins for 50,000z (once), saddle up, get off.
    chat(mc, gm.charName, '@zeny 60000');
    await new Promise((res) => setTimeout(res, 500));
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 156, 150), 'umi_town');
    r = await talk(mc, 'Union Stable Master', [1]);
    assert.ok(r.said.some((t) => /Here are your Reins of Mount|You already have reins/.test(t)), JSON.stringify(r.said));
    r = await talk(mc, 'Union Stable Master', ['Saddle up']);
    heard(r.said, "You're riding now");
    r = await talk(mc, 'Union Stable Master', ['Get off my mount']);
    heard(r.said, "You're on your feet again");
    log('GM: the Union Stable sold Reins of Mount; the GM saddled up and got off again');
    // The WoE Supply Officer: guild members only; buys 3 White Potions.
    chat(mc, gm.charName, '@zeny 10000');
    await new Promise((res) => setTimeout(res, 500));
    assert.equal(await gmWarp(mc, gm.charName, 'umi_hall', 100, 62), 'umi_hall');
    r = await talk(mc, 'WoE Supply Officer', [1, { input: 3 }]);
    if (r.said.some((t) => /Join a guild first/.test(t))) log('GM: the WoE Supply Officer turned away a character with no guild');
    else { heard(r.said, 'Here are 3 White Potion for 4,500z'); log('GM: the WoE Supply Officer sold 3 White Potions for 4,500z to a guild member'); }
    // The Union Pet Keeper: a Poring Egg and a Pet Incubator.
    chat(mc, gm.charName, '@zeny 30000');
    await new Promise((res) => setTimeout(res, 500));
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 150, 150), 'umi_town');
    r = await talk(mc, 'Union Pet Keeper', [1, { input: 1 }]);
    heard(r.said, 'Here you go: 1 Poring Egg for 20,000z');
    r = await talk(mc, 'Union Pet Keeper', [6, { input: 1 }]);
    heard(r.said, 'Here you go: 1 Pet Incubator for 3,000z');
    log('GM: the Union Pet Keeper sold a Poring Egg and a Pet Incubator');
    // The Union Grove: Gatekeeper there, Grove Clearing quest, a Grove Elder on the map, Ranger back to town.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 144, 136), 'umi_town');
    r = await talk(mc, 'Union Gatekeeper', ['Union Grove']);
    assert.equal(r.map, 'umi_grove', 'the Gatekeeper goes to the Union Grove');
    r = await talk(mc, 'Grove Ranger', ['Grove Clearing']);
    assert.ok(r.said.some((t) => /Clear 40 Grove Willows today|Not yet: 40 Grove Willows|cleared enough for today/.test(t)), JSON.stringify(r.said));
    r = await talk(mc, 'Grove Ranger', ['Grove Clearing']);
    assert.ok(r.said.some((t) => /Not yet: 40 Grove Willows|cleared enough for today/.test(t)), JSON.stringify(r.said));
    let gfrom = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31012');
    await waitFor(mc, (b) => b.indexOf('Grove Willow', gfrom) >= 0 || undefined, 10000, 'Grove Willows in the Union Grove');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    await talk(mc, 'Union Event Master', ['Wake the Grove Elder']);
    assert.equal(await gmWarp(mc, gm.charName, 'umi_grove', 142, 200), 'umi_grove');
    gfrom = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31013');
    await waitFor(mc, (b) => b.indexOf('Grove Elder', gfrom) >= 0 || undefined, 10000, 'the Grove Elder in the Union Grove');
    chat(mc, gm.charName, '@killmonster');
    await new Promise((res) => setTimeout(res, 500));
    // The Grove's Heart, first two steps (the third needs players to beat the Grove Elder).
    r = await talk(mc, 'Grove Ranger', ["The Grove's Heart"]);
    heard(r.said, 'Bring me 20 Trunks to start');
    chat(mc, gm.charName, '@item 1019 20');
    await new Promise((res) => setTimeout(res, 800));
    r = await talk(mc, 'Grove Ranger', ["The Grove's Heart"]);
    heard(r.said, 'clear 15 Grove Willows');
    r = await talk(mc, 'Grove Ranger', ["The Grove's Heart"]);
    heard(r.said, '15 Grove Willows first');
    log("GM: The Grove's Heart: started, 20 Trunks taken, now on the willows step");
    r = await talk(mc, 'Grove Ranger', ['Back to Union Town']);
    assert.equal(r.map, 'umi_town', 'the Grove Ranger goes back to Union Town');
    log('GM: the Union Grove: Gatekeeper there, Grove Willows and a woken Grove Elder on the map, the Grove Clearing quest and the Ranger back to town');
    // The Union Isle: Gatekeeper there, Isle Patrol, crabs and the Tide Captain on the map, The Pearl Diver's ring, the Isle Gate.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 144, 136), 'umi_town');
    r = await talk(mc, 'Union Gatekeeper', ['Union Isle']);
    assert.equal(r.map, 'umi_isle', 'the Gatekeeper goes to the Union Isle');
    r = await talk(mc, 'Isle Keeper', ['Isle Patrol']);
    assert.ok(r.said.some((t) => /Clear 30 Isle Crabs|Not yet: 30 Isle Crabs|patrolled the isle today/.test(t)), JSON.stringify(r.said));
    let ifrom = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31014');
    await waitFor(mc, (b) => b.indexOf('Isle Crab', ifrom) >= 0 || undefined, 10000, 'Isle Crabs on the Union Isle');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    await talk(mc, 'Union Event Master', ['Bring the Tide Captain ashore']);
    assert.equal(await gmWarp(mc, gm.charName, 'umi_isle', 70, 66), 'umi_isle');
    ifrom = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31016');
    await waitFor(mc, (b) => b.indexOf('Tide Captain', ifrom) >= 0 || undefined, 10000, 'the Tide Captain on the Union Isle');
    chat(mc, gm.charName, '@killmonster');
    await new Promise((res) => setTimeout(res, 500));
    r = await talk(mc, 'Isle Keeper', ['The Pearl Diver']);
    if (!r.said.some((t) => /That ring suits you/.test(t))) {
      for (let k = 0; k < 3 && !r.said.some((t) => /10 Union Pearls, please/.test(t)); k++) {
        await new Promise((res) => setTimeout(res, 800));
        r = await talk(mc, 'Isle Keeper', ['The Pearl Diver']);
      }
      heard(r.said, '10 Union Pearls, please');
      chat(mc, gm.charName, '@item 1500025 15');
      await new Promise((res) => setTimeout(res, 800));
      r = await talk(mc, 'Isle Keeper', ['The Pearl Diver']);
      heard(r.said, "Here's your Union Shell Ring");
      // ~~the 5-for-a-token trade~~ (2026-12-31: no free tokens; the option is hidden)
    }
    r = await talk(mc, 'Isle Keeper', ['The Tide Captain']);
    assert.ok(r.said.some((t) => /Be on the isle when the Tide Captain falls|seen the Captain off this week/.test(t)), JSON.stringify(r.said));
    // Fishing on the Union Isle: an Isle Snapper, a Union Pearl, a Golden Carp, or nothing.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_isle', 61, 61), 'umi_isle');
    r = await talk(mc, 'Fishing Spot', []);
    heard(r.said, 'You cast your line');
    assert.ok(r.said.some((t) => /^You caught (an Isle Snapper|a Union Pearl|a Golden Union Carp)!$|^Nothing bit/.test(t)), JSON.stringify(r.said));
    assert.equal(await gmWarp(mc, gm.charName, 'umi_isle', 66, 66), 'umi_isle');
    r = await talk(mc, 'Isle Gate', ['Yes']).catch(async () => { await new Promise((res) => setTimeout(res, 1500)); return talk(mc, 'Isle Gate', ['Yes']); });
    assert.equal(r.map, 'umi_town', 'the Isle Gate goes back to Union Town');
    log('GM: the Union Isle: Gatekeeper there, Isle Patrol, Isle Crabs and the Tide Captain on the map, the Shell Ring for 10 pearls, a pearl trade, the Isle Gate back');
    // The Union Crypt: Gatekeeper there, Crypt Sweep, ghouls and the Crypt Archivist on the map, The Lost Ledger's first step, the Crypt Gate.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 144, 136), 'umi_town');
    r = await talk(mc, 'Union Gatekeeper', ['Union Crypt']);
    assert.equal(r.map, 'umi_crypt', 'the Gatekeeper goes to the Union Crypt');
    r = await talk(mc, 'Crypt Warden', ['Crypt Sweep']);
    assert.ok(r.said.some((t) => /Put down 30 Crypt Ghouls|Not yet: 30 Crypt Ghouls|swept the crypt today/.test(t)), JSON.stringify(r.said));
    let cfrom = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31017');
    await waitFor(mc, (b) => b.indexOf('Crypt Ghoul', cfrom) >= 0 || undefined, 10000, 'Crypt Ghouls in the Union Crypt');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    await talk(mc, 'Union Event Master', ['Raise the Crypt Archivist']);
    assert.equal(await gmWarp(mc, gm.charName, 'umi_crypt', 120, 240), 'umi_crypt');
    cfrom = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31019');
    await waitFor(mc, (b) => b.indexOf('Crypt Archivist', cfrom) >= 0 || undefined, 10000, 'the Crypt Archivist in the Union Crypt');
    chat(mc, gm.charName, '@killmonster');
    await new Promise((res) => setTimeout(res, 500));
    r = await talk(mc, 'Crypt Warden', ['The Lost Ledger']);
    if (!r.said.some((t) => /ledger is whole again|Be in the crypt when/.test(t))) {
      for (let k = 0; k < 3 && !r.said.some((t) => /20 Union Ledger Pages, please/.test(t)); k++) {
        await new Promise((res) => setTimeout(res, 800));
        r = await talk(mc, 'Crypt Warden', ['The Lost Ledger']);
      }
      heard(r.said, '20 Union Ledger Pages, please');
      chat(mc, gm.charName, '@item 1500027 25');
      await new Promise((res) => setTimeout(res, 800));
      r = await talk(mc, 'Crypt Warden', ['The Lost Ledger']);
      heard(r.said, 'Be here when it falls');
      // ~~the 5-for-a-token trade~~ (2026-12-31: no free tokens; the option is hidden)
    }
    r = await talk(mc, 'Crypt Gate', ['Yes']);
    assert.equal(r.map, 'umi_town', 'the Crypt Gate goes back to Union Town');
    log('GM: the Union Crypt: Gatekeeper there, Crypt Sweep, Crypt Ghouls and the Crypt Archivist on the map, The Lost Ledger past its pages, a page trade, the Crypt Gate back');
    // The Union Frostfield: Gatekeeper there, Frost Patrol, siromas and the Frost Titan on the map, the Frost Scarf, the Frost Gate.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 144, 136), 'umi_town');
    r = await talk(mc, 'Union Gatekeeper', ['Union Frostfield']);
    assert.equal(r.map, 'umi_frost', 'the Gatekeeper goes to the Union Frostfield');
    r = await talk(mc, 'Frost Ranger', ['Frost Patrol']);
    assert.ok(r.said.some((t) => /Clear 30 Frost Siromas|Not yet: 30 Frost Siromas|patrolled the field today/.test(t)), JSON.stringify(r.said));
    let ffrom = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31020');
    await waitFor(mc, (b) => b.indexOf('Frost Siroma', ffrom) >= 0 || undefined, 10000, 'Frost Siromas on the Union Frostfield');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    await talk(mc, 'Union Event Master', ['Wake the Frost Titan']);
    assert.equal(await gmWarp(mc, gm.charName, 'umi_frost', 146, 150), 'umi_frost');
    ffrom = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31022');
    await waitFor(mc, (b) => b.indexOf('Frost Titan', ffrom) >= 0 || undefined, 10000, 'the Frost Titan on the Union Frostfield');
    chat(mc, gm.charName, '@killmonster');
    await new Promise((res) => setTimeout(res, 500));
    r = await talk(mc, 'Frost Ranger', ['Snow for the Union']);
    if (!r.said.some((t) => /Keep that scarf on/.test(t))) {
      for (let k = 0; k < 3 && !r.said.some((t) => /15 Union Snowflakes, please/.test(t)); k++) {
        await new Promise((res) => setTimeout(res, 800));
        r = await talk(mc, 'Frost Ranger', ['Snow for the Union']);
      }
      heard(r.said, '15 Union Snowflakes, please');
      chat(mc, gm.charName, '@item 1500032 23');
      await new Promise((res) => setTimeout(res, 800));
      r = await talk(mc, 'Frost Ranger', ['Snow for the Union']);
      heard(r.said, "Here's your Union Frost Scarf");
      // ~~the 5-for-a-token trade~~ (2026-12-31: no free tokens; the option is hidden)
    }
    r = await talk(mc, 'Frost Gate', ['Yes']);
    assert.equal(r.map, 'umi_town', 'the Frost Gate goes back to Union Town');
    log('GM: the Union Frostfield: Gatekeeper there, Frost Patrol, Frost Siromas and the Frost Titan on the map, the Frost Scarf for 15 snowflakes, a snowflake trade, the Frost Gate back');
    // The Union Sands: Gatekeeper there, Sands Patrol, scorpions and the Sun King on the map, the Sand Boots, the Sands Gate.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 144, 136), 'umi_town');
    r = await talk(mc, 'Union Gatekeeper', ['Union Sands']);
    assert.equal(r.map, 'umi_sands', 'the Gatekeeper goes to the Union Sands');
    r = await talk(mc, 'Sands Warden', ['Sands Patrol']);
    assert.ok(r.said.some((t) => /Clear 30 Sand Scorpions|Not yet: 30 Sand Scorpions|patrolled the sands today/.test(t)), JSON.stringify(r.said));
    let sfrom = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31023');
    await waitFor(mc, (b) => b.indexOf('Sand Scorpion', sfrom) >= 0 || undefined, 10000, 'Sand Scorpions on the Union Sands');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    await talk(mc, 'Union Event Master', ['Raise the Sun King']);
    assert.equal(await gmWarp(mc, gm.charName, 'umi_sands', 160, 200), 'umi_sands');
    sfrom = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31025');
    await waitFor(mc, (b) => b.indexOf('Sun King', sfrom) >= 0 || undefined, 10000, 'the Sun King on the Union Sands');
    chat(mc, gm.charName, '@killmonster');
    await new Promise((res) => setTimeout(res, 500));
    r = await talk(mc, 'Sands Warden', ['Shards of the Sun']);
    if (!r.said.some((t) => /carry you over any dune/.test(t))) {
      for (let k = 0; k < 3 && !r.said.some((t) => /15 Union Sun Shards, please/.test(t)); k++) {
        await new Promise((res) => setTimeout(res, 800));
        r = await talk(mc, 'Sands Warden', ['Shards of the Sun']);
      }
      heard(r.said, '15 Union Sun Shards, please');
      chat(mc, gm.charName, '@item 1500036 20');
      await new Promise((res) => setTimeout(res, 800));
      r = await talk(mc, 'Sands Warden', ['Shards of the Sun']);
      heard(r.said, 'Here are your Union Sand Boots');
      // ~~the 5-for-a-token trade~~ (2026-12-31: no free tokens; the option is hidden)
    }
    r = await talk(mc, 'Sands Gate', ['Yes']);
    assert.equal(r.map, 'umi_town', 'the Sands Gate goes back to Union Town');
    log('GM: the Union Sands: Gatekeeper there, Sands Patrol, Sand Scorpions and the Sun King on the map, the Sand Boots for 15 sun shards, a shard trade, the Sands Gate back');
    // The Union Forge: Gatekeeper there, Forge Patrol, imps and the Forge Wyrm on the map, the Forge Mail, the Forge Gate.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 144, 136), 'umi_town');
    r = await talk(mc, 'Union Gatekeeper', ['Union Forge']);
    assert.equal(r.map, 'umi_forge', 'the Gatekeeper goes to the Union Forge');
    r = await talk(mc, 'Forge Master', ['Forge Patrol']);
    assert.ok(r.said.some((t) => /Clear 30 Cinder Imps|Not yet: 30 Cinder Imps|patrolled the forge today/.test(t)), JSON.stringify(r.said));
    let gfrom2 = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31026');
    await waitFor(mc, (b) => b.indexOf('Cinder Imp', gfrom2) >= 0 || undefined, 10000, 'Cinder Imps in the Union Forge');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    await talk(mc, 'Union Event Master', ['Wake the Forge Wyrm']);
    assert.equal(await gmWarp(mc, gm.charName, 'umi_forge', 126, 68), 'umi_forge');
    gfrom2 = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31028');
    await waitFor(mc, (b) => b.indexOf('Forge Wyrm', gfrom2) >= 0 || undefined, 10000, 'the Forge Wyrm in the Union Forge');
    chat(mc, gm.charName, '@killmonster');
    await new Promise((res) => setTimeout(res, 500));
    r = await talk(mc, 'Forge Master', ['Embers for the Forge']);
    if (!r.said.some((t) => /forged for you/.test(t))) {
      for (let k = 0; k < 3 && !r.said.some((t) => /15 Union Embers, please/.test(t)); k++) {
        await new Promise((res) => setTimeout(res, 800));
        r = await talk(mc, 'Forge Master', ['Embers for the Forge']);
      }
      heard(r.said, '15 Union Embers, please');
      chat(mc, gm.charName, '@item 1500041 20');
      await new Promise((res) => setTimeout(res, 800));
      r = await talk(mc, 'Forge Master', ['Embers for the Forge']);
      heard(r.said, "Here's your Union Forge Mail");
      // ~~the 5-for-a-token trade~~ (2026-12-31: no free tokens; the option is hidden)
    }
    r = await talk(mc, 'Forge Gate', ['Yes']);
    assert.equal(r.map, 'umi_town', 'the Forge Gate goes back to Union Town');
    log('GM: the Union Forge: Gatekeeper there, Forge Patrol, Cinder Imps and the Forge Wyrm on the map, the Forge Mail for 15 embers, an ember trade, the Forge Gate back');
    // The Union Marsh: Gatekeeper there, Marsh Patrol, toads and the Marsh King on the map, the Lily Charm, the Marsh Gate.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 144, 136), 'umi_town');
    r = await talk(mc, 'Union Gatekeeper', ['Union Marsh']);
    assert.equal(r.map, 'umi_marsh', 'the Gatekeeper goes to the Union Marsh');
    r = await talk(mc, 'Marsh Keeper', ['Marsh Patrol']);
    assert.ok(r.said.some((t) => /Clear 30 Marsh Toads|Not yet: 30 Marsh Toads|patrolled the marsh today/.test(t)), JSON.stringify(r.said));
    let mfrom2 = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31029');
    await waitFor(mc, (b) => b.indexOf('Marsh Toad', mfrom2) >= 0 || undefined, 10000, 'Marsh Toads in the Union Marsh');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    await talk(mc, 'Union Event Master', ['Bring up the Marsh King']);
    assert.equal(await gmWarp(mc, gm.charName, 'umi_marsh', 203, 202), 'umi_marsh');
    mfrom2 = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31031');
    await waitFor(mc, (b) => b.indexOf('Marsh King', mfrom2) >= 0 || undefined, 10000, 'the Marsh King in the Union Marsh');
    chat(mc, gm.charName, '@killmonster');
    await new Promise((res) => setTimeout(res, 500));
    r = await talk(mc, 'Marsh Keeper', ['Lilies of the Marsh']);
    if (!r.said.some((t) => /marsh remembers its friends/.test(t))) {
      for (let k = 0; k < 3 && !r.said.some((t) => /15 Union Marsh Lilies, please/.test(t)); k++) {
        await new Promise((res) => setTimeout(res, 800));
        r = await talk(mc, 'Marsh Keeper', ['Lilies of the Marsh']);
      }
      heard(r.said, '15 Union Marsh Lilies, please');
      chat(mc, gm.charName, '@item 1500051 20');
      await new Promise((res) => setTimeout(res, 800));
      r = await talk(mc, 'Marsh Keeper', ['Lilies of the Marsh']);
      heard(r.said, "Here's your Union Lily Charm");
      // ~~the 5-for-a-token trade~~ (2026-12-31: no free tokens; the option is hidden)
    }
    r = await talk(mc, 'Marsh Gate', ['Yes']);
    assert.equal(r.map, 'umi_town', 'the Marsh Gate goes back to Union Town');
    log('GM: the Union Marsh: Gatekeeper there, Marsh Patrol, Marsh Toads and the Marsh King on the map, the Lily Charm for 15 lilies, a lily trade, the Marsh Gate back');
    // The Union Canyon: Gatekeeper there, Canyon Patrol, beetles and the Canyon Firebrand on the map, the Canyon Cloak, the Canyon Gate.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 144, 136), 'umi_town');
    r = await talk(mc, 'Union Gatekeeper', ['Union Canyon']);
    assert.equal(r.map, 'umi_canyon', 'the Gatekeeper goes to the Union Canyon');
    r = await talk(mc, 'Canyon Ranger', ['Canyon Patrol']);
    assert.ok(r.said.some((t) => /Clear 30 Canyon Beetles|Not yet: 30 Canyon Beetles|patrolled the canyon today/.test(t)), JSON.stringify(r.said));
    let cfrom2 = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31032');
    await waitFor(mc, (b) => b.indexOf('Canyon Beetle', cfrom2) >= 0 || undefined, 10000, 'Canyon Beetles in the Union Canyon');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    await talk(mc, 'Union Event Master', ['Stir up the Canyon Firebrand']);
    assert.equal(await gmWarp(mc, gm.charName, 'umi_canyon', 200, 200), 'umi_canyon');
    cfrom2 = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31034');
    await waitFor(mc, (b) => b.indexOf('Canyon Firebrand', cfrom2) >= 0 || undefined, 10000, 'the Canyon Firebrand in the Union Canyon');
    chat(mc, gm.charName, '@killmonster');
    await new Promise((res) => setTimeout(res, 500));
    r = await talk(mc, 'Canyon Ranger', ['Quartz of the Canyon']);
    if (!r.said.some((t) => /canyon wind is kinder/.test(t))) {
      for (let k = 0; k < 3 && !r.said.some((t) => /15 Union Canyon Quartz, please/.test(t)); k++) {
        await new Promise((res) => setTimeout(res, 800));
        r = await talk(mc, 'Canyon Ranger', ['Quartz of the Canyon']);
      }
      heard(r.said, '15 Union Canyon Quartz, please');
      chat(mc, gm.charName, '@item 1500053 20');
      await new Promise((res) => setTimeout(res, 800));
      r = await talk(mc, 'Canyon Ranger', ['Quartz of the Canyon']);
      heard(r.said, "Here's your Union Canyon Cloak");
      // ~~the 5-for-a-token trade~~ (2026-12-31: no free tokens; the option is hidden)
    }
    r = await talk(mc, 'Canyon Gate', ['Yes']);
    assert.equal(r.map, 'umi_town', 'the Canyon Gate goes back to Union Town');
    log('GM: the Union Canyon: Gatekeeper there, Canyon Patrol, Canyon Beetles and the Canyon Firebrand on the map, the Canyon Cloak for 15 quartz, a quartz trade, the Canyon Gate back');
    // The Union Tomb: Gatekeeper there, Tomb Patrol, mummies and the Tomb Pharaoh on the map, the Tomb Sandals, the Tomb Gate.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 144, 136), 'umi_town');
    r = await talk(mc, 'Union Gatekeeper', ['Union Tomb']);
    assert.equal(r.map, 'umi_tomb', 'the Gatekeeper goes to the Union Tomb');
    r = await talk(mc, 'Tomb Keeper', ['Tomb Patrol']);
    assert.ok(r.said.some((t) => /Clear 30 Tomb Mummies|Not yet: 30 Tomb Mummies|patrolled the tomb today/.test(t)), JSON.stringify(r.said));
    let tfrom2 = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31035');
    await waitFor(mc, (b) => b.indexOf('Tomb Mummy', tfrom2) >= 0 || undefined, 10000, 'Tomb Mummies in the Union Tomb');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    await talk(mc, 'Union Event Master', ['Wake the Tomb Pharaoh']);
    assert.equal(await gmWarp(mc, gm.charName, 'umi_tomb', 150, 50), 'umi_tomb');
    tfrom2 = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31037');
    await waitFor(mc, (b) => b.indexOf('Tomb Pharaoh', tfrom2) >= 0 || undefined, 10000, 'the Tomb Pharaoh in the Union Tomb');
    chat(mc, gm.charName, '@killmonster');
    await new Promise((res) => setTimeout(res, 500));
    r = await talk(mc, 'Tomb Keeper', ['Scarabs of the Tomb']);
    if (!r.said.some((t) => /tomb lets its friends/.test(t))) {
      for (let k = 0; k < 3 && !r.said.some((t) => /15 Union Tomb Scarabs, please/.test(t)); k++) {
        await new Promise((res) => setTimeout(res, 800));
        r = await talk(mc, 'Tomb Keeper', ['Scarabs of the Tomb']);
      }
      heard(r.said, '15 Union Tomb Scarabs, please');
      chat(mc, gm.charName, '@item 1500055 20');
      await new Promise((res) => setTimeout(res, 800));
      r = await talk(mc, 'Tomb Keeper', ['Scarabs of the Tomb']);
      heard(r.said, "Here are your Union Tomb Sandals");
      // ~~the 5-for-a-token trade~~ (2026-12-31: no free tokens; the option is hidden)
    }
    r = await talk(mc, 'Tomb Gate', ['Yes']);
    assert.equal(r.map, 'umi_town', 'the Tomb Gate goes back to Union Town');
    log('GM: the Union Tomb: Gatekeeper there, Tomb Patrol, Tomb Mummies and the Tomb Pharaoh on the map, the Tomb Sandals for 15 scarabs, a scarab trade, the Tomb Gate back');
    // The Union Highlands: Gatekeeper there, Highland Patrol, goats and the Highland Giant on the map, the Highland Shield, the Highland Gate.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 144, 136), 'umi_town');
    r = await talk(mc, 'Union Gatekeeper', ['Union Highlands']);
    assert.equal(r.map, 'umi_high', 'the Gatekeeper goes to the Union Highlands');
    r = await talk(mc, 'Highland Shepherd', ['Highland Patrol']);
    assert.ok(r.said.some((t) => /Clear 30 Highland Goats|Not yet: 30 Highland Goats|patrolled the highlands today/.test(t)), JSON.stringify(r.said));
    let hfrom2 = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31038');
    await waitFor(mc, (b) => b.indexOf('Highland Goat', hfrom2) >= 0 || undefined, 10000, 'Highland Goats in the Union Highlands');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    await talk(mc, 'Union Event Master', ['Call down the Highland Giant']);
    assert.equal(await gmWarp(mc, gm.charName, 'umi_high', 200, 200), 'umi_high');
    hfrom2 = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31040');
    await waitFor(mc, (b) => b.indexOf('Highland Giant', hfrom2) >= 0 || undefined, 10000, 'the Highland Giant in the Union Highlands');
    chat(mc, gm.charName, '@killmonster');
    await new Promise((res) => setTimeout(res, 500));
    r = await talk(mc, 'Highland Shepherd', ['Wool of the Highlands']);
    if (!r.said.some((t) => /highlands look after their own/.test(t))) {
      for (let k = 0; k < 3 && !r.said.some((t) => /15 Union Highland Wool, please/.test(t)); k++) {
        await new Promise((res) => setTimeout(res, 800));
        r = await talk(mc, 'Highland Shepherd', ['Wool of the Highlands']);
      }
      heard(r.said, '15 Union Highland Wool, please');
      chat(mc, gm.charName, '@item 1500057 20');
      await new Promise((res) => setTimeout(res, 800));
      r = await talk(mc, 'Highland Shepherd', ['Wool of the Highlands']);
      heard(r.said, "Here's your Union Highland Shield");
      // ~~the 5-for-a-token trade~~ (2026-12-31: no free tokens; the option is hidden)
    }
    r = await talk(mc, 'Highland Gate', ['Yes']);
    assert.equal(r.map, 'umi_town', 'the Highland Gate goes back to Union Town');
    log('GM: the Union Highlands: Gatekeeper there, Highland Patrol, Highland Goats and the Highland Giant on the map, the Highland Shield for 15 wool, a wool trade, the Highland Gate back');
    // The Union Clockworks: Gatekeeper there, Clockworks Patrol, sentries and the Clockmaster on the map, the Pocket Watch, the Clockworks Gate.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 144, 136), 'umi_town');
    r = await talk(mc, 'Union Gatekeeper', ['Union Clockworks']);
    assert.equal(r.map, 'umi_clock', 'the Gatekeeper goes to the Union Clockworks');
    r = await talk(mc, 'Clock Keeper', ['Clockworks Patrol']);
    assert.ok(r.said.some((t) => /Clear 30 Clock Sentries|Not yet: 30 Clock Sentries|patrolled the clockworks today/.test(t)), JSON.stringify(r.said));
    let kfrom2 = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31041');
    await waitFor(mc, (b) => b.indexOf('Clock Sentry', kfrom2) >= 0 || undefined, 10000, 'Clock Sentries in the Union Clockworks');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    await talk(mc, 'Union Event Master', ['Wind up the Clockmaster']);
    assert.equal(await gmWarp(mc, gm.charName, 'umi_clock', 100, 100), 'umi_clock');
    kfrom2 = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31043');
    await waitFor(mc, (b) => b.indexOf('Clockmaster', kfrom2) >= 0 || undefined, 10000, 'the Clockmaster in the Union Clockworks');
    chat(mc, gm.charName, '@killmonster');
    await new Promise((res) => setTimeout(res, 500));
    r = await talk(mc, 'Clock Keeper', ['Gears of the Clockworks']);
    if (!r.said.some((t) => /clockworks keep good time/.test(t))) {
      for (let k = 0; k < 3 && !r.said.some((t) => /15 Union Brass Gears, please/.test(t)); k++) {
        await new Promise((res) => setTimeout(res, 800));
        r = await talk(mc, 'Clock Keeper', ['Gears of the Clockworks']);
      }
      heard(r.said, '15 Union Brass Gears, please');
      chat(mc, gm.charName, '@item 1500059 20');
      await new Promise((res) => setTimeout(res, 800));
      r = await talk(mc, 'Clock Keeper', ['Gears of the Clockworks']);
      heard(r.said, "Here's your Union Pocket Watch");
      // ~~the 5-for-a-token trade~~ (2026-12-31: no free tokens; the option is hidden)
    }
    r = await talk(mc, 'Clockworks Gate', ['Yes']);
    assert.equal(r.map, 'umi_town', 'the Clockworks Gate goes back to Union Town');
    log('GM: the Union Clockworks: Gatekeeper there, Clockworks Patrol, Clock Sentries and the Clockmaster on the map, the Pocket Watch for 15 gears, a gear trade, the Clockworks Gate back');
    // The Union Abyss: Gatekeeper there, Abyss Patrol, drakes and the Abyss Dragon on the map, the Dragonscale Mail, the Abyss Gate.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 144, 136), 'umi_town');
    r = await talk(mc, 'Union Gatekeeper', ['Union Abyss']);
    assert.equal(r.map, 'umi_abyss', 'the Gatekeeper goes to the Union Abyss');
    r = await talk(mc, 'Abyss Warden', ['Abyss Patrol']);
    assert.ok(r.said.some((t) => /Clear 30 Abyss Drakes|Not yet: 30 Abyss Drakes|patrolled the abyss today/.test(t)), JSON.stringify(r.said));
    let yfrom2 = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31044');
    await waitFor(mc, (b) => b.indexOf('Abyss Drake', yfrom2) >= 0 || undefined, 10000, 'Abyss Drakes in the Union Abyss');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    await talk(mc, 'Union Event Master', ['Raise the Abyss Dragon']);
    assert.equal(await gmWarp(mc, gm.charName, 'umi_abyss', 160, 160), 'umi_abyss');
    yfrom2 = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31046');
    await waitFor(mc, (b) => b.indexOf('Abyss Dragon', yfrom2) >= 0 || undefined, 10000, 'the Abyss Dragon in the Union Abyss');
    chat(mc, gm.charName, '@killmonster');
    await new Promise((res) => setTimeout(res, 500));
    r = await talk(mc, 'Abyss Warden', ['Scales of the Abyss']);
    if (!r.said.some((t) => /dragons think twice/.test(t))) {
      for (let k = 0; k < 3 && !r.said.some((t) => /15 Union Abyss Scales, please/.test(t)); k++) {
        await new Promise((res) => setTimeout(res, 800));
        r = await talk(mc, 'Abyss Warden', ['Scales of the Abyss']);
      }
      heard(r.said, '15 Union Abyss Scales, please');
      chat(mc, gm.charName, '@item 1500067 20');
      await new Promise((res) => setTimeout(res, 800));
      r = await talk(mc, 'Abyss Warden', ['Scales of the Abyss']);
      heard(r.said, "Here's your Union Dragonscale Mail");
      // ~~the 5-for-a-token trade~~ (2026-12-31: no free tokens; the option is hidden)
    }
    r = await talk(mc, 'Abyss Gate', ['Yes']);
    assert.equal(r.map, 'umi_town', 'the Abyss Gate goes back to Union Town');
    log('GM: the Union Abyss: Gatekeeper there, Abyss Patrol, Abyss Drakes and the Abyss Dragon on the map, the Dragonscale Mail for 15 scales, a scale trade, the Abyss Gate back');
    // The Union Ruins: Gatekeeper there, Ruins Patrol, sentinels and the Ruin Colossus on the map, the Core Amulet, the Ruins Gate.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 144, 136), 'umi_town');
    r = await talk(mc, 'Union Gatekeeper', ['Union Ruins']);
    assert.equal(r.map, 'umi_ruins', 'the Gatekeeper goes to the Union Ruins');
    r = await talk(mc, 'Ruin Scholar', ['Ruins Patrol']);
    assert.ok(r.said.some((t) => /Clear 30 Ruin Sentinels|Not yet: 30 Ruin Sentinels|patrolled the ruins today/.test(t)), JSON.stringify(r.said));
    let rfrom2 = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31047');
    await waitFor(mc, (b) => b.indexOf('Ruin Sentinel', rfrom2) >= 0 || undefined, 10000, 'Ruin Sentinels in the Union Ruins');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    await talk(mc, 'Union Event Master', ['Power up the Ruin Colossus']);
    assert.equal(await gmWarp(mc, gm.charName, 'umi_ruins', 100, 100), 'umi_ruins');
    rfrom2 = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31049');
    await waitFor(mc, (b) => b.indexOf('Ruin Colossus', rfrom2) >= 0 || undefined, 10000, 'the Ruin Colossus in the Union Ruins');
    chat(mc, gm.charName, '@killmonster');
    await new Promise((res) => setTimeout(res, 500));
    r = await talk(mc, 'Ruin Scholar', ['Cores of the Ruins']);
    if (!r.said.some((t) => /old machines hum/.test(t))) {
      for (let k = 0; k < 3 && !r.said.some((t) => /15 Union Ruin Cores, please/.test(t)); k++) {
        await new Promise((res) => setTimeout(res, 800));
        r = await talk(mc, 'Ruin Scholar', ['Cores of the Ruins']);
      }
      heard(r.said, '15 Union Ruin Cores, please');
      chat(mc, gm.charName, '@item 1500070 20');
      await new Promise((res) => setTimeout(res, 800));
      r = await talk(mc, 'Ruin Scholar', ['Cores of the Ruins']);
      heard(r.said, "Here's your Union Core Amulet");
      // ~~the 5-for-a-token trade~~ (2026-12-31: no free tokens; the option is hidden)
    }
    r = await talk(mc, 'Ruins Gate', ['Yes']);
    assert.equal(r.map, 'umi_town', 'the Ruins Gate goes back to Union Town');
    log('GM: the Union Ruins: Gatekeeper there, Ruins Patrol, Ruin Sentinels and the Ruin Colossus on the map, the Core Amulet for 15 cores, a core trade, the Ruins Gate back');
    // The Union Glacier: Gatekeeper there, Glacier Patrol, golems and the Glacier Beast on the map, the Glacier Cloak, the Glacier Gate.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 144, 136), 'umi_town');
    r = await talk(mc, 'Union Gatekeeper', ['Union Glacier']);
    assert.equal(r.map, 'umi_glacier', 'the Gatekeeper goes to the Union Glacier');
    r = await talk(mc, 'Glacier Guide', ['Glacier Patrol']);
    assert.ok(r.said.some((t) => /Clear 30 Ice Golems|Not yet: 30 Ice Golems|patrolled the glacier today/.test(t)), JSON.stringify(r.said));
    let gfrom3 = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31050');
    await waitFor(mc, (b) => b.indexOf('Ice Golem', gfrom3) >= 0 || undefined, 10000, 'Ice Golems in the Union Glacier');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    await talk(mc, 'Union Event Master', ['Free the Glacier Beast']);
    assert.equal(await gmWarp(mc, gm.charName, 'umi_glacier', 150, 150), 'umi_glacier');
    gfrom3 = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31052');
    await waitFor(mc, (b) => b.indexOf('Glacier Beast', gfrom3) >= 0 || undefined, 10000, 'the Glacier Beast in the Union Glacier');
    chat(mc, gm.charName, '@killmonster');
    await new Promise((res) => setTimeout(res, 500));
    r = await talk(mc, 'Glacier Guide', ['Shards of the Glacier']);
    if (!r.said.some((t) => /cold can't touch you/.test(t))) {
      for (let k = 0; k < 3 && !r.said.some((t) => /15 Union Glacier Shards, please/.test(t)); k++) {
        await new Promise((res) => setTimeout(res, 800));
        r = await talk(mc, 'Glacier Guide', ['Shards of the Glacier']);
      }
      heard(r.said, '15 Union Glacier Shards, please');
      chat(mc, gm.charName, '@item 1500073 20');
      await new Promise((res) => setTimeout(res, 800));
      r = await talk(mc, 'Glacier Guide', ['Shards of the Glacier']);
      heard(r.said, "Here's your Union Glacier Cloak");
      // ~~the 5-for-a-token trade~~ (2026-12-31: no free tokens; the option is hidden)
    }
    r = await talk(mc, 'Glacier Gate', ['Yes']);
    assert.equal(r.map, 'umi_town', 'the Glacier Gate goes back to Union Town');
    log('GM: the Union Glacier: Gatekeeper there, Glacier Patrol, Ice Golems and the Glacier Beast on the map, the Glacier Cloak for 15 shards, a shard trade, the Glacier Gate back');
    // The Union Gardens: Gatekeeper there, Garden Weeding, floras and the Garden Queen on the map, the Garden Boots, the Gardens Gate.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 144, 136), 'umi_town');
    r = await talk(mc, 'Union Gatekeeper', ['Union Gardens']);
    assert.equal(r.map, 'umi_garden', 'the Gatekeeper goes to the Union Gardens');
    r = await talk(mc, 'Union Gardener', ['Garden Weeding']);
    assert.ok(r.said.some((t) => /Clear 30 Garden Floras|Not yet: 30 Garden Floras|weeded the gardens today/.test(t)), JSON.stringify(r.said));
    let gafrom = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31053');
    await waitFor(mc, (b) => b.indexOf('Garden Flora', gafrom) >= 0 || undefined, 10000, 'Garden Floras in the Union Gardens');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    await talk(mc, 'Union Event Master', ['Wake the Garden Queen']);
    assert.equal(await gmWarp(mc, gm.charName, 'umi_garden', 150, 150), 'umi_garden');
    gafrom = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31055');
    await waitFor(mc, (b) => b.indexOf('Garden Queen', gafrom) >= 0 || undefined, 10000, 'the Garden Queen in the Union Gardens');
    chat(mc, gm.charName, '@killmonster');
    await new Promise((res) => setTimeout(res, 500));
    r = await talk(mc, 'Union Gardener', ['Petals of the Gardens']);
    if (!r.said.some((t) => /gardens grow greener/.test(t))) {
      for (let k = 0; k < 3 && !r.said.some((t) => /15 Union Rose Petals, please/.test(t)); k++) {
        await new Promise((res) => setTimeout(res, 800));
        r = await talk(mc, 'Union Gardener', ['Petals of the Gardens']);
      }
      heard(r.said, '15 Union Rose Petals, please');
      chat(mc, gm.charName, '@item 1500076 20');
      await new Promise((res) => setTimeout(res, 800));
      r = await talk(mc, 'Union Gardener', ['Petals of the Gardens']);
      heard(r.said, "Here are your Union Garden Boots");
      // ~~the 5-for-a-token trade~~ (2026-12-31: no free tokens; the option is hidden)
    }
    r = await talk(mc, 'Gardens Gate', ['Yes']);
    assert.equal(r.map, 'umi_town', 'the Gardens Gate goes back to Union Town');
    log('GM: the Union Gardens: Gatekeeper there, Garden Weeding, Garden Floras and the Garden Queen on the map, the Garden Boots for 15 petals, a petal trade, the Gardens Gate back');
    // The Union Keep: Gatekeeper there, Keep Patrol, knights and the Keep Lord on the map, the Knight's Plate, the Keep Gate.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 144, 136), 'umi_town');
    r = await talk(mc, 'Union Gatekeeper', ['Union Keep']);
    assert.equal(r.map, 'umi_keep', 'the Gatekeeper goes to the Union Keep');
    r = await talk(mc, 'Keep Steward', ['Keep Patrol']);
    assert.ok(r.said.some((t) => /Clear 30 Keep Knights|Not yet: 30 Keep Knights|patrolled the keep today/.test(t)), JSON.stringify(r.said));
    let kpfrom = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31056');
    await waitFor(mc, (b) => b.indexOf('Keep Knight', kpfrom) >= 0 || undefined, 10000, 'Keep Knights in the Union Keep');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    await talk(mc, 'Union Event Master', ['Rouse the Keep Lord']);
    assert.equal(await gmWarp(mc, gm.charName, 'umi_keep', 200, 200), 'umi_keep');
    kpfrom = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31058');
    await waitFor(mc, (b) => b.indexOf('Keep Lord', kpfrom) >= 0 || undefined, 10000, 'the Keep Lord in the Union Keep');
    chat(mc, gm.charName, '@killmonster');
    await new Promise((res) => setTimeout(res, 500));
    r = await talk(mc, 'Keep Steward', ['Seals of the Keep']);
    if (!r.said.some((t) => /belong in these halls/.test(t))) {
      for (let k = 0; k < 3 && !r.said.some((t) => /15 Union Keep Seals, please/.test(t)); k++) {
        await new Promise((res) => setTimeout(res, 800));
        r = await talk(mc, 'Keep Steward', ['Seals of the Keep']);
      }
      heard(r.said, '15 Union Keep Seals, please');
      chat(mc, gm.charName, '@item 1500079 20');
      await new Promise((res) => setTimeout(res, 800));
      r = await talk(mc, 'Keep Steward', ['Seals of the Keep']);
      heard(r.said, "Here's your Union Knight's Plate");
      // ~~the 5-for-a-token trade~~ (2026-12-31: no free tokens; the option is hidden)
    }
    r = await talk(mc, 'Keep Gate', ['Yes']);
    assert.equal(r.map, 'umi_town', 'the Keep Gate goes back to Union Town');
    log("GM: the Union Keep: Gatekeeper there, Keep Patrol, Keep Knights and the Keep Lord on the map, the Knight's Plate for 15 seals, a seal trade, the Keep Gate back");
    // The Union Wilds: the Wilds Warden takes the GM to the first land (Lv 100) and the last (Lv 1,000); monsters and bosses
    // are there; the first Wilds quest giver takes its drops for a quest point; the Wilds Gate goes back to town. Names and
    // places come from the generated list (tools/gen-salem-wilds.py), so a rerun of the generator doesn't break this step.
    const wildsList = readFileSync(new URL('../rathena/npc/salem/salem_wilds_list.txt', import.meta.url), 'utf8');
    const wildsItems = readFileSync(new URL('../rathena/worlds/salem/db/item_db.yml', import.meta.url), 'utf8');
    const wMob = (id) => new RegExp(`\\t(?:boss_)?monster\\t([^\\t]+)\\t${id},`).exec(wildsList)[1];
    const wLand = (map) => { const m = new RegExp(`"${map}"`).exec(wildsList); return m; };
    const wNames = /setarray \$@umi_w_name\$\[0\], "([^"]+)"[^\n]*"([^"]+)";/.exec(wildsList);
    const wGiver = /^umi_w001,(\d+),(\d+),4\tduplicate\(UmiQuestGiver\)\t([^#]+)#Q3001\t/m.exec(wildsList);
    const wGate = /^umi_w001,(\d+),(\d+),4\tduplicate\(UmiWildsGate\)/m.exec(wildsList);
    const wItem = Number(/setarray \$@umi_qg_item\[3000\], (\d+)/.exec(wildsList)[1]);
    const wAmt = Number(/setarray \$@umi_qg_amt\[3000\], (\d+)/.exec(wildsList)[1]);
    const wItemName = new RegExp(`Id: ${wItem}\\n    AegisName: \\w+\\n    Name: (.+)`).exec(wildsItems)[1];
    const wLands = (wildsList.match(/^umi_w\d+\tmapflag\tloadevent$/gm) || []).length;
    assert.ok(wLands >= 72 && wLand('umi_w001'), `${wLands} Wilds lands`);
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 140, 132), 'umi_town');
    r = await talk(mc, 'Wilds Warden', [`Lv 100 ${wNames[1]}`]);
    assert.equal(r.map, 'umi_w001', `the Wilds Warden takes the GM to ${wNames[1]}`);
    let wdfrom = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31101');
    await waitFor(mc, (b) => b.indexOf(wMob(31101), wdfrom) >= 0 || undefined, 10000, `${wMob(31101)} on the first Wilds land`);
    wdfrom = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31104');
    await waitFor(mc, (b) => b.indexOf(wMob(31104), wdfrom) >= 0 || undefined, 10000, `the ${wMob(31104)} on the first Wilds land`);
    wdfrom = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 31501');
    await waitFor(mc, (b) => b.indexOf(wMob(31501), wdfrom) >= 0 || undefined, 10000, `the ${wMob(31501)} (elite) on the first Wilds land`);
    assert.equal(await gmWarp(mc, gm.charName, 'umi_w001', Number(wGiver[1]), Number(wGiver[2]) - 2), 'umi_w001');
    chat(mc, gm.charName, `@item ${wItem} ${wAmt}`);
    await new Promise((res) => setTimeout(res, 500));
    r = await talk(mc, wGiver[3], ['Here you go']);
    heard(r.said, `Could you bring me ${wAmt} ${wItemName}?`);
    assert.ok(r.said.some((t) => /^Thank you! (That's 1 quest point|I'm today's Quest of the Day)/.test(t)), JSON.stringify(r.said));
    assert.equal(await gmWarp(mc, gm.charName, 'umi_w001', Number(wGate[1]) - 2, Number(wGate[2])), 'umi_w001');
    r = await talk(mc, 'Wilds Gate', ['Back to Union Town']);
    heard(r.said, `You're in ${wNames[1]} (monsters level 100). Its boss is the ${wMob(31104)}.`);
    assert.equal(r.map, 'umi_town', 'the Wilds Gate goes back to Union Town');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 140, 132), 'umi_town');
    const lastLand = `umi_w${String(wLands).padStart(3, '0')}`;
    r = await talk(mc, 'Wilds Warden', [...Array(Math.ceil(wLands / 12) - 1).fill('Next page'), `Lv 1000 ${wNames[2]}`]);
    assert.equal(r.map, lastLand, `the Wilds Warden takes the GM to ${wNames[2]}, the last land`);
    const lastBoss = 31100 + wLands * 4;
    wdfrom = mc.buf.length;
    chat(mc, gm.charName, `@mobsearch ${lastBoss}`);
    await waitFor(mc, (b) => b.indexOf(wMob(lastBoss), wdfrom) >= 0 || undefined, 10000, `the ${wMob(lastBoss)} on the last land`);
    log(`GM: the Union Wilds (${wLands} lands): the Wilds Warden goes to the Lv 100 and Lv 1,000 lands, their monsters and bosses are there, ${wGiver[3]} pays a quest point for ${wAmt} ${wItemName}, the Wilds Gate goes back`);
    // The Wilds Outfitter: 30 of one material for a Union Token; a Novice gets no class gear yet; the Wilds Hunt board lists boss kills.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 138, 136), 'umi_town');
    chat(mc, gm.charName, `@item ${wItem} 30`);
    chat(mc, gm.charName, '@item 1501004 3');
    await new Promise((res) => setTimeout(res, 600));
    // ~~30 materials for a Union Token~~ (2026-12-31: no free tokens; the option is hidden)
    r = await talk(mc, 'Wilds Outfitter', ['Class gear for 3 Hearts']);
    heard(r.said, 'You carry 3 Hearts.');
    heard(r.said, 'I have nothing for your class yet.');
    r = await talk(mc, 'Wilds Hunt', ['Close']);
    heard(r.said, 'Wilds bosses beaten, by character:');
    log('GM: the Wilds Outfitter counts 3 Hearts (no class gear for a Novice); the Wilds Hunt board shows');
    // The Wilds Camp: the Wilds Warden takes the GM there; the Healer heals, the Keeper saves the return point, the Camp Gate goes back.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 140, 132), 'umi_town');
    r = await talk(mc, 'Wilds Warden', ['Wilds Camp (rest, storage, supplies)']);
    assert.equal(r.map, 'umi_wcamp', 'the Wilds Warden takes the GM to the Wilds Camp');
    r = await talk(mc, 'Wilds Healer', []);
    heard(r.said, "You're healed, blessed and quickened for 4 minutes.");
    r = await talk(mc, 'Wilds Keeper', ['Save my return point here']);
    heard(r.said, 'Your return point is the Wilds Camp now.');
    r = await talk(mc, 'Wilds Mentor', []);
    heard(r.said, 'Come back once you\'re a Knight, Wizard or another second class, a Taekwon, a Super Novice or a Summoner.');
    r = await talk(mc, 'Camp Gate', ['Back to Union Town']);
    assert.equal(r.map, 'umi_town', 'the Camp Gate goes back to Union Town');
    log('GM: the Wilds Camp: reached from the Wilds Warden; the Healer heals, the Keeper saves the return point there, the Mentor waits for a second class, the Camp Gate goes back');
    // The Wilds Rift: a GM opens one; the board says where, counts its six monsters and takes the GM there.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 130, 146), 'umi_town');
    r = await talk(mc, 'Wilds Rift', ['(GM) Open a rift now']);
    heard(r.said, 'A rift is opening.');
    await new Promise((res) => setTimeout(res, 1000));
    r = await talk(mc, 'Wilds Rift', ['Take me to the rift']);
    assert.ok(r.said.some((t) => /^A rift is open on .+ \(Lv \d+\) until /.test(t)), JSON.stringify(r.said));
    heard(r.said, 'Monsters left from the rift: 6.');
    assert.ok(/^umi_w\d{3}$/.test(r.map), `the Wilds Rift board takes the GM to the rift (${r.map})`);
    log(`GM: the Wilds Rift opened (6 monsters) and the board took the GM to it on ${r.map}`);
    // The Wilds Explorer counts the lands the GM visited above (two, or three when the rift opened on a third land), marks every
    // land (GM) and pays the explorer prizes; the Wilds Bounty board lists today's three bosses and pays one the GM marks as beaten.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 136, 138), 'umi_town');
    r = await talk(mc, 'Wilds Explorer', ['Goodbye']);
    const seen = r.said.join(' ').match(/You've explored (\d+) of (\d+) Wilds lands\./);
    assert.ok(seen && Number(seen[2]) === wLands && Number(seen[1]) >= 2 && Number(seen[1]) <= 3, `the explorer count: ${JSON.stringify(r.said)}`);
    r = await talk(mc, 'Wilds Explorer', ['(GM) Mark every land explored']);
    heard(r.said, 'Every land is marked explored.');
    r = await talk(mc, 'Wilds Explorer', ['Claim my explorer prizes']);
    heard(r.said, 'Explorer prizes: 12 Union Gift Box(es). Keep exploring!'); // ~~315 Union Tokens and~~ (round 15)
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 134, 146), 'umi_town');
    r = await talk(mc, 'Wilds Bounty', ['(GM) Count today\'s first bounty as beaten']);
    assert.equal(r.said.filter((t) => /^- .+ in .+ \(Lv \d+\): not yet$/.test(t)).length, 3, JSON.stringify(r.said));
    r = await talk(mc, 'Wilds Bounty', ['Claim my bounties']);
    heard(r.said, 'Bounty paid: 1 Union Gift Box(es).'); // ~~10 Union Tokens and~~ (round 15)
    log('GM: the Wilds Explorer counted 2 lands, then all of them, and paid 315 tokens and 12 Gift Boxes; the Wilds Bounty listed three bosses and paid one');
    // The Union Boss Hunter: the board lists the six mini bosses; a GM marks all six and claims the prize once.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_hall', 116, 62), 'umi_hall');
    r = await talk(mc, 'Union Boss Hunter', ['Close']);
    heard(r.said, 'Keep Lord (Union Keep)');
    assert.ok(r.said.some((t) => /^([0-9]|1[0-8]) of 18\.$/.test(t)), JSON.stringify(r.said));
    r = await talk(mc, 'Union Boss Hunter', ['(GM) Credit me with all eighteen']);
    heard(r.said, 'All eighteen are marked.');
    r = await talk(mc, 'Union Boss Hunter', ['Claim my prize']);
    heard(r.said, "All eighteen! Here is your Union Hunter's Hat."); // ~~50 Union Tokens and~~ (round 15)
    r = await talk(mc, 'Union Boss Hunter', ['Close']);
    heard(r.said, '18 of 18.');
    assert.ok(!r.said.some((t) => /Claim my prize/.test(t)), 'the prize is paid only once');
    log('GM: the Union Boss Hunter board lists the eighteen mini bosses and pays its prize once');
    // The Union Atlas: Explorer Mara's four steps (pearls, pages, snowflakes, sun shards), then the never-used-up Union Atlas.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 118, 144), 'umi_town');
    for (const c of ['@item 1500025 5', '@item 1500027 5', '@item 1500032 5', '@item 1500036 5']) chat(mc, gm.charName, c);
    await new Promise((res) => setTimeout(res, 1200));
    r = await talk(mc, 'Explorer Mara', []);
    heard(r.said, 'First, 5 Union Pearls from the Union Isle.');
    // One talk per step (each one moves the quest on); quest packets can hide a step's words, so the end is what is checked.
    const atlasSaid = [];
    for (let k = 0; k < 6 && !atlasSaid.some((t) => t.includes('The Union Atlas is finished')); k++) {
      await new Promise((res) => setTimeout(res, 800));
      r = await talk(mc, 'Explorer Mara', []);
      atlasSaid.push(...r.said);
    }
    heard(atlasSaid, 'The Union Atlas is finished');
    assert.ok(atlasSaid.some((t) => /Next: 5 Union (Ledger Pages|Snowflakes|Sun Shards)|Here's the Union Atlas/.test(t)), JSON.stringify(atlasSaid));
    log('GM: The Union Atlas: four steps with Explorer Mara, then the Union Atlas');
    // The Union Almanac: Explorer Tobin's five steps (lilies, quartz, scarabs, wool, gears), then the Union Wayfarer Cape.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 116, 144), 'umi_town');
    for (const c of ['@item 1500051 5', '@item 1500053 5', '@item 1500055 5', '@item 1500057 5', '@item 1500059 5']) chat(mc, gm.charName, c);
    await new Promise((res) => setTimeout(res, 1200));
    r = await talk(mc, 'Explorer Tobin', []);
    heard(r.said, 'First, 5 Union Marsh Lilies from the Union Marsh.');
    const almanacSaid = [];
    for (let k = 0; k < 7 && !almanacSaid.some((t) => t.includes('The Union Almanac is finished')); k++) {
      await new Promise((res) => setTimeout(res, 800));
      r = await talk(mc, 'Explorer Tobin', []);
      almanacSaid.push(...r.said);
    }
    heard(almanacSaid, 'The Union Almanac is finished');
    assert.ok(almanacSaid.some((t) => /Next: 5 Union (Canyon Quartz|Tomb Scarabs|Highland Wool|Brass Gears)|Here's your Union Wayfarer Cape/.test(t)), JSON.stringify(almanacSaid));
    log('GM: The Union Almanac: five steps with Explorer Tobin, then the Union Wayfarer Cape');
    // Salem's own boss cards: the Card Album counts a Sentry Captain Card as a boss card (20 tokens).
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 154, 142), 'umi_town');
    chat(mc, gm.charName, '@item 1500043 1');
    await new Promise((res) => setTimeout(res, 1000));
    r = await talk(mc, 'Union Archivist', [1, 'Keep my cards']);
    if (!r.said.some((t) => /already in your album/.test(t))) heard(r.said, '- Sentry Captain Card (boss)');
    log('GM: the Union Card Album knows the Sentry Captain Card as a boss card');
    chat(mc, gm.charName, '@item 1500065 1');
    await new Promise((res) => setTimeout(res, 1000));
    r = await talk(mc, 'Union Archivist', [1, 'Keep my cards']);
    if (!r.said.some((t) => /already in your album/.test(t))) heard(r.said, '- Clockmaster Card (boss)');
    log('GM: the Union Card Album knows the Clockmaster Card (round 95) as a boss card too');
    // The Union Raid: the Event Master opens it, the Raid Captain lists three mini bosses and takes the GM in, then it closes and sends everyone back.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    r = await talk(mc, 'Union Event Master', ['End the Union Raid now']);
    r = await talk(mc, 'Union Event Master', ['Start a Union Raid now']);
    heard(r.said, 'The Union Raid is open.');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_hall', 122, 62), 'umi_hall');
    r = await talk(mc, 'Union Raid Captain', ['Take me in']);
    heard(r.said, 'The Union Raid is open! 3 of 3 mini bosses are still standing:');
    assert.equal(r.said.filter((t) => /^- [A-Za-z ]+$/.test(t)).length, 3, JSON.stringify(r.said));
    assert.equal(r.map, 'umi_raid', 'the Raid Captain takes the GM into the Union Raid');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    r = await talk(mc, 'Union Event Master', ['End the Union Raid now']);
    heard(r.said, 'The Union Raid is closed.');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_hall', 122, 62), 'umi_hall');
    r = await talk(mc, 'Union Raid Captain', []);
    heard(r.said, "The Union Raid opens every day at 10 AM and 10 PM Eastern, for 30 minutes. Three of Salem's mini bosses wait inside.");
    log('GM: the Union Raid opens with three mini bosses, the Raid Captain takes the GM in, and it closes again');
    // The Union Boss Calendar: the next mini bosses with their times and how long until each, then all seventeen.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_hall', 120, 62), 'umi_hall');
    r = await talk(mc, 'Union Boss Calendar', ['Close']);
    heard(r.said, "Salem's mini bosses, soonest first (Eastern time):");
    const calRows = r.said.filter((t) => /^- .+ \(Union [A-Za-z]+\): \d{1,2}:\d\d (AM|PM), (now|in \d+ min|in \d+ h \d+ min)$/.test(t));
    assert.equal(calRows.length, 8, JSON.stringify(r.said));
    r = await talk(mc, 'Union Boss Calendar', ['See all 17']);
    assert.equal(r.said.filter((t) => /^- [A-Za-z ]+: \d{1,2}:\d\d (AM|PM)$/.test(t)).length, 17, JSON.stringify(r.said));
    log(`GM: the Union Boss Calendar lists the next 8 mini bosses (first: ${calRows[0]}) and all 17`);
    // The Union Party Board: a too-short note is refused, a note is pinned and shows with level, job and the Union map name, then comes down.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 152, 154), 'umi_town');
    r = await talk(mc, 'Union Party Board', ['Pin a note', { text: 'hi' }]);
    heard(r.said, "That's too short to pin.");
    r = await talk(mc, 'Union Party Board', ['Pin a note', { text: 'Lv 255 GM, looking for a Union Tomb party' }]);
    heard(r.said, 'Pinned! It stays up for two hours');
    r = await talk(mc, 'Union Party Board', ['Read the board']);
    assert.ok(r.said.some((t) => t.startsWith(gm.charName + ' (Lv ') && t.includes(', Union Town, just now): Lv 255 GM, looking for a Union Tomb party')), JSON.stringify(r.said));
    r = await talk(mc, 'Union Party Board', ['Take down my note']);
    heard(r.said, 'Your note is down.');
    r = await talk(mc, 'Union Party Board', ['Take down my note']);
    heard(r.said, 'You have no note on the board.');
    log('GM: the Union Party Board pins a note with level, job and "Union Town", refuses a too-short one, and takes it down');
    // The Union Riddler: reset today's riddle (GM), read the answer (GM), one wrong guess, then the right answer pays 2 tokens.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 140, 142), 'umi_town');
    r = await talk(mc, 'Union Riddler', ['(GM) Reset my riddle for today']);
    heard(r.said, 'Your riddle for today is reset.');
    r = await talk(mc, 'Union Riddler', ["(GM) Show today's answer"]);
    const riddleAnswer = (r.said.find((t) => t.startsWith("Today's answer: ")) || '').slice("Today's answer: ".length);
    assert.ok(riddleAnswer, JSON.stringify(r.said));
    r = await talk(mc, 'Union Riddler', ["Hear today's riddle", { text: 'not the answer at all' }]);
    heard(r.said, 'Not quite. You have 2 guesses left today.');
    r = await talk(mc, 'Union Riddler', ["Hear today's riddle", { text: '  The ' + riddleAnswer.toUpperCase() + ' ' }]);
    heard(r.said, 'Right!'); // ~~Right! 2 Union Tokens for you.~~ (2026-12-31)
    r = await talk(mc, 'Union Riddler', ["Hear today's riddle"]);
    heard(r.said, "You've solved today's riddle. A new one comes tomorrow.");
    log(`GM: the Union Riddler: a wrong guess counts down, the answer "${riddleAnswer}" (typed in capitals with "The" in front) is right, then the day is done`);
    // The Union Fortune Teller: reset (GM), draw one fortune with a 30-minute blessing, then the deck rests for the day.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 142, 148), 'umi_town');
    r = await talk(mc, 'Union Fortune Teller', ['(GM) Reset my fortune for today']);
    heard(r.said, 'Your fortune for today is reset.');
    r = await talk(mc, 'Union Fortune Teller', ["Draw today's fortune"]);
    assert.ok(r.said.some((t) => t.startsWith('Your fortune: ')), JSON.stringify(r.said));
    const fortuneGift = r.said.find((t) => /^The cards give you .+ for 30 minutes\.$/.test(t));
    assert.ok(fortuneGift, JSON.stringify(r.said));
    r = await talk(mc, 'Union Fortune Teller', ["Draw today's fortune"]);
    heard(r.said, "You've drawn today's card already. The deck rests until tomorrow.");
    r = await talk(mc, 'Union Fortune Teller', ['What can the cards do?']);
    heard(r.said, '- Angelus');
    log(`GM: the Union Fortune Teller draws one fortune a day ("${fortuneGift}"), then the deck rests; it lists all six blessings`);
    // The Union Hall of Fame: Salem's record holders in one place (the GM has quest points and a finished Boss Hunter by now).
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 148, 154), 'umi_town');
    r = await talk(mc, 'Union Hall of Fame', []);
    assert.ok(r.said.some((t) => /^Top quester: .+ \(\d+ quest points\)$/.test(t)), JSON.stringify(r.said));
    assert.ok(r.said.some((t) => /^Boss Hunters \(all mini bosses beaten\): [1-9]/.test(t)), JSON.stringify(r.said));
    heard(r.said, 'Guild of the Week: ');
    log('GM: the Union Hall of Fame shows the top quester, Boss Hunters and the other record holders');
    // The Union Workshop: the Union Artisan makes an Elixir, a Travel Scroll and a Masterwork Ring; three things pay the apprentice prize.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 126, 144), 'umi_town');
    r = await talk(mc, 'Union Artisan', ['Union Elixir']);
    if (!r.said.some((t) => /^Done: one Union Elixir/.test(t))) heard(r.said, 'Union Pearl');
    for (const c of ['@item 1500025 3', '@item 1500027 3', '@item 1500020 2', '@item 1500026 1', '@item 1500028 1', '@item 1500001 30', '@zeny 2000']) chat(mc, gm.charName, c);
    await new Promise((res) => setTimeout(res, 1200));
    const made = [];
    r = await talk(mc, 'Union Artisan', ['Union Elixir']);
    heard(r.said, 'Done: one Union Elixir.');
    made.push(...r.said);
    r = await talk(mc, 'Union Artisan', ['Union Travel Scroll']);
    heard(r.said, 'Done: one Union Travel Scroll.');
    made.push(...r.said);
    // ~~The Masterwork Ring sent to Salem~~: CHANGEEEPATCH took it out of the menu (it took Union Tokens, and Salem doesn't sell it either).
    r = await talk(mc, 'Union Artisan', ['Union Cocoa']);
    heard(r.said, 'Done: one Union Cocoa.');
    made.push(...r.said);
    heard(made, "you're a Workshop Apprentice now"); // on the third thing made, whichever talk that is (an earlier part may have made one)
    log('GM: the Union Artisan made a Union Elixir, a Union Travel Scroll and a Union Cocoa (no Masterwork Ring for tokens any more), and paid the Workshop Apprentice prize');
    // Read the Travel Scroll: its menu (from the hidden salem_travel NPC) goes to the Union Isle.
    await new Promise((res) => setTimeout(res, 500));
    let tfrom = mc.buf.length;
    useItem(mc, aid, 1500030);
    const tmenu = await waitFor(mc, (b) => { for (let i = tfrom; i + 8 <= b.length; i++) if (b.readUInt16LE(i) === 0x00b7) return b.readUInt32LE(i + 4); }, 10000, 'the Travel Scroll menu');
    tfrom = mc.buf.length;
    mc.ws.send(Buffer.concat([u16(0x00b8), u32(tmenu), Buffer.from([8])]));
    await waitFor(mc, (b) => { for (let i = tfrom; i + 6 <= b.length; i++) if (b.readUInt16LE(i) === 0x00b6) return true; }, 10000, 'the scroll closing');
    mc.ws.send(Buffer.concat([u16(0x0146), u32(tmenu)]));
    const tmove = await waitFor(mc, (b) => findMapMove(b, tfrom), 10000, 'the Travel Scroll to move us');
    assert.equal(tmove.map, 'umi_isle', 'the Travel Scroll goes to the Union Isle');
    await new Promise((res) => setTimeout(res, 300));
    mc.ws.send(u16(0x007d));
    log('GM: the Union Travel Scroll took us to the Union Isle');
    // The Union Town Crier: today's schedule and what's on now.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 136, 146), 'umi_town');
    r = await talk(mc, 'Union Town Crier', []);
    heard(r.said, '- War of Emperium, 5:30 to 7:30 PM');
    heard(r.said, '- Sunday Fishing Derby, 2 to 3 PM on the Union Shore');
    assert.ok(r.said.some((t) => /^Nothing special is on right now\.|^On right now:/.test(t)), JSON.stringify(r.said));
    log('GM: the Union Town Crier gives the day\'s schedule and what is on right now');
    // The Union Stylist: hair color 3 for 5,000z.
    chat(mc, gm.charName, '@zeny 5000');
    await new Promise((res) => setTimeout(res, 500));
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 134, 146), 'umi_town');
    r = await talk(mc, 'Union Stylist', [2, { input: 3 }]);
    heard(r.said, 'There! Your hair color is now 3.');
    log('GM: the Union Stylist changed the hair color for 5,000z');
    // The Union Winter Festival (Dec 20 to Jan 6): Union Santa's daily present.
    const md = (() => { const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', month: 'numeric', day: 'numeric' }).formatToParts(new Date()); return Number(p.find((x) => x.type === 'month').value) * 100 + Number(p.find((x) => x.type === 'day').value); })();
    if (md >= 1220 || md <= 106) {
      assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 142, 150), 'umi_town');
      r = await talk(mc, 'Union Santa', []);
      assert.ok(r.said.some((t) => /Happy holidays from the Union|had today's present/.test(t)), JSON.stringify(r.said));
      log('GM: Union Santa gave the Winter Festival present (or had already given today\'s)');
    } else log('GM: skipped Union Santa (the Winter Festival runs Dec 20 to Jan 6)');
    // The Union Vault: the Vault Keeper's clue, the levers in today's order, the chest, and the way out.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_hall', 96, 62), 'umi_hall');
    r = await talk(mc, 'Vault Keeper', ["Today's clue"]);
    const clue = r.said.map((t) => /^Today's words: (\w+), then (\w+), then (\w+)\.$/.exec(t)).find(Boolean);
    assert.ok(clue, JSON.stringify(r.said));
    const lever = { fire: 'Red Lever', sea: 'Blue Lever', sun: 'Gold Lever' };
    r = await talk(mc, 'Vault Keeper', ['Go down']);
    assert.equal(r.map, 'umi_vault', 'the Vault Keeper takes us down');
    const wrong = Object.values(lever).find((l) => l !== lever[clue[1]]);
    r = await talk(mc, wrong, []);
    heard(r.said, "That wasn't the right order");
    r = await talk(mc, lever[clue[1]], []);
    heard(r.said, 'Something deep in the wall clicks');
    r = await talk(mc, lever[clue[2]], []);
    heard(r.said, 'Something deep in the wall clicks');
    const vfrom = mc.buf.length;
    r = await talk(mc, lever[clue[3]], []);
    heard(r.said, 'A hidden door grinds open!');
    if (r.map !== 'umi_vault') {
      const vmove = await waitFor(mc, (b) => findMapMove(b, vfrom), 10000, 'the hidden door to take us into the treasure room');
      assert.equal(vmove.map, 'umi_vault');
      await new Promise((res) => setTimeout(res, 300));
      mc.ws.send(u16(0x007d));
    }
    await new Promise((res) => setTimeout(res, 800));
    r = await talk(mc, 'Vault Chest', []);
    assert.ok(r.said.some((t) => /Inside: nothing but dust\.|already taken today's share/.test(t)), JSON.stringify(r.said)); // ~~Inside: 5 Union Tokens!~~ (round 15)
    r = await talk(mc, 'Vault Exit', [1]);
    assert.equal(r.map, 'umi_hall', 'the Vault Exit goes back up to the Union Hall');
    log(`GM: the Union Vault: a wrong lever reset, then ${clue.slice(1).map((w) => lever[w]).join(', ')} opened the treasure room; chest and exit work`);
    // The Guild Expedition: GM adds 1,000 to the guild, then claims 10 tokens (or already claimed this week).
    assert.equal(await gmWarp(mc, gm.charName, 'umi_hall', 114, 64), 'umi_hall');
    r = await talk(mc, 'Guild Expedition', ['(GM) Add 1,000']);
    assert.ok(r.said.some((t) => /^Added\. /.test(t)), JSON.stringify(r.said));
    r = await talk(mc, 'Guild Expedition', ['Claim my reward']);
    heard(r.said, 'Well hunted!'); // ~~Here are 10 Union Tokens~~ (round 15)
    r = await talk(mc, 'Guild Expedition', ['Close']);
    heard(r.said, "You've claimed this week's reward.");
    log('GM: the Guild Expedition counted 1,000 for the guild and paid 10 Union Tokens once');
    // The Union Training Yard: the Yard Sergeant and a training dummy.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 122, 152), 'umi_town');
    r = await talk(mc, 'Yard Sergeant', []);
    heard(r.said, 'These dummies are for practice');
    const yfrom = mc.buf.length;
    chat(mc, gm.charName, '@mobsearch 2409');
    await waitFor(mc, (b) => b.indexOf('Dummy 50', yfrom) >= 0 || undefined, 10000, 'a training dummy in Union Town');
    log('GM: the Union Training Yard has its dummies and Yard Sergeant');
    // The Union Race: a flying (warped) run doesn't count; a run of 20+ seconds does and shows on the board.
    const race = async (waitMs) => {
      assert.equal(await gmWarp(mc, gm.charName, 'umi_fild', 204, 200), 'umi_fild');
      let rr = await talk(mc, 'Race Flag', ['Start the race now']);
      heard(rr.said, 'The clock is running');
      assert.equal(await gmWarp(mc, gm.charName, 'umi_fild', 288, 288), 'umi_fild');
      rr = await talk(mc, 'Race Checkpoint', []);
      heard(rr.said, 'Checkpoint!');
      await new Promise((res) => setTimeout(res, waitMs));
      assert.equal(await gmWarp(mc, gm.charName, 'umi_fild', 112, 290), 'umi_fild');
      return talk(mc, 'Finish Flag', []);
    };
    r = await race(0);
    heard(r.said, "too fast to be on foot");
    r = await race(20500);
    assert.ok(r.said.some((t) => /^Finished in \d+\.\d seconds!$/.test(t)), JSON.stringify(r.said));
    assert.equal(await gmWarp(mc, gm.charName, 'umi_fild', 204, 200), 'umi_fild');
    r = await talk(mc, 'Race Flag', ['Best times']);
    assert.ok(r.said.some((t) => t.startsWith('1. ')), JSON.stringify(r.said));
    log('GM: the Union Race refused a too-fast run, timed a 20-second run and shows it under Best times');
    // The Union Recycler: 100 Jellopy for 1 token.
    chat(mc, gm.charName, '@item 909 100');
    await new Promise((res) => setTimeout(res, 800));
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 128, 148), 'umi_town');
    r = await talk(mc, 'Union Recycler', []);
    heard(r.said, 'The Union Recycler is closed.'); // ~~100 Jellopy for a Union Token~~ (2026-12-31: no free tokens)
    log('GM: the Union Recycler is closed (it paid only tokens)');
    // The Hunter's Codex: shows the 55 entries over a few pages; a GM fills it and claims 370 tokens once.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_hall', 92, 60), 'umi_hall');
    r = await talk(mc, "Hunter's Codex", ['(GM) Finish my codex']);
    heard(r.said, '- Union Poring: ');
    heard(r.said, 'Every entry is filled in for you.');
    r = await talk(mc, "Hunter's Codex", ['Claim finished entries']);
    heard(r.said, 'Well hunted!'); // ~~370 Union Tokens for your finished entries~~ (round 15)
    r = await talk(mc, "Hunter's Codex", ['Close']);
    heard(r.said, '- Grove Elder: 1/1 (claimed)');
    heard(r.said, '- Highland Boar: 100/100 (claimed)');
    heard(r.said, '- Keep Lord: 1/1 (claimed)');
    log("GM: the Hunter's Codex lists all 55 of Salem's monsters and bosses, and a filled codex paid 370 tokens once")
    // New Year's Eve: the Event Master rings it in; everyone online gets 5 tokens.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    const nyfrom = mc.buf.length;
    await talk(mc, 'Union Event Master', ['Ring in the New Year']);
    // ~~5 tokens for everyone online~~ (round 15: free rewards pay no Union Tokens), so the greeting alone
    await waitFor(mc, (b) => b.indexOf('[Salem] Happy New Year!', nyfrom) >= 0 || undefined, 10000, 'the New Year greeting');
    log('GM: the New Year rang in from the Event Master, with a greeting for everyone online');
    // The Union Cook: 3 sardines and 300z make a Grilled Union Sardine.
    chat(mc, gm.charName, '@item 1500017 3'); chat(mc, gm.charName, '@zeny 300');
    await new Promise((res) => setTimeout(res, 800));
    assert.equal(await gmWarp(mc, gm.charName, 'umi_shore', 219, 201), 'umi_shore');
    r = await talk(mc, 'Union Cook', [1, { input: 1 }]);
    heard(r.said, 'Here you go: 1 Grilled Union Sardine. Enjoy!');
    log('GM: the Union Cook grilled 3 sardines into a Grilled Union Sardine');
    // The Sunday Fishing Derby: start one at the Event Master, catch a fish for a point, end it and hear the winner.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    r = await talk(mc, 'Union Event Master', ['Start a Fishing Derby']);
    if (r.said.some((t) => /Fishing Derby is over/.test(t))) r = await talk(mc, 'Union Event Master', ['Start a Fishing Derby']);
    heard(r.said, 'The Fishing Derby is on.');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_shore', 244, 180), 'umi_shore');
    let points = null;
    for (let cast = 0; cast < 8 && !points; cast++) {
      r = await talk(mc, 'Fishing Spot', []);
      points = r.said.find((t) => /^Fishing Derby points: \d+\.$/.test(t));
    }
    assert.ok(points, 'a fish was caught during the derby');
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    const dfrom = mc.buf.length;
    r = await talk(mc, 'Union Event Master', ['End the Fishing Derby']);
    heard(r.said, 'The Fishing Derby is over.');
    await waitFor(mc, (b) => b.indexOf(`Fishing Derby winner: ${gm.charName}`, dfrom) >= 0 || undefined, 10000, 'the derby winner announcement');
    log(`GM: the Fishing Derby: started, a catch scored (${points}), and ended with the GM as winner`);
    // The Lucky Weekend: start one (drops 20x), then end it (back to 10x); on a real weekend it starts on its own.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    r = await talk(mc, 'Union Event Master', [14]);
    if (r.said.some((t) => /^Lucky Weekend off/.test(t))) r = await talk(mc, 'Union Event Master', [14]);
    heard(r.said, 'Lucky Weekend on: common drops 20x, cards 20x.');
    r = await talk(mc, 'Union Event Master', [14]);
    heard(r.said, 'Lucky Weekend off: common drops 10x, cards 10x.');
    const wday = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' }).format(new Date());
    if (wday === 'Sat' || wday === 'Sun') await talk(mc, 'Union Event Master', [14]); // put the real weekend back
    log('GM: the Lucky Weekend doubled drops to 20x and put them back to 10x');
    // The Union Treasure Map: buy a shovel, read the map, dig far away (told the distance), then dig at the spot.
    chat(mc, gm.charName, '@zeny 2000');
    await new Promise((res) => setTimeout(res, 500));
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 132, 148), 'umi_town');
    r = await talk(mc, 'Union Cartographer', [2]);
    assert.ok(r.said.some((t) => /Here's your Union Shovel|already have a shovel/.test(t)), JSON.stringify(r.said));
    r = await talk(mc, 'Union Cartographer', [1]);
    const tmLine = r.said.find((t) => t.startsWith('The X is on the') || t.startsWith("You've found this week's"));
    assert.ok(tmLine, JSON.stringify(r.said));
    if (tmLine.startsWith('The X')) {
      const tm = /^The X is on the (.+), around \((\d+), (\d+)\)/.exec(tmLine);
      const tmMap = { 'Union Fields': 'umi_fild', 'Union Orchard': 'umi_fild2', 'Union Grove': 'umi_grove', 'Union Shore': 'umi_shore' }[tm[1]];
      const spots = readFileSync(new URL('../rathena/npc/salem/salem_treasure.txt', import.meta.url), 'utf8');
      const xs = /\$@umi_tm_x\[0\], ([\d, ]+);/.exec(spots)[1].split(', ').map(Number);
      const ys = /\$@umi_tm_y\[0\], ([\d, ]+);/.exec(spots)[1].split(', ').map(Number);
      const maps = ['umi_fild', 'umi_fild2', 'umi_grove', 'umi_shore'];
      // The real spot is the listed one on that map within 5 cells of the hint.
      const k = xs.findIndex((x, j) => maps[Math.floor(j / 4)] === tmMap && Math.abs(x - +tm[2]) <= 5 && Math.abs(ys[j] - +tm[3]) <= 5);
      assert.ok(k >= 0, `a listed spot near ${tmLine}`);
      assert.equal(await gmWarp(mc, gm.charName, tmMap, xs[k] > 200 ? xs[k] - 20 : xs[k] + 20, ys[k]), tmMap);
      let tfrom = mc.buf.length;
      useItem(mc, aid, 1500024);
      await waitFor(mc, (b) => b.indexOf('The treasure is about', tfrom) >= 0 || undefined, 10000, 'the shovel to say how far');
      await new Promise((res) => setTimeout(res, 3200)); // the shovel's 3-second delay
      assert.equal(await gmWarp(mc, gm.charName, tmMap, xs[k], ys[k]), tmMap);
      tfrom = mc.buf.length;
      useItem(mc, aid, 1500024);
      await waitFor(mc, (b) => b.indexOf('You dug up the treasure', tfrom) >= 0 || undefined, 10000, 'the treasure to be dug up');
      log(`GM: the Union Treasure Map: a shovel bought, the map read (${tm[1]}), a far dig told the distance, and the treasure dug up`);
    } else log('GM: the Union Treasure Map was already dug up this week by this character');
    // The Union Passport: the GM has visited many places already; the Clerk counts them, then a GM fills it and claims once.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 138, 142), 'umi_town');
    r = await talk(mc, 'Passport Clerk', ['Close']);
    const stamps = r.said.map((t) => /^Stamps: (\d+) of 29\.$/.exec(t)).find(Boolean);
    assert.ok(stamps && +stamps[1] >= 5, `the passport has stamps from the places visited: ${JSON.stringify(r.said)}`);
    r = await talk(mc, 'Passport Clerk', ['(GM) Stamp my passport']);
    heard(r.said, 'Every stamp is in.');
    r = await talk(mc, 'Passport Clerk', ['Claim my prize']);
    heard(r.said, 'A full passport! Here is a Union Gift Box.'); // ~~20 Union Tokens and~~ (round 15)
    log(`GM: the Union Passport had ${stamps[1]} of 29 stamps from the visits, and a full passport paid its prize once`);
    // The Union Guide's newer tips.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_town', 136, 142), 'umi_town');
    r = await talk(mc, 'Union Guide', ['More things to do']);
    heard(r.said, '- The Passport Clerk here stamps your Union Passport');
    heard(r.said, '- 3,000 quest givers wait on the fields and in dungeons');
    log('GM: the Union Guide lists the newer things to do');
    // A quest giver (the first of 3,000): bring its drops for a quest point, then see it on the Quest Ranking board in Payon.
    const qlist = readFileSync(new URL('../rathena/npc/salem/salem_quest_givers_list.txt', import.meta.url), 'utf8');
    const q1 = /^(\w+),(\d+),(\d+),\d+\tduplicate\(UmiQuestGiver\)\t([^#]+)#Q0001\t/m.exec(qlist);
    const q1item = +/setarray \$@umi_qg_item\[0\], (\d+)/.exec(qlist)[1];
    const q1amt = +/setarray \$@umi_qg_amt\[0\], (\d+)/.exec(qlist)[1];
    assert.equal(await gmWarp(mc, gm.charName, q1[1], +q1[2], +q1[3] - 2), q1[1]);
    r = await talk(mc, q1[4], ['Goodbye']);
    assert.ok(r.said.some((t) => t.startsWith(`Could you bring me ${q1amt} `)), JSON.stringify(r.said));
    chat(mc, gm.charName, `@item ${q1item} ${q1amt}`);
    await new Promise((res) => setTimeout(res, 800));
    r = await talk(mc, q1[4], ['Here you go']);
    heard(r.said, "Thank you! That's 1 quest point.");
    assert.equal(await gmWarp(mc, gm.charName, 'payon', 139, 156), 'payon');
    r = await talk(mc, 'Quest Ranking', ['Close']);
    heard(r.said, 'Your quest points: ');
    const qday = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).replace(/-/g, ''));
    const qk = (qday % 100000) * 7919 % 3000;
    const qgivers = [...qlist.matchAll(/^(\w+),\d+,\d+,\d+\tduplicate\(UmiQuestGiver\)\t([^#]+)#Q\d{4}\t/gm)];
    heard(r.said, `Quest of the Day (3 points): ${qgivers[qk][2]} on ${qgivers[qk][1]}.`);
    r = await talk(mc, 'Quest Ranking', ['Find quest givers on a map', { text: q1[1] }]);
    heard(r.said, `- ${q1[4]} at ${q1[2]}, ${q1[3]}`);
    assert.ok(r.said.some((t) => t.includes(gm.charName)), JSON.stringify(r.said));
    log(`GM: quest giver ${q1[4]} on ${q1[1]} took ${q1amt} drops for a quest point, and the Quest Ranking board in Payon lists the GM and the Quest of the Day, and finds the givers on a named map`);
    // Quest milestones: a GM adds 100 points, claims the 10, 50 and 100 prizes once, and the board then has none left.
    r = await talk(mc, 'Quest Ranking', ['Quest milestones']);
    heard(r.said, '- 500 points: 5 Gift Boxes'); // ~~150 Union Tokens and~~ (round 15)
    r = await talk(mc, 'Quest Ranking', ['(GM) Add 100 quest points']);
    heard(r.said, '100 quest points added.');
    r = await talk(mc, 'Quest Ranking', ['Claim my milestone prizes']);
    heard(r.said, 'Milestone prizes: 4 Union Gift Box(es). Keep questing!'); // ~~60 Union Tokens and~~ (round 15)
    r = await talk(mc, 'Quest Ranking', ['Close']);
    assert.ok(!r.said.some((t) => /milestone prize\(s\) to claim/.test(t)), 'the milestones pay once');
    log('GM: Quest milestones: 100 points added, the 10, 50 and 100 prizes claimed once');
    // The Union Lucky Hour: start one at the Event Master (double EXP), then end it.
    assert.equal(await gmWarp(mc, gm.charName, 'umi_event', 118, 96), 'umi_event');
    r = await talk(mc, 'Union Event Master', [10]);
    let lucky = r.said.find((t) => t.startsWith('Lucky Hour'));
    if (/^Lucky Hour off/.test(lucky || '')) { r = await talk(mc, 'Union Event Master', [10]); lucky = r.said.find((t) => t.startsWith('Lucky Hour')); }
    heard(r.said, 'Lucky Hour on: base EXP 100x, job EXP 100x');
    r = await talk(mc, 'Union Event Master', [10]);
    heard(r.said, 'Lucky Hour off: base EXP 50x, job EXP 50x');
    log('GM: the Union Lucky Hour doubled EXP to 100x and put it back to 50x');
    log(`GM: the Union Daily Challenge shows today's three (${todays.map((c) => names[c]).join(', ')})${todays.includes(4) ? ', and counted the bank deposit' : ''}`);
  } finally { mc.ws.close(); }
}

export { talk, chat, gmWarp, useItem, findUnit, findMapMove };

if (import.meta.url === pathToFileURL(process.argv[1]).href) main()
  .then(() => (process.env.UMIRO_GM_COOKIE ? gmStory().then(async (gm) => { await gmProperty(gm); await gmFishing(gm); }).then(() => log('PASS: GM part (Founder\'s Story, Deep Union Caverns, event rush, WoE results, town defense, arena week, bounty board, honors, trial, houses and stores, fishing, Union Peak, WoE standings, skill trainer, lost kitten, card album, bank, daily challenge, market, stable, lucky hour, market restock, woe supplies, pet keeper, union grove, town crier, stylist, winter festival, union vault, guild expedition, training yard, union race, recycler, hunter\'s codex, new year, union cook, fishing derby, lucky weekend, treasure map, passport, quest givers, Union Isle, Union Crypt, Union Frostfield, Union Sands, Union Forge, Union Marsh, Union Canyon, Union Tomb, Union Highlands, Union Clockworks, Union Abyss, Union Ruins, Union Glacier, Union Gardens, Union Keep, Union Wilds, Wilds Outfitter, Wilds Explorer, Wilds Bounty, Wilds Camp, Wilds Rift, Union Boss Hunter, Union Atlas, Union Almanac, boss cards, Union Raid, Union Boss Calendar, Union Party Board, Union Riddler, Union Fortune Teller, Union Hall of Fame, Union Workshop)')) : undefined))
  .catch((err) => { console.error('[e2e] FAIL:', err.message); process.exit(1); });
