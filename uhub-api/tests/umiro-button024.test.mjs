// umiRO (uHub Button024, 2026-12-23, README 22.064 and umiro/README.md): source checks that keep the pieces in step.
// The game itself is tested by umiro/portal (npm test) and umiro/tests/e2e-play.mjs against a running stack.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = file => readFile(path.join(repo, file), 'utf8');

test('the front page\'s "Play umiRO?" button opens the umiRO window; umiRO is not part of the uHub (Salem, 2026-12-25)', async () => {
  const front = await read('wp-content/themes/astra-child/front-page.php');
  assert.match(front, /<button type="button" id="umiroPlayButton"[^>]*onclick="window\.dispatchEvent\(new CustomEvent\('umiro:open'\)\)">&#9876; Play umiRO\?<\/button>/);
  assert.match(front, /umiRO GAME \(Salem, 2026-12-25\): the "Play umiRO\?" button BELOW is ONLY for the umiRO game/);
  assert.match(front, /body\.uhub-is-open #umiroPlayButton \{ display: none; \}/);
  const app = await read('includes/uhub/src/App.tsx');
  assert.match(app, /const UmiroGame = React\.lazy\(\(\) => import\('\.\/features\/umiro\/UmiroGame'\)\)/);
  assert.match(app, /export const UMIRO_OPEN_EVENT = 'umiro:open';/);
  assert.match(app, /window\.addEventListener\(UMIRO_OPEN_EVENT, open\)/);
  assert.match(app, /document\.body\.classList\.toggle\('uhub-is-open', isProfileModalOpen\)/);
  assert.match(app, /\{isUmiroOpen && <React\.Suspense fallback=\{null\}><UmiroGame onClose=\{\(\) => setIsUmiroOpen\(false\)\} isSignedIn=\{Boolean\(user\)\} onAuth=\{\(mode\) => \{ setIsUmiroOpen\(false\); setReopenUmiroAfterAuth\(true\); handleOpenAuthModal\(mode\); \}\} \/>/);
  // Out of the uHub: button 24 on page 2 is a plain button again.
  const actions = await read('includes/uhub/src/features/custom-buttons/custom-button-actions.ts');
  assert.doesNotMatch(actions, /openUmiro/);
  assert.doesNotMatch(actions, /page === 2 && buttonNumber === 24\)/);
  const grid = await read('includes/uhub/src/features/custom-buttons/CustomButtonGrid.tsx');
  assert.doesNotMatch(grid, /^\s*if \(page === 2 && slot === 24\) return/m);
  const hub = await read('includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx');
  assert.doesNotMatch(hub, /UmiroGame|isUmiroOpen/);
});

test('the umiRO window talks only to /umiro/ and shows all three worlds and their WoE hours', async () => {
  const win = await read('includes/uhub/src/features/umiro/UmiroGame.tsx');
  for (const piece of ["fetch('/umiro/api/status'", "fetch('/umiro/api/account'", '/umiro/play/umiro.html?world=', "credentials: 'include'",
    'Chapter 1, Episode 1', '1x / 1x / 1x', '100x / 100x / 10x', '50x / 50x / 10x', "id: 'salem'", 'Odin and Loki: Tuesdays and Saturdays. Salem: every day.', 'Odin: Tuesdays and Saturdays once ${odinWaits} opens.', 'WoE opens at ${w.opensAt}', "salem: 'Every day'", 'z-[2147483647]']) {
    assert.ok(win.includes(piece), piece);
  }
  assert.ok(!/localStorage|sessionStorage/.test(win), 'game passwords are never kept in the browser');
  // The built bundle has the window as its own chunk (dist/ is what ships).
  const chunks = await readdir(path.join(repo, 'includes/uhub/dist/chunks'));
  assert.ok(chunks.some(name => /^UmiroGame-[\w-]+\.js$/.test(name)), 'dist/chunks/UmiroGame-*.js (run npm run build in includes/uhub)');
});

test('client, servers and portal agree on the packet version and the ports', async () => {
  const dockerfile = await read('umiro/rathena/Dockerfile');
  const packetver = /ARG PACKETVER=(\d{8})/.exec(dockerfile)[1];
  const compose = await read('umiro/docker-compose.umiro.yml');
  for (const m of compose.matchAll(/PACKETVER: "(\d{8})"/g)) assert.equal(m[1], packetver, 'compose PACKETVER');
  const worlds = await read('umiro/client/play/umiro-worlds.js');
  const { WORLDS } = await import(path.join(repo, 'umiro/portal/lib.mjs'));
  assert.deepEqual([...worlds.matchAll(/packetver: (\d{8})/g)].map(m => m[1]), WORLDS.map(() => packetver), 'client packetver');
  for (const w of WORLDS) {
    // Athena's renewal server (odinre) uses Athena's world files (UMIRO_WORLD: odin) under its own image name.
    const block = new RegExp(`${w.hidden ? `image: umiro-world:${w.id}` : `UMIRO_WORLD: ${w.id}`}[\\s\\S]*?LOGIN_PORT: "(\\d+)"[\\s\\S]*?CHAR_PORT: "(\\d+)"[\\s\\S]*?MAP_PORT: "(\\d+)"`).exec(compose);
    assert.ok(block, `${w.id} in compose`);
    assert.deepEqual(block.slice(1).map(Number), [w.loginPort, w.charPort, w.mapPort], `${w.id} ports`);
    assert.match(worlds, new RegExp(`address: '${w.id}',\\s*port: ${w.loginPort},`), `${w.id} client login port`);
  }
  assert.match(worlds, /address: 'odin',[\s\S]*?renewal: false/);
  assert.match(worlds, /address: 'loki',[\s\S]*?renewal: true/);
  assert.match(worlds, /address: 'salem',[\s\S]*?renewal: true/);
  assert.match(worlds, /address: 'odinre',[\s\S]*?renewal: true/);
});

test('the game stack stays private: no published ports, internal database network, secrets only from umiro/.env', async () => {
  const compose = await read('umiro/docker-compose.umiro.yml');
  // ~~assert.ok(!/^\s+ports:/m.test(compose), 'no game port is published to the internet (players come through /umiro/ws/)');~~
  // Round 150: the portal is published on the VPS's own 127.0.0.1 only, so the host nginx can carry the game's WebSockets
  // (Apache ran out of workers past about 150 players). Nothing else is published, and nothing on a public address.
  const published = [...compose.matchAll(/^\s+ports: \[(.*)\]$/gm)].map((m) => m[1]);
  assert.deepEqual(published, ['"127.0.0.1:${UMIRO_PORTAL_HOST_PORT:-2600}:2600"'], 'only the portal, and only on 127.0.0.1');
  assert.ok(!/^\s+ports:\s*$/m.test(compose), 'no other ports block');
  // Round 150 (load test): a world takes more than about 1,000 players only with epoll, a higher connection limit and the
  // matching open-file limit.
  assert.match(await read('umiro/rathena/Dockerfile'), /--enable-epoll=yes --with-maxconn=16384/);
  assert.match(compose, /x-world: &world\n(?:.*\n){0,8}?\s+ulimits:\n\s+nofile: \{ soft: 16384, hard: 16384 \}/);
  assert.match(compose, /umiro:\n\s+name: umiro_internal\n\s+internal: true/);
  assert.match(compose, /uminionnet:\n\s+external: true/);
  assert.match(compose, /TZ: America\/New_York/);
  assert.ok(!/PASSWORD: (?!\$\{)/.test(compose), 'every password comes from umiro/.env');
  assert.match(await read('umiro/.gitignore'), /^\.env$/m);
  const tracked = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'umiro'], { cwd: repo, encoding: 'utf8' }).split('\n');
  assert.ok(!tracked.some(f => /\.(grf|gpf)$/i.test(f) || /(^|\/)DATA\.INI$/i.test(f)), 'no Gravity game data in the repository');
  // The website's own compose file is left alone (its VPS keeps local edits in it; README 21.001).
  assert.ok(!(await read('docker-compose.yml')).includes('umiro'));
});

test('Apache passes /umiro/ to the game containers, with WebSockets for the game bridge', async () => {
  const conf = await read('apache-uhub-proxy.conf');
  assert.match(conf, /^ProxyPass \/umiro\/ws\/ http:\/\/umiro-portal:2600\/umiro\/ws\/ upgrade=websocket$/m);
  assert.match(conf, /^ProxyPass \/umiro\/api\/ http:\/\/umiro-portal:2600\/umiro\/api\/$/m);
  assert.match(conf, /^ProxyPass \/umiro\/play\/ http:\/\/umiro-client:2601\/$/m);
});

test('War of Emperium: Tuesdays and Saturdays 5:30 to 7:30 PM on Odin and Loki; Odin is true to the episodes, with a switch for account 1', async () => {
  const fe = await read('umiro/rathena/npc/umiro_woe_fe.txt');
  for (const piece of ['OnClock1730:', 'OnClock1930:', 'OnAgitInit:', '.@day == TUESDAY || .@day == SATURDAY', '.@now >= 1730 && .@now < 1930', 'AgitStart;', 'AgitEnd;']) assert.ok(fe.includes(piece), piece);
  const se = await read('umiro/rathena/npc/umiro_woe_se.txt');
  for (const piece of ['OnAgitInit2:', 'AgitStart2;', 'AgitEnd2;', '.@now >= 1730 && .@now < 1930']) assert.ok(se.includes(piece), piece);
  for (const world of ['odin', 'loki']) {
    const scripts = await read(`umiro/rathena/worlds/${world}/scripts.conf`);
    assert.match(scripts, /^delnpc: npc\/guild\/agit_controller\.txt$/m, `${world}: rAthena's sample WoE schedule is off`);
    assert.match(scripts, /^npc: npc\/custom\/umiro\/umiro_woe_fe\.txt$/m);
  }
  assert.match(await read('umiro/rathena/worlds/loki/scripts.conf'), /^npc: npc\/custom\/umiro\/umiro_woe_se\.txt$/m);
  assert.match(await read('umiro/rathena/worlds/odin/conf/battle_conf.txt'), /^base_exp_rate: 100$/m);
  const loki = await read('umiro/rathena/worlds/loki/conf/battle_conf.txt');
  assert.match(loki, /^base_exp_rate: 10000$/m);
  assert.match(loki, /^job_exp_rate: 10000$/m);
  assert.match(loki, /^item_rate_card: 1000$/m);
  const gate = await read('umiro/rathena/worlds/odin/episode-gate.txt');
  for (const prefix of ['yuno', 'comodo', 'einbroch', 'rachel', '[0-9]@']) assert.match(gate, new RegExp(`^map-prefix: ${prefix.replace(/[[\]]/g, '\\$&')}$`, 'm'), prefix);
  for (const job of ['2-2/', '2-1a/', 'valkyrie']) assert.match(gate, new RegExp(`^job-script: ${job}$`, 'm'), job);
  assert.ok(!/^map-prefix: (prontera|prt_|payon|pay_|geffen|gef_|morocc|moc_|alberta|izlude|aldebaran|aldeba)/m.test(gate), 'Episode 1 towns and fields stay open');
  // Salem (2026-12-24): no WoE until Episode 4, 2-2 classes locked until their episode, a step switch for account 1.
  const ep4 = gate.slice(gate.indexOf('\nepisode: 4\n'), gate.indexOf('\nepisode: 5\n'));
  for (const line of ['war-of-emperium:', 'map-prefix: prtg_cas', 'map-prefix: payg_cas', 'map-prefix: gefg_cas', 'map-prefix: aldeg_cas']) assert.ok(ep4.includes(line), `Episode 4 has ${line}`);
  assert.match(gate.slice(gate.indexOf('\nepisode: 3\n'), gate.indexOf('\nepisode: 4\n')), /^job-script: 2-2\/$/m, 'the 2-2 classes open with Episode 3');
  for (const step of ['10.1', '10.2', '10.3', '10.4', '11.1', '11.2', '11.3', '6.1', '6.2', '6.3']) assert.match(gate, new RegExp(`^episode: ${step.replace('.', '\\.')}$`, 'm'), `chapter ${step}`);
  assert.ok(fe.includes('callsub(S_EpisodeOpen)') && fe.includes('callfunc("F_UmiEpisodeWoeOpen")'), 'the WoE schedule waits for its episode');
  const sw = await read('umiro/rathena/npc/umiro_episode_gate.txt');
  for (const piece of ['bindatcmd "episode", strnpcinfo(3) + "::OnCommand", 99, 99;', 'prontera,163,192,4\tscript\tEpisode Keeper', 'if (getgroupid() < 99) close;',
    // Two servers (OneeeMorePatchhh): ~~'$umi_episode = .@to / 10;', 'callfunc("F_UmiEpisodeJobs", .@to)'~~ (one step for the world)
    '$umi_episode = .@top / 10;', '$umi_chapter = .@top % 10;', 'callfunc("F_UmiEpisodeJobs", callfunc("F_UmiEpisodeNow"))', 'OnSweep:', '$umi_episode_woe = callfunc("F_UmiEpisodeSteps", -1);',
    'function\tscript\tF_UmiEpisodeSwitch', 'function\tscript\tF_UmiEpisodeServes', '`umiro_athena_open`', 'OnTimer10000:'])
    assert.ok(sw.includes(piece), piece);
  const entry = await read('umiro/rathena/entrypoint.sh');
  for (const piece of ['function\tscript\tF_UmiEpisodeStageOf', 'function\tscript\tF_UmiEpisodeSteps', 'function\tscript\tF_UmiEpisodeJobs', 'if (!getnpcid(0, .@n\\$[.@i])) continue;'])
    assert.ok(entry.includes(piece), piece);
  assert.ok(!/delnpc: \/' >> "\$SCRIPTS"/.test(entry), 'later job scripts are loaded and hidden, not removed, so the switch can show them');
  const lib = await import(path.join(repo, 'umiro/portal/lib.mjs'));
  assert.deepEqual(lib.episodeFromMapreg([]), { step: 11, name: 'Chapter 1, Episode 1', woeStep: 0, woeOpen: true });
  assert.deepEqual(lib.episodeFromMapreg([{ varname: '$umi_episode', value: '3' }, { varname: '$umi_episode_woe', value: '41' }]), { step: 31, name: 'Chapter 1, Episode 3', woeStep: 41, woeOpen: false });
  assert.equal(lib.episodeFromMapreg([{ varname: '$umi_episode', value: '10' }, { varname: '$umi_chapter', value: '3' }, { varname: '$umi_episode_woe', value: '41' }]).name, 'Chapter 3, Episode 4');
});

test('Salem: custom world with daily WoE, custom maps the client knows about, and custom items, monsters and quests', async () => {
  const woe = await read('umiro/rathena/npc/salem/salem_woe.txt');
  for (const piece of ['OnClock1730:', 'OnClock1930:', 'OnAgitInit:', 'OnAgitInit2:', 'AgitStart;', 'AgitStart2;', 'AgitEnd;', 'AgitEnd2;', '.@now >= 1730 && .@now < 1930']) assert.ok(woe.includes(piece), piece);
  assert.ok(!/TUESDAY|SATURDAY/.test(woe), 'Salem holds WoE every day, not only on Tuesdays and Saturdays');
  const scripts = await read('umiro/rathena/worlds/salem/scripts.conf');
  for (const off of ['npc/guild/agit_controller.txt', 'npc/guild2/agit_start_se.txt', 'npc/re/guild3/agit_start_te.txt']) assert.ok(scripts.includes(`delnpc: ${off}`), off);
  const listed = [...scripts.matchAll(/^npc: npc\/custom\/umiro\/(salem\/[\w.]+)$/gm)].map(m => m[1]);
  assert.ok(listed.includes('salem/salem_woe.txt'));
  for (const file of listed) await read(`umiro/rathena/npc/${file}`);
  // Server maps (custom-maps.txt) and the client aliases (map-aliases.txt) list the same custom maps on the same official art.
  const pairs = text => text.split('\n').map(l => l.replace(/#.*/, '').trim()).filter(Boolean).map(l => l.split(/\s+/).slice(0, 2).join('='));
  const server = pairs(await read('umiro/rathena/worlds/salem/custom-maps.txt'));
  const client = pairs(await read('umiro/client/map-aliases.txt'));
  assert.ok(server.length >= 5, 'Salem has its custom maps');
  assert.deepEqual(client, server, 'every custom map has its client alias');
  // ~~assert.match(char_conf, /^start_point: umi_town,/m)~~ (rounds 1 to 151). Round 152 (Salem: "Salem should start in same place
  // as loki and odin"): no start_point lines, so rAthena's own renewal start (the Izlude Academy), as on Loki; a Union Gate in
  // Prontera and Izlude leads to Union Town.
  // ~~assert.ok(!/^start_point/m.test(salem char_conf), 'Salem starts where Loki does')~~ Salem (2026-12-31): Loki, Salem's Server and
  // Athena's renewal server start in the classic Novice Training Grounds, and renewal worlds load its script at start-up.
  for (const w of ['loki', 'salem', 'odin']) assert.match(await read(`umiro/rathena/worlds/${w}/conf/char_conf.txt`), /^start_point: new_1-1,53,111:new_2-1,53,111:new_3-1,53,111:new_4-1,53,111:new_5-1,53,111$/m, `${w} starts in the Training Grounds`);
  assert.match(await read('umiro/rathena/entrypoint.sh'), /npc: npc\/re\/jobs\/novice\/novice\.txt/, 'renewal worlds load the Training Grounds');
  assert.match(await read('umiro/rathena/npc/salem/salem_town.txt'), /^prontera,\d+,\d+,\d+\tduplicate\(UmiUnionGate\)\tUnion Gate#uprt/m);
  assert.match(await read('umiro/rathena/npc/salem/salem_town.txt'), /^izlude,\d+,\d+,\d+\tduplicate\(UmiUnionGate\)\tUnion Gate#uizl/m);
  const salemRates = await read('umiro/rathena/worlds/salem/conf/battle_conf.txt');
  assert.match(salemRates, /^base_exp_rate: 5000$/m); // 50x / 50x / 10x, as Salem set them
  assert.match(salemRates, /^job_exp_rate: 5000$/m);
  assert.match(salemRates, /^item_rate_card: 1000$/m);
  // Custom ids stay clear of official ones.
  const items = await read('umiro/rathena/worlds/salem/db/item_db.yml');
  for (const m of items.matchAll(/^  - Id: (\d+)$/gm)) assert.ok(Number(m[1]) >= 1500001, `item ${m[1]}`);
  const mobs = await read('umiro/rathena/worlds/salem/db/mob_db.yml');
  for (const m of mobs.matchAll(/^  - Id: (\d+)$/gm)) assert.ok(Number(m[1]) >= 31001 && Number(m[1]) <= 31999, `monster ${m[1]}`);
  const quests = await read('umiro/rathena/worlds/salem/db/quest_db.yml');
  for (const m of quests.matchAll(/^  - Id: (\d+)$/gm)) assert.ok(Number(m[1]) >= 70000, `quest ${m[1]}`);
  // rAthena scripts don't know item names: a bare name is an empty variable (item 0) and the reward silently fails.
  // Salem's scripts use item numbers; this keeps the names out (custom ones and the official ones the scripts hand out).
  const names = [...items.matchAll(/^    AegisName: (\w+)$/gm)].map(m => m[1])
    .concat(['Apple', 'Jellopy', 'Sticky_Mucus', 'White_Potion', 'Blue_Potion', 'Wing_Of_Fly', 'Wing_Of_Butterfly', 'Yggdrasilberry', 'Boarding_Halter', 'Old_Card_Album']);
  const bare = new RegExp(`\\b(${names.join('|')})\\b`);
  // Script lines without comments and strings; on header lines (map<TAB>monster<TAB>Display Name<TAB>...) the display name goes too.
  const code = text => text.split('\n').map(l => l.split('//')[0].replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/^([^\t]+\t(?:monster|boss_monster|script|warp|shop|duplicate\([^)]*\))\t)[^\t]*/, '$1'));
  const scriptFiles = (await readdir(path.join(repo, 'umiro/rathena/npc/salem'))).filter(f => f.endsWith('.txt'));
  for (const file of scriptFiles) {
    code(await read(`umiro/rathena/npc/salem/${file}`)).forEach((line, i) => assert.ok(!bare.test(line), `npc/salem/${file}:${i + 1} uses an item name, use its number: ${line.trim()}`));
  }
  for (const block of items.matchAll(/Script: \|\n((?:      .*\n)+)/g)) {
    for (const line of code(block[1])) assert.ok(!bare.test(line), `item_db.yml script uses an item name, use its number: ${line.trim()}`);
  }
  const compose = await read('umiro/docker-compose.umiro.yml');
  assert.match(compose, /umiro-salem:[\s\S]*?MODE: renewal[\s\S]*?UMIRO_WORLD: salem/);
});

test('Salem: the game shows the custom items, quests and maps by name (umiro/client/umiro-text.mjs matches the server)', async () => {
  const { ITEMS, QUESTS, MAPS, overlayKey, withOverlay } = await import(path.join(repo, 'umiro/client/umiro-text.mjs'));
  const items = await read('umiro/rathena/worlds/salem/db/item_db.yml');
  const itemNames = new Map([...items.matchAll(/^  - Id: (\d+)\n    AegisName: \w+\n    Name: (.+)$/gm)].map(m => [Number(m[1]), m[2].trim()]));
  assert.deepEqual(ITEMS.map(i => i.id).sort(), [...itemNames.keys()].sort(), 'every custom item has game text, and only those');
  for (const i of ITEMS) {
    assert.equal(i.name, itemNames.get(i.id), `item ${i.id} has the same name in the game as on the server`);
    assert.ok(i.pic && /^[\x80-\xff]+$/.test(i.pic), `item ${i.id} borrows an official picture`);
  }
  const quests = await read('umiro/rathena/worlds/salem/db/quest_db.yml');
  const questIds = [...quests.matchAll(/^  - Id: (\d+)$/gm)].map(m => Number(m[1])).sort();
  assert.deepEqual(QUESTS.map(q => q.id).sort(), questIds, 'every Salem quest has a title in the game');
  const maps = (await read('umiro/rathena/worlds/salem/custom-maps.txt')).split('\n').map(l => l.replace(/#.*/, '').trim()).filter(Boolean)
    .map(l => { const [map, , ...name] = l.split(/\s+/); return [map, name.join(' ')]; });
  const houseMaps = (await read('umiro/rathena/worlds/salem/house-maps.txt')).split('\n').map(l => l.replace(/#.*/, '').trim()).filter(Boolean)
    .map(l => { const [map, , ...name] = l.split(/\s+/); return [map, name.join(' ')]; });
  assert.deepEqual(Object.entries(MAPS).sort(), [...maps, ...houseMaps].sort(), 'every custom and copied house map has its name in the game');
  // The client server adds these lines after the official table, and only for the tables it knows.
  assert.equal(overlayKey('/data/MapNameTable.txt?x=1'), 'data/mapnametable.txt');
  assert.equal(overlayKey('/data/umi_town.rsw'), null);
  const out = withOverlay('data/idnum2itemdisplaynametable.txt', Buffer.from('501#Red_Potion#\n')).toString('latin1');
  assert.match(out, /^501#Red_Potion#\n[\s\S]*\n1500001#Union_Token#\n/);
  // Read each table the way roBrowser's loadTable does (split on #, rows of 2 or 6 fields): every row must start with an id.
  const sizes = { 'data/questid2display.txt': 6, 'data/mapnametable.txt': 2 };
  for (const key of ['data/idnum2itemdisplaynametable.txt', 'data/idnum2itemresnametable.txt', 'data/idnum2itemdesctable.txt',
    'data/num2itemdisplaynametable.txt', 'data/num2itemresnametable.txt', 'data/num2itemdesctable.txt', 'data/itemslotcounttable.txt',
    'data/questid2display.txt', 'data/mapnametable.txt']) {
    const size = sizes[key] || 2;
    const fields = ('\n' + withOverlay(key, null).toString('latin1')).replace(/\n(\/\/[^\n]+)/g, '').split('#');
    const firsts = [];
    for (let i = 0; i + size <= fields.length; i += size) firsts.push(fields[i].trim());
    assert.ok(firsts.length > 0 && firsts.every(f => /^(\d+|umi_\w+\.rsw|uh\d\d[a-h]\.rsw)$/.test(f)), `${key} rows line up: ${firsts.join(',').slice(0, 120)}`);
  }
});

test('Salem: every house and store starts at 1,000,000 zeny owned by StorytellingSalem, doubles when bought, pays the lottery pot, with signs and public or private homes', async () => {
  const list = await read('umiro/rathena/npc/salem/salem_property_list.txt');
  const rows = [...list.matchAll(/F_UmiPropertyAdd", "(\w+)", "(home|house|store)", "([^"]*)", "(\w+)", (\d+), (\d+), "(\w+)", "([^"]*)"/g)];
  const ids = rows.map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, 'property ids are unique');
  const kinds = k => rows.filter(m => m[2] === k).length;
  assert.ok(kinds('home') >= 20 && kinds('house') >= 100 && kinds('store') >= 200, `homes ${kinds('home')}, houses ${kinds('house')}, stores ${kinds('store')}`);
  assert.ok(rows.every(m => !m[3].includes(':')), 'no ":" in a property name (it would split the menu)');
  // Houses carry their room and where people sent out of it land.
  assert.ok(rows.filter(m => m[1].startsWith('H')).every(m => new RegExp(`"${m[1]}", "\\w+", "[^"]*", "\\w+", \\d+, \\d+, "\\w+", "", "\\w+", (\\d+, ){6}"\\w+", \\d+, \\d+;`).test(list)), 'each house has its room and a way out');
  // Every home (the owner may make it private) has its own doors; every official door it replaces is switched off.
  const doors = [...list.matchAll(/\tscript\tumi_house_([HW]\d+)[a-f]?\tWARPNPC,/g)].map(m => m[1]);
  assert.deepEqual([...new Set(doors)].sort(), rows.filter(m => m[2] === 'home').map(m => m[1]).sort());
  assert.equal((list.match(/\tdisablenpc "/g) || []).length, doors.filter(d => d.startsWith('H')).length);
  // About 1,000 houses in all: town houses plus wild houses on field and dungeon maps, each with a copied indoor room.
  const houses = rows.filter(m => m[1].startsWith('H') || m[1].startsWith('W')).length;
  assert.ok(houses >= 950 && houses <= 1000, `${houses} houses`);
  const { HOUSE_MAPS } = await import(path.join(repo, 'umiro/client/house-maps.mjs'));
  const houseMapLines = (await read('umiro/rathena/worlds/salem/house-maps.txt')).split('\n').map(l => l.replace(/#.*/, '').trim()).filter(Boolean).map(l => l.split(/\s+/));
  assert.deepEqual(Object.entries(HOUSE_MAPS).map(([m, [o]]) => `${m} ${o}`).sort(), houseMapLines.map(([m, o]) => `${m} ${o}`).sort(), 'server and client list the same copied maps');
  for (const m of rows.filter(r => r[1].startsWith('W'))) {
    const room = new RegExp(`"${m[1]}", "home", "[^"]*", "\\w+", \\d+, \\d+, "\\w+", "", "(\\w+)"`).exec(list)[1];
    assert.ok(HOUSE_MAPS[room], `${m[1]}'s room ${room} is a copied map`);
    assert.match(list, new RegExp(`^${room},\\d+,\\d+,0\\twarp\\tumi_exit_${m[1]}\\t`, 'm'), `${m[1]} has a way out`);
  }
  // In the copied maps nobody teleports, memos, warps in or calls monsters with branches.
  for (const map of Object.keys(HOUSE_MAPS)) for (const flag of ['noteleport', 'nomemo', 'nowarpto', 'nobranch']) assert.ok(list.includes(`${map}\tmapflag\t${flag}`), `${map} ${flag}`);
  // A sign (Deed) at every house door and beside every shopkeeper.
  const signs = new Set([...list.matchAll(/\tscript\tDeed#(\w\d+)[a-f]?\t4_BOARD3,/g)].map(m => m[1]));
  assert.deepEqual([...signs].sort(), [...ids].sort());
  const conf = await read('umiro/rathena/worlds/salem/scripts.conf');
  assert.match(conf, /npc: npc\/custom\/umiro\/salem\/salem_property\.txt\nnpc: npc\/custom\/umiro\/salem\/salem_property_list\.txt\nnpc: npc\/custom\/umiro\/salem\/salem_lottery\.txt/);
  const reg = await read('umiro/rathena/npc/salem/salem_property.txt');
  assert.match(reg, /CREATE TABLE IF NOT EXISTS `umiro_deed`/);
  assert.match(reg, /`price` BIGINT UNSIGNED NOT NULL DEFAULT 1000000/, 'every property starts at 1,000,000 zeny');
  assert.match(reg, /\.@price = 1000000;/, 'an unsold property costs 1,000,000 zeny');
  assert.match(reg, /\(\.@owner \? \.@name\$ : "StorytellingSalem"\)/, 'an unsold property belongs to StorytellingSalem, the Lottery Salesman');
  assert.match(reg, /\$umiro_lotto_pot \+= \.@price;/, 'the price paid goes into the lottery pot');
  assert.match(reg, /\.@next = \.@price \* 2;/, 'the price doubles');
  assert.match(reg, /\.@pay = \.@sales \/ 100;\n\t\tif \(\.@pay < 1\) \.@pay = 1;/, 'stores pay 1% of sales, at least 1 zeny');
  assert.match(reg, /^umi_town,\d+,\d+,\d+\tscript\tProperty Registrar#umi\t/m);
  const lotto = await read('umiro/rathena/npc/salem/salem_lottery.txt');
  assert.match(lotto, /^prontera,\d+,\d+,\d+\tscript\tStorytellingSalem#umi\t/m);
  assert.match(lotto, /gettimetick\(2\) \+ 86400/, 'the winner has 24 hours');
  assert.doesNotMatch(lotto, /Free daily ticket|#umi_lotto_free/, 'no free tickets');
  assert.match(lotto, /if \(#umi_lotto_bought\) \{ mes "That's your ticket for today/, 'one ticket a day');
  // Zeny only: nothing touches the website's money or Uminion accounts.
  for (const text of [reg, lotto]) assert.doesNotMatch(text, /PixelTicket|unionDollar|#CASHPOINTS|#KAFRAPOINTS|uhub|https?:/i);
  // Item use delays are in milliseconds (a 5-minute wait is 300000; 300 would be 0.3 seconds).
  const items = await read('umiro/rathena/worlds/salem/db/item_db.yml');
  for (const m of items.matchAll(/Duration: (\d+)/g)) assert.ok(+m[1] >= 1000, `item delay ${m[1]} is in milliseconds`);
  assert.match(items, /Id: 1500015\n    AegisName: Umi_Union_Home_Key/);
  // Odin and Loki don't load any of it.
  for (const world of ['odin', 'loki']) {
    const other = await read(`umiro/rathena/worlds/${world}/scripts.conf`).catch(() => '');
    assert.doesNotMatch(other, /salem_property|salem_lottery/);
  }
});

test('Salem: every script file is loaded, every NPC has its own spot, and every custom map is one the client knows', async () => {
  const dir = path.join(repo, 'umiro/rathena/npc/salem');
  const files = (await readdir(dir)).filter(f => f.endsWith('.txt'));
  const conf = await read('umiro/rathena/worlds/salem/scripts.conf');
  for (const f of files) assert.ok(conf.includes(`npc/custom/umiro/salem/${f}`), `worlds/salem/scripts.conf loads npc/salem/${f}`);
  // No two NPCs (scripts, shops, warps, signs) on the same cell of the same map.
  const seen = new Map();
  for (const f of files) {
    (await read(`umiro/rathena/npc/salem/${f}`)).split('\n').forEach((line, i) => {
      const m = /^([a-z0-9_]+),(\d+),(\d+),\d+\t(?:script|shop|warp|duplicate\([^)]*\))\t([^\t]+)/.exec(line);
      if (!m) return;
      const key = `${m[1]},${m[2]},${m[3]}`;
      assert.ok(!seen.has(key), `${m[4]} (npc/salem/${f}:${i + 1}) stands on the same spot as ${seen.get(key)}: ${key}`);
      seen.set(key, `${m[4]} (npc/salem/${f}:${i + 1})`);
    });
  }
  // Every custom map is one the client can show.
  const custom = new Set((await read('umiro/rathena/worlds/salem/custom-maps.txt')).split('\n').filter(l => l && !l.startsWith('#')).map(l => l.split(/\s+/)[0]));
  const aliases = new Set((await read('umiro/client/map-aliases.txt')).split('\n').filter(l => l && !l.startsWith('#')).map(l => l.split(/\s+/)[0]));
  for (const map of custom) assert.ok(aliases.has(map), `${map} is in client/map-aliases.txt`);
  assert.equal(custom.size, aliases.size, 'custom-maps.txt and map-aliases.txt list the same number of maps');
});

test('Salem: 3,000 quest givers with their own names, 1 quest point each, and the Quest Ranking signpost in Payon', async () => {
  const list = await read('umiro/rathena/npc/salem/salem_quest_givers_list.txt');
  const givers = [...list.matchAll(/^([a-z0-9_]+),(\d+),(\d+),\d+\tduplicate\(UmiQuestGiver\)\t([^#\t]+)#Q(\d{4})\t/gm)];
  assert.equal(givers.length, 3000, '3,000 quest givers');
  assert.equal(new Set(givers.map(g => g[4])).size, 3000, 'each has its own name');
  assert.equal(new Set(givers.map(g => g[5])).size, 3000, 'each has its own number');
  for (const g of givers) assert.ok(`${g[4]}#Q${g[5]}`.length <= 23, `${g[4]}#Q${g[5]} fits the game's 23-letter NPC names`);
  assert.ok(new Set(givers.map(g => g[1])).size >= 300, 'spread over at least 300 maps');
  assert.ok(!givers.some(g => /^(umi_|prontera$|payon$|izlude$|geffen$|morocc$|alberta$)/.test(g[1])), 'on field and dungeon maps, not in towns');
  for (const k of ['item', 'amt', 'local']) {
    const n = [...list.matchAll(new RegExp(`setarray \\$@umi_qg_${k}\\[\\d+\\], ([^;]+);`, 'g'))].reduce((a, m) => a + m[1].split(',').length, 0);
    assert.equal(n, 3000, `3,000 entries in $@umi_qg_${k}`);
  }
  const quests = await read('umiro/rathena/npc/salem/salem_quest_givers.txt');
  assert.match(quests, /^-\tscript\tUmiQuestGiver\t-1,\{/m);
  assert.match(quests, /\.@gain = \(\.@k == callfunc\("F_UmiQGToday"\) \? 3 : 1\);/, '1 quest point per quest, 3 for the Quest of the Day');
  assert.match(quests, /`points` = `points` \+ " \+ \.@gain/);
  assert.match(quests, /^payon,139,158,4\tscript\tQuest Ranking#umi\t/m, 'the signpost stands beside the Payon weapon shop door (payon 135,158)');
  const conf = await read('umiro/rathena/worlds/salem/scripts.conf');
  assert.ok(conf.indexOf('salem_quest_givers.txt') < conf.indexOf('salem_quest_givers_list.txt'), 'the giver template loads before its 3,000 copies');
  for (const w of ['odin', 'loki']) assert.ok(!(await read(`umiro/rathena/worlds/${w}/scripts.conf`)).includes('salem_quest_givers'), `${w} has no Salem quest givers`);
});

test('Salem and Loki: base level 255, job level 70 and every stat capped at 99; Odin keeps the official caps', async () => {
  const salem = await read('umiro/rathena/worlds/salem/db/job_stats.yml');
  assert.equal(await read('umiro/rathena/worlds/loki/db/job_stats.yml'), salem, 'Loki uses the same level tables as Salem');
  assert.match(salem, /^Header:\n  Type: JOB_STATS\n  Version: 4$/m, 'rAthena reads it as a job_stats import');
  const base = [...salem.matchAll(/MaxBaseLevel: (\d+)/g)].map(m => +m[1]);
  const job = [...salem.matchAll(/MaxJobLevel: (\d+)/g)].map(m => +m[1]);
  assert.ok(base.length >= 5 && base.every(n => n === 255), 'every base level cap is 255');
  assert.ok(job.length >= 10 && job.every(n => n === 70), 'every job level cap is 70 (Novice and Baby keep 10 to change job)');
  assert.ok(/- Level: 254\n +Exp: \d+/.test(salem), 'EXP runs to level 254 -> 255');
  assert.ok(/- Level: 255\n +Hp: \d+/.test(salem), 'HP runs to level 255');
  for (const w of ['salem', 'loki']) {
    const conf = await read(`umiro/rathena/worlds/${w}/conf/battle_conf.txt`);
    for (const k of ['max_parameter', 'max_trans_parameter', 'max_third_parameter', 'max_third_trans_parameter', 'max_baby_third_parameter', 'max_extended_parameter', 'max_summoner_parameter', 'max_fourth_parameter'])
      assert.match(conf, new RegExp(`^${k}: 99$`, 'm'), `${w}: ${k} is 99`);
  }
  await assert.rejects(read('umiro/rathena/worlds/odin/db/job_stats.yml'), 'Odin keeps the official level tables');
  assert.ok(!(await read('umiro/rathena/worlds/odin/conf/battle_conf.txt')).includes('max_third_parameter'), 'Odin keeps the official stat caps');
});

test('umiRO README: one guide with every part, chapters and episodes, every round, and every Salem script up to date', async () => {
  const guide = await read('umiro/README.md');
  for (const part of ['# Part 1: Playing and running umiRO', '# Part 2: Chapters and episodes', '# Part 3: The code, part by part',
    '# Part 4: Everything added, round by round', '# Part 5: Testing record', '# Part 6: Every Salem script',
    'The big picture', 'Every file, folder by folder', 'How a player gets into the game', 'What a world does when it starts',
    'Databases and tables', 'rAthena scripts: a short course', "Salem's systems explained", 'How to change things',
    'Lessons learned the hard way', 'Rules that must not be broken', 'Every episode and the lines that belong to it', 'Worked examples'])
    assert.ok(guide.includes(part), `the README has "${part}"`);
  const { readdir, access } = await import('node:fs/promises');
  await assert.rejects(access(path.join(repo, 'umiro/CODE-GUIDE.md')), 'there is one README, not a second guide');
  // Every map-prefix line in Odin's episode gate is explained in Part 2's episode table.
  const gate = await read('umiro/rathena/worlds/odin/episode-gate.txt');
  const part2 = guide.slice(guide.indexOf('# Part 2:'), guide.indexOf('# Part 3:'));
  for (const m of gate.matchAll(/^map-prefix: (\S+)/gm)) assert.ok(part2.includes('`' + m[1] + '`'), `Part 2 explains map-prefix ${m[1]}`);
  for (const m of gate.matchAll(/^job-script: (\S+)/gm)) assert.ok(part2.includes('`' + m[1] + '`'), `Part 2 explains job-script ${m[1]}`);
  const files = (await readdir(path.join(repo, 'umiro/rathena/npc/salem'))).filter(f => f.endsWith('.txt'));
  for (const f of files) assert.ok(guide.includes(`### \`npc/salem/${f}\``), `Part 6 lists ${f}`);
  const { execFileSync } = await import('node:child_process');
  const fresh = execFileSync('python3', [path.join(repo, 'umiro/rathena/tools/gen-code-guide.py')], { encoding: 'utf8' }).trim();
  assert.ok(guide.includes(fresh), 'Part 6 matches the scripts (rerun: python3 tools/gen-code-guide.py --splice ../README.md)');
});

test('Salem: Union item sets use Salem items that can be worn together, and their set lines show in the game text', async () => {
  const combos = await read('umiro/rathena/worlds/salem/db/item_combos.yml');
  assert.match(combos, /^Header:\n  Type: COMBO_DB\n  Version: 1$/m);
  const items = await read('umiro/rathena/worlds/salem/db/item_db.yml');
  const slot = {};
  for (const m of items.matchAll(/AegisName: (\w+)\n[\s\S]*?(?=\n  - Id:|$)/g)) {
    const loc = /Locations:\n\s+(\w+): true/.exec(m[0]);
    if (loc) slot[m[1]] = loc[1];
  }
  const sets = [...combos.matchAll(/- Combo:\n((?:\s+- \w+\n)+)/g)].map(m => [...m[1].matchAll(/- (\w+)/g)].map(x => x[1]));
  assert.ok(sets.length >= 5, 'at least 5 Union item sets');
  for (const set of sets) {
    for (const name of set) assert.ok(slot[name], `${name} is a wearable Salem item`);
    const used = set.map(n => slot[n]).filter(l => l !== 'Both_Accessory');
    assert.equal(new Set(used).size, used.length, `${set.join(' + ')} can be worn together`);
    assert.ok(set.filter(n => slot[n] === 'Both_Accessory').length <= 2, `${set.join(' + ')} needs at most two accessory slots`);
  }
  const text = await read('umiro/client/umiro-text.mjs');
  assert.ok((text.match(/'Set with /g) || []).length >= 8, 'each set piece says what its set gives');
});

test('Salem: the unionDollar exchange has an on/off switch, on since MiniPatchesAgain (Salem, 2026-12-27 and 2026-12-31)', async () => {
  const npc = await read('umiro/rathena/npc/salem/salem_payon_salem.txt');
  const guide = await read('umiro/README.md');
  // ~~Only $umiro_ud_swap~~ OneeeMorePatchhh: the exchange is offered only while Union Tokens are on (F_UmiTokensOn: by itself at
  // Athena's third classes, the Admin Hub switch, or the Game Master's $umiro_ud_swap), and S_Exchange turns anyone away while off.
  assert.match(npc, /\(callfunc\("F_UmiTokensOn"\) \? "Exchange unionDollars for Union Tokens" : ""\)/, 'the exchange is offered only while on');
  assert.match(npc, /S_Exchange:\s*\n\s*mes "\[Salem\]";\s*\n\s*if \(!callfunc\("F_UmiTokensOn"\)\) \{ mes "I'm not exchanging unionDollars right now\."; close; \}/, 'S_Exchange refuses while off');
  // $umiro_ud_swap is still set in one place only, by a Game Master.
  const sets = [...npc.matchAll(/\$umiro_ud_swap\s*=[^=]/g)];
  assert.equal(sets.length, 1, 'set in one place only');
  assert.match(npc, /if \(!\.@gm\) close;[\s\S]*\$umiro_ud_swap = \(\$umiro_ud_swap \? 0 : 1\);/, 'only a Game Master flips it');
  assert.doesNotMatch(npc, /OnInit:[^}]*\$umiro_ud_swap/, 'no OnInit turns it on');
  // Menu choices may not hold a colon (rAthena splits the menu on it).
  assert.doesNotMatch(npc, /"\(GM\) unionDollar exchange[^"]*:/);
  // ~~The guide says it is off~~ MiniPatchesAgain (Salem, 2026-12-31: "we are able to turn it on now"): the guide says it is on, the
  // portal's Admin Hub switch starts on, and how to switch it both ways.
  assert.match(guide, /## Switching the unionDollar exchange on or off\n\n\*\*Now: ON\*\*/);
  const portal = await read('umiro/portal/server.mjs');
  assert.match(portal, /let adminOn = true;/, 'the Admin Hub switch starts on');
  assert.match(portal, /adminOn = r \? r\.v === '1' : true;/, 'until the admin switches it off');
  assert.match(guide, /\*\*Way 0, the Admin Hub \(Uminion user id 1\):\*\*/);
  assert.match(guide, /\*\*Way 1, in the game/);
  assert.match(guide, /\*\*Way 2, on the VPS/);
});

test('every umiRO port sits between 2000 and 2999 (Salem, 2026-12-27)', async () => {
  const compose = await read('umiro/docker-compose.umiro.yml');
  const inRange = (n) => n >= 2000 && n <= 2999;
  const portLines = [...compose.matchAll(/(?:LOGIN|CHAR|MAP|DB)_PORT: "(\d+)"/g)].map((m) => Number(m[1]));
  assert.equal(portLines.length, 20, "three worlds, Athena's renewal server, aRO and ScholahRO (login, char, map), and the database for the worlds and the portal");
  for (const n of portLines) assert.ok(inRange(n), `compose port ${n}`);
  assert.match(compose, /command: \["--port=2606"/, 'the database listens on 2606');
  assert.match(compose, /127\.0\.0\.1:\$\{UMIRO_PORTAL_HOST_PORT:-2600\}:2600/);
  const lib = await read('umiro/portal/lib.mjs');
  for (const m of lib.matchAll(/(?:login|char|map)Port: (\d+)/g)) assert.ok(inRange(Number(m[1])), `portal ${m[1]}`);
  for (const m of (await read('umiro/client/play/umiro-worlds.js')).matchAll(/port: (\d+)/g)) assert.ok(inRange(Number(m[1])), `client ${m[1]}`);
  assert.match(await read('umiro/portal/Dockerfile'), /PORT=2600[\s\S]*EXPOSE 2600/);
  assert.match(await read('umiro/client/Dockerfile'), /PORT=2601[\s\S]*EXPOSE 2601/);
  assert.match(await read('umiro/portal/server.mjs'), /env\.PORT \|\| 2600/);
  assert.match(await read('umiro/client/umiro-client.mjs'), /env\.PORT \|\| 2601/);
  assert.match(await read('umiro/rathena/entrypoint.sh'), /DB_PORT="\$\{DB_PORT:-2606\}"/);
  const readme = await read('umiro/README.md');
  assert.match(readme, /proxy_pass http:\/\/127\.0\.0\.1:2600;/);
  assert.ok(!/127\.0\.0\.1:4100|umiro-portal:4100|umiro-client:3338/.test(readme + await read('apache-uhub-proxy.conf')), 'no old ports left');
});

test('V4.01.01 TheCustomizationBegins: the umiRO window, the game screens, two slots, English text, Button025, admin page (Salem, 2026-12-27)', async () => {
  // The umiRO window: Salem's names, order, notes, info button, no pop-up questions, Log In / Sign Up when signed out.
  const names = await read('includes/uhub/src/features/umiro/umiro-names.ts');
  assert.match(names, /odin: "Athena's Server", loki: "Loki's Server", salem: "Salem's Server"/);
  assert.match(names, /UMIRO_WORLD_ORDER[^=]*= \['loki', 'salem', 'odin'\]/);
  const win = await read('includes/uhub/src/features/umiro/UmiroGame.tsx');
  for (const piece of ["umiRO · uminion.com's Private RagnarokOnline Server*", '*This is a Fan Server, filled with customization; &amp; no association tied to iRO nor Gravity.',
    // ~~'... progress slowly over months]. Not Really Recommended for NewFolk unless'~~ Salem 2026-12-28 A.9: the advice is in Athena's "i" box.
    'Max lvl of: 99/70 (Really Hard & Slow [Chapters & Episodes progress very-slowly- over MONTHS!])', "short: 'Not Really Recommended for NewFolk unless'", "It's Recommended to Start Here",
    'data-umiro-info', 'data-umiro-woe-for', 'data-umiro-auth="login"', 'data-umiro-auth="signup"', "showUhubToast(", "'umiro:toast'", "'umiro:leave'", "'umiro:world'", 'event.source !== frameRef.current?.contentWindow']) {
    assert.ok(win.includes(piece), piece);
  }
  assert.ok(!/^\s*if \(!window\.confirm|^\s*if \(playing && !window\.confirm/m.test(win), 'no "www.uminion.com says" questions');
  // Button025: the yellow double sword closes the uHub and opens the umiRO window.
  const b25 = await read('includes/uhub/src/features/custom-buttons/10,000buttons/1-1000/Button00025.tsx');
  assert.match(b25, /ctx\.closeHub\?\.\(\);/);
  assert.match(b25, /new CustomEvent\('umiro:open'\)/);
  assert.match(await read('includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx'), /closeHub: onClose,/);
  // Admin Hub: umiRO page for account 1 only, backed by an account-1-only portal endpoint.
  const admin = await read('includes/uhub/src/features/profile/AdminHub.tsx');
  assert.match(admin, /data-admin-umiro/);
  assert.match(admin, /import\('\.\.\/umiro\/UmiroAdminPanel'\)/);
  const portal = await read('umiro/portal/server.mjs');
  assert.match(portal, /url\.pathname === '\/umiro\/api\/admin'/);
  assert.match(portal, /who\.member\.id !== config\.adminUminionId/);
  assert.match(portal, /url\.pathname === '\/umiro\/api\/session-login'/);
  assert.match(portal, /CREATE TABLE IF NOT EXISTS \$\{loginTable\('umiro_health'\)\}/);
  // Two character slots on every world (a third is a quest).
  assert.match(await read('umiro/rathena/entrypoint.sh'), /chars_per_account: \$\{UMIRO_CHARS_PER_ACCOUNT:-2\}/);
  const ui = await read('umiro/client/robrowser/patch-umiro-ui.mjs');
  assert.match(ui, /const UMIRO_CHAR_SLOTS = 2;/);
  assert.match(ui, /let the users be able to build more characters in the future by unlocking them through unionTokens or unionDollars/);
  for (const piece of ['umiroBridge.leave()', 'umiroBridge.toast(text)', 'UMIRO_NO_USERCONFIG', '<select class="umiro-world"']) assert.ok(ui.includes(piece), piece);
  assert.match(await read('umiro/client/Dockerfile'), /patch-umiro-ui\.mjs \/src/);
  const page = await read('umiro/client/play/umiro.html');
  assert.match(page, /loadLua: true,/);
  assert.match(page, /usingEnglishProject: true,/);
  assert.match(page, /window\.umiroBridge = /);
  // English text: the community translation is only on the VPS; umiRO's own items and quests are added as the game asks for them.
  const text = await read('umiro/client/umiro-text.mjs');
  for (const piece of ["'systemen/iteminfo_c.lua'", "'systemen/ongoingquests.lub'", "CServerName\\s*=", "$1'umiRO'"]) assert.ok(text.includes(piece), piece);
  const readme = await read('umiro/README.md');
  assert.match(readme, /git clone --depth 1 https:\/\/github\.com\/llchrisll\/ROenglishRE/);
  // The development server runs the same game.
  assert.match(await read('umiro/docker-compose.umiro.preview.yml'), /name: uminion-preview_default/);
  assert.match(await read('local-preview/launch-umiro.ps1'), /docker-compose\.umiro\.preview\.yml/);
  // Privacy and terms say umiRO is run by Salem personally.
  assert.match(await read('app-web/privacy-policy.html'), /umiRO \(the Ragnarok Online game\)/);
  assert.match(await read('includes/uhub/src/features/auth/AuthModal.tsx'), /umiRO:> umiRO \(the "Play umiRO\?" button\)/);
});

test('umiRO window, second round (Salem, 2026-12-27): words, sizes, buttons, WoE and PvP, Athena\'s unlocks, Loki\'s night PvP', async () => {
  const win = await read('includes/uhub/src/features/umiro/UmiroGame.tsx');
  // A: umiRO, never UMIRO (the small label is no longer in capitals).
  assert.ok(!/uppercase[^"]*">umiRO</.test(win), 'the umiRO label is not shown in capitals');
  // C: the "i" has no background.
  assert.match(win, /data-umiro-info=\{world\.id\}/);
  assert.match(win, /background: 'transparent', backgroundColor: 'transparent', boxShadow: 'none', border: '0 solid transparent' \}\} data-umiro-info/);
  // D: three times the old sizes on computers.
  assert.match(win, /UMIRO_TEXT_SCALE = \{ computer: 2, phone: 1\.5 \}/);
  // F, G, J: Salem's words, with "..." and "<<<".
  for (const piece of [
    // round 6 (7A, 7B): the 18+ parts are the "18+" notes now (UMIRO_AGE_NOTES); the about lines keep the rest.
    "(18+only; Not Moderated [There's no one to report to", 'rarely checked mailbox',
    "short: 'umiRO customs: [new maps, quests, mounts, NPCs, &'", "rest: ' more] Latest Chapter/Episode & Classes'", 'Everyone else start here; try', 'Keep the Posvibes up Yall!!',
    'Renewal: Rates 100x / 100x / 10x (Base EXP / Job EXP / drops). Little-to-Medium Customizations',
    'Renewal: Rates 50x / 50x / 10x (Base EXP / Job EXP / drops) Very-Heavy-in-Customizations.',
    'preRenewal: Rates 1x / 1x / 1x (Base EXP / Job EXP / drops) - Classic. Very Very Very-Tiiiiiiny-Modifications. Just a Real, Core, Hard: Game.',
    'This is a Very Heavily Customized Game with PVP also enabled 90% of the week.', 'join usss here at Athena',
    'data-umiro-fold="open"', '&lt;&lt;&lt;', // ~~'data-umiro-recommended'~~ round 6 (D4): the yellow label says it
    // H: WoE on the left, PvP on the right.
    "'WoE: Tuesdays & Saturdays'", "'WoE: Every- Day-'", "'WoE- Becomes Unlocked'", 'PVP:', // round 6 (5A to 5C)
    // F.3, F.4 and Note 4: Athena's steps and the count.
    'data-umiro-athena-group="latest"', "odin: '(18+only. Semi-Moderated-around: Chapter/&Episode Upgrades.)'", // round 6 (D1, D2, 7C)
    'ppl*<sup>2</sup>', 'logged on now at once.', 'data-umiro-athena-count="half"', 'data-umiro-athena-count="reached"',
  ]) assert.ok(win.includes(piece), piece);
  // I: each world's Play button.
  assert.match(win, /linear-gradient\(to top, #7a0000, #ff2b2b\)/);
  assert.match(win, /linear-gradient\(to top, #1e90ff, #f4f8ff\)/);
  assert.match(win, /linear-gradient\(to right, #000, #f4f8ff\)/);
  // Portal: PvP hours and Athena's unlocks.
  const lib = await import(new URL('../../umiro/portal/lib.mjs', import.meta.url));
  const sun4pm = new Date('2026-12-27T21:00:00Z');
  assert.equal(lib.pvpStatus('loki', sun4pm).on, false);
  assert.equal(lib.pvpStatus('loki', new Date('2026-12-28T02:00:00Z')).on, true, 'Loki at 9 PM Eastern');
  assert.equal(lib.pvpStatus('loki', new Date('2026-12-28T12:30:00Z')).on, true, 'Loki at 7:30 AM Eastern');
  assert.equal(lib.pvpStatus('loki', new Date('2026-12-28T13:30:00Z')).on, false, 'Loki at 8:30 AM Eastern');
  assert.equal(lib.pvpStatus('salem', sun4pm).on, true, 'Salem on Sunday');
  assert.equal(lib.pvpStatus('salem', new Date('2026-12-28T17:00:00Z')).on, false, 'Salem on Monday');
  assert.equal(lib.pvpStatus('salem', sun4pm, { force: 2, forceDay: 20261227 }).on, false, "a Game Master's switch for today");
  assert.equal(lib.pvpStatus('odin', sun4pm).rule, 'locked');
  // ~~step 113~~ Round 3 (Salem, 2026-12-27): Athena's PvP waits for the step after the last castles, Chapter 2, Episode 16.
  assert.equal(lib.pvpStatus('odin', sun4pm, { step: 113 }).on, false, 'no PvP at Chapter 3, Episode 11 any more');
  assert.equal(lib.pvpStatus('odin', sun4pm, { step: 162 }).on, true, 'Athena on a weekend from Chapter 2, Episode 16');
  assert.equal(lib.pvpStatus('odin', new Date('2026-12-29T17:00:00Z'), { step: 162 }).on, false, 'Athena on a Tuesday');
  assert.deepEqual(lib.ATHENA_UNLOCKS.map(u => u.need).slice(0, 6), [100, 250, 500, 750, 1000, 1250]); // Salem 2026-12-28 (~~2500~~)
  assert.equal(lib.ATHENA_UNLOCKS.at(-1).step, 201, 'the list goes on through renewal to Herosria');
  assert.equal(lib.athenaStepName(21), 'Chapter 1, Episode 2');
  assert.equal(lib.athenaStepName(103), 'Chapter 3, Episode 4'); // Salem: "Chapter 1 Episode 1" style, umiRO's chapters (2026-12-28)
  const u = lib.athenaUnlocks(11, 60, []);
  assert.deepEqual(u.next.map(n => [n.name, n.need, n.reached]), [['Chapter 1, Episode 2', 100, false], ['Chapter 1, Episode 3', 250, false]]);
  assert.equal(lib.athenaUnlocks(11, 30, [21]).next[0].reached, true, 'once reached, it stays reached');
  const portal = await read('umiro/portal/server.mjs');
  assert.match(portal, /url\.pathname === '\/umiro\/api\/admin\/athena-open'/);
  // ~~if (!row.canOpen) return send(res, 409~~ (OneeeMorePatchhh: each episode on or off by itself, refused only when it's already so)
  assert.match(portal, /if \(wantOpen && row\.open\) return send\(res, 409/);
  // Game: Loki's night PvP, Athena's weekend PvP, and the Admin Hub's request.
  const loki = await read('umiro/rathena/npc/umiro_pvp_loki.txt');
  assert.match(loki, /\.@on = \(\.@h >= 20 \|\| \.@h < 8\);/);
  const odin = await read('umiro/rathena/npc/umiro_pvp_odin.txt');
  assert.match(odin, /callfunc\("F_UmiEpisodeNow"\) >= 162 && \(\.@d == SATURDAY \|\| \.@d == SUNDAY\)/);
  for (const w of ['loki', 'odin']) assert.match(await read(`umiro/rathena/worlds/${w}/scripts.conf`), new RegExp(`npc: npc/custom/umiro/umiro_pvp_${w}\\.txt`));
  // ~~the Admin Hub's request in umiro_requests~~ (OneeeMorePatchhh): the switches table, read every 10 seconds.
  assert.match(await read('umiro/rathena/npc/umiro_episode_gate.txt'), /SELECT `step` FROM `" \+ \.@db\$ \+ "`\.`umiro_athena_open` WHERE `open` = 1/);
  // Admin Hub: green light and a press-twice Open button, no browser pop-up.
  const admin = await read('includes/uhub/src/features/umiro/UmiroAdminPanel.tsx');
  assert.match(admin, /data-umiro-admin-athena/);
  assert.ok(!admin.includes('window.confirm'));
  // Quests 174 to 177.
  const readme = await read('README.md');
  for (const q of [174, 175, 176, 177]) assert.match(readme, new RegExp(`#### \\[[ ~x]\\] Quest ${q}: `));
});

test('umiRO round three (Salem, 2026-12-27, V4.01.02): renewal steps, switches, earlier episodes, one life, Loki names, red skull, mail to Salem, slots', async () => {
  const lib = await import(new URL('../../umiro/portal/lib.mjs', import.meta.url));
  // Athena's steps go on into renewal; renewal steps need renewal rules; every step is built and tested (Episode 4 in round 4, the rest in round 5).
  assert.deepEqual(lib.ATHENA_UNLOCKS.filter(u => u.step >= lib.ATHENA_RENEWAL_STEP).map(u => u.step), [141, 142, 151, 162, 172, 181, 191, 201]);
  assert.equal(lib.ATHENA_PVP_STEP, 162);
  assert.equal(lib.ATHENA_LAST_STEP, 201);
  assert.deepEqual([...lib.ATHENA_READY_STEPS], lib.ATHENA_UNLOCKS.map(u => u.step)); // round 5: every step to Chapter 1, Episode 20
  assert.equal(lib.athenaStepName(21), 'Chapter 1, Episode 2');
  assert.equal(lib.athenaStepName(172), 'Chapter 6, Episode 1');
  assert.equal(lib.athenaStepName(201), 'Chapter 7, Episode 1');
  const gate = await read('umiro/rathena/worlds/odin/episode-gate.txt');
  const gateSteps = [...gate.matchAll(/^episode: (\d+)(?:\.(\d+))?$/gm)].map(m => Number(m[1]) * 10 + Number(m[2] || 1));
  assert.deepEqual(gateSteps, lib.ATHENA_UNLOCKS.map(u => u.step), 'every gate step has its count, and the other way round');
  // Loki's anonymous names: the creation message's name is replaced.
  const msg = Buffer.alloc(36); msg.writeUInt16LE(0x0a39, 0); msg.write('Whatever', 2, 'latin1');
  const out = lib.rewriteMakeCharName(msg, 'Anonymous7');
  assert.equal(out.toString('latin1', 2, 26).replace(/\0+$/, ''), 'Anonymous7');
  assert.equal(lib.rewriteMakeCharName(Buffer.from([0x65, 0x00, 1, 2]), 'x'), null, 'other messages pass untouched');
  const portal = await read('umiro/portal/server.mjs');
  for (const piece of ["'/umiro/api/admin/athena-step'", "'/umiro/api/admin/accounts'", "'/umiro/api/admin/ban'", "'/umiro/api/athena/episode'", "'/umiro/api/athena/revive'", "'/umiro/api/skulls'",
    'export const REVIVE_STEP = 10;', 'export const REVIVE_HOURS = 100;', 'UNION_TOKEN_ID = 1500001', "export async function moveAthenaChars(", "export async function setAthenaStep("]) assert.ok(portal.includes(piece), piece); // ~~athenaMode~~: two servers (OneeeMorePatchhh)
  // Slots: Athena's 1, Loki's 1, Salem's 2, in the servers and the client.
  const compose = await read('umiro/docker-compose.umiro.yml');
  assert.deepEqual([...compose.matchAll(/UMIRO_CHARS_PER_ACCOUNT: "(\d)"/g)].map(m => m[1]), ['1', '1', '1', '2', '2', '2']); // Athena's classic, its renewal server, Loki, Salem, aRO, ScholahRO (copies of Salem's)
  // ~~MODE: ${UMIRO_ATHENA_MODE:-prere}~~ (OneeeMorePatchhh): Athena's classic server stays classic, its renewal server runs renewal.
  assert.match(compose, /umiro-odin:[\s\S]*?MODE: prere/);
  assert.match(compose, /umiro-odinre:[\s\S]*?MODE: renewal[\s\S]*?UMIRO_WORLD: odin[\s\S]*?WORLD_DB: umiro_odinre[\s\S]*?UMIRO_ATHENA_DB: umiro_odin/);
  const ui = await read('umiro/client/robrowser/patch-umiro-ui.mjs');
  assert.match(ui, /UMIRO_CHAR_SLOTS = Object\.freeze\(\{ odin: 1, loki: 1, salem: 2, odinre: 1, aro: 2, scholah: 2 \}\)/);
  assert.match(ui, /umiroSkulls/);
  // Game scripts: loaded on the right worlds.
  const conf = async w => read(`umiro/rathena/worlds/${w}/scripts.conf`);
  assert.match(await conf('odin'), /umiro_athena\.txt/);
  assert.match(await conf('salem'), /umiro_skull\.txt/);
  for (const w of ['odin', 'loki', 'salem']) { assert.match(await conf(w), /umiro_admin\.txt/); assert.match(await conf(w), /umiro_fourth_trial\.txt/); }
  assert.doesNotMatch(await conf('loki'), /umiro_skull\.txt/);
  const athena = await read('umiro/rathena/npc/umiro_athena.txt');
  for (const piece of ['INTERVAL 100 HOUR', 'F_UmiRevivePrice', 'return 100 + 10 * .@n[0];', 'CREATE TRIGGER `umiro_dead_inventory`', 'c_tower1,199,163,4\tscript\tAuctioneer#umiro', "'StorytellingSalem'"]) assert.ok(athena.includes(piece), piece);
  assert.match(await read('umiro/rathena/npc/umiro_pvp_loki.txt'), /"\|prontera\|c_tower1\|"/);
  assert.match(await read('umiro/rathena/npc/umiro_pvp_odin.txt'), /"\|c_tower1\|"/);
  const admin = await read('umiro/rathena/npc/umiro_admin.txt');
  assert.match(admin, /send in-game mail to Salem/);
  const entry = await read('umiro/rathena/entrypoint.sh');
  assert.match(entry, /UMIRO_MAIL_ALIASES="Salem uSalem Admin uAdmin GameMaster uGameMaster"/);
  // Red skull: the game patch, applied by the Dockerfile and checked there.
  const docker = await read('umiro/rathena/Dockerfile');
  assert.match(docker, /COPY tools\/umiro_skull\.hpp src\/map\/umiro_skull\.hpp/);
  assert.match(docker, /grep -q "umiro_skull_note\(sd, src\)" src\/map\/pc\.cpp/);
  assert.match(await read('umiro/rathena/tools/umiro_skull.hpp'), /UMIRO_SKULL_SECONDS = 48 \* 60 \* 60/);
  // The window: picker and revive, mobile pick line, World numbers, WoE dot, Salem's computer fold.
  const win = await read('includes/uhub/src/features/umiro/UmiroGame.tsx');
  for (const piece of ['data-umiro-athena-picker', 'data-umiro-athena-revive', 'Revive? =${price}uniTokens', "UMIRO_PICK_LINE = 'Pick a Server (World) to Start Playing:'",
    "loki: 'World 1:', salem: 'World 2:', odin: 'World 3:'", 'data-umiro-woe-dot', "short: 'umiRO customs: [new maps, quests, mounts, NPCs, &'"]) assert.ok(win.includes(piece), piece);
  const panel = await read('includes/uhub/src/features/umiro/UmiroAdminPanel.tsx');
  for (const piece of ['data-umiro-admin-steps', 'data-umiro-admin-players', 'data-umiro-admin-ban', "'/umiro/api/admin/athena-step'"]) assert.ok(panel.includes(piece), piece);
  assert.ok(!panel.includes('window.confirm'));
  // Salem's 23:19 list (AAA to FFF): WoE gold, a locked slot, staying logged in, skin tones on every world, female first, job names,
  // 100 hours, no music requests.
  assert.match(win, /export const WOE_LIVE_TEXT = '#fcd34d';/);
  assert.ok(!/data-umiro-woe="live"[^>]*red/.test(win) && !win.includes("'font-bold text-red-300'"), 'live WoE is never red');
  assert.match(ui, /card\.classList\.toggle\('umiro-locked', umiroLocked && n === umiroCharSlots\(\)\)/); // until 6 slots (Salem, 2026-12-28)
  assert.match(ui, /content: 'Locked'/);
  assert.match(ui, /window\.umiroNoMusic\) return;/);
  assert.match(await read('umiro/client/play/umiro.html'), /window\.umiroNoMusic = true;/);
  const skin = await read('umiro/client/robrowser/patch-skin-tone.mjs');
  assert.match(skin, /\[\?&\]world=\(odin\|loki\|salem\|odinre\|aro\|scholah\)/); // odinre: Athena's renewal server (OneeeMorePatchhh); aro, scholah: Salem's copies
  assert.match(skin, /updateCharacterGenericGrid\(\\'gender\\', 0\)\(\)/);
  for (const job of ['Swordman', 'Archer', 'Acolyte', 'Summoner']) assert.ok(skin.includes(`['${job}'`), job);
  assert.match(portal, /if \(!WORLD_IDS\.includes\(body\?\.world\)\)/); // every world in lib.mjs WORLDS (aRO and ScholahRO too, 2026-12-31)
  // Salem (2026-12-28): 6 hours after logging in, input or not (no longer 6 hours with no input).
  assert.match(portal, /sessionLogoutMs: Number\(env\.UMIRO_SESSION_LOGOUT_MS \|\| 6 \* 3600_000\)/);
  assert.match(portal, /Date\.now\(\) - loggedInAt >= config\.sessionLogoutMs/);
  assert.doesNotMatch(portal, /lastInput/);
  for (const w of ['odin', 'loki', 'salem']) {
    assert.match(await read(`umiro/rathena/worlds/${w}/conf/packet_conf.txt`), /^stall_time: 21600$/m, `${w} waits 6 hours`);
    // ~~111 everywhere~~ OneeeMorePatchhh: Salem's Server goes to 203 for its Teams (100 + team x 13 + tone).
    assert.match(await read(`umiro/rathena/worlds/${w}/conf/battle_conf.txt`), w === 'odin' ? /^max_cloth_color: 117$/m : /^max_cloth_color: 251$/m, `${w} takes the races (MiniPatchOneMore: 100 + team x 19 + race, up to 251; Athena 100 to 117, no teams)`);
  }
  assert.match(await read('umiro/itemAndSprite_List/README.md'), /## Music and sounds: what to change, and where/);
  assert.match(await read('umiro/rathena/tools/list-client-files.py'), /music-and-sounds\.md/);
  // READMEs: one per world, one quest README per world plus one for all three, and the itemAndSprite_List.
  for (const f of ['README-athena.md', 'README-loki.md', 'README-salem.md', 'quests/README-athena-quests.md', 'quests/README-loki-quests.md', 'quests/README-salem-quests.md', 'quests/README-all-worlds-quests.md', 'itemAndSprite_List/README.md', 'itemAndSprite_List/items.md'])
    assert.ok((await read(`umiro/${f}`)).length > 200, f);
});

test('umiRO window, round five layout (Salem, 2026-12-28): groups with no gaps, platinum PvP, bright rule words, start here, top row, Quests 192 to 194', async () => {
  const win = await readFile(new URL('../../includes/uhub/src/features/umiro/UmiroGame.tsx', import.meta.url), 'utf8');
  const readme = await readFile(new URL('../../README.md', import.meta.url), 'utf8');
  assert.match(win, /data-umiro-woe-group=\{world\.id\}>\{woe\.map\(\(line, i\) => <p key=\{i\} className=\{[^\n]*?style=\{\{ margin: 0 \}\}>/, 'WoE lines have no gap between them');
  assert.match(win, /<p key=\{i\} className=\{[^}]+\} style=\{\{ margin: 0 \}\}><span style=\{PLATINUM_TEXT\} data-umiro-pvp-line>/, 'PvP lines have no gap and are platinum');
  assert.match(win, /backgroundClip: 'text'/, 'platinum is a gradient in the letters');
  assert.match(win, /RULE_WORDS = \/\(preRenewal\|Renewal\|Classic\)\//, 'Renewal, preRenewal and Classic are picked out');
  assert.match(win, /<RatesLine text=\{UMIRO_WORLD_RATES\[world\.id\]\} \/>/, 'the rates line shows them bright gray');
  assert.match(win, /UMIRO_START_HERE = 'Recommended to start here:'/);
  assert.match(win, /\{world\.id === 'salem' && <StartHere fs=\{fs\} \/>\}\s*<button/, 'the label sits right above Salem\'s Play button');
  assert.match(win, /#fcd34d/, 'the job-name yellow');
  assert.match(win, /data-umiro-top-label>umiRO<\/p>\s*<span \/>\s*<Swords/, 'umiRO sits over the swords, alone on the top row');
  assert.match(win, /data-umiro-top-swords \/>\s*(\{\/\*[^]*?\*\/\}\s*)?<h2[^>]*data-umiro-top-title>umiRO · uminion\.com's Private RagnarokOnline Server\*<\/h2>/, 'the title is right beside the swords');
  assert.match(win, /UMIRO_TEXT_SCALE = \{ computer: 2, phone: 1\.5 \}/, 'Salem: "This font size works"');
  for (const q of ['Quest 192: A background picture behind each server\'s title', 'Quest 193: Update the fonts of everything', 'Quest 194: Background pictures for everything in the umiRO window']) assert.ok(readme.includes(q), q);
  assert.ok(readme.includes('**480 x 132 pixels**'), 'Quest 192 gives the title rows\' size');
});

test('Athena\'s steps in umiRO\'s own Chapters and Episodes (Salem, 2026-12-28, "Letsupgrade"): names, counts, the world\'s table', async () => {
  const lib = await import(new URL('../../umiro/portal/lib.mjs', import.meta.url));
  const gate = await readFile(new URL('../../umiro/rathena/npc/umiro_episode_gate.txt', import.meta.url), 'utf8');
  const want = [
    [21, 'Chapter 1, Episode 2', 100], [31, 'Chapter 1, Episode 3', 250],
    [41, 'Chapter 2, Episode 1', 500], [51, 'Chapter 2, Episode 2', 750], [61, 'Chapter 2, Episode 3', 1000], [62, 'Chapter 2, Episode 4', 1250],
    [63, 'Chapter 2, Episode 5', 1500], [71, 'Chapter 2, Episode 6', 1750], [81, 'Chapter 2, Episode 7', 2000], [91, 'Chapter 2, Episode 8', 2250],
    [92, 'Chapter 3, Episode 1', 2500], [101, 'Chapter 3, Episode 2', 5000], [102, 'Chapter 3, Episode 3', 7500], [103, 'Chapter 3, Episode 4', 10000],
    [104, 'Chapter 4, Episode 1', 12500], [111, 'Chapter 4, Episode 2', 15000], [112, 'Chapter 4, Episode 3', 17500], [113, 'Chapter 4, Episode 4', 20000],
    [121, 'Chapter 4, Episode 5', 21000], [122, 'Chapter 4, Episode 6', 22000], [131, 'Chapter 4, Episode 7', 23000], [132, 'Chapter 4, Episode 8', 24000],
    [133, 'Chapter 4, Episode 9', 25000],
    [141, 'Chapter 5, Episode 1', 30000], [142, 'Chapter 5, Episode 2', 32500], [151, 'Chapter 5, Episode 3', 35000], [162, 'Chapter 5, Episode 4', 37500],
    [172, 'Chapter 6, Episode 1', 42000], [181, 'Chapter 6, Episode 2', 45000], [191, 'Chapter 6, Episode 3', 47500],
    [201, 'Chapter 7, Episode 1', 50000],
  ];
  assert.deepEqual(lib.ATHENA_UNLOCKS.map(u => [u.step, lib.athenaStepName(u.step), u.need]), want, 'Salem\'s list, in order');
  assert.equal(lib.athenaStepName(11), 'Chapter 1, Episode 1');
  assert.equal(lib.stepOfName(2, 1), 41);
  assert.equal(lib.stepOfName(2, 9), 0);
  // The world's own table says the same (F_UmiEpisodeNames: step, chapter, episode).
  const block = gate.slice(gate.indexOf('function\tscript\tF_UmiEpisodeNames'), gate.indexOf('.@n = getarraysize(.@t);'));
  const nums = (block.slice(block.indexOf('setarray .@t[0],') + 16).match(/\d+/g) || []).map(Number);
  const world = [];
  for (let i = 0; i + 2 < nums.length; i += 3) world.push([nums[i], `Chapter ${nums[i + 1]}, Episode ${nums[i + 2]}`]);
  assert.deepEqual(world, lib.ATHENA_STEP_NAMES.map(n => [n.step, lib.episodeStepName(n.step)]), 'the game and the window name every step the same way');
  assert.match(gate, /@episode <chapter> \[ep\]/, '@episode takes umiRO\'s chapter, then episode');
  assert.match(gate, /\.@p\$ == "step"/, '@episode step <number>'); // OneeeMorePatchhh: also on|off, upto, all, none
});

test('umiRO window, round six (Salem, 2026-12-28, 05:14 UTC): 18+ notes, Athena\'s two rows, start-here point, short WoE and PvP lines, title', async () => {
  const win = await readFile(new URL('../../includes/uhub/src/features/umiro/UmiroGame.tsx', import.meta.url), 'utf8');
  assert.match(win, /loki: "\(18\+only; Not Moderated \[There's no one to report to but a rarely checked mailbox\./, 'Loki\'s 18+ note');
  assert.match(win, /salem: '\(18\+only; Semi-Moderated \["We\\'re all just trying to have fun" -vibes\..*Posvibes up Yall!!"\]\)'/, 'Salem\'s 18+ note, whole');
  assert.match(win, /odin: '\(18\+only\. Semi-Moderated-around: Chapter\/&Episode Upgrades\.\)'/, 'Athena\'s 18+ note');
  assert.match(win, /loki: \{ short: 'Latest Chapter\/Episode & Classes' \}/, 'Loki\'s about line no longer carries the 18+ text');
  assert.ok(!/salem: \{\s*\/\/[^\n]*\n\s*short: 'umiRO customs[^']*18\+only/.test(win), 'nor Salem\'s');
  assert.match(win, /<AgeNote world=\{world\.id\} fs=\{fs\} \/>/, 'the 18+ label on every world');
  assert.match(win, />18\+<\/button>/);
  assert.match(win, /onMouseEnter=\{\(\) => setOpen\(true\)\}/, 'hover shows it');
  assert.match(win, /addEventListener\('pointerdown', away\)/, 'a tap elsewhere hides it');
  assert.match(win, /data-umiro-athena-group="text">\{stepLine\}<\/p>\s*<div[^>]*data-umiro-athena-group="first">/, 'the step beside the first unlock');
  // ~~'"Latest ..." beside the second unlock'~~ Salem 2026-12-28 A.7: the words are gone; the second unlock keeps its place.
  // ~~<span data-umiro-athena-group="latest" />~~ MiiiiniPatch (Salem, 2026-12-30, C): that space holds "Athena's episode:" now.
  assert.match(win, /<div className="min-w-0" data-umiro-athena-group="latest">\{episodeBox\}<\/div>\s*\{blue\.length/, 'the second unlock keeps its place on the right');
  assert.doesNotMatch(win, /latestLine/);
  assert.match(win, /TIP_LEFT = '0\.9em'/); assert.match(win, /flex justify-start" data-umiro-start-here/, 'start-here at the left, its point from the left side');
  // Salem 2026-12-28 A.3, A.5: the notes end after the server's kind.
  assert.ok(win.includes("salem: { short: 'Max lvl 255/70 (A Medium-Hard Server)' }"), 'Salem\'s note (A.5)');
  assert.ok(win.includes("loki: { short: 'Max lvl 255/70 (An Easy-Medium Server)' }"), 'Loki\'s note (A.3, AA)');
  // A.1: "Tue 5:30PM" (~~dayBare~~).
  assert.match(win, /\['WoE: Tuesdays & Saturdays', w \? \(w\.active \? `Live now, until \$\{tight\(w\.currentEnd\)\}` : `Next WoE: \$\{dayTight\(w\.nextStart\)\}`\)/);
  assert.match(win, /\['WoE: Every- Day-', `From \$\{tight\(start\)\}-\$\{tight\(end\)\}`\]/); // MiniPatchOneMore A
  assert.match(win, /\['WoE- Becomes Unlocked', `During: \$\{shortStep\(w\.opensAt\)\}`\]/);
  // A.2, A.6: one line each.
  // minatureModifications: "8PM-8AM" alone, and "Su Tu We Th".
  assert.match(win, /pvp = \[`\$\{tight\(p\.nextStart, false\)\}-\$\{tight\(p\.nextEnd, false\)\}`\];/);
  assert.match(win, /else if \(p\.rule === 'days'\) pvp = \[\(p\.days \?\? \[\]\)\.map\(d => DAY_TWO\[d\]\)\.join\(' '\)\];/);
  assert.ok(win.includes("const DAY_TWO = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];"));
  assert.match(win, /className=\{p\.rule === 'nightly' \|\| p\.rule === 'days' \? 'whitespace-nowrap' : ''\}/);
  assert.match(win, /`PVP: \$\{shortStep\(p\.opensAt\)\}`/); // DD (~~PVP Opens~~)
  assert.match(win, /<p className="whitespace-nowrap" style=\{\{ margin: 0 \}\}><span style=\{PLATINUM_TEXT\} data-umiro-pvp-head>/);
  assert.match(win, /nameLines\(first\.name\)\[1\]/); // EE
  assert.match(win, /<AthenaCount key="count" world=\{x\} fs=\{fs\} icon=\{icon\} small \/>/); // MiniPatchOneMore: count in the small print
  assert.ok(win.includes("pvp = ['Then on Weekends;', 'Midnight to Midnight.'];"), 'A.8: two lines');
  // A.9: Athena's advice in its "i" box; A.10: Log In and Sign Up first, then the words.
  assert.match(win, /world\.id === 'odin' && <p className="mt-1" data-umiro-info-extra><More text=\{UMIRO_ATHENA_INFO_EXTRA\} \/><\/p>/);
  assert.match(win, /data-umiro-auth="signup">Sign Up<\/Button>\s*<\/>\}\s*<p className="min-w-0 flex-1" data-umiro-signed-out-text>\{UMIRO_SIGNED_OUT_TEXT\}<\/p>/);
  assert.ok(win.includes("'Log in to Uminion to play umiRO. the game uses the same username and password for initial-Log-in.'"));
  assert.match(win, /top: '-0\.09em' \}\} data-umiro-top-title/, 'the title a few pixels up');
});

test('umiRO Teams on Salem\'s Server (Salem, 2026-12-28, OneeeMorePatchhh): picker, look number, game rules, rankings, Salem only', async () => {
  const picker = await read('umiro/client/robrowser/patch-skin-tone.mjs');
  assert.match(picker, /function umiroAddTeamPicker\(root, model\) \{\n\tif \(!umiroIsSalem\(\)/, 'the picker shows on Salem\'s Server only');
  for (const t of ['No Team', 'Black (Onyx)', 'Red (Fire)', 'Blue (Water)', 'Gold (Lightning)', 'Green (Earth)', 'Pink (Power)', 'Purple (Ghost)']) assert.ok(picker.includes(`'${t}'`), t);
  assert.equal((picker.match(/^\t'[A-Za-z ()]+Team[^']*: /gm) || []).length, 8, 'Salem\'s eight explanations');
  assert.match(picker, /'GhostTeam \(PurpleTeam\): deals triple the magical damage/);
  const server = await read('umiro/portal/server.mjs');
  assert.match(server, /if \(team && !salemLike\(body\.world\)\) return \{ status: 400/, "the portal refuses a team on the other worlds (Salem's Server and its copies have Teams)");
  const scripts = await read('umiro/rathena/worlds/salem/scripts.conf');
  assert.match(scripts, /^npc: npc\/custom\/umiro\/salem\/salem_teams\.txt$/m);
  for (const w of ['odin', 'loki']) assert.doesNotMatch(await read(`umiro/rathena/worlds/${w}/scripts.conf`), /salem_teams/);
  const teams = await read('umiro/rathena/npc/salem/salem_teams.txt');
  assert.match(teams, /\$umi_team_rule = 1;/);
  assert.match(teams, /bindatcmd "teamrankings"/);
  assert.match(teams, /GREATEST\(0, `points` \+/, 'the ranking never goes below 0');
  const hpp = await read('umiro/rathena/tools/umiro_teams.hpp');
  assert.match(hpp, /if \(ta != UT_NONE && ta == tb && !woe\) return 0;/, 'the same team can\'t hurt each other outside the War of Emperium');
  const docker = await read('umiro/rathena/Dockerfile');
  assert.match(docker, /COPY tools\/umiro_teams\.hpp src\/map\/umiro_teams\.hpp/);
  assert.match(docker, /grep -q "umiro_team_damage\(src, bl, flag" src\/map\/battle\.cpp/);
  assert.match(await read('umiro/README-salem.md'), /## Teams \(Salem's BB, OneeeMorePatchhh, 2026-12-28\)/);
  assert.match(await read('README.md'), /#### \[ \] Quest 195 \(optional\): A third, gender-neutral choice on the creation screen/);
});

test('umiRO OneeeMorePatchhh (Salem, 2026-12-28, 07:19 UTC): Union Tokens on every world, team change, 1,000-monster trial, window list', async () => {
  const lib = await import(path.join(repo, 'umiro/portal/lib.mjs'));
  assert.equal(lib.TOKENS_AUTO_STEP, 141, 'Union Tokens turn on with the third classes (Chapter 5, Episode 1)');
  assert.equal(lib.tokensOn({ adminOn: false, athenaStep: 133 }), false);
  assert.equal(lib.tokensOn({ adminOn: false, athenaStep: 141 }), true, 'by themselves');
  assert.equal(lib.tokensOn({ adminOn: true, athenaStep: 11 }), true, 'or earlier by the admin');
  assert.deepEqual([lib.TOKEN_LOG_DAYS, lib.TOKEN_ERROR_LOG_DAYS], [7, 90]);
  const server = await read('umiro/portal/server.mjs');
  assert.match(server, /for \(const world of WORLDS\.map\(w => w\.id\)\) done \+= await processWorldExchanges\(world, fetchImpl\);/, 'every world has its own exchange');
  assert.match(server, /request_key: `umiro-\$\{world\}-\$\{row\.id\}`/);
  assert.match(server, /if \(url\.pathname === '\/umiro\/api\/admin\/tokens'\)/);
  assert.match(server, /DELETE l FROM \$\{loginTable\('umiro_token_log'\)\} l LEFT JOIN/, '7 days, 90 with an error');
  // Two servers: the revive takes the tokens on the Athena's server the dead character is on (~~odinTable('inventory')~~).
  assert.match(server, /FROM \$\{T\('inventory'\)\} i JOIN \$\{T\('char'\)\} c/, "Athena's revive takes Athena's own tokens");
  for (const w of ['loki', 'odin', 'salem']) {
    const conf = await read(`umiro/rathena/worlds/${w}/scripts.conf`);
    assert.match(conf, /^npc: npc\/custom\/umiro\/umiro_tokens\.txt$/m, `${w} reads the switch`);
    if (w !== 'salem') {
      assert.match(conf, /^npc: npc\/custom\/umiro\/umiro_token_exchange\.txt$/m, `${w} has the exchanger`);
      assert.match(await read(`umiro/rathena/worlds/${w}/db/item_db.yml`), /Id: 1500001\n {4}AegisName: Umi_Union_Token/, `${w} has its own Union Token`);
    }
  }
  const exchange = await read('umiro/rathena/npc/umiro_token_exchange.txt');
  assert.match(exchange, /`state` = 'paid' AND `credited` = 0/, 'tokens only for paid rows');
  assert.match(await read('umiro/rathena/npc/umiro_tokens.txt'), /return \(\$@umi_tokens_on \|\| \$umiro_ud_swap\);/);
  assert.match(await read('umiro/rathena/npc/salem/salem_payon_salem.txt'), /if \(!callfunc\("F_UmiTokensOn"\)\) \{ mes "I'm not exchanging unionDollars right now\."; close; \}/);
  const lottery = await read('umiro/rathena/npc/salem/salem_lottery.txt');
  assert.match(lottery, /"Change my team"/);
  assert.match(lottery, /`points` = `points` - 100 WHERE `char_id` = " \+ getcharid\(0\) \+ " AND `points` >= 100/, '100 ranking points');
  assert.match(lottery, /delitem 1500001, 24;/, '24 Union Tokens once tokens are on');
  assert.match(lottery, /if \(\.@tokens >= 0\) \.@how = select/, 'the token choice shows only while tokens are on');
  assert.match(await read('umiro/rathena/npc/umiro_fourth_trial.txt'), /return \$@umi_fourth_need \? \$@umi_fourth_need : 300;/);
  assert.match(await read('umiro/rathena/npc/salem/salem_classes.txt'), /\$@umi_fourth_need = 1000;/, "Salem's trial: 1,000 monsters");
  const admin = await read('includes/uhub/src/features/umiro/UmiroAdminPanel.tsx');
  for (const piece of ['data-umiro-admin-tokens', 'data-umiro-tokens-switch', "'/umiro/api/admin/tokens'", 'data-umiro-tokens-filter', 'Failed or errors']) assert.ok(admin.includes(piece), piece);
  assert.match(await read('README.md'), /#### \[ \] Quest 196: Terms of use and privacy policy for Union Tokens/);
  assert.match(await read('uhub-api/server/store/union-dollars.ts'), /These tokens stay on \$\{worldName\}/);
  // the skin from the head's skin row, and the checker opens the game data
  assert.match(await read('umiro/client/skin-palettes.mjs'), /export const HEAD_SKIN_ROW = \[128, 129, 130, 131, 132, 133, 134, 135\];/);
  assert.match(await read('umiro/client/check-skin.mjs'), /await Client\.init\(\);/);
});

test("umiRO OneeeMorePatchhh: Athena's two servers, every episode its own switch, characters move with the episode (Salem, 2026-12-28)", async () => {
  const compose = await read('umiro/docker-compose.umiro.yml');
  assert.match(compose, /umiro-db-setup:[\s\S]*?MYSQL_PWD: \$\{UMIRO_DB_ROOT_PASSWORD/, 'a later database is made on a server that already has the others');
  assert.match(compose, /umiro-db-setup:\n\s+condition: service_completed_successfully/, 'the worlds wait for it');
  assert.match(compose, /UMIRO_SERVER_PASSWORD: \$\{UMIRO_ODINRE_SERVER_PASSWORD:-\$\{UMIRO_ODIN_SERVER_PASSWORD\}\}/, "works before umiro/.env has its own line");
  assert.match(compose, /LOGIN_PORT: "2640"[\s\S]*?CHAR_PORT: "2641"[\s\S]*?MAP_PORT: "2642"/);
  const dbs = await read('umiro/db/01-umiro-databases.sql');
  assert.match(dbs, /CREATE DATABASE IF NOT EXISTS umiro_odinre/);
  assert.match(dbs, /GRANT ALL PRIVILEGES ON umiro_odinre\.\* TO 'umiro'@'%';/);
  const gate = await read('umiro/rathena/npc/umiro_episode_gate.txt');
  for (const piece of ['if (checkre(0)) return (getarg(0) >= 141);', 'function\tscript\tF_UmiEpisodeIsOpen', 'if (@umi_choice > 0 && callfunc("F_UmiEpisodeIsOpen", @umi_choice)) return @umi_choice;',
    'just closed for now (maintenance)', 'callfunc "F_UmiEpisodeSet", .@old, "the move to two servers (was step " + .@old + ")";', '@episode upto <number>'])
    assert.ok(gate.includes(piece), piece);
  const athena = await read('umiro/rathena/npc/umiro_athena.txt');
  assert.ok(athena.includes('runs on Athena\'s other server') && athena.includes('is closed for now (maintenance)') && athena.includes('make a new character for this one'));
  const entry = await read('umiro/rathena/entrypoint.sh');
  assert.match(entry, /\('athena_db', '\$\(sqlq "\$\{UMIRO_ATHENA_DB:-\$WORLD_DB\}"\)'\)/);
  assert.match(entry, /INSERT IGNORE INTO umiro_item_known/);
  const lib = await import(path.join(repo, 'umiro/portal/lib.mjs'));
  // The same class steps in the portal and the world (F_UmiJobStep), so a move and a login agree.
  for (const [c, step] of [[0, 11], [14, 31], [23, 41], [4001, 91], [4046, 103], [24, 104], [4054, 141], [4218, 162], [4252, 172]]) {
    assert.equal(lib.athenaJobStep(c), step, `class ${c}`);
  }
  for (const line of ['if (.@c >= 4252) return 172;', 'if (.@c == 4218 || .@c == 4220) return 162;', 'if (.@c >= 4054) return 141;', 'if (.@c >= 4046 && .@c <= 4049) return 103;', 'if (.@c >= 4001 && .@c <= 4045) return 91;', 'if (.@c == 24 || .@c == 25) return 104;', 'if (.@c == 23) return 41;', 'if (.@c >= 14 && .@c <= 21) return 31;'])
    assert.ok(athena.includes(line), line);
  const server = await read('umiro/portal/server.mjs');
  for (const piece of ["for (const w of ['odinre', 'odin'])", 'umiro_athena_stash', "stayed.push({ name, why: 'class', opensAt: athenaStepName(jobStep) })", "stayed.push({ name, why: 'no free slot' })",
    "if (Number(on.n)) { await conn.rollback(); return { status: 409, body: { error: \"Log out of Athena's Server first, then pick the episode again.\" } }; }",
    "world: world === 'odinre' ? 'odin' : world", 'worlds: status.worlds.filter(w => !w.hidden && (worldOpenTo(w.id, memberId) || config.copiesOpenForTests))'])
    assert.ok(server.includes(piece), piece);
  const game = await read('includes/uhub/src/features/umiro/UmiroGame.tsx');
  assert.match(game, /<span>Athena's episode:<\/span>/);
  assert.match(game, /disabled=\{x\.open === false && x\.step !== athena\.choice\}/);
  assert.match(game, /setPlaying\(world\.id === 'odin' && account\?\.athena\?\.world === 'odinre' \? 'odinre' : world\.id\)/);
  const admin = await read('includes/uhub/src/features/umiro/UmiroAdminPanel.tsx');
  assert.match(admin, /Each episode switches on or off by itself, in any order\./);
  assert.match(await read('umiro/client/play/umiro.html'), /asked === 'odinre' \|\| asked === 'aro' \|\| asked === 'scholah' \? asked : 'odin'/);
  assert.match(await read('umiro/tests/e2e-athena-dropdown.mjs'), /many off, some on/);
});

test('umiRO character slots for Union Tokens (Salem, 2026-12-28): 100 then double, 6 at most, the character server holds accounts to them', async () => {
  const slots = await read('umiro/rathena/npc/umiro_char_slots.txt');
  // MiiiiniPatch (Salem, 2026-12-30): ~~'return 100 * pow(2, getarg(0));', 'delitem 1500001, .@price;', 'Nothing was taken.'~~: 1 Union Token
  // each, paid by F_UmiPayTokens (the bag's tokens, then uminion's; it says "Nothing was taken." itself when short).
  for (const piece of ['return 6;', 'return 1;', '`bought` = IF(`bought` = " + .@bought + ", `bought` + 1, `bought`)',
    'callfunc("F_UmiPayTokens", .@price, "Character slot " + (.@have + 1), getarg(0))', 'the most there can be.', 'Log out to the character screen to see it.'])
    assert.ok(slots.includes(piece), piece);
  const hpp = await read('umiro/rathena/tools/umiro_slots.hpp');
  assert.match(hpp, /#define UMIRO_MAX_SLOTS 6/);
  assert.match(hpp, /'athena_db'/);
  const docker = await read('umiro/rathena/Dockerfile');
  assert.ok(docker.includes('COPY tools/umiro_slots.hpp src/char/umiro_slots.hpp'));
  assert.ok(docker.includes('sd->char_slots = umiro_char_slots(sd->account_id, sd->char_slots);'));
  for (const w of ['odin', 'loki', 'salem'])
    assert.match(await read(`umiro/rathena/worlds/${w}/scripts.conf`), /npc: npc\/custom\/umiro\/umiro_char_slots\.txt/, w);
  // CHANGEEEPATCH (Salem, 2027-01-01): "Ghost should only cost 1 token in character creation or else its 100 tokens."
  assert.match(await read('umiro/rathena/npc/umiro_token_exchange.txt'), /select\("Exchange unionDollars:Buy a character slot:Not now", \(umi_races_live \? "Become the Ghost race \(100 tokens\)" : ""\)\)/);
  assert.match(await read('umiro/rathena/npc/salem/salem_payon_salem.txt'), /select\("Emperium \(3 tokens\):A character slot \(1 token\):The Ghost race \(100 tokens\):Nothing"\)/);
  const ui = await read('umiro/client/robrowser/patch-umiro-ui.mjs');
  assert.match(ui, /export const UMIRO_MAX_SLOTS = 6;/);
  assert.ok(ui.includes('window.__umiroServerSlots = pkt.dummy1_beginbilling | 0;'));
  assert.ok(ui.includes('Buy this slot for 1 Union Token from Salem outside the Payon weapon shop.')); // MiiiiniPatch: 1 token each
  const server = await read('umiro/portal/server.mjs');
  assert.ok(server.includes("SELECT bought FROM ${odinTable('umiro_char_slots')} WHERE account_id = ?"));
  assert.ok(server.includes('return `${base} ${k}`;'), "a member's second Loki character: AnonymousN 2");
  assert.match(await read('umiro/tests/e2e-slots.mjs'), /each slot costs 1 Union Token/);
});
