// README 13.045 (2026-12-13, Salem: "lets go ahead and also implement these"): more site-health tracking, shown in the Traffic window.
//
//   noteAuthAnswer / noteMemberRequest   failed log-ins and sign-ups per day; members active per day, "came back", and how many come back
//                                        exactly 1, 7 and 30 days after signing up (counts only; users.signed_up_at holds the sign-up time)
//   backups                              the newest file in each backup folder (DATA_DIRECTORY/backups + UMINION_BACKUP_DIRS) and the
//                                        "I made a backup" marks the admin records (backups on the VPS are made by hand today)
//   containers                           memory/CPU of the other containers (Pantry API, WordPress + MySQL), asked every 5 minutes over
//                                        the Docker network; Docker's own statistics are NOT read (that needs the Docker socket: unsafe)
//   alerts                               a site check that fails twice in a row opens an alert (shown in the uHub on the Traffic button,
//                                        and emailed by WordPress to its admin address); it closes, with a second email, when it passes again
//   GET  /api/monitor/members | /api/monitor/alerts | /api/monitor/backups, POST /api/monitor/backups/mark (top admin only)
//   GET  /api/monitor/alert-mail          WordPress fetches an alert's text with a one-time code (Docker network only)
import type { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import { randomBytes } from 'crypto';
import fs from 'fs';
import path from 'path';
import { db } from './db.js';
import { readTokenUser } from './auth-middleware.js';
import { dayOf, level, logError, logsDb, stat } from './monitor-db.js';
import os from 'os';
import { sql } from 'kysely';
import { memeDb } from './meme-db.js';
import { ALERT_KINDS, alertSettings, alertSettingsNow, isQuietHour, type AlertKind } from './alert-settings.js'; // 22.014 (Quest 75)

const DAY = 24 * 60 * 60 * 1000;
const dataDir = process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data');

logsDb.exec(`
  CREATE TABLE IF NOT EXISTS alerts (id INTEGER PRIMARY KEY, target TEXT NOT NULL, opened_ts INTEGER NOT NULL, last_ts INTEGER NOT NULL,
    closed_ts INTEGER, fails INTEGER NOT NULL DEFAULT 2, message TEXT, mail_open TEXT, mail_closed TEXT);
  CREATE INDEX IF NOT EXISTS alerts_open ON alerts(closed_ts, target);
  CREATE TABLE IF NOT EXISTS backup_marks (ts INTEGER PRIMARY KEY, note TEXT);
`);

// ---------- log-ins, sign-ups, members ----------
/** Called for every answered request (monitor.ts). Only the two auth routes are counted here. */
export function noteAuthAnswer(method: string, route: string, status: number) {
  if (method !== 'POST') return;
  if (route === '/api/auth/login') stat('login', status === 200 ? 'ok' : status === 401 ? 'failed' : status === 403 ? 'refused' : status === 400 ? 'incomplete' : 'error');
  else if (route === '/api/auth/signup') stat('signup', status === 201 ? 'ok' : 'refused');
}

const seen = { day: '', tokens: new Set<string>(), members: new Set<number>() };
/** Each member counts once a day as "active"; then, from their sign-up day, as "came back" and "back after 1/7/30 days". */
export function noteMemberRequest(token: unknown) {
  if (typeof token !== 'string' || !token || token.length > 4096) return;
  const today = dayOf();
  if (seen.day !== today) { seen.day = today; seen.tokens.clear(); seen.members.clear(); }
  if (seen.tokens.has(token) || seen.tokens.size > 50_000) return; // the same login is checked once a day, not on every request
  seen.tokens.add(token);
  const userId = readTokenUser(token)?.userId;
  if (typeof userId !== 'number' || seen.members.has(userId)) return;
  seen.members.add(userId);
  stat('members', 'active');
  void db.selectFrom('users').select('signed_up_at').where('id', '=', userId).executeTakeFirst().then(row => {
    if (!row) return;
    // Accounts from before 13.045 have no sign-up time; they signed up before today, so they "came back".
    if (!row.signed_up_at) { stat('members', 'came back'); return; }
    const age = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${row.signed_up_at.slice(0, 10)}T00:00:00Z`)) / DAY);
    if (age >= 1) stat('members', 'came back');
    if (age === 1 || age === 7 || age === 30) stat('return', `day ${age}`);
  }).catch(() => undefined);
}

/** Totals of one daily metric/key over the last `days` days. */
const sumDaily = (metric: string, key: string, days: number) =>
  ((logsDb.prepare('SELECT COALESCE(SUM(n), 0) AS n FROM daily WHERE metric = ? AND key = ? AND day >= ?').get(metric, key, dayOf(Date.now() - (days - 1) * DAY)) as { n: number }).n);

async function membersPage() {
  const today = dayOf();
  const funnel = (days: number) => ({
    days,
    uhubLoaded: (logsDb.prepare("SELECT COALESCE(SUM(n), 0) AS n FROM daily WHERE metric = 'sessions' AND day >= ?").get(dayOf(Date.now() - (days - 1) * DAY)) as { n: number }).n,
    openedUhub: sumDaily('funnel', 'opened uHub', days),
    signedUp: sumDaily('signup', 'ok', days),
    cameBack: sumDaily('members', 'came back', days),
  });
  // Came back after N days: of the members who signed up between 30+N and N days ago, how many were active exactly N days later.
  const retention = [];
  for (const n of [1, 7, 30]) {
    const from = dayOf(Date.now() - (29 + n) * DAY);
    const to = dayOf(Date.now() - n * DAY);
    const cohort = await db.selectFrom('users').select(eb => eb.fn.countAll<number>().as('n'))
      .where('signed_up_at', '>=', `${from}T00:00:00`).where('signed_up_at', '<=', `${to}T23:59:59.999Z`).executeTakeFirst().catch(() => null);
    retention.push({ days: n, signedUp: Number(cohort?.n ?? 0), cameBack: sumDaily('return', `day ${n}`, 30) });
  }
  const history = (metric: string) => ({
    daily: logsDb.prepare('SELECT day, key, n, total, max FROM daily WHERE metric = ? AND day >= ? ORDER BY day').all(metric, dayOf(Date.now() - 29 * DAY)),
    monthly: logsDb.prepare('SELECT month, key, n, total, max FROM monthly WHERE metric = ? ORDER BY month DESC LIMIT 400').all(metric).reverse(),
  });
  const todayOf = (metric: string, key: string) => (logsDb.prepare('SELECT COALESCE(SUM(n), 0) AS n FROM daily WHERE metric = ? AND key = ? AND day = ?').get(metric, key, today) as { n: number }).n;
  return {
    today: {
      failedLogins: todayOf('login', 'failed'), logins: todayOf('login', 'ok'), signups: todayOf('signup', 'ok'), refusedSignups: todayOf('signup', 'refused'),
      active: todayOf('members', 'active'), cameBack: todayOf('members', 'came back'),
    },
    funnel: [funnel(1), funnel(7), funnel(30)], retention,
    history: { login: history('login'), signup: history('signup'), members: history('members') },
  };
}

// ---------- backups ----------
const backupFolders = () => [path.join(dataDir, 'backups'), ...(process.env.UMINION_BACKUP_DIRS || '').split(',').map(s => s.trim()).filter(Boolean)];
function newestFile(folder: string) {
  let newest: { name: string; ts: number; bytes: number } | null = null;
  let files = 0;
  const walk = (dir: string, depth: number) => {
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (files > 5000) return;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory() && depth < 2) walk(full, depth + 1);
      else if (entry.isFile()) {
        files += 1;
        try { const s = fs.statSync(full); if (!newest || s.mtimeMs > newest.ts) newest = { name: path.relative(folder, full), ts: s.mtimeMs, bytes: s.size }; } catch { /* gone */ }
      }
    }
  };
  const exists = fs.existsSync(folder);
  if (exists) walk(folder, 0);
  return { folder: folder === path.join(dataDir, 'backups') ? 'uHub data folder → backups' : folder, exists, files, newest };
}
export function backupsInfo() {
  const folders = backupFolders().map(newestFile);
  const marks = logsDb.prepare('SELECT ts, note FROM backup_marks ORDER BY ts DESC LIMIT 20').all() as { ts: number; note: string | null }[];
  const newestTs = Math.max(0, ...folders.map(f => f.newest?.ts || 0), ...marks.map(m => m.ts));
  return { folders, marks, newestTs: newestTs || null, ageDays: newestTs ? Math.floor((Date.now() - newestTs) / DAY) : null };
}

// ---------- other containers ----------
type ContainerReading = { name: string; memoryUsed: number | null; memoryLimit: number | null; cpuUsec: number | null; at: number; rss?: number; mysql?: Record<string, number>; error?: string;
  database?: { ok: boolean; ms: number; pantries?: number; bytes?: number; error?: string } }; // 13.046: pantry-api reports its database
const lastReading = new Map<string, ContainerReading & { cpuPercent: number | null }>();
async function readContainer(name: string, url: string): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(url, { signal: controller.signal, redirect: 'manual', headers: { 'User-Agent': 'UminionHealthCheck/1.0 (monitor bot)' } });
    if (!response.ok) throw new Error(`answered ${response.status}`);
    const r = await response.json() as ContainerReading;
    const previous = lastReading.get(name);
    const cpuPercent = previous && previous.cpuUsec !== null && r.cpuUsec !== null && r.at > previous.at
      ? Math.round((r.cpuUsec - previous.cpuUsec) / 1000 / (r.at - previous.at) * 1000) / 10 : null;
    lastReading.set(name, { ...r, name, cpuPercent });
    const memory = r.memoryUsed ?? r.rss ?? null;
    if (memory !== null) level('container_mem', name, memory);
    if (cpuPercent !== null && cpuPercent >= 0) level('container_cpu', name, cpuPercent);
    if (r.mysql?.Threads_connected !== undefined) level('mysql', 'connections', r.mysql.Threads_connected);
  } catch (error) {
    const previous = lastReading.get(name);
    const why = controller.signal.aborted ? 'no answer within 5 seconds' : String((error as Error).message || error).slice(0, 120);
    // 13.046: a container that does not answer also means its database cannot be checked: never show the old "up".
    lastReading.set(name, { ...(previous || { name, memoryUsed: null, memoryLimit: null, cpuUsec: null, at: Date.now() }), cpuPercent: null, error: why,
      ...(previous?.database ? { database: { ok: false, ms: 0, error: `${name} not answering (${why})` } } : {}) });
  } finally {
    clearTimeout(timer);
  }
}
const wpInternal = () => (process.env.UMINION_WP_INTERNAL || 'http://wordpress').replace(/\/$/, '');
export async function sampleContainers() {
  // Closed alerts go after 90 days (like errors); backup marks after 400 days.
  logsDb.prepare('DELETE FROM alerts WHERE closed_ts IS NOT NULL AND closed_ts < ?').run(Date.now() - 90 * DAY);
  logsDb.prepare('DELETE FROM backup_marks WHERE ts < ?').run(Date.now() - 400 * DAY);
  await Promise.all([
    readContainer('pantry-api', `${(process.env.UMINION_PANTRY_INTERNAL || 'http://pantry-api:4000').replace(/\/$/, '')}/api/internal/container`),
    readContainer('wordpress', `${wpInternal()}/?rest_route=/uminion/v1/container`),
  ]);
}
export const containerReadings = () => [...lastReading.values()];

// ---------- alerts: a check that fails twice in a row ----------
// 22.014 (Quest 75): who gets each email, quiet hours and a limit per problem come from the Admin Hub (alert-settings.ts).
// Mail to the WordPress admin address goes through uminion-traffic.php (unchanged); mail to the list goes through
// uminion-security.php (/uminion/v1/alert-mail-list). Both fetch the text back with a one-time code, from inside Docker only.
const failsInARow = new Map<string, number>();
type MailCode = { alertId: number; subject: string; body: string; to: string[]; until: number };
const mailCodes = new Map<string, MailCode>();
const mailsSent = new Map<string, number[]>(); // problem → times an email went out (last 24 h), for the per-problem limit
const kindOfTarget = (target: string): AlertKind => (target.startsWith('alert:') ? target.slice(6) as AlertKind : 'siteChecks');

function postToWordPress(route: string, alertId: number, mail: Omit<MailCode, 'alertId' | 'until'>, kind: 'open' | 'closed'): Promise<string> {
  const code = randomBytes(24).toString('hex');
  for (const [key, value] of mailCodes) if (value.until < Date.now()) mailCodes.delete(key);
  mailCodes.set(code, { alertId, ...mail, until: Date.now() + 10 * 60_000 });
  return fetch(`${wpInternal()}/?rest_route=${route}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'UminionHealthCheck/1.0 (monitor bot)' },
    body: JSON.stringify({ id: alertId, code, kind }), signal: AbortSignal.timeout(15_000),
  }).then(async response => {
    const answer = await response.json().catch(() => ({})) as { sent?: boolean | number; why?: string };
    return answer.sent ? 'emailed' : `not emailed (${answer.why || `WordPress answered ${response.status}`})`;
  }).catch(error => `not emailed (WordPress not reachable: ${String((error as Error).message || error).slice(0, 80)})`);
}

/** Sends (or holds, or skips) one alert email by the Admin Hub's rules, and notes what happened on the alert's row. */
function askWordPressToMail(alertId: number, target: string, subject: string, body: string, column: 'mail_open' | 'mail_closed', heldAlready = false) {
  const settings = alertSettingsNow();
  const rule = settings.rules[kindOfTarget(target)];
  const note = (text: string) => logsDb.prepare(`UPDATE alerts SET ${column} = ? WHERE id = ?`).run(text, alertId);
  if (!rule.toAdmin && !(rule.toList && settings.addresses.length)) { note('not emailed (no one is chosen for this alert in the Admin Hub)'); return; }
  if (isQuietHour(settings)) {
    // Opening emails wait until quiet hours end (sent then if the problem is still there); "OK again" emails are skipped.
    note(column === 'mail_open' ? HELD : 'not emailed (quiet hours)');
    return;
  }
  const now = Date.now();
  const sent = (mailsSent.get(target) || []).filter(ts => ts > now - DAY);
  if (sent.length >= settings.mailsPerProblemPerDay) { mailsSent.set(target, sent); note(`not emailed (limit of ${settings.mailsPerProblemPerDay} emails a day for this problem)`); return; }
  mailsSent.set(target, [...sent, now]);
  const kind = column === 'mail_open' ? 'open' : 'closed';
  const sends: Promise<string>[] = [];
  if (rule.toAdmin) sends.push(postToWordPress('/uminion/v1/alert-mail', alertId, { subject, body, to: [] }, kind).then(r => `admin address ${r}`));
  if (rule.toList && settings.addresses.length) sends.push(postToWordPress('/uminion/v1/alert-mail-list', alertId, { subject, body, to: settings.addresses }, kind).then(r => `list (${settings.addresses.length}) ${r}`));
  void Promise.all(sends).then(results => note((heldAlready ? 'after quiet hours: ' : '') + results.join('; ')));
}
const HELD = 'held (quiet hours)';

/** Opens an alert (first failure counts when `needTwo` is false) or closes it; mails both ways. */
function noteProblem(target: string, ok: boolean, message: string, status: number | null, needTwo: boolean, describe: (minutes: number) => { open: [string, string]; closed: [string, string] }) {
  const now = Date.now();
  const open = logsDb.prepare('SELECT id, opened_ts FROM alerts WHERE target = ? AND closed_ts IS NULL ORDER BY id DESC LIMIT 1').get(target) as { id: number; opened_ts: number } | undefined;
  if (ok) {
    failsInARow.set(target, 0);
    if (open) {
      logsDb.prepare('UPDATE alerts SET closed_ts = ?, last_ts = ? WHERE id = ?').run(now, now, open.id);
      const [subject, body] = describe(Math.round((now - open.opened_ts) / 60_000)).closed;
      askWordPressToMail(open.id, target, subject, body, 'mail_closed');
    }
    return;
  }
  const fails = (failsInARow.get(target) || 0) + 1;
  failsInARow.set(target, fails);
  if (open) { logsDb.prepare('UPDATE alerts SET last_ts = ?, fails = fails + 1, message = ? WHERE id = ?').run(now, message, open.id); return; }
  if (needTwo && fails < 2) return;
  const id = Number(logsDb.prepare('INSERT INTO alerts (target, opened_ts, last_ts, fails, message) VALUES (?, ?, ?, ?, ?)').run(target, now, now, fails, message).lastInsertRowid);
  logError({ source: 'check', route: target, status, message: `ALERT: ${target} (${message})`, detail: null });
  const [subject, body] = describe(0).open;
  askWordPressToMail(id, target, subject, body, 'mail_open');
}

/** Called with every site-check result (monitor.ts runProbes). */
export function noteCheckResult(target: string, ok: boolean, note: string | null, status: number | null) {
  if (!ok && !alertSettingsNow().rules.siteChecks.on) return; // 22.014: Salem can switch the site-check alerts off too
  const message = note || (status !== null ? `answered ${status}` : 'no answer');
  noteProblem(target, ok, message, status, true, minutes => ({
    open: [`Site check failing: ${target}`, `${target} failed its check twice in a row (5 minutes apart).\nLast result: ${message}\nTime (UTC): ${new Date().toISOString()}\n\nTraffic button → Endpoints + uptime shows the details. You get another email when it passes again.`],
    closed: [`OK again: ${target}`, `${target} passes its check again (it failed for about ${minutes} minutes).\n\nTraffic button → Endpoints + uptime shows the details.`],
  }));
}

// ---------- 22.014 (Quest 75): the new alerts (each one off until Salem switches it on in the Admin Hub) ----------
const failedLogins: number[] = [];
const serverErrors: number[] = [];
const lastHour = (list: number[]) => { const cut = Date.now() - 60 * 60_000; while (list.length && list[0] < cut) list.shift(); return list.length; };
/** Called for every answered request (monitor.ts): counts failed log-ins and 5xx answers for the last hour. */
export function noteAnswerForAlerts(method: string, route: string, status: number) {
  if (method === 'POST' && route === '/api/auth/login' && status === 401) { failedLogins.push(Date.now()); if (failedLogins.length > 100_000) failedLogins.shift(); }
  if (status >= 500) { serverErrors.push(Date.now()); if (serverErrors.length > 100_000) serverErrors.shift(); }
}

/** Reads one number for each new alert. Exported for the tests. */
export async function alertReadings(): Promise<Record<Exclude<AlertKind, 'siteChecks'>, number | null>> {
  let disk: number | null = null;
  try { const s = fs.statfsSync(dataDir); disk = s.blocks ? Math.round((1 - s.bavail / s.blocks) * 1000) / 10 : null; } catch { disk = null; }
  const memory = os.totalmem() ? Math.round((1 - os.freemem() / os.totalmem()) * 1000) / 10 : null;
  const backup = backupsInfo();
  const backupAge = backup.newestTs ? Math.round((Date.now() - backup.newestTs) / DAY * 10) / 10 : null;
  const count = async (query: ReturnType<typeof sql<{ n: number }>>) => Number((await query.execute(db).catch(() => ({ rows: [] as { n: number }[] }))).rows[0]?.n ?? 0);
  const reportJump = await count(sql<{ n: number }>`SELECT (SELECT COUNT(*) FROM reports WHERE created_at >= datetime('now', '-24 hours'))
    + (SELECT COUNT(*) FROM UmiMatchReports WHERE created_at >= datetime('now', '-24 hours')) AS n`);
  let memeboxQueue: number | null = null;
  try {
    const row = await memeDb.selectFrom('MemeBoxPostQueue').select(eb => eb.fn.min('publish_at').as('at'))
      .where('post_id', 'is', null).where('error', 'is', null).executeTakeFirst();
    const at = Number(row?.at) || 0;
    memeboxQueue = at ? Math.max(0, Math.round((Date.now() - at) / (60 * 60_000) * 10) / 10) : 0;
  } catch { memeboxQueue = null; }
  return { failedLogins: lastHour(failedLogins), disk, memory, backupAge, serverErrors: lastHour(serverErrors), reportJump, memeboxQueue };
}

/** Every 5 minutes (monitor.ts, after the site checks): opens or closes each switched-on alert; held emails go out after quiet hours. */
export async function runAlertRules() {
  const settings = await alertSettings().catch(() => alertSettingsNow());
  const readings = await alertReadings();
  for (const [kind, reading] of Object.entries(readings) as [Exclude<AlertKind, 'siteChecks'>, number | null][]) {
    const rule = settings.rules[kind];
    const target = `alert:${kind}`;
    const info = ALERT_KINDS[kind];
    if (!rule.on || reading === null) {
      // Switched off (or no reading): an open alert closes quietly, without an email.
      if (!rule.on) logsDb.prepare('UPDATE alerts SET closed_ts = ?, mail_closed = ? WHERE target = ? AND closed_ts IS NULL').run(Date.now(), 'closed (alert switched off)', target);
      continue;
    }
    const bad = reading >= rule.value;
    const message = `${reading} ${info.unit} (the limit is ${rule.value})`;
    noteProblem(target, !bad, message, null, false, minutes => ({
      open: [`Alert: ${info.label}`, `${info.label}.\nNow: ${message}\nTime (UTC): ${new Date().toISOString()}\n\nTraffic button shows the details. You get another email when it is back under the limit.`],
      closed: [`OK again: ${info.label}`, `Back under the limit after about ${minutes} minutes (now ${reading} ${info.unit}).`],
    }));
  }
  if (!isQuietHour(settings)) {
    const held = logsDb.prepare('SELECT id, target, message FROM alerts WHERE closed_ts IS NULL AND mail_open = ?').all(HELD) as { id: number; target: string; message: string | null }[];
    for (const alert of held) {
      askWordPressToMail(alert.id, alert.target, `Still happening: ${alert.target}`, `This alert opened during quiet hours and is still open.\nLast result: ${alert.message || '?'}\n\nTraffic button shows the details.`, 'mail_open', true);
    }
  }
}
export const openAlertCount = () => (logsDb.prepare('SELECT COUNT(*) AS n FROM alerts WHERE closed_ts IS NULL').get() as { n: number }).n;

// ---------- routes ----------
const fromInsideDockerOnly = (req: Request) => !req.headers['x-forwarded-for'] && !req.headers['x-real-ip'] && !req.headers.forwarded;

export function addExtraRoutes(router: Router, admin: RequestHandler[]) {
  router.get('/api/monitor/members', ...admin, async (_req: Request, res: Response, next: NextFunction) => {
    try { res.json(await membersPage()); } catch (error) { next(error); }
  });
  router.get('/api/monitor/alerts', ...admin, (req: Request, res: Response) => {
    const openOnly = req.query.open === '1';
    const alerts = logsDb.prepare(`SELECT * FROM alerts ${openOnly ? 'WHERE closed_ts IS NULL' : ''} ORDER BY id DESC LIMIT 50`).all();
    res.json({ open: openAlertCount(), alerts });
  });
  router.get('/api/monitor/backups', ...admin, (_req: Request, res: Response) => { res.json(backupsInfo()); });
  router.post('/api/monitor/backups/mark', ...admin, (req: Request, res: Response) => {
    const note = typeof req.body?.note === 'string' ? req.body.note.replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, 200) : '';
    logsDb.prepare('INSERT OR REPLACE INTO backup_marks (ts, note) VALUES (?, ?)').run(Date.now(), note || null);
    res.json(backupsInfo());
  });
  // WordPress asks for the text of an alert email. Needs the one-time code uhub-api gave it, and only from inside Docker.
  router.get('/api/monitor/alert-mail', (req: Request, res: Response) => {
    if (!fromInsideDockerOnly(req)) return res.status(404).end();
    const id = Number(req.query.id);
    const code = String(req.query.code || '');
    const found = code ? mailCodes.get(code) : undefined;
    if (!found || found.alertId !== id || found.until < Date.now()) return res.status(403).json({ error: 'Unknown or used code.' });
    mailCodes.delete(code); // one use only
    res.setHeader('Cache-Control', 'no-store');
    res.json({ subject: found.subject, body: found.body, to: found.to }); // 22.014: "to" only for the list route (empty for the admin address)
  });
}
