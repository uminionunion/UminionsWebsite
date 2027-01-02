#!/usr/bin/env python3
"""umiRO ScholahRO (ScholahROv1.0.00): the table of ScholahRO's own NPC sentences (worlds/scholah/npc-sentences.json).

  python3 scholah-sentences.py list  <rathena folder> <out.jsonl> [file-part ...]
      every `mes "..."` sentence in the scripts the renewal world loads (npc/re/scripts_main.conf and what it imports), once
      each, in the order the scripts have them, as {"id", "file", "text"} lines; file-part keeps only files whose path holds it.
  python3 scholah-sentences.py merge <table.json> <new.jsonl> [...]
      adds {"text", "new"} lines to the table after checking each (check() below); prints what it refused and why.
  python3 scholah-sentences.py check <table.json>
      checks the whole table again.

A new sentence has to keep everything the game reads in the old one: its colour codes (^RRGGBB, same order), its % codes
(sprintf), its backslash escapes, its <NAVI>/<INFO>/<ITEM> link tags, its spaces at either end (scripts join sentences with +), and no bare quote or line break.
"""
import json, os, re, sys

MES = re.compile(r'\bmes\s+"((?:[^"\\\n]|\\.)*)"')
COLOUR = re.compile(r'\^[0-9A-Fa-f]{6}')
PERCENT = re.compile(r'%[-+ #0]*\d*(?:\.\d+)?[sdixXucf%]')
ESCAPE = re.compile(r'\\.')
TAG = re.compile(r'</?[A-Z]+>')
INFO = re.compile(r'<INFO>.*?</INFO>')

def loaded(root, world=None):
    seen, files, gone = set(), [], set()
    def conf(p):
        full = os.path.join(root, p)
        if p in seen or not os.path.exists(full): return
        seen.add(p)
        for line in open(full, errors='replace'):
            line = line.split('//')[0].strip()
            m = re.match(r'(npc|import|delnpc):\s*(\S+)', line)
            if not m: continue
            if m.group(1) == 'import': conf(m.group(2))
            elif m.group(1) == 'delnpc': gone.add(m.group(2))
            else: files.append(m.group(2))
    conf('npc/re/scripts_main.conf')
    if world: conf(world)  # the world's own list (worlds/<id>/scripts.conf), copied in by entrypoint.sh
    return [f for f in dict.fromkeys(files) if f not in gone and os.path.exists(os.path.join(root, f))]

def check(old, new):
    """Why new can't stand in for old, or None."""
    if not isinstance(new, str) or not new.strip(): return 'empty'
    if '\n' in new or '\r' in new: return 'line break'
    if re.search(r'(?<!\\)(?:\\\\)*"', new): return 'bare quote'
    if COLOUR.findall(old) != COLOUR.findall(new): return 'colour codes differ'
    if sorted(PERCENT.findall(old)) != sorted(PERCENT.findall(new)): return '% codes differ'
    if sorted(ESCAPE.findall(old)) != sorted(ESCAPE.findall(new)): return 'escapes differ'
    if TAG.findall(old) != TAG.findall(new) or INFO.findall(old) != INFO.findall(new): return 'link tags differ'
    lead = lambda s: len(s) - len(s.lstrip(' ')); trail = lambda s: len(s) - len(s.rstrip(' '))
    if lead(old) != lead(new) or trail(old) != trail(new): return 'edge spaces differ'
    if new.endswith('\\'): return 'ends in a backslash'
    return None

def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd == 'list':
        root, out, parts = sys.argv[2], sys.argv[3], sys.argv[4:]
        world = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'worlds', 'scholah', 'scripts.conf')
        seen, n = set(), 0
        with open(out, 'w') as w:
            for f in loaded(root, os.path.relpath(world, root) if os.path.exists(world) else None):
                if parts and not any(p in f for p in parts): continue
                for line in open(os.path.join(root, f), encoding='latin1'):
                    if line.lstrip().startswith('//'): continue
                    for m in MES.finditer(line):
                        t = m.group(1)
                        if t in seen or not t.strip(): continue
                        seen.add(t); n += 1
                        w.write(json.dumps({'id': n, 'file': f, 'text': t}) + '\n')
        print(n, 'sentences')
    elif cmd == 'merge':
        table_path = sys.argv[2]
        table = json.load(open(table_path)) if os.path.exists(table_path) else {}
        added = refused = 0
        for path in sys.argv[3:]:
            for line in open(path):
                if not line.strip(): continue
                row = json.loads(line)
                why = check(row['text'], row.get('new'))
                if why: refused += 1; print(f'refused {row.get("id")}: {why}: {row["text"][:60]!r} -> {str(row.get("new"))[:60]!r}'); continue
                if row['new'] != row['text']: table[row['text']] = row['new']; added += 1
        json.dump(dict(sorted(table.items())), open(table_path, 'w'), ensure_ascii=True, indent=0)
        print(f'{added} added, {refused} refused, {len(table)} in the table')
    elif cmd == 'check':
        table = json.load(open(sys.argv[2]))
        bad = [(k, check(k, v)) for k, v in table.items() if check(k, v)]
        for k, why in bad[:50]: print(why, repr(k[:70]))
        print(len(table), 'sentences,', len(bad), 'refused'); sys.exit(1 if bad else 0)
    else:
        print(__doc__); sys.exit(2)

if __name__ == '__main__':
    main()
