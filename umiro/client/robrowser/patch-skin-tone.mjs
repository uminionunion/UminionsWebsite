// umiRO: skin tone on roBrowser's own character creation screen (Salem, Dec 24: "at the game's creation screen... Make it fit.
// This is important and make sure it doesnt break the game."). Run by the client Dockerfile on roBrowser's source before it is
// built: node patch-skin-tone.mjs /src. Every change is found by an exact piece of roBrowser's code; if roBrowser changes and a
// piece is missing, the build stops here instead of making a broken game.
//
// What it adds, on every world (Salem, 2026-12-27, CCC: "for all servers"; ~~only on Salem's Server, as a bar under the window~~):
// - CCC.1: a "Skin Tone" picker of 12 tones inside the creation window, in the empty space under the name box, laid out like the
//   Hair Color picker. A click recolours the preview at once (body palettes 100 to 111, which umiRO's client server makes from each
//   class's own sprite colours, skin-palettes.mjs). Salem (2026-12-28): Caramel is picked when the window opens, for everyone
//   (~~a first square, "Class's own colours", picked first~~: "that should 100% not say that"); humans only (a Doram has no
//   picker: "skin tones are for humans"). roBrowser gave a Novice no body palette at all (ActorResourcePaths.getBodyPalPath skipped
//   job 0, since Gravity's clients never dye a Novice), so the preview, always a Novice, never changed; the patch below lets a
//   Novice take umiRO's skin palettes (100 and up), in the creation window and in the game. Round 5 (Salem, 2026-12-28: the tone
//   "is changing the dye of the clothes; not the skin"): the palettes now change the skin's own row (entries 128 to 135,
//   skin-palettes.mjs), and the face takes the tone too (EntityView.js below);
// - D (Salem, 2026-12-28): an "Onyx" square, pitch-black hair, after the Hair Color picker's last square, humans only (hair
//   palette 100, made by umiRO's client server from the style's own palettes, skin-palettes.mjs; each world's max_hair_color 100);
// - E (Salem, 2026-12-28): the Doram's description reads "???" (~~"Race of Pasta continent with natural born curiosity and
//   sparkie character."~~);
// - after the server says the character was made, one request to the umiRO portal (/umiro/api/skin) that writes the tone to the
//   new character (the 2022 game's creation message has no place for it). If that request fails, the character is still made,
//   with its class's own colours (on Salem's Server the Union Mirror in Union Town still offers the tones);
// - CCC.2: the window opens on female (roBrowser opened on male);
// - CCC.4: pointing at a job picture shows the job's name (Swordman, Magician, Merchant, Acolyte, Thief, Archer, TaeKwon, Ninja,
//   Gunslinger; Summoner for the Doram). The pictures are part of Gravity's panel, so the names come from see-through boxes on top
//   (UMIRO_JOB_SPOTS); replacing the panel with umiRO's own is a quest (README "Replace image with my own color palettes and containers").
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
/* ---- umiRO: skin tone picker on the creation screen (umiro/client/robrowser/patch-skin-tone.mjs) ----
   CCC.1 (Salem, 2026-12-27): on every world, inside the creation window, in the empty space under the name box, laid out like the
   Hair Color picker. ~~A bar under the window, Salem's Server only~~ (V4.0.0 to V4.01.01). */
const UMIRO_SKIN_DEFAULT = 3; // Caramel (Salem, 2026-12-28: "Caramel Colour be the default skin tone for everyone to start with")
const UMIRO_ONYX = 100;        // hair palette for Onyx (skin-palettes.mjs ONYX_HAIR)
const UMIRO_DORAM = 4218;      // roBrowser's RACE.DORAM
const UMIRO_SKIN_TONES = [
	['White', '#f6e3d6'], ['Fair', '#efc9a6'], ['Tan', '#d9a477'], ['Caramel', '#bf8452'], ['Golden yellow', '#e7c25a'], ['Olive', '#a99a5b'],
	['Brown', '#8a5a3b'], ['Black', '#4a2f22'], ['Pink', '#f2a6c0'], ['Purple', '#9b72c9'], ['Green', '#7fb36a'], ['Blue', '#6f97d6']
];
// The world the game page was opened for (umiro.html?world=...): the tone is written to the new character on that world.
function umiroWorld() {
	try { const m = /[?&]world=(odin|loki|salem)(&|$)/.exec(window.location.search); return m ? m[1] : null; } catch (e) { return null; }
}
function umiroIsSalem() { return umiroWorld() === 'salem'; }
// CCC.4: what each job picture on the creation window stands for (the pictures are part of Gravity's panel, so a see-through box
// with the job's name sits on each one). Positions are inside the race panels (.human and .doram, 370 x 170).
// Salem (2026-12-28): "TaeKwon" (~~TaeKwon Kid~~).
const UMIRO_JOB_SPOTS = {
	human: [['Swordman', 108, 81], ['Magician', 147, 81], ['Merchant', 186, 81], ['Acolyte', 225, 81], ['Thief', 263, 81], ['Archer', 301, 81],
		['TaeKwon', 108, 113], ['Ninja', 147, 113], ['Gunslinger', 186, 113]],
	doram: [['Summoner', 108, 82]]
};
function umiroAddJobNames(root) {
	if (root.querySelector('.umiro-job')) return;
	let tip = null;
	Object.keys(UMIRO_JOB_SPOTS).forEach(race => {
		const panel = root.querySelector('.' + race + '_label') || root.querySelector('.' + race);
		if (!panel) return;
		UMIRO_JOB_SPOTS[race].forEach(([name, left, top]) => {
			const spot = document.createElement('span');
			spot.className = 'umiro-job';
			spot.title = name;
			spot.setAttribute('aria-label', name);
			spot.dataset.umiroJob = name;
			spot.style.cssText = 'position:absolute;left:' + left + 'px;top:' + top + 'px;width:30px;height:30px;z-index:6;cursor:help;';
			spot.addEventListener('mouseenter', () => {
				if (!tip) {
					tip = document.createElement('div');
					tip.className = 'umiro-job-tip';
					tip.style.cssText = 'position:absolute;z-index:20;padding:2px 6px;background:#1f2937;color:#fcd34d;font:bold 11px Arial,sans-serif;' +
						'border:1px solid #fcd34d;border-radius:3px;pointer-events:none;white-space:nowrap;';
					(root.querySelector('#charcreate_v4') || root).appendChild(tip);
				}
				const box = (root.querySelector('#charcreate_v4') || root.host || document.body).getBoundingClientRect();
				const r = spot.getBoundingClientRect();
				tip.textContent = name;
				tip.style.left = (r.left - box.left) + 'px';
				tip.style.top = (r.top - box.top - 18) + 'px';
				tip.style.display = 'block';
			});
			spot.addEventListener('mouseleave', () => { if (tip) tip.style.display = 'none'; });
			panel.appendChild(spot);
		});
	});
}
function umiroAddSkinPicker(root, model) {
	if (!umiroWorld() || root.querySelector('#umiro_skin')) return;
	umiroAddJobNames(root);
	window.__umiroSkin = -1;
	const box = document.createElement('div');
	box.id = 'umiro_skin';
	box.setAttribute('role', 'radiogroup');
	box.setAttribute('aria-label', 'Skin Tone');
	// Under the name box (#char_name), in the creation window's own coordinates (794 x 422), so it moves and scales with the window.
	box.style.cssText = 'position:absolute;left:430px;top:290px;width:172px;z-index:5;font:bold 12px Arial,sans-serif;color:#333;';
	const title = document.createElement('div');
	title.textContent = 'Skin Tone';
	title.style.cssText = 'margin:0 0 2px 2px;';
	box.appendChild(title);
	const grid = document.createElement('div');
	grid.style.cssText = 'display:flex;flex-wrap:wrap;width:168px;';
	box.appendChild(grid);
	const buttons = [];
	const pick = (tone) => {
		window.__umiroSkin = tone;
		model.entity.bodypalette = tone >= 0 ? 100 + tone : 0;
		buttons.forEach((b, i) => {
			const on = i === tone;
			b.style.boxShadow = on ? '0 0 0 2px #ffffff, 0 0 0 3px #6b7280' : 'none';
			b.setAttribute('aria-checked', on ? 'true' : 'false');
		});
		title.textContent = 'Skin Tone: ' + UMIRO_SKIN_TONES[tone][0];
	};
	const add = (tone, label, color) => {
		const b = document.createElement('button');
		b.type = 'button';
		b.title = label;
		b.setAttribute('role', 'radio');
		b.setAttribute('aria-label', label);
		b.dataset.umiroSkin = String(tone);
		// Like a Hair Color square (22 x 22 with 2px around); finger-sized where the pointer is a finger.
		const finger = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
		const size = finger ? 22 : 18;
		b.style.cssText = 'width:' + size + 'px;height:' + size + 'px;margin:2px;padding:0;border:1px solid #9ca3af;border-radius:2px;cursor:pointer;touch-action:manipulation;' +
			(color ? 'background:' + color + ';' : 'background:linear-gradient(135deg,#e5e7eb 50%,#9ca3af 50%);');
		b.addEventListener('mousedown', (e) => { e.stopPropagation(); });
		b.addEventListener('click', (e) => { e.stopPropagation(); pick(tone); });
		buttons.push(b);
		grid.appendChild(b);
	};
	UMIRO_SKIN_TONES.forEach(([label, color], i) => add(i, label, color));
	(root.querySelector('#charcreate_v4') || root).appendChild(box);
	pick(UMIRO_SKIN_DEFAULT);
	// D: Onyx, after the last Hair Color square (roBrowser's own click handler reads "100" from the label and sets hair palette 100).
	const rows = root.querySelectorAll('.hair_colors .haircolor_row');
	let onyx = null;
	if (rows.length) {
		onyx = document.createElement('div');
		onyx.className = 'colorCol umiro-onyx';
		onyx.title = 'Onyx';
		onyx.innerHTML = '<input type="radio" name="hcolor" id="' + UMIRO_ONYX + '_color" class="hcolor" />' +
			'<label for="' + UMIRO_ONYX + '_color" class="hcolor_button" title="Onyx" aria-label="Onyx" data-umiro-hair="onyx"> </label>';
		const label = onyx.querySelector('label');
		label.style.cssText = 'background:linear-gradient(135deg,#2a2d36 0%,#08080b 55%,#000 100%);border:1px solid #6b7280;box-sizing:border-box;border-radius:2px;';
		const radio = onyx.querySelector('input');
		const mark = () => { label.style.boxShadow = radio.checked ? '0 0 0 2px #ffffff, 0 0 0 3px #6b7280' : 'none'; };
		root.querySelectorAll('input[name="hcolor"]').forEach(r => r.addEventListener('change', () => setTimeout(mark, 0)));
		radio.addEventListener('change', mark);
		rows[rows.length - 1].appendChild(onyx);
	}
	// Humans only: a Doram has neither the skin tones nor Onyx (and keeps its own colours).
	let wasDoram = null;
	const raceWatch = setInterval(() => {
		if (!box.isConnected) { clearInterval(raceWatch); return; }
		const doram = model.entity.job === UMIRO_DORAM;
		if (doram === wasDoram) return;
		wasDoram = doram;
		box.style.display = doram ? 'none' : '';
		if (onyx) onyx.style.display = doram ? 'none' : '';
		if (doram) {
			model.entity.bodypalette = 0;
			if (model.entity.headpalette === UMIRO_ONYX) model.entity.headpalette = 0;
		} else {
			pick(window.__umiroSkin >= 0 ? window.__umiroSkin : UMIRO_SKIN_DEFAULT);
		}
	}, 200);
}
`;

// Only when run as a program (tests import PICKER to try it in a browser page).
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
patch('src/UI/Components/CharCreate/CharCreateCommon.js', [
  ['export function createCharCreate(config) {', PICKER + '\nexport function createCharCreate(config) {'],
  ['	Component.init = function init() {\n		const root = this.getRoot();\n',
   '	Component.init = function init() {\n		const root = this.getRoot();\n		if (hasRace) umiroAddSkinPicker(root, _model); // umiRO: skin tones and job names (every world)\n'],
  ['				_race = \'human\';\n				_gender = \'male\';\n				updateRace();\n				cleanup();\n',
   '				_race = \'human\';\n				_gender = \'male\';\n				updateRace();\n				cleanup();\n				// umiRO (Salem, CCC.2): female first\n				updateCharacterGenericGrid(\'gender\', 0)();\n				const umiroFemale = root.querySelector(\'#female\');\n				if (umiroFemale) umiroFemale.checked = true;\n'],
  ['			if (_model.entity.job === RACE.DORAM && !isDoramMakeable()) {\n				return;\n			}\n',
   '			if (_model.entity.job === RACE.DORAM && !isDoramMakeable()) {\n				return;\n			}\n			// umiRO: the tone goes to the portal once the server has made the character (CharEngine.onCreationSuccess).\n			window.__umiroSkinPending = umiroWorld() && window.__umiroSkin >= 0 && _model.entity.job !== RACE.DORAM ? { name: charname, tone: window.__umiroSkin, world: umiroWorld() } : null;\n'],
  // E: the Doram's description (both creation window layouts).
  ["			root.querySelector('.doram_desc').textContent = DB.getMessage(3022 - 1);\n",
   "			root.querySelector('.doram_desc').textContent = '???'; // umiRO (Salem, 2026-12-28): ~~DB.getMessage(3022 - 1)~~\n"],
  ["			root.querySelector('.race_select .doram .desc').textContent = DB.getMessage(3022 - 1);\n",
   "			root.querySelector('.race_select .doram .desc').textContent = '???'; // umiRO (Salem, 2026-12-28)\n"],
]);

// The face takes the skin tone too (Salem, 2026-12-28: the tone "is changing the dye of the clothes; not the skin ... do the skin
// tone"): a human whose body palette is a skin tone (100 to 111) asks for its head's palette with the tone added
// (..._<hair>_s<tone>.pal, made by umiRO's client server, skin-palettes.mjs headSkinRequest), and a new body palette refreshes the
// head's. A Doram keeps its own colours.
patch('src/Renderer/Entity/EntityView.js', [
  ['function UpdateBodyPalette(pal) {\n	this._bodypalette = pal;\n',
   'function UpdateBodyPalette(pal) {\n	this._bodypalette = pal;\n	// umiRO: the face follows the skin tone\n	if (this._head !== -1 && this.files && this.files.head) UpdateHeadPalette.call(this, this._headpalette);\n'],
  ['function UpdateHeadPalette(pal) {\n	this._headpalette = pal;\n\n	// Using internal palette stored in sprite\n	if (pal <= 0) {\n		this.files.head.pal = null;\n		return;\n	}\n\n	// Wait head to load before\n	if (this._head === -1) {\n		return;\n	}\n	this.files.head.pal = DB.getHeadPalPath(this._head, this._headpalette, this.job, this._sex);\n}',
   `function UpdateHeadPalette(pal) {
	this._headpalette = pal;

	// umiRO: a human with a skin tone (body palette 100 to 111) has it on the face too
	const umiroSkin = this._bodypalette >= 100 && this._bodypalette <= 111 && !DB.isDoram(this._job) ? this._bodypalette : 0;

	// Using internal palette stored in sprite
	if (pal <= 0 && !umiroSkin) {
		this.files.head.pal = null;
		return;
	}

	// Wait head to load before
	if (this._head === -1) {
		return;
	}
	const umiroPath = DB.getHeadPalPath(this._head, pal > 0 ? this._headpalette : 0, this.job, this._sex);
	this.files.head.pal = umiroSkin && umiroPath ? umiroPath.replace(/\\.pal$/, '_s' + umiroSkin + '.pal') : umiroPath;
}`],
]);

// A Novice (job 0) takes umiRO's skin palettes (100 and up): roBrowser gave job 0 no body palette at all.
patch('src/DB/Jobs/ActorResourcePaths.js', [
  ['			if (id === 0 || !(id in PaletteTable)) {\n				return null;\n			}\n',
   '			if ((id === 0 && !(pal >= 100)) || !(id in PaletteTable)) { // umiRO: a Novice takes umiRO\'s skin palettes (100 and up)\n				return null;\n			}\n'],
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
	// On Loki's Server the portal renames the character AnonymousN on its way, so the name the server answers with counts there.
	if (pending && pkt.charinfo && pending.world === 'loki') pending.name = pkt.charinfo.name;
	if (!pending || !pkt.charinfo || pkt.charinfo.name !== pending.name || typeof fetch !== 'function') {
		show();
		return;
	}
	fetch('/umiro/api/skin', {
		method: 'POST',
		credentials: 'same-origin',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ world: pending.world, name: pending.name, tone: pending.tone })
	})
		.then((res) => {
			if (res.ok) pkt.charinfo.bodypalette = 100 + pending.tone;
		})
		.catch(() => {})
		.then(show);
}`],
]);
}
