#!/usr/bin/env python3
"""ScholahRO's own monster names (ScholahROv1.0.00, milestone 4: words).

Salem (2026-12-31): "everything now must look different and change and still work exactly as is but with our own languages".
Every monster ScholahRO can meet gets a name in ScholahRO's own made-up language, Scholan, in place of the name in rAthena's
database (which follows the official game's English names). The game server sends a monster's name to the browser, so a new name
shows in the game with no client files changed.

How a name is made: each word of the old name becomes a Scholan word of two or three syllables, picked from the word itself (the
same old word always gives the same new word, so "Poring", "Drops" and "Poporing" stay a family: "Poring" -> one word, "Angeling"
another). "Union", "Uminion" and "Token" stay: they are the Uminion Union's own words, not the official game's, and a Union Token
is money, so it reads the same on every umiRO server. Names are cut to 23 letters (the game's limit).

Writes the block between the two marker lines at the end of umiro/rathena/worlds/scholah/db/mob_db.yml: for each official monster
just its Id and its new Name and JapaneseName (the name a spawn with "--ja--" shows; rAthena keeps the rest of an existing monster when an import names only some fields), and new
Names for ScholahRO's own custom monsters (ids 31001 and up, earlier in the same file) are written in place. Also writes
umiro/itemAndSprite_List/scholah/names-monsters.md: every monster's old and new name, for Salem to change any by hand.

    python3 umiro/rathena/tools/gen-scholah-names.py /path/to/rathena

Run it again after rAthena is updated (the Dockerfile's RATHENA_COMMIT). A name written by hand in names-overrides.txt
(beside this tool's output list: "id = Name" per line) wins over the made one.
"""
import hashlib
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[3]
MOB_DB = ROOT / 'umiro/rathena/worlds/scholah/db/mob_db.yml'
LIST = ROOT / 'umiro/itemAndSprite_List/scholah/names-monsters.md'
OVERRIDES = ROOT / 'umiro/itemAndSprite_List/scholah/names-overrides.txt'
ITEM_DB = ROOT / 'umiro/rathena/worlds/scholah/db/item_db.yml'
ITEM_LIST = ROOT / 'umiro/itemAndSprite_List/scholah/names-items.md'
ITEM_JSON = ROOT / 'umiro/client/scholah-item-names.json'
START = '# ---- ScholahRO names (tools/gen-scholah-names.py): start ----'
END = '# ---- ScholahRO names (tools/gen-scholah-names.py): end ----'

# Scholan: soft openings, open vowels and a few closing sounds.
ONSETS = ['b', 'd', 'f', 'g', 'h', 'k', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v', 'z', 'br', 'dr', 'gl', 'kr', 'pl', 'sh', 'th', 'tr', 'vh']
VOWELS = ['a', 'e', 'i', 'o', 'u', 'ae', 'ia', 'ou', 'y']
CODAS = ['', '', '', 'n', 'l', 'r', 's', 'th', 'm', 'x']
# The Uminion Union's own words stay, so money stays plain: "Union Token" is the same on every umiRO server.
KEEP = {'union': 'Union', 'uminion': 'Uminion', 'token': 'Token', 'tokens': 'Tokens'}


def scholan(word: str) -> str:
    """One Scholan word for one old word (the same old word always gives the same new one)."""
    key = word.lower()
    if key in KEEP:
        return KEEP[key]
    if re.fullmatch(r'[0-9]+|[ivx]+', key):  # numbers and Roman numerals stay ("Kobold 2", "Golem II")
        return word
    h = hashlib.sha256(('scholan:' + key).encode()).digest()
    n = 2 + (h[0] % 2 if len(key) > 4 else 0)
    out = ''
    for i in range(n):
        out += ONSETS[h[1 + i * 3] % len(ONSETS)] + VOWELS[h[2 + i * 3] % len(VOWELS)]
    out += CODAS[h[10] % len(CODAS)]
    return out.capitalize()


def scholan_name(old: str, limit: int = 23) -> str:
    words = re.findall(r"[A-Za-z0-9']+", old)
    new = ' '.join(scholan(w.replace("'", '')) for w in words) or scholan(old)
    return new[:limit].rstrip()


def entries(path: pathlib.Path):
    """(id, name) for every entry of a rAthena YAML database (mob_db.yml, item_db_*.yml)."""
    text = path.read_text(encoding='utf-8', errors='replace')
    for m in re.finditer(r'^  - Id: (\d+)\n(?:    (?!Name:).*\n)*?    Name: (.+)$', text, re.M):
        yield int(m.group(1)), m.group(2).strip().strip('"')


def overrides(path: pathlib.Path, limit: int):
    hand = {}
    if path.exists():
        for line in path.read_text(encoding='utf-8').splitlines():
            m = re.match(r'\s*(\d+)\s*=\s*(.+?)\s*$', line)
            if m:
                hand[int(m.group(1))] = m.group(2)[:limit]
    return hand


def rename_db(db: pathlib.Path, official: dict, hand: dict, limit: int, extra_fields: tuple, what: str):
    """Writes ScholahRO names into its own entries in place and adds a block for the official ones; returns (custom, rows)."""
    text = db.read_text(encoding='utf-8')
    if START in text:
        text = text[:text.index(START)].rstrip('\n') + '\n'
    custom = {}
    def rename(m):
        head, mid, old, note = m.group(1), int(m.group(2)), m.group(3).strip(), m.group(4) or ''
        prev = re.search(r'# was: (.+)$', note)
        was = prev.group(1).strip() if prev else old.strip('"')
        new = hand.get(mid, scholan_name(was, limit))
        custom[mid] = (was, new)
        return f'{head}    Name: {new} # was: {was}'
    text = re.sub(r'^(  - Id: (\d+)\n(?:    (?!Name:).*\n)*?)    Name: ([^#\n]+?)( # was: .+)?$', rename, text, flags=re.M)
    lines = [START, f'# Every official {what} ScholahRO knows, with its ScholahRO name (rAthena keeps the rest of each entry).']
    rows = []
    for mid in sorted(official):
        if mid in custom:
            continue
        old = official[mid]
        new = hand.get(mid, scholan_name(old, limit))
        lines += [f'  - Id: {mid}', f'    Name: {new}'] + [f'    {f}: {new}' for f in extra_fields]
        rows.append((mid, old, new))
    lines.append(END)
    db.write_text(text + '\n'.join(lines) + '\n', encoding='utf-8')
    return custom, rows


def write_list(path: pathlib.Path, title: str, custom: dict, rows: list):
    out = [f'# ScholahRO: every {title}\'s name', '',
           'Made by `umiro/rathena/tools/gen-scholah-names.py` (ScholahRO\'s own language, Scholan). To change one, write',
           '`id = New Name` on its own line in `names-overrides.txt` (this folder) and run the tool again.', '',
           f'{len(custom)} of ScholahRO\'s own and {len(rows)} official ones.', '',
           '| Id | Was | ScholahRO |', '|---|---|---|']
    out += [f'| {mid} | {was} | {new} |' for mid, (was, new) in sorted(custom.items())]
    out += [f'| {mid} | {old} | {new} |' for mid, old, new in rows]
    path.write_text('\n'.join(out) + '\n', encoding='utf-8')


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    rathena = pathlib.Path(sys.argv[1])
    hand = overrides(OVERRIDES, 50)
    # Monsters. ScholahRO is a renewal server: only renewal's monsters (a pre-renewal-only id would be a new monster and need
    # every field). JapaneseName too: a monster spawned with "--ja--" shows it.
    mob_custom, mob_rows = rename_db(MOB_DB, dict(entries(rathena / 'db/re/mob_db.yml')), {k: v[:23] for k, v in hand.items()}, 23, ('JapaneseName',), 'monster')
    write_list(LIST, 'monster', mob_custom, mob_rows)
    # Items: the server's names (NPC talk, "You got ...") and, through umiro/client/scholah-item-names.json, the browser's.
    official_items = {}
    for f in ('item_db_equip.yml', 'item_db_usable.yml', 'item_db_etc.yml'):
        official_items.update(entries(rathena / 'db/re' / f))
    item_custom, item_rows = rename_db(ITEM_DB, official_items, hand, 50, (), 'item')
    write_list(ITEM_LIST, 'item', item_custom, item_rows)
    names = {str(mid): new for mid, (_, new) in item_custom.items()}
    names.update({str(mid): new for mid, _, new in item_rows})
    ITEM_JSON.write_text(json.dumps(names, separators=(',', ':'), sort_keys=True) + '\n', encoding='utf-8')
    print(f'monsters: {len(mob_custom)} custom, {len(mob_rows)} official; items: {len(item_custom)} custom, {len(item_rows)} official')


if __name__ == '__main__':
    main()
