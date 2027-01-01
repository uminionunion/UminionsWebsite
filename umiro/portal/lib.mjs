// umiRO portal: small pure helpers (no network, no database), kept apart so tests can check them directly.

/** The three umiRO worlds. Ports are the rAthena ports inside the umiRO Docker network (never published to the internet).
 *  woe = the days War of Emperium runs there (JavaScript numbering, 0 = Sunday), always 5:30 PM to 7:30 PM Eastern. */
export const WORLDS = Object.freeze([
  // Odin is true to the episodes: its step lives in the game database (mapreg $umi_episode, $umi_chapter, $umi_episode_woe), and
  // worldStatus() shows the live one (episodeSwitch). 'Chapter 1, Episode 1' is only the start.
  Object.freeze({ id: 'odin', name: 'Odin', mode: 'prere', episode: 'Chapter 1, Episode 1', episodeSwitch: true, rates: '1x / 1x / 1x', loginPort: 2610, charPort: 2611, mapPort: 2612, woeDays: Object.freeze([2, 6]) }),
  Object.freeze({ id: 'loki', name: 'Loki', mode: 'renewal', episode: 'Latest episode and classes', rates: '100x / 100x / 10x', loginPort: 2620, charPort: 2621, mapPort: 2622, woeDays: Object.freeze([2, 6]) }),
  Object.freeze({ id: 'salem', name: 'Salem', mode: 'renewal', episode: 'umiRO customs: new maps, quests, mounts and NPCs', rates: '50x / 50x / 10x', loginPort: 2630, charPort: 2631, mapPort: 2632, woeDays: Object.freeze([0, 1, 2, 3, 4, 5, 6]) }),  // Athena's renewal server (Salem, 2026-12-28, OneeeMorePatchhh: "Two servers worked"): Chapters 5 to 7 of Athena's Server. Not a
  // world card of its own (hidden): the umiRO window sends a member here when they pick a Chapter 5 to 7 episode in Athena's dropdown.
  // aRO ("AfricanRO") and ScholahRO (Salem, 2026-12-31): "two more servers that work exactly like Salem's Server right now ... only
  // user id 1 and user id 3 will be able to see these two new servers". like: 'salem' = Salem's rules everywhere (teams, races, PvP days,
  // red skulls, the daily WoE); onlyFor = the Uminion user ids that see and play it (everyone else gets neither the card nor the game).
  // Their own world folders (rathena/worlds/aro, rathena/worlds/scholah) start as copies of Salem's, so each can grow its own way.
  Object.freeze({ id: 'aro', name: 'aRO', like: 'salem', onlyFor: Object.freeze([1, 3]), mode: 'renewal', episode: 'umiRO customs: new maps, quests, mounts and NPCs', rates: '50x / 50x / 10x', loginPort: 2650, charPort: 2651, mapPort: 2652, woeDays: Object.freeze([0, 1, 2, 3, 4, 5, 6]) }),
  Object.freeze({ id: 'scholah', name: 'ScholahRO', like: 'salem', onlyFor: Object.freeze([1, 3]), mode: 'renewal', episode: 'umiRO customs: new maps, quests, mounts and NPCs', rates: '50x / 50x / 10x', loginPort: 2660, charPort: 2661, mapPort: 2662, woeDays: Object.freeze([0, 1, 2, 3, 4, 5, 6]) }),
  Object.freeze({ id: 'odinre', name: "Athena's renewal server", mode: 'renewal', partOf: 'odin', hidden: true, episodeSwitch: true, rates: '1x / 1x / 1x', loginPort: 2640, charPort: 2641, mapPort: 2642, woeDays: Object.freeze([2, 6]) }),
]);

/** The world ids umiRO knows (Athena's two servers, Loki, Salem, aRO, ScholahRO). */
export const WORLD_IDS = Object.freeze(WORLDS.map(w => w.id));
/** True for Salem's Server and the servers made as copies of it (aRO, ScholahRO): Salem's rules apply there. */
export function salemLike(worldId) {
  const w = WORLDS.find(x => x.id === worldId);
  return Boolean(w) && (w.id === 'salem' || w.like === 'salem');
}
/** May this Uminion member see and play the world? (aRO and ScholahRO: user ids 1 and 3 only.) */
// CHANGEEEPATCH (Salem, 2027-01-01): "Allow (only) user id 1 and user id 3 to "fast forward" a character's countdown to deletion; if
// they click and hold the sitting down about to be deleted character ... this way i can keep recreating characters as user id 1 and user
// id 3 to test out characters." Add an id here to let someone else do it too.
export const FAST_DELETE_IDS = Object.freeze([1, 3]);
export const canFastDelete = (memberId) => FAST_DELETE_IDS.includes(Number(memberId));

export function worldOpenTo(worldId, memberId) {
  const w = WORLDS.find(x => x.id === worldId);
  if (!w) return false;
  return !w.onlyFor || w.onlyFor.includes(Number(memberId));
}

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

/** umiRO's own Chapters and Episodes for Athena's steps (Salem, 2026-12-28, "Letsupgrade"): a step's number stays Gravity's
 *  (episode*10 + chapter: 103 = Gravity's Episode 10, Chapter 3, Thanatos Tower), because episode-gate.txt, the item list and the
 *  class steps are built from Gravity's numbers; only the name players see is umiRO's: [step, umiRO chapter, umiRO episode].
 *  ~~`Chapter ${step % 10}, Episode ${Math.floor(step / 10)}`~~ (Gravity's numbers turned round: "Chapter 3, Episode 10").
 *  The world names its steps from the same table (F_UmiEpisodeName in rathena/npc/umiro_episode_gate.txt); a test keeps them equal. */
export const ATHENA_STEP_NAMES = Object.freeze([
  [11, 1, 1], [21, 1, 2], [31, 1, 3],
  [41, 2, 1], [51, 2, 2], [61, 2, 3], [62, 2, 4], [63, 2, 5], [71, 2, 6], [81, 2, 7], [91, 2, 8],
  [92, 3, 1], [101, 3, 2], [102, 3, 3], [103, 3, 4],
  [104, 4, 1], [111, 4, 2], [112, 4, 3], [113, 4, 4], [121, 4, 5], [122, 4, 6], [131, 4, 7], [132, 4, 8], [133, 4, 9],
  [141, 5, 1], [142, 5, 2], [151, 5, 3], [162, 5, 4],
  [172, 6, 1], [181, 6, 2], [191, 6, 3],
  [201, 7, 1],
].map(([step, chapter, episode]) => Object.freeze({ step, chapter, episode })));
const STEP_NAME = new Map(ATHENA_STEP_NAMES.map((n) => [n.step, `Chapter ${n.chapter}, Episode ${n.episode}`]));

/** "Chapter 3, Episode 4" for step 103 (Thanatos Tower): umiRO's name for a step (ATHENA_STEP_NAMES). */
export function episodeStepName(step) {
  return STEP_NAME.get(Number(step)) || `Step ${step}`;
}
/** The step umiRO calls "Chapter <chapter>, Episode <episode>", or 0 when there is none. */
export function stepOfName(chapter, episode) {
  return (ATHENA_STEP_NAMES.find((n) => n.chapter === Number(chapter) && n.episode === Number(episode)) || {}).step || 0;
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

// ---- PvP hours for the game window (Salem, 2026-12-27; the worlds set the same hours themselves in their scripts) ------------
// Loki's Server: every night 8 PM to 8 AM Eastern (npc/umiro_pvp_hours.txt). Salem's Server: all day Sunday, Tuesday, Wednesday and
// Thursday (npc/salem/salem_wanderers.txt F_UmiPvpDay; a Game Master can force today on or off, mapreg $umi_pvp_force_day/_force).
// Athena's Server (odin): no PvP until the step after the last castles open, then weekends only. Salem (2026-12-27): Athena's carries on
// past classic into the renewal episodes, so "the last castles" are renewal's last ones (the Training Edition castles, te_/teg_, at
// Chapter 5, Episode 3 = step 151), and PvP opens at the step after them: Chapter 5, Episode 4 (step 162).
// ~~export const ATHENA_PVP_STEP = 113;~~ (classic's last castles were Chapter 4, Episode 3)
export const ATHENA_PVP_STEP = 162;
export const PVP_RULES = Object.freeze({
  loki: Object.freeze({ rule: 'nightly', days: Object.freeze([0, 1, 2, 3, 4, 5, 6]), start: '20:00', end: '08:00' }),
  salem: Object.freeze({ rule: 'days', days: Object.freeze([0, 2, 3, 4]), start: '00:00', end: '24:00' }),
  odin: Object.freeze({ rule: 'weekends', days: Object.freeze([6, 0]), start: '00:00', end: '24:00' }),
});

/** Windows that start on `days` at `start` and end at `end` (on the next day when end <= start), merged where they touch. */
function dayWindows(now, timeZone, days, start, end, { addDay = null, dropDay = null } = {}) {
  const today = zonedParts(now, timeZone);
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  const overnight = eh * 60 + em <= sh * 60 + sm;
  const dateAt = offset => zonedParts(new Date(zonedTimeToUtc(today.year, today.month, today.day, 12, 0, timeZone).getTime() + offset * 86400000), timeZone);
  const list = [];
  for (let offset = -2; offset <= 9; offset++) {
    const d = dateAt(offset);
    const key = d.year * 10000 + d.month * 100 + d.day;
    const on = (days.includes(d.weekday) && key !== dropDay) || key === addDay;
    if (!on) continue;
    const e = overnight || (eh === 24) ? dateAt(offset + 1) : d;
    list.push({ start: zonedTimeToUtc(d.year, d.month, d.day, sh, sm, timeZone), end: zonedTimeToUtc(e.year, e.month, e.day, eh === 24 ? 0 : eh, em, timeZone) });
  }
  list.sort((a, b) => a.start - b.start);
  const merged = [];
  for (const w of list) {
    const last = merged[merged.length - 1];
    if (last && w.start <= last.end) { if (w.end > last.end) last.end = w.end; } else merged.push({ ...w });
  }
  return merged;
}

/** Whether PvP is on in a world now, and when it next starts and ends. step: Athena's step; force: Salem's Game Master switch. */
export function pvpStatus(worldId, now = new Date(), { step = 11, force = 0, forceDay = 0 } = {}, timeZone = WOE_TIME_ZONE) {
  const r = PVP_RULES[worldId] || (salemLike(worldId) ? PVP_RULES.salem : null); // aRO and ScholahRO: Salem's days
  if (!r) return null;
  if (worldId === 'odin' && step < ATHENA_PVP_STEP) {
    return { on: false, rule: 'locked', opensAt: athenaStepName(ATHENA_PVP_STEP), currentEnd: null, nextStart: null, nextEnd: null, timeZone };
  }
  const today = zonedParts(now, timeZone);
  const todayKey = today.year * 10000 + today.month * 100 + today.day;
  const forced = salemLike(worldId) && Number(forceDay) === todayKey ? Number(force) : 0;
  const windows = dayWindows(now, timeZone, r.days, r.start, r.end, { addDay: forced === 1 ? todayKey : null, dropDay: forced === 2 ? todayKey : null });
  const current = windows.find(w => w.start <= now && now < w.end);
  const next = windows.find(w => w.start > now);
  return {
    on: Boolean(current), rule: r.rule, days: [...r.days], start: r.start, end: r.end, timeZone,
    currentEnd: current ? current.end.toISOString() : null,
    nextStart: next ? next.start.toISOString() : null,
    nextEnd: next ? next.end.toISOString() : null,
  };
}

// ---- Athena's Server unlocks (Salem, 2026-12-27) --------------------------------------------------------------------------
// Each step opens once this many people have been online at once on Athena's Server (all of its episodes together). The count
// only has to be reached once. Opening the step is Salem's choice: the Admin Hub's umiRO page shows a green light and an "Open"
// button (README Part 9, quest for opening steps automatically). Steps are episode*10 + chapter, as in episode-gate.txt.
export const ATHENA_UNLOCKS = Object.freeze([
  // Salem (2026-12-28, "Letsupgrade"): the counts and umiRO's chapters (names: ATHENA_STEP_NAMES). ~~Old counts: Chapter 2, Episode 1
  // = 500 ... 50,000 at the last classic step, 52,000 to 67,000 for renewal~~.
  [21, 100, 'Lutie and the Toy Factory'], [31, 250, 'Comodo and the 2-2 classes'],
  [41, 500, 'War of Emperium and Super Novice'], [51, 750, 'Juno and Magma Dungeon'], [61, 1000, 'Amatsu'], [62, 1250, 'Gonryun'],
  [63, 1500, 'Louyang'], [71, 1750, 'Umbala'], [81, 2000, 'Niflheim'], [91, 2250, 'Rebirth: transcendent classes'],
  [92, 2500, 'Ayothaya'], [101, 5000, 'Einbroch and the airship'], [102, 7500, 'Lighthalzen'],
  [103, 10000, 'Thanatos Tower, TaeKwon, Star Gladiator, Soul Linker'],
  [104, 12500, 'Hugel, Ninja, Gunslinger'], [111, 15000, 'Rachel and the Schwarzwald castles'], [112, 17500, 'Veins and the last castles'],
  [113, 20000, 'Nameless Island'], [121, 21000, 'Moscovia'], [122, 22000, 'the first memorial dungeons'], [131, 23000, 'Manuk and Splendide'],
  [132, 24000, "Nidhoggur's Nest and battlegrounds"], [133, 25000, 'Brasilis and El Dicastes (the last classic step)'],
  // Salem (2026-12-27): "renewal is the next chapters after classic ... we keep going till fully updated and present." Athena's world
  // has to be rebuilt as a renewal world before Chapter 5, Episode 1 opens (README-athena.md "Switching Athena's Server to renewal").
  [141, 30000, 'Renewal begins: Mora, Bifrost, Dewata and the third classes'], [142, 32500, 'Eclage, Malaya and Malangdo'],
  [151, 35000, 'the Training Edition castles (the last castles)'], [162, 37500, 'Verus, Lasagna and Rock Ridge; PvP on weekends'],
  [172, 42000, 'Harboro and the fourth classes'], [181, 45000, 'Wolfvill and the Oz lands'], [191, 47500, 'the Ice Castle'],
  [201, 50000, 'Herosria (the newest lands umiRO has)'],
  // Salem's next counts are waiting for Gravity's next episodes.
].map(([step, need, lands]) => Object.freeze({ step, need, lands })));
/** The last step there is: from it on, a character on Athena's Server that dies is gone (Quest 177, the one-life rule). */
export const ATHENA_LAST_STEP = 201;
// From here on Athena's steps are renewal episodes (Mora, Bifrost, Dewata and the third classes first): the world runs renewal rules.
export const ATHENA_RENEWAL_STEP = 141;
/** Steps whose lands and job NPCs have been checked in a test world, so the Admin Hub's toggle for them is live. Salem (2026-12-28):
 *  "go all the way till ... Chapter 1, Episode 20": every step, each walked On and Off by tests/e2e-athena-switches.mjs
 *  (~~[21, 31]~~, ~~[21, 31, 41]~~, one more per update). */
export const ATHENA_READY_STEPS = Object.freeze(ATHENA_UNLOCKS.map((u) => u.step));

/** Every step Athena's has, Chapter 1, Episode 1 (11) first. */
export const ATHENA_STEPS = Object.freeze([11, ...ATHENA_UNLOCKS.map((u) => u.step)]);
/** Athena's two servers (OneeeMorePatchhh): Chapters 1 to 4 run on the classic server (odin), Chapters 5 to 7 on the renewal one. */
export function athenaWorldOf(step) {
  return Number(step) >= ATHENA_RENEWAL_STEP ? 'odinre' : 'odin';
}
/** The newest open step of a list of open steps (0 when none is open), optionally only those one server runs. */
export function athenaNewestOpen(openSteps = [], world = null) {
  return Math.max(0, ...[...openSteps].map(Number).filter((s) => ATHENA_STEPS.includes(s) && (!world || athenaWorldOf(s) === world)));
}
/** The step a class opens at on Athena's Server (job ids: rAthena's src/common/mmo.hpp). The same as F_UmiJobStep in
 *  rathena/npc/umiro_athena.txt (a test keeps them equal). A character only moves to an episode its class has. */
export function athenaJobStep(classId) {
  const c = Number(classId);
  if (c >= 4252) return 172;
  if (c === 4218 || c === 4220) return 162;
  if (c >= 4054) return 141;
  if (c >= 4046 && c <= 4049) return 103;
  if (c >= 4001 && c <= 4045) return 91;
  if (c === 24 || c === 25) return 104;
  if (c === 23) return 41;
  if (c >= 14 && c <= 21) return 31;
  return 11;
}

/** "Chapter 1, Episode 2", "Chapter 3, Episode 4". Salem (2026-12-27): umiRO's own way, the "Chapter 1 Episode 1" style, for every
 *  step (~~Gravity's "Episode 6, Chapter 1"~~, ~~"Episode 2" alone for episodes Gravity didn't split~~); Salem (2026-12-28): umiRO's own
 *  chapters too (ATHENA_STEP_NAMES). The same as the world's own name for its step (episodeStepName), so the window, the Admin Hub
 *  and the game all say it one way. */
export function athenaStepName(step) {
  return episodeStepName(step);
}

/** Athena's next two steps for the game window: [{ step, name, need, reached }]; reachedSteps = steps whose count was reached. */
export function athenaUnlocks(step, players, reachedSteps = []) {
  const reached = new Set(reachedSteps.map(Number));
  const ahead = ATHENA_UNLOCKS.filter(u => u.step > step);
  return {
    step,
    players: Number.isFinite(players) ? players : null,
    next: ahead.slice(0, 2).map(u => ({ step: u.step, name: athenaStepName(u.step), need: u.need, lands: u.lands, reached: reached.has(u.step) || (Number.isFinite(players) && players >= u.need) })),
  };
}

// ---- Loki's Server: everyone is anonymous (Salem, 2026-12-27) ------------------------------------------------------------
// "users should not be able to create names. Names are automatically given to them upon creation, where theyre name is: AnonymousX
// where the X is an ever increasing number." Each member gets one number for good (umiro_login.umiro_anon), so the Admin Hub can
// always tell which member AnonymousN is. The bridge writes the name into the character creation message on its way to Loki.
export const ANON_PREFIX = 'Anonymous';
const MAKE_CHAR_PACKETS = new Map([[0x0a39, 36], [0x0970, 31], [0x0067, 37]]); // name is bytes 2 to 25 in each
/** The creation message with its name replaced, or null when `buf` isn't one (one message per WebSocket frame, as roBrowser sends). */
export function rewriteMakeCharName(buf, name) {
  if (!buf || buf.length < 2) return null;
  const size = MAKE_CHAR_PACKETS.get(buf.readUInt16LE(0));
  if (!size || buf.length !== size) return null;
  const out = Buffer.from(buf);
  out.fill(0, 2, 26);
  out.write(String(name).slice(0, 23), 2, 'latin1');
  return out;
}

// ---------------------------------------------------------------- Teams (Salem's Server only, Salem 2026-12-28)
// The creation screen's team and race share one look, the body palette: 100 + team x 19 + race, race 0 to 17 or 18 for none
// (a Doram, or no race picked). So the No Team races are 100 to 117 and 251 is the last (Salem's max_cloth_color).
// rathena/npc/salem/salem_teams.txt reads the team back from the look; client/skin-palettes.mjs lookOf is the same formula.
export const UMIRO_TEAMS = Object.freeze(['No Team', 'Onyx', 'Fire', 'Water', 'Lightning', 'Earth', 'Power', 'Ghost']);
// MiniPatchOneMore (Salem, 2026-12-28): 18 races (0 to 17), so 100 + team x 19 + race, 18 = none, and 251 is the last (~~x 13, 203~~).
export const UMIRO_RACES = Object.freeze(['White', 'Ghost', 'Tan', 'LeaveMeAlone', 'LightningFolk', 'Olive', 'ChocolateBears', 'OnyxShadows',
  'Dragons', 'Minotaurs', 'Dryads', 'MerFolk', 'The-Ppl-Of-The-NineTailed-FireHorses-huRRAHHH!!', 'AlienFolk', 'GlacialFolk',
  'Earthlings', 'The Kind HolyUndeadFolk', 'The-FreshWater-RiverAquaPpl']);
// White, Tan and Olive are no longer offered; Ghost is unlocked in the game for 1 Union Token (rathena/npc/umiro_races.txt).
export const UMIRO_RACES_PICKABLE = Object.freeze([3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
// Athena's Server (Salem, 2026-12-28): "only three options for Races for Chapter 1, Episode 1: "Caramel(LeaveMeAlone), BrownBears, and
// BlackOnyx" All the other Races get unlocked at Chapter 7 Episode 1 when one life starts." 3 = LeaveMeAlone (Caramel), 6 =
// ChocolateBears (Brown), 7 = OnyxShadows (Black); colours only there until Chapter 7, Episode 1 (rathena/npc/umiro_races.txt).
export const UMIRO_RACES_ATHENA_FIRST = Object.freeze([3, 6, 7]);
export const ATHENA_RACES_STEP = 201; // Chapter 7, Episode 1
/** The races a world's creation screen offers, and whether their powers count there: Salem's and Loki's all of them with powers;
 *  Athena's classic server Caramel, Brown and Black as colours; Athena's renewal server the same until Chapter 7, Episode 1 is
 *  switched on (athenaOpen: the Set of open steps), then all of them with powers. */
// MiiiiniPatch (Salem, 2026-12-30): "if someone wants a ghost skin; they can just purchase it from the character creation where the
// woocommerce sidebar allows them to purchase enough unionTokens to have that race ... directly from within the character creation slot."
// Ghost (race 1) can be picked on the creation screen wherever the races' powers count, for 1 unionToken from uminion.com (server.mjs
// setCreationSkin pays it before the look is written).
export const UMIRO_GHOST = 1;
export const GHOST_TOKENS = 1;
export function racesForWorld(world, athenaOpen = new Set()) {
  if (salemLike(world) || world === 'loki') return { races: [...UMIRO_RACES_PICKABLE], powers: true, ghost: GHOST_TOKENS };
  if (world === 'odinre' && athenaOpen.has(ATHENA_RACES_STEP)) return { races: [...UMIRO_RACES_PICKABLE], powers: true, ghost: GHOST_TOKENS };
  if (world === 'odin' || world === 'odinre') return { races: [...UMIRO_RACES_ATHENA_FIRST], powers: false };
  return { races: [], powers: false };
}
export function creationLook(team = 0, tone = null) {
  const t = Number(team) || 0;
  const none = tone === null || tone === undefined;
  if (!t && none) return 0;
  return 100 + t * 19 + (none ? 18 : Number(tone));
}

// ---------------------------------------------------------------- Union Tokens: on or off (Salem, 2026-12-28, OneeeMorePatchhh)
// "I would like the code to start automatically ... making them work ... when Athena's Server Unlocks Third Classes ... and lets make
// sure the user id 1 admin in admin hub can toggle on this unionTokens earlier if desired". Union Tokens (the unionDollar exchange on
// every world, and paying with tokens) are on once Athena's Server opens the third classes (Chapter 5, Episode 1, step 141), or
// earlier when the admin switches them on in the Admin Hub. Each world's tokens stay on that world.
export const TOKENS_AUTO_STEP = 141;
export function tokensOn({ adminOn = false, athenaStep = 0 } = {}) {
  return Boolean(adminOn) || Number(athenaStep) >= TOKENS_AUTO_STEP;
}
// A purchase's log entries are kept 7 days, or 90 days when the purchase had an error (like the site's other logs).
export const TOKEN_LOG_DAYS = 7;
export const TOKEN_ERROR_LOG_DAYS = 90;
