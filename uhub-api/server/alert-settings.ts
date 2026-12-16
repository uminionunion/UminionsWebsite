// README 22.014 (Quest 75, Salem 2026-12-13: "so we can create more alerts and where emails get sent too").
// The alert switches, the address list, quiet hours and the per-problem email limit, set by user id 1 in the Admin Hub
// (Site settings → page 4: Alerts). Saved in the SiteSettings table under its own key "alertSettings", which is NOT one of the
// public site settings (GET /api/site-settings never shows it): email addresses are private data.
//
// Every new alert starts OFF. Only "siteChecks" (the 13.045 alert after two failed 5-minute checks) starts on, emailed to the
// WordPress admin address, exactly as before. Each alert can go to the admin address, to the list, or both.
import { Router, Request, Response } from 'express';
import { db } from './db.js';
import { requireAuth } from './auth-middleware.js';

export const ALERT_KINDS = {
  siteChecks: { label: 'A site check fails twice in a row (pages, APIs, databases, ports)', unit: null, value: 0, on: true },
  failedLogins: { label: 'Many failed log-ins in one hour (someone guessing passwords)', unit: 'failed log-ins in an hour', value: 30, on: false },
  disk: { label: 'The data disk is getting full', unit: '% used', value: 85, on: false },
  memory: { label: 'The server memory is nearly used up', unit: '% used', value: 90, on: false },
  backupAge: { label: 'The newest backup is too old', unit: 'days old', value: 2, on: false },
  serverErrors: { label: 'A burst of server errors (5xx answers)', unit: 'errors in an hour', value: 20, on: false },
  reportJump: { label: 'A jump in reports (community + UmiMatch)', unit: 'reports in a day', value: 10, on: false },
  memeboxQueue: { label: "User 3's MemeBox post queue is stuck", unit: 'hours late', value: 2, on: false },
} as const;
export type AlertKind = keyof typeof ALERT_KINDS;

export type AlertRule = { on: boolean; value: number; toAdmin: boolean; toList: boolean };
export type AlertSettings = {
  addresses: string[]; // up to 10; mailed only for alerts that have toList on
  quietHours: { on: boolean; from: number; to: number; timeZone: string }; // whole hours, 0–23; mails wait until quiet hours end
  mailsPerProblemPerDay: number; // 1–50: one problem can't send hundreds of emails
  rules: Record<AlertKind, AlertRule>;
};

export function defaultAlertSettings(): AlertSettings {
  const rules = {} as Record<AlertKind, AlertRule>;
  for (const [kind, info] of Object.entries(ALERT_KINDS)) rules[kind as AlertKind] = { on: info.on, value: info.value, toAdmin: true, toList: false };
  return { addresses: [], quietHours: { on: false, from: 23, to: 7, timeZone: 'America/New_York' }, mailsPerProblemPerDay: 6, rules };
}

const EMAIL = /^[^\s@<>"',;]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
const hour = (value: unknown, fallback: number) => { const n = Number(value); return Number.isInteger(n) && n >= 0 && n <= 23 ? n : fallback; };
const validZone = (zone: unknown) => {
  if (typeof zone !== 'string' || zone.length > 60) return false;
  try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return true; } catch { return false; }
};

/** Cleans what the Admin Hub sent; returns an error text when something is not allowed (then nothing is saved). */
export function cleanAlertSettings(input: unknown): AlertSettings | string {
  const base = defaultAlertSettings();
  const body = (input && typeof input === 'object' ? input : {}) as Partial<Record<keyof AlertSettings, unknown>>;
  const addresses = Array.isArray(body.addresses) ? body.addresses : [];
  if (addresses.length > 10) return 'At most 10 addresses.';
  const cleanAddresses: string[] = [];
  for (const raw of addresses) {
    const address = String(raw ?? '').trim();
    if (!address) continue;
    if (address.length > 200 || !EMAIL.test(address)) return 'One of the addresses does not look like an email address.';
    if (!cleanAddresses.includes(address.toLowerCase())) cleanAddresses.push(address.toLowerCase());
  }
  const quiet = (body.quietHours && typeof body.quietHours === 'object' ? body.quietHours : {}) as Record<string, unknown>;
  const timeZone = quiet.timeZone === undefined ? base.quietHours.timeZone : quiet.timeZone;
  if (!validZone(timeZone)) return 'Unknown time zone.';
  const perDay = body.mailsPerProblemPerDay === undefined ? base.mailsPerProblemPerDay : Number(body.mailsPerProblemPerDay);
  if (!Number.isInteger(perDay) || perDay < 1 || perDay > 50) return 'Emails per problem per day must be 1 to 50.';
  const rules = base.rules;
  const given = (body.rules && typeof body.rules === 'object' ? body.rules : {}) as Record<string, Partial<AlertRule>>;
  for (const kind of Object.keys(given)) if (!(kind in ALERT_KINDS)) return `Unknown alert: ${kind.slice(0, 40)}`;
  for (const kind of Object.keys(rules) as AlertKind[]) {
    const rule = given[kind];
    if (!rule) continue;
    const value = rule.value === undefined ? rules[kind].value : Number(rule.value);
    if (ALERT_KINDS[kind].unit && (!Number.isFinite(value) || value <= 0 || value > 100_000)) return `The number for "${ALERT_KINDS[kind].label}" is not allowed.`;
    if (ALERT_KINDS[kind].unit === '% used' && value > 100) return 'A percentage must be 100 or less.';
    rules[kind] = { on: rule.on === true, value, toAdmin: rule.toAdmin !== false, toList: rule.toList === true };
  }
  return {
    addresses: cleanAddresses,
    quietHours: { on: quiet.on === true, from: hour(quiet.from, base.quietHours.from), to: hour(quiet.to, base.quietHours.to), timeZone: String(timeZone) },
    mailsPerProblemPerDay: perDay,
    rules,
  };
}

/** True while quiet hours are on and the time (in their time zone) is inside them. "23 to 7" runs over midnight. */
export function isQuietHour(settings: AlertSettings, when = new Date()): boolean {
  const q = settings.quietHours;
  if (!q.on || q.from === q.to) return false;
  const now = Number(new Intl.DateTimeFormat('en-US', { timeZone: q.timeZone, hour: 'numeric', hourCycle: 'h23' }).format(when)) % 24;
  return q.from < q.to ? now >= q.from && now < q.to : now >= q.from || now < q.to;
}

const KEY = 'alertSettings';
let cache: { value: AlertSettings; at: number } | null = null;
export async function alertSettings(): Promise<AlertSettings> {
  if (cache && Date.now() - cache.at < 15_000) return cache.value;
  const row = await db.selectFrom('SiteSettings').select('value').where('key', '=', KEY).executeTakeFirst().catch(() => undefined);
  let value = defaultAlertSettings();
  if (row) {
    try { const cleaned = cleanAlertSettings(JSON.parse(row.value)); if (typeof cleaned !== 'string') value = cleaned; } catch { /* hand-edited and broken: defaults */ }
  }
  cache = { value, at: Date.now() };
  return value;
}
/** The last answer, without waiting (the 5-minute checks call this; the first call starts the read). */
export function alertSettingsNow(): AlertSettings {
  if (!cache || Date.now() - cache.at >= 15_000) void alertSettings().catch(() => undefined);
  return cache?.value ?? defaultAlertSettings();
}

const OWNER_ID = 1; // Salem: user id 1 only
const router = Router();
router.get('/api/monitor/alert-settings', requireAuth, async (req: Request, res: Response) => {
  if (Number(req.user?.userId) !== OWNER_ID) return res.status(403).json({ error: 'Only the site owner (user id 1) can see the alert settings.' });
  res.set('Cache-Control', 'no-store');
  res.json({ settings: await alertSettings(), kinds: ALERT_KINDS });
});
router.put('/api/monitor/alert-settings', requireAuth, async (req: Request, res: Response) => {
  if (Number(req.user?.userId) !== OWNER_ID) return res.status(403).json({ error: 'Only the site owner (user id 1) can change the alert settings.' });
  const cleaned = cleanAlertSettings(req.body?.settings);
  if (typeof cleaned === 'string') return res.status(400).json({ error: cleaned });
  const now = new Date().toISOString();
  await db.insertInto('SiteSettings').values({ key: KEY, value: JSON.stringify(cleaned), updated_at: now, updated_by: OWNER_ID })
    .onConflict(oc => oc.column('key').doUpdateSet({ value: JSON.stringify(cleaned), updated_at: now, updated_by: OWNER_ID })).execute();
  cache = { value: cleaned, at: Date.now() };
  res.set('Cache-Control', 'no-store');
  res.json({ settings: cleaned, kinds: ALERT_KINDS });
});
export default router;
