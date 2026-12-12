#!/usr/bin/env node
// Uminion LOCAL PREVIEW automatic click-through (Quest 39 tooling).
//
// Opens the preview in a hidden Microsoft Edge window with the lag tracker on, scrolls the page,
// clicks a zoomable image (checks click-to-original), then clicks through visible uHub buttons,
// so lag fixes can be measured the same way every time. Afterwards run:
//   node local-preview/lag-watch.mjs --report
//
//   node local-preview/lag-autoclick.mjs [seconds=90] [url=http://localhost:4002/?lagtrace=1]
//
// Uses Edge's built-in debugging connection (no extra packages). Never clicks log out, delete,
// remove, buy, checkout or add-to-cart style buttons.

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const seconds = Number(process.argv[2] || 90);
const url = process.argv[3] || 'http://localhost:4002/?lagtrace=1';
const port = 9333;
const edge = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find((p) => fs.existsSync(p));
if (!edge) { console.error('Microsoft Edge not found.'); process.exit(1); }

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'uminion-lag-autoclick-'));
const browser = spawn(edge, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--window-size=1400,900', url,
], { stdio: 'ignore' });

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let ws;
let nextId = 1;
const pending = new Map();
function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve) => pending.set(id, resolve));
}
async function evaluate(expression) {
  const reply = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  return reply.result && reply.result.result ? reply.result.result.value : undefined;
}

async function connect() {
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = targets.find((t) => t.type === 'page');
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
        ws.onmessage = (event) => {
          const message = JSON.parse(event.data);
          if (message.id && pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id); }
        };
        return;
      }
    } catch { /* browser still starting */ }
    await wait(250);
  }
  throw new Error('Could not connect to Edge.');
}

const SKIP = /^close$|^×$|log ?out|sign ?out|delete|remove|trash|buy|checkout|check out|add to cart|purchase|pay|report|ban|block/i;

async function run() {
  await connect();
  const started = Date.now();
  const left = () => seconds * 1000 - (Date.now() - started);
  console.log(`Hidden Edge opened ${url}; running for ${seconds} s.`);
  await wait(Math.min(15000, left()));

  // 1. Scroll down and back up slowly, like a visitor reading the page.
  for (let i = 0; i < 12 && left() > 0; i++) { await evaluate('window.scrollBy(0, 700)'); await wait(700); }
  await evaluate('window.scrollTo(0, 0)');
  await wait(1500);

  // 2. Click-to-original check: click a zoomable banner, read what the zoom shows, close it.
  const zoom = await evaluate(`(() => {
    const img = document.getElementById('BannerAtTopOfPage');
    if (!img) return 'banner not found';
    const shown = img.currentSrc || img.src;
    img.click();
    // The zoom shows the on-screen picture at once, then swaps in the original when it has loaded (Quest 50).
    return new Promise((resolve) => setTimeout(() => {
      const modal = document.querySelector('.modal-overlay.visible .modal-img');
      const opened = modal ? (modal.currentSrc || modal.src) : '(zoom image not found)';
      document.body.click();
      resolve('shown: ' + shown.replace(location.origin, '') + ' | clicked opens (after 6 s): ' + opened.replace(location.origin, ''));
    }, 6000));
  })()`);
  console.log(`Click-to-original: ${zoom}`);
  await wait(2000);

  // 3. Click through visible uHub buttons (skipping anything destructive), one every ~2.5 s.
  const labels = await evaluate(`(() => {
    const root = document.getElementById('emojiLineForGitHubQuest34onFrontPage001') || document.body;
    const seen = new Set();
    return [...document.querySelectorAll('button, [role="button"]')]
      .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
      .map((el) => (el.getAttribute('aria-label') || el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 60))
      .filter((label) => label && !${SKIP}.test(label) && !seen.has(label) && seen.add(label))
      .slice(0, 40);
  })()`) || [];
  console.log(`Found ${labels.length} clickable buttons.`);
  for (const label of labels) {
    if (left() <= 3000) break;
    const result = await evaluate(`(() => {
      const target = [...document.querySelectorAll('button, [role="button"]')]
        .find((el) => (el.getAttribute('aria-label') || el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 60) === ${JSON.stringify(label)});
      if (!target) return 'gone';
      target.scrollIntoView({ block: 'center' });
      target.click();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      return 'clicked';
    })()`);
    console.log(`  ${result}: ${label}`);
    await wait(2500);
  }
  while (left() > 0) await wait(Math.min(1000, left()));
}

run()
  .catch((error) => { console.error('autoclick failed:', error.message); process.exitCode = 1; })
  .finally(async () => {
    try { ws && ws.close(); } catch { /* ignore */ }
    browser.kill();
    await wait(1500);
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* Edge may still hold files */ }
    console.log('Done. Now run: node local-preview/lag-watch.mjs --report');
  });
