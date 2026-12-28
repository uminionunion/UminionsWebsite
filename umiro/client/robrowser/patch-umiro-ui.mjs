// umiRO: Salem's changes to roBrowser's screens (2026-12-27, V4.01.01). Run by the client Dockerfile on roBrowser's source before it is
// built, after patch-uminion-login.mjs: node patch-umiro-ui.mjs /src. Every change is found by an exact piece of roBrowser's code; if
// roBrowser changes and a piece is missing, the build stops here instead of making a broken game.
//
//   1. Character screen: one click (or one tap on a phone) on an empty slot opens character creation. The old Windows game wanted a
//      double-click, so a single click only played the "selected" sound and nothing happened (Salem: "i heard a sound ... and nothing
//      happened").
//   2. Character screen: ~~two character slots per world~~ each world's own slots (part 7); the rest are hidden and can't be picked
//      with the arrow keys; the server allows the same (rathena/entrypoint.sh, chars_per_account). More slots, unlocked with unionTokens
//      or unionDollars, is a quest (README Quest 169).
//   3. Character screen's X, and the login box's X: leave the game and go back to the umiRO window's world list, with no "are you sure"
//      question (Salem: "it should just let me x out").
//   4. Login box: clicking the name or password box no longer empties it (that's why the password vanished when the browser's
//      "show password" eye was clicked); Sign Up and Replay are gone (Replay: a quest for game clips); the Korean picture behind it is
//      replaced by umiRO's own panel in English, with the world to play on at the top (switch worlds before pressing Login).
//   5. A message with only an OK button shows as the website's own toast (Salem: "it should all be toasts with similar color pallete
//      as my other toasts"), when the game runs inside the umiRO window. Yes/No questions stay in the game.
//   6. The game no longer asks the website for saved hotkeys (/userconfig/load), which umiRO doesn't run: hotkeys stay in the browser.
//   7. (V4.01.02) Character screen: each world's slots (Athena's 1, Loki's 1, Salem's 2) and one more, greyed out with "Locked" (BBB).
//   8. (V4.01.02) Loki's Server: the creation screen's name box says "Anonymous" and can't be typed in (BB).
//   9. (V4.01.02) Salem's Server: the red skull: names of skull holders always show, in red with ☠, and the attack cursor follows the rule.
//  10. (V4.01.02) No music requests until umiRO has music of its own (window.umiroNoMusic in play/umiro.html).
// The umiRO window side of 3, 4 and 5 is window.umiroBridge in play/umiro.html.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = process.argv[2] || '/src';
// umiRO: character slots per world. Salem (2026-12-27): "Athena should only have 1 slot. Loki's Server Should have 1. and Salem's Should
// have 2." The game servers enforce the same numbers (UMIRO_CHARS_PER_ACCOUNT in umiro/docker-compose.umiro.yml, read by
// rathena/entrypoint.sh as chars_per_account); change both together. More slots, unlocked with unionTokens or unionDollars, is a quest.
// ~~export const UMIRO_CHAR_SLOTS = 2;~~ (V4.01.01: two on every world)
export const UMIRO_CHAR_SLOTS = Object.freeze({ odin: 1, loki: 1, salem: 2, odinre: 1 }); // odinre: Athena's renewal server (OneeeMorePatchhh)

function patch(file, edits) {
  const p = path.join(root, file);
  let s = readFileSync(p, 'utf8');
  const crlf = s.includes('\r\n'); // roBrowser's files use Windows line ends; the pieces below are written with \n
  for (let [find, replace, all] of edits) {
    if (crlf) { find = find.replace(/\r?\n/g, '\r\n'); replace = replace.replace(/\r?\n/g, '\r\n'); }
    if (!s.includes(find)) { console.error(`[umiRO ui] ${file}: roBrowser changed, missing:\n${find}`); process.exit(1); }
    s = all ? s.split(find).join(replace) : s.replace(find, replace);
  }
  writeFileSync(p, s);
  console.log(`[umiRO ui] patched ${file}`);
}
function append(file, text) {
  const p = path.join(root, file);
  writeFileSync(p, `${readFileSync(p, 'utf8')}\n${text}\n`);
  console.log(`[umiRO ui] added to ${file}`);
}

// ---- 1, 2, 3: the character screen
patch('src/UI/Components/CharSelect/CharSelectCommon.js', [
  ["import DB from 'DB/DBManager.js';\n", `import DB from 'DB/DBManager.js';
// umiRO: character slots per world (umiro/client/robrowser/patch-umiro-ui.mjs; more is a quest, unlocked with unionTokens or unionDollars)
const UMIRO_SLOTS_BY_WORLD = ${JSON.stringify(UMIRO_CHAR_SLOTS)};
function umiroCharSlots() { return (window.umiroBridge && UMIRO_SLOTS_BY_WORLD[window.umiroBridge.worldId]) || 2; }
`],
  [`			if (gridLayout) {
				moveCursorTo(value);
			} else {`, `			if (gridLayout) {
				if (value >= umiroCharSlots()) {
					event.stopImmediatePropagation();
					return false;
				}
				moveCursorTo(value);
				// umiRO: one click (or tap) on an empty slot opens character creation; the old client wanted a double-click
				if (!_slots[value]) {
					create();
				}
			} else {`],
  [`	function cancel() {
		if (_disable_UI === false) {`, `	function cancel() {
		// umiRO: the X goes straight back to the umiRO window's world list, with no question
		if (_disable_UI === false && window.umiroBridge && window.umiroBridge.leave()) {
			stopCountdownInterval();
			return;
		}
		if (_disable_UI === false) {`],
  [`		const charCanvases = root.querySelectorAll('.char_canvas');
		const jobIcons = root.querySelectorAll('.job_icon');
`, `		const charCanvases = root.querySelectorAll('.char_canvas');
		const jobIcons = root.querySelectorAll('.job_icon');
		// umiRO: this world's slots (Athena's and Loki's 1, Salem's 2), and one more shown greyed out with "Locked" over it (Salem's BBB:
		// "the third character slot should still be here; but be locked"). More slots, unlocked with unionTokens or unionDollars, is a quest.
		charCanvases.forEach((card, n) => {
			card.style.display = n > umiroCharSlots() ? 'none' : '';
			card.classList.toggle('umiro-locked', n === umiroCharSlots());
			card.setAttribute('aria-disabled', n === umiroCharSlots() ? 'true' : 'false');
		});
		const umiroList = root.querySelector('.char_list');
		if (umiroList) umiroList.style.maxWidth = ((umiroCharSlots() + 1) * 165) + 'px';
`],
  [`	function moveCursorToGrid(index) {
`, `	function moveCursorToGrid(index) {
		if (index >= umiroCharSlots()) index = umiroCharSlots() - 1; // umiRO: only the slots players have
`],
]);
append('src/UI/Components/CharSelect/CharSelectV4/CharSelectV4.css', `/* umiRO (Salem, 2026-12-27): Salem's Server has two character slots; Athena's and Loki's one (CharSelectCommon hides the second). */
/* ~~nth-child(n+3) { display: none; } max-width: 330px~~ BBB (Salem): one more slot shows, locked (CharSelectCommon decides which). */
#CharSelectV4 .char_list .char_canvas:nth-child(n+4) { display: none; }
#CharSelectV4 .char_list { max-width: 495px; }
#CharSelectV4 .char_list .char_canvas.umiro-locked { position: relative; opacity: .55; filter: grayscale(.7); pointer-events: none; cursor: not-allowed; }
#CharSelectV4 .char_list .char_canvas.umiro-locked::after { content: 'Locked'; position: absolute; inset: 0; display: flex; align-items: center;
  justify-content: center; color: #000; font-weight: 900; font-size: 22px; letter-spacing: 1px; text-shadow: 0 0 6px rgba(255,255,255,.9); z-index: 5; }
/* A third slot (Salem): let the users be able to build more characters in the future by unlocking them through unionTokens or unionDollars
   (README Quest 169). To show it, change n+3 above to
   n+4 and max-width to 495px, and set UMIRO_CHAR_SLOTS to 3 (patch-umiro-ui.mjs) and chars_per_account to 3 (rathena/entrypoint.sh).
#CharSelectV4 .char_list .char_canvas:nth-child(3) { display: block; } */`);

// ---- BB (Salem, 2026-12-27): on Loki's Server nobody picks a name. The name box shows "Anonymous" and can't be changed; the umiRO
// portal writes the member's own "AnonymousN" into the creation message on its way to Loki's character server (portal/server.mjs,
// anonymousName). Salem's and Athena's Servers keep the name box as it is.
patch('src/UI/Components/CharCreate/CharCreateCommon.js', [
  [`		const root = this.getRoot();
		const input = root.querySelector(nameInputSelector);
		input.value = '';
		input.focus();
`, `		const root = this.getRoot();
		const input = root.querySelector(nameInputSelector);
		input.value = '';
		input.readOnly = false;
		if (window.umiroBridge && window.umiroBridge.worldId === 'loki') {
			input.value = 'Anonymous';
			input.readOnly = true;
			input.title = "Everyone on Loki's Server is anonymous: your character gets its own Anonymous number when it is made.";
		} else {
			input.focus();
		}
`],
]);

// ---- 3, 4: the login box
patch('src/UI/Components/WinLogin/WinLoginCommon.js', [
  // Clicking a box no longer empties it (the browser's "show password" eye is a click on the box).
  [`			this.focus();
			this.value = '';
			event.stopImmediatePropagation();`, `			this.focus();
			event.stopImmediatePropagation();`, true],
  [`	function exit() {
		Component.onExitRequest();`, `	function exit() {
		// umiRO: the X goes back to the umiRO window's world list
		if (window.umiroBridge && window.umiroBridge.leave()) {
			return false;
		}
		Component.onExitRequest();`],
  [`	function toggleSaveButton() {
		_preferences.saveID = !_preferences.saveID;
`, `	function toggleSaveButton() {
		_preferences.saveID = !_preferences.saveID;
		_buttonSave.dataset.on = _preferences.saveID ? '1' : '0'; // umiRO: the English "Save" box
`],
]);
patch('src/UI/Components/WinLogin/WinLoginV2/WinLoginV2.html', [
  ['		<ui-image src="login_interface/bg_login.tga"></ui-image>\n', `		<!-- umiRO: our own panel in English in place of the Korean picture (login_interface/bg_login.tga) -->
		<div class="umiro-panel"></div>
		<label class="umiro-world-label">World</label>
		<select class="umiro-world" title="The world to play on"></select>
`],
]);
append('src/UI/Components/WinLogin/WinLoginV2/WinLoginV2.css', `/* umiRO (Salem, 2026-12-27): the login box in English and in the site's colours. Sign Up and Replay are gone (Replay: a quest for game
   clips); the X goes back to the umiRO window's world list. */
#WinLogin .win_login .umiro-panel { position: absolute; inset: 0; border: 2px solid #f59e0b; border-radius: 10px; background: #0b0b0f; box-shadow: 0 8px 24px rgba(0,0,0,.5); }
#WinLogin .win_login .umiro-world-label { position: absolute; left: 17px; top: 6px; color: #fbbf24; font: 700 10px/12px system-ui, sans-serif; letter-spacing: .08em; text-transform: uppercase; }
#WinLogin .win_login select.umiro-world { position: absolute; left: 17px; top: 18px; width: 131px; height: 18px; border: 1px solid #4b5563; border-radius: 4px; background: #111827; color: #fff; font: 12px system-ui, sans-serif; }
#WinLogin .win_login input { border: 1px solid #4b5563 !important; border-radius: 4px; background-color: #ffffff !important; color: #111827; font: 12px system-ui, sans-serif; }
#WinLogin .win_login input.user { top: 41px; }
#WinLogin .win_login input.pass { top: 63px; }
#WinLogin .win_login input[readonly] { background-color: #e5e7eb !important; color: #374151; }
#WinLogin .win_login .save { left: 17px !important; top: 89px !important; width: 131px !important; height: 16px !important; background-image: none !important; color: #e5e7eb; font: 12px system-ui, sans-serif; text-align: left; cursor: pointer; }
#WinLogin .win_login .save::before { content: '\\2610  Save'; }
#WinLogin .win_login .save[data-on="1"]::before { content: '\\2611  Save'; }
#WinLogin .win_login .btn.signup, #WinLogin .btn.replay { display: none !important; }
#WinLogin .win_login .btn.exit { right: 6px; top: 4px; bottom: auto; color: #fff; font: 700 16px/23px system-ui, sans-serif; cursor: pointer; }
#WinLogin .win_login .btn.exit::before { content: '\\2715'; }
#WinLogin .win_login .btn.exit:hover { color: #fbbf24; }`);

// ---- 5: messages with an OK button become the website's toast (only inside the umiRO window; the box stays everywhere else)
patch('src/UI/UIManager.js', [
  [`	static showMessageBox(text, btn_name, callback, keydown) {
		const WinMSG = MessageBox.clone('WinMSG');
`, `	static showMessageBox(text, btn_name, callback, keydown) {
		// umiRO: inside the umiRO window, a message with an OK button is the website's own toast (the OK happens by itself)
		if (btn_name === 'ok' && window.umiroBridge && window.umiroBridge.toast(text)) {
			if (callback) setTimeout(callback, 0);
			return { _host: { style: {} }, _shadow: null, remove() {}, append() {} };
		}
		const WinMSG = MessageBox.clone('WinMSG');
`],
]);

// ---- 6: no /userconfig/load or /userconfig/save (umiRO keeps hotkeys in the browser)
patch('src/UI/Components/ShortCut/ShortCut.js', [
  ['if (PACKETVER.value >= 20170315 && Session.WebToken) {', 'if (PACKETVER.value >= 20170315 && Session.WebToken && !window.UMIRO_NO_USERCONFIG) {', true],
]);

// ---- 9. Salem's Server: the red skull (Salem, 2026-12-27; umiro/README-salem.md "Red skull"; the look is in
// umiro/itemAndSprite_List/README.md, "umiRO's own looks"). A player who hurt another player on a PvP field has a red skull for
// 48 hours. The game page asks the umiRO portal every 10 seconds who has one (GET /umiro/api/skulls?world=salem, from the world's
// own list, npc/umiro_skull.txt); those players' names show always, in red, with ☠ in front, and the attack cursor shows on a
// player when either of you has a skull. The game server decides every hit itself (rathena/tools/umiro_skull.hpp).
export const UMIRO_SKULL_MARK = '\u2620 ';
export const UMIRO_SKULL_COLOR = '#ff3b3b';
patch('src/Renderer/Entity/EntityDisplay.js', [
  [`		// Skip the "#" in the pseudo
		lines[0] = this.fakename ? this.fakename.split('#')[0] : this.name.split('#')[0];`, `		// Skip the "#" in the pseudo
		lines[0] = this.fakename ? this.fakename.split('#')[0] : this.name.split('#')[0];
		if (this.umiroSkull) lines[0] = ${JSON.stringify(UMIRO_SKULL_MARK)} + lines[0]; // umiRO red skull`],
  [`		// TODO: complete the color list in the Entity display
		let color = 'white';`, `		// TODO: complete the color list in the Entity display
		let color = this.umiroSkull ? ${JSON.stringify(UMIRO_SKULL_COLOR)} : 'white'; // umiRO red skull`],
]);
patch('src/Renderer/Entity/EntityRender.js', [
  [`		if (entity.display.display) {
			if (perfOn) {
				t0 = performance.now();
			}
			entity.display.render(_matrix);`, `		// umiRO red skull: shown always on Salem's Server (the list comes from window.umiroSkulls, below)
		const umiroSkull = Boolean(window.umiroSkulls && entity.objecttype === 0 && window.umiroSkulls.has(entity.display.name));
		if (umiroSkull !== Boolean(entity.display.umiroSkull)) {
			entity.display.umiroSkull = umiroSkull;
			entity.display._dirty = true;
			if (!umiroSkull && !entity.display.display) entity.display.remove();
		}
		if (entity.display.display || umiroSkull) {
			if (perfOn) {
				t0 = performance.now();
			}
			entity.display.render(_matrix);`],
]);
patch('src/Controls/EntityControl.js', [
  [`		// Show attack cursor on non-party members (PvP)
		else if (Session.mapState.isPVP) {`, `		// umiRO red skull (Salem's Server): a fight is allowed anywhere when either player has a skull
		else if (this.objecttype === 0 && window.umiroSkulls && (window.umiroSkulls.has(this.display.name) || window.umiroSkulls.has(Session.Entity.display.name))) {
			return !(Session.hasParty && PartyFriends.isGroupMember(this.display.name));
		}
		// Show attack cursor on non-party members (PvP)
		else if (Session.mapState.isPVP) {`],
]);
append('src/Controls/EntityControl.js', `// umiRO red skull: who has one on Salem's Server, asked of the umiRO portal every 10 seconds while playing there.
if (typeof window !== 'undefined' && !window.umiroSkullTimer) {
	window.umiroSkullTimer = setInterval(() => {
		const world = window.umiroBridge && window.umiroBridge.worldId;
		if (world !== 'salem') { window.umiroSkulls = null; return; }
		fetch('/umiro/api/skulls?world=salem', { credentials: 'include', cache: 'no-store' })
			.then(r => (r.ok ? r.json() : null))
			.then(body => { if (body && Array.isArray(body.names)) window.umiroSkulls = new Set(body.names); })
			.catch(() => {});
	}, 10000);
}`);

// ---- 10. No music requests until umiRO has music of its own (Salem, 2026-12-27: the browser console showed "GET .../umiro/play/BGM/01.mp3
// 404"). The community client has no BGM folder, so every map asked for a file that isn't there. window.umiroNoMusic (play/umiro.html)
// stops the asking; set it to false once umiRO's own music is on the VPS (README Quest 155).
patch('src/Audio/BGM.js', [
  [`	static play(filename) {
		if (!filename) return;`, `	static play(filename) {
		if (!filename) return;
		if (typeof window !== 'undefined' && window.umiroNoMusic) return; // umiRO: no music files yet (Quest 155)`],
]);
