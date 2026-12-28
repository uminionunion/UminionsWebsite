// umiRO Athena's Server: the Admin Hub's step switches, one step at a time (Salem, 2026-12-28: "making sure the next one when toggled
// on from admin hub once previous are on; works; too. or i gotta remove them one at a time; they work in removal too").
// Opens every built-and-tested step in order with the Admin Hub's switch (the portal's /umiro/api/admin/athena-step, as account 1),
// checks each step's lands, job NPCs and War of Emperium in the game, then turns them Off again one at a time, newest first, and
// checks that each land closes and players standing in it go to Prontera. The test leaves Athena's Server where it found it.
//   cd uminionswebsite && set -a && . <umiro .env> && set +a && NODE_PATH=umiro/portal/node_modules UMIRO_DEEP_DB_CONTAINER=<db container> \
//     UMIRO_ADMIN_COOKIE='token=<account 1's token>' node umiro/tests/e2e-athena-switches.mjs
// A switch reaches the world within a minute (the world reads the Admin Hub's request every 60 seconds), so this takes some minutes.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const { api, playWorld, log, PASSWORD, ORIGIN } = await import('./e2e-play.mjs');
const { talk, chat, gmWarp, findUnit, findMapMove } = await import('./e2e-salem-npcs.mjs');

const ATHENA = { name: 'Odin', login: 2610, char: 2611, map: 2612 };
const ADMIN = process.env.UMIRO_ADMIN_COOKIE || 'token=tok-1-StorytellingSalem';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const results = [];
let failed = 0;
const check = (ok, line) => { results.push(`${ok ? 'PASS' : 'FAIL'}: ${line}`); log(`${ok ? 'PASS' : 'FAIL'}: ${line}`); if (!ok) failed++; };

// What each built-and-tested step opens, to check in the game: a land (map, x, y), a job-change NPC (where it stands, its name) and
// whether the War of Emperium opens with it. Add the next step here when it is built and tested (README-athena.md).
const STEPS = {
  21: { name: 'Chapter 1, Episode 2', land: ['xmas', 147, 134] },
  31: { name: 'Chapter 1, Episode 3', land: ['comodo', 188, 160], job: ['prt_monk', 248, 252, 'Touha'] },
  41: { name: 'Chapter 1, Episode 4', land: ['prtg_cas01', 99, 32], job: ['aldeba_in', 220, 167, 'Tzerero'], woe: true },
};

async function player(tag, gm) {
  const id = 100000 + Math.floor(Math.random() * 800000);
  const cookie = `token=tok-${id}-uAs${tag}${id.toString(36)}`;
  const made = await api('/umiro/api/account', { method: 'POST', body: { password: PASSWORD, sex: 'F' }, origin: ORIGIN, cookie });
  assert.ok(made.json?.username, JSON.stringify(made.json));
  if (gm) execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', 'umiro_login', '-e',
    `UPDATE login SET group_id = 99 WHERE userid = '${made.json.username.replace(/'/g, '')}'`]);
  const charName = `As${tag}${Date.now().toString(36).slice(-5)}`.slice(0, 23);
  const { aid, mc } = await playWorld(ATHENA, made.json.username, charName, { keepOpen: true, slot: null, cookie });
  const tick = setInterval(() => { if (mc.ws.readyState === 1) mc.ws.send(Buffer.concat([u16(0x0360), u32(Date.now())])); }, 10000);
  mc.ws.once('close', () => clearInterval(tick));
  mc.ws.on('message', (data) => {
    for (let i = 0; i + 18 <= data.length; i++)
      if (data.readUInt16LE(i) === 0x0091 && /^[a-z0-9_]+\.gat$/.test(data.toString('latin1', i + 2, i + 18).replace(/\0.*$/, '')))
        setTimeout(() => { if (mc.ws.readyState === 1) mc.ws.send(u16(0x007d)); }, 400);
  });
  return { tag, aid, mc, charName, cookie, cmd: async (text, ms = 900) => { chat(mc, charName, text); await sleep(ms); } };
}
const textSince = (mc, from) => mc.buf.toString('latin1', from).replace(/[^ -~]+/g, ' ');
function movesSince(mc, from) {
  const maps = [];
  for (let at = from; ; ) { const m = findMapMove(mc.buf, at); if (!m) break; maps.push(m.map); at = m.at + 22; }
  return maps;
}
async function bring(gm, p, [map, x, y]) {
  await gmWarp(gm.mc, gm.charName, map, x, y);
  const from = p.mc.buf.length;
  await gm.cmd(`@recall ${p.charName}`, 4000);
  const moves = movesSince(p.mc, from);
  return { moves, last: moves[moves.length - 1], said: textSince(p.mc, from) };
}
// The portal keeps the worlds' status for 15 seconds, so the Admin Hub shows a move within 15 seconds of the world making it.
const adminSteps = async () => { await sleep(16000); return (await api('/umiro/api/admin', { cookie: ADMIN, origin: ORIGIN })).json?.athena; };
const flip = (step, open) => api('/umiro/api/admin/athena-step', { method: 'POST', body: { step, open }, origin: ORIGIN, cookie: ADMIN });
/** Waits (up to 2 minutes) for the world to announce `name` is now open; returns the text the GM saw. */
async function waitForStep(gm, name, from) {
  for (let t = 0; t < 130; t += 5) {
    const said = textSince(gm.mc, from);
    if (said.includes(`${name} is now open`)) return said;
    await sleep(5000);
  }
  return textSince(gm.mc, from);
}
const ready = Object.keys(STEPS).map(Number);

const gm = await player('Gm', true);
const p = await player('Pl', false);
await gm.cmd('@hide', 900);
let from = gm.mc.buf.length;
await gm.cmd('@episode', 1500);
const startLine = (textSince(gm.mc, from).match(/This world is at (Chapter \d+, Episode \d+)/) || [])[1] || 'Chapter 1, Episode 1';
const [, startCh, startEp] = startLine.match(/Chapter (\d+), Episode (\d+)/);
log(`Athena's Server was at ${startLine}`);

try {
  // 0. Start at Chapter 1, Episode 1.
  await gm.cmd('@episode 1 1', 2500);
  let a = await adminSteps();
  check(a?.step === 11 || a?.name === 'Chapter 1, Episode 1', `the Admin Hub shows Athena's at Chapter 1, Episode 1 (${a?.name})`);
  for (const s of ready) check(a.steps.find((x) => x.step === s)?.ready === true, `the Admin Hub marks ${STEPS[s].name} built and tested`);
  check(a.steps.find((x) => x.step === 51)?.ready === false, 'Chapter 1, Episode 5 is not marked built and tested yet');

  // 1. Out of order is refused: the newest ready step can't open before the steps before it.
  const last = ready[ready.length - 1];
  let r = await flip(last, true);
  check(r.status === 409 && /Open the step before/.test(r.json?.error || ''), `${STEPS[last].name} can't open before the steps before it (${r.status} ${r.json?.error})`);
  r = await flip(51, true);
  check(r.status === 409 && /isn't built and tested yet/.test(r.json?.error || ''), `Chapter 1, Episode 5 can't open yet (${r.status} ${r.json?.error})`);

  // 2. On, one step at a time.
  for (const s of ready) {
    const st = STEPS[s];
    from = gm.mc.buf.length;
    r = await flip(s, true);
    check(r.status === 200 && r.json?.step === s, `switch On ${st.name} (${r.status} ${JSON.stringify(r.json)})`);
    const again = await flip(s, true);
    check(again.status === 409, `a second press while it's on its way is refused (${again.status} ${again.json?.error})`);
    const said = await waitForStep(gm, st.name, from);
    check(said.includes(`${st.name} is now open`), `the world announces ${st.name} is now open`);
    let b = await bring(gm, p, st.land);
    check(b.last === st.land[0], `at ${st.name} a player may stay in ${st.land[0]} (moves: ${b.moves.join(' -> ')})`);
    if (st.job) {
      await gmWarp(gm.mc, gm.charName, st.job[0], st.job[1], st.job[2]); await sleep(2000);
      check(Boolean(findUnit(gm.mc.buf, st.job[3])), `at ${st.name} the job NPC ${st.job[3]} is there`);
    }
    from = gm.mc.buf.length;
    await gm.cmd('@episode', 1500);
    const woeOpen = textSince(gm.mc, from).includes('War of Emperium: open.');
    check(woeOpen === Boolean(ready.filter((x) => x <= s).some((x) => STEPS[x].woe)), `at ${st.name} the War of Emperium is ${woeOpen ? 'open' : 'not open yet'}`);
    a = await adminSteps();
    const row = a.steps.find((x) => x.step === s);
    check(row?.open && row?.canClose, `the Admin Hub shows ${st.name} On, and it is the one that can be turned Off`);
    const prev = a.steps.find((x) => x.step < s && x.open && x.step !== 11 && x.step === ready[ready.indexOf(s) - 1]);
    if (prev) {
      const early = await flip(prev.step, false);
      check(early.status === 409 && /Only the newest open step/.test(early.json?.error || ''), `${prev.name} can't be turned Off while ${st.name} is On (${early.status})`);
    }
  }

  // 3. Off, one at a time, newest first: the land closes, a player standing there goes to Prontera, the job NPC hides.
  for (const s of [...ready].reverse()) {
    const st = STEPS[s];
    // From Prontera first (a recall onto the map the player is already on may not count as a move).
    await bring(gm, p, ['prontera', 156, 191]);
    let b = await bring(gm, p, st.land);
    check(b.last === st.land[0], `before turning Off ${st.name}, the player is in ${st.land[0]} (moves: ${b.moves.join(' -> ')}; ws ${p.mc.ws.readyState}; said: ${b.said.slice(-160)})`);
    from = gm.mc.buf.length;
    const pf = p.mc.buf.length;
    r = await flip(s, false);
    const backTo = ready[ready.indexOf(s) - 1] ?? 11;
    check(r.status === 200 && r.json?.step === backTo, `switch Off ${st.name} moves the world back to ${r.json?.name} (${r.status})`);
    const backName = STEPS[backTo]?.name ?? 'Chapter 1, Episode 1';
    const said = await waitForStep(gm, backName, from);
    check(said.includes(`${backName} is now open (a Game Master moved the world back)`), `the world announces it moved back to ${backName}`);
    await sleep(3000);
    check(movesSince(p.mc, pf).slice(-1)[0] === 'prontera' && textSince(p.mc, pf).includes('This land just closed'), `turning Off ${st.name} sends the player in ${st.land[0]} to Prontera`);
    b = await bring(gm, p, st.land);
    check(b.last === 'prontera', `after ${st.name} is Off, ${st.land[0]} sends a player back again (moves: ${b.moves.join(' -> ')})`);
    if (st.job) {
      await gmWarp(gm.mc, gm.charName, 'prontera', 156, 191); await sleep(1500);
      const jf = gm.mc.buf.length;
      await gmWarp(gm.mc, gm.charName, st.job[0], st.job[1], st.job[2]); await sleep(2000);
      check(!findUnit(gm.mc.buf.subarray(jf), st.job[3]), `after ${st.name} is Off the job NPC ${st.job[3]} is hidden`);
    }
    if (st.woe) {
      from = gm.mc.buf.length;
      await gm.cmd('@episode', 1500);
      check(textSince(gm.mc, from).includes(`opens at ${st.name}`), `after ${st.name} is Off the War of Emperium waits for it again`);
    }
  }
  a = await adminSteps();
  check(a?.steps.find((x) => x.step === 11)?.open && !a.steps.find((x) => x.step === 21)?.open, 'all switches Off: back at Chapter 1, Episode 1');
} catch (e) {
  check(false, `stopped: ${String(e.stack || e).slice(0, 400)}`);
} finally {
  await gm.cmd(`@episode ${startEp} ${startCh}`, 2500);
  log(`Athena's Server put back at ${startLine}`);
  gm.mc.ws.close(); p.mc.ws.close();
  log('---- summary'); for (const l of results) log(l);
  log(failed ? `${failed} FAILED` : 'ALL PASSED');
  process.exit(failed ? 1 : 0);
}
