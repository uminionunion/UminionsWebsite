// MinorPatchUpdate (Salem, 2026-12-31): checks on the umiRO window and the character creation screen.
//   A.1 "Athena's episode:" only while more than one of Athena's episodes is open (or the member's own pick is closed);
//   A.2 the newest open episode is the default;
//   B-D "Base EXP / Job EXP" on all three servers' rate lines;
//   E   signed in, the sign-in note goes under the small print, the same size and colour;
//   F   Ghost: picking it opens no store; the Create button reads "costs 1-unionToken."; pressing it asks first, with
//       "Let's Go Ghost!" (opens the store) and "Let's Check Out Something Else" (closes); Ghost last; hair styles 3 rows a page,
//       races under them, 12 a page, each with a next-page arrow; the race's words under the name box;
//   G   HumanDruids is now Dryads everywhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFile(path.join(repo, p), 'utf8');

test('A: the episode box hides while only one of Athena\'s episodes is open; the newest open one is the default', async () => {
  const game = await read('includes/uhub/src/features/umiro/UmiroGame.tsx');
  assert.match(game, /const openSteps = athena\.steps\.filter\(x => x\.open !== false\);/);
  assert.match(game, /if \(!athena\.steps\.length \|\| \(openSteps\.length < 2 && !pickClosed\)\) return null;/);
  assert.match(game, /<option value=\{0\}>The newest open episode<\/option>/);
});

test('B-D: Base EXP and Job EXP start with capitals on all three servers', async () => {
  const game = await read('includes/uhub/src/features/umiro/UmiroGame.tsx');
  assert.ok(game.includes("loki: 'Renewal: Rates 100x / 100x / 10x (Base EXP / Job EXP / drops). Little-to-Medium Customizations',"));
  assert.ok(game.includes("salem: 'Renewal: Rates 50x / 50x / 10x (Base EXP / Job EXP / drops) Very-Heavy-in-Customizations.',"));
  assert.ok(game.includes("odin: 'preRenewal: Rates 1x / 1x / 1x (Base EXP / Job EXP / drops) - Classic."));
  assert.ok(!/\(base EXP \/ job EXP/.test(game));
});

test('E: signed in, the note sits under the devices line in the small print', async () => {
  const game = await read('includes/uhub/src/features/umiro/UmiroGame.tsx');
  const devices = game.indexOf('data-umiro-devices');
  const note = game.indexOf('<p className="mt-2 text-xs text-gray-500" data-umiro-account="ready" data-umiro-login="uminion">');
  assert.ok(devices > 0 && note > devices, 'the note comes after the devices line');
  assert.match(game, /\{accountState !== 'ready' && <div className="rounded-xl border border-white\/10 bg-\[#111827\] p-3 text-gray-200"/);
});

test('F: Ghost asks before the store opens, and the creation screen is laid out in pages', async () => {
  const skin = await read('umiro/client/robrowser/patch-skin-tone.mjs');
  const { PICKER } = await import(path.join(repo, 'umiro/client/robrowser/patch-skin-tone.mjs'));
  assert.doesNotThrow(() => new Function(PICKER.replace(/^export /gm, '')), 'the picker code parses');
  assert.ok(skin.includes("const UMIRO_GHOST_MAKE = 'costs 1-unionToken.';"));
  assert.ok(skin.includes("const UMIRO_GHOST_ASK = 'Ghost Race costs 1 unionToken to unlock (for its lvl 10 Cloak), and you have none on uminion.com. The store to topUp opens next to the game. (Ghost Race is the only Race that costs any unionTokens.)';"));
  assert.ok(skin.includes('const UMIRO_GHOST_YES = "Let\'s Go Ghost!";'));
  assert.ok(skin.includes('const UMIRO_GHOST_NO = "Let\'s Check Out Something Else";'));
  // the store opens only from "Let's Go Ghost!"
  const buys = PICKER.match(/umiroBridge\.buyTokens\(1\)/g) || [];
  assert.equal(buys.length, 1, 'one place opens the store from the creation screen');
  assert.ok(PICKER.indexOf('umiroBridge.buyTokens(1)') > PICKER.indexOf("yes.addEventListener('click'"));
  // Create runs the check first
  assert.ok(skin.includes("if (umiroWorld() && typeof window.__umiroGhostGate === \\'function\\' && !window.__umiroGhostGate()) {"));
  // Ghost last
  assert.match(PICKER, /if \(!hidden && i !== UMIRO_RACE_GHOST\) add\(i, label, color, locked, about\);/);
  assert.match(PICKER, /add\(UMIRO_RACE_GHOST, g\[0\], g\[1\], g\[3\], g\[4\]\);/);
  // pages: 3 hair style rows, 12 races, each with an arrow; the race's words under the name box
  assert.match(PICKER, /const UMIRO_PAGE = 12;/);
  assert.match(PICKER, /const UMIRO_HAIR_ROWS = 3;/);
  assert.match(PICKER, /arrow\.className = 'umiro-hair-next';/);
  assert.match(PICKER, /next\.dataset\.umiroRaceNext = '1';/);
  assert.match(PICKER, /about\.id = 'umiro_race_about';/);
  assert.ok(!PICKER.includes("title.textContent = 'Race: Ghost costs 1 unionToken, and you have none on uminion.com. The store is opening next to the game"), 'no store as soon as Ghost is clicked');
});

test('G: HumanDruids is now Dryads everywhere', async () => {
  for (const f of ['umiro/client/robrowser/patch-skin-tone.mjs', 'umiro/client/skin-palettes.mjs', 'umiro/portal/lib.mjs', 'umiro/rathena/npc/umiro_races.txt',
    'umiro/rathena/tools/umiro_races.hpp', 'umiro/README.md', 'umiro/tests/e2e-salem-deep.mjs']) {
    const s = await read(f);
    assert.ok(!/HumanDruid/i.test(s), `${f} has no HumanDruid left`);
  }
  assert.match(await read('umiro/portal/lib.mjs'), /'Minotaurs', 'Dryads', 'MerFolk'/);
  assert.match(await read('umiro/client/robrowser/patch-skin-tone.mjs'), /\['Dryads', '#2e7834'/);
});
