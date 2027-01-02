// ScholahRO's own names in rAthena's NPC talk (umiro/rathena/scholah-npc-words.pl, list umiro/rathena/worlds/scholah/npc-words.txt):
// the talk changes, and everything a script looks things up by stays, so every script still works.
//   cd umiro && node --test tests/scholah-npc-words.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const here = new URL('.', import.meta.url).pathname;
const tool = join(here, '../rathena/scholah-npc-words.pl');
const list = join(here, '../rathena/worlds/scholah/npc-words.txt');

function run(script) {
  const dir = mkdtempSync(join(tmpdir(), 'npcw-'));
  mkdirSync(join(dir, 'npc'));
  writeFileSync(join(dir, 'npc/a.txt'), script, 'latin1');
  execFileSync('perl', [tool, list, join(dir, 'npc')]);
  return readFileSync(join(dir, 'npc/a.txt'), 'latin1');
}

const own = Object.fromEntries(readFileSync(list, 'utf8').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t')));

test('the list names the old towns, Kafra, items and monsters, and leaves everyday words out', () => {
  assert.equal(own.Kafra, 'Porter');
  assert.equal(own['Ragnarok Online'], 'ScholahRO');
  for (const name of ['Prontera', 'Geffen', 'Payon', 'Jellopy', 'Poring', 'Emperium', 'Red Potion']) assert.ok(own[name] && own[name] !== name, `${name} has its own name`);
  for (const word of ['Staff', 'Guard', 'Sword', 'Gravity']) assert.equal(own[word], undefined, `${word} is an everyday word and stays`);
});

test('the talk changes; labels, events, lookups and comparisons stay', () => {
  const out = run([
    'prontera,150,323,3\tscript\tKafra Employee::kaf_prontera\t112,{',
    '\tmes "[Kafra Employee]";',
    '\tmes "Bring me 10 ^0000ffJellopy^000000 from Prontera, please.";',
    '\tmes "an apple a day keeps the Poring away.";',
    '\tdonpcevent "Kafra Employee::OnHide";',
    '\tdisablenpc "Prontera Guide";',
    '\tif (strnpcinfo(1) == "Kafra Employee") end;',
    '\tcallfunc "F_Kafra",5,"Prontera";',
    '\t// mes "Kafra in a comment";',
    '\twarp "prontera",150,180;',
    '}',
    'geffen,1,1,1\tscript\tKafra Employee#geffen\t112,{',
    '}',
    '',
  ].join('\n'));
  const lines = out.split('\n');
  assert.equal(lines[0], 'prontera,150,323,3\tscript\tPorter::kaf_prontera\t112,{', 'the shown name changes, the unique name stays');
  assert.equal(lines[1], '\tmes "[Porter]";');
  assert.equal(lines[2], `\tmes "Bring me 10 ^0000ff${own.Jellopy}^000000 from ${own.Prontera}, please.";`, 'after a colour code too');
  assert.equal(lines[3], `\tmes "an apple a day keeps the ${own.Poring} away.";`, 'a lower-case everyday word stays');
  assert.equal(lines[4], '\tdonpcevent "Kafra Employee::OnHide";', 'an event name stays');
  assert.equal(lines[5], '\tdisablenpc "Prontera Guide";', 'an NPC looked up by name stays');
  assert.equal(lines[6], '\tif (strnpcinfo(1) == "Kafra Employee") end;', 'a comparison stays');
  assert.equal(lines[7], '\tcallfunc "F_Kafra",5,"' + own.Prontera + '";', 'a function name stays; text handed to it changes');
  assert.equal(lines[8], '\t// mes "Kafra in a comment";', 'comments stay');
  assert.equal(lines[9], '\twarp "prontera",150,180;', 'map file names stay');
  assert.equal(lines[11], 'geffen,1,1,1\tscript\tKafra Employee#geffen\t112,{', 'a name#tag header stays: scripts find the NPC by the whole name');
});

test('a typed answer takes the new name with its hint, so the player can still answer', () => {
  const out = run([
    'prontera,1,1,4\tscript\tQuiz\t112,{',
    '\tmes "Tell me who keeps your things: Kafra.";',
    '\tinput .@answer$;',
    '\tif (.@answer$ == "Kafra") mes "Right.";',
    '\tif ("Kafra" != .@answer$) end;',
    '\tif (strcharinfo(0) == "Kafra") end;',
    '}',
    '',
  ].join('\n'));
  const lines = out.split('\n');
  assert.equal(lines[1], '\tmes "Tell me who keeps your things: Porter.";');
  assert.equal(lines[3], '\tif (.@answer$ == "Porter") mes "Right.";', 'compared with what the player typed: changes');
  assert.equal(lines[4], '\tif ("Porter" != .@answer$) end;', 'either side of the comparison');
  assert.equal(lines[5], '\tif (strcharinfo(0) == "Kafra") end;', 'any other comparison stays');
});

test('the ScholahRO world runs it once at start, and only the ScholahRO world has the list', () => {
  const entry = readFileSync(join(here, '../rathena/entrypoint.sh'), 'utf8');
  assert.match(entry, /\$WORLD_DIR\/npc-words\.txt/);
  assert.match(entry, /npc\/\.umiro-npc-words/);
  assert.match(readFileSync(join(here, '../rathena/Dockerfile'), 'utf8'), /COPY scholah-npc-words\.pl \/usr\/local\/bin\/umiro-scholah-npc-words/);
  for (const world of ['salem', 'loki', 'odin', 'aro']) {
    assert.throws(() => readFileSync(join(here, `../rathena/worlds/${world}/npc-words.txt`)), `${world} keeps rAthena's talk`);
  }
});
