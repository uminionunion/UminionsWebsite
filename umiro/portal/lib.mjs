// umiRO portal: small pure helpers (no network, no database), kept apart so tests can check them directly.

/** The three umiRO worlds. Ports are the rAthena ports inside the umiRO Docker network (never published to the internet).
 *  woe = the days War of Emperium runs there (JavaScript numbering, 0 = Sunday), always 5:30 PM to 7:30 PM Eastern. */
export const WORLDS = Object.freeze([
  // Odin is true to the episodes: its step lives in the game database (mapreg $umi_episode, $umi_chapter, $umi_episode_woe), and
  // worldStatus() shows the live one (episodeSwitch). 'Chapter 1, Episode 1' is only the start.
  Object.freeze({ id: 'odin', name: 'Odin', mode: 'prere', episode: 'Chapter 1, Episode 1', episodeSwitch: true, rates: '1x / 1x / 1x', loginPort: 2610, charPort: 2611, mapPort: 2612, woeDays: Object.freeze([2, 6]) }),
  Object.freeze({ id: 'loki', name: 'Loki', mode: 'renewal', episode: 'Latest episode and classes', rates: '100x / 100x / 10x', loginPort: 2620, charPort: 2621, mapPort: 2622, woeDays: Object.freeze([2, 6]) }),
  Object.freeze({ id: 'salem', name: 'Salem', mode: 'renewal', episode: 'umiRO customs: new maps, quests, mounts and NPCs', rates: '50x / 50x / 10x', loginPort: 2630, charPort: 2631, mapPort: 2632, woeDays: Object.freeze([0, 1, 2, 3, 4, 5, 6]) }),
]);

/** Odin's episode switch: mapreg rows ({ varname, value }) -> { step, name, woeStep, woeOpen }. A step is episode*10 + chapter
 *  (Episode 10 Chapter 3 = 103); unset values mean Chapter 1, Episode 1, and a missing WoE step means WoE is always open. */
export function episodeFromMapreg(rows = []) {
  const get = name => Number((rows.find(r => r.varname === name) || {}).value || 0);
  const episode = Math.max(1, get('$umi_episode'));
  const chapter = Math.max(1, get('$umi_chapter'));
  const step = episode * 10 + chapter;
  const woeStep = get('$umi_episode_woe');
  return { step, name: episodeStepName(step), woeStep, woeOpen: !woeStep || step >= woeStep };
}

/** "Chapter 3, Episode 10" for step 103, umiRO's way of naming steps (as in "Chapter 1, Episode 1"). */
export function episodeStepName(step) {
  return `Chapter ${step % 10}, Episode ${Math.floor(step / 10)}`;
}

/** A world's WoE schedule in the shape woeStatus() takes. */
export function woeScheduleFor(world) {
  return world.woeDays.map(day => Object.freeze({ day, start: '17:30', end: '19:30' }));
}

/** War of Emperium on Odin and Loki: Tuesdays (2) and Saturdays (6), 5:30 PM to 7:30 PM, in WOE_TIME_ZONE (Salem: every day, see WORLDS). */
export const WOE_TIME_ZONE = 'America/New_York';
export const WOE_SCHEDULE = Object.freeze([
  Object.freeze({ day: 2, start: '17:30', end: '19:30' }),
  Object.freeze({ day: 6, start: '17:30', end: '19:30' }),
]);

/**
 * Which host:port each WebSocket target may reach. The browser client asks for "<world>:<port>"
 * (roBrowser's forceUseAddress sends the world name as the address), and only these nine pairs (3 worlds x 3 servers) are allowed,
 * so the bridge can never be used to reach anything else on the server.
 */
export function buildTargetMap(hosts = {}) {
  const map = new Map();
  for (const w of WORLDS) {
    const host = hosts[w.id] || `umiro-${w.id}`;
    for (const port of [w.loginPort, w.charPort, w.mapPort]) map.set(`${w.id}:${port}`, { host, port, world: w.id });
  }
  return map;
}

/** Reads "/umiro/ws/odin:2610" (or with a trailing slash/query) and returns "odin:2610", or null when it is not that shape. */
export function wsTargetFromPath(pathname) {
  const match = /^\/umiro\/ws\/([a-z]+:[0-9]{2,5})\/?$/.exec(String(pathname || ''));
  return match ? match[1] : null;
}

/** rAthena user names: 4-23 characters. Uminion names keep their leading "u" (core to the site); other characters become "_". */
export function gameUsernameFor(uminionUsername, suffix = '') {
  let base = String(uminionUsername || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9_]/g, '_').replace(/_+/g, '_');
  if (!base || base === '_') base = 'umember';
  const tail = suffix ? String(suffix) : '';
  base = base.slice(0, 23 - tail.length);
  let name = base + tail;
  while (name.length < 4) name += '_';
  return name;
}

/** Game passwords: 6-23 characters (the RO login screen sends at most 23), printable ASCII without spaces at the ends. */
export function checkGamePassword(password) {
  if (typeof password !== 'string') return 'Choose a game password.';
  if (password.length < 6) return 'The game password needs at least 6 characters.';
  if (password.length > 23) return 'The game password can have at most 23 characters.';
  if (!/^[\x21-\x7e][\x20-\x7e]*[\x21-\x7e]$/.test(password)) return 'Use letters, numbers and symbols (no spaces at the start or end, no emoji).';
  return null;
}

// ---------------------------------------------------------------- one login for the site and the game (Salem, Dec 25)
// "It should be same account as uhub. So same username and password". The game's login screen sends CA_LOGIN (0x0064, 55 bytes:
// op, version, name 24, password 24, client type). The portal reads the name and password, checks them with the uHub API
// (the website's own login), and only then passes the login on to rAthena with the game account's own random key in place of
// the password. rAthena never sees or stores the Uminion password.
export const LOGIN_PORTS = new Set(WORLDS.map(w => w.loginPort));
/** The packets a browser may send a login server, with their sizes. Anything else (the MD5 "hash" logins 0x01db/0x01dd, the
 *  token logins) is refused, so nothing gets past the Uminion check. */
export const LOGIN_CLIENT_PACKETS = new Map([[0x0064, 55], [0x0204, 18], [0x0200, 26]]);
const cstring = (buf, start, len) => { const b = buf.subarray(start, start + len); const end = b.indexOf(0); return b.subarray(0, end < 0 ? b.length : end).toString('latin1'); };
/** Name and password from a CA_LOGIN packet. */
export function readLoginPacket(buf) {
  return { name: cstring(buf, 6, 24), password: cstring(buf, 30, 24) };
}
/** A copy of a CA_LOGIN packet with another name and password (each at most 23 characters, so a closing zero always fits). */
export function rewriteLoginPacket(buf, name, password) {
  const out = Buffer.from(buf.subarray(0, 55));
  out.fill(0, 6, 54);
  out.write(String(name).slice(0, 23), 6, 'latin1');
  out.write(String(password).slice(0, 23), 30, 'latin1');
  return out;
}
/** The game's own "login refused" answer (AC_REFUSE_LOGIN_R2 0x083e): 1 = wrong password, 6 = locked until <until>,
 *  3 = refused by the server. The browser game shows its own words for each. */
export function refuseLoginPacket(code, until = '') {
  const out = Buffer.alloc(26);
  out.writeUInt16LE(0x083e, 0);
  out.writeUInt32LE(code, 2);
  out.write(String(until).slice(0, 19), 6, 'latin1');
  return out;
}
/** A game account's own key: 20 letters and digits, made once and kept by the portal (rAthena holds only its MD5). */
export function newGameKey(randomBytes) {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  return [...randomBytes(20)].map(b => abc[b % abc.length]).join('');
}

/** Only the Uminion login cookie is passed on to the uHub API, nothing else the browser sent. */
export function readTokenCookie(cookieHeader) {
  for (const part of String(cookieHeader || '').split(';')) {
    const at = part.indexOf('=');
    if (at < 0) continue;
    if (part.slice(0, at).trim() === 'token') {
      const value = part.slice(at + 1).trim();
      return /^[A-Za-z0-9._~+/=-]{10,4096}$/.test(value) ? value : null;
    }
  }
  return null;
}

function zonedParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(date);
  const get = type => parts.find(p => p.type === type)?.value;
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  return { year: +get('year'), month: +get('month'), day: +get('day'), hour: +get('hour'), minute: +get('minute'), second: +get('second'), weekday };
}

/** The UTC instant of a wall-clock time in timeZone (handles daylight saving by correcting the guess twice). */
export function zonedTimeToUtc(year, month, day, hour, minute, timeZone) {
  const wanted = Date.UTC(year, month - 1, day, hour, minute);
  let guess = wanted;
  for (let i = 0; i < 3; i++) {
    const p = zonedParts(new Date(guess), timeZone);
    const shown = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    guess += wanted - shown;
  }
  return new Date(guess);
}

/** Whether WoE is on at `now`, and when the current or next window starts and ends. */
export function woeStatus(now = new Date(), schedule = WOE_SCHEDULE, timeZone = WOE_TIME_ZONE) {
  const today = zonedParts(now, timeZone);
  const windows = [];
  for (let offset = -1; offset <= 8; offset++) {
    const noon = zonedTimeToUtc(today.year, today.month, today.day, 12, 0, timeZone).getTime() + offset * 86400000;
    const d = zonedParts(new Date(noon), timeZone);
    for (const slot of schedule) {
      if (slot.day !== d.weekday) continue;
      const [sh, sm] = slot.start.split(':').map(Number);
      const [eh, em] = slot.end.split(':').map(Number);
      windows.push({ start: zonedTimeToUtc(d.year, d.month, d.day, sh, sm, timeZone), end: zonedTimeToUtc(d.year, d.month, d.day, eh, em, timeZone) });
    }
  }
  windows.sort((a, b) => a.start - b.start);
  const current = windows.find(w => w.start <= now && now < w.end);
  const next = windows.find(w => w.start > now);
  return {
    active: Boolean(current),
    timeZone,
    schedule: schedule.map(s => ({ ...s })),
    currentEnd: current ? current.end.toISOString() : null,
    nextStart: next ? next.start.toISOString() : null,
    nextEnd: next ? next.end.toISOString() : null,
  };
}

/** Comma list of Uminion user ids that become GMs (group 99) in the game. Default: user id 1 (Salem). */
export function parseIdList(text, fallback = [1]) {
  if (text === undefined || text === null || String(text).trim() === '') return fallback;
  return String(text).split(',').map(s => Number(s.trim())).filter(n => Number.isInteger(n) && n > 0);
}
