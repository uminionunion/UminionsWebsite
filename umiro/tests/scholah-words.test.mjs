// ScholahRO's own words (ScholahROv1.0.00, milestone 4): umiro/client/scholah-words.mjs and umiro/rathena/tools/gen-scholah-names.py.
//   node --test umiro/tests/scholah-words.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const words = await import('../client/scholah-words.mjs');
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('the browser makes the same Scholan word as the tool, and keeps the Union\'s own words', () => {
  const py = execFileSync('python3', ['-c', `import importlib.util,sys
spec = importlib.util.spec_from_file_location('g', sys.argv[1]); g = importlib.util.module_from_spec(spec); spec.loader.exec_module(g)
print('|'.join(g.scholan_name(n) for n in sys.argv[2:]))`, new URL('../rathena/tools/gen-scholah-names.py', import.meta.url).pathname,
  'Red Potion', 'Poring', 'Union Token', 'Golem II', "Hunter's Bow"]).toString().trim();
  const js = ['Red Potion', 'Poring', 'Union Token', 'Golem II', "Hunter's Bow"].map((n) => words.scholanName(n, 23)).join('|');
  assert.equal(js, py);
  assert.equal(words.scholanName('Union Token'), 'Union Token');
  assert.match(words.scholanName('Golem II'), / II$/);
});

test('the item list and the server\'s item database agree, and no name is too long', () => {
  const names = JSON.parse(read('../client/scholah-item-names.json'));
  const db = read('../rathena/worlds/scholah/db/item_db.yml');
  for (const id of ['501', '909', '1201', '1500001', '1500005']) {
    assert.ok(names[id], `item ${id} has a ScholahRO name`);
    assert.ok(db.includes(`  - Id: ${id}\n`) && db.includes(`Name: ${names[id]}`), `the server calls item ${id} ${names[id]} too`);
  }
  assert.equal(names['1500001'], 'Union Token', 'money reads the same on every server');
  assert.ok(Object.values(names).every((n) => n.length <= 50));
  const mobs = read('../rathena/worlds/scholah/db/mob_db.yml');
  const mobNames = [...mobs.matchAll(/^    Name: ([^#\n]+?)( #.*)?$/gm)].map((m) => m[1]);
  assert.ok(mobNames.length > 3000 && mobNames.every((n) => n.length <= 23), 'every monster name fits the game\'s 23 letters');
  assert.match(read('../rathena/worlds/scholah/conf/battle_conf.txt'), /^override_mob_names: 1$/m, 'field monsters show the database names');
});

test('the browser\'s item tables get ScholahRO\'s names; other servers\' files are left alone', () => {
  const names = JSON.parse(read('../client/scholah-item-names.json'));
  const lua = Buffer.from('tbl = {\n\t[501] = {\n\t\tunidentifiedDisplayName = "Red Potion",\n\t\tidentifiedDisplayName = "Red Potion",\n\t},\n}\n', 'latin1');
  const out = words.scholahItemInfo(lua).toString('latin1');
  assert.ok(out.includes(`identifiedDisplayName = "${names['501']}"`));
  assert.ok(!out.includes('Red Potion'));
  assert.equal(words.scholahNameTable(Buffer.from('501#Red_Potion#\n')).toString(), `501#${names['501'].replace(/ /g, '_')}#\n`);
  assert.equal(words.scholahLuaPass('systemen/towninfo.lub'), null);
  assert.ok(words.scholahLuaPass('systemen/luafiles514/iteminfo.lua'), 'the translation keeps its item names in LuaFiles514/itemInfo.lua');
  const client = read('../client/umiro-client.mjs');
  assert.match(client, /const wordsPass = scholahUrl \? scholahLuaPass\(luaKey\) : null;/, 'only ScholahRO\'s requests get its words');
  assert.match(read('../client/Dockerfile'), /scholah-words\.mjs scholah-item-names\.json scholah-item-descriptions\.json scholah-skill-descriptions\.json scholah-quests\.json/);
});

test('skill names and the names maps show are in Scholan on ScholahRO', () => {
  const sk = JSON.parse(read('../client/scholah-skill-descriptions.json'));
  const skills = words.scholahSkillList(Buffer.from('X = {\n\t[SKID.MG_FIREBOLT] = {\n\t\tSkillName = "Fire Bolt",\n\t},\n}')).toString();
  assert.ok(skills.includes(`SkillName = "${sk.MG_FIREBOLT[0]}"`), 'the skill list uses the same name as the skill\'s description');
  assert.ok(sk.MG_FIREBOLT.includes('Element: Fire') && sk.MG_FIREBOLT.some((l) => l.startsWith('SP by level: 12 / 14')), 'a skill description comes from the skill database');
  const desc = words.scholahSkillDescriptions(Buffer.from('S = {\n\t[SKID.MG_FIREBOLT] = {\n\t\t"Fire Bolt",\n\t\t"old {text}"\n\t},\n}\n')).toString();
  assert.ok(desc.includes('"Element: Fire"') && !desc.includes('old {text}'));
  const maps = words.scholahMapNames(Buffer.from('prontera.rsw#Prontera#\n// a comment\numi_town.rsw#Uminion Union Town#\n')).toString();
  assert.ok(maps.startsWith(`prontera.rsw#${words.scholanName('Prontera')}#`), 'the map file keeps its name, the shown name changes');
  assert.ok(maps.includes('// a comment') && maps.includes('umi_town.rsw#Uminion Union '));
  assert.ok(words.scholahLuaPass('luafiles514/lua files/skillinfoz/skillinfolist.lub'));
  assert.ok(words.scholahTablePass('data/mapnametable.txt'));
});

test('ScholahRO writes its own item descriptions from what each item does', () => {
  const d = JSON.parse(read('../client/scholah-item-descriptions.json'));
  assert.deepEqual(d['501'], ['Something to eat or drink that heals.', 'Heals 45 to 65 HP.', 'Weight: 7'], 'Red Potion: from itemheal rand(45,65),0');
  assert.ok(d['4001'].includes('LUK +2.'), 'a card lists its bonuses');
  assert.match(d['1201'].at(-1), /^Attack: 17 .*Weight: 40$/, 'a weapon lists its numbers');
  const lua = Buffer.from('tbl = {\n\t[501] = {\n\t\tunidentifiedDescriptionName = { "x" },\n\t\tidentifiedDisplayName = "Red Potion",\n\t\tidentifiedDescriptionName = {\n\t\t\t"A potion {made} of red herbs."\n\t\t},\n\t\tslotCount = 0,\n\t},\n}\n', 'latin1');
  const out = words.scholahItemInfo(lua).toString('latin1');
  assert.ok(out.includes('"Heals 45 to 65 HP."') && !out.includes('red herbs') && out.includes('slotCount = 0'), 'the old description goes, the rest of the entry stays');
});

test('official quests get ScholahRO\'s own text; umiRO\'s own quests keep theirs', () => {
  const q = JSON.parse(read('../client/scholah-quests.json'));
  const poring = JSON.parse(read('../client/scholah-item-names.json')); void poring;
  assert.deepEqual(q['7122'].lines, ['Defeat 1 Sabouroun.'], 'Brade\'s Poring hunt, with the Poring\'s Scholan name');
  const out = words.scholahQuests(Buffer.from('QuestInfoList = {\n\t[7122] = {\n\t\tTitle = "First battle - Poring Hunt",\n\t\tDescription = {\n\t\t\t"Hunt a Poring."\n\t\t},\n\t\tSummary = "x"\n\t},\n}\nQuestInfoList[70001] = { Title = "Union Dues", Description = { "ours" }, Summary = "s" }\n')).toString();
  assert.ok(out.includes(`Title = "${q['7122'].title}"`) && out.includes('"Defeat 1 Sabouroun."') && !out.includes('Hunt a Poring'));
  assert.ok(out.includes('Title = "Union Dues", Description = { "ours" }'), 'umiRO\'s own quest is left as umiRO wrote it');
});

test('the game\'s window and message text: ScholahRO\'s own words by line number, the rest as it was', () => {
  const table = Buffer.from('Do you agree?#\r\nFailed to Connect to Server.#\r\n', 'latin1');
  const lines = Array.from({ length: 4002 }, (_, i) => (i === 106 ? 'Inventory#' : i === 4001 ? 'A line with no own words yet#' : `line ${i}#`));
  const out = words.scholahMessages(Buffer.from(lines.join('\r\n'), 'latin1')).toString('latin1').split('\r\n');
  assert.equal(out[106], 'Bag#', 'Inventory is the Bag on ScholahRO');
  assert.equal(out[4001], 'A line with no own words yet#', 'a line with no own words yet stays');
  assert.equal(out.length, 4002, 'no line is added or lost');
  assert.equal(words.scholahMessages(table).toString('latin1').split('\r\n')[0], 'Is that all right with you?#');
  const own = JSON.parse(read('../client/scholah-messages.json'));
  assert.ok(Object.values(own).every((v) => !v.includes('#')), 'no own line holds the # that ends a line');
  assert.ok(own['87'].includes('%s') && own['88'].includes('%s'), 'the name the game fills in stays in the line');
  assert.ok(Object.values(own).every((v) => !/Ragnarok|Gravity|Kafra|Midgard/i.test(v)), 'no own line names the old game, its maker or its Kafra');
  assert.equal(words.scholahLuaPass('msgstringtable.txt'), words.scholahMessages);
});
