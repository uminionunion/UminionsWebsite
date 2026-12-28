// umiRO Athena's Server: two servers, every episode its own switch (Salem, 2026-12-28, OneeeMorePatchhh).
// Salem: "test it with a dropdown menu; that each server can work if all were turned on. make sure random servers throughout the
// chain can fail or go under maintenance and the ones before it or after it can still function just fine. that toggling them on one
// after another is not mandatory ... the end product would be all the dropdown menus are open and available so test through all of
// them being up and some being down or many being down and some being up again". And: "if a user tries to transfer from a most
// recent episode to an older one but doesnt have the right class they cant enter; unless they create a new character ...; if they do
// have the right class but weapons from a later episode; their weapons would just become unequipped and unavailable in that older
// server till they come back to a later server in athena."
//
// Part 1, the switches: for each of these sets of open episodes, switched with the Admin Hub's own switch in a random order,
//   all on; only the classic server's; only the renewal server's; many off and some on; random ones off; Chapter 1, Episode 1 off
//   with the rest on; then everything on again (the end product):
//   - the umiRO window's dropdown (GET /umiro/api/account) lists every episode with the right open or closed mark;
//   - picking an open episode is taken, on the right server; picking a closed one is refused;
//   - a player logs in to the picked episode on its server and plays it (the world says which episode, and keeps them in);
//   - switching that episode off while they play sends them back to the window; the other episodes stay as they were.
//   A closed episode and a server with nothing open turn the player away at login.
// Part 2, characters between the two servers: a Novice moves to the renewal server and back with its items and storage; an item the
//   classic server doesn't have waits aside and comes back; a third class can't move back to Chapters 1 to 4, and its member makes a
//   new character there; that new character can't move onto the renewal server's full slot.
// Part 3, the Game Master's @episode: one episode off and on again from inside the game.
// The test leaves Athena's switches as it found them and deletes its characters.
//   cd uminionswebsite && set -a && . <umiro .env> && set +a && NODE_PATH=umiro/portal/node_modules UMIRO_DEEP_DB_CONTAINER=<db container> \
//     node umiro/tests/e2e-athena-dropdown.mjs
// Options: UMIRO_DROPDOWN_SEED=7 (another random order), UMIRO_DROPDOWN_ONLY=switches|moves|gm.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const { api, playWorld, log, PASSWORD, ORIGIN } = await import('./e2e-play.mjs');
const { chat } = await import('./e2e-salem-npcs.mjs');
const { ATHENA_STEPS, athenaWorldOf, episodeStepName } = await import('../portal/lib.mjs');

const SERVERS = {
  odin: { name: 'Odin', id: 'odin', login: 2610, char: 2611, map: 2612, db: 'umiro_odin' },
  odinre: { name: 'Athena', id: 'odinre', login: 2640, char: 2641, map: 2642, db: 'umiro_odinre' },
};
const ADMIN = process.env.UMIRO_ADMIN_COOKIE || 'token=tok-1-StorytellingSalem';
const ONLY = process.env.UMIRO_DROPDOWN_ONLY || 'switches,moves,gm';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let seed = Number(process.env.UMIRO_DROPDOWN_SEED || 20261228);
const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const shuffle = (list) => list.map((x) => [rand(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
const name = (s) => (s === 11 ? 'Chapter 1, Episode 1' : episodeStepName(s));
let failed = 0;
const check = (ok, line) => { log(`${ok ? 'PASS' : 'FAIL'}: ${line}`); if (!ok) failed++; };
const sql = (q) => execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', '-N', '-B', '-e', q], { encoding: 'utf8' }).trim();
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const said = (mc, from = 0) => mc.buf.toString('latin1', from).replace(/[^ -~]+/g, ' ');
async function waitText(mc, re, ms = 15000, from = 0) {
  for (let t = 0; t < ms; t += 250) { if (re.test(said(mc, from))) return true; await sleep(250); }
  return false;
}
async function waitClosed(mc, ms = 15000) {
  for (let t = 0; t < ms; t += 250) { if (mc.ws.readyState !== 1) return true; await sleep(250); }
  return false;
}

const startOpen = sql(`SELECT step FROM umiro_odin.umiro_athena_open WHERE open = 1 ORDER BY step`).split('\n').filter(Boolean).map(Number);
log(`Athena's open episodes before the test: ${startOpen.join(', ') || 'none'}`);
const flip = (step, open) => api('/umiro/api/admin/athena-step', { method: 'POST', body: { step, open }, origin: ORIGIN, cookie: ADMIN });
/** Switches Athena's episodes to exactly `want` (a Set) with the Admin Hub's switch, in a random order, then waits for both servers. */
async function setOpen(want) {
  const now = new Set(sql(`SELECT step FROM umiro_odin.umiro_athena_open WHERE open = 1`).split('\n').filter(Boolean).map(Number));
  for (const s of shuffle(ATHENA_STEPS)) {
    if (want.has(s) === now.has(s)) continue;
    const r = await flip(s, want.has(s));
    assert.equal(r.status, 200, `switching ${s} ${want.has(s) ? 'on' : 'off'}: ${JSON.stringify(r.json)}`);
  }
  await sleep(12000); // both servers read the switches every 10 seconds
}
// The portal takes 5 changes a minute from one member (rateLimited); the test waits and asks again rather than going faster.
async function pick(cookie, step) {
  for (let i = 0; ; i++) {
    const r = await api('/umiro/api/athena/episode', { method: 'POST', body: { step }, origin: ORIGIN, cookie });
    if (r.status !== 429 || i > 6) return r;
    await sleep(15000);
  }
}

/** A member (non-GM unless gm), with their umiRO account made. */
async function member(tag, gm = false) {
  const id = 100000 + Math.floor(Math.random() * 800000);
  const cookie = `token=tok-${id}-uDd${tag}${id.toString(36)}`;
  const made = await api('/umiro/api/account', { method: 'POST', body: { password: PASSWORD, sex: 'F' }, origin: ORIGIN, cookie });
  assert.ok(made.json?.username, JSON.stringify(made.json));
  if (gm) sql(`UPDATE umiro_login.login SET group_id = 99 WHERE userid = '${made.json.username.replace(/'/g, '')}'`);
  const aid = Number(sql(`SELECT account_id FROM umiro_login.login WHERE userid = '${made.json.username.replace(/'/g, '')}'`));
  return { tag, cookie, username: made.json.username, aid };
}
/** Logs the member's character in on a server (making one when the server has none for them). */
async function enter(m, world, charName) {
  const has = Number(sql(`SELECT COUNT(*) FROM ${SERVERS[world].db}.\`char\` WHERE account_id = ${m.aid}`));
  const r = await playWorld(SERVERS[world], m.username, charName, { keepOpen: true, slot: has ? 0 : null, cookie: m.cookie });
  const tick = setInterval(() => { if (r.mc.ws.readyState === 1) r.mc.ws.send(Buffer.concat([u16(0x0360), u32(Date.now())])); }, 10000);
  r.mc.ws.once('close', () => clearInterval(tick));
  return r;
}
const charsOn = (world, aid) => sql(`SELECT name FROM ${SERVERS[world].db}.\`char\` WHERE account_id = ${aid} ORDER BY char_num`).split('\n').filter(Boolean);

// ============================================================================================ Part 1: the switches
if (ONLY.includes('switches')) {
  const p = await member('Pl');
  const charName = `Dd${Date.now().toString(36).slice(-6)}`;
  const classic = ATHENA_STEPS.filter((s) => athenaWorldOf(s) === 'odin');
  const renewal = ATHENA_STEPS.filter((s) => athenaWorldOf(s) === 'odinre');
  const sets = [
    ['every episode on', new Set(ATHENA_STEPS)],
    ["only the classic server's episodes on", new Set(classic)],
    ["only the renewal server's episodes on", new Set(renewal)],
    ['many off, some on', new Set(shuffle(ATHENA_STEPS).slice(0, 5))],
    ['random ones off', new Set(ATHENA_STEPS.filter(() => rand() < 0.6))],
    ['Chapter 1, Episode 1 off, the rest on', new Set(ATHENA_STEPS.filter((s) => s !== 11))],
    ['every episode on again (the end product)', new Set(ATHENA_STEPS)],
  ];
  // The member makes their first character on the classic server (Chapter 1, Episode 1 has to be open for it).
  await setOpen(new Set([11]));
  const first = await enter(p, 'odin', charName);
  first.mc.ws.close();
  await sleep(1500);
  for (const [what, want] of sets) {
    log(`--- ${what}: ${[...want].sort((a, b) => a - b).join(', ')}`);
    await setOpen(want);
    const acc = (await api('/umiro/api/account', { cookie: p.cookie })).json?.athena;
    const marks = new Map((acc?.steps || []).map((x) => [x.step, x.open]));
    check(ATHENA_STEPS.every((s) => marks.get(s) === want.has(s)) && marks.size === ATHENA_STEPS.length, `${what}: the dropdown lists all ${ATHENA_STEPS.length} episodes, each marked open or closed as switched`);
    const status = (await api('/umiro/api/status')).json;
    const odin = status?.worlds?.find((w) => w.id === 'odin');
    check(JSON.stringify(odin?.openSteps) === JSON.stringify([...want].sort((a, b) => a - b)) && !status.worlds.some((w) => w.id === 'odinre'), `${what}: Athena's card has the same switches (and no card of its own for the renewal server)`);
    const closed = ATHENA_STEPS.filter((s) => !want.has(s));
    if (closed.length) {
      const c = closed[Math.floor(rand() * closed.length)];
      const r = await pick(p.cookie, c);
      check(r.status === 409, `${what}: picking closed ${name(c)} is refused (${r.status})`);
    }
    const open = [...want];
    if (!open.length) continue;
    // Two open episodes where there are: one from each server when both have one, so both servers are played in each set.
    const tries = [...new Set([open.find((s) => athenaWorldOf(s) === 'odin'), open.find((s) => athenaWorldOf(s) === 'odinre'), open[Math.floor(rand() * open.length)]].filter(Boolean))].slice(0, 2);
    for (const s of tries) {
      const world = athenaWorldOf(s);
      const r = await pick(p.cookie, s);
      check(r.status === 200 && r.json?.world === world, `${what}: picking ${name(s)} is taken, on the ${world === 'odin' ? 'classic' : 'renewal'} server (${r.status} ${r.json?.world ?? r.json?.error})`);
      check(charsOn(world, p.aid).includes(charName), `${what}: the character is on the ${world === 'odin' ? 'classic' : 'renewal'} server`);
      const game = await enter(p, world, charName);
      const playing = await waitText(game.mc, new RegExp(`You're playing ${name(s)}\\.`), 15000);
      await sleep(4000);
      check(playing && game.mc.ws.readyState === 1 && !/Unavailable/.test(said(game.mc)), `${what}: the player plays ${name(s)} on its server and stays in`);
      // Another open episode, on either server, stays as it is while this one closes.
      const other = open.find((x) => x !== s) || null;
      const from = game.mc.buf.length;
      assert.equal((await flip(s, false)).status, 200);
      const told = await waitText(game.mc, /just closed for now \(maintenance\)/, 20000, from);
      const out = await waitClosed(game.mc, 10000);
      check(told && out, `${what}: switching ${name(s)} off while they play sends them back to the window`);
      if (other) {
        const acc2 = (await api('/umiro/api/account', { cookie: p.cookie })).json?.athena;
        const still = (acc2?.steps || []).filter((x) => x.open).map((x) => x.step).sort((a, b) => a - b);
        check(JSON.stringify(still) === JSON.stringify(open.filter((x) => x !== s).sort((a, b) => a - b)), `${what}: the other open episodes stay open (${still.length})`);
        // The closed one turns the player away at login, with its name.
        const back = await enter(p, world, charName);
        check(await waitText(back.mc, new RegExp(`Unavailable: ${name(s)} is closed for now`), 15000) && await waitClosed(back.mc, 8000), `${what}: logging in to closed ${name(s)} is refused at login`);
      }
      assert.equal((await flip(s, true)).status, 200);
      await sleep(12000);
    }
  }
  // A server with nothing open: the classic server's episodes all off, the member's pick cleared (they play "the newest open").
  await setOpen(new Set(ATHENA_STEPS.filter((s) => athenaWorldOf(s) === 'odinre')));
  sql(`DELETE FROM umiro_odin.umiro_athena_choice WHERE account_id = ${p.aid}`);
  // Their character may be on either server; put it on the classic one directly to try the closed server.
  const where = charsOn('odin', p.aid).length ? 'odin' : 'odinre';
  if (where === 'odinre') {
    await setOpen(new Set(ATHENA_STEPS));
    await pick(p.cookie, 11);
    await setOpen(new Set(ATHENA_STEPS.filter((s) => athenaWorldOf(s) === 'odinre')));
    sql(`DELETE FROM umiro_odin.umiro_athena_choice WHERE account_id = ${p.aid}`);
  }
  const down = await enter(p, 'odin', charName);
  check(await waitText(down.mc, /Unavailable: This part of Athena's Server \(Chapters 1 to 4\) is closed for now/, 15000) && await waitClosed(down.mc, 8000), 'the classic server with nothing open turns players away, while the renewal server runs');
  for (const w of ['odin', 'odinre']) sql(`DELETE FROM ${SERVERS[w].db}.\`char\` WHERE account_id = ${p.aid}`);
}

// ============================================================================================ Part 2: characters between the two servers
if (ONLY.includes('moves')) {
  await setOpen(new Set(ATHENA_STEPS));
  const m = await member('Mv');
  const charName = `Mv${Date.now().toString(36).slice(-6)}`;
  // The renewal server has item 1100 and the classic server doesn't (each server's item list: umiro_item_known); 501 is on both.
  const onlyRenewal = Number(sql(`SELECT nameid FROM umiro_odinre.umiro_item_known WHERE nameid NOT IN (SELECT nameid FROM umiro_odin.umiro_item_known) AND nameid BETWEEN 1000 AND 30000 ORDER BY nameid LIMIT 1`));
  await pick(m.cookie, 11);
  const g = await enter(m, 'odin', charName);
  g.mc.ws.close();
  await sleep(2500);
  const cid = Number(sql(`SELECT char_id FROM umiro_odin.\`char\` WHERE name = '${charName}'`));
  sql(`INSERT INTO umiro_odin.inventory (char_id, nameid, amount, identify) VALUES (${cid}, 501, 7, 1); INSERT INTO umiro_odin.storage (account_id, nameid, amount, identify) VALUES (${m.aid}, 501, 3, 1); INSERT INTO umiro_odin.skill (char_id, id, lv, flag) VALUES (${cid}, 1, 9, 0) ON DUPLICATE KEY UPDATE lv = 9`);
  let r = await pick(m.cookie, 141);
  check(r.status === 200 && r.json?.moved?.some((x) => x.name === charName) && charsOn('odinre', m.aid).includes(charName) && !charsOn('odin', m.aid).length, `picking Chapter 5, Episode 1 moves ${charName} to the renewal server (${JSON.stringify(r.json?.moved ?? r.json)})`);
  const cid2 = Number(sql(`SELECT char_id FROM umiro_odinre.\`char\` WHERE name = '${charName}'`));
  check(sql(`SELECT amount FROM umiro_odinre.inventory WHERE char_id = ${cid2} AND nameid = 501`) === '7' && sql(`SELECT amount FROM umiro_odinre.storage WHERE account_id = ${m.aid} AND nameid = 501`) === '3' && sql(`SELECT lv FROM umiro_odinre.skill WHERE char_id = ${cid2} AND id = 1`) === '9', 'its bag, storage and skills came along');
  const g2 = await enter(m, 'odinre', charName);
  check(await waitText(g2.mc, /You're playing Chapter 5, Episode 1\./, 15000), 'it plays Chapter 5, Episode 1 on the renewal server');
  g2.mc.ws.close();
  await sleep(2500);
  // A renewal-only item, worn, in the bag and one in storage: back on the classic server they wait aside.
  sql(`INSERT INTO umiro_odinre.inventory (char_id, nameid, amount, identify, equip) VALUES (${cid2}, ${onlyRenewal}, 1, 1, 2); INSERT INTO umiro_odinre.storage (account_id, nameid, amount, identify) VALUES (${m.aid}, ${onlyRenewal}, 1, 1)`);
  r = await pick(m.cookie, 31);
  const cid3 = Number(sql(`SELECT char_id FROM umiro_odin.\`char\` WHERE name = '${charName}'`));
  check(r.status === 200 && cid3 > 0, `picking Chapter 1, Episode 3 brings it back to the classic server (${r.status})`);
  check(sql(`SELECT COUNT(*) FROM umiro_odin.inventory WHERE char_id = ${cid3} AND nameid = ${onlyRenewal}`) === '0' && sql(`SELECT COUNT(*) FROM umiro_odin.umiro_athena_stash WHERE char_id = ${cid3} AND nameid = ${onlyRenewal} AND equip = 0`) === '1', `item ${onlyRenewal}, which the classic server doesn't have, waits aside (taken off), not in its bag`);
  check(sql(`SELECT COUNT(*) FROM umiro_odin.umiro_athena_stash WHERE stash_account = ${m.aid} AND stash_from = 'storage' AND nameid = ${onlyRenewal}`) === '1' && sql(`SELECT amount FROM umiro_odin.storage WHERE account_id = ${m.aid} AND nameid = 501`) === '3', "the storage item the classic server doesn't have waits aside too; the rest of storage came back");
  check(sql(`SELECT last_map FROM umiro_odin.\`char\` WHERE char_id = ${cid3}`) === 'prontera', 'back on the classic server it starts in Prontera (a renewal land may not be there)');
  const g3 = await enter(m, 'odin', charName);
  check(await waitText(g3.mc, /You're playing Chapter 1, Episode 3\./, 15000) && (await sleep(3000), g3.mc.ws.readyState === 1), 'it plays Chapter 1, Episode 3 on the classic server');
  g3.mc.ws.close();
  await sleep(2500);
  r = await pick(m.cookie, 142);
  const cid4 = Number(sql(`SELECT char_id FROM umiro_odinre.\`char\` WHERE name = '${charName}'`));
  check(r.status === 200 && sql(`SELECT COUNT(*) FROM umiro_odinre.inventory WHERE char_id = ${cid4} AND nameid = ${onlyRenewal}`) === '1' && sql(`SELECT COUNT(*) FROM umiro_odinre.storage WHERE account_id = ${m.aid} AND nameid = ${onlyRenewal}`) === '1' && sql(`SELECT COUNT(*) FROM umiro_odin.umiro_athena_stash WHERE char_id = ${cid3} OR stash_account = ${m.aid}`) === '0', 'going forward again, the items kept aside come back (bag and storage)');
  // A third class (Rune Knight, 4054) can't go back to Chapters 1 to 4; its member makes a new character there instead.
  sql(`UPDATE umiro_odinre.\`char\` SET class = 4054 WHERE char_id = ${cid4}`);
  r = await pick(m.cookie, 21);
  check(r.status === 200 && r.json?.stayed?.some((x) => x.name === charName && x.why === 'class') && charsOn('odinre', m.aid).includes(charName), `a Rune Knight stays on the renewal server when its member picks Chapter 1, Episode 2 (${JSON.stringify(r.json?.stayed)})`);
  const fresh = `Nw${Date.now().toString(36).slice(-6)}`;
  const g4 = await enter(m, 'odin', fresh);
  check(await waitText(g4.mc, /You're playing Chapter 1, Episode 2\./, 15000), 'its member makes a new character for Chapter 1, Episode 2 and plays it');
  g4.mc.ws.close();
  await sleep(2500);
  r = await pick(m.cookie, 141);
  check(r.status === 200 && r.json?.stayed?.some((x) => x.name === fresh && x.why === 'no free slot') && charsOn('odin', m.aid).includes(fresh), `the new character can't move onto the renewal server's one slot, which the Rune Knight has (${JSON.stringify(r.json?.stayed)})`);
  // The Rune Knight, on the renewal server, logging in to the classic server's episode it can't play: turned away by class.
  sql(`UPDATE umiro_odinre.\`char\` SET class = 0 WHERE char_id = ${cid4}`);
  // Someone in the game can't be moved.
  const g5 = await enter(m, 'odinre', charName);
  await sleep(2000);
  r = await pick(m.cookie, 21);
  check(r.status === 409 && /Log out/.test(r.json?.error || ''), `nothing moves while one of the member's Athena's characters is in the game (${r.status})`);
  g5.mc.ws.close();
  await sleep(2500);
  for (const w of ['odin', 'odinre']) {
    sql(`DELETE FROM ${SERVERS[w].db}.storage WHERE account_id = ${m.aid}; DELETE FROM ${SERVERS[w].db}.umiro_athena_stash WHERE stash_account = ${m.aid} OR char_id IN (SELECT char_id FROM ${SERVERS[w].db}.\`char\` WHERE account_id = ${m.aid})`);
    sql(`DELETE FROM ${SERVERS[w].db}.\`char\` WHERE account_id = ${m.aid}`);
  }
  sql(`DELETE FROM umiro_odin.umiro_athena_choice WHERE account_id = ${m.aid}`);
}

// ============================================================================================ Part 3: @episode
if (ONLY.includes('gm')) {
  await setOpen(new Set(ATHENA_STEPS));
  const gm = await member('Gm', true);
  const g = await enter(gm, 'odin', `Gm${Date.now().toString(36).slice(-6)}`);
  const cname = sql(`SELECT name FROM umiro_odin.\`char\` WHERE account_id = ${gm.aid} LIMIT 1`);
  const cmd = async (t) => { chat(g.mc, cname, t); await sleep(1500); };
  await cmd('@episode off 5 2'); // a renewal episode switched from the classic server
  await sleep(11000);
  check(sql(`SELECT open FROM umiro_odin.umiro_athena_open WHERE step = 142`) === '0' && (await api('/umiro/api/account', { cookie: gm.cookie })).json?.athena?.steps?.find((x) => x.step === 142)?.open === false, '@episode off 5 2 on the classic server closes Chapter 5, Episode 2 (a renewal server episode) everywhere');
  await cmd('@episode on 5 2');
  await sleep(11000);
  check(sql(`SELECT open FROM umiro_odin.umiro_athena_open WHERE step = 142`) === '1', '@episode on 5 2 opens it again');
  const from = g.mc.buf.length;
  await cmd('@episode');
  check(await waitText(g.mc, /open steps 11, 21/, 5000, from), '@episode lists the open steps');
  g.mc.ws.close();
  await sleep(2000);
  for (const w of ['odin', 'odinre']) sql(`DELETE FROM ${SERVERS[w].db}.\`char\` WHERE account_id = ${gm.aid}`);
}

// Athena's switches as they were.
await setOpen(new Set(startOpen));
log(failed ? `${failed} check(s) FAILED` : 'PASS: Athena\'s two servers and every episode switch');
process.exit(failed ? 1 : 0);
