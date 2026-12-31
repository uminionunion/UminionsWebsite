#!/usr/bin/env python3
"""umiRO: which code is the engines' original code and which is ours (Salem, 2026-12-28, MiniPatchOneMore).

umiRO runs on open-source projects that the builds download at pinned commits and then change with umiRO's patches:
  - rAthena (the game server), pinned in umiro/rathena/Dockerfile (RATHENA_COMMIT), changed by the sed lines in that Dockerfile;
  - roBrowserLegacy (the browser game client), pinned in umiro/client/Dockerfile (ROBROWSER_COMMIT), changed by
    umiro/client/robrowser/patch-*.mjs;
  - roBrowserLegacy-RemoteClient-JS (hands game files to the browser), pinned in umiro/client/Dockerfile (REMOTE_CLIENT_COMMIT),
    used as it is.
This script compares each clean original with the copy umiRO really runs, file by file, and counts our own code in the repository.
It writes umiro/itemAndSprite_List/code-origins.md. Standard library only (python3, plus git and docker if they're there).

Every file is put in one group:
  unchanged original | changed original (lines kept, lines changed or added by us, lines removed) | original removed | new file of ours.
"Common" lines are counted on their own: blank lines, lines that are only { } ( ) [ ] ; , and very short common words such as
`}`, `end;`, `close;`, `break;`, `return;`, `</div>`, `</button>`, `else`. Nobody owns those.
Binary files (pictures, fonts, programs) aren't compared line by line; they're counted by extension.

Run it again (from the repository root; the clean copies are git checkouts of the pinned commits):
    python3 umiro/itemAndSprite_List/tools/compare-code.py \
        --rathena-clean /path/to/rathena --rathena-image umiro-world:loki \
        --robrowser-clean /path/to/roBrowserLegacy --robrowser-ours /path/to/patched/roBrowserLegacy \
        --remoteclient-clean /path/to/roBrowserLegacy-RemoteClient-JS --remoteclient-image umiro-client:latest \
        --work /tmp/codecompare
The rAthena image keeps no source code (the Dockerfile deletes src/ after building), so the script rebuilds the patched source by
running the Dockerfile's own patch lines on a copy of the clean source. Nothing is started; the images are only copied out of.
The patched roBrowser source is the clean checkout after `node umiro/client/robrowser/patch-*.mjs <folder>` (the client Dockerfile's
order: patch-skin-tone, patch-uminion-login, patch-umiro-ui). Add --keep-work to keep the copies in --work afterwards.
--mapping-sample N also prints the first N rows of the proposed umiRO name table (see umiro-naming-plan.md).
"""
import argparse, collections, datetime, fnmatch, os, re, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..', '..'))

# ---------------------------------------------------------------- common lines
PUNCT = set('{}()[];, \t')
COMMON_TOKENS = {
    '}', '{', '};', '});', '},', ')', ');', '),', '})', '} else {', '}else{', '} else', 'else', 'else {', 'else{', 'do {', 'try {',
    'end;', 'close;', 'close2;', 'next;', 'break;', 'continue;', 'return;', 'return 0;', 'return 1;', 'return true;',
    'return false;', 'return -1;', 'return null;', 'end', 'fi', 'done', 'then', 'default:', 'default: break;', '#endif', '#else',
    '/*', '*/', '*', '//', '#', '---', '...', '<br>', '<br/>', '<br />', '</div>', '</button>', '</span>', '</p>', '</a>', '</li>',
    '</ul>', '</ol>', '</tr>', '</td>', '</th>', '</table>', '</tbody>', '</thead>', '</form>', '</label>', '</select>', '</option>',
    '</section>', '</header>', '</footer>', '</head>', '</body>', '</html>', '</script>', '</style>', '<div>', '<tr>', '<td>',
    '</template>', 'end if', 'endif', 'end;}', '} end;', 'pass', 'public:', 'private:', 'protected:', '#pragma once', 'export {};',
}

def is_common(line):
    s = line.strip()
    if not s:
        return True
    if all(c in PUNCT for c in s):
        return True
    return s in COMMON_TOKENS

# ---------------------------------------------------------------- reading files
BINARY_EXT = {'.png', '.jpg', '.jpeg', '.gif', '.bmp', '.ico', '.tga', '.webp', '.svgz', '.wav', '.mp3', '.ogg', '.mp4', '.webm',
              '.ttf', '.otf', '.woff', '.woff2', '.eot', '.zip', '.gz', '.7z', '.rar', '.tar', '.exe', '.dll', '.lib', '.so', '.a',
              '.o', '.obj', '.pdb', '.bin', '.dat', '.grf', '.gat', '.gnd', '.rsw', '.rsm', '.spr', '.act', '.pal', '.str', '.swf',
              '.jar', '.class', '.pyc', '.ilk', '.exp', '.wasm', '.node', '.scpt', '.icns', '.cur', '.psd', '.pdf'}

def read_text(path):
    """Returns the file's lines, or None when it's a binary file."""
    if os.path.splitext(path)[1].lower() in BINARY_EXT:
        return None
    with open(path, 'rb') as f:
        data = f.read()
    if b'\0' in data[:8192]:
        return None
    return data.decode('utf-8', errors='replace').splitlines()

def ext_of(path):
    base = os.path.basename(path)
    e = os.path.splitext(base)[1].lower()
    return e if e else '(' + base + ')'

def walk(root, excluded):
    """Relative paths of every file under root, leaving out the excluded patterns (matched against the path and each parent)."""
    out = set()
    for dirpath, dirnames, filenames in os.walk(root, followlinks=False):
        rel_dir = os.path.relpath(dirpath, root)
        rel_dir = '' if rel_dir == '.' else rel_dir.replace(os.sep, '/')
        keep = []
        for d in dirnames:
            rel = (rel_dir + '/' + d) if rel_dir else d
            if os.path.islink(os.path.join(dirpath, d)) or matches(rel, excluded):
                continue
            keep.append(d)
        dirnames[:] = keep
        for fn in filenames:
            rel = (rel_dir + '/' + fn) if rel_dir else fn
            full = os.path.join(dirpath, fn)
            if os.path.islink(full) or not os.path.isfile(full) or matches(rel, excluded):
                continue
            out.add(rel)
    return out

def matches(rel, patterns):
    parts = rel.split('/')
    for i in range(1, len(parts) + 1):
        sub = '/'.join(parts[:i])
        name = parts[i - 1]
        for p in patterns:
            if fnmatch.fnmatchcase(sub, p) or ('/' not in p and fnmatch.fnmatchcase(name, p)):
                return True
    return False

# ---------------------------------------------------------------- comparing two files
HAVE_GIT = shutil.which('git') is not None

def diff_lines(a_path, b_path, a_lines, b_lines):
    """Lines removed from a and lines added in b (a changed line counts as one removed and one added)."""
    if HAVE_GIT:
        p = subprocess.run(['git', '-c', 'core.quotepath=off', 'diff', '--no-index', '--no-color', '--no-ext-diff', '--text', '-U0',
                            '--', a_path, b_path], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        if p.returncode in (0, 1):
            removed, added, in_hunk = [], [], False
            for raw in p.stdout.decode('utf-8', errors='replace').split('\n'):
                if raw.startswith('@@'):
                    in_hunk = True
                    continue
                if not in_hunk:
                    continue
                if raw.startswith('diff --git'):
                    in_hunk = False
                elif raw.startswith('-'):
                    removed.append(raw[1:].rstrip('\r'))
                elif raw.startswith('+'):
                    added.append(raw[1:].rstrip('\r'))
            return removed, added
    import difflib
    removed, added = [], []
    for tag, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a_lines, b_lines, autojunk=False).get_opcodes():
        if tag in ('replace', 'delete'):
            removed.extend(a_lines[i1:i2])
        if tag in ('replace', 'insert'):
            added.extend(b_lines[j1:j2])
    return removed, added

def compare_trees(clean, ours, excluded, ours_note=None):
    """One record per file: status, folder, line counts."""
    a_files, b_files = walk(clean, excluded), walk(ours, excluded)
    recs = []
    for rel in sorted(a_files | b_files):
        r = {'path': rel, 'top': rel.split('/')[0] if '/' in rel else '(top files)', 'orig': 0, 'orig_common': 0, 'same': 0,
             'same_common': 0, 'added': 0, 'added_common': 0, 'removed': 0, 'binary': False, 'ext': ext_of(rel)}
        a = os.path.join(clean, rel) if rel in a_files else None
        b = os.path.join(ours, rel) if rel in b_files else None
        al = read_text(a) if a else None
        bl = read_text(b) if b else None
        if (a and al is None) or (b and bl is None):
            r['binary'] = True
            if a and b:
                r['status'] = 'unchanged' if open(a, 'rb').read() == open(b, 'rb').read() else 'changed'
            else:
                r['status'] = 'removed' if a else 'ours'
            recs.append(r)
            continue
        if a and b:
            r['orig'] = len(al)
            r['orig_common'] = sum(map(is_common, al))
            if open(a, 'rb').read() == open(b, 'rb').read():
                r['status'] = 'unchanged'
                r['same'], r['same_common'] = r['orig'], r['orig_common']
            else:
                removed, added = diff_lines(a, b, al, bl)
                if not removed and not added:
                    r['status'] = 'unchanged'
                    r['same'], r['same_common'] = r['orig'], r['orig_common']
                else:
                    r['status'] = 'changed'
                    r['removed'] = len(removed)
                    r['same'] = r['orig'] - len(removed)
                    r['same_common'] = r['orig_common'] - sum(map(is_common, removed))
                    r['added'] = len(added)
                    r['added_common'] = sum(map(is_common, added))
        elif a:
            r['status'] = 'removed'
            r['orig'] = len(al)
            r['orig_common'] = sum(map(is_common, al))
            r['removed'] = r['orig']
        else:
            r['status'] = 'ours'
            r['added'] = len(bl)
            r['added_common'] = sum(map(is_common, bl))
            if ours_note:
                r['note'] = ours_note(rel)
        recs.append(r)
    return recs

# ---------------------------------------------------------------- rAthena: rebuild the patched source from the Dockerfile
def dockerfile_instructions(path):
    """(instruction, arguments) pairs, with backslash-continued lines joined."""
    out, cur = [], ''
    for line in open(path, encoding='utf-8'):
        s = line.rstrip('\n')
        if not cur and (not s.strip() or s.lstrip().startswith('#')):
            continue
        if cur and s.lstrip().startswith('#'):
            continue
        if s.endswith('\\'):
            cur += s[:-1] + ' '
            continue
        cur += s
        word, _, rest = cur.strip().partition(' ')
        out.append((word.upper(), rest.strip()))
        cur = ''
    return out

def run_rathena_patches(dockerfile, src_root, scratch):
    """Runs the Dockerfile's patch steps (after `WORKDIR /src/rathena`, up to the configure step) inside src_root."""
    ddir = os.path.dirname(os.path.abspath(dockerfile))
    started, steps = False, 0
    for word, args in dockerfile_instructions(dockerfile):
        if word == 'WORKDIR' and args == '/src/rathena':
            started = True
            continue
        if not started:
            continue
        if word == 'COPY':
            parts = args.split()
            if any(p.startswith('--') for p in parts):
                continue
            *srcs, dest = parts
            for s in srcs:
                target = dest
                if target.startswith('/tmp/'):
                    target = os.path.join(scratch, target[len('/tmp/'):])
                elif not target.startswith('/'):
                    target = os.path.join(src_root, target)
                else:
                    continue
                if target.endswith('/'):
                    os.makedirs(target, exist_ok=True)
                    target = os.path.join(target, os.path.basename(s))
                os.makedirs(os.path.dirname(target), exist_ok=True)
                shutil.copyfile(os.path.join(ddir, s), target)
        elif word == 'RUN':
            cmd = args
            last = './configure' in cmd
            if last:  # only the source edits of the build step (the MAX_MAP_PER_SERVER change and its check)
                cmd = ' && '.join(seg.strip() for seg in cmd.split(' && ')
                                  if seg.strip().startswith('sed ') or seg.strip().startswith('grep -q "MAX'))
            cmd = cmd.replace('/tmp/', scratch.rstrip('/') + '/')
            p = subprocess.run(['bash', '-e', '-c', cmd], cwd=src_root, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
            if p.returncode != 0:
                sys.exit('A patch step from %s failed:\n%s\n%s' % (dockerfile, cmd[:400], p.stdout.decode(errors='replace')[-2000:]))
            steps += 1
            if last:
                break
    return steps

def removed_by_image_cleanup(dockerfile):
    """The paths the Dockerfile deletes after building only to keep the image small (not changes to the code)."""
    for word, args in dockerfile_instructions(dockerfile):
        if word == 'RUN' and args.startswith('rm -rf src'):
            first = args.split('&&')[0].split()[2:]
            return [p for p in first if p != '\\']
    return []

RATHENA_BUILD_OUTPUT = ['.git', 'login-server', 'char-server', 'map-server', 'web-server', 'map-server-generator', 'csv2yaml',
                        'yaml2sql', 'yamlupgrade', 'mapcache', 'config.log', 'config.status', 'Makefile', 'log', 'obj*', '*.o',
                        '*.a', 'conf/import', 'conf/msg_conf/import', 'db/import', 'npc/custom/umiro', 'cache', '*.log']

def prepare_rathena(clean, image, built, dockerfile, work):
    ours = os.path.join(work, 'rathena-ours')
    if os.path.exists(ours):
        shutil.rmtree(ours)
    if image:
        if not built:
            built = os.path.join(work, 'rathena-image')
            if os.path.exists(built):
                shutil.rmtree(built)
            name = 'umirocompare%d' % os.getpid()
            subprocess.run(['docker', 'create', '--name', name, image], check=True, stdout=subprocess.DEVNULL)
            try:
                subprocess.run(['docker', 'cp', name + ':/rathena', built], check=True)
            finally:
                subprocess.run(['docker', 'rm', name], stdout=subprocess.DEVNULL)
    if not built:
        sys.exit('rAthena: give --rathena-image (a built umiro-world image) or --rathena-built (its /rathena folder, copied out).')
    shutil.copytree(built, ours, symlinks=True, ignore=lambda d, names: [n for n in names if matches(
        (os.path.relpath(os.path.join(d, n), built).replace(os.sep, '/')), RATHENA_BUILD_OUTPUT)])
    # Put back what the image deletes only to stay small (rAthena's 3rd-party sources, tools, CI files): unchanged by umiRO.
    cleaned = removed_by_image_cleanup(dockerfile)
    for rel in walk(clean, ['.git']):
        dst = os.path.join(ours, rel)
        if not os.path.exists(dst) and matches(rel, cleaned) and not rel.startswith('src/'):
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copy2(os.path.join(clean, rel), dst)
    # The patched source: clean src/ plus the Dockerfile's own patch lines.
    shutil.copytree(os.path.join(clean, 'src'), os.path.join(ours, 'src'), symlinks=True)
    scratch = tempfile.mkdtemp(prefix='scratch-', dir=work)
    try:
        steps = run_rathena_patches(dockerfile, ours, scratch)
    finally:
        shutil.rmtree(scratch, ignore_errors=True)
    return ours, built, steps

# ---------------------------------------------------------------- our own code in the repository
# aRO and ScholahRO (Salem, 2026-12-31) are counted in their own lists (itemAndSprite_List/aro/code.md and scholah/code.md, made by
# tools/server-lists.py), "so we can grow those two seperately than the other 3"; this page counts Loki's, Salem's and Athena's.
SEPARATE_SERVERS = ('aro', 'scholah')
def separate_server(rel):
    return any(rel.startswith(p % w) for w in SEPARATE_SERVERS for p in ('umiro/rathena/worlds/%s/', 'umiro/rathena/npc/%s/', 'umiro/itemAndSprite_List/%s/'))

def own_code(repo):
    paths = ['umiro', 'includes/uhub/src/features/umiro']
    p = subprocess.run(['git', '-C', repo, 'ls-files', '-co', '--exclude-standard', '--'] + paths, stdout=subprocess.PIPE, check=True)
    groups = collections.OrderedDict()
    binaries = collections.Counter()
    for rel in sorted(set(p.stdout.decode().splitlines())):
        full = os.path.join(repo, rel)
        if not os.path.isfile(full) or separate_server(rel):
            continue
        parts = rel.split('/')
        if rel.startswith('includes/'):
            g = 'includes/uhub/src/features/umiro'
        elif len(parts) == 2:
            g = 'umiro (top files)'
        elif parts[1] in ('rathena', 'client') and len(parts) > 3:
            g = '/'.join(parts[:3])
        elif parts[1] in ('rathena', 'client'):
            g = 'umiro/%s (top files)' % parts[1]
        else:
            g = '/'.join(parts[:2])
        lines = read_text(full)
        e = groups.setdefault(g, {'files': 0, 'lines': 0, 'common': 0, 'doc_files': 0, 'doc_lines': 0, 'bin': 0})
        if lines is None:
            e['bin'] += 1
            binaries[ext_of(rel)] += 1
            continue
        e['files'] += 1
        e['lines'] += len(lines)
        e['common'] += sum(map(is_common, lines))
        if rel.endswith('.md'):
            e['doc_files'] += 1
            e['doc_lines'] += len(lines)
    return groups, binaries

# ---------------------------------------------------------------- report
def n(x):
    return '{:,}'.format(x)

def totals(recs):
    t = collections.Counter()
    for r in recs:
        if r['binary']:
            t['bin_' + r['status']] += 1
            continue
        t['f_' + r['status']] += 1
        for k in ('orig', 'orig_common', 'same', 'same_common', 'added', 'added_common', 'removed'):
            t[k] += r[k]
        if r['status'] == 'ours':
            t['ours_lines'] += r['added']
            t['ours_common'] += r['added_common']
        else:
            t['chg_added'] += r['added']
            t['chg_added_common'] += r['added_common']
    return t

def folder_table(recs):
    by = collections.OrderedDict()
    for r in sorted(recs, key=lambda r: (r['top'] == '(top files)', r['top'])):
        by.setdefault(r['top'], []).append(r)
    rows = ['| Folder | Files unchanged | Files changed | Files removed | Files ours | Original lines | Same (common) | Changed by us (common) | Removed lines |',
            '|---|---:|---:|---:|---:|---:|---:|---:|---:|']
    for top, rs in by.items():
        t = totals(rs)
        rows.append('| %s | %s | %s | %s | %s | %s | %s (%s) | %s (%s) | %s |' % (
            top, n(t['f_unchanged']), n(t['f_changed']), n(t['f_removed']), n(t['f_ours']), n(t['orig']), n(t['same']), n(t['same_common']),
            n(t['added']), n(t['added_common']), n(t['removed'])))
    t = totals(recs)
    rows.append('| **All** | **%s** | **%s** | **%s** | **%s** | **%s** | **%s (%s)** | **%s (%s)** | **%s** |' % (
        n(t['f_unchanged']), n(t['f_changed']), n(t['f_removed']), n(t['f_ours']), n(t['orig']), n(t['same']), n(t['same_common']),
        n(t['added']), n(t['added_common']), n(t['removed'])))
    return rows

def binary_line(recs):
    c = collections.Counter(r['ext'] for r in recs if r['binary'])
    if not c:
        return 'No binary files.'
    return '%s binary files (not compared line by line): %s.' % (
        n(sum(c.values())), ', '.join('%s %s' % (e, n(k)) for e, k in c.most_common()))

def changed_list(recs):
    rows = ['| File | Original lines | Same | Changed by us (common) | Removed |', '|---|---:|---:|---:|---:|']
    ch = [r for r in recs if r['status'] in ('changed', 'removed', 'ours')]
    ch.sort(key=lambda r: ({'changed': 0, 'ours': 1, 'removed': 2}[r['status']], -(r['added'] + r['removed']), r['path']))
    for r in ch:
        label = '`%s`' % r['path']
        if r['status'] == 'ours':
            label += ' (new, ours%s)' % ((': ' + r['note']) if r.get('note') else '')
        elif r['status'] == 'removed':
            label += ' (original removed%s)' % ((': ' + r['note']) if r.get('note') else '')
        if r['binary']:
            rows.append('| %s | binary | | | |' % label)
        else:
            rows.append('| %s | %s | %s | %s (%s) | %s |' % (label, n(r['orig']), n(r['same']), n(r['added']), n(r['added_common']), n(r['removed'])))
    return rows

def headline(name, t):
    return ('**%s:** %s files unchanged, %s changed, %s removed, %s new of ours. %s original lines: %s still the same '
            '(%s of them common), %s changed or added by us (%s common), %s removed.' % (
                name, n(t['f_unchanged']), n(t['f_changed']), n(t['f_removed']), n(t['f_ours']), n(t['orig']), n(t['same']),
                n(t['same_common']), n(t['added']), n(t['added_common']), n(t['removed'])))

def mapping_rows(rath_recs, rathena_root, repo, count):
    """Proposed umiRO names for the rAthena files umiRO touches most (nothing is renamed)."""
    picked, seen = [], set()
    def add(path, why):
        if path not in seen and len(picked) < count:
            seen.add(path)
            picked.append((path, why))
    # 1. Files our patches change, most lines first.
    for r in sorted((r for r in rath_recs if r['status'] == 'changed' and not r['binary']), key=lambda r: -(r['added'] + r['removed'])):
        k = r['added'] + r['removed']
        add(r['path'], 'we change it (%s line%s)' % (n(k), '' if k == 1 else 's'))
    worlds = os.path.join(repo, 'umiro', 'rathena', 'worlds')
    # 2. rAthena scripts our worlds switch off with delnpc (umiRO's own scripts do their job).
    off = collections.Counter()
    for w in sorted(os.listdir(worlds)) if os.path.isdir(worlds) else []:
        sc = os.path.join(worlds, w, 'scripts.conf')
        if os.path.isfile(sc):
            for line in open(sc, encoding='utf-8', errors='replace'):
                m = re.match(r'\s*delnpc:\s*(\S+)', line)
                if m:
                    off[m.group(1)] += 1
    for path, k in sorted(off.items(), key=lambda x: (-x[1], x[0])):
        add(path, 'switched off in %d world%s' % (k, '' if k == 1 else 's'))
    # 2b. rAthena scripts our worlds load as they are (not ours yet).
    used = collections.Counter()
    for w in sorted(os.listdir(worlds)) if os.path.isdir(worlds) else []:
        sc = os.path.join(worlds, w, 'scripts.conf')
        if os.path.isfile(sc):
            for line in open(sc, encoding='utf-8', errors='replace'):
                m = re.match(r'\s*npc:\s*(\S+)', line)
                if m and not m.group(1).startswith('npc/custom/umiro/') and os.path.isfile(os.path.join(rathena_root, m.group(1))):
                    used[m.group(1)] += 1
    for path, k in sorted(used.items(), key=lambda x: (-x[1], x[0])):
        add(path, 'loaded as it is in %d world%s' % (k, '' if k == 1 else 's'))
    # 3. rAthena settings files our worlds override (conf/import), most settings first.
    setting_home = {}
    for rel in sorted(walk(os.path.join(rathena_root, 'conf'), ['import', 'import-tmpl', 'msg_conf'])):
        for line in open(os.path.join(rathena_root, 'conf', rel), encoding='utf-8', errors='replace'):
            m = re.match(r'([A-Za-z0-9_.]+)\s*:', line)
            if m and not line.startswith('//'):
                setting_home.setdefault(m.group(1), 'conf/' + rel)
    over = collections.defaultdict(set)
    for w in sorted(os.listdir(worlds)) if os.path.isdir(worlds) else []:
        cdir = os.path.join(worlds, w, 'conf')
        for fn in sorted(os.listdir(cdir)) if os.path.isdir(cdir) else []:
            for line in open(os.path.join(cdir, fn), encoding='utf-8', errors='replace'):
                m = re.match(r'([A-Za-z0-9_.]+)\s*:', line)
                if m and m.group(1) in setting_home:
                    over[setting_home[m.group(1)]].add(m.group(1))
    for path, keys in sorted(over.items(), key=lambda x: (-len(x[1]), x[0])):
        add(path, '%d setting%s set by our worlds' % (len(keys), '' if len(keys) == 1 else 's'))
    # 4. rAthena databases our worlds add to (db/import).
    adds = collections.Counter()
    for w in sorted(os.listdir(worlds)) if os.path.isdir(worlds) else []:
        ddir = os.path.join(worlds, w, 'db')
        for fn in sorted(os.listdir(ddir)) if os.path.isdir(ddir) else []:
            eras = [e for e in ('db/re', 'db/pre-re') if os.path.isfile(os.path.join(rathena_root, e, fn))]
            if not eras and os.path.isfile(os.path.join(rathena_root, 'db', fn)):
                eras = ['db']
            for era in eras:
                adds[era + '/' + fn] += 1
    for path, k in sorted(adds.items(), key=lambda x: (-x[1], x[0])):
        add(path, 'our worlds add to it (%d world%s)' % (k, '' if k == 1 else 's'))
    # 4b. Files the start-up script (umiro/rathena/entrypoint.sh) adds to: script lists, settings, the map list and map cache.
    ep = os.path.join(repo, 'umiro', 'rathena', 'entrypoint.sh')
    if os.path.isfile(ep):
        text = open(ep, encoding='utf-8', errors='replace').read()
        if 'npc/scripts_custom.conf' in text:
            add('npc/scripts_custom.conf', 'start-up adds one line to it')
        for m in sorted(set(re.findall(r'conf/import/([a-z]+)_conf\.txt', text))):
            if os.path.isfile(os.path.join(rathena_root, 'conf', m + '_athena.conf')):
                add('conf/%s_athena.conf' % m, 'start-up writes its settings (conf/import)')
        for m in sorted(set(re.findall(r'db/import/(map_[a-z]+\.[a-z]+)', text))):
            if os.path.isfile(os.path.join(rathena_root, 'db', m)):
                add('db/' + m, 'start-up adds our custom maps to it')
    # 5. The headers next to the source files we change (they'd move with them).
    for path, _ in list(picked):
        if path.startswith('src/') and path.endswith('.cpp'):
            h = path[:-4] + '.hpp'
            if os.path.isfile(os.path.join(rathena_root, h)):
                add(h, 'goes with %s' % os.path.basename(path))
    rows = ['| # | Original path (rAthena) | Why it is first | Proposed umiRO name |', '|---:|---|---|---|']
    for i, (path, why) in enumerate(picked, 1):
        e = os.path.splitext(path)[1] or '.txt'
        rows.append('| %d | `%s` | %s | `umiRO_data%03d%s` |' % (i, path, why, i, e))
    return rows

def write_report(out, projects, own, own_bin, steps):
    L = []
    rath = projects.get('rathena')
    robr = projects.get('robrowser')
    rc = projects.get('remoteclient')
    own_files = sum(e['files'] for e in own.values())
    own_lines = sum(e['lines'] for e in own.values())
    own_common = sum(e['common'] for e in own.values())
    own_docs = sum(e['doc_lines'] for e in own.values())
    L.append('# Code origins: what is original, what is ours')
    L.append('')
    L.append('<!-- Made by umiro/itemAndSprite_List/tools/compare-code.py on %s. Remade each run; notes go in README.md. -->' %
             datetime.date.today().isoformat())
    L.append('')
    L.append('umiRO runs on free open-source code that the builds download and then change. '
             'The repository never stores that original code. It only stores our patches and our own files. '
             'This page compares each original with the copy umiRO really runs, file by file. '
             '"Common" lines are blank lines, lines of only brackets and commas, and tiny words like `}` or `end;`. '
             'Nobody owns those, so they are counted on their own. '
             'Gravity\'s art, maps and sounds are not code and are not here (see the other lists in this folder).')
    L.append('')
    L.append('**The short version:**')
    L.append('')
    for key, label in (('rathena', 'rAthena (game server)'), ('robrowser', 'roBrowserLegacy (browser client)'),
                       ('remoteclient', 'roBrowserLegacy-RemoteClient-JS (file server)')):
        if key in projects:
            L.append('- ' + headline(label, totals(projects[key]['recs'])))
    L.append('- **Our own code (repository):** %s files, %s lines (%s common). %s of those lines are documents (.md).' % (
        n(own_files), n(own_lines), n(own_common), n(own_docs)))
    L.append('')
    if rath and robr:
        tr, tb = totals(rath['recs']), totals(robr['recs'])
        orig = tr['orig'] + tb['orig']
        still = tr['same'] - tr['same_common'] + tb['same'] - tb['same_common']
        def kept(recs, top):
            return sum(r['same'] - r['same_common'] for r in recs if r['top'] == top and not r['binary'])
        L.append('So almost all engine code is still the original. '
                 'Not counting common lines, %s original lines are still theirs. '
                 'In rAthena that is %s lines of database tables (`db/`), %s of stock NPC scripts (`npc/`), %s of C++ source '
                 '(`src/`) and the rest in libraries, settings and documents. In roBrowser, %s lines of its `src/`. '
                 'Our edits inside the engines\' own files are small: %s lines. '
                 'We also add %s new files of ours to rAthena\'s source (%s lines, copied from `umiro/rathena/tools/`). '
                 'Most of umiRO lives in our own files instead (last table).' % (
                     n(still), n(kept(rath['recs'], 'db')), n(kept(rath['recs'], 'npc')), n(kept(rath['recs'], 'src')),
                     n(kept(robr['recs'], 'src')), n(tr['chg_added'] + tb['chg_added']), n(tr['f_ours'] + tb['f_ours']),
                     n(tr['ours_lines'] + tb['ours_lines'])))
        L.append('')
    L.append('## Where each original came from')
    L.append('')
    for key in ('rathena', 'robrowser', 'remoteclient'):
        if key in projects:
            L.append('- ' + projects[key]['source'])
    L.append('')
    if projects and all('Licence: GNU GPL version 3' in p['source'] for p in projects.values()):
        L.append('%s GNU GPL version 3: we may use and change them, and our changed copies stay under that licence. '
                 'Only code we write fresh is fully ours. That is why the plan in umiro-naming-plan.md rewrites, not just renames.'
                 % ('All three are' if len(projects) == 3 else 'Each is'))
        L.append('')
    L.append('How to read the tables: **Same** = original lines we kept. **Changed by us** = lines we wrote or rewrote inside '
             'that copy (a changed line counts once as changed and once as removed). The number in brackets is how many are common.')
    L.append('')
    for key in ('rathena', 'robrowser', 'remoteclient'):
        if key not in projects:
            continue
        p = projects[key]
        L.append('## %s, by folder' % p['title'])
        L.append('')
        L.extend(p['notes'])
        L.append('')
        L.extend(folder_table(p['recs']))
        L.append('')
        L.append(binary_line(p['recs']))
        L.append('')
        L.append('### Every changed, new or removed file (%s)' % p['title'])
        L.append('')
        L.extend(changed_list(p['recs']))
        L.append('')
    L.append('## Our own code (in the repository)')
    L.append('')
    L.append('All of this is written by us. Counted from the working copy (committed and new files). aRO\'s and ScholahRO\'s own '
             'files are counted in their own lists: [aro/code.md](aro/code.md) and [scholah/code.md](scholah/code.md).')
    L.append('')
    L.append('| Folder | Files | Lines | Common | Of which documents (.md) |')
    L.append('|---|---:|---:|---:|---:|')
    for g, e in own.items():
        L.append('| %s | %s | %s | %s | %s files, %s lines |' % (g, n(e['files']), n(e['lines']), n(e['common']), n(e['doc_files']), n(e['doc_lines'])))
    L.append('| **All** | **%s** | **%s** | **%s** | **%s lines** |' % (n(own_files), n(own_lines), n(own_common), n(own_docs)))
    L.append('')
    if own_bin:
        L.append('Binary files of ours (pictures and the like): %s.' % ', '.join('%s %s' % (e, n(k)) for e, k in own_bin.most_common()))
        L.append('')
    L.append('## Run it again')
    L.append('')
    L.append('See `tools/compare-code.py` (its first lines say how) and README.md in this folder. The plan for umiRO\'s own names '
             'is in [umiro-naming-plan.md](umiro-naming-plan.md).')
    L.append('')
    with open(out, 'w', encoding='utf-8') as f:
        f.write('\n'.join(L))

def licence(path):
    """The original's licence, from its LICENSE file or package.json."""
    try:
        text = open(os.path.join(path, 'LICENSE'), encoding='utf-8', errors='replace').read(400)
        if 'GNU GENERAL PUBLIC LICENSE' in text.upper() and 'VERSION 3' in text.upper():
            return 'GNU GPL version 3'
    except OSError:
        pass
    try:
        m = re.search(r'"license"\s*:\s*"([^"]+)"', open(os.path.join(path, 'package.json'), encoding='utf-8').read())
        if m:
            return 'GNU GPL version 3' if re.match(r'(?i)gnu gpl v?3', m.group(1)) else m.group(1)
    except OSError:
        pass
    return 'licence not found'

def git_head(path):
    try:
        return subprocess.run(['git', '-C', path, 'log', '-1', '--format=%H %cs'], stdout=subprocess.PIPE, check=True).stdout.decode().split()
    except Exception:
        return None

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--rathena-clean')
    ap.add_argument('--rathena-image', help='a built umiro-world image, e.g. umiro-world:loki')
    ap.add_argument('--rathena-built', help='instead of --rathena-image: its /rathena folder, already copied out')
    ap.add_argument('--rathena-dockerfile', default=os.path.join(REPO, 'umiro', 'rathena', 'Dockerfile'))
    ap.add_argument('--robrowser-clean')
    ap.add_argument('--robrowser-ours')
    ap.add_argument('--remoteclient-clean')
    ap.add_argument('--remoteclient-image', help='a built umiro-client image, e.g. umiro-client:latest')
    ap.add_argument('--remoteclient-ours', help='instead of --remoteclient-image: its /app folder, already copied out')
    ap.add_argument('--repo', default=REPO)
    ap.add_argument('--work', default='/tmp/codecompare')
    ap.add_argument('--out', default=os.path.join(REPO, 'umiro', 'itemAndSprite_List', 'code-origins.md'))
    ap.add_argument('--mapping-sample', type=int, default=0)
    ap.add_argument('--keep-work', action='store_true')
    a = ap.parse_args()
    os.makedirs(a.work, exist_ok=True)
    made = []
    projects, steps = {}, 0

    if a.rathena_clean:
        ours, built, steps = prepare_rathena(a.rathena_clean, a.rathena_image, a.rathena_built, a.rathena_dockerfile, a.work)
        made += [ours] + ([built] if a.rathena_image and not a.rathena_built else [])
        note = lambda rel: 'copied from umiro/rathena/tools/' + os.path.basename(rel) if os.path.basename(rel).startswith('umiro') else ''
        recs = compare_trees(a.rathena_clean, ours, ['.git'], ours_note=note)
        head = git_head(a.rathena_clean)
        projects['rathena'] = {
            'title': 'rAthena', 'recs': recs,
            'source': 'rAthena (game server, C++ and scripts): commit %s (%s), as pinned in `umiro/rathena/Dockerfile`. '
                      'Changed by %d patch steps in that Dockerfile. Licence: %s.' % (head[0][:7] if head else '?', head[1] if head else '?', steps,
                                                                                 licence(a.rathena_clean)),
            'notes': ['Compared: the clean checkout against the copy in the `%s` image, with its source rebuilt by the '
                      'Dockerfile\'s own patch lines. Left out: build output (programs, `obj` folders, logs, `Makefile`, the '
                      '`import` folders made at start-up) and `npc/custom/umiro` (our scripts, counted under our own code). '
                      'At start-up umiRO also adds one `import:` line to `npc/scripts_custom.conf` and writes the `import` '
                      'files from `umiro/rathena/worlds/` (rAthena\'s own way to change settings without touching its files).'
                      % (a.rathena_image or 'built')]}
        if a.mapping_sample:
            print('\n'.join(mapping_rows(recs, a.rathena_clean, a.repo, a.mapping_sample)))

    if a.robrowser_clean and a.robrowser_ours:
        ex = ['.git', 'node_modules', 'dist', 'package-lock.json']
        recs = compare_trees(a.robrowser_clean, a.robrowser_ours, ex)
        head = git_head(a.robrowser_clean)
        projects['robrowser'] = {
            'title': 'roBrowserLegacy', 'recs': recs,
            'source': 'roBrowserLegacy (browser game client, JavaScript): commit %s (%s), as pinned in `umiro/client/Dockerfile`. '
                      'Changed by `umiro/client/robrowser/patch-skin-tone.mjs`, `patch-uminion-login.mjs` and `patch-umiro-ui.mjs`. '
                      'Licence: %s.' % (head[0][:7] if head else '?', head[1] if head else '?', licence(a.robrowser_clean)),
            'notes': ['Compared: the clean checkout against the patched source the client image is built from. Left out: '
                      '`node_modules` (downloaded libraries), `dist` (build output) and `package-lock.json` (a generated list).']}

    if a.remoteclient_clean and (a.remoteclient_image or a.remoteclient_ours):
        rc_ours = a.remoteclient_ours
        if not rc_ours:
            rc_ours = os.path.join(a.work, 'remoteclient-ours')
            if os.path.exists(rc_ours):
                shutil.rmtree(rc_ours)
            name = 'umirocomparerc%d' % os.getpid()
            subprocess.run(['docker', 'create', '--name', name, a.remoteclient_image], check=True, stdout=subprocess.DEVNULL)
            try:
                subprocess.run(['docker', 'cp', name + ':/app', rc_ours], check=True)
            finally:
                subprocess.run(['docker', 'rm', name], stdout=subprocess.DEVNULL)
            made.append(rc_ours)
        mine = set(os.listdir(os.path.join(a.repo, 'umiro', 'client')))
        ex = ['.git', 'node_modules', 'resources', 'package-lock.json'] + sorted(f for f in mine if f.endswith('.mjs') or f.endswith('.txt'))
        recs = compare_trees(a.remoteclient_clean, rc_ours, ex)
        for r in recs:
            if r['status'] == 'removed' and r['path'].startswith('tests/'):
                r['note'] = 'the client Dockerfile leaves tests out of the image'
        head = git_head(a.remoteclient_clean)
        projects['remoteclient'] = {
            'title': 'roBrowserLegacy-RemoteClient-JS', 'recs': recs,
            'source': 'roBrowserLegacy-RemoteClient-JS (hands the game files to the browser, JavaScript): commit %s (%s), as '
                      'pinned in `umiro/client/Dockerfile`. Used as it is; our launcher `umiro/client/umiro-client.mjs` sits '
                      'next to it. Licence: %s.' % (head[0][:7] if head else '?', head[1] if head else '?', licence(a.remoteclient_clean)),
            'notes': ['Compared: the clean checkout against `/app` in the `%s` image. Left out: `node_modules`, the game data '
                      'folder `resources`, `package-lock.json`, and our own files copied next to it (from `umiro/client/`).'
                      % (a.remoteclient_image or 'client')]}

    own, own_bin = own_code(a.repo)
    write_report(a.out, projects, own, own_bin, steps)
    print('Wrote', a.out)
    for key, p in projects.items():
        t = totals(p['recs'])
        print('%-13s unchanged %s, changed %s, removed %s, ours %s | lines orig %s, same %s (common %s), changed by us %s '
              '(common %s), removed %s' % (key, t['f_unchanged'], t['f_changed'], t['f_removed'], t['f_ours'], t['orig'], t['same'],
                                           t['same_common'], t['added'], t['added_common'], t['removed']))
    print('own code      files %s, lines %s, common %s' % (sum(e['files'] for e in own.values()), sum(e['lines'] for e in own.values()),
                                                         sum(e['common'] for e in own.values())))
    if not a.keep_work:
        for d in made:
            shutil.rmtree(d, ignore_errors=True)

if __name__ == '__main__':
    main()
