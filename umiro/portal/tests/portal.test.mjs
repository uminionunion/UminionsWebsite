// umiRO portal tests (umiro/README.md "Testing"): run with `npm test` in umiro/portal. No database or game server needed:
// a fake uHub API answers /api/auth/me and a local TCP echo server stands in for a game server.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import { createRequire } from 'node:module';
import {
  WORLDS, woeScheduleFor, buildTargetMap, wsTargetFromPath, gameUsernameFor, checkGamePassword, readTokenCookie, woeStatus, zonedTimeToUtc, parseIdList,
  LOGIN_PORTS, readLoginPacket, rewriteLoginPacket, refuseLoginPacket, newGameKey,
  racesForWorld, salemLike, worldOpenTo,
} from '../lib.mjs';

const require = createRequire(import.meta.url);
const WebSocket = require('ws');
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

test('Races by world (Salem, 2026-12-28, MiniPatchOneMore): all on Salem and Loki; Athena three until Chapter 7, Episode 1', () => {
  // MiiiiniPatch (2026-12-30): ghost = the unionTokens Ghost costs on the creation screen, where the races' powers count.
  assert.deepEqual(racesForWorld('salem'), { races: [3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17], powers: true, ghost: 1 });
  assert.deepEqual(racesForWorld('loki').races.length, 14);
  assert.deepEqual(racesForWorld('odin', new Set([11, 201])), { races: [3, 6, 7], powers: false }); // the classic server never plays Ch7
  assert.deepEqual(racesForWorld('odinre', new Set([11, 151])), { races: [3, 6, 7], powers: false });
  assert.deepEqual(racesForWorld('odinre', new Set([201])), { races: [3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17], powers: true, ghost: 1 });
  assert.equal(racesForWorld('loki').ghost, 1);
  assert.equal(racesForWorld('odin', new Set([201])).ghost, undefined, 'no Ghost on the classic server');
  assert.deepEqual(racesForWorld('elsewhere'), { races: [], powers: false });
});

test('WoE: Tuesdays and Saturdays, 5:30 to 7:30 PM Eastern, in winter and in summer time', () => {
  // Saturday Dec 26, 2026: 5:30 PM EST = 22:30 UTC.
  assert.equal(woeStatus(new Date('2026-12-26T22:29:59Z')).active, false);
  assert.equal(woeStatus(new Date('2026-12-26T22:30:00Z')).active, true);
  assert.equal(woeStatus(new Date('2026-12-27T00:29:59Z')).active, true);
  assert.equal(woeStatus(new Date('2026-12-27T00:30:00Z')).active, false);
  // Tuesday Jul 7, 2026: 5:30 PM EDT = 21:30 UTC.
  assert.equal(woeStatus(new Date('2026-07-07T21:45:00Z')).active, true);
  assert.equal(woeStatus(new Date('2026-07-07T22:31:00Z')).active, true);
  assert.equal(woeStatus(new Date('2026-07-07T23:31:00Z')).active, false);
  // Wednesday: never.
  assert.equal(woeStatus(new Date('2026-12-23T23:00:00Z')).active, false);
  // Tuesday night after WoE -> next is Saturday 5:30 PM.
  const s = woeStatus(new Date('2026-12-23T02:00:00Z'));
  assert.equal(s.nextStart, '2026-12-26T22:30:00.000Z');
  assert.equal(s.nextEnd, '2026-12-27T00:30:00.000Z');
  // During WoE the end time is given.
  assert.equal(woeStatus(new Date('2026-12-26T23:00:00Z')).currentEnd, '2026-12-27T00:30:00.000Z');
  // Daylight saving start day (Mar 8, 2026): 3:00 AM EDT = 07:00 UTC.
  assert.equal(zonedTimeToUtc(2026, 3, 8, 3, 0, 'America/New_York').toISOString(), '2026-03-08T07:00:00.000Z');
});

test('bridge targets: only the world ports (three worlds, Athena\'s renewal server, aRO and ScholahRO), by world name', () => {
  const map = buildTargetMap();
  assert.deepEqual([...map.keys()].sort(), ['aro:2650', 'aro:2651', 'aro:2652', 'loki:2620', 'loki:2621', 'loki:2622', 'odin:2610', 'odin:2611', 'odin:2612', 'odinre:2640', 'odinre:2641', 'odinre:2642', 'salem:2630', 'salem:2631', 'salem:2632', 'scholah:2660', 'scholah:2661', 'scholah:2662']);
  assert.deepEqual(map.get('odin:2610'), { host: 'umiro-odin', port: 2610, world: 'odin' });
  assert.equal(wsTargetFromPath('/umiro/ws/odin:2610'), 'odin:2610');
  assert.equal(wsTargetFromPath('/umiro/ws/odin:2610/'), 'odin:2610');
  for (const bad of ['/umiro/ws/127.0.0.1:2610', '/umiro/ws/odin:2610/../x', '/ws/odin:2610', '/umiro/ws/umiro-db:2606x', '/umiro/ws/']) assert.equal(wsTargetFromPath(bad), null, bad);
  assert.equal(map.get('umiro-db:2606'), undefined);
  assert.deepEqual(map.get('salem:2630'), { host: 'umiro-salem', port: 2630, world: 'salem' });
  assert.equal(WORLDS.length, 6);
  assert.deepEqual(WORLDS.filter((w) => !w.hidden && !w.onlyFor).map((w) => w.id), ['odin', 'loki', 'salem']); // three world cards; odinre is part of Athena's
  // aRO and ScholahRO (Salem, 2026-12-31): copies of Salem's Server, for user ids 1 and 3 only.
  assert.deepEqual(WORLDS.filter((w) => w.onlyFor).map((w) => [w.id, w.name, w.like, [...w.onlyFor].join(',')]), [['aro', 'aRO', 'salem', '1,3'], ['scholah', 'ScholahRO', 'salem', '1,3']]);
  assert.ok(salemLike('salem') && salemLike('aro') && salemLike('scholah') && !salemLike('loki') && !salemLike('odin'));
  assert.ok(worldOpenTo('aro', 1) && worldOpenTo('scholah', 3) && !worldOpenTo('aro', 10) && !worldOpenTo('scholah', 0) && worldOpenTo('salem', 10));
});

test('Salem holds WoE every day, Odin and Loki only Tuesdays and Saturdays', () => {
  const salem = woeScheduleFor(WORLDS.find(w => w.id === 'salem'));
  const odin = woeScheduleFor(WORLDS.find(w => w.id === 'odin'));
  // Wednesday Dec 23, 2026, 6:00 PM EST = 23:00 UTC.
  assert.equal(woeStatus(new Date('2026-12-23T23:00:00Z'), salem).active, true);
  assert.equal(woeStatus(new Date('2026-12-23T23:00:00Z'), odin).active, false);
  assert.equal(woeStatus(new Date('2026-12-23T22:29:59Z'), salem).active, false);
  assert.equal(woeStatus(new Date('2026-12-24T00:30:00Z'), salem).active, false);
  // After Wednesday's window, Salem's next WoE is Thursday 5:30 PM EST.
  assert.equal(woeStatus(new Date('2026-12-24T01:00:00Z'), salem).nextStart, '2026-12-24T22:30:00.000Z');
  assert.equal(woeStatus(new Date('2026-12-24T01:00:00Z'), odin).nextStart, '2026-12-26T22:30:00.000Z');
});

test('game names, passwords and cookies', () => {
  assert.equal(gameUsernameFor('uSalem'), 'uSalem');
  assert.equal(gameUsernameFor('uJosé María'), 'uJose_Maria');
  assert.equal(gameUsernameFor('uA'), 'uA__');
  assert.equal(gameUsernameFor('u' + 'x'.repeat(40)).length, 23);
  assert.equal(gameUsernameFor('u' + 'x'.repeat(40), '2').endsWith('2'), true);
  assert.equal(gameUsernameFor('u' + 'x'.repeat(40), '12').length, 23);
  assert.equal(checkGamePassword('abc12'), 'The game password needs at least 6 characters.');
  assert.equal(checkGamePassword('a'.repeat(24)), 'The game password can have at most 23 characters.');
  assert.ok(checkGamePassword(' spaced '));
  assert.ok(checkGamePassword('emoji😀pass'));
  assert.equal(checkGamePassword('Good-Pass_123'), null);
  assert.equal(readTokenCookie('a=1; token=abc.def.ghi-123; b=2'), 'abc.def.ghi-123');
  assert.equal(readTokenCookie('notoken=1'), null);
  assert.equal(readTokenCookie('token=bad value;'), null);
  assert.deepEqual(parseIdList(undefined), [1]);
  assert.deepEqual(parseIdList('1, 3,x'), [1, 3]);
});

// ---- HTTP and WebSocket behaviour, with a fake uHub API ----
let fakeUhub, uhubPort, echo, echoPort, portalServer, portalPort, portal;
const loginCalls = [];
before(async () => {
  fakeUhub = http.createServer((req, res) => {
    if (req.url === '/api/auth/login' && req.method === 'POST') {
      // The website's own login: uXavier (member 4) with "Right-Pass_1"; uLocked is locked; anyone else is wrong.
      let raw = '';
      req.on('data', c => { raw += c; });
      req.on('end', () => {
        const b = JSON.parse(raw || '{}');
        loginCalls.push({ ...b, forwardedFor: req.headers['x-forwarded-for'] || '' });
        const name = String(b.username || '').replace(/^u?/, 'u');
        if (name === 'uLocked') { res.writeHead(429); return res.end('{}'); }
        if (name === 'uXavier' && b.password === 'Right-Pass_1') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"id":4,"username":"uXavier"}'); }
        if (name === 'uOther' && b.password === 'Right-Pass_1') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"id":77,"username":"uOther"}'); }
        res.writeHead(401); res.end('{}');
      });
      return;
    }
    const token = /(?:^|;\s*)token=([^;]+)/.exec(req.headers.cookie || '')?.[1];
    if (token === 'tok-banned-0000') { res.writeHead(403); return res.end('{}'); }
    const m = /^tok-(\d+)-(\w+)$/.exec(token || '');
    if (!m) { res.writeHead(401); return res.end('{}'); }
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id: Number(m[1]), username: m[2] }));
  });
  uhubPort = await listen(fakeUhub);
  echo = net.createServer(socket => socket.on('data', d => socket.write(Buffer.concat([Buffer.from('echo:'), d]))));
  echoPort = await listen(echo);
  process.env.UHUB_API_URL = `http://127.0.0.1:${uhubPort}`;
  process.env.ALLOWED_ORIGINS = 'https://www.uminion.com';
  process.env.MAX_SOCKETS_PER_MEMBER = '2';
  portal = await import('../server.mjs');
  portalServer = http.createServer((req, res) => { void portal.handle(req, res); });
  portal.attachBridge(portalServer, new Map([['odin:2610', { host: '127.0.0.1', port: echoPort, world: 'odin' }], ['odin:2612', { host: '127.0.0.1', port: echoPort, world: 'odin' }]]));
  portalPort = await listen(portalServer);
});
after(() => { portalServer?.close(); fakeUhub?.close(); echo?.close(); });

const call = (path, { method = 'GET', cookie, origin, body } = {}) => fetch(`http://127.0.0.1:${portalPort}${path}`, {
  method, headers: { ...(cookie ? { cookie } : {}), ...(origin ? { origin } : {}), 'content-type': 'application/json' }, body,
});

test('account API: sign-in, bans, other websites and bad passwords are refused before the database', async () => {
  assert.equal((await call('/umiro/api/health')).status, 200);
  assert.equal((await call('/umiro/api/account')).status, 401);
  assert.equal((await call('/umiro/api/account', { cookie: 'token=tok-banned-0000' })).status, 403);
  assert.equal((await call('/umiro/api/account', { method: 'POST', cookie: 'token=tok-4-uXavier', origin: 'https://evil.example', body: '{"password":"Good-Pass_1"}' })).status, 403);
  // ~~a short game password answered 400~~: there is no game password since round 152 (the game takes the Uminion login).
  assert.equal((await call('/umiro/api/login', { method: 'POST', cookie: 'token=tok-4-uXavier', origin: 'https://evil.example', body: '{}' })).status, 403);
  assert.equal((await call('/umiro/api/login', { method: 'POST', origin: 'https://www.uminion.com', body: '{"username":"uXavier","password":"Right-Pass_1"}' })).status, 401);
  assert.equal((await call('/umiro/api/login', { method: 'POST', cookie: 'token=tok-4-uXavier', origin: 'https://www.uminion.com', body: '{"username":"uXavier","password":"wrong"}' })).status, 401);
  assert.equal((await call('/umiro/api/login', { method: 'POST', cookie: 'token=tok-4-uXavier', origin: 'https://www.uminion.com', body: '{"username":"uLocked","password":"x"}' })).status, 429);
  const other = await call('/umiro/api/login', { method: 'POST', cookie: 'token=tok-4-uXavier', origin: 'https://www.uminion.com', body: '{"username":"uOther","password":"Right-Pass_1"}' });
  assert.equal(other.status, 403); // someone else's right password: the game logs in only as the member signed in here
  assert.match((await other.json()).error, /logged in to Uminion as uXavier/);
  assert.equal((await call('/umiro/api/account', { method: 'PUT', cookie: 'token=tok-4-uXavier' })).status, 405);
  assert.equal((await call('/nope')).status, 404);
});

test('account API: at most 5 changes a minute per member', async () => {
  let last;
  for (let i = 0; i < 6; i++) last = await call('/umiro/api/account', { method: 'POST', cookie: 'token=tok-9-uRatelimit', body: '{"password":"x"}' });
  assert.equal(last.status, 429);
});

function wsOpen(target, { cookie = 'token=tok-4-uXavier', origin = 'https://www.uminion.com' } = {}) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${portalPort}/umiro/ws/${target}`, { headers: cookie ? { cookie } : {}, origin });
    ws.once('open', () => resolve(ws));
    ws.once('unexpected-response', (_q, res) => reject(Object.assign(new Error(String(res.statusCode)), { status: res.statusCode })));
    ws.once('error', reject);
  });
}

test('bridge: carries bytes both ways to an allowed world port', async () => {
  const ws = await wsOpen('odin:2612'); // a map server: straight through (a login server checks the login first, below)
  const reply = new Promise(resolve => ws.once('message', d => resolve(Buffer.from(d).toString())));
  ws.send(Buffer.from([0x64, 0x00]));
  assert.equal(await reply, 'echo:' + Buffer.from([0x64, 0x00]).toString());
  ws.close();
});

test('bridge: refuses other targets, other websites, signed-out and banned visitors, and too many sockets', async () => {
  const status = async (target, opts) => { try { (await wsOpen(target, opts)).close(); return 101; } catch (e) { return e.status; } };
  assert.equal(await status('odin:2611'), 404); // not in this test's map
  assert.equal(await status('127.0.0.1:22'), 404);
  assert.equal(await status('odin:2610', { origin: 'https://evil.example' }), 403);
  assert.equal(await status('odin:2610', { cookie: '' }), 401);
  assert.equal(await status('odin:2610', { cookie: 'token=tok-banned-0000' }), 401);
  const a = await wsOpen('odin:2610', { cookie: 'token=tok-12-uMany' });
  const b = await wsOpen('odin:2610', { cookie: 'token=tok-12-uMany' });
  assert.equal(await status('odin:2610', { cookie: 'token=tok-12-uMany' }), 429);
  a.close(); b.close();
});


// ---- one login for the site and the game (round 152) ----
const loginPacket = (name, password) => {
  const b = Buffer.alloc(55);
  b.writeUInt16LE(0x0064, 0); b.writeUInt32LE(20220406, 2); b.write(name, 6, 'latin1'); b.write(password, 30, 'latin1'); b.writeUInt8(22, 54);
  return b;
};
test('login packets: read, rewritten with the game key, and the refusal the game understands', () => {
  assert.deepEqual([...LOGIN_PORTS].sort(), [2610, 2620, 2630, 2640, 2650, 2660]);
  const p = loginPacket('uXavier', 'Right-Pass_1');
  assert.deepEqual(readLoginPacket(p), { name: 'uXavier', password: 'Right-Pass_1' });
  const r = rewriteLoginPacket(p, 'uXavier', 'KeyKeyKeyKeyKeyKey12');
  assert.equal(r.length, 55);
  assert.equal(r.readUInt32LE(2), 20220406); // version and client type kept
  assert.equal(r[54], 22);
  assert.deepEqual(readLoginPacket(r), { name: 'uXavier', password: 'KeyKeyKeyKeyKeyKey12' });
  const long = rewriteLoginPacket(p, 'x'.repeat(40), 'y'.repeat(40));
  assert.equal(readLoginPacket(long).name.length, 23); // always a closing zero
  const refuse = refuseLoginPacket(1);
  assert.equal(refuse.length, 26); assert.equal(refuse.readUInt16LE(0), 0x083e); assert.equal(refuse.readUInt32LE(2), 1);
  const key = newGameKey(n => Buffer.from(Array.from({ length: n }, (_, i) => i * 13)));
  assert.match(key, /^[A-Za-z2-9]{20}$/);
});
test('bridge: a login server gets nothing until the Uminion login is right; wrong and locked logins are refused', async () => {
  const answer = async (packet, opts) => {
    const ws = await wsOpen('odin:2610', opts);
    const got = new Promise(resolve => { ws.once('message', d => resolve(Buffer.from(d))); ws.once('close', () => resolve(null)); });
    ws.send(packet);
    const reply = await got; ws.close(); return reply;
  };
  loginCalls.length = 0;
  let r = await answer(loginPacket('uXavier', 'wrong'), { cookie: 'token=tok-4-uXavier' });
  assert.equal(r.readUInt16LE(0), 0x083e); assert.equal(r.readUInt32LE(2), 1); // "incorrect password", and the echo never saw it
  r = await answer(loginPacket('uLocked', 'x'), { cookie: 'token=tok-4-uXavier' });
  assert.equal(r.readUInt32LE(2), 6);
  r = await answer(loginPacket('uOther', 'Right-Pass_1'), { cookie: 'token=tok-4-uXavier' });
  assert.equal(r.readUInt32LE(2), 1); // another member's right password, in this member's browser
  const hash = Buffer.alloc(2); hash.writeUInt16LE(0x01db, 0); // the MD5 "hash" login can't get around the check
  r = await answer(hash, { cookie: 'token=tok-4-uXavier' });
  assert.equal(r.readUInt32LE(2), 3);
  assert.equal(loginCalls[0].username, 'uXavier'); // the website's own login was asked
});

test("Athena's two servers (OneeeMorePatchhh): which server runs an episode, the newest open one, and the class steps", async () => {
  const { athenaWorldOf, athenaNewestOpen, athenaJobStep, ATHENA_STEPS, ATHENA_RENEWAL_STEP } = await import('../lib.mjs');
  assert.equal(ATHENA_STEPS.length, 32);
  assert.equal(athenaWorldOf(11), 'odin');
  assert.equal(athenaWorldOf(133), 'odin');
  assert.equal(athenaWorldOf(ATHENA_RENEWAL_STEP), 'odinre');
  assert.equal(athenaWorldOf(201), 'odinre');
  assert.equal(athenaNewestOpen(new Set([11, 41, 142])), 142);
  assert.equal(athenaNewestOpen(new Set([11, 41, 142]), 'odin'), 41);
  assert.equal(athenaNewestOpen(new Set([142]), 'odin'), 0);
  assert.equal(athenaNewestOpen([]), 0);
  assert.equal(athenaNewestOpen([999, 12]), 0); // only Athena's own steps count
  assert.equal(athenaJobStep(0), 11); // Novice
  assert.equal(athenaJobStep(23), 41); // Super Novice
  assert.equal(athenaJobStep(4008), 91); // Lord Knight
  assert.equal(athenaJobStep(4054), 141); // Rune Knight
  assert.equal(athenaJobStep(4218), 162); // Summoner
  assert.equal(athenaJobStep(4252), 172); // a fourth class
});

// MiiiiniPatch (Salem, 2026-12-30): a umiRO purchase with unionTokens is asked of the website as the member (POST /api/uniontokens/umiro-spend
// with their own login cookie), and the answer is read the same way the game reads it.
test('unionTokens: a purchase is asked of the website as the member; paid, again, short and refused are told apart', async () => {
  const { spendWebTokens } = await import('../server.mjs');
  const asked = [];
  const fake = (status, body) => async (url, init) => { asked.push({ url, init }); return { status, ok: status < 300, json: async () => body }; };
  let r = await spendWebTokens({ token: 'tok-5-uBuyer', fetchImpl: fake(201, { ok: true, result: 'paid', balance: 9 }), world: 'salem', tokens: 1, what: 'Character slot 3', key: 'umiro-salem-spend-1', character: 'Tester' });
  assert.deepEqual([r.result, r.balance], ['paid', 9]);
  assert.match(asked[0].url, /\/api\/uniontokens\/umiro-spend$/);
  assert.equal(asked[0].init.headers.cookie, 'token=tok-5-uBuyer', 'as the member, with their own login');
  assert.deepEqual(JSON.parse(asked[0].init.body), { tokens: 1, what: 'Character slot 3', world: 'salem', request_key: 'umiro-salem-spend-1', character: 'Tester', source: 'website', have: 0 });
  r = await spendWebTokens({ token: 't0000000000', fetchImpl: fake(200, { ok: true, result: 'again', balance: 9 }), world: 'loki', tokens: 1, what: 'x', key: 'umiro-loki-spend-2' });
  assert.equal(r.result, 'again');
  r = await spendWebTokens({ token: 't0000000000', fetchImpl: fake(200, { ok: true, result: 'short', balance: 0, pack: { tokens: 5 } }), world: 'odin', tokens: 3, what: 'x', key: 'umiro-odin-spend-3', source: 'short' });
  assert.deepEqual([r.result, r.pack.tokens], ['logged', 5]);
  r = await spendWebTokens({ token: 't0000000000', fetchImpl: fake(409, { ok: false, result: 'refused', balance: 9, error: 'That costs 100 unionTokens and you have 9 on uminion.' }), world: 'salem', tokens: 100, what: 'Race change', key: 'umiro-salem-spend-4' });
  assert.deepEqual([r.result, r.short, r.balance], ['refused', true, 9]);
  r = await spendWebTokens({ token: 't0000000000', fetchImpl: async () => { throw new Error('down'); }, world: 'salem', tokens: 1, what: 'x', key: 'umiro-salem-spend-5' });
  assert.equal(r.result, 'unsure', 'no answer: nothing is assumed paid');
  r = await spendWebTokens({ token: null, world: 'salem', tokens: 1, what: 'x', key: 'umiro-salem-spend-6' });
  assert.equal(r.result, 'refused', 'no login: refused, nothing taken');
});
