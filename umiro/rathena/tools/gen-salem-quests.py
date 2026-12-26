#!/usr/bin/env python3
"""umiRO Salem: places 3,000 quest givers on field and dungeon maps and writes npc/salem/salem_quest_givers_list.txt
(umiro/README.md "Salem: 3,000 quest givers").

Each quest giver asks for a number of one monster drop: most often a drop of a monster that lives on the giver's own map,
sometimes one from a monster somewhere else. Run it against the rAthena tree the images build from, the same way as
tools/gen-salem-properties.py, with db/re/mob_db.yml and db/re/item_db_etc.yml copied next to the map caches:
    python3 tools/gen-salem-quests.py /path/to/rathena npc/salem/salem_property_list.txt > npc/salem/salem_quest_givers_list.txt
"""
import os, re, sys, random
root, props = sys.argv[1], sys.argv[2]
# Reuse the property generator's script, map and spot reading (everything before it picks house spots).
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'gen-salem-properties.py')).read()
exec(src.split('spots_by_map = {}')[0])

TOTAL = 3000
# ---- monsters on each map (normal spawns only) ----
mobs_on = {}
for f in loaded:
    p = os.path.join(root, f)
    if not os.path.exists(p): continue
    for line in open(p, encoding='latin1'):
        t = line.split('//')[0].rstrip('\r\n').split('\t')
        if len(t) >= 4 and t[1] == 'monster':
            mp = t[0].split(',')[0]
            mid = t[3].split(',')[0].strip()
            if mid.isdigit(): mobs_on.setdefault(mp, set()).add(int(mid))
# ---- monster drops and etc items ----
def yaml_blocks(path):
    cur = None
    for line in open(path, encoding='utf8'):
        if line.startswith('  - Id: '):
            if cur: yield cur
            cur = {'Id': int(line.split(':')[1]), 'lines': []}
        elif cur is not None: cur['lines'].append(line.rstrip('\n'))
    if cur: yield cur
etc = {}
for b in yaml_blocks(os.path.join(root, 'db/re/item_db_etc.yml')):
    d = {}
    for l in b['lines']:
        m = re.match(r'^    (AegisName|Name|Type): (.*)$', l)
        if m: d[m.group(1)] = m.group(2).strip().strip('"')
    if d.get('Type', 'Etc') == 'Etc' and 'AegisName' in d and ':' not in d.get('Name', ':'):
        etc[d['AegisName']] = (b['Id'], d['Name'])
mob = {}
for b in yaml_blocks(os.path.join(root, 'db/re/mob_db.yml')):
    name, lvl, drops, boss, item = None, 1, [], False, None
    in_drops = False
    for l in b['lines']:
        if l.startswith('    Name: '): name = l.split(': ', 1)[1].strip().strip('"')
        elif l.startswith('    Level: '): lvl = int(l.split(': ')[1])
        elif l.startswith('    Class: Boss') or l.startswith('    Mvp'): boss = True
        elif l.startswith('    Drops:'): in_drops = True
        elif in_drops and l.startswith('      - Item: '): item = l.split(': ', 1)[1].strip()
        elif in_drops and l.startswith('        Rate: ') and item:
            rate = int(l.split(': ')[1])
            if item in etc and rate >= 300: drops.append((etc[item][0], etc[item][1], rate))
            item = None
        elif not l.startswith('      ') and not l.startswith('        '): in_drops = False
    if name and drops and not boss and ':' not in name: mob[b['Id']] = (name, lvl, drops)
# ---- where the givers stand: field and dungeon maps, away from warps, NPCs, spawns, houses and signs ----
taken_props = {}
for line in open(props, encoding='latin1'):
    m = re.match(r'^([a-z0-9_]+),(\d+),(\d+),\d+\t', line)
    if m: taken_props.setdefault(m.group(1), []).append((int(m.group(2)), int(m.group(3))))
qmaps = [m for m in wild_maps if any(i in mob for i in mobs_on.get(m, ()))]
def free(mp, x, y, taken):
    xs, ys, c = cells(mp)
    if not (8 <= x < xs - 8 and 8 <= y < ys - 8) or not walkable(mp, x, y) or not walkable(mp, x, y - 2): return False
    if any(abs(x - wx) <= r + 5 and abs(y - wy) <= r + 5 for wx, wy, r in warp_spots.get(mp, [])): return False
    if any(abs(x - nx) <= 4 and abs(y - ny) <= 4 for nx, ny in npc_spots.get(mp, []) + taken_props.get(mp, [])): return False
    return all(abs(x - tx) > 12 or abs(y - ty) > 12 for tx, ty in taken)
spots = {}
for mp in qmaps:
    rng = random.Random('umiro-salem-quest-' + mp)
    xs, ys, c = cells(mp); taken = []
    for _ in range(6000):
        if len(taken) >= 12: break
        x, y = rng.randrange(8, xs - 8), rng.randrange(8, ys - 8)
        if free(mp, x, y, taken): taken.append((x, y))
    spots[mp] = taken
picked = []
for rnd in range(12):
    for mp in qmaps:
        if len(picked) < TOTAL and rnd < len(spots[mp]): picked.append((mp,) + spots[mp][rnd])
if len(picked) < TOTAL: sys.exit(f'only {len(picked)} spots for quest givers')
picked.sort()
# ---- who they are and what they want ----
SYL1 = ['Ar', 'Be', 'Ca', 'Da', 'El', 'Fi', 'Ga', 'Ha', 'Is', 'Jo', 'Ka', 'Lu', 'Mi', 'No']
SYL2 = ['lo', 'na', 'ri', 'vo', 'sa', 'ten', 'ra', 'mi', 'do', 'la', 'ny', 'ke', 'us', 'th']
NAMES2 = [a + b for a in SYL1 for b in SYL2]
FIRST = ['Arlo', 'Mina', 'Tove', 'Jun', 'Pell', 'Rhea', 'Odo', 'Sade', 'Ivo', 'Lark', 'Nell', 'Bram', 'Cass', 'Dov', 'Esme', 'Finn',
         'Gwen', 'Hal', 'Ines', 'Jory', 'Kit', 'Lio', 'Mabe', 'Nico', 'Oona', 'Pip', 'Quin', 'Rook', 'Sela', 'Tam', 'Ula', 'Vin',
         'Wren', 'Xan', 'Yara', 'Zed', 'Ada', 'Bo', 'Cy', 'Dara', 'Eli', 'Fay', 'Gil', 'Hana', 'Ike', 'Jade', 'Kai', 'Lena']
TITLE = ['Traveler', 'Herbalist', 'Collector', 'Tinker', 'Scholar', 'Hunter', 'Alchemist', 'Tailor', 'Cook', 'Merchant', 'Pilgrim',
         'Scout', 'Artisan', 'Healer', 'Smith', 'Bard']
SPRITES = ['4_M_01', '4_M_02', '4_M_03', '4_M_04', '4_M_05', '4_F_01', '4_F_02', '4_F_03', '4_F_04', '4_F_05', '4_M_ORIENT01',
           '4_F_SHABBY', '4_M_ARCHER', '4_M_POORSCHOLAR', '4_M_DWARF', '4_M_HUMAN_02', '4_F_JOB_HUNTER', '4_M_REPAIR']
allmobs = sorted(set(i for m in qmaps for i in mobs_on.get(m, ()) if i in mob))
rows = []
for n, (mp, x, y) in enumerate(picked):
    rng = random.Random(f'umiro-salem-quest-{n}')
    local = sorted(i for i in mobs_on.get(mp, ()) if i in mob)
    elsewhere = rng.random() < 0.2
    mid = rng.choice(allmobs) if elsewhere or not local else rng.choice(local)
    if mid in local: elsewhere = False
    name, lvl, drops = mob[mid]
    iid, iname, rate = rng.choice(drops)
    amt = 20 if rate >= 3000 else 12 if rate >= 1000 else 8 if rate >= 500 else 5
    # A different name for every giver: a title and a made-up first name (16 x 196 combinations). An NPC's whole name,
    # with its #Q0001 part, must stay within 23 letters.
    who = f'{TITLE[n % 16]} {NAMES2[n // 16]}'
    rows.append((n + 1, mp, x, y, who, rng.choice(SPRITES), iid, iname, amt, name, 0 if elsewhere else 1))
# ---- the script ----
out = ['//===== umiRO Salem: 3,000 quest givers (generated by tools/gen-salem-quests.py, do not edit by hand) =====',
       '//= Each one asks for monster drops; npc/salem/salem_quest_givers.txt has the dialog, the quest points and the board.', '']
for i in range(0, TOTAL, 100):
    part = rows[i:i + 100]
    out.append(f'function\tscript\tF_UmiQGPart{i // 100}\t{{')
    out.append(f'\tsetarray $@umi_qg_item[{i}], ' + ', '.join(str(r[6]) for r in part) + ';')
    out.append(f'\tsetarray $@umi_qg_amt[{i}], ' + ', '.join(str(r[8]) for r in part) + ';')
    out.append(f'\tsetarray $@umi_qg_local[{i}], ' + ', '.join(str(r[10]) for r in part) + ';')
    out.append(f'\tsetarray $@umi_qg_mob$[{i}], ' + ', '.join('"' + r[9].replace('"', "'") + '"' for r in part) + ';')
    out.append(f'\tsetarray $@umi_qg_map$[{i}], ' + ', '.join('"' + r[1] + '"' for r in part) + ';')
    out.append(f'\tsetarray $@umi_qg_who$[{i}], ' + ', '.join('"' + r[4] + '"' for r in part) + ';')
    out.append(f'\tsetarray $@umi_qg_x[{i}], ' + ', '.join(str(r[2]) for r in part) + ';')
    out.append(f'\tsetarray $@umi_qg_y[{i}], ' + ', '.join(str(r[3]) for r in part) + ';')
    out.append('\treturn;\n}')
out.append('function\tscript\tF_UmiQGCatalog\t{\n\tif ($@umi_qg_n) return;\n'
           + ''.join(f'\tcallfunc "F_UmiQGPart{i // 100}";\n' for i in range(0, TOTAL, 100))
           + f'\t$@umi_qg_n = {TOTAL};\n'
           + '\tcallfunc "F_UmiWildQG"; // the Union Wilds\' 2,000 more (salem_wilds_list.txt, tools/gen-salem-wilds.py)\n'
           + '\treturn;\n}\n')
for (n, mp, x, y, who, spr, iid, iname, amt, mname, loc) in rows:
    assert len(f'{who}#Q{n:04d}') <= 23, who
    out.append(f'{mp},{x},{y},4\tduplicate(UmiQuestGiver)\t{who}#Q{n:04d}\t{spr}')
print('\n'.join(out))
print(f'{len(rows)} quest givers on {len(set(r[1] for r in rows))} maps, {sum(r[10] for r in rows)} asking for a local drop', file=sys.stderr)
