// umiRO: skin tone on roBrowser's own character creation screen (Salem, Dec 24: "at the game's creation screen... Make it fit.
// This is important and make sure it doesnt break the game."). Run by the client Dockerfile on roBrowser's source before it is
// built: node patch-skin-tone.mjs /src. Every change is found by an exact piece of roBrowser's code; if roBrowser changes and a
// piece is missing, the build stops here instead of making a broken game.
//
// What it adds, only when the game is opened for Salem (umiro.html?world=salem), the only world with skin tones:
// - a "Skin tone" bar of 12 swatches and "Class colours", fixed under the creation window (outside Gravity's artwork, so nothing
//   in the original screen moves), that recolours the preview model at once (body palettes 100 to 111, which umiRO's client
//   server makes from each class's own sprite colours, skin-palettes.mjs);
// - after the server says the character was made, one request to the umiRO portal (/umiro/api/skin) that writes the tone to the
//   new character (the 2022 game's creation message has no place for it). If that request fails, the character is still made,
//   with its class's own colours, and the Union Mirror in Union Town still offers the tones.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.argv[2] || '/src';
function patch(file, edits) {
  const p = path.join(root, file);
  let s = readFileSync(p, 'utf8');
  const crlf = s.includes('\r\n'); // roBrowser's files use Windows line ends; the pieces below are written with \n
  for (let [find, replace] of edits) {
    if (crlf) { find = find.replace(/\r?\n/g, '\r\n'); replace = replace.replace(/\r?\n/g, '\r\n'); }
    if (!s.includes(find)) { console.error(`[umiRO skin tone] ${file}: roBrowser changed, missing:\n${find}`); process.exit(1); }
    s = s.replace(find, replace);
  }
  writeFileSync(p, s);
  console.log(`[umiRO skin tone] patched ${file}`);
}

export const PICKER = `
/* ---- umiRO (Salem): skin tone picker on the creation screen (umiro/client/robrowser/patch-skin-tone.mjs) ---- */
const UMIRO_SKIN_TONES = [
	['White', '#f6e3d6'], ['Fair', '#efc9a6'], ['Tan', '#d9a477'], ['Caramel', '#bf8452'], ['Golden yellow', '#e7c25a'], ['Olive', '#a99a5b'],
	['Brown', '#8a5a3b'], ['Black', '#4a2f22'], ['Pink', '#f2a6c0'], ['Purple', '#9b72c9'], ['Green', '#7fb36a'], ['Blue', '#6f97d6']
];
function umiroIsSalem() {
	try { return /[?&]world=salem(&|$)/.test(window.location.search); } catch (e) { return false; }
}
function umiroAddSkinPicker(root, model) {
	if (!umiroIsSalem() || root.querySelector('#umiro_skin')) return;
	window.__umiroSkin = -1;
	const bar = document.createElement('div');
	bar.id = 'umiro_skin';
	bar.setAttribute('role', 'radiogroup');
	bar.setAttribute('aria-label', 'Skin tone');
	bar.style.cssText = 'position:absolute;left:0;top:100%;margin-top:4px;width:100%;box-sizing:border-box;padding:5px 8px;' +
		'background:rgba(16,16,24,0.92);border:1px solid #8a7a52;border-radius:4px;color:#f0e6c8;font:11px Arial,sans-serif;' +
		'display:flex;flex-wrap:wrap;align-items:center;gap:4px;z-index:5;';
	const label = document.createElement('span');
	label.textContent = 'Skin tone:';
	label.style.cssText = 'margin-right:4px;font-weight:bold;';
	bar.appendChild(label);
	const name = document.createElement('span');
	name.style.cssText = 'margin-left:6px;min-width:84px;';
	const buttons = [];
	const pick = (tone) => {
		window.__umiroSkin = tone;
		model.entity.bodypalette = tone >= 0 ? 100 + tone : 0;
		name.textContent = tone >= 0 ? UMIRO_SKIN_TONES[tone][0] : "Class's own colours";
		buttons.forEach((b, i) => {
			const on = (i - 1) === tone;
			b.style.outline = on ? '2px solid #ffd76a' : 'none';
			b.setAttribute('aria-checked', on ? 'true' : 'false');
		});
	};
	const add = (tone, title, color) => {
		const b = document.createElement('button');
		b.type = 'button';
		b.title = title;
		b.setAttribute('role', 'radio');
		b.setAttribute('aria-label', title);
		b.dataset.umiroSkin = String(tone);
		// Phones (round 152): finger-sized swatches where the pointer is a finger.
		const finger = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
		const size = finger ? 28 : 16;
		b.style.cssText = 'width:' + size + 'px;height:' + size + 'px;padding:0;border:1px solid #222;border-radius:3px;cursor:pointer;touch-action:manipulation;' +
			(color ? 'background:' + color + ';' : 'background:linear-gradient(135deg,#c9c9c9 50%,#777 50%);');
		b.addEventListener('mousedown', (e) => { e.stopPropagation(); });
		b.addEventListener('click', (e) => { e.stopPropagation(); pick(tone); });
		buttons.push(b);
		bar.appendChild(b);
	};
	add(-1, "Class's own colours", null);
	UMIRO_SKIN_TONES.forEach(([title, color], i) => add(i, title, color));
	bar.appendChild(name);
	(root.host || root).style.overflow = 'visible'; // V4.01.01: the window's root is a shadow root (no style of its own), so its host gets it
	root.appendChild(bar);
	pick(-1);
	// Phones (round 152): a phone held sideways is short, and the bar would fall off the bottom of the screen under the window.
	// Then it sits along the bottom of the screen instead (still outside Gravity's window, which doesn't move).
	const fit = () => {
		if (!bar.isConnected) { window.removeEventListener('resize', fit); return; }
		bar.style.position = 'absolute'; bar.style.left = '0'; bar.style.top = '100%'; bar.style.bottom = ''; bar.style.width = '100%'; bar.style.marginTop = '4px';
		const r = bar.getBoundingClientRect();
		if (r.bottom > window.innerHeight || r.left < 0 || r.right > window.innerWidth) {
			bar.style.position = 'fixed'; bar.style.top = ''; bar.style.bottom = '0'; bar.style.left = '0'; bar.style.width = '100vw'; bar.style.marginTop = '0';
		}
	};
	fit();
	window.addEventListener('resize', fit);
}
`;

// Only when run as a program (tests import PICKER to try it in a browser page).
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
patch('src/UI/Components/CharCreate/CharCreateCommon.js', [
  ['export function createCharCreate(config) {', PICKER + '\nexport function createCharCreate(config) {'],
  ['	Component.init = function init() {\n		const root = this.getRoot();\n',
   '	Component.init = function init() {\n		const root = this.getRoot();\n		if (hasRace) umiroAddSkinPicker(root, _model); // umiRO: Salem skin tones\n'],
  ['			if (_model.entity.job === RACE.DORAM && !isDoramMakeable()) {\n				return;\n			}\n',
   '			if (_model.entity.job === RACE.DORAM && !isDoramMakeable()) {\n				return;\n			}\n			// umiRO: the tone goes to the portal once the server has made the character (CharEngine.onCreationSuccess).\n			window.__umiroSkinPending = umiroIsSalem() && window.__umiroSkin >= 0 ? { name: charname, tone: window.__umiroSkin } : null;\n'],
]);

patch('src/Engine/CharEngine.js', [
  ['function onCreationSuccess(pkt) {\n	CharCreate.remove();\n	CharSelect.addCharacter(pkt.charinfo);\n	CharSelect.append();\n}',
   `function onCreationSuccess(pkt) {
	// umiRO (Salem): write the skin tone chosen on the creation screen to the new character, then show it on the list.
	const pending = typeof window !== 'undefined' ? window.__umiroSkinPending : null;
	if (typeof window !== 'undefined') window.__umiroSkinPending = null;
	const show = () => {
		CharCreate.remove();
		CharSelect.addCharacter(pkt.charinfo);
		CharSelect.append();
	};
	if (!pending || !pkt.charinfo || pkt.charinfo.name !== pending.name || typeof fetch !== 'function') {
		show();
		return;
	}
	fetch('/umiro/api/skin', {
		method: 'POST',
		credentials: 'same-origin',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ world: 'salem', name: pending.name, tone: pending.tone })
	})
		.then((res) => {
			if (res.ok) pkt.charinfo.bodypalette = 100 + pending.tone;
		})
		.catch(() => {})
		.then(show);
}`],
]);
}
