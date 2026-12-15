// README 13.044 (2026-12-13, Salem): the site-health LOGS DATABASE. One SQLite file of its own, `logs.sqlite`, ~~next to the other
// databases in DATA_DIRECTORY (the uhub-api Docker volume)~~ (out of date, 13.059: in its own volume, LOGS_DIRECTORY), so logs never
// slow down or fill the accounts database.
//
//   Raw logs (deleted after 7 days):  requests, events (clicks / time on page / page speed), samples (server every minute),
//                                     probes (endpoint + site checks), slow_queries
//   Errors (deleted after 90 days):   errors (server errors, browser errors, failed checks, database errors)
//   UnionRadio (13.054):              radio_events: normal rows 7 days, failed rows (ok = 0) 90 days
//   UnionRadio audience (13.055):     radio_audience: one summary row per airing (counts only), 400 days
//   Graph numbers (kept):             daily (one row per day + metric + key; kept 400 days) and monthly (kept for good).
//                                     They are small sums (count, total, highest), so graphs keep growing month after month
//                                     while the raw logs underneath are deleted.
// Writes are buffered in memory and written together every few seconds (one transaction), so a busy site is not slowed down.
import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

export const RAW_KEEP_DAYS = 7;
export const ERROR_KEEP_DAYS = 90;
export const DAILY_KEEP_DAYS = 400;
const DAY_MS = 24 * 60 * 60 * 1000;

const dataDir = process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
// README 13.059 (Salem B.2.4): the logs live in their OWN Docker volume (LOGS_DIRECTORY, e.g. /app/logs), never served, only read by
// the Traffic pages. Without LOGS_DIRECTORY they stay next to the other databases (old behaviour). The first start with LOGS_DIRECTORY
// moves an existing data/logs.sqlite over once (the old file is kept, renamed logs.sqlite.moved-<date>).
const logsDir = process.env.LOGS_DIRECTORY || dataDir;
if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir, { recursive: true });
export const logsPath = process.env.UMINION_LOGS_DB || path.join(logsDir, 'logs.sqlite');
const oldLogsPath = path.join(dataDir, 'logs.sqlite');
if (!process.env.UMINION_LOGS_DB && logsDir !== dataDir && !fs.existsSync(logsPath) && fs.existsSync(oldLogsPath)) {
  try {
    const old = new Database(oldLogsPath);
    old.pragma('wal_checkpoint(TRUNCATE)');
    old.close();
    fs.copyFileSync(oldLogsPath, logsPath);
    const stamp = new Date().toISOString().slice(0, 10);
    for (const suffix of ['', '-wal', '-shm']) {
      if (fs.existsSync(oldLogsPath + suffix)) fs.renameSync(oldLogsPath + suffix, `${oldLogsPath}.moved-${stamp}${suffix}`);
    }
    process.stdout.write(`[MONITOR] logs.sqlite moved into its own volume (${logsDir}).\n`);
  } catch (error) {
    process.stderr.write(`[MONITOR] Moving logs.sqlite failed (a new one is started): ${String(error)}\n`);
  }
}

const isNew = !fs.existsSync(logsPath);
export const logsDb = new Database(logsPath);
// INCREMENTAL auto-vacuum can only be chosen before the first table exists: it lets the cleanup give space back to the disk.
if (isNew) logsDb.pragma('auto_vacuum = INCREMENTAL');
logsDb.pragma('journal_mode = WAL');
logsDb.pragma('synchronous = NORMAL');
logsDb.pragma('busy_timeout = 3000');
logsDb.exec(`
  CREATE TABLE IF NOT EXISTS requests (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, method TEXT, route TEXT, status INTEGER, ms REAL, who TEXT);
  CREATE INDEX IF NOT EXISTS requests_ts ON requests(ts);
  CREATE INDEX IF NOT EXISTS requests_route ON requests(route, ts);
  CREATE TABLE IF NOT EXISTS errors (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, source TEXT, route TEXT, status INTEGER, message TEXT,
    detail TEXT, fingerprint TEXT, seen INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS errors_ts ON errors(ts);
  CREATE INDEX IF NOT EXISTS errors_fp ON errors(fingerprint, ts);
  CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, kind TEXT, name TEXT, area TEXT, ms REAL, session TEXT, device TEXT);
  CREATE INDEX IF NOT EXISTS events_ts ON events(ts);
  CREATE INDEX IF NOT EXISTS events_kind ON events(kind, ts);
  CREATE TABLE IF NOT EXISTS samples (ts INTEGER PRIMARY KEY, data TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS probes (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, target TEXT, ok INTEGER, status INTEGER, ms REAL, note TEXT);
  CREATE INDEX IF NOT EXISTS probes_ts ON probes(target, ts);
  CREATE TABLE IF NOT EXISTS slow_queries (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, db TEXT, tbl TEXT, op TEXT, ms REAL, sql TEXT);
  CREATE INDEX IF NOT EXISTS slow_queries_ts ON slow_queries(ts);
  CREATE TABLE IF NOT EXISTS daily (day TEXT NOT NULL, metric TEXT NOT NULL, key TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0,
    total REAL NOT NULL DEFAULT 0, max REAL NOT NULL DEFAULT 0, PRIMARY KEY (day, metric, key));
  CREATE TABLE IF NOT EXISTS monthly (month TEXT NOT NULL, metric TEXT NOT NULL, key TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0,
    total REAL NOT NULL DEFAULT 0, max REAL NOT NULL DEFAULT 0, PRIMARY KEY (month, metric, key));
  CREATE TABLE IF NOT EXISTS cleanups (ts INTEGER PRIMARY KEY, deleted TEXT);
  -- README 13.054: UnionRadio's own log (uploads, airings, problems). ok = 1 kept 7 days; ok = 0 (failed) kept 90 days.
  CREATE TABLE IF NOT EXISTS radio_events (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, kind TEXT NOT NULL, ok INTEGER NOT NULL DEFAULT 1,
    episode_id INTEGER, broadcast_id INTEGER, user_id INTEGER, note TEXT);
  CREATE INDEX IF NOT EXISTS radio_events_ts ON radio_events(ts);
  CREATE INDEX IF NOT EXISTS radio_events_kind ON radio_events(kind, ts);
  CREATE INDEX IF NOT EXISTS radio_events_episode ON radio_events(episode_id, kind);
  -- README 13.055 (Salem, question G): who heard each airing, one summary row per airing (counts only, no accounts). Kept 400 days.
  CREATE TABLE IF NOT EXISTS radio_audience (episode_id INTEGER PRIMARY KEY, kind TEXT, channel INTEGER, broadcast_id INTEGER, user_id INTEGER,
    started_at INTEGER NOT NULL, ended_at INTEGER, partial INTEGER NOT NULL DEFAULT 0,
    channel_at_start INTEGER NOT NULL DEFAULT 0, listeners_at_start INTEGER NOT NULL DEFAULT 0, listeners_total INTEGER NOT NULL DEFAULT 0,
    listeners_peak INTEGER NOT NULL DEFAULT 0, listeners_at_end INTEGER NOT NULL DEFAULT 0,
    site_at_start INTEGER NOT NULL DEFAULT 0, site_at_end INTEGER NOT NULL DEFAULT 0, site_total INTEGER NOT NULL DEFAULT 0,
    site_peak INTEGER NOT NULL DEFAULT 0, site_joined INTEGER NOT NULL DEFAULT 0, site_left INTEGER NOT NULL DEFAULT 0, site_whole INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS radio_audience_started ON radio_audience(started_at);
  -- README 13.059 (Salem A): playback + recording diagnostics, heavy on purpose (what the browser saw, what the file is).
  -- ok = 1 rows 7 days, problems (ok = 0) 90 days. Read on Traffic page 15 / 16.
  CREATE TABLE IF NOT EXISTS media_debug (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, kind TEXT NOT NULL, ok INTEGER NOT NULL DEFAULT 1,
    episode_id INTEGER, user_id INTEGER, summary TEXT, detail TEXT);
  CREATE INDEX IF NOT EXISTS media_debug_ts ON media_debug(ts);
`);

// ---------- buffered writes ----------
type RequestRow = [number, string, string, number, number, string];
type ErrorRow = { ts: number; source: string; route: string | null; status: number | null; message: string; detail: string | null };
type EventRow = [number, string, string, string | null, number | null, string | null, string | null];
type ProbeRow = [number, string, number, number | null, number, string | null];
type SlowRow = [number, string, string, string, number, string];

const buffers = {
  requests: [] as RequestRow[],
  errors: [] as ErrorRow[],
  events: [] as EventRow[],
  probes: [] as ProbeRow[],
  slow: [] as SlowRow[],
  stats: new Map<string, { n: number; total: number; max: number }>(), // `${metric}\u0001${key}` for today
};
const MAX_BUFFER = 20_000; // if writing ever stops, memory stays bounded

export const dayOf = (ts = Date.now()) => new Date(ts).toISOString().slice(0, 10);
export const monthOf = (day: string) => day.slice(0, 7);

/** Adds to today's graph numbers: count +n, total +value, highest = max. */
export function stat(metric: string, key: string, value = 0, n = 1) {
  const id = `${metric}\u0001${key}`;
  const row = buffers.stats.get(id) || { n: 0, total: 0, max: 0 };
  row.n += n;
  row.total += value;
  if (value > row.max) row.max = value;
  buffers.stats.set(id, row);
}
/** For numbers that are a level, not a count (database size, CPU %): n = samples, total = sum, max = highest. */
export const level = (metric: string, key: string, value: number) => stat(metric, key, value, 1);

export function logRequest(row: RequestRow) { if (buffers.requests.length < MAX_BUFFER) buffers.requests.push(row); }
export function logEvent(row: EventRow) { if (buffers.events.length < MAX_BUFFER) buffers.events.push(row); }
export function logProbe(row: ProbeRow) { if (buffers.probes.length < MAX_BUFFER) buffers.probes.push(row); }
export function logSlowQuery(row: SlowRow) { if (buffers.slow.length < MAX_BUFFER) buffers.slow.push(row); }

const fingerprint = (source: string, route: string | null, message: string) =>
  `${source}|${route || ''}|${message.replace(/\d+/g, '#').replace(/\s+/g, ' ').slice(0, 160)}`;

let errorsThisMinute = 0;
let errorMinute = 0;
/** Errors are kept 90 days. At most 120 a minute are written (a storm of the same error must not fill the disk). */
export function logError(row: Omit<ErrorRow, 'ts'> & { ts?: number }) {
  const minute = Math.floor(Date.now() / 60_000);
  if (minute !== errorMinute) { errorMinute = minute; errorsThisMinute = 0; }
  stat('error', row.source);
  if (++errorsThisMinute > 120 || buffers.errors.length >= MAX_BUFFER) return;
  buffers.errors.push({ ...row, ts: row.ts ?? Date.now(), message: row.message.slice(0, 500), detail: row.detail ? row.detail.slice(0, 4000) : null });
}

const insertRequest = logsDb.prepare('INSERT INTO requests (ts, method, route, status, ms, who) VALUES (?, ?, ?, ?, ?, ?)');
const insertError = logsDb.prepare('INSERT INTO errors (ts, source, route, status, message, detail, fingerprint) VALUES (?, ?, ?, ?, ?, ?, ?)');
const insertEvent = logsDb.prepare('INSERT INTO events (ts, kind, name, area, ms, session, device) VALUES (?, ?, ?, ?, ?, ?, ?)');
const insertProbe = logsDb.prepare('INSERT INTO probes (ts, target, ok, status, ms, note) VALUES (?, ?, ?, ?, ?, ?)');
const insertSlow = logsDb.prepare('INSERT INTO slow_queries (ts, db, tbl, op, ms, sql) VALUES (?, ?, ?, ?, ?, ?)');
const upsert = (table: 'daily' | 'monthly', column: 'day' | 'month') => logsDb.prepare(`
  INSERT INTO ${table} (${column}, metric, key, n, total, max) VALUES (?, ?, ?, ?, ?, ?)
  ON CONFLICT(${column}, metric, key) DO UPDATE SET n = n + excluded.n, total = total + excluded.total, max = MAX(max, excluded.max)`);
const upsertDaily = upsert('daily', 'day');
const upsertMonthly = upsert('monthly', 'month');

let flushing = false;
export function flushLogs() {
  if (flushing) return;
  flushing = true;
  const taken = {
    requests: buffers.requests.splice(0), errors: buffers.errors.splice(0), events: buffers.events.splice(0),
    probes: buffers.probes.splice(0), slow: buffers.slow.splice(0), stats: buffers.stats,
  };
  buffers.stats = new Map();
  try {
    const day = dayOf();
    logsDb.transaction(() => {
      for (const r of taken.requests) insertRequest.run(...r);
      for (const e of taken.errors) insertError.run(e.ts, e.source, e.route, e.status, e.message, e.detail, fingerprint(e.source, e.route, e.message));
      for (const e of taken.events) insertEvent.run(...e);
      for (const p of taken.probes) insertProbe.run(...p);
      for (const q of taken.slow) insertSlow.run(...q);
      for (const [id, v] of taken.stats) {
        const [metric, key] = id.split('\u0001');
        upsertDaily.run(day, metric, key, v.n, v.total, v.max);
        upsertMonthly.run(monthOf(day), metric, key, v.n, v.total, v.max);
      }
    })();
  } catch (error) {
    // Never use console.error here: it is watched by monitor.ts and would loop.
    process.stderr.write(`[MONITOR] Writing logs failed: ${String(error)}\n`);
  } finally {
    flushing = false;
  }
}

/** The 7-day / 90-day / 400-day clean-up. Runs every hour. Returns how many rows went from each table. */
export function cleanupLogs(now = Date.now()) {
  const rawBefore = now - RAW_KEEP_DAYS * DAY_MS;
  const errorBefore = now - ERROR_KEEP_DAYS * DAY_MS;
  const deleted: Record<string, number> = {};
  for (const table of ['requests', 'events', 'samples', 'probes', 'slow_queries']) {
    deleted[table] = logsDb.prepare(`DELETE FROM ${table} WHERE ts < ?`).run(rawBefore).changes;
  }
  deleted.errors = logsDb.prepare('DELETE FROM errors WHERE ts < ?').run(errorBefore).changes;
  // README 13.054: UnionRadio log: normal rows 7 days, failed ones (ok = 0) 90 days, like the rest of the logs.
  deleted.radio_events = logsDb.prepare('DELETE FROM radio_events WHERE (ok = 1 AND ts < ?) OR ts < ?').run(rawBefore, errorBefore).changes;
  deleted.media_debug = logsDb.prepare('DELETE FROM media_debug WHERE (ok = 1 AND ts < ?) OR ts < ?').run(rawBefore, errorBefore).changes; // 13.059
  deleted.daily = logsDb.prepare('DELETE FROM daily WHERE day < ?').run(dayOf(now - DAILY_KEEP_DAYS * DAY_MS)).changes;
  deleted.radio_audience = logsDb.prepare('DELETE FROM radio_audience WHERE started_at < ?').run(now - DAILY_KEEP_DAYS * DAY_MS).changes; // 13.055
  deleted.cleanups = logsDb.prepare('DELETE FROM cleanups WHERE ts < ?').run(errorBefore).changes;
  logsDb.prepare('INSERT OR REPLACE INTO cleanups (ts, deleted) VALUES (?, ?)').run(now, JSON.stringify(deleted));
  logsDb.pragma('incremental_vacuum(2000)');
  return deleted;
}

let started = false;
export function startLogWriter() {
  if (started) return;
  started = true;
  setInterval(flushLogs, 5000).unref();
  setTimeout(() => { try { cleanupLogs(); } catch (e) { process.stderr.write(`[MONITOR] Clean-up failed: ${String(e)}\n`); } }, 60_000).unref();
  setInterval(() => { try { cleanupLogs(); } catch (e) { process.stderr.write(`[MONITOR] Clean-up failed: ${String(e)}\n`); } }, 60 * 60 * 1000).unref();
  const finalFlush = () => { try { flushLogs(); } catch { /* shutting down */ } };
  process.once('beforeExit', finalFlush);
  process.once('SIGTERM', () => { finalFlush(); process.exit(0); });
}

// ---------- database query timing (Kysely `log` option; see db.ts and meme-db.ts) ----------
// Every query adds to "query" numbers by database.table.kind (select/insert/update/delete); queries of 100 ms or more are kept
// (7 days) in slow_queries with their SQL text (values are never in the text: Kysely sends them separately).
export const SLOW_QUERY_MS = 100;
type KyselyLogEvent = { level: 'query' | 'error'; queryDurationMillis: number; query: { sql: string }; error?: unknown };
type KyselyLog = ((event: any) => void) | readonly ('query' | 'error')[] | undefined;
const shapeCache = new Map<string, { table: string; op: string }>();
function shapeOf(sqlText: string) {
  let shape = shapeCache.get(sqlText);
  if (!shape) {
    const op = (/^\s*(\w+)/.exec(sqlText)?.[1] || 'other').toLowerCase();
    const table = /\b(?:from|into|update|join)\s+["`]?([A-Za-z0-9_]+)/i.exec(sqlText)?.[1] || '?';
    shape = { table, op: op === 'with' ? 'select' : op };
    if (shapeCache.size > 3000) shapeCache.clear();
    shapeCache.set(sqlText, shape);
  }
  return shape;
}
/** Last-hour query numbers kept in memory (per minute buckets), for the Databases page. */
export const recentQueries = new Map<string, { minute: number; n: number; total: number; max: number }[]>();
function rememberQuery(key: string, ms: number) {
  const minute = Math.floor(Date.now() / 60_000);
  const list = recentQueries.get(key) || [];
  let last = list[list.length - 1];
  if (!last || last.minute !== minute) { last = { minute, n: 0, total: 0, max: 0 }; list.push(last); while (list.length && list[0].minute <= minute - 60) list.shift(); }
  last.n += 1; last.total += ms; if (ms > last.max) last.max = ms;
  recentQueries.set(key, list);
}
export function monitorQueryLog(database: string, previous: KyselyLog) {
  return (event: KyselyLogEvent) => {
    try {
      const ms = event.queryDurationMillis;
      const { table, op } = shapeOf(event.query.sql);
      const key = `${database}.${table}.${op}`;
      if (event.level === 'query') {
        stat('query', key, ms);
        stat('query_db', database, ms);
        rememberQuery(key, ms);
        if (ms >= SLOW_QUERY_MS) logSlowQuery([Date.now(), database, table, op, Math.round(ms * 10) / 10, event.query.sql.slice(0, 1000)]);
      } else {
        stat('query_error', key);
      }
    } catch { /* never break a query because of logging */ }
    if (typeof previous === 'function') previous(event);
    else if (Array.isArray(previous) ? previous.includes(event.level) : event.level === 'error') {
      if (event.level === 'error') console.error('kysely:error:', event.error);
      else console.log(`kysely:query: ${event.query.sql}`);
    }
  };
}
