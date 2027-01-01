// umiRO Athena's Server: the Admin Hub's step switches, one step at a time (Salem, 2026-12-28: "making sure the next one when toggled
// on from admin hub once previous are on; works; too. or i gotta remove them one at a time; they work in removal too"; then "go all
// the way till ... Chapter 1, Episode 20").
// Turns every built-and-tested step On in order with the Admin Hub's switch (the portal's /umiro/api/admin/athena-step, as account
// 1), checks each step in the game (one of its lands lets a player stay, one of its job-change NPCs shows, the War of Emperium from
// Chapter 1, Episode 4), then turns them Off one at a time, newest first, and checks that each land closes again, a player standing
// in it goes to Prontera, and its job NPCs hide. What each step opens is read from the world itself (its generated episode switch,
// made from worlds/odin/episode-gate.txt), so a new step needs no change here. The test leaves Athena's Server where it found it.
// Two servers (OneeeMorePatchhh): every episode now has its own switch, in any order (tests/e2e-athena-dropdown.mjs tries the mixes);
// this test still walks them On in order and Off newest first, so each episode's lands and job NPCs are checked as its own one opens
// and closes. The classic server walks Chapters 1 to 4; UMIRO_SWITCH_FROM=141 walks Chapters 5 to 7 on the renewal server.
//   cd uminionswebsite && set -a && . <umiro .env> && set +a && NODE_PATH=umiro/portal/node_modules UMIRO_DEEP_DB_CONTAINER=<db container> \
//     UMIRO_ADMIN_COOKIE='token=<account 1's token>' node umiro/tests/e2e-athena-switches.mjs
// Options: UMIRO_SWITCH_FROM=133 starts at that step (a Game Master's @episode) and walks the steps after it, for the renewal steps,
// which need Athena's world on renewal rules (README-athena.md); UMIRO_SWITCH_TO=201 stops there; UMIRO_ODIN_CONTAINER names the
// world's container. A switch reaches the world within a minute (the world reads the Admin Hub's request every 60 seconds).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const { api, playWorld, log, PASSWORD, ORIGIN } = await import('./e2e-play.mjs');
const { chat, talk, gmWarp, findUnit, findMapMove } = await import('./e2e-salem-npcs.mjs');

const FROM = Number(process.env.UMIRO_SWITCH_FROM || 11);
const RENEWAL = FROM >= 141; // Athena's renewal server runs Chapters 5 to 7 (step 141 on)
const ATHENA = RENEWAL ? { name: 'Athena', id: 'odinre', login: 2640, char: 2641, map: 2642 } : { name: 'Odin', login: 2610, char: 2611, map: 2612 };
const ADMIN = process.env.UMIRO_ADMIN_COOKIE || 'token=tok-1-StorytellingSalem';
const CONTAINER = process.env.UMIRO_ODIN_CONTAINER || (RENEWAL ? 'umiro-umiro-odinre-1' : 'umiro-umiro-odin-1');
const sql = (q) => execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', '-N', '-B', '-e', q], { encoding: 'utf8' }).trim();
const TO = Number(process.env.UMIRO_SWITCH_TO || 999);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const results = [];
let failed = 0;
const check = (ok, line) => { results.push(`${ok ? 'PASS' : 'FAIL'}: ${line}`); log(`${ok ? 'PASS' : 'FAIL'}: ${line}`); if (!ok) failed++; };
const sh = (cmd) => execFileSync('docker', ['exec', CONTAINER, 'sh', '-c', cmd], { encoding: 'latin1', maxBuffer: 64 << 20 });
// umiRO's names for the steps (Salem, 2026-12-28; ~~Gravity's numbers turned round~~), the same table the world uses.
const { episodeStepName: stepName } = await import('../portal/lib.mjs');

// ---- What each step opens, read from the world's generated episode switch.
const gate = sh('cat npc/custom/umiro/generated_episode_gate.txt');
const rules = [...gate.matchAll(/if \(getstrlen\(\.@m\$\) >= \d+ && substr\(\.@m\$, 0, \d+\) == "([^"]+)"\) return (\d+);/g)].map((m) => [m[1], Number(m[2])]);
const stageOf = (map) => { if (map.includes('@')) return 122; for (const [p, s] of rules) if (map.startsWith(p)) return s; return 0; };
const gated = [...gate.matchAll(/^(\S+)\tmapflag\tloadevent$/gm)].map((m) => m[1]);
// A town or other quiet map first (a test player in a dungeon full of monsters may die mid-test), then the rest.
const busy = (m) => /dun|fild|cas|gld|tower|tha_|abyss|nyd_|_tem|bat_|turbo|ice|thor|abbey|lhz_lab|ein_d|ra_san/.test(m);
const landOf = (s) => gated.filter((m) => stageOf(m) === s && !m.includes('@')).sort((a, b) => busy(a) - busy(b) || (a < b ? -1 : 1))[0] || null;
const jobsOf = (s) => [...gate.matchAll(/\.@t\[\d+\] = (\d+); \.@n\$\[\d+\] = "([^"]+)";/g)].filter((m) => Number(m[1]) === s).map((m) => m[2]);
/** Where a job NPC stands and the name players see, from its script (only NPCs players can see: not sprite -1, 111 or 139). */
function placeOf(unique) {
  const esc = unique.replace(/'/g, '');
  const lines = sh(`grep -rhF -e '	${esc}	' -e '::${esc}	' npc/ 2>/dev/null | head -5 || true`).split('\n').filter(Boolean);
  for (const line of lines) {
    const f = line.split('\t');
    const m = /^([a-z0-9_]+),(\d+),(\d+)/.exec(f[0]);
    const sprite = Number((f[3] || '').split(',')[0]);
    if (!m || [-1, 111, 139].includes(sprite)) continue;
    return { map: m[1], x: Number(m[2]), y: Number(m[3]), shown: f[2].split('::')[0].split('#')[0] };
  }
  return null;
}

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
      if (data.readUInt16LE(i) === 0x0091 && /^[a-z0-9_-]+\.gat$/.test(data.toString('latin1', i + 2, i + 18).replace(/\0.*$/, '')))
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
/** The GM goes to a map (any free spot when x is 0) and calls the player there; returns where the player ended up. */
async function bring(gm, p, map, x = 0, y = 0) {
  // A castle or dungeon's monsters can knock either test character out, and a fallen character can't be moved: both stand up first.
  await gm.cmd('@alive', 500);
  await gm.cmd('@hide', 400); await gm.cmd('@hide', 400); // twice: off and on again, so the GM is surely hidden
  await gm.cmd(`#alive ${p.charName}`, 500);
  await gm.cmd(`#heal ${p.charName}`, 400);
  await gmWarp(gm.mc, gm.charName, map, x, y).catch(() => null);
  // A castle or dungeon full of monsters (Evil Druids in Al De Baran's castles) knocks the test player out while the test waits, and a
  // fallen player goes to its save point: the GM clears the map's monsters first (no drops), so the player stays where it's put.
  if (busy(map)) await gm.cmd('@killmonster2', 900);
  const from = p.mc.buf.length;
  await gm.cmd(`@recall ${p.charName}`, 4000);
  const moves = movesSince(p.mc, from);
  return { moves, last: moves[moves.length - 1], said: textSince(p.mc, from) };
}
/** Is one of the step's job NPCs to be seen? Returns [seen, the NPC checked] (seen null when the step has no visible job NPC). */
async function jobShown(gm, s) {
  for (const unique of jobsOf(s)) {
    const at = placeOf(unique);
    if (!at) continue;
    let seen = false;
    for (let tries = 0; tries < 2; tries++) { // two looks: a busy map can send its NPCs late
      await gmWarp(gm.mc, gm.charName, 'prontera', 156, 191).catch(() => null);
      const from = gm.mc.buf.length;
      await gmWarp(gm.mc, gm.charName, at.map, at.x + 1, at.y + 1).catch(() => null);
      await sleep(3000);
      seen = Boolean(findUnit(gm.mc.buf.subarray(from), at.shown));
      if (seen) break;
    }
    return [seen, `${at.shown} (${at.map})`];
  }
  return [null, 'none'];
}
// The portal keeps the worlds' status for 15 seconds, so the Admin Hub shows a move within 15 seconds of the world making it.
const adminSteps = async () => { await sleep(16000); return (await api('/umiro/api/admin', { cookie: ADMIN, origin: ORIGIN })).json?.athena; };
const flip = (step, open) => api('/umiro/api/admin/athena-step', { method: 'POST', body: { step, open }, origin: ORIGIN, cookie: ADMIN });
async function waitForStep(gm, name, from) {
  for (let t = 0; t < 130; t += 5) {
    const said = textSince(gm.mc, from);
    if (said.includes(`${name} is open.`) || said.includes(`${name} is closed for now`)) return said;
    await sleep(5000);
  }
  return textSince(gm.mc, from);
}

// ~~"This world is at ..." from @episode~~: the switches as they were, straight from the table both servers read.
const startOpen = sql(`SELECT step FROM umiro_odin.umiro_athena_open WHERE open = 1 ORDER BY step`).split('\n').filter(Boolean).map(Number);
// The server walked has to have an episode open before the test player logs in (a server with nothing open turns players away).
sql(`UPDATE umiro_odin.umiro_athena_open SET open = (step <= ${FROM}), changed_at = UTC_TIMESTAMP(), changed_by = 'e2e-athena-switches: start'`);
await sleep(12000);
const gm = await player('Gm', true);
const p = await player('Pl', false);
await gm.cmd('@hide', 900);
let from = gm.mc.buf.length;
log(`Athena's open episodes were ${startOpen.join(', ') || 'none'}; rules from the world: ${rules.length} land prefixes, ${gated.length} later maps`);

try {
  let a = null;
  for (let tries = 0; tries < 3 && !a?.steps?.find((x) => x.step === FROM)?.open; tries++) {
    await gm.cmd(`@episode upto ${FROM}`, 2500); // every episode up to FROM on, the later ones off
    a = await adminSteps();
  }
  check(a?.steps?.find((x) => x.step === FROM)?.open, `the Admin Hub shows Athena's at ${stepName(FROM)}`);
  const ready = a.steps.filter((x) => x.step > FROM && x.step <= TO && x.ready && x.world === (RENEWAL ? 'odinre' : 'odin')).map((x) => x.step);
  log(`walking ${ready.length} steps on the ${RENEWAL ? 'renewal' : 'classic'} server: ${ready.join(', ')}`);
  check(ready.length > 0, 'there are built-and-tested steps to walk');
  // ~~A later step can't open before the steps before it~~ (Salem, 2026-12-28: "toggling them on one after another is not mandatory").

  // On, one step at a time.
  for (const s of ready) {
    from = gm.mc.buf.length;
    const r = await flip(s, true);
    check(r.status === 200 && r.json?.step === s, `switch On ${stepName(s)} (${r.status} ${r.json?.error || ''})`);
    if (r.status !== 200) break;
    const again = await flip(s, true);
    check(again.status === 409, `a second On for ${stepName(s)} is refused (already open)`);
    const said = await waitForStep(gm, stepName(s), from);
    check(said.includes(`${stepName(s)} is open.`), `the world announces ${stepName(s)} is open`);
    const land = landOf(s);
    if (land) {
      const b = await bring(gm, p, land);
      check(b.last === land, `at ${stepName(s)} a player may stay in ${land} (moves: ${b.moves.join(' -> ')})`);
      await bring(gm, p, 'prontera', 156, 191); // back to safety
    } else log(`${stepName(s)}: no land of its own in this world (memorial dungeons only, or lands this world's rules don't have)`);
    const [seen, which] = await jobShown(gm, s);
    if (seen !== null) check(seen, `at ${stepName(s)} its job NPC ${which} is there`);
    // Back to Prontera first: standing by a job NPC can start its talk (Thanatos' Alchemist Spirit does), and a GM in a talk can't use
    // commands. ~~@episode right where the job NPC stands~~.
    await gmWarp(gm.mc, gm.charName, 'prontera', 156, 191).catch(() => null);
    await gm.cmd('@alive', 500); // the job NPC's room can hold monsters too
    let woe = '';
    for (let tries = 0; tries < 3 && !/War of Emperium on this server:/.test(woe); tries++) { // a busy world can answer late
      from = gm.mc.buf.length;
      await gm.cmd('@episode', 2500);
      woe = textSince(gm.mc, from);
    }
    woe = woe.replace(/War of Emperium:/g, 'War of Emperium on this server:'); // (the loop above waits for either line)
    check(woe.includes('War of Emperium on this server: open.') === (s >= 41), `at ${stepName(s)} the War of Emperium is ${s >= 41 ? 'open' : 'not open yet'}`);
    // Salem (2026-12-28): the fourth classes for all open at Chapter 6, Episode 1 (step 172) and one life at Chapter 7, Episode 1
    // (step 201). The Fourth Class Mentor in Prontera turns everyone away the step before and guides them from its step on.
    if (s === 162 || s === 172) {
      await gmWarp(gm.mc, gm.charName, 'prontera', 156, 191).catch(() => null);
      const t = await talk(gm.mc, 'Fourth Class Mentor', []).catch((e) => ({ said: [String(e.message)] }));
      const closed = t.said.some((x) => x.includes(`Fourth classes come to this world at ${stepName(172)}`));
      check(s === 162 ? closed : !closed && t.said.some((x) => x.includes('to their fourth class')), `at ${stepName(s)} the Fourth Class Mentor ${s === 162 ? `says the fourth classes come at ${stepName(172)}` : 'guides players to their fourth class'} (${JSON.stringify(t.said).slice(0, 160)})`);
    }
    if (s === 191 || s === 201) {
      from = gm.mc.buf.length;
      await gm.cmd('@onelife', 2000);
      const said = textSince(gm.mc, from);
      check(s === 191 ? said.includes('One life on Athena\'s Server: off') : said.includes('One life on Athena\'s Server: on (the last episode is open)'), `at ${stepName(s)} one life is ${s === 191 ? 'still off' : 'on'} (${said.replace(/[^ -~]+/g, ' ').trim().slice(-120)})`);
    }
  }
  a = await adminSteps();
  const top = ready[ready.length - 1];
  check(a.steps.find((x) => x.step === top)?.canClose && ready.every((s) => a.steps.find((x) => x.step === s)?.open), `the Admin Hub shows every walked episode On, up to ${stepName(top)}`);

  // Off, one at a time, newest first.
  for (let i = ready.length - 1; i >= 0; i--) {
    const s = ready[i];
    const back = ready[i - 1] ?? FROM;
    const land = landOf(s);
    if (land) {
      await bring(gm, p, 'prontera', 156, 191);
      const b = await bring(gm, p, land);
      check(b.last === land, `before turning Off ${stepName(s)}, the player is in ${land}`);
    }
    from = gm.mc.buf.length;
    const pf = p.mc.buf.length;
    const r = await flip(s, false);
    check(r.status === 200 && r.json?.step === s && r.json?.open === false, `switch Off ${stepName(s)}; the newest open is ${stepName(back)} again (${r.status} ${r.json?.error || ''})`);
    if (r.status !== 200) break;
    const said = await waitForStep(gm, stepName(s), from);
    check(said.includes(`${stepName(s)} is closed for now`), `the world announces ${stepName(s)} is closed for now`);
    if (land) {
      await sleep(3000);
      check(movesSince(p.mc, pf).slice(-1)[0] === 'prontera' && textSince(p.mc, pf).includes('This land just closed'), `turning Off ${stepName(s)} sends the player in ${land} to Prontera`);
      const b = await bring(gm, p, land);
      check(b.last === 'prontera', `after ${stepName(s)} is Off, ${land} sends a player back again (moves: ${b.moves.join(' -> ')})`);
    }
    const [seen, which] = await jobShown(gm, s);
    if (seen !== null) check(!seen, `after ${stepName(s)} is Off its job NPC ${which} is hidden`);
  }
  a = await adminSteps();
  check(a?.steps?.find((x) => x.step === FROM)?.open && !a.steps.find((x) => x.step === ready[0])?.open, `all switches Off: back at ${stepName(FROM)}`);
} catch (e) {
  check(false, `stopped: ${String(e.stack || e).slice(0, 400)}`);
} finally {
  sql(`UPDATE umiro_odin.umiro_athena_open SET open = step IN (${startOpen.join(',') || 0}), changed_at = UTC_TIMESTAMP(), changed_by = 'e2e-athena-switches: put back'`);
  log(`Athena's switches put back: ${startOpen.join(', ')}`);
  gm.mc.ws.close(); p.mc.ws.close();
  log('---- summary'); for (const l of results) log(l);
  log(failed ? `${failed} FAILED` : 'ALL PASSED');
  process.exit(failed ? 1 : 0);
}
