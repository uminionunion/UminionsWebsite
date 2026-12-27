// umiRO: Salem's changes to roBrowser's screens (2026-12-27, V4.01.01). Run by the client Dockerfile on roBrowser's source before it is
// built, after patch-uminion-login.mjs: node patch-umiro-ui.mjs /src. Every change is found by an exact piece of roBrowser's code; if
// roBrowser changes and a piece is missing, the build stops here instead of making a broken game.
//
//   1. Character screen: one click (or one tap on a phone) on an empty slot opens character creation. The old Windows game wanted a
//      double-click, so a single click only played the "selected" sound and nothing happened (Salem: "i heard a sound ... and nothing
//      happened").
//   2. Character screen: two character slots per world (Salem: "There should only be two options ... with a third option commented
//      out"). The rest are hidden and can't be picked with the arrow keys; the server allows two too (rathena/entrypoint.sh,
//      chars_per_account). A third slot, unlocked with unionTokens or unionDollars, is a quest (README Part 9).
//   3. Character screen's X, and the login box's X: leave the game and go back to the umiRO window's world list, with no "are you sure"
//      question (Salem: "it should just let me x out").
//   4. Login box: clicking the name or password box no longer empties it (that's why the password vanished when the browser's
//      "show password" eye was clicked); Sign Up and Replay are gone (Replay: a quest for game clips); the Korean picture behind it is
//      replaced by umiRO's own panel in English, with the world to play on at the top (switch worlds before pressing Login).
//   5. A message with only an OK button shows as the website's own toast (Salem: "it should all be toasts with similar color pallete
//      as my other toasts"), when the game runs inside the umiRO window. Yes/No questions stay in the game.
//   6. The game no longer asks the website for saved hotkeys (/userconfig/load), which umiRO doesn't run: hotkeys stay in the browser.
// The umiRO window side of 3, 4 and 5 is window.umiroBridge in play/umiro.html.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = process.argv[2] || '/src';
// umiRO: two character slots per world. To give players a third (a quest: unlock it with unionTokens or unionDollars), set this to 3,
// show the third card (CSS below) and set chars_per_account to 3 in umiro/rathena/entrypoint.sh.
export const UMIRO_CHAR_SLOTS = 2;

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
// umiRO: character slots per world (umiro/client/robrowser/patch-umiro-ui.mjs; a third is a quest, unlocked with unionTokens or unionDollars)
const UMIRO_CHAR_SLOTS = ${UMIRO_CHAR_SLOTS};
`],
  [`			if (gridLayout) {
				moveCursorTo(value);
			} else {`, `			if (gridLayout) {
				if (value >= UMIRO_CHAR_SLOTS) {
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
  [`	function moveCursorToGrid(index) {
`, `	function moveCursorToGrid(index) {
		if (index >= UMIRO_CHAR_SLOTS) index = UMIRO_CHAR_SLOTS - 1; // umiRO: only the slots players have
`],
]);
append('src/UI/Components/CharSelect/CharSelectV4/CharSelectV4.css', `/* umiRO (Salem, 2026-12-27): two character slots per world for now. */
#CharSelectV4 .char_list .char_canvas:nth-child(n+3) { display: none; }
#CharSelectV4 .char_list { max-width: 330px; }
/* A third slot (Salem): let the users be able to build more characters in the future by unlocking them through unionTokens or unionDollars
   (README Quest 169). To show it, change n+3 above to
   n+4 and max-width to 495px, and set UMIRO_CHAR_SLOTS to 3 (patch-umiro-ui.mjs) and chars_per_account to 3 (rathena/entrypoint.sh).
#CharSelectV4 .char_list .char_canvas:nth-child(3) { display: block; } */`);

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
