// README 22.082 (Salem, 2026-12-30): the clock rules of the uHome-Hub chatrooms #01–#30, kept apart from chat.ts so they can be tested on
// their own (tests/chatrooms-22082.test.mjs). No database here.
//
//   Time zones (Salem E): Sister Union pages #01–#04 Eastern, #05–#06 Central, #07 Mountain, #08 Pacific, #09–#30 Eastern. Real zone names
//   are used, so midnight follows daylight saving. ~~A fixed −5/−6/−7/−8 offset per room, listed for rooms 1–3 only~~ (out of date).
//   Member-made rooms (`userroom-<id>`) use Eastern.
//
//   A room's day starts at its own local midnight. The chat shows only that day's messages; the minute sweeper in chat.ts moves older
//   ones into the archive (ChatArchiveMessages).
//
//   Motions (Salem H), chatroom 7 of every page, only in months that have a 31st, in that page's own time zone:
//     12:01am on the 25th → 11:59pm on the 31st   "Make a Motion" is open
//     12:01am on the 25th → the end of the 30th    "Motions on the Table" shows; motions can be seconded and thirded
//     12:01am → 11:59pm on the 31st               "Time To Vote!" (secret tally); at 11:59pm the vote ends and the results show
//   A cycle is named by its year and month ("2026-12").

export const PAGE_COUNT = 30;

// The chatrooms' clock. Only the automatic tests can move it (NODE_ENV=test + UMINION_TEST_NOW), to check the 25th, the 31st and midnight
// without waiting for them; everywhere else it is the real time.
const testStart = Date.now();
export function chatNow(): Date {
  const fake = process.env.NODE_ENV === 'test' ? Date.parse(String(process.env.UMINION_TEST_NOW || '')) : NaN;
  return Number.isNaN(fake) ? new Date() : new Date(fake + (Date.now() - testStart));
}
export const EASTERN = 'America/New_York';
export const CENTRAL = 'America/Chicago';
export const MOUNTAIN = 'America/Denver';
export const PACIFIC = 'America/Los_Angeles';

/** Salem E (2026-12-30): "Room 1-4 are EST, 5 & 6 are CST, 7 is MST, 8 is PST, 9-30 is EST". */
export function pageTimeZone(page: number): string {
  if (page === 5 || page === 6) return CENTRAL;
  if (page === 7) return MOUNTAIN;
  if (page === 8) return PACIFIC;
  return EASTERN;
}

const PAGE_ROOM = /^SisterUnion(\d{3})[A-Za-z0-9]+-chatroom-([1-7])$/;
/** The Sister Union page (1–30) of a room name, or null (member-made rooms have none). */
export function pageOfRoom(room: unknown): number | null {
  const match = typeof room === 'string' ? PAGE_ROOM.exec(room) : null;
  const page = match ? Number(match[1]) : 0;
  return page >= 1 && page <= PAGE_COUNT ? page : null;
}
/** The room number (1–7) of a Sister Union room name, or null. */
export function roomNumberOf(room: unknown): number | null {
  const match = typeof room === 'string' ? PAGE_ROOM.exec(room) : null;
  return match ? Number(match[2]) : null;
}
export const roomTimeZone = (room: unknown) => pageTimeZone(pageOfRoom(room) ?? 0);

export type LocalParts = { year: number; month: number; day: number; hour: number; minute: number; second: number };
const formatters = new Map<string, Intl.DateTimeFormat>();
/** The wall-clock time in a time zone. */
export function localParts(date: Date, timeZone: string): LocalParts {
  let format = formatters.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    formatters.set(timeZone, format);
  }
  const parts: Record<string, number> = {};
  for (const part of format.formatToParts(date)) if (part.type !== 'literal') parts[part.type] = Number(part.value);
  return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour === 24 ? 0 : parts.hour, minute: parts.minute, second: parts.second };
}
const pad = (n: number, width = 2) => String(n).padStart(width, '0');
/** 'YYYY-MM-DD' of the date in that time zone. */
export const localDay = (date: Date, timeZone: string) => {
  const p = localParts(date, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
};
/** How many minutes the zone is ahead of UTC at that moment (Eastern in winter = −300). */
function offsetMinutes(date: Date, timeZone: string): number {
  const p = localParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(date.getTime() / 1000) * 1000) / 60_000);
}
/** The moment (UTC) a wall-clock time happens in a zone. */
export function zonedTime(year: number, month: number, day: number, hour: number, minute: number, timeZone: string): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  let at = guess - offsetMinutes(new Date(guess), timeZone) * 60_000;
  at = guess - offsetMinutes(new Date(at), timeZone) * 60_000; // a second pass settles the days daylight saving changes
  return new Date(at);
}
/** When the room's current day began (its local midnight), as a Date. */
export function dayStart(date: Date, timeZone: string): Date {
  const p = localParts(date, timeZone);
  return zonedTime(p.year, p.month, p.day, 0, 0, timeZone);
}
/** SQLite's CURRENT_TIMESTAMP form ('YYYY-MM-DD HH:MM:SS', UTC), so it compares with the messages.timestamp column as text. */
export const sqliteTime = (date: Date) => date.toISOString().slice(0, 19).replace('T', ' ');
/** A stored timestamp ('YYYY-MM-DD HH:MM:SS' UTC, or ISO) as ISO with a Z, so browsers read it as UTC (not as their own local time). */
export function isoTimestamp(value: unknown): string | null {
  if (typeof value !== 'string' || !value) return null;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(value)) return `${value.replace(' ', 'T')}Z`;
  return value;
}

/** Has this month got a 31st? (January, March, May, July, August, October, December) */
export const monthHas31 = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate() === 31;

export type MotionPhase = 'closed' | 'table' | 'vote';
export type MotionClock = {
  cycle: string; // 'YYYY-MM' of the page's own date
  phase: MotionPhase; // 'table' = 25th 12:01am → end of 30th; 'vote' = 31st 12:01am → 11:59pm; 'closed' = any other time
  makeOpen: boolean; // "Make a Motion" enabled: 25th 12:01am → end of the 30th, months with a 31st (Salem 2026-12-30: closes when voting
  // begins, because a motion made on the 31st can't get its two checks). ~~25th 12:01am → 31st 11:59pm~~ (out of date)
  voteEndsAt: string | null; // when the vote of this cycle ends (ISO), in months with a 31st
  nextOpensAt: string; // the next 25th at 12:01am in a month with a 31st (ISO), for the "next motions open" line
  timeZone: string;
};
const minutesOfDay = (p: LocalParts) => p.hour * 60 + p.minute;
export function motionClock(now: Date, timeZone: string): MotionClock {
  const p = localParts(now, timeZone);
  const cycle = `${p.year}-${pad(p.month)}`;
  const has31 = monthHas31(p.year, p.month);
  const minute = minutesOfDay(p);
  const afterOpening = p.day > 25 || (p.day === 25 && minute >= 1); // from 12:01am on the 25th
  const beforeClose = p.day < 31 || (p.day === 31 && minute < 23 * 60 + 59); // until 11:59pm on the 31st
  const cycleOpen = has31 && afterOpening && beforeClose;
  let phase: MotionPhase = 'closed';
  if (cycleOpen && p.day <= 30) phase = 'table';
  if (cycleOpen && p.day === 31 && minute >= 1) phase = 'vote';
  // Salem 2026-12-30: "close as soon as voting for motions begin since they cant get their two checks".
  const makeOpen = phase === 'table';
  const voteEndsAt = has31 ? zonedTime(p.year, p.month, 31, 23, 59, timeZone).toISOString() : null;
  // The next opening: this month's 25th if it is still ahead and the month has a 31st, else the next month that has one.
  let year = p.year;
  let month = p.month;
  if (!(has31 && !afterOpening)) {
    do { month += 1; if (month > 12) { month = 1; year += 1; } } while (!monthHas31(year, month));
  }
  const nextOpensAt = zonedTime(year, month, 25, 0, 1, timeZone).toISOString();
  return { cycle, phase, makeOpen, voteEndsAt, nextOpensAt, timeZone };
}
/** Is the vote of this cycle over at `now`? (from 11:59pm on its 31st, or any later month) */
export function cycleVoteOver(cycle: string, now: Date, timeZone: string): boolean {
  const [year, month] = cycle.split('-').map(Number);
  if (!year || !month) return true;
  if (!monthHas31(year, month)) return true;
  return now.getTime() >= zonedTime(year, month, 31, 23, 59, timeZone).getTime();
}
/** The cycle's name for people: "December 2026". */
export function cycleName(cycle: string): string {
  const [year, month] = cycle.split('-').map(Number);
  if (!year || !month) return cycle;
  return `${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][month - 1]} ${year}`;
}

// Motions (Salem H): numbers start at 301 ("Motion 300+ … Motion 301 Motion 302 Motion 303"), one count for the whole site.
export const FIRST_MOTION_NUMBER = 301;
export const MOTION_TITLE_MAX = 24; // "a '24character title'"
export const MOTION_TEXT_MAX = 10_000; // "textLimit expands from 2,000 characters to 10,000 characters"
export const MOTION_ROOM = 7;
/** Passed = more checkmarks than Xs (a tie does not pass). */
export const motionPassed = (yes: number, no: number) => yes > no;

// Sending limit (Salem 2026-12-30): "nobdy should be able to send more than 3 messages per minute. After 3; within one minute; they have to
// wait one minute." ~~5 per 10 seconds per connection and 30 a minute per member~~ (21.002, out of date).
export const CHAT_SENDS_PER_MINUTE = 3;
export const CHAT_SEND_WINDOW_MS = 60_000;
export const CHAT_SEND_WAIT_MS = 60_000;
/** A key may send 3 messages inside one minute; the 3rd starts a one-minute wait. Refused tries don't count and don't make the wait
 *  longer. Several keys (member, connection, address) are checked together and counted only when all may send. */
export function makeChatSendLimiter(limit = CHAT_SENDS_PER_MINUTE, windowMs = CHAT_SEND_WINDOW_MS, waitMs = CHAT_SEND_WAIT_MS) {
  const keys = new Map<string, { sent: number[]; waitUntil: number }>();
  let lastSweep = 0;
  const sweep = (now: number) => {
    if (now - lastSweep < 60_000) return;
    lastSweep = now;
    for (const [key, entry] of keys) if (entry.waitUntil <= now && entry.sent.every(t => now - t >= windowMs)) keys.delete(key);
  };
  return {
    trySend(keyList: string[], now = Date.now()): { ok: true } | { ok: false; waitMs: number } {
      sweep(now);
      let longest = 0;
      for (const key of keyList) {
        const entry = keys.get(key);
        if (entry && entry.waitUntil > now) longest = Math.max(longest, entry.waitUntil - now);
      }
      if (longest > 0) return { ok: false, waitMs: longest };
      for (const key of keyList) {
        const entry = keys.get(key) ?? { sent: [], waitUntil: 0 };
        entry.sent = entry.sent.filter(t => now - t < windowMs);
        entry.sent.push(now);
        if (entry.sent.length >= limit) { entry.waitUntil = now + waitMs; entry.sent = []; }
        keys.set(key, entry);
      }
      return { ok: true };
    },
    size: () => keys.size,
  };
}
