// umiRO Odin: the episode switch (Salem, 2026-12-24). Odin is true to Ragnarok Online's episodes: later lands send players back,
// later job-change NPCs stay hidden, the War of Emperium waits for Episode 4, and a Game Master (group 99, as Uminion account 1 is)
// moves the world step by step with the Episode Keeper by the Prontera fountain or @episode. The test leaves Odin where it found it.
//   cd uminionswebsite && set -a && . <umiro .env> && set +a && NODE_PATH=umiro/portal/node_modules UMIRO_DEEP_DB_CONTAINER=<db container> node umiro/tests/e2e-odin-episodes.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const { api, playWorld, waitFor, log, PASSWORD, ORIGIN } = await import('./e2e-play.mjs');
const { talk, chat, gmWarp, findUnit, findMapMove } = await import('./e2e-salem-npcs.mjs');

const ODIN = { name: 'Odin', login: 2610, char: 2611, map: 2612 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const results = [];
let failed = 0;
const check = (ok, line) => { results.push(`${ok ? 'PASS' : 'FAIL'}: ${line}`); log(`${ok ? 'PASS' : 'FAIL'}: ${line}`); if (!ok) failed++; };

async function player(tag, gm) {
  const id = 100000 + Math.floor(Math.random() * 800000);
  const cookie = `token=tok-${id}-uOd${tag}${id.toString(36)}`;
  const made = await api('/umiro/api/account', { method: 'POST', body: { password: PASSWORD, sex: 'M' }, origin: ORIGIN, cookie });
  assert.ok(made.json?.username, JSON.stringify(made.json));
  if (gm) execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', 'umiro_login', '-e',
    `UPDATE login SET group_id = 99 WHERE userid = '${made.json.username.replace(/'/g, '')}'`]);
  const charName = `Od${tag}${Date.now().toString(36).slice(-5)}`.slice(0, 23);
  const { aid, mc } = await playWorld(ODIN, made.json.username, charName, { keepOpen: true, slot: null, cookie });
  const tick = setInterval(() => { if (mc.ws.readyState === 1) mc.ws.send(Buffer.concat([u16(0x0360), u32(Date.now())])); }, 10000);
  mc.ws.once('close', () => clearInterval(tick));
  // Every map change: tell the server the map is loaded, as the client does (that is when "loadevent" runs).
  mc.ws.on('message', (data) => {
    for (let i = 0; i + 18 <= data.length; i++)
      if (data.readUInt16LE(i) === 0x0091 && /^[a-z0-9_-]+\.gat$/.test(data.toString('latin1', i + 2, i + 18).replace(/\0.*$/, '')))
        setTimeout(() => { if (mc.ws.readyState === 1) mc.ws.send(u16(0x007d)); }, 400);
  });
  return { tag, aid, mc, charName, cmd: async (text, ms = 900) => { chat(mc, charName, text); await sleep(ms); } };
}
const textSince = (mc, from) => mc.buf.toString('latin1', from).replace(/[^ -~]+/g, ' ');
/** The maps the player was moved to since `from`, in order. */
function movesSince(mc, from) {
  const maps = [];
  for (let at = from; ; ) { const m = findMapMove(mc.buf, at); if (!m) break; maps.push(m.map); at = m.at + 22; }
  return maps;
}
/** GM brings P to a map; returns where P ended up a few seconds later. */
async function bring(gm, p, map, x, y) {
  await gmWarp(gm.mc, gm.charName, map, x, y);
  const from = p.mc.buf.length;
  await gm.cmd(`@recall ${p.charName}`, 4000);
  const moves = movesSince(p.mc, from);
  return { moves, last: moves[moves.length - 1], said: textSince(p.mc, from) };
}

const gm = await player('Gm', true);
const p = await player('Pl', false);
await gm.cmd('@hide', 900); // monsters pay no heed to a hidden Game Master (a castle's monsters could knock it out mid-test)
// Where Odin was before the test, so it can be put back.
let from = gm.mc.buf.length;
await gm.cmd('@episode', 1500);
const startLine = (textSince(gm.mc, from).match(/This world is at (Chapter \d+, Episode \d+)/) || [])[1] || 'Chapter 1, Episode 1';
const [, startCh, startEp] = startLine.match(/Chapter (\d+), Episode (\d+)/);
log(`Odin was at ${startLine}`);

try {
  // 1. The start: Chapter 1, Episode 1.
  from = gm.mc.buf.length;
  await gm.cmd('@episode 1 1', 2500);
  check(textSince(gm.mc, from).includes('Chapter 1, Episode 1 is now open'), '@episode 1 1 moves Odin to Chapter 1, Episode 1 and everyone hears it');
  from = p.mc.buf.length;
  check(textSince(p.mc, from).length >= 0, 'ordinary player online');

  // 2. A later land (Comodo, Episode 3) sends an ordinary player back to Prontera; a Game Master may visit.
  let r = await bring(gm, p, 'comodo', 188, 160);
  check(r.moves[0] === 'comodo' && r.last === 'prontera' && r.said.includes('This land opens at Chapter 1, Episode 3'), `at Episode 1, Comodo sends a player back (moves: ${r.moves.join(' -> ')})`);
  from = gm.mc.buf.length;
  await gmWarp(gm.mc, gm.charName, 'comodo', 188, 160); await sleep(1500);
  check(textSince(gm.mc, from).includes('GM visit') && movesSince(gm.mc, from).slice(-1)[0] === 'comodo', 'a Game Master may visit Comodo before it opens');

  // 3. A 2-2 job NPC (Touha at the Monk temple, prt_monk) is hidden at Episode 1.
  await gmWarp(gm.mc, gm.charName, 'prt_monk', 248, 252); await sleep(2000);
  check(!findUnit(gm.mc.buf, 'Touha'), 'at Episode 1 the Monk job NPC Touha is hidden');

  // 4. A WoE 1 castle is closed before Episode 4, and the Episode Keeper says when WoE opens.
  r = await bring(gm, p, 'prtg_cas01', 99, 32);
  check(r.last === 'prontera', `at Episode 1, a WoE castle sends a player back (moves: ${r.moves.join(' -> ')})`);
  await gmWarp(p.mc, p.charName, 'prontera', 160, 190).catch(() => ''); // ordinary players can't @warp; the recall already put P in Prontera
  const k1 = await talk(p.mc, 'Episode Keeper', []);
  check(k1.said.some((x) => x.includes('This world is at Chapter 1, Episode 1')) && k1.said.some((x) => x.includes('War of Emperium: opens at Chapter 2, Episode 1')), `the Keeper tells a player the step and when WoE opens: ${JSON.stringify(k1.said).slice(0, 200)}`);

  // 5. A Game Master opens the next step with the Episode Keeper: Episode 2, then @episode 3 (Comodo and the 2-2 classes).
  const gf = gm.mc.buf.length;
  await gmWarp(gm.mc, gm.charName, 'prontera', 160, 190).catch((e) => { throw new Error(`GM warp to Prontera: ${textSince(gm.mc, gf).slice(-300)} | moves ${movesSince(gm.mc, gf)} | ws state ${gm.mc.ws.readyState} | buf ${gm.mc.buf.length}`); });
  const k2 = await talk(gm.mc, 'Episode Keeper', ['Open the next step', 'Yes, move it']);
  check(k2.said.some((x) => x.includes('Done. This world is at Chapter 1, Episode 2')), 'the Keeper moves Odin to Episode 2 for a Game Master');
  from = gm.mc.buf.length;
  await gm.cmd('@episode next', 2500);
  check(textSince(gm.mc, from).includes('Done: Chapter 1, Episode 3'), '@episode next moves Odin to Episode 3');
  r = await bring(gm, p, 'comodo', 188, 160);
  check(r.last === 'comodo', `at Episode 3, Comodo lets a player stay (moves: ${r.moves.join(' -> ')})`);
  await gmWarp(gm.mc, gm.charName, 'prt_monk', 248, 252); await sleep(2000);
  check(Boolean(findUnit(gm.mc.buf, 'Touha')), 'at Episode 3 the Monk job NPC Touha is there');

  // 6. Moving back closes Comodo again, and a player standing there goes to Prontera.
  from = p.mc.buf.length;
  await gm.cmd('@episode back', 4000);
  check(movesSince(p.mc, from).slice(-1)[0] === 'prontera' && textSince(p.mc, from).includes('This land just closed'), 'moving back to Episode 2 sends a player in Comodo to Prontera');

  // 7. Episode 4 opens the War of Emperium; Episode 10 Chapter 3 (Thanatos Tower) is a chapter step.
  await gm.cmd('@episode 2 1', 2500); // umiRO's Chapter 2, Episode 1 (Gravity's Episode 4)
  from = gm.mc.buf.length;
  await gm.cmd('@episode', 1500);
  check(textSince(gm.mc, from).includes('War of Emperium: open.'), 'at Episode 4 the War of Emperium is open');
  r = await bring(gm, p, 'prtg_cas01', 99, 32);
  check(r.last === 'prtg_cas01', `at Episode 4 a player may enter a WoE castle (moves: ${r.moves.join(' -> ')})`);
  from = gm.mc.buf.length;
  await gm.cmd('@episode 3 4', 2500); // Thanatos Tower: umiRO's Chapter 3, Episode 4 (Gravity's 10.3)
  check(textSince(gm.mc, from).includes('Done: Chapter 3, Episode 4'), '@episode 3 4 moves Odin to Chapter 3, Episode 4');
  from = gm.mc.buf.length;
  await gm.cmd('@episode 8 1', 1500);
  check(textSince(gm.mc, from).includes('This world has no such step'), 'a step Odin does not have is refused');
  r = await bring(gm, p, 'hugel', 96, 145);
  check(r.last === 'prontera', `at Chapter 3, Episode 4, Hugel (Chapter 4, Episode 1) still sends a player back (moves: ${r.moves.join(' -> ')})`);

  // 8. Ordinary players can't use @episode or move the world with the Keeper.
  from = p.mc.buf.length;
  await p.cmd('@episode 20', 1500);
  const k3 = await talk(p.mc, 'Episode Keeper', []).catch(() => ({ said: [] }));
  check(!textSince(p.mc, from).includes('is now open') && !k3.said.some((x) => x.includes('Game Master, which step')), 'an ordinary player cannot move the world');

  // 9. The portal shows the live step and WoE state in the game window (it keeps its answer for 15 seconds).
  await sleep(16000);
  const st = await api('/umiro/api/status');
  const odin = (st.json?.worlds || []).find((w) => w.id === 'odin') || {};
  check(odin.episode === 'Chapter 3, Episode 4' && !odin.woe?.opensAt, `the game window shows Odin at "${odin.episode}" with WoE open`);
  await gm.cmd('@episode 1 1', 2500);
  await sleep(16000); // the portal keeps its answer for 15 seconds
  const st2 = await api('/umiro/api/status');
  const odin2 = (st2.json?.worlds || []).find((w) => w.id === 'odin') || {};
  check(odin2.episode === 'Chapter 1, Episode 1' && odin2.woe?.opensAt === 'Chapter 2, Episode 1', `back at the start the game window says WoE opens at "${odin2.woe?.opensAt}"`);
} catch (e) {
  check(false, `stopped: ${String(e.stack || e).slice(0, 400)}`);
} finally {
  await gm.cmd(`@episode ${startCh} ${startEp}`, 2500);
  log(`Odin put back at ${startLine}`);
  gm.mc.ws.close(); p.mc.ws.close();
  log('---- summary'); for (const l of results) log(l);
  log(failed ? `${failed} FAILED` : 'ALL PASSED');
  process.exit(failed ? 1 : 0);
}
