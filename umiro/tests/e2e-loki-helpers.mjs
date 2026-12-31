// umiRO Loki: the town helpers (Salem, 2026-12-24): "Loki: no job changer, no warper, healer only in main cities, 3 a day".
// A new character on Loki goes to Prontera: a Healer stands there and heals 3 times that day, then says no; no Warper or job
// changer is in sight; a Healer stands in the other main cities and in no small town. Loki's log gets no new errors from it.
//   cd uminionswebsite && set -a && . <umiro .env> && set +a && NODE_PATH=umiro/portal/node_modules UMIRO_DEEP_DB_CONTAINER=<db container> node umiro/tests/e2e-loki-helpers.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const { api, playWorld, log, PASSWORD, ORIGIN } = await import('./e2e-play.mjs');
const { talk, chat, gmWarp } = await import('./e2e-salem-npcs.mjs');

const LOKI = { name: 'Loki', login: 2620, char: 2621, map: 2622 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
let failed = 0;
const check = (ok, line) => { log(`${ok ? 'PASS' : 'FAIL'}: ${line}`); if (!ok) failed++; };
const lokiErrors = () => Number(execFileSync('sh', ['-c', 'docker logs umiro-umiro-loki-1 2>&1 | grep -c "\\[Error\\]" || true'], { encoding: 'utf8' }).trim());

/** Every unit name shown since the last map change (NPCs come as 0x09ff with the name in the last 24 bytes). */
function namesInView(buf) {
  let start = 0;
  for (let at = 0; at + 22 <= buf.length; at++)
    if (buf.readUInt16LE(at) === 0x0091 && /^[a-z0-9_-]+\.gat$/.test(buf.toString('latin1', at + 2, at + 18).replace(/\0.*$/, ''))) start = at;
  const names = new Set();
  for (let at = start; at + 4 <= buf.length; at++) {
    if (buf.readUInt16LE(at) !== 0x09ff) continue;
    const len = buf.readUInt16LE(at + 2);
    if (len < 40 || len > 200 || at + len > buf.length) continue;
    names.add(buf.toString('latin1', at + len - 24, at + len).replace(/\0.*$/, '').split('#')[0]);
  }
  return [...names];
}

const before = lokiErrors();
const id = 100000 + Math.floor(Math.random() * 800000);
const cookie = `token=tok-${id}-uLk${id.toString(36)}`;
const made = await api('/umiro/api/account', { method: 'POST', body: { password: PASSWORD, sex: 'M' }, origin: ORIGIN, cookie });
assert.ok(made.json?.username, JSON.stringify(made.json));
// A Game Master only so it can go from town to town with @warp; the Healer counts a Game Master's heals like anyone's.
execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', 'umiro_login', '-e',
  `UPDATE login SET group_id = 99 WHERE userid = '${made.json.username.replace(/'/g, '')}'`]);
const asked = `Lk${Date.now().toString(36).slice(-6)}`;
const { mc, cid } = await playWorld(LOKI, made.json.username, asked, { keepOpen: true, slot: null, cookie });
// Loki names every character "AnonymousN" (Salem, 2026-12-27), and the game reads chat as "<name> : <text>", so the test talks under
// the name the server gave.
const name = execFileSync('docker', ['exec', '-e', `MYSQL_PWD=${process.env.UMIRO_DB_ROOT_PASSWORD}`, process.env.UMIRO_DEEP_DB_CONTAINER, 'mariadb', '-uroot', '-N', 'umiro_loki', '-e',
  `SELECT name FROM \`char\` WHERE char_id = ${Number(cid)}`], { encoding: 'utf8' }).trim() || asked;
const tick = setInterval(() => { if (mc.ws.readyState === 1) mc.ws.send(Buffer.concat([u16(0x0360), u32(Date.now())])); }, 10000);
try {
  assert.equal(await gmWarp(mc, name, 'prontera', 160, 190), 'prontera');
  await sleep(1500);
  const seen = namesInView(mc.buf);
  const helpers = seen.filter((n) => /warp|job (master|changer)|jobchange|teleport service/i.test(n));
  check(seen.includes('Healer') && !helpers.length, `Prontera: a Healer is in sight${helpers.length ? `, and so is ${helpers.join(', ')}` : ', and no Warper or job changer'} (${seen.length} names in sight)`);
  const said = [];
  for (let i = 0; i < 4; i++) {
    const r = await talk(mc, 'Healer', ['Heal me']).catch((e) => ({ said: [String(e.message)] }));
    said.push(r.said.filter((x) => x && x !== '[Healer]').join(' '));
  }
  check(/Heals left today: 2 of 3/.test(said[0]) && /Heals left today: 0 of 3/.test(said[2]) && /had your 3 heals today/.test(said[3]),
    `Healer: 3 heals a day on Loki: "${said[0].slice(-40)}" ... "${said[3]}"`);
  for (const [map, x, y, want] of [['geffen', 115, 75, true], ['payon', 179, 110, true], ['morocc', 153, 100, true], ['alberta', 30, 240, true], ['comodo', 190, 150, false], ['umbala', 100, 150, false]]) {
    assert.equal(await gmWarp(mc, name, map, x, y), map);
    await sleep(1500);
    const there = namesInView(mc.buf);
    check(there.includes('Healer') === want && !there.some((n) => /warp|job (master|changer)/i.test(n)), `${map}: ${there.includes('Healer') ? 'a Healer' : 'no Healer'} (expected ${want ? 'one' : 'none'}), no Warper or job changer`);
  }
  // Monsters above level 10 are 10x on Loki's (MiniPatchOneMore); the Emperium keeps its own HP (Salem, 2026-12-30: "Keep loki the same.").
  const dbHp = (id) => Number(execFileSync('docker', ['exec', 'umiro-umiro-loki-1', 'sh', '-c', `awk '/^  - Id: ${id}$/{f=1} f&&/^    Hp: /{print $2; exit}' db/re/mob_db.yml`], { encoding: 'utf8' }).trim());
  const shownHp = async (id) => { const from = mc.buf.length; chat(mc, name, `@mobinfo ${id}`); await sleep(1500); const m = mc.buf.subarray(from).toString('latin1').match(/HP:\s*([\d,]+)/); return m ? Number(m[1].replace(/,/g, '')) : undefined; };
  const empHp = await shownHp(1288), orcHp = await shownHp(1023);
  check(empHp === dbHp(1288), `Loki: the Emperium's HP ${empHp} is its own (${dbHp(1288)})`);
  check(orcHp === dbHp(1023) * 10, `Loki: an Orc Warrior (level 24) has ${orcHp} HP (10x ${dbHp(1023)})`);
} finally {
  clearInterval(tick);
  mc.ws.close();
}
await sleep(1000);
const after = lokiErrors();
check(after === before, `Loki's log: ${after - before} new [Error] lines while testing`);
log(failed ? `${failed} check(s) FAILED` : 'all Loki helper checks passed');
process.exit(failed ? 1 : 0);
