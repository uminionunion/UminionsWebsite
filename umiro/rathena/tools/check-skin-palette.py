#!/usr/bin/env python3
"""umiRO: check which palette entries are the skin in the real game sprites (Salem, 2026-12-28). Reads a few body and head sprites
from the game's data.grf on the VPS and prints entries 128 to 135 (the row umiRO's skin tones change, client/skin-palettes.mjs), so
anyone can see they are skin colours before players do. Prints only colour numbers; no game file is copied anywhere.

On the VPS (Hostinger's terminal), from the site folder:
    python3 umiro/rathena/tools/check-skin-palette.py /root/umiro-client-data
"""
import os, struct, sys, zlib

folder = sys.argv[1] if len(sys.argv) > 1 else '/root/umiro-client-data'

def grf_read(path, wanted):
    with open(path, 'rb') as f:
        head = f.read(46)
        if not head.startswith(b'Master of Magic'):
            return None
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

def find(wanted):
    loose = os.path.join(folder, wanted)
    if os.path.isfile(loose):
        return open(loose, 'rb').read()
    for n in sorted(os.listdir(folder)):
        if n.lower().endswith('.grf'):
            b = grf_read(os.path.join(folder, n), wanted)
            if b:
                return b
    return None

def skinlike(r, g, b):
    return r >= g >= b and r > 60 and r - b > 20

def skinish(r, g, b):
    return r >= g >= b and r >= 90 and r - b >= 25

def face_colours(sex):
    a = find(f'data/palette/머리/머리2_{sex}_1.pal')
    b = find(f'data/palette/머리/머리2_{sex}_2.pal')
    if not a or not b:
        return []
    return [tuple(a[i * 4:i * 4 + 3]) for i in range(1, 256) if a[i * 4:i * 4 + 3] == b[i * 4:i * 4 + 3] and skinish(*a[i * 4:i * 4 + 3])]

checks = [
    ('Novice female body', 'data/sprite/인간족/몸통/여/초보자_여.spr'),
    ('Novice male body', 'data/sprite/인간족/몸통/남/초보자_남.spr'),
    ('Swordman female body', 'data/sprite/인간족/몸통/여/검사_여.spr'),
    ('Magician female body', 'data/sprite/인간족/몸통/여/마법사_여.spr'),
    ('Hair style 2 female head', 'data/sprite/인간족/머리통/여/2_여.spr'),
]
for label, path in checks:
    spr = find(path)
    if not spr:
        print(f'{label}: not found ({path})')
        continue
    pal = spr[-1024:]
    row = [tuple(pal[i * 4:i * 4 + 3]) for i in range(128, 136)]
    ok = sum(1 for c in row if skinlike(*c))
    print(f'{label}: entries 128-135 = {" ".join("%02x%02x%02x" % c for c in row)}  ({ok} of 8 look like skin)')
    if 'body' in label:
        sex = '여' if '/여/' in path else '남'
        face = face_colours(sex)
        hit = [i for i in range(1, 256) if sum(pal[i * 4:i * 4 + 3]) and any(all(abs(pal[i * 4 + k] - f[k]) <= 6 for k in range(3)) for f in face)]
        print(f'    the face has {len(face)} skin colours; the body entries with those colours (what umiRO tones): {hit}')
