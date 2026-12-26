// umiRO on phones (round 152): the front page's "Play umiRO?" button and the umiRO window (built uHub) on phone screens, then the
// Uminion login check and the skin tone bar on a short screen. Desktop is checked too, so it stays as it was.
import { chromium, devices } from 'playwright';
const { PICKER } = await import(process.env.SKIN_PATCH || '/work/patch-skin-tone.mjs');
const browser = await chromium.launch();
const cookie = { name: 'token', value: 'tok-31-uPhoneTester', domain: 'uminion-front', path: '/' };
const out = [];
for (const [label, dev] of [['iPhone 13', devices['iPhone 13']], ['iPhone 13 landscape', devices['iPhone 13 landscape']], ['Pixel 7', devices['Pixel 7']], ['Desktop', { viewport: { width: 1280, height: 860 } }]]) {
  const ctx = await browser.newContext({ ...dev });
  await ctx.addCookies([cookie]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await page.goto('http://uminion-front/front.html');
  await page.waitForTimeout(3000);
  await page.evaluate(() => document.body.classList.remove('uhub-is-open'));
  const btn = page.locator('#umiroPlayButton');
  const b = await btn.boundingBox();
  // What a finger at the button's middle would touch (the test page's stand-in uHub can show an error bar across the top).
  const onTop = await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e && (e.id || e.tagName + '.' + String(e.className).slice(0, 40)); }, [b.x + b.width / 2, b.y + b.height / 2]);
  await btn.evaluate((el) => el.click());
  await page.getByText('umiRO · Ragnarok Online').waitFor({ timeout: 15000 });
  await page.waitForTimeout(2500);
  const list = await page.evaluate(() => {
    const win = document.querySelector('[data-umiro-window] > div');
    const r = win.getBoundingClientRect();
    const play = [...document.querySelectorAll('[data-umiro-world] button')].map((x) => { const q = x.getBoundingClientRect(); return [Math.round(q.width), Math.round(q.height)]; });
    const close = document.querySelector('[aria-label="Close umiRO"]').getBoundingClientRect();
    return { window: [Math.round(r.width), Math.round(r.height)], fitsWidth: r.left >= 0 && r.right <= innerWidth + 1, scrollsInside: win.scrollHeight > win.clientHeight,
      playButtons: play, closeButton: [Math.round(close.width), Math.round(close.height)], login: document.querySelector('[data-umiro-login]')?.textContent.trim().slice(0, 90) || document.querySelector('[data-umiro-account]')?.textContent.trim().slice(0, 90),
      passwordBoxes: document.querySelectorAll('[data-umiro-window] input[type=password]').length, devices: document.querySelector('[data-umiro-devices]')?.textContent.slice(0, 40) };
  });
  await page.screenshot({ path: `/shots/window-${label.replace(/\s+/g, '-').toLowerCase()}.png` });
  // Play: the game frame fills a phone screen.
  const playBtn = page.locator('[data-umiro-world="salem"] button');
  let playing = null;
  if (await playBtn.isEnabled()) {
    if (dev.hasTouch) await playBtn.tap(); else await playBtn.click();
    await page.waitForTimeout(2500);
    playing = await page.evaluate(() => {
      const f = document.querySelector('[data-umiro-frame]').getBoundingClientRect();
      const full = !!document.querySelector('[title="Full screen"]');
      return { frame: [Math.round(f.width), Math.round(f.height)], screen: [innerWidth, innerHeight], share: +(f.width * f.height / (innerWidth * innerHeight)).toFixed(2), fullScreenButton: full };
    });
    await page.screenshot({ path: `/shots/playing-${label.replace(/\s+/g, '-').toLowerCase()}.png` });
  }
  out.push({ label, button: b && [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)], onTop, ...list, playing, errors });
  await ctx.close();
}
// The Uminion login check the game's login screen uses (POST /umiro/api/login), through the real front door.
{
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  await ctx.addCookies([cookie]);
  const page = await ctx.newPage();
  await page.goto('http://uminion-front/front.html');
  await page.evaluate(() => fetch('/umiro/api/account', { credentials: 'include' })); // the member is known to the test login
  const ask = (username, password) => page.evaluate(([u, p]) => fetch('/umiro/api/login', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: u, password: p }) }).then(async (r) => [r.status, await r.json()]), [username, password]);
  out.push({ label: 'login check from a phone', right: await ask('uPhoneTester', 'e2e-Pass-2026'), withoutU: await ask('PhoneTester', 'e2e-Pass-2026'), wrong: await ask('uPhoneTester', 'nope') });
  await ctx.close();
}
// The skin tone bar on a phone held sideways (short screen): finger-sized swatches, and it stays on the screen.
{
  const ctx = await browser.newContext({ ...devices['iPhone 13 landscape'] });
  const page = await ctx.newPage();
  await page.goto('http://uminion-front/front.html?world=salem');
  const r = await page.evaluate((code) => {
    history.replaceState(null, '', '?world=salem');
    document.body.innerHTML = '<div id="charcreate_v4" style="position:absolute;left:100px;top:20px;width:576px;height:342px;background:#333"><input id="char_name"></div>';
    const root = document.getElementById('charcreate_v4');
    const model = { entity: { _p: 0, set bodypalette(v) { this._p = v; }, get bodypalette() { return this._p; } } };
    (0, eval)(code + '; window.__add = umiroAddSkinPicker;');
    window.__add(root, model);
    const bar = document.getElementById('umiro_skin');
    const b = bar.getBoundingClientRect();
    const sw = bar.querySelector('button').getBoundingClientRect();
    return { onScreen: b.bottom <= innerHeight && b.top >= 0, position: getComputedStyle(bar).position, swatch: [Math.round(sw.width), Math.round(sw.height)], screen: [innerWidth, innerHeight] };
  }, PICKER);
  await page.screenshot({ path: '/shots/skin-picker-phone.png' });
  out.push({ label: 'skin tone bar, phone sideways', ...r });
  await ctx.close();
}
console.log(JSON.stringify(out));
await browser.close();
