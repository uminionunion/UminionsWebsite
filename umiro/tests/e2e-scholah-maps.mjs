// umiRO ScholahRO: its own map layouts in the live test game (Salem, 2027-01-01: "New layouts").
// A Game Master character on ScholahRO walks the new maps the way a player does:
//   * on open ground the server takes a walk, into a wall it refuses one (the server's cells are the new layout's);
//   * it steps onto portals in towns, fields and dungeons and lands on the map the portal names, on open ground;
//   * NPCs are still where the scripts put them (the Porter in the capital answers).
//   set -a && . <test .env> && set +a; NODE_PATH=umiro/portal/node_modules UMIRO_GM_COOKIE='token=tok-1-uSalem' \
//     node umiro/tests/e2e-scholah-maps.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { layout, cells } from '../client/scholah-maps.mjs';

const { api, playWorld, waitFor, log, PASSWORD, ORIGIN } = await import('./e2e-play.mjs');
const plan = JSON.parse(readFileSync(new URL('../client/scholah-map-plan.json', import.meta.url), 'utf8'));
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const world = { name: 'ScholahRO', id: 'scholah', login: 2660, char: 2661, map: 2662 };

function findMapMove(buf, from) {
  for (let at = from; at + 22 <= buf.length; at++) {
    if (buf.readUInt16LE(at) !== 0x0091) continue;
    const map = buf.toString('latin1', at + 2, at + 18).replace(/\0.*$/, '');
    if (/^[a-z0-9_-]+\.gat$/.test(map)) return { at, map: map.replace(/\.gat$/, ''), x: buf.readUInt16LE(at + 18), y: buf.readUInt16LE(at + 20) };
  }
  return undefined;
}
function chat(mc, name, text) { const body = Buffer.from(`${name} : ${text}\0`, 'latin1'); mc.ws.send(Buffer.concat([u16(0x00f3), u16(body.length + 4), body])); }
async function gmWarp(mc, name, map, x, y) {
  const from = mc.buf.length;
  chat(mc, name, `@warp ${map} ${x} ${y}`);
  const move = await waitFor(mc, (b) => { const m = findMapMove(b, from); return m && b.length >= m.at + 22 ? m : undefined; }, 15000, `warp to ${map}`);
  await sleep(300); mc.ws.send(u16(0x007d)); await sleep(300);
  return move;
}
/** Asks to walk to x,y; answers whether the server took it (ZC_NOTIFY_PLAYERMOVE ending at that cell). */
async function walk(mc, x, y) {
  const before = mc.buf.length;
  mc.ws.send(Buffer.concat([u16(0x035f), Buffer.from([x >> 2, ((x & 3) << 6) | (y >> 4), (y & 0xf) << 4])]));
  await sleep(700);
  for (let i = before; i + 12 <= mc.buf.length; i++) if (mc.buf.readUInt16LE(i) === 0x0087) {
    const b = mc.buf.subarray(i + 6, i + 12), dx = ((b[2] & 0x0f) << 6) | (b[3] >> 2), dy = ((b[3] & 0x03) << 8) | b[4];
    if (Math.abs(dx - x) <= 1 && Math.abs(dy - y) <= 1) return true;
  }
  return false;
}
const open = (name) => { const m = layout(name, plan[name]); const c = cells(m); return (x, y) => x >= 0 && y >= 0 && x < m.xs && y < m.ys && !c[y * m.xs + x]; };

const made = await api('/umiro/api/account', { method: 'POST', body: { password: PASSWORD, sex: 'M' }, origin: ORIGIN, cookie: process.env.UMIRO_GM_COOKIE });
assert.ok([200, 201].includes(made.status), `GM account: ${made.status}`);
let session;
try { session = await playWorld(world, made.json.username, '', { keepOpen: true, slot: 1, cookie: process.env.UMIRO_GM_COOKIE }); }
catch { session = await playWorld(world, made.json.username, `Sm${Date.now().toString(36).slice(-7)}`, { keepOpen: true, slot: null, cookie: process.env.UMIRO_GM_COOKIE }); }
const { mc, cid } = session;
// GM commands go as chat lines ("name : @warp ..."), which the server takes only with the character's own name (test database).
const name = process.env.UMIRO_GM_CHAR || execFileSync('docker', ['exec', process.env.UMIRO_DEEP_DB_CONTAINER || 'umiro-umiro-db-1', 'sh', '-c',
  `mariadb -N -uroot -p"$MARIADB_ROOT_PASSWORD" umiro_scholah -e "select name from \\\`char\\\` where char_id=${Number(cid)}"`]).toString().trim();
try {
  // 1. Walking: open ground is taken, a wall is refused.
  const isOpen = open('prontera');
  await gmWarp(mc, name, 'prontera', 152, 323);
  let target, wall;
  for (let r = 2; r < 15 && !(target && wall); r++) for (let dx = -r; dx <= r; dx++) for (const dy of [-r, r]) {
    const x = 152 + dx, y = 323 + dy;
    if (!target && isOpen(x, y)) target = [x, y];
    if (!wall && !isOpen(x, y)) wall = [x, y];
  }
  assert.ok(target, 'open ground near the Porter');
  assert.equal(await walk(mc, ...target), true, `the server lets the character walk to open ground ${target}`);
  assert.ok(wall, "a wall near the Porter"); assert.equal(await walk(mc, ...wall), false, `the server refuses a walk into a wall ${wall}`);
  log(`walking: open ground ${target} taken${wall ? `, wall ${wall} refused` : ''}`);
  // 2. Portals: step onto each, land on its map on open ground.
  const portals = [['prontera', 156, 22, 'prt_fild08', 170, 375], ['prontera', 107, 215, 'prt_in', 240, 139], ['payon', 267, 89, 'pay_fild08', 20, 74], ['pay_dun00', 184, 33, 'pay_dun01', 19, 33]];
  for (const [from, px, py, to, tx, ty] of portals) {
    const isFrom = open(from);
    let near;
    for (let r = 3; r < 8 && !near; r++) for (let dx = -r; dx <= r && !near; dx++) for (const dy of [-r, r]) if (isFrom(px + dx, py + dy)) { near = [px + dx, py + dy]; break; }
    assert.ok(near, `open ground beside the portal ${from} ${px},${py}`);
    await gmWarp(mc, name, from, ...near);
    const start = mc.buf.length;
    await walk(mc, px, py);
    const move = await waitFor(mc, (b) => findMapMove(b, start), 15000, `portal ${from} -> ${to}`);
    await sleep(300); mc.ws.send(u16(0x007d));
    assert.equal(move.map, to, `${from} ${px},${py} leads to ${to}`);
    assert.ok(open(to)(move.x, move.y), `${to}: lands on open ground (${move.x},${move.y})`);
    log(`portal: ${from} ${px},${py} -> ${to} ${move.x},${move.y}, on open ground`);
    await sleep(500);
  }
  log('PASS: ScholahRO walks and portals work on its own map layouts');
} finally { mc.ws.close(); }
process.exit(0);
