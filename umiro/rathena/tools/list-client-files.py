#!/usr/bin/env python3
"""umiRO: list the names of every file in the game's client data (GRF files) into itemAndSprite_List/client-files.md (Salem,
2026-12-27). Only names are written: the pictures, models and sounds stay on the VPS and never go into git.

On the VPS (Hostinger's terminal), from the site folder:
    python3 umiro/rathena/tools/list-client-files.py /root/umiro-client-data umiro/itemAndSprite_List/client-files.md
Reads every .grf in the folder (version 0x200, the kind the community client uses) and any loose files under data/.
"""
import os, struct, sys, zlib
from collections import defaultdict

folder = sys.argv[1] if len(sys.argv) > 1 else '/root/umiro-client-data'
target = sys.argv[2] if len(sys.argv) > 2 else 'client-files.md'
# Music and sounds get a file of their own beside client-files.md (Salem, 2026-12-27: "all musical sounds ... we gotta change and where").
music_target = os.path.join(os.path.dirname(os.path.abspath(target)), 'music-and-sounds.md')

def grf_read(path, wanted):
    """The bytes of one file inside a GRF (0x200), or None."""
    with open(path, 'rb') as f:
        head = f.read(46)
        table, seed, count, version = struct.unpack('<IIII', head[30:46])
        f.seek(table + 46)
        csize, usize = struct.unpack('<II', f.read(8))
        data = zlib.decompress(f.read(csize))
        pos = 0
        while pos < len(data):
            end = data.index(b'\0', pos)
            name = data[pos:end].decode('cp949', errors='replace').replace('\\', '/').lower()
            clen, alen, rlen = struct.unpack('<III', data[end + 1:end + 13])
            flags = data[end + 13]
            offset = struct.unpack('<I', data[end + 14:end + 18])[0]
            pos = end + 1 + 17
            if name == wanted and flags & 1 and not flags & 6:
                f.seek(offset + 46)
                return zlib.decompress(f.read(alen))
    return None

def grf_names(path):
    with open(path, 'rb') as f:
        head = f.read(46)
        if not head.startswith(b'Master of Magic'):
            raise ValueError('not a GRF file')
        table, seed, count, version = struct.unpack('<IIII', head[30:46])
        if version != 0x200:
            raise ValueError(f'GRF version {version:#x} is not supported (only 0x200)')
        f.seek(table + 46)
        csize, usize = struct.unpack('<II', f.read(8))
        data = zlib.decompress(f.read(csize))
    pos, names = 0, []
    while pos < len(data):
        end = data.index(b'\0', pos)
        names.append(data[pos:end].decode('cp949', errors='replace').replace('\\', '/'))
        pos = end + 1 + 17
    return names

groups = defaultdict(set)
sources = []
for name in sorted(os.listdir(folder)):
    p = os.path.join(folder, name)
    if name.lower().endswith('.grf'):
        try:
            names = grf_names(p)
            sources.append(f'{name}: {len(names):,} files')
            for n in names:
                parts = n.split('/')
                groups['/'.join(parts[:2]) if len(parts) > 2 else parts[0]].add(n)
        except Exception as e:
            sources.append(f'{name}: not read ({e})')
loose = os.path.join(folder, 'data')
if os.path.isdir(loose):
    count = 0
    for root, _, files in os.walk(loose):
        for fn in files:
            rel = os.path.relpath(os.path.join(root, fn), folder).replace(os.sep, '/')
            parts = rel.split('/')
            groups['/'.join(parts[:2]) if len(parts) > 2 else parts[0]].add(rel + ' (loose)')
            count += 1
    sources.append(f'loose files under data/: {count:,}')

KIND = {'data/texture': 'pictures: map tiles, trees, walls, the game\'s screens and effects', 'data/model': '3D models: buildings, trees, rocks',
        'data/sprite': 'sprites: characters, monsters, NPCs, items on the ground, headgear', 'data/wav': 'sounds', 'data/palette': 'colour palettes (hair, clothes, skin)',
        'data/imf': 'how sprite layers stack', 'data/luafiles514': 'the client\'s tables (item names and pictures, NPC looks, skills)'}
out = ['<!-- Made on the VPS by umiro/rathena/tools/list-client-files.py. Notes for Salem go in README.md, not here (this file is remade). -->\n\n',
       '# Client files (names only)\n\n', 'Read from: ' + '; '.join(sources) + '.\n\n',
       'Every map tile, tree, building, sprite and sound the game draws or plays is one of these files. To change a look, name the file '
       'here (or the item, monster or NPC in the other lists) in README.md; umiRO\'s own replacement goes on the VPS, never in git.\n\n']
# Salem (2026-12-31, MiniPatchesAgain): "id also like a count of how many loading screens and emblems and sprites and avatars we gotta change".
every = sorted(set().union(*groups.values())) if groups else []
def count(test):
    return sum(1 for n in every if test(n.replace(' (loose)', '')))
counts = [
    ('Loading screens (the pictures shown while a map loads)', count(lambda n: '/loading' in n and n.endswith(('.jpg', '.bmp', '.png', '.tga')))),
    ('Emblems (guild emblem pictures and frames)', count(lambda n: 'emblem' in n)),
    ('Sprites, all (.spr: characters, monsters, NPCs, items, headgear, effects)', count(lambda n: n.endswith('.spr'))),
    ('Avatars (the players\' own bodies and heads: sprite/인간족 and sprite/도람족)', count(lambda n: n.endswith('.spr') and ('/인간족/' in n or '/도람족/' in n))),
    ('Monster and NPC sprites (sprite/몬스터 and sprite/npc)', count(lambda n: n.endswith('.spr') and ('/몬스터/' in n or '/npc/' in n))),
    ('Item pictures (texture/유저인터페이스/item and collection)', count(lambda n: n.endswith('.bmp') and ('/item/' in n or '/collection/' in n))),
    ('Map tiles and textures (data/texture, without the screens)', count(lambda n: n.startswith('data/texture/') and '유저인터페이스' not in n)),
    ('3D models (data/model)', count(lambda n: n.startswith('data/model/'))),
]
out.append('## How many to change\n\n| What | Files |\n|---|---:|\n' + ''.join(f'| {what} | {n:,} |\n' for what, n in counts) + '\n')
for what, n in counts: print(f'{what}: {n:,}')
for g in sorted(groups, key=lambda k: (-len(groups[k]), k)):
    out.append(f'## {g} ({len(groups[g]):,}){": " + KIND[g] if g in KIND else ""}\n\n')
    out.append('\n'.join(sorted(groups[g])) + '\n\n')
open(target, 'w', encoding='utf-8').write(''.join(out))

# ---- music and sounds: every music track (BGM/), every sound (data/wav/), and which map plays which track (data/mp3nametable.txt)
table = None
loose_table = os.path.join(folder, 'data', 'mp3nametable.txt')
if os.path.isfile(loose_table):
    table = open(loose_table, 'rb').read()
else:
    for name in sorted(os.listdir(folder)):
        if name.lower().endswith('.grf'):
            try:
                table = grf_read(os.path.join(folder, name), 'data/mp3nametable.txt')
            except Exception:
                table = None
            if table: break
by_track = defaultdict(list)
if table:
    for line in table.decode('cp949', errors='replace').splitlines():
        parts = [p.strip() for p in line.split('#') if p.strip()]
        if len(parts) >= 2 and parts[0].lower().endswith('.rsw'):
            by_track[parts[1].replace('\\', '/').split('/')[-1]].append(parts[0][:-4])
bgm_dir = os.path.join(folder, 'BGM')
tracks = sorted(os.listdir(bgm_dir)) if os.path.isdir(bgm_dir) else []
wavs = sorted(n for g, v in groups.items() if g.startswith('data/wav') for n in v)
m = ['<!-- Made on the VPS by umiro/rathena/tools/list-client-files.py. Notes for Salem go in README.md, not here (this file is remade). -->\n\n',
     '# Music and sounds (names only)\n\n',
     'Music: mp3 files in `/root/umiro-client-data/BGM/` on the VPS (none today: the community client has no music, so the game asks for none; '
     'README Quest 155). Which map plays which track: `data/mp3nametable.txt` in the client data. Sounds: `data/wav/` (clicks, hits, skills, '
     'monsters; README Quests 164 and 165). To change one, name it in itemAndSprite_List/README.md; umiRO\'s own files go on the VPS, never in git.\n\n',
     f'## Music tracks on the VPS ({len(tracks)})\n\n' + ('\n'.join(tracks) if tracks else 'None yet.') + '\n\n',
     f'## Which map plays which track ({sum(len(v) for v in by_track.values())} maps, {len(by_track)} tracks)\n\n']
if by_track:
    m.append('| Track | Maps |\n|---|---|\n')
    for t in sorted(by_track): m.append(f'| {t} | {", ".join(sorted(by_track[t]))} |\n')
else:
    m.append('data/mp3nametable.txt was not found in the client data.\n')
m.append(f'\n## Sounds ({len(wavs):,})\n\n' + '\n'.join(wavs) + '\n')
open(music_target, 'w', encoding='utf-8').write(''.join(m))
print(f'{len(tracks)} music tracks, {len(by_track)} tracks used by maps, {len(wavs):,} sounds written to {music_target}')
print(f'{sum(len(v) for v in groups.values()):,} file names in {len(groups)} folders written to {target}')
