#!/usr/bin/env python3
"""umiRO: the step each item first appears at on Athena's Server (Salem, 2026-12-27; README "Athena's Server: earlier episodes").

An item "exists" from the first step at which a player can get it: dropped by a monster that lives on a map open at that step, or sold
by a shop on such a map. Map steps come from worlds/odin/episode-gate.txt (a map not listed there is open from Chapter 1, Episode 1).
Items with no drop or shop at all (quest rewards, cash shop, crafted) count as open from the start.

Run from umiro/rathena with rAthena's source next to it (the same commit the Dockerfile builds):
    python3 tools/gen-athena-item-steps.py /path/to/rathena > worlds/odin/item-steps.sql
The world loads the file at every start (entrypoint.sh), into the table umi_item_step (item id -> step; only items after the start).
"""
import os, re, sys, glob

src = sys.argv[1] if len(sys.argv) > 1 else '/rathena'
here = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# 1. map prefix -> step (episode*10 + chapter), from the gate file
prefixes = []
step = 11
for line in open(os.path.join(here, 'worlds/odin/episode-gate.txt'), encoding='utf-8'):
    line = line.split('#', 1)[0].strip()
    m = re.match(r'episode:\s*(\d+)(?:\.(\d+))?$', line)
    if m:
        step = int(m.group(1)) * 10 + int(m.group(2) or 1)
        continue
    m = re.match(r'map-prefix:\s*(\S+)$', line)
    if m:
        prefixes.append((m.group(1), step))

def map_step(name):
    best = 11
    for p, s in prefixes:
        if p == '[0-9]@':
            if re.match(r'^\d@', name): best = max(best, s)
        elif name.startswith(p):
            best = max(best, s)
    return best

# 2. item AegisName -> id
aegis = {}
for f in glob.glob(os.path.join(src, 'db/*/item_db*.yml')):
    cur = None
    for line in open(f, encoding='utf-8', errors='replace'):
        m = re.match(r'\s*- Id:\s*(\d+)', line)
        if m: cur = int(m.group(1)); continue
        m = re.match(r'\s*AegisName:\s*(\S+)', line)
        if m and cur is not None: aegis.setdefault(m.group(1), cur)

# 3. monster id -> items it drops
drops = {}
for f in glob.glob(os.path.join(src, 'db/*/mob_db.yml')):
    cur = None
    for line in open(f, encoding='utf-8', errors='replace'):
        m = re.match(r'\s*- Id:\s*(\d+)', line)
        if m: cur = int(m.group(1)); continue
        m = re.match(r'\s*- Item:\s*(\S+)', line)
        if m and cur is not None and m.group(1) in aegis: drops.setdefault(cur, set()).add(aegis[m.group(1)])

first = {}
def note(item, s):
    if item not in first or s < first[item]: first[item] = s

# 4. monster spawns and shops in rAthena's scripts (both eras: Athena's goes on into renewal)
spawn = re.compile(r'^([a-z0-9_@]+),\d+,\d+(?:,\d+,\d+)?\t(?:boss_)?monster\t[^\t]*\t(\d+),')
shop = re.compile(r'^([a-z0-9_@]+),\d+,\d+,\d+\t(?:shop|cashshop|itemshop|pointshop|marketshop)\t[^\t]*\t[^,]*,(.*)$')
for f in glob.glob(os.path.join(src, 'npc/**/*.txt'), recursive=True):
    if '/custom/' in f or '/test/' in f: continue
    for line in open(f, encoding='utf-8', errors='replace'):
        m = spawn.match(line)
        if m:
            s = map_step(m.group(1))
            for item in drops.get(int(m.group(2)), ()): note(item, s)
            continue
        m = shop.match(line.rstrip('\n'))
        if m:
            s = map_step(m.group(1))
            for part in m.group(2).split(','):
                k = part.split(':')[0].strip()
                if k.isdigit(): note(int(k), s)
                elif k in aegis: note(aegis[k], s)

later = sorted((i, s) for i, s in first.items() if s > 11)
print('-- umiRO: the step each item first appears at on Athena\'s Server (tools/gen-athena-item-steps.py; do not edit by hand).')
print('-- Only items after Chapter 1, Episode 1 are listed; every other item is open from the start.')
print('CREATE TABLE IF NOT EXISTS `umi_item_step` (`nameid` INT UNSIGNED NOT NULL PRIMARY KEY, `step` INT NOT NULL) ENGINE=InnoDB;')
print('DELETE FROM `umi_item_step`;')
for n in range(0, len(later), 500):
    print('INSERT INTO `umi_item_step` (`nameid`, `step`) VALUES ' + ','.join(f'({i},{s})' for i, s in later[n:n + 500]) + ';')
print(f'-- {len(later)} items after the start, of {len(first)} items players can find.', file=sys.stderr)
