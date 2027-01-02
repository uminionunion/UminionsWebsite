#!/usr/bin/env python3
"""umiRO: aRO's and ScholahRO's own lists of sprites and code (Salem, 2026-12-31: "It should also count all the stuff in aRO and
ScholahRO each in its own readme list of sprites and code so we can grow those two seperately than the other 3").

For each of the two servers this writes, in umiro/itemAndSprite_List/<world>/:
  items.md, monsters.md, maps.md, npc-looks.md  that server's own items, monsters, maps and NPC looks
                                                 (umiro/rathena/tools/gen-item-sprite-list.py with --own-only);
  code.md                                        every file of code that server runs, with line counts: its own files, the scripts
                                                 its scripts.conf loads (its own, or shared with Salem's Server), and the code every
                                                 umiRO server shares (engine patches, portal, game page, the umiRO window).
README.md in that folder is written by hand (Salem's changes for that server go there); this script never touches it.

Run from the repository root, with rAthena's source at the commit umiro/rathena/Dockerfile pins:
    python3 umiro/itemAndSprite_List/tools/server-lists.py /path/to/rathena            (both servers)
    python3 umiro/itemAndSprite_List/tools/server-lists.py /path/to/rathena aro        (one)
Standard library only.
"""
import datetime, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
RATHENA = os.path.join(REPO, 'umiro', 'rathena')
NAMES = {'aro': 'aRO', 'scholah': 'ScholahRO'}
LIKE = 'salem'  # both started as copies of Salem's Server
# Files elsewhere in the repository that belong to one server only.
OWN_EXTRA = {'scholah': ['umiro/client/scholah-look.mjs', 'umiro/tests/scholah-look.test.mjs', 'umiro/client/art/scholah/make-art.py']}

# Code every umiRO server runs, whichever world it is (a change here changes all of them).
SHARED = [
    ('Game server changes (C++ patched into rAthena by the Dockerfile)', ['umiro/rathena/tools/umiro_races.hpp', 'umiro/rathena/tools/umiro_skull.hpp',
     'umiro/rathena/tools/umiro_slots.hpp', 'umiro/rathena/tools/umiro_teams.hpp', 'umiro/rathena/tools/umiro_races_script.inc',
     'umiro/rathena/tools/umiro_races_script_def.inc', 'umiro/rathena/tools/umiro-mapclone.c', 'umiro/rathena/Dockerfile', 'umiro/rathena/entrypoint.sh']),
    ('The umiRO portal (logins, the game bridge, Union Tokens, the window\'s answers)', ['umiro/portal/lib.mjs', 'umiro/portal/server.mjs']),
    ('The game page and browser client changes', ['umiro/client/play/umiro.html', 'umiro/client/play/umiro-worlds.js', 'umiro/client/robrowser/patch-skin-tone.mjs',
     'umiro/client/robrowser/patch-uminion-login.mjs', 'umiro/client/robrowser/patch-umiro-ui.mjs', 'umiro/client/umiro-client.mjs', 'umiro/client/map-aliases.txt']),
    ('The umiRO window on uminion.com', ['includes/uhub/src/features/umiro/UmiroGame.tsx', 'includes/uhub/src/features/umiro/umiro-names.ts']),
    ('Servers, databases and ports', ['umiro/docker-compose.umiro.yml', 'umiro/db/01-umiro-databases.sql']),
]

def lines_of(rel):
    try:
        with open(os.path.join(REPO, rel), encoding='utf-8', errors='replace') as f:
            return sum(1 for _ in f)
    except OSError:
        return None

def n(x):
    return '{:,}'.format(x)

def scripts_of(world):
    conf = os.path.join(RATHENA, 'worlds', world, 'scripts.conf')
    out = []
    for m in re.finditer(r'^npc: npc/custom/umiro/(\S+)', open(conf, encoding='utf-8').read(), re.M):
        out.append('umiro/rathena/npc/' + m.group(1))
    return out

def whose(rel, world):
    if rel.startswith('umiro/rathena/npc/%s/' % world):
        return 'its own'
    if rel.startswith('umiro/rathena/npc/%s/' % LIKE):
        return "shared with Salem's Server"
    return 'shared by every umiRO server'

def code_page(world):
    name = NAMES[world]
    L = ['<!-- Made by umiro/itemAndSprite_List/tools/server-lists.py on %s. Remade each run; notes go in README.md. -->' % datetime.date.today().isoformat(), '',
         '# %s: its code' % name, '',
         'Every file of code %s runs, with its line count, in three groups. A file in the first group changes %s only. A script in the second '
         'group that says "shared with Salem\'s Server" changes Salem\'s Server too, until it is copied into `umiro/rathena/npc/%s/` and '
         '`umiro/rathena/worlds/%s/scripts.conf` points at the copy (README.md in this folder says how). The third group is code every umiRO '
         'server runs.' % (name, name, world, world), '']
    own = []
    for root, _dirs, files in os.walk(os.path.join(RATHENA, 'worlds', world)):
        for f in files:
            rel = os.path.relpath(os.path.join(root, f), REPO)
            own.append((rel, lines_of(rel) or 0))
    own_npc = os.path.join(RATHENA, 'npc', world)
    if os.path.isdir(own_npc):
        for root, _dirs, files in os.walk(own_npc):
            for f in files:
                rel = os.path.relpath(os.path.join(root, f), REPO)
                own.append((rel, lines_of(rel) or 0))
    for rel in OWN_EXTRA.get(world, []):
        if lines_of(rel) is not None:
            own.append((rel, lines_of(rel)))
    own.sort()
    scripts = scripts_of(world)
    rows = [(rel, lines_of(rel), whose(rel, world)) for rel in scripts]
    shared_total = sum(lines_of(r) or 0 for _t, files in SHARED for r in files)
    own_total = sum(c for _r, c in own)
    own_scripts = sum(c or 0 for _r, c, w in rows if w == 'its own')
    salem_scripts = sum(c or 0 for _r, c, w in rows if w.startswith('shared with'))
    every_scripts = sum(c or 0 for _r, c, w in rows if w.startswith('shared by'))
    L += ['**The short version:** %s files of its own (%s lines, settings and databases in `umiro/rathena/worlds/%s/`%s); %s scripts '
          'loaded (%s lines of its own, %s shared with Salem\'s Server, %s shared by every server); %s lines of code shared by every '
          'umiRO server.' % (n(len(own)), n(own_total), world, ' and `umiro/rathena/npc/%s/`' % world if os.path.isdir(own_npc) else '',
                             n(len(rows)), n(own_scripts), n(salem_scripts), n(every_scripts), n(shared_total)), '',
          ('Today %s is an exact copy of Salem\'s Server: its own folder is a copy of `worlds/salem` (only the server name differs), and it '
           'loads Salem\'s scripts.' % name if not own_scripts else
           '%s plays like Salem\'s Server, from its own copies of every script it loads (`umiro/rathena/npc/%s/`); README.md in this folder '
           'lists what is changed.' % (name, world)), '',
          '## 1. Its own files', '', '| File | Lines |', '|---|---:|']
    L += ['| `%s` | %s |' % (r, n(c)) for r, c in own]
    L += ['| **All** | **%s** |' % n(own_total), '', '## 2. The scripts it loads (from its scripts.conf, in order)', '',
          '| Script | Lines | Whose |', '|---|---:|---|']
    L += ['| `%s` | %s | %s |' % (r, n(c) if c is not None else 'missing', w) for r, c, w in rows]
    L += ['', '## 3. Code every umiRO server shares', '', 'A change in one of these files changes every server. To give %s a different rule '
          'here, the code checks the world (as the portal\'s `salemLike` and `worldOpenTo` do today).' % name, '']
    for title, files in SHARED:
        L += ['### %s' % title, '', '| File | Lines |', '|---|---:|']
        L += ['| `%s` | %s |' % (r, n(lines_of(r) or 0)) for r in files]
        L.append('')
    L += ['The engines themselves (rAthena and roBrowser, open source) are the same for every server; ../code-origins.md compares them '
          'with umiRO\'s changes.', '']
    return '\n'.join(L)

def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    src = sys.argv[1]
    worlds = sys.argv[2:] or list(NAMES)
    for w in worlds:
        if w not in NAMES:
            sys.exit('aro or scholah')
        out = os.path.join(REPO, 'umiro', 'itemAndSprite_List', w)
        os.makedirs(out, exist_ok=True)
        subprocess.run([sys.executable, os.path.join(RATHENA, 'tools', 'gen-item-sprite-list.py'), src, out, w, '--own-only'], check=True, cwd=RATHENA)
        with open(os.path.join(out, 'code.md'), 'w', encoding='utf-8') as f:
            f.write(code_page(w))
        print('%s: lists written to %s' % (NAMES[w], os.path.relpath(out, REPO)))

if __name__ == '__main__':
    main()
