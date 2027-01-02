// ScholahRO: its own NPC sentences (rathena/scholah-npc-sentences.pl and worlds/scholah/npc-sentences.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const RATHENA = join(dirname(fileURLToPath(import.meta.url)), '../rathena');

test('a sentence in the table changes; anything else stays', () => {
  const dir = mkdtempSync(join(tmpdir(), 'scholah-sent-'));
  mkdirSync(join(dir, 'npc'));
  writeFileSync(join(dir, 'table.json'), JSON.stringify({
    'Welcome to the Kafra Corporation.': 'Welcome, the Kafra helpers are here for you.',
    'Bring me ^0000FF10 Jellopy^000000.': 'Fetch me ^0000FF10 Jellopy^000000, please.',
  }));
  writeFileSync(join(dir, 'npc', 'a.txt'), [
    'prontera,1,1,4\tscript\tTester\t112,{',
    '\tmes "[Tester]";',
    '\tmes "Welcome to the Kafra Corporation.";',
    '\tmes "Bring me ^0000FF10 Jellopy^000000.";',
    '\tmes "A line not in the table.";',
    '\tif (.@a$ == "Welcome to the Kafra Corporation.") end;',
    '}', '',
  ].join('\n'));
  const said = execFileSync('perl', [join(RATHENA, 'scholah-npc-sentences.pl'), join(dir, 'table.json'), join(dir, 'npc')], { encoding: 'utf8' });
  assert.match(said, /own NPC sentences \(2 lines in 1 of 1 files/);
  const lines = readFileSync(join(dir, 'npc', 'a.txt'), 'utf8').split('\n');
  assert.equal(lines[1], '\tmes "[Tester]";');
  assert.equal(lines[2], '\tmes "Welcome, the Kafra helpers are here for you.";');
  assert.equal(lines[3], '\tmes "Fetch me ^0000FF10 Jellopy^000000, please.";', 'colour codes kept');
  assert.equal(lines[4], '\tmes "A line not in the table.";');
  assert.equal(lines[5], '\tif (.@a$ == "Welcome to the Kafra Corporation.") end;', 'only mes lines change, never a comparison');
});

test('the table passes its own checks', () => {
  const out = execFileSync('python3', [join(RATHENA, 'tools/scholah-sentences.py'), 'check', join(RATHENA, 'worlds/scholah/npc-sentences.json')], { encoding: 'utf8' });
  assert.match(out, / 0 refused/);
  const table = JSON.parse(readFileSync(join(RATHENA, 'worlds/scholah/npc-sentences.json'), 'utf8'));
  assert.ok(Object.keys(table).length > 160000, 'nearly every sentence has its own words');
});
