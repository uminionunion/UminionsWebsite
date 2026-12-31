import { Router } from 'express';
import { AsyncLocalStorage } from 'async_hooks';
import { monitorEventLoopDelay } from 'perf_hooks';
import Database from 'better-sqlite3';
import fs from 'fs';
import os from 'os';
import path from 'path';
import tls from 'tls';
import { authenticate } from './auth-middleware.js';
import { adminPowers, canViewTraffic } from './admin-roles.js'; // 22.034 (~~isTopAdmin~~); 22.036 adminPowers
import { clientAddress } from './client-address.js';
import { cleanupLogs, dayOf, ERROR_KEEP_DAYS, flushLogs, level, logError, logEvent, logProbe, logRequest, logsDb, logsPath, RAW_KEEP_DAYS, recentQueries, SLOW_QUERY_MS, startLogWriter, stat, } from './monitor-db.js';
import { addDbHealthRoutes, checkSchemaOnStart, healthChecks } from './db-health.js';
import { addMemeBoxStatsRoutes, noteMemeBoxEvent } from './memebox-stats.js';
import { addUmiMatchStatsRoutes } from './umimatch-stats.js';
import { addUnionRadioStatsRoutes } from './unionradio-stats.js';
import { addSalesStatsRoutes } from './store/sales-stats.js'; // 21.028
import { addMillionPixelStatsRoutes, noteMillionPixelClick } from './million-pixel-stats.js'; // 22.038
import { addGardenBuxStatsRoutes, noteGardenBuxClick } from './gardenbux-stats.js'; // 22.041 (Salem): Traffic page 21 TheGardenBux
import { addWaterfallStatsRoutes, noteWaterfallClick } from './waterfall-stats.js'; // README-UnionWaterfall11.md (V5.01.01): Traffic page 22 UnionWaterfall#11
import { addChatStatsRoutes } from './chat-stats.js'; // 22.083: Traffic page 23 Chat (counts only)
import { addErrorTraceRoutes, newRequestId, recordTrace, startTraceCleanup } from './error-trace.js'; // 21.031
import { addExtraRoutes, backupsInfo, containerReadings, noteAnswerForAlerts, noteAuthAnswer, noteCheckResult, noteMemberRequest, openAlertCount, runAlertRules, sampleContainers } from './monitor-extras.js';
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const dataDir = process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data');
const requestStore = new AsyncLocalStorage();
let inFlight = 0;
const minuteCounts = new Map(); // last 60 minutes, for Connections
let totalRequests = 0; // since start, for the capacity guess (CPU per request)
const format = (value) => {
    if (value instanceof Error)
        return value.stack || `${value.name}: ${value.message}`;
    if (typeof value === 'string')
        return value;
    try {
        return JSON.stringify(value)?.slice(0, 2000) ?? String(value);
    }
    catch {
        return String(value);
    }
};
let consoleWatched = false;
function watchConsoleErrors() {
    if (consoleWatched)
        return;
    consoleWatched = true;
    const original = console.error.bind(console);
    console.error = (...args) => {
        original(...args);
        try {
            const text = args.map(format).join(' ');
            const store = requestStore.getStore();
            if (store) {
                if (store.errors.length < 5)
                    store.errors.push(text.slice(0, 4000));
                if (!store.thrown)
                    store.thrown = args.find(a => a instanceof Error); // 21.031: its stack says where
            }
            else {
                logError({ source: 'server', route: null, status: null, message: text.split('\n')[0], detail: text });
                recordTrace({ source: 'server', error: args.find(a => a instanceof Error), text }); // 21.031
            }
        }
        catch { /* logging must never throw */ }
    };
    // Crashes are written before Node stops (this listener does not change what Node does).
    process.on('uncaughtExceptionMonitor', (error, origin) => {
        try {
            logError({ source: 'crash', route: null, status: null, message: `${origin}: ${error?.message || String(error)}`, detail: format(error) });
            recordTrace({ source: 'crash', error, text: `${origin}: ${error?.message || String(error)}` }); // 21.031
            flushLogs();
        }
        catch { /* stopping anyway */ }
    });
}
/** Turns a real path into its pattern, so /api/umimatch/messages/57 and /…/58 count as one endpoint. */
export function routePattern(req) {
    const routePath = req.route?.path;
    if (typeof routePath === 'string')
        return `${req.baseUrl || ''}${routePath}` || '/';
    const p = req.path || '/';
    for (const prefix of ['/api/uploads/', '/data/', '/assets/', '/chunks/', '/includesUserPictures/'])
        if (p.startsWith(prefix))
            return `${prefix}*`;
    if (!p.startsWith('/api/'))
        return /\.[a-z0-9]{1,5}$/i.test(p) ? '(static file)' : '(page)';
    return p.split('/').slice(0, 7).map(part => (/^\d+$/.test(part) ? ':n' : part.length > 24 || /^[0-9a-f-]{16,}$/i.test(part) ? ':x' : part)).join('/');
}
export function installMonitor(app) {
    watchConsoleErrors();
    startLogWriter();
    startTraceCleanup(); // 21.031
    app.use((req, res, next) => {
        const started = process.hrtime.bigint();
        const store = { errors: [], id: newRequestId() };
        res.setHeader('X-Request-Id', store.id); // 21.031: matches a member's error to its trace
        inFlight += 1;
        let done = false;
        const json = res.json.bind(res);
        res.json = (body) => {
            if (res.statusCode >= 500 && body && typeof body === 'object')
                store.body = String(body.error || body.message || '').slice(0, 300);
            return json(body);
        };
        const finish = () => {
            if (done)
                return;
            done = true;
            inFlight -= 1;
            try {
                const ms = Number(process.hrtime.bigint() - started) / 1e6;
                const route = routePattern(req);
                const status = res.statusCode;
                const now = Date.now();
                const who = req.user ? 'member' : req.cookies?.token ? 'member' : 'guest';
                totalRequests += 1;
                // 13.056 (Salem F): the tiny repeating notes ("I'm here" every 30 s per tab, browser health every 60 s) are only counted in the
                // daily/monthly totals below, never written as one raw row each (they were most of the 7-day request log).
                // ~~logRequest(...) for every request~~ (out of date)
                if (!QUIET_ROUTES.has(route))
                    logRequest([now, req.method, route, status, Math.round(ms * 10) / 10, who]);
                stat('req', `${req.method} ${route}`, ms);
                stat('req_all', 'all', ms);
                stat('req_class', `${Math.floor(status / 100)}xx`);
                stat('req_area', areaOf(route), ms);
                noteAuthAnswer(req.method, route, status); // 13.045: log-ins / sign-ups per day
                noteAnswerForAlerts(req.method, route, status); // 22.014 (Quest 75): failed log-ins + 5xx per hour
                noteMemberRequest(req.cookies?.token); // 13.045: active members, came back, back after 1/7/30 days
                const minute = Math.floor(now / 60000);
                const bucket = minuteCounts.get(minute) || { requests: 0, errors: 0 };
                bucket.requests += 1;
                if (status >= 500)
                    bucket.errors += 1;
                minuteCounts.set(minute, bucket);
                for (const key of minuteCounts.keys())
                    if (key < minute - 60)
                        minuteCounts.delete(key);
                if (status >= 500) {
                    const first = store.errors[0]?.split('\n')[0];
                    logError({ source: 'api', route: `${req.method} ${route}`, status, message: first || store.body || `Answered ${status}`, detail: store.errors.join('\n---\n') || null });
                }
                else if (store.errors.length) {
                    logError({ source: 'server', route: `${req.method} ${route}`, status, message: store.errors[0].split('\n')[0], detail: store.errors.join('\n---\n') });
                }
                // 21.031: the same error, with where in the code, the request id, who, and the cleaned stack (Traffic → Error traces)
                if (status >= 500 || store.errors.length) {
                    recordTrace({ source: status >= 500 ? 'api' : 'server', error: store.thrown, text: store.errors.join('\n---\n') || store.body || null,
                        req, route: `${req.method} ${route}`, status, ms, requestId: store.id, area: areaOf(route) });
                }
            }
            catch { /* never break a request because of logging */ }
        };
        res.on('finish', finish);
        res.on('close', finish);
        requestStore.run(store, next);
    });
}
/** Express error handler (registered last): keeps the error's text for the log, then lets Express answer as before. */
export function monitorErrorHandler(error, _req, _res, next) {
    const store = requestStore.getStore();
    if (store && store.errors.length < 5)
        store.errors.push(format(error));
    if (store && error instanceof Error)
        store.thrown = error; // 21.031: the thrown error's stack is the best "where"
    next(error);
}
const AREAS = [
    [/^\/api\/umimatch/, 'UmiMatch'], [/^\/api\/(memes|meme)/, 'MemeBox'], [/^\/api\/(social-posts|feed)/, 'World Feed + feeds'],
    [/^\/api\/friends/, 'Friends + DMs'], [/^\/api\/products/, 'Stores'], [/^\/api\/(broadcasts|episodes)/, 'Broadcasts'],
    [/^\/api\/auth/, 'Log in + accounts'], [/^\/api\/chat/, 'Chat rooms'], [/^\/api\/(million-pixel|pixels)/, 'Million-Pixel'],
    [/^\/api\/monitor/, 'Site health'], [/^\/api\/(uploads|user-photos|picture)/, 'Pictures'], [/^\/data\//, 'Pictures'],
];
export const areaOf = (route) => AREAS.find(([pattern]) => pattern.test(route))?.[1] || (route.startsWith('/api/') ? 'Other API' : 'Files + pages');
// ---------- server samples (every minute) ----------
const loopDelay = monitorEventLoopDelay({ resolution: 20 });
loopDelay.enable();
let lastCpu = process.cpuUsage();
let lastCpuAt = Date.now();
let lastCgroupCpu = null;
let ioRef = null;
const QUIET_ROUTES = new Set(['/api/unionradio/presence', '/api/monitor/beacon', '/api/umimail/unread', '/api/features-open', '/api/waterfall/seen']); // 22.042: + the palm tree / bee open check (every 2 min) // 13.058: + umiMail's unread check // 13.056: totals only, no raw rows
let presence = () => ({});
let uploadsBytes = null;
let uploadsCountedAt = null;
// 22.056 (Salem): "Make sure the traffic logs also shares with me how much database room there still is." Each uploads folder's size,
// counted with the total every 6 hours (never on a page load: a big folder takes a while to walk).
let uploadFolders = [];
const startedAt = Date.now();
const readNumber = (file) => {
    try {
        const text = fs.readFileSync(file, 'utf8').trim();
        return text === 'max' ? null : Number(text.split(/\s+/)[0]);
    }
    catch {
        return null;
    }
};
function containerLimits() {
    const memoryLimit = readNumber('/sys/fs/cgroup/memory.max') ?? readNumber('/sys/fs/cgroup/memory/memory.limit_in_bytes');
    const memoryUsed = readNumber('/sys/fs/cgroup/memory.current') ?? readNumber('/sys/fs/cgroup/memory/memory.usage_in_bytes');
    let cpuLimit = null;
    try {
        const [quota, period] = fs.readFileSync('/sys/fs/cgroup/cpu.max', 'utf8').trim().split(/\s+/);
        if (quota !== 'max')
            cpuLimit = Number(quota) / Number(period);
    }
    catch { /* no limit or not Linux */ }
    let cpuUsec = null;
    try {
        cpuUsec = Number(/usage_usec\s+(\d+)/.exec(fs.readFileSync('/sys/fs/cgroup/cpu.stat', 'utf8'))?.[1]);
    }
    catch { /* not cgroup v2 */ }
    return {
        // Huge numbers mean "no limit set" (the container may use the whole VPS).
        memoryLimit: memoryLimit && memoryLimit < os.totalmem() * 4 ? memoryLimit : null,
        memoryUsed, cpuLimit, cpuUsec: Number.isFinite(cpuUsec) ? cpuUsec : null,
    };
}
function disk() {
    try {
        const s = fs.statfsSync(dataDir);
        return { total: s.blocks * s.bsize, free: s.bavail * s.bsize };
    }
    catch {
        return null;
    }
}
function sample() {
    const now = Date.now();
    const cpu = process.cpuUsage();
    const wallMs = Math.max(1, now - lastCpuAt);
    const processCpu = ((cpu.user - lastCpu.user) + (cpu.system - lastCpu.system)) / 1000 / wallMs * 100; // % of ONE core
    lastCpu = cpu;
    lastCpuAt = now;
    const limits = containerLimits();
    let containerCpu = null;
    if (limits.cpuUsec !== null) {
        if (lastCgroupCpu)
            containerCpu = (limits.cpuUsec - lastCgroupCpu.usec) / 1000 / Math.max(1, now - lastCgroupCpu.at) * 100;
        lastCgroupCpu = { usec: limits.cpuUsec, at: now };
    }
    const memory = process.memoryUsage();
    const d = disk();
    const sockets = ioRef?.engine?.clientsCount ?? 0;
    const data = {
        cores: os.cpus().length, load1: os.loadavg()[0], load5: os.loadavg()[1], load15: os.loadavg()[2],
        processCpu: Math.round(processCpu * 10) / 10, containerCpu: containerCpu === null ? null : Math.round(containerCpu * 10) / 10,
        vpsMemTotal: os.totalmem(), vpsMemFree: os.freemem(),
        rss: memory.rss, heapUsed: memory.heapUsed, heapTotal: memory.heapTotal,
        containerMemUsed: limits.memoryUsed, containerMemLimit: limits.memoryLimit, cpuLimit: limits.cpuLimit,
        loopP50: Math.round(loopDelay.percentile(50) / 1e5) / 10, loopP99: Math.round(loopDelay.percentile(99) / 1e5) / 10, loopMax: Math.round(loopDelay.max / 1e5) / 10,
        diskTotal: d?.total ?? null, diskFree: d?.free ?? null, sockets, inFlight, totalRequests, cpuSecondsTotal: (cpu.user + cpu.system) / 1e6,
    };
    loopDelay.reset();
    try {
        logsDb.prepare('INSERT OR REPLACE INTO samples (ts, data) VALUES (?, ?)').run(now, JSON.stringify(data));
    }
    catch { /* next minute */ }
    level('cpu', 'uhub-api', data.processCpu);
    level('load', 'vps', data.load1);
    level('memory', 'uhub-api rss', data.rss);
    level('memory', 'vps used', data.vpsMemTotal - data.vpsMemFree);
    level('loop', 'p99 ms', data.loopP99);
    level('sockets', 'connected', sockets);
    if (d)
        level('disk', 'used', d.total - d.free);
    return data;
}
// ---------- sizes (hourly) ----------
export function databaseFiles() {
    try {
        return fs.readdirSync(dataDir).filter(name => /\.sqlite$/.test(name)).map(name => {
            const file = path.join(dataDir, name);
            const wal = `${file}-wal`;
            return { name, bytes: fs.statSync(file).size, walBytes: fs.existsSync(wal) ? fs.statSync(wal).size : 0 };
        });
    }
    catch {
        return [];
    }
}
async function folderBytes(folder, cap = 400000) {
    let bytes = 0;
    let files = 0;
    const walk = async (dir) => {
        let entries;
        try {
            entries = await fs.promises.readdir(dir, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const entry of entries) {
            if (files >= cap)
                return;
            const full = path.join(dir, entry.name);
            if (entry.isDirectory())
                await walk(full);
            else if (entry.isFile()) {
                files += 1;
                try {
                    bytes += (await fs.promises.stat(full)).size;
                }
                catch { /* gone */ }
            }
        }
    };
    await walk(folder);
    return { bytes, files };
}
async function measureSizes() {
    for (const f of databaseFiles())
        level('db_size', f.name, f.bytes + f.walBytes);
    if (!uploadsCountedAt || Date.now() - uploadsCountedAt > 6 * HOUR) {
        uploadsCountedAt = Date.now();
        const counted = await folderBytes(path.join(dataDir, 'uploads'));
        uploadsBytes = counted.bytes;
        level('disk', 'uploads', counted.bytes);
        // 22.056: the same walk per top-level folder (memes, gardenbux, uniontv, …) for the "Room left" card.
        try {
            const folders = [];
            for (const entry of await fs.promises.readdir(path.join(dataDir, 'uploads'), { withFileTypes: true })) {
                if (!entry.isDirectory())
                    continue;
                folders.push({ name: entry.name, ...(await folderBytes(path.join(dataDir, 'uploads', entry.name))) });
            }
            uploadFolders = folders.sort((a, b) => b.bytes - a.bytes);
        }
        catch { /* no uploads folder yet */ }
    }
}
const wpInternal = () => (process.env.UMINION_WP_INTERNAL || 'http://wordpress').replace(/\/$/, '');
const publicSite = () => {
    const value = process.env.UMINION_PUBLIC_SITE_URL ?? 'https://www.uminion.com/';
    return value === 'off' ? null : value;
};
function probeTargets() {
    const targets = [
        { target: 'WordPress (inside the server)', url: `${wpInternal()}/`, okIf: s => s > 0 && s < 500 },
        { target: 'WordPress REST API', url: `${wpInternal()}/?rest_route=/`, okIf: s => s === 200 },
        { target: 'Pantry API', url: `${(process.env.UMINION_PANTRY_INTERNAL || 'http://pantry-api:4000').replace(/\/$/, '')}/api/pantries/1`, okIf: s => s > 0 && s < 500 },
        { target: 'uhub-api (this server)', url: `http://127.0.0.1:${process.env.PORT || 4001}/api/chat/rooms-with-messages`, okIf: s => s === 200 },
    ];
    const site = publicSite();
    if (site)
        targets.push({ target: 'Public website', url: site, okIf: s => s > 0 && s < 400 });
    return targets;
}
async function probeOne(t) {
    const started = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
        // A robot name, so WordPress's page-hit counter skips these checks.
        const response = await fetch(t.url, { redirect: 'manual', signal: controller.signal, headers: { 'User-Agent': 'UminionHealthCheck/1.0 (monitor bot)' } });
        await response.arrayBuffer().catch(() => null);
        return { target: t.target, url: t.url, ok: t.okIf(response.status), status: response.status, ms: Date.now() - started, note: null };
    }
    catch (error) {
        return { target: t.target, url: t.url, ok: false, status: null, ms: Date.now() - started, note: controller.signal.aborted ? 'No answer within 8 seconds' : String(error?.cause ?? error).slice(0, 200) };
    }
    finally {
        clearTimeout(timer);
    }
}
function certificateDays(url) {
    let host;
    try {
        const u = new URL(url);
        if (u.protocol !== 'https:')
            return Promise.resolve(null);
        host = u.hostname;
    }
    catch {
        return Promise.resolve(null);
    }
    const started = Date.now();
    return new Promise(resolve => {
        const socket = tls.connect({ host, port: 443, servername: host, timeout: 8000 }, () => {
            const cert = socket.getPeerCertificate();
            socket.end();
            const days = cert?.valid_to ? Math.floor((new Date(cert.valid_to).getTime() - Date.now()) / DAY) : null;
            resolve({ target: 'SSL certificate', url: `https://${host}`, ok: days !== null && days > 14, status: days, ms: Date.now() - started, note: days === null ? 'No certificate date' : `${days} days left` });
        });
        socket.on('error', error => resolve({ target: 'SSL certificate', url: `https://${host}`, ok: false, status: null, ms: Date.now() - started, note: String(error.message).slice(0, 200) }));
        socket.on('timeout', () => { socket.destroy(); resolve({ target: 'SSL certificate', url: `https://${host}`, ok: false, status: null, ms: Date.now() - started, note: 'No answer within 8 seconds' }); });
    });
}
export async function runProbes() {
    const results = await Promise.all(probeTargets().map(probeOne));
    // 13.046: every database answers, the tables + columns the code uses exist, and the WordPress / pantry-api / MySQL ports take connections.
    results.push(...await healthChecks().catch(error => [{ target: 'Database + port checks', url: 'db-health.ts', ok: false, status: null, ms: 0, note: String(error.message || error).slice(0, 200) }]));
    const site = publicSite();
    const cert = site ? await certificateDays(site) : null;
    if (cert)
        results.push(cert);
    for (const r of results) {
        logProbe([Date.now(), r.target, r.ok ? 1 : 0, r.status, r.ms, r.note]);
        stat('probe', r.target, r.ms);
        noteCheckResult(r.target, r.ok, r.note, r.status); // 13.045: alert after two failures in a row
        if (!r.ok) {
            stat('probe_fail', r.target);
            logError({ source: 'check', route: r.target, status: r.status, message: `${r.target} failed: ${r.note || `answered ${r.status}`}`, detail: r.url });
        }
    }
    await runAlertRules().catch(error => process.stderr.write(`[MONITOR] Alert rules failed: ${String(error)}\n`)); // 22.014 (Quest 75)
    return results;
}
export function startMonitor(io, chatPresence) {
    ioRef = io;
    presence = chatPresence;
    setInterval(() => { try {
        sample();
    }
    catch (e) {
        process.stderr.write(`[MONITOR] Sample failed: ${String(e)}\n`);
    } }, 60000).unref();
    setTimeout(() => { void runProbes().catch(() => null); }, 30000).unref();
    checkSchemaOnStart(); // 13.046: a missing table or column is printed in the server log right away
    setInterval(() => { void runProbes().catch(() => null); }, 5 * 60000).unref();
    // 13.045: the other containers' memory/CPU (Pantry API, WordPress + MySQL), every 5 minutes.
    setTimeout(() => { void sampleContainers().catch(() => null); }, 20000).unref();
    // ~~setInterval(sampleContainers, 5 min)~~ (13.046: the 5-minute checks read the containers now, db-health.ts)
    setTimeout(() => { void measureSizes().catch(() => null); }, Number(process.env.UMINION_SIZES_FIRST_MS) || 45000).unref(); // 22.056: tests count sooner
    setInterval(() => { void measureSizes().catch(() => null); }, HOUR).unref();
}
// ---------- browser beacon (anonymous) ----------
const onlineSessions = new Map();
const sessionsToday = { day: '', seen: new Set() };
const clickKeysToday = { day: '', seen: new Set() };
const beaconHits = new Map();
const KINDS = new Set(['click', 'view', 'vital', 'error', 'funnel', 'memebox', 'memeview', 'pixel', 'garden', 'waterfall']); // README-UnionWaterfall11.md: + UnionWaterfall#11 buttons; // 22.041: + TheGardenBux buttons; // 13.046: + MemeBox buttons and views; 22.038: + Million-Pixel buttons
// 13.045: funnel steps the page may report (once per visit per day).
const FUNNEL_STEPS = new Set(['opened uHub']);
const funnelToday = { day: '', seen: new Set() };
const DEVICES = new Set(['phone', 'tablet', 'desktop']);
const short = (value, max) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, max) : '');
const router = Router();
router.post('/api/monitor/beacon', (req, res) => {
    try {
        const ip = clientAddress(req) || 'unknown';
        const minute = Math.floor(Date.now() / 60000);
        const hit = beaconHits.get(ip);
        if (hit && hit.minute === minute && hit.n >= 30)
            return res.status(429).end();
        beaconHits.set(ip, { minute, n: hit && hit.minute === minute ? hit.n + 1 : 1 });
        if (beaconHits.size > 10000)
            beaconHits.clear();
        let body = req.body;
        if (typeof body === 'string') {
            try {
                body = JSON.parse(body);
            }
            catch {
                body = null;
            }
        }
        const session = /^[a-z0-9]{8,24}$/.test(String(body?.s)) ? String(body.s) : null;
        const device = DEVICES.has(body?.d) ? body.d : 'desktop';
        const events = Array.isArray(body?.ev) ? body.ev.slice(0, 100) : []; // 13.046: was 60 (MemeBox views share the batch)
        const now = Date.now();
        const today = dayOf(now);
        if (session) {
            onlineSessions.set(session, { at: now, device });
            if (sessionsToday.day !== today) {
                sessionsToday.day = today;
                sessionsToday.seen.clear();
            }
            if (!sessionsToday.seen.has(session)) {
                sessionsToday.seen.add(session);
                stat('sessions', device);
            }
            if (onlineSessions.size > 20000)
                for (const [id, s] of onlineSessions)
                    if (now - s.at > 10 * 60000)
                        onlineSessions.delete(id);
        }
        if (clickKeysToday.day !== today) {
            clickKeysToday.day = today;
            clickKeysToday.seen.clear();
        }
        for (const e of events) {
            if (!e || !KINDS.has(e.k))
                continue;
            const kind = e.k;
            const area = short(e.a, kind === 'error' ? 1500 : 80) || null;
            const ms = Number.isFinite(Number(e.ms)) ? Math.max(0, Math.min(Number(e.ms), 6 * HOUR)) : null;
            if (kind === 'error') {
                const message = short(e.n, 300) || 'Browser error';
                logError({ source: 'browser', route: short(e.p, 120) || null, status: null, message, detail: area });
                recordTrace({ source: 'browser', text: message, stack: area ? `${message}\n${area}` : null, req, anonymous: true,
                    route: short(e.p, 120) || null, area: 'uHub page' }); // 21.031
                continue;
            }
            if (kind === 'memebox' || kind === 'memeview') {
                noteMemeBoxEvent(kind, e.n, session);
                continue;
            } // 13.046: memebox-stats.ts
            if (kind === 'pixel') {
                noteMillionPixelClick(e.n);
                continue;
            } // 22.038: million-pixel-stats.ts
            if (kind === 'garden') {
                noteGardenBuxClick(e.n);
                continue;
            } // 22.041: gardenbux-stats.ts
            if (kind === 'waterfall') {
                noteWaterfallClick(e.n);
                continue;
            } // README-UnionWaterfall11.md: waterfall-stats.ts
            if (kind === 'funnel') {
                const step = short(e.n, 40);
                if (!FUNNEL_STEPS.has(step) || !session)
                    continue;
                if (funnelToday.day !== today) {
                    funnelToday.day = today;
                    funnelToday.seen.clear();
                }
                const once = `${session}|${step}`;
                if (!funnelToday.seen.has(once) && funnelToday.seen.size < 100000) {
                    funnelToday.seen.add(once);
                    stat('funnel', step);
                }
                continue;
            }
            let name = short(e.n, 80) || '(no name)';
            if (kind === 'click') {
                if (!clickKeysToday.seen.has(name) && clickKeysToday.seen.size >= 3000)
                    name = '(other buttons)';
                clickKeysToday.seen.add(name);
                stat('click', name);
                if (area)
                    stat('click_area', area);
            }
            else if (kind === 'view' && ms !== null)
                stat('view_ms', name, ms);
            else if (kind === 'vital' && ms !== null)
                stat('vital', name, ms);
            logEvent([now, kind, name, area, ms, session, device]);
        }
        res.status(204).end();
    }
    catch {
        res.status(204).end();
    }
});
// ---------- admin pages ----------
// 22.034 (Salem C): top admins AND limited Traffic viewers (users.is_traffic_viewer, admin-roles.ts). Pages 17–19 keep their own
// user-id-1 check (store/sales-stats.ts, error-trace.ts). ~~top admins only~~ (out of date, 22.034)
export const TRAFFIC_WATCH_ONLY_TEXT = 'You can watch Traffic, but only the top admins can press this.';
const RADIO_DELETE_PATH = '/api/monitor/unionradio/episodes/';
async function topAdminOnly(req, res, next) {
    try {
        if (!(await canViewTraffic(req.user?.userId)))
            return res.status(403).json({ error: 'Only the admins with the Traffic button can see site health.' });
        // 22.036 (Salem, answer 3): a limited Traffic viewer (uA) only WATCHES. Every button that changes or runs something here
        // (Clean up now, Check health, Check now, mark an error seen, mark a backup) is the top admins' only. The one exception is
        // UnionRadio's delete-by-ID, which unionradio-stats.ts checks itself (radio moderators, logged in RadioModerationLog).
        if (!['GET', 'HEAD'].includes(req.method) && !req.path.startsWith(RADIO_DELETE_PATH) && !(await adminPowers(req.user?.userId)).topAdmin) {
            return res.status(403).json({ error: TRAFFIC_WATCH_ONLY_TEXT });
        }
        res.setHeader('Cache-Control', 'no-store, private');
        next();
    }
    catch (error) {
        next(error);
    }
}
const admin = [authenticate, topAdminOnly];
/** 22.056: how fast the databases + uploads grow (last 30 days) and how many days the free disk lasts at that speed. */
function diskGrowth() {
    const sizeRows = logsDb.prepare("SELECT day, SUM(max) AS bytes FROM daily WHERE metric = 'db_size' AND day >= ? GROUP BY day ORDER BY day").all(dayOf(Date.now() - 30 * DAY));
    const uploadRows = logsDb.prepare("SELECT day, max FROM daily WHERE metric = 'disk' AND key = 'uploads' AND day >= ? ORDER BY day").all(dayOf(Date.now() - 30 * DAY));
    const growth = (list, field) => (list.length >= 2 ? (list[list.length - 1][field] - list[0][field]) / Math.max(1, list.length - 1) : null);
    const growthPerDay = (growth(sizeRows, 'bytes') ?? 0) + (growth(uploadRows, 'max') ?? 0);
    const d = disk();
    const daysOfDisk = d && growthPerDay > 0 ? Math.floor(d.free / growthPerDay) : null;
    return { growthPerDay, daysOfDisk, disk: d };
}
/** 22.056 (Salem): the "Room left" card is user id 1's only (other Traffic viewers, like uA, don't see it). */
async function userOneOnly(req, res, next) {
    try {
        if (!(await adminPowers(req.user?.userId)).userOne)
            return res.status(403).json({ error: 'Only user id 1 sees how much room is left.' });
        res.setHeader('Cache-Control', 'no-store, private');
        next();
    }
    catch (error) {
        next(error);
    }
}
/** 22.056: every disk the site writes to (the data volume = databases + uploads; the logs volume when it is a disk of its own). */
function disksInUse() {
    const places = [{ label: 'Databases + uploads', path: dataDir }, { label: 'Logs (logs.sqlite)', path: path.dirname(logsPath) }];
    const out = [];
    for (const place of places) {
        try {
            const s = fs.statfsSync(place.path);
            const total = s.blocks * s.bsize;
            const free = s.bavail * s.bsize;
            const same = out.find(d => d.total === total && Math.abs(d.free - free) < 64 * 1024 * 1024);
            if (same) {
                same.label = `${same.label} + ${place.label}`;
                continue;
            } // the same disk (a volume on the same drive)
            out.push({ label: place.label, path: place.path, total, used: total - free, free, freePercent: total ? Math.round((free / total) * 1000) / 10 : 0 });
        }
        catch { /* not there in this copy */ }
    }
    return out;
}
const percentile = (sorted, p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p / 100 * sorted.length))] : null);
const round = (n, digits = 1) => (n === null || n === undefined || !Number.isFinite(n) ? null : Math.round(n * 10 ** digits) / 10 ** digits);
/** Graph numbers by day (last `days`) and by month (last 24), for one metric. */
function history(metric, days = 30) {
    const since = dayOf(Date.now() - (days - 1) * DAY);
    const daily = logsDb.prepare('SELECT day, key, n, total, max FROM daily WHERE metric = ? AND day >= ? ORDER BY day').all(metric, since);
    const monthly = logsDb.prepare('SELECT month, key, n, total, max FROM monthly WHERE metric = ? ORDER BY month DESC LIMIT 400').all(metric).reverse();
    return { daily, monthly };
}
// Every endpoint the API knows (written paths only), so never-called ones show too.
let mounts = [];
export const setMonitorMounts = (list) => { mounts = list; };
function listEndpoints(app) {
    const found = [];
    const walk = (stack, prefix) => {
        for (const layer of stack || []) {
            if (layer.route && typeof layer.route.path === 'string') {
                for (const method of Object.keys(layer.route.methods || {}))
                    if (method !== '_all')
                        found.push({ method: method.toUpperCase(), path: `${prefix}${layer.route.path}` });
            }
            else if (layer.handle && Array.isArray(layer.handle.stack)) {
                const mount = mounts.find(([, handle]) => handle === layer.handle);
                walk(layer.handle.stack, `${prefix}${mount ? mount[0] : ''}`);
            }
        }
    };
    const root = app.router || app._router;
    walk(root?.stack || [], '');
    const seen = new Set();
    return found.filter(e => e.path.startsWith('/api/') && !seen.has(`${e.method} ${e.path}`) && seen.add(`${e.method} ${e.path}`));
}
export function monitorRouter(app) {
    // Page 2: endpoints + site checks
    router.get('/api/monitor/endpoints', ...admin, (_req, res) => {
        const since = Date.now() - DAY;
        const rows = logsDb.prepare(`SELECT method, route, COUNT(*) AS n, SUM(status >= 500) AS e5, SUM(status BETWEEN 400 AND 499) AS e4,
      AVG(ms) AS avg, MAX(ms) AS max, MAX(id) AS lastId, MAX(ts) AS lastTs FROM requests WHERE ts > ? GROUP BY method, route`).all(since);
        const lastStatus = new Map(logsDb.prepare(`SELECT method, route, status FROM requests WHERE id IN
      (SELECT MAX(id) FROM requests GROUP BY method, route)`).all().map(r => [`${r.method} ${r.route}`, r.status]));
        const used = new Map(rows.map(r => [`${r.method} ${r.route}`, r]));
        const known = listEndpoints(app);
        const endpoints = [
            ...known.map(e => ({ ...e, stats: used.get(`${e.method} ${e.path}`) || null })),
            ...rows.filter(r => !known.some(e => e.method === r.method && e.path === r.route)).map(r => ({ method: r.method, path: r.route, stats: r })),
        ].map(e => ({
            method: e.method, path: e.path, calls: e.stats?.n || 0, errors5xx: e.stats?.e5 || 0, rejected4xx: e.stats?.e4 || 0,
            avgMs: round(e.stats?.avg), maxMs: round(e.stats?.max), lastTs: e.stats?.lastTs || null, lastStatus: lastStatus.get(`${e.method} ${e.path}`) ?? null,
        }));
        const probes = logsDb.prepare(`SELECT target, COUNT(*) AS n, SUM(ok) AS ok, AVG(ms) AS avg FROM probes WHERE ts > ? GROUP BY target`).all(since);
        const latest = logsDb.prepare(`SELECT target, ts, ok, status, ms, note FROM probes WHERE id IN (SELECT MAX(id) FROM probes GROUP BY target)`).all();
        const totals = logsDb.prepare('SELECT COUNT(*) AS n, SUM(status >= 500) AS e5, SUM(status BETWEEN 400 AND 499) AS e4 FROM requests WHERE ts > ?').get(since);
        const week = logsDb.prepare('SELECT COUNT(*) AS n, SUM(status >= 500) AS e5 FROM requests WHERE ts > ?').get(Date.now() - 7 * DAY);
        res.json({
            endpoints, totals: { day: totals, week },
            checks: latest.map(l => ({ ...l, uptime: (() => { const p = probes.find(x => x.target === l.target); return p ? round(p.ok / p.n * 100) : null; })(), avgMs: round(probes.find(x => x.target === l.target)?.avg) })),
            history: history('req_class'),
            alerts: logsDb.prepare('SELECT * FROM alerts ORDER BY id DESC LIMIT 20').all(), openAlerts: openAlertCount(),
        });
    });
    router.post('/api/monitor/check-now', ...admin, async (_req, res) => { res.json({ checks: await runProbes() }); });
    // Page 3: errors + the logs database
    router.get('/api/monitor/errors', ...admin, (req, res) => {
        const days = Math.min(ERROR_KEEP_DAYS, Math.max(1, Number(req.query.days) || 7));
        const source = typeof req.query.source === 'string' && /^[a-z]{2,10}$/.test(req.query.source) ? req.query.source : null;
        const search = typeof req.query.q === 'string' ? req.query.q.slice(0, 80) : '';
        const where = ['ts > ?'];
        const params = [Date.now() - days * DAY];
        if (source) {
            where.push('source = ?');
            params.push(source);
        }
        if (search) {
            where.push('(message LIKE ? OR route LIKE ?)');
            params.push(`%${search}%`, `%${search}%`);
        }
        const groups = logsDb.prepare(`SELECT fingerprint, source, route, status, COUNT(*) AS n, MIN(ts) AS first, MAX(ts) AS last, MAX(id) AS lastId,
      SUM(seen = 0) AS unseen FROM errors WHERE ${where.join(' AND ')} GROUP BY fingerprint ORDER BY last DESC LIMIT 100`).all(...params);
        const sampleOf = logsDb.prepare('SELECT message, detail FROM errors WHERE id = ?');
        const tables = ['requests', 'errors', 'error_traces', 'events', 'samples', 'probes', 'slow_queries', 'daily', 'monthly'].map(name => {
            const row = logsDb.prepare(`SELECT COUNT(*) AS n${['daily', 'monthly'].includes(name) ? '' : ', MIN(ts) AS oldest'} FROM ${name}`).get();
            return { name, rows: row.n, oldest: row.oldest ?? null, keep: name === 'errors' || name === 'error_traces' ? `${ERROR_KEEP_DAYS} days` : name === 'daily' ? '400 days' : name === 'monthly' ? 'kept' : `${RAW_KEEP_DAYS} days` };
        });
        const sizes = { db: fs.statSync(logsPath).size, wal: fs.existsSync(`${logsPath}-wal`) ? fs.statSync(`${logsPath}-wal`).size : 0 };
        const cleanup = logsDb.prepare('SELECT ts, deleted FROM cleanups ORDER BY ts DESC LIMIT 1').get();
        res.json({
            groups: groups.map(g => ({ ...g, ...sampleOf.get(g.lastId) })),
            logs: { file: path.basename(logsPath), ...sizes, tables, lastCleanup: cleanup ? { ts: cleanup.ts, deleted: JSON.parse(cleanup.deleted) } : null },
            history: history('error', 30),
        });
    });
    router.post('/api/monitor/errors/seen', ...admin, (req, res) => {
        const fp = typeof req.body?.fingerprint === 'string' ? req.body.fingerprint.slice(0, 400) : '';
        const changed = logsDb.prepare('UPDATE errors SET seen = 1 WHERE fingerprint = ?').run(fp).changes;
        res.json({ changed });
    });
    router.post('/api/monitor/cleanup-now', ...admin, (_req, res) => { flushLogs(); res.json({ deleted: cleanupLogs() }); });
    // Page 4: speed
    router.get('/api/monitor/speed', ...admin, (_req, res) => {
        const rows = logsDb.prepare('SELECT method, route, ms, ts FROM requests WHERE ts > ? ORDER BY ts DESC LIMIT 200000').all(Date.now() - DAY);
        const by = new Map();
        const all = [];
        const hours = new Map();
        for (const r of rows) {
            const key = `${r.method} ${r.route}`;
            (by.get(key) || by.set(key, []).get(key)).push(r.ms);
            all.push(r.ms);
            const hour = Math.floor(r.ts / HOUR) * HOUR;
            (hours.get(hour) || hours.set(hour, []).get(hour)).push(r.ms);
        }
        const routes = [...by].map(([key, list]) => { list.sort((a, b) => a - b); return { key, n: list.length, p50: round(percentile(list, 50)), p95: round(percentile(list, 95)), max: round(list[list.length - 1]) }; })
            .sort((a, b) => (b.p95 || 0) - (a.p95 || 0)).slice(0, 40);
        all.sort((a, b) => a - b);
        const hourly = [...hours].sort((a, b) => a[0] - b[0]).map(([hour, list]) => { list.sort((a, b) => a - b); return { hour, n: list.length, p50: round(percentile(list, 50)), p95: round(percentile(list, 95)) }; });
        const vitals = logsDb.prepare("SELECT name, ms FROM events WHERE kind = 'vital' AND ts > ?").all(Date.now() - 7 * DAY);
        const vitalBy = new Map();
        for (const v of vitals)
            (vitalBy.get(v.name) || vitalBy.set(v.name, []).get(v.name)).push(v.ms);
        res.json({
            overall: { n: all.length, p50: round(percentile(all, 50)), p95: round(percentile(all, 95)), p99: round(percentile(all, 99)) },
            routes, hourly,
            vitals: [...vitalBy].map(([name, list]) => { list.sort((a, b) => a - b); return { name, n: list.length, p50: round(percentile(list, 50), 0), p75: round(percentile(list, 75), 0), p95: round(percentile(list, 95), 0) }; }),
            slowQueries: logsDb.prepare('SELECT ts, db, tbl, op, ms, sql FROM slow_queries ORDER BY id DESC LIMIT 30').all(),
            slowQueryMs: SLOW_QUERY_MS,
            history: history('req_all', 30), vitalHistory: history('vital', 30),
        });
    });
    // Page 5: clicks + time on page (product analytics)
    router.get('/api/monitor/usage', ...admin, (_req, res) => {
        const since = Date.now() - 7 * DAY;
        const clicks = logsDb.prepare("SELECT name, COUNT(*) AS n FROM events WHERE kind = 'click' AND ts > ? GROUP BY name ORDER BY n DESC LIMIT 40").all(since);
        const clicksDay = logsDb.prepare("SELECT name, COUNT(*) AS n FROM events WHERE kind = 'click' AND ts > ? GROUP BY name ORDER BY n DESC LIMIT 15").all(Date.now() - DAY);
        const areas = logsDb.prepare("SELECT area, COUNT(*) AS n FROM events WHERE kind = 'click' AND ts > ? AND area IS NOT NULL GROUP BY area ORDER BY n DESC LIMIT 20").all(since);
        const views = logsDb.prepare("SELECT name, COUNT(*) AS n, AVG(ms) AS avg, SUM(ms) AS total FROM events WHERE kind = 'view' AND ts > ? GROUP BY name ORDER BY total DESC LIMIT 30").all(since);
        const sessions = logsDb.prepare("SELECT session, SUM(ms) AS ms, MAX(device) AS device FROM events WHERE kind = 'view' AND ts > ? AND session IS NOT NULL GROUP BY session").all(since);
        const buckets = [['under 1 min', 60e3], ['1–5 min', 300e3], ['5–15 min', 900e3], ['15–60 min', 3600e3], ['over 1 hour', Infinity]];
        const lengths = buckets.map(([label, upTo], i) => ({ label, n: sessions.filter(s => s.ms < upTo && (i === 0 || s.ms >= buckets[i - 1][1])).length }));
        const devices = logsDb.prepare('SELECT device, COUNT(DISTINCT session) AS n FROM events WHERE ts > ? AND session IS NOT NULL GROUP BY device').all(since);
        const online = [...onlineSessions.values()].filter(s => Date.now() - s.at < 5 * 60000).length;
        res.json({
            clicks, clicksDay, areas, devices, online, lengths,
            views: views.map(v => ({ ...v, avg: round(v.avg / 1000), total: round(v.total / 60000) })),
            history: { clicks: history('click', 30), sessions: history('sessions', 30), views: history('view_ms', 30) },
        });
    });
    // 22.056 (Salem): "how much database room there still is": free/used disk, each database's size, the uploads folders, days left.
    router.get('/api/monitor/room-left', authenticate, userOneOnly, (_req, res) => {
        const { growthPerDay, daysOfDisk } = diskGrowth();
        const sqlite = databaseFiles().map(f => ({ name: f.name, bytes: f.bytes + f.walBytes }));
        let logsBytes = null;
        try {
            logsBytes = fs.statSync(logsPath).size + (fs.existsSync(`${logsPath}-wal`) ? fs.statSync(`${logsPath}-wal`).size : 0);
        }
        catch { /* none */ }
        if (logsBytes !== null && !sqlite.some(f => f.name === 'logs.sqlite'))
            sqlite.push({ name: 'logs.sqlite', bytes: logsBytes });
        res.json({
            disks: disksInUse(),
            databases: sqlite.sort((a, b) => b.bytes - a.bytes),
            databasesBytes: sqlite.reduce((a, f) => a + f.bytes, 0),
            uploads: { bytes: uploadsBytes, countedAt: uploadsCountedAt, folders: uploadFolders },
            growthPerDay: Math.round(growthPerDay), daysOfDisk,
            mysqlNote: 'MySQL (WordPress + WooCommerce) lives in its own container and disk; its size is on the Databases page below.',
        });
    });
    // Page 6: databases
    const tableCache = new Map();
    router.get('/api/monitor/databases', ...admin, (_req, res) => {
        const files = databaseFiles().map(f => {
            const info = { ...f };
            let conn = null;
            try {
                const started = process.hrtime.bigint();
                conn = new Database(path.join(dataDir, f.name), { readonly: true, fileMustExist: true });
                conn.prepare('SELECT 1').get();
                info.pingMs = round(Number(process.hrtime.bigint() - started) / 1e6, 2);
                info.pageSize = conn.pragma('page_size', { simple: true });
                info.pageCount = conn.pragma('page_count', { simple: true });
                info.freePages = conn.pragma('freelist_count', { simple: true });
                info.journal = conn.pragma('journal_mode', { simple: true });
                const cached = tableCache.get(f.name);
                if (cached && Date.now() - cached.at < 10 * 60000)
                    info.tables = cached.tables;
                else {
                    const names = conn.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map(t => t.name);
                    let sizes = new Map();
                    try {
                        sizes = new Map(conn.prepare('SELECT name, SUM(pgsize) AS bytes FROM dbstat GROUP BY name').all().map(r => [r.name, r.bytes]));
                    }
                    catch { /* dbstat not built in */ }
                    const tables = names.map(name => ({ name, rows: conn.prepare(`SELECT COUNT(*) AS n FROM "${name.replace(/"/g, '""')}"`).get().n, bytes: sizes.get(name) ?? null }))
                        .sort((a, b) => (b.bytes ?? b.rows) - (a.bytes ?? a.rows));
                    tableCache.set(f.name, { at: Date.now(), tables });
                    info.tables = tables;
                }
            }
            catch (error) {
                info.error = String(error.message || error).slice(0, 200);
            }
            finally {
                conn?.close();
            }
            return info;
        });
        const queries = [...recentQueries].map(([key, list]) => {
            const n = list.reduce((a, b) => a + b.n, 0);
            const total = list.reduce((a, b) => a + b.total, 0);
            return { key, n, avg: round(total / Math.max(1, n), 2), max: round(Math.max(...list.map(b => b.max)), 1) };
        }).sort((a, b) => b.n - a.n).slice(0, 50);
        const perDb = new Map();
        for (const q of queries)
            perDb.set(q.key.split('.')[0], (perDb.get(q.key.split('.')[0]) || 0) + q.n);
        res.json({
            files, queries, perDatabase: Object.fromEntries(perDb), disk: disk(), uploadsBytes, uploadsCountedAt,
            notTimed: ['usersAddedProfileAndCoverImages.sqlite (profile/cover photos: written without Kysely, so not timed)', 'logs.sqlite (the logs themselves)'],
            slowQueries: logsDb.prepare('SELECT ts, db, tbl, op, ms FROM slow_queries ORDER BY id DESC LIMIT 15').all(),
            history: history('db_size', 30), queryHistory: history('query_db', 30),
            backups: backupsInfo(),
        });
    });
    router.post('/api/monitor/databases/check', ...admin, (req, res) => {
        const name = typeof req.body?.file === 'string' ? req.body.file : '';
        if (!databaseFiles().some(f => f.name === name))
            return res.status(400).json({ error: 'Unknown database file.' });
        const started = Date.now();
        const conn = new Database(path.join(dataDir, name), { readonly: true, fileMustExist: true });
        try {
            const result = conn.pragma('quick_check(20)', { simple: false });
            res.json({ file: name, ok: result.length === 1 && result[0].quick_check === 'ok', result: result.map(r => r.quick_check), ms: Date.now() - started });
        }
        finally {
            conn.close();
        }
    });
    // Page 7: servers
    router.get('/api/monitor/servers', ...admin, (_req, res) => {
        const rows = logsDb.prepare('SELECT ts, data FROM samples WHERE ts > ? ORDER BY ts').all(Date.now() - DAY);
        const series = rows.map(r => ({ ts: r.ts, ...JSON.parse(r.data) }));
        const latest = series[series.length - 1] || sample();
        res.json({
            latest, series: series.filter((_, i) => i % 5 === 0 || i === series.length - 1),
            node: process.version, uptimeSeconds: Math.round(process.uptime()), vpsUptimeSeconds: Math.round(os.uptime()), platform: `${os.type()} ${os.release()}`,
            cpuModel: os.cpus()[0]?.model || null,
            history: { cpu: history('cpu', 30), memory: history('memory', 30), load: history('load', 30), disk: history('disk', 30), loop: history('loop', 30),
                containerMem: history('container_mem', 30), containerCpu: history('container_cpu', 30), mysql: history('mysql', 30) },
            containers: containerReadings(),
        });
    });
    // Page 8: connections
    router.get('/api/monitor/connections', ...admin, async (_req, res) => {
        let signedIn = 0;
        try {
            signedIn = (await ioRef?.fetchSockets() || []).filter(s => s.user?.userId).length;
        }
        catch { /* count stays 0 */ }
        const minute = Math.floor(Date.now() / 60000);
        const perMinute = Array.from({ length: 60 }, (_, i) => ({ minute: minute - 59 + i, ...(minuteCounts.get(minute - 59 + i) || { requests: 0, errors: 0 }) }));
        const online = [...onlineSessions.values()].filter(s => Date.now() - s.at < 5 * 60000);
        res.json({
            sockets: ioRef?.engine?.clientsCount ?? 0, signedInSockets: signedIn, inFlight, chatRooms: presence(), perMinute,
            onlineVisitors: online.length, onlineByDevice: online.reduce((a, s) => ({ ...a, [s.device]: (a[s.device] || 0) + 1 }), {}),
            checks: logsDb.prepare('SELECT target, ts, ok, status, ms, note FROM probes WHERE id IN (SELECT MAX(id) FROM probes GROUP BY target)').all(),
            history: { sockets: history('sockets', 30), sessions: history('sessions', 30) },
        });
    });
    // Page 9: growth + capacity (a rough guess from what was measured)
    router.get('/api/monitor/capacity', ...admin, (_req, res) => {
        res.json(capacityGuess());
    });
    addExtraRoutes(router, admin); // 13.045: members, alerts, backups
    addDbHealthRoutes(router, admin); // 13.046: databases + ports
    addMemeBoxStatsRoutes(router, admin); // 13.046: MemeBox page
    addUmiMatchStatsRoutes(router, admin); // 13.046: UmiMatch page
    addUnionRadioStatsRoutes(router, admin); // 13.054: UnionRadio page
    addSalesStatsRoutes(router, authenticate); // 21.028 (Salem): Store sales page, user id 1 only
    addMillionPixelStatsRoutes(router, authenticate); // 22.038 (Salem): Million-Pixel page 20, user id 1 only
    addGardenBuxStatsRoutes(router, authenticate); // 22.041 (Salem): TheGardenBux page 21, every Traffic viewer (watch only)
    addWaterfallStatsRoutes(router, authenticate); // README-UnionWaterfall11.md (V5.01.01): UnionWaterfall#11 page 22, every Traffic viewer (watch only)
    addChatStatsRoutes(router, authenticate); // 22.083: Chat page 23, every Traffic viewer (watch only)
    addErrorTraceRoutes(router, authenticate); // 21.031 (Salem A): Error traces pages, user id 1 only
    return router;
}
/**
 * A rough guess of how many people the site can serve. Measured: CPU seconds per API request (from the minute samples),
 * requests per active visitor (from the browser beacons), memory per connected socket, disk growth per day.
 * Assumed (said on the page): Node uses ONE CPU core; keep it under 70 %; SQLite handles ~1,000 small writes a second.
 */
function capacityGuess() {
    const rows = logsDb.prepare('SELECT ts, data FROM samples WHERE ts > ? ORDER BY ts').all(Date.now() - DAY).map(r => ({ ts: r.ts, ...JSON.parse(r.data) }));
    const first = rows[0];
    const last = rows[rows.length - 1];
    const enough = rows.length >= 30 && last && first && last.totalRequests - first.totalRequests >= 500 && last.cpuSecondsTotal >= first.cpuSecondsTotal;
    const requests = enough ? last.totalRequests - first.totalRequests : 0;
    const cpuPerRequest = enough ? (last.cpuSecondsTotal - first.cpuSecondsTotal) / requests : null; // seconds
    const maxRequestsPerSecond = cpuPerRequest ? 0.7 / cpuPerRequest : null;
    const hours = enough ? (last.ts - first.ts) / HOUR : 0;
    const sessionsDay = logsDb.prepare("SELECT COUNT(DISTINCT session) AS n FROM events WHERE ts > ? AND session IS NOT NULL").get(Date.now() - DAY).n;
    const viewMs = logsDb.prepare("SELECT SUM(ms) AS ms FROM events WHERE kind = 'view' AND ts > ?").get(Date.now() - DAY).ms;
    const visitorHours = viewMs ? viewMs / HOUR : null;
    const requestsPerVisitorSecond = enough && visitorHours && visitorHours > 0.5 ? requests * (24 / Math.max(hours, 1)) / (visitorHours * 3600) : null;
    const visitorsAtOnce = maxRequestsPerSecond && requestsPerVisitorSecond ? Math.floor(maxRequestsPerSecond / requestsPerVisitorSecond) : null;
    const peakSockets = Math.max(0, ...rows.map(r => r.sockets || 0));
    const memLimit = last?.containerMemLimit || last?.vpsMemTotal || os.totalmem();
    const memUsed = last?.containerMemLimit ? last.containerMemUsed : last?.rss || process.memoryUsage().rss;
    const perSocket = 0.15 * 1024 * 1024; // assumed 150 KB per connected visitor (Socket.IO + buffers); replaced once measured
    const socketsFit = Math.floor(Math.max(0, memLimit * 0.8 - memUsed) / perSocket);
    const { growthPerDay, daysOfDisk, disk: d } = diskGrowth(); // 22.056: shared with the "Room left" card
    const writes = [...recentQueries].filter(([key]) => /\.(insert|update|delete|replace)$/.test(key)).reduce((sum, [, list]) => sum + list.reduce((a, b) => a + b.n, 0), 0);
    const writesPerSecond = writes / 3600;
    const cpuNow = last?.processCpu ?? null;
    const areas = logsDb.prepare("SELECT key, SUM(n) AS n, SUM(total) AS total FROM daily WHERE metric = 'req_area' AND day >= ? GROUP BY key ORDER BY total DESC").all(dayOf(Date.now() - 7 * DAY))
        .map(a => ({ area: a.key, requestsPerDay: Math.round(a.n / 7), avgMs: round(a.total / Math.max(1, a.n)), shareOfWork: null }));
    const totalWork = areas.reduce((s, a) => s + (a.avgMs || 0) * a.requestsPerDay, 0);
    for (const a of areas)
        a.shareOfWork = totalWork ? round((a.avgMs || 0) * a.requestsPerDay / totalWork * 100) : null;
    const limits = [
        { part: 'API server CPU (one Node core)', used: cpuNow, unit: '%', limit: 70, upgrade: 'more CPU: a second uhub-api copy behind nginx (needs Socket.IO sticky sessions) or a VPS with faster cores' },
        { part: 'Memory', used: memLimit ? round(memUsed / memLimit * 100) : null, unit: '%', limit: 80, upgrade: 'more RAM on the VPS (or a memory limit raised for the container)' },
        { part: 'Disk', used: d ? round((d.total - d.free) / d.total * 100) : null, unit: '%', limit: 80, upgrade: 'a bigger disk, or move uploads to object storage' },
        { part: 'Database writes (SQLite)', used: round(writesPerSecond / 1000 * 100, 2), unit: '% of ~1,000/s', limit: 50, upgrade: 'a database server (PostgreSQL/MySQL) when writes stay above ~500 a second' },
        { part: 'Event loop delay (p99)', used: last?.loopP99 ?? null, unit: 'ms', limit: 100, upgrade: 'move heavy work (pictures, big lists) off the main thread or to a worker' },
    ];
    const closest = limits.filter(l => l.used !== null).map(l => ({ ...l, ratio: l.used / l.limit })).sort((a, b) => b.ratio - a.ratio)[0] || null;
    return {
        measuredHours: round(hours), enoughData: !!enough,
        cpuMsPerRequest: cpuPerRequest ? round(cpuPerRequest * 1000, 2) : null, maxRequestsPerSecond: round(maxRequestsPerSecond, 0),
        requestsPerVisitorMinute: requestsPerVisitorSecond ? round(requestsPerVisitorSecond * 60, 1) : null, visitorsAtOnce,
        sessionsDay, peakSockets, socketsFit, perSocketAssumedKb: perSocket / 1024,
        growthPerDay: Math.round(growthPerDay), daysOfDisk, diskFree: d?.free ?? null,
        writesPerSecond: round(writesPerSecond, 2), limits, closest, areas,
    };
}
//# sourceMappingURL=monitor.js.map