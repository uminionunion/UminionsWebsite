// BigPatch (Salem, 2026-12-31): the races.
//   A   race skills only for first classes (Baby first classes count); MerFolk and The Kind HolyUndeadFolk keep theirs in every class;
//   B   GlacialFolk cast their Storm Gust (no Storm Gust laid around them by itself);
//   E   the creation screen's race words in Salem's own text; E.5 Dragons recover only while sitting; E.6/E.15 Minotaurs and Ghosts
//       can't hurt each other outside WoE; E.16 the Create button gets its words back after Ghost's question.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFile(path.join(repo, p), 'utf8');
// CHANGEEEPATCH (Salem, 2027-01-01): a race bought for 100 Union Tokens (umi_race_paid matches umi_race) keeps its skills in every class.
// ~~const FIRST = 'if (!(eaclass() & (EAJL_2|EAJL_UPPER|EAJL_THIRD|EAJL_FOURTH))) { ';~~
const FIRST = 'if ((umi_race_paid == umi_race || !(eaclass() & (EAJL_2|EAJL_UPPER|EAJL_THIRD|EAJL_FOURTH)))) { ';

test('A: race skills are for first classes, except MerFolk and The Kind HolyUndeadFolk', async () => {
  const npc = await read('umiro/rathena/npc/umiro_races.txt');
  const bonus = (n) => (npc.match(new RegExp(`\\tcase ${n}: return "([^\\n]*)";`)) || [])[1] || '';
  for (const [n, skills] of [[1, 'skill 135,10;'], [6, 'skill 288,1;'], [7, 'skill 271,1;'], [8, 'skill 125,1;'], [9, 'skill 5,7;'], [10, 'skill 405,1;'], [14, 'skill 89,2;'], [17, 'skill 15,2;']]) {
    assert.ok(bonus(n).includes(FIRST + skills + ' }'), `race ${n}: ${skills} only for first classes (${bonus(n)})`);
  }
  assert.equal(bonus(11), '{ skill 86,1; }', 'MerFolk keep Water Ball in every class');
  assert.ok(bonus(16).includes('skill 28,3; skill 138,5; }') && !bonus(16).includes('eaclass'), 'The Kind HolyUndeadFolk keep Heal and Enchant Poison in every class');
  // the walls: Fire Wall and Ice Wall only for first classes; MerFolk's Deluge for everyone
  assert.match(npc, /\.@first = \(umi_race_paid == umi_race \|\| !\(eaclass\(\) & \(EAJL_2\|EAJL_UPPER\|EAJL_THIRD\|EAJL_FOURTH\)\)\);/); // CHANGEEEPATCH: bought races keep their walls
  assert.match(npc, /if \(\.@first && \.@moved && !\.@town && Sp >= 20 && !umiro_nearwarp\(20\)\) \{/);
  assert.match(npc, /if \(\.@first && \.@moved && !\.@town && !\.@woe && Sp >= 10 && !umiro_nearwarp\(20\)\) \{/);
  const merfolk = npc.slice(npc.indexOf('case 11: // MerFolk'), npc.indexOf('case 12: // the Red race'));
  assert.ok(merfolk.includes('umiro_groundskill 286, 2') && !merfolk.includes('.@first'), 'the Deluge in every class');
  const hpp = await read('umiro/rathena/tools/umiro_races.hpp');
  assert.match(hpp, /return sd != nullptr && \(sd->class_ & \(JOBL_2 \| JOBL_UPPER \| JOBL_THIRD \| JOBL_FOURTH\)\) == 0;/);
  // CHANGEEEPATCH: umiro_race_kept = a first class, or the race bought for 100 (umi_race_paid)
  assert.match(hpp, /if \(ra == UR_GHOST && a != nullptr && umiro_race_kept\(a\) && umiro_race_cloaked\(a, true\)\) m \*= 2\.0;/);
  assert.match(hpp, /inline bool umiro_race_kept\(const map_session_data\* sd\) \{[\s\S]*?if \(umiro_race_first_class\(sd\)\) return true;[\s\S]*?pc_readglobalreg\(sd, uid\) - 1 == r;/);
});

test('B, E.5, E.6: Storm Gust is cast, Dragons recover only sitting, Minotaurs and Ghosts are allies', async () => {
  const npc = await read('umiro/rathena/npc/umiro_races.txt');
  assert.ok(!npc.includes('umiro_groundskill 89, 2'), 'no Storm Gust laid by itself');
  assert.match(npc, /bonus bNoRegen,1; bonus bNoRegen,2;/);
  const hpp = await read('umiro/rathena/tools/umiro_races.hpp');
  assert.match(hpp, /!umiro_race_woe\(bl->m\) && \(\(ra == UR_MINOTAUR && rb == UR_GHOST\) \|\| \(ra == UR_GHOST && rb == UR_MINOTAUR\)\)\) return 0;/);
});

test('E: the race words are Salem\'s, and Create comes back after Ghost\'s question', async () => {
  const { PICKER } = await import(path.join(repo, 'umiro/client/robrowser/patch-skin-tone.mjs'));
  const fn = new Function(PICKER.replace(/^export /gm, '') + '\nreturn UMIRO_SKIN_TONES;');
  const tones = Object.fromEntries(fn().map((t) => [t[0], t[4]]));
  assert.equal(tones.LeaveMeAlone, 'Extra: +.01% ASPD per level-up.\n-Walks Faster\n-1 in 20 physical and/or range hits on them, may turn attacker to Stone (does not work in WoE or in Towns).');
  assert.equal(tones.LightningFolk, 'Extra: +1.25 AGI and +1.25 LUK per level-up');
  assert.equal(tones.Dragons, 'Extra: +2.25 STR and +2.25 INT per level-up.\n+15 HP and SP recovery per level-up while sitting.\n-Able to cast a Talkie Box (with no trap requirement).\n-unable to heal HP and SP if not sitting.');
  assert.equal(tones.GlacialFolk, 'Extra: .25% MATK and MDEF per level-up.\n-Able to cast a lvl 2 Storm Gust.\n-Constantly consuming SP to cast a lvl 2 Ice Wall behind them wherever they walk (but not in WoE or Towns).');
  assert.ok(tones.AlienFolk.startsWith('Extra: Immune'));
  assert.ok(tones.Ghost.endsWith('-Locked: Costs 1-unionToken (All others races are free).'));
  assert.ok(tones.Minotaurs.includes('-Are Allies with the Ghosts'));
  assert.match(PICKER, /m\.textContent = m\.dataset\.umiroText \|\| 'Create';/);
  assert.match(PICKER, /aboutText\.style\.cssText = 'white-space:pre-line;';/);
});
