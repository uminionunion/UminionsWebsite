// umiRO on phones (round 152): the real browser game (umiro.html, built client) on phone-sized touch screens, portrait and
// landscape. Checks the page starts without errors, the 3D picture is drawn lighter on phones, the turn-sideways note shows only
// when a phone is upright, the login window fits and fills in the member's name, and the game's touch controls appear on a tap.
import { chromium, devices } from 'playwright';
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const base = process.env.BASE || 'http://uminion-front';
const cookie = { name: 'token', value: process.env.TOKEN || 'tok-31-uPhoneTester', domain: 'uminion-front', path: '/' };
const cases = [
  ['iPhone 13 portrait', devices['iPhone 13']],
  ['iPhone 13 landscape', devices['iPhone 13 landscape']],
  ['Pixel 7 portrait', devices['Pixel 7']],
  ['Pixel 7 landscape', devices['Pixel 7 landscape']],
  ['Desktop', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false }],
];
const out = [];
for (const [label, dev] of cases) {
  const ctx = await browser.newContext({ ...dev });
  await ctx.addCookies([cookie]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await page.goto(`${base}/umiro/play/umiro.html?world=salem`);
  await page.waitForTimeout(9000);
  const r = await page.evaluate(() => {
    const turn = document.getElementById('umiro-turn');
    const user = document.querySelector('input.user') || [...document.querySelectorAll('*')].map((e) => e.shadowRoot && e.shadowRoot.querySelector('input.user')).find(Boolean);
    const box = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
    const canvas = document.querySelector('canvas');
    return {
      quality: window.ROConfig && window.ROConfig.quality, dpr: window.devicePixelRatio, inner: [innerWidth, innerHeight],
      turnShown: turn ? getComputedStyle(turn).display !== 'none' : null,
      canvas: canvas ? { css: [canvas.clientWidth, canvas.clientHeight], px: [canvas.width, canvas.height] } : null,
      loginBox: box(user && user.closest('[id]') ), userName: user ? user.value : null, userInput: box(user),
    };
  });
  // A tap on the game (the touch controls appear on the first touch, in the map; on the login screen only the page gets it).
  if (dev.hasTouch) { await page.touchscreen.tap(Math.round(r.inner[0] / 2), Math.round(r.inner[1] * 0.8)); await page.waitForTimeout(800); }
  await page.screenshot({ path: `/shots/mobile-${label.replace(/\s+/g, '-').toLowerCase()}.png` });
  out.push({ label, ...r, errors: errors.slice(0, 4) });
  await ctx.close();
}
console.log(JSON.stringify(out, null, 1));
await browser.close();
