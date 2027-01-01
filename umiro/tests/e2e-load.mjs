// umiRO load test (Salem, Dec 25: "test with thousands of ppl to address lag and servers being able to handle it and all casting
// skills and attacks at once"). Real game logins through the same path players use (Apache -> portal WebSocket bridge -> Salem's
// login, char and map servers), all crowded onto one field, all moving, attacking, casting area skills and talking at once, in
// stages. Each stage reports how long the map server takes to answer a time check (the game's own ping), how many bots stayed on,
// and how busy each container was.
//   cd uminionswebsite && set -a && . <umiro .env> && set +a && NODE_PATH=umiro/portal/node_modules UMIRO_DEEP_DB_CONTAINER=<db>
//   LOAD_STAGES=50,100,200 LOAD_STAGE_SECONDS=60 node umiro/tests/e2e-load.mjs
// Local only: it makes its bots Game Masters in the test database (to give them classes, skills and full SP at once).
import { execFileSync, execFile } from 'node:child_process';

const { api, playWorld, log, PASSWORD, ORIGIN } = await import('./e2e-play.mjs');
// LOAD_WORLD=salem (default), loki or odin. Odin and Loki have no Union Town, and Odin's later-episode maps are closed (the bots
// are Game Masters, who may still go there), so give them a LOAD_MAPS list of their own.
const WORLDS = { salem: { name: 'Salem', login: 2630, char: 2631, map: 2632 }, loki: { name: 'Loki', login: 2620, char: 2621, map: 2622 }, odin: { name: 'Odin', login: 2610, char: 2611, map: 2612 } };
const WORLD = WORLDS[(process.env.LOAD_WORLD || 'salem').toLowerCase()];
if (!WORLD) throw new Error('LOAD_WORLD is salem, loki or odin');
const STAGES = (process.env.LOAD_STAGES || '25,50,100').split(',').map(Number);
const STAGE_SECONDS = Number(process.env.LOAD_STAGE_SECONDS || 60);
// LOAD_PROBE=1: a few quiet bots that only measure the ping, run as a second program beside the busy ones. One program running
// hundreds of bots gets slow itself, and its pings then include its own delay; the probe's do not (its own delay is printed too).
const PROBE = process.env.LOAD_PROBE === '1';
// LOAD_NO_MONSTERS=1: leave the monsters to another copy of this program (when several run side by side for more bots).
const NO_MONSTERS = process.env.LOAD_NO_MONSTERS === '1' || PROBE;
const { monitorEventLoopDelay } = await import('node:perf_hooks');
const loopDelay = monitorEventLoopDelay({ resolution: 10 });
loopDelay.enable();
// One map (everyone in one crowd, the hardest case) or several (LOAD_MAPS=prt_fild08,pay_fild01,...), bots shared out in turn.
const MAPS = (process.env.LOAD_MAPS || process.env.LOAD_MAP || 'prt_fild08').split(',');
const CENTER = [Number(process.env.LOAD_X || 180), Number(process.env.LOAD_Y || 180)];
const SPREAD = Number(process.env.LOAD_SPREAD || 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const rnd = (n) => Math.floor(Math.random() * n);
const db = (sql) => execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', '-N', '-e', sql], { encoding: 'utf8' });

const chat = (bot, text) => {
  const body = Buffer.from(`${bot.name} : ${text}\0`, 'latin1');
  bot.ws.send(Buffer.concat([u16(0x00f3), u16(body.length + 4), body]));
};
const pos3 = (x, y, dir = 0) => Buffer.from([x >> 2, ((x & 3) << 6) | (y >> 4), ((y & 15) << 4) | dir]);
const walk = (bot, x, y) => bot.ws.send(Buffer.concat([u16(0x035f), pos3(x, y)])); // CZ_REQUEST_MOVE
const attack = (bot, gid) => bot.ws.send(Buffer.concat([u16(0x0437), u32(gid), Buffer.from([7])])); // CZ_REQUEST_ACT, keep attacking
const skillOn = (bot, skill, lv, gid) => bot.ws.send(Buffer.concat([u16(0x0438), u16(lv), u16(skill), u32(gid)])); // CZ_USE_SKILL
const skillAt = (bot, skill, lv, x, y) => bot.ws.send(Buffer.concat([u16(0x0af4), u16(lv), u16(skill), u16(x), u16(y), Buffer.from([0])])); // CZ_USE_SKILL_TOGROUND
// Roles: [class id, what it does each turn]
const ROLES = [
  ['Wizard', 9, (b) => skillAt(b, 89, 10, close(0), close(1))], // Storm Gust on the crowd's ground (within its 9-cell reach)
  ['Wizard', 9, (b) => skillAt(b, 83, 10, close(0), close(1))], // Meteor Storm
  ['Knight', 7, (b) => { const m = b.mob(); if (m) skillOn(b, 62, 10, m); }], // Bowling Bash on a monster
  ['Knight', 7, (b) => { const m = b.mob(); if (m) attack(b, m); }], // plain attacks
  ['Priest', 8, (b) => skillOn(b, 28, 10, b.aid)], // Heal on itself
  ['Assassin', 12, (b) => { const m = b.mob(); if (m) skillOn(b, 136, 10, m); }], // Sonic Blow
  ['Hunter', 11, (b) => walk(b, near(0), near(1))], // keeps walking
];
const near = (k) => CENTER[k] - SPREAD + rnd(SPREAD * 2 + 1);
const close = (k) => CENTER[k] - 3 + rnd(7); // casters stand and aim within 3 cells of the middle

const bots = [];
const closes = []; // why and when bots were dropped
let nextId = 300000 + rnd(400000);
const RUN = Math.random().toString(36).slice(2, 6);
async function makeBot(i) {
  const id = nextId++;
  const cookie = `token=tok-${id}-uLd${id.toString(36)}`;
  const made = await api('/umiro/api/account', { method: 'POST', body: { password: PASSWORD, sex: i % 2 ? 'F' : 'M' }, origin: ORIGIN, cookie });
  if (!made.json?.username) throw new Error(`account: ${JSON.stringify(made.json)}`);
  db(`UPDATE umiro_login.login SET group_id = 99 WHERE userid = '${made.json.username.replace(/'/g, '')}'`);
  const name = `L${RUN}${id.toString(36)}`.slice(0, 23); // RUN keeps two runs (or two programs) from picking the same name
  const { aid, mc } = await playWorld(WORLD, made.json.username, name, { keepOpen: true, slot: null, cookie });
  const role = ROLES[i % ROLES.length];
  const bot = { i, aid, name, ws: mc.ws, role, mobs: new Map(), alive: true, rtt: [], sentAt: 0, bytes: 0, seen: { hits: 0, storms: 0, chats: 0 } };
  // From here on, a light reader: no growing buffer, just what the bot needs (monsters in sight, time answers, map changes).
  mc.ws.removeAllListeners('message');
  mc.ws.on('message', (data) => {
    bot.bytes += data.length;
    for (let at = 0; at + 2 <= data.length; at++) {
      const op = data.readUInt16LE(at);
      if (op === 0x007f && bot.sentAt && at + 6 <= data.length) { bot.rtt.push(Date.now() - bot.sentAt); bot.sentAt = 0; } // ZC_NOTIFY_TIME
      else if (op === 0x08c8 || op === 0x01de) bot.seen.hits++; // an attack or a skill hitting something, seen by this bot
      else if (op === 0x0117 || op === 0x09ca) bot.seen.storms++; // a ground skill going off nearby, or one of its cells (Storm Gust, Meteor Storm)
      else if (op === 0x008d) bot.seen.chats++; // someone talking nearby
      else if ((op === 0x09ff || op === 0x09fe || op === 0x09fd) && at + 9 <= data.length && data[at + 4] === 5) bot.mobs.set(data.readUInt32LE(at + 5), Date.now()); // a monster in sight
      else if (op === 0x0080 && at + 7 <= data.length) bot.mobs.delete(data.readUInt32LE(at + 2)); // gone
      else if (op === 0x0091 && at + 22 <= data.length && /^[a-z0-9_-]+\.gat$/.test(data.toString('latin1', at + 2, at + 18).replace(/\0.*$/, ''))) {
        setTimeout(() => { if (mc.ws.readyState === 1) mc.ws.send(u16(0x007d)); }, 300); // map loaded
      }
    }
  });
  mc.ws.once('close', (code, reason) => { bot.alive = false; closes.push(`${code}${reason?.length ? ' ' + reason : ''} after ${Math.round((Date.now() - bot.joinedAt) / 1000)}s`); });
  bot.joinedAt = Date.now();
  // A real client tells the server the time every few seconds; a quiet connection is dropped after a minute (as happened to the
  // first bots while the later ones were still joining).
  const keep = setInterval(() => { if (mc.ws.readyState === 1 && !bot.sentAt) mc.ws.send(Buffer.concat([u16(0x0360), u32(Date.now())])); }, 10000);
  mc.ws.once('close', () => clearInterval(keep));
  bot.mob = () => { const ids = [...bot.mobs.keys()]; return ids.length ? ids[rnd(ids.length)] : 0; };
  const spot = role[0] === 'Wizard' ? [close(0), close(1)] : [near(0), near(1)];
  bot.map = MAPS[i % MAPS.length];
  chat(bot, `@warp ${bot.map} ${spot[0]} ${spot[1]}`);
  await sleep(1500); // the map change and its "loaded" answer first: the server ignores commands until the new map is loaded
  for (const c of [`@jobchange ${role[1]}`, '@blvl 98', '@allskill', '@allstats 99']) { chat(bot, c); await sleep(400); }
  return bot;
}

function stats() {
  return new Promise((resolve) => execFile('docker', ['stats', '--no-stream', '--format', '{{.Name}} {{.CPUPerc}} {{.MemUsage}}'], (e, out) => {
    const pick = {};
    for (const line of String(out || '').split('\n')) {
      const m = line.match(/^umiro-umiro-(odin|loki|salem|portal|db)-1 ([\d.]+)% ([\d.]+[KMG]i?B)/);
      if (m) pick[m[1]] = `${m[2]}% CPU, ${m[3]}`;
    }
    const front = String(out || '').match(/uminion-front ([\d.]+)%/);
    if (front) pick.apache = `${front[1]}% CPU`;
    resolve(pick);
  }));
}
log(`load test: ${WORLD.name}, stages ${STAGES.join(', ')} bots, ${STAGE_SECONDS} s each, on ${MAPS.join(', ')}`);
const pct = (a, p) => (a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : null);

const report = [];
try {
  // A few hundred monsters around the crowd, so attacks and skills have targets (a Game Master bot spawns them).
  for (const target of STAGES) {
    const t0 = Date.now();
    let failed = 0;
    while (bots.length < target) {
      const batch = [];
      for (let k = 0; k < 10 && bots.length + batch.length < target; k++) batch.push(makeBot(bots.length + batch.length).catch((e) => { failed++; log('bot failed:', String(e.message).slice(0, 120)); return null; }));
      for (const b of await Promise.all(batch)) if (b) bots.push(b);
      if (failed > target) break;
    }
    const joinSecs = Math.round((Date.now() - t0) / 1000);
    // Monsters around each crowd, so attacks and skills have targets (one Game Master bot per map spawns them).
    for (const m of NO_MONSTERS ? [] : MAPS) {
      const b = bots.find((x) => x.map === m && x.alive);
      if (!b) continue;
      chat(b, `@warp ${m} ${CENTER[0]} ${CENTER[1]}`); await sleep(1500);
      chat(b, `@monster poring ${Math.min(30 + Math.round(target / MAPS.length), 300)}`); await sleep(500);
    }
    for (const b of bots) { b.rtt = []; b.bytes = 0; b.seen = { hits: 0, storms: 0, chats: 0 }; }
    loopDelay.reset();
    const busy = [];
    const end = Date.now() + STAGE_SECONDS * 1000;
    let turns = 0;
    while (Date.now() < end) {
      for (const b of bots) {
        if (!b.alive || b.ws.readyState !== 1) continue;
        if (!b.sentAt) { b.sentAt = Date.now(); b.ws.send(Buffer.concat([u16(0x0360), u32(Date.now())])); } // the game's own time check
        if (PROBE) continue;
        if (b.role[0] === 'Wizard') {
          // Casters stand still while they cast (walking would cancel it): a big area spell every 7 seconds, SP topped up first.
          if (!b.lastCast || Date.now() - b.lastCast > 7000) { chat(b, '@heal'); b.role[2](b); b.lastCast = Date.now(); }
          continue;
        }
        if (Math.random() < 0.15) chat(b, '@heal');
        else if (Math.random() < 0.05) chat(b, `Load test ${turns}`);
        else b.role[2](b);
        if (Math.random() < 0.2) walk(b, near(0), near(1));
      }
      turns++;
      if (turns % 10 === 0) busy.push(await stats());
      await sleep(1000);
    }
    const all = bots.flatMap((b) => b.rtt);
    const alive = bots.filter((b) => b.alive && b.ws.readyState === 1).length;
    const mbps = (bots.reduce((s, b) => s + b.bytes, 0) / 1048576).toFixed(1);
    const seen = bots.reduce((a, b) => ({ hits: a.hits + b.seen.hits, storms: a.storms + b.seen.storms, chats: a.chats + b.seen.chats }), { hits: 0, storms: 0, chats: 0 });
    const line = { seen, bots: bots.length, alive, failedToJoin: failed, joinSeconds: joinSecs, pings: all.length, pingMs: { median: pct(all, 0.5), p95: pct(all, 0.95), max: all.length ? all.reduce((m, x) => (x > m ? x : m), 0) : null }, receivedMB: mbps, testProgramDelayMs: { median: Math.round(loopDelay.percentile(50) / 1e6), p99: Math.round(loopDelay.percentile(99) / 1e6), max: Math.round(loopDelay.max / 1e6) }, containers: busy[busy.length - 1] || {} };
    report.push(line);
    log(`STAGE ${JSON.stringify(line)}`);
    if (closes.length) { const c = {}; for (const x of closes) { const k = x.replace(/ after \d+s$/, ''); c[k] = (c[k] || 0) + 1; } log(`dropped: ${JSON.stringify(c)}; first: ${closes.slice(0, 3).join(', ')}`); closes.length = 0; }
    for (const b of bots) { b.bytes = 0; b.seen = { hits: 0, storms: 0, chats: 0 }; }
  }
} catch (error) {
  log('load test stopped:', error?.stack || error);
} finally {
  // Take the test's monsters away again (hundreds of Porings left on a field crowded later tests' paths, round 151).
  for (const m of NO_MONSTERS ? [] : MAPS) {
    const b = bots.find((x) => x.map === m && x.alive && x.ws.readyState === 1);
    if (!b) continue;
    chat(b, `@warp ${m} ${CENTER[0]} ${CENTER[1]}`); await sleep(1500);
    chat(b, '@killmonster'); await sleep(500);
  }
  for (const b of bots) { try { b.ws.close(); } catch { /* gone */ } }
  log('---- summary');
  for (const r of report) log(`${r.bots} bots (${r.alive} still on, ${r.failedToJoin} failed to join, joined in ${r.joinSeconds}s): ping median ${r.pingMs.median} ms, 95% under ${r.pingMs.p95} ms, worst ${r.pingMs.max} ms over ${r.pings} pings; ${r.receivedMB} MB to the bots; this test program's own delay median ${r.testProgramDelayMs.median} ms, worst ${r.testProgramDelayMs.max} ms; seen by the bots: ${r.seen.hits} hits, ${r.seen.storms} area skills, ${r.seen.chats} chat lines; ${JSON.stringify(r.containers)}`);
  await sleep(2000);
  process.exit(0);
}
