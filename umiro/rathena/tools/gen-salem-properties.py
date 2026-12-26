#!/usr/bin/env python3
"""umiRO Salem: finds every house and every store that the renewal map server loads, and writes
npc/salem/salem_property_list.txt (umiro/README.md "Salem: houses and stores").

Run it against the rAthena tree the images build from (its npc/ folder and db/re/map_cache.dat + db/map_cache.dat,
for example copied out of a running umiro-salem container) whenever the pinned rAthena commit changes:
    python3 tools/gen-salem-properties.py /path/to/rathena > npc/salem/salem_property_list.txt

A house is an official door (a warp) from a town into an indoor room that isn't a shop. Its room is found by walking the
map's cells from where the door lands. A house is "home" (its owner may make it public or private) when nothing in the game
needs the room: no NPC stands in it and no script sends players into it. Otherwise it is "house" and always stays public,
so quests keep working. A store is an official shop NPC (or a copy of one); stores always stay public.
"""
import os, re, struct, sys, zlib

root = sys.argv[1]

# ---- which script files the renewal map server loads ----
def files_from(conf, seen):
    out = []
    path = os.path.join(root, conf)
    if path in seen or not os.path.exists(path):
        return out
    seen.add(path)
    for line in open(path, encoding='latin1'):
        line = line.split('//')[0].strip()
        m = re.match(r'(npc|import|delnpc):\s*(\S+)', line)
        if not m: continue
        kind, f = m.groups()
        if kind == 'import': out += files_from(f, seen)
        elif kind == 'npc': out.append(('add', f))
        else: out.append(('del', f))
    return out

order = files_from('npc/re/scripts_main.conf', set())
loaded = []
for kind, f in order:
    if kind == 'add' and f not in loaded: loaded.append(f)
    elif kind == 'del' and f in loaded: loaded.remove(f)

# ---- the map cells (walkable or not) ----
maps = {}
for mc in ('db/re/map_cache.dat', 'db/map_cache.dat'):
    p = os.path.join(root, mc)
    if not os.path.exists(p): continue
    b = open(p, 'rb').read(); n = struct.unpack_from('<H', b, 4)[0]; o = 8
    for _ in range(n):
        name = b[o:o+12].split(b'\0')[0].decode(); xs, ys, ln = struct.unpack_from('<hhi', b, o+12)
        if name not in maps: maps[name] = (xs, ys, b[o+20:o+20+ln])
        o += 20 + ln
if not maps: sys.exit('no map cache found: copy db/re/map_cache.dat and db/map_cache.dat next to npc/')
WALK = {0, 2, 3, 4, 6}
_cells = {}
def cells(mp):
    if mp not in _cells:
        xs, ys, data = maps[mp]; _cells[mp] = (xs, ys, zlib.decompress(data))
    return _cells[mp]
def walkable(mp, x, y):
    if mp not in maps: return False
    xs, ys, c = cells(mp)
    return 0 <= x < xs and 0 <= y < ys and c[x + y * xs] in WALK

def room_box(mp, x, y):
    """The walkable cells reachable from (x, y): an indoor room. Big open areas are cut to 21x21 cells around the spot."""
    if mp not in maps: return (x - 10, y - 10, x + 10, y + 10)
    start = (x, y)
    if not walkable(mp, x, y):
        near = [(x + dx, y + dy) for dx in range(-3, 4) for dy in range(-3, 4) if walkable(mp, x + dx, y + dy)]
        if not near: return (x - 5, y - 5, x + 5, y + 5)
        start = near[0]
    seen, todo = {start}, [start]
    while todo and len(seen) <= 2500:
        cx, cy = todo.pop()
        for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
            if (nx, ny) not in seen and walkable(mp, nx, ny):
                seen.add((nx, ny)); todo.append((nx, ny))
    if len(seen) > 2500: return (x - 10, y - 10, x + 10, y + 10)
    return (min(p[0] for p in seen), min(p[1] for p in seen), max(p[0] for p in seen), max(p[1] for p in seen))

# ---- read the scripts ----
towns, warps, shops, npcs, sends = set(), [], [], [], []
flags, mob_maps, spawns = {}, set(), []
shop_stock = {}
head = re.compile(r'^([a-z0-9_@]+),(\d+),(\d+)(?:,(\d+))?\t(warp2?|shop|script|duplicate\(([^)]*)\))\t([^\t]+)\t(.*)$')
send_warp = re.compile(r'\bwarp(?:party|guild)?\s*\(?\s*"(\w+)"\s*,\s*(\d+)\s*,\s*(\d+)')
send_area = re.compile(r'\bareawarp\s*\(?\s*"\w+"\s*,\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*"(\w+)"\s*,\s*(\d+)\s*,\s*(\d+)')
for f in loaded:
    p = os.path.join(root, f)
    if not os.path.exists(p): continue
    for line in open(p, encoding='latin1'):
        line = re.sub(r'/\*.*?\*/', '', line.rstrip('\r\n')).rstrip()
        code = line.split('//')[0]
        for rx in (send_warp, send_area):
            for m in rx.finditer(code): sends.append((m.group(1), int(m.group(2)), int(m.group(3))))
        t = line.split('\t')
        if len(t) >= 3 and t[1] == 'mapflag':
            flags.setdefault(t[0], set()).add(t[2].strip())
            if t[2] == 'town': towns.add(t[0])
        if len(t) >= 3 and t[1] in ('monster', 'boss_monster') or (len(t) >= 3 and t[1].startswith('monster')):
            loc = t[0].split(',')
            mob_maps.add(loc[0])
            if len(loc) >= 3 and loc[1].isdigit() and loc[2].isdigit() and int(loc[1]) > 0: spawns.append((loc[0], int(loc[1]), int(loc[2])))
        m = head.match(line)
        if not m: continue
        mp, x, y, d, kind, dup, name, rest = m.groups()
        x, y = int(x), int(y)
        if kind.startswith('warp'):
            r = [v.strip() for v in rest.split('\t')[0].split(',')]
            if len(r) >= 5 and all(v.lstrip('-').isdigit() for v in (r[0], r[1], r[3], r[4])):
                warps.append((mp, x, y, name, int(r[0]), int(r[1]), r[2], int(r[3]), int(r[4])))
            continue
        npcs.append((mp, x, y))
        label = name.split('#')[0].split('::')[0]
        if kind == 'shop':
            stock = [s.strip() for s in rest.split('\t')[0].split(',')[1:] if re.match(r'^\s*\d+:-?\d+\s*$', s)]
            shop_stock[name] = stock
            shops.append((mp, x, y, name, label, stock))
        elif dup:
            src = shop_stock.get(dup) or next((v for k, v in shop_stock.items() if k.split('#')[0].split('::')[0] == dup), None)
            if src is not None: shops.append((mp, x, y, name, label, src))

def inside(box, mp, pts, pad=0):
    x1, y1, x2, y2 = box
    return any(m == mp and x1 - pad <= px <= x2 + pad and y1 - pad <= py <= y2 + pad for m, px, py in pts)

shop_spots = [(m, sx, sy) for m, sx, sy, _, _, _ in shops]
houses, seen = [], set()
for (mp, x, y, name, w, h, dmap, dx, dy) in warps:
    if mp not in towns or not re.search(r'(_in|in_)', dmap): continue
    key = (mp, x, y)
    if key in seen: continue
    box = room_box(dmap, dx, dy)
    if inside(box, dmap, shop_spots, 3): continue  # a shop's own building: owned as a store
    seen.add(key)
    quest = inside(box, dmap, npcs, 3) or inside(box, dmap, sends)
    # Where someone sent out of the room lands: the room's own way out to this town, else a free cell by the door.
    out = next(((wm, wx, wy) for (wmap, sx, sy, _, _, _, wm, wx, wy) in warps
                if wmap == dmap and box[0] <= sx <= box[2] and box[1] <= sy <= box[3] and wm == mp), None)
    if not out:
        r0 = max(w, h) + 2
        out = next(((mp, x + ox, y + oy) for r in range(r0, r0 + 6) for ox in range(-r, r + 1) for oy in (-r, r)
                    if walkable(mp, x + ox, y + oy)), (mp, x, y - r0))
    houses.append(dict(map=mp, x=x, y=y, warp=name, w=w, h=h, room=dmap, rx=dx, ry=dy, box=box,
                       kind='house' if quest else 'home', out=out))

# Doors that open into the same room are one property with more than one door.
merged = {}
for h in houses:
    k = (h['room'], h['box'])
    if k in merged:
        merged[k]['doors'].append(h)
        if h['kind'] == 'house': merged[k]['kind'] = 'house'
    else:
        h['doors'] = [h]; merged[k] = h
houses = list(merged.values())

uniq, spots = [], set()
for s_ in shops:
    if (s_[0], s_[1], s_[2]) in spots: continue
    spots.add((s_[0], s_[1], s_[2])); uniq.append(s_)
shops = uniq

houses.sort(key=lambda h: (h['map'], h['x'], h['y'])); shops.sort(key=lambda s_: s_[:4])
NAMES = {'dicastes01': 'Dicastes', 'xmas': 'Lutie', 'mid_camp': 'Midgard Camp', 'umi_town': 'Union Town',
         'moc_ruins': 'Morroc Ruins', 'jawaii': 'Jawaii', 'niflheim': 'Niflheim', 'einbech': 'Einbech'}
pretty = lambda m: NAMES.get(m, m.replace('_', ' ').title())
into = {}
for (mp, x, y, name, w, h, dmap, dx, dy) in warps:
    if mp in towns: into.setdefault(dmap, {}).setdefault(mp, 0); into[dmap][mp] += 1
# Rooms and side maps that no town door leads to directly: the town they belong to, by their name.
NEAR = [('izlude', 'izlude'), ('moc_', 'morocc'), ('in_moc', 'morocc'), ('morocc', 'morocc'), ('xmas', 'xmas'),
        ('nif', 'niflheim'), ('mosk', 'moscovia'), ('pay', 'payon'), ('prt_', 'prontera'), ('te_prt', 'prontera'),
        ('cmd_', 'comodo'), ('alb', 'alberta'), ('har_', 'hugel'), ('job_gun', 'einbroch'), ('tur_', 'alberta'),
        ('turbo', 'alberta'), ('moro', 'morocc'), ('dali', 'dicastes01'), ('verus', 'einbroch'), ('jawaii', 'jawaii'),
        ('cave', 'payon'), ('mid_camp', 'mid_camp'), ('umi_', 'umi_town'), ('lhz', 'lighthalzen'), ('ein', 'einbroch'),
        ('yuno', 'yuno'), ('ra_', 'rachel'), ('ve_', 'veins'), ('gef', 'geffen'), ('alde', 'aldebaran'), ('ama', 'amatsu'),
        ('ayo', 'ayothaya'), ('lou', 'louyang'), ('gon', 'gonryun'), ('um_', 'umbala'), ('hu_', 'hugel'), ('bra', 'brasilis'),
        ('dew', 'dewata'), ('mal', 'malaya'), ('ecl', 'eclage'), ('dic', 'dicastes01'), ('mora', 'mora')]
def town_of(mp):
    if mp in towns: t = mp
    elif mp in into: t = max(into[mp].items(), key=lambda kv: kv[1])[0]
    else: t = next((town for pre, town in NEAR if mp.startswith(pre)), mp)
    return 'izlude' if t.startswith('izlude_') else t

count = {}
for i, h in enumerate(houses, 1):
    t = town_of(h['map']); count[t] = count.get(t, 0) + 1
    h['id'] = f'H{i:03d}'; h['town'] = t; h['name'] = f'{pretty(t)} house {count[t]}'
homes = [h for h in houses if h['kind'] == 'home']

# ---- wild houses: about 1,000 houses in all, the rest on field and dungeon maps ----
# Each one's inside is a room of an official indoor map, copied under a new name (house-maps.txt; the game draws the
# official room, furniture and all). A copied map has no NPCs and no monsters, so a room there is empty and safe.
import random
TOTAL = 1000
WILD = TOTAL - len(houses)
loaded_maps = set()
for conf in ('conf/maps_athena.conf',):
    pth = os.path.join(root, conf)
    if os.path.exists(pth):
        loaded_maps |= {l.split(':', 1)[1].strip() for l in open(pth, encoding='latin1') if l.startswith('map:')}
def components(mp):
    xs, ys, c = cells(mp); seen = bytearray(xs * ys); out = []
    for i in range(xs * ys):
        if seen[i] or c[i] not in WALK: continue
        st = [i]; seen[i] = 1; pts = []
        while st:
            j = st.pop(); pts.append(j); x = j % xs
            for k in (j - 1 if x > 0 else -1, j + 1 if x < xs - 1 else -1, j - xs, j + xs):
                if 0 <= k < xs * ys and not seen[k] and c[k] in WALK: seen[k] = 1; st.append(k)
        out.append(pts)
    return xs, out
# Rooms: separate parts of an indoor map, 40 to 1,600 cells, that the game enters by a door and leaves by one.
templates = []
for mp in sorted(loaded_maps):
    if not re.search(r'(_in|in_|_in\d)', mp) or mp not in maps or re.match(r'^\d@', mp): continue
    xs, comps_ = components(mp)
    rooms = []
    for pts in comps_:
        if not 40 <= len(pts) <= 1600: continue
        S = set(pts)
        ent = next(((w[7], w[8]) for w in warps if w[6] == mp and (w[7] + w[8] * xs) in S), None)
        ext = next(((w[1], w[2]) for w in warps if w[0] == mp and (w[1] + w[2] * xs) in S and (w[1], w[2]) != ent), None)
        if not ent or not ext: continue
        X = [q % xs for q in pts]; Y = [q // xs for q in pts]
        box = (min(X), min(Y), max(X), max(Y))
        if any(not (box[2] < b[0] or b[2] < box[0] or box[3] < b[1] or b[3] < box[1]) for b, _, _ in rooms): continue
        rooms.append((box, ent, ext))
    if rooms: templates.append((mp, rooms))
# Order the rooms so that neighbouring houses get rooms from different indoor maps.
order_rooms = []
for i in range(max(len(r) for _, r in templates)):
    for t, (mp, rooms) in enumerate(templates):
        if i < len(rooms): order_rooms.append((t, mp) + rooms[i])
# Field and dungeon maps: maps with monsters, not towns, castles, PvP, battlegrounds, instances, guild dungeons or umiRO's own.
skip_flags = {'gvg', 'gvg_castle', 'gvg_dungeon', 'pvp', 'battleground', 'gvg_te', 'gvg_te_castle'}
wild_maps = sorted(m for m in mob_maps if m in maps and m in loaded_maps and m not in towns and not (flags.get(m, set()) & skip_flags)
                   and not re.match(r'^\d@', m) and not m.startswith(('umi_', 'gld', 'arug_dun', 'schg_dun', 'guild_', 'job_', 'que_', 'bat_', 'pvp_', 'new_')) and re.match(r'^[a-z0-9_]+$', m))
warp_spots = {}
for (mp, x, y, name, w, h, dmap, dx, dy) in warps: warp_spots.setdefault(mp, []).append((x, y, max(w, h)))
npc_spots = {}
for m, x, y in npcs + spawns: npc_spots.setdefault(m, []).append((x, y))
def good(mp, x, y, taken):
    xs, ys, c = cells(mp)
    if not (10 <= x < xs - 10 and 10 <= y < ys - 10) or not walkable(mp, x, y) or not walkable(mp, x, y - 2): return False
    if any(abs(x - wx) <= r + 8 and abs(y - wy) <= r + 8 for wx, wy, r in warp_spots.get(mp, [])): return False
    if any(abs(x - nx) <= 6 and abs(y - ny) <= 6 for nx, ny in npc_spots.get(mp, [])): return False
    return all(abs(x - tx) > 25 or abs(y - ty) > 25 for tx, ty in taken)
spots_by_map = {}
for mp in wild_maps:
    rng = random.Random('umiro-salem-' + mp)
    xs, ys, c = cells(mp); taken = []
    for _ in range(4000):
        if len(taken) >= 3: break
        x, y = rng.randrange(10, xs - 10), rng.randrange(10, ys - 10)
        if good(mp, x, y, taken): taken.append((x, y))
    spots_by_map[mp] = taken
picked = []
for rnd in range(3):
    for mp in wild_maps:
        if len(picked) < WILD and rnd < len(spots_by_map[mp]): picked.append((mp,) + spots_by_map[mp][rnd])
picked.sort()
NEAR += [('mjolnir', 'aldebaran'), ('anthell', 'morocc'), ('orcsdun', 'geffen'), ('gl_', 'geffen'), ('c_tower', 'aldebaran'),
         ('iz_dun', 'izlude'), ('beach_dun', 'comodo'), ('mag_dun', 'yuno'), ('ice_dun', 'rachel'), ('thor_', 'veins'),
         ('tha_', 'hugel'), ('odin_', 'hugel'), ('kh_', 'yuno'), ('juperos', 'yuno'), ('jupe_', 'yuno'), ('abbey', 'hugel'),
         ('nyd_', 'hugel'), ('spl_', 'eclage'), ('man_', 'eclage'), ('in_sphinx', 'morocc'), ('treasure', 'alberta'),
         ('yggdrasil', 'umbala'), ('lasa', 'lasagna'), ('rockmi', 'veins'), ('pay', 'payon'), ('prt', 'prontera'),
         ('anthell', 'moc_ruins'), ('ant_d', 'moc_ruins'), ('moro_', 'moc_ruins'), ('abyss_', 'hugel'), ('mjo_', 'aldebaran'),
         ('ice_d', 'rachel'), ('iz_d', 'izlude'), ('glast_', 'geffen'), ('ma_', 'malaya'), ('mosk', 'moscovia')]
# Old Morroc is the ruins in Renewal.
TOWN_ALIAS = {'morocc': 'moc_ruins'}
known_towns = {h['town'] for h in houses} | {town_of(sh[0]) for sh in shops}
wild = []
copies = {}
for n, (mp, x, y) in enumerate(picked):
    t, tmp, box, ent, ext = order_rooms[n % len(order_rooms)]
    copy = n // len(order_rooms)
    clone = f'uh{t:02d}{"abcdefgh"[copy]}'
    copies[clone] = tmp
    town = TOWN_ALIAS.get(town_of(mp), town_of(mp))
    region = (town if town in towns or town in NAMES or town in known_towns else 'far') + '_wilds'
    out = next(((mp, x + ox, y + oy) for r in (2, 3, 4) for ox in range(-r, r + 1) for oy in (-r, r)
                if walkable(mp, x + ox, y + oy)), (mp, x, y - 2))
    wild.append(dict(id=f'W{n + 1:03d}', map=mp, x=x, y=y, room=clone, rx=ent[0], ry=ent[1], box=box, ext=ext, out=out,
                     town=region))
count_w = {}
for w_ in wild:
    count_w[w_['town']] = count_w.get(w_['town'], 0) + 1
    w_['name'] = f'{pretty(w_["town"][:-6]) if w_["town"] != "far_wilds" else "Far lands"} wild house {count_w[w_["town"]]}'

print('//===== umiRO Salem: every house and store (generated by tools/gen-salem-properties.py; do not edit by hand) =====')
print(f'//= {len(houses)} houses and {len(shops)} stores. {len(homes)} houses are "home": nothing in the game needs the room, so the')
print(f'//= owner may make it public or private (its official door is swapped for one that checks). The other {len(houses) - len(homes)} have an NPC')
print('//= inside or a script that sends players there, so they always stay public. Every house and store has a sign (Deed).')
print(f'//= {len(wild)} more houses (W) stand on field and dungeon maps; inside each is an empty room of a copied indoor map')
print(f'//= ({len(copies)} copies, house-maps.txt). Monsters ignore their doors and can never get in.')
print('//=' + '=' * 70)
print('-\tscript\tsalem_property_list\t-1,{')
print('OnInit:')
for h in homes:
    for d in h['doors']: print(f'\tdisablenpc "{d["warp"]}";')
print('\tend;')
print('}')
print()
print('// Doors of the homes: they check public or private (salem_property.txt).')
suffix = lambda n: '' if n == 0 else chr(ord('a') + n)
for h in homes:
    for n, d in enumerate(h['doors']):
        print(f'{d["map"]},{d["x"]},{d["y"]},0\tscript\tumi_house_{h["id"]}{suffix(n)}\tWARPNPC,{d["w"]},{d["h"]},{{')
        print('\tend;')
        print('OnTouch:')
        print(f'\tcallfunc "F_UmiHouseDoor", "{h["id"]}";')
        print('\tend;')
        print('}')
print()
print('// A sign at every house door and beside every shopkeeper.')
for h in houses:
    for n, d in enumerate(h['doors']):
        print(f'{d["map"]},{d["x"] + d["w"] + 1},{d["y"]},4\tscript\tDeed#{h["id"]}{suffix(n)}\t4_BOARD3,{{')
        print(f'\tcallfunc "F_UmiSign", "{h["id"]}";')
        print('\tend;')
        print('}')
for i, (mp, x, y, name, label, stock) in enumerate(shops, 1):
    print(f'{mp},{x + 1},{y},4\tscript\tDeed#S{i:03d}\t4_BOARD3,{{')
    print(f'\tcallfunc "F_UmiSign", "S{i:03d}";')
    print('\tend;')
    print('}')
print()
print('// Wild houses: a door and a sign on the field or dungeon map, and a way out inside. Monsters don\'t use doors.')
for w_ in wild:
    print(f'{w_["map"]},{w_["x"]},{w_["y"]},0\tscript\tumi_house_{w_["id"]}\tWARPNPC,1,1,{{')
    print('\tend;')
    print('OnTouch:')
    print(f'\tcallfunc "F_UmiHouseDoor", "{w_["id"]}";')
    print('\tend;')
    print('}')
    print(f'{w_["map"]},{w_["x"] + 2},{w_["y"]},4\tscript\tDeed#{w_["id"]}\t4_BOARD3,{{')
    print(f'\tcallfunc "F_UmiSign", "{w_["id"]}";')
    print('\tend;')
    print('}')
    om, ox, oy = w_['out']
    print(f'{w_["room"]},{w_["ext"][0]},{w_["ext"][1]},0\twarp\tumi_exit_{w_["id"]}\t1,1,{om},{ox},{oy}')
print()
print('// The copied indoor maps: no teleporting, memo, branches or warping in, so nobody lands in someone else\'s room.')
for clone in sorted(copies):
    for flag in ('noteleport', 'nomemo', 'nobranch', 'nowarpto', 'nosave\tSavePoint', 'nomobloot', 'nomvploot'):
        print(f'{clone}\tmapflag\t{flag}')
print()
print('// Every property: id, kind, name, map, spot, town, shop NPC, the room (map, spot, box) and where people sent out land.')
print('function\tscript\tF_UmiPropertyCatalog\t{')
for h in houses:
    x1, y1, x2, y2 = h['box']; om, ox, oy = h['out']
    print(f'\tcallfunc "F_UmiPropertyAdd", "{h["id"]}", "{h["kind"]}", "{h["name"]}", "{h["map"]}", {h["x"]}, {h["y"]}, "{h["town"]}", "",'
          f' "{h["room"]}", {h["rx"]}, {h["ry"]}, {x1}, {y1}, {x2}, {y2}, "{om}", {ox}, {oy};')
for w_ in wild:
    x1, y1, x2, y2 = w_['box']; om, ox, oy = w_['out']
    print(f'\tcallfunc "F_UmiPropertyAdd", "{w_["id"]}", "home", "{w_["name"]}", "{w_["map"]}", {w_["x"]}, {w_["y"]}, "{w_["town"]}", "",'
          f' "{w_["room"]}", {w_["rx"]}, {w_["ry"]}, {x1}, {y1}, {x2}, {y2}, "{om}", {ox}, {oy};')
for i, (mp, x, y, name, label, stock) in enumerate(shops, 1):
    t = town_of(mp)
    label = label.replace('"', "'").strip()
    print(f'\tcallfunc "F_UmiPropertyAdd", "S{i:03d}", "store", "{label} ({pretty(t)})", "{mp}", {x}, {y}, "{t}", "{name}";')
print('\treturn;')
print('}')
print()
print('// What each store sells (item:price, -1 = the item\'s own price), to work out its takings.')
print('function\tscript\tF_UmiStoreStock\t{')
for i, (mp, x, y, name, label, stock) in enumerate(shops, 1):
    print(f'\tcallfunc "F_UmiStock", "S{i:03d}", "{mp}", "{",".join(stock)}";')
print('\treturn;')
print('}')
print()
print('// The town names the Registrar shows.')
print('function\tscript\tF_UmiTownName\t{')
print('\t.@t$ = getarg(0);')
for t in sorted({h['town'] for h in houses} | {town_of(sh[0]) for sh in shops}):
    print(f'\tif (.@t$ == "{t}") return "{pretty(t)}";')
for t in sorted({w_['town'] for w_ in wild}):
    label = 'Far lands' if t == 'far_wilds' else f'{pretty(t[:-6])} fields and dungeons'
    print(f'\tif (.@t$ == "{t}") return "{label}";')
print('\treturn .@t$;')
print('}')
# The copied maps, for the server (worlds/salem/house-maps.txt) and the browser client (client/house-maps.mjs).
here_dir = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(here_dir, '..', 'worlds', 'salem', 'house-maps.txt'), 'w') as f:
    f.write('# umiRO Salem: the copied indoor maps the wild houses use (generated by tools/gen-salem-properties.py).\n')
    f.write('# <new map> <official map> <name in the game>, like custom-maps.txt. The client has the same list (client/house-maps.mjs).\n')
    for clone in sorted(copies): f.write(f'{clone} {copies[clone]} Union Home\n')
with open(os.path.join(here_dir, '..', '..', 'client', 'house-maps.mjs'), 'w') as f:
    f.write('// umiRO Salem: the copied indoor maps the wild houses use (generated by umiro/rathena/tools/gen-salem-properties.py;\n')
    f.write('// must match umiro/rathena/worlds/salem/house-maps.txt, a test checks). <new map>: [<official map>, <name in the game>]\n')
    f.write('export const HOUSE_MAPS = {\n')
    for clone in sorted(copies): f.write(f"  {clone}: ['{copies[clone]}', 'Union Home'],\n")
    f.write('};\n')
print(f'//= {len(houses)} houses ({len(homes)} homes), {len(wild)} wild houses in {len(copies)} copied maps, {len(shops)} stores, {len(loaded)} script files read', file=sys.stderr)
