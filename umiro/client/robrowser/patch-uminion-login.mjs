// umiRO: the game's login screen takes the Uminion username and password (Salem, Dec 25: "It should be same account as uhub.
// So same username and password"). Run by the client Dockerfile on roBrowser's source before it is built:
// node patch-uminion-login.mjs /src. Every change is found by an exact piece of roBrowser's code; if roBrowser changes and a
// piece is missing, the build stops here instead of making a broken game.
//
// Why a patch at all: the game's login message holds at most 23 characters for the name and for the password, and a Uminion
// name or password can be longer. So when the player presses Login, the game first sends the whole name and password to the
// umiRO portal (POST /umiro/api/login, over the site's own HTTPS connection), which checks them with the website's login. Only
// after a yes does the game log in, with its own game name and a stand-in password; the portal lets that one login through.
// (Without this patch the portal still checks the name and password inside the game's login message, so short ones work.)
// It also fills the name box with the name of the member signed in to Uminion, when the box is empty.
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
    if (!s.includes(find)) { console.error(`[umiRO login] ${file}: roBrowser changed, missing:\n${find}`); process.exit(1); }
    s = s.replace(find, replace);
  }
  writeFileSync(p, s);
  console.log(`[umiRO login] patched ${file}`);
}

export const CHECK = `
/* ---- umiRO: the Uminion login check before the game logs in (umiro/client/robrowser/patch-uminion-login.mjs) ---- */
function umiroOnPortal() {
	try { return typeof fetch === 'function' && window.location.pathname.indexOf('/umiro/play/') >= 0; } catch (e) { return false; }
}
function umiroCheckLogin(username, password, done) {
	fetch('/umiro/api/login', {
		method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' },
		body: JSON.stringify({ username: String(username || ''), password: String(password || '') })
	}).then(res => res.json().catch(() => ({})).then(body => ({ ok: res.ok, body }))).then(answer => {
		if (answer.ok && answer.body && answer.body.gameUsername) done(null, answer.body.gameUsername);
		else done((answer.body && answer.body.error) || 'That Uminion username or password is not right.');
	}).catch(() => done('The umiRO server did not answer. Try again in a minute.'));
}
`;

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  patch('src/Engine/LoginEngine.js', [[
    'function onConnectionRequest(username, password) {\n',
    `${CHECK}
let umiroLoginChecked = false;
function onConnectionRequest(username, password) {
	// umiRO: check the Uminion name and password with the portal first (the whole of them, however long).
	if (!umiroLoginChecked && umiroOnPortal()) {
		umiroCheckLogin(username, password, (error, gameUsername) => {
			if (error) {
				UIManager.showMessageBox(error, 'ok', () => {}, true);
				return;
			}
			umiroLoginChecked = true;
			onConnectionRequest(gameUsername, 'uminion-checked');
		});
		return;
	}
	umiroLoginChecked = false;
`,
  ]]);
  patch('src/UI/Components/WinLogin/WinLoginCommon.js', [[
    "		_inputUsername.value = _preferences.saveID ? _preferences.ID : '';\n		_inputPassword.value = '';\n",
    `		_inputUsername.value = _preferences.saveID ? _preferences.ID : '';
		_inputPassword.value = '';
		// umiRO: the name of the member signed in to Uminion, when the box is empty (the game takes the Uminion login).
		try {
			if (!_inputUsername.value && window.location.pathname.indexOf('/umiro/play/') >= 0) {
				fetch('/umiro/api/account', { credentials: 'include', cache: 'no-store' })
					.then(res => (res.ok ? res.json() : null))
					.then(body => {
						if (body && body.member && !_inputUsername.value) {
							_inputUsername.value = body.member;
							_inputPassword.focus();
						}
					})
					.catch(() => {});
			}
		} catch (e) { /* the login works without it */ }
`,
  ]]);
}
