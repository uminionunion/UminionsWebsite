#!/usr/bin/env python3
"""ScholahRO's own item descriptions (ScholahROv1.0.00, milestone 4: words).

Salem (2026-12-31): "all code upgraded ... with our own languages". The browser's item descriptions are the official game's text
(through the community translation). ScholahRO writes its own instead, made from what the item really does on the game server
(rAthena's item database, which is free software, not Gravity's text): its kind, its numbers (attack, defense, weapon level, slots,
weight, level needed), who can use it, and the common powers in its script ("STR +2", "Heals 45 to 65 HP", "10% more damage to
Demon monsters"), in plain English so players can still read what an item does. Names of items, monsters, skills and races in
the lines use ScholahRO's Scholan names (gen-scholah-names.py). A power the reader below doesn't know is written as "It has
another power." so nothing is claimed that the item doesn't do.

Writes umiro/client/scholah-item-descriptions.json ({"id": ["line", ...]}), which umiro/client/scholah-words.mjs puts into the
browser's item list for ScholahRO's requests only, and umiro/client/scholah-skill-descriptions.json ({"SM_BASH": ["line", ...]}):
each skill's own description made from rAthena's skill database (its Scholan name, max level, kind, element, range, SP by level,
cast time, cooldown, how long it lasts, hits), for the browser's skill window.

    python3 umiro/rathena/tools/gen-scholah-descriptions.py /path/to/rathena
"""
import importlib.util
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[3]
OUT = ROOT / 'umiro/client/scholah-item-descriptions.json'
CUSTOM = ROOT / 'umiro/rathena/worlds/scholah/db/item_db.yml'

spec = importlib.util.spec_from_file_location('names', pathlib.Path(__file__).with_name('gen-scholah-names.py'))
names = importlib.util.module_from_spec(spec)
spec.loader.exec_module(names)
sch = names.scholan_name

STATS = {
    'bStr': 'STR', 'bAgi': 'AGI', 'bVit': 'VIT', 'bInt': 'INT', 'bDex': 'DEX', 'bLuk': 'LUK', 'bAllStats': 'All stats',
    'bPow': 'POW', 'bSta': 'STA', 'bWis': 'WIS', 'bSpl': 'SPL', 'bCon': 'CON', 'bCrt': 'CRT',
    'bMaxHP': 'Max HP', 'bMaxSP': 'Max SP', 'bBaseAtk': 'ATK', 'bAtk': 'ATK', 'bMatk': 'MATK', 'bDef': 'DEF', 'bMdef': 'MDEF',
    'bHit': 'HIT', 'bFlee': 'FLEE', 'bFlee2': 'Perfect dodge', 'bCritical': 'Critical', 'bAspd': 'ASPD', 'bPAtk': 'P.ATK',
    'bSMatk': 'S.MATK', 'bRes': 'RES', 'bMres': 'MRES', 'bHPrecovRate': 'HP recovery %', 'bSPrecovRate': 'SP recovery %',
    'bSpeedRate': 'Walk speed %', 'bCritAtkRate': 'Critical damage %',
}
RATES = {
    'bMaxHPrate': 'Max HP', 'bMaxSPrate': 'Max SP', 'bAtkRate': 'Damage', 'bMatkRate': 'MATK', 'bLongAtkRate': 'Ranged damage',
    'bShortAtkRate': 'Melee damage', 'bAspdRate': 'Attack speed', 'bHealPower': 'Healing done', 'bVariableCastrate': 'Variable cast time',
    'bDelayrate': 'Skill delay', 'bCastrate': 'Cast time', 'bUseSPrate': 'SP used', 'bPerfectHitRate': 'Perfect hit chance',
}
FLAGS = {
    'bUnbreakableWeapon': 'The weapon never breaks.', 'bUnbreakableArmor': 'The armor never breaks.',
    'bUnbreakableHelm': 'The headgear never breaks.', 'bUnbreakableShield': 'The shield never breaks.',
    'bNoKnockback': 'Can\'t be knocked back.', 'bNoSizeFix': 'Full damage to every size.', 'bNoGemStone': 'Skills need no gemstones.',
    'bIntravision': 'Sees hidden enemies.', 'bRestartFullRecover': 'Comes back with full HP and SP.',
}
RACES = {'RC_Formless': 'Formless', 'RC_Undead': 'Undead', 'RC_Brute': 'Brute', 'RC_Plant': 'Plant', 'RC_Insect': 'Insect',
         'RC_Fish': 'Fish', 'RC_Demon': 'Demon', 'RC_DemiHuman': 'Human-like', 'RC_Angel': 'Angel', 'RC_Dragon': 'Dragon',
         'RC_Player_Human': 'Human player', 'RC_Player_Doram': 'Doram player', 'RC_All': 'every'}
ELES = {'Ele_Neutral': 'Neutral', 'Ele_Water': 'Water', 'Ele_Earth': 'Earth', 'Ele_Fire': 'Fire', 'Ele_Wind': 'Wind',
        'Ele_Poison': 'Poison', 'Ele_Holy': 'Holy', 'Ele_Dark': 'Shadow', 'Ele_Ghost': 'Ghost', 'Ele_Undead': 'Undead', 'Ele_All': 'every'}
SIZES = {'Size_Small': 'small', 'Size_Medium': 'medium', 'Size_Large': 'large', 'Size_All': 'every'}
CLASSES = {'Class_Normal': 'ordinary', 'Class_Boss': 'boss', 'Class_Guardian': 'guardian', 'Class_All': 'every'}
KIND = {
    'Healing': 'Something to eat or drink that heals.', 'Usable': 'Something to use.', 'DelayConsume': 'Something to use.',
    'Etc': 'A thing to collect, trade or craft with.', 'Card': 'A card, to put into a slot.', 'Ammo': 'Ammunition.',
    'Armor': 'Something to wear.', 'Weapon': 'A weapon.', 'PetEgg': 'A pet\'s egg.', 'PetArmor': 'Something for a pet to wear.',
    'ShadowGear': 'Shadow gear.', 'Cash': 'A special item.',
}
WEAPON = {'Dagger': 'dagger', '1hSword': 'one-handed sword', '2hSword': 'two-handed sword', '1hSpear': 'one-handed spear',
          '2hSpear': 'two-handed spear', '1hAxe': 'one-handed axe', '2hAxe': 'two-handed axe', 'Mace': 'mace', '2hMace': 'two-handed mace',
          'Staff': 'staff', '2hStaff': 'two-handed staff', 'Bow': 'bow', 'Knuckle': 'knuckle', 'Musical': 'instrument', 'Whip': 'whip',
          'Book': 'book', 'Katar': 'katar', 'Revolver': 'revolver', 'Rifle': 'rifle', 'Gatling': 'gatling gun', 'Shotgun': 'shotgun',
          'Grenade': 'grenade launcher', 'Huuma': 'huuma shuriken'}


def entries(path):
    """Each entry of a rAthena YAML item database as (id, its text block)."""
    text = path.read_text(encoding='utf-8', errors='replace')
    parts = re.split(r'^(?=  - Id: \d+$)', text, flags=re.M)
    for p in parts:
        m = re.match(r'  - Id: (\d+)\n', p)
        if m:
            yield int(m.group(1)), p


def field(block, key):
    m = re.search(rf'^    {key}: (.+)$', block, re.M)
    return m.group(1).strip().strip('"') if m else None


def script(block, key='Script'):
    m = re.search(rf'^    {key}: \|\n((?:      .*\n?)*)', block, re.M)
    return m.group(1) if m else ''


def num(v):
    v = v.strip()
    return int(v) if re.fullmatch(r'-?\d+', v) else None


def signed(n):
    return f'+{n}' if n >= 0 else str(n)


def powers(code, skills, mobnames):
    """Plain lines for the powers in an item script that this reader knows; one line for the rest."""
    lines, other = [], False
    depth = 0
    for raw in code.splitlines():
        line = raw.strip()
        if not line or line.startswith('//'):
            continue
        conditional = depth > 0 or line.startswith('if') or line.startswith('else')
        depth += line.count('{') - line.count('}')
        for stmt in re.findall(r'(bonus[0-9]? b\w+[^;]*|itemheal [^;]*|percentheal [^;]*|sc_start\w* [^;]*|getitem [^;]*|skill [^;]*);', line):
            said = say(stmt, skills, mobnames)
            if said is None:
                other = True
                continue
            if conditional:
                said = said.rstrip('.') + ' (only sometimes: refining, a set or a condition).'
            if said not in lines:
                lines.append(said)
        if not re.search(r'(bonus[0-9]? b\w+|itemheal|percentheal|sc_start|getitem|skill )', line) and re.search(r'\w+ [^;]*;', line) and not line.startswith(('if', 'else', '.@', 'set ', '}', '{')):
            other = True
    if other:
        lines.append('It has another power.')
    return lines[:10]


def say(stmt, skills, mobnames):
    m = re.match(r'bonus (b\w+)(?:,(.+))?$', stmt)
    if m:
        key, val = m.group(1), m.group(2) or ''
        n = num(val) if val else None
        if key in FLAGS:
            return FLAGS[key]
        if key in STATS:
            return f'{STATS[key]} {signed(n)}.' if n is not None else f'{STATS[key]} goes up with refining or level.'
        if key in RATES:
            return f'{RATES[key]} {signed(n)}%.' if n is not None else f'{RATES[key]} changes with refining or level.'
        return None
    m = re.match(r'bonus2 (b\w+),([^,]+),(.+)$', stmt)
    if m:
        key, a, b = m.group(1), m.group(2).strip(), m.group(3).strip()
        n = num(b)
        amount = f'{n}%' if n is not None else 'more'
        if key in ('bAddRace', 'bMagicAddRace') and a in RACES:
            return f'{amount} more {"magic " if "Magic" in key else ""}damage to {RACES[a]} monsters.'
        if key == 'bSubRace' and a in RACES:
            return f'{amount} less damage from {RACES[a]} monsters.'
        if key in ('bAddEle', 'bMagicAddEle') and a in ELES:
            return f'{amount} more {"magic " if "Magic" in key else ""}damage to {ELES[a]} enemies.'
        if key == 'bSubEle' and a in ELES:
            return f'{amount} less damage from {ELES[a]} attacks.'
        if key == 'bMagicAtkEle' and a in ELES:
            return f'{ELES[a]} magic {amount} stronger.'
        if key in ('bAddSize', 'bMagicAddSize') and a in SIZES:
            return f'{amount} more damage to {SIZES[a]} enemies.'
        if key == 'bAddClass' and a in CLASSES:
            return f'{amount} more damage to {CLASSES[a]} monsters.'
        if key == 'bSkillAtk':
            sk = skills.get(a.strip('"'))
            return f'{sk}: {amount} more damage.' if sk else f'One skill: {amount} more damage.'
        if key == 'bSkillCooldown':
            sk = skills.get(a.strip('"'))
            return f'{sk}: cooldown {("-" + str(-n) + " ms") if n is not None and n < 0 else "changed"}.' if sk else 'One skill\'s cooldown changes.'
        if key == 'bExpAddRace' and a in RACES:
            return f'{amount} more experience from {RACES[a]} monsters.'
        if key in ('bIgnoreDefRaceRate', 'bIgnoreMdefRaceRate') and a in RACES:
            return f'Ignores {amount} of {RACES[a]} monsters\' {"magic " if "Mdef" in key else ""}defense.'
        return None
    m = re.match(r'itemheal (.+),(.+)$', stmt)
    if m:
        hp, sp = m.group(1).strip(), m.group(2).strip()
        def rng(v):
            r = re.fullmatch(r'rand\((\d+),\s*(\d+)\)', v)
            return f'{r.group(1)} to {r.group(2)}' if r else (v if re.fullmatch(r'\d+', v) else None)
        parts = []
        if hp != '0':
            parts.append(f'{rng(hp) or "some"} HP')
        if sp != '0':
            parts.append(f'{rng(sp) or "some"} SP')
        return f'Heals {" and ".join(parts)}.' if parts else None
    m = re.match(r'percentheal (.+),(.+)$', stmt)
    if m:
        hp, sp = num(m.group(1)), num(m.group(2))
        parts = [f'{hp}% of HP' for _ in [0] if hp] + [f'{sp}% of SP' for _ in [0] if sp]
        return f'Heals {" and ".join(parts)}.' if parts else None
    if stmt.startswith('sc_start'):
        return 'Gives a blessing or an effect for a while.'
    if stmt.startswith('getitem'):
        return 'Opens into other items.'
    m = re.match(r'skill "?(\w+)"?,(\d+)', stmt)
    if m:
        sk = skills.get(m.group(1))
        return f'Lets you use {sk} level {m.group(2)}.' if sk else f'Lets you use a skill, level {m.group(2)}.'
    return None


def describe(block, skills, mobnames):
    kind = field(block, 'Type') or 'Etc'
    lines = []
    if kind == 'Weapon':
        sub = WEAPON.get(field(block, 'SubType') or '', 'weapon')
        lines.append(f'A {sub}.')
    else:
        lines.append(KIND.get(kind, 'A thing to keep.'))
    lines += powers(script(block), skills, mobnames)
    facts = []
    for key, label in (('Attack', 'Attack'), ('MagicAttack', 'Magic attack'), ('Defense', 'Defense'), ('WeaponLevel', 'Weapon level'),
                       ('ArmorLevel', 'Armor level'), ('Slots', 'Slots'), ('EquipLevelMin', 'Level needed')):
        v = field(block, key)
        if v and v != '0':
            facts.append(f'{label}: {v}')
    w = num(field(block, 'Weight') or '0') or 0
    facts.append(f'Weight: {w / 10:g}')
    lines.append('  '.join(facts))
    return lines


SKILL_OUT = ROOT / 'umiro/client/scholah-skill-descriptions.json'
TARGETS = {'Passive': 'always on (passive)', 'Attack': 'used on an enemy', 'Ground': 'cast on the ground', 'Self': 'used on yourself',
           'Support': 'used on yourself or an ally', 'Trap': 'sets a trap'}
KINDS = {'Weapon': 'a weapon attack', 'Magic': 'magic', 'Misc': 'a special attack'}
SKILL_ELES = dict(ELES, Ele_Weapon='the weapon\'s element', Weapon='the weapon\'s element', Endowed='the weapon\'s element', Random='a random element')


def per_level(block, key):
    """"8, 8, 8, 8, 8, 15, ..." from a per-level list (SpCost, CastTime ...), or the one value."""
    m = re.search(rf'^      {key}:\n((?:        - Level: \d+\n          Amount: -?\d+\n)+)', block, re.M)
    if m:
        vals = re.findall(r'Amount: (-?\d+)', m.group(1))
        return vals
    m = re.search(rf'^      {key}: (-?\d+)$', block, re.M) or re.search(rf'^    {key}: (-?\d+)$', block, re.M)
    return [m.group(1)] if m else []


def top_per_level(block, key):
    m = re.search(rf'^    {key}:\n((?:      - Level: \d+\n        Time: -?\d+\n)+)', block, re.M)
    if m:
        return re.findall(r'Time: (-?\d+)', m.group(1))
    m = re.search(rf'^    {key}: (-?\d+)$', block, re.M)
    return [m.group(1)] if m else []


def short(vals, unit=''):
    if not vals:
        return None
    if len(set(vals)) == 1:
        return f'{vals[0]}{unit}'
    return ' / '.join(f'{v}{unit}' for v in vals)


def seconds(vals):
    return short([f'{int(v) / 1000:g}' for v in vals], ' s') if vals and any(v != '0' for v in vals) else None


def skill_lines(block):
    name = field(block, 'Description') or ''
    target = field(block, 'TargetType') or 'Passive'
    kind = field(block, 'Type')
    lines = [sch(name), f'Max Level: {field(block, "MaxLevel") or "1"}']
    what = TARGETS.get(target, 'used as the game allows')
    if kind in KINDS and target != 'Passive':
        what = f'{KINDS[kind]}, {what}'
    lines.append(f'Kind: {what}')
    ele = field(block, 'Element')
    if ele and ele not in ('Neutral', 'Ele_Neutral') and target != 'Passive':
        lines.append(f'Element: {SKILL_ELES.get(ele, SKILL_ELES.get("Ele_" + ele, ele))}')
    rng = field(block, 'Range')
    if rng and target not in ('Passive', 'Self'):
        r = num(rng)
        lines.append('Range: next to the target' if r is not None and r < 0 else f'Range: {rng} cells')
    sp = short(per_level(block, 'SpCost'))
    if sp and sp != '0':
        lines.append(f'SP by level: {sp}')
    for key, label in (('CastTime', 'Cast time'), ('Cooldown', 'Cooldown'), ('AfterCastActDelay', 'Delay after use'), ('Duration1', 'Lasts')):
        v = seconds(top_per_level(block, key))
        if v:
            lines.append(f'{label}: {v}')
    hit = field(block, 'HitCount')
    if hit and num(hit) and num(hit) > 1 and target != 'Passive':
        lines.append(f'Hits: {hit} times')
    return lines


QUEST_OUT = ROOT / 'umiro/client/scholah-quests.json'


def quest_text(block, mob_names, item_names):
    """ScholahRO's own words for a quest: its Scholan title and what it asks, from rAthena's quest database."""
    title = sch(field(block, 'Title') or 'Quest', 60)
    lines = []
    for m in re.finditer(r'^      - Mob: (\w+)\n(?:        (?!Mob:).*\n)*?        Count: (\d+)', block, re.M):
        name = mob_names.get(m.group(1).upper())
        lines.append(f'Defeat {m.group(2)} {name}.' if name else f'Defeat {m.group(2)} monsters of the kind asked.')
    for m in re.finditer(r'^      - Race: (\w+)\n(?:        .*\n)*?        Count: (\d+)', block, re.M):
        lines.append(f'Defeat {m.group(2)} {RACES.get("RC_" + m.group(1), m.group(1))} monsters.')
    drops = []
    for m in re.finditer(r'^      - Item: (\w+)', block, re.M):
        name = item_names.get(m.group(1).lower())
        if name and name not in drops:
            drops.append(name)
    if drops:
        lines.append('Monsters here can drop: ' + ', '.join(drops[:4]) + '.')
    t = field(block, 'TimeLimit')
    if t:
        lines.append(f'Time: {t}.')
    if not lines:
        lines.append('Do what the one who gave you this asks, then go back to them.')
    return {'title': title, 'lines': lines}


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    rathena = pathlib.Path(sys.argv[1])
    skills = {}
    for m in re.finditer(r'^    Name: (\w+)\n    Description: (.+)$', (rathena / 'db/re/skill_db.yml').read_text(encoding='utf-8'), re.M):
        skills[m.group(1)] = sch(m.group(2).strip())
    out = {}
    for f in ('item_db_equip.yml', 'item_db_usable.yml', 'item_db_etc.yml'):
        for iid, block in entries(rathena / 'db/re' / f):
            out[str(iid)] = describe(block, skills, {})
    # ScholahRO's own items: umiRO wrote their descriptions itself (umiro/client/umiro-text.mjs), so those stay as they are.
    OUT.write_text(json.dumps(out, separators=(',', ':'), sort_keys=True) + '\n', encoding='utf-8')
    skill_out = {}
    for sid, block in entries(rathena / 'db/re/skill_db.yml'):
        aegis = field(block, 'Name')
        if aegis:
            skill_out[aegis] = skill_lines(block)
    SKILL_OUT.write_text(json.dumps(skill_out, separators=(',', ':'), sort_keys=True) + '\n', encoding='utf-8')
    print(f'{len(skill_out)} skill descriptions written')
    # Quests: monsters and items by their code names (PORING, Red_Potion) to ScholahRO's names.
    mob_names = {}
    for mid, block in entries(rathena / 'db/re/mob_db.yml'):
        aegis, name = field(block, 'AegisName'), field(block, 'Name')
        if aegis and name:
            mob_names[aegis.upper()] = sch(name)
    item_names = {}
    for f in ('item_db_equip.yml', 'item_db_usable.yml', 'item_db_etc.yml'):
        for iid, block in entries(rathena / 'db/re' / f):
            aegis, name = field(block, 'AegisName'), field(block, 'Name')
            if aegis and name:
                item_names[aegis.lower()] = sch(name, 50)
    quests = {str(qid): quest_text(block, mob_names, item_names) for qid, block in entries(rathena / 'db/re/quest_db.yml')}
    QUEST_OUT.write_text(json.dumps(quests, separators=(',', ':'), sort_keys=True) + '\n', encoding='utf-8')
    print(f'{len(quests)} quests written')
    print(f'{len(out)} item descriptions written')


if __name__ == '__main__':
    main()
