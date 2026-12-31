// umiRO end-to-end check (umiro/README.md "Testing"): plays the first minute of the game the way the browser client does,
// through the website's front door, with no game graphics needed:
//   1. makes sure the game account exists through /umiro/api/account with a Uminion login cookie, and checks that the game's
//      login takes the Uminion username and password and nothing else (round 152),
//   2. checks the WebSocket bridge refuses what it must (other ports, other websites, no Uminion login),
//   3. logs in to each world through /umiro/ws/, makes a character, picks it, enters the map server and waits for
//      umiRO's welcome message (sent by npc/custom/umiro/umiro_welcome.txt), which proves the scripts run.
// Packet layouts are rAthena's for PACKETVER 20220406 (umiro/rathena/Dockerfile).
//   UMIRO_BASE=http://127.0.0.1:8080 UMIRO_COOKIE='token=...' UMIRO_ORIGIN=https://www.uminion.com node umiro/tests/e2e-play.mjs
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const require = createRequire(new URL('../portal/package.json', import.meta.url));
export const WebSocket = require('ws');

export const BASE = process.env.UMIRO_BASE || 'http://127.0.0.1:8080';
export const COOKIE = process.env.UMIRO_COOKIE || 'token=tok-1-uSalem';
export const ORIGIN = process.env.UMIRO_ORIGIN || 'https://www.uminion.com';
export const PASSWORD = process.env.UMIRO_TEST_PASSWORD || 'e2e-Pass-2026';
// Optional: UMIRO_SELECT_SLOT=0 uses an existing character instead of making one; UMIRO_EXPECT_TEXT waits for more text;
// UMIRO_WORLDS=odin limits the run to one world (used for the Episode 1 gate check in the README).
const SELECT_SLOT = process.env.UMIRO_SELECT_SLOT === undefined ? null : Number(process.env.UMIRO_SELECT_SLOT);
const EXPECT_TEXT = process.env.UMIRO_EXPECT_TEXT || '';
const ONLY = (process.env.UMIRO_WORLDS || 'odin,loki,salem').split(',');
const WS_BASE = BASE.replace(/^http/, 'ws') + '/umiro/ws/';
export const log = (...a) => console.log('[e2e]', ...a);

export async function api(path, { method = 'GET', body, cookie = COOKIE, origin } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (cookie) headers.cookie = cookie;
  if (origin) headers.origin = origin;
  const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let json = null; try { json = await res.json(); } catch { /* not json */ }
  return { status: res.status, json };
}

/** Opens a bridge socket; resolves with an object that collects incoming bytes. */
export function open(target, { cookie = COOKIE, origin = ORIGIN } = {}) {
  return new Promise((resolve, reject) => {
    const headers = {};
    if (cookie) headers.cookie = cookie;
    const ws = new WebSocket(WS_BASE + target, { headers, origin });
    const conn = { ws, buf: Buffer.alloc(0), waiters: [] };
    ws.binaryType = 'nodebuffer';
    ws.on('message', data => { conn.buf = Buffer.concat([conn.buf, data]); for (const w of [...conn.waiters]) w(); });
    ws.once('open', () => resolve(conn));
    ws.once('unexpected-response', (_req, res) => reject(Object.assign(new Error(`HTTP ${res.statusCode}`), { status: res.statusCode })));
    ws.once('error', err => reject(err));
  });
}
export function waitFor(conn, test, ms = 15000, what = 'data') {
  return new Promise((resolve, reject) => {
    const check = () => { const r = test(conn.buf); if (r !== undefined && r !== false) { conn.waiters = conn.waiters.filter(w => w !== check); clearTimeout(t); resolve(r); } };
    const t = setTimeout(() => { conn.waiters = conn.waiters.filter(w => w !== check); reject(new Error(`timed out waiting for ${what}; got ${conn.buf.length} bytes: ${conn.buf.subarray(0, 64).toString('hex')}${process.env.UMIRO_DEBUG ? ' ... last 400: ' + conn.buf.subarray(-400).toString('hex') : ''}`)); }, ms);
    conn.waiters.push(check); check();
  });
}
export const str = (s, n) => { const b = Buffer.alloc(n); b.write(s, 'latin1'); return b; };

// Char-server packets for this client date: fixed sizes, or 0 = length in bytes 2-3.
const CHAR_SIZES = { 0x082d: 0, 0x09a0: 6, 0x099d: 0, 0x08b9: 12, 0x020d: 0, 0x0b72: 0, 0x006e: 3, 0x006c: 3, 0x0b6f: 177, 0x0ac5: 156, 0x006b: 0 };
function* charPackets(buf) {
  let at = 0;
  while (at + 2 <= buf.length) {
    const id = buf.readUInt16LE(at);
    if (!(id in CHAR_SIZES)) throw new Error(`unknown char packet 0x${id.toString(16)} at ${at}`);
    let len = CHAR_SIZES[id];
    if (len === 0) { if (at + 4 > buf.length) return; len = buf.readUInt16LE(at + 2); }
    if (at + len > buf.length) return;
    yield { id, at, len, data: buf.subarray(at, at + len) };
    at += len;
  }
}

/** The login server's answer to a game login with this name and password: 'accepted', or the refusal code (1 wrong, 6 locked). */
export async function loginAnswer(world, port, username, password, cookie = COOKIE) {
  const lc = await open(`${world}:${port}`, { cookie });
  lc.ws.send(Buffer.concat([Buffer.from([0x64, 0x00]), Buffer.from([55, 0, 0, 0]), str(username, 24), str(password, 24), Buffer.from([1])]));
  const a = await waitFor(lc, b => (b.length >= 6 && (b.readUInt16LE(0) === 0x083e || b.readUInt16LE(0) === 0x0ac4)) ? b : undefined, 15000, 'login answer');
  lc.ws.close();
  return a.readUInt16LE(0) === 0x0ac4 ? 'accepted' : a.readUInt32LE(2);
}

export async function playWorld({ name, login, char, map, id: worldId }, username, charName, { keepOpen = false, slot: wantSlot = SELECT_SLOT, cookie = COOKIE, charSex = 1, password = PASSWORD } = {}) {
  // worldId: the bridge's name for the world when it isn't the server's name in lower case (Athena's renewal server: odinre, "Athena").
  log(`--- ${name}: logging in as ${username}`);
  // 1. Login server: CA_LOGIN (0x0064, 55 bytes) -> AC_ACCEPT_LOGIN (0x0ac4). Since round 152 the name and password are the
  //    Uminion ones (the portal checks them with the website); in these tests every member's Uminion password is PASSWORD.
  //    A player types their Uminion username, which can differ from the game account's name (a game name taken earlier gets a
  //    number added), so the test types the member's own Uminion name too: the test login's cookie is "tok-<id>-<username>".
  const typed = /tok-\d+-([A-Za-z0-9_]+)/.exec(cookie || '')?.[1] || username;
  const lc = await open(`${worldId || name.toLowerCase()}:${login}`, { cookie });
  lc.ws.send(Buffer.concat([Buffer.from([0x64, 0x00]), Buffer.from([55, 0, 0, 0]), str(typed, 24), str(password, 24), Buffer.from([1])]));
  const accept = await waitFor(lc, b => (b.length >= 4 && b.readUInt16LE(0) === 0x083e) ? b : (b.length >= 4 && b.readUInt16LE(0) === 0x0ac4 && b.length >= b.readUInt16LE(2) ? b : undefined), 15000, 'login answer');
  assert.equal(accept.readUInt16LE(0), 0x0ac4, `login refused (code ${accept.length > 2 ? accept.readUInt32LE(2) : '?'})`);
  const loginId1 = accept.readUInt32LE(4), aid = accept.readUInt32LE(8), loginId2 = accept.readUInt32LE(12), sex = accept.readUInt8(46);
  const servers = [];
  for (let at = 64; at + 160 <= accept.readUInt16LE(2); at += 160) servers.push({ port: accept.readUInt16LE(at + 4), name: accept.toString('latin1', at + 6, at + 26).replace(/\0.*$/, '') });
  log(`${name}: login OK, account ${aid}, char servers ${JSON.stringify(servers)}`);
  assert.deepEqual(servers.map(s => s.name), [name]);
  assert.equal(servers[0].port, char);
  lc.ws.close();

  // 2. Char server: CH_ENTER (0x0065, 17) -> 4-byte account id, then the character list.
  const cc = await open(`${worldId || name.toLowerCase()}:${char}`, { cookie });
  const enter = Buffer.alloc(17); enter.writeUInt16LE(0x65, 0); enter.writeUInt32LE(aid, 2); enter.writeUInt32LE(loginId1, 6); enter.writeUInt32LE(loginId2, 10); enter.writeUInt8(sex, 16);
  cc.ws.send(enter);
  await waitFor(cc, b => b.length >= 4 && b.readUInt32LE(0) === aid, 15000, 'account id echo');
  // HC_ACCEPT_ENTER (0x006b): 27 bytes of header, then one 175-byte CHARACTER_INFO per character already made.
  const list = await waitFor(cc, b => { try { for (const p of charPackets(b.subarray(4))) if (p.id === 0x006b) return p; } catch { return undefined; } }, 15000, 'character list');
  const existing = Math.floor((list.len - 27) / 175);
  await new Promise(r => setTimeout(r, 500));
  cc.buf = Buffer.alloc(0);
  let cid, slot;
  if (wantSlot !== null) {
    slot = wantSlot;
    log(`${name}: using the character already in slot ${slot}`);
  } else {
  slot = existing;
  // CH_MAKE_CHAR (0x0a39, 36): name, slot, hair colour, hair style, job (Novice), sex.
  const make = Buffer.alloc(36); make.writeUInt16LE(0x0a39, 0); str(charName, 24).copy(make, 2); make.writeUInt8(slot, 26); make.writeUInt16LE(1, 27); make.writeUInt16LE(1, 29); make.writeUInt32LE(0, 31); make.writeUInt8(charSex, 35); // sex: 1 male, 0 female
  cc.ws.send(make);
  const made = await waitFor(cc, b => { try { for (const p of charPackets(b)) if (p.id === 0x0b6f || p.id === 0x006e) return p; } catch { return undefined; } }, 15000, 'new character');
  assert.equal(made.id, 0x0b6f, `character refused (code ${made.data[2]})`);
  cid = made.data.readUInt32LE(2);
  log(`${name}: made character "${charName}" in slot ${slot} (id ${cid})`);
  }
  cc.buf = Buffer.alloc(0);
  cc.ws.send(Buffer.from([0x66, 0x00, slot])); // CH_SELECT_CHAR
  const zone = await waitFor(cc, b => { try { for (const p of charPackets(b)) if (p.id === 0x0ac5 || p.id === 0x006c) return p; } catch { return undefined; } }, 15000, 'map server address');
  assert.equal(zone.id, 0x0ac5, 'character select refused');
  if (cid === undefined) cid = zone.data.readUInt32LE(2);
  const mapName = zone.data.toString('latin1', 6, 22).replace(/\0.*$/, ''), mapPort = zone.data.readUInt16LE(26);
  log(`${name}: character goes to ${mapName} on map server port ${mapPort}`);
  assert.equal(mapPort, map);
  // Salem's new characters start in the Uminion Union Town (a custom map), not in an official town.
  // ~~Salem started in Union Town~~ (rounds 1 to 151). Since round 152 (Salem: "Salem should start in same place as loki and
  // odin") a new Salem or Loki character starts at rAthena's renewal start, the Izlude Academy (iz_int, iz_int01 to 04).
  // ~~the Izlude Academy (iz_int)~~ Salem (2026-12-31): new characters start in the classic Novice Training Grounds (new_1-1 to new_5-1).
  if ((name === 'Salem' || name === 'Loki') && wantSlot === null) assert.match(mapName.replace(/\.gat$/, ''), /^new_[1-5]-1$/, `${name} start town`);
  cc.ws.close();

  // 3. Map server: CZ_ENTER (0x0436, 23) -> ZC_ACCEPT_ENTER, then CZ_NOTIFY_ACTORINIT (0x007d) -> the world, and the welcome text.
  const mc = await open(`${worldId || name.toLowerCase()}:${map}`, { cookie });
  const cz = Buffer.alloc(23); cz.writeUInt16LE(0x0436, 0); cz.writeUInt32LE(aid, 2); cz.writeUInt32LE(cid, 6); cz.writeUInt32LE(loginId1, 10); cz.writeUInt32LE(Date.now() >>> 0, 14); cz.writeUInt8(sex, 22);
  mc.ws.send(cz);
  await waitFor(mc, b => b.indexOf(Buffer.from([0x18, 0x0a])) >= 0 || b.indexOf(Buffer.from([0xeb, 0x02])) >= 0, 20000, 'map accept');
  mc.ws.send(Buffer.from([0x7d, 0x00]));
  await waitFor(mc, b => b.includes('Welcome to umiRO'), 20000, 'welcome message');
  log(`${name}: entered ${mapName}; the world sent its welcome message`);
  if (EXPECT_TEXT) {
    await waitFor(mc, b => b.includes(EXPECT_TEXT), 20000, `"${EXPECT_TEXT}"`);
    log(`${name}: the world also sent "${EXPECT_TEXT}"`);
  }
  if (keepOpen) return { aid, cid, slot, mapName, mc };
  mc.ws.close();
  return { aid, cid, slot, mapName };
}

async function main() {
  // Account rules
  assert.equal((await api('/umiro/api/account', { cookie: '' })).status, 401, 'signed out must be refused');
  assert.equal((await api('/umiro/api/account', { cookie: 'token=tok-banned-0000' })).status, 403, 'PermaBanned must be refused');
  // ~~a short game password answered 400~~: no game password since round 152.
  assert.equal((await api('/umiro/api/account', { method: 'POST', body: {}, origin: 'https://evil.example' })).status, 403, 'other website');
  const made = await api('/umiro/api/account', { method: 'POST', body: { sex: 'F' }, origin: ORIGIN });
  assert.ok([200, 201].includes(made.status), `account: ${made.status} ${JSON.stringify(made.json)}`);
  assert.match(made.json.message, /Uminion username and password/);
  const username = made.json.username;
  log(`account ${made.status === 201 ? 'made' : 'already there'}: ${username}`);
  const me = await api('/umiro/api/account');
  assert.equal(me.json.hasAccount, true);
  assert.equal(me.json.gameUsername, username);
  assert.equal(me.json.login, 'uminion');

  // One login for the site and the game (round 152): the Uminion username and password let the game in; nothing else does.
  assert.equal(await loginAnswer('odin', 2610, username, PASSWORD), 'accepted', 'the Uminion login');
  assert.equal(await loginAnswer('odin', 2610, username, 'not-the-password'), 1, 'a wrong password');
  assert.equal(await loginAnswer('odin', 2610, username.replace(/^u/, ''), PASSWORD), 'accepted', 'the name without its "u"');
  assert.equal(await loginAnswer('odin', 2610, 'uLockedOut', 'x'), 6, 'a login locked after 5 wrong passwords');
  // The game's own login message holds 23 characters: the browser game checks the whole name and password first, then logs in
  // with a stand-in password the portal lets through once.
  assert.equal((await api('/umiro/api/login', { method: 'POST', body: { username, password: 'wrong' }, origin: ORIGIN })).status, 401, 'a wrong password at /umiro/api/login');
  const checked = await api('/umiro/api/login', { method: 'POST', body: { username, password: PASSWORD }, origin: ORIGIN });
  assert.equal(checked.status, 200);
  assert.equal(await loginAnswer('odin', 2610, checked.json.gameUsername, 'uminion-checked'), 'accepted', 'the checked login');
  assert.equal(await loginAnswer('odin', 2610, checked.json.gameUsername, 'uminion-checked'), 1, 'the stand-in password works once');
  log('the game takes the Uminion username and password; wrong, locked and repeated stand-in logins are refused');

  // Bridge refusals
  const refused = async (target, opts, want) => { try { const c = await open(target, opts); c.ws.close(); assert.fail(`${target} should be refused`); } catch (e) { assert.equal(e.status, want, `${target}: ${e.message}`); } };
  await refused('odin:2606', {}, 404);
  await refused('loki:2610', {}, 404);
  await refused('127.0.0.1:2610', {}, 404);
  await refused('odin:2610', { origin: 'https://evil.example' }, 403);
  await refused('odin:2610', { cookie: '' }, 401);
  log('bridge refuses other ports, other websites and signed-out visitors');

  const status = await api('/umiro/api/status');
  assert.equal(status.status, 200);
  for (const w of status.json.worlds) assert.equal(w.online, true, `${w.name} offline`);

  const stamp = Date.now().toString(36).slice(-5);
  if (ONLY.includes('odin')) await playWorld({ name: 'Odin', login: 2610, char: 2611, map: 2612 }, username, `Odin${stamp}`);
  if (ONLY.includes('loki')) await playWorld({ name: 'Loki', login: 2620, char: 2621, map: 2622 }, username, `Loki${stamp}`);
  if (ONLY.includes('salem')) await playWorld({ name: 'Salem', login: 2630, char: 2631, map: 2632 }, username, `Salem${stamp}`);
  // aRO and ScholahRO (2026-12-31): copies of Salem's Server for Uminion user ids 1 and 3 only. UMIRO_WORLDS=aro,scholah plays them
  // as the test member (id 1 by default); any other member gets no aRO or ScholahRO in the status list and the bridge says 403.
  if (ONLY.includes('aro') || ONLY.includes('scholah')) {
    const ids = status.json.worlds.map(w => w.id);
    assert.ok(ids.includes('aro') && ids.includes('scholah'), 'user ids 1 and 3 see aRO and ScholahRO');
    const other = await api('/umiro/api/status', { cookie: 'token=tok-2-uSomeoneElse' });
    assert.deepEqual(other.json.worlds.map(w => w.id).filter(id => id === 'aro' || id === 'scholah'), [], 'other members never see them');
    const signedOut = await api('/umiro/api/status', { cookie: '' });
    assert.deepEqual(signedOut.json.worlds.map(w => w.id).filter(id => id === 'aro' || id === 'scholah'), [], 'signed-out visitors never see them');
    await refused('aro:2650', { cookie: 'token=tok-2-uSomeoneElse' }, 403);
    await refused('scholah:2660', { cookie: 'token=tok-2-uSomeoneElse' }, 403);
    await refused('aro:2650', { cookie: '' }, 401);
    log('aRO and ScholahRO: hidden from other members and signed-out visitors, and their game bridge refuses them');
  }
  if (ONLY.includes('aro')) await playWorld({ name: 'aRO', id: 'aro', login: 2650, char: 2651, map: 2652 }, username, `aRO${stamp}`);
  if (ONLY.includes('scholah')) await playWorld({ name: 'ScholahRO', id: 'scholah', login: 2660, char: 2661, map: 2662 }, username, `Schol${stamp}`);
  log('PASS: account, bridge rules, and login -> character -> map on every world tested (' + ONLY.join(', ') + ')');
}

// Run only when started directly (e2e-salem-npcs.mjs imports the helpers above).
if (import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(err => { console.error('[e2e] FAIL:', err.message); process.exit(1); });
