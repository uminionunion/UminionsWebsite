// umiRO Athena's Server races (Salem, 2026-12-28, MiniPatchOneMore): "Lets have in Athena's Server only three options for Races for
// Chapter 1, Episode 1: "Caramel(LeaveMeAlone), BrownBears, and BlackOnyx" All the other Races get unlocked at Chapter 7 Episode 1 when
// one life starts. ... The Special Effects of Caramel, Brown, and Onyx, do not exist in athena until Chapter 7 Episode 1. This includes
// not being able to create guilds with emperiums (as in, anyone, can create guilds with empperiums, until Chapter 7 Episode 1. when
// Earthlings are the only ones who can, only in Chapter 7 Episode 1 moving forward+)."
// Checks, with Athena's episodes switched by the Admin Hub's switch:
//   1. the creation screen's list (GET /umiro/api/races): the classic server offers Caramel, Brown and Black as colours; the renewal
//      server the same until Chapter 7, Episode 1 is switched on, then all of them with their powers;
//   2. the portal saves Brown on the classic server and refuses LightningFolk there;
//   3. on the classic server (Chapter 1, Episode 1) a Brown character has no race powers (umi_races_live 0, no HP bonus) and founds a
//      guild without being an Earthling;
//   4. the same character playing Chapter 7, Episode 1 (moved to the renewal server) has its powers (umi_race 7, +1% HP a level) and
//      can't found a guild, as it isn't an Earthling;
//   5. playing Chapter 5, Episode 1 on the renewal server, the powers are off again and anyone founds guilds.
// The test leaves Athena's switches as it found them and deletes its characters and guilds.
//   cd uminionswebsite && set -a && . <umiro .env> && set +a && NODE_PATH=umiro/portal/node_modules UMIRO_DEEP_DB_CONTAINER=<db container> \
//     node umiro/tests/e2e-athena-races.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const { api, playWorld, log, PASSWORD, ORIGIN } = await import('./e2e-play.mjs');
const { chat } = await import('./e2e-salem-npcs.mjs');
const { ATHENA_STEPS } = await import('../portal/lib.mjs');

const SERVERS = {
  odin: { name: 'Odin', id: 'odin', login: 2610, char: 2611, map: 2612, db: 'umiro_odin' },
  odinre: { name: 'Athena', id: 'odinre', login: 2640, char: 2641, map: 2642, db: 'umiro_odinre' },
};
const ADMIN = process.env.UMIRO_ADMIN_COOKIE || 'token=tok-1-StorytellingSalem';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (ok, line) => { log(`${ok ? 'PASS' : 'FAIL'}: ${line}`); if (!ok) failed++; };
const sql = (q) => execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', '-N', '-B', '-e', q], { encoding: 'utf8' }).trim();
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const lastPar = (buf, type, from = 0) => { let v; for (let i = from; i + 8 <= buf.length; i++) if (buf.readUInt16LE(i) === 0x00b0 && buf.readUInt16LE(i + 2) === type) v = buf.readInt32LE(i + 4); return v; };

const startOpen = new Set(sql('SELECT step FROM umiro_odin.umiro_athena_open WHERE open = 1').split('\n').filter(Boolean).map(Number));
const flip = (step, open) => api('/umiro/api/admin/athena-step', { method: 'POST', body: { step, open }, origin: ORIGIN, cookie: ADMIN });
async function setOpen(want) {
  const now = new Set(sql('SELECT step FROM umiro_odin.umiro_athena_open WHERE open = 1').split('\n').filter(Boolean).map(Number));
  for (const s of ATHENA_STEPS) {
    if (want.has(s) === now.has(s)) continue;
    const r = await flip(s, want.has(s));
    assert.equal(r.status, 200, `switching ${s}: ${JSON.stringify(r.json)}`);
  }
  await sleep(12000); // both servers read the switches every 10 seconds
}
async function pick(cookie, step) {
  for (let i = 0; ; i++) {
    const r = await api('/umiro/api/athena/episode', { method: 'POST', body: { step }, origin: ORIGIN, cookie });
    if (r.status !== 429 || i > 6) return r;
    await sleep(15000);
  }
}
const id = 100000 + Math.floor(Math.random() * 800000);
const cookie = `token=tok-${id}-uRa${id.toString(36)}`;
const made = await api('/umiro/api/account', { method: 'POST', body: { password: PASSWORD, sex: 'F' }, origin: ORIGIN, cookie });
assert.ok(made.json?.username, JSON.stringify(made.json));
const username = made.json.username;
sql(`UPDATE umiro_login.login SET group_id = 99 WHERE userid = '${username.replace(/'/g, '')}'`); // @guild and @blvl
const aid = Number(sql(`SELECT account_id FROM umiro_login.login WHERE userid = '${username.replace(/'/g, '')}'`));
const charName = `Ra${Date.now().toString(36).slice(-6)}`;
const guilds = [];
async function enter(world) {
  const has = Number(sql(`SELECT COUNT(*) FROM ${SERVERS[world].db}.\`char\` WHERE account_id = ${aid}`));
  const r = await playWorld(SERVERS[world], username, charName, { keepOpen: true, slot: has ? 0 : null, cookie });
  const tick = setInterval(() => { if (r.mc.ws.readyState === 1) r.mc.ws.send(Buffer.concat([u16(0x0360), u32(Date.now())])); }, 10000);
  r.mc.ws.once('close', () => clearInterval(tick));
  await sleep(3500); // the race script waits for Athena's own log-in check
  return r;
}
const cmd = async (r, text, ms = 900) => { chat(r.mc, charName, text); await sleep(ms); };
const reg = (world, key) => sql(`SELECT IFNULL((SELECT r.value FROM ${SERVERS[world].db}.char_reg_num r JOIN ${SERVERS[world].db}.\`char\` c ON c.char_id = r.char_id WHERE c.name = '${charName}' AND r.\`key\` = '${key}' AND r.\`index\` = 0), 0)`);
/** Founds a guild with @guild and says whether it was made. */
async function guild(r, world) {
  const g = `Rg${Date.now().toString(36).slice(-6)}`;
  guilds.push([world, g]);
  const from = r.mc.buf.length;
  await cmd(r, `@guild ${g}`, 2500);
  const made = sql(`SELECT COUNT(*) FROM ${SERVERS[world].db}.guild WHERE name = '${g}'`) === '1';
  if (made) await cmd(r, `@breakguild`, 2500); // so the next @guild can found another one
  return { made, told: r.mc.buf.toString('latin1', from).includes('Only Earthlings can found a guild') };
}

try {
  // 1. The creation screen's list.
  await setOpen(new Set(ATHENA_STEPS.filter((s) => s !== 201)));
  let o = await api('/umiro/api/races?world=odin', {}), re = await api('/umiro/api/races?world=odinre', {});
  check(JSON.stringify(o.json?.races) === '[3,6,7]' && o.json?.powers === false, `classic server offers ${JSON.stringify(o.json)}`);
  check(JSON.stringify(re.json?.races) === '[3,6,7]' && re.json?.powers === false, `renewal server before Chapter 7, Episode 1 offers ${JSON.stringify(re.json)}`);
  await setOpen(new Set(ATHENA_STEPS));
  o = await api('/umiro/api/races?world=odin', {}); re = await api('/umiro/api/races?world=odinre', {});
  const salem = await api('/umiro/api/races?world=salem', {});
  check(JSON.stringify(o.json?.races) === '[3,6,7]', `classic server with Chapter 7, Episode 1 on still offers ${JSON.stringify(o.json?.races)}`);
  check(re.json?.races?.length === 14 && re.json?.powers === true, `renewal server with Chapter 7, Episode 1 on offers ${re.json?.races?.length} races with powers`);
  check(salem.json?.races?.length === 14 && salem.json?.powers === true, `Salem's offers ${salem.json?.races?.length} races`);

  // 2. A Brown character on the classic server.
  await pick(cookie, 11);
  const first = await enter('odin');
  first.mc.ws.close();
  await sleep(2000);
  const lightning = await api('/umiro/api/skin', { method: 'POST', body: { world: 'odin', name: charName, tone: 4 }, origin: ORIGIN, cookie });
  const brown = await api('/umiro/api/skin', { method: 'POST', body: { world: 'odin', name: charName, tone: 6 }, origin: ORIGIN, cookie });
  const look = sql(`SELECT clothes_color FROM umiro_odin.\`char\` WHERE name = '${charName}'`);
  check(lightning.status === 400 && brown.status === 200 && look === '106', `classic server: LightningFolk refused (${lightning.status}: ${lightning.json?.error}), Brown saved (${brown.status}), look ${look}`);

  // 3. Chapter 1, Episode 1: a colour only, and anyone founds guilds.
  let r = await enter('odin');
  await cmd(r, '@blvl 49', 1500);
  const hpClassic = lastPar(r.mc.buf, 6);
  let g = await guild(r, 'odin');
  r.mc.ws.close(); await sleep(2500);
  check(reg('odin', 'umi_races_live') === '0' && reg('odin', 'umi_race') === '0', `Chapter 1, Episode 1: Brown has no powers (umi_races_live ${reg('odin', 'umi_races_live')}, umi_race ${reg('odin', 'umi_race')})`);
  check(g.made && !g.told, `Chapter 1, Episode 1: a Brown character founds a guild (${g.made ? 'made' : 'NOT made'})`);

  // 4. Chapter 7, Episode 1 (one life): the powers count.
  const moved = await pick(cookie, 201);
  check(moved.status === 200, `picked Chapter 7, Episode 1 (${moved.status}${moved.json?.error ? ': ' + moved.json.error : ''})`);
  r = await enter('odinre');
  await cmd(r, '@blvl 49', 1500);
  const hpCh7 = lastPar(r.mc.buf, 6);
  g = await guild(r, 'odinre');
  r.mc.ws.close(); await sleep(2500);
  check(reg('odinre', 'umi_races_live') === '1' && reg('odinre', 'umi_race') === '7', `Chapter 7, Episode 1: Brown's powers count (umi_races_live ${reg('odinre', 'umi_races_live')}, umi_race ${reg('odinre', 'umi_race')})`);
  check(hpClassic > 0 && hpCh7 >= Math.floor(hpClassic * 1.4), `Chapter 7, Episode 1: max HP at level 50 ${hpClassic} on Chapter 1 -> ${hpCh7} (+50% for ChocolateBears; renewal rules differ a little)`);
  check(!g.made && g.told, `Chapter 7, Episode 1: a Brown character can't found a guild (${g.made ? 'made' : 'not made'}, ${g.told ? 'told why' : 'NOT told'})`);

  // 5. Chapter 5, Episode 1 on the same server: the powers are off again.
  await pick(cookie, 141);
  r = await enter('odinre');
  g = await guild(r, 'odinre');
  r.mc.ws.close(); await sleep(2500);
  check(reg('odinre', 'umi_races_live') === '0' && g.made, `Chapter 5, Episode 1: no powers (umi_races_live ${reg('odinre', 'umi_races_live')}), and a guild is founded (${g.made ? 'made' : 'NOT made'})`);
} finally {
  for (const [world, g] of guilds) sql(`DELETE FROM ${SERVERS[world].db}.guild WHERE name = '${g}'`);
  for (const w of ['odin', 'odinre']) sql(`DELETE FROM ${SERVERS[w].db}.\`char\` WHERE account_id = ${aid}`);
  sql(`DELETE FROM umiro_odin.umiro_athena_choice WHERE account_id = ${aid}`);
  await setOpen(startOpen);
}
log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
