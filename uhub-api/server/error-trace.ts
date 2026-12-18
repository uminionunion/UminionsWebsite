// README 21.031 (V3.06, Salem A): ERROR TRACING for the logged-in admin user id 1, on two new Traffic pages ("Error traces" and
// "Error trace detail"). Every error the site meets is written here with what is needed to find exactly where it happened:
//
//   where      the file and line in OUR code (server/…ts:line:column, read through source maps), and the function name
//   request    method, route pattern (/api/store/my-sales/:n), a short request id (also sent back as the X-Request-Id header, so a
//              member's screenshot of an error can be matched to its trace), status, how long it took, which query/body FIELDS were
//              sent (names only, never their values)
//   who        the member's user id (or "guest"), the area of the site, and the browser kind (Chrome/Safari/app…)
//   stack      the error's stack, our own lines first, with secrets and personal data taken out (redact below)
//
// Where errors come from: an API answer of 500 or more, a thrown error that reached Express, console.error during a request or outside
// one, a crash (written before Node stops), and the browser's own errors (the uHub page, sent with the anonymous beacon). Each trace is
// also kept in the existing "Errors + logs" page's groups; this table only adds the detail. Kept 90 days, like every error log.
// Never stored: passwords, tokens, cookies, card or bank numbers, email addresses, phone numbers, IP addresses, query or body VALUES.
import type { Request } from 'express';
import { trafficWatchers } from './admin-roles.js'; // 22.039
import { randomUUID, createHash } from 'crypto';
import path from 'path';
import { logsDb, ERROR_KEEP_DAYS } from './monitor-db.js';

// Our stack lines show server/…ts:line instead of dist/server/…js:line (tsconfig.server.json makes the maps).
try { (process as unknown as { setSourceMapsEnabled?: (on: boolean) => void }).setSourceMapsEnabled?.(true); } catch { /* older Node: js lines */ }

logsDb.exec(`
  CREATE TABLE IF NOT EXISTS error_traces (id INTEGER PRIMARY KEY, ts INTEGER NOT NULL, request_id TEXT, source TEXT NOT NULL,
    method TEXT, route TEXT, status INTEGER, ms REAL, user_id INTEGER, area TEXT, client TEXT, error_name TEXT, message TEXT,
    where_file TEXT, where_line INTEGER, where_function TEXT, stack TEXT, fields TEXT, fingerprint TEXT, seen INTEGER NOT NULL DEFAULT 0);
  CREATE INDEX IF NOT EXISTS error_traces_ts ON error_traces(ts);
  CREATE INDEX IF NOT EXISTS error_traces_fp ON error_traces(fingerprint, ts);
  CREATE INDEX IF NOT EXISTS error_traces_request ON error_traces(request_id);
`);

const DAY = 86400_000;
export const newRequestId = () => randomUUID().replace(/-/g, '').slice(0, 12);

// ---------- taking out secrets and personal data ----------
const SECRET_KEYS = 'password|passwd|pass|pwd|secret|token|api[_-]?key|apikey|key|code|cookie|authorization|auth|session|sessid|signature|sig|jwt|otp|pin|card|cvc|cvv|iban|account|routing|ssn';
const RULES: [RegExp, string | ((match: string) => string)][] = [
  [/eyJ[\w-]{6,}\.[\w-]{6,}\.[\w-]{6,}/g, '[token]'],                                         // JWTs (our log-in token)
  [/\b(Bearer|Basic)\s+[\w.~+/=-]+/gi, '$1 [hidden]'],
  [new RegExp(`(["']?(?:${SECRET_KEYS})["']?\\s*[:=]\\s*)("[^"]*"|'[^']*'|[^\\s,;&}]+)`, 'gi'), '$1[hidden]'],
  [/\b(sk|pk|rk|whsec|ck|cs)_(live|test)?_?[A-Za-z0-9]{8,}\b/g, '[key]'],                       // Stripe / WooCommerce keys
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]'],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[ip]'],
  [/\b(?:[0-9a-f]{1,4}:){4,7}[0-9a-f]{1,4}\b/gi, '[ip]'],
  [/(?<![\w:])(?:\d[ -]?){15,19}(?![\w:])/g, '[number]'],                                     // card / bank-like numbers
  [/(?<![\w:/.])\+?\(?\d{1,4}\)?(?:[\s.-]\(?\d{2,4}\)?){2,4}(?![\w:])/g, (m: string) => (/[\s.()+-]/.test(m) && m.replace(/\D/g, '').length >= 9 ? '[phone]' : m)],
];
export function redact(text: unknown, max = 4000): string {
  let out = String(text ?? '');
  const root = process.cwd();
  if (root.length > 1) out = out.split(root + path.sep).join('');
  for (const [pattern, replacement] of RULES) out = out.replace(pattern, replacement as any);
  return out.slice(0, max);
}

// ---------- where in our code ----------
const OURS = /(?:^|[\s(/])((?:dist\/)?server\/[^\s():]+\.(?:ts|js)):(\d+):(\d+)/;
export function whereOf(stack: string | null | undefined): { file: string | null; line: number | null; fn: string | null } {
  if (!stack) return { file: null, line: null, fn: null };
  for (const raw of String(stack).split('\n').slice(1)) {
    const line = raw.trim();
    if (!line.startsWith('at ') || line.includes('node_modules') || line.includes('node:internal')) continue;
    const match = OURS.exec(line);
    if (!match) continue;
    const fn = /^at\s+(?:async\s+)?([^\s(]+)\s+\(/.exec(line)?.[1] || null;
    return { file: match[1].replace(/^dist\//, '').replace(/\.js$/, '.ts'), line: Number(match[2]), fn };
  }
  return { file: null, line: null, fn: null };
}
/** The uHub page's errors: the first file:line the browser gave (a built file such as index-abc.js:1:2345). */
function browserWhere(text: string | null | undefined): { file: string | null; line: number | null; fn: string | null } {
  const match = /([\w.-]+\.(?:js|mjs|tsx?)):(\d+):(\d+)/.exec(String(text || ''));
  return match ? { file: `uHub page: ${match[1]}`, line: Number(match[2]), fn: null } : { file: null, line: null, fn: null };
}
/** Our own frames first, then the rest (so the trace page shows the useful lines at the top). */
function orderStack(stack: string) {
  const lines = stack.split('\n');
  const head = lines[0];
  const frames = lines.slice(1);
  const ours = frames.filter(l => OURS.test(l) && !l.includes('node_modules'));
  const rest = frames.filter(l => !ours.includes(l));
  return [head, ...ours, ...(rest.length ? ['    — other frames (libraries, Node) —', ...rest.slice(0, 15)] : [])].join('\n');
}

const clientOf = (agent: string | undefined) => {
  const ua = String(agent || '');
  if (!ua) return null;
  if (/uminion/i.test(ua)) return 'Uminion app';
  if (/node|undici|curl|wget|python|axios/i.test(ua)) return 'script';
  const os = /android/i.test(ua) ? 'Android' : /iphone|ipad|ios/i.test(ua) ? 'iPhone/iPad' : /windows/i.test(ua) ? 'Windows' : /mac os/i.test(ua) ? 'Mac' : /linux/i.test(ua) ? 'Linux' : 'other';
  const browser = /edg\//i.test(ua) ? 'Edge' : /firefox/i.test(ua) ? 'Firefox' : /chrome|crios/i.test(ua) ? 'Chrome' : /safari/i.test(ua) ? 'Safari' : 'other';
  return `${browser} on ${os}`;
};
const fieldNames = (value: unknown) => (value && typeof value === 'object' && !Array.isArray(value) ? Object.keys(value as object).slice(0, 30).map(k => k.slice(0, 40)) : []);

export type TraceInput = {
  source: 'api' | 'server' | 'crash' | 'browser';
  error?: unknown;            // the thrown Error, when there is one
  text?: string | null;       // what was printed with console.error, or the browser's message
  stack?: string | null;      // a stack given as text (browser)
  req?: Request;
  route?: string | null;
  status?: number | null;
  ms?: number | null;
  requestId?: string | null;
  area?: string | null;
  userId?: number | null;
  anonymous?: boolean;        // the browser beacon: no account and no fields, only the browser kind
};

let tracesThisMinute = 0;
let traceMinute = 0;
const insert = logsDb.prepare(`INSERT INTO error_traces (ts, request_id, source, method, route, status, ms, user_id, area, client, error_name, message,
  where_file, where_line, where_function, stack, fields, fingerprint) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

/** Writes one trace. At most 120 a minute (a storm of the same error must not fill the disk). Never throws. Returns the row id. */
export function recordTrace(input: TraceInput): number | null {
  try {
    const minute = Math.floor(Date.now() / 60_000);
    if (minute !== traceMinute) { traceMinute = minute; tracesThisMinute = 0; }
    if (++tracesThisMinute > 120) return null;
    const error = input.error instanceof Error ? input.error : null;
    const rawStack = error?.stack || input.stack || (input.text && /\n\s+at /.test(input.text) ? input.text : null) || null;
    const message = redact(error ? error.message : (input.text || '').split('\n')[0] || `Answered ${input.status ?? '?'}`, 500) || 'Error';
    const where = input.source === 'browser' && !whereOf(rawStack).file ? browserWhere(rawStack || input.text) : whereOf(rawStack);
    const req = input.req;
    const method = req?.method || null;
    const route = input.route ? redact(input.route, 200) : null;
    const fields = req && !input.anonymous ? JSON.stringify({ query: fieldNames(req.query), body: fieldNames(req.body) }) : null;
    const userId = input.anonymous ? null : input.userId ?? (Number((req as any)?.user?.userId) || null);
    const fingerprint = createHash('sha1').update(`${input.source}|${route || ''}|${where.file || ''}:${where.line || ''}|${message.replace(/\d+/g, 'n').slice(0, 120)}`).digest('hex').slice(0, 16);
    const result = insert.run(Date.now(), input.requestId || null, input.source, method, route, input.status ?? null,
      input.ms == null ? null : Math.round(input.ms * 10) / 10, userId, input.area || null, clientOf(req?.get?.('user-agent')),
      error?.name || null, message, where.file, where.line, where.fn, rawStack ? redact(orderStack(String(rawStack)), 6000) : null, fields, fingerprint);
    return Number(result.lastInsertRowid);
  } catch (problem) {
    process.stderr.write(`[TRACE] Writing an error trace failed: ${String(problem)}\n`); // never console.error here (it is watched)
    return null;
  }
}

export function cleanupTraces(now = Date.now()) {
  return logsDb.prepare('DELETE FROM error_traces WHERE ts < ?').run(now - ERROR_KEEP_DAYS * DAY).changes;
}
let cleaning = false;
export function startTraceCleanup() {
  if (cleaning) return;
  cleaning = true;
  setInterval(() => { try { cleanupTraces(); } catch { /* next hour */ } }, 60 * 60 * 1000).unref();
}

// ---------- the two Traffic pages (user id 1 only) ----------
type Handler = (req: Request, res: any, next: any) => unknown;
export function addErrorTraceRoutes(router: { get: Function; post: Function }, authenticate: Handler) {
  // ~~const userOne: Handler = (req, res, next) => (Number((req as any).user?.userId) === 1 ? next() : res.status(403).json({ error: 'Only the admin user id 1 can see error traces.' }));~~
  // (out of date, 22.039: every admin with the Traffic button, watch only; "mark seen" stays with the top admins. admin-roles.ts trafficWatchers)
  const userOne: Handler = trafficWatchers('error traces');
  const guard = [authenticate, userOne];

  // Page "Error traces": the newest traces, grouped by the same place in the code, with filters.
  router.get('/api/monitor/traces', ...guard, (req: Request, res: any) => {
    const days = Math.min(ERROR_KEEP_DAYS, Math.max(1, Number(req.query.days) || 7));
    const where = ['ts > ?'];
    const params: unknown[] = [Date.now() - days * DAY];
    const source = typeof req.query.source === 'string' && /^(api|server|crash|browser)$/.test(req.query.source) ? req.query.source : null;
    if (source) { where.push('source = ?'); params.push(source); }
    const search = typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : '';
    if (search) { where.push('(message LIKE ? OR route LIKE ? OR where_file LIKE ? OR request_id = ?)'); params.push(`%${search}%`, `%${search}%`, `%${search}%`, search); }
    const userFilter = Number(req.query.user) || 0;
    if (userFilter) { where.push('user_id = ?'); params.push(userFilter); }
    const groups = logsDb.prepare(`SELECT fingerprint, source, route, where_file, where_line, where_function, MAX(message) AS message, COUNT(*) AS n,
      COUNT(DISTINCT user_id) AS members, MIN(ts) AS first, MAX(ts) AS last, MAX(id) AS last_id, SUM(seen = 0) AS unseen
      FROM error_traces WHERE ${where.join(' AND ')} GROUP BY fingerprint ORDER BY last DESC LIMIT 100`).all(...params);
    const recent = logsDb.prepare(`SELECT id, ts, request_id, source, method, route, status, ms, user_id, area, client, error_name, message,
      where_file, where_line, where_function, seen FROM error_traces WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT 200`).all(...params);
    const bySource = logsDb.prepare(`SELECT source, COUNT(*) AS n FROM error_traces WHERE ts > ? GROUP BY source`).all(Date.now() - days * DAY);
    const byFile = logsDb.prepare(`SELECT where_file, COUNT(*) AS n FROM error_traces WHERE ts > ? AND where_file IS NOT NULL GROUP BY where_file ORDER BY n DESC LIMIT 15`).all(Date.now() - days * DAY);
    res.set('Cache-Control', 'no-store').json({ days, groups, recent, bySource, byFile, keepDays: ERROR_KEEP_DAYS });
  });

  // Page "Error trace detail": one trace with its whole (cleaned) stack, and the other traces of the same request.
  router.get('/api/monitor/traces/:id', ...guard, (req: Request, res: any) => {
    const row = logsDb.prepare('SELECT * FROM error_traces WHERE id = ?').get(Number(req.params.id)) as any;
    if (!row) return res.status(404).json({ error: 'Not found' });
    const sameRequest = row.request_id ? logsDb.prepare('SELECT id, ts, source, message, where_file, where_line FROM error_traces WHERE request_id = ? AND id <> ? ORDER BY id').all(row.request_id, row.id) : [];
    const sameKind = logsDb.prepare('SELECT COUNT(*) AS n, MIN(ts) AS first FROM error_traces WHERE fingerprint = ?').get(row.fingerprint);
    res.set('Cache-Control', 'no-store').json({ trace: { ...row, fields: row.fields ? JSON.parse(row.fields) : null }, sameRequest, sameKind });
  });
  router.post('/api/monitor/traces/seen', ...guard, (req: Request, res: any) => {
    const fp = typeof req.body?.fingerprint === 'string' ? req.body.fingerprint.slice(0, 40) : '';
    res.json({ changed: logsDb.prepare('UPDATE error_traces SET seen = 1 WHERE fingerprint = ?').run(fp).changes });
  });
}
