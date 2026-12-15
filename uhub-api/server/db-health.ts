// README 13.046 (2026-12-13, Salem): "a page for database health ... if up or down or if theres issues with any of their ports",
// "let me know which ports they are using ... so i know where to go to make modifications", and "guarantee" no more missing columns.
//
//   schemaReport()     every table and column the code expects (server/schema-expected.ts, made from db-types.ts) compared with the
//                      real database files. Run on every API start and with every 5-minute check; a gap opens an alert (2 in a row).
//   healthChecks()     one result per database and per port, added to the 5-minute site checks (so they get alerts too):
//                      each SQLite file opens and answers; the pantry database answers (through pantry-api); MySQL's port takes a
//                      connection; WordPress's and pantry-api's ports take a connection.
//   portsList()        every port the site uses: what listens, where it is published, who can reach it, and the file to change.
//   GET /api/monitor/db-health (top admin)
// Only TCP connections are opened to the ports (no passwords are used or needed). Nothing here changes any database.
import type { NextFunction, Request, RequestHandler, Response, Router } from 'express';
import Database from 'better-sqlite3';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { EXPECTED_SCHEMA } from './schema-expected.js';
import { containerReadings, sampleContainers } from './monitor-extras.js';
import { logsDb, logsPath } from './monitor-db.js';

const dataDir = process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data');
const isPreview = () => process.env.UMINION_SITE_COPY === 'preview';

// ---------- tables + columns (the "no such column" guard) ----------
type SchemaGap = { file: string; missingTables: string[]; missingColumns: { table: string; columns: string[] }[]; error?: string };
let lastSchema: { at: number; ok: boolean; gaps: SchemaGap[]; tablesChecked: number; columnsChecked: number } | null = null;
export function schemaReport() {
  const gaps: SchemaGap[] = [];
  let tablesChecked = 0;
  let columnsChecked = 0;
  for (const [file, tables] of Object.entries(EXPECTED_SCHEMA)) {
    const gap: SchemaGap = { file, missingTables: [], missingColumns: [] };
    let conn: Database.Database | null = null;
    try {
      conn = new Database(path.join(dataDir, file), { readonly: true, fileMustExist: true });
      for (const [table, columns] of Object.entries(tables)) {
        tablesChecked += 1;
        columnsChecked += columns.length;
        const have = new Set((conn.prepare(`PRAGMA table_info("${table.replace(/"/g, '""')}")`).all() as { name: string }[]).map(c => c.name));
        if (!have.size) { gap.missingTables.push(table); continue; }
        const missing = columns.filter(c => !have.has(c));
        if (missing.length) gap.missingColumns.push({ table, columns: missing });
      }
    } catch (error) {
      gap.error = String((error as Error).message || error).slice(0, 200);
    } finally {
      conn?.close();
    }
    if (gap.error || gap.missingTables.length || gap.missingColumns.length) gaps.push(gap);
  }
  lastSchema = { at: Date.now(), ok: gaps.length === 0, gaps, tablesChecked, columnsChecked };
  return lastSchema;
}
/** Once on start: a gap is printed in the server log straight away (the alert needs two 5-minute checks). */
export function checkSchemaOnStart() {
  try {
    const report = schemaReport();
    if (report.ok) console.log(`[SCHEMA] OK: all ${report.tablesChecked} tables and ${report.columnsChecked} columns the code uses exist.`);
    else for (const gap of report.gaps) {
      console.error(`[SCHEMA] ${gap.file}: ${gap.error || ''}${gap.missingTables.length ? ` missing tables ${gap.missingTables.join(', ')}` : ''}${gap.missingColumns.map(m => ` ${m.table} is missing ${m.columns.join(', ')}`).join(';')}`);
    }
  } catch (error) {
    console.error('[SCHEMA] Check failed:', (error as Error).message);
  }
}

// ---------- ports ----------
function tcpCheck(hostPort: string): Promise<{ ok: boolean; ms: number; note: string | null }> {
  const [host, portText] = hostPort.split(':');
  const port = Number(portText);
  const started = Date.now();
  return new Promise(resolve => {
    if (!host || !Number.isInteger(port)) return resolve({ ok: false, ms: 0, note: `not a host:port (${hostPort})` });
    const socket = net.connect({ host, port });
    const done = (ok: boolean, note: string | null) => { socket.destroy(); resolve({ ok, ms: Date.now() - started, note }); };
    socket.setTimeout(5000);
    socket.once('connect', () => done(true, null));
    socket.once('timeout', () => done(false, 'no answer within 5 seconds'));
    socket.once('error', error => done(false, (error as NodeJS.ErrnoException).code === 'ENOTFOUND' ? `the name ${host} is not known on the Docker network` : String(error.message).slice(0, 160)));
  });
}
const hostPort = (url: string, fallbackPort: number) => { try { const u = new URL(url); return `${u.hostname}:${u.port || fallbackPort}`; } catch { return url; } };
const pantryHost = () => hostPort(process.env.UMINION_PANTRY_INTERNAL || 'http://pantry-api:4000', 4000);
const wordpressHost = () => hostPort(process.env.UMINION_WP_INTERNAL || 'http://wordpress', 80);
const mysqlHost = () => process.env.UMINION_MYSQL_INTERNAL || 'uminionmysql:3306';

type PortRow = { service: string; listens: string; published: string; reach: string; change: string; check?: string };
/** Every port the site uses. "check" = the name of the live check below (if uhub-api can test it from inside Docker). */
export function portsList(): PortRow[] {
  const preview = isPreview();
  return [
    { service: 'nginx (the VPS itself, not Docker)', listens: '80 (http) + 443 (https)', published: preview ? '— (the preview has no nginx)' : 'public: www.uminion.com',
      reach: 'everyone', change: '/etc/nginx/sites-available/uminion on the VPS (README 14–15)', check: preview ? undefined : 'Public website' },
    { service: 'WordPress + Apache (container wordpress)', listens: '80 inside the container', published: preview ? '127.0.0.1:4002 (this PC only)' : '4002 on the VPS (nginx sends visitors here; Quest 36: also reachable by IP)',
      reach: preview ? 'this PC' : 'nginx (and anyone who knows the VPS address + 4002, Quest 36)', change: preview ? 'docker-compose.preview.yml → wordpress → ports' : 'docker-compose.yml → wordpress → ports', check: 'Port: WordPress' },
    { service: 'uhub-api (this server)', listens: `${process.env.PORT || 4001} inside the container`, published: 'not published (Docker network only)',
      reach: 'Apache (/api, /socket.io, /data)', change: 'PORT in docker-compose.yml → uhub-api, and apache-uhub-proxy.conf', check: 'uhub-api (this server)' },
    { service: 'pantry-api', listens: `${pantryHost().split(':')[1]} inside the container`, published: 'not published (Docker network only)',
      reach: 'Apache (/pantry-api) and uhub-api', change: 'PORT in docker-compose.yml → pantry-api, and apache-pantry-proxy.conf', check: 'Port: pantry-api' },
    { service: preview ? 'MariaDB (container preview-db)' : 'MySQL (container_uminionmysql, its own stack)', listens: `${mysqlHost().split(':')[1]} (${mysqlHost()})`, published: preview ? 'not published' : 'see Salem\'s notes (README 15, shared MySQL)',
      reach: 'WordPress (uminiondb) and other apps on the Docker network', change: preview ? 'docker-compose.preview.yml → preview-db' : 'the uminionmysql stack on the VPS (not in this repo); WordPress reads WORDPRESS_DB_HOST', check: 'Port: MySQL' },
    ...(preview ? [] : [
      { service: 'phpMyAdmin (uminionmysql-phpmyadmin-1)', listens: 'its own stack', published: 'see Salem\'s notes (README 15)', reach: 'admin only', change: 'the uminionmysql stack on the VPS' },
      { service: 'sqlite-web: pantry database', listens: '8080 inside', published: '127.0.0.1:8091 (VPS only; use an SSH tunnel)', reach: 'the VPS itself', change: 'docker-compose.yml → sqlite-web → ports' },
      { service: 'sqlite-web: uHub database.sqlite', listens: '8080 inside', published: '127.0.0.1:8092 (VPS only; use an SSH tunnel)', reach: 'the VPS itself', change: 'docker-compose.yml → uhub-sqlite-web → ports' },
      { service: 'sqlite-web: memebox.sqlite', listens: '8080 inside', published: '127.0.0.1:8093 (VPS only; use an SSH tunnel)', reach: 'the VPS itself', change: 'docker-compose.yml → memebox-sqlite-web → ports' },
    ]),
  ];
}

// ---------- the checks (added to the 5-minute site checks in monitor.ts) ----------
type Check = { target: string; url: string; ok: boolean; status: number | null; ms: number; note: string | null };
export async function healthChecks(): Promise<Check[]> {
  const results: Check[] = [];
  // Each uHub SQLite file opens and answers.
  for (const file of Object.keys(EXPECTED_SCHEMA)) {
    const started = Date.now();
    let conn: Database.Database | null = null;
    try {
      conn = new Database(path.join(dataDir, file), { readonly: true, fileMustExist: true });
      conn.prepare('SELECT 1').get();
      results.push({ target: `Database: ${file}`, url: `uhub-api ${path.join(dataDir, file)}`, ok: true, status: null, ms: Date.now() - started, note: null });
    } catch (error) {
      results.push({ target: `Database: ${file}`, url: `uhub-api ${path.join(dataDir, file)}`, ok: false, status: null, ms: Date.now() - started, note: String((error as Error).message || error).slice(0, 160) });
    } finally { conn?.close(); }
  }
  // Tables + columns the code uses.
  const schema = schemaReport();
  results.push({ target: 'Database tables + columns', url: 'server/schema-expected.ts vs the database files', ok: schema.ok, status: null, ms: 0,
    note: schema.ok ? null : schema.gaps.map(g => `${g.file}: ${g.error || [...g.missingTables.map(t => `table ${t}`), ...g.missingColumns.map(m => `${m.table}.${m.columns.join('/')}`)].join(', ')}`).join(' | ').slice(0, 300) });
  // Ports.
  const ports: [string, string][] = [['Port: WordPress', wordpressHost()], ['Port: pantry-api', pantryHost()], ['Port: MySQL', mysqlHost()]];
  for (const [target, where] of ports) {
    const r = await tcpCheck(where);
    results.push({ target, url: where, ok: r.ok, status: null, ms: r.ms, note: r.note });
  }
  // The pantry database answers (pantry-api asks it). The containers are read fresh with every check (this is their 5-minute reading).
  await sampleContainers().catch(() => undefined);
  const pantry = containerReadings().find(c => c.name === 'pantry-api');
  if (pantry?.database) results.push({ target: 'Database: pantry (database.sqlite in pantry-api)', url: `${pantryHost()} /api/internal/container`, ok: !!pantry.database.ok, status: null, ms: pantry.database.ms ?? 0, note: pantry.database.ok ? null : pantry.database.error || 'not answering' });
  return results;
}

// ---------- the page ----------
function latestChecks() {
  // The newest result of every check, from the 5-minute check log (monitor.ts writes it).
  try {
    return logsDb.prepare(`SELECT p.target, p.ok, p.status, p.ms, p.note, p.ts FROM probes p
      JOIN (SELECT target, MAX(ts) AS ts FROM probes GROUP BY target) last ON last.target = p.target AND last.ts = p.ts`).all() as any[];
  } catch { return []; }
}
/** Percent of checks that passed over the last N days (from the daily totals, kept 400 days; raw check rows only last 7). */
function uptimeOf(target: string, days: number) {
  try {
    const since = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
    const sum = (metric: string) => (logsDb.prepare('SELECT COALESCE(SUM(n), 0) AS n FROM daily WHERE metric = ? AND key = ? AND day >= ?').get(metric, target, since) as { n: number }).n;
    const all = sum('probe');
    return all ? Math.round((1 - sum('probe_fail') / all) * 1000) / 10 : null;
  } catch { return null; }
}

export function addDbHealthRoutes(router: Router, admin: RequestHandler[]) {
  router.get('/api/monitor/db-health', ...admin, (_req: Request, res: Response, next: NextFunction) => {
    try {
      const checks = latestChecks();
      const byTarget = new Map(checks.map(c => [c.target, c]));
      const withUptime = (target: string) => ({ ...(byTarget.get(target) || { target, ok: null }), uptime7: uptimeOf(target, 7), uptime30: uptimeOf(target, 30) });
      const containers = containerReadings() as any[];
      const wp = containers.find(c => c.name === 'wordpress');
      const pantry = containers.find(c => c.name === 'pantry-api');
      const sqliteFileAt = (full: string) => {
        const exists = fs.existsSync(full);
        return { exists, bytes: exists ? fs.statSync(full).size : null, walBytes: fs.existsSync(`${full}-wal`) ? fs.statSync(`${full}-wal`).size : 0 };
      };
      const sqliteFile = (file: string) => {
        const full = path.join(dataDir, file);
        const exists = fs.existsSync(full);
        return { exists, bytes: exists ? fs.statSync(full).size : null, walBytes: fs.existsSync(`${full}-wal`) ? fs.statSync(`${full}-wal`).size : 0 };
      };
      const viewer: Record<string, string> = isPreview() ? {} : { 'database.sqlite': '127.0.0.1:8092 (uhub-sqlite-web)', 'memebox.sqlite': '127.0.0.1:8093 (memebox-sqlite-web)' };
      const databases = [
        ...Object.keys(EXPECTED_SCHEMA).map(file => ({
          name: file, kind: 'SQLite (a file)', container: 'uhub-api', where: `${path.join(dataDir, file)} (volume ${isPreview() ? 'preview_uhub_data' : 'uhub_data'})`,
          port: 'none (a file, opened directly by uhub-api)', viewer: viewer[file] || null, ...sqliteFile(file), check: withUptime(`Database: ${file}`),
        })),
        // 13.059: logs.sqlite has its own volume (LOGS_DIRECTORY); logsPath says where it really is.
        { name: 'logs.sqlite', kind: 'SQLite (a file)', container: 'uhub-api', where: `${logsPath} (the logs of these pages; volume ${process.env.LOGS_DIRECTORY ? (isPreview() ? 'preview_uhub_logs' : 'uhub_logs') : (isPreview() ? 'preview_uhub_data' : 'uhub_data')})`, port: 'none', viewer: null, ...sqliteFileAt(logsPath), check: null },
        { name: 'pantry database.sqlite', kind: 'SQLite (a file)', container: 'pantry-api', where: `/app/data/database.sqlite (volume ${isPreview() ? 'preview_pantry_data' : 'pantry_data'})`,
          port: 'none (opened by pantry-api)', viewer: isPreview() ? null : '127.0.0.1:8091 (sqlite-web)', exists: pantry?.database ? true : null, bytes: pantry?.database?.bytes ?? null, walBytes: null,
          pantries: pantry?.database?.pantries ?? null, check: withUptime('Database: pantry (database.sqlite in pantry-api)') },
        { name: isPreview() ? 'MariaDB (preview WordPress)' : 'MySQL uminiondb (WordPress + WooCommerce)', kind: 'MySQL server', container: isPreview() ? 'preview-db' : 'container_uminionmysql',
          where: mysqlHost(), port: mysqlHost().split(':')[1], viewer: isPreview() ? null : 'phpMyAdmin (README 15)', exists: wp?.mysql ? true : null, bytes: wp?.mysql?.Innodb_buffer_pool_bytes_data ?? null, walBytes: null,
          mysql: wp?.mysql || null, check: withUptime('Port: MySQL') },
      ];
      res.json({
        copy: isPreview() ? 'preview' : 'production',
        schema: lastSchema || schemaReport(),
        databases,
        ports: portsList().map(p => ({ ...p, result: p.check ? withUptime(p.check) : null })),
        checkedEveryMinutes: 5,
      });
    } catch (error) { next(error); }
  });
}
