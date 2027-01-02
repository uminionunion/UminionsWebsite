#!/usr/bin/env python3
"""ScholahRO's own words in the talk of rAthena's own NPCs (ScholahROv1.0.00, milestone 4: words).

Salem (2026-12-31): "everything now must look different and change and still work exactly as is but with our own languages".
rAthena's NPC scripts (npc/ in rAthena, about 326,000 lines of talk) follow the official game's English: its towns, its Kafra
porters, its items and monsters by name. This tool writes the list that turns those names into ScholahRO's own when the ScholahRO
world starts (umiro/rathena/scholah-npc-words.pl reads it; entrypoint.sh runs it for the scholah world only, so every other world
keeps rAthena's talk as it is).

The list (umiro/rathena/worlds/scholah/npc-words.txt, "old<TAB>new" per line, longest first):
  * the old game's own place and company names: each town and land becomes the same Scholan word the browser's map names use
    (client/scholah-words.mjs scholanName, so a town reads the same in talk and on the map), Kafra becomes Porter, and the old
    game's own name (Ragnarok, Ragnarok Online) becomes ScholahRO;
  * item names: the name each item has in rAthena's database becomes the item's ScholahRO name (client/scholah-item-names.json,
    the one the browser and the server already show);
  * monster names: rAthena's name becomes ScholahRO's (worlds/scholah/db/mob_db.yml).
An item or monster name of one word that is also an everyday English word ("Staff", "Apple", "Guard") is left out, so plain talk
isn't turned into names; so are names shorter than 4 letters. Everyday means common in English by the wordfreq library
(python3 -m pip install wordfreq) when it is installed, and otherwise that the talk writes the word in lower case at least as
often as with a capital.

Only words inside the talk's quoted text change, never script labels or map file names; scholah-npc-words.pl says how.

    python3 umiro/rathena/tools/gen-scholah-npc-words.py /path/to/rathena

Run it again after gen-scholah-names.py, or after rAthena is updated (the Dockerfile's RATHENA_COMMIT).
"""
import importlib.util
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[3]
HERE = pathlib.Path(__file__).resolve().parent
OUT = ROOT / 'umiro/rathena/worlds/scholah/npc-words.txt'
ITEM_NAMES = ROOT / 'umiro/client/scholah-item-names.json'
MOB_DB = ROOT / 'umiro/rathena/worlds/scholah/db/mob_db.yml'

spec = importlib.util.spec_from_file_location('names', HERE / 'gen-scholah-names.py')
names = importlib.util.module_from_spec(spec)
spec.loader.exec_module(names)

# The old game's towns, lands and companies, as its NPCs write them. Each becomes its Scholan word (Kafra: Porter).
PLACES = [
    'Prontera', 'Geffen', 'Payon', 'Morocc', 'Morroc', 'Alberta', 'Izlude', 'Aldebaran', 'Al De Baran', 'Lutie', 'Comodo', 'Yuno',
    'Juno', 'Amatsu', 'Gonryun', 'Kunlun', 'Umbala', 'Niflheim', 'Louyang', 'Ayothaya', 'Einbroch', 'Einbech', 'Lighthalzen',
    'Hugel', 'Rachel', 'Veins', 'Moscovia', 'Brasilis', 'Dewata', 'Malangdo', 'Malaya', 'Port Malaya', 'Eclage', 'Splendide',
    'Manuk', 'Mora', 'El Dicastes', 'Dicastes', 'Lasagna', 'Rockridge', 'Verus', 'Glast Heim', 'Glastheim', 'Rune-Midgarts',
    'Rune Midgarts', 'Rune-Midgard', 'Rune Midgard', 'Midgarts', 'Midgard', 'Schwartzvald', 'Schwarzwald', 'Arunafeltz',
    'Jawaii', 'Bifrost', 'Alfheim', 'Lutie', 'Xmas', 'Nifflheim', 'Thanatos', 'Sograt', 'Mjolnir', 'Kiehl', 'Juperos',
]
COMPANY = {
    'Kafra Corporation': 'Porter Guild', 'Kafra Headquarters': 'Porter Hall', 'Kafra Employee': 'Porter', 'Kafra Staff': 'Porter',
    'Kafra Service': 'Porter service', 'Kafra Points': 'Porter points', 'Kafra Shop': 'Porter shop', 'Kafra Storage': 'storehouse',
    'Kafras': 'Porters', 'Kafra': 'Porter', 'KAFRA': 'PORTER', 'Ragnarok Online': 'ScholahRO', 'Ragnarok': 'ScholahRO',
    'Cool Event Corp.': 'Swiftway Company', 'Cool Event Corp': 'Swiftway Company', 'Cool Event Corporation': 'Swiftway Company',
}


def talk_text(rathena: pathlib.Path) -> str:
    """Every quoted string in rAthena's NPC scripts, joined (for the everyday-word check)."""
    parts = []
    for f in (rathena / 'npc').rglob('*.txt'):
        if 'custom' in f.parts:
            continue
        parts.extend(q for q in re.findall(r'"((?:[^"\\]|\\.)*)"', f.read_text(encoding='latin-1')) if '::' not in q)
    return '\n'.join(parts)


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    rathena = pathlib.Path(sys.argv[1])
    talk = talk_text(rathena)
    counts = {}
    for w in re.findall(r"\b[A-Za-z][a-z']+\b", talk):
        counts[w] = counts.get(w, 0) + 1
    pairs = dict(COMPANY)
    for p in PLACES:
        pairs.setdefault(p, names.scholan_name(p, 50))
    try:
        from wordfreq import zipf_frequency
    except ImportError:
        zipf_frequency = None
    def everyday(name):
        if len(name) < 4:
            return True
        if ' ' in name:
            return False
        if zipf_frequency:
            return zipf_frequency(name.lower(), 'en') >= 2.5
        return counts.get(name.lower(), 0) >= counts.get(name, 0)
    # Items: rAthena's English name -> ScholahRO's name (by id).
    own_items = json.loads(ITEM_NAMES.read_text(encoding='utf-8'))
    for f in ('item_db_equip.yml', 'item_db_usable.yml', 'item_db_etc.yml'):
        for iid, old in names.entries(rathena / 'db/re' / f):
            new = own_items.get(str(iid))
            if new and new != old and not everyday(old) and old in talk:
                pairs.setdefault(old, new)
    # Monsters: rAthena's name -> ScholahRO's (the Name lines of worlds/scholah/db/mob_db.yml).
    own_mobs = dict(names.entries(MOB_DB))
    for mid, old in names.entries(rathena / 'db/re/mob_db.yml'):
        new = own_mobs.get(mid)
        if new and new != old and not everyday(old) and old in talk:
            pairs.setdefault(old, new)
    rows = sorted(pairs.items(), key=lambda kv: (-len(kv[0]), kv[0]))
    head = ['# ScholahRO: old name <TAB> new name, longest first. Made by umiro/rathena/tools/gen-scholah-npc-words.py; applied to the',
            '# quoted talk of rAthena\'s own NPC scripts when the ScholahRO world starts (umiro/rathena/scholah-npc-words.pl).']
    OUT.write_text('\n'.join(head + [f'{a}\t{b}' for a, b in rows]) + '\n', encoding='utf-8')
    print(f'{len(rows)} names -> {OUT.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
