// umiRO Novice Training Grounds test (Salem, 2026-12-31, MiniPatchesAgain: "make sure to test the novices going through the whole
// training grounds and everything is in english and they all get sent to proper places when they get their appropriate job levels
// after choosing which places they wish to go to").
//
// On each renewal server (Loki, Salem's Server and Athena's renewal server) a new character:
//   1. starts in the Novice Training Grounds (new_1-1 to new_5-1) and talks to Sprakki;
//   2. walks through the castle gate (the warp portal) to the castle, and plays the whole training: Sprakki, Brade (the novice
//      gear, which it puts on), Jinha (First Aid), Brade (wings, the suit), Chocolat, the Kafra Employee, the Cool Event Corp.
//      Staff, the Guide, Chocolat again, who sends it to the Combat Training Field;
//   3. there takes Brade's Poring hunt, defeats a Poring and finishes the training with Brade;
//   4. asks each of the six job guides to send it to its guild, and checks it arrives where the script says (the Swordman
//      Association in Izlude, the Prontera church, the Morocc pyramid, the Alberta merchant guild, the Payon archer guild, the
//      Geffen magic academy), with the guild's job changer there;
//   5. at Job Level 10 with Basic Skill 9 (what the job changers ask) becomes a Swordman, an Archer, a Merchant and a Mage at
//      their guilds (the Acolyte's and Thief's changers set a test first: the check is that they answer);
//   6. every word the NPCs said and every menu they showed is English (no Korean letters).
// Between the jobs the tester turns back into a Novice at the guides with Game Master commands (@jobchange 0, @set job_novice_q 15,
// @warp), and it is a Game Master so that @joblevel can give it the job levels; the training itself is played as a player plays it.
//   UMIRO_DEEP_DB_CONTAINER=umiro-umiro-db-1 UMIRO_DB_ROOT_PASSWORD=... node umiro/tests/e2e-training.mjs
// UMIRO_TRAINING_WORLDS=salem,loki,odinre picks the servers (all three by default). Never point it at the live server.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const { api, playWorld, waitFor, log, PASSWORD, ORIGIN } = await import('./e2e-play.mjs');
const { talk, chat, gmWarp, findMapMove } = await import('./e2e-salem-npcs.mjs');

const WORLDS = {
  loki: { name: 'Loki', login: 2620, char: 2621, map: 2622 },
  salem: { name: 'Salem', login: 2630, char: 2631, map: 2632 },
  odinre: { name: 'Athena', id: 'odinre', login: 2640, char: 2641, map: 2642 },
  odin: { name: 'Odin', login: 2610, char: 2611, map: 2612 }, // Athena's classic server (rAthena's classic Training Grounds)
};
// Athena's renewal server (odinre) runs the same Training Grounds scripts as Loki's, but it lets players in only while Chapters 5 to 7
// are open (Athena's episode switch); add odinre here when they are.
const PICK = (process.env.UMIRO_TRAINING_WORLDS || 'salem,loki,odin').split(',');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const words = [];
const heard = (r) => { for (const t of r.said) words.push(t); return r; };

// The tester plays the training as a plain player (a Game Master doesn't set off warp portals here), then becomes a Game Master in the
// LOCAL test database and logs in again for the job levels.
async function tester(world) {
  const id = 100000 + Math.floor(Math.random() * 800000);
  const cookie = `token=tok-${id}-uTr${id.toString(36)}`;
  const made = await api('/umiro/api/account', { method: 'POST', body: { password: PASSWORD, sex: 'M' }, origin: ORIGIN, cookie });
  assert.ok(made.json?.username, `account: ${JSON.stringify(made.json)}`);
  const charName = `Tr${world.name.slice(0, 2)}${Date.now().toString(36).slice(-6)}`;
  const t = { world, cookie, username: made.json.username, charName, pos: [53, 111] };
  const { aid, cid, mc, mapName, slot } = await playWorld(world, t.username, charName, { keepOpen: true, slot: null, cookie });
  Object.assign(t, { aid, cid, slot, start: String(mapName).replace(/\.gat$/, '') });
  if (world.name === 'Loki') { // Loki names every character "AnonymousN" (Salem, 2026-12-27); chat commands need the name it really has
    t.charName = execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', '-N', 'umiro_loki', '-e',
      `SELECT name FROM \`char\` WHERE char_id = ${Number(cid)}`]).toString().trim();
  }
  connect(t, mc);
  t.cmd = async (text, ms = 900) => { chat(t.mc, t.charName, text); await sleep(ms); };
  return t;
}
function connect(t, mc) {
  t.mc = mc;
  const tick = setInterval(() => { if (mc.ws.readyState === 1) mc.ws.send(Buffer.concat([u16(0x0360), u32(Date.now())])); }, 10000);
  mc.ws.once('close', () => clearInterval(tick));
}
async function makeGameMaster(t) {
  execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', 'umiro_login', '-e',
    `UPDATE login SET group_id = 99 WHERE userid = '${t.username.replace(/'/g, '')}'`]);
  t.mc.ws.close();
  for (let tries = 0; ; tries++) { // the server keeps a closed game a few seconds before it lets the account in again
    await sleep(5000);
    try {
      const { mc, mapName } = await playWorld(t.world, t.username, t.charName, { keepOpen: true, slot: t.slot, cookie: t.cookie });
      connect(t, mc);
      return String(mapName).replace(/\.gat$/, '');
    } catch (error) { if (tries >= 5) throw error; }
  }
}

/** Walks to x,y (CZ_REQUEST_MOVE) and waits about as long as the walk takes. Answers whether the server took the walk
 *  (ZC_NOTIFY_PLAYERMOVE 0x0087): it refuses a cell it can't reach. */
async function walk(t, x, y, cells = 20) {
  const before = t.mc.buf.length;
  t.mc.ws.send(Buffer.concat([u16(0x035f), Buffer.from([x >> 2, ((x & 3) << 6) | (y >> 4), (y & 0xf) << 4])]));
  await sleep(600);
  let took = false;
  let dest;
  for (let i = before; i + 12 <= t.mc.buf.length; i++) if (t.mc.buf.readUInt16LE(i) === 0x0087) {
    took = true;
    { const b = t.mc.buf.subarray(i + 6, i + 12); dest = [((b[2] & 0x0f) << 6) | (b[3] >> 2), ((b[3] & 0x03) << 8) | b[4]]; }
    if (process.env.UMIRO_DEBUG) { const b = t.mc.buf.subarray(i + 6, i + 12); log(`  move ${(b[0] << 2) | (b[1] >> 6)},${((b[1] & 0x3f) << 4) | (b[2] >> 4)} -> ${((b[2] & 0x0f) << 6) | (b[3] >> 2)},${((b[3] & 0x03) << 8) | b[4]}`); }
    break;
  }
  if (took) { await sleep(cells * 160); t.pos = dest || [x, y]; }
  return took;
}

/** Walks a long way over ground it doesn't know: steps of about 12 cells toward x,y, trying cells beside the line where a step is
 *  refused (water, walls). Stops at x,y or when a map change comes. */
async function walkTo(t, x, y) {
  const start = t.mc.buf.length;
  let best = Infinity, stuck = 0;
  for (let n = 0; n < 40; n++) {
    if (findMapMove(t.mc.buf, start)) return true;
    const [px, py] = t.pos;
    const dx = x - px, dy = y - py, d = Math.hypot(dx, dy);
    if (d < best - 2) { best = d; stuck = 0; } else if (++stuck >= 4) throw new Error(`no way found from ${px},${py} to ${x},${y}`);
    if (d <= 1) return true;
    if (d <= 14 && await walk(t, x, y, Math.ceil(d))) continue;
    const step = Math.min(12, d), ux = dx / d, uy = dy / d;
    let moved = false;
    for (const side of [0, 3, -3, 6, -6, 9, -9, 12, -12]) {
      const tx = Math.round(px + ux * step - uy * side), ty = Math.round(py + uy * step + ux * side);
      if (await walk(t, tx, ty, 13)) { moved = true; break; }
    }
    if (!moved) throw new Error(`could not walk on from ${px},${py} toward ${x},${y}`);
  }
  return Boolean(findMapMove(t.mc.buf, start));
}

/** The next map change after `from`, with the cell it lands on (ZC_NPCACK_MAPMOVE 0x0091: map 2-17, x 18, y 20). */
async function arrival(t, from, what) {
  const m = await waitFor(t.mc, (b) => { const mv = findMapMove(b, from); return mv && b.length >= mv.at + 22 ? mv : undefined; }, 20000, what);
  const x = t.mc.buf.readUInt16LE(m.at + 18), y = t.mc.buf.readUInt16LE(m.at + 20);
  await sleep(300);
  t.mc.ws.send(u16(0x007d)); // the map is loaded
  await sleep(700);
  t.pos = [x, y];
  return { map: m.map, x, y };
}

/** Items the server put in the bag after `from` (ZC_ITEM_PICKUP_ACK: index at 2, item id at 6). */
function bagIndex(t, itemId, from) {
  for (let i = from; i + 10 <= t.mc.buf.length; i++) {
    const op = t.mc.buf.readUInt16LE(i);
    if ((op === 0x0b41 || op === 0x0a37 || op === 0x0a0c) && t.mc.buf.readUInt32LE(i + 6) === itemId) return t.mc.buf.readUInt16LE(i + 2);
  }
  return undefined;
}

/** A monster with this exact name in view (spawn and stand packets 0x09fe/0x09ff/0x09fd: id at 5, name in the last 24 bytes). */
function mobInView(buf, name, from) {
  let found;
  for (let at = from; at + 4 <= buf.length; at++) {
    const op = buf.readUInt16LE(at);
    if (op !== 0x09fe && op !== 0x09ff && op !== 0x09fd) continue;
    const len = buf.readUInt16LE(at + 2);
    if (len < 40 || len > 200 || at + len > buf.length) continue;
    if (buf.toString('latin1', at + len - 24, at + len).replace(/\0.*$/, '') === name && buf.readUInt8(at + 4) === 5) found = buf.readUInt32LE(at + 5);
  }
  return found;
}

/** The tester's job after `from` (ZC_SPRITE_CHANGE2 0x01d7: aid, type 0 = job, value). */
function newJob(t, from) {
  let job;
  for (let i = from; i + 11 <= t.mc.buf.length; i++) if (t.mc.buf.readUInt16LE(i) === 0x01d7 && t.mc.buf.readUInt32LE(i + 2) === t.aid && t.mc.buf.readUInt8(i + 6) === 0) job = t.mc.buf.readUInt16LE(i + 7);
  return job;
}

// The six job guides of the Combat Training Field (new_N-3, y 41) and where each sends a novice (rAthena npc/re/jobs/novice/novice.txt),
// then the guild's job changer (npc/re/jobs/1-1/), a cell near it to stand on, and the talk that changes the job (null: a test first).
const GUILDS = [
  { guide: 'Swordman Guide', ask: ['Job change to Swordman.', "I'll go to the Swordman Association."], map: 'izlude_in', x: 74, y: 167,
    changer: 'Swordman', near: [74, 169], change: ['I want to be a Swordman.', 'Yes, I do.'], job: 1 },
  { guide: 'Acolyte Guide', ask: ['Job change to Acolyte.', 'I will go to the Sanctuary.'], map: 'prt_church', x: 172, y: 19,
    changer: 'Cleric', near: [182, 38], answer: ['Ask the requirements'] },
  { guide: 'Thief Guide', ask: ['I want to be a Thief.', 'Yes, I do.'], map: 'moc_prydb1', x: 99, y: 185,
    changer: 'Thief Guide', near: [41, 131], answer: ['Nothing.'] },
  { guide: 'Merchant Guide', ask: ['I want to be a Merchant.', 'Yes, I want to go'], map: 'alberta_in', x: 62, y: 44,
    changer: 'Merchant', near: [56, 43], change: ['I want to be a merchant.'], job: 5 },
  { guide: 'Archer Guide', ask: ['I want to be an Archer', 'Yes, I want to go'], map: 'payon_in02', x: 64, y: 65,
    changer: 'Archer Guildsman', near: [64, 68], change: ['I want to be an Archer.'], job: 3 },
  { guide: 'Mage Guide', ask: ['I want to be a Mage', 'Yes, complete my training.'], map: 'geffen_in', x: 163, y: 98,
    changer: 'Mage Guildsman', near: [164, 121], change: ['I want to be a Mage', 'I want to be a Mage.'], job: 2 },
];

async function trainingOn(key) {
  const world = WORLDS[key];
  const t = await tester(world);
  const lines = [];
  const say = (s) => { lines.push(s); log(`${world.name}: ${s}`); };
  assert.match(t.start, /^new_[1-5]-1$/, `${world.name}: a new character starts in the Novice Training Grounds`);
  const n = t.start.charAt(4);
  say(`started on ${t.start}`);
  // The Academy's Training Instructor (who sent players to the Izlude Academy) must not stand at the start any more.
  await sleep(1500);
  assert.ok(!t.mc.buf.toString('latin1').includes('Training Instructor'), 'no Training Instructor at the start');
  heard(await talk(t.mc, 'Sprakki'));
  // The castle gate (rAthena npc/warps/other/jobquests.txt: new_N-1 148,112 -> new_N-2 100,9).
  let from = t.mc.buf.length;
  await walkTo(t, 148, 112);
  let at = await arrival(t, from, 'the castle gate');
  assert.equal(at.map, `new_${n}-2`, 'the castle gate leads into the castle');
  say(`walked through the castle gate into ${at.map}`);
  await walkTo(t, 100, 26);
  from = t.mc.buf.length;
  let r = heard(await talk(t.mc, 'Sprakki', ['Begin Training.']));
  at = await arrival(t, from, 'the castle hall');
  assert.deepEqual([at.map, at.x, at.y], [`new_${n}-2`, 100, 100], 'Sprakki sends the novice into the castle hall');
  // Brade: the novice gear.
  from = t.mc.buf.length;
  heard(await talk(t.mc, 'Brade'));
  await sleep(800);
  for (const [item, where] of [[2352, 0x10], [2510, 0x04], [2414, 0x40], [2112, 0x20], [1243, 0x02]]) {
    const idx = bagIndex(t, item, from);
    assert.ok(idx !== undefined, `Brade gave item ${item}`);
    t.mc.ws.send(Buffer.concat([u16(0x0998), u16(idx), u32(where)])); // CZ_REQ_WEAR_EQUIP_V5
    await sleep(400);
  }
  r = heard(await talk(t.mc, 'Brade'));
  say('Brade gave the novice gear, and the wings once it was worn');
  await walkTo(t, 113, 118);
  heard(await talk(t.mc, 'Jinha', ['I want to learn']));
  say('Jinha taught First Aid');
  await walkTo(t, 100, 103);
  heard(await talk(t.mc, 'Brade'));
  from = t.mc.buf.length;
  r = heard(await talk(t.mc, 'Brade', ['Please, send me to the next room.']));
  at = await arrival(t, from, 'the theory room');
  assert.deepEqual([at.map, at.x, at.y], [`new_${n}-2`, 41, 172]);
  heard(await talk(t.mc, 'Chocolat'));
  heard(await talk(t.mc, 'Kafra Employee', ['No More.']));
  heard(await talk(t.mc, 'Cool Event Corp. Staff'));
  heard(await talk(t.mc, 'Guide', ['Nope.']));
  from = t.mc.buf.length;
  r = heard(await talk(t.mc, 'Chocolat'));
  at = await arrival(t, from, 'the Combat Training Field');
  assert.deepEqual([at.map, at.x, at.y], [`new_${n}-3`, 96, 21]);
  say('Brade gave the suit; Chocolat, the Kafra Employee, the Cool Event Corp. Staff and the Guide taught the theory; Chocolat sent the novice to the Combat Training Field');
  heard(await talk(t.mc, 'Brade'));
  // The Poring hunt (quest 7122: one Poring).
  const spots = [];
  for (let y = 50; y <= 170; y += 30) for (let x = 40; x <= 160; x += 30) spots.push([(y / 30) % 2 ? x : 200 - x, y]); // back and forth over the field
  // ZC_NOTIFY_VANISH (0x0080: id, then 1 when it died, 0 when it only went out of sight).
  const died = (id, at) => t.mc.buf.subarray(at).includes(Buffer.concat([u16(0x0080), u32(id), Buffer.from([1])]));
  let killed = false;
  for (const [x, y] of [...spots, ...[...spots].reverse()]) {
    const seen = t.mc.buf.length;
    try { await walkTo(t, x, y); } catch { /* a monster or a wall in the way: try the next spot */ }
    const poring = mobInView(t.mc.buf, 'Poring', seen);
    if (!poring || t.mc.buf.subarray(seen).includes(Buffer.concat([u16(0x0080), u32(poring)]))) continue; // none here, or gone again
    const from = t.mc.buf.length;
    for (let i = 0; i < 45 && !died(poring, from); i++) { // a level 1 novice with the Novice Knife takes about 30 seconds
      t.mc.ws.send(Buffer.concat([u16(0x0437), u32(poring), Buffer.from([7])]));
      await sleep(1000);
    }
    if (died(poring, from)) { killed = true; break; }
    t.mc.ws.send(u16(0x0118)); // stop chasing that one
  }
  assert.ok(killed, 'a Poring on the Combat Training Field was defeated');
  await sleep(1500);
  // Back to Brade: log in again as a Game Master (for the job levels later), then step over to Brade.
  assert.equal(await makeGameMaster(t), `new_${n}-3`, 'logged in again on the Combat Training Field');
  assert.equal(await gmWarp(t.mc, t.charName, `new_${n}-3`, 96, 27), `new_${n}-3`);
  t.pos = [96, 27];
  r = heard(await talk(t.mc, 'Brade'));
  if (process.env.UMIRO_DEBUG) log(`  Brade said: ${JSON.stringify(r.said.slice(-3))}`);
  say('defeated a Poring and finished the training with Brade');
  // The six job guides, and the six guilds.
  for (const g of GUILDS) {
    await walkTo(t, 107, 38);
    from = t.mc.buf.length;
    r = heard(await talk(t.mc, g.guide, g.ask));
    if (process.env.UMIRO_DEBUG) log(`  ${g.guide} said: ${JSON.stringify(r.said.slice(-4))} map ${r.map}`);
    at = await arrival(t, from, `${g.guide}'s guild`);
    assert.deepEqual([at.map, at.x, at.y], [g.map, g.x, g.y], `${g.guide} sends the novice to ${g.map} ${g.x},${g.y}`);
    assert.equal(await gmWarp(t.mc, t.charName, g.map, g.near[0], g.near[1]), g.map);
    t.pos = [...g.near];
    if (g.change) {
      if (g.job === 1) { // below Job Level 10 the changer says no
        const no = heard(await talk(t.mc, g.changer, g.change.slice(0, 1)));
        assert.ok(newJob(t, from) === undefined, 'no job change below Job Level 10');
        void no;
      }
      await t.cmd('@joblevel 9');
      for (let i = 0; i < 9; i++) { t.mc.ws.send(Buffer.concat([u16(0x0112), u16(1)])); await sleep(150); } // Basic Skill 9
      await sleep(600);
      const before = t.mc.buf.length;
      heard(await talk(t.mc, g.changer, g.change));
      await sleep(1200);
      assert.equal(newJob(t, before), g.job, `${g.changer} at ${g.map} changed the job`);
      say(`${g.guide} sent the novice to ${g.map} ${g.x},${g.y}; at Job Level 10 ${g.changer} made it job ${g.job}`);
      await t.cmd('@jobchange 0', 1500);
    } else {
      heard(await talk(t.mc, g.changer, g.answer));
      say(`${g.guide} sent the novice to ${g.map} ${g.x},${g.y}; ${g.changer} is there and answers`);
    }
    await t.cmd('@set job_novice_q 15');
    assert.equal(await gmWarp(t.mc, t.charName, `new_${n}-3`, 105, 36), `new_${n}-3`);
    t.pos = [105, 36];
  }
  t.mc.ws.close();
  return lines;
}

// A second novice on each renewal server skips the training: Sprakki's "Start the game right away." and a town of its choice.
const TOWNS = { salem: ['Payon', 'payon', 70, 100], loki: ['Geffen', 'geffen', 120, 100], odinre: ['Izlude', 'izlude', 128, 98] };
async function quickStart(key) {
  const world = WORLDS[key];
  const t = await tester(world);
  const n = t.start.charAt(4);
  heard(await talk(t.mc, 'Sprakki'));
  let from = t.mc.buf.length;
  await walkTo(t, 148, 112);
  let at = await arrival(t, from, 'the castle gate');
  assert.equal(at.map, `new_${n}-2`);
  await walkTo(t, 100, 26);
  const [town, map, x, y] = TOWNS[key];
  from = t.mc.buf.length;
  heard(await talk(t.mc, 'Sprakki', ['Start the game right away.', town]));
  at = await arrival(t, from, town);
  assert.deepEqual([at.map, at.x, at.y], [map, x, y], `Sprakki sends the novice to ${town}`);
  t.mc.ws.close();
  return `a second novice chose "Start the game right away." and ${town}, and arrived in ${map} ${x},${y}`;
}

// Athena's classic server keeps rAthena's classic Training Grounds (npc/pre-re/jobs/novice/novice.txt: Shion, the Receptionist,
// the tutors, Hanson). One novice talks to Shion, walks through the castle gate, gives the Receptionist its name, hears the Training
// Grounds Introduction and applies for training (into the castle); a second asks for "Direct access to Ragnarok Online" and arrives
// in one of the six towns the script picks from.
async function classic() {
  const world = WORLDS.odin;
  const lines = [];
  for (const direct of [false, true]) {
    const t = await tester(world);
    assert.match(t.start, /^new_[1-5]-1$/, 'a new character on Athena\'s classic server starts in the Novice Training Grounds');
    const n = t.start.charAt(4);
    heard(await talk(t.mc, 'Shion', ['Where should I go?']));
    let from = t.mc.buf.length;
    await walkTo(t, 148, 112);
    let at = await arrival(t, from, 'the castle gate');
    assert.equal(at.map, `new_${n}-2`);
    await walkTo(t, 100, 26);
    from = t.mc.buf.length;
    heard(await talk(t.mc, 'Receptionist', [{ text: t.charName }, (opts) => opts.findIndex((o) => o.includes('Training Grounds Introduction')), direct ? 'Direct access to Ragnarok Online.' : 'Apply for training.']));
    at = await arrival(t, from, direct ? 'a town' : 'the castle');
    if (direct) {
      const towns = { prontera: [273, 354], morocc: [160, 94], geffen: [120, 100], payon: [70, 100], alberta: [116, 57], izlude: [94, 103] };
      assert.deepEqual([at.x, at.y], towns[at.map], `arrived in a town: ${at.map} ${at.x},${at.y}`);
      lines.push(`a novice asked the Receptionist for "Direct access to Ragnarok Online" and arrived in ${at.map} ${at.x},${at.y}`);
    } else {
      assert.deepEqual([at.map, at.x, at.y], ['new_1-2', 100, 70], 'the Receptionist sends a trainee into the castle'); // rAthena's classic script sends every trainee to new_1-2
      lines.push(`a novice started on ${t.start}, talked to Shion, walked through the castle gate, and the Receptionist took it into training`);
    }
    t.mc.ws.close();
  }
  return lines;
}

const all = {};
let ok = true;
for (const key of PICK) {
  try {
    if (key === 'odin') { all[key] = await classic(); continue; }
    all[key] = await trainingOn(key);
    all[key].push(await quickStart(key));
  } catch (error) { ok = false; log(`${key} stopped: ${error.stack || error}`); }
}
for (const [key, lines] of Object.entries(all)) for (const l of lines) log(`RESULT ${WORLDS[key].name}: ${l}`);
// Everything the NPCs said and offered is English: printable ASCII only (colour codes are taken out by talk()).
const notEnglish = words.filter((w) => /[^\x09\x0a\x0d\x20-\x7e]/.test(w));
log(`English: ${words.length} lines and menus heard, ${notEnglish.length} not English${notEnglish.length ? ': ' + JSON.stringify(notEnglish.slice(0, 5)) : ''}`);
if (notEnglish.length) ok = false;
log(ok ? 'PASS: the Novice Training Grounds on every server tested' : 'FAIL');
process.exit(ok ? 0 : 1);
