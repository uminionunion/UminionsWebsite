// umiRO Salem deep play test (umiro/README.md "Testing"): Game Master test characters of many classes play Salem through the
// website's front door, the way the browser client does, and check that:
//   1. every quest giver (all 5,000: Salem's fields and dungeons, and the Union Wilds) takes its drops and pays its quest point,
//      shared out between ten testers of ten different classes, each warping from map to map as it goes;
//   2. the Wilds Gates walk a tester through all 100 Union Wilds lands, one "Next land" at a time;
//   3. characters level up to the caps (base 255, job 70, stats 99) and change class at the Job Master, from Novice through
//      first, second, rebirth, third and fourth class, and that one EXP gain raises at most one base and one job level;
//   4. mounts work: a Knight's Peco Peco and a Rune Knight's dragon (@mount), and the Union Stable's Reins of Mount;
//   5. attacking from hiding and cloaking works as in the official game: an Assassin's attack from Cloaking hits and ends the
//      cloak; a Rogue can't make a plain attack while hidden, but Raid (made for hiding) hits and ends the hiding;
//   6. War of Emperium works on an official castle and on the new castles: a guild breaks the Emperium and takes the castle,
//      a second guild takes it back (the owner changes), the new castles open only on their own two days, and owners can
//      still enter after the war while others can't.
// It needs Game Master testers: UMIRO_DEEP_DB_CONTAINER (the database container) and UMIRO_DB_ROOT_PASSWORD let it make its
// test accounts Game Masters (group 99) in the local test database. Never point it at the live server.
//   UMIRO_DEEP_DB_CONTAINER=umiro-umiro-db-1 UMIRO_DB_ROOT_PASSWORD=... node umiro/tests/e2e-salem-deep.mjs
// UMIRO_DEEP_ONLY=quests,wilds,jobs,mounts,hidden,woe runs only some parts; UMIRO_DEEP_QUESTS=n checks n quest givers (all).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const { api, playWorld, waitFor, log, PASSWORD, ORIGIN, open, str } = await import('./e2e-play.mjs');
const { talk, chat, gmWarp, findMapMove } = await import('./e2e-salem-npcs.mjs');

// UMIRO_DEEP_WORLD=aro or scholah runs these same checks on aRO or ScholahRO, the copies of Salem's Server (2026-12-31) that only
// Uminion user ids 1 and 3 can play (the test member is id 1).
const DEEP_WORLD = process.env.UMIRO_DEEP_WORLD || 'salem';
const SALEM = {
  salem: { name: 'Salem', login: 2630, char: 2631, map: 2632 },
  aro: { name: 'aRO', id: 'aro', login: 2650, char: 2651, map: 2652 },
  scholah: { name: 'ScholahRO', id: 'scholah', login: 2660, char: 2661, map: 2662 },
}[DEEP_WORLD];
if (!SALEM) throw new Error('UMIRO_DEEP_WORLD is salem, aro or scholah');
const SALEM_DB = `umiro_${DEEP_WORLD}`;
const NPC = new URL('../rathena/npc/salem/', import.meta.url);
const ONLY = (process.env.UMIRO_DEEP_ONLY || 'quests,wilds,jobs,mounts,hidden,woe,weather,classes,skins,wanderers,festival,treasure,today,name,creation,weapons,teams,races').split(',');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const results = [];
const note = (part, line) => { results.push(`${part}: ${line}`); log(`${part}: ${line}`); };

// ---------------------------------------------------------------- testers
/** Makes a new member with a game account, makes it a Game Master in the local test database, and logs a new character in. */
// The Salem's Server database, read straight (the spend log, characters).
const sqlSalem = (q, base = SALEM_DB) => execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', '-N', base, '-e', q]).toString().trim();

async function tester(tag, job, { gm = true, sex = 'M', inTown = false } = {}) {
  const id = 100000 + Math.floor(Math.random() * 800000);
  const cookie = `token=tok-${id}-uDp${tag}${id.toString(36)}`;
  const made = await api('/umiro/api/account', { method: 'POST', body: { password: PASSWORD, sex }, origin: ORIGIN, cookie });
  assert.ok(made.json?.username, `account for tester ${tag}: ${JSON.stringify(made.json)}`);
  const container = process.env.UMIRO_DEEP_DB_CONTAINER;
  assert.ok(container && process.env.UMIRO_DB_ROOT_PASSWORD, 'UMIRO_DEEP_DB_CONTAINER and UMIRO_DB_ROOT_PASSWORD are needed to make GM testers');
  if (gm) execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, container, 'mariadb', '-uroot', 'umiro_login', '-e',
    `UPDATE login SET group_id = 99 WHERE userid = '${made.json.username.replace(/'/g, '')}'`]);
  const charName = `Dp${tag}${Date.now().toString(36).slice(-5)}`.slice(0, 23);
  let { aid, cid, mc, mapName, slot } = await playWorld(SALEM, made.json.username, charName, { keepOpen: true, slot: null, cookie, charSex: sex === 'F' ? 0 : 1 }); // its own member, for the bridge's per-member limit
  const firstMap = String(mapName || '').replace(/\.gat$/, '');
  if (inTown) {
    // Round 152: new characters start in the Izlude Academy. A tester that must start in Union Town (as a player arrives by the
    // Union Gate, and without Game Master powers) is moved there in the LOCAL test database and logs in again.
    mc.ws.close();
    await sleep(1500);
    execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, container, 'mariadb', '-uroot', SALEM_DB, '-e',
      `UPDATE \`char\` SET last_map = 'umi_town', last_x = 140, last_y = 140 WHERE char_id = ${Number(cid)}`]);
    ({ aid, cid, mc, mapName } = await playWorld(SALEM, made.json.username, charName, { keepOpen: true, slot, cookie }));
  }
  const t = { tag, aid, cid, mc, charName, firstMap, cookie, username: made.json.username, slot };
  // A real client tells the server the time every few seconds (CZ_REQUEST_TIME2); the server drops a quiet connection after a minute.
  const tick = setInterval(() => { if (mc.ws.readyState === 1) mc.ws.send(Buffer.concat([u16(0x0360), u32(Date.now())])); }, 10000);
  mc.ws.once('close', () => clearInterval(tick));
  // A map change the tester didn't ask for (thrown out of a castle when it changes hands): tell the server the map is loaded,
  // as the client does, or the server waits for that and ignores the tester.
  mc.ws.on('message', (data) => {
    for (let i = 0; i + 18 <= data.length; i++) {
      if (data.readUInt16LE(i) === 0x0091 && /^[a-z0-9_-]+\.gat$/.test(data.toString('latin1', i + 2, i + 18).replace(/\0.*$/, ''))) {
        setTimeout(() => { if (mc.ws.readyState === 1) mc.ws.send(u16(0x007d)); }, 400);
      }
    }
  });
  t.cmd = async (text, ms = 700) => { chat(mc, charName, text); await sleep(ms); };
  if (job) await t.cmd(`@jobchange ${job}`, 1200);
  return t;
}

// ---------------------------------------------------------------- packets
/** The newest value of a status the server sent (ZC_PAR_CHANGE 0x00b0: type, value), from byte `from`. */
function lastPar(buf, type, from = 0) {
  let v;
  for (let i = from; i + 8 <= buf.length; i++) if (buf.readUInt16LE(i) === 0x00b0 && buf.readUInt16LE(i + 2) === type) v = buf.readInt32LE(i + 4);
  return v;
}
/** The newest base stat the server sent (ZC_COUPLESTATUS 0x0141: type, base, bonus). STR is 13 ... LUK 18. */
function lastStat(buf, type, from = 0) {
  let v;
  for (let i = from; i + 6 <= buf.length; i++) {
    const op = buf.readUInt16LE(i);
    if (op === 0x0141 && i + 14 <= buf.length && buf.readUInt32LE(i + 2) === type) v = buf.readInt32LE(i + 6); // ZC_COUPLESTATUS
  }
  return v;
}
/** A unit in view (ZC_NOTIFY_NEWENTRY 0x09fe / ZC_NOTIFY_STANDENTRY 0x09ff / ZC_NOTIFY_MOVEENTRY 0x09fd) with this name. */
function findMob(buf, name, from = 0) {
  let found;
  for (let at = from; at + 4 <= buf.length; at++) {
    const op = buf.readUInt16LE(at);
    if (op !== 0x09fe && op !== 0x09ff && op !== 0x09fd) continue;
    const len = buf.readUInt16LE(at + 2);
    if (len < 40 || len > 200 || at + len > buf.length) continue;
    const shown = buf.toString('latin1', at + len - 24, at + len).replace(/\0.*$/, '').split('#')[0];
    if (shown === name) found = buf.readUInt32LE(at + 5);
  }
  return found;
}
/** Our level in a skill, from the last skill list the server sent (ZC_SKILLINFO_LIST 0x010f, 37-byte entries: id, kind, level). */
function skillLevelOf(buf, skill, from = 0) {
  let lv;
  for (let at = from; at + 4 <= buf.length; at++) {
    if (buf.readUInt16LE(at) !== 0x010f) continue;
    const len = buf.readUInt16LE(at + 2);
    if (len < 4 || at + len > buf.length || (len - 4) % 37) continue;
    for (let e = at + 4; e + 37 <= at + len; e += 37) if (buf.readUInt16LE(e) === skill) lv = buf.readUInt16LE(e + 6);
  }
  return lv;
}
/** The level of a skill in the newest skill list after `from` (0 when that list doesn't have it; undefined with no list). */
function skillInLastList(buf, skill, from = 0) {
  let last = -1;
  for (let at = from; at + 4 <= buf.length; at++) {
    if (buf.readUInt16LE(at) !== 0x010f) continue;
    const len = buf.readUInt16LE(at + 2);
    if (len < 4 || at + len > buf.length || (len - 4) % 37) continue;
    last = at;
  }
  if (last < 0) return undefined;
  const len = buf.readUInt16LE(last + 2);
  for (let e = last + 4; e + 37 <= last + len; e += 37) if (buf.readUInt16LE(e) === skill) return buf.readUInt16LE(e + 6);
  return 0;
}
/** Our character's look flags (ZC_STATE_CHANGE3 0x0229: id, body, health, effect): hiding 0x2, cloaking 0x4, Peco 0x20. */
function lastEffect(buf, aid, from = 0) {
  let v;
  for (let i = from; i + 15 <= buf.length; i++) if (buf.readUInt16LE(i) === 0x0229 && buf.readUInt32LE(i + 2) === aid) v = buf.readUInt32LE(i + 10);
  return v;
}
/** Damage our character dealt to `target` (ZC_NOTIFY_ACT3 0x08c8: src, target, ..., damage at 22), from byte `from`. */
function hitDamage(buf, aid, target, from = 0) {
  let total = 0, hits = 0;
  for (let i = from; i + 34 <= buf.length; i++) {
    if (buf.readUInt16LE(i) === 0x08c8 && buf.readUInt32LE(i + 2) === aid && buf.readUInt32LE(i + 6) === target) { total += buf.readInt32LE(i + 22); hits++; }
  }
  return { total, hits };
}
/** A skill's hit from our character (ZC_NOTIFY_SKILL2 0x01de: skill, src, target, ..., damage at 24). */
function skillHit(buf, aid, skill, from = 0) {
  for (let i = from; i + 33 <= buf.length; i++) {
    if (buf.readUInt16LE(i) === 0x01de && buf.readUInt16LE(i + 2) === skill && buf.readUInt32LE(i + 4) === aid && buf.readInt32LE(i + 24) > 0) return buf.readInt32LE(i + 24);
  }
  return 0;
}
const attack = (t, target, keep = false) => t.mc.ws.send(Buffer.concat([u16(0x0437), u32(target), Buffer.from([keep ? 7 : 0])])); // CZ_REQUEST_ACT
const stopAttack = (t) => t.mc.ws.send(u16(0x0118)); // CZ_CANCEL_LOCKON
const useSkill = (t, skill, lv, target) => t.mc.ws.send(Buffer.concat([u16(0x0438), u16(lv), u16(skill), u32(target)])); // CZ_USE_SKILL
/** Waits for the bag's "item added" packet for this item (ZC_ITEM_PICKUP_ACK: item id at byte 6). */
function waitItem(t, itemId, from, ms = 6000) {
  return waitFor(t.mc, (b) => {
    for (let i = from; i + 10 <= b.length; i++) {
      const op = b.readUInt16LE(i);
      if ((op === 0x0b41 || op === 0x0a37 || op === 0x0a0c) && b.readUInt32LE(i + 6) === itemId) return b.readUInt16LE(i + 2);
    }
    return undefined;
  }, ms, `item ${itemId} in the bag`);
}
/** Equips an item from the bag (CZ_REQ_WEAR_EQUIP_V5 0x0998: bag index, where). */
const equip = (t, index, where) => t.mc.ws.send(Buffer.concat([u16(0x0998), u16(index), u32(where)]));

// ---------------------------------------------------------------- 1. every quest giver
function questGivers() {
  const arrays = { item: [], amt: [] };
  const givers = [];
  for (const file of ['salem_quest_givers_list.txt', 'salem_wilds_list.txt']) {
    const text = readFileSync(new URL(file, NPC), 'utf8');
    for (const m of text.matchAll(/setarray \$@umi_qg_(item|amt)\[(\d+)\], ([^;]+);/g)) {
      m[3].split(',').forEach((v, i) => { arrays[m[1]][Number(m[2]) + i] = Number(v); });
    }
    for (const m of text.matchAll(/^([a-z0-9_]+),(\d+),(\d+),\d+\tduplicate\(UmiQuestGiver\)\t([^\t]+#Q(\d+))\t/gm)) {
      givers.push({ map: m[1], x: Number(m[2]), y: Number(m[3]), name: m[4], k: Number(m[5]) - 1 });
    }
  }
  for (const g of givers) { g.item = arrays.item[g.k]; g.amt = arrays.amt[g.k]; }
  return givers;
}

async function questPart() {
  const all = questGivers();
  assert.equal(all.length, 5000, 'quest givers listed');
  assert.ok(all.every((g) => g.item > 0 && g.amt > 0), 'every quest giver has an item and an amount');
  const want = Math.min(all.length, Number(process.env.UMIRO_DEEP_QUESTS || all.length));
  // Ten testers, ten classes: Knight, Wizard, Priest, Hunter, Assassin, Blacksmith, Crusader, Monk, Rogue, Sage.
  const jobs = [[7, 'Knight'], [9, 'Wizard'], [8, 'Priest'], [11, 'Hunter'], [12, 'Assassin'], [10, 'Blacksmith'], [14, 'Crusader'], [15, 'Monk'], [17, 'Rogue'], [16, 'Sage']];
  const testers = [];
  for (const [job, label] of jobs) { const t = await tester(`Q${label.slice(0, 3)}`, job); t.label = label; await t.cmd('@blvl 254'); await t.cmd('@allstats'); testers.push(t); }
  const todo = all.slice(0, want);
  const failed = [];
  let done = 0, next = 0;
  const maps = new Set();
  await Promise.all(testers.map(async (t) => {
    while (next < todo.length) {
      const g = todo[next++];
      try {
        t.mc.buf = Buffer.alloc(0);
        await gmWarp(t.mc, t.charName, g.map, g.x, g.y);
        maps.add(g.map);
        const from = t.mc.buf.length;
        chat(t.mc, t.charName, `@item ${g.item} ${g.amt}`);
        await waitItem(t, g.item, from);
        const r = await talk(t.mc, g.name, ['Here you go'], { timeout: 10000 });
        assert.ok(r.said.some((s) => s.startsWith('Thank you!')), `no thanks: ${JSON.stringify(r.said)}`);
        done++;
      } catch (e) {
        failed.push(`${g.name} on ${g.map} ${g.x},${g.y} (${t.label}): ${String(e.message).slice(0, 160)}`);
        if (t.mc.ws.readyState !== 1) throw new Error(`tester ${t.label} lost its connection after ${done} quests`);
        await sleep(500);
      }
      if ((done + failed.length) % 250 === 0) log(`quests: ${done} done, ${failed.length} failed of ${todo.length}`);
    }
  }));
  for (const t of testers) t.mc.ws.close();
  note('Quest givers', `${done} of ${todo.length} finished by ten classes (${jobs.map((j) => j[1]).join(', ')}), on ${maps.size} maps; ${failed.length} failed`);
  for (const f of failed.slice(0, 40)) note('Quest giver failed', f);
  return failed.length === 0;
}

// ---------------------------------------------------------------- 2. the Wilds Gates, all 100 lands
async function wildsPart() {
  const t = await tester('Wld', 4012); // a Sniper
  await t.cmd('@blvl 254');
  assert.equal(await gmWarp(t.mc, t.charName, 'umi_w001', 201, 200), 'umi_w001');
  let land = 1;
  for (; land < 100; land++) {
    const here = `w${String(land).padStart(3, '0')}`;
    const mark = t.mc.buf.length;
    const r = await talk(t.mc, `Wilds Gate#${here}`, ['Next land'], { timeout: 12000 });
    const move = findMapMove(t.mc.buf, mark);
    if (move) t.mc.buf = t.mc.buf.subarray(move.at); // keep only the new land's packets
    const want = `umi_w${String(land + 1).padStart(3, '0')}`;
    assert.equal(r.map, want, `the gate on umi_${here} leads to ${want}`);
  }
  const back = await talk(t.mc, 'Wilds Gate#w100', ['Back to Union Town']);
  assert.equal(back.map, 'umi_town');
  t.mc.ws.close();
  note('Union Wilds', `a Sniper walked through all 100 lands by the Wilds Gates (99 "Next land" hops) and back to Union Town`);
  return true;
}

// ---------------------------------------------------------------- 3. levels, caps and class changes
const jobPick = (target) => (opts) => {
  const i = opts.findIndex((o) => o.replace(/\^[0-9A-Fa-f]{6}/g, '').includes(target));
  if (i >= 0) return i;
  const c = opts.findIndex((o) => o.includes('Change into') || o.includes('Rebirth'));
  assert.ok(c >= 0, `the Job Master offered no ${target}: ${opts.join(' | ')}`);
  return c;
};
// Loki and Salem have no instant job changer (Salem's choice, Dec 24): players change class by the official job quests. The test
// changes class with the Game Master command instead, after levelling to what the change needs.
const JOB_ID = { Swordsman: 1, Magician: 2, Archer: 3, Acolyte: 4, Merchant: 5, Thief: 6, Knight: 7, Priest: 8, Wizard: 9, Blacksmith: 10, Hunter: 11, Assassin: 12, 'Super Novice': 23, Rebirth: 4001, 'High Swordsman': 4002, 'Lord Knight': 4008, Taekwon: 4046, 'Star Gladiator': 4047, 'Rune Knight': 4060, 'Dragon Knight': 4252, Cardinal: 4256, Windhawk: 4257, 'Elemental Master': 4261 };
async function changeJob(t, target) {
  const f = t.mc.buf.length;
  await t.cmd(`@jobchange ${JOB_ID[target]}`, 1200);
  assert.ok(t.mc.buf.toString('latin1', f).includes('Your job has been changed'), `@jobchange to ${target}`);
}
async function jobMaster(t, target, blvl, jlvl) {
  await t.cmd(`@blvl ${blvl}`); await t.cmd(`@jlvl ${jlvl}`);
  await changeJob(t, target);
}
async function fourthGuide(t, target) {
  const cur = { b: lastPar(t.mc.buf, 11) || 1, j: lastPar(t.mc.buf, 55) || 1 };
  if (cur.b < 200) await t.cmd(`@blvl ${200 - cur.b}`);
  if (cur.j < 70) await t.cmd(`@jlvl ${70 - cur.j}`);
  await changeJob(t, target);
}
async function jobsPart() {
  let ok = true;
  // Knight line: Novice -> Swordsman -> Knight -> (rebirth) High Novice -> High Swordsman -> Lord Knight -> Rune Knight -> Dragon Knight.
  const t = await tester('Job');
  const path = [['Swordsman', 1, 10], ['Knight', 50, 40], ['Rebirth', 99, 50], ['Swordsman', 1, 10], ['Lord Knight', 50, 40], ['Rune Knight', 99, 50]];
  const reached = [];
  for (const [target, b, j] of path) {
    const cur = { b: lastPar(t.mc.buf, 11) || 1, j: lastPar(t.mc.buf, 55) || 1 };
    await jobMaster(t, target === 'Swordsman' && reached.includes('High Novice') ? 'High Swordsman' : target, Math.max(0, b - cur.b), Math.max(0, j - cur.j));
    reached.push(target === 'Rebirth' ? 'High Novice' : (reached.includes('High Novice') && target === 'Swordsman' ? 'High Swordsman' : target));
  }
  // No Job Master, Fourth Class Guide or Warper stands in Prontera or Union Town any more; the Healer is there instead.
  await gmWarp(t.mc, t.charName, 'prontera', 155, 191); await sleep(1500);
  const gone = ['Job Master', 'Fourth Class Guide', 'Warper'].filter((n) => findMob(t.mc.buf, n, t.mc.buf.length - 60000 > 0 ? t.mc.buf.length - 60000 : 0) !== undefined);
  note('No job changer or warper', gone.length ? `STILL in Prontera: ${gone.join(', ')}` : 'none of the Job Master, Fourth Class Guide or Warper is in Prontera');
  if (gone.length) ok = false;
  await fourthGuide(t, 'Dragon Knight');
  reached.push('Dragon Knight');
  note('Class changes', `class changes (Game Master command; players use the job quests) took a Novice through ${reached.join(' -> ')}`);
  // Caps: base 255, job 70, stats 99.
  await t.cmd('@blvl 999', 1500); await t.cmd('@jlvl 999', 1500);
  const base = lastPar(t.mc.buf, 11), job = lastPar(t.mc.buf, 55);
  // Stats the way a player raises them (status points, CZ_STATUS_CHANGE 0x00bb, one point at a time): a Game Master's @str
  // skips the cap on purpose, so it can't show the players' cap.
  await t.cmd('@stpoint 30000', 1000);
  for (let i = 0; i < 130; i++) { t.mc.ws.send(Buffer.concat([u16(0x00bb), u16(13), Buffer.from([1])])); t.mc.ws.send(Buffer.concat([u16(0x00bb), u16(14), Buffer.from([1])])); await sleep(15); }
  await sleep(1500);
  const str = lastStat(t.mc.buf, 13), agi = lastStat(t.mc.buf, 14);
  note('Level caps', `Dragon Knight at base ${base}, job ${job} after asking for 999 of each; STR ${str}, AGI ${agi} after 130 status-point raises each`);
  if (base !== 255 || job !== 70 || str !== 99 || agi !== 99) ok = false;
  t.mc.ws.close();

  // Three more lines through the Fourth Class Guide.
  const fourth = [];
  for (const [third, target] of [[4062, 'Windhawk'], [4063, 'Cardinal'], [4074, 'Elemental Master']]) {
    const c = await tester(`F${target.slice(0, 3)}`, third);
    try { await fourthGuide(c, target); fourth.push(target); } catch (e) { ok = false; note('Fourth class failed', `${target}: ${String(e.message).slice(0, 200)}`); }
    c.mc.ws.close();
  }
  note('Class changes', `also made a ${fourth.join(', a ')}`);

  // Other first classes to their second (and a Taekwon to Star Gladiator, a Novice to Super Novice).
  const lines = [['Magician', 'Wizard'], ['Archer', 'Hunter'], ['Acolyte', 'Priest'], ['Merchant', 'Blacksmith'], ['Thief', 'Assassin'], ['Taekwon', 'Star Gladiator'], ['Super Novice', null]];
  const made = [];
  for (const [first, second] of lines) {
    const c = await tester(`J${first.slice(0, 3)}`);
    try {
      await jobMaster(c, first, first === 'Super Novice' ? 44 : 0, 9);
      if (second) await jobMaster(c, second, first === 'Taekwon' ? 49 : 0, 39);
      made.push(second ? `${first} -> ${second}` : first);
    } catch (e) { ok = false; note('Class change failed', `${first} -> ${second}: ${String(e.message).slice(0, 200)}`); }
    c.mc.ws.close();
  }
  note('Class changes', `also ${made.join(', ')}`);

  // One level at a time: a level 20 / job 10 Swordman, a huge EXP gain -> 21 / 11; a tiny one -> no level.
  const s = await tester('One', 1);
  await s.cmd('@blvl 19'); await s.cmd('@jlvl 9');
  await gmWarp(s.mc, s.charName, 'umi_town', 136, 140);
  let r = await talk(s.mc, 'Wilds Hunt', ['(GM) Give me 1 base and job EXP']);
  const tiny = r.said.find((x) => x.includes('EXP given'));
  r = await talk(s.mc, 'Wilds Hunt', ['(GM) Give me a huge EXP gain']);
  const huge = r.said.find((x) => x.includes('EXP given'));
  note('One level at a time', `${tiny} / ${huge}`);
  if (!tiny?.endsWith('base level 20 and job level 10 now.') || !huge?.endsWith('base level 21 and job level 11 now.')) ok = false;
  // The city Healer: 10 heals a day on Salem, then no more.
  await gmWarp(s.mc, s.charName, 'prontera', 160, 191);
  await sleep(800);
  let healed = 0, refused = '';
  for (let i = 0; i < 11; i++) {
    r = await talk(s.mc, 'Healer', ['Heal me']).catch(() => talk(s.mc, 'Healer', []));
    if (r.said.some((x) => x.startsWith('There you go.'))) healed++;
    else refused = r.said.find((x) => x.startsWith("You've had your")) || JSON.stringify(r.said.slice(-2));
  }
  note('City Healer', `healed ${healed} times in Prontera, then: "${refused}"`);
  if (healed !== 10 || !refused.startsWith("You've had your 10 heals today")) ok = false;
  s.mc.ws.close();
  return ok;
}

// ---------------------------------------------------------------- 4. mounts
async function mountsPart() {
  let ok = true;
  const k = await tester('Mnt', 7);
  await k.cmd('@blvl 99'); await k.cmd('@allskill', 1000); // Peco Peco Riding is a skill a Knight learns first
  let from = k.mc.buf.length;
  await k.cmd('@mount', 1200);
  const peco = lastEffect(k.mc.buf, k.aid, from);
  note('Mounts', `a Knight's @mount: look flags ${peco === undefined ? 'unchanged' : '0x' + peco.toString(16)} (Peco Peco = 0x20)`);
  if (!(peco & 0x20)) ok = false;
  await k.cmd('@mount', 1200);
  // The Union Stable: buy nothing, a GM gets the Reins of Mount and saddles up.
  from = k.mc.buf.length;
  chat(k.mc, k.charName, '@item 12622 1');
  await waitItem(k, 12622, from);
  const stable = await findStable();
  if (stable) {
    await gmWarp(k.mc, k.charName, stable.map, stable.x, stable.y - 2);
    const r = await talk(k.mc, stable.name, ['Saddle up']);
    note('Mounts', `Union Stable: "${r.said.filter((x) => !x.startsWith('[')).slice(-1)[0]}"`);
    if (!r.said.some((x) => x.includes("You're riding now"))) ok = false;
  }
  k.mc.ws.close();
  const rk = await tester('Rk', 4054); // Rune Knight
  await rk.cmd('@blvl 175'); await rk.cmd('@allskill', 1000); // Dragon Training
  from = rk.mc.buf.length;
  await rk.cmd('@mount', 1200);
  const dragon = lastEffect(rk.mc.buf, rk.aid, from);
  note('Mounts', `a Rune Knight's @mount: look flags ${dragon === undefined ? 'unchanged' : '0x' + dragon.toString(16)} (a dragon is 0x80000)`);
  if (!(dragon & 0x80000)) ok = false;
  rk.mc.ws.close();
  return ok;
}
async function findStable() {
  const text = readFileSync(new URL('salem_stable.txt', NPC), 'utf8');
  const m = text.match(/^([a-z0-9_]+),(\d+),(\d+),\d+\tscript\t([^\t#]+)/m);
  return m ? { map: m[1], x: Number(m[2]), y: Number(m[3]), name: m[4] } : undefined;
}

// ---------------------------------------------------------------- 5. attacking from hiding and cloaking
async function spawnTarget(t, mobId, name, count = 1) {
  const from = t.mc.buf.length;
  await t.cmd(`@monster ${mobId} ${count}`, 1000);
  return waitFor(t.mc, (b) => findMob(b, name, from), 8000, `a ${name} next to the tester`);
}
async function hiddenPart() {
  let ok = true;
  // Assassin: Cloaking (skill 135), then a plain attack: it hits, and the cloak ends.
  const a = await tester('Asn', 12);
  await a.cmd('@blvl 99'); await a.cmd('@allstats'); await a.cmd('@allskill', 1000);
  // Two tries on two spots: now and then a fresh plant is out of reach or another monster steps in.
  let from, cloaked, hit = { hits: 0, total: 0 }, pupa;
  for (const spot of [[170, 370], [190, 350]]) {
    if (spot[0] !== 170) {
      stopAttack(a); await a.cmd('@killmonster', 800);
      const e = lastEffect(a.mc.buf, a.aid, 0);
      if (e !== undefined && e & 0x4) { useSkill(a, 135, 10, a.aid); await sleep(1000); } // Cloaking is a switch: turn it off first
    }
    assert.equal(await gmWarp(a.mc, a.charName, 'prt_fild08', spot[0], spot[1]), 'prt_fild08');
    // Eight plants around the Assassin first (a cloaked Assassin needs a wall to walk beside, so it attacks one standing next to it).
    from = a.mc.buf.length;
    await a.cmd('@monster 1078 8', 1500);
    const plants = [];
    for (let at = from; at + 4 <= a.mc.buf.length; at++) {
      const b = a.mc.buf, op = b.readUInt16LE(at);
      if (op !== 0x09fe && op !== 0x09ff) continue;
      const len = b.readUInt16LE(at + 2);
      if (len > 40 && len < 200 && at + len <= b.length && b.toString('latin1', at + len - 24, at + len).startsWith('Red Plant')) plants.push(b.readUInt32LE(at + 5));
    }
    from = a.mc.buf.length;
    useSkill(a, 135, 10, a.aid);
    cloaked = await waitFor(a.mc, (b) => { const e = lastEffect(b, a.aid, from); return e !== undefined && e & 0x4 ? e : undefined; }, 5000, 'the Assassin cloaked').catch(() => undefined);
    from = a.mc.buf.length;
    for (const p of [...new Set(plants)]) {
      pupa = p;
      attack(a, p, true);
      hit = await waitFor(a.mc, (b) => { const h = hitDamage(b, a.aid, p, from); return h.hits ? h : undefined; }, 1500, 'a hit from cloaking').catch(() => ({ hits: 0, total: 0 }));
      if (hit.hits) break;
    }
    if (hit.hits) break;
  }
  stopAttack(a);
  await sleep(500);
  if (!hit.hits && process.env.UMIRO_DEBUG) log(`cloak debug: target ${pupa}; text after the attack: ${a.mc.buf.subarray(from).toString('latin1').replace(/[^ -~]+/g, '.').replace(/\.{2,}/g, '.').slice(0, 400)}; ops ${[...new Set([...Array(Math.max(0, a.mc.buf.length - from - 6)).keys()].filter((i) => a.mc.buf.readUInt32LE(from + i + 2) === a.aid).map((i) => a.mc.buf.readUInt16LE(from + i).toString(16)))].join(',')}`);
  const after = lastEffect(a.mc.buf, a.aid, from);
  note('Hidden and cloaked', `Assassin: Cloaking ${cloaked ? 'on' : 'did NOT start'}; attack from the cloak ${hit.hits ? `hit for ${hit.total}` : 'did NOT hit'}; cloak ${after !== undefined && !(after & 0x4) ? 'ended on attacking (as official)' : 'still on'}`);
  if (!cloaked || !hit.hits) ok = false;
  a.mc.ws.close();

  // Rogue: Hiding (skill 51): a plain attack doesn't happen (as official); Raid (214) hits from hiding and ends it.
  const r = await tester('Rog', 17);
  await r.cmd('@blvl 99'); await r.cmd('@allstats'); await r.cmd('@allskill', 1000);
  assert.equal(await gmWarp(r.mc, r.charName, 'prt_fild08', 172, 370), 'prt_fild08');
  const target = await spawnTarget(r, 1078, 'Red Plant', 8); // eight, so some stand within Raid's reach
  from = r.mc.buf.length;
  useSkill(r, 51, 10, r.aid);
  const hidden = await waitFor(r.mc, (b) => { const e = lastEffect(b, r.aid, from); return e !== undefined && e & 0x2 ? e : undefined; }, 5000, 'the Rogue hid').catch(() => undefined);
  from = r.mc.buf.length;
  attack(r, target, false);
  await sleep(2500);
  const plain = hitDamage(r.mc.buf, r.aid, target, from);
  // Raid hits everything around the Rogue; the plant was summoned next to the Rogue, within Raid's area.
  from = r.mc.buf.length;
  useSkill(r, 214, 5, r.aid);
  let raid = await waitFor(r.mc, (b) => skillHit(b, r.aid, 214, from) || undefined, 6000, 'Raid').catch(() => 0);
  // Summoned plants land at random cells near the Rogue, so now and then none is inside Raid's 3x3 area (seen Dec 26): fresh plants,
  // hide again, Raid again, up to two more times.
  for (let again = 0; again < 2 && !raid; again++) {
    await r.cmd('@killmonster', 800);
    await spawnTarget(r, 1078, 'Red Plant', 12);
    const hf = r.mc.buf.length;
    useSkill(r, 51, 10, r.aid);
    await waitFor(r.mc, (b) => { const e = lastEffect(b, r.aid, hf); return e !== undefined && e & 0x2 ? e : undefined; }, 5000, 'the Rogue hid').catch(() => undefined);
    from = r.mc.buf.length;
    useSkill(r, 214, 5, r.aid);
    raid = await waitFor(r.mc, (b) => skillHit(b, r.aid, 214, from) || undefined, 6000, 'Raid').catch(() => 0);
  }
  await sleep(500);
  const afterRaid = lastEffect(r.mc.buf, r.aid, from);
  note('Hidden and cloaked', `Rogue: Hiding ${hidden ? 'on' : 'did NOT start'}; a plain attack while hidden ${plain.hits ? 'HIT (not official)' : 'did nothing (as official)'}; Raid from hiding ${raid ? `hit for ${raid}` : 'did NOT hit'}; hiding ${afterRaid !== undefined && !(afterRaid & 0x2) ? 'ended' : 'still on'}`);
  if (!hidden || plain.hits || !raid) ok = false;
  r.mc.ws.close();
  return ok;
}

// ---------------------------------------------------------------- 6. War of Emperium
function castles() {
  const text = readFileSync(new URL('salem_castles_list.txt', NPC), 'utf8');
  const arr = (key) => text.match(new RegExp(`setarray \\$@umi_c_${key.replace('$', '\\$')}\\[0\\], ([^;]+);`))[1].split(', ').map((v) => v.replace(/"/g, ''));
  const map = arr('map$'), name = arr('name$'), field = arr('field$'), fx = arr('fx'), fy = arr('fy'), ex = arr('ex'), ey = arr('ey'), d1 = arr('d1'), d2 = arr('d2');
  return map.map((m, i) => ({ k: i, map: m, name: name[i], field: field[i], fx: +fx[i], fy: +fy[i], ex: +ex[i], ey: +ey[i], d1: +d1[i], d2: +d2[i], npc: `${name[i]}#c${String(i + 1).padStart(2, '0')}` }));
}
async function warrior(tag, guild) {
  const t = await tester(tag, 4008); // a Lord Knight
  await t.cmd('@blvl 254'); await t.cmd('@allstats');
  let from = t.mc.buf.length;
  chat(t.mc, t.charName, '@item 1502005 1'); // the Eternal Knight blade of the Union Wilds
  const idx = await waitItem(t, 1502005, from);
  equip(t, idx, 0x22);
  await sleep(600);
  // MiniPatchOneMore: on Salem's Server only Earthlings found guilds (npc/umiro_races.txt), so the guild master is one (race 15).
  await t.cmd('@set umi_race 16', 500);
  await t.cmd(`@guild ${guild}`, 1500);
  await t.cmd('@set umi_race 0', 500); // back to no race (an Earthling takes double damage)
  // Castle guardians are 10x harder since MiniPatchOneMore and fell the test's knight; the test is about who takes the castle, so the
  // guardians leave the testers alone (@monsterignore).
  await t.cmd('@monsterignore', 500);
  await t.cmd('@guildlevelup 5', 1000);
  t.guild = guild;
  return t;
}
/** Breaks the Emperium of `map` standing near (x, y); resolves with the announcement of the new owner. */
async function breakEmperium(t, map, x, y, castleName) {
  t.mc.buf = Buffer.alloc(0);
  await gmWarp(t.mc, t.charName, map, x, y);
  const emp = await waitFor(t.mc, (b) => findMob(b, 'Emperium'), 10000, `the Emperium of ${map}`);
  const from = t.mc.buf.length;
  const started = Date.now();
  attack(t, emp, true);
  const want = `[${castleName}] castle has been conquered by the [${t.guild}] guild`;
  // Keep attacking (a guardian may draw the attack away) until the announcement.
  const timer = setInterval(() => attack(t, emp, true), 3000);
  try {
    // Salem's Emperium is 10x (Salem, 2026-12-30: UMIRO_MOB_HARDER_EMPERIUM on umiro-salem), so one knight takes about ten times as long.
    const empFactor = execFileSync('docker', ['exec', `umiro-umiro-${DEEP_WORLD}-1`, 'sh', '-c', 'echo "${UMIRO_MOB_HARDER_EMPERIUM:-0}"']).toString().trim() === '1' ? 10 : 1;
    await waitFor(t.mc, (b) => b.includes(want), 240000 * empFactor, `"${want}"`);
  } catch (e) {
    const d = hitDamage(t.mc.buf, t.aid, emp, from);
    let died = false; for (let i = from; i + 7 <= t.mc.buf.length; i++) if (t.mc.buf.readUInt16LE(i) === 0x0080 && t.mc.buf.readUInt32LE(i + 2) === t.aid && t.mc.buf[i + 6] === 1) died = true;
    throw new Error(`${e.message.slice(0, 160)} (hits on the Emperium ${d.hits} for ${d.total}; tester ${died ? 'fell' : 'standing'}, HP ${lastPar(t.mc.buf, 5)}, guild ${t.guild}; text "${t.mc.buf.toString('latin1', from).replace(/[^ -~]+/g, ' ').replace(/ {2,}/g, ' ').slice(-200)}")`);
  } finally { clearInterval(timer); stopAttack(t); }
  const dmg = hitDamage(t.mc.buf, t.aid, emp, from);
  return { secs: Math.round((Date.now() - started) / 1000), hits: dmg.hits };
}
async function flagMenu(t, c) {
  await gmWarp(t.mc, t.charName, c.field, c.fx, c.fy - 2);
  let menu = [];
  const r = await talk(t.mc, c.npc, [(opts) => { menu = opts; return opts.length - 1; }]); // look at the menu, say Goodbye
  return { said: r.said.join(' '), menu };
}
async function woePart() {
  let ok = true;
  const list = castles();
  assert.equal(list.length, 30, 'new castles');
  for (const c of list) {
    assert.ok(![2, 6].includes(c.d1) && ![2, 6].includes(c.d2), `${c.name} fights on Tuesday or Saturday`);
    const gap = Math.abs(c.d1 - c.d2);
    assert.ok(Math.min(gap, 7 - gap) >= 3, `${c.name}'s two war days are close together`);
  }
  note('WoE days', `all 30 new castles fight on two days at least three days apart, never Tuesday or Saturday`);
  const a = await warrior('WoA', `DpA${Date.now().toString(36).slice(-6)}`);
  const b = await warrior('WoB', `DpB${Date.now().toString(36).slice(-6)}`);
  // Official Guild Approval through a flag's Game Master option, for both guilds.
  for (const t of [a, b]) {
    await gmWarp(t.mc, t.charName, list[0].field, list[0].fx, list[0].fy - 2);
    const r = await talk(t.mc, list[0].npc, ['(Test server) Give my guild Official Guild Approval']);
    assert.ok(r.said.some((x) => x.includes('Official Guild Approval')), `approval: ${JSON.stringify(r.said)}`);
  }
  // Each new castle fights 5:30 to 7:30 PM in its own time zone (castle k: zone k % 8). Run the castle clock (test server only)
  // at the Eastern time when the first of today's castles starts: today's castles of that zone open, every other castle stays shut.
  // On Tuesdays and Saturdays no new castle fights (Salem's rule), so the castle clock is run as the next day that has some.
  let day = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' })).getDay();
  while (!list.some((c) => c.d1 === day || c.d2 === day)) day = (day + 1) % 7;
  const shift = [0, -60, -120, -180, -240, -300, 60, 90]; // minutes ahead of Eastern, in winter (Hawaii keeps no daylight time)
  const startOf = (k) => 17 * 60 + 30 - shift[k % 8];
  const today = list.filter((c) => c.d1 === day || c.d2 === day), other = list.filter((c) => c.d1 !== day && c.d2 !== day);
  const st = startOf(today[0].k) % 1440;
  const hm = Math.floor(st / 60) * 100 + st % 60;
  await gmWarp(a.mc, a.charName, list[0].field, list[0].fx, list[0].fy - 2);
  let clk = await talk(a.mc, list[0].npc, ['(Test server) Run the castle clock at a time', { input: hm }, { input: day }]);
  const zoneMates = today.filter((c) => startOf(c.k) % 1440 === st);
  // Round 153: a zone that started earlier (Atlantic, Newfoundland) can still be at war at that time: its 2 hours aren't over.
  const atWar = today.filter((c) => ((st - startOf(c.k) % 1440) + 1440) % 1440 < 120);
  const ran = clk.said.find((x) => x.startsWith('Castle clock run at')) || '';
  if (!ran.endsWith(`: ${atWar.length} new castles at war.`)) { ok = false; note('WoE days', `the clock said "${ran}", expected ${atWar.length}`); }
  const sameZoneOtherDay = other.find((c) => startOf(c.k) % 1440 === st);
  for (const c of [today[0], sameZoneOtherDay, today.find((x) => startOf(x.k) % 1440 !== st)].filter(Boolean)) {
    const f = await flagMenu(a, c);
    const open = f.said.includes('The war is on right now!');
    if (open !== atWar.includes(c)) { ok = false; note('WoE days', `${c.name}: war ${open ? 'open' : 'closed'} at ${hm} on day ${day}, expected the opposite`); }
  }
  const zoneName = ['Eastern', 'Central', 'Mountain', 'Pacific', 'Alaska', 'Hawaii', 'Atlantic', 'Newfoundland'][today[0].k % 8];
  const f0 = await flagMenu(a, today[0]);
  const told = f0.said.includes(`5:30 to 7:30 PM ${zoneName} time`);
  note('WoE days', `on day ${day} (0 = Sunday) ${today.length} new castles fight; at ${hm} Eastern (5:30 PM ${zoneName} time) the clock opened ${atWar.length} (${zoneMates.length} of that zone, the rest of zones whose 2 hours weren't over) and left the rest shut ("${ran}"); flag tells its zone: ${told ? 'yes' : 'NO'}`);
  if (!told) ok = false;
  await a.cmd('@agitstart', 2500); // the official castles' daily war (Eastern time)
  // A new castle: guild A takes it, guild B takes it from A.
  const c = today[0];
  const t1 = await breakEmperium(a, c.map, c.ex, c.ey - 1, c.name);
  note('WoE new castle', `${a.guild} broke ${c.name}'s Emperium (${c.map}) in ${t1.secs} s (${t1.hits} hits) and took the castle`);
  const t2 = await breakEmperium(b, c.map, c.ex, c.ey - 1, c.name);
  note('WoE new castle', `${b.guild} broke the new Emperium in ${t2.secs} s and took ${c.name} from ${a.guild}`);
  // An official castle (Salem's daily war): guild A takes Prontera's first castle.
  const t3 = await breakEmperium(a, 'prtg_cas01', 197, 196, 'Kriemhild');
  note('WoE official castle', `${a.guild} broke prtg_cas01 (Kriemhild)'s Emperium in ${t3.secs} s and took the castle`);
  // A castle that isn't at war today, opened from its flag (test server only), then the end of the war.
  if (other[0]) {
    await gmWarp(a.mc, a.charName, other[0].field, other[0].fx, other[0].fy - 2);
    const r = await talk(a.mc, other[0].npc, ['(Test server) Open this castle\'s war now']);
    assert.ok(r.said.some((x) => x.includes('The war is open here now.')));
    const t4 = await breakEmperium(a, other[0].map, other[0].ex, other[0].ey - 1, other[0].name);
    note('WoE new castle', `the test server opened ${other[0].name} off its days; ${a.guild} took it in ${t4.secs} s`);
  }
  await a.cmd('@agitend', 3000);
  // The war's end: the castle clock at 3 AM closes every new castle (the test-opened one stays until closed by hand).
  await gmWarp(a.mc, a.charName, list[0].field, list[0].fx, list[0].fy - 2);
  clk = await talk(a.mc, list[0].npc, ['(Test server) Run the castle clock at a time', { input: 300 }, { input: day }]);
  // After the war: the owners (B) can enter; A can't (no "Enter the castle").
  const fb = await flagMenu(b, c), fa = await flagMenu(a, c);
  const bIn = fb.menu.some((o) => o.startsWith('Enter the castle')), aIn = fa.menu.some((o) => o.startsWith('Enter the castle'));
  note('WoE after the war', `${c.name} belongs to ${b.guild}: owners ${bIn ? 'can' : 'can NOT'} enter, others ${aIn ? 'CAN' : "can't"} (flag: "${fb.said.slice(0, 120)}")`);
  if (!bIn || aIn || !fb.said.includes(b.guild)) ok = false;
  // The castle steward inside, for the owners.
  const enter = await talk(b.mc, c.npc, ['Enter the castle']);
  assert.equal(enter.map, c.map, 'owners enter their castle');
  if (other[0]) { await gmWarp(a.mc, a.charName, other[0].field, other[0].fx, other[0].fy - 2); await talk(a.mc, other[0].npc, ['(Test server) Close this castle\'s war']).catch(() => undefined); }
  // Leave no test guild behind: breaking a guild frees the castles it holds.
  await a.cmd('@breakguild', 1500); await b.cmd('@breakguild', 1500);
  a.mc.ws.close(); b.mc.ws.close();
  return ok;
}

// ---------------------------------------------------------------- 7. seasons and weather
async function weatherPart() {
  let ok = true;
  const w = await tester('Wth', 12); // an Assassin
  await w.cmd('@blvl 99'); await w.cmd('@allstats');
  assert.equal(await gmWarp(w.mc, w.charName, 'umi_town', 128, 138), 'umi_town');
  let r = await talk(w.mc, 'Weather Watcher', ['Goodbye']);
  const plan = r.said.join(' ').match(/It's (\w+) on Salem\. The season's gift is ([^.]+)\. Today brings (\d+) weather events/);
  const lines = r.said.filter((x) => /^- .+ on [a-z0-9_]+, \d+:00 to \d+:00$/.test(x));
  note('Weather', `the Weather Watcher says it's ${plan?.[1]} (gift: ${plan?.[2]}) with ${plan?.[3]} events today: ${lines.map((x) => x.slice(2)).join('; ')}`);
  if (!plan || +plan[3] < 3 || +plan[3] > 7 || lines.length !== +plan[3]) ok = false;
  // Fog on prt_fild08: an Assassin's critical goes up by 10 there.
  assert.equal(await gmWarp(w.mc, w.charName, 'prt_fild08', 170, 370), 'prt_fild08');
  await sleep(800);
  const critBefore = lastPar(w.mc.buf, 52);
  assert.equal(await gmWarp(w.mc, w.charName, 'umi_town', 128, 138), 'umi_town');
  r = await talk(w.mc, 'Weather Watcher', ['(GM) Bring weather to a field now', 'Fog', { text: 'prt_fild08' }]);
  assert.ok(r.said.some((x) => x.includes('Fog is falling on prt_fild08 now')), JSON.stringify(r.said));
  let from = w.mc.buf.length;
  assert.equal(await gmWarp(w.mc, w.charName, 'prt_fild08', 170, 370), 'prt_fild08');
  await waitFor(w.mc, (b) => b.indexOf('[Salem Weather] Fog here', from) >= 0 || undefined, 8000, 'the fog message').catch(() => undefined);
  await sleep(1200);
  const told = w.mc.buf.indexOf('[Salem Weather] Fog here', from) >= 0;
  const critAfter = lastPar(w.mc.buf, 52, from);
  note('Weather', `Fog on prt_fild08: the Assassin ${told ? 'was told' : 'was NOT told'}; critical ${critBefore} -> ${critAfter}`);
  if (!told || critAfter !== critBefore + 10) ok = false;
  // Weather beasts: six Wraiths and the Fog Spirit (a Wraith Dead) roam the field while the fog lasts.
  from = w.mc.buf.length;
  chat(w.mc, w.charName, '@mobsearch 1192');
  await sleep(1500);
  const wraiths = (w.mc.buf.subarray(from).toString('latin1').match(/Wraith(?! Dead)/g) || []).length;
  from = w.mc.buf.length;
  chat(w.mc, w.charName, '@mobsearch 1291');
  await sleep(1500);
  const spirit = w.mc.buf.subarray(from).toString('latin1').includes('Fog Spirit') || w.mc.buf.subarray(from).toString('latin1').includes('Wraith Dead');
  note('Weather', `Fog beasts on prt_fild08: @mobsearch found ${wraiths} Wraith mentions and ${spirit ? 'the Fog Spirit' : 'NO Fog Spirit'}`);
  if (wraiths < 6 || !spirit) ok = false;
  // Still there after a renewal (30 seconds), then cleared.
  await sleep(31000);
  const critLater = lastPar(w.mc.buf, 52);
  note('Weather', `after 31 more seconds on the field the Assassin's critical is ${critLater} (renewed)`);
  if (critLater !== critBefore + 10) ok = false;
  assert.equal(await gmWarp(w.mc, w.charName, 'umi_town', 128, 138), 'umi_town');
  r = await talk(w.mc, 'Weather Watcher', ['(GM) Clear the weather on a field', { text: 'prt_fild08' }]);
  assert.ok(r.said.some((x) => x.includes('is cleared')));
  // The schedule itself: today's next planned weather, moved to this hour, is started by the minute timer.
  r = await talk(w.mc, 'Weather Watcher', ["(GM) Move today's next weather to this hour"]);
  const moved = (r.said.find((x) => x.includes(' is moved to this hour')) || '').match(/^(.+) on ([a-z0-9_]+) is moved to this hour/);
  await sleep(1500);
  r = await talk(w.mc, 'Weather Watcher', ['Goodbye']);
  const falling = moved && r.said.some((x) => x.startsWith(`- ${moved[1]} on ${moved[2]}:`));
  note('Weather', moved ? `the schedule started today's planned ${moved[1]} on ${moved[2]} ${falling ? 'at once' : 'NOT'}` : `no planned weather left today (${JSON.stringify(r.said.slice(-2))})`);
  if (moved && !falling) ok = false;
  if (moved) await talk(w.mc, 'Weather Watcher', ['(GM) Clear the weather on a field', { text: moved[2] }]);
  w.mc.ws.close();
  // Clear Skies: a Knight gets 5% more HP on the field; a Blizzard tells a Wizard its ice magic is stronger.
  const k = await tester('Wkn', 7);
  await k.cmd('@blvl 99'); await k.cmd('@allstats');
  assert.equal(await gmWarp(k.mc, k.charName, 'prt_fild05', 200, 200).catch(() => 'x'), 'prt_fild05');
  await sleep(800);
  const hpBefore = lastPar(k.mc.buf, 6);
  assert.equal(await gmWarp(k.mc, k.charName, 'umi_town', 128, 138), 'umi_town');
  r = await talk(k.mc, 'Weather Watcher', ['(GM) Bring weather to a field now', 'Clear Skies', { text: 'prt_fild05' }]);
  from = k.mc.buf.length;
  assert.equal(await gmWarp(k.mc, k.charName, 'prt_fild05', 200, 200), 'prt_fild05');
  await sleep(2000);
  const hpAfter = lastPar(k.mc.buf, 6, from);
  note('Weather', `Clear Skies on prt_fild05: the Knight's max HP ${hpBefore} -> ${hpAfter} (5% more is ${Math.floor(hpBefore * 1.05)})`);
  if (!(hpAfter > hpBefore)) ok = false;
  assert.equal(await gmWarp(k.mc, k.charName, 'umi_town', 128, 138), 'umi_town');
  await talk(k.mc, 'Weather Watcher', ['(GM) Clear the weather on a field', { text: 'prt_fild05' }]);
  await talk(k.mc, 'Weather Watcher', ['(GM) Bring weather to a field now', 'Blizzard', { text: 'pay_fild01' }]);
  k.mc.ws.close();
  const z = await tester('Wwz', 9);
  from = z.mc.buf.length;
  assert.equal(await gmWarp(z.mc, z.charName, 'pay_fild01', 200, 200).catch(() => 'x'), 'pay_fild01');
  const iced = await waitFor(z.mc, (b) => b.indexOf('[Salem Weather] Blizzard here: water and ice skills', from) >= 0 || undefined, 8000, 'the blizzard message').catch(() => false);
  note('Weather', `Blizzard on pay_fild01: the Wizard ${iced ? 'was told its water and ice skills hit 25% harder' : 'was NOT told'}`);
  if (!iced) ok = false;
  assert.equal(await gmWarp(z.mc, z.charName, 'umi_town', 128, 138), 'umi_town');
  // Roaming storms (round 150): the Blizzard's four Storm Gusts drift one way across the field; standing in their path hurts.
  const front = async () => ((await talk(z.mc, 'Weather Watcher', ['Goodbye'])).said.find((x) => x.includes('Storm front: ')) || '').trim();
  const f1 = await front();
  await sleep(8500);
  const f2 = await front();
  const at = (line) => (line.match(/the first at (\d+),(\d+)/) || []).slice(1).map(Number);
  const [x1, y1] = at(f1), [x2, y2] = at(f2);
  const drifted = x1 !== undefined && x2 !== undefined && (x1 !== x2 || y1 !== y2);
  let hurt = false, entries = 0;
  // Stand where the front's first storm lands next (5 cells on, every 4 seconds), up to four times: the casters step around
  // rocks and trees, so one guess can miss.
  const WAY = { east: [1, 0], 'north-east': [1, 1], north: [0, 1], 'north-west': [-1, 1], west: [-1, 0], 'south-west': [-1, -1], south: [0, -1], 'south-east': [1, -1] };
  for (let tries = 0; tries < 4 && !hurt; tries++) {
    const line = tries ? await front() : f2;
    const [fx, fy] = at(line);
    const [wx, wy] = WAY[(line.match(/heading ([a-z-]+),/) || [])[1]] || [0, 0];
    if (fx === undefined) break;
    const hp0 = lastPar(z.mc.buf, 5);
    from = z.mc.buf.length;
    await gmWarp(z.mc, z.charName, 'pay_fild01', fx + wx * 5, fy + wy * 5).catch(() => '');
    await sleep(5000);
    for (let i = from; i + 2 <= z.mc.buf.length; i++) if (z.mc.buf.readUInt16LE(i) === 0x09ca) entries++; // ZC_SKILL_ENTRY: a storm's cells
    const hp1 = lastPar(z.mc.buf, 5, from);
    hurt = hp1 !== undefined && (hp0 === undefined || hp1 < hp0);
    assert.equal(await gmWarp(z.mc, z.charName, 'umi_town', 128, 138), 'umi_town');
    await z.cmd('@heal', 600);
  }
  note('Weather', `Blizzard storm front: "${f1}" then "${f2}" (${drifted ? "moved" : "did NOT move"}); in its path: ${entries} storm cells seen, the Wizard ${hurt ? 'was hurt' : 'was NOT hurt'}`);
  if (!f1.includes("4 Storm Gusts") || !drifted || !entries || !hurt) ok = false;
  await talk(z.mc, 'Weather Watcher', ['(GM) Clear the weather on a field', { text: 'pay_fild01' }]);
  const gone = (await talk(z.mc, 'Weather Watcher', ['Goodbye'])).said.some((x) => x.includes('Storm front: '));
  if (gone) ok = false;
  // Thunderstorm and Meteor Shower bring theirs too.
  const kinds = [];
  for (const [kind, field, words] of [['Thunderstorm', 'gef_fild02', 'Lords of Vermillion'], ['Meteor Shower', 'moc_fild07', 'Meteor Storms']]) {
    await talk(z.mc, 'Weather Watcher', ['(GM) Bring weather to a field now', kind, { text: field }]);
    const line = await front();
    kinds.push(`${kind}: "${line}"`);
    if (!line.includes(`4 ${words}`)) ok = false;
    await talk(z.mc, 'Weather Watcher', ['(GM) Clear the weather on a field', { text: field }]);
  }
  note('Weather', `${kinds.join('; ')}; after clearing, no storm front is left: ${gone ? 'NO' : 'yes'}`);
  z.mc.ws.close();
  return ok;
}

// ---------------------------------------------------------------- 8. class upgrades
async function classesPart() {
  let ok = true;
  // One character up the Knight line: the upgrade's STR bonus grows with the tier (2, 3, 4, 5), as the Class Mentor says.
  const t = await tester('Cls', 7);
  await t.cmd('@blvl 99');
  const seen = [];
  for (const [job, label, tier] of [[7, 'Knight', 2], [4008, 'Lord Knight', 3], [4060, 'Rune Knight', 4], [4252, 'Dragon Knight', 5]]) {
    if (job !== 7) await t.cmd(`@jobchange ${job}`, 1500);
    // The Class Mentor puts the upgrade for the new class on at once (otherwise it follows within a minute).
    assert.equal(await gmWarp(t.mc, t.charName, 'umi_town', 130, 134), 'umi_town');
    const r = await talk(t.mc, 'Class Mentor', ['Goodbye']);
    await sleep(500);
    const from = t.mc.buf.length;
    await t.cmd('@str 1', 1000); // a STR update, to read the bonus (ZC_COUPLESTATUS: base, then bonus)
    let plus;
    for (let i = from; i + 14 <= t.mc.buf.length; i++) if (t.mc.buf.readUInt16LE(i) === 0x0141 && t.mc.buf.readUInt32LE(i + 2) === 13) plus = t.mc.buf.readInt32LE(i + 10);
    const says = r.said.find((x) => x.startsWith('Yours, as a')) || '';
    seen.push(`${label} tier ${says.match(/tier (\d)/)?.[1]}, STR +${plus}`);
    // The STR bonus shown also holds the class's own job-level bonus, so it is at least the tier and never drops up the line.
    if (!says.includes(`tier ${tier}`) || !(plus >= tier) || plus < (t.lastPlus || 0)) ok = false;
    t.lastPlus = plus;
  }
  note('Class upgrades', `the Class Mentor and the STR bonus up the Knight line: ${seen.join('; ')}`);
  t.mc.ws.close();
  // Every line answers the Class Mentor, from first class to fourth (a sample of classes).
  const sample = [[2, 'Magician'], [16, 'Sage'], [4070, 'Sura'], [4256, 'Cardinal'], [4047, 'Star Gladiator'], [24, 'Gunslinger'], [4218, 'Summoner'], [23, 'Super Novice']];
  const told = [];
  for (const [job, label] of sample) {
    const c = await tester(`C${label.slice(0, 3)}`, job);
    await gmWarp(c.mc, c.charName, 'umi_town', 130, 134);
    const r = await talk(c.mc, 'Class Mentor', ['Goodbye']);
    const line = r.said.find((x) => x.startsWith('Yours, as a')) || '?';
    told.push(`${label}: ${line.replace(/^Yours, as an? /, '').replace(/:$/, '')}`);
    if (!/tier [1-5]/.test(line)) ok = false;
    c.mc.ws.close();
  }
  note('Class upgrades', told.join('; '));
  return ok;
}

// ---------------------------------------------------------------- start: where new characters arrive (Salem, Dec 25)
// "Salem should start in same place as loki and odin": a new Salem character arrives where a new Loki character does (rAthena's
// renewal start, the Izlude Academy), and the Union Gate in Prontera and in Izlude takes anyone to Union Town.
async function startPart() {
  let ok = true;
  const t = await tester('Sta', 0, { gm: true });
  const salemStart = t.firstMap;
  t.mc.ws.close();
  // The same on Loki, for comparison (a plain new character there).
  const lokiStart = await (async () => {
    const id = 100000 + Math.floor(Math.random() * 800000);
    const cookie = `token=tok-${id}-uDpLs${id.toString(36)}`;
    const made = await api('/umiro/api/account', { method: 'POST', body: { password: PASSWORD, sex: 'M' }, origin: ORIGIN, cookie });
    const r = await playWorld({ name: 'Loki', login: 2620, char: 2621, map: 2622 }, made.json.username, `DpLs${Date.now().toString(36).slice(-5)}`, { keepOpen: false, slot: null, cookie });
    return String(r.mapName || '').replace(/\.gat$/, '');
  })();
  // ~~/^iz_int(0[1-4])?$/ (the Izlude Academy)~~ Salem (2026-12-31): the classic Novice Training Grounds.
  const sameStart = /^new_[1-5]-1$/.test(salemStart) && /^new_[1-5]-1$/.test(lokiStart);
  note('Start', `a new Salem character arrived on ${salemStart}, a new Loki character on ${lokiStart} (${sameStart ? 'the same place: the Novice Training Grounds' : 'NOT the same place'})`);
  if (!sameStart) ok = false;
  const g = await tester('Stg', 0, { gm: true });
  const gates = [];
  for (const [map, x, y] of [['prontera', 151, 190], ['izlude', 131, 147]]) {
    assert.equal(await gmWarp(g.mc, g.charName, map, x, y), map);
    await sleep(800);
    const r = await talk(g.mc, 'Union Gate', ['Go to Union Town']);
    gates.push(`${map}: ${r.map === 'umi_town' ? 'took the tester to Union Town' : `did NOT (went to ${r.map || 'nowhere'})`}`);
    if (r.map !== 'umi_town') ok = false;
  }
  note('Union Gate', gates.join('; '));
  g.mc.ws.close();
  return ok;
}

// ---------------------------------------------------------------- 9. skin tones
async function skinsPart() {
  let ok = true;
  // MiniPatchOneMore (Salem, 2026-12-28): the Mirror offers the 14 races (Ghost is bought); every other tester is female, each with
  // its own hairstyle (Salem: "thoroughly test all the characters females different hairstyles").
  const races = [[3, 'LeaveMeAlone'], [4, 'LightningFolk'], [6, 'ChocolateBears'], [7, 'OnyxShadows'], [8, 'Dragons'], [9, 'Minotaurs'],
    [10, 'Dryads'], [11, 'MerFolk'], [12, 'The-Ppl-Of-The-NineTailed-FireHorses-huRRAHHH!!'], [13, 'AlienFolk'], [14, 'GlacialFolk'],
    [15, 'Earthlings'], [16, 'The Kind HolyUndeadFolk'], [17, 'The-FreshWater-RiverAquaPpl']];
  const tones = races.map((r) => r[1]);
  // Each tone with a first class, a job change at the Job Master, a skill on a monster and a quest giver.
  // (Merchants are covered by the quest giver part; Mammonite on a summoned plant often doesn't go off, a test quirk.)
  const classes = [['Swordsman', 5, 'Bash', 10], ['Magician', 19, 'Fire Bolt', 5], ['Thief', 52, 'Envenom', 5], ['Magician', 14, 'Cold Bolt', 5]];
  const givers = questGivers().filter((g) => g.map.startsWith('prt_fild') || g.map.startsWith('pay_fild'));
  const done = [];
  for (let k = 0; k < tones.length; k++) {
    const [job, skill, skillName, skillLv] = classes[k % classes.length];
    const sex = k % 2 ? 'M' : 'F';
    const t = await tester(`Sk${k}`, 0, { sex });
    const told = t.mc.buf.includes('Choose your race at the Union Mirror');
    // A hairstyle of its own (ZC_SPRITE_CHANGE2 0x01d7, look 1 = hair).
    let hf = t.mc.buf.length;
    await t.cmd(`@hairstyle ${k + 2}`, 900);
    let hair;
    for (let i = hf; i + 9 <= t.mc.buf.length; i++) if (t.mc.buf.readUInt16LE(i) === 0x01d7 && t.mc.buf.readUInt32LE(i + 2) === t.aid && t.mc.buf[i + 6] === 1) hair = t.mc.buf.readUInt16LE(i + 7);
    assert.equal(await gmWarp(t.mc, t.charName, 'umi_town', 138, 140), 'umi_town');
    await t.cmd('@item 1500001 100', 700); // MiiiiniPatch (Salem, 2026-12-30): a race change at the Mirror costs 100 Union Tokens
    let from = t.mc.buf.length;
    let r = await talk(t.mc, 'Union Mirror', [tones[k], (o) => o.findIndex((x) => x.startsWith('Change to'))], { timeout: 40000 });
    let look;
    await sleep(400);
    for (let i = from; i + 9 <= t.mc.buf.length; i++) if (t.mc.buf.readUInt16LE(i) === 0x01d7 && t.mc.buf.readUInt32LE(i + 2) === t.aid && t.mc.buf[i + 6] === 7) look = t.mc.buf.readUInt16LE(i + 7);
    const picked = r.said.some((x) => x.startsWith(`There you are: ${tones[k]}.`)) && look === 100 + races[k][0];
    // Job change.
    await jobMaster(t, job, 0, 9);
    await t.cmd('@allskill', 1000); await t.cmd('@blvl 30'); await t.cmd('@allstats'); await t.cmd('@zeny 100000'); // SP and zeny for the skill
    // The tone stays after the job change (the Mirror still names it).
    assert.equal(await gmWarp(t.mc, t.charName, 'umi_town', 138, 140), 'umi_town');
    r = await talk(t.mc, 'Union Mirror', ['Not now']);
    const kept = r.said.some((x) => x.startsWith(`Your race is ${tones[k]}.`));
    // A skill on a monster.
    let hit = 0, fired = false, plants = new Set();
    for (let round = 0; round < 5 && !fired; round++) { // more sets of plants, elsewhere, if the first stood out of reach (5: Dec 26)
      if (process.env.UMIRO_DEBUG) log(`skins: ${tones[k]} warping for the skill, round ${round}`);
      if (round) await t.cmd('@killmonster', 800);
      assert.equal(await gmWarp(t.mc, t.charName, 'prt_fild08', [170, 190, 150, 180, 160][round], [370, 350, 340, 330, 360][round]), 'prt_fild08');
      from = t.mc.buf.length;
      await t.cmd('@monster 1078 8', 1500);
      if (process.env.UMIRO_DEBUG) log(`skins: ${tones[k]} plants summoned`);
      plants = new Set();
      for (let at = from; at + 4 <= t.mc.buf.length && plants.size < 8; at++) { // only the 8 just summoned (spawn packets)
        const b = t.mc.buf, op = b.readUInt16LE(at);
        if (op !== 0x09fe) continue;
        const len = b.readUInt16LE(at + 2);
        if (len > 40 && len < 200 && at + len <= b.length && b.toString('latin1', at + len - 24, at + len).startsWith('Red Plant')) plants.add(b.readUInt32LE(at + 5));
      }
      // The skill fires on a plant (a miss still counts: the skill worked, the swing just missed).
      for (const p of plants) {
        const f = t.mc.buf.length;
        if (process.env.UMIRO_DEBUG) log(`skins: ${tones[k]} ${skillName} on plant ${p}`);
        // A real client walks up to a target out of a skill's reach first; the server ignores the skill otherwise (round 151:
        // Bash, a one-cell skill, found no plant close enough). One plain swing makes the server walk the tester over.
        attack(t, p, false);
        await sleep(round < 2 ? 1200 : 2500); // later rounds give a far plant time to be reached (a pink run missed all 24, Dec 26)
        useSkill(t, skill, skillLv, p);
        hit = await Promise.race([waitFor(t.mc, (b) => skillHit(b, t.aid, skill, f) || undefined, 3000, skillName).catch(() => 0), sleep(3500).then(() => 0)]);
        for (let i = f; i + 8 <= t.mc.buf.length; i++) if (t.mc.buf.readUInt16LE(i) === 0x01de && t.mc.buf.readUInt16LE(i + 2) === skill && t.mc.buf.readUInt32LE(i + 4) === t.aid) fired = true;
        if (hit) break;
      }
      if (process.env.UMIRO_DEBUG) log(`skins: ${tones[k]} ${plants.size} plants tried, fired ${fired}`);
    }
    if (!fired) { // why: the server's "skill failed" answer (ZC_ACK_TOUSESKILL 0x0110), and our HP
      const fails = [];
      for (let i = from; i + 10 <= t.mc.buf.length; i++) if (t.mc.buf.readUInt16LE(i) === 0x0110 && t.mc.buf.readUInt16LE(i + 2) === skill) fails.push(t.mc.buf.subarray(i, i + 10).toString('hex'));
      // What else the server said to the tester after the last try: its packet kinds and any plain text (a "busy" notice, an
      // NPC window still open).
      const ops = new Map();
      for (let i = Math.max(from, t.mc.buf.length - 4000); i + 2 <= t.mc.buf.length; i++) { const op = t.mc.buf.readUInt16LE(i); if ([0x0291, 0x07e6, 0x0a3e, 0x00b4, 0x00b5, 0x00b7, 0x0110, 0x0b1a, 0x01de, 0x0087, 0x0086, 0x0080, 0x0088, 0x01d7, 0x00b0].includes(op)) ops.set(op.toString(16), (ops.get(op.toString(16)) || 0) + 1); }
      note('Races debug', `${tones[k]} ${skillName}: ${plants.size} plants, failures ${fails.slice(0, 3).join(' ')}, HP ${lastPar(t.mc.buf, 5)}, job ${lastPar(t.mc.buf, 19)}, Bash level ${skillLevelOf(t.mc.buf, skill)}, packets ${JSON.stringify(Object.fromEntries(ops))}, text "${t.mc.buf.toString('latin1', Math.max(from, t.mc.buf.length - 1500)).replace(/[^ -~]+/g, ' ').replace(/ {2,}/g, ' ').slice(-200)}"`);
    }
    // A quest giver.
    const g = givers[(k * 37) % givers.length];
    t.mc.buf = Buffer.alloc(0);
    await gmWarp(t.mc, t.charName, g.map, g.x, g.y);
    from = t.mc.buf.length;
    chat(t.mc, t.charName, `@item ${g.item} ${g.amt}`);
    await waitItem(t, g.item, from);
    r = await talk(t.mc, g.name, ['Here you go'], { timeout: 10000 });
    const quest = r.said.some((x) => x.startsWith('Thank you!'));
    done.push(`${tones[k]} ${sex === 'F' ? 'female' : 'male'} ${job}, hairstyle ${hair}: ${[told ? 'told' : 'NOT told', picked ? 'picked' : 'NOT picked', kept ? 'kept after job change' : 'LOST', hit ? `${skillName} hit` : fired ? `${skillName} fired (missed)` : `${skillName} did NOT fire`, quest ? 'quest done' : 'quest FAILED'].join(', ')}`);
    if (!told || !picked || !kept || !fired || !quest || hair !== k + 2) ok = false;
    t.mc.ws.close();
  }
  note('Races at the Mirror', done.join('; '));
  return ok;
}

// ---------------------------------------------------------------- 10. wanderers, city prowlers and PvP days
async function wanderersPart() {
  let ok = true;
  const list = readFileSync(new URL('salem_wanderers_list.txt', NPC), 'utf8');
  const maps = [...list.matchAll(/setarray \$@umi_wd_map\$\[\d+\], ([^;]+);/g)].flatMap((m) => m[1].split(', ').map((v) => v.replace(/"/g, '')));
  const natives = [...list.matchAll(/setarray \$@umi_wd_native\$\[\d+\], ([^;]+);/g)].flatMap((m) => m[1].split(', ').map((v) => v.replace(/"/g, '')));
  const t = await tester('Wdr', 4008);
  await t.cmd('@blvl 254'); await t.cmd('@allstats');
  // A fresh roll first: other tests clear monsters with @killmonster (the Salem NPC test does, in Union Town too).
  assert.equal(await gmWarp(t.mc, t.charName, 'umi_town', 126, 138), 'umi_town');
  const fresh = await talk(t.mc, 'Field Watch', ['(GM) New wanderers and prowlers now']);
  assert.ok(fresh.said.some((x) => x.includes('New wanderers and prowlers are out.')), JSON.stringify(fresh.said));
  await sleep(2000);
  const seen = [];
  for (const m of ['prt_fild08', 'pay_dun00', 'gef_fild07', 'umi_w050']) {
    assert.equal(await gmWarp(t.mc, t.charName, 'umi_town', 126, 138), 'umi_town');
    const r = await talk(t.mc, 'Field Watch', ["Today's wanderers on a field or dungeon", { text: m }]);
    const line = r.said.find((x) => x.startsWith(`Today on ${m}: `)) || '';
    const names = line.replace(`Today on ${m}: `, '').replace(/\. \(#[\d,]+\)$/, '').split(', ').map((x) => x.replace(/ \(Lv \d+\)$/, ''));
    const ids = (line.match(/\(#([\d,]+)\)$/) || [, ''])[1].split(',').filter(Boolean);
    await gmWarp(t.mc, t.charName, m, 100, 100).catch(() => gmWarp(t.mc, t.charName, m, 150, 150));
    let found = 0;
    for (let j = 0; j < ids.length; j++) { // by number: two monster kinds can share a name
      const from = t.mc.buf.length;
      chat(t.mc, t.charName, `@mobsearch ${ids[j]}`);
      await sleep(1200);
      const plain = names[j].replace(/[^ -~].*$/, '').trim(); // up to any letter outside plain ASCII (a name like "... Robot \u03a9")
      if (t.mc.buf.subarray(from).toString('latin1').split(plain).length > 2) found++; // the header and at least one monster
    }
    // None of them lives on that map.
    const native = natives[maps.indexOf(m)] || '';
    if (ids.some((id) => native.includes(`|${id}|`))) ok = false;
    seen.push(`${m}: ${names.join(', ')} (${found} of ${names.length} found on the map)`);
    if (names.length !== 3 || found !== 3) ok = false;
    const i = maps.indexOf(m);
    if (i < 0) ok = false;
  }
  note('Wanderers', seen.join('; '));
  assert.equal(await gmWarp(t.mc, t.charName, 'umi_town', 126, 138), 'umi_town');
  let r = await talk(t.mc, 'Field Watch', ["Today's city prowlers"]);
  const prowlers = r.said.filter((x) => /^- [a-z0-9_]+: .+ \(Lv \d+\)( #\d+)?$/.test(x));
  const town = prowlers.find((x) => x.startsWith('- umi_town: ')) || '';
  const pname = town.replace('- umi_town: ', '').replace(/ #\d+$/, '').replace(/ \(Lv \d+\)$/, '');
  const pid = (town.match(/#(\d+)$/) || [, ''])[1];
  let from = t.mc.buf.length;
  chat(t.mc, t.charName, `@mobsearch ${pid}`);
  await sleep(1200);
  const pfound = t.mc.buf.subarray(from).toString('latin1').split(pname).length > 2;
  note('City prowlers', `${prowlers.length} cities have one today; Union Town's is a ${pname} (${pfound ? 'found' : 'NOT found'} in town)`);
  if (prowlers.length !== 36 || !pfound) ok = false;
  // Town Defender (round 141): go to the prowler, defeat it, get 2 Union Tokens and the town hears it.
  let defended = '';
  for (let tries = 0; tries < 3 && !defended; tries++) {
    from = t.mc.buf.length;
    chat(t.mc, t.charName, `@mobsearch ${pid}`);
    await sleep(1200);
    const at = t.mc.buf.toString('latin1', from).match(/\d+\[ *(\d+): *(\d+)\] /);
    if (!at) break;
    await gmWarp(t.mc, t.charName, 'umi_town', +at[1], +at[2]).catch(() => '');
    await sleep(800);
    const gid = findMob(t.mc.buf, pname, from);
    if (!gid) continue;
    const df = t.mc.buf.length;
    attack(t, gid, true);
    try { await waitFor(t.mc, (buf) => buf.indexOf('[Salem] Town Defender', df) >= 0 || undefined, 8000, 'the Town Defender message'); defended = t.mc.buf.toString('latin1', df).match(/\[Salem\] Town Defender[^\0]*/)[0]; } catch { /* moved away: look again */ }
    stopAttack(t);
  }
  note('Town Defender', defended ? `defeated Union Town's ${pname}: "${defended}"` : `could NOT defeat Union Town's ${pname}`);
  if (!defended.includes('Town Defender!')) ok = false; // ~~2 Union Tokens~~ (2026-12-31: no free tokens)
  // Wanderer bounty (round 145): the Field Watch names today's wanted wanderer; defeating it pays 5 Union Tokens.
  // Round 152: some wanted kinds can't be hurt by a sword (Powerful Spell on Dec 26: every swing missed). After two tries on one
  // kind, the Game Master tester asks the Field Watch for new wanderers (its GM option), which also picks a new wanted kind.
  // MiniChangeAgain: ten new picks in a row are all beatable kinds (level 99 or lower, at most 100,000 health).
  const rolls = [];
  for (let i = 0; i < 10; i++) {
    assert.equal(await gmWarp(t.mc, t.charName, 'umi_town', 126, 138), 'umi_town');
    await talk(t.mc, 'Field Watch', ['(GM) New wanderers and prowlers now']); await sleep(1500);
    const w = ((await talk(t.mc, 'Field Watch', ['Goodbye'])).said.find((x) => x.startsWith('Wanted today: the wandering ')) || '').match(/the wandering (.+) \(Lv (\d+), ([\d,]+) health\) on ([a-z0-9_]+)\./);
    if (!w || +w[2] > 99 || +w[3].replace(/,/g, '') > 100000) ok = false;
    rolls.push(w ? `${w[1]} Lv ${w[2]} ${w[3]} on ${w[4]}` : 'NONE');
  }
  note('Wanted kinds', rolls.join('; '));
  let bounty = '';
  const picks = [];
  await t.cmd('@blvl 254', 900); await t.cmd('@allstats 99', 900);
  const wf = t.mc.buf.length;
  chat(t.mc, t.charName, '@item 1502005 1');
  const widx = await waitItem(t, 1502005, wf).catch(() => 0);
  if (widx) { equip(t, widx, 0x22); await sleep(600); }
  for (let pick = 0; pick < 3 && !bounty; pick++) {
    assert.equal(await gmWarp(t.mc, t.charName, 'umi_town', 126, 138), 'umi_town');
    if (pick > 0) { await talk(t.mc, 'Field Watch', ['(GM) New wanderers and prowlers now']); await sleep(1500); }
    r = await talk(t.mc, 'Field Watch', ['Goodbye']);
    const wanted = (r.said.find((x) => x.startsWith('Wanted today: the wandering ')) || '').match(/^Wanted today: the wandering (.+) \(Lv (\d+), ([\d,]+) health\) on ([a-z0-9_]+)\..* #(\d+)$/);
    if (!wanted) { picks.push('the Field Watch named NO wanted wanderer'); continue; }
    const [, bname, blv, bhp, bmap, bid] = wanted;
    // MiniChangeAgain: the wanted kind is one a strong player can beat (level 99 or lower, at most 100,000 health on Salem's Server)
    if (+blv > 99 || +bhp.replace(/,/g, '') > 100000) { ok = false; picks.push(`${bname} is too strong for a bounty (Lv ${blv}, ${bhp} health)`); }
    const bi = maps.indexOf(bmap);
    const why = [];
    // Today's wanted kind can be any field monster up to level 1,000: the tester has top level and stats so its swings land,
    // and the Union Wilds' Eternal Knight blade, because a wanted kind can have hundreds of thousands of health (Mutant Dolor,
    // 742,501 on Dec 25, outlasted bare fists).
    for (let tries = 0; tries < 2 && !bounty; tries++) {
      assert.equal(await gmWarp(t.mc, t.charName, bmap, 0, 0).catch(() => bmap), bmap);
      await sleep(800);
      from = t.mc.buf.length;
      chat(t.mc, t.charName, `@mobsearch ${bid}`);
      await sleep(1200);
      const at = t.mc.buf.toString('latin1', from).match(/\d+\[ *(\d+): *(\d+)\] /);
      if (!at) { why.push(`try ${tries + 1}: @mobsearch found none ("${t.mc.buf.toString('latin1', from).replace(/[^ -~]+/g, ' ').slice(0, 90)}")`); break; }
      await gmWarp(t.mc, t.charName, bmap, +at[1], +at[2]).catch(() => '');
      await sleep(800);
      const gid = findMob(t.mc.buf, bname, from);
      if (!gid) { why.push(`try ${tries + 1}: at ${at[1]},${at[2]} but no ${bname} in sight`); continue; }
      const bf = t.mc.buf.length;
      for (let i = 0; i < 24 && !bounty; i++) { // up to 2 minutes on one try: the tester keeps after it
        attack(t, gid, true);
        try { await waitFor(t.mc, (buf) => buf.indexOf('[Salem] Wanderer bounty: ', bf) >= 0 || undefined, 5000, 'the bounty message'); bounty = t.mc.buf.toString('latin1', bf).match(/\[Salem\] Wanderer bounty: [^\0]*/)[0]; } catch { /* keep at it */ }
      }
      stopAttack(t);
      if (!bounty) why.push(`try ${tries + 1}: swung at it ${widx ? 'with the Eternal Knight blade' : 'bare-handed'} without the bounty`);
    }
    picks.push(`${pick ? 'new pick' : 'wanted today'}: ${bname} (Lv ${blv}, ${bhp} health) on ${bmap}${bi < 0 ? ' (NOT a watched map)' : ''}; ${bounty ? `"${bounty}"` : `NOT claimed (${why.join('; ') || 'swings missed'})`}`);
  }
  note('Wanderer bounty', picks.join(' / '));
  if (!bounty.includes('It dropped 50 Orange Potions')) ok = false; // ~~5 Union Tokens~~ (2026-12-31: the bounty drops potions)
  // Salem (2026-12-31): "the bounty monster or boss drops the potions ... 25 at a time". The ground shows two stacks of 25 Orange
  // Potions (item 502) where the wanted wanderer fell (ZC_ITEM_FALL_ENTRY 0x0add: item id at +6, amount at +19).
  if (bounty) {
    const stacks = [];
    for (let i = 0; i + 21 <= t.mc.buf.length; i++) if (t.mc.buf.readUInt16LE(i) === 0x0add && t.mc.buf.readUInt32LE(i + 6) === 502) stacks.push(t.mc.buf.readUInt16LE(i + 19));
    note('Bounty drop', `Orange Potion stacks on the ground: ${stacks.length ? stacks.join(', ') : 'NONE'}`);
    if (stacks.length < 2 || stacks.some((n) => n !== 25)) ok = false;
  }
  t.mc.ws.close();

  // PvP: two Game Masters on the same field cell. Thursday is peaceful: no hits; PvP on: hits; in a city: no hits.
  // Two players who aren't Game Masters (a Game Master can't be hit in PvP); a Game Master brings them with @recall.
  const a = await tester('PvA', 0, { gm: false }), b = await tester('PvB', 0, { gm: false }), gmT = await tester('PvG', 4008);
  const hitOn = async (map, x, y) => {
    await gmWarp(gmT.mc, gmT.charName, map, x, y);
    for (const p of [a, b]) { await gmT.cmd(`@recall ${p.charName}`, 1500); }
    await sleep(1000);
    const f = a.mc.buf.length;
    attack(a, b.aid, true);
    await sleep(3000);
    stopAttack(a);
    const hits = hitDamage(a.mc.buf, a.aid, b.aid, f).hits;
    await gmT.cmd('@raisemap', 800); await gmT.cmd(`#heal ${b.charName}`, 800); // on a PvP day the swings can defeat B
    return hits;
  };
  assert.equal(await gmWarp(gmT.mc, gmT.charName, 'umi_town', 126, 138), 'umi_town');
  await talk(gmT.mc, 'Field Watch', ['(GM) Back to the normal PvP schedule']); // an earlier test may have switched today's PvP
  r = await talk(gmT.mc, 'Field Watch', ['Goodbye']);
  const pvpToday = r.said.some((x) => x.startsWith('Today is a PvP day'));
  const day = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' })).getDay();
  const shouldBe = [0, 2, 3, 4].includes(day);
  let off = await hitOn('prt_fild08', 170, 370);
  if (shouldBe && !off) off = await hitOn('prt_fild08', 170, 370); // a first swing now and then doesn't land
  const onToday = shouldBe && off > 0; // on a PvP day the field is PvP before any switch
  assert.equal(await gmWarp(gmT.mc, gmT.charName, 'umi_town', 126, 138), 'umi_town');
  await talk(gmT.mc, 'Field Watch', ['(GM) Turn field PvP on for today']);
  const on = await hitOn('prt_fild08', 170, 370);
  const city = await hitOn('prontera', 156, 180);
  assert.equal(await gmWarp(gmT.mc, gmT.charName, 'umi_town', 126, 138), 'umi_town');
  await talk(gmT.mc, 'Field Watch', ['(GM) Turn field PvP off for today']);
  const offAgain = await hitOn('prt_fild08', 170, 370);
  // Field hunters (round 139): with PvP on, defeating another player on a field scores a hunt and puts the hunter on the board.
  assert.equal(await gmWarp(gmT.mc, gmT.charName, 'umi_town', 126, 138), 'umi_town');
  await talk(gmT.mc, 'Field Watch', ['(GM) Turn field PvP on for today']);
  await gmT.cmd(`#blvl ${a.charName} 98`, 1500);
  await gmWarp(gmT.mc, gmT.charName, 'prt_fild08', 170, 370);
  for (const p of [a, b]) { await gmT.cmd(`@recall ${p.charName}`, 1500); }
  await sleep(1000);
  let hf = a.mc.buf.length;
  let hunted = '';
  for (let i = 0; i < 8 && !hunted; i++) { // attack again every 5 seconds until the hunt is scored
    attack(a, b.aid, true);
    try { await waitFor(a.mc, (buf) => buf.indexOf('[Salem] Field hunt: ', hf) >= 0 || undefined, 5000, 'the field hunt message'); hunted = a.mc.buf.toString('latin1', hf).match(/\[Salem\] Field hunt: [^\0]*/)[0]; } catch { hunted = ''; }
  }
  stopAttack(a);
  assert.equal(await gmWarp(gmT.mc, gmT.charName, 'umi_town', 126, 138), 'umi_town');
  r = await talk(gmT.mc, 'Field Watch', ["This week's field hunters"]);
  // On the board, unless earlier test runs this week already fill all 5 lines with as many hunts.
  const lines = r.said.filter((x) => /^[1-5]\. .+: \d+$/.test(x)).map((x) => +x.split(': ').pop());
  const mine = +((hunted.match(/Field hunt: (\d+) this week/) || [])[1] || 0);
  const onBoard = r.said.some((x) => x.includes(`. ${a.charName}: `)) || (lines.length === 5 && Math.min(...lines) >= mine && mine > 0);
  await talk(gmT.mc, 'Field Watch', ['(GM) Turn field PvP off for today']);
  note('Field hunters', `${a.charName} defeated ${b.charName} on prt_fild08: ${hunted ? `"${hunted}"` : 'NO hunt message'}; on the Field Watch's weekly board: ${onBoard ? 'yes' : 'NO'}`);
  if (!hunted || !onBoard) ok = false;
  assert.equal(await gmWarp(gmT.mc, gmT.charName, 'umi_town', 126, 138), 'umi_town');
  await talk(gmT.mc, 'Field Watch', ['(GM) Back to the normal PvP schedule']); // leave today as the schedule has it
  note('PvP days', `the Field Watch says today (day ${day}) is ${pvpToday ? 'a PvP day' : 'peaceful'} (expected ${shouldBe ? 'PvP' : 'peaceful'}); hits on another player on prt_fild08: ${off} before, ${on} with PvP on, ${offAgain} after it was turned off; in Prontera with PvP on: ${city}`);
  if (pvpToday !== shouldBe || (!shouldBe && off) || (shouldBe && !onToday) || !on || city || offAgain) ok = false;
  a.mc.ws.close(); b.mc.ws.close(); gmT.mc.ws.close();
  return ok;
}

// ---------------------------------------------------------------- 11. season festivals (round 140)
async function festivalPart() {
  let ok = true;
  const t = await tester('Fst', 7);
  await sleep(1000);
  const toldAtLogin = t.mc.buf.toString('latin1').includes('Festival is on: today\'s task waits at the Festival Keeper');
  note('Festival at log-in', `the new character was told about the festival when logging in: ${toldAtLogin ? 'yes' : 'NO'}`);
  if (!toldAtLogin) ok = false;
  await t.cmd('@blvl 99'); await t.cmd('@allstats');
  assert.equal(await gmWarp(t.mc, t.charName, 'umi_town', 132, 134), 'umi_town');
  await sleep(800);
  let r = await talk(t.mc, 'Festival Keeper', ["Today's task"]);
  const fest = (r.said.find((x) => x.startsWith('Welcome to the ')) || '').replace('Welcome to the ', '').replace(/!$/, '');
  const started = r.said.some((x) => x.startsWith('Your task starts now'));
  // A monster outside town counts.
  assert.equal(await gmWarp(t.mc, t.charName, 'prt_fild08', 170, 370), 'prt_fild08');
  const pf = t.mc.buf.length;
  let poring;
  for (let i = 0; i < 4; i++) {
    poring = await spawnTarget(t, 1002, 'Poring');
    const f = t.mc.buf.length;
    attack(t, poring, true); await sleep(3000); stopAttack(t);
    if (hitDamage(t.mc.buf, t.aid, poring, f).hits) break;
  }
  if (process.env.UMIRO_DEBUG) log('  festival poring', poring, JSON.stringify(hitDamage(t.mc.buf, t.aid, poring, pf)), t.mc.buf.toString('latin1', pf).match(/\[Salem\][^\0]*/g));
  let from;
  assert.equal(await gmWarp(t.mc, t.charName, 'umi_town', 132, 134), 'umi_town');
  await sleep(800);
  r = await talk(t.mc, 'Festival Keeper', ["Today's task"]);
  const counted = r.said.find((x) => x.startsWith('Monsters so far today: ')) || '';
  await talk(t.mc, 'Festival Keeper', ['(GM) Finish my task now']);
  const hpBefore = lastPar(t.mc.buf, 6);
  from = t.mc.buf.length;
  r = await talk(t.mc, 'Festival Keeper', ["Today's task"]);
  await sleep(1500);
  const paid = r.said.some((x) => x.startsWith('Wonderful! Here is the season'));
  const hpAfter = lastPar(t.mc.buf, 6, from);
  r = await talk(t.mc, 'Festival Keeper', ["Today's task"]);
  const once = r.said.some((x) => x.startsWith("You've finished today's task"));
  note('Festival', `${fest}: task ${started ? 'started' : 'NOT started'}; after a Poring on prt_fild08: "${counted}"; blessing given: ${paid ? 'yes' : 'NO'}; winter blessing max HP ${hpBefore} -> ${hpAfter}; asked again: ${once ? 'done for today' : 'NOT refused'}`);
  if (!fest || !started || counted !== 'Monsters so far today: 1 of 40.' || !paid || !(hpAfter > hpBefore) || !once) ok = false;
  // The festival boss: a GM brings it, everyone hears where, it's on that field, and once it's gone the Keeper stops showing it.
  from = t.mc.buf.length;
  r = await talk(t.mc, 'Festival Keeper', ['(GM) Bring the festival boss now']);
  const where = ((r.said.find((x) => x.startsWith('The festival boss is out on ')) || '').match(/out on (\w+)\./) || [])[1];
  r = await talk(t.mc, 'Festival Keeper', ['Goodbye']);
  const fireworks = r.said.some((x) => x.includes('fireworks fill the sky'));
  const snowing = r.said.some((x) => x.startsWith('For the festival, snow is falling on Union Town'));
  const heardIt = t.mc.buf.toString('latin1', from).includes('the festival boss, ');
  let found = false;
  if (where) {
    assert.equal(await gmWarp(t.mc, t.charName, where, 0, 0).catch(() => where), where);
    await sleep(800);
    from = t.mc.buf.length;
    await t.cmd('@mobsearch 1779', 1500);
    found = t.mc.buf.toString('latin1', from).split('Ktullanux').length > 2;
    await t.cmd('@killmonster2', 1500);
  }
  assert.equal(await gmWarp(t.mc, t.charName, 'umi_town', 132, 134), 'umi_town');
  await sleep(800);
  r = await talk(t.mc, 'Festival Keeper', ['Goodbye']);
  const gone = !r.said.some((x) => x.startsWith('The boss is out now'));
  const fireworksOver = !r.said.some((x) => x.includes('fireworks fill the sky'));
  note('Festival boss', `out on ${where || 'NOWHERE'}; announced to everyone: ${heardIt ? 'yes' : 'NO'}; Ktullanux on the field: ${found ? 'yes' : 'NO'}; after it was beaten the Keeper stopped showing it: ${gone ? 'yes' : 'NO'}`);
  note('Union Town season look', `snow falling on Union Town in winter: ${snowing ? 'yes' : 'NO'}; fireworks while the boss was out: ${fireworks ? 'yes' : 'NO'}; fireworks over once it was beaten: ${fireworksOver ? 'yes' : 'NO'}`);
  if (!where || !heardIt || !found || !gone || !snowing || !fireworks || !fireworksOver) ok = false;
  t.mc.ws.close();
  return ok;
}

// ---------------------------------------------------------------- 12. Union Treasure Hunt (round 144)
async function treasurePart() {
  let ok = true;
  const t = await tester('Trs', 7);
  assert.equal(await gmWarp(t.mc, t.charName, 'umi_town', 132, 130), 'umi_town');
  await sleep(800);
  const r = await talk(t.mc, 'Treasure Hunter', ['(GM) Show the exact spots']);
  const fields = r.said.filter((x) => /^- [a-z0-9_]+$/.test(x)).map((x) => x.slice(2));
  const spots = r.said.map((x) => x.match(/^([a-z0-9_]+) (\d+),(\d+) \(Union Chest#c\d+\)$/)).filter(Boolean);
  let first = '', again = '';
  const guards = new Set();
  if (spots.length) {
    const [, m, x, y] = spots[0];
    const wf = t.mc.buf.length;
    assert.equal(await gmWarp(t.mc, t.charName, m, +x, +y), m);
    await sleep(1500);
    // Round 146: Chest Guardians stand around the chest.
    for (let at = wf; at + 4 <= t.mc.buf.length; at++) {
      const bb = t.mc.buf, op = bb.readUInt16LE(at);
      if (op !== 0x09fe && op !== 0x09ff && op !== 0x09fd) continue;
      const len = bb.readUInt16LE(at + 2);
      if (len > 40 && len < 200 && at + len <= bb.length && bb.toString('latin1', at + len - 24, at + len).startsWith('Chest Guardian')) guards.add(bb.readUInt32LE(at + 5));
    }
    await t.cmd('@hide', 500); // the guardians leave a hidden Game Master alone while it opens the chest
    let c = await talk(t.mc, 'Union Chest', []);
    first = c.said.slice(1).join(' ');
    c = await talk(t.mc, 'Union Chest', []);
    again = c.said.slice(1).join(' ');
  }
  note('Treasure hunt', `today's fields: ${fields.join(', ')} (${new Set(fields).size} different); chests placed: ${spots.length}; Chest Guardians in view at the first chest: ${guards.size}; first open: "${first}"; opened again: "${again}"`);
  if (new Set(fields).size !== 5 || spots.length !== 5 || !guards.size || !first.includes("but it's empty") || !again.startsWith("You've already opened this chest today")) ok = false;
  t.mc.ws.close();
  return ok;
}

// ---------------------------------------------------------------- 14. the reserved name StorytellingSalem
async function namePart() {
  // An ordinary account asks for a character named StorytellingSalem (any letter case): refused. A Game Master account (group 99,
  // as Uminion account 1 is) may take it; the test only checks the refusal, so the real name stays free for Salem.
  const id = 100000 + Math.floor(Math.random() * 800000);
  const cookie = `token=tok-${id}-uDpNam${id.toString(36)}`;
  const made = await api('/umiro/api/account', { method: 'POST', body: { password: PASSWORD, sex: 'M' }, origin: ORIGIN, cookie });
  let refused = '';
  try { await playWorld(SALEM, made.json.username, 'storytellingSALEM', { slot: null, cookie }); } catch (e) { refused = String(e.message).slice(0, 120); }
  note('Reserved name', refused ? `an ordinary account was refused the name "storytellingSALEM" (${refused})` : 'an ordinary account WAS allowed the name');
  return refused.includes('character refused');
}

// ---------------------------------------------------------------- 16. class weapons (round 150 check)
async function weaponsPart() {
  // Every Union Wilds class weapon (95): its own class can wear it at its level and gets its first stat bonus; another class can't.
  const yml = readFileSync(new URL('../rathena/worlds/salem/db/item_db.yml', import.meta.url), 'utf8');
  const STAT = { bStr: 13, bAgi: 14, bVit: 15, bInt: 16, bDex: 17, bLuk: 18 };
  const JOB = { Knight: 7, Crusader: 14, Wizard: 9, Sage: 16, Hunter: 11, Priest: 8, Monk: 15, Blacksmith: 10, Alchemist: 18, Assassin: 12,
    Rogue: 17, BardDancer: 19, Dancer: 20, Ninja: 25, Gunslinger: 24, SoulLinker: 4049, StarGladiator: 4047, SuperNovice: 23, Summoner: 4218 };
  const weapons = [];
  for (const block of yml.split('\n  - Id:').slice(1)) {
    if (!block.includes('Type: Weapon') || !block.includes('AegisName: Umi_Wild_W')) continue;
    const id = +block.match(/^ (\d+)/)[1];
    const name = block.match(/\n    Name: (.+)/)[1];
    const female = /\n    Gender: Female/.test(block);
    const job = block.split('    Jobs:')[1].match(/^      (\w+): true/m)[1];
    const lv = +block.match(/EquipLevelMin: (\d+)/)[1];
    const bonus = (block.split('Script: |')[1] || '').match(/bonus (b(?:Str|Agi|Vit|Int|Dex|Luk)),(\d+);/);
    // The game keeps whips for female Dancers (Gender: Female) and instruments for male Bards.
    const key = job === 'BardDancer' && female ? 'Dancer' : job;
    weapons.push({ id, name, job: key, lv, stat: bonus && STAT[bonus[1]], plus: bonus ? +bonus[2] : 0, bonusName: bonus && bonus[1] });
  }
  /** The newest bonus (the "+N" part) of a base stat (ZC_COUPLESTATUS 0x0141: type, base, bonus). */
  const statBonus = (buf, type, from = 0) => { let v; for (let i = from; i + 14 <= buf.length; i++) if (buf.readUInt16LE(i) === 0x0141 && buf.readUInt32LE(i + 2) === type) v = buf.readInt32LE(i + 10); return v; };
  /** The answer to a wear request (ZC_ACK_WEAR_EQUIP_V5 0x0999: index, where, look, result 0 = worn). */
  const wearAck = (t, index, from) => waitFor(t.mc, (b) => { for (let i = from; i + 11 <= b.length; i++) if (b.readUInt16LE(i) === 0x0999 && b.readUInt16LE(i + 2) === index) return b[i + 10]; return undefined; }, 5000, 'the wear answer').catch(() => -1);
  const byJob = {};
  for (const w of weapons) (byJob[w.job] ||= []).push(w);
  let worn = 0, bonusOk = 0, refused = 0, tried = 0;
  const bad = [];
  for (const [job, list] of Object.entries(byJob)) {
    const t = await tester(`Wp${job.slice(0, 3)}`, JOB[job], { sex: job === 'Dancer' ? 'F' : 'M' });
    await t.cmd('@blvl 254', 900);
    for (const w of list) {
      tried++;
      let from = t.mc.buf.length;
      await t.cmd(`@item ${w.id}`, 900);
      const index = await waitItem(t, w.id, from).catch(() => 0);
      if (!index) { bad.push(`${w.name}: not given`); continue; }
      const before = w.stat ? statBonus(t.mc.buf, w.stat) || 0 : 0;
      from = t.mc.buf.length;
      equip(t, index, 2);
      const result = await wearAck(t, index, from);
      await sleep(400);
      if (result === 0) worn++; else { bad.push(`${w.name} (${job}): wear answer ${result}`); continue; }
      const after = w.stat ? statBonus(t.mc.buf, w.stat, from) : undefined;
      if (!w.stat || (after !== undefined && after - before === w.plus)) bonusOk++;
      else bad.push(`${w.name}: ${w.bonusName} bonus ${before} -> ${after} (expected +${w.plus})`);
      t.mc.ws.send(Buffer.concat([u16(0x00ab), u16(index)])); // CZ_REQ_TAKEOFF_EQUIP
      await sleep(300);
    }
    // Another class can't wear this class's first weapon.
    const other = Object.keys(JOB).find((j) => j !== job && !['BardDancer', 'Dancer'].includes(j) && !(job === 'StarGladiator' && j === 'Taekwon'));
    await t.cmd(`@jobchange ${JOB[other]}`, 1200);
    const w = list[0];
    let from = t.mc.buf.length;
    await t.cmd(`@item ${w.id}`, 900);
    const index = await waitItem(t, w.id, from).catch(() => 0);
    from = t.mc.buf.length;
    if (index) equip(t, index, 2);
    const result = index ? await wearAck(t, index, from) : -1;
    if (result !== 0 && result !== -1) refused++; else bad.push(`${w.name}: a ${other} could wear it (answer ${result})`);
    t.mc.ws.close();
  }
  note('Class weapons', `${worn} of ${tried} worn by their own class at their level, ${bonusOk} gave their stat bonus, ${refused} of ${Object.keys(byJob).length} refused to another class${bad.length ? `; problems: ${bad.slice(0, 6).join('; ')}` : ''}`);
  return worn === tried && bonusOk === tried && refused === Object.keys(byJob).length;
}

// ---------------------------------------------------------------- 15. skin tone from the creation screen (round 150)
async function creationPart() {
  // The browser client's creation screen sends the tone to the portal once the character is made; the game then shows it.
  const id = 100000 + Math.floor(Math.random() * 800000);
  const cookie = `token=tok-${id}-uDpCre${id.toString(36)}`;
  const made = await api('/umiro/api/account', { method: 'POST', body: { password: PASSWORD, sex: 'F' }, origin: ORIGIN, cookie });
  const charName = `DpCre${Date.now().toString(36).slice(-5)}`;
  const first = await playWorld(SALEM, made.json.username, charName, { slot: null, cookie }); // made, in and out again
  await sleep(1500);
  // Athena's classic server offers only Caramel, Brown and Black (MiniPatchOneMore), so LightningFolk (4) is refused there.
  const wrong = await api('/umiro/api/skin', { method: 'POST', body: { world: 'odin', name: charName, tone: 4 }, origin: ORIGIN, cookie });
  // MiniPatchOneMore: White (0) is no longer offered, so it is refused. MiiiiniPatch (Salem, 2026-12-30): Ghost (1) is bought on the creation
  // screen with a unionToken from uminion.com; this member has none, so it answers 402 (and the window opens the store's 1-token pack).
  const bad = await api('/umiro/api/skin', { method: 'POST', body: { world: DEEP_WORLD, name: charName, tone: 0 }, origin: ORIGIN, cookie });
  const ghost = await api('/umiro/api/skin', { method: 'POST', body: { world: DEEP_WORLD, name: charName, tone: 1 }, origin: ORIGIN, cookie });
  const other = await api('/umiro/api/skin', { method: 'POST', body: { world: DEEP_WORLD, name: charName, tone: 3 }, origin: ORIGIN, cookie: 'token=tok-2-uSomeoneElse' });
  const set = await api('/umiro/api/skin', { method: 'POST', body: { world: DEEP_WORLD, name: charName, tone: 3 }, origin: ORIGIN, cookie });
  const again = await api('/umiro/api/skin', { method: 'POST', body: { world: DEEP_WORLD, name: charName, tone: 5 }, origin: ORIGIN, cookie });
  const back = await playWorld(SALEM, made.json.username, charName, { keepOpen: true, slot: first.slot, cookie });
  await sleep(2500);
  const told = back.mc.buf.includes('Your race from the creation screen: LeaveMeAlone');
  back.mc.ws.close();
  const look = execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', '-N', SALEM_DB, '-e',
    `SELECT clothes_color FROM \`char\` WHERE name = '${charName}'`], { encoding: 'utf8' }).trim();
  note('Creation race', `Athena refused (${wrong.status}), White refused (${bad.status}), Ghost with no unionTokens (${ghost.status}), someone else's character refused (${other.status}), LeaveMeAlone saved (${set.status}), a second change refused (${again.status}); the character's look is ${look}; told at log-in: ${told ? 'yes' : 'NO'}`);
  return wrong.status === 400 && bad.status === 400 && ghost.status === 402 && other.status !== 200 && set.status === 200 && (again.status === 409 || again.status === 429) && look === '103' && told; // 429: the member's few tries a minute ran out first
}

// ---------------------------------------------------------------- 13. Today in Salem (round 147)
async function todayPart() {
  let ok = true;
  const t = await tester('Tdy', 0, { gm: false, inTown: true });
  // A player who came by the Union Gate is in Union Town; the board stands nearby (128,132).
  const r = await talk(t.mc, 'Today in Salem', []);
  const has = (start) => r.said.find((x) => x.startsWith(start)) || '';
  const pvp = has('PvP day') || has('Peaceful');
  const woe = has('War of Emperium, 5:30 to 7:30 PM Eastern: ');
  const day = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/New_York' })).getDay();
  const expected = castles().filter((c) => c.d1 === day || c.d2 === day).length;
  const woeCount = +((woe.match(/: (\d+) new castles/) || [])[1] || 0);
  const chests = (has('Union Chests on: ').match(/: (.+)\.$/) || [, ''])[1].split(', ').filter(Boolean);
  note('Today in Salem', `${pvp.split('.')[0]}; ${woeCount} new castles at war today (expected ${expected}); "${has('Weather: ')}"; "${has('Festival: ')}"; "${has('Wanted: ')}"; chests on ${chests.length} fields`);
  if (!pvp || woeCount !== expected || !has('Weather: ') || !has('Festival: the ') || !has('Wanted: the wandering ') || chests.length !== 5) ok = false;
  t.mc.ws.close();
  return ok;
}

// ---------------------------------------------------------------- run
// Salem (2026-12-27): the unionDollar exchange has an on/off switch, off from the start, that a Game Master flips at Salem.
// Sets it to on (true) or off (false) and returns the options Salem showed before the change.
async function setUdSwap(t, on) {
  let shown = [];
  await talk(t.mc, 'Salem', [(o) => { shown = o; return o.findIndex((x) => x.startsWith('Goodbye')); }]);
  const isOn = shown.some((x) => x.startsWith('(GM) unionDollar exchange is ON'));
  assert.equal(shown.some((x) => x.startsWith('Exchange unionDollars')), isOn, `the exchange shows only while on: ${JSON.stringify(shown)}`);
  if (isOn !== on) {
    const r = await talk(t.mc, 'Salem', ['(GM) unionDollar exchange', on ? 'Switch it on' : 'Switch it off']);
    assert.ok(r.said.some((x) => x.includes(`exchange is ${on ? 'ON' : 'OFF'} now`)), JSON.stringify(r.said));
  }
  return shown;
}

// ---------------------------------------------------------------- Salem in Payon: Union Tokens, token goods, unionDollars (round 153)
// Salem (2026-12-26): Union Tokens and token goods only from "Salem" outside the Payon weapon shop; Salem exchanges 1 unionDollar for
// 10 Union Tokens. In these tests the stand-in website gives every member $5.00 of unionDollars.
async function tokensPart() {
  const t = await tester('Tok', 0);
  const owed = () => +execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', '-N', SALEM_DB, '-e',
    `SELECT COALESCE((SELECT tokens FROM umiro_token_owed WHERE char_id = ${t.cid}), 0)`]).toString().trim();
  const tokensIn = (from) => { let n = 0; for (let i = from; i + 10 <= t.mc.buf.length; i++) { const op = t.mc.buf.readUInt16LE(i); if ((op === 0x0b41 || op === 0x0a37 || op === 0x0a0c) && t.mc.buf.readUInt32LE(i + 6) === 1500001) n += t.mc.buf.readUInt16LE(i + 4); } return n; };
  // 0. Salem (2026-12-31): "i shouldnt be giving away unionTokens anywhere; those are things people pay to get." While the switch
  //    $umiro_free_tokens is off (as it starts), a free reward (here the Union Daily Gift) pays nothing and says nothing about tokens.
  const off = await tester('Tkf', 0);
  const owedOff = () => +execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', '-N', SALEM_DB, '-e',
    `SELECT COALESCE((SELECT tokens FROM umiro_token_owed WHERE char_id = ${off.cid}), 0)`]).toString().trim();
  chat(off.mc, off.charName, '@set $umiro_free_tokens 0');
  await sleep(500);
  assert.equal(await gmWarp(off.mc, off.charName, 'umi_town', 150, 145), 'umi_town');
  let from = off.mc.buf.length;
  await talk(off.mc, 'Union Daily Gift', []);
  await sleep(800);
  assert.equal(owedOff(), 0, 'free tokens off: the Daily Gift pays no tokens');
  const offSaid = off.mc.buf.toString('latin1', from);
  assert.ok(!offSaid.includes('added to what Salem keeps for you'), 'free tokens off: no token message');
  // Salem (2026-12-31): "no riddles; bounty and bosses and thats it": the Daily Gift pays nothing (bosses and bounties drop potions).
  assert.ok(!/Orange Potions/.test(offSaid), 'free tokens off: the Daily Gift pays no potions either');
  off.mc.ws.close();
  // 1. Earning, with the switch on (a Game Master's @set): the Union Daily Gift pays tokens, which Salem keeps (nothing lands in the bag).
  chat(t.mc, t.charName, '@set $umiro_free_tokens 1');
  await sleep(500);
  assert.equal(await gmWarp(t.mc, t.charName, 'umi_town', 150, 145), 'umi_town');
  from = t.mc.buf.length;
  let r = await talk(t.mc, 'Union Daily Gift', []);
  await sleep(800);
  const kept = owed();
  const told = t.mc.buf.toString('latin1', from).includes('added to what Salem keeps for you');
  assert.ok(kept > 0, `Salem keeps the Daily Gift's tokens (kept ${kept}; the Gift said ${JSON.stringify(r.said.slice(-1))})`);
  assert.ok(told, 'the player is told that Salem keeps them');
  assert.equal(tokensIn(from), 0, 'no token landed in the bag');
  // 2. The old token shop sells nothing for tokens and points to Salem (CHANGEEEPATCH: ~~"comes from Salem now"~~, Salem sells no supplies either).
  r = await talk(t.mc, 'Union Exchange', []);
  assert.ok(r.said.some((x) => x.includes("I don't sell supplies for Union Tokens any more")), JSON.stringify(r.said));
  // 3. Salem, outside the Payon weapon shop, next to the Quest Ranking board: collect.
  assert.equal(await gmWarp(t.mc, t.charName, 'payon', 140, 156), 'payon');
  from = t.mc.buf.length;
  r = await talk(t.mc, 'Salem', ['Collect my Union Tokens']);
  assert.ok(r.said.some((x) => x.startsWith(`Here are ${kept} Union Token`)), JSON.stringify(r.said));
  await waitItem(t, 1500001, from);
  assert.equal(owed(), 0, 'collected: Salem keeps nothing more');
  // MiniChangeAgain: every choice in Salem's goods menu opens its own item (V4.01.16 had one hidden option too many, so Emperium
  // opened the Badge Cape and a character slot opened the Ghost race). CHANGEEEPATCH (Salem, 2027-01-01: "nope. only what we've
  // covered so far"): the menu is the Emperium, a character slot and the Ghost race (100 tokens), nothing else. Each follow-up menu is
  // answered with its last choice (Not now / Nothing), so nothing is bought here.
  const last = (o) => o.length - 1;
  let goods = [];
  await talk(t.mc, 'Salem', ['Buy with Union Tokens', (o) => { goods = o; return o.length - 1; }], { timeout: 20000 });
  assert.deepEqual(goods, ['Emperium (3 tokens)', 'A character slot (1 token)', 'The Ghost race (100 tokens)', 'Nothing'], `Salem sells only the Emperium, slots and Ghost: ${JSON.stringify(goods)}`);
  for (const [choice, first] of [
    ['Emperium (3 tokens)', 'A guild needs an Emperium to be founded.'],
    ['A character slot (1 token)', 'character slot'],
    ['The Ghost race (100 tokens)', 'The Ghost race costs 100 Union Tokens'],
  ]) {
    const opened = await talk(t.mc, 'Salem', ['Buy with Union Tokens', choice, last, last, last], { timeout: 20000 });
    assert.ok(opened.said.some((x) => x.includes(first)), `"${choice}" opens its own item: ${JSON.stringify(opened.said.slice(-4))}`);
  }
  // 4. Buy with tokens: an Emperium for 3 tokens, logged in the spend log before it is given (Salem, 2027-01-01: "be sure all these
  //    charges are getting logged and user id 1 admin can see them"). ~~10 Fly Wings for 2 tokens~~ (Supplies removed).
  await t.cmd('@item 1500001 3', 700); // the 3 tokens, in the bag
  const spendsBefore = +sqlSalem(`SELECT COUNT(*) FROM umiro_token_spend WHERE char_id = ${t.cid} AND what = 'Emperium' AND tokens = 3`);
  from = t.mc.buf.length;
  r = await talk(t.mc, 'Salem', ['Buy with Union Tokens', 'Emperium (3 tokens)', 'Buy an Emperium (3 tokens)'], { timeout: 20000 });
  assert.ok(r.said.some((x) => x.startsWith('Here you go: an Emperium')), JSON.stringify(r.said));
  await waitItem(t, 714, from);
  assert.equal(+sqlSalem(`SELECT COUNT(*) FROM umiro_token_spend WHERE char_id = ${t.cid} AND what = 'Emperium' AND tokens = 3`), spendsBefore + 1, 'the Emperium purchase is in the spend log');
  // 5a. The switch (Salem, 2026-12-27): while off, Salem offers no exchange and turns away anyone who reaches it; a Game Master
  //     switches it on.
  await setUdSwap(t, false);
  let offShown = [];
  r = await talk(t.mc, 'Salem', [(o) => { offShown = o; return o.findIndex((x) => x.startsWith('Goodbye')); }]);
  assert.ok(!offShown.some((x) => x.startsWith('Exchange unionDollars')), `off: no exchange offered: ${JSON.stringify(offShown)}`);
  assert.ok(offShown.some((x) => x.startsWith('Collect my Union Tokens')) && offShown.some((x) => x.startsWith('Buy with Union Tokens')), 'off: collecting and buying stay');
  r = await talk(t.mc, 'Salem', ['What are Union Tokens?']);
  assert.ok(!r.said.some((x) => x.includes('unionDollar')), `off: the explanation leaves the exchange out: ${JSON.stringify(r.said)}`);
  await setUdSwap(t, true);
  // 5. unionDollars: $2 -> 2 tokens (1 to 1 since 2026-12-31); then $4 more with $3 left is refused and nothing is taken.
  from = t.mc.buf.length;
  r = await talk(t.mc, 'Salem', ['Exchange unionDollars', 'Exchange unionDollars', { input: 2 }, 'Yes, exchange $2.00 for 2 Union Tokens'], { timeout: 40000 });
  assert.ok(r.said.some((x) => x.startsWith('Done: $2.00 for 2 Union Tokens.') && x.includes('$3.00 unionDollars left')), JSON.stringify(r.said));
  await waitItem(t, 1500001, from);
  const shown = r.said.find((x) => x.startsWith('Exchange 2 unionDollars for 2 Union Tokens'));
  r = await talk(t.mc, 'Salem', ['Exchange unionDollars', 'Exchange unionDollars', { input: 4 }, 'Yes, exchange $4.00 for 4 Union Tokens'], { timeout: 40000 });
  assert.ok(r.said.some((x) => x.startsWith('The website said no:') && x.includes('$3.00') && x.includes('Nothing was taken')), JSON.stringify(r.said));
  // 6. "No" takes nothing.
  r = await talk(t.mc, 'Salem', ['Exchange unionDollars', 'Exchange unionDollars', { input: 1 }, 'No']);
  assert.ok(r.said.some((x) => x === 'Nothing was taken.'), JSON.stringify(r.said));
  // 7. The website doesn't answer (the stand-in skips its first answer for $3): Salem says nothing is lost; the portal asks again with
  //    the same request key, the exchange goes through once, and Salem hands the tokens over on the next visit.
  r = await talk(t.mc, 'Salem', ['Exchange unionDollars', 'Exchange unionDollars', { input: 3 }, 'Yes, exchange $3.00 for 3 Union Tokens'], { timeout: 40000 });
  assert.ok(r.said.some((x) => x.startsWith("The website hasn't answered yet. Nothing is lost")), JSON.stringify(r.said));
  await sleep(30000); // the portal asks again after 20 seconds
  from = t.mc.buf.length;
  r = await talk(t.mc, 'Salem', ['Collect my Union Tokens']);
  assert.ok(r.said.some((x) => x.startsWith('Here are 3 Union Tokens')), JSON.stringify(r.said));
  await waitItem(t, 1500001, from);
  const rows = execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', '-N', SALEM_DB, '-e',
    `SELECT CONCAT(dollars, ':', state, ':', credited) FROM umiro_ud_exchange WHERE char_id = ${t.cid} ORDER BY id`]).toString().trim().split('\n');
  assert.deepEqual(rows, ['2:paid:1', '4:refused:0', '3:paid:1'], 'two exchanges paid and handed over once each, one refused, none for the "No"');
  await setUdSwap(t, false); // back to off, as it starts
  chat(t.mc, t.charName, '@set $umiro_free_tokens 0'); // free tokens back to off, as they start
  await sleep(500);
  note('Salem in Payon', `free tokens off: the Daily Gift paid nothing; switch off: no exchange offered, collecting and buying stay, the explanation leaves it out; a Game Master switched it on and back off; Daily Gift: ${kept} tokens kept by Salem, none in the bag, the player told; the Union Exchange sends buyers to Salem; collected ${kept}; 10 Fly Wings for 2 tokens; "${shown}"; $2.00 exchanged for 2 tokens ($3.00 left); $4.00 refused, nothing taken; "No" took nothing; a $3.00 exchange the website didn't answer at first went through once on the portal's second try and its 3 tokens were collected`);
  t.mc.ws.close();
  return true;
}

// Round 153 edges: a bag that is nearly full, tokens kept per character (not per account), and a second character of the same member
// exchanging unionDollars from the same balance (the stand-in website gives each member $5.00).
async function tokens2Part() {
  const t = await tester('Tk2', 0);
  const db = (q) => execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', '-N', SALEM_DB, '-e', q]).toString().trim();
  const owedOf = (cid) => +db(`SELECT COALESCE((SELECT tokens FROM umiro_token_owed WHERE char_id = ${cid}), 0)`);
  // 0. An exchange left half-done ('sending' for 3 minutes, as when the portal restarts while asking the website) is asked again
  //    with the same key, goes through once, and its tokens reach the character on the next talk with Salem.
  db(`INSERT INTO umiro_ud_exchange (char_id, account_id, char_name, dollars, tokens, state, updated_at) VALUES (${t.cid}, ${t.aid}, '${t.charName}', 1, 1, 'sending', NOW() - INTERVAL 3 MINUTE)`);
  await sleep(5000);
  assert.equal(db(`SELECT state FROM umiro_ud_exchange WHERE char_id = ${t.cid} ORDER BY id DESC LIMIT 1`), 'paid', 'the stuck exchange was finished');
  // 1. Nearly full bag: 29,995 tokens carried, 12 kept by Salem -> Salem hands over 5 and keeps 7 (and the stuck exchange's 1).
  await t.cmd('@item 1500001 29995', 1200);
  db(`INSERT INTO umiro_token_owed (char_id, tokens) VALUES (${t.cid}, 12) ON DUPLICATE KEY UPDATE tokens = 12`);
  assert.equal(await gmWarp(t.mc, t.charName, 'payon', 140, 156), 'payon');
  await setUdSwap(t, true); // the exchange is switched off from the start (Salem, 2026-12-27)
  let r = await talk(t.mc, 'Salem', ['Collect my Union Tokens']);
  assert.ok(r.said.some((x) => x.startsWith('Here are 5 Union Tokens.') && x.includes('keep the other 8')), JSON.stringify(r.said));
  assert.equal(owedOf(t.cid), 8);
  r = await talk(t.mc, 'Salem', ['Collect my Union Tokens']);
  assert.ok(r.said.some((x) => x.includes('as many Union Tokens as it can (30,000)')), JSON.stringify(r.said));
  // 2. Exchange $1 with a full bag: paid, and the 1 token waits with Salem.
  r = await talk(t.mc, 'Salem', ['Exchange unionDollars', 'Exchange unionDollars', { input: 1 }, 'Yes, exchange $1.00 for 1 Union Token'], { timeout: 40000 });
  assert.ok(r.said.some((x) => x.startsWith('Done: $1.00 for 1 Union Token.') && x.includes('$3.00 unionDollars left')), JSON.stringify(r.said));
  assert.equal(owedOf(t.cid), 9, 'the 1 token waits with Salem (bag full)');
  t.mc.ws.close();
  await sleep(1500);
  // 3. A second character of the same member: Salem keeps nothing for it (tokens are per character); it exchanges $4 from the same
  //    $4.00 left, then $1 more is refused.
  const name2 = `DpTk2b${Date.now().toString(36).slice(-5)}`;
  const second = await playWorld(SALEM, t.username, name2, { keepOpen: true, slot: null, cookie: t.cookie });
  const t2 = { mc: second.mc, charName: name2, cid: second.cid, aid: second.aid };
  const tick = setInterval(() => { if (t2.mc.ws.readyState === 1) t2.mc.ws.send(Buffer.concat([u16(0x0360), u32(Date.now())])); }, 10000);
  try {
    chat(t2.mc, name2, '@warp payon 140 156'); await sleep(1500); t2.mc.ws.send(u16(0x007d)); await sleep(600);
  } catch { /* the first tester was a GM; the second character's account is the same, so it is too */ }
  r = await talk(t2.mc, 'Salem', ['Goodbye']);
  assert.ok(r.said.some((x) => x.startsWith("I'm keeping 0 Union Tokens for you.")), JSON.stringify(r.said));
  r = await talk(t2.mc, 'Salem', ['Exchange unionDollars', 'Exchange unionDollars', { input: 2 }, 'Yes, exchange $2.00 for 2 Union Tokens'], { timeout: 40000 });
  assert.ok(r.said.some((x) => x.startsWith('Done: $2.00 for 2 Union Tokens.') && x.includes('$1.00 unionDollars left')), JSON.stringify(r.said));
  r = await talk(t2.mc, 'Salem', ['Exchange unionDollars', 'Exchange unionDollars', { input: 1 }, 'Yes, exchange $1.00 for 1 Union Token'], { timeout: 40000 });
  assert.ok(r.said.some((x) => x.startsWith('Done: $1.00 for 1 Union Token.') && x.includes('$0.00 unionDollars left')), JSON.stringify(r.said));
  r = await talk(t2.mc, 'Salem', ['Exchange unionDollars', 'Exchange unionDollars', { input: 1 }, 'Yes, exchange $1.00 for 1 Union Token'], { timeout: 40000 });
  assert.ok(r.said.some((x) => x.startsWith('The website said no:') && x.includes('$0.00')), JSON.stringify(r.said));
  // 4. Out-of-range amounts never reach the website: 0 is turned away by Salem (MiniPatchesAgain: no top limit but what the member has).
  r = await talk(t2.mc, 'Salem', ['Exchange unionDollars', 'Exchange unionDollars', { input: 0 }]);
  assert.ok(r.said.some((x) => x.startsWith('Whole dollars, 1 or more')), JSON.stringify(r.said));
  await setUdSwap(t2, false); // back to off, as it starts (the first character was logged out when this one came in)
  clearInterval(tick);
  t2.mc.ws.close();
  assert.equal(owedOf(t.cid), 9, 'the first character keeps its 9 tokens; nothing moved between characters');
  const rows = db(`SELECT CONCAT(char_id = ${t.cid}, ':', dollars, ':', state) FROM umiro_ud_exchange WHERE account_id = ${t.aid} ORDER BY id`).split('\n');
  assert.deepEqual(rows, ['1:1:paid', '1:1:paid', '0:2:paid', '0:1:paid', '0:1:refused'], 'no row for the out-of-range amount');
  note('Salem edges', 'an exchange stuck half-done for 3 minutes was finished once and its tokens reached the character; nearly full bag: 5 handed over, 8 kept, then "bag full"; $1 with a full bag paid and kept by Salem; a second character of the same member had 0 kept, exchanged the last $3.00, and $1 more was refused; 0 dollars turned away before the website');
  return true;
}

// ---------------------------------------------------------------- Teams (Salem's BB, OneeeMorePatchhh 2026-12-28)
// Two testers on a PvP field: the same team does no damage; Pink's physical attacks do nothing to No Team; Ghost's physical attacks do
// nothing to Fire; a kill of another team's player is +1 on /TeamRankings, a physical kill of No Team changes nothing, a magic kill of
// No Team is -1 (never below 0); Pink is hurt when someone else heals it. The team is the character variable umi_team (set here with
// @set; at log-in salem_teams.txt reads it from the look).
async function teamsPart() {
  const db = (q) => execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', '-N', SALEM_DB, '-e', q]).toString().trim();
  const a = await tester('TmA', 1);
  const b = await tester('TmB');
  await a.cmd('@blvl 99'); await a.cmd('@allstats', 900);
  await b.cmd('@blvl 50', 900);
  assert.equal(await gmWarp(a.mc, a.charName, 'prt_fild08', 170, 370), 'prt_fild08');
  assert.equal(await gmWarp(b.mc, b.charName, 'prt_fild08', 171, 370), 'prt_fild08');
  await a.cmd('@pvpon', 1500);
  const team = async (t, n) => t.cmd(`@set umi_team ${n}`, 500);
  const hpOf = (t, from = 0) => lastPar(t.mc.buf, 5, from);
  const swing = async (ms = 3000) => { const from = a.mc.buf.length; attack(a, b.aid, true); await sleep(ms); stopAttack(a); await sleep(300); return hitDamage(a.mc.buf, a.aid, b.aid, from); };
  const points = () => Number(db(`SELECT IFNULL((SELECT points FROM umiro_team_kills WHERE char_id = ${a.cid}), -1)`));
  const killB = async (how) => {
    const from = b.mc.buf.length;
    await how();
    // ZC_NOTIFY_VANISH (0x0080: id, type 1 = died) for the tester, as either connection sees it.
    const died = (buf, at) => { for (let i = at; i + 7 <= buf.length; i++) if (buf.readUInt16LE(i) === 0x0080 && buf.readUInt32LE(i + 2) === b.aid && buf[i + 6] === 1) return true; return undefined; };
    const af = a.mc.buf.length;
    const again = setInterval(() => { if (hpOf(b, from) !== 0) how(); }, 2500); // ask again now and then (a lost target, a slow cast)
    return waitFor(a.mc, (buf) => died(buf, af) || died(b.mc.buf, from) || (hpOf(b, from) === 0 ? true : undefined), 14000, 'the tester fell').catch(() => false).finally(() => clearInterval(again));
  };
  let ok = true;
  const check = (label, cond) => { note('Teams', `${cond ? 'ok' : 'WRONG'}: ${label}`); if (!cond) ok = false; };

  // The first swing after PvP starts never lands (the attacker isn't facing a PvP target yet): one swing on a team-mate first.
  await team(a, 2); await team(b, 2); await sleep(1500); await swing(2000);
  await team(a, 6); await team(b, 0);
  let h = await swing();
  check(`Pink's physical attacks on No Team: ${h.hits} hits for ${h.total} (should be 0)`, h.hits > 0 && h.total === 0);
  await team(a, 2); await team(b, 2);
  h = await swing();
  check(`Fire on Fire in PvP: ${h.hits} hits for ${h.total} damage (should be 0)`, h.hits > 0 && h.total === 0);
  await team(a, 7); await team(b, 2);
  h = await swing();
  check(`Ghost's physical attacks on Fire: ${h.hits} hits for ${h.total} (should be 0)`, h.hits > 0 && h.total === 0);

  // +1 for a kill of another team (Fire kills Water)
  await team(a, 2); await team(b, 3);
  const fell1 = await killB(async () => { attack(a, b.aid, true); });
  stopAttack(a); await sleep(800);
  check(`Fire killed Water (${fell1 ? 'fell' : 'did NOT fall'}): ranking ${points()} (should be 1)`, fell1 && points() === 1);
  // a physical kill of No Team changes nothing
  await b.cmd('@alive', 1000); await gmWarp(b.mc, b.charName, 'prt_fild08', 171, 370); await team(b, 0);
  const fell2 = await killB(async () => { attack(a, b.aid, true); });
  stopAttack(a); await sleep(800);
  check(`a physical kill of No Team (${fell2 ? 'fell' : 'did NOT fall'}): ranking ${points()} (should stay 1)`, fell2 && points() === 1);
  // a magic kill of No Team outside the War of Emperium is -1
  await a.cmd('@jobchange 2', 1200); await a.cmd('@allskill', 1000); await a.cmd('@allstats', 600);
  await b.cmd('@alive', 1000); await gmWarp(b.mc, b.charName, 'prt_fild08', 171, 370);
  const fell3 = await killB(async () => { useSkill(a, 19, 3, b.aid); }); // Fire Bolt level 3 (a short cast; asked again every 2.5 s until the tester falls)
  await sleep(800);
  check(`a magic kill of No Team (${fell3 ? 'fell' : 'did NOT fall'}): ranking ${points()} (should be 0)`, fell3 && points() === 0);
  // Pink is hurt when someone else heals it
  await a.cmd('@jobchange 4', 1200); await a.cmd('@allskill', 1000);
  await a.cmd('@pvpoff', 1000); // a friend's heal, outside PvP
  await b.cmd('@alive', 1000); await gmWarp(b.mc, b.charName, 'prt_fild08', 171, 370); await team(b, 6);
  await b.cmd('@heal -150 0', 1000);
  const before = hpOf(b);
  await a.cmd('@heal 0 9999', 600); // the Heal's SP
  const from = b.mc.buf.length, afrom = a.mc.buf.length;
  useSkill(a, 28, 10, b.aid); // Heal
  await sleep(2500);
  const after = hpOf(b, from);
  for (let i = afrom; i + 17 <= a.mc.buf.length; i++) if (a.mc.buf.readUInt16LE(i) === 0x09cb && a.mc.buf.readUInt16LE(i + 2) === 28) log(`heal: the Heal shown as ${a.mc.buf.readInt32LE(i + 4)} on ${a.mc.buf.readUInt32LE(i + 8)} (B is ${b.aid})`);
  // A Heal is far more than a level 50 Novice's HP, so being hurt by it can mean falling (ZC_NOTIFY_VANISH type 1).
  let fellToHeal = false;
  for (const [buf, at] of [[a.mc.buf, afrom], [b.mc.buf, from]]) for (let i = at; i + 7 <= buf.length; i++) if (buf.readUInt16LE(i) === 0x0080 && buf.readUInt32LE(i + 2) === b.aid && buf[i + 6] === 1) fellToHeal = true;
  check(`Pink healed by someone else: HP ${before} -> ${fellToHeal ? '0 (fell)' : after} (should go down)`, before > 0 && (fellToHeal || (after !== undefined && after < before)));
  // A team change at StorytellingSalem in Prontera, for 100 ranking points
  db(`INSERT INTO umiro_team_kills (char_id, name, team, points) VALUES (${a.cid}, 'x', 2, 150) ON DUPLICATE KEY UPDATE points = 150`);
  assert.equal(await gmWarp(a.mc, a.charName, 'prontera', 146, 183), 'prontera');
  const tr = await talk(a.mc, 'StorytellingSalem', ['Change my team', 'Team Earth (Green)', 'Pay 100 ranking points'], { timeout: 20000 });
  await sleep(1000);
  const pts = points();
  check(`team change at StorytellingSalem: ${tr.said.slice(-1)} (points ${pts})`, pts === 50 && tr.said.some((x) => x.startsWith('Done: you\'re on')) && tr.said.some((x) => x.includes('Team Earth')));
  // /TeamRankings answers
  const rf = a.mc.buf.length;
  await a.cmd('@teamrankings', 1500);
  check('@teamrankings shows the board', a.mc.buf.subarray(rf).toString('latin1').includes('[Team Rankings]'));
  db(`DELETE k FROM umiro_team_kills k JOIN \`char\` c ON c.char_id = k.char_id WHERE c.name LIKE 'Dp%'`);
  a.mc.ws.close(); b.mc.ws.close();
  return ok;
}

// ---------------------------------------------------------------- races (Salem, 2026-12-28, MiniPatchOneMore)
// The races' powers on Salem's Server (npc/umiro_races.txt and rathena/tools/umiro_races.hpp): stat bonuses, race skills, the
// Dragons' rest, the walls and auras left while walking, AlienFolk's PvP shield, Earthlings' double damage, Emperium and guilds, the
// Kind HolyUndeadFolk's day and night Heal, Ghost for 1 Union Token at Salem in Payon, monsters above level 10 made 10x harder, and
// races being on Salem's and Loki's Servers only.
function statBonus(buf, type, from = 0) { // ZC_COUPLESTATUS 0x0141: type, base, bonus
  let v;
  for (let i = from; i + 14 <= buf.length; i++) if (buf.readUInt16LE(i) === 0x0141 && buf.readUInt32LE(i + 2) === type) v = buf.readInt32LE(i + 10);
  return v;
}
function unitsBy(buf, aid, from = 0) { // ground effects the tester laid (ZC_SKILL_ENTRY5 0x09ca: len, unit id, creator, x, y, unit kind)
  const kinds = new Set(); let n = 0;
  for (let i = from; i + 26 <= buf.length; i++) if (buf.readUInt16LE(i) === 0x09ca && buf.readUInt32LE(i + 8) === aid) { n++; kinds.add(buf.readUInt32LE(i + 20)); }
  return { n, kinds: [...kinds] };
}
async function racesPart() {
  const db = (q, base = SALEM_DB) => execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', '-N', base, '-e', q]).toString().trim();
  let ok = true;
  const check = (label, cond) => { note('Races', `${cond ? 'ok' : 'WRONG'}: ${label}`); if (!cond) ok = false; };
  const pick = async (t, name) => {
    assert.equal(await gmWarp(t.mc, t.charName, 'umi_town', 138, 140), 'umi_town');
    await t.cmd('@item 1500001 100', 700); // MiiiiniPatch (Salem, 2026-12-30): a race change at the Mirror costs 100 Union Tokens
    const r = await talk(t.mc, 'Union Mirror', [name, (o) => o.findIndex((x) => x.startsWith('Change to'))], { timeout: 40000 });
    await sleep(800);
    return r.said.some((x) => x.startsWith(`There you are: ${name}.`));
  };
  const hpOf = (t, from = 0) => lastPar(t.mc.buf, 5, from);

  // 1. Stats and race skills, at level 99.
  const a = await tester('RcA', 0, { sex: 'F' });
  await a.cmd('@blvl 98', 1200);
  const speed0 = lastPar(a.mc.buf, 0) ?? 150;
  await pick(a, 'MerFolk'); // a race with no HP bonus, to read the plain max HP at level 99
  const hp0 = lastPar(a.mc.buf, 6);
  let f = a.mc.buf.length;
  check(`ChocolateBears picked`, await pick(a, 'ChocolateBears'));
  const hp1 = lastPar(a.mc.buf, 6, f);
  check(`ChocolateBears: max HP ${hp0} -> ${hp1} at level 99 (+99%)`, hp1 >= Math.floor(hp0 * 1.9) && hp1 <= Math.ceil(hp0 * 2.1));
  check(`ChocolateBears: Land Protector level ${skillLevelOf(a.mc.buf, 288)}`, skillLevelOf(a.mc.buf, 288) === 1);
  f = a.mc.buf.length; await pick(a, 'LightningFolk');
  check(`LightningFolk: AGI +${statBonus(a.mc.buf, 14, f)}, LUK +${statBonus(a.mc.buf, 18, f)} (+123 each at level 99)`, statBonus(a.mc.buf, 14, f) >= 123 && statBonus(a.mc.buf, 18, f) >= 123);
  check(`LightningFolk: max HP back to ${lastPar(a.mc.buf, 6, f)} (the bears' bonus went)`, lastPar(a.mc.buf, 6, f) === hp0);
  f = a.mc.buf.length; await pick(a, 'Dragons');
  check(`Dragons: STR +${statBonus(a.mc.buf, 13, f)}, INT +${statBonus(a.mc.buf, 16, f)} (+222 at level 99), Talkie Box ${skillLevelOf(a.mc.buf, 125)}`, statBonus(a.mc.buf, 13, f) >= 222 && statBonus(a.mc.buf, 16, f) >= 222 && skillLevelOf(a.mc.buf, 125) >= 1);
  // The Dragons' rest: +15 HP per level every 6 seconds while sitting.
  assert.equal(await gmWarp(a.mc, a.charName, 'prt_fild08', 200, 200), 'prt_fild08');
  // Basic Skill: a Novice sits from Basic Skill level 3. (@heal -5000 fells the tester, and the fallen don't sit.)
  await a.cmd('@allskill', 900); await a.cmd('@heal -400 0', 900);
  // BigPatch (Salem, 2026-12-31, E.5): standing, a Dragon recovers nothing by itself.
  const stand0 = hpOf(a);
  await sleep(9000);
  const stand1 = hpOf(a);
  check(`Dragons standing: HP ${stand0} -> ${stand1} in 9 s (no natural recovery)`, stand1 <= stand0);
  const low = hpOf(a), top = lastPar(a.mc.buf, 6);
  a.mc.ws.send(Buffer.concat([u16(0x0437), u32(0), Buffer.from([2])])); // sit
  await sleep(7500);
  const rested = hpOf(a);
  a.mc.ws.send(Buffer.concat([u16(0x0437), u32(0), Buffer.from([3])])); // stand
  check(`Dragons sitting: HP ${low} -> ${rested} of ${top} in 7.5 s (+1,485 every 6 s, up to full)`, rested >= Math.min(top, low + 1485) && rested - low > 200);
  f = a.mc.buf.length; await pick(a, 'Minotaurs');
  check(`Minotaurs: Bash level ${skillLevelOf(a.mc.buf, 5)}, INT +${statBonus(a.mc.buf, 16, f)}`, skillLevelOf(a.mc.buf, 5) === 7 && statBonus(a.mc.buf, 16, f) >= 123);
  await pick(a, 'OnyxShadows');
  check(`OnyxShadows: Guillotine Fist level ${skillLevelOf(a.mc.buf, 271)}`, skillLevelOf(a.mc.buf, 271) === 1);
  f = a.mc.buf.length; await pick(a, 'Dryads');
  check(`Dryads: Spider Web level ${skillLevelOf(a.mc.buf, 405)}, DEX +${statBonus(a.mc.buf, 17, f)}`, skillLevelOf(a.mc.buf, 405) === 1 && statBonus(a.mc.buf, 17, f) >= 123);
  await pick(a, 'The Kind HolyUndeadFolk');
  check(`HolyUndeadFolk: Heal level ${skillLevelOf(a.mc.buf, 28)}, Enchant Poison level ${skillLevelOf(a.mc.buf, 138)}`, skillLevelOf(a.mc.buf, 28) >= 3 && skillLevelOf(a.mc.buf, 138) >= 5);
  await pick(a, 'The-FreshWater-RiverAquaPpl');
  check(`AquaPpl: Frost Diver level ${skillLevelOf(a.mc.buf, 15)}`, skillLevelOf(a.mc.buf, 15) >= 2);
  await pick(a, 'MerFolk');
  check(`MerFolk: Water Ball level ${skillLevelOf(a.mc.buf, 86)}`, skillLevelOf(a.mc.buf, 86) >= 1);
  f = a.mc.buf.length; await pick(a, 'LeaveMeAlone');
  const speed1 = lastPar(a.mc.buf, 0, f);
  check(`LeaveMeAlone: walk speed ${speed0} -> ${speed1} (faster is lower)`, speed1 !== undefined && speed1 < speed0);

  // 2. The walls and auras left while walking, on a field (not a town), away from portals.
  const walk = (t, x, y) => t.mc.ws.send(Buffer.concat([u16(0x035f), Buffer.from([x >> 2, ((x & 3) << 6) | (y >> 4), (y & 0xf) << 4])]));
  const walking = async (t, name, sp = true) => {
    await pick(t, name);
    assert.equal(await gmWarp(t.mc, t.charName, 'prt_fild08', 200, 200), 'prt_fild08');
    await t.cmd('@heal 0 9999', 600);
    const from = t.mc.buf.length, sp0 = lastPar(t.mc.buf, 7);
    for (const [x, y] of [[205, 200], [210, 200], [210, 205], [205, 205], [200, 205]]) { walk(t, x, y); await sleep(3200); }
    return { ...unitsBy(t.mc.buf, t.aid, from), sp0, sp1: lastPar(t.mc.buf, 7, from) };
  };
  let w = await walking(a, 'The-Ppl-Of-The-NineTailed-FireHorses-huRRAHHH!!');
  check(`FireHorses walking: ${w.n} ground effects laid (Fire Wall), SP ${w.sp0} -> ${w.sp1}`, w.n > 0 && w.sp1 < w.sp0);
  w = await walking(a, 'GlacialFolk');
  // BigPatch (Salem, 2026-12-31, B and E.11): Storm Gust is a skill they cast (~~one laid around them by itself~~); Ice Walls as they walk.
  check(`GlacialFolk: Storm Gust level ${skillLevelOf(a.mc.buf, 89)} to cast; walking laid ${w.n} ground effects (Ice Wall)`, skillLevelOf(a.mc.buf, 89) === 2 && w.n > 0);
  w = await walking(a, 'MerFolk');
  check(`MerFolk walking: ${w.n} ground effects laid (Deluge)`, w.n > 0);
  // ... and none in a town.
  await pick(a, 'The-Ppl-Of-The-NineTailed-FireHorses-huRRAHHH!!');
  assert.equal(await gmWarp(a.mc, a.charName, 'prontera', 150, 150), 'prontera');
  f = a.mc.buf.length;
  for (const [x, y] of [[155, 150], [160, 150], [160, 155]]) { walk(a, x, y); await sleep(3200); }
  check(`FireHorses walking in Prontera: ${unitsBy(a.mc.buf, a.aid, f).n} Fire Walls (should be 0)`, unitsBy(a.mc.buf, a.aid, f).n === 0);

  // 3. PvP: AlienFolk take no physical damage from people; Earthlings take double.
  const b = await tester('RcB', 0, { sex: 'F' });
  await a.cmd('@blvl 1', 300); await a.cmd('@allstats', 900);
  await b.cmd('@blvl 99', 900); await b.cmd('@allstats', 900); // sturdy enough for several swings
  assert.equal(await gmWarp(a.mc, a.charName, 'prt_fild08', 170, 370), 'prt_fild08');
  assert.equal(await gmWarp(b.mc, b.charName, 'prt_fild08', 171, 370), 'prt_fild08');
  await a.cmd('@pvpon', 1500);
  const swingOnce = async (ms) => { const from = a.mc.buf.length; attack(a, b.aid, true); await sleep(ms); stopAttack(a); await sleep(300); return hitDamage(a.mc.buf, a.aid, b.aid, from); };
  // A swing right after a race change or a heal can fail to start (no attack at all, not even a miss): it is tried again, up to
  // three times, and the last time with the target brought back next to the attacker (MiniChangeAgain: on Salem's Server and
  // ScholahRO the AlienFolk swing now and then never started).
  const swing = async (ms = 3500) => {
    let h = await swingOnce(ms);
    for (let i = 0; i < 2 && !h.hits; i++) {
      if (i === 1) { await gmWarp(a.mc, a.charName, 'prt_fild08', 170, 370); await gmWarp(b.mc, b.charName, 'prt_fild08', 171, 370); await sleep(800); }
      h = await swingOnce(ms);
    }
    return h;
  };
  await pick(a, 'LeaveMeAlone'); await gmWarp(a.mc, a.charName, 'prt_fild08', 170, 370);
  await swing(2000); // the first swing after PvP starts never lands
  // The damage rules read the race from the character variable umi_race (race + 1), so it is set straight here, without a walk to the
  // Mirror (a tester who comes back to the field isn't hit by the next swing).
  await b.cmd('@set umi_race 14', 600); // AlienFolk
  // As for the checks below: the target is brought back and healed first (a swing at it sometimes didn't start without this, on
  // Salem's Server and ScholahRO alike, twice in a row; with it the swings land).
  await b.cmd('@alive', 600); await b.cmd('@heal 99999 0', 600);
  let h = await swing();
  check(`AlienFolk hit by a person in PvP: ${h.hits} hits for ${h.total} (should be 0)`, h.hits > 0 && h.total === 0);
  // BigPatch (Salem, 2026-12-31, E.6, E.15): Minotaurs and Ghosts can't hurt each other outside the War of Emperium.
  await a.cmd('@set umi_race 10', 600); await b.cmd('@set umi_race 2', 600); await b.cmd('@alive', 600); await b.cmd('@heal 99999 0', 600);
  h = await swing();
  check(`a Minotaur hitting a Ghost in PvP: ${h.hits} hits for ${h.total} (should be 0)`, h.hits > 0 && h.total === 0);
  await a.cmd('@set umi_race 2', 600); await b.cmd('@set umi_race 10', 600);
  h = await swing();
  check(`a Ghost hitting a Minotaur in PvP: ${h.hits} hits for ${h.total} (should be 0)`, h.hits > 0 && h.total === 0);
  await a.cmd('@set umi_race 4', 600); // back to LeaveMeAlone
  // A short round each, the tester healed in between (a long one can fell a level 50 tester and end the swings).
  // A fallen tester takes no heal, so @alive first; short rounds (double damage can fell even a level 99 tester in a few seconds).
  const fresh = async () => { await b.cmd('@alive', 600); await b.cmd('@heal 99999 0', 600); };
  // Lucky hits (criticals) swing a few hits' damage a lot, so the attacker drops its LUK, and each race gets five healed rounds.
  await a.cmd('@luk -98', 600);
  const measured = async (race) => {
    await b.cmd(`@set umi_race ${race}`, 600); await fresh(); await swing(1200);
    const sum = { total: 0, hits: 0 };
    for (let i = 0; i < 5; i++) { await fresh(); const x = await swing(1500); sum.total += x.total; sum.hits += x.hits; }
    return sum;
  };
  let plain = await measured(10); // Minotaurs
  let earth = await measured(16); // Earthlings
  const per = (x) => (x.hits ? x.total / x.hits : 0);
  // Damage varies from hit to hit; once in four runs the two averages came out close (90.6 and 108.6), so a close result is measured
  // once more, both races again, before it counts.
  if (!(per(earth) >= per(plain) * 1.4)) { plain = await measured(10); earth = await measured(16); }
  check(`Earthlings take double: ${per(plain).toFixed(1)} a hit as a Minotaur, ${per(earth).toFixed(1)} as an Earthling`, per(plain) > 0 && per(earth) >= per(plain) * 1.4); // 2x expected; hits vary
  await a.cmd('@pvpoff', 900);

  // 4. The Kind HolyUndeadFolk's Heal heals from 8 AM to 8 PM (Eastern) and hurts from 8 PM to 8 AM.
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }).format(new Date())) % 24;
  const night = hour >= 20 || hour < 8;
  await pick(a, 'The Kind HolyUndeadFolk'); await a.cmd('@jobchange 0', 900);
  await gmWarp(a.mc, a.charName, 'prt_fild08', 170, 370); await gmWarp(b.mc, b.charName, 'prt_fild08', 171, 370);
  await b.cmd('@heal 99999 0', 600); await b.cmd('@heal -200 0', 900); await a.cmd('@heal 0 999', 500);
  const hb = hpOf(b), bf = b.mc.buf.length;
  useSkill(a, 28, 3, b.aid);
  await sleep(2500);
  const ha = hpOf(b, bf);
  check(`HolyUndeadFolk's Heal at ${hour}:00 Eastern: HP ${hb} -> ${ha} (should ${night ? 'go down' : 'go up'})`, ha !== undefined && (night ? ha < hb : ha > hb));

  // 5. Earthlings: born carrying an Emperium; only they found guilds.
  const gname = `RcG${Date.now().toString(36).slice(-5)}`;
  f = b.mc.buf.length;
  await pick(b, 'Minotaurs'); await b.cmd(`@guild ${gname}x`, 1500);
  const refused = b.mc.buf.subarray(f).toString('latin1').includes('Only Earthlings can found a guild');
  check(`a Minotaur can't found a guild (${refused ? 'told' : 'NOT told'}; ${db(`SELECT COUNT(*) FROM guild WHERE name = '${gname}x'`)} made)`, refused && db(`SELECT COUNT(*) FROM guild WHERE name = '${gname}x'`) === '0');
  await pick(b, 'Earthlings'); await b.cmd(`@guild ${gname}`, 2500);
  check(`an Earthling founds a guild (${db(`SELECT COUNT(*) FROM guild WHERE name = '${gname}'`)} made)`, db(`SELECT COUNT(*) FROM guild WHERE name = '${gname}'`) === '1');
  const c = await tester('RcC', 0, { sex: 'F' }); // level 1
  await pick(c, 'Earthlings');
  c.mc.ws.close(); await sleep(1500);
  const back = await playWorld(SALEM, c.username, c.charName, { keepOpen: true, slot: c.slot, cookie: c.cookie });
  await sleep(3000);
  back.mc.ws.close(); await sleep(2500);
  check(`a new Earthling is born carrying an Emperium (${db(`SELECT IFNULL(SUM(amount), 0) FROM inventory WHERE char_id = ${c.cid} AND nameid = 714`)} in the bag)`, db(`SELECT IFNULL(SUM(amount), 0) FROM inventory WHERE char_id = ${c.cid} AND nameid = 714`) === '1');

  // 6. Ghost at Salem outside the Payon weapon shop: a level 10 Cloak. CHANGEEEPATCH (Salem, 2027-01-01): "Ghost should only cost 1
  //    token in character creation or else its 100 tokens" (~~1 Union Token~~); the charge is in the spend log before the race is given.
  await b.cmd('@item 1500001 100', 900);
  assert.equal(await gmWarp(b.mc, b.charName, 'payon', 141, 155), 'payon');
  const ghostLogged = () => +db(`SELECT COUNT(*) FROM umiro_token_spend WHERE char_id = ${b.cid} AND what = 'The Ghost race' AND tokens = 100`);
  const g0 = ghostLogged();
  // After the PvP rounds the tester can come to Payon fallen or before the town is drawn (Salem not in view, twice in ten runs): it is
  // brought back, and the warp and talk are tried once more.
  const buyGhost = () => talk(b.mc, 'Salem', ['Buy with Union Tokens', 'The Ghost race (100 tokens)', 'Become Ghost for 100 Union Tokens'], { timeout: 20000 });
  let g;
  try { g = await buyGhost(); } catch {
    await b.cmd('@alive', 600); await b.cmd('@pvpoff', 600);
    assert.equal(await gmWarp(b.mc, b.charName, 'payon', 141, 156), 'payon'); await sleep(1500);
    g = await buyGhost();
  }
  await sleep(1200);
  check(`Ghost bought for 100 Union Tokens: "${g.said.slice(-1)}", Cloak level ${skillLevelOf(b.mc.buf, 135)}, spend log ${g0} -> ${ghostLogged()}`, g.said.some((x) => x.startsWith('Done: you are Ghost')) && skillLevelOf(b.mc.buf, 135) === 10 && ghostLogged() === g0 + 1);

  // 7. Monsters above level 10 are 10x harder on Salem's and Loki's Servers (not on Athena's).
  const mobHp = (id) => Number(execFileSync('docker', ['exec', `umiro-umiro-${DEEP_WORLD}-1`, 'sh', '-c', `awk '/^  - Id: ${id}$/{f=1} f&&/^    Hp: /{print $2; exit}' db/re/mob_db.yml`]).toString().trim());
  const shown = async (id) => { const from = b.mc.buf.length; await b.cmd(`@mobinfo ${id}`, 1200); const m = b.mc.buf.subarray(from).toString('latin1').match(/HP:\s*([\d,]+)/); return m ? Number(m[1].replace(/,/g, '')) : undefined; };
  const orc = await shown(1023), poring = await shown(1002);
  check(`Orc Warrior (level 24) HP ${orc} on Salem's (the database says ${mobHp(1023)}: x10)`, orc === mobHp(1023) * 10);
  check(`Poring (level 1) HP ${poring} on Salem's (unchanged ${mobHp(1002)})`, poring === mobHp(1002));
  // Salem (2026-12-30): "Keep loki the same. Make emps in Salem 10x harder."
  const emp = await shown(1288);
  check(`Emperium HP ${emp} on Salem's (the database says ${mobHp(1288)}: x10)`, emp === mobHp(1288) * 10);
  check(`Emperium on Loki's left as it is (UMIRO_MOB_HARDER_EMPERIUM ${execFileSync('docker', ['exec', 'umiro-umiro-loki-1', 'sh', '-c', 'echo "${UMIRO_MOB_HARDER_EMPERIUM:-unset}"']).toString().trim()}; tests/e2e-loki-helpers.mjs reads its HP)`, execFileSync('docker', ['exec', 'umiro-umiro-loki-1', 'sh', '-c', 'echo "${UMIRO_MOB_HARDER_EMPERIUM:-unset}"']).toString().trim() === 'unset');
  const env = (svc) => execFileSync('docker', ['exec', svc, 'sh', '-c', 'echo "${UMIRO_MOB_HARDER:-unset}"']).toString().trim();
  check(`harder monsters: Loki ${env('umiro-umiro-loki-1')}, Athena ${env('umiro-umiro-odin-1')} and ${env('umiro-umiro-odinre-1')}`, env('umiro-umiro-loki-1') === '10' && env('umiro-umiro-odin-1') === 'unset' && env('umiro-umiro-odinre-1') === 'unset');
  const rule = (base) => db("SELECT IFNULL((SELECT value FROM mapreg WHERE varname = '$umi_race_rule'), 0)", base);
  // Athena's servers load the races too (19:34 UTC), with the powers only for characters playing Chapter 7, Episode 1
  // (tests/e2e-athena-races.mjs).
  check(`races are on: Salem ${rule(SALEM_DB)}, Loki ${rule('umiro_loki')}, Athena ${rule('umiro_odin')} and ${rule('umiro_odinre')}`, rule(SALEM_DB) === '1' && rule('umiro_loki') === '1' && rule('umiro_odin') === '1' && rule('umiro_odinre') === '1');
  db(`DELETE FROM guild WHERE name = '${gname}'`);
  a.mc.ws.close(); b.mc.ws.close();
  return ok;
}

// ---------------------------------------------------------------- race skills by class (Salem, 2026-12-31, BigPatch A)
// "these special skills ... acquired through picking a race; is only for first class" (Novice, Swordman, Mage, Archer, Acolyte, Thief,
// Merchant, Gunslinger, Ninja, TaeKwon, and the Baby versions); second, transcendent, third and fourth classes, rebirthed first classes
// and Super Novices lose them, keeping the stat bonuses; MerFolk and The Kind HolyUndeadFolk keep theirs in every class.
async function raceClassesPart() {
  let ok = true;
  const check = (label, cond) => { note('Race skills by class', `${cond ? 'ok' : 'WRONG'}: ${label}`); if (!cond) ok = false; };
  const pick = async (t, name) => {
    assert.equal(await gmWarp(t.mc, t.charName, 'umi_town', 138, 140), 'umi_town');
    await t.cmd('@item 1500001 100', 700);
    const r = await talk(t.mc, 'Union Mirror', [name, (o) => o.findIndex((x) => x.startsWith('Change to'))], { timeout: 40000 });
    await sleep(800);
    return r.said.some((x) => x.startsWith(`There you are: ${name}.`));
  };
  const FIRST = [[0, 'Novice'], [2, 'Mage'], [24, 'Gunslinger'], [25, 'Ninja'], [4046, 'TaeKwon'], [4025, 'Baby Mage']];
  const LATER = [[9, 'Wizard'], [7, 'Knight'], [23, 'Super Novice'], [4001, 'High Novice'], [4010, 'High Wizard'], [4047, 'Star Gladiator'],
    [4215, 'Rebellion'], [4055, 'Warlock'], [4054, 'Rune Knight'], [4252, 'Dragon Knight']];
  const t = await tester('RkA', 0, { sex: 'F' });
  await t.cmd('@blvl 98', 1200);
  const asJob = async (job) => { await t.cmd(`@jobchange ${job}`, 1400); };
  const levelAs = async (job, skill) => { const from = t.mc.buf.length; await asJob(job); await sleep(400); return skillInLastList(t.mc.buf, skill, from); };
  // The races whose skills stay with first classes, and one stat bonus each that every class keeps (ZC_COUPLESTATUS type, at least).
  const races = [['ChocolateBears', [288]], ['OnyxShadows', [271]], ['Dragons', [125], [13, 222]], ['Minotaurs', [5], [16, 123]],
    ['Dryads', [405], [17, 123]], ['GlacialFolk', [89]], ['The-FreshWater-RiverAquaPpl', [15]]];
  // CHANGEEEPATCH (Salem, 2027-01-01): "if they paid the 100 unionToken version like through union mirror and/or Salem's Shop? then even
  // if they transcend and or second class and or third class and or fourth class and or rebirth; they get and keep thsoe skills." A race
  // bought at the Mirror keeps its skills in every class; a race from the creation screen (no 100-token mark: umi_race_paid 0, set
  // straight here) keeps the first-class rule below.
  const KEPT = [[9, 'Wizard'], [4010, 'High Wizard'], [4055, 'Warlock'], [4252, 'Dragon Knight'], [4001, 'High Novice']];
  for (const [name, skills, stat] of races) {
    await asJob(2); // a Mage picks the race
    check(`${name} picked`, await pick(t, name));
    for (const [job, jobName] of KEPT) {
      const lv = [];
      for (const sk of skills) lv.push(await levelAs(job, sk));
      check(`${name} bought for 100, as ${jobName}: ${skills.map((sk, i) => `skill ${sk} level ${lv[i]}`).join(', ')} (kept)`, lv.every((x) => x > 0));
    }
    await asJob(2);
    await t.cmd('@set umi_race_paid 0', 700); // as if picked on the creation screen
    for (const [job, jobName] of [...FIRST, ...LATER]) {
      const from = t.mc.buf.length;
      const lv = [];
      for (const sk of skills) lv.push(await levelAs(job, sk));
      const first = FIRST.some(([j]) => j === job);
      // A class that learns the skill itself keeps its own (a Wizard's Storm Gust and Frost Diver, ...): @jobchange gives no skill points,
      // so a later class here knows none of its own skills and shows only what the race gives.
      const has = lv.every((x) => x > 0), none = lv.every((x) => !x);
      let line = `${name} as ${jobName}: ${skills.map((sk, i) => `skill ${sk} level ${lv[i]}`).join(', ')} (${first ? 'has them' : 'lost'})`;
      let good = first ? has : none;
      // the newest bonus the server sent (it sends one only when it changes, so a bonus that stays shows its last value)
      if (stat) { const v = statBonus(t.mc.buf, stat[0]); line += `, stat ${stat[0]} +${v} (kept)`; good = good && v >= stat[1]; }
      check(line, good);
    }
  }
  // Ghost from Salem outside the Payon weapon shop, for 100 tokens (CHANGEEEPATCH): the Cloak in every class; without the 100-token
  // mark (Ghost from the creation screen, 1 token), only for first classes.
  await asJob(2); await t.cmd('@item 1500001 100', 900);
  assert.equal(await gmWarp(t.mc, t.charName, 'payon', 141, 155), 'payon');
  const g = await talk(t.mc, 'Salem', ['Buy with Union Tokens', 'The Ghost race (100 tokens)', 'Become Ghost for 100 Union Tokens'], { timeout: 20000 });
  await sleep(1200);
  check(`Ghost bought (${g.said.slice(-1)})`, g.said.some((x) => x.startsWith('Done: you are Ghost')));
  for (const [job, jobName] of [[4025, 'Baby Mage'], [9, 'Wizard'], [2, 'Mage'], [4013, 'Assassin Cross']]) { // never the job it already has (no new skill list)
    const lv = await levelAs(job, 135);
    check(`Ghost bought for 100, as ${jobName}: Cloak level ${lv} (kept)`, lv === 10);
  }
  await t.cmd('@set umi_race_paid 0', 700); // as if Ghost came from the creation screen
  for (const [job, jobName] of [[4025, 'Baby Mage'], [9, 'Wizard'], [2, 'Mage'], [4013, 'Assassin Cross']]) {
    const lv = await levelAs(job, 135);
    const first = job === 2 || job === 4025;
    check(`Ghost from the creation screen, as ${jobName}: Cloak level ${lv} (${first ? 'has it' : 'lost'})`, first ? lv === 10 : !lv);
  }
  // Salem (2027-01-01): "if they change from one race to another; even after paying 100 tokens? then they lose whatever race they had
  // with their stats and skills": a Wizard who bought ChocolateBears (Land Protector) and then Minotaurs has Bash and no Land Protector.
  await asJob(9);
  check('ChocolateBears bought as a Wizard', await pick(t, 'ChocolateBears'));
  const lpBefore = skillInLastList(t.mc.buf, 288);
  check('Minotaurs bought next', await pick(t, 'Minotaurs'));
  const lpFrom = t.mc.buf.length; await asJob(4010); await sleep(400);
  const lp = skillInLastList(t.mc.buf, 288, lpFrom), bash = skillInLastList(t.mc.buf, 5, lpFrom);
  check(`a new race replaces the old: Land Protector ${lpBefore} -> ${lp}, Bash ${bash} (as a High Wizard)`, lpBefore > 0 && !lp && bash > 0);
  // MerFolk keep Water Ball and the Deluge around them in every class.
  await asJob(2);
  check('MerFolk picked', await pick(t, 'MerFolk'));
  for (const [job, jobName] of [...FIRST, ...LATER]) {
    const lv = await levelAs(job, 86);
    check(`MerFolk as ${jobName}: Water Ball level ${lv} (kept in every class)`, lv === 1);
  }
  const walk = (who, x, y) => who.mc.ws.send(Buffer.concat([u16(0x035f), Buffer.from([x >> 2, ((x & 3) << 6) | (y >> 4), (y & 0xf) << 4])]));
  const lays = async (job) => {
    await asJob(job);
    assert.equal(await gmWarp(t.mc, t.charName, 'prt_fild08', 200, 200), 'prt_fild08');
    await t.cmd('@heal 0 9999', 600);
    const from = t.mc.buf.length;
    for (const [x, y] of [[205, 200], [210, 200], [210, 205], [205, 205], [200, 205]]) { walk(t, x, y); await sleep(3200); }
    return unitsBy(t.mc.buf, t.aid, from).n;
  };
  for (const [job, jobName] of [[9, 'Wizard'], [4010, 'High Wizard'], [4055, 'Warlock'], [4252, 'Dragon Knight']]) {
    const n = await lays(job);
    check(`MerFolk as ${jobName}: ${n} Deluges laid while walking (kept)`, n > 0);
  }
  // The Kind HolyUndeadFolk keep Heal and Enchant Poison in every class too (Salem, 2026-12-31 05:24 UTC).
  await asJob(2);
  check('The Kind HolyUndeadFolk picked', await pick(t, 'The Kind HolyUndeadFolk'));
  for (const [job, jobName] of [...FIRST, ...LATER]) {
    const heal = await levelAs(job, 28);
    const ep = skillInLastList(t.mc.buf, 138);
    check(`The Kind HolyUndeadFolk as ${jobName}: Heal level ${heal}, Enchant Poison level ${ep} (kept in every class)`, heal === 3 && ep === 5);
  }
  // The walls: Fire Wall behind a FireHorse bought for 100 in every class (CHANGEEEPATCH); from the creation screen, first classes only.
  await asJob(2);
  check('FireHorses picked', await pick(t, 'The-Ppl-Of-The-NineTailed-FireHorses-huRRAHHH!!'));
  const firePaid = await lays(9);
  check(`FireHorses bought for 100, walking as a Wizard: ${firePaid} Fire Walls (kept)`, firePaid > 0);
  await asJob(2);
  await t.cmd('@set umi_race_paid 0', 700); // as if picked on the creation screen
  const fireMage = await lays(2);
  const fireWiz = await lays(9);
  check(`FireHorses from the creation screen, walking as a Mage: ${fireMage} Fire Walls; as a Wizard: ${fireWiz} (should be 0)`, fireMage > 0 && fireWiz === 0);
  await asJob(2);
  t.mc.ws.close();
  return ok;
}


// ---------------------------------------------------------------- Boss and bounty drops (Salem, 2026-12-31)
// "the bounty monster or boss drops the potions ... 25 at a time". Every boss and bounty calls F_UmiDropPotions from its death event
// (npc/salem/salem_payon_salem.txt). A test-only script, loaded with @loadnpc into the test server and never shipped, gives a Poring
// the same death event with 300 and with 50 potions; the tester kills it and the ground must show 12 stacks of 25, then 2.
async function dropsPart() {
  const t = await tester('Drp', 0);
  const container = 'umiro-umiro-salem-1';
  const file = (tag, name, n, x, y) => ['-\tscript\tUmiTestDrop' + tag + '\t-1,{', 'OnInit:', `\tmonster "prontera", ${x}, ${y}, "${name}", 1002, 1, "UmiTestDrop${tag}::OnDead";`, '\tend;',
    'OnDead:', `\tcallfunc "F_UmiDropPotions", ${n};`, '\tend;', '}', ''].join('\n');
  await t.cmd('@blvl 254', 900); await t.cmd('@allstats 99', 900);
  const results = [];
  const run = Date.now().toString(36); // a new NPC and file name each run (a loaded script stays until the server restarts)
  execFileSync('docker', ['exec', container, 'find', '/rathena/npc/custom/umiro', '-maxdepth', '1', '-name', 'zz_test_drop_*', '-delete']);
  // Far apart (the first test's stacks are out of sight of the second).
  for (const [label, name, want, x, y] of [['A', 'Drop Test A', 12, 150, 150], ['B', 'Drop Test B', 2, 150, 60]]) {
    assert.equal(await gmWarp(t.mc, t.charName, 'prontera', x - 2, y), 'prontera');
    await sleep(800);
    const from = t.mc.buf.length;
    await t.cmd(`@killmonster2`, 800);
    const spawnFrom = t.mc.buf.length;
    execFileSync('docker', ['exec', '-i', container, 'sh', '-c', `cat > /rathena/npc/custom/umiro/zz_test_drop_${label}${run}.txt`], { input: file(label + run, name, want * 25, x, y) });
    await t.cmd(`@loadnpc npc/custom/umiro/zz_test_drop_${label}${run}.txt`, 1500); // its OnInit brings the monster out
    let gid = findMob(t.mc.buf, name, spawnFrom);
    for (let i = 0; i < 10 && !gid; i++) { await sleep(500); gid = findMob(t.mc.buf, name, spawnFrom); }
    assert.ok(gid, `the ${name} came out`);
    const hitFrom = t.mc.buf.length;
    let stacks = [];
    for (let i = 0; i < 20 && stacks.length < want; i++) {
      attack(t, gid, true);
      await sleep(1000);
      stacks = [];
      for (let j = hitFrom; j + 21 <= t.mc.buf.length; j++) if (t.mc.buf.readUInt16LE(j) === 0x0add && t.mc.buf.readUInt32LE(j + 6) === 502) stacks.push(t.mc.buf.readUInt16LE(j + 19));
    }
    results.push(`${name}: ${stacks.length} stacks (${stacks.join(', ') || 'none'})`); console.log('[e2e] drops:', results.at(-1), 'dead:', t.mc.buf.indexOf(Buffer.from([0x80, 0x00]), hitFrom) >= 0);
    assert.equal(stacks.length, want, `${name}: ${want} stacks of Orange Potions`);
    assert.ok(stacks.every((n) => n === 25), `${name}: every stack is 25`);
    void from;
  }
  execFileSync('docker', ['exec', container, 'find', '/rathena/npc/custom/umiro', '-maxdepth', '1', '-name', 'zz_test_drop_*', '-delete']);
  note('Boss and bounty drops', results.join('; '));
  t.mc.ws.close();
  return true;
}

// ---------------------------------------------------------------- the Fallen WoE Wanderers (CHANGEEEPATCH, Salem, 2027-01-01)
// "this special wandere with 1 million health, to appear outside of WoE Castles ... just one of these wanderers walking around ...
// called: "Fallen WoE Wanderer"", and (01:34 UTC) "the WoE Wanderer should drop 1,000 orange potions in sets of 25 when beaten".
// Salem's Server only: one on each of the six castle guild maps, 1,000,000 health, 40 stacks of 25 Orange Potions, back after an hour
// (the test shortens the hour with $umiro_fallen_wait).
async function fallenPart() {
  if (DEEP_WORLD !== 'salem') { note('Fallen WoE Wanderers', `not on ${DEEP_WORLD} (Salem's Server only)`); return true; }
  const t = await tester('Fwa', 0);
  await t.cmd('@blvl 254', 900); await t.cmd('@allstats 99', 900);
  const MAPS = ['prt_gld', 'pay_gld', 'gef_fild13', 'alde_gld', 'aru_gld', 'sch_gld'];
  const seen = async () => { const f = t.mc.buf.length; await t.cmd('@mobsearch 31601', 1500); return t.mc.buf.toString('latin1', f).match(/\d+\[ *\d+: *\d+\] /g) || []; };
  const counts = [];
  for (const map of MAPS) {
    assert.equal(await gmWarp(t.mc, t.charName, map, 0, 0), map);
    counts.push(`${map} ${(await seen()).length}`);
  }
  note('Fallen WoE Wanderers', `one on each castle guild map: ${counts.join(', ')}`);
  assert.ok(counts.every((c) => c.endsWith(' 1')), `one Fallen WoE Wanderer per map: ${counts.join(', ')}`);
  const f = t.mc.buf.length; await t.cmd('@mobinfo 31601', 1200);
  const info = t.mc.buf.toString('latin1', f);
  const hp = Number((info.match(/HP:\s*([\d,]+)/) || [])[1]?.replace(/,/g, ''));
  assert.ok(info.includes('Fallen WoE Wanderer') && hp === 1000000, `named "Fallen WoE Wanderer" with 1,000,000 health: ${hp}`);
  // Beaten on prt_gld: the tester hits it (so the game knows who beat it), a Game Master's @killmonster2 ends it, and it drops 40 stacks.
  chat(t.mc, t.charName, '@set $umiro_fallen_wait 60'); await sleep(500);
  assert.equal(await gmWarp(t.mc, t.charName, 'prt_gld', 0, 0), 'prt_gld');
  const at = (await seen())[0].match(/\[ *(\d+): *(\d+)\]/);
  assert.equal(await gmWarp(t.mc, t.charName, 'prt_gld', Number(at[1]), Number(at[2])), 'prt_gld');
  await sleep(1200);
  let gid = findMob(t.mc.buf, 'Fallen WoE Wanderer');
  for (let i = 0; i < 10 && !gid; i++) { await sleep(500); gid = findMob(t.mc.buf, 'Fallen WoE Wanderer'); }
  assert.ok(gid, 'the Fallen WoE Wanderer is in view');
  let hit = { hits: 0 };
  for (let i = 0; i < 4 && !hit.hits; i++) { const from = t.mc.buf.length; attack(t, gid, true); await sleep(2500); stopAttack(t); await sleep(300); hit = hitDamage(t.mc.buf, t.aid, gid, from); }
  assert.ok(hit.hits > 0, 'the tester hit it');
  const dropFrom = t.mc.buf.length;
  await t.cmd('@killmonster2', 3000);
  const stacks = [];
  for (let j = dropFrom; j + 21 <= t.mc.buf.length; j++) if (t.mc.buf.readUInt16LE(j) === 0x0add && t.mc.buf.readUInt32LE(j + 6) === 502) stacks.push(t.mc.buf.readUInt16LE(j + 19));
  note('Fallen WoE Wanderers', `beaten: ${stacks.length} stacks of Orange Potions (${[...new Set(stacks)].join(', ')} each), ${stacks.reduce((a, b) => a + b, 0)} potions`);
  assert.equal(stacks.length, 40, 'it drops 40 stacks');
  assert.ok(stacks.every((n) => n === 25), 'every stack is 25 Orange Potions');
  // It comes back (an hour on the live server; a minute here): the every-minute check sees the map without it, then spawns it again.
  let back = 0;
  for (let i = 0; i < 20 && !back; i++) { await sleep(10000); back = (await seen()).length; }
  chat(t.mc, t.charName, '@set $umiro_fallen_wait 0'); await sleep(500);
  note('Fallen WoE Wanderers', `back on prt_gld after its wait: ${back}`);
  assert.equal(back, 1, 'the Fallen WoE Wanderer comes back');
  t.mc.ws.close();
  return true;
}

// ---------------------------------------------------------------- fast forwarded deletion (CHANGEEEPATCH, Salem, 2027-01-01)
// "Allow (only) user id 1 and user id 3 to "fast forward" a character's countdown to deletion ... deleted characters allows people to
// claim such names again; except gameMaster names." The game page does this on the character screen (client part 16): it asks the
// portal to end the countdown, then sends the game's own final delete. This part does the same over the character server.
async function charSession(cookie) {
  const typed = /tok-\d+-([A-Za-z0-9_]+)/.exec(cookie)[1];
  // Right after the last log-out the login server can still count the account as online (0x0081, code 8): wait and try again.
  let lc, accept;
  for (let i = 0; i < 8 && !accept; i++) {
    lc = await open(`salem:${SALEM.login}`, { cookie });
    lc.ws.send(Buffer.concat([Buffer.from([0x64, 0x00]), Buffer.from([55, 0, 0, 0]), str(typed, 24), str(PASSWORD, 24), Buffer.from([1])]));
    const answer = await waitFor(lc, (b) => (b.length >= 3 && b.readUInt16LE(0) === 0x0081 ? b : (b.length >= 4 && b.readUInt16LE(0) === 0x0ac4 && b.length >= b.readUInt16LE(2) ? b : undefined)), 15000, 'login');
    if (answer.readUInt16LE(0) === 0x0ac4) accept = answer; else { lc.ws.close(); await sleep(3000); }
  }
  assert.ok(accept, 'logged in again for the character screen');
  const aid = accept.readUInt32LE(8), id1 = accept.readUInt32LE(4), id2 = accept.readUInt32LE(12), sex = accept.readUInt8(46);
  lc.ws.close();
  const cc = await open(`salem:${SALEM.char}`, { cookie });
  const enter = Buffer.alloc(17); enter.writeUInt16LE(0x65, 0); enter.writeUInt32LE(aid, 2); enter.writeUInt32LE(id1, 6); enter.writeUInt32LE(id2, 10); enter.writeUInt8(sex, 16);
  cc.ws.send(enter);
  await waitFor(cc, (b) => b.length >= 4 && b.readUInt32LE(0) === aid, 15000, 'account id echo');
  await sleep(1500);
  return { cc, aid };
}
const packetAfter = (conn, op, from, len) => { for (let i = from; i + len <= conn.buf.length; i++) if (conn.buf.readUInt16LE(i) === op) return conn.buf.subarray(i, i + len); return undefined; };
async function fastDeletePart() {
  if (DEEP_WORLD !== 'salem') { note('Fast forwarded deletion', `checked on Salem's Server (the portal route is the same for every world)`); return true; }
  const post = (cookie, body) => api('/umiro/api/characters/fast-delete', { method: 'POST', body, origin: ORIGIN, cookie });
  // Someone else: refused, and the game page is told no.
  const other = `token=tok-${100000 + Math.floor(Math.random() * 800000)}-uFdOther`;
  await api('/umiro/api/account', { method: 'POST', body: { sex: 'F' }, origin: ORIGIN, cookie: other });
  assert.equal((await post(other, { world: 'salem', charId: 1 })).status, 403, 'only user ids 1 and 3');
  assert.equal((await api('/umiro/api/account', { cookie: other })).json.fastDelete, false, 'the game page offers it to no one else');
  // User id 3: a character, its deletion reserved over the character server as the Delete button does, fast forwarded, deleted.
  const three = 'token=tok-3-uSalem3';
  const made = await api('/umiro/api/account', { method: 'POST', body: { sex: 'F' }, origin: ORIGIN, cookie: three });
  assert.ok([200, 201].includes(made.status), `id 3's account: ${made.status}`);
  assert.equal((await api('/umiro/api/account', { cookie: three })).json.fastDelete, true, 'the game page offers it to user id 3');
  const aid3 = +sqlSalem(`SELECT account_id FROM login WHERE userid = '${made.json.username.replace(/'/g, '')}'`, 'umiro_login');
  sqlSalem(`DELETE FROM \`char\` WHERE account_id = ${aid3} AND name LIKE 'DpFd%'`); // a run that stopped halfway (test database only)
  const name = `DpFd${Date.now().toString(36).slice(-6)}`;
  const first = await playWorld(SALEM, made.json.username, name, { slot: null, cookie: three });
  const { cc } = await charSession(three);
  let from = cc.buf.length;
  const reserve = Buffer.alloc(6); reserve.writeUInt16LE(0x0827, 0); reserve.writeUInt32LE(first.cid, 2); cc.ws.send(reserve); // CH_DELETE_CHAR3_RESERVED
  const reserved = await waitFor(cc, () => packetAfter(cc, 0x0828, from, 14), 15000, 'deletion reserved');
  assert.equal(reserved.readUInt32LE(6), 1, 'the countdown started');
  const waiting = +sqlSalem(`SELECT CAST(delete_date AS SIGNED) - UNIX_TIMESTAMP() FROM \`char\` WHERE char_id = ${first.cid}`);
  assert.ok(waiting > 86000, `a 24-hour countdown (${waiting} s left)`);
  // Before the countdown is ended, the final delete is refused (the character server's own rule).
  from = cc.buf.length;
  const del = Buffer.alloc(12); del.writeUInt16LE(0x0829, 0); del.writeUInt32LE(first.cid, 2); cc.ws.send(del); // CH_DELETE_CHAR3, empty birthdate
  const early = await waitFor(cc, () => packetAfter(cc, 0x082a, from, 10), 15000, 'early delete answer');
  assert.notEqual(early.readUInt32LE(6), 1, 'not deleted while the countdown runs');
  const r = await post(three, { world: 'salem', charId: first.cid });
  assert.equal(r.status, 200, `fast forwarded: ${JSON.stringify(r.json)}`);
  assert.ok(+sqlSalem(`SELECT CAST(delete_date AS SIGNED) - UNIX_TIMESTAMP() FROM \`char\` WHERE char_id = ${first.cid}`) < 0, 'the countdown is over');
  from = cc.buf.length;
  cc.ws.send(del);
  const gone = await waitFor(cc, () => packetAfter(cc, 0x082a, from, 10), 15000, 'delete answer');
  assert.equal(gone.readUInt32LE(6), 1, 'deleted');
  assert.equal(+sqlSalem(`SELECT COUNT(*) FROM \`char\` WHERE char_id = ${first.cid}`), 0, 'the character is gone');
  cc.ws.close();
  // Its name is free again.
  const again = await playWorld(SALEM, made.json.username, name, { slot: null, cookie: three });
  assert.ok(again.cid && again.cid !== first.cid, 'the same name was taken again');
  sqlSalem(`DELETE FROM \`char\` WHERE char_id = ${again.cid}`); // tidy the test database
  // A Game Master name stays kept for everyone else.
  let refused = '';
  try { await playWorld(SALEM, (await api('/umiro/api/account', { cookie: other })).json.gameUsername, 'GameMaster', { slot: null, cookie: other }); } catch (e) { refused = String(e.message).slice(0, 80); }
  assert.match(refused, /refused/, 'a Game Master name is not free to take');
  note('Fast forwarded deletion', `user id 3: countdown ${waiting} s, refused early, fast forwarded and deleted; the name "${name}" taken again; "GameMaster" refused (${refused}); anyone else refused (403)`);
  return true;
}

const parts = { fallen: fallenPart, fastdelete: fastDeletePart, drops: dropsPart, start: startPart, tokens: tokensPart, tokens2: tokens2Part, quests: questPart, wilds: wildsPart, jobs: jobsPart, mounts: mountsPart, hidden: hiddenPart, woe: woePart, weather: weatherPart, classes: classesPart, skins: skinsPart, wanderers: wanderersPart, festival: festivalPart, treasure: treasurePart, today: todayPart, name: namePart, creation: creationPart, weapons: weaponsPart, teams: teamsPart, races: racesPart, raceclasses: raceClassesPart };
let allOk = true;
for (const name of ONLY) {
  const started = Date.now();
  try {
    const ok = await parts[name]();
    if (!ok) allOk = false;
    log(`${ok ? 'PASS' : 'FAIL'}: ${name} (${Math.round((Date.now() - started) / 1000)} s)`);
  } catch (e) {
    allOk = false;
    note(`${name} stopped`, String(e.stack || e.message).slice(0, 400));
  }
}
// Leave the shared boards as they were: the testers' quest points would fill the Quest Ranking's top 10.
try {
  execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', SALEM_DB, '-e',
    "DELETE q FROM umiro_qpoints q JOIN `char` c ON c.char_id = q.char_id WHERE c.name LIKE 'Dp%'"]);
} catch (e) { log(`could not clear the testers' quest points: ${e.message}`); }
log('---- summary');
for (const r of results) log(r);
process.exit(allOk ? 0 : 1);
