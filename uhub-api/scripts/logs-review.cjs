#!/usr/bin/env node
// README 13.047 (2026-12-13, Salem, item AA): REVIEW A LOGS DATABASE THAT WAS BROUGHT OVER FROM PRODUCTION.
// Read-only. Prints a short report a coder or AI agent reads and then turns into "what needs addressing" (README section 19).
// It prints counts, routes, statuses and the first 160 characters of each distinct error message; it never prints
// request bodies, addresses or account names (the `who` column is only counted).
//
//   node scripts/logs-review.cjs <path-to-logs.sqlite> [days]       default: the last 7 days
//
// Undo: delete this file. Nothing else uses it.
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const file = process.argv[2];
const days = Number(process.argv[3] || 7);
if (!file || !fs.existsSync(file)) {
  console.error('Usage: node scripts/logs-review.cjs <path-to-logs.sqlite> [days]');
  process.exit(1);
}
const db = new Database(file, { readonly: true, fileMustExist: true });
const since = Date.now() - days * 86400000;
const has = (table) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table);
const when = (ts) => new Date(ts).toISOString().replace('T', ' ').slice(0, 16);
const line = (s = '') => console.log(s);
const head = (s) => { line(); line(`== ${s} ==`); };

line(`Logs review of ${path.basename(file)}, last ${days} day(s) (since ${when(since)} UTC)`);

if (has('errors')) {
  head('1. Errors, grouped (most first) - each group needs a look');
  const rows = db.prepare(`SELECT source, route, status, substr(message, 1, 160) AS message, COUNT(*) AS n, MIN(ts) AS first, MAX(ts) AS last
    FROM errors WHERE ts >= ? GROUP BY fingerprint ORDER BY n DESC LIMIT 40`).all(since);
  if (!rows.length) line('  none');
  for (const r of rows) line(`  ${String(r.n).padStart(5)}x  [${r.source || '?'}] ${r.status || ''} ${r.route || ''}  ${r.message || ''}  (first ${when(r.first)}, last ${when(r.last)})`);
}

if (has('requests')) {
  head('2. Server errors (5xx) and refusals (4xx) by route');
  const rows = db.prepare(`SELECT route, status, COUNT(*) AS n FROM requests WHERE ts >= ? AND status >= 400
    GROUP BY route, status ORDER BY n DESC LIMIT 30`).all(since);
  if (!rows.length) line('  none');
  for (const r of rows) line(`  ${String(r.n).padStart(6)}x  ${r.status}  ${r.route}`);

  head('3. Slowest routes (p95 needs >= 20 requests)');
  const routes = db.prepare(`SELECT route, COUNT(*) AS n FROM requests WHERE ts >= ? GROUP BY route HAVING n >= 20`).all(since);
  const out = routes.map((r) => {
    const ms = db.prepare('SELECT ms FROM requests WHERE ts >= ? AND route = ? ORDER BY ms').all(since, r.route).map((x) => x.ms || 0);
    return { route: r.route, n: r.n, p50: ms[Math.floor(ms.length * 0.5)], p95: ms[Math.floor(ms.length * 0.95)], max: ms[ms.length - 1] };
  }).sort((a, b) => b.p95 - a.p95).slice(0, 15);
  if (!out.length) line('  not enough requests');
  for (const r of out) line(`  p95 ${Math.round(r.p95)} ms  p50 ${Math.round(r.p50)} ms  max ${Math.round(r.max)} ms  (${r.n} requests)  ${r.route}`);
}

if (has('slow_queries')) {
  head('4. Slow database queries');
  const rows = db.prepare(`SELECT db, tbl, op, COUNT(*) AS n, ROUND(MAX(ms)) AS max FROM slow_queries WHERE ts >= ?
    GROUP BY db, tbl, op ORDER BY n DESC LIMIT 15`).all(since);
  if (!rows.length) line('  none');
  for (const r of rows) line(`  ${String(r.n).padStart(5)}x  ${r.db}.${r.tbl} ${r.op}  (worst ${r.max} ms)`);
}

if (has('samples')) {
  head('5. Server load peaks (event loop, memory)');
  const rows = db.prepare('SELECT ts, data FROM samples WHERE ts >= ?').all(since).map((r) => {
    try { return { ts: r.ts, ...JSON.parse(r.data) }; } catch { return null; }
  }).filter(Boolean);
  if (!rows.length) line('  no samples');
  else {
    const worst = (key) => rows.reduce((a, b) => ((b[key] ?? -1) > (a[key] ?? -1) ? b : a));
    for (const key of ['loopP99', 'loopMax', 'processCpu', 'rss', 'sockets', 'inFlight']) {
      if (rows.some((r) => r[key] != null)) { const w = worst(key); line(`  worst ${key}: ${w[key]} at ${when(w.ts)}`); }
    }
    const busy = rows.filter((r) => (r.loopP99 ?? 0) > 100).length;
    line(`  samples with event-loop p99 over 100 ms: ${busy} of ${rows.length}`);
  }
}

if (has('probes')) {
  head('6. Site checks (probes): failures by target');
  const rows = db.prepare(`SELECT target, SUM(ok = 0) AS failed, COUNT(*) AS n, ROUND(MAX(ms)) AS max FROM probes WHERE ts >= ?
    GROUP BY target ORDER BY failed DESC`).all(since);
  if (!rows.length) line('  none');
  for (const r of rows) line(`  ${r.target}: ${r.failed} failed of ${r.n} (slowest ${r.max} ms)`);
}

if (has('alerts')) {
  head('7. Alerts (2 failed checks in a row)');
  const rows = db.prepare('SELECT target, opened_ts, closed_ts FROM alerts WHERE opened_ts >= ? ORDER BY opened_ts DESC LIMIT 20').all(since);
  if (!rows.length) line('  none');
  for (const r of rows) line(`  ${r.target}: opened ${when(r.opened_ts)}, ${r.closed_ts ? `closed ${when(r.closed_ts)}` : 'STILL OPEN'}`);
}

line();
line('Next: write "what needs addressing" (one line per group: what, how often, likely cause, suggested quest) - README section 19.');
db.close();
