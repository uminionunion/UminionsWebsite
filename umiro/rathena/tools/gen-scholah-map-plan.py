#!/usr/bin/env python3
"""ScholahRO's own map layouts, step 1: the plan (ScholahROv1.0.00, milestone 6: maps).

Salem (2027-01-01), asked whether ScholahRO's maps keep the official layouts with a new look or get new layouts: "New layouts".
Every map ScholahRO can load gets a new shape, drawn by code (client/scholah-maps.mjs, the same file as rathena/scholah-maps.mjs).
A new shape must still hold everything the scripts put on it, or ScholahRO would stop playing like Salem's Server: every NPC,
every portal and where it lands, every spot a script sends a player to or puts a monster on. This tool lists those spots for
every map, and the drawing keeps an open, connected place around each one.

Writes umiro/rathena/worlds/scholah/map-plan.json (and the same file as umiro/client/scholah-map-plan.json, so the game server
and the browser draw exactly the same map):
    { "<map>": [width, height, "town" | "field" | "inside", [[x, y, r], ...]], ... }
r is how far around the spot stays open (a portal's reach, a spawn area's size, or 2).

Where the spots come from (every script file ScholahRO can load: rAthena's npc/ and umiro's own, but not Salem's own copies):
  * NPC, shop and portal header lines ("map,x,y,dir<TAB>script<TAB>..."; a portal's landing spot too);
  * monster spawn lines with a place ("map,x,y,xs,ys<TAB>monster<TAB>...");
  * in the scripts, any "map",x,y (warp, savepoint, monster, areawarp...), and the numbers in lines that place things
    (monster, guardian, warp, movenpc, unitwalk, setcell, viewpoint...) on the NPC's own map, or on the map a case "map":
    names; a few extra open places do no harm;
  * the start points in conf/char_athena.conf.
Map sizes come from rAthena's map caches (db/map_cache.dat, db/re/map_cache.dat: only each map's width and height are read);
umiRO's own maps (worlds/scholah/custom-maps.txt, house-maps.txt) take the size of the map they were first copied from.

    python3 umiro/rathena/tools/gen-scholah-map-plan.py /path/to/rathena
"""
import json
import pathlib
import re
import struct
import sys

ROOT = pathlib.Path(__file__).resolve().parents[3]
UMIRO_NPC = ROOT / 'umiro/rathena/npc'
WORLD = ROOT / 'umiro/rathena/worlds/scholah'
OUTS = [WORLD / 'map-plan.json', ROOT / 'umiro/client/scholah-map-plan.json']

TOWNS = {'prontera', 'geffen', 'payon', 'morocc', 'alberta', 'izlude', 'aldebaran', 'comodo', 'yuno', 'amatsu', 'gonryun',
         'umbala', 'niflheim', 'louyang', 'ayothaya', 'einbroch', 'einbech', 'lighthalzen', 'hugel', 'rachel', 'veins',
         'moscovia', 'brasilis', 'dewata', 'malangdo', 'malaya', 'eclage', 'splendide', 'manuk', 'mora', 'dicastes01',
         'lasagna', 'rockridge', 'verus04', 'xmas', 'jawaii', 'umi_town', 'umi_market', 'izlude_a', 'izlude_b', 'izlude_c',
         'izlude_d', 'prt_church', 'mid_camp', 'umi_wcamp', 'harboro1', 'lhz_airport', 'yuno_pre', 'prt_monk'}
INSIDE = re.compile(r'(dun|_in|in_|cas|tower|sewb|_tem|temple|pryd|sphinx|prison|knt|sew|cave|castle|_int|abyss|orcs|anthell|'
                    r'gefenia|hall|arena|vs\d|_q|gld_|room|quiz|house|tha_t|job_|new_\d|que_|force|bat_|ordeal|uh\d|c_tower|'
                    r'_dun|mag_|juperos|clock|alde_alche|kh_|ra_san|lou_dun|jupe_|ein_dun|mosk_dun|bra_dun|dic_dun|iz_dun)')

PLACING = re.compile(r'\b(monster|areamonster|guardian|bg_monster|warp|areawarp|warpparty|warpguild|movenpc|unitwalk|npcwalkto|'
                     r'setcell|setwall|delwall|viewpoint|makeitem|savepoint|save|getmapxy|specialeffect|set \.@?[xy])\b')


def read_cache(path):
    """{name: (width, height)} from a rAthena map cache (only the sizes)."""
    out = {}
    b = path.read_bytes()
    count = struct.unpack_from('<H', b, 4)[0]
    p = 8
    for _ in range(count):
        name = b[p:p + 12].split(b'\0')[0].decode('latin-1')
        xs, ys, length = struct.unpack_from('<hhi', b, p + 12)
        out[name] = (xs, ys)
        p += 20 + length
    return out


def style_of(name):
    if name in TOWNS:
        return 'town'
    if INSIDE.search(name):
        return 'inside'
    return 'field'


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    rathena = pathlib.Path(sys.argv[1])
    sizes = read_cache(rathena / 'db/map_cache.dat')
    sizes.update(read_cache(rathena / 'db/re/map_cache.dat'))
    for f in ('custom-maps.txt', 'house-maps.txt'):
        p = WORLD / f
        if p.exists():
            for line in p.read_text(encoding='utf-8').splitlines():
                parts = line.split()
                if len(parts) >= 2 and not line.lstrip().startswith('#') and parts[1] in sizes:
                    sizes[parts[0]] = sizes[parts[1]]
    spots = {m: {} for m in sizes}

    def add(m, x, y, r=2):
        if m not in sizes:
            return
        xs, ys = sizes[m]
        try:
            x, y, r = int(re.match(r'\s*(\d+)', str(x)).group(1)), int(re.match(r'\s*(\d+)', str(y)).group(1)), max(1, min(int(r), 12))
        except (AttributeError, ValueError):
            return
        if 3 <= x < xs - 3 and 3 <= y < ys - 3:  # cells at the very edge are never walked on; numbers there are not places
            key = (x, y)
            spots[m][key] = max(spots[m].get(key, 0), r)

    files = [f for f in (rathena / 'npc').rglob('*.txt')]
    files += [f for f in UMIRO_NPC.rglob('*.txt') if 'salem' not in f.relative_to(UMIRO_NPC).parts[:1]]
    name_re = '|'.join(sorted((re.escape(m) for m in sizes), key=len, reverse=True))
    map_str = re.compile(r'"(' + name_re + r')"\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})')
    any_map = re.compile(r'"(' + name_re + r')"')
    case_re = re.compile(r'case\s+"(' + name_re + r')"\s*:')
    pair = re.compile(r'(?<![\w.$@])(\d{1,3})\s*,\s*(\d{1,3})(?![\w.])')
    for f in files:
        here = None
        case_map = None
        for line in f.read_text(encoding='latin-1').splitlines():
            s = line.split('//')[0]
            head = re.match(r'^([\w-]+),(\d+),(\d+)(?:,(\d+))?(?:,(\d+))?\t([\w()@#:. -]+)\t([^\t]*)(?:\t(.*))?$', s)
            if head:
                m, x, y, kind = head.group(1), head.group(2), head.group(3), head.group(6)
                here, case_map = m, None
                if kind.startswith('monster') or kind.startswith('boss_monster'):
                    if int(x) and int(y):
                        add(m, x, y, max(int(head.group(4) or 0), int(head.group(5) or 0), 2))
                    continue
                if kind.startswith('warp'):
                    rest = (head.group(8) or '').split(',')
                    if len(rest) >= 5:
                        add(m, x, y, max(int(rest[0] or 0), int(rest[1] or 0), 1) + 1)
                        add(rest[2].strip(), rest[3], rest[4].rstrip('}').strip() or 0)
                    continue
                add(m, x, y)
                continue
            cm = case_re.search(s)
            if cm:
                case_map = cm.group(1)
            for mm in map_str.finditer(s):
                add(mm.group(1), mm.group(2), mm.group(3))
            if PLACING.search(s):
                named = any_map.search(s)
                target = named.group(1) if named else (case_map or here)
                if target:
                    for p in pair.finditer(s[named.end():] if named else s):
                        add(target, p.group(1), p.group(2))
    conf = (rathena / 'conf/char_athena.conf').read_text(encoding='latin-1')
    for m, x, y in re.findall(r'([\w-]+),(\d+),(\d+)', ' '.join(re.findall(r'^start_point\w*:\s*(.*)$', conf, re.M))):
        add(m, x, y, 3)
    plan = {}
    for m in sorted(sizes):
        xs, ys = sizes[m]
        plan[m] = [xs, ys, style_of(m), [[x, y, r] for (x, y), r in sorted(spots[m].items())]]
    text = json.dumps(plan, separators=(',', ':'))
    for out in OUTS:
        out.write_text(text + '\n', encoding='utf-8')
    total = sum(len(v[3]) for v in plan.values())
    print(f'{len(plan)} maps, {total} spots -> ' + ', '.join(str(o.relative_to(ROOT)) for o in OUTS))


if __name__ == '__main__':
    main()
