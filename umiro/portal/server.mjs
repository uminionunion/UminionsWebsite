// umiRO portal (umiro/README.md): the one small Node service between the Uminion website and the two game worlds.
//   GET  /umiro/api/health   -> "ok" (Docker health check)
//   GET  /umiro/api/status   -> the three worlds (online or not, players on, each world's War of Emperium window) (public)
//   GET  /umiro/api/account  -> the signed-in Uminion member's game account name, if they have one
//   POST /umiro/api/account  -> make sure the member's game account exists  { sex }   (there is no game password any more)
//   POST /umiro/api/login    -> check a Uminion username and password before the game logs in  { username, password }
//   POST /umiro/api/session-login -> the member already signed in to Uminion logs in to the game without typing it again (Salem, 2026-12-27)
//   POST /umiro/api/athena/episode -> play an earlier episode of Athena's Server  { step }  (0 = the newest; Salem, 2026-12-27)
//   POST /umiro/api/athena/revive  -> bring back a character that died on Athena's last episode, for 100 Union Tokens  { charId }
//   POST /umiro/api/characters/fast-delete -> user ids 1 and 3 only: end a character's deletion countdown now  { world, charId }
//   GET  /umiro/api/races?world=odin -> the races that world's creation screen offers, and whether their powers count (public)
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
  WORLDS, WORLD_IDS, salemLike, worldOpenTo, buildTargetMap, wsTargetFromPath, gameUsernameFor, checkGamePassword, readTokenCookie, woeStatus, woeScheduleFor, parseIdList, episodeFromMapreg, episodeStepName,
  pvpStatus, athenaUnlocks, athenaStepName, ATHENA_STEPS, athenaWorldOf, athenaNewestOpen, athenaJobStep, ATHENA_UNLOCKS, ATHENA_READY_STEPS, ATHENA_LAST_STEP, ATHENA_RENEWAL_STEP, ANON_PREFIX, rewriteMakeCharName, UMIRO_RACES_PICKABLE, racesForWorld, UMIRO_GHOST, GHOST_TOKENS,
  LOGIN_PORTS, LOGIN_CLIENT_PACKETS, readLoginPacket, rewriteLoginPacket, refuseLoginPacket, newGameKey, UMIRO_TEAMS, creationLook,
  TOKENS_AUTO_STEP, tokensOn, TOKEN_LOG_DAYS, TOKEN_ERROR_LOG_DAYS, canFastDelete,
} from './lib.mjs';

const env = process.env;
export const config = {
  port: Number(env.PORT || 2600),
  uhubApi: String(env.UHUB_API_URL || 'http://uhub-api:4001').replace(/\/$/, ''),
  db: { host: env.DB_HOST || 'umiro-db', port: Number(env.DB_PORT || 2606), user: env.DB_USER || 'umiro', password: env.DB_PASSWORD || '', loginDb: env.LOGIN_DB || 'umiro_login' },
  // aRO and ScholahRO (Salem, 2026-12-31): copies of Salem's Server, for user ids 1 and 3 only (lib.mjs WORLDS).
  worldDb: { odin: env.ODIN_DB || 'umiro_odin', loki: env.LOKI_DB || 'umiro_loki', salem: env.SALEM_DB || 'umiro_salem', odinre: env.ODINRE_DB || 'umiro_odinre', aro: env.ARO_DB || 'umiro_aro', scholah: env.SCHOLAH_DB || 'umiro_scholah' },
  hosts: { odin: env.ODIN_HOST || 'umiro-odin', loki: env.LOKI_HOST || 'umiro-loki', salem: env.SALEM_HOST || 'umiro-salem', odinre: env.ODINRE_HOST || 'umiro-odinre', aro: env.ARO_HOST || 'umiro-aro', scholah: env.SCHOLAH_HOST || 'umiro-scholah' },
  // Browsers may open the game bridge only from these pages (blocks other websites from using it).
  allowedOrigins: String(env.ALLOWED_ORIGINS || 'https://uminion.com,https://www.uminion.com').split(',').map(s => s.trim()).filter(Boolean),
  requireMemberForGame: String(env.REQUIRE_UMINION_LOGIN_FOR_GAME || 'yes') !== 'no',
  // Tests only (umiro/tests/e2e-salem-deep.mjs with UMIRO_DEEP_WORLD=aro): lets the test's made-up members into aRO and ScholahRO.
  // Never set it on the VPS: those two servers are for Uminion user ids 1 and 3 only. docker-compose.umiro.yml doesn't pass it.
  copiesOpenForTests: env.UMIRO_TESTS_OPEN_COPIES === 'yes-tests-only',
  gmUminionIds: parseIdList(env.GM_UMINION_USER_IDS, [1]),
  adminUminionId: Number(env.UMIRO_ADMIN_UMINION_USER_ID || 1), // Admin Hub → umiRO (Salem: user id 1)
  // Athena's Server opens its next step by itself once that step's count of people online at once is reached (README "Athena's
  // Server: opening steps automatically"). Off (0) until Salem turns it on; then only steps in ATHENA_READY_STEPS open by themselves.
  athenaAutoOpen: env.UMIRO_ATHENA_AUTO_OPEN === '1',
  // ~~athenaMode: classic or renewal rules on Athena's one server~~ (OneeeMorePatchhh: two servers, classic and renewal, both running).
  maxSocketsPerMember: Number(env.MAX_SOCKETS_PER_MEMBER || 8),
  // After /umiro/api/login says yes, the game's own login message may follow within this time (for Uminion names and passwords
  // too long for the game's 23-character boxes).
  loginTicketMs: Number(env.LOGIN_TICKET_MS || 120_000),
  // Salem (2026-12-27): logged out 6 hours after logging in, input or not; they can log back in at once. (~~6 hours with no input~~,
  // Salem 2026-12-28: "the count 6hrs from after logging in part".)
  sessionLogoutMs: Number(env.UMIRO_SESSION_LOGOUT_MS || 6 * 3600_000),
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

// ---------------------------------------------------------------- skin tone and team from the creation screen
/** Races (MiniPatchOneMore: 15 to pick, on Salem's and Loki's Servers only); teams (1 to 7) on Salem's Server only (Salem, 2026-12-28). Both go in one look,
 *  clothes_color = creationLook(team, tone) (lib.mjs): 100 + team x 19 + race, race 18 = none (Doram; MiniPatchOneMore, ~~x 13~~). The character must be this
 *  member's, offline (still on the character screen, so the map server can't save over it) and still level 1 with no look yet
 *  (only just made). salem_teams.txt reads the team from the look at log-in. */
export async function setCreationSkin(memberId, body, pay = {}) {
  const tone = body?.tone === null || body?.tone === undefined ? null : Number(body.tone);
  const team = body?.team === undefined || body?.team === null ? 0 : Number(body.team);
  const name = typeof body?.name === 'string' ? body.name : '';
  // ~~Salem only~~ Salem (2026-12-27, CCC.1): skin tones on every world's creation screen. MiniPatchOneMore (Salem, 2026-12-28): races
  // on Salem's and Loki's Servers ("All these skin tones are for Salem's Server and Loki's Server"), and on Athena's three of them until
  // Chapter 7, Episode 1 (below); Ghost is unlocked in the game.
  if (!WORLD_IDS.includes(body?.world)) return { status: 400, body: { error: 'Which world?' } };
  // Athena's Server (19:34 UTC): Caramel, Brown and Black until Chapter 7, Episode 1, then every race (racesForWorld in lib.mjs).
  const forWorld = racesForWorld(body.world, body.world === 'odinre' ? await readAthenaOpen() : new Set());
  const offered = tone === null ? null : forWorld.races;
  // MiiiiniPatch (Salem, 2026-12-30): Ghost on the creation screen too, where the races' powers count, for 1 unionToken from uminion.com.
  const ghost = tone === UMIRO_GHOST && Boolean(forWorld.ghost);
  if (tone !== null && !ghost && (!Number.isInteger(tone) || !offered.includes(tone))) return { status: 400, body: { error: tone === UMIRO_GHOST ? "The Ghost race opens on Athena's Server at Chapter 7, Episode 1." : (body.world === 'odin' || body.world === 'odinre') && UMIRO_RACES_PICKABLE.includes(tone) ? "That race opens on Athena's Server at Chapter 7, Episode 1." : 'Pick one of the races.' } };
  if (!Number.isInteger(team) || team < 0 || team >= UMIRO_TEAMS.length) return { status: 400, body: { error: 'Pick one of the teams.' } };
  if (team && !salemLike(body.world)) return { status: 400, body: { error: "Teams are only on Salem's Server." } }; // and its copies, aRO and ScholahRO
  if (!name || name.length > 23) return { status: 400, body: { error: 'Which character?' } };
  const look = creationLook(team, tone);
  if (!look) return { status: 200, body: { ok: true, tone, team, clothesColor: 0 } };
  const account = await findAccount(memberId);
  if (!account) return { status: 404, body: { error: 'Make your umiRO account first.' } };
  const table = `\`${config.worldDb[body.world].replace(/`/g, '')}\`.\`char\``;
  if (ghost) {
    // The character must still be new (offline, level 1, no look) BEFORE the token is paid, then the token, then the look.
    const [[fresh]] = await db().query(`SELECT char_id FROM ${table} WHERE account_id = ? AND name = ? AND online = 0 AND base_level = 1 AND clothes_color = 0`, [account.account_id, name]);
    if (!fresh) return { status: 409, body: { error: 'That character already has its look.' } };
    if (!pay.token) return { status: 401, body: { error: 'Log in to uminion.com first.' } };
    const paid = await spendWebTokens({ token: pay.token, forwardedFor: pay.forwardedFor, fetchImpl: pay.fetchImpl, world: body.world, tokens: GHOST_TOKENS, what: 'The Ghost race (character creation)', key: `umiro-${body.world}-ghost-${fresh.char_id}`, character: name, source: 'website' });
    if (paid.result === 'refused' && paid.short) {
      await spendWebTokens({ token: pay.token, forwardedFor: pay.forwardedFor, fetchImpl: pay.fetchImpl, world: body.world, tokens: GHOST_TOKENS, have: paid.balance ?? 0, what: 'The Ghost race (character creation)', key: `umiro-${body.world}-ghost-short-${fresh.char_id}-${Date.now()}`, character: name, source: 'short' });
      return { status: 402, body: { error: `The Ghost race costs ${GHOST_TOKENS} unionToken. You have ${paid.balance ?? 0} on uminion.com.`, short: Math.max(1, GHOST_TOKENS - Number(paid.balance || 0)), balance: paid.balance ?? 0 } };
    }
    if (paid.result !== 'paid' && paid.result !== 'again') return { status: paid.result === 'refused' ? 409 : 503, body: { error: paid.message || 'uminion.com has not answered, so nothing was taken. Please try again.' } };
    await syncWebTokensFor(memberId, paid.balance);
  }
  const [done] = await db().query(
    `UPDATE ${table} SET clothes_color = ? WHERE account_id = ? AND name = ? AND online = 0 AND base_level = 1 AND clothes_color = 0`,
    [look, account.account_id, name]);
  if (!done.affectedRows) return { status: 409, body: { error: salemLike(body.world) ? 'That character already has its look. Change it at the Union Mirror in Union Town.' : 'That character already has its look.' } };
  if (ghost) {
    // The game remembers it like a Ghost bought from an NPC (npc/umiro_races.txt reads the look at the first log-in).
    await logEvent('info', body.world, `${name} was made as the Ghost race for ${GHOST_TOKENS} unionToken from uminion.com.`);
  }
  return { status: 200, body: { ok: true, tone, team, clothesColor: look, ...(ghost ? { paidTokens: GHOST_TOKENS } : {}) } };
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
  const athenaOpen = await readAthenaOpen();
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
    if (salemLike(w.id)) {
      // A Game Master can force today's field PvP on or off at the Field Watch (salem_wanderers.txt): the light follows it.
      try {
        const [rows] = await db().query(`SELECT varname, value FROM \`${config.worldDb[w.id].replace(/`/g, '')}\`.mapreg WHERE varname IN ('$umi_pvp_force', '$umi_pvp_force_day') AND \`index\` = 0`);
        const get = n => Number((rows.find(r => r.varname === n) || {}).value || 0);
        pvpExtra = { force: get('$umi_pvp_force'), forceDay: get('$umi_pvp_force_day') };
      } catch { /* not ready yet */ }
    }
    if (w.episodeSwitch) {
      // ~~Odin's live step from mapreg~~ (OneeeMorePatchhh): each of Athena's episodes has its own switch (umiro_athena_open); this
      // server's newest open one is its step.
      step = athenaNewestOpen(athenaOpen, w.id) || 0;
      episode = step ? episodeStepName(step) : 'Closed for now';
    }
    return { id: w.id, name: w.name, episode, step, rates: w.rates, mode: w.mode, online: login && char && map, players, woe, pvpExtra, hidden: Boolean(w.hidden), ...(w.like ? { like: w.like } : {}), ...(w.onlyFor ? { onlyFor: [...w.onlyFor] } : {}) };
  }));
  // Athena's card stands for both of its servers: players on both, its newest open episode, and every switch.
  const odin = worlds.find(w => w.id === 'odin');
  const odinre = worlds.find(w => w.id === 'odinre');
  if (odin) {
    odin.servers = { classic: { online: odin.online, players: odin.players, step: odin.step }, renewal: odinre ? { online: odinre.online, players: odinre.players, step: odinre.step } : null };
    odin.players = odin.players === null && odinre?.players === null ? null : Number(odin.players || 0) + Number(odinre?.players || 0);
    odin.online = Boolean(odin.online || odinre?.online);
    odin.openSteps = [...athenaOpen].sort((a, b) => a - b);
    odin.step = athenaNewestOpen(athenaOpen) || 11;
    odin.episode = athenaNewestOpen(athenaOpen) ? episodeStepName(odin.step) : 'Closed for now';
    const woeStep = 41;
    if (!athenaOpen.has(woeStep) && !athenaNewestOpen(athenaOpen, 'odinre')) odin.woe = { ...woeStatus(new Date(), []), opensAt: episodeStepName(woeStep) };
  }
  for (const w of worlds) {
    w.pvp = pvpStatus(w.id, new Date(), { step: w.step, ...w.pvpExtra });
    delete w.pvpExtra;
    if (w.id === 'odin') w.unlocks = athenaUnlocks(w.step, w.players, athenaReached);
  }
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
export const openBridges = Object.fromEntries(WORLDS.map(w => [w.id, 0]));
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
  // Union Tokens (OneeeMorePatchhh): the admin's switch (umiro_settings) and every step of every unionDollar purchase (umiro_token_log).
  await db().query(`CREATE TABLE IF NOT EXISTS ${loginTable('umiro_settings')} (k VARCHAR(32) NOT NULL PRIMARY KEY, v VARCHAR(64) NOT NULL) ENGINE=InnoDB`);
  await db().query(`CREATE TABLE IF NOT EXISTS ${loginTable('umiro_token_log')} (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, at DATETIME NOT NULL, world VARCHAR(10) NOT NULL, exchange_id INT UNSIGNED NOT NULL,
    member_id INT UNSIGNED NULL, account_id INT UNSIGNED NULL, char_name VARCHAR(30) NOT NULL DEFAULT '', dollars INT UNSIGNED NOT NULL DEFAULT 0,
    tokens INT UNSIGNED NOT NULL DEFAULT 0, step VARCHAR(16) NOT NULL, level VARCHAR(8) NOT NULL, message VARCHAR(300) NOT NULL DEFAULT '',
    KEY at (at), KEY purchase (world, exchange_id)) ENGINE=InnoDB`);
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
/** "AnonymousN" for a member: their number for good, made the first time (Loki's Server). A member with more than one character
 * there (slots bought with Union Tokens; Salem, 2026-12-28) gets "AnonymousN 2", "AnonymousN 3" and so on for the others (a space: the
 * character server takes only letters, digits and spaces in names), since two
 * characters can't share a name. */
export async function anonymousName(memberId) {
  await db().query(`INSERT IGNORE INTO ${loginTable('umiro_anon')} (uminion_user_id, made_at) VALUES (?, UTC_TIMESTAMP())`, [memberId]);
  const [[row]] = await db().query(`SELECT n FROM ${loginTable('umiro_anon')} WHERE uminion_user_id = ?`, [memberId]);
  const base = `${ANON_PREFIX}${row.n}`;
  try {
    const [taken] = await db().query(`SELECT name FROM ${worldTable('loki', 'char')} WHERE name = ? OR name LIKE ?`, [base, `${base} %`]);
    const names = new Set(taken.map(r => r.name));
    if (!names.has(base)) return base;
    for (let k = 2; k <= 15; k++) if (!names.has(`${base} ${k}`)) return `${base} ${k}`;
  } catch { /* the plain name; the character server says if it's taken */ }
  return base;
}
/** Notes the first time Athena's next step's count is reached (the dot stays green even if fewer people are on later). */
async function noteAthenaMilestone(odin) {
  if (!healthTables || !odin?.unlocks || !Number.isFinite(odin.players)) return;
  for (const u of ATHENA_UNLOCKS) {
    if ((odin.openSteps || []).includes(u.step) || athenaReached.includes(u.step) || odin.players < u.need) continue;
    try {
      const [r] = await db().query(`INSERT IGNORE INTO ${loginTable('umiro_milestones')} (world, step, need, players, reached_at) VALUES ('odin', ?, ?, ?, UTC_TIMESTAMP())`, [u.step, u.need, odin.players]);
      athenaReached.push(u.step);
      if (r.affectedRows) await logEvent('info', 'odin', `Athena's Server reached ${u.need} people online at once (${odin.players}): ${athenaStepName(u.step)} can be opened from the Admin Hub.`);
      if (r.affectedRows && config.athenaAutoOpen && ATHENA_READY_STEPS.includes(u.step) && odin.unlocks.next[0]?.step === u.step) {
        await setAthenaStep(u.step, true, 'automatic opening (UMIRO_ATHENA_AUTO_OPEN=1)');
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
    if (w.id === 'odin') lastAthenaStep = Number(w.step || 0) || lastAthenaStep;
    if (healthTables) {
      try { await db().query(`INSERT INTO ${loginTable('umiro_health')} (at, world, online, players) VALUES (UTC_TIMESTAMP(), ?, ?, ?)`, [w.id, w.online ? 1 : 0, w.players]); } catch { /* next minute */ }
    }
  }
  await syncTokens().catch(() => {});
  await logCredits().catch(() => {});
  if (healthTables && ++samples % 60 === 1) {
    try {
      await db().query(`DELETE FROM ${loginTable('umiro_health')} WHERE at < UTC_TIMESTAMP() - INTERVAL 30 DAY`);
      await db().query(`DELETE FROM ${loginTable('umiro_events')} WHERE at < UTC_TIMESTAMP() - INTERVAL 30 DAY`);
      await pruneTokenLog();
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
    accounts, worlds, history, events, athena: await athenaAdmin(status), tokens: await tokensAdmin(),
  };
}

/** Athena's Server for the Admin Hub: every episode's switch, which of the two servers runs it, and whether its count was reached.
 *  Salem (2026-12-28): each episode stands on its own, on or off in any order (~~one at a time, the step before open first~~). */
async function athenaAdmin(status) {
  const odin = status.worlds.find(w => w.id === 'odin');
  if (!odin?.unlocks) return null;
  const open = new Set(odin.openSteps || []);
  const next = odin.unlocks.next[0] || null;
  let reachedAt = null;
  if (next && healthTables) {
    try {
      const [[m]] = await db().query(`SELECT reached_at, players FROM ${loginTable('umiro_milestones')} WHERE world = 'odin' AND step = ?`, [next.step]);
      if (m) reachedAt = utc(m.reached_at);
    } catch { /* not ready */ }
  }
  const servers = odin.servers || {};
  const steps = [{ step: 11, need: 0, lands: 'the start' }, ...ATHENA_UNLOCKS].map((u) => {
    const world = athenaWorldOf(u.step);
    const isOpen = open.has(u.step);
    const ready = u.step === 11 || ATHENA_READY_STEPS.includes(u.step);
    return {
      step: u.step, name: u.step === 11 ? 'Chapter 1, Episode 1' : athenaStepName(u.step), need: u.need, lands: u.lands, open: isOpen,
      reached: u.step === 11 || athenaReached.includes(u.step) || (Number(odin.players) >= u.need), ready,
      canOpen: !isOpen && ready, canClose: isOpen,
      renewal: u.step >= ATHENA_RENEWAL_STEP, world, serverOnline: Boolean(world === 'odin' ? servers.classic?.online : servers.renewal?.online),
    };
  });
  return {
    step: odin.step, name: odin.episode, players: odin.players, next, reached: Boolean(next?.reached || reachedAt), reachedAt, pending: null, steps,
    openCount: open.size, servers, autoOpen: config.athenaAutoOpen, lastStep: ATHENA_LAST_STEP, mode: 'two servers',
  };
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
/** The member's Athena's Server details for the umiRO window: every episode with its switch, the one they play and the server it
 *  runs on, and characters that died on the last episode (with the hours left to revive them). */
export async function athenaForMember(accountId, openSteps = null) {
  const open = openSteps instanceof Set ? openSteps : await readAthenaOpen();
  const newest = athenaNewestOpen(open);
  const out = { choice: 0, world: athenaWorldOf(newest || 11), playing: newest || 0, steps: [], dead: [], characters: [], revivePrice: REVIVE_TOKENS };
  // Salem (2026-12-28): "the end product would be all the dropdown menus are open" (~~only the steps up to the world's step~~).
  out.steps = ATHENA_STEPS.map(step => ({ step, name: step === 11 ? 'Chapter 1, Episode 1' : athenaStepName(step), open: open.has(step), world: athenaWorldOf(step) })).reverse();
  if (!accountId) return out;
  try {
    const [[c]] = await db().query(`SELECT step FROM ${odinTable('umiro_athena_choice')} WHERE account_id = ?`, [accountId]);
    if (c && ATHENA_STEPS.includes(Number(c.step))) out.choice = Number(c.step);
  } catch { /* Athena's makes its tables on its first start */ }
  // The episode they play: their pick while it is open; with no pick, the newest open episode. A pick that is closed for now stays
  // their pick (the window says it's closed and they can pick another).
  out.playing = out.choice || newest || 0;
  out.choiceOpen = out.choice ? open.has(out.choice) : Boolean(newest);
  out.world = athenaWorldOf(out.playing || 11);
  for (const world of ['odin', 'odinre']) {
    try {
      const [chars] = await db().query(`SELECT name, class, base_level FROM ${worldTable(world, 'char')} WHERE account_id = ? ORDER BY char_num`, [accountId]);
      for (const ch of chars) out.characters.push({ name: ch.name, world, level: Number(ch.base_level), classStep: athenaJobStep(ch.class) });
    } catch { /* that server hasn't made its tables yet */ }
    try {
      const [[r]] = await db().query(`SELECT revives FROM ${worldTable(world, 'umiro_athena_revives')} WHERE account_id = ?`, [accountId]);
      if (r) out.revivePrice = Math.max(out.revivePrice, revivePrice(r.revives));
      const [[slots]] = await db().query(`SELECT v FROM ${worldTable(world, 'umiro_world_info')} WHERE k = 'char_slots'`);
      const oneSlot = Number(slots?.v ?? 1) < 2;
      // A dead character that still exists can be revived (after the auction too, without its belongings); a deleted one is gone.
      const [dead] = await db().query(`SELECT d.char_id, d.name, TIMESTAMPDIFF(MINUTE, UTC_TIMESTAMP(), d.died_at + INTERVAL ${REVIVE_HOURS} HOUR) AS left_min, d.auctioned_at FROM ${worldTable(world, 'umiro_athena_dead')} d JOIN ${worldTable(world, 'char')} c ON c.char_id = d.char_id WHERE d.account_id = ? AND d.revived_at IS NULL ORDER BY d.died_at DESC`, [accountId]);
      for (const d of dead) out.dead.push({
        charId: Number(d.char_id), name: d.name, revivable: true, world,
        auctioned: Boolean(d.auctioned_at) || (oneSlot && Number(d.left_min) <= 0),
        hoursLeft: oneSlot && !d.auctioned_at ? Math.max(0, Math.floor(Number(d.left_min) / 60)) : null,
      });
    } catch { /* that server hasn't made its tables yet */ }
  }
  return out;
}

/** Sets the episode a member plays on Athena's Server (0 = the newest open one). The episode has to be switched on. When it runs on
 *  Athena's other server, the member's characters move there first (moveAthenaChars); a character whose class came later than the
 *  episode stays where it is (Salem, 2026-12-28: "if a user tries to transfer from a most recent episode to an older one but doesnt
 *  have the right class they cant enter; unless they create a new character"). Takes effect at their next login. */
export async function setAthenaChoice(accountId, step, openSteps = null) {
  const open = openSteps instanceof Set ? openSteps : await readAthenaOpen();
  if (step && !ATHENA_STEPS.includes(step)) return { status: 400, body: { error: 'Which episode?' } };
  if (step && !open.has(step)) return { status: 409, body: { error: `${athenaStepName(step)} is closed for now. Pick another episode.` } };
  const target = step || athenaNewestOpen(open);
  if (!target) return { status: 409, body: { error: "Every episode of Athena's Server is closed for now. Try again later." } };
  const world = athenaWorldOf(target);
  const other = world === 'odin' ? 'odinre' : 'odin';
  const move = await moveAthenaChars(accountId, other, world, target);
  if (move.status !== 200) return move;
  await db().query(`CREATE TABLE IF NOT EXISTS ${odinTable('umiro_athena_choice')} (account_id INT UNSIGNED NOT NULL PRIMARY KEY, step INT NOT NULL, chosen_at DATETIME NOT NULL) ENGINE=InnoDB`);
  if (!step) await db().query(`DELETE FROM ${odinTable('umiro_athena_choice')} WHERE account_id = ?`, [accountId]);
  else await db().query(`INSERT INTO ${odinTable('umiro_athena_choice')} (account_id, step, chosen_at) VALUES (?, ?, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE step = VALUES(step), chosen_at = VALUES(chosen_at)`, [accountId, step]);
  return { status: 200, body: { ok: true, choice: step, name: athenaStepName(target), world, moved: move.body.moved, stayed: move.body.stayed } };
}

// The tables that belong to one character, moved with it between Athena's servers (rAthena's sql-files/main.sql; both servers use
// the same rAthena, so the same columns). Rows with their own id column get a new id on the other server.
const MOVE_CHAR_TABLES = ['skill', 'hotkey', 'memo', 'quest', 'achievement', 'sc_data', 'skillcooldown', 'bonus_script', 'char_reg_num', 'char_reg_str', 'friends'];
const MOVE_ITEM_TABLES = ['inventory', 'cart_inventory'];
const CARD0_PET = 0x0100; // rAthena's src/map/itemdb.hpp: a pet egg's card0; card1 and card2 hold the pet's id (low and high word)
const columnCache = new Map();
async function columnsOf(conn, world, table) {
  const key = `${world}.${table}`;
  if (!columnCache.has(key)) {
    const [rows] = await conn.query(`SELECT column_name AS c, extra AS x FROM information_schema.columns WHERE table_schema = ? AND table_name = ? ORDER BY ordinal_position`, [config.worldDb[world], table]);
    columnCache.set(key, rows.map(r => ({ name: r.c ?? r.C ?? r.column_name, auto: /auto_increment/i.test(r.x ?? r.X ?? '') })));
  }
  return columnCache.get(key);
}
const q = name => `\`${String(name).replace(/`/g, '')}\``;
function worldTable(world, name) { return `${q(config.worldDb[world])}.${q(name)}`; }
/** Copies rows of `table` from one server to the other, with `set` replacing columns (for example the new char_id), and the auto id
 *  left for the other server to give. Returns how many rows were copied. */
async function copyRows(conn, from, to, table, where, params, set = {}) {
  const cols = (await columnsOf(conn, to, table)).filter(c => !c.auto);
  const fromCols = new Set((await columnsOf(conn, from, table)).map(c => c.name));
  const use = cols.filter(c => fromCols.has(c.name) || c.name in set);
  const select = use.map(c => (c.name in set ? conn.escape(set[c.name]) : q(c.name))).join(', ');
  const [r] = await conn.query(`INSERT INTO ${worldTable(to, table)} (${use.map(c => q(c.name)).join(', ')}) SELECT ${select} FROM ${worldTable(from, table)} WHERE ${where}`, params);
  return r.affectedRows;
}
/** Copies item rows from `table` on one server into the other server's stash (`kind` = where they came from). */
async function stashRows(conn, from, table, to, where, params, set, kind) {
  const stash = new Set((await columnsOf(conn, to, 'umiro_athena_stash')).filter(c => !c.auto).map(c => c.name));
  const src = (await columnsOf(conn, from, table)).filter(c => !c.auto).map(c => c.name).filter(c => stash.has(c) && !['stash_from', 'stashed_at', 'stash_account'].includes(c));
  const extra = Object.keys(set).filter(c => stash.has(c) && !src.includes(c));
  const cols = [...src, ...extra];
  const select = cols.map(c => (c in set ? conn.escape(set[c]) : q(c))).join(', ');
  const keepWhen = table === 'umiro_athena_stash' ? 'stashed_at' : 'UTC_TIMESTAMP()';
  await conn.query(`INSERT INTO ${worldTable(to, 'umiro_athena_stash')} (${cols.map(q).join(', ')}, stash_from, stashed_at) SELECT ${select}, ${conn.escape(kind)}, ${keepWhen} FROM ${worldTable(from, table)} WHERE ${where}`, params);
}
/** Puts kept-aside items from one server's stash back into an item table on the other server. */
async function unstashRows(conn, from, to, table, where, params, set) {
  const stash = new Set((await columnsOf(conn, from, 'umiro_athena_stash')).map(c => c.name));
  const cols = (await columnsOf(conn, to, table)).filter(c => !c.auto).map(c => c.name).filter(c => stash.has(c) || c in set);
  await conn.query(`INSERT INTO ${worldTable(to, table)} (${cols.map(q).join(', ')}) SELECT ${cols.map(c => (c in set ? conn.escape(set[c]) : q(c))).join(', ')} FROM ${worldTable(from, 'umiro_athena_stash')} WHERE ${where}`, params);
}
/** Kept-aside items (umiro_athena_stash on each server): an item the server a character moves to doesn't have (its item list,
 *  umiro_item_known, made by entrypoint.sh) waits there, and comes back the next time the character moves to a server that has it. */
async function ensureStash(conn, world) {
  await conn.query(`CREATE TABLE IF NOT EXISTS ${worldTable(world, 'umiro_athena_stash')} LIKE ${worldTable(world, 'inventory')}`);
  const cols = (await columnsOf(conn, world, 'umiro_athena_stash')).map(c => c.name);
  if (!cols.includes('stash_from')) {
    await conn.query(`ALTER TABLE ${worldTable(world, 'umiro_athena_stash')} ADD COLUMN stash_from VARCHAR(16) NOT NULL DEFAULT 'inventory', ADD COLUMN stashed_at DATETIME NULL, ADD COLUMN stash_account INT UNSIGNED NOT NULL DEFAULT 0, ADD KEY stash_account (stash_account)`);
    columnCache.delete(`${world}.umiro_athena_stash`);
  }
}

/** Moves a member's Athena's characters from one server to the other (Salem, 2026-12-28, two servers). Every character whose class
 *  the episode has moves, with its items, skills, quests, pet and homunculus; an item the other server doesn't have is kept aside
 *  until it comes back. A character stays where it is when its class came later than the episode, it died on the last episode, it
 *  leads a guild or party, its name is taken there, or the other server has no free slot. Storage and the account's own saved
 *  values move once no character is left behind. Nothing moves while any of the member's Athena's characters is in the game. */
export async function moveAthenaChars(accountId, from, to, step) {
  const conn = await db().getConnection();
  const moved = [];
  const stayed = [];
  try {
    let chars;
    try {
      [chars] = await conn.query(`SELECT char_id, name, class, char_num, guild_id, party_id, pet_id, homun_id FROM ${worldTable(from, 'char')} WHERE account_id = ?`, [accountId]);
    } catch { return { status: 200, body: { moved, stayed } }; } // that server hasn't made its tables yet: nothing to move
    if (!chars.length) return { status: 200, body: { moved, stayed } };
    let slots = 1;
    try {
      const [[v]] = await conn.query(`SELECT v FROM ${worldTable(to, 'umiro_world_info')} WHERE k = 'char_slots'`);
      slots = Number(v?.v || 1);
      // Slots bought with Union Tokens count on both of Athena's servers (npc/umiro_char_slots.txt; Salem, 2026-12-28), at most 6.
      const [[b]] = await conn.query(`SELECT bought FROM ${odinTable('umiro_char_slots')} WHERE account_id = ?`, [accountId]).catch(() => [[null]]);
      slots = Math.min(6, slots + Number(b?.bought || 0));
    } catch {
      return { status: 503, body: { error: `Athena's ${to === 'odinre' ? 'renewal' : 'classic'} server hasn't started yet. Try again in a few minutes.` } };
    }
    await ensureStash(conn, from);
    await ensureStash(conn, to);
    await conn.beginTransaction();
    const [[on]] = await conn.query(`SELECT (SELECT COUNT(*) FROM ${worldTable(from, 'char')} WHERE account_id = ? AND online = 1) + (SELECT COUNT(*) FROM ${worldTable(to, 'char')} WHERE account_id = ? AND online = 1) AS n`, [accountId, accountId]);
    if (Number(on.n)) { await conn.rollback(); return { status: 409, body: { error: "Log out of Athena's Server first, then pick the episode again." } }; }
    await conn.query(`SELECT char_id FROM ${worldTable(from, 'char')} WHERE account_id = ? FOR UPDATE`, [accountId]);
    const [taken] = await conn.query(`SELECT char_num FROM ${worldTable(to, 'char')} WHERE account_id = ? FOR UPDATE`, [accountId]);
    const used = new Set(taken.map(t => Number(t.char_num)));
    let known = null;
    const keepDrop = () => [known ? `nameid IN (SELECT nameid FROM ${worldTable(to, 'umiro_item_known')})` : '1 = 1', known ? `nameid NOT IN (SELECT nameid FROM ${worldTable(to, 'umiro_item_known')})` : '1 = 0'];
    try { const [k] = await conn.query(`SELECT COUNT(*) AS n FROM ${worldTable(to, 'umiro_item_known')}`); if (Number(k[0].n)) known = true; } catch { known = null; }
    const [keep, drop] = keepDrop();
    for (const ch of chars) {
      const name = ch.name;
      const jobStep = athenaJobStep(ch.class);
      if (jobStep > step) { stayed.push({ name, why: 'class', opensAt: athenaStepName(jobStep) }); continue; }
      try {
        const [[d]] = await conn.query(`SELECT 1 AS x FROM ${worldTable(from, 'umiro_athena_dead')} WHERE char_id = ? AND revived_at IS NULL`, [ch.char_id]);
        if (d) { stayed.push({ name, why: 'dead' }); continue; }
      } catch { /* no deaths there yet */ }
      if (Number(ch.guild_id)) {
        const [[g]] = await conn.query(`SELECT 1 AS x FROM ${worldTable(from, 'guild')} WHERE guild_id = ? AND char_id = ?`, [ch.guild_id, ch.char_id]);
        if (g) { stayed.push({ name, why: 'guild leader' }); continue; }
      }
      if (Number(ch.party_id)) {
        const [[p]] = await conn.query(`SELECT 1 AS x FROM ${worldTable(from, 'party')} WHERE party_id = ? AND leader_char = ?`, [ch.party_id, ch.char_id]);
        if (p) { stayed.push({ name, why: 'party leader' }); continue; }
      }
      const [[dup]] = await conn.query(`SELECT 1 AS x FROM ${worldTable(to, 'char')} WHERE name = ?`, [name]);
      if (dup) { stayed.push({ name, why: 'name taken' }); continue; }
      let slot = 0;
      while (used.has(slot) && slot < slots) slot++;
      if (slot >= slots) { stayed.push({ name, why: 'no free slot' }); continue; }
      used.add(slot);
      // The pet out of its egg and the homunculus get new ids on the other server.
      const petMap = new Map();
      const [pets] = await conn.query(`SELECT pet_id FROM ${worldTable(from, 'pet')} WHERE char_id = ? OR pet_id = ?`, [ch.char_id, ch.pet_id || -1]);
      let homun = 0;
      const charSet = { char_num: slot, guild_id: 0, party_id: 0, pet_id: 0, homun_id: 0, elemental_id: 0, online: 0 };
      await copyRows(conn, from, to, 'char', 'char_id = ?', [ch.char_id], charSet);
      const [[nc]] = await conn.query(`SELECT char_id FROM ${worldTable(to, 'char')} WHERE name = ?`, [name]);
      const newId = Number(nc.char_id);
      for (const p of pets) {
        await copyRows(conn, from, to, 'pet', 'pet_id = ?', [p.pet_id], { char_id: newId, account_id: accountId });
        const [[np]] = await conn.query(`SELECT LAST_INSERT_ID() AS id`);
        petMap.set(Number(p.pet_id), Number(np.id));
      }
      if (Number(ch.pet_id) && petMap.has(Number(ch.pet_id))) await conn.query(`UPDATE ${worldTable(to, 'char')} SET pet_id = ? WHERE char_id = ?`, [petMap.get(Number(ch.pet_id)), newId]);
      if (Number(ch.homun_id)) {
        const n = await copyRows(conn, from, to, 'homunculus', 'homun_id = ?', [ch.homun_id], { char_id: newId });
        if (n) {
          const [[nh]] = await conn.query(`SELECT LAST_INSERT_ID() AS id`);
          homun = Number(nh.id);
          await copyRows(conn, from, to, 'skill_homunculus', 'homun_id = ?', [ch.homun_id], { homun_id: homun });
          await conn.query(`UPDATE ${worldTable(to, 'char')} SET homun_id = ? WHERE char_id = ?`, [homun, newId]);
        }
      }
      for (const t of MOVE_CHAR_TABLES) await copyRows(conn, from, to, t, 'char_id = ?', [ch.char_id], { char_id: newId });
      // Moving back to the classic server: a renewal land may not be there, so the character starts in Prontera.
      if (to === 'odin') await conn.query(`UPDATE ${worldTable(to, 'char')} SET last_map = 'prontera', last_x = 156, last_y = 191, save_map = 'prontera', save_x = 156, save_y = 191 WHERE char_id = ?`, [newId]);
      // Items: the ones the other server has go straight in (unequipped when the episode's rules say so: npc/umiro_athena.txt); the
      // others wait in the stash. Items kept aside earlier come back when this server has them.
      for (const t of MOVE_ITEM_TABLES) {
        await copyRows(conn, from, to, t, `char_id = ? AND ${keep}`, [ch.char_id], { char_id: newId });
        await stashRows(conn, from, t, to, `char_id = ? AND ${drop}`, [ch.char_id], { char_id: newId, equip: 0 }, t);
        await unstashRows(conn, from, to, t, `char_id = ? AND stash_from = ? AND ${keep}`, [ch.char_id, t], { char_id: newId });
        await stashRows(conn, from, 'umiro_athena_stash', to, `char_id = ? AND stash_from = ? AND ${drop}`, [ch.char_id, t], { char_id: newId }, t);
      }
      for (const [oldPet, newPet] of petMap) {
        for (const t of [...MOVE_ITEM_TABLES, 'umiro_athena_stash']) {
          await conn.query(`UPDATE ${worldTable(to, t)} SET card1 = ?, card2 = ? WHERE char_id = ? AND card0 = ? AND card1 = ? AND card2 = ?`, [newPet & 0xffff, (newPet >>> 16) & 0xffff, newId, CARD0_PET, oldPet & 0xffff, (oldPet >>> 16) & 0xffff]);
        }
      }
      // Off the old server.
      for (const t of [...MOVE_CHAR_TABLES, ...MOVE_ITEM_TABLES, 'umiro_athena_stash']) await conn.query(`DELETE FROM ${worldTable(from, t)} WHERE char_id = ?`, [ch.char_id]);
      if (Number(ch.guild_id)) await conn.query(`DELETE FROM ${worldTable(from, 'guild_member')} WHERE char_id = ?`, [ch.char_id]);
      for (const oldPet of petMap.keys()) await conn.query(`DELETE FROM ${worldTable(from, 'pet')} WHERE pet_id = ?`, [oldPet]);
      if (homun) {
        await conn.query(`DELETE FROM ${worldTable(from, 'skill_homunculus')} WHERE homun_id = ?`, [ch.homun_id]);
        await conn.query(`DELETE FROM ${worldTable(from, 'homunculus')} WHERE homun_id = ?`, [ch.homun_id]);
      }
      await conn.query(`DELETE FROM ${worldTable(from, 'char')} WHERE char_id = ?`, [ch.char_id]);
      moved.push({ name, from, to, charId: newId });
    }
    // Storage and the account's own saved values follow once no character is left on the old server.
    const [[left]] = await conn.query(`SELECT COUNT(*) AS n FROM ${worldTable(from, 'char')} WHERE account_id = ?`, [accountId]);
    if (moved.length && !Number(left.n)) {
      // Storage items the other server doesn't have wait in its stash under the account (char_id 0, stash_account).
      await copyRows(conn, from, to, 'storage', `account_id = ? AND ${keep}`, [accountId]);
      await stashRows(conn, from, 'storage', to, `account_id = ? AND ${drop}`, [accountId], { char_id: 0, stash_account: accountId }, 'storage');
      await unstashRows(conn, from, to, 'storage', `stash_account = ? AND stash_from = 'storage' AND ${keep}`, [accountId], { account_id: accountId });
      await stashRows(conn, from, 'umiro_athena_stash', to, `stash_account = ? AND stash_from = 'storage' AND ${drop}`, [accountId], { char_id: 0, stash_account: accountId }, 'storage');
      await conn.query(`DELETE FROM ${worldTable(from, 'umiro_athena_stash')} WHERE stash_account = ? AND stash_from = 'storage'`, [accountId]);
      await conn.query(`DELETE FROM ${worldTable(from, 'storage')} WHERE account_id = ?`, [accountId]);
      for (const t of ['acc_reg_num', 'acc_reg_str']) {
        await conn.query(`DELETE FROM ${worldTable(to, t)} WHERE account_id = ?`, [accountId]);
        await copyRows(conn, from, to, t, 'account_id = ?', [accountId]);
        await conn.query(`DELETE FROM ${worldTable(from, t)} WHERE account_id = ?`, [accountId]);
      }
    }
    await conn.commit();
    if (moved.length) await logEvent('info', to, `Game account ${accountId} moved ${moved.map(m => m.name).join(', ')} to Athena's ${to === 'odinre' ? 'renewal' : 'classic'} server for ${athenaStepName(step)}${stayed.length ? `; stayed: ${stayed.map(x => `${x.name} (${x.why})`).join(', ')}` : ''}.`);
    return { status: 200, body: { moved, stayed } };
  } catch (error) {
    await conn.rollback().catch(() => {});
    await logEvent('error', to, `Moving game account ${accountId}'s characters to Athena's ${to === 'odinre' ? 'renewal' : 'classic'} server failed: ${error.message}`.slice(0, 300));
    return { status: 500, body: { error: "Your characters couldn't be moved just now, and nothing changed. Try again in a minute." } };
  } finally { conn.release(); }
}

/** Revives a member's dead Athena's character for 100 Union Tokens (10 more each time after) taken from their characters and storage
 *  on the same Athena's server. All of it in one database transaction, and only while none of their Athena's characters is in the
 *  game (a character in the game keeps its bag in the world's memory and would write the tokens back). */
export async function reviveAthena(accountId, charId) {
  let world = null;
  for (const w of ['odinre', 'odin']) {
    try {
      const [[d]] = await db().query(`SELECT 1 AS x FROM ${worldTable(w, 'umiro_athena_dead')} WHERE char_id = ? AND account_id = ? AND revived_at IS NULL`, [charId, accountId]);
      if (d) { world = w; break; }
    } catch { /* not made yet */ }
  }
  if (!world) return { status: 404, body: { error: 'That character has nothing to revive.' } };
  const T = name => worldTable(world, name);
  const conn = await db().getConnection();
  try {
    await conn.beginTransaction();
    const [[dead]] = await conn.query(`SELECT d.name, c.online
      FROM ${T('umiro_athena_dead')} d JOIN ${T('char')} c ON c.char_id = d.char_id WHERE d.char_id = ? AND d.account_id = ? AND d.revived_at IS NULL FOR UPDATE`, [charId, accountId]);
    if (!dead) { await conn.rollback(); return { status: 404, body: { error: 'That character has nothing to revive.' } }; }
    if (Number(dead.online)) { await conn.rollback(); return { status: 409, body: { error: `${dead.name} is still in the game. Try again in a minute.` } }; }
    const [[rv]] = await conn.query(`SELECT revives FROM ${T('umiro_athena_revives')} WHERE account_id = ? FOR UPDATE`, [accountId]);
    const price = revivePrice(rv?.revives);
    const [[on]] = await conn.query(`SELECT COUNT(*) AS n FROM ${T('char')} WHERE account_id = ? AND online = 1`, [accountId]);
    if (Number(on.n)) { await conn.rollback(); return { status: 409, body: { error: "Log out of Athena's Server first: your Union Tokens are taken from your Athena's characters." } }; }
    // OneeeMorePatchhh (Salem, 2026-12-28: "Athena's unionTokens can only be used in Athena's Server"): ~~from Salem's characters~~.
    const [rows] = await conn.query(`SELECT 'inventory' AS src, i.id, i.amount FROM ${T('inventory')} i JOIN ${T('char')} c ON c.char_id = i.char_id WHERE c.account_id = ? AND i.nameid = ? AND i.equip = 0
      UNION ALL SELECT 'storage', s.id, s.amount FROM ${T('storage')} s WHERE s.account_id = ? AND s.nameid = ? FOR UPDATE`, [accountId, UNION_TOKEN_ID, accountId, UNION_TOKEN_ID]);
    const have = rows.reduce((n, r) => n + Number(r.amount), 0);
    if (have < price) { await conn.rollback(); return { status: 402, body: { error: `Reviving takes ${price} Union Tokens, and your Athena's characters have ${have}. Athena's Union Tokens come from the Union Token Exchanger in Prontera.`, have, price } }; }
    let need = price;
    for (const r of rows) {
      if (!need) break;
      const take = Math.min(need, Number(r.amount));
      if (take === Number(r.amount)) await conn.query(`DELETE FROM ${T(r.src)} WHERE id = ?`, [r.id]);
      else await conn.query(`UPDATE ${T(r.src)} SET amount = amount - ? WHERE id = ?`, [take, r.id]);
      need -= take;
    }
    // CHANGEEEPATCH (Salem, 2027-01-01): "be sure all these charges are getting logged and user id 1 admin can see them cause theyre
    // logged that these people paid before they got their items". The charge is written to the world's umiro_token_spend in this same
    // transaction, before the character comes back; processTokenSpends sends it to uminion.com like the NPCs' purchases (the wallet log
    // in Admin Hub -> Store -> unionTokens, user id 1 only).
    await conn.query(`INSERT INTO ${T('umiro_token_spend')} (account_id, char_id, char_name, tokens, have, what, source) VALUES (?, ?, ?, ?, ?, ?, 'game')`,
      [accountId, charId, String(dead.name).slice(0, 30), price, have, `Revive of ${dead.name} on Athena's Server`.slice(0, 120)]);
    await conn.query(`UPDATE ${T('umiro_athena_dead')} SET revived_at = UTC_TIMESTAMP() WHERE char_id = ?`, [charId]);
    await conn.query(`INSERT INTO ${T('umiro_athena_revives')} (account_id, revives, last_at) VALUES (?, 1, UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE revives = revives + 1, last_at = UTC_TIMESTAMP()`, [accountId]);
    await conn.query(`UPDATE ${T('char')} SET hp = max_hp, sp = max_sp WHERE char_id = ?`, [charId]);
    await conn.commit();
    await logEvent('info', world, `${dead.name} was revived for ${price} Union Tokens (game account ${accountId}).`);
    return { status: 200, body: { ok: true, name: dead.name, price, tokensLeft: have - price, nextPrice: price + REVIVE_STEP } };
  } catch (error) {
    await conn.rollback().catch(() => {});
    throw error;
  } finally { conn.release(); }
}

// Salem's Server red skulls (npc/umiro_skull.txt keeps the table; the game page asks every 10 seconds, so the answer is kept 5).
// aRO and ScholahRO keep their own (each Salem-like world has its own umiro_skulls).
const skullCaches = {};
export async function skullNames(world = 'salem') {
  const cache = skullCaches[world];
  if (cache && Date.now() - cache.at < 5000) return cache.names;
  const t = name => `\`${config.worldDb[world].replace(/`/g, '')}\`.\`${name}\``;
  try {
    const [rows] = await db().query(`SELECT s.name FROM ${t('umiro_skulls')} s JOIN ${t('char')} c ON c.char_id = s.char_id WHERE s.until > UNIX_TIMESTAMP() AND c.online = 1 LIMIT 2000`);
    skullCaches[world] = { at: Date.now(), names: rows.map(r => r.name) };
  } catch { skullCaches[world] = { at: Date.now(), names: [] }; }
  return skullCaches[world].names;
}

/** Every episode's switch, from the one table both of Athena's servers read (umiro_athena_open in the classic server's database).
 *  Before Athena's classic server has made the table (its first start), only Chapter 1, Episode 1 counts as open. */
export async function readAthenaOpen() {
  try {
    const [rows] = await db().query(`SELECT step FROM ${odinTable('umiro_athena_open')} WHERE open = 1`);
    return new Set(rows.map(r => Number(r.step)).filter(x => ATHENA_STEPS.includes(x)));
  } catch { return new Set([11]); }
}
/** Switches one of Athena's episodes on or off. Both servers read the switches every 10 seconds (umiro_episode_gate.txt). */
export async function setAthenaStep(step, open, who) {
  await db().query(`CREATE TABLE IF NOT EXISTS ${odinTable('umiro_athena_open')} (step INT NOT NULL PRIMARY KEY, open TINYINT NOT NULL DEFAULT 0, changed_at DATETIME NOT NULL, changed_by VARCHAR(64) NOT NULL DEFAULT '') ENGINE=InnoDB`);
  await db().query(`REPLACE INTO ${odinTable('umiro_athena_open')} (step, open, changed_at, changed_by) VALUES (?, ?, UTC_TIMESTAMP(), ?)`, [step, open ? 1 : 0, String(who).slice(0, 64)]);
  statusCache.at = 0;
  await logEvent('info', athenaWorldOf(step), `Athena's ${step === 11 ? 'Chapter 1, Episode 1' : athenaStepName(step)} was switched ${open ? 'on' : 'off'} (${who}).`);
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
    if (url.pathname === '/umiro/api/status' && req.method === 'GET') {
      const status = await worldStatus();
      // aRO and ScholahRO (Salem, 2026-12-31): only user ids 1 and 3 see them; everyone else's list never names them.
      let memberId = 0;
      if (status.worlds.some(w => w.onlyFor)) { const who = await memberFromRequest(req).catch(() => ({ status: 0 })); if (who.status === 200) memberId = Number(who.member.id); }
      return send(res, 200, { ...status, worlds: status.worlds.filter(w => !w.hidden && (worldOpenTo(w.id, memberId) || config.copiesOpenForTests)).map(({ onlyFor, ...w }) => ({ ...w, ...(onlyFor ? { onlyFew: true } : {}) })) }); // Athena's renewal server is part of Athena's card
    }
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
        return send(res, 200, { fastDelete: canFastDelete(who.member.id), member: who.member.username, hasAccount: Boolean(account), gameUsername: account?.userid ?? gameUsernameFor(who.member.username), locked: account ? Number(account.state) !== 0 : false, login: 'uminion', athena: await athenaForMember(account?.account_id) });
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
      // Admin Hub → umiRO → Athena's switches: { step, open: true | false } switches that one episode, in any order (Salem, 2026-12-28:
      // "toggling them on one after another is not mandatory"). (/athena-open, from V4.01.02's first build, opens the next closed one.)
      if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
      if (!sameOrigin(req)) return send(res, 403, { error: 'Not allowed from this page.' });
      const who = await memberFromRequest(req);
      if (who.status !== 200) return send(res, who.status === 503 ? 503 : 401, { error: 'Log in to Uminion first.' });
      if (who.member.id !== config.adminUminionId) return send(res, 403, { error: 'Only the site owner can do this.' });
      const body = url.pathname.endsWith('/athena-step') ? await readJson(req).catch(() => null) : null;
      statusCache.at = 0;
      const athena = await athenaAdmin(await worldStatus());
      if (!athena) return send(res, 503, { error: "Athena's Server isn't answering." });
      const wantOpen = body ? body.open !== false : true;
      const row = body ? athena.steps.find(x => x.step === Number(body.step)) : athena.steps.find(x => x.canOpen);
      if (!row) return send(res, 409, { error: body ? 'That step is not one of Athena\'s.' : 'Every episode is already open.' });
      if (wantOpen && row.open) return send(res, 409, { error: `${row.name} is already open.` });
      if (wantOpen && !row.ready) return send(res, 409, { error: `${row.name} isn't built and tested yet.` });
      if (!wantOpen && !row.open) return send(res, 409, { error: `${row.name} is already closed.` });
      await setAthenaStep(row.step, wantOpen, `account ${who.member.id}, Admin Hub`);
      return send(res, 200, { ok: true, step: row.step, name: row.name, open: wantOpen, reached: row.reached, world: row.world });
    }
    if (url.pathname === '/umiro/api/admin/tokens') {
      // Admin Hub → umiRO → Union Tokens (Salem, 2026-12-28): { on: true | false }, the switch that turns them on before Athena's Server
      // opens the third classes (they turn on by themselves then, whatever this says).
      if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
      if (!sameOrigin(req)) return send(res, 403, { error: 'Not allowed from this page.' });
      const who = await memberFromRequest(req);
      if (who.status !== 200) return send(res, who.status === 503 ? 503 : 401, { error: 'Log in to Uminion first.' });
      if (who.member.id !== config.adminUminionId) return send(res, 403, { error: 'Only the site owner can do this.' });
      const body = await readJson(req).catch(() => null);
      if (typeof body?.on !== 'boolean') return send(res, 400, { error: 'On or off?' });
      const t = await setTokensAdmin(body.on, `account ${who.member.id}, Admin Hub`);
      return send(res, 200, { ok: true, ...t });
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
    if (url.pathname === '/umiro/api/characters/fast-delete') {
      // CHANGEEEPATCH (Salem, 2027-01-01): user ids 1 and 3 hold a character that sits out its deletion countdown on the character
      // screen; the game page asks here to end the countdown now, then sends the game's own final delete (the character server does the
      // deleting, as after a full countdown). Only a countdown already started, only for their own character, only while it is not in
      // the game.
      if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
      if (!sameOrigin(req)) return send(res, 403, { error: 'Not allowed from this page.' });
      const who = await memberFromRequest(req);
      if (who.status !== 200) return send(res, who.status === 503 ? 503 : 401, { error: 'Log in to Uminion first.' });
      if (!canFastDelete(who.member.id)) return send(res, 403, { error: 'Only user ids 1 and 3 can fast forward a deletion.' });
      if (rateLimited(`fastdel:${who.member.id}`, 30)) return send(res, 429, { error: 'Too many tries. Wait a minute and try again.' });
      let body;
      try { body = await readJson(req); } catch { return send(res, 400, { error: 'Bad request.' }); }
      const world = String(body?.world || '');
      const charId = Number(body?.charId);
      if (!config.worldDb[world] || !Number.isInteger(charId) || charId < 1) return send(res, 400, { error: 'Bad request.' });
      const account = await findAccount(who.member.id);
      if (!account) return send(res, 404, { error: 'No game account.' });
      const [done] = await db().query(`UPDATE ${worldTable(world, 'char')} SET delete_date = UNIX_TIMESTAMP() - 1 WHERE char_id = ? AND account_id = ? AND delete_date > 0 AND online = 0`,
        [charId, account.account_id]);
      if (!done.affectedRows) return send(res, 409, { error: 'That character is not waiting to be deleted.' });
      await logEvent('info', world, `User id ${who.member.id} fast forwarded the deletion of character ${charId} (game account ${account.account_id}).`);
      return send(res, 200, { ok: true });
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
      const step = Number(body?.step || 0);
      if (!Number.isInteger(step) || step < 0) return send(res, 400, { error: 'Which episode?' });
      const result = await setAthenaChoice(Number(account.account_id), step);
      return send(res, result.status, result.body);
    }
    if (url.pathname === '/umiro/api/skulls') {
      if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
      const sw = url.searchParams.get('world') || 'salem';
      return send(res, 200, { world: sw, names: salemLike(sw) ? await skullNames(sw) : [] });
    }
    if (url.pathname === '/umiro/api/races') {
      // The races a world's creation screen offers (Salem, 2026-12-28, MiniPatchOneMore; Athena's: three until Chapter 7, Episode 1).
      if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed' });
      const world = url.searchParams.get('world');
      if (!WORLD_IDS.includes(world)) return send(res, 400, { error: 'Which world?' });
      return send(res, 200, { world, ...racesForWorld(world, world === 'odinre' ? await readAthenaOpen() : new Set()) });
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
      // MiiiiniPatch: the Ghost race is paid as this member (their own login), like the in-game purchases.
      const result = await setCreationSkin(who.member.id, body, { token: readTokenCookie(req.headers.cookie), forwardedFor: req.headers['x-forwarded-for'] });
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

// ---------------------------------------------------------------- Union Tokens: on or off, and the purchase log (OneeeMorePatchhh)
// Salem (2026-12-28): Union Tokens turn on by themselves when Athena's Server opens the third classes (lib.mjs tokensOn), or earlier with
// the Admin Hub's switch (umiro_settings 'tokens_on'). Every minute the portal writes the answer to each world's umiro_world_info
// ('tokens_on'), where the game reads it (npc/umiro_tokens.txt F_UmiTokensOn). Every unionDollar purchase on every world is logged step
// by step in umiro_token_log (asked, sending, paid, refused, unsure, tokens handed over): the tokens are handed over only after the
// website has taken the dollars ('paid'). Kept 7 days, or 90 days for a purchase with an error (TOKEN_LOG_DAYS, TOKEN_ERROR_LOG_DAYS).
let lastAthenaStep = 0;
let lastTokensOn = null;
async function tokenSettings() {
  // Salem (2026-12-31, MiniPatchesAgain): "we are able to turn it on now". The switch starts on: until the admin switches it off in the
  // Admin Hub (which writes '0'), Union Tokens and the unionDollar exchange are on, on every world.
  let adminOn = true;
  try { const [[r]] = await db().query(`SELECT v FROM ${loginTable('umiro_settings')} WHERE k = 'tokens_on'`); adminOn = r ? r.v === '1' : true; } catch { /* not made yet: on */ }
  if (!lastAthenaStep) {
    try {
      const [rows] = await db().query(`SELECT varname, value FROM \`${config.worldDb.odin.replace(/`/g, '')}\`.mapreg WHERE varname IN ('$umi_episode', '$umi_chapter') AND \`index\` = 0`);
      const v = Object.fromEntries(rows.map(r => [r.varname, Number(r.value)]));
      if (v.$umi_episode) lastAthenaStep = v.$umi_episode * 10 + (v.$umi_chapter || 0);
    } catch { /* Athena's database not ready */ }
  }
  return { adminOn, athenaStep: lastAthenaStep, on: tokensOn({ adminOn, athenaStep: lastAthenaStep }) };
}
export async function syncTokens() {
  const t = await tokenSettings();
  for (const w of WORLDS) {
    try { await db().query(`INSERT INTO \`${config.worldDb[w.id].replace(/`/g, '')}\`.umiro_world_info (k, v) VALUES ('tokens_on', ?) ON DUPLICATE KEY UPDATE v = VALUES(v)`, [t.on ? '1' : '0']); } catch { /* world database not ready */ }
  }
  if (lastTokensOn !== null && lastTokensOn !== t.on) await logEvent('info', null, `Union Tokens switched ${t.on ? 'on' : 'off'} on every world (${t.adminOn ? 'the Admin Hub switch' : t.on ? `Athena's Server opened the third classes` : 'the Admin Hub switch is off and Athena has not opened the third classes'}).`);
  lastTokensOn = t.on;
  return t;
}
export async function setTokensAdmin(on, who) {
  await db().query(`INSERT INTO ${loginTable('umiro_settings')} (k, v) VALUES ('tokens_on', ?) ON DUPLICATE KEY UPDATE v = VALUES(v)`, [on ? '1' : '0']);
  await logEvent('info', null, `The Admin Hub switch for Union Tokens was turned ${on ? 'on' : 'off'} (${who}).`);
  return syncTokens();
}
async function logToken(world, row, step, level, message, memberId = null) {
  try {
    await db().query(`INSERT INTO ${loginTable('umiro_token_log')} (at, world, exchange_id, member_id, account_id, char_name, dollars, tokens, step, level, message) VALUES (UTC_TIMESTAMP(), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [world, Number(row.id), memberId, Number(row.account_id || 0) || null, plain(row.char_name, 30), Number(row.dollars || 0), Number(row.tokens || row.dollars || 0), step, level, plain(message, 300)]);
  } catch { /* the purchase itself goes on; its row in the world's table keeps its state */ }
}
/** Notes each paid purchase whose tokens the game has handed over (credited), once. */
async function logCredits() {
  for (const w of WORLDS) {
    let rows = [];
    try {
      [rows] = await db().query(`SELECT x.id, x.account_id, x.char_name, x.dollars, x.tokens FROM \`${config.worldDb[w.id].replace(/`/g, '')}\`.umiro_ud_exchange x
        WHERE x.state = 'paid' AND x.credited = 1 AND x.done_at >= NOW() - INTERVAL 7 DAY AND NOT EXISTS (SELECT 1 FROM ${loginTable('umiro_token_log')} l WHERE l.world = ? AND l.exchange_id = x.id AND l.step = 'handed')`, [w.id]);
    } catch { continue; } // no exchange on this world yet
    for (const r of rows) await logToken(w.id, r, 'handed', 'info', `${r.tokens} Union Tokens handed to ${plain(r.char_name, 30)} in the game.`);
  }
}
export async function pruneTokenLog() {
  try {
    await db().query(`DELETE FROM ${loginTable('umiro_token_log')} WHERE at < UTC_TIMESTAMP() - INTERVAL ${TOKEN_ERROR_LOG_DAYS} DAY`);
    await db().query(`DELETE l FROM ${loginTable('umiro_token_log')} l LEFT JOIN (SELECT DISTINCT world, exchange_id FROM ${loginTable('umiro_token_log')} WHERE level = 'error') e
      ON e.world = l.world AND e.exchange_id = l.exchange_id WHERE l.at < UTC_TIMESTAMP() - INTERVAL ${TOKEN_LOG_DAYS} DAY AND e.exchange_id IS NULL`);
  } catch { /* next hour */ }
}
/** The Admin Hub's Union Tokens part: on or off and why, and every purchase (newest first) with its steps. */
async function tokensAdmin() {
  const t = await tokenSettings().catch(() => ({ adminOn: false, athenaStep: 0, on: false }));
  let purchases = [];
  const totals = { paid: 0, paidDollars: 0, refused: 0, waiting: 0, errors: 0 };
  try {
    const [rows] = await db().query(`SELECT id, at, world, exchange_id, member_id, account_id, char_name, dollars, tokens, step, level, message FROM ${loginTable('umiro_token_log')} ORDER BY id DESC LIMIT 1000`);
    const by = new Map();
    for (const r of rows.reverse()) {
      const key = `${r.world}:${r.exchange_id}`;
      const p = by.get(key) || { world: r.world, exchangeId: Number(r.exchange_id), memberId: r.member_id === null ? null : Number(r.member_id), accountId: r.account_id === null ? null : Number(r.account_id), character: r.char_name, dollars: Number(r.dollars), tokens: Number(r.tokens), steps: [], state: 'asked', error: false };
      p.steps.push({ at: utc(r.at), step: r.step, level: r.level, message: r.message });
      if (r.step !== 'handed') p.state = r.step; else p.handed = true;
      if (r.level === 'error') p.error = true;
      if (r.member_id !== null) p.memberId = Number(r.member_id);
      by.set(key, p);
    }
    purchases = [...by.values()].reverse().slice(0, 200);
    for (const p of purchases) {
      if (p.state === 'paid') { totals.paid++; totals.paidDollars += p.dollars; } else if (p.state === 'refused') totals.refused++; else totals.waiting++;
      if (p.error) totals.errors++;
    }
  } catch { /* not made yet */ }
  return { ...t, autoStep: TOKENS_AUTO_STEP, autoStepName: athenaStepName(TOKENS_AUTO_STEP), keepDays: TOKEN_LOG_DAYS, keepErrorDays: TOKEN_ERROR_LOG_DAYS, totals, purchases };
}

let exchanging = false;
export async function processExchanges(fetchImpl = fetch) {
  if (exchanging) return 0;
  exchanging = true;
  let done = 0;
  try {
    // Every world has its own exchange (OneeeMorePatchhh: Loki's and Athena's too), and each world's tokens stay on that world.
    for (const world of WORLDS.map(w => w.id)) done += await processWorldExchanges(world, fetchImpl);
  } finally { exchanging = false; }
  return done;
}
async function processWorldExchanges(world, fetchImpl) {
  let done = 0;
  {
    const table = `\`${config.worldDb[world].replace(/`/g, '')}\`.\`umiro_ud_exchange\``;
    let rows;
    try {
      // A row left as 'sending' for 2 minutes (the portal restarted while asking) is asked again like an 'unsure' one: same key, so safe.
      [rows] = await db().query(`SELECT id, account_id, char_name, dollars, tokens, state FROM ${table} WHERE state = 'asked' OR (state = 'unsure' AND updated_at < NOW() - INTERVAL 20 SECOND) OR (state = 'sending' AND updated_at < NOW() - INTERVAL 2 MINUTE) ORDER BY id LIMIT 20`);
    } catch { return 0; } // the Salem world makes the table on its first start
    for (const row of rows) {
      const [claim] = await db().query(`UPDATE ${table} SET state = 'sending', updated_at = NOW() WHERE id = ? AND state = ? AND updated_at < NOW()`, [row.id, row.state]);
      if (!claim.affectedRows) continue;
      const wasUnsure = row.state !== 'asked'; // 'unsure' or a stuck 'sending': the website may already have taken the dollars
      const [links] = await db().query(`SELECT uminion_user_id FROM ${loginTable('umiro_links')} WHERE account_id = ?`, [row.account_id]);
      const memberId = Number(links[0]?.uminion_user_id || 0);
      if (row.state === 'asked') await logToken(world, row, 'asked', 'info', `Asked for ${row.dollars} unionDollars -> ${row.tokens} Union Tokens.`, memberId || null);
      const finish = async (state, message, level = state === 'paid' ? 'info' : 'error') => {
        await db().query(`UPDATE ${table} SET state = ?, message = ?, done_at = IF(? IN ('paid','refused'), NOW(), NULL) WHERE id = ?`, [state, plain(message), state, row.id]);
        if (!(state === 'unsure' && row.state === 'unsure')) await logToken(world, row, state, level, message || (state === 'paid' ? 'The website took the unionDollars.' : ''), memberId || null); // a wait is logged once
      };
      const live = memberId && liveTokens.get(memberId);
      if (!live) {
        await finish(wasUnsure ? 'unsure' : 'refused', wasUnsure ? 'Still waiting for the website; ask Salem again after you log in.' : `${salemLike(world) ? 'Salem' : 'The exchange'} could not reach your Uminion account. Log in to umiRO from uminion.com and ask again. Nothing was taken.`);
        continue;
      }
      let res, body = {};
      try {
        const headers = { cookie: `token=${live.token}`, 'content-type': 'application/json', accept: 'application/json' };
        if (live.forwardedFor) headers['x-forwarded-for'] = String(live.forwardedFor);
        res = await fetchImpl(`${config.uhubApi}/api/uniondollars/umiro-tokens`, { method: 'POST', headers, body: JSON.stringify({ dollars: Number(row.dollars), request_key: `umiro-${world}-${row.id}`, character: plain(row.char_name, 30), world: world === 'odinre' ? 'odin' : world }), signal: AbortSignal.timeout(8000) });
        body = await res.json().catch(() => ({}));
      } catch { res = null; }
      if (res && (res.status === 200 || res.status === 201) && body.ok) {
        const left = Number(body.union_dollars?.available);
        await finish('paid', Number.isFinite(left) ? `You have $${(left / 100).toFixed(2)} unionDollars left.` : '');
      } else if (res && (res.status === 400 || res.status === 409)) {
        await finish('refused', `${plain(body.error, 150) || 'The website said no.'} Nothing was taken.`, 'warn');
      } else if (res && (res.status === 401 || res.status === 403) && !wasUnsure) {
        await finish('refused', res.status === 403 ? 'Your Uminion account can\'t do that right now. Nothing was taken.' : 'Your Uminion login has run out. Log in to uminion.com again and ask Salem. Nothing was taken.');
      } else {
        await finish('unsure', 'The website has not answered yet. Nothing is lost: if it goes through, Salem keeps your tokens for you.');
      }
      done++;
    }
  }
  return done;
}

// ---------------------------------------------------------------- unionTokens bought on uminion, spent in the game (MiiiiniPatch)
// Salem (2026-12-30): "when there's X amount unionTokens there? they show up in RO as they have X amount of unionTokens" / "the unionToken
// they had, gets spent, got logged it got spent; user acquires item ... umiMail sends them and user id 1 admin ... and the unionTokens go to
// the uminionUnionTokenWallet". The website keeps the tokens (uhub-api/server/union-tokens.ts); the game never holds them. This portal:
//   * writes each playing member's uminion balance into every world's umiro_web_tokens (syncWebTokensFor), when they open the game, every
//     20 seconds while they play, and after each purchase, so the NPCs can show it (npc/umiro_tokens.txt F_UmiTokens);
//   * sends each purchase an NPC writes to umiro_token_spend (processTokenSpends, every 1.5 seconds with the exchanges) to
//     POST /api/uniontokens/umiro-spend as the member (their own login, only while they have the game open, like the unionDollar
//     exchange): 'website' rows take the tokens, 'game' rows record tokens the game itself took, 'short' rows log "not enough".
//     One request key per row, so a row asked again (the website didn't answer) is never paid twice.
const UHUB_WORLD = { odin: 'odin', odinre: 'odinre', loki: 'loki', salem: 'salem', aro: 'aro', scholah: 'scholah' };
/** One purchase asked of the website as the member. Answers { result: 'paid' | 'again' | 'refused' | 'unsure', balance, message, short }. */
export async function spendWebTokens({ token, forwardedFor, fetchImpl = fetch, world, tokens, what, key, character = '', source = 'website', have = 0 }) {
  if (!token) return { result: 'refused', message: 'Log in to umiRO from uminion.com and try again. Nothing was taken.' };
  try {
    const headers = { cookie: `token=${token}`, 'content-type': 'application/json', accept: 'application/json' };
    if (forwardedFor) headers['x-forwarded-for'] = String(forwardedFor);
    const res = await fetchImpl(`${config.uhubApi}/api/uniontokens/umiro-spend`, { method: 'POST', headers, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ tokens, what: plain(what, 120), world: UHUB_WORLD[world] || world, request_key: key, character: plain(character, 30), source, have }) });
    const body = await res.json().catch(() => ({}));
    const balance = Number.isFinite(Number(body.balance)) ? Number(body.balance) : null;
    if (res.status === 200 || res.status === 201) return { result: body.result === 'short' ? 'logged' : body.result === 'again' ? 'again' : 'paid', balance, pack: body.pack || null };
    if (res.status === 400 || res.status === 409) return { result: 'refused', balance, message: `${plain(body.error, 150) || 'uminion.com said no.'}`, short: /and you have/.test(String(body.error || '')) };
    if (res.status === 401 || res.status === 403) return { result: 'refused', message: 'Your uminion login has run out. Log in to uminion.com again. Nothing was taken.' };
    return { result: 'unsure', message: 'uminion.com has not answered yet.' };
  } catch { return { result: 'unsure', message: 'uminion.com has not answered yet.' }; }
}

/** Writes a member's uminion unionTokens into every world (asks the website first when `balance` isn't given). */
export async function syncWebTokensFor(memberId, balance = null, fetchImpl = fetch) {
  const account = await findAccount(memberId).catch(() => null);
  if (!account) return null;
  let n = balance;
  if (n === null || n === undefined) {
    const live = liveTokens.get(memberId);
    if (!live) return null;
    try {
      const headers = { cookie: `token=${live.token}`, accept: 'application/json' };
      if (live.forwardedFor) headers['x-forwarded-for'] = String(live.forwardedFor);
      const res = await fetchImpl(`${config.uhubApi}/api/uniontokens`, { headers, signal: AbortSignal.timeout(5000) });
      if (!res.ok) return null;
      n = Number((await res.json().catch(() => ({}))).balance);
    } catch { return null; }
  }
  if (!Number.isInteger(n) || n < 0) return null;
  for (const w of WORLDS) {
    try { await db().query(`INSERT INTO \`${config.worldDb[w.id].replace(/`/g, '')}\`.umiro_web_tokens (account_id, balance) VALUES (?, ?) ON DUPLICATE KEY UPDATE balance = VALUES(balance)`, [account.account_id, n]); } catch { /* that world makes the table on its first start */ }
  }
  return n;
}
let syncingWebTokens = false;
export async function syncAllWebTokens(fetchImpl = fetch) {
  if (syncingWebTokens) return 0;
  syncingWebTokens = true;
  let n = 0;
  try { for (const memberId of [...liveTokens.keys()]) if ((await syncWebTokensFor(memberId, null, fetchImpl)) !== null) n++; } finally { syncingWebTokens = false; }
  return n;
}

let spending = false;
export async function processTokenSpends(fetchImpl = fetch) {
  if (spending) return 0;
  spending = true;
  let done = 0;
  try {
    for (const world of WORLDS.map(w => w.id)) {
      const table = `\`${config.worldDb[world].replace(/`/g, '')}\`.\`umiro_token_spend\``;
      let rows;
      try {
        [rows] = await db().query(`SELECT id, account_id, char_name, tokens, have, what, source, state FROM ${table} WHERE state = 'asked' OR (state = 'unsure' AND updated_at < NOW() - INTERVAL 5 SECOND AND created_at > NOW() - INTERVAL 7 DAY) OR (state = 'sending' AND updated_at < NOW() - INTERVAL 2 MINUTE) ORDER BY id LIMIT 20`);
      } catch { continue; } // the world makes the table on its first start
      for (const row of rows) {
        const [claim] = await db().query(`UPDATE ${table} SET state = 'sending' WHERE id = ? AND state = ?`, [row.id, row.state]);
        if (!claim.affectedRows) continue;
        const [links] = await db().query(`SELECT uminion_user_id FROM ${loginTable('umiro_links')} WHERE account_id = ?`, [row.account_id]);
        const memberId = Number(links[0]?.uminion_user_id || 0);
        const live = memberId && liveTokens.get(memberId);
        const finish = (state, message = '') => db().query(`UPDATE ${table} SET state = ?, message = ? WHERE id = ? AND state = 'sending'`, [state, plain(message), row.id]);
        if (!live) {
          // Logs of tokens the game took, and "not enough", wait for the member's next visit; a purchase from uminion.com is refused.
          await finish(row.source === 'website' ? 'refused' : 'unsure', row.source === 'website' ? 'Log in to umiRO from uminion.com and try again. Nothing was taken.' : 'Waiting for the member to open the game from uminion.com.');
          continue;
        }
        const answer = await spendWebTokens({ token: live.token, forwardedFor: live.forwardedFor, fetchImpl, world, tokens: Number(row.tokens), have: Number(row.have), what: row.what, key: `umiro-${world}-spend-${row.id}`, character: row.char_name, source: row.source });
        if (answer.result === 'paid' || answer.result === 'again') await finish('paid', answer.balance !== null && answer.balance !== undefined ? `You have ${answer.balance} unionTokens left on uminion.com.` : '');
        else if (answer.result === 'logged') await finish('logged', answer.pack ? `Offered the ${answer.pack.tokens}-token pack.` : '');
        else if (answer.result === 'refused') await finish('refused', answer.message);
        else await finish('unsure', answer.message);
        if (answer.balance !== null && answer.balance !== undefined) await syncWebTokensFor(memberId, answer.balance);
        done++;
      }
    }
  } finally { spending = false; }
  return done;
}

// ---------------------------------------------------------------- WebSocket <-> TCP bridge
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
    // aRO and ScholahRO: user ids 1 and 3 only, whatever requireMemberForGame says.
    const restricted = (WORLDS.find(w => w.id === target.world) || {}).onlyFor;
    if (restricted) {
      const who = await memberFromRequest(req);
      if (who.status === 401) return reject(401, 'Unauthorized'); // signed out: as on every world
      if (who.status !== 200 || !(worldOpenTo(target.world, who.member.id) || config.copiesOpenForTests)) return reject(403, 'Forbidden');
    }
    if (config.requireMemberForGame) {
      const who = await memberFromRequest(req);
      if (who.status !== 200) return reject(who.status === 503 ? 503 : 401, who.status === 503 ? 'Service Unavailable' : 'Unauthorized');
      memberId = who.member.id;
      sessionMember = who.member;
      if ((socketsPerMember.get(memberId) || 0) >= config.maxSocketsPerMember) return reject(429, 'Too Many Requests');
    }
    const forwardedFor = req.headers['x-forwarded-for'];
    // round 153: for the unionDollar exchange; OneeeMorePatchhh: every world has one now. ~~key.startsWith('salem:') ? ... : null~~
    const liveToken = readTokenCookie(req.headers.cookie);
    wss.handleUpgrade(req, socket, head, ws => {
      if (memberId) socketsPerMember.set(memberId, (socketsPerMember.get(memberId) || 0) + 1);
      openBridges[target.world] = (openBridges[target.world] || 0) + 1; // Admin Hub: open game connections per world
      const dropToken = keepToken(memberId, liveToken, forwardedFor);
      if (memberId && liveToken) void syncWebTokensFor(memberId).catch(() => null); // MiiiiniPatch: their uminion unionTokens show up in the game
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
      // away from the computer (vending shops), and is taken out 6 hours after this connection opened (logging in to a world opens
      // it), input or not (Salem, 2026-12-28; ~~6 hours with no input~~). Logging back in starts a new 6 hours. The bridge also pings
      // the browser every 30 seconds so nothing between them closes a quiet connection.
      const loggedInAt = Date.now();
      const sessionTimer = setInterval(() => {
        if (closed) { clearInterval(sessionTimer); return; }
        if (Date.now() - loggedInAt >= config.sessionLogoutMs) {
          void logEvent('info', target.world, `${sessionMember?.username ?? 'A player'} was logged out ${Math.round(config.sessionLogoutMs / 3600000)} hours after logging in (they can log back in).`);
          clearInterval(sessionTimer); close(); return;
        }
        try { if (ws.readyState === ws.OPEN) ws.ping(); } catch { /* closing */ }
      }, 30_000);
      sessionTimer.unref?.();
      ws.on('message', data => {
        const chunk = Buffer.isBuffer(data) ? data : Buffer.from(data);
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
  setInterval(() => { void processTokenSpends().catch(() => {}); }, Number(env.EXCHANGE_POLL_MS || 1500)).unref(); // MiiiiniPatch: unionToken purchases
  setInterval(() => { void syncAllWebTokens().catch(() => {}); }, Number(env.WEB_TOKENS_SYNC_MS || 20_000)).unref(); // MiiiiniPatch: uminion balances into the game
  setInterval(() => { void sampleHealth().catch(() => {}); }, Number(env.HEALTH_SAMPLE_MS || 60_000)).unref(); // Admin Hub → umiRO
  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) start();
