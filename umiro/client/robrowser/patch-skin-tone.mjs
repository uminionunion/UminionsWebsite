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

// Raise this whenever umiRO's palettes (skin-palettes.mjs) change, so every browser fetches them again (see the FileManager patch).
export const UMIRO_LOOKS_VERSION = 3; // 2: minatureModifications; 3: MiniPatchOneMore (races, look numbers x19), 2026-12-28

export const PICKER = `
/* ---- umiRO: skin tone picker on the creation screen (umiro/client/robrowser/patch-skin-tone.mjs) ----
   CCC.1 (Salem, 2026-12-27): on every world, inside the creation window, in the empty space under the name box, laid out like the
   Hair Color picker. ~~A bar under the window, Salem's Server only~~ (V4.0.0 to V4.01.01). */
const UMIRO_SKIN_DEFAULT = 3; // LeaveMeAlone, the old Caramel square (Salem: "Caramel" is the default; MiniPatchOneMore renames it LeaveMeAlone)
const UMIRO_ONYX = 100;        // hair palette for Onyx (skin-palettes.mjs ONYX_HAIR)
const UMIRO_DORAM = 4218;      // roBrowser's RACE.DORAM
// The tone numbers stay as they were (characters keep theirs); the third item hides a tone from the picker.
// Salem (2026-12-28, minatureModifications): ~~White~~ and ~~Olive~~ taken out ("white shouldnt exist"; Olive made the character
// disappear when turned); "Fair" is now called "Ukrainian" (same colours); "Tan" is now called "Caramel" and is the default: Caramel
// takes Tan's colours (skin-palettes.mjs TONES[3]), so it no longer looks like Brown, and Tan's own square is gone.
const UMIRO_SKIN_TONES = [
	// [name, square colour, hidden, locked, what the race does (shown when the pointer rests on the square)]
	['White', '#f6e3d6', true], ['Ghost', '#efc9a6', false, true, 'Extra: Able to cast a lvl 10 Cloak (Able to walk around while hidden).\\n-Deals Double Damage when attacking out of a Cloak.\\n-Takes Double Damage when attacked by Magic, WHILE, Cloaked.\\n-Are Allies with the Minotaurs (and so Ghosts are: immune from Physical, Range, and Magical attacks from The Minotaur Race (except in WoE).\\n-Locked: Costs 1-unionToken (All others races are free).'],
	['Tan', '#d9a477', true],
	['LeaveMeAlone', '#d9a477', false, false, 'Extra: +.01% ASPD per level-up.\\n-Walks Faster\\n-1 in 20 physical and/or range hits on them, may turn attacker to Stone (does not work in WoE or in Towns).'],
	['LightningFolk', '#e7c25a', false, false, 'Extra: +1.25 AGI and +1.25 LUK per level-up'],
	['Olive', '#a99a5b', true],
	['ChocolateBears', '#8a5a3b', false, false, 'Extra: +1% HP per level-up.\\n-immune to poison, stun, freeze, and stone.\\n-Sleep lasts 3x longer (and nothing wakes them).\\n-are able to also cast a lvl 1 Land Protector (while using up no Gemstones).'],
	['OnyxShadows', '#4a2f22', false, false, 'Extra: +1% VIT, +1% Max SP, +1.25% DEF, and +1.25% MDEF per level-up.\\n-Are able to cast a lvl 1 Guillotine Fist (with no pre-requisites).'],
	['Dragons', '#f2a6c0', false, false, 'Extra: +2.25 STR and +2.25 INT per level-up.\\n+15 HP and SP recovery per level-up while sitting.\\n-Able to cast a Talkie Box (with no trap requirement).\\n-unable to heal HP and SP if not sitting.'],
	['Minotaurs', '#9b72c9', false, false, 'Extra: +1.25 INT and +1.25% MATK per level-up.\\n-Are able to cast a lvl 7 Bash.\\n-Are Allies with the Ghosts (and so Minotaurs are: immune from Physical, Range, and Magical attacks from The Ghost Race (except in WoE).'],
	['Dryads', '#2e7834', false, false, 'Extra: +1.25 DEX and +1% Ranged Damage per level-up.\\n-Able to cast a lvl 1 Spider Web (with no cobweb requirement; & a cooldown 4x as long).'],
	['MerFolk', '#6f97d6', false, false, 'Extra: Walks around with a lvl 2 Deluge around them (that washes out Fire Walls).\\n-Able to cast a lvl 1 Water Ball'],
	['The-Ppl-Of-The-NineTailed-FireHorses-huRRAHHH!!', '#d6342e', false, false, 'Extra: +1.25 STR per level-up.\\n-Constantly consuming SP to cast a lvl 2 Fire Wall behind them wherever they walk (but not in Towns)\\n-Immune to Spider Webs\\n-Freeze lasts twice as long.'],
	['AlienFolk', '#ff8c1a', false, false, 'Extra: Immune to physical attacks from people during PvP (not in WoE); range and magic still hurt them.'],
	['GlacialFolk', '#243880', false, false, 'Extra: .25% MATK and MDEF per level-up.\\n-Able to cast a lvl 2 Storm Gust.\\n-Constantly consuming SP to cast a lvl 2 Ice Wall behind them wherever they walk (but not in WoE or Towns).'],
	['Earthlings', '#b0f0a0', false, false, 'Extra: +3.25 LUK and +1.25% Crit-Damage per level-up.\\n-Everything HURTS twice as much.\\n-Poison, Stun, Freeze, and Stone; lasts TWICE as long.\\n-ASPD gets .01% SLOWER per level-up.\\n-& Only Earthlings can create Guilds using Emperiums.'],
	['The Kind HolyUndeadFolk', '#606064', false, false, 'Extra: Are able to cast a lvl 3 Heal that only heals from 8AM to 8PM (or else).\\n-immune to poison, stone, & sleep.\\n-Able to cast a lvl 5 Enchant Poison'],
	['The-FreshWater-RiverAquaPpl', '#82e0ec', false, false, 'Extra: +.1% ASPD per level-up.\\n-Immune to Freeze.\\n- & Able to cast a lvl 2 Frost Diver (not in WoE)']
];
// Races (Salem, 2026-12-28, MiniPatchOneMore): "Skin Tone" is now "Race:", first on Salem's and Loki's Servers ("All these skin tones are
// for Salem's Server and Loki's Server"). The numbers stay those of the tones (characters keep theirs); White, Tan and Olive are
// hidden; Ghost (Fair's colours) is locked behind 1 Union Token (rathena/npc/umiro_races.txt); the race's powers live in the game
// server (umiro_races.txt and tools/umiro_races.hpp). The body palette is 100 + team x 19 + race, race 18 = none (skin-palettes.mjs).
const UMIRO_RACE_GHOST = 1;
// Then (19:34 UTC) Athena's Server too: "only three options for Races for Chapter 1, Episode 1: "Caramel(LeaveMeAlone), BrownBears, and
// BlackOnyx" All the other Races get unlocked at Chapter 7 Episode 1", colours only until then. Which races a world offers comes from
// the portal (GET /umiro/api/races, umiro/portal/lib.mjs racesForWorld); until it answers, the list below.
function umiroHasRaces() { return !!umiroWorld(); }
const UMIRO_RACES_ATHENA_FIRST = [3, 6, 7];
const UMIRO_ATHENA_COLOUR_NAMES = { 3: 'Caramel (LeaveMeAlone)', 6: 'Brown (ChocolateBears)', 7: 'Black (OnyxShadows)' };
function umiroRaceOffer() {
	if (window.__umiroRaceOffer) return window.__umiroRaceOffer;
	const w = umiroWorld();
	return w === 'salem' || w === 'loki' || w === 'aro' || w === 'scholah' ? { races: null, powers: true } : { races: UMIRO_RACES_ATHENA_FIRST, powers: false };
}
function umiroRaceOffered(tone) { const o = umiroRaceOffer(); if (tone === UMIRO_RACE_GHOST) return o.powers; /* shown locked */ return !o.races || o.races.indexOf(tone) >= 0; }
function umiroRaceName(tone) { return !umiroRaceOffer().powers && UMIRO_ATHENA_COLOUR_NAMES[tone] ? UMIRO_ATHENA_COLOUR_NAMES[tone] : UMIRO_SKIN_TONES[tone][0]; }
function umiroRaceAbout(tone) { return umiroRaceOffer().powers ? UMIRO_SKIN_TONES[tone][4] : "A colour only on Athena's Server; the race's powers open at Chapter 7, Episode 1."; }
// Teams on Salem's Server (Salem, 2026-12-28; rathena/npc/salem/salem_teams.txt). The body palette carries tone and team:
// 100 + team x 13 + tone, tone 12 = none (skin-palettes.mjs lookOf). A team dyes the clothes only.
const UMIRO_TEAMS = [
	['No Team', ''], ['Black (Onyx)', '#22222a'], ['Red (Fire)', '#d62828'], ['Blue (Water)', '#2860e0'], ['Gold (Lightning)', '#e8b424'],
	['Green (Earth)', '#2ca448'], ['Pink (Power)', '#f470b8'], ['Purple (Ghost)', '#8a40d0']
];
// Salem's own words for each team, shown in yellow when "Team" is clicked (like the job names), until a click elsewhere.
const UMIRO_TEAM_HELP = [
	'No Team: unaffected by Teams. Deals Normal Dmg against Onyx; and Double Dmg against both Pink & Purple Teams.',
	'Onyx Team: Has Quadruple Times the Defense, & MagicalDefense against any of the other Teams. Onyx Team is also immune from all range attacks except from range attacks from PinkTeam and No Teams. Onyx TeamFolk have regular def against No Teams ppl and no defense from range attacks from PinkTeam. Onyx TeamFolk have quadruple times the defense and magical defense like normal against PinkTeam and PurpleTeam. Just also immune from rangeAttacks in general; except; from PinkTeam. Onyx can also deal double the range dmg on Pink (but regular physical and magical dmg on Pink). Onyx can also deal double the phyisical dmg on Purple (but regular range and magical on purple).',
	'Fire Team: Deals Two Times the Dmg on Earth Team. Also deals an extra 20% in Physical Damage and another 10% for Fire Attacks and/or Fire infused Weapons and/or Fire-Characterized-Spells in general.',
	'Water Team: Deals Two Times the Dmg on Fire Team. General HP & SP Recovery is doubled. Deals an extra 10% in Magical Damage and/or another 5% for Water Attacks and/or Water infused Weapons and/or Water-Characterized-Spells. BlueTeam (waterTeam) is also immune from any Magical Damage that comes from Purple Team (but not any physical or range attacks that come from PurpleTeam).',
	'Gold Team: Deals Two Times the Dmg on Blue Team. Heals and SP Heals (Recovery Items or spells that heal or regenerate SP) are doubled. Casting healing spells on self or others, is doubled. GoldTeam has a Speed Stats thats increased by a bonus of 15% after all speed got tallied. Walking Speed is Doubled; in general. Also deals an extra 5% in Physical Damage and another 5% for Lightning Attacks and/or Lightning infused Weapons and/or Lightning-Characterized-Spells in general.',
	'Earth Team: Deals Two Times the Dmg on Gold Team. Green Team also Deals 30% extra dmg per Range Attack and another 20% for Ranged Earth Attacks or Ranged Earth infused Weapons (like earth-typed-arrows) in general. (physical and magical earth spells do not get a boost in dmg from earthTeam). Earth Team ppl also have Twice the HP and Half the total SP. HP Regeneration is 4x but SP recovery is half the speed. Earth Team is able to deal 10x the magical dmg in earth-type-spells, if they walk around with zero gear and zero weapons.',
	'PinkTeam: Deals Double physical and range dmg on every team except purple team. (becomes quadruple damage if a weather event is happening anywhere on the same field they are at (except for purple team)). Pink Team deals normal dmg against PurpleTeam. Pink Team Is immune to greenTeams and purpleTeams Magic. Cannot be healed by others (only by self or by potions). Gets Hurt when healed by others. (doesnt get hurt when healing themselves). Deals half the magical damage against PurpleTeam. PinkTeam deals zero physical & range dmg against NoTeams. (Can deal regular magic dmg on NoTeams).',
	'GhostTeam (PurpleTeam): deals triple the magical damage on every team except noTeams. 5x the magical dmg on pinkTeam. Has Two Times the Max SP. and no matter how much MagicalDefense they have or are wearing; its always 0. Magical Attacks have no effect and deal 0dmg on BlueTeam. PhysicalAttacks have no effect and deal 0dmg on RedTeam (But magical attacks and range does deal dmg). and Range Attacks have no effect and deal 0 dmg on GoldTeam (but physical attacks and magic does deal dmg). PurpleTeam takes regular physical range and magical damage from NoTeams.'
];
// Each team's words in the explanation (Salem, 2026-12-28, MiniPatchOneMore I): No Team in the window's platinum; Onyx white with a
// black border; Fire in Loki's red (dark at the bottom to bright at the top); Water in Athena's blue to sky blue; Gold in umiRadio's
// WoE gold; Earth light green to green to dark green; Pink rose to magenta; Ghost light purple to purple.
const UMIRO_GRAD = (g) => 'background-image:' + g + ';-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent;';
const UMIRO_TEAM_TEXT = [
	UMIRO_GRAD('linear-gradient(45deg,#9aa0a6 0%,#c9ced4 25%,#eef1f4 50%,#ffffff 60%,#d5d9de 80%,#aeb3b8 100%)'),
	'color:#fff;-webkit-text-stroke:0.6px #000;paint-order:stroke fill;text-shadow:0 0 1px #000,0 0 1px #000;',
	UMIRO_GRAD('linear-gradient(to top,#7a0000,#ff2b2b)'),
	UMIRO_GRAD('linear-gradient(to top,#1e90ff,#bfe3ff)'),
	UMIRO_GRAD('linear-gradient(45deg,#8a5a00 0%,#c99700 22%,#ffd84d 48%,#fff3b0 62%,#f5c400 80%,#b07d00 100%)'),
	UMIRO_GRAD('linear-gradient(to bottom,#bbf7d0,#22c55e,#15803d)'),
	UMIRO_GRAD('linear-gradient(to right,#ff6fa1,#ff00ff)'),
	UMIRO_GRAD('linear-gradient(to right,#e9d5ff,#9333ea)'),
];
function umiroLook(team, tone) {
	if (!team && !(tone >= 0)) return 0;
	return 100 + team * 19 + (tone >= 0 ? tone : 18);
}
// The tone (0 to 11) a body palette carries, or -1 (skin-palettes.mjs lookParts).
function umiroToneOf(pal) {
	if (!(pal >= 100 && pal <= 251)) return -1;
	const idx = (pal - 100) % 19;
	return idx === 18 ? -1 : idx;
}
// The preview's body palette from the chosen tone (humans only) and team (Salem's Server only).
function umiroApplyLook(model) {
	const doram = model.entity.job === UMIRO_DORAM;
	model.entity.bodypalette = umiroLook(umiroIsSalem() ? (window.__umiroTeam | 0) : 0, doram ? -1 : window.__umiroSkin);
}
function umiroAddTeamPicker(root, model) {
	if (!umiroIsSalem() || root.querySelector('#umiro_team')) return;
	window.__umiroTeam = 0;
	const box = document.createElement('div');
	box.id = 'umiro_team';
	// Above the character, in the space under the gender buttons (Salem's red circle), in the creation window's own coordinates.
	box.style.cssText = 'position:absolute;left:430px;top:98px;width:150px;z-index:5;font:bold 12px Arial,sans-serif;color:#333;display:flex;align-items:center;gap:4px;';
	const word = document.createElement('span');
	word.textContent = 'Team:';
	word.title = 'What each team does';
	word.setAttribute('role', 'button');
	word.setAttribute('tabindex', '0');
	word.dataset.umiroTeamHelp = '1';
	word.style.cssText = 'cursor:help;text-decoration:underline dotted;';
	const dot = document.createElement('span');
	dot.style.cssText = 'display:inline-block;width:10px;height:10px;border-radius:50%;border:1px solid #9ca3af;flex:none;';
	// Salem (2026-12-28, minatureModifications): the browser's own dropdown closed at once (the creation window puts the focus back in
	// the name box on every click), so the team list is the window's own: a button that opens a list of the eight teams, which stays
	// open until a team is picked or a click lands elsewhere. A hidden <select> keeps the value (and lets scripts set it).
	const sel = document.createElement('select');
	sel.setAttribute('aria-hidden', 'true');
	sel.tabIndex = -1;
	sel.style.display = 'none';
	UMIRO_TEAMS.forEach(([label], i) => { const o = document.createElement('option'); o.value = String(i); o.textContent = label; sel.appendChild(o); });
	const pickBox = document.createElement('div');
	pickBox.style.cssText = 'position:relative;flex:1;min-width:0;';
	const btn = document.createElement('button');
	btn.type = 'button';
	btn.className = 'umiro-team-button';
	btn.setAttribute('aria-label', 'Team');
	btn.setAttribute('aria-haspopup', 'listbox');
	btn.setAttribute('aria-expanded', 'false');
	btn.style.cssText = 'width:112px;display:flex;justify-content:space-between;align-items:center;font:12px Arial,sans-serif;padding:1px 4px;border:1px solid #9ca3af;' +
		'border-radius:2px;background:#fff;color:#111;cursor:pointer;text-align:left;touch-action:manipulation;';
	const btnText = document.createElement('span');
	btnText.style.cssText = 'overflow:hidden;white-space:nowrap;text-overflow:ellipsis;';
	const caret = document.createElement('span');
	caret.textContent = '\u25be';
	caret.style.cssText = 'margin-left:4px;flex:none;';
	btn.appendChild(btnText); btn.appendChild(caret);
	const list = document.createElement('div');
	list.className = 'umiro-team-list';
	list.setAttribute('role', 'listbox');
	list.style.cssText = 'display:none;position:absolute;left:0;top:100%;width:132px;z-index:40;background:#fff;border:1px solid #6b7280;border-radius:2px;' +
		'box-shadow:0 2px 6px rgba(0,0,0,.35);padding:2px 0;';
	const options = UMIRO_TEAMS.map(([label, colour], i) => {
		const o = document.createElement('button');
		o.type = 'button';
		o.setAttribute('role', 'option');
		o.dataset.umiroTeam = String(i);
		o.style.cssText = 'display:flex;align-items:center;gap:5px;width:100%;padding:3px 6px;border:0;background:transparent;color:#111;font:12px Arial,sans-serif;' +
			'text-align:left;cursor:pointer;touch-action:manipulation;';
		const sw = document.createElement('span');
		sw.style.cssText = 'display:inline-block;width:10px;height:10px;border-radius:50%;border:1px solid #9ca3af;flex:none;background:' + (colour || 'transparent') + ';';
		const tx = document.createElement('span');
		tx.textContent = label;
		o.appendChild(sw); o.appendChild(tx);
		o.addEventListener('mouseenter', () => { o.style.background = '#e5e7eb'; });
		o.addEventListener('mouseleave', () => { o.style.background = 'transparent'; });
		list.appendChild(o);
		return o;
	});
	pickBox.appendChild(btn); pickBox.appendChild(list);
	const show = () => {
		const t = window.__umiroTeam | 0;
		dot.style.background = UMIRO_TEAMS[t][1] || 'transparent';
		btnText.textContent = UMIRO_TEAMS[t][0];
		options.forEach((o, i) => { o.setAttribute('aria-selected', i === t ? 'true' : 'false'); o.style.fontWeight = i === t ? 'bold' : 'normal'; });
	};
	const setTeam = (t) => { sel.value = String(t); window.__umiroTeam = t | 0; show(); umiroApplyLook(model); };
	const openList = (on) => { list.style.display = on ? 'block' : 'none'; btn.setAttribute('aria-expanded', on ? 'true' : 'false'); };
	// Every press inside stays inside: the creation window never sees it (so it can't take the focus or close the list).
	[btn, list].forEach((el) => ['mousedown', 'pointerdown', 'touchstart', 'mouseup', 'pointerup'].forEach((t) => el.addEventListener(t, (e) => e.stopPropagation())));
	btn.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); openList(list.style.display === 'none'); });
	options.forEach((o, i) => o.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); setTeam(i); openList(false); }));
	sel.addEventListener('change', () => { window.__umiroTeam = Number(sel.value) | 0; show(); umiroApplyLook(model); });
	// The explanation: yellow, like the job names, until a click anywhere else.
	let tip = null;
	const hide = () => { if (tip) tip.style.display = 'none'; };
	const open = (e) => {
		e.stopPropagation();
		const host = root.querySelector('#charcreate_v4') || root;
		if (!tip) {
			tip = document.createElement('div');
			tip.className = 'umiro-team-tip';
			// Salem (2026-12-28, MiniPatchOneMore I): the window's bright-gray platinum text (~~yellow~~), and each team in its own colours.
			tip.style.cssText = 'position:absolute;left:14px;top:30px;width:396px;max-height:370px;overflow:auto;z-index:30;padding:6px 8px;background:#1f2937;color:#e5e7eb;' +
				'font:12px/1.4 Arial,sans-serif;border:1px solid #c9ced4;border-radius:3px;text-align:left;';
			tip.innerHTML = '<div style="font-weight:bold;margin-bottom:4px;' + UMIRO_TEAM_TEXT[0] + '">Teams (Salem&#39;s Server)</div>' +
				UMIRO_TEAM_HELP.map((t, i) => '<p data-umiro-team-text="' + i + '" style="margin:0 0 5px;' + (UMIRO_TEAM_TEXT[i] || UMIRO_TEAM_TEXT[0]) + '">- ' + t.replace(/&/g, '&amp;').replace(/</g, '&lt;') + '</p>').join('');
			tip.addEventListener('mousedown', (ev) => ev.stopPropagation());
			tip.addEventListener('click', (ev) => ev.stopPropagation());
			host.appendChild(tip);
		}
		tip.style.display = 'block';
	};
	word.addEventListener('mousedown', (e) => e.stopPropagation());
	word.addEventListener('click', open);
	word.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') open(e); });
	const away = (e) => {
		if (!box.isConnected) { document.removeEventListener('pointerdown', away, true); return; }
		const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
		if (tip && !path.includes(tip) && !path.includes(word)) hide();
		if (!path.includes(pickBox)) openList(false); // a click elsewhere closes the team list
	};
	document.addEventListener('pointerdown', away, true);
	box.appendChild(word); box.appendChild(dot); box.appendChild(pickBox); box.appendChild(sel);
	(root.querySelector('#charcreate_v4') || root).appendChild(box);
	show();
}
// The world the game page was opened for (umiro.html?world=...): the tone is written to the new character on that world.
function umiroWorld() {
	try { const m = /[?&]world=(odin|loki|salem|odinre|aro|scholah)(&|$)/.exec(window.location.search); return m ? m[1] : null; } catch (e) { return null; }
}
// Salem's Server and its copies, aRO and ScholahRO (2026-12-31): Teams and Salem's rules.
function umiroIsSalem() { const w = umiroWorld(); return w === 'salem' || w === 'aro' || w === 'scholah'; }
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
// MinorPatchUpdate (Salem, 2026-12-31, F): the Hair Style grid shows 3 rows of 4 at a time (~~all 6 rows~~) with a next-page arrow
// beside its third row (Salem's red circle); the races sit under it, where rows 4 to 6 were, 4 to a row and 3 rows to a page, with
// their own next-page arrow (Salem's brown circle); what the picked race does is written under the name box (Salem's pink circle),
// where it has room to be read. Ghost comes last (after the light blue). Picking Ghost no longer opens the store: without a
// unionToken on uminion.com the Create button reads "costs 1-unionToken.", and pressing it asks first (umiroGhostAsk).
const UMIRO_PAGE = 12;                 // races and hair styles per page (3 rows of 4)
const UMIRO_HAIR_ROWS = 3;             // hair style rows per page
const UMIRO_GHOST_MAKE = 'costs 1-unionToken.';
const UMIRO_GHOST_ASK = 'Ghost Race costs 1 unionToken to unlock (for its lvl 10 Cloak), and you have none on uminion.com. The store to topUp opens next to the game. (Ghost Race is the only Race that costs any unionTokens.)';
const UMIRO_GHOST_YES = "Let's Go Ghost!";
const UMIRO_GHOST_NO = "Let's Check Out Something Else";
function umiroArrow(label, title) {
	const b = document.createElement('button');
	b.type = 'button';
	b.textContent = label;
	b.title = title;
	b.setAttribute('aria-label', title);
	b.style.cssText = 'position:absolute;width:22px;height:22px;padding:0;border:1px solid #9ca3af;border-radius:3px;background:#fff;color:#374151;' +
		'font:bold 12px/20px Arial,sans-serif;text-align:center;cursor:pointer;touch-action:manipulation;z-index:6;';
	b.addEventListener('mousedown', (e) => e.stopPropagation());
	return b;
}
function umiroAddHairPages(root) {
	const setting = root.querySelector('#hair_setting');
	if (!setting || setting.querySelector('.umiro-hair-next')) return null;
	let page = 0;
	const arrow = umiroArrow('\u25B6', 'More hair styles');
	arrow.className = 'umiro-hair-next';
	arrow.dataset.umiroHairNext = '1';
	// Beside the third row (rows start 12 + 10 px down, 37 px each, 4 columns of 36 px from 8 px; CharCreatev4.css)
	arrow.style.left = '154px';
	arrow.style.top = (22 + 37 * (UMIRO_HAIR_ROWS - 1) + 8) + 'px';
	const active = () => [...root.querySelectorAll('.hair-style')].find((h) => getComputedStyle(h).display !== 'none') || null;
	const show = () => {
		const now = active();
		const more = !!(now && [...now.querySelectorAll('.hairstyle_row')].slice(UMIRO_HAIR_ROWS).some((r) => r.querySelector('input')));
		if (!more) page = 0; // a Doram's 6 styles fit on one page
		root.querySelectorAll('.hair-style').forEach((h) => h.querySelectorAll('.hairstyle_row').forEach((row, i) => {
			row.style.display = Math.floor(i / UMIRO_HAIR_ROWS) === page ? '' : 'none';
		}));
		arrow.style.display = more ? '' : 'none';
		arrow.textContent = page ? '\u25C0' : '\u25B6';
		arrow.title = page ? 'Back to the first hair styles' : 'More hair styles';
		arrow.dataset.umiroPage = String(page);
	};
	arrow.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); page = page ? 0 : 1; show(); });
	setting.appendChild(arrow);
	show();
	return show;
}
function umiroAddSkinPicker(root, model) {
	if (!umiroWorld() || root.querySelector('#umiro_skin')) return;
	umiroAddJobNames(root);
	window.__umiroSkin = -1;
	window.__umiroGhostPaid = false;
	const races = umiroHasRaces(); // every umiRO world (Athena's: three as colours until Chapter 7, Episode 1)
	const host = root.querySelector('#charcreate_v4') || root;
	const setting = root.querySelector('#hair_setting');
	const box = document.createElement('div');
	box.id = 'umiro_skin';
	box.setAttribute('role', 'radiogroup');
	box.setAttribute('aria-label', 'Race');
	// Under the first three Hair Style rows, in #hair_setting's own coordinates (row 4 started at 12 + 10 + 3 x 37 px).
	box.style.cssText = setting
		? 'position:absolute;left:8px;top:' + (22 + 37 * UMIRO_HAIR_ROWS) + 'px;width:172px;z-index:5;font:bold 11px Arial,sans-serif;color:#333;'
		: 'position:absolute;left:430px;top:290px;width:172px;z-index:5;font:bold 11px Arial,sans-serif;color:#333;';
	const title = document.createElement('div');
	title.textContent = 'Race:';
	title.style.cssText = 'margin:0 0 1px 2px;line-height:12px;height:12px;';
	box.appendChild(title);
	const grid = document.createElement('div');
	grid.style.cssText = 'display:grid;grid-template-columns:repeat(4,36px);grid-auto-rows:32px;width:144px;';
	box.appendChild(grid);
	const next = umiroArrow('\u25B6', 'More races');
	next.dataset.umiroRaceNext = '1';
	next.style.left = '146px';
	next.style.top = (13 + 32 * 2 + 5) + 'px';
	box.appendChild(next);
	// What the picked race does, under the name box (Salem's pink circle).
	const about = document.createElement('div');
	about.id = 'umiro_race_about';
	about.setAttribute('aria-live', 'polite');
	about.style.cssText = 'position:absolute;left:424px;top:290px;width:172px;max-height:86px;overflow:auto;z-index:5;font:11px/1.3 Arial,sans-serif;color:#333;text-align:left;';
	const aboutName = document.createElement('div');
	aboutName.dataset.umiroRaceName = '1';
	aboutName.style.cssText = 'font-weight:bold;';
	const aboutText = document.createElement('div');
	aboutText.dataset.umiroRaceText = '1';
	aboutText.style.cssText = 'white-space:pre-line;';
	const aboutNote = document.createElement('div');
	aboutNote.dataset.umiroRaceNote = '1';
	aboutNote.style.cssText = 'margin-top:2px;color:#7c2d12;font-weight:bold;';
	about.appendChild(aboutName); about.appendChild(aboutText); about.appendChild(aboutNote);
	const say = (name, text, note) => { aboutName.textContent = name; aboutText.textContent = text || ''; aboutNote.textContent = note || ''; };
	const buttons = [];
	let page = 0;
	// The Create button: "costs 1-unionToken." while Ghost is picked and no unionToken waits on uminion.com.
	const make = () => root.querySelector('.make');
	const makeText = (ghostUnpaid) => {
		const m = make();
		if (!m) return;
		// E.16 (Salem, 2026-12-31): roBrowser writes "Create" on the button after this screen is set up, so the button's own words are
		// kept only when Ghost's price goes on, and put back only when it comes off (~~kept at the first call, before "Create" was there,
		// so a later race left the button empty~~).
		if (ghostUnpaid) {
			if (m.dataset.umiroGhostCost !== '1') m.dataset.umiroText = m.textContent;
			m.textContent = UMIRO_GHOST_MAKE;
			m.dataset.umiroGhostCost = '1';
		} else if (m.dataset.umiroGhostCost === '1') {
			m.textContent = m.dataset.umiroText || 'Create';
			m.dataset.umiroGhostCost = '';
		}
	};
	let poll = null;
	const stopPoll = () => { if (poll) { clearInterval(poll); poll = null; } };
	const ghostPicked = () => window.__umiroSkin === UMIRO_RACE_GHOST && model.entity.job !== UMIRO_DORAM;
	// Asks uminion.com how many unionTokens wait there, and shows the answer (Create button and the words under the name box).
	const ghostCheck = () => fetch('/api/uniontokens', { credentials: 'same-origin', cache: 'no-store' })
		.then((r) => (r.ok ? r.json() : null))
		.then((j) => {
			const balance = j && Number.isInteger(j.balance) ? j.balance : null;
			if (!ghostPicked()) return balance;
			window.__umiroGhostPaid = balance !== null && balance >= 1;
			makeText(!window.__umiroGhostPaid);
			if (window.__umiroGhostPaid) {
				stopPoll();
				say('Race: Ghost', UMIRO_SKIN_TONES[UMIRO_RACE_GHOST][4], '1 of your ' + balance + ' unionTokens on uminion.com is used when this character is made.');
			} else {
				say('Race: Ghost', UMIRO_SKIN_TONES[UMIRO_RACE_GHOST][4], balance === null
					? 'Ghost costs 1 unionToken. uminion.com did not answer just now; press "' + UMIRO_GHOST_MAKE + '" to try again.'
					: 'Ghost costs 1 unionToken, and you have none on uminion.com yet.');
				if (!poll) poll = setInterval(() => { if (!box.isConnected || !ghostPicked()) { stopPoll(); return; } ghostCheck(); }, 5000);
			}
			return balance;
		})
		.catch(() => null);
	window.__umiroGhostCheck = ghostCheck;
	// The question before the store opens (Salem: two buttons, "Let's Go Ghost!" opens the store, the other closes the question).
	let ask = null;
	const closeAsk = () => { if (ask) { ask.remove(); ask = null; } };
	const ghostAsk = () => {
		closeAsk();
		ask = document.createElement('div');
		ask.className = 'umiro-ghost-ask';
		ask.setAttribute('role', 'dialog');
		ask.setAttribute('aria-modal', 'true');
		ask.style.cssText = 'position:absolute;left:0;top:0;width:794px;height:422px;z-index:60;background:rgba(15,23,42,.55);display:flex;align-items:center;justify-content:center;';
		const panel = document.createElement('div');
		panel.style.cssText = 'width:360px;padding:14px 16px;background:#1f2937;color:#e5e7eb;border:1px solid #c9ced4;border-radius:6px;font:13px/1.45 Arial,sans-serif;text-align:left;box-shadow:0 6px 24px rgba(0,0,0,.5);';
		const words = document.createElement('p');
		words.dataset.umiroGhostAsk = '1';
		words.style.cssText = 'margin:0 0 12px;';
		words.textContent = UMIRO_GHOST_ASK;
		const row = document.createElement('div');
		row.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;';
		const btn = (text, primary) => {
			const b = document.createElement('button');
			b.type = 'button';
			b.textContent = text;
			b.style.cssText = 'padding:6px 10px;border-radius:4px;font:bold 12px Arial,sans-serif;cursor:pointer;touch-action:manipulation;' +
				(primary ? 'background:linear-gradient(to right,#e9d5ff,#9333ea);color:#111;border:1px solid #9333ea;' : 'background:transparent;color:#e5e7eb;border:1px solid #9ca3af;');
			return b;
		};
		const yes = btn(UMIRO_GHOST_YES, true);
		yes.dataset.umiroGhostYes = '1';
		const no = btn(UMIRO_GHOST_NO, false);
		no.dataset.umiroGhostNo = '1';
		yes.addEventListener('click', (e) => {
			e.stopPropagation();
			closeAsk();
			if (window.umiroBridge && window.umiroBridge.buyTokens) window.umiroBridge.buyTokens(1);
			aboutNote.textContent = 'The store is open next to the game. Once your unionToken is in, press Create to make your Ghost.';
			if (!poll) poll = setInterval(() => { if (!box.isConnected || !ghostPicked()) { stopPoll(); return; } ghostCheck(); }, 5000);
		});
		no.addEventListener('click', (e) => { e.stopPropagation(); closeAsk(); });
		[ask, panel].forEach((el) => ['mousedown', 'pointerdown', 'touchstart', 'click'].forEach((t) => el.addEventListener(t, (e) => e.stopPropagation())));
		row.appendChild(no); row.appendChild(yes);
		panel.appendChild(words); panel.appendChild(row);
		ask.appendChild(panel);
		host.appendChild(ask);
	};
	// The Create button runs this first (CharCreateCommon.js create(), below): Ghost with no unionToken asks instead of making.
	window.__umiroGhostGate = () => {
		if (!box.isConnected || !ghostPicked() || window.__umiroGhostPaid) return true;
		ghostCheck().then((balance) => {
			if (balance !== null && balance >= 1 && ghostPicked()) { const m = make(); if (m) m.click(); }
			else if (ghostPicked()) ghostAsk();
		});
		return false;
	};
	// The races in the order they show: everyone but Ghost, then Ghost last (Salem: "after the light blue").
	const layout = () => {
		const shown = buttons.filter((b) => umiroRaceOffered(Number(b.dataset.umiroSkin)));
		const pages = Math.max(1, Math.ceil(shown.length / UMIRO_PAGE));
		if (page >= pages) page = 0;
		buttons.forEach((b) => { b.style.display = 'none'; });
		shown.forEach((b, i) => { if (Math.floor(i / UMIRO_PAGE) === page) b.style.display = ''; });
		next.style.display = pages > 1 ? '' : 'none';
		next.textContent = page ? '\u25C0' : '\u25B6';
		next.title = page ? 'Back to the first races' : 'More races';
		next.dataset.umiroPage = String(page);
	};
	next.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); page = page ? 0 : 1; layout(); });
	const pick = (tone) => {
		if (!races) { window.__umiroSkin = -1; umiroApplyLook(model); return; }
		if (tone === UMIRO_RACE_GHOST) {
			const ghostOffered = umiroRaceOffer().ghost !== undefined ? umiroRaceOffer().ghost > 0 : umiroRaceOffer().powers;
			if (!ghostOffered) { say('Race: Ghost', 'Ghost opens with the powers of the races.'); return; }
		} else if (!umiroRaceOffered(tone)) tone = UMIRO_SKIN_DEFAULT; // not offered on this world (yet)
		window.__umiroSkin = tone;
		umiroApplyLook(model);
		buttons.forEach((b) => {
			const on = Number(b.dataset.umiroSkin) === tone;
			b.style.boxShadow = on ? '0 0 0 2px #ffffff, 0 0 0 3px #6b7280' : 'none';
			b.setAttribute('aria-checked', on ? 'true' : 'false');
		});
		if (tone === UMIRO_RACE_GHOST) {
			// MinorPatchUpdate: ~~the store opened as soon as Ghost was clicked~~; now the Create button says what Ghost costs.
			say('Race: Ghost', UMIRO_SKIN_TONES[UMIRO_RACE_GHOST][4], 'Checking your unionTokens on uminion.com...');
			ghostCheck();
			return;
		}
		window.__umiroGhostPaid = false;
		stopPoll();
		makeText(false);
		say('Race: ' + umiroRaceName(tone), umiroRaceAbout(tone));
	};
	const add = (tone, label, color, locked, about) => {
		const b = document.createElement('button');
		b.type = 'button';
		b.title = label + (about ? ': ' + about : '');
		b.setAttribute('role', 'radio');
		b.setAttribute('aria-label', label);
		b.dataset.umiroSkin = String(tone);
		b.style.cssText = 'width:26px;height:26px;margin:3px 5px;padding:0;border:1px solid #9ca3af;border-radius:2px;cursor:pointer;touch-action:manipulation;' +
			(color ? 'background:' + color + ';' : 'background:linear-gradient(135deg,#e5e7eb 50%,#9ca3af 50%);');
		if (locked) { // a small padlock on the square
			b.dataset.umiroLocked = '1';
			b.style.position = 'relative';
			b.innerHTML = '<span style="position:absolute;right:-3px;bottom:-4px;font:9px/1 Arial,sans-serif;">\u{1F512}</span>';
		}
		b.addEventListener('mousedown', (e) => { e.stopPropagation(); });
		b.addEventListener('click', (e) => { e.stopPropagation(); pick(tone); });
		buttons.push(b);
		grid.appendChild(b);
	};
	if (races) {
		UMIRO_SKIN_TONES.forEach(([label, color, hidden, locked, about], i) => { if (!hidden && i !== UMIRO_RACE_GHOST) add(i, label, color, locked, about); });
		const g = UMIRO_SKIN_TONES[UMIRO_RACE_GHOST];
		add(UMIRO_RACE_GHOST, g[0], g[1], g[3], g[4]);
	} else { box.style.display = 'none'; about.style.display = 'none'; }
	// Only the races this world offers show; Athena's names and words say they are colours until Chapter 7, Episode 1.
	const offer = () => {
		buttons.forEach((b) => {
			const t = Number(b.dataset.umiroSkin);
			b.title = umiroRaceName(t) + ': ' + umiroRaceAbout(t);
			b.setAttribute('aria-label', umiroRaceName(t));
		});
		layout();
	};
	offer();
	try {
		fetch('/umiro/api/races?world=' + encodeURIComponent(umiroWorld()), { credentials: 'same-origin' }).then((r) => r.ok ? r.json() : null).then((j) => {
			if (!j || !Array.isArray(j.races)) return;
			window.__umiroRaceOffer = { races: j.races, powers: !!j.powers, ghost: Number(j.ghost) || 0 };
			offer();
			pick(window.__umiroSkin >= 0 && (umiroRaceOffered(window.__umiroSkin) || window.__umiroSkin === UMIRO_RACE_GHOST) ? window.__umiroSkin : UMIRO_SKIN_DEFAULT);
		}).catch(() => {});
	} catch (e) { /* the list above stays */ }
	(setting || host).appendChild(box);
	host.appendChild(about);
	const hairPages = umiroAddHairPages(root);
	umiroAddTeamPicker(root, model); // Salem's Server only (Teams, 2026-12-28)
	pick(UMIRO_SKIN_DEFAULT);
	window.__umiroSkinReady = true;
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
	// Humans only: a Doram has neither the skin tones nor Onyx (and keeps its own colours); it can still pick a team on Salem's Server.
	let wasDoram = null;
	const raceWatch = setInterval(() => {
		if (!box.isConnected) { clearInterval(raceWatch); return; }
		const doram = model.entity.job === UMIRO_DORAM;
		if (doram === wasDoram) return;
		wasDoram = doram;
		box.style.display = doram || !races ? 'none' : '';
		about.style.display = doram || !races ? 'none' : ''; // MinorPatchUpdate: the race's words go with the races
		if (onyx) onyx.style.display = doram ? 'none' : '';
		if (hairPages) hairPages(); // a Doram's styles fit on one page
		if (doram) {
			umiroApplyLook(model); // a Doram keeps its own skin, and a team on Salem's Server
			if (model.entity.headpalette === UMIRO_ONYX) model.entity.headpalette = 0;
			makeText(false); // a Doram has no race, so Create is Create
		} else {
			pick(window.__umiroSkin >= 0 ? window.__umiroSkin : UMIRO_SKIN_DEFAULT);
		}
	}, 200);
	// MinorPatchUpdate: switching between male and female (or human and Doram) shows another set of hair styles: same page, or the
	// first page where that set has only one.
	let hairSet = null;
	const hairWatch = setInterval(() => {
		if (!box.isConnected) { clearInterval(hairWatch); return; }
		const now = [...root.querySelectorAll('.hair-style')].find((h) => getComputedStyle(h).display !== 'none');
		const id = now ? now.id : null;
		if (id !== hairSet) { hairSet = id; if (hairPages) hairPages(); }
	}, 200);
}
`;

// Only when run as a program (tests import PICKER to try it in a browser page).
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
// minatureModifications (Salem, 2026-12-28): Salem saw Caramel, Brown, Black, Golden yellow, Green and Blue still dye the clothes after
// the fix, while the tones never tried before (Purple, Pink) were right: the game page keeps every file it fetched (in the browser's
// own cache and roBrowser's stored copy, ResourceCache) for a day, so the palettes made by an earlier version stayed. umiRO's own
// palettes (bodies 100 to 203, Onyx hair 100, faces _s100 to _s111) now carry UMIRO_LOOKS_VERSION in their address and in roBrowser's
// cache name, so a new version is fetched once; raise it whenever skin-palettes.mjs changes what they look like. The game page's
// server (umiro-client.mjs) also sends them as no-cache from now on.
patch('src/Core/FileManager.js', [
  ['		const namespace = FileManager.getCacheNamespace();\n		const normalizedPath = ResourceCache.normalizePath(filename);\n',
   '		// umiRO: its own palettes are fetched again for each UMIRO_LOOKS_VERSION (umiro/client/robrowser/patch-skin-tone.mjs)\n' +
   '		const umiroLooks = /_(?:1\\d\\d|2[0-4]\\d|25[01]|s1\\d\\d)\\.pal$/i.test(filename);\n' +
   '		if (umiroLooks) url += (url.indexOf(\'?\') < 0 ? \'?\' : \'&\') + \'umiro-looks=' + UMIRO_LOOKS_VERSION + '\';\n' +
   '		const namespace = FileManager.getCacheNamespace() + (umiroLooks ? \'|umiro-looks-' + UMIRO_LOOKS_VERSION + '\' : \'\');\n' +
   '		const normalizedPath = ResourceCache.normalizePath(filename);\n'],
]);

patch('src/UI/Components/CharCreate/CharCreateCommon.js', [
  ['export function createCharCreate(config) {', PICKER + '\nexport function createCharCreate(config) {'],
  ['	Component.init = function init() {\n		const root = this.getRoot();\n',
   '	Component.init = function init() {\n		const root = this.getRoot();\n		if (hasRace) umiroAddSkinPicker(root, _model); // umiRO: skin tones and job names (every world)\n'],
  ['				_race = \'human\';\n				_gender = \'male\';\n				updateRace();\n				cleanup();\n',
   '				_race = \'human\';\n				_gender = \'male\';\n				updateRace();\n				cleanup();\n				// umiRO (Salem, CCC.2): female first\n				updateCharacterGenericGrid(\'gender\', 0)();\n				const umiroFemale = root.querySelector(\'#female\');\n				if (umiroFemale) umiroFemale.checked = true;\n'],
  ['			if (_model.entity.job === RACE.DORAM && !isDoramMakeable()) {\n				return;\n			}\n',
   '			if (_model.entity.job === RACE.DORAM && !isDoramMakeable()) {\n				return;\n			}\n			// umiRO (MinorPatchUpdate): Ghost with no unionToken on uminion.com asks first (patch-skin-tone.mjs umiroAddSkinPicker)\n			if (umiroWorld() && typeof window.__umiroGhostGate === \'function\' && !window.__umiroGhostGate()) {\n				return;\n			}\n			// umiRO: the tone goes to the portal once the server has made the character (CharEngine.onCreationSuccess).\n			// (Teams on Salem\'s Server: the team too, and a Doram with a team; tone null = the class\'s own skin.)\n			window.__umiroSkinPending = umiroWorld() && ((umiroHasRaces() && window.__umiroSkin >= 0 && _model.entity.job !== RACE.DORAM) || (umiroIsSalem() && window.__umiroTeam > 0)) ? { name: charname, tone: umiroHasRaces() && _model.entity.job !== RACE.DORAM && window.__umiroSkin >= 0 ? window.__umiroSkin : null, team: umiroIsSalem() ? (window.__umiroTeam | 0) : 0, world: umiroWorld() } : null;\n'],
  // Salem (2026-12-28, MiniPatchOneMore C, G): turning the preview left past two full turns made the character disappear for good:
  // roBrowser counted the direction down without end, and the drawing code can't draw below -8. Kept between 0 and 7 now.
  ['				_model.entity.direction += value;\n',
   '				_model.entity.direction = (((_model.entity.direction + value) % 8) + 8) % 8; // umiRO: always 0 to 7\n'],
  ['					_model.entity.direction = _model.entity.direction + 1;\n',
   '					_model.entity.direction = (_model.entity.direction + 1) % 8; // umiRO: always 0 to 7\n'],
  ['					_model.entity.direction = _model.entity.direction - 1;\n',
   '					_model.entity.direction = (_model.entity.direction + 7) % 8; // umiRO: always 0 to 7\n'],
  // MiniPatchOneMore E: the window opening sets the preview character afresh, so the chosen look (LeaveMeAlone first) goes on again
  // (~~the character showed its class's own pale colours until a square was clicked~~).
  ['				headpalette: 0,\n				action: 0,\n				direction: 4\n			});\n',
   '				headpalette: 0,\n				action: 0,\n				direction: 4\n			});\n			if (umiroWorld() && window.__umiroSkinReady) { umiroApplyLook(_model); setTimeout(() => umiroApplyLook(_model), 400); }\n'],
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

	// umiRO: a human with a race (body palette 100 to 251: 100 + team x 19 + race, race 18 = none) has its colour on the face too
	const umiroIdx = this._bodypalette >= 100 && this._bodypalette <= 251 ? (this._bodypalette - 100) % 19 : 18;
	const umiroSkin = umiroIdx < 18 && !DB.isDoram(this._job) ? 100 + umiroIdx : 0;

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
		body: JSON.stringify({ world: pending.world, name: pending.name, tone: pending.tone, team: pending.team | 0 })
	})
		.then((res) => res.json().catch(() => null).then((out) => {
			// MiiiiniPatch: Ghost without a unionToken on uminion.com (it was spent elsewhere meanwhile): the character is made without a race,
			// and the umiRO window opens the store's checkout with the 1-token pack; Ghost can be bought later from Salem or the Exchanger.
			if (res.status === 402 && out && window.umiroBridge) {
				window.umiroBridge.toast((out.error || 'The Ghost race needs 1 unionToken.') + ' Your character was made without a race; pick one at the Union Mirror or buy Ghost later.');
				if (window.umiroBridge.buyTokens) window.umiroBridge.buyTokens(out.short || 1);
			}
			return res.ok ? out : null;
		}))
		.then((out) => {
			window.__umiroGhostPaid = false;
			if (out && out.clothesColor) pkt.charinfo.bodypalette = out.clothesColor;
		})
		.catch(() => {})
		.then(show);
}`],
]);
}
