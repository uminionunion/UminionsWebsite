/*
 * Uminion LOCAL PREVIEW lag tracker, browser side (Quest 39).
 *
 * Loaded ONLY in the local preview, and only after visiting a page with ?lagtrace=1
 * (turn off with ?lagtrace=0). The preview-only WordPress mu-plugin
 * local-preview/mu-plugins/uminion-lag-trace.php inserts it at the top of <head>.
 * Production never has that plugin or this file.
 *
 * It measures, and posts to /api/dev/lag-trace every 2 seconds:
 *   - freezes: long tasks over 50 ms (the page could not respond to clicks)
 *   - frame gaps over 100 ms (visible stutter) and frames per second
 *   - every network request (images, scripts, API calls): timing and size
 *   - fetch/XHR requests still waiting, right now and at peak
 *   - memory in use (Chromium browsers)
 *   - key moments: first paint, uHub mounted, MemeBox mounted, page load, page unload/reload
 *   - JavaScript errors
 * It also shows a small meter in the bottom-left corner. Click it to shrink or expand.
 */
(function () {
  'use strict';
  if (window.__uminionLagTrace) return;

  var TICK_MS = 2000;
  var now = function () { return Math.round(performance.now()); };
  var queue = [];
  var trace = (window.__uminionLagTrace = { queue: queue });

  // ---- Which tab and which page load is this? -------------------------------------
  var tab = 'tab';
  var load = 1;
  try {
    tab = sessionStorage.getItem('uminion-lagtrace-tab') || ('tab-' + Math.random().toString(36).slice(2, 8));
    sessionStorage.setItem('uminion-lagtrace-tab', tab);
    load = Number(sessionStorage.getItem('uminion-lagtrace-load') || '0') + 1;
    sessionStorage.setItem('uminion-lagtrace-load', String(load));
  } catch (e) { /* storage blocked: keep defaults */ }

  function rec(type, data) {
    data = data || {};
    data.type = type;
    if (data.t === undefined) data.t = now();
    queue.push(data);
  }

  function shortUrl(url) {
    try {
      var u = new URL(url, location.href);
      var s = (u.origin === location.origin ? '' : u.host) + u.pathname + (u.search ? u.search.slice(0, 60) : '');
      return s.length > 180 ? s.slice(0, 177) + '...' : s;
    } catch (e) { return String(url).slice(0, 180); }
  }

  var navEntry = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
  rec('page-start', { t: 0, load: load, nav: navEntry ? navEntry.type : 'unknown', url: location.pathname + location.search, width: innerWidth, height: innerHeight });

  // ---- Live numbers for the meter ---------------------------------------------------
  var stats = { longtasks: [], requests: [], inflight: 0, inflightPeak: 0, fps: 0, heapMB: 0, errors: 0 };

  function observe(type, callback) {
    try {
      new PerformanceObserver(function (list) { list.getEntries().forEach(callback); })
        .observe({ type: type, buffered: true });
    } catch (e) { rec('tracker-note', { note: 'cannot observe ' + type }); }
  }

  // Freezes.
  observe('longtask', function (entry) {
    var ms = Math.round(entry.duration);
    stats.longtasks.push({ end: entry.startTime + entry.duration, ms: ms });
    var a = entry.attribution && entry.attribution[0];
    rec('longtask', { t: Math.round(entry.startTime), ms: ms, source: a ? (a.containerSrc || a.containerName || a.name || '') : '' });
  });

  // Which script caused a slow frame, and what started it (click, timer, network reply...).
  // "Long animation frames" are Chromium's newer, more detailed version of long tasks.
  observe('long-animation-frame', function (entry) {
    if (entry.duration < 100) return;
    var scripts = (entry.scripts || []).slice().sort(function (a, b) { return b.duration - a.duration; }).slice(0, 3);
    rec('slow-frame', {
      t: Math.round(entry.startTime),
      ms: Math.round(entry.duration),
      blockingMs: Math.round(entry.blockingDuration || 0),
      renderMs: Math.round(entry.renderStart ? entry.startTime + entry.duration - entry.renderStart : 0),
      scripts: scripts.map(function (s) {
        return {
          ms: Math.round(s.duration),
          invoker: String(s.invoker || s.invokerType || '').slice(0, 80),
          fn: String(s.sourceFunctionName || '').slice(0, 60),
          src: shortUrl(s.sourceURL || ''),
          pos: s.sourceCharPosition,
          layoutMs: Math.round(s.forcedStyleAndLayoutDuration || 0),
        };
      }),
    });
  });

  // What the user clicked, so freezes can be matched to actions.
  function describeElement(el) {
    for (var i = 0; el && i < 6; i++, el = el.parentElement) {
      if (el.nodeType !== 1) continue;
      var label = el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('alt')
        || (el.tagName === 'BUTTON' || el.tagName === 'A' ? (el.textContent || '') : '');
      label = String(label).replace(/\s+/g, ' ').trim();
      if (label || el.id) return el.tagName.toLowerCase() + (el.id ? '#' + el.id.slice(0, 40) : '') + (label ? ' "' + label.slice(0, 50) + '"' : '');
    }
    return 'unlabelled element';
  }
  document.addEventListener('click', function (e) { rec('click', { target: describeElement(e.target) }); }, true);

  // Paint milestones.
  observe('paint', function (entry) { rec('mark', { t: Math.round(entry.startTime), name: entry.name }); });
  var lcp = null;
  observe('largest-contentful-paint', function (entry) { lcp = entry; });

  // Every network request.
  observe('resource', function (entry) {
    if (entry.name.indexOf('/api/dev/lag-trace') !== -1) return;
    stats.requests.push(entry.responseEnd || entry.startTime);
    rec('resource', {
      t: Math.round(entry.startTime),
      ms: Math.round(entry.duration),
      kind: entry.initiatorType,
      url: shortUrl(entry.name),
      kb: Math.round((entry.transferSize || 0) / 102.4) / 10,
      bodyKb: Math.round((entry.decodedBodySize || 0) / 102.4) / 10,
    });
  });

  // fetch / XHR still waiting.
  function inflightUp() { stats.inflight += 1; if (stats.inflight > stats.inflightPeak) stats.inflightPeak = stats.inflight; }
  function inflightDown() { stats.inflight = Math.max(0, stats.inflight - 1); }
  if (window.fetch) {
    var realFetch = window.fetch;
    window.fetch = function (input) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      if (String(url).indexOf('/api/dev/lag-trace') !== -1) return realFetch.apply(this, arguments);
      inflightUp();
      return realFetch.apply(this, arguments).then(
        function (r) { inflightDown(); return r; },
        function (err) { inflightDown(); rec('request-failed', { url: shortUrl(url), error: String(err).slice(0, 120) }); throw err; }
      );
    };
  }
  if (window.XMLHttpRequest) {
    var realSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function () {
      inflightUp();
      this.addEventListener('loadend', inflightDown, { once: true });
      return realSend.apply(this, arguments);
    };
  }

  // Frame gaps and frames per second.
  var lastFrame = performance.now();
  var frames = 0;
  function frame(ts) {
    var gap = ts - lastFrame;
    if (gap > 100 && !document.hidden) rec('frame-gap', { t: Math.round(lastFrame), ms: Math.round(gap) });
    lastFrame = ts;
    frames += 1;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  setInterval(function () { stats.fps = frames; frames = 0; }, 1000);

  // Key moments in the page.
  var seen = {};
  function markOnce(name) { if (!seen[name]) { seen[name] = true; rec('mark', { name: name }); } }
  document.addEventListener('DOMContentLoaded', function () { markOnce('dom-ready'); });
  window.addEventListener('load', function () { markOnce('window-load'); });
  var watchers = [
    { id: 'emojiLineForGitHubQuest34onFrontPage001', name: 'uhub-mounted' },
    { id: 'TheReactMemeImplementationConnection001', name: 'memebox-mounted' },
  ];
  new MutationObserver(function () {
    for (var i = 0; i < watchers.length; i++) {
      var el = document.getElementById(watchers[i].id);
      if (el && el.childElementCount > 0) markOnce(watchers[i].name);
    }
  }).observe(document.documentElement, { childList: true, subtree: true });

  // Errors.
  window.addEventListener('error', function (e) {
    stats.errors += 1;
    rec('js-error', { message: String(e.message || 'error').slice(0, 200), where: shortUrl(e.filename || '') + ':' + (e.lineno || 0) });
  });
  window.addEventListener('unhandledrejection', function (e) {
    stats.errors += 1;
    rec('js-error', { message: ('unhandled promise: ' + String(e.reason && (e.reason.message || e.reason))).slice(0, 200) });
  });

  // ---- Sending ----------------------------------------------------------------------
  function payload(events) { return JSON.stringify({ tab: tab, load: load, events: events }); }

  function tick() {
    var cutoff = performance.now() - 10000;
    stats.longtasks = stats.longtasks.filter(function (l) { return l.end >= cutoff; });
    stats.requests = stats.requests.filter(function (r) { return r >= performance.now() - 5000; });
    if (performance.memory) stats.heapMB = Math.round(performance.memory.usedJSHeapSize / 1048576);
    rec('tick', { fps: stats.fps, inflight: stats.inflight, inflightPeak: stats.inflightPeak, heapMB: stats.heapMB, domNodes: document.getElementsByTagName('*').length });
    stats.inflightPeak = stats.inflight;
    flush(false);
  }

  function flush(leaving) {
    if (!queue.length) return;
    var events = queue.splice(0, queue.length);
    var body = payload(events);
    try {
      if (leaving && navigator.sendBeacon) {
        navigator.sendBeacon('/api/dev/lag-trace', new Blob([body], { type: 'application/json' }));
      } else {
        (realFetch || window.fetch)('/api/dev/lag-trace', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: body.length < 60000 })
          .catch(function () { /* preview API restarting: drop this batch */ });
      }
    } catch (e) { /* never break the page */ }
  }

  setInterval(tick, TICK_MS);
  window.addEventListener('pagehide', function () {
    if (lcp) rec('mark', { t: Math.round(lcp.startTime), name: 'largest-contentful-paint' });
    rec('page-unload', { afterMs: now() });
    flush(true);
  });
  window.addEventListener('load', function () {
    setTimeout(function () { if (lcp) rec('mark', { t: Math.round(lcp.startTime), name: 'largest-contentful-paint' }); }, 3000);
  });

  // ---- On-screen meter --------------------------------------------------------------
  function buildMeter() {
    var box = document.createElement('div');
    box.id = 'uminion-lag-meter';
    box.setAttribute('style', [
      'position:fixed', 'left:8px', 'bottom:8px', 'z-index:2147483646', 'font:12px/1.35 Consolas,monospace',
      'background:rgba(0,0,0,.85)', 'color:#fff', 'padding:6px 9px', 'border-radius:6px', 'border:2px solid #2ecc71',
      'pointer-events:auto', 'cursor:pointer', 'max-width:340px', 'white-space:pre', 'user-select:none',
    ].join(';'));
    box.title = 'Uminion lag tracker (local preview only). Click to shrink/expand. Turn off with ?lagtrace=0';
    var small = false;
    box.addEventListener('click', function () { small = !small; paint(); });
    document.body.appendChild(box);

    function paint() {
      var freezeMs = stats.longtasks.reduce(function (s, l) { return s + l.ms; }, 0);
      var worst = stats.longtasks.reduce(function (m, l) { return Math.max(m, l.ms); }, 0);
      var level = (freezeMs > 1000 || stats.fps < 20 || stats.inflight > 20) ? 2 : (freezeMs > 300 || stats.fps < 45 || stats.inflight > 8) ? 1 : 0;
      box.style.borderColor = ['#2ecc71', '#f1c40f', '#e74c3c'][level];
      var label = ['SMOOTH', 'SOME LAG', 'LAGGING'][level];
      box.textContent = small
        ? 'LAG ' + label + ' | ' + stats.fps + ' fps'
        : 'LAG TRACE (preview)  ' + label + '\n'
          + 'page load #' + load + ' in this tab   ' + Math.round(performance.now() / 1000) + ' s\n'
          + 'frames/sec:      ' + stats.fps + '\n'
          + 'freezes (10 s):  ' + stats.longtasks.length + ' = ' + freezeMs + ' ms (worst ' + worst + ')\n'
          + 'requests now:    ' + stats.inflight + ' waiting\n'
          + 'requests (5 s):  ' + stats.requests.length + ' finished\n'
          + 'memory:          ' + (stats.heapMB ? stats.heapMB + ' MB' : 'n/a') + '\n'
          + 'js errors:       ' + stats.errors;
    }
    paint();
    setInterval(paint, 500);
  }
  if (document.body) buildMeter(); else document.addEventListener('DOMContentLoaded', buildMeter);
})();
