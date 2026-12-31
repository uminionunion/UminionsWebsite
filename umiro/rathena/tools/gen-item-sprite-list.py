#!/usr/bin/env python3
"""umiRO: the itemAndSprite_List (Salem, 2026-12-27): every item, monster, NPC look, class, map and effect in the game, so Salem can go
over them, mark what should look different, and say "I updated the itemAndSprite_List".

Everything here comes from rAthena's own text files (open source), never from Gravity's game data. The client's picture files
(textures for tiles and trees, 3D models, sprite files) are only on the VPS; tools/list-client-files.py lists their names into
itemAndSprite_List/client-files.md there.

Run from umiro/rathena with rAthena's source (the commit the Dockerfile pins) next to it:
    python3 tools/gen-item-sprite-list.py /path/to/rathena ../itemAndSprite_List
That list covers Loki's, Salem's and Athena's servers. aRO and ScholahRO (Salem, 2026-12-31: "each in its own readme list of sprites
and code so we can grow those two seperately") get their own lists of what is theirs, made by
umiro/itemAndSprite_List/tools/server-lists.py, which runs this script as:
    python3 tools/gen-item-sprite-list.py /path/to/rathena ../itemAndSprite_List/aro aro --own-only
(a third argument names the world folders to read; --own-only leaves out the official lists, which stay in the main folder).
"""
import glob, os, re, sys

src = sys.argv[1] if len(sys.argv) > 1 else '/rathena'
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), '..', 'itemAndSprite_List')
here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# aRO and ScholahRO have their own lists (server-lists.py); the main list reads every other world folder.
SEPARATE = ('aro', 'scholah')
WORLDS = sys.argv[3].split(',') if len(sys.argv) > 3 and not sys.argv[3].startswith('--') else \
    sorted(d for d in os.listdir(os.path.join(here, 'worlds')) if d not in SEPARATE)
OWN_ONLY = '--own-only' in sys.argv
OWNER = ' and '.join({'aro': 'aRO', 'scholah': 'ScholahRO'}.get(w, w) for w in WORLDS) if OWN_ONLY else 'umiRO'
def world_files(pattern):
    """The files matching worlds/<world>/<pattern> for the worlds this list covers."""
    return sorted(f for w in WORLDS for f in glob.glob(os.path.join(here, 'worlds', w, pattern)))
os.makedirs(out, exist_ok=True)
HEAD = '<!-- Made by umiro/rathena/tools/gen-item-sprite-list.py from rAthena\'s text files. Notes for Salem go in README.md, not here (this file is remade). -->\n\n'

def yaml_entries(path):
    """Very small reader for rAthena's YAML databases: yields dicts of the top-level keys of each "- Id:" entry."""
    cur = None
    for line in open(path, encoding='utf-8', errors='replace'):
        m = re.match(r'  - Id: *(\d+)', line)
        if m:
            if cur: yield cur
            cur = {'Id': int(m.group(1))}
            continue
        if cur is None: continue
        m = re.match(r'    ([A-Za-z]+): *(.*)$', line)
        if m and m.group(2).strip():
            cur.setdefault(m.group(1), m.group(2).strip().strip('"'))
    if cur: yield cur

def cell(v):
    return str(v).replace('|', '/').replace('\n', ' ')

# ---- items (both eras: Athena's plays classic and renewal; umiRO's own items from Salem's world)
items = {}
for era in ('pre-re', 're'):
    for f in sorted(glob.glob(os.path.join(src, f'db/{era}/item_db*.yml'))):
        for e in yaml_entries(f):
            it = items.setdefault(e['Id'], {'era': set()})
            it['era'].add('classic' if era == 'pre-re' else 'renewal')
            for k in ('AegisName', 'Name', 'Type', 'SubType', 'View', 'Locations'):
                if k in e and k not in it: it[k] = e[k]
custom = {}
for f in world_files('db/item_db.yml'):
    world = f.split(os.sep)[-3]
    for e in yaml_entries(f):
        custom[e['Id']] = dict(e, world=world)
types = {}
for i, it in items.items(): types.setdefault(it.get('Type', 'Etc'), []).append(i)
UP = '../' if OWN_ONLY else ''  # an own-only list sits in a subfolder; the official lists stay in the main folder
lines = [HEAD, '# Items\n\n', f'{len(items):,} official items (from rAthena) and {len(custom)} of {"this server" if OWN_ONLY else "umiRO"}\'s own. Files by kind: ' + ', '.join(f'[{t}]({UP}items-{t.lower()}.md) ({len(v):,})' for t, v in sorted(types.items())) + '.\n\n',
         'Each line: id, AegisName (the game\'s inner name), name, which rule sets have it, and View (the look number a headgear or weapon uses).\n\n',
         f'## {OWNER}\'s own items\n\n'
         '| Id | AegisName | Name | Type | World | Look |\n|---|---|---|---|---|---|\n']
for i in sorted(custom):
    e = custom[i]
    lines.append(f"| {i} | {cell(e.get('AegisName',''))} | {cell(e.get('Name',''))} | {cell(e.get('Type',''))} | {e['world']} | {cell(e.get('View','client picture not made yet'))} |\n")
open(os.path.join(out, 'items.md'), 'w').write(''.join(lines))
for t, ids in (() if OWN_ONLY else types.items()):
    rows = [HEAD, f'# Items: {t} ({len(ids):,})\n\n[All kinds](items.md)\n\n| Id | AegisName | Name | Rules | View |\n|---|---|---|---|---|\n']
    for i in sorted(ids):
        it = items[i]
        rows.append(f"| {i} | {cell(it.get('AegisName',''))} | {cell(it.get('Name',''))} | {'/'.join(sorted(it['era']))} | {cell(it.get('View',''))} |\n")
    open(os.path.join(out, f'items-{t.lower()}.md'), 'w').write(''.join(rows))

# ---- monsters
mobs = {}
for era in ('pre-re', 're'):
    for f in glob.glob(os.path.join(src, f'db/{era}/mob_db.yml')):
        for e in yaml_entries(f):
            m = mobs.setdefault(e['Id'], {'era': set()})
            m['era'].add('classic' if era == 'pre-re' else 'renewal')
            for k in ('AegisName', 'Name', 'Level', 'Race', 'Element', 'Size', 'Class'):
                if k in e and k not in m: m[k] = e[k]
cmobs = {}
for f in world_files('db/mob_db.yml'):
    for e in yaml_entries(f): cmobs[e['Id']] = dict(e, world=f.split(os.sep)[-3])
rows = [HEAD, f'# Monsters ({len(mobs):,} official, {len(cmobs)} umiRO)\n\nThe sprite of a monster is named after its AegisName in the client (data/sprite/몬스터/<name>.spr and .act).\n\n',
        f'## {OWNER}\'s own monsters\n\n'
        '| Id | AegisName | Name | Level | World |\n|---|---|---|---|---|\n']
for i in sorted(cmobs):
    e = cmobs[i]; rows.append(f"| {i} | {cell(e.get('AegisName',''))} | {cell(e.get('Name',''))} | {cell(e.get('Level',''))} | {e['world']} |\n")
rows.append('\n## Official monsters\n\n' + ('All of them are in [the main list](../monsters.md).\n' if OWN_ONLY else '| Id | AegisName (sprite) | Name | Level | Race | Element | Size | Rules |\n|---|---|---|---|---|---|---|---|\n'))
for i in ([] if OWN_ONLY else sorted(mobs)):
    m = mobs[i]; rows.append(f"| {i} | {cell(m.get('AegisName',''))} | {cell(m.get('Name',''))} | {cell(m.get('Level',''))} | {cell(m.get('Race',''))} | {cell(m.get('Element',''))} | {cell(m.get('Size',''))} | {'/'.join(sorted(m['era']))} |\n")
open(os.path.join(out, 'monsters.md'), 'w').write(''.join(rows))

# ---- NPC looks, classes and effects (names the game uses for sprites, from rAthena's constants)
consts = open(os.path.join(src, 'src/map/script_constants.hpp'), encoding='utf-8', errors='replace').read()
npc = re.findall(r'export_constant_npc\((JT_[A-Za-z0-9_]+)\)', consts)
rows = [HEAD, f'# NPC looks ({len(npc):,})\n\nThe look an NPC wears in a script (e.g. 4_M_JOB_KNIGHT1). Each is a sprite in the client (data/sprite/npc/<name>.spr and .act).\n\n']
used = {}
def scripts_of(world):
    """The umiRO scripts a world loads (its scripts.conf lines npc: npc/custom/umiro/<file>; that folder is umiro/rathena/npc)."""
    conf = os.path.join(here, 'worlds', world, 'scripts.conf')
    if not os.path.exists(conf): return []
    return [os.path.join(here, 'npc', m.group(1)) for m in re.finditer(r'^npc: npc/custom/umiro/(\S+)', open(conf).read(), re.M)]
npc_files = sorted({f for w in WORLDS for f in scripts_of(w)}) if OWN_ONLY else glob.glob(os.path.join(here, 'npc/*.txt'))
for f in npc_files:
    if not os.path.exists(f): continue
    for m in re.finditer(r'\t(?:script|duplicate\([^)]*\))\t([^\t]+)\t([0-9A-Z_]+)', open(f, encoding='utf-8', errors='replace').read()):
        used.setdefault(m.group(2), set()).add(m.group(1).split('#')[0])
rows.append(f'## Looks {OWNER}\'s own NPCs wear\n\n' + '| Look | umiRO NPCs |\n|---|---|\n')
for k in sorted(used): rows.append(f"| {k} | {cell(', '.join(sorted(used[k]))[:200])} |\n")
rows.append('\n## Every NPC look\n\n')
rows.append('In [the main list](../npc-looks.md).\n' if OWN_ONLY else ', '.join(n[3:] for n in npc) + '\n')
open(os.path.join(out, 'npc-looks.md'), 'w').write(''.join(rows))

jobs = re.findall(r'^\t(JOB_[A-Z0-9_]+)(?: = (\d+))?,', open(os.path.join(src, 'src/common/mmo.hpp'), encoding='utf-8', errors='replace').read(), re.M)
rows = [HEAD, '# Classes\n\nEach class has a body sprite for each sex in the client (data/sprite/인간족/몸통/남 or 여/<class>_남 or _여.spr). Hair styles and colours, and the skin tones on Salem\'s Server (client/robrowser/skin-palettes.mjs), are palettes.\n\n| Job id | Class |\n|---|---|\n']
n = 0
for name, num in jobs:
    if name in ('JOB_MAX', 'JOB_MAX_BASIC') or name.endswith('_START') or name.endswith('_END'): 
        if num: n = int(num) + 1
        continue
    if num: n = int(num)
    rows.append(f'| {n} | {name[4:].replace("_", " ").title()} |\n'); n += 1
if not OWN_ONLY: open(os.path.join(out, 'classes.md'), 'w').write(''.join(rows))

effects = re.findall(r'export_constant\((EF_[A-Z0-9_]+)\)', consts)
if not OWN_ONLY: open(os.path.join(out, 'effects.md'), 'w').write(HEAD + f'# Effects ({len(effects):,})\n\nSpecial effects (skills, level up, the red skull\'s glow EF_REDBODY). In the client: data/texture/effect and the effect table.\n\n' + ', '.join(e[3:] for e in effects) + '\n')

# ---- maps
maps = [l.split()[0] for l in open(os.path.join(src, 'db/map_index.txt'), encoding='utf-8', errors='replace') if l.strip() and not l.startswith('//')]
cmaps = []
for f in world_files('*maps*.txt'):
    for l in open(f, encoding='utf-8', errors='replace'):
        l = l.split('#', 1)[0].strip()
        if l: cmaps.append((l.split()[0], f.split(os.sep)[-2]))
open(os.path.join(out, 'maps.md'), 'w').write(HEAD + f'# Maps ({len(maps):,} official, {len(cmaps)} {OWNER})\n\nEach map is three client files (data/<map>.rsw, .gnd, .gat) plus its tiles, trees and buildings (textures and models; their names are in client-files.md, made on the VPS).\n\n## {OWNER}\'s own maps\n\n'
    + ', '.join(f'{m} ({w})' for m, w in cmaps) + '\n\n## Official maps\n\n' + ('In [the main list](../maps.md).' if OWN_ONLY else ', '.join(maps)) + '\n')
print(f'items {len(items)} (+{len(custom)}), monsters {len(mobs)} (+{len(cmobs)}), npc looks {len(npc)}, effects {len(effects)}, maps {len(maps)} (+{len(cmaps)})')
