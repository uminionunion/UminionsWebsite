#!/usr/bin/env node
// Uminion LOCAL PREVIEW lag reader (Quest 39).
//
// Reads local-preview/lag-trace-logs/lag-trace.jsonl, which the preview's browser tracker
// and uHub API write while you use http://localhost:4002/?lagtrace=1
//
//   node local-preview/lag-watch.mjs            live: print lag events as they happen
//   node local-preview/lag-watch.mjs --report   ranked "lag culprits" summary of everything recorded
//   node local-preview/lag-watch.mjs --report --last   summary of the most recent page load only
//   node local-preview/lag-watch.mjs --clear    archive the current log and start a fresh one
//
// No dependencies. Works with plain Node 18+.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const logDir = path.join(here, 'lag-trace-logs');
const logFile = path.join(logDir, 'lag-trace.jsonl');
const args = new Set(process.argv.slice(2));

const color = process.stdout.isTTY && !args.has('--plain')
  ? { red: (s) => `\x1b[31m${s}\x1b[0m`, yellow: (s) => `\x1b[33m${s}\x1b[0m`, green: (s) => `\x1b[32m${s}\x1b[0m`, dim: (s) => `\x1b[2m${s}\x1b[0m`, bold: (s) => `\x1b[1m${s}\x1b[0m` }
  : { red: (s) => s, yellow: (s) => s, green: (s) => s, dim: (s) => s, bold: (s) => s };

function readEvents() {
  if (!fs.existsSync(logFile)) return [];
  return fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean).map((line) => {
    try { return JSON.parse(line); } catch { return null; }
  }).filter(Boolean);
}

/** Turn /api/products/store/12 into /api/products/store/:n so repeated calls group together. */
function routeKey(url = '') {
  return url.split('?')[0]
    .replace(/\/\d+(?=\/|$)/g, '/:n')
    .replace(/\/[0-9a-f]{8}-[0-9a-f-]{27,}(?=\/|$)/gi, '/:uuid')
    .replace(/\/[^/]+\.(png|jpe?g|gif|webp|svg|mp4|webm|mp3|ico)$/i, '/*.$1');
}

const time = (e) => (e.ts ? e.ts.slice(11, 19) : '--:--:--');
const sec = (t) => (typeof t === 'number' ? `${(t / 1000).toFixed(1)}s` : '');

/** One readable line per noteworthy event, or null if the event is routine. */
function describe(e) {
  const where = e.src === 'browser' ? `load #${e.load ?? '?'} @${sec(e.t)}` : 'API';
  const pre = `${color.dim(time(e))} ${color.dim(where.padEnd(16))}`;
  switch (e.type) {
    case 'page-start': return `${pre} ${color.bold(`PAGE LOAD #${e.load} started (${e.nav}) ${e.url}  ${e.width}x${e.height}`)}`;
    case 'page-unload': return `${pre} ${color.bold(`PAGE LEFT/RELOADED after ${sec(e.afterMs)}`)}`;
    case 'mark': return `${pre} ${color.green(`moment: ${e.name}`)}`;
    case 'longtask': {
      if (e.ms < 100) return null;
      const s = `FREEZE ${e.ms} ms${e.source ? ` (${e.source})` : ''}`;
      return `${pre} ${e.ms >= 250 ? color.red(s) : color.yellow(s)}`;
    }
    case 'click': return `${pre} ${color.bold(`clicked ${e.target}`)}`;
    case 'slow-frame': {
      const top = (e.scripts || [])[0];
      const who = top ? ` <- ${top.invoker || '?'}${top.fn ? ` fn ${top.fn}` : ''} ${top.src}${top.pos >= 0 ? `@${top.pos}` : ''}` : '';
      const s = `slow frame ${e.ms} ms (blocking ${e.blockingMs} ms, render ${e.renderMs} ms)${who}`;
      return `${pre} ${e.ms >= 250 ? color.red(s) : color.yellow(s)}`;
    }
    case 'frame-gap': return e.ms >= 250 ? `${pre} ${color.yellow(`stutter: no frame for ${e.ms} ms`)}` : null;
    case 'resource': {
      if (e.ms < 800 && e.kb < 500) return null;
      return `${pre} ${color.yellow(`slow/big request ${e.ms} ms ${e.kb} KB [${e.kind}] ${e.url}`)}`;
    }
    case 'tick': {
      if (e.inflightPeak < 12 && (e.fps === 0 || e.fps >= 30)) return null;
      return `${pre} ${color.yellow(`busy: ${e.inflightPeak} requests waiting at peak, ${e.fps} fps, ${e.heapMB} MB`)}`;
    }
    case 'request-failed': return `${pre} ${color.red(`request failed ${e.url}: ${e.error}`)}`;
    case 'js-error': return `${pre} ${color.red(`JS error: ${e.message} ${e.where || ''}`)}`;
    case 'slow-route': return `${pre} ${(e.ms >= 1000 ? color.red : color.yellow)(`slow API ${e.method} ${e.path} -> ${e.status} in ${e.ms} ms`)}`;
    case 'slow-query': return `${pre} ${color.yellow(`slow SQL ${e.ms} ms [${e.database}] ${e.sql}`)}`;
    case 'query-error': return `${pre} ${color.red(`SQL error [${e.database}] ${e.error}`)}`;
    case 'server-tick': return e.loopMaxMs >= 100 ? `${pre} ${color.red(`API FROZEN ${e.loopMaxMs} ms (event loop), ${e.requests} requests in 2 s`)}` : null;
    case 'server-start': return `${pre} ${color.green('uHub API started with lag tracking on')}`;
    default: return null;
  }
}

function follow() {
  fs.mkdirSync(logDir, { recursive: true });
  if (!fs.existsSync(logFile)) fs.writeFileSync(logFile, '');
  console.log(color.bold(`Watching ${logFile}`));
  console.log(color.dim('Open http://localhost:4002/?lagtrace=1 and use the site. Ctrl+C to stop. Routine events are hidden.\n'));
  let position = fs.statSync(logFile).size;
  let leftover = '';
  setInterval(() => {
    let size;
    try { size = fs.statSync(logFile).size; } catch { return; }
    if (size < position) position = 0; // log was cleared
    if (size === position) return;
    const fd = fs.openSync(logFile, 'r');
    const buffer = Buffer.alloc(size - position);
    fs.readSync(fd, buffer, 0, buffer.length, position);
    fs.closeSync(fd);
    position = size;
    const lines = (leftover + buffer.toString('utf8')).split('\n');
    leftover = lines.pop();
    for (const line of lines) {
      let e;
      try { e = JSON.parse(line); } catch { continue; }
      const text = describe(e);
      if (text) console.log(text);
    }
  }, 500);
}

function table(rows, columns) {
  if (!rows.length) return '  (none)';
  const widths = columns.map((c) => Math.max(c.title.length, ...rows.map((r) => String(c.get(r)).length)));
  const line = (cells) => '  ' + cells.map((cell, i) => (columns[i].right ? String(cell).padStart(widths[i]) : String(cell).padEnd(widths[i]))).join('  ');
  return [line(columns.map((c) => c.title)), line(widths.map((w) => '-'.repeat(w))), ...rows.map((r) => line(columns.map((c) => c.get(r))))].join('\n');
}

function report() {
  let events = readEvents();
  if (!events.length) { console.log(`No lag data yet in ${logFile}.`); return; }

  const browserLoads = [...new Set(events.filter((e) => e.src === 'browser' && e.type === 'page-start').map((e) => `${e.tab}#${e.load}`))];
  if (args.has('--last') && browserLoads.length) {
    const last = browserLoads[browserLoads.length - 1];
    const startTs = events.find((e) => e.src === 'browser' && `${e.tab}#${e.load}` === last && e.type === 'page-start')?.ts;
    events = events.filter((e) => (e.src === 'browser' ? `${e.tab}#${e.load}` === last : e.ts >= startTs));
  }

  const browser = events.filter((e) => e.src === 'browser');
  const server = events.filter((e) => e.src === 'server');
  const first = events[0].ts; const lastTs = events[events.length - 1].ts;
  console.log(color.bold(`\nUMINION LAG REPORT  ${first} -> ${lastTs}${args.has('--last') ? '  (most recent page load)' : ''}\n`));

  // Page loads.
  const loads = new Map();
  for (const e of browser) {
    const key = `${e.tab}#${e.load}`;
    if (!loads.has(key)) loads.set(key, { key, load: e.load, nav: '', marks: {}, requests: 0, kb: 0, freezeMs: 0, freezes: 0, worst: 0, unloadAt: null, peak: 0, minFps: null });
    const L = loads.get(key);
    if (e.type === 'page-start') L.nav = e.nav;
    if (e.type === 'mark' && L.marks[e.name] === undefined) L.marks[e.name] = e.t;
    if (e.type === 'resource') { L.requests += 1; L.kb += e.kb || 0; }
    if (e.type === 'longtask') { L.freezes += 1; L.freezeMs += e.ms; L.worst = Math.max(L.worst, e.ms); }
    if (e.type === 'page-unload') L.unloadAt = e.afterMs;
    if (e.type === 'tick') { L.peak = Math.max(L.peak, e.inflightPeak || 0); if (e.fps > 0) L.minFps = L.minFps === null ? e.fps : Math.min(L.minFps, e.fps); }
  }
  console.log(color.bold('PAGE LOADS'));
  console.log(table([...loads.values()], [
    { title: 'load', get: (r) => `#${r.load}`, right: true },
    { title: 'type', get: (r) => r.nav },
    { title: 'first paint', get: (r) => sec(r.marks['first-contentful-paint']), right: true },
    { title: 'uHub shown', get: (r) => sec(r.marks['uhub-mounted']), right: true },
    { title: 'MemeBox shown', get: (r) => sec(r.marks['memebox-mounted']), right: true },
    { title: 'all loaded', get: (r) => sec(r.marks['window-load']), right: true },
    { title: 'requests', get: (r) => r.requests, right: true },
    { title: 'MB', get: (r) => (r.kb / 1024).toFixed(1), right: true },
    { title: 'freezes', get: (r) => `${r.freezes} = ${r.freezeMs} ms`, right: true },
    { title: 'worst', get: (r) => `${r.worst} ms`, right: true },
    { title: 'peak waiting', get: (r) => r.peak, right: true },
    { title: 'min fps', get: (r) => r.minFps ?? '', right: true },
    { title: 'left after', get: (r) => (r.unloadAt ? sec(r.unloadAt) : ''), right: true },
  ]));
  const reloads = [...loads.values()].filter((l) => l.nav === 'reload').length;
  if (reloads) console.log(color.yellow(`  ${reloads} page load(s) were reloads. A reload a few seconds after a first visit = the forced reload (Quest 1).`));

  // Worst freezes with what was happening around them.
  const resources = browser.filter((e) => e.type === 'resource');
  const clicks = browser.filter((e) => e.type === 'click');
  const slowFrames = browser.filter((e) => e.type === 'slow-frame');
  const lastClick = (r) => {
    const c = clicks.filter((x) => x.tab === r.tab && x.load === r.load && x.t <= r.t + 20 && x.t >= r.t - 3000).pop();
    return c ? `${c.target} (${((r.t - c.t) / 1000).toFixed(1)}s before)` : '';
  };
  const frameScript = (r) => {
    const f = slowFrames.find((x) => x.tab === r.tab && x.load === r.load && x.t <= r.t + 5 && x.t + x.ms >= r.t);
    const top = f && f.scripts && f.scripts[0];
    return top ? `${top.invoker || '?'} ${top.src}${top.pos >= 0 ? '@' + top.pos : ''}${f.renderMs > 50 ? ` +render ${f.renderMs}ms` : ''}` : '';
  };
  const freezes = browser.filter((e) => e.type === 'longtask').sort((a, b) => b.ms - a.ms).slice(0, 10);
  console.log(color.bold('\nWORST FREEZES (page could not respond) and what finished loading just before'));
  console.log(table(freezes, [
    { title: 'load', get: (r) => `#${r.load}`, right: true },
    { title: 'at', get: (r) => sec(r.t), right: true },
    { title: 'froze', get: (r) => `${r.ms} ms`, right: true },
    { title: 'last click', get: (r) => lastClick(r) },
    { title: 'script running (what started it)', get: (r) => frameScript(r) },
    { title: 'requests finishing in the 300 ms before', get: (r) => {
      const near = resources.filter((x) => x.tab === r.tab && x.load === r.load && x.t + x.ms <= r.t + 50 && x.t + x.ms >= r.t - 300);
      return near.slice(0, 3).map((x) => routeKey(x.url)).join(', ') + (near.length > 3 ? ` +${near.length - 3}` : '');
    } },
  ]));

  // Slow frames grouped by the script that caused them.
  if (slowFrames.length) {
    const byScript = new Map();
    for (const f of slowFrames) {
      const top = (f.scripts || [])[0];
      const key = top ? `${top.invoker || '?'} | ${top.src}${top.pos >= 0 ? '@' + top.pos : ''}` : '(no script: style/layout/paint)';
      if (!byScript.has(key)) byScript.set(key, { key, count: 0, totalMs: 0, maxMs: 0 });
      const g = byScript.get(key); g.count += 1; g.totalMs += f.ms; g.maxMs = Math.max(g.maxMs, f.ms);
    }
    console.log(color.bold('\nSLOW FRAMES BY CAUSE (what started the work | which code)'));
    console.log(table([...byScript.values()].sort((a, b) => b.totalMs - a.totalMs).slice(0, 10), [
      { title: 'times', get: (r) => r.count, right: true },
      { title: 'total ms', get: (r) => r.totalMs, right: true },
      { title: 'worst', get: (r) => r.maxMs, right: true },
      { title: 'cause', get: (r) => r.key.slice(0, 120) },
    ]));
  }

  // Requests grouped by route.
  const groups = new Map();
  for (const r of resources) {
    const key = routeKey(r.url);
    if (!groups.has(key)) groups.set(key, { key, kind: r.kind, count: 0, totalMs: 0, maxMs: 0, kb: 0 });
    const g = groups.get(key);
    g.count += 1; g.totalMs += r.ms; g.maxMs = Math.max(g.maxMs, r.ms); g.kb += r.kb || 0;
  }
  const byCount = [...groups.values()].sort((a, b) => b.count - a.count).slice(0, 12);
  console.log(color.bold('\nMOST REPEATED REQUESTS (request floods)'));
  console.log(table(byCount, [
    { title: 'count', get: (r) => r.count, right: true },
    { title: 'kind', get: (r) => r.kind },
    { title: 'avg ms', get: (r) => Math.round(r.totalMs / r.count), right: true },
    { title: 'total KB', get: (r) => Math.round(r.kb), right: true },
    { title: 'route', get: (r) => r.key },
  ]));
  const bySize = [...groups.values()].sort((a, b) => b.kb - a.kb).slice(0, 8);
  console.log(color.bold('\nHEAVIEST DOWNLOADS'));
  console.log(table(bySize, [
    { title: 'total KB', get: (r) => Math.round(r.kb), right: true },
    { title: 'count', get: (r) => r.count, right: true },
    { title: 'kind', get: (r) => r.kind },
    { title: 'route', get: (r) => r.key },
  ]));
  const slowest = [...resources].sort((a, b) => b.ms - a.ms).slice(0, 8);
  console.log(color.bold('\nSLOWEST SINGLE REQUESTS'));
  console.log(table(slowest, [
    { title: 'ms', get: (r) => r.ms, right: true },
    { title: 'KB', get: (r) => r.kb, right: true },
    { title: 'kind', get: (r) => r.kind },
    { title: 'url', get: (r) => r.url },
  ]));

  // Server side.
  const slowRoutes = new Map();
  for (const e of server.filter((x) => x.type === 'slow-route')) {
    const key = `${e.method} ${routeKey(e.path)}`;
    if (!slowRoutes.has(key)) slowRoutes.set(key, { key, count: 0, totalMs: 0, maxMs: 0 });
    const g = slowRoutes.get(key); g.count += 1; g.totalMs += e.ms; g.maxMs = Math.max(g.maxMs, e.ms);
  }
  console.log(color.bold('\nSLOW API ROUTES (over 200 ms, server side)'));
  console.log(table([...slowRoutes.values()].sort((a, b) => b.totalMs - a.totalMs).slice(0, 10), [
    { title: 'times', get: (r) => r.count, right: true },
    { title: 'total ms', get: (r) => r.totalMs, right: true },
    { title: 'worst ms', get: (r) => r.maxMs, right: true },
    { title: 'route', get: (r) => r.key },
  ]));
  const queries = new Map();
  for (const e of server.filter((x) => x.type === 'slow-query')) {
    const key = `[${e.database}] ${e.sql}`;
    if (!queries.has(key)) queries.set(key, { key, count: 0, totalMs: 0, maxMs: 0 });
    const g = queries.get(key); g.count += 1; g.totalMs += e.ms; g.maxMs = Math.max(g.maxMs, e.ms);
  }
  console.log(color.bold('\nSLOW SQL QUERIES (over 20 ms)'));
  console.log(table([...queries.values()].sort((a, b) => b.totalMs - a.totalMs).slice(0, 8), [
    { title: 'times', get: (r) => r.count, right: true },
    { title: 'total ms', get: (r) => Math.round(r.totalMs), right: true },
    { title: 'query', get: (r) => r.key.slice(0, 110) },
  ]));
  const ticks = server.filter((x) => x.type === 'server-tick');
  if (ticks.length) {
    const worst = ticks.reduce((m, t) => Math.max(m, t.loopMaxMs), 0);
    const frozenTicks = ticks.filter((t) => t.loopMaxMs >= 100).length;
    console.log(color.bold('\nAPI FREEZES (event loop)'));
    console.log(`  worst freeze ${worst} ms; ${frozenTicks} of ${ticks.length} two-second windows had a freeze over 100 ms`);
  }
  const errors = browser.filter((e) => e.type === 'js-error' || e.type === 'request-failed');
  if (errors.length) {
    console.log(color.bold('\nERRORS'));
    for (const e of errors.slice(0, 10)) console.log(`  load #${e.load} @${sec(e.t)} ${e.type}: ${e.message || e.url} ${e.where || e.error || ''}`);
  }
  console.log('');
}

function clear() {
  fs.mkdirSync(logDir, { recursive: true });
  if (fs.existsSync(logFile) && fs.statSync(logFile).size > 0) {
    const archived = path.join(logDir, `lag-trace-${new Date().toISOString().replace(/[:.]/g, '-')}.jsonl`);
    fs.renameSync(logFile, archived);
    console.log(`Archived the old log to ${archived}`);
  }
  fs.writeFileSync(logFile, '');
  console.log('Started a fresh lag log.');
}

if (args.has('--clear')) clear();
else if (args.has('--report')) report();
else follow();
