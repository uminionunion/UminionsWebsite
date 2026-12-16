// server/lag-trace.ts
//
// LOCAL PREVIEW ONLY lag tracker (Quest 39).
//
// It is switched on only when the environment variable UMINION_LAGTRACE is "1".
// Only docker-compose.preview.yml sets that, so in production every function here
// does nothing: no route is added, no timer runs and no file is written.
//
// When on, it appends one JSON object per line to LAGTRACE_FILE (default:
// <DATA_DIRECTORY>/lag-trace.jsonl). In the preview that file is bind-mounted to
// local-preview/lag-trace-logs/lag-trace.jsonl on the developer's PC, so
// `node local-preview/lag-watch.mjs` can read it live. It records:
//   - server: event-loop delay (how long Node was frozen), requests per 2 s window
//   - server: every API route slower than 200 ms
//   - server: every SQLite query slower than 20 ms (via the Kysely log hook)
//   - browser: whatever local-preview/lag-trace/lag-trace.js posts to /api/dev/lag-trace
import express from 'express';
import fs from 'fs';
import path from 'path';
import { monitorEventLoopDelay } from 'perf_hooks';
export const lagTraceEnabled = process.env.UMINION_LAGTRACE === '1';
const SLOW_ROUTE_MS = 200;
const SLOW_QUERY_MS = 20;
const TICK_MS = 2000;
const traceFile = process.env.LAGTRACE_FILE
    || path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), 'lag-trace.jsonl');
let writeChain = Promise.resolve();
let requestsThisTick = 0;
function writeLines(records) {
    if (!lagTraceEnabled || records.length === 0)
        return;
    const text = records.map((r) => JSON.stringify(r)).join('\n') + '\n';
    // Chain the writes so lines never interleave; never let a failed write crash the API.
    writeChain = writeChain
        .then(() => fs.promises.appendFile(traceFile, text))
        .catch((error) => console.error('[LAGTRACE] Could not write trace file:', error));
}
function record(type, data = {}) {
    writeLines([{ ts: new Date().toISOString(), src: 'server', type, ...data }]);
}
/** Shorten SQL to its first line and 160 characters so the log stays readable. */
function shortSql(sql) {
    const oneLine = sql.replace(/\s+/g, ' ').trim();
    return oneLine.length > 160 ? `${oneLine.slice(0, 157)}...` : oneLine;
}
/**
 * Kysely `log` option. With tracing off it returns exactly what the databases used
 * before, so production behaviour is unchanged. With tracing on it keeps the same
 * console output for the main database and also records slow queries.
 */
export function kyselyLogOption(database, previous) {
    if (!lagTraceEnabled)
        return previous;
    const logsQueries = Array.isArray(previous) && previous.includes('query');
    const logsErrors = Array.isArray(previous) && previous.includes('error');
    return (event) => {
        const ms = Math.round(event.queryDurationMillis * 10) / 10;
        if (event.level === 'query') {
            if (logsQueries) {
                console.log(`kysely:query: ${event.query.sql}`);
                console.log(`kysely:query: duration: ${ms.toFixed(1)}ms`);
            }
            if (ms >= SLOW_QUERY_MS)
                record('slow-query', { database, ms, sql: shortSql(event.query.sql) });
        }
        else {
            if (logsErrors || previous === undefined)
                console.error('kysely:error:', event.error);
            record('query-error', { database, ms, sql: shortSql(event.query.sql), error: String(event.error) });
        }
    };
}
/**
 * Adds the timing middleware, the event-loop monitor and the browser endpoint.
 * Call it right after `express()` so the timing covers every later middleware and route.
 */
export function installLagTrace(app) {
    if (!lagTraceEnabled)
        return;
    fs.mkdirSync(path.dirname(traceFile), { recursive: true });
    record('server-start', { file: traceFile, pid: process.pid });
    console.log(`[LAGTRACE] Preview lag tracking is ON. Writing to ${traceFile}`);
    // 1. Slow API routes.
    app.use((req, res, next) => {
        if (req.path.startsWith('/api/dev/lag-trace'))
            return next();
        const started = process.hrtime.bigint();
        requestsThisTick += 1;
        res.on('finish', () => {
            const ms = Number(process.hrtime.bigint() - started) / 1e6;
            if (ms >= SLOW_ROUTE_MS) {
                record('slow-route', { method: req.method, path: req.originalUrl.split('?')[0], status: res.statusCode, ms: Math.round(ms) });
            }
        });
        next();
    });
    // 2. Event-loop delay: how long the whole API was frozen and unable to answer anyone.
    const loop = monitorEventLoopDelay({ resolution: 10 });
    loop.enable();
    setInterval(() => {
        const max = Math.round(loop.max / 1e6);
        const p99 = Math.round(loop.percentile(99) / 1e6);
        const mean = Math.round(loop.mean / 1e6);
        const heapMB = Math.round(process.memoryUsage().heapUsed / 1048576);
        record('server-tick', { loopMaxMs: max, loopP99Ms: p99, loopMeanMs: mean, requests: requestsThisTick, heapMB });
        requestsThisTick = 0;
        loop.reset();
    }, TICK_MS).unref();
    // 3. Browser reports. Same-origin only (the preview page itself posts here).
    app.get('/api/dev/lag-trace/status', (_req, res) => {
        res.json({ enabled: true, file: traceFile });
    });
    app.post('/api/dev/lag-trace', express.json({ limit: '2mb' }), (req, res) => {
        const body = req.body && typeof req.body === 'object' ? req.body : {};
        const events = Array.isArray(body.events) ? body.events.slice(0, 2000) : [];
        const meta = {
            tab: typeof body.tab === 'string' ? body.tab.slice(0, 40) : undefined,
            load: Number.isFinite(body.load) ? body.load : undefined,
        };
        const ts = new Date().toISOString();
        writeLines(events
            .filter((event) => event && typeof event === 'object')
            .map((event) => ({ ts, src: 'browser', ...meta, ...event })));
        res.status(204).end();
    });
}
//# sourceMappingURL=lag-trace.js.map