// umiRO portal (umiro/README.md): the one small Node service between the Uminion website and the two game worlds.
//   GET  /umiro/api/health   -> "ok" (Docker health check)
//   GET  /umiro/api/status   -> the three worlds (online or not, players on, each world's War of Emperium window) (public)
//   GET  /umiro/api/account  -> the signed-in Uminion member's game account name, if they have one
//   POST /umiro/api/account  -> make sure the member's game account exists  { sex }   (there is no game password any more)
//   POST /umiro/api/login    -> check a Uminion username and password before the game logs in  { username, password }
//   POST /umiro/api/session-login -> the member already signed in to Uminion logs in to the game without typing it again (Salem, 2026-12-27)
//   POST /umiro/api/athena/episode -> play an earlier episode of Athena's Server  { step }  (0 = the newest; Salem, 2026-12-27)
//   POST /umiro/api/athena/revive  -> bring back a character that died on Athena's last episode, for 100 Union Tokens  { charId }
//   GET  /umiro/api/skulls?world=salem -> names of players on Salem's Server with a red skull now (the game page draws it) (public)
//   WS   /umiro/ws/<world>:<port>  -> WebSocket <-> TCP bridge for the browser game client (roBrowser), allow-listed
// Who is signed in is asked of the uHub API (/api/auth/me) with the member's own Uminion login cookie, so this service needs
// no copy of the website's secrets.
// One login for the site and the game (Salem, Dec 25: "It should be same account as uhub. So same username and password"): the
// game's login screen takes the Uminion username and password. The bridge reads them from the game's login message, checks them
// with the uHub API's own login (/api/auth/login, which also counts wrong passwords and locks after 5), and only then passes the
// login on to rAthena with the game account's own random key in place of the password. rAthena stores only the MD5 of that key
// (its own format); the Uminion password is never stored or logged here. A member's game account is made the first time they
// log in to the game, so signing up on the website is all it takes.
import http from 'node:http';
import net from 'node:net';
import { createHash, randomBytes } from 'node:crypto';
import { WebSocketServer } from 'ws';
import mysql from 'mysql2/promise';
import {
  WORLDS, buildTargetMap, wsTargetFromPath, gameUsernameFor, checkGamePassword, readTokenCookie, woeStatus, woeScheduleFor, parseIdList, episodeFromMapreg, episodeStepName,
  pvpStatus, athenaUnlocks, athenaStepName, ATHENA_UNLOCKS, ATHENA_READY_STEPS, ATHENA_LAST_STEP, ATHENA_RENEWAL_STEP, ANON_PREFIX, rewriteMakeCharName,
  LOGIN_PORTS, LOGIN_CLIENT_PACKETS, readLoginPacket, rewriteLoginPacket, refuseLoginPacket, newGameKey,
} from './lib.mjs';

const env = process.env;
export const config = {
  port: Number(env.PORT || 2600),
  uhubApi: String(env.UHUB_API_URL || 'http://uhub-api:4001').replace(/\/$/, ''),
  db: { host: env.DB_HOST || 'umiro-db', port: Number(env.DB_PORT || 2606), user: env.DB_USER || 'umiro', password: env.DB_PASSWORD || '', loginDb: env.LOGIN_DB || 'umiro_login' },
  worldDb: { odin: env.ODIN_DB || 'umiro_odin', loki: env.LOKI_DB || 'umiro_loki', salem: env.SALEM_DB || 'umiro_salem' },
  hosts: { odin: env.ODIN_HOST || 'umiro-odin', loki: env.LOKI_HOST || 'umiro-loki', salem: env.SALEM_HOST || 'umiro-salem' },
  // Browsers may open the game bridge only from these pages (blocks other websites from using it).
  allowedOrigins: String(env.ALLOWED_ORIGINS || 'https://uminion.com,https://www.uminion.com').split(',').map(s => s.trim()).filter(Boolean),
  requireMemberForGame: String(env.REQUIRE_UMINION_LOGIN_FOR_GAME || 'yes') !== 'no',
  gmUminionIds: parseIdList(env.GM_UMINION_USER_IDS, [1]),
  adminUminionId: Number(env.UMIRO_ADMIN_UMINION_USER_ID || 1), // Admin Hub → umiRO (Salem: user id 1)
  // Athena's Server opens its next step by itself once that step's count of people online at once is reached (README "Athena's
  // Server: opening steps automatically"). Off (0) until Salem turns it on; then only steps in ATHENA_READY_STEPS open by themselves.
  athenaAutoOpen: env.UMIRO_ATHENA_AUTO_OPEN === '1',
  // Classic (prere) or renewal rules on Athena's Server; renewal steps (ATHENA_RENEWAL_STEP on) open only under renewal rules.
  athenaMode: env.UMIRO_ATHENA_MODE === 'renewal' ? 'renewal' : 'prere',
  maxSocketsPerMember: Number(env.MAX_SOCKETS_PER_MEMBER || 8),
  // After /umiro/api/login says yes, the game's own login message may follow within this time (for Uminion names and passwords
  // too long for the game's 23-character boxes).
  loginTicketMs: Number(env.LOGIN_TICKET_MS || 120_000),
  // Salem (2026-12-27): logged out after 6 hours with no input (the game's keep-alive messages don't count); they can log back in.
  idleLogoutMs: Number(env.UMIRO_IDLE_LOGOUT_MS || 6 * 3600_000),
};

let pool = null;
export function db() {
  if (!pool) pool = mysql.createPool({ host: config.db.host, port: config.db.port, user: config.db.user, password: config.db.password, connectionLimit: 5, waitForConnections: true });
  return pool;
}
const loginTable = name => `\`${config.db.loginDb.replace(/`/g, '')}\`.\`${name}\``;

/** The link between a Uminion member and their one game account (both worlds share it). Made on first use. */
export async function ensureLinkTable() {
  await db().query(`CREATE TABLE IF NOT EXISTS ${loginTable('umiro_links')} (
    uminion_user_id INT UNSIGNED NOT NULL PRIMARY KEY,
    account_id INT UNSIGNED NOT NULL UNIQUE,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    password_changed_at DATETIME NULL
  ) ENGINE=InnoDB`);
  // Round 152: the game account's own key (20 random letters and digits), sent to rAthena in place of a password once the
  // Uminion login has been checked. rAthena keeps only its MD5. NULL = an account from before (its old game password stops
  // working the first time its member logs in with the Uminion password).
  await db().query(`ALTER TABLE ${loginTable('umiro_links')} ADD COLUMN IF NOT EXISTS game_key VARCHAR(24) NULL`);
}

// ---------------------------------------------------------------- who is signed in
const memberCache = new Map(); // sha256(token) -> { at, member }
export async function memberFromRequest(req) {
  const token = readTokenCookie(req.headers.cookie);
  if (!token) return { status: 401 };
  const key = createHash('sha256').update(token).digest('hex');
  const hit = memberCache.get(key);
  if (hit && Date.now() - hit.at < 30_000) return hit.result;
  let result;
  try {
    const headers = { cookie: `token=${token}`, accept: 'application/json' };
    if (req.headers['x-forwarded-for']) headers['x-forwarded-for'] = String(req.headers['x-forwarded-for']);
    const res = await fetch(`${config.uhubApi}/api/auth/me`, { headers, signal: AbortSignal.timeout(5000) });
    if (res.status === 200) {
      const me = await res.json();
      result = Number.isInteger(Number(me?.id)) && me.id > 0 ? { status: 200, member: { id: Number(me.id), username: String(me.username || '') } } : { status: 401 };
    } else result = { status: res.status === 403 ? 403 : 401 };
  } catch {
    result = { status: 503 };
  }
  if (result.status !== 503) memberCache.set(key, { at: Date.now(), result });
  if (memberCache.size > 5000) memberCache.delete(memberCache.keys().next().value);
  return result;
}

// ---------------------------------------------------------------- skin tone from the creation screen
/** Only Salem has skin tones (12 of them, 0 to 11 = body palettes 100 to 111). The character must be this member's, offline (still
 *  on the character screen, so the map server can't save over it) and still level 1 with no tone yet (only just made). */
export async function setCreationSkin(memberId, body) {
  const tone = Number(body?.tone);
  const name = typeof body?.name === 'string' ? body.name : '';
  // ~~Salem only~~ Salem (2026-12-27, CCC.1): skin tones on every world's creation screen.
  if (!['odin', 'loki', 'salem'].includes(body?.world)) return { status: 400, body: { error: 'Which world?' } };
  if (!Number.isInteger(tone) || tone < 0 || tone > 11) return { status: 400, body: { error: 'Pick one of the 12 skin tones.' } };
  if (!name || name.length > 23) return { status: 400, body: { error: 'Which character?' } };
  const account = await findAccount(memberId);
  if (!account) return { status: 404, body: { error: 'Make your umiRO account first.' } };
  const table = `\`${config.worldDb[body.world].replace(/`/g, '')}\`.\`char\``;
  const [done] = await db().query(
    `UPDATE ${table} SET clothes_color = ? WHERE account_id = ? AND name = ? AND online = 0 AND base_level = 1 AND clothes_color = 0`,
    [100 + tone, account.account_id, name]);
  if (!done.affectedRows) return { status: 409, body: { error: body.world === 'salem' ? 'That character already has its look. Change it at the Union Mirror in Union Town.' : 'That character already has its look.' } };
  return { status: 200, body: { ok: true, tone, clothesColor: 100 + tone } };
}

// ---------------------------------------------------------------- accounts
export async function findAccount(memberId) {
  const [rows] = await db().query(
    `SELECT l.account_id, l.userid, l.state, k.game_key FROM ${loginTable('umiro_links')} k JOIN ${loginTable('login')} l ON l.account_id = k.account_id WHERE k.uminion_user_id = ?`,
    [memberId]);
  return rows[0] || null;
}

/** Makes sure the member's game account exists and has its own key, and returns { created, username, accountId, key }. Many
 *  members signing up at the same moment made MariaDB give up some transactions as deadlocks (the "FOR UPDATE" on a link row
 *  that doesn't exist yet locks a gap; found by umiro/tests/e2e-load.mjs, round 150). So this portal does it one member at a
 *  time (a few milliseconds each), and a deadlock that still happens (say, a second portal) is tried again, up to 6 times. */
let accountTurn = Promise.resolve();
export function ensureAccount(member, sex = 'M') {
  const mine = accountTurn.then(() => ensureAccountRetrying(member, sex));
  accountTurn = mine.catch(() => {});
  return mine;
}
async function ensureAccountRetrying(member, sex) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await ensureAccountOnce(member, sex);
    } catch (error) {
      const retry = error?.code === 'ER_LOCK_DEADLOCK' || error?.code === 'ER_LOCK_WAIT_TIMEOUT';
      if (!retry || attempt >= 6) throw error;
      await new Promise(r => setTimeout(r, 15 * attempt + Math.floor(Math.random() * 40)));
    }
  }
}
async function ensureAccountOnce(member, sex) {
  const conn = await db().getConnection();
  try {
    await conn.beginTransaction();
    const [links] = await conn.query(`SELECT account_id, game_key FROM ${loginTable('umiro_links')} WHERE uminion_user_id = ? FOR UPDATE`, [member.id]);
    const groupId = config.gmUminionIds.includes(member.id) ? 99 : 0;
    if (links[0]) {
      let key = links[0].game_key;
      if (!key) {
        key = newGameKey(randomBytes);
        await conn.query(`UPDATE ${loginTable('umiro_links')} SET game_key = ?, password_changed_at = NOW() WHERE uminion_user_id = ?`, [key, member.id]);
      }
      // The key's MD5 every time (cheap), so a password a Game Master set by hand can't let anyone past the Uminion check.
      await conn.query(`UPDATE ${loginTable('login')} SET user_pass = MD5(?), group_id = GREATEST(group_id, ?) WHERE account_id = ?`, [key, groupId, links[0].account_id]);
      const [rows] = await conn.query(`SELECT userid FROM ${loginTable('login')} WHERE account_id = ?`, [links[0].account_id]);
      await conn.commit();
      return { created: false, username: rows[0]?.userid, accountId: links[0].account_id, key };
    }
    // A free game name: the Uminion name, or the Uminion name with a number when it is taken (names ignore letter case).
    let username = null;
    for (let n = 0; n < 50 && !username; n++) {
      const candidate = gameUsernameFor(member.username, n === 0 ? '' : String(n + 1));
      const [taken] = await conn.query(`SELECT 1 FROM ${loginTable('login')} WHERE LOWER(userid) = LOWER(?) LIMIT 1`, [candidate]);
      if (!taken[0]) username = candidate;
    }
    if (!username) throw new Error('no free game name');
    const key = newGameKey(randomBytes);
    // email a@a.com = rAthena's "no e-mail" value: the Uminion account's e-mail is never copied into the game database.
    const [ins] = await conn.query(
      `INSERT INTO ${loginTable('login')} (userid, user_pass, sex, email, group_id) VALUES (?, MD5(?), ?, 'a@a.com', ?)`,
      [username, key, sex === 'F' ? 'F' : 'M', groupId]);
    await conn.query(`INSERT INTO ${loginTable('umiro_links')} (uminion_user_id, account_id, game_key) VALUES (?, ?, ?)`, [member.id, ins.insertId, key]);
    await conn.commit();
    return { created: true, username, accountId: ins.insertId, key };
  } catch (error) {
    await conn.rollback().catch(() => {});
    throw error;
  } finally {
    conn.release();
  }
}
/** ~~createOrResetAccount(member, password, sex)~~ (rounds 1 to 151: a separate game password). Kept as a name for old callers. */
export const createOrResetAccount = (member, _password, sex) => ensureAccount(member, sex);

// ---------------------------------------------------------------- the Uminion login check
/** Asks the uHub API whether this Uminion username and password are right: its own login route, so its lock after 5 wrong
 *  passwords and its bans count here too. The player's own address goes along (X-Forwarded-For), so the lock counts them and not
 *  this portal. Answers { status, member } (status 200 = right; 401 wrong; 429 locked; 403 banned; 503 no answer). The login
 *  cookie the uHub API sends back is thrown away. */
export async function checkUminionLogin(name, password, forwardedFor) {
  if (!name || !password) return { status: 401 };
  try {
    const headers = { 'content-type': 'application/json', accept: 'application/json' };
    if (forwardedFor) headers['x-forwarded-for'] = String(forwardedFor);
    const res = await fetch(`${config.uhubApi}/api/auth/login`, { method: 'POST', headers, body: JSON.stringify({ username: name, password }), signal: AbortSignal.timeout(8000) });
    const body = await res.json().catch(() => ({}));
    if (res.status === 200 && Number(body?.id) > 0) return { status: 200, member: { id: Number(body.id), username: String(body.username || name) } };
    return { status: [401, 403, 429].includes(res.status) ? res.status : (res.status >= 500 ? 503 : 401) };
  } catch {
    return { status: 503 };
  }
}
const loginTickets = new Map(); // member id -> time /umiro/api/login said yes
function takeTicket(memberId) {
  const at = loginTickets.get(memberId);
  if (!at) return false;
  loginTickets.delete(memberId);
  return Date.now() - at < config.loginTicketMs;
}

// ---------------------------------------------------------------- world status
function tcpOpen(host, port, timeoutMs = 1500) {
  return new Promise(resolve => {
    const socket = net.connect({ host, port });
    const done = ok => { socket.destroy(); resolve(ok); };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}
let statusCache = { at: 0, value: null };
export async function worldStatus() {
  if (statusCache.value && Date.now() - statusCache.at < 15_000) return statusCache.value;
  const worlds = await Promise.all(WORLDS.map(async w => {
    const host = config.hosts[w.id];
    const [login, char, map] = await Promise.all([tcpOpen(host, w.loginPort), tcpOpen(host, w.charPort), tcpOpen(host, w.mapPort)]);
    let players = null;
    try {
      const [rows] = await db().query(`SELECT COUNT(*) AS n FROM \`${config.worldDb[w.id].replace(/`/g, '')}\`.\`char\` WHERE online = 1`);
      players = Number(rows[0]?.n ?? 0);
    } catch { /* world database not ready yet */ }
    let episode = w.episode;
    let woe = woeStatus(new Date(), woeScheduleFor(w));
    let step = 11;
    let pvpExtra = {};
    if (w.id === 'salem') {
      // A Game Master can force today's field PvP on or off at the Field Watch (salem_wanderers.txt): the light follows it.
      try {
        const [rows] = await db().query(`SELECT varname, value FROM \`${config.worldDb[w.id].replace(/`/g, '')}\`.mapreg WHERE varname IN ('$umi_pvp_force', '$umi_pvp_force_day') AND \`index\` = 0`);
        const get = n => Number((rows.find(r => r.varname === n) || {}).value || 0);
        pvpExtra = { force: get('$umi_pvp_force'), forceDay: get('$umi_pvp_force_day') };
      } catch { /* not ready yet */ }
    }
    if (w.episodeSwitch) {
      // Odin's live step and whether its War of Emperium has opened yet (umiro_episode_gate.txt keeps them in mapreg).
      try {
        const [rows] = await db().query(`SELECT varname, value FROM \`${config.worldDb[w.id].replace(/`/g, '')}\`.mapreg WHERE varname IN ('$umi_episode', '$umi_chapter', '$umi_episode_woe') AND \`index\` = 0`);
        const ep = episodeFromMapreg(rows);
        episode = ep.name;
        step = ep.step;
        if (!ep.woeOpen) woe = { ...woeStatus(new Date(), []), opensAt: episodeStepName(ep.woeStep) };
      } catch { /* world database not ready yet: show the start */ }
    }
    const pvp = pvpStatus(w.id, new Date(), { step, ...pvpExtra });
    const unlocks = w.episodeSwitch ? athenaUnlocks(step, players, athenaReached) : undefined;
    return { id: w.id, name: w.name, episode, step, rates: w.rates, mode: w.mode, online: login && char && map, players, woe, pvp, unlocks };
  }));
  const value = { worlds, woe: woeStatus(new Date()), checkedAt: new Date().toISOString() };
  statusCache = { at: Date.now(), value };
  return value;
}

// ---------------------------------------------------------------- Admin Hub: health, uptime and the log (Salem, 2026-12-27)
// "when a logged in user id 1 admin is logged in, in their admin hub button, they can see ... the logs for umiRO and how many people are
// online for each server; and any health reports and analytics involving the server being online and any issues with it."
// Every minute the portal writes each world's state (up or down, players online) to umiro_health (kept 30 days), and notes changes and
// problems in umiro_events (kept 30 days): a world going down or coming back, refused game logins, failed game connections, errors.
// GET /umiro/api/admin (account 1) reads both.
const startedAt = Date.now();
export const openBridges = { odin: 0, loki: 0, salem: 0 };
export const counters = { logins: 0, loginsRefused: 0, bridgeErrors: 0 };
const LOGIN_REFUSALS = { 1: 'wrong name or password', 3: 'could not be checked', 6: 'locked for a while' };
const recentEvents = []; // the last 200 events, kept in memory too, for when the database isn't answering
let healthTables = false;
export async function ensureHealthTables() {
  await db().query(`CREATE TABLE IF NOT EXISTS ${loginTable('umiro_health')} (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, at DATETIME NOT NULL, world VARCHAR(10) NOT NULL,
    online TINYINT NOT NULL, players INT NULL, KEY at_world (at, world)) ENGINE=InnoDB`);
  await db().query(`CREATE TABLE IF NOT EXISTS ${loginTable('umiro_events')} (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, at DATETIME NOT NULL, level VARCHAR(8) NOT NULL, world VARCHAR(10) NULL,
    message VARCHAR(300) NOT NULL, KEY at (at)) ENGINE=InnoDB`);
  // Athena's unlocks (Salem, 2026-12-27): the first time each step's count of people online at once is reached. Kept forever.
  await db().query(`CREATE TABLE IF NOT EXISTS ${loginTable('umiro_milestones')} (
    world VARCHAR(10) NOT NULL, step INT NOT NULL, need INT NOT NULL, players INT NOT NULL, reached_at DATETIME NOT NULL,
    PRIMARY KEY (world, step)) ENGINE=InnoDB`);
  // The Admin Hub's "Open" button leaves a request in Athena's own database; the world's episode switch (umiro_episode_gate.txt)
  // checks it every minute and opens the step itself, with its usual announcement.
  await db().query(`CREATE TABLE IF NOT EXISTS \`${config.worldDb.odin.replace(/`/g, '')}\`.umiro_requests (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, step INT NOT NULL, made_at DATETIME NOT NULL, done_at DATETIME NULL) ENGINE=InnoDB`);
  // Loki's Server: each member's own Anonymous number (Salem, 2026-12-27), given the first time they make a character there.
  await db().query(`CREATE TABLE IF NOT EXISTS ${loginTable('umiro_anon')} (
    n INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, uminion_user_id INT UNSIGNED NOT NULL UNIQUE, made_at DATETIME NOT NULL) ENGINE=InnoDB`);
  healthTables = true;
  await loadAthenaReached();
}
export let athenaReached = [];
async function loadAthenaReached() {
  try {
    const [rows] = await db().query(`SELECT step FROM ${loginTable('umiro_milestones')} WHERE world = 'odin'`);
    athenaReached = rows.map(r => Number(r.step));
  } catch { /* next minute */ }
}
/** "AnonymousN" for a member: their number for good, made the first time (Loki's Server). */
export async function anonymousName(memberId) {
  await db().query(`INSERT IGNORE INTO ${loginTable('umiro_anon')} (uminion_user_id, made_at) VALUES (?, UTC_TIMESTAMP())`, [memberId]);
  const [[row]] = await db().query(`SELECT n FROM ${loginTable('umiro_anon')} WHERE uminion_user_id = ?`, [memberId]);
  return `${ANON_PREFIX}${row.n}`;
}
/** Notes the first time Athena's next step's count is reached (the dot stays green even if fewer people are on later). */
async function noteAthenaMilestone(odin) {
  if (!healthTables || !odin?.unlocks || !Number.isFinite(odin.players)) return;
  for (const u of ATHENA_UNLOCKS) {
    if (u.step <= odin.step || athenaReached.includes(u.step) || odin.players < u.need) continue;
    try {
      const [r] = await db().query(`INSERT IGNORE INTO ${loginTable('umiro_milestones')} (world, step, need, players, reached_at) VALUES ('odin', ?, ?, ?, UTC_TIMESTAMP())`, [u.step, u.need, odin.players]);
      athenaReached.push(u.step);
      if (r.affectedRows) await logEvent('info', 'odin', `Athena's Server reached ${u.need} people online at once (${odin.players}): ${athenaStepName(u.step)} can be opened from the Admin Hub.`);
      if (r.affectedRows && config.athenaAutoOpen && ATHENA_READY_STEPS.includes(u.step) && odin.unlocks.next[0]?.step === u.step) {
        await askAthenaStep(u.step, 'automatic opening (UMIRO_ATHENA_AUTO_OPEN=1)');
      }
    } catch { /* next minute */ }
    break; // one step at a time
  }
}
export async function logEvent(level, world, message) {
  const row = { at: new Date().toISOString(), level, world: world || null, message: String(message).slice(0, 300) };
  recentEvents.unshift(row);
  if (recentEvents.length > 200) recentEvents.length = 200;
  if (!healthTables) return;
  try { await db().query(`INSERT INTO ${loginTable('umiro_events')} (at, level, world, message) VALUES (UTC_TIMESTAMP(), ?, ?, ?)`, [row.level, row.world, row.message]); } catch { /* kept in memory */ }
}
const lastOnline = {};
let samples = 0;
export async function sampleHealth() {
  const status = await worldStatus();
  for (const w of status.worlds) {
    if (lastOnline[w.id] !== undefined && lastOnline[w.id] !== w.online) {
      await logEvent(w.online ? 'info' : 'error', w.id, w.online ? `${w.name} is back online.` : `${w.name} went offline (its login, character or map server isn't answering).`);
    }
    lastOnline[w.id] = w.online;
    if (w.id === 'odin') await noteAthenaMilestone(w);
    if (healthTables) {
      try { await db().query(`INSERT INTO ${loginTable('umiro_health')} (at, world, online, players) VALUES (UTC_TIMESTAMP(), ?, ?, ?)`, [w.id, w.online ? 1 : 0, w.players]); } catch { /* next minute */ }
    }
  }
  if (healthTables && ++samples % 60 === 1) {
    try {
      await db().query(`DELETE FROM ${loginTable('umiro_health')} WHERE at < UTC_TIMESTAMP() - INTERVAL 30 DAY`);
      await db().query(`DELETE FROM ${loginTable('umiro_events')} WHERE at < UTC_TIMESTAMP() - INTERVAL 30 DAY`);
    } catch { /* next hour */ }
  }
}
const utc = (v) => (v instanceof Date ? v.toISOString() : `${String(v).replace(' ', 'T')}Z`);
export async function adminReport() {
  const status = await worldStatus();
  const worlds = [];
  for (const w of status.worlds) {
    const row = { ...w, connections: openBridges[w.id] || 0, characters: null, uptime24h: null, uptime7d: null, peakPlayers24h: null, lastDown: null };
    try {
      const [[c]] = await db().query(`SELECT COUNT(*) AS n FROM \`${config.worldDb[w.id].replace(/`/g, '')}\`.\`char\``);
      row.characters = Number(c?.n ?? 0);
    } catch { /* world database not ready */ }
    if (healthTables) {
      try {
        const [[d]] = await db().query(`SELECT AVG(online) AS up, MAX(players) AS peak FROM ${loginTable('umiro_health')} WHERE world = ? AND at >= UTC_TIMESTAMP() - INTERVAL 1 DAY`, [w.id]);
        const [[wk]] = await db().query(`SELECT AVG(online) AS up FROM ${loginTable('umiro_health')} WHERE world = ? AND at >= UTC_TIMESTAMP() - INTERVAL 7 DAY`, [w.id]);
        const [[down]] = await db().query(`SELECT MAX(at) AS at FROM ${loginTable('umiro_health')} WHERE world = ? AND online = 0`, [w.id]);
        row.uptime24h = d?.up === null || d?.up === undefined ? null : Math.round(Number(d.up) * 1000) / 10;
        row.uptime7d = wk?.up === null || wk?.up === undefined ? null : Math.round(Number(wk.up) * 1000) / 10;
        row.peakPlayers24h = d?.peak === null || d?.peak === undefined ? null : Number(d.peak);
        row.lastDown = down?.at ? utc(down.at) : null;
      } catch { /* no history yet */ }
    }
    worlds.push(row);
  }
  let accounts = null;
  try { const [[a]] = await db().query(`SELECT COUNT(*) AS n FROM ${loginTable('umiro_links')}`); accounts = Number(a?.n ?? 0); } catch { /* not ready */ }
  let history = [];
  let events = recentEvents.slice(0, 100);
  if (healthTables) {
    try {
      const [rows] = await db().query(`SELECT DATE_FORMAT(at, '%Y-%m-%d %H:00:00') AS hour, world, ROUND(AVG(online) * 100) AS up, MAX(players) AS players
        FROM ${loginTable('umiro_health')} WHERE at >= UTC_TIMESTAMP() - INTERVAL 1 DAY GROUP BY hour, world ORDER BY hour`);
      history = rows.map(r => ({ hour: utc(r.hour), world: r.world, up: Number(r.up), players: r.players === null ? null : Number(r.players) }));
      const [ev] = await db().query(`SELECT at, level, world, message FROM ${loginTable('umiro_events')} ORDER BY id DESC LIMIT 100`);
      events = ev.map(e => ({ at: utc(e.at), level: e.level, world: e.world, message: e.message }));
    } catch { /* memory copy */ }
  }
  const mem = process.memoryUsage();
  return {
    checkedAt: status.checkedAt,
    portal: { startedAt: new Date(startedAt).toISOString(), uptimeSeconds: Math.round((Date.now() - startedAt) / 1000), memoryMb: Math.round(mem.rss / 1048576), node: process.version, ...counters },
    accounts, worlds, history, events, athena: await athenaAdmin(status),
  };
}

/** Athena's Server for the Admin Hub: where it stands, the next step, whether its count was reached, and a request waiting. */
async function athenaAdmin(status) {
  const odin = status.worlds.find(w => w.id === 'odin');
  if (!odin?.unlocks) return null;
  const next = odin.unlocks.next[0] || null;
  let reachedAt = null;
  let pending = null;
  if (next && healthTables) {
    try {
      const [[m]] = await db().query(`SELECT reached_at, players FROM ${loginTable('umiro_milestones')} WHERE world = 'odin' AND step = ?`, [next.step]);
      if (m) reachedAt = utc(m.reached_at);
      const [[q]] = await db().query(`SELECT step, made_at FROM \`${config.worldDb.odin.replace(/`/g, '')}\`.umiro_requests WHERE done_at IS NULL ORDER BY id DESC LIMIT 1`);
      if (q) pending = { step: Number(q.step), name: athenaStepName(Number(q.step)), madeAt: utc(q.made_at) };
    } catch { /* not ready */ }
  }
  // Salem (2026-12-27): a toggle for each step. A step's toggle is live once its lands and job NPCs have been checked in a test world
  // (ATHENA_READY_STEPS, one more each update) and the step before it is open; the newest open step's toggle closes it again.
  const steps = [{ step: 11, need: 0, lands: 'the start' }, ...ATHENA_UNLOCKS].map((u, i, all) => {
    const open = u.step <= odin.step;
    const prevOpen = i === 0 || all[i - 1].step <= odin.step;
    const newestOpen = open && (all[i + 1] ? all[i + 1].step > odin.step : true);
    return {
      step: u.step, name: u.step === 11 ? 'Chapter 1, Episode 1' : athenaStepName(u.step), need: u.need, lands: u.lands, open,
      reached: u.step === 11 || athenaReached.includes(u.step) || (Number(odin.players) >= u.need), ready: u.step === 11 || ATHENA_READY_STEPS.includes(u.step),
      canOpen: !open && prevOpen && ATHENA_READY_STEPS.includes(u.step) && (u.step < ATHENA_RENEWAL_STEP || config.athenaMode === 'renewal'), canClose: newestOpen && u.step !== 11,
      renewal: u.step >= ATHENA_RENEWAL_STEP,
    };
  });
  return { step: odin.step, name: odin.episode, players: odin.players, next, reached: Boolean(next?.reached || reachedAt), reachedAt, pending, steps, autoOpen: config.athenaAutoOpen, lastStep: ATHENA_LAST_STEP, mode: config.athenaMode };
}
/** Every umiRO account for the Admin Hub: the member, the game account, when it was made, last game login, ban, Loki's Anonymous
 *  number, and which characters are online on which world. */
async function accountList() {
  const [rows] = await db().query(`SELECT k.uminion_user_id, k.account_id, k.created_at, l.userid, l.state, l.lastlogin, l.logincount, a.n AS anon
    FROM ${loginTable('umiro_links')} k JOIN ${loginTable('login')} l ON l.account_id = k.account_id
    LEFT JOIN ${loginTable('umiro_anon')} a ON a.uminion_user_id = k.uminion_user_id ORDER BY k.created_at DESC LIMIT 2000`);
  const online = {};
  const onlineCount = {};
  for (const w of WORLDS) {
    onlineCount[w.id] = 0;
    try {
      const [chars] = await db().query(`SELECT account_id, name FROM \`${config.worldDb[w.id].replace(/`/g, '')}\`.\`char\` WHERE online = 1`);
      onlineCount[w.id] = chars.length;
      for (const c of chars) (online[c.account_id] ||= []).push({ world: w.id, name: c.name });
    } catch { /* world database not ready */ }
  }
  const date = v => (v ? utc(v) : null);
  const [[count]] = await db().query(`SELECT COUNT(*) AS n FROM ${loginTable('umiro_links')}`);
  return {
    signedUp: Number(count.n), listed: rows.length, onlineCount,
    accounts: rows.map(r => ({
      uminionUserId: Number(r.uminion_user_id), accountId: Number(r.account_id), gameUsername: r.userid, madeAt: date(r.created_at),
      lastLogin: r.lastlogin && !String(r.lastlogin).startsWith('0000') ? date(r.lastlogin) : null, logins: Number(r.logincount || 0),
      banned: Number(r.state) === 5, locked: Number(r.state) !== 0, anonymous: r.anon ? `${ANON_PREFIX}${r.anon}` : null, online: online[r.account_id] || [],
    })),
  };
}
/** Takes a banned account's characters out of the game on every world (each world's umiro_admin_requests, read every few seconds). */
async function kickAccount(accountId) {
  for (const w of WORLDS) {
    try {
      await db().query(`INSERT INTO \`${config.worldDb[w.id].replace(/`/g, '')}\`.umiro_admin_requests (kind, account_id, made_at) VALUES ('kick', ?, UTC_TIMESTAMP())`, [accountId]);
    } catch { /* that world hasn't made its table yet: nobody can be on it */ }
  }
}
// ---------------------------------------------------------------- Athena's Server for members (Salem, 2026-12-27)
const odinTable = name => `\`${config.worldDb.odin.replace(/`/g, '')}\`.\`${name}\``;
const salemTable = name => `\`${config.worldDb.salem.replace(/`/g, '')}\`.\`${name}\``;
export const UNION_TOKEN_ID = 1500001; // Umi_Union_Token, worlds/salem/db/item_db.yml
// Salem (2026-12-27): 100 Union Tokens the first time, then 10 more each time this member revives (110, 120 ...).
export const REVIVE_TOKENS = 100;
export const REVIVE_STEP = 10;
export const revivePrice = revives => REVIVE_TOKENS + REVIVE_STEP * Math.max(0, Number(revives) || 0);
// With one character slot on Athena's, a dead character's belongings go to the Auctioneer after this many hours (npc/umiro_athena.txt).
export const REVIVE_HOURS = 100; // ~~48~~ Salem (2026-12-27): "i meant 100hours not 48"
/** The member's Athena's Server details for the umiRO window: the episode they play, the episodes they can pick, and characters
 *  that died on the last episode (with the hours left to revive them). */
export async function athenaForMember(accountId, odinStep) {
  const out = { choice: 0, steps: [], dead: [], revivePrice: REVIVE_TOKENS };
  if (!Number.isFinite(odinStep)) return out;
  out.steps = [{ step: 11, name: 'Chapter 1, Episode 1' }, ...ATHENA_UNLOCKS.filter(u => u.step <= odinStep).map(u => ({ step: u.step, name: athenaStepName(u.step) }))].reverse();
  if (!accountId) return out;
  try {
    const [[c]] = await db().query(`SELECT step FROM ${odinTable('umiro_athena_choice')} WHERE account_id = ?`, [accountId]);
    if (c && Number(c.step) < odinStep) out.choice = Number(c.step);
    const [[r]] = await db().query(`SELECT revives FROM ${odinTable('umiro_athena_revives')} WHERE account_id = ?`, [accountId]);
    out.revivePrice = revivePrice(r?.revives);
    const [[slots]] = await db().query(`SELECT v FROM ${odinTable('umiro_world_info')} WHERE k = 'char_slots'`);
    const oneSlot = Number(slots?.v ?? 1) < 2;
    // A dead character that still exists can be revived (after the auction too, without its belongings); a deleted one is gone.
    const [dead] = await db().query(`SELECT d.char_id, d.name, TIMESTAMPDIFF(MINUTE, UTC_TIMESTAMP(), d.died_at + INTERVAL ${REVIVE_HOURS} HOUR) AS left_min, d.auctioned_at FROM ${odinTable('umiro_athena_dead')} d JOIN ${odinTable('char')} c ON c.char_id = d.char_id WHERE d.account_id = ? AND d.revived_at IS NULL ORDER BY d.died_at DESC`, [accountId]);
    out.dead = dead.map(d => ({
      charId: Number(d.char_id), name: d.name, revivable: true,
      auctioned: Boolean(d.auctioned_at) || (oneSlot && Number(d.left_min) <= 0),
      hoursLeft: oneSlot && !d.auctioned_at ? Math.max(0, Math.floor(Number(d.left_min) / 60)) : null,
    }));
  } catch { /* Athena's makes its tables on its first start */ }
  return out;
}
/** Sets the episode a member plays on Athena's Server (0 or the world's own step = the newest). Takes effect at their next login. */
export async function setAthenaChoice(accountId, step, odinStep) {
  const opened = [11, ...ATHENA_UNLOCKS.map(u => u.step)].filter(x => x <= odinStep);
  if (step && !opened.includes(step)) return { status: 409, body: { error: "That episode hasn't opened on Athena's Server yet." } };
  if (!step || step >= odinStep) {
    await db().query(`DELETE FROM ${odinTable('umiro_athena_choice')} WHERE account_id = ?`, [accountId]);
    return { status: 200, body: { ok: true, choice: 0, name: athenaStepName(odinStep) } };
  }
  await db().query(`INSERT INTO ${odinTable('umiro_athena_choice')} (account_id, step, chosen_at) VALUES (?, ?, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE step = VALUES(step), chosen_at = VALUES(chosen_at)`, [accountId, step]);
  return { status: 200, body: { ok: true, choice: step, name: step === 11 ? 'Chapter 1, Episode 1' : athenaStepName(step) } };
}
/** Revives a member's dead Athena's character for 100 Union Tokens (10 more each time after) taken from their Salem's Server characters and storage. All of
 *  it in one database transaction, and only while none of their Salem's characters is in the game (a character in the game keeps
 *  its bag in the world's memory and would write the tokens back). */
export async function reviveAthena(accountId, charId) {
  const conn = await db().getConnection();
  try {
    await conn.beginTransaction();
    const [[dead]] = await conn.query(`SELECT d.name, c.online
      FROM ${odinTable('umiro_athena_dead')} d JOIN ${odinTable('char')} c ON c.char_id = d.char_id WHERE d.char_id = ? AND d.account_id = ? AND d.revived_at IS NULL FOR UPDATE`, [charId, accountId]);
    if (!dead) { await conn.rollback(); return { status: 404, body: { error: 'That character has nothing to revive.' } }; }
    if (Number(dead.online)) { await conn.rollback(); return { status: 409, body: { error: `${dead.name} is still in the game. Try again in a minute.` } }; }
    const [[rv]] = await conn.query(`SELECT revives FROM ${odinTable('umiro_athena_revives')} WHERE account_id = ? FOR UPDATE`, [accountId]);
    const price = revivePrice(rv?.revives);
    const [[on]] = await conn.query(`SELECT COUNT(*) AS n FROM ${salemTable('char')} WHERE account_id = ? AND online = 1`, [accountId]);
    if (Number(on.n)) { await conn.rollback(); return { status: 409, body: { error: "Log out of Salem's Server first: your Union Tokens are taken from your Salem's characters." } }; }
    const [rows] = await conn.query(`SELECT 'inventory' AS src, i.id, i.amount FROM ${salemTable('inventory')} i JOIN ${salemTable('char')} c ON c.char_id = i.char_id WHERE c.account_id = ? AND i.nameid = ? AND i.equip = 0
      UNION ALL SELECT 'storage', s.id, s.amount FROM ${salemTable('storage')} s WHERE s.account_id = ? AND s.nameid = ? FOR UPDATE`, [accountId, UNION_TOKEN_ID, accountId, UNION_TOKEN_ID]);
    const have = rows.reduce((n, r) => n + Number(r.amount), 0);
    if (have < price) { await conn.rollback(); return { status: 402, body: { error: `Reviving takes ${price} Union Tokens, and your Salem's characters have ${have}. Union Tokens come from NPC Salem outside Payon's weapon shop.`, have, price } }; }
    let need = price;
    for (const r of rows) {
      if (!need) break;
      const take = Math.min(need, Number(r.amount));
      if (take === Number(r.amount)) await conn.query(`DELETE FROM ${salemTable(r.src)} WHERE id = ?`, [r.id]);
      else await conn.query(`UPDATE ${salemTable(r.src)} SET amount = amount - ? WHERE id = ?`, [take, r.id]);
      need -= take;
    }
    await conn.query(`UPDATE ${odinTable('umiro_athena_dead')} SET revived_at = UTC_TIMESTAMP() WHERE char_id = ?`, [charId]);
    await conn.query(`INSERT INTO ${odinTable('umiro_athena_revives')} (account_id, revives, last_at) VALUES (?, 1, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE revives = revives + 1, last_at = UTC_TIMESTAMP()`, [accountId]);
    await conn.query(`UPDATE ${odinTable('char')} SET hp = max_hp, sp = max_sp WHERE char_id = ?`, [charId]);
    await conn.commit();
    await logEvent('info', 'odin', `${dead.name} was revived for ${price} Union Tokens (game account ${accountId}).`);
    return { status: 200, body: { ok: true, name: dead.name, price, tokensLeft: have - price, nextPrice: price + REVIVE_STEP } };
  } catch (error) {
    await conn.rollback().catch(() => {});
    throw error;
  } finally { conn.release(); }
}

// Salem's Server red skulls (npc/umiro_skull.txt keeps the table; the game page asks every 10 seconds, so the answer is kept 5).
let skullCache = { at: 0, names: [] };
export async function skullNames() {
  if (Date.now() - skullCache.at < 5000) return skullCache.names;
  try {
    const [rows] = await db().query(`SELECT s.name FROM ${salemTable('umiro_skulls')} s JOIN ${salemTable('char')} c ON c.char_id = s.char_id WHERE s.until > UNIX_TIMESTAMP() AND c.online = 1 LIMIT 2000`);
    skullCache = { at: Date.now(), names: rows.map(r => r.name) };
  } catch { skullCache = { at: Date.now(), names: [] }; }
  return skullCache.names;
}

/** Leaves a request in Athena's database; the world's episode switch moves to that step within a minute (forward or back). */
async function askAthenaStep(step, who) {
  await db().query(`INSERT INTO \`${config.worldDb.odin.replace(/`/g, '')}\`.umiro_requests (step, made_at) VALUES (?, UTC_TIMESTAMP())`, [step]);
  await logEvent('info', 'odin', `Athena's Server was asked to move to ${step === 11 ? 'Chapter 1, Episode 1' : athenaStepName(step)} (${who}).`);
}

// ---------------------------------------------------------------- HTTP
const recentPosts = new Map(); // member id -> [timestamps]
function rateLimited(memberId, limit = 5, windowMs = 60_000) {
  const now = Date.now();
  const list = (recentPosts.get(memberId) || []).filter(t => now - t < windowMs);
  list.push(now);
  recentPosts.set(memberId, list);
  return list.length > limit;
}
function send(res, status, body) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, { 'content-type': typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  res.end(text);
}
function readJson(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('too big')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(new Error('bad json')); } });
    req.on('error', reject);
  });
}
const sameOrigin = req => {
  const origin = req.headers.origin;
  return !origin || config.allowedOrigins.includes(origin);
};

export async function handle(req, res) {
  const url = new URL(req.url, 'http://portal');
  try {
    if (url.pathname === '/umiro/api/health') return send(res, 200, 'ok');
    if (url.pathname === '/umiro/api/status' && req.method === 'GET') return send(res, 200, await worldStatus());
    if (url.pathname === '/umiro/api/account') {
      if (req.method !== 'GET' && req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
      if (req.method === 'POST' && !sameOrigin(req)) return send(res, 403, { error: 'Not allowed from this page.' });
      const who = await memberFromRequest(req);
      if (who.status === 403) return send(res, 403, { error: 'This Uminion account cannot use umiRO.' });
      if (who.status === 503) return send(res, 503, { error: 'Uminion sign-in could not be checked. Try again in a minute.' });
      if (who.status !== 200) return send(res, 401, { error: 'Log in to Uminion first.' });
      if (req.method === 'GET') {
        const account = await findAccount(who.member.id);
        // login: 'uminion' = the game takes the Uminion username and password (round 152); the window says so.
        const odinStep = (await worldStatus()).worlds.find(w => w.id === 'odin')?.step;
        return send(res, 200, { member: who.member.username, hasAccount: Boolean(account), gameUsername: account?.userid ?? gameUsernameFor(who.member.username), locked: account ? Number(account.state) !== 0 : false, login: 'uminion', athena: await athenaForMember(account?.account_id, odinStep) });
      }
      if (rateLimited(who.member.id)) return send(res, 429, { error: 'Too many tries. Wait a minute and try again.' });
      let body;
      try { body = await readJson(req); } catch { return send(res, 400, { error: 'Bad request.' }); }
      // ~~checkGamePassword(body.password)~~: no game password since round 152; a password sent here is ignored.
      const result = await ensureAccount(who.member, body.sex === 'F' ? 'F' : 'M');
      return send(res, result.created ? 201 : 200, { created: result.created, username: result.username, message: 'Your umiRO login is your Uminion username and password.' });
    }
    if (url.pathname === '/umiro/api/login') {
      // The browser game asks here first (umiro/client/robrowser/patch-uminion-login.mjs), because the game's own login boxes hold
      // only 23 characters and a Uminion name or password can be longer. A yes lets this member's next game login through.
      if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
      if (!sameOrigin(req)) return send(res, 403, { error: 'Not allowed from this page.' });
      const who = await memberFromRequest(req);
      if (who.status !== 200) return send(res, who.status === 503 ? 503 : 401, { error: 'Log in to Uminion first.' });
      if (rateLimited(`login:${who.member.id}`, 10)) return send(res, 429, { error: 'Too many tries. Wait a minute and try again.' });
      let body;
      try { body = await readJson(req); } catch { return send(res, 400, { error: 'Bad request.' }); }
      const name = typeof body?.username === 'string' ? body.username.trim() : '';
      const password = typeof body?.password === 'string' ? body.password : '';
      if (!name || !password || name.length > 80 || password.length > 256) return send(res, 400, { error: 'Type your Uminion username and password.' });
      const check = await checkUminionLogin(name, password, req.headers['x-forwarded-for']);
      if (check.status === 429) return send(res, 429, { error: 'Too many wrong passwords. This login is locked for 3 hours; try again later.' });
      if (check.status === 403) return send(res, 403, { error: 'This Uminion account cannot log in.' });
      if (check.status === 503) return send(res, 503, { error: 'Uminion login could not be checked. Try again in a minute.' });
      if (check.status !== 200) return send(res, 401, { error: 'That Uminion username or password is not right.' });
      if (check.member.id !== who.member.id) return send(res, 403, { error: `You're logged in to Uminion as ${who.member.username}. Log in to the game with that account.` });
      const account = await ensureAccount(who.member);
      loginTickets.set(who.member.id, Date.now());
      return send(res, 200, { ok: true, gameUsername: account.username });
    }
    if (url.pathname === '/umiro/api/session-login') {
      // Salem (2026-12-27): "if im already signed in ... why am i having to log in again". The member pressed Login on the game's
      // login screen while signed in to Uminion in this browser (their login cookie came with this request, from this site only), so
      // the website has already checked who they are: no name or password is asked again. A yes lets this member's next game login
      // through, exactly like /umiro/api/login after a typed password.
      if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
      if (!sameOrigin(req)) return send(res, 403, { error: 'Not allowed from this page.' });
      const who = await memberFromRequest(req);
      if (who.status === 403) return send(res, 403, { error: 'This Uminion account cannot use umiRO.' });
      if (who.status === 503) return send(res, 503, { error: 'Uminion sign-in could not be checked. Try again in a minute.' });
      if (who.status !== 200) return send(res, 401, { error: 'Log in to Uminion first.' });
      if (rateLimited(`login:${who.member.id}`, 10)) return send(res, 429, { error: 'Too many tries. Wait a minute and try again.' });
      const account = await ensureAccount(who.member);
      loginTickets.set(who.member.id, Date.now());
      return send(res, 200, { ok: true, gameUsername: account.username, member: who.member.username });
    }
    if (url.pathname === '/umiro/api/admin') {
      // Admin Hub → umiRO (Salem, 2026-12-27): players online per world, health, uptime and the log. Account 1 only; the Admin Hub
      // hides the button from everyone else, and this check is the one that counts.
      if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
      const who = await memberFromRequest(req);
      if (who.status !== 200) return send(res, who.status === 503 ? 503 : 401, { error: 'Log in to Uminion first.' });
      if (who.member.id !== config.adminUminionId) return send(res, 403, { error: 'Only the site owner can see this.' });
      return send(res, 200, await adminReport());
    }
    if (url.pathname === '/umiro/api/admin/athena-open' || url.pathname === '/umiro/api/admin/athena-step') {
      // Admin Hub → umiRO → Athena's toggles (Salem, 2026-12-27): { step, open: true } opens a ready step whose step before is open;
      // { step, open: false } closes the newest open step. (/athena-open, from V4.01.02's first build, opens the next step.)
      if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
      if (!sameOrigin(req)) return send(res, 403, { error: 'Not allowed from this page.' });
      const who = await memberFromRequest(req);
      if (who.status !== 200) return send(res, who.status === 503 ? 503 : 401, { error: 'Log in to Uminion first.' });
      if (who.member.id !== config.adminUminionId) return send(res, 403, { error: 'Only the site owner can do this.' });
      const body = url.pathname.endsWith('/athena-step') ? await readJson(req).catch(() => null) : null;
      statusCache.at = 0;
      const athena = await athenaAdmin(await worldStatus());
      if (!athena) return send(res, 503, { error: "Athena's Server isn't answering." });
      if (athena.pending) return send(res, 409, { error: `${athena.pending.name} is already on its way: the world moves there within a minute.` });
      const wantOpen = body ? body.open !== false : true;
      const row = body ? athena.steps.find(x => x.step === Number(body.step)) : athena.steps.find(x => x.canOpen);
      if (!row) return send(res, 409, { error: body ? 'That step is not one of Athena\'s.' : `${athena.next?.name ?? 'The next step'} isn't ready to open yet.` });
      if (wantOpen) {
        if (!row.canOpen && row.renewal && config.athenaMode !== 'renewal' && !row.open) return send(res, 409, { error: `${row.name} needs Athena's Server on renewal rules first (README-athena.md, "Switching Athena's Server to renewal").` });
        if (!row.canOpen) return send(res, 409, { error: row.open ? `${row.name} is already open.` : row.ready ? `Open the step before ${row.name} first.` : `${row.name} isn't built and tested yet.` });
        await askAthenaStep(row.step, `account ${who.member.id}, Admin Hub`);
        return send(res, 200, { ok: true, step: row.step, name: row.name, open: true, reached: row.reached });
      }
      if (!row.canClose) return send(res, 409, { error: `Only the newest open step (${athena.name}) can be closed.` });
      const back = athena.steps[athena.steps.findIndex(x => x.step === row.step) - 1];
      await askAthenaStep(back.step, `account ${who.member.id}, Admin Hub (closing ${row.name})`);
      return send(res, 200, { ok: true, step: back.step, name: back.name, open: false });
    }
    if (url.pathname === '/umiro/api/admin/accounts') {
      // Admin Hub → umiRO → Players (Salem, 2026-12-27): who signed up, who is on now, Loki's Anonymous numbers, and bans.
      if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
      const who = await memberFromRequest(req);
      if (who.status !== 200) return send(res, who.status === 503 ? 503 : 401, { error: 'Log in to Uminion first.' });
      if (who.member.id !== config.adminUminionId) return send(res, 403, { error: 'Only the site owner can see this.' });
      return send(res, 200, await accountList());
    }
    if (url.pathname === '/umiro/api/admin/ban') {
      // { accountId, banned: true | false }. A ban locks the game account on every world (rAthena's login state 5, "blocked by the
      // Game Master"), and anyone of it still in the game is taken out at once. Account 1's own game account can't be banned here.
      if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
      if (!sameOrigin(req)) return send(res, 403, { error: 'Not allowed from this page.' });
      const who = await memberFromRequest(req);
      if (who.status !== 200) return send(res, who.status === 503 ? 503 : 401, { error: 'Log in to Uminion first.' });
      if (who.member.id !== config.adminUminionId) return send(res, 403, { error: 'Only the site owner can do this.' });
      const body = await readJson(req).catch(() => null);
      const accountId = Number(body?.accountId);
      if (!Number.isInteger(accountId) || accountId <= 0) return send(res, 400, { error: 'Which game account?' });
      const [[link]] = await db().query(`SELECT uminion_user_id FROM ${loginTable('umiro_links')} WHERE account_id = ?`, [accountId]);
      if (!link) return send(res, 404, { error: 'No such umiRO account.' });
      if (Number(link.uminion_user_id) === config.adminUminionId) return send(res, 409, { error: "The site owner's own game account can't be banned." });
      const banned = body?.banned !== false;
      await db().query(`UPDATE ${loginTable('login')} SET state = ? WHERE account_id = ?`, [banned ? 5 : 0, accountId]);
      if (banned) await kickAccount(accountId);
      memberCache.clear();
      await logEvent('warn', null, `Account ${who.member.id} ${banned ? 'banned' : 'unbanned'} game account ${accountId}.`);
      return send(res, 200, { ok: true, accountId, banned });
    }
    if (url.pathname === '/umiro/api/athena/episode' || url.pathname === '/umiro/api/athena/revive') {
      // Athena's Server, for the signed-in member (Salem, 2026-12-27): the earlier episode they play, and the 100-token revive.
      if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
      if (!sameOrigin(req)) return send(res, 403, { error: 'Not allowed from this page.' });
      const who = await memberFromRequest(req);
      if (who.status !== 200) return send(res, who.status === 503 ? 503 : 401, { error: 'Log in to Uminion first.' });
      if (rateLimited(who.member.id)) return send(res, 429, { error: 'Too many tries. Wait a minute and try again.' });
      const body = await readJson(req).catch(() => null);
      const account = await findAccount(who.member.id);
      if (!account) return send(res, 404, { error: 'Make your umiRO account first.' });
      if (url.pathname.endsWith('/revive')) {
        const charId = Number(body?.charId);
        if (!Number.isInteger(charId) || charId <= 0) return send(res, 400, { error: 'Which character?' });
        const result = await reviveAthena(Number(account.account_id), charId);
        return send(res, result.status, result.body);
      }
      const odinStep = (await worldStatus()).worlds.find(w => w.id === 'odin')?.step;
      if (!Number.isFinite(odinStep)) return send(res, 503, { error: "Athena's Server isn't answering." });
      const step = Number(body?.step || 0);
      if (!Number.isInteger(step) || step < 0) return send(res, 400, { error: 'Which episode?' });
      const result = await setAthenaChoice(Number(account.account_id), step, odinStep);
      return send(res, result.status, result.body);
    }
    if (url.pathname === '/umiro/api/skulls') {
      if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
      return send(res, 200, { world: 'salem', names: url.searchParams.get('world') === 'salem' ? await skullNames() : [] });
    }
    if (url.pathname === '/umiro/api/skin') {
      // Salem's skin tone from the character creation screen (Salem, Dec 24: "at the game's creation screen"). The 2022 game's
      // creation message has no place for it, so right after the server makes the character, the browser client sends the tone
      // here and it is written to that new character's look (clothes_color 100 + tone, the body palettes skin-palettes.mjs makes).
      if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
      if (!sameOrigin(req)) return send(res, 403, { error: 'Not allowed from this page.' });
      const who = await memberFromRequest(req);
      if (who.status !== 200) return send(res, who.status === 503 ? 503 : 401, { error: 'Log in to Uminion first.' });
      if (rateLimited(who.member.id)) return send(res, 429, { error: 'Too many tries. Wait a minute and try again.' });
      let body;
      try { body = await readJson(req); } catch { return send(res, 400, { error: 'Bad request.' }); }
      const result = await setCreationSkin(who.member.id, body);
      return send(res, result.status, result.body);
    }
    return send(res, 404, { error: 'Not found' });
  } catch (error) {
    console.error('[umiRO portal]', req.method, url.pathname, error?.code || error?.message || error);
    void logEvent('error', null, `${req.method} ${url.pathname} answered 500 (${String(error?.code || error?.message || error).slice(0, 120)}).`);
    return send(res, 500, { error: 'Something went wrong on the umiRO server.' });
  }
}

/** The Uminion check behind the game's login screen. `packet` is the game's CA_LOGIN; `sessionMember` is who is signed in to
 *  Uminion in this browser (null only when REQUIRE_UMINION_LOGIN_FOR_GAME=no). Answers { username, key } to log in with, or
 *  { code } to refuse (1 = wrong name or password, 6 = locked for a while, 3 = can't check now). */
export async function checkGameLogin(packet, sessionMember, forwardedFor) {
  const { name, password } = readLoginPacket(packet);
  let member = null;
  if (sessionMember && takeTicket(sessionMember.id)) {
    member = sessionMember; // /umiro/api/login checked the full name and password a moment ago
  } else {
    const check = await checkUminionLogin(name, password, forwardedFor);
    if (check.status === 429) return { code: 6, until: 'in up to 3 hours' };
    if (check.status === 503) return { code: 3 };
    if (check.status !== 200) return { code: 1 };
    // The game logs in as the member signed in to Uminion in this browser, not as someone else whose password was typed.
    if (sessionMember && check.member.id !== sessionMember.id) return { code: 1 };
    member = sessionMember || check.member;
  }
  const account = await ensureAccount(member);
  return { username: account.username, key: account.key };
}

// ---------------------------------------------------------------- unionDollars -> Union Tokens (round 153)
// Salem (2026-12-26): "allow this character, "Salem", be able to exchange 1 unionDollar for 10 unionTokens". The NPC "Salem" outside
// the Payon weapon shop (salem_payon_salem.txt) shows the amount, asks the player to confirm, and writes one row in the Salem world's
// table umiro_ud_exchange. This worker takes each new row, finds the member whose game account it is (umiro_links), and asks the uHub
// API to take the dollars with that member's OWN login cookie from their open game connection (POST /api/uniondollars/umiro-tokens):
// no shared secret, nothing the member didn't confirm, and nothing ever paid by the Union. The answer goes back into the row ('paid' or
// 'refused'); Salem hands over the tokens. If the website doesn't answer, the row waits as 'unsure' and is asked again with the SAME
// request key until it answers, so a dollar can't be taken twice or lost: the uHub answers "again" for a key it already used.
const liveTokens = new Map(); // Uminion member id -> { token, forwardedFor, n } while they have a game connection open
function keepToken(memberId, token, forwardedFor) {
  if (!memberId || !token) return () => {};
  const hit = liveTokens.get(memberId) || { token, forwardedFor, n: 0 };
  hit.token = token; hit.forwardedFor = forwardedFor; hit.n++;
  liveTokens.set(memberId, hit);
  return () => { const now = liveTokens.get(memberId); if (now && --now.n <= 0) liveTokens.delete(memberId); };
}
const plain = (text, max = 200) => String(text || '').replace(/[^\x20-\x7e]/g, '').replace(/'/g, '').slice(0, max);
let exchanging = false;
export async function processExchanges(fetchImpl = fetch) {
  if (exchanging) return 0;
  exchanging = true;
  let done = 0;
  try {
    const table = `\`${config.worldDb.salem.replace(/`/g, '')}\`.\`umiro_ud_exchange\``;
    let rows;
    try {
      // A row left as 'sending' for 2 minutes (the portal restarted while asking) is asked again like an 'unsure' one: same key, so safe.
      [rows] = await db().query(`SELECT id, account_id, char_name, dollars, state FROM ${table} WHERE state = 'asked' OR (state = 'unsure' AND updated_at < NOW() - INTERVAL 20 SECOND) OR (state = 'sending' AND updated_at < NOW() - INTERVAL 2 MINUTE) ORDER BY id LIMIT 20`);
    } catch { return 0; } // the Salem world makes the table on its first start
    for (const row of rows) {
      const [claim] = await db().query(`UPDATE ${table} SET state = 'sending', updated_at = NOW() WHERE id = ? AND state = ? AND updated_at < NOW()`, [row.id, row.state]);
      if (!claim.affectedRows) continue;
      const wasUnsure = row.state !== 'asked'; // 'unsure' or a stuck 'sending': the website may already have taken the dollars
      const finish = (state, message) => db().query(`UPDATE ${table} SET state = ?, message = ?, done_at = IF(? IN ('paid','refused'), NOW(), NULL) WHERE id = ?`, [state, plain(message), state, row.id]);
      const [links] = await db().query(`SELECT uminion_user_id FROM ${loginTable('umiro_links')} WHERE account_id = ?`, [row.account_id]);
      const memberId = Number(links[0]?.uminion_user_id || 0);
      const live = memberId && liveTokens.get(memberId);
      if (!live) {
        await finish(wasUnsure ? 'unsure' : 'refused', wasUnsure ? 'Still waiting for the website; ask Salem again after you log in.' : 'Salem could not reach your Uminion account. Log in to umiRO from uminion.com and ask again. Nothing was taken.');
        continue;
      }
      let res, body = {};
      try {
        const headers = { cookie: `token=${live.token}`, 'content-type': 'application/json', accept: 'application/json' };
        if (live.forwardedFor) headers['x-forwarded-for'] = String(live.forwardedFor);
        res = await fetchImpl(`${config.uhubApi}/api/uniondollars/umiro-tokens`, { method: 'POST', headers, body: JSON.stringify({ dollars: Number(row.dollars), request_key: `umiro-salem-${row.id}`, character: plain(row.char_name, 30) }), signal: AbortSignal.timeout(8000) });
        body = await res.json().catch(() => ({}));
      } catch { res = null; }
      if (res && (res.status === 200 || res.status === 201) && body.ok) {
        const left = Number(body.union_dollars?.available);
        await finish('paid', Number.isFinite(left) ? `You have $${(left / 100).toFixed(2)} unionDollars left.` : '');
      } else if (res && (res.status === 400 || res.status === 409)) {
        await finish('refused', `${plain(body.error, 150) || 'The website said no.'} Nothing was taken.`);
      } else if (res && (res.status === 401 || res.status === 403) && !wasUnsure) {
        await finish('refused', res.status === 403 ? 'Your Uminion account can\'t do that right now. Nothing was taken.' : 'Your Uminion login has run out. Log in to uminion.com again and ask Salem. Nothing was taken.');
      } else {
        await finish('unsure', 'The website has not answered yet. Nothing is lost: if it goes through, Salem keeps your tokens for you.');
      }
      done++;
    }
  } finally { exchanging = false; }
  return done;
}

// ---------------------------------------------------------------- WebSocket <-> TCP bridge
// The game's own keep-alive messages (they come every few seconds while the game is open, input or not): 0x0187 ping, 0x007e and
// 0x0360 time requests, 0x0b1c ping. Anything else counts as input for the 6-hour logout.
export const KEEPALIVE_PACKETS = new Set([0x0187, 0x007e, 0x0360, 0x0b1c]);
const socketsPerMember = new Map();
export function attachBridge(server, targets = buildTargetMap(config.hosts)) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1 << 20, perMessageDeflate: false });
  server.on('upgrade', async (req, socket, head) => {
    const reject = (code, text) => { socket.write(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`); socket.destroy(); };
    const url = new URL(req.url, 'http://portal');
    const key = wsTargetFromPath(url.pathname);
    const target = key && targets.get(key);
    if (!target) return reject(404, 'Not Found');
    if (!sameOrigin(req)) return reject(403, 'Forbidden');
    let memberId = 0;
    let sessionMember = null;
    if (config.requireMemberForGame) {
      const who = await memberFromRequest(req);
      if (who.status !== 200) return reject(who.status === 503 ? 503 : 401, who.status === 503 ? 'Service Unavailable' : 'Unauthorized');
      memberId = who.member.id;
      sessionMember = who.member;
      if ((socketsPerMember.get(memberId) || 0) >= config.maxSocketsPerMember) return reject(429, 'Too Many Requests');
    }
    const forwardedFor = req.headers['x-forwarded-for'];
    const liveToken = key.startsWith('salem:') ? readTokenCookie(req.headers.cookie) : null; // round 153: for Salem's unionDollar exchange
    wss.handleUpgrade(req, socket, head, ws => {
      if (memberId) socketsPerMember.set(memberId, (socketsPerMember.get(memberId) || 0) + 1);
      openBridges[target.world] = (openBridges[target.world] || 0) + 1; // Admin Hub: open game connections per world
      const dropToken = keepToken(memberId, liveToken, forwardedFor);
      const tcp = net.connect({ host: target.host, port: target.port });
      tcp.setNoDelay(true);
      let closed = false;
      const close = () => {
        if (closed) return; closed = true;
        openBridges[target.world] = Math.max(0, (openBridges[target.world] || 1) - 1);
        dropToken();
        if (memberId) { const n = (socketsPerMember.get(memberId) || 1) - 1; if (n > 0) socketsPerMember.set(memberId, n); else socketsPerMember.delete(memberId); }
        try { ws.close(); } catch { /* already closed */ }
        tcp.destroy();
      };
      // A login server: nothing reaches rAthena until the Uminion login in the game's login message has been checked (round 152).
      let held = LOGIN_PORTS.has(Number(key.split(':')[1])) ? Buffer.alloc(0) : null; // null = pass everything straight through
      let checking = false;
      const refuse = (code, until) => { if (ws.readyState === ws.OPEN) ws.send(refuseLoginPacket(code, until)); setTimeout(close, 300); };
      const drain = async () => {
        while (held && !checking && held.length >= 2) {
          const op = held.readUInt16LE(0);
          const size = LOGIN_CLIENT_PACKETS.get(op);
          if (!size) { held = Buffer.alloc(0); return refuse(3); }
          if (held.length < size) return;
          const packet = held.subarray(0, size);
          held = held.subarray(size);
          if (op !== 0x0064) { if (tcp.writable) tcp.write(packet); continue; }
          checking = true;
          const verdict = await checkGameLogin(packet, sessionMember, forwardedFor).catch(() => ({ code: 3 }));
          checking = false;
          if (closed) return;
          if (verdict.code !== undefined) {
            counters.loginsRefused++;
            void logEvent('warn', target.world, `A game login was refused (${LOGIN_REFUSALS[verdict.code] || `code ${verdict.code}`})${sessionMember ? ` for ${sessionMember.username}` : ''}.`);
            held = Buffer.alloc(0); return refuse(verdict.code, verdict.until);
          }
          counters.logins++;
          if (tcp.writable) tcp.write(rewriteLoginPacket(packet, verdict.username, verdict.key));
          const rest = held; held = null; // checked: the rest of this connection goes straight through
          if (rest.length && tcp.writable) tcp.write(rest);
        }
      };
      // Loki's Server (Salem, 2026-12-27): every new character is named AnonymousN, the member's own number, written here into the
      // creation message on its way to Loki's character server. Messages keep their order (each waits for the one before it).
      const lokiChar = target.world === 'loki' && Number(key.split(':')[1]) === WORLDS.find(w => w.id === 'loki').charPort;
      let chain = Promise.resolve();
      // Staying logged in (Salem, 2026-12-27, note002): a player stays in the game while the tab is open, even in the background or
      // away from the computer (vending shops), and is taken out after 6 hours with nothing from them but the game's own keep-alive
      // messages. The bridge also pings the browser every 30 seconds so nothing between them closes a quiet connection.
      let lastInput = Date.now();
      const idleTimer = setInterval(() => {
        if (closed) { clearInterval(idleTimer); return; }
        if (Date.now() - lastInput > config.idleLogoutMs) {
          void logEvent('info', target.world, `${sessionMember?.username ?? 'A player'} was logged out after ${Math.round(config.idleLogoutMs / 3600000)} hours with no input.`);
          clearInterval(idleTimer); close(); return;
        }
        try { if (ws.readyState === ws.OPEN) ws.ping(); } catch { /* closing */ }
      }, 30_000);
      idleTimer.unref?.();
      ws.on('message', data => {
        const chunk = Buffer.isBuffer(data) ? data : Buffer.from(data);
        if (chunk.length >= 2 && !KEEPALIVE_PACKETS.has(chunk.readUInt16LE(0))) lastInput = Date.now();
        if (lokiChar) {
          chain = chain.then(async () => {
            let out = chunk;
            if (rewriteMakeCharName(chunk, 'x')) {
              const name = memberId ? await anonymousName(memberId).catch(() => null) : null;
              out = name ? rewriteMakeCharName(chunk, name) : chunk;
              if (name) void logEvent('info', 'loki', `${sessionMember?.username ?? 'A member'} made a character on Loki's Server as ${name}.`);
            }
            if (!closed && tcp.writable) tcp.write(out);
          });
          return;
        }
        if (held === null) { if (tcp.writable) tcp.write(chunk); return; }
        if (held.length + chunk.length > 4096) { held = Buffer.alloc(0); return refuse(3); }
        held = Buffer.concat([held, chunk]);
        void drain();
      });
      tcp.on('data', data => { if (ws.readyState === ws.OPEN) ws.send(data); });
      ws.on('close', close); ws.on('error', close);
      tcp.on('close', close);
      tcp.on('error', (error) => { counters.bridgeErrors++; void logEvent('error', target.world, `The game connection to ${target.host}:${target.port} failed (${error?.code || 'error'}).`); close(); });
    });
  });
  return wss;
}

export function start() {
  const server = http.createServer((req, res) => { void handle(req, res); });
  attachBridge(server);
  server.listen(config.port, () => console.log(`[umiRO portal] listening on ${config.port}; uHub API ${config.uhubApi}; worlds ${Object.values(config.hosts).join(', ')}`));
  // The link table is made once the database answers (the game worlds create the rest of the tables).
  const tryTable = (n = 0) => ensureLinkTable().then(ensureHealthTables).then(() => { console.log('[umiRO portal] account links ready'); void logEvent('info', null, 'The umiRO portal started.'); }).catch(() => { if (n < 120) setTimeout(() => tryTable(n + 1), 5000); });
  tryTable();
  setInterval(() => { void processExchanges().catch(() => {}); }, Number(env.EXCHANGE_POLL_MS || 1500)).unref(); // round 153
  setInterval(() => { void sampleHealth().catch(() => {}); }, Number(env.HEALTH_SAMPLE_MS || 60_000)).unref(); // Admin Hub → umiRO
  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) start();
