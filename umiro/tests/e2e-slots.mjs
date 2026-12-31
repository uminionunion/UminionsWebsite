// umiRO character slots for Union Tokens (Salem, 2026-12-28; rathena/npc/umiro_char_slots.txt, rathena/tools/umiro_slots.hpp).
// Salem: "they should be able to purchase up to as many character slots as theyd like (up to a max of 6. can only have 6 max character
// slots in Loki, Salem, and Athena. Each Character Slot costs double than the last)"; the first extra slot: "100 tokens".
// MiiiiniPatch (Salem, 2026-12-30): "Lets also make "creating a new character slot" for all three servers, cost, only 1 unionToken each, so i
// can test purchasing a character slot". Every slot costs 1 Union Token now (~~100, 200, 400, 800, 1,600~~), sold whether or not the
// unionDollar exchange is open.
// Checks, on Loki's Server (the Union Token Exchanger), Salem's Server (Salem outside Payon's weapon shop) and Athena's (the exchanger):
//   1. the character server holds each account to its slots: a character in a slot past them is refused;
//   2. too few tokens buys nothing and takes nothing;
//   3. ~~the prices are 100, 200, 400, 800, 1,600~~ every slot costs 1 Union Token, and the slots stop at 6 ("the most there can be");
//   4. the character server then says 6 (the "producible" slots it sends the game page) and lets a character into the new slot;
//   5. a slot bought on Athena's classic server counts on its renewal server too.
// Needs the local test setup (umiro/README.md "Testing"): UMIRO_DEEP_DB_CONTAINER and UMIRO_DB_ROOT_PASSWORD. Never the live server.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
const { api, open, waitFor, str, playWorld, log, PASSWORD, ORIGIN } = await import('./e2e-play.mjs');
const { talk, chat, gmWarp } = await import('./e2e-salem-npcs.mjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const db = (dbName, q) => execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', '-N', dbName, '-e', q]).toString().trim();
const WORLDS = {
  loki: { name: 'Loki', login: 2620, char: 2621, map: 2622, db: 'umiro_loki', base: 1, npc: 'Union Token Exchanger', at: ['prontera', 156, 187] },
  salem: { name: 'Salem', login: 2630, char: 2631, map: 2632, db: 'umiro_salem', base: 2, npc: 'Salem', at: ['payon', 141, 155] },
  odin: { name: 'Odin', login: 2610, char: 2611, map: 2612, db: 'umiro_odin', base: 1, npc: 'Union Token Exchanger', at: ['prontera', 156, 187] },
  odinre: { name: 'Athena', id: 'odinre', login: 2640, char: 2641, map: 2642, db: 'umiro_odinre', base: 1 },
};
const results = [];
const check = (label, cond) => { results.push(`${cond ? 'ok' : 'WRONG'}: ${label}`); log(`${cond ? 'ok' : 'WRONG'}: ${label}`); return cond; };

// The character screen: logs in to the world's login and character servers, reads the slots the character server sends
// (HC_ACCEPT_ENTER2, 0x082d: normal, premium, billing, producible, total) and, when asked, tries to make a character in `makeSlot`.
// Answers { producible, made } (made: true, false for refused, or undefined when not tried).
async function charScreen(w, typed, cookie, makeSlot) {
  const wid = w.id || w.name.toLowerCase();
  const lc = await open(`${wid}:${w.login}`, { cookie });
  lc.ws.send(Buffer.concat([Buffer.from([0x64, 0x00]), Buffer.from([55, 0, 0, 0]), str(typed, 24), str(PASSWORD, 24), Buffer.from([1])]));
  const a = await waitFor(lc, (b) => (b.length >= 4 && b.readUInt16LE(0) === 0x0ac4 && b.length >= b.readUInt16LE(2) ? b : undefined), 15000, 'login answer');
  const l1 = a.readUInt32LE(4), aid = a.readUInt32LE(8), l2 = a.readUInt32LE(12), sex = a.readUInt8(46);
  lc.ws.close();
  const cc = await open(`${wid}:${w.char}`, { cookie });
  const enter = Buffer.alloc(17); enter.writeUInt16LE(0x65, 0); enter.writeUInt32LE(aid, 2); enter.writeUInt32LE(l1, 6); enter.writeUInt32LE(l2, 10); enter.writeUInt8(sex, 16);
  cc.ws.send(enter);
  const head = await waitFor(cc, (b) => (b.length >= 4 + 9 && b.readUInt32LE(0) === aid && b.readUInt16LE(4) === 0x082d ? b : undefined), 15000, 'character screen');
  const producible = head.readUInt8(4 + 7);
  let made;
  if (makeSlot !== undefined) {
    await sleep(800);
    cc.buf = Buffer.alloc(0);
    const name = `Sl${Date.now().toString(36).slice(-7)}`;
    const make = Buffer.alloc(36); make.writeUInt16LE(0x0a39, 0); str(name, 24).copy(make, 2); make.writeUInt8(makeSlot, 26); make.writeUInt16LE(1, 27); make.writeUInt16LE(1, 29); make.writeUInt32LE(0, 31); make.writeUInt8(1, 35);
    cc.ws.send(make);
    const r = await waitFor(cc, (b) => { for (let i = 0; i + 2 <= b.length; i++) { const op = b.readUInt16LE(i); if (op === 0x0b6f) return 'made'; if (op === 0x006e && i + 3 <= b.length) return `refused, code ${b[i + 2]}`; } return undefined; }, 15000, 'new character answer');
    made = r === 'made'; if (!made) log(`${w.name}: new character in slot ${makeSlot + 1}: ${r}`);
  }
  cc.ws.close();
  return { producible, made, aid };
}

async function tester(world, tag) {
  const id = 100000 + Math.floor(Math.random() * 800000);
  const typed = `uSl${tag}${id.toString(36)}`;
  const cookie = `token=tok-${id}-${typed}`;
  const made = await api('/umiro/api/account', { method: 'POST', body: { password: PASSWORD, sex: 'M' }, origin: ORIGIN, cookie });
  assert.ok(made.json?.username, JSON.stringify(made.json));
  db('umiro_login', `UPDATE login SET group_id = 99 WHERE userid = '${made.json.username.replace(/'/g, '')}'`);
  const charName = `Sl${tag}${Date.now().toString(36).slice(-5)}`.slice(0, 23);
  // The account's first character, made and logged out again, so the character screen can be checked before the purchase.
  await playWorld(WORLDS[world], made.json.username, charName, { slot: null, cookie });
  await sleep(2500);
  return { username: made.json.username, cookie, typed };
}
async function playIn(world, t) {
  const p = await playWorld(WORLDS[world], t.username, 'x', { keepOpen: true, slot: 0, cookie: t.cookie });
  const tick = setInterval(() => { if (p.mc.ws.readyState === 1) p.mc.ws.send(Buffer.from([0x60, 0x03, 0, 0, 0, 0])); }, 10000);
  p.mc.ws.once('close', () => clearInterval(tick));
  const saved = db(WORLDS[world].db, `SELECT name FROM \`char\` WHERE char_id = ${Number(p.cid)}`) || charName;
  return { ...t, ...p, charName: saved };
}

// The talk path to the slot sale on this world.
const toSale = (world) => (world === 'salem' ? ['Buy with Union Tokens', 'A character slot'] : ['Buy a character slot']); // the exchanger's first menu, tokens off or on

let ok = true;
try {
  // ~~the exchangers sell only while tokens are on~~ MiiiiniPatch: slots are sold with tokens off too (the exchange stays off).
  await api('/umiro/api/admin/tokens', { method: 'POST', body: { on: false }, origin: ORIGIN });
  for (const world of (process.env.UMIRO_SLOT_WORLDS || 'loki,salem,odin').split(',')) { // UMIRO_SLOT_WORLDS=loki runs one world
    const w = WORLDS[world];
    const t = await tester(world, world[0].toUpperCase());
    // 1. The character server holds the account to the world's own slots: the slot after them is refused.
    let s = await charScreen(w, t.typed, t.cookie, w.base);
    ok = check(`${world}: the character server says ${w.base} slot(s) (${s.producible}) and refuses a character in slot ${w.base + 1} (${s.made === false ? 'refused' : 'made'})`, s.producible === w.base && s.made === false) && ok;
    await sleep(1500);
    Object.assign(t, await playIn(world, t));
    assert.equal(await gmWarp(t.mc, t.charName, ...w.at), w.at[0]);
    // 2. Too few tokens: nothing bought, nothing taken.
    let r = await talk(t.mc, w.npc, [...toSale(world), (o) => o.findIndex((x) => x.startsWith('Buy slot'))]);
    ok = check(`${world}: no tokens buys nothing (${r.said.slice(-3).join(' | ')})`, r.said.some((x) => /costs 1 Union Token\. You have 0 Union Tokens \(0 with you, 0 on uminion\.com\)\. Nothing was taken\./.test(x))) && ok;
    // MiiiiniPatch: "[umiRO buy 1]" goes to the umiRO window (the game page hides it), which opens the store with the 1-token pack.
    ok = check(`${world}: short by 1 opens the store with the 1-token pack ([umiRO buy 1])`, r.said.includes('[umiRO buy 1]')) && ok;
    // 3. ~~100, 200, 400, 800, 1,600~~ 1 token each, and then the most there can be.
    chat(t.mc, t.charName, '@item 1500001 3200');
    await sleep(1500);
    const prices = [];
    for (let n = w.base; n < 6; n++) {
      r = await talk(t.mc, w.npc, [...toSale(world), (o) => o.findIndex((x) => x.startsWith('Buy slot'))]);
      const m = r.said.map((x) => /^Done: slot (\d+) is yours/.exec(x)).find(Boolean);
      const price = Number(r.said.map((x) => /costs (?:\^0000FF)?(\d+) Union Tokens?/.exec(x)).find(Boolean)?.[1]);
      prices.push(price);
      ok = check(`${world}: bought slot ${n + 1} for ${price} (${m ? 'done' : r.said.slice(-2).join(' | ')})`, m && Number(m[1]) === n + 1) && ok;
    }
    // ~~const want = [100, 200, 400, 800, 1600].slice(0, 6 - w.base);~~
    const want = [1, 1, 1, 1, 1].slice(0, 6 - w.base);
    ok = check(`${world}: each slot costs 1 Union Token (${prices.join(', ')})`, JSON.stringify(prices) === JSON.stringify(want)) && ok;
    r = await talk(t.mc, w.npc, toSale(world));
    ok = check(`${world}: no seventh slot (${r.said.slice(-1)})`, r.said.some((x) => x.includes('character slots on this world, the most there can be'))) && ok;
    t.mc.ws.close();
    await sleep(2500);
    const spent = want.reduce((a, b) => a + b, 0);
    const left = Number(db(w.db, `SELECT COALESCE(SUM(amount),0) FROM inventory WHERE char_id = ${Number(t.cid)} AND nameid = 1500001`));
    ok = check(`${world}: ${spent} tokens taken, ${3200 - spent} left (${left})`, left === 3200 - spent) && ok;
    const logged = db(world === 'salem' ? 'umiro_salem' : world === 'loki' ? 'umiro_loki' : 'umiro_odin', `SELECT GROUP_CONCAT(tokens ORDER BY slot) FROM umiro_char_slot_log WHERE account_id = ${Number(t.aid)}`);
    ok = check(`${world}: each purchase is logged (${logged})`, logged === want.join(',')) && ok;
    // 4. The character server now says 6 and lets a character into the last slot.
    s = await charScreen(w, t.typed, t.cookie, 5);
    ok = check(`${world}: the character server says 6 (${s.producible}) and makes a character in slot 6 (${s.made ? 'made' : 'refused'})`, s.producible === 6 && s.made === true) && ok;
    if (world === 'loki') {
      const names = db('umiro_loki', `SELECT GROUP_CONCAT(name ORDER BY char_num) FROM \`char\` WHERE account_id = ${Number(t.aid)}`);
      ok = check(`loki: the second character gets its own Anonymous name (${names})`, /^Anonymous(\d+),Anonymous\1 2$/.test(names)) && ok;
    }
    // 5. Athena: slots bought on the classic server count on the renewal one.
    if (world === 'odin') {
      s = await charScreen(WORLDS.odinre, t.typed, t.cookie);
      ok = check(`Athena's renewal server says 6 too (${s.producible})`, s.producible === 6) && ok;
    }
  }
} catch (e) {
  ok = false;
  log(`stopped: ${String(e.stack || e.message).slice(0, 500)}`);
}
await api('/umiro/api/admin/tokens', { method: 'POST', body: { on: false }, origin: ORIGIN }).catch(() => {});
log('---- summary'); for (const x of results) log(x);
process.exit(ok ? 0 : 1);
