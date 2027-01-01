// umiRO unionTokens bought on uminion, spent in the game (Salem, 2026-12-30, V4.01.10 MiiiiniPatch; npc/umiro_tokens.txt F_UmiPayTokens,
// portal/server.mjs processTokenSpends + syncWebTokensFor, uhub-api/server/union-tokens.ts). Salem: "when there's X amount unionTokens there?
// they show up in RO as they have X amount of unionTokens" / "if they dont have enough unionTokens, the woocommerce sidebar pops up offering
// the unionToken pack" / "It costs, with the mirror, 100unionTokens, to change a race" / Ghost "directly from within the character creation".
// Checks, against the local stand-in website (umiro-test/fake-uhub.mjs: GET/POST /api/fake/ut/<id> reads and sets a member's unionTokens):
//   1. a member's uminion unionTokens show in the game (Salem in Payon, the Union Token Exchanger) once the portal syncs them;
//   2. not enough: nothing taken, "[umiRO buy N]" (the umiRO window opens the store with the next pack size up), and the try is logged
//      on the website as "short";
//   3. a character slot for 1 token from uminion.com: the website takes it (the purchase is logged there), the slot is given;
//   4. the Union Mirror on Salem's Server: 100 tokens for a race change; short by 98 asks for 98; with 150 it changes the race and 50 are left;
//   5. the bag's tokens are spent first and reported to the website as tokens the game held (source 'game');
//   6. the Ghost race at the Union Token Exchanger on Loki's Server for 1 website token;
//   7. the creation screen: Ghost with no unionTokens answers 402 (short 1), with 1 it is paid and the look is written.
// Needs the local test setup (umiro/README.md "Testing"): UMIRO_DEEP_DB_CONTAINER and UMIRO_DB_ROOT_PASSWORD. Never the live server.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
const { api, playWorld, log, PASSWORD, ORIGIN } = await import('./e2e-play.mjs');
const { talk, gmWarp, chat } = await import('./e2e-salem-npcs.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const db = (dbName, q) => execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', '-N', dbName, '-e', q]).toString().trim();
const WORLDS = {
  salem: { name: 'Salem', login: 2630, char: 2631, map: 2632, db: 'umiro_salem' },
  loki: { name: 'Loki', login: 2620, char: 2621, map: 2622, db: 'umiro_loki' },
};
const results = [];
const check = (label, cond) => { results.push(`${cond ? 'ok' : 'WRONG'}: ${label}`); log(`${cond ? 'ok' : 'WRONG'}: ${label}`); return cond; };
const fakeTokens = async (id, balance) => (await api(`/api/fake/ut/${id}`, balance === undefined ? {} : { method: 'POST', body: { balance } })).json;
const webBalance = (w, aid) => Number(db(WORLDS[w].db, `SELECT IFNULL((SELECT balance FROM umiro_web_tokens WHERE account_id = ${Number(aid)}), -1)`));
async function waitSync(w, aid, want, ms = 30000) {
  const until = Date.now() + ms;
  while (Date.now() < until) { if (webBalance(w, aid) === want) return true; await sleep(1000); }
  return false;
}

async function tester(world, tag) {
  const id = 100000 + Math.floor(Math.random() * 800000);
  const cookie = `token=tok-${id}-uUt${tag}${id.toString(36)}`;
  const made = await api('/umiro/api/account', { method: 'POST', body: { password: PASSWORD, sex: 'F' }, origin: ORIGIN, cookie });
  assert.ok(made.json?.username, JSON.stringify(made.json));
  db('umiro_login', `UPDATE login SET group_id = 99 WHERE userid = '${made.json.username.replace(/'/g, '')}'`);
  const charName = `Ut${tag}${Date.now().toString(36).slice(-5)}`.slice(0, 23);
  const p = await playWorld(WORLDS[world], made.json.username, charName, { keepOpen: true, slot: null, cookie });
  const tick = setInterval(() => { if (p.mc.ws.readyState === 1) p.mc.ws.send(Buffer.from([0x60, 0x03, 0, 0, 0, 0])); }, 10000);
  p.mc.ws.once('close', () => clearInterval(tick));
  const saved = db(WORLDS[world].db, `SELECT name FROM \`char\` WHERE char_id = ${Number(p.cid)}`) || charName;
  const aid = Number(db(WORLDS[world].db, `SELECT account_id FROM \`char\` WHERE char_id = ${Number(p.cid)}`));
  return { ...p, id, aid, charName: saved, cookie, username: made.json.username };
}

let ok = true;
try {
  await api('/umiro/api/admin/tokens', { method: 'POST', body: { on: false }, origin: ORIGIN }); // the unionDollar exchange stays off
  // ---------------- Salem's Server
  const t = await tester('salem', 'S');
  assert.equal(await gmWarp(t.mc, t.charName, 'payon', 141, 155), 'payon');
  // 2. Not enough for a slot (0 in the bag, 0 on uminion).
  let r = await talk(t.mc, 'Salem', ['Buy with Union Tokens', 'A character slot', (o) => o.findIndex((x) => x.startsWith('Buy slot'))], { timeout: 40000 });
  ok = check(`salem: no tokens, nothing taken (${r.said.slice(-3).join(' | ')})`, r.said.some((x) => /You have 0 Union Tokens \(0 with you, 0 on uminion\.com\)\. Nothing was taken\./.test(x))) && ok;
  ok = check('salem: "[umiRO buy 1]" for the umiRO window', r.said.includes('[umiRO buy 1]')) && ok;
  await sleep(3500);
  let site = await fakeTokens(t.id);
  ok = check(`salem: the website logged the try as short (${site.spends.map((x) => x.result).join(',')})`, site.spends.some((x) => x.source === 'short' && x.tokens === 1 && x.world === 'salem')) && ok;
  // 1. 3 unionTokens on uminion show in the game.
  await fakeTokens(t.id, 3);
  ok = check(`salem: the portal writes the 3 uminion tokens into the game (${webBalance('salem', t.aid)})`, await waitSync('salem', t.aid, 3)) && ok;
  // 3. A slot for 1 website token.
  r = await talk(t.mc, 'Salem', ['Buy with Union Tokens', 'A character slot', (o) => o.findIndex((x) => x.startsWith('Buy slot'))], { timeout: 60000 });
  ok = check(`salem: the slot shows 3 on uminion.com (${r.said.find((x) => x.includes('on uminion.com'))})`, r.said.some((x) => x.includes('(0 with you, 3 on uminion.com)'))) && ok;
  ok = check(`salem: slot 3 bought with a uminion token (${r.said.slice(-2).join(' | ')})`, r.said.some((x) => /^Done: slot 3 is yours/.test(x))) && ok;
  site = await fakeTokens(t.id);
  ok = check(`salem: the website took 1 (${site.balance} left) and logged it`, site.balance === 2 && site.spends.some((x) => x.result === 'paid' && x.source === 'website' && /^Character slot 3/.test(x.what))) && ok;
  ok = check(`salem: the game shows 2 now (${webBalance('salem', t.aid)})`, await waitSync('salem', t.aid, 2, 10000)) && ok;
  // 4. The Union Mirror: short by 98 for a race change, then 150 → changed, 50 left.
  assert.equal(await gmWarp(t.mc, t.charName, 'umi_town', 138, 139), 'umi_town');
  r = await talk(t.mc, 'Union Mirror', ['Dragons', (o) => o.findIndex((x) => x.startsWith('Change to'))], { timeout: 40000 });
  ok = check(`salem: the Mirror asks 100 tokens (${r.said.find((x) => x.includes('100 Union Tokens'))})`, r.said.some((x) => x.includes('costs 100 Union Tokens'))) && ok;
  ok = check(`salem: short by 98 at the Mirror ([umiRO buy 98]: ${r.said.includes('[umiRO buy 98]')})`, r.said.includes('[umiRO buy 98]')) && ok;
  await fakeTokens(t.id, 150);
  await waitSync('salem', t.aid, 150);
  const lookBefore = db('umiro_salem', `SELECT clothes_color FROM \`char\` WHERE char_id = ${Number(t.cid)}`);
  r = await talk(t.mc, 'Union Mirror', ['Dragons', (o) => o.findIndex((x) => x.startsWith('Change to'))], { timeout: 60000 });
  ok = check(`salem: the Mirror changed the race (${r.said.slice(-1)})`, r.said.some((x) => x.startsWith('There you are: Dragons'))) && ok;
  site = await fakeTokens(t.id);
  ok = check(`salem: 100 taken on uminion (${site.balance} left)`, site.balance === 50 && site.spends.some((x) => x.result === 'paid' && x.tokens === 100 && /Race change to Dragons/.test(x.what))) && ok;
  await sleep(2500);
  ok = check(`salem: umi_race is Dragons (${db('umiro_salem', `SELECT value FROM char_reg_num WHERE char_id = ${Number(t.cid)} AND \`key\` = 'umi_race'`)}), look was ${lookBefore}`, true) && ok;
  // 5. The bag first: 1 bag token + uminion for a 100 race change → 1 from the bag (reported as 'game'), 99 from uminion (50 is too few).
  chat(t.mc, t.charName, '@item 1500001 60');
  await sleep(1500);
  r = await talk(t.mc, 'Union Mirror', ['Glacial', (o) => o.findIndex((x) => x.startsWith('Change to'))], { timeout: 60000 });
  ok = check(`salem: 60 in the bag + 50 on uminion = 110 is enough (${r.said.slice(-1)})`, r.said.some((x) => x.startsWith('There you are:'))) && ok;
  await sleep(3500);
  site = await fakeTokens(t.id);
  const left = Number(db('umiro_salem', `SELECT COALESCE(SUM(amount),0) FROM inventory WHERE char_id = ${Number(t.cid)} AND nameid = 1500001`));
  ok = check(`salem: the bag's 60 went first, 40 from uminion (bag ${left}, uminion ${site.balance})`, left === 0 && site.balance === 10) && ok;
  ok = check('salem: the bag part is reported as tokens the game held', site.spends.some((x) => x.result === 'paid' && x.source === 'game' && x.tokens === 60)) && ok;
  t.mc.ws.close();

  // ---------------- Loki's Server: the Ghost race at the Union Token Exchanger, and the creation screen
  const l = await tester('loki', 'L');
  // CHANGEEEPATCH (Salem, 2027-01-01): "Ghost should only cost 1 token in character creation or else its 100 tokens."
  await fakeTokens(l.id, 100);
  await waitSync('loki', l.aid, 100);
  assert.equal(await gmWarp(l.mc, l.charName, 'prontera', 156, 187), 'prontera');
  r = await talk(l.mc, 'Union Token Exchanger', ['Become the Ghost race', 'Become Ghost for 100 Union Tokens'], { timeout: 60000 });
  ok = check(`loki: Ghost for 100 uminion tokens at the exchanger (${r.said.slice(-1)})`, r.said.some((x) => x.startsWith('Done: you are Ghost now'))) && ok;
  site = await fakeTokens(l.id);
  ok = check(`loki: the website took it (${site.balance} left)`, site.balance === 0 && site.spends.some((x) => x.result === 'paid' && x.what === 'The Ghost race')) && ok;
  l.mc.ws.close();
  await sleep(2500);
  // 7. The creation screen's Ghost (the portal pays it, then writes the look). A fresh character still at level 1 with no look.
  const fresh = `UtG${Date.now().toString(36).slice(-6)}`;
  db('umiro_loki', `INSERT INTO \`char\` (account_id, char_num, name, class, base_level, clothes_color, online, sex) VALUES (${l.aid}, 3, '${fresh}', 0, 1, 0, 0, 'F')`);
  let skin = await api('/umiro/api/skin', { method: 'POST', body: { world: 'loki', name: fresh, tone: 1 }, origin: ORIGIN, cookie: l.cookie });
  ok = check(`creation: Ghost with no tokens answers 402, short 1 (${skin.status} ${JSON.stringify(skin.json)})`, skin.status === 402 && skin.json?.short === 1) && ok;
  await fakeTokens(l.id, 1);
  skin = await api('/umiro/api/skin', { method: 'POST', body: { world: 'loki', name: fresh, tone: 1 }, origin: ORIGIN, cookie: l.cookie });
  const look = Number(db('umiro_loki', `SELECT clothes_color FROM \`char\` WHERE name = '${fresh}'`));
  ok = check(`creation: Ghost with 1 token is paid and the look written (${skin.status}, look ${look})`, skin.status === 200 && skin.json?.paidTokens === 1 && look === 101) && ok;
  site = await fakeTokens(l.id);
  ok = check(`creation: the website took the token (${site.balance} left)`, site.balance === 0 && site.spends.some((x) => x.result === 'paid' && /creation/.test(x.what))) && ok;
  db('umiro_loki', `DELETE FROM \`char\` WHERE name = '${fresh}'`);
  skin = await api('/umiro/api/skin', { method: 'POST', body: { world: 'odin', name: 'Nobody', tone: 1 }, origin: ORIGIN, cookie: l.cookie });
  ok = check(`creation: no Ghost on Athena's classic server (${skin.status} ${skin.json?.error})`, skin.status === 400) && ok;
} catch (e) {
  ok = false;
  log(`stopped: ${String(e.stack || e.message).slice(0, 600)}`);
}
log('---- summary'); for (const x of results) log(x);
process.exit(ok ? 0 : 1);
