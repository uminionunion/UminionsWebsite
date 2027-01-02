// aRO ("AfricanRO") and ScholahRO (Salem, 2026-12-31): "two more servers that work exactly like Salem's Server right now ... only user
// id 1 and user id 3 will be able to see these two new servers"; "Play aRO" under Loki's card, ScholahRO under Salem's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFile(path.join(repo, p), 'utf8');

test('aRO and ScholahRO: copies of Salem, open to user ids 1 and 3 only (portal)', async () => {
  const lib = await import(pathToFileURL(path.join(repo, 'umiro/portal/lib.mjs')).href);
  for (const id of ['aro', 'scholah']) {
    const w = lib.WORLDS.find((x) => x.id === id);
    assert.ok(w, id);
    assert.equal(w.like, 'salem');
    assert.deepEqual(w.onlyFor, [1, 3]);
    assert.equal(w.rates, '50x / 50x / 10x');
    assert.ok(lib.salemLike(id));
    assert.ok(lib.worldOpenTo(id, 1) && lib.worldOpenTo(id, 3));
    for (const other of [0, 2, 4, 10, null]) assert.equal(lib.worldOpenTo(id, other), false, `${id} closed to ${other}`);
    assert.deepEqual(lib.pvpStatus ? Object.keys(lib.pvpStatus(id, new Date())).sort() : [], lib.pvpStatus ? Object.keys(lib.pvpStatus('salem', new Date())).sort() : []);
  }
  assert.equal(lib.salemLike('loki'), false);
  for (const id of ['odin', 'loki', 'salem']) assert.ok(lib.worldOpenTo(id, 2), `${id} open to everyone`);
  const server = await read('umiro/portal/server.mjs');
  assert.ok(server.includes('worldOpenTo(target.world, who.member.id)'), 'the game bridge checks the member');
  assert.ok(server.includes("if (who.status === 401) return reject(401, 'Unauthorized');"));
  assert.ok(server.includes("copiesOpenForTests: env.UMIRO_TESTS_OPEN_COPIES === 'yes-tests-only'"));
});

test('aRO and ScholahRO: game servers, ports 2650s and 2660s, own databases, Salem\'s image', async () => {
  const compose = await read('umiro/docker-compose.umiro.yml');
  assert.doesNotMatch(compose, /UMIRO_TESTS_OPEN_COPIES/, 'the test-only switch is never in the VPS compose file');
  for (const [svc, world, ports, acct] of [['umiro-aro', 'aro', [2650, 2651, 2652], 5], ['umiro-scholah', 'scholah', [2660, 2661, 2662], 6]]) {
    const block = compose.split(/\n  (?=umiro-)/).find((b) => b.startsWith(`${svc}:`));
    assert.ok(block, svc);
    assert.match(block, /image: umiro-world:salem/);
    assert.doesNotMatch(block, /build:/);
    assert.match(block, new RegExp(`UMIRO_WORLD: "?${world}"?`));
    assert.match(block, /UMIRO_MOB_HARDER: "10"/);
    assert.match(block, /UMIRO_MOB_HARDER_EMPERIUM: "1"/);
    assert.match(block, /UMIRO_CHARS_PER_ACCOUNT: "2"/);
    assert.match(block, new RegExp(`UMIRO_SERVER_ACCOUNT_ID: "${acct}"`));
    assert.match(block, new RegExp(`WORLD_DB: umiro_${world}`));
    for (const p of ports) assert.ok(block.includes(`"${p}"`), `${svc} ${p}`);
  }
  assert.match(await read('umiro/db/01-umiro-databases.sql'), /umiro_aro[\s\S]*umiro_scholah/);
  const docker = await read('umiro/rathena/Dockerfile');
  assert.match(docker, /sed -i 's\/\^#define MAX_SERVERS 5 \/#define MAX_SERVERS 30 \/' src\/login\/login\.hpp/);
  const salemConf = await read('umiro/rathena/worlds/salem/scripts.conf');
  assert.equal(await read('umiro/rathena/worlds/aro/scripts.conf'), salemConf, "aRO runs Salem's scripts");
  // ScholahROv1.0.00: ScholahRO runs its own copies of the same scripts, in the same order.
  const names = (c) => [...c.matchAll(/^npc: npc\/custom\/umiro\/(\S+)$/gm)].map((m) => m[1].split('/').pop());
  assert.deepEqual(names(await read('umiro/rathena/worlds/scholah/scripts.conf')), names(salemConf), "ScholahRO's own copy of each of Salem's scripts");
});

test("aRO and ScholahRO: the window's buttons, the game page and the client", async () => {
  const game = await read('includes/uhub/src/features/umiro/UmiroGame.tsx');
  assert.match(game, /function CopyPlay\(/);
  assert.match(game, /<CopyPlay copy=\{UMIRO_COPY_UNDER\[world\.id\]\}/);
  assert.match(game, /className="mt-auto pt-3" data-umiro-copy=\{copy\}/, 'at the bottom of the card');
  const names = await read('includes/uhub/src/features/umiro/umiro-names.ts');
  assert.match(names, /UMIRO_COPY_NAMES: Record<UmiroCopyId, string> = \{ aro: 'aRO', scholah: 'ScholahRO' \}/);
  assert.match(names, /UMIRO_COPY_UNDER: Partial<Record<UmiroWorldId, UmiroCopyId>> = \{ loki: 'aro', salem: 'scholah' \}/);
  const page = await read('umiro/client/play/umiro.html');
  assert.match(page, /salemLike: id === 'salem' \|\| id === 'aro' \|\| id === 'scholah'/);
  const worlds = await read('umiro/client/play/umiro-worlds.js');
  assert.match(worlds, /aro: \{\s*display: 'aRO'[\s\S]*?port: 2650/);
  assert.match(worlds, /scholah: \{\s*display: 'ScholahRO'[\s\S]*?port: 2660/);
  const skin = await read('umiro/client/robrowser/patch-skin-tone.mjs');
  assert.match(skin, /return w === 'salem' \|\| w === 'aro' \|\| w === 'scholah';/, 'Teams on the copies');
  assert.match(skin, /w === 'salem' \|\| w === 'loki' \|\| w === 'aro' \|\| w === 'scholah' \? \{ races: null, powers: true \}/, 'every race on the copies');
  assert.match(await read('uhub-api/server/union-tokens.ts'), /aro: "aRO", scholah: "ScholahRO"/);
});

test("aRO and ScholahRO: each has its own list of sprites and code (Salem, 2026-12-31)", async () => {
  for (const [world, name] of [['aro', 'aRO'], ['scholah', 'ScholahRO']]) {
    const dir = `umiro/itemAndSprite_List/${world}`;
    const readme = await read(`${dir}/README.md`);
    assert.match(readme, new RegExp(`## Salem's changes for ${name}`));
    assert.match(readme, new RegExp(`server-lists.py /path/to/rathena ${world}`));
    assert.match(await read(`${dir}/items.md`), new RegExp(`## ${name}'s own items`));
    assert.match(await read(`${dir}/monsters.md`), new RegExp(`## ${name}'s own monsters`));
    assert.match(await read(`${dir}/maps.md`), new RegExp(`## ${name}'s own maps`));
    assert.match(await read(`${dir}/npc-looks.md`), new RegExp(`## Looks ${name}'s own NPCs wear`));
    const code = await read(`${dir}/code.md`);
    assert.match(code, new RegExp(`# ${name}: its code`));
    assert.ok(code.includes(`umiro/rathena/worlds/${world}/scripts.conf`));
    assert.ok(code.includes("shared with Salem's Server"));
  }
  const origins = await read('umiro/itemAndSprite_List/code-origins.md');
  assert.ok(origins.includes('[aro/code.md](aro/code.md)'), 'the main comparison points to their own lists');
  assert.doesNotMatch(origins, /worlds\/aro\//, 'and does not count their files');
  assert.match(await read('umiro/itemAndSprite_List/README.md'), /\[aro\/README\.md\]\(aro\/README\.md\) and \[scholah\/README\.md\]/);
});

test('ScholahROv1.0.00: its own scripts and its own look', async () => {
  const conf = await read('umiro/rathena/worlds/scholah/scripts.conf');
  const lines = [...conf.matchAll(/^npc: npc\/custom\/umiro\/(\S+)$/gm)].map((m) => m[1]);
  assert.ok(lines.length >= 100, 'every script line');
  for (const l of lines) {
    assert.ok(l.startsWith('scholah/'), `ScholahRO loads its own copy: ${l}`);
    await read(`umiro/rathena/npc/${l}`); // exists
  }
  assert.match(await read('umiro/rathena/npc/scholah/salem_events.txt'), /Welcome to ScholahRO, the Uminion Union's own world/);
  assert.match(await read('umiro/rathena/worlds/salem/scripts.conf'), /^npc: npc\/custom\/umiro\/salem\//m, "Salem's Server keeps its own");
  const client = await read('umiro/client/umiro-client.mjs');
  assert.ok(client.includes("await import('./scholah-look.mjs')") && client.includes('scholahLookRequest(req.url)'));
  assert.match(await read('umiro/client/Dockerfile'), /^COPY [^\n]*scholah-look\.mjs[^\n]* \/app\//m); // ScholahRO's files go into the client image
  assert.match(await read('umiro/client/play/umiro.html'), /remoteClient: location\.origin \+ base \+ \(id === 'scholah' \? 'scholah-look\/v[0-9]+\/' : ''\)/);
  const readme = await read('umiro/itemAndSprite_List/scholah/README.md');
  assert.match(readme, /## The ScholahROv1\.0\.00 upgrade: what is changed, and what is left/);
});
