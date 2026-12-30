// umiRO Union Tokens on every world (Salem, 2026-12-28, OneeeMorePatchhh; umiro/README-salem.md "Union Tokens on every world").
// Checks, on Loki's and Athena's Servers (Salem's own exchange is in e2e-salem-deep.mjs, parts tokens and tokens2):
//   1. while Union Tokens are off, the Union Token Exchanger in Prontera says so and offers nothing;
//   2. the Admin Hub switch (POST /umiro/api/admin/tokens as user id 1) turns them on for every world at once;
//   3. $1 -> 10 Union Tokens: the tokens land in the bag only after the website took the dollar ('paid'), and the purchase is in the
//      admin's log (umiro_token_log) with its steps;
//   4. Athena's exchange works the same and its tokens are Athena's (its own table);
//   5. switching the admin switch off turns them off again (Athena's Server hasn't opened the third classes here).
// Needs the local test setup (umiro/README.md "Testing"): UMIRO_DEEP_DB_CONTAINER and UMIRO_DB_ROOT_PASSWORD. Never the live server.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
const { api, playWorld, log, PASSWORD, ORIGIN } = await import('./e2e-play.mjs');
const { talk, gmWarp } = await import('./e2e-salem-npcs.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const db = (dbName, q) => execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', '-N', dbName, '-e', q]).toString().trim();
const WORLDS = { loki: { name: 'Loki', login: 2620, char: 2621, map: 2622, db: 'umiro_loki' }, odin: { name: 'Odin', login: 2610, char: 2611, map: 2612, db: 'umiro_odin' } };
const results = [];
const check = (label, cond) => { results.push(`${cond ? 'ok' : 'WRONG'}: ${label}`); log(`${cond ? 'ok' : 'WRONG'}: ${label}`); return cond; };
const adminSwitch = async (on) => api('/umiro/api/admin/tokens', { method: 'POST', body: { on }, origin: ORIGIN });

async function tester(world, tag) {
  const id = 100000 + Math.floor(Math.random() * 800000);
  const cookie = `token=tok-${id}-uTk${tag}${id.toString(36)}`;
  const made = await api('/umiro/api/account', { method: 'POST', body: { password: PASSWORD, sex: 'M' }, origin: ORIGIN, cookie });
  assert.ok(made.json?.username, JSON.stringify(made.json));
  db('umiro_login', `UPDATE login SET group_id = 99 WHERE userid = '${made.json.username.replace(/'/g, '')}'`);
  const charName = `Tk${tag}${Date.now().toString(36).slice(-5)}`.slice(0, 23);
  const p = await playWorld(WORLDS[world], made.json.username, charName, { keepOpen: true, slot: null, cookie });
  const tick = setInterval(() => { if (p.mc.ws.readyState === 1) p.mc.ws.send(Buffer.from([0x60, 0x03, 0, 0, 0, 0])); }, 10000);
  p.mc.ws.once('close', () => clearInterval(tick));
  // On Loki's Server the portal renames every new character AnonymousN, and the game reads chat (a Game Master's @commands) only under
  // the character's own name, so take the name the world saved.
  const saved = db(WORLDS[world].db, `SELECT name FROM \`char\` WHERE char_id = ${Number(p.cid)}`) || charName;
  return { ...p, charName: saved, cookie };
}
const tokensIn = (t, from) => { let n = 0; for (let i = from; i + 10 <= t.mc.buf.length; i++) { const op = t.mc.buf.readUInt16LE(i); if ((op === 0x0b41 || op === 0x0a37 || op === 0x0a0c) && t.mc.buf.readUInt32LE(i + 6) === 1500001) n += t.mc.buf.readUInt16LE(i + 4); } return n; };

let ok = true;
try {
  // Start from off (the test database's Athena is well before the third classes).
  let r = await adminSwitch(false);
  ok = check(`admin switch off answers (${r.status}, on=${r.json?.on})`, r.status === 200 && r.json?.on === false) && ok;
  for (const world of ['loki', 'odin']) {
    const t = await tester(world, world === 'loki' ? 'L' : 'A');
    assert.equal(await gmWarp(t.mc, t.charName, 'prontera', 156, 187), 'prontera');
    await adminSwitch(false);
    let said = (await talk(t.mc, 'Union Token Exchanger', ['Not now'])).said;
    // ~~"Union Tokens aren't open yet"~~ MiiiiniPatch: off, the exchange is closed but character slots are still sold (1 Union Token each).
    ok = check(`${world}: off, the exchanger says so (${said.slice(-2).join(' | ')})`, said.some((x) => x.startsWith("The unionDollar exchange isn't open yet")) && said.some((x) => x.startsWith('Character slots are here already: 1 Union Token each'))) && ok;
    r = await adminSwitch(true);
    ok = check(`${world}: the admin switch turns them on (${r.json?.on})`, r.status === 200 && r.json?.on === true) && ok;
    const from = t.mc.buf.length;
    const res = await talk(t.mc, 'Union Token Exchanger', ['Exchange unionDollars', { input: 1 }, 'Yes, exchange $1.00 for 10 Union Tokens'], { timeout: 40000 });
    await sleep(1500);
    ok = check(`${world}: $1 -> 10 Union Tokens (${res.said.slice(-3).join(' | ')})`, res.said.some((x) => x.startsWith('Done: $1.00 for 10 Union Tokens.'))) && ok;
    ok = check(`${world}: 10 tokens in the bag (${tokensIn(t, from)})`, tokensIn(t, from) === 10) && ok;
    const row = db(WORLDS[world].db, `SELECT CONCAT(state, ':', credited) FROM umiro_ud_exchange WHERE char_name = '${t.charName}' ORDER BY id DESC LIMIT 1`);
    ok = check(`${world}: its own exchange row is paid and handed over (${row})`, row === 'paid:1') && ok;
    const steps = db('umiro_login', `SELECT GROUP_CONCAT(step ORDER BY id) FROM umiro_token_log WHERE world = '${world}' AND char_name = '${t.charName}'`);
    ok = check(`${world}: the admin's log has its steps (${steps})`, steps === 'asked,paid') && ok;
    t.mc.ws.close();
  }
  // The Admin Hub report shows the purchases.
  const rep = await api('/umiro/api/admin');
  const p = rep.json?.tokens?.purchases ?? [];
  ok = check(`the Admin Hub report lists them (${p.length} purchases, on=${rep.json?.tokens?.on})`, p.some((x) => x.world === 'loki' && x.state === 'paid') && p.some((x) => x.world === 'odin' && x.state === 'paid')) && ok;
  r = await adminSwitch(false);
  ok = check(`switched off again (${r.json?.on})`, r.json?.on === false) && ok;
  db('umiro_loki', "SELECT 1"); // the worlds' rows stay as the record
} catch (e) {
  ok = false;
  log(`stopped: ${String(e.stack || e.message).slice(0, 400)}`);
  await adminSwitch(false).catch(() => {});
}
log('---- summary'); for (const x of results) log(x);
process.exit(ok ? 0 : 1);
