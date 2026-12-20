import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import http from 'node:http';
import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import Database from 'better-sqlite3';
import { Kysely, SqliteDialect } from 'kysely';
import ts from 'typescript';

// 21.002: there is no built-in fallback secret any more, so the test sets its own before loading auth-middleware.
process.env.JWT_SECRET ||= 'meme-media-test-secret-0123456789abcdefghij';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const serverSource = path.join(root, 'uhub-api', 'server');
const memeSource = path.join(root, 'includes', 'uhub', 'src', 'features', 'profile', 'TheMemeBoxImplementation001.jsx');
const compile = source => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;

async function moduleFrom(source, imports, globals = {}) {
  const context = vm.createContext({ console, process, Buffer, queueMicrotask, ...globals });
  const module = new vm.SourceTextModule(compile(source), { context });
  await module.link(async specifier => {
    const values = imports[specifier];
    assert.ok(values, `Unexpected import: ${specifier}`);
    return new vm.SyntheticModule(Object.keys(values), function () {
      for (const [name, value] of Object.entries(values)) this.setExport(name, value);
    }, { context });
  });
  await module.evaluate();
  return module.namespace;
}

test('multipart media persists URLs, enforces limits, rolls back, serves ranges and cleans files', async () => {
  const directory = await mkdtemp(path.join(root, 'uhub-api', '.meme-media-test-'));
  const previousDirectory = process.env.DATA_DIRECTORY;
  process.env.DATA_DIRECTORY = directory;
  const sqlite = new Database(':memory:');
  sqlite.pragma('foreign_keys = ON');
  sqlite.exec(`
    CREATE TABLE MemeImplementation001Posts (
      id INTEGER PRIMARY KEY, user_id INTEGER, title TEXT, description TEXT, upvotes INTEGER, downvotes INTEGER
    );
    CREATE TABLE MemeImplementation001Images (
      id INTEGER PRIMARY KEY, post_id INTEGER REFERENCES MemeImplementation001Posts(id) ON DELETE CASCADE,
      image_url TEXT, title TEXT, description TEXT, display_order INTEGER
    );
  `);
  const db = new Kysely({ dialect: new SqliteDialect({ database: sqlite }) });
  const temporaryDirectories = async () => (await readdir(directory)).filter(name => name.startsWith('uhub-meme-'));
  const initialTemporary = new Set(await temporaryDirectories());
  let server;
  try {
    const upload = await moduleFrom(await readFile(path.join(serverSource, 'meme-upload.ts'), 'utf8'), {
      busboy: await import('busboy'),
      fs: await import('node:fs'), os: { default: { tmpdir: () => directory } }, path: await import('node:path'),
      stream: await import('node:stream'), 'stream/promises': await import('node:stream/promises'),
      './input-validation.js': { validateInput: () => true },
      './streamed-uploads.js': { uploadAlreadyRead: () => false, ALREADY_READ_MESSAGE: 'already read' }, // 13.054
    });
    // ~~assert.equal(upload.MAX_MEME_FILE_SIZE, 50 * 1024 ** 3);~~ (out of date, 22.051: user 3 has no size cap)
    assert.equal(upload.MAX_MEME_FILE_SIZE, Infinity);
    assert.equal(upload.MAX_MEMBER_VIDEO_SIZE, 2 * 1024 ** 3); // 22.051: members, MemeBox + TheGardenBux
    assert.equal(upload.sizeWords(upload.MAX_MEMBER_VIDEO_SIZE), '2 GB');
    assert.equal(upload.sizeWords(upload.PICTURE_UPLOAD_MAX), '15 MB');
    assert.equal(upload.MAX_MEME_FILES, 10);
    const auth = await moduleFrom(await readFile(path.join(serverSource, 'auth-middleware.ts'), 'utf8'), {
      jsonwebtoken: await import('jsonwebtoken'), crypto: await import('node:crypto'), // 21.002: random secret when none is set
    });
    const { default: router } = await moduleFrom(await readFile(path.join(serverSource, 'memes.ts'), 'utf8'), {
      express: await import('express'), './meme-db.js': { memeDb: db }, kysely: await import('kysely'),
      jsonwebtoken: await import('jsonwebtoken'), './auth-middleware.js': auth,
      fs: await import('node:fs'), path: await import('node:path'), crypto: await import('node:crypto'),
      './meme-upload.js': upload,
      // Quest 45 (13.017): small WebP copies are made in the background; the tests only need the helpers to exist.
      './picture-assets.js': { pictureAssetUrl: url => url, queuePictureAsset() {}, removePictureAsset() {} },
      './umimail.js': { notifyFollowers: async () => 0 }, // 13.058 (Salem N): umiMail notices are not part of this test
      // 13.059 (Salem B.2.5): MemeBox uses the shared hide 5 / report 10 / delete 30 rules (the real, import-free rules file).
      './community-votes.js': await moduleFrom(await readFile(path.join(serverSource, 'community-votes.ts'), 'utf8'), {}),
      './community.js': { autoReport: async () => undefined },
      './soft-delete.js': { keptByAdmin: async () => false, softDelete: async () => undefined },
      './media-sanitizer.js': {
        InvalidMediaError: class extends Error {},
        sanitizeUploadedMedia: async source => source,
      },
      './input-validation.js': { validateInput: () => true },
    });
    const app = express();
    app.use(cookieParser());
    app.use(router);
    app.use('/api/uploads', express.static(path.join(directory, 'uploads')));
    server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const token = jwt.sign({ userId: 1, username: 'media-test' }, process.env.JWT_SECRET || 'your-super-secret-key');
    const headers = { Cookie: `token=${token}` };
    const send = async (names, extra = {}) => {
      const form = new FormData();
      form.append('title', 'Test meme');
      form.append('description', 'Media test');
      names.forEach(name => form.append('media', new Blob(['test-media-bytes']), name));
      return fetch(`${base}/api/memes/posts`, { method: 'POST', body: form, headers, ...extra });
    };
    assert.equal((await send(['test.mp4'], { headers: {} })).status, 401);
    assert.equal((await send(['test.txt'])).status, 400);
    assert.equal((await send([])).status, 400);
    assert.equal((await send(Array(11).fill('test.png'))).status, 400);
    const response = await send(['test.MP4', 'test.gif', 'test.jpg', 'test.jpeg', 'test.png', ...Array(5).fill('extra.png')]);
    assert.equal(response.status, 201);
    const result = await response.json();
    assert.equal(result.images.length, 10);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM MemeImplementation001Images').get().n, 10);
    assert.ok(result.images.every(url => /^\/api\/uploads\/memes\/[0-9a-f-]+\.(mp4|gif|jpe?g|png)$/.test(url)));
    const range = await fetch(`${base}${result.images[0]}`, { headers: { Range: 'bytes=0-3' } });
    assert.equal(range.status, 206);
    assert.equal(await range.text(), 'test');
    const route = router.stack.find(layer => layer.route?.path === '/api/memes/posts' && layer.route.methods.post);
    const save = route.route.stack.at(-1).handle;
    const boundary = async size => {
      let status;
      const tempFilePath = path.join(directory, `boundary-${size}`);
      await writeFile(tempFilePath, 'boundary');
      await save({
        user: { userId: 1 }, body: { title: 'Boundary' },
        memeUploads: [{ name: 'boundary.mp4', size, tempFilePath }],
      }, { status(value) { status = value; return this; }, json(value) { return value; } });
      await rm(tempFilePath, { force: true });
      return status;
    };
    // ~~boundary(MAX_MEME_FILE_SIZE) = 201, + 1 = 413~~ (out of date, 22.051: no cap left for user 3; members stop at 2 GB in the reader)
    assert.equal(await boundary(60 * 1024 ** 3), 201);
    const uploadCaption = async (userId, caption, names = ['untitled.png']) => {
      const form = new FormData();
      for (const [field, value] of Object.entries(caption)) form.append(field, value);
      names.forEach(name => form.append('media', new Blob(['test-media-bytes']), name));
      const identity = jwt.sign({ userId, username: 'caption-test' }, process.env.JWT_SECRET || 'your-super-secret-key');
      return fetch(`${base}/api/memes/posts`, {
        method: 'POST', body: form, headers: { Cookie: `token=${identity}` },
      });
    };
    for (const userId of [1, 2, 13, 30, '3']) {
      for (const caption of [{}, { title: '' }, { title: '   ' }, { userId: '3' }]) {
        assert.equal((await uploadCaption(userId, caption)).status, 400, `ID ${JSON.stringify(userId)} needs a title`);
      }
    }
    for (const caption of [{}, { title: '' }, { title: '   ', description: '' }]) {
      const untitled = await uploadCaption(3, caption, ['test.mp4', 'test.gif', 'test.jpg', 'test.jpeg', 'test.png']);
      assert.equal(untitled.status, 201);
      const saved = await untitled.json();
      const post = sqlite.prepare('SELECT user_id, title, description FROM MemeImplementation001Posts WHERE id = ?').get(saved.id);
      assert.deepEqual(post, { user_id: 3, title: '', description: null });
      assert.equal(saved.images.length, 5);
    }
    assert.equal((await uploadCaption(3, {}, [])).status, 400, 'ID 3 still needs media');
    assert.equal((await uploadCaption(3, {}, ['invalid.txt'])).status, 400);
    for (const body of [{ title: 3 }, { title: [], description: '' }, { description: {} }]) {
      let status;
      await save({ user: { userId: 3 }, body }, {
        status(value) { status = value; return this; }, json(value) { return value; },
      });
      assert.equal(status, 400, 'Optional captions still enforce text types');
    }
    const beforeFailure = sqlite.prepare('SELECT COUNT(*) AS n FROM MemeImplementation001Posts').get().n;
    const filesBefore = await readdir(path.join(directory, 'uploads', 'memes'));
    sqlite.exec("CREATE TRIGGER reject_image BEFORE INSERT ON MemeImplementation001Images BEGIN SELECT RAISE(ABORT, 'test failure'); END");
    assert.equal((await send(['failure.mp4'])).status, 500);
    assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM MemeImplementation001Posts').get().n, beforeFailure);
    assert.deepEqual(await readdir(path.join(directory, 'uploads', 'memes')), filesBefore);
    sqlite.exec('DROP TRIGGER reject_image');
    const deletion = await fetch(`${base}/api/memes/posts/${result.id}`, { method: 'DELETE', headers });
    assert.equal(deletion.status, 200);
    assert.equal((await fetch(`${base}${result.images[0]}`)).status, 404);
    const aborting = http.request(`${base}/api/memes/posts`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'multipart/form-data; boundary=aborted-test' },
    });
    aborting.on('error', () => {});
    aborting.write('--aborted-test\r\nContent-Disposition: form-data; name="media"; filename="aborted.mp4"\r\nContent-Type: video/mp4\r\n\r\npartial-file');
    await new Promise(resolve => setTimeout(resolve, 150));
    aborting.destroy();
    await new Promise(resolve => setTimeout(resolve, 300));
    assert.deepEqual((await temporaryDirectories()).filter(name => !initialTemporary.has(name)), []);
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    await db.destroy();
    if (previousDirectory === undefined) delete process.env.DATA_DIRECTORY;
    else process.env.DATA_DIRECTORY = previousDirectory;
    await rm(directory, { recursive: true, force: true });
  }
});

// ~~picker accepts ... inclusive 50 GiB~~ (out of date, 22.051 Salem: members 2 GB per file, user 3 any size, pictures 15 MB)
test('picker accepts only requested formats, 10 entries, 2 GB for members, any size for user 3, 15 MB pictures, without FileReader', async () => {
  const source = await readFile(memeSource, 'utf8');
  const ast = ts.createSourceFile('memes.jsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX);
  let initializer;
  const visit = node => {
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === 'handleFileSelect') initializer = node.initializer.getText(ast);
    ts.forEachChild(node, visit);
  };
  visit(ast);
  assert.ok(initializer);
  const picker = userId => {
    const state = { selected: [], errors: [] };
    const ref = { current: [] };
    const handle = vm.runInNewContext(`(${initializer})`, {
      uploadPreviewsRef: ref, MAX_UPLOAD_IMAGES: 10, sharedUser: { id: userId },
      showToast: message => state.errors.push(message),
      setUploadedImages: value => { state.selected = value; },
      URL: { createObjectURL: file => `blob:${file.name}` },
    });
    state.select = files => handle({ target: { files, value: 'selection' } });
    return state;
  };
  const member = picker(1);
  member.select([{ name: 'test.mp4', size: 2 * 1024 ** 3 }, { name: 'test.mov', size: 10 },
    ...['gif', 'jpg', 'jpeg', 'png'].map(extension => ({ name: `test.${extension}`, size: 15 * 1024 ** 2 }))]);
  assert.equal(member.selected.length, 6);
  member.select([{ name: 'too-big.mp4', size: 2 * 1024 ** 3 + 1 }]);
  member.select([{ name: 'too-big.png', size: 15 * 1024 ** 2 + 1 }]);
  member.select([{ name: 'test.webm', size: 10 }]);
  member.select(Array(5).fill({ name: 'test.png', size: 10 }));
  assert.equal(member.errors.length, 4);
  assert.match(member.errors[0], /up to 2 GB/);
  assert.match(member.errors[1], /up to 15 MB/);
  assert.equal(member.selected.length, 6);
  const salem = picker(3);
  salem.select([{ name: 'huge.mp4', size: 500 * 1024 ** 3 }]);
  assert.deepEqual(salem.errors, []);
  assert.equal(salem.selected.length, 1);
  salem.select([{ name: 'big.png', size: 15 * 1024 ** 2 + 1 }]);
  assert.equal(salem.errors.length, 1, 'pictures stay 15 MB for user 3 too');
});

test('upload form exempts only numeric user ID 3 and retains the media requirement', async () => {
  const source = await readFile(memeSource, 'utf8');
  const ast = ts.createSourceFile('memes.jsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JSX);
  const declarations = new Map();
  const visit = node => {
    if (ts.isVariableDeclaration(node)) declarations.set(node.name.getText(ast), node.initializer?.getText(ast));
    ts.forEachChild(node, visit);
  };
  visit(ast);
  for (const id of [3, 1, 13, 30, '3', undefined]) {
    const optional = vm.runInNewContext(declarations.get('isUploadTitleOptional'), { sharedUser: id === undefined ? null : { id } });
    assert.equal(optional, id === 3);
    for (const title of ['', '  ', 'A meme']) {
      const errors = [];
      let attempted = false;
      const submit = vm.runInNewContext(`(${declarations.get('submitUpload')})`, {
        isUploading: false, isUploadTitleOptional: optional, uploadTitle: title, uploadedImages: [],
        showToast: message => errors.push(message), setIsUploading: () => { attempted = true; },
      });
      await submit();
      assert.equal(attempted, false);
      assert.deepEqual(errors, [id !== 3 && !title.trim() ? 'Please enter a title' : 'Please select at least one image or video']);
    }
  }
  assert.ok(source.includes('isUploadTitleOptional ? "Meme Title (optional)" : "Meme Title *"'));
});

test('site and per-user MemeBox sound stay independent and preferences persist', async () => {
  const source = await readFile(path.join(root, 'includes', 'uhub', 'src', 'lib', 'media-sound.ts'), 'utf8');
  const storage = new Map();
  const sitePlayer = { muted: true, autoplay: true, play: () => Promise.resolve() };
  const memePlayer = { muted: true, autoplay: true, dataset: { memeSoundOwner: '42' }, play: () => Promise.resolve() };
  const create = () => moduleFrom(source, {
    react: { useSyncExternalStore: (_subscribe, snapshot) => snapshot() },
  }, {
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    document: { querySelectorAll: selector => selector === '[data-union-radio-player]' ? [sitePlayer] : [memePlayer] },
  });
  const sound = await create();
  // ~~site sound starts muted~~ (out of date, 22.033, Salem B: the site starts UNMUTED; Mute is only for people who pick it)
  assert.equal(sound.useSiteWideMute().muted, false);
  assert.equal(sound.useMemeMute(42).muted, true);
  sound.useSiteWideMute().toggle();
  assert.equal(sitePlayer.muted, true);
  assert.equal(sound.useMemeMute(42).muted, true);
  sound.useSiteWideMute().toggle();
  assert.equal(sitePlayer.muted, false);
  sound.useMemeMute(42).setMuted(false);
  sound.useSiteWideMute().toggle();
  assert.equal(sitePlayer.muted, true);
  assert.equal(memePlayer.muted, false);
  assert.equal(sound.useMemeMute(42).muted, false);
  assert.equal(sound.useMemeMute(43).muted, true);
  const reload = await create();
  assert.equal(reload.useMemeMute(42).muted, false);
  assert.equal(reload.useSiteWideMute().muted, false, 'site sound is not saved: every visit starts unmuted (22.033)');
  sound.useMemeMute(42).setMuted(true);
  assert.equal((await create()).useMemeMute(42).muted, true);
});

test('all responsive mute buttons and playback surfaces use the correct independent sound state', async () => {
  const mainSource = await (await import('./hub-source.mjs')).hubSource(); // 13.041: the hub is split over several files
  const source = ts.createSourceFile('hub.tsx', mainSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let buttons = 0;
  let radioMedia = 0;
  let insidePlayer = false;
  const visit = node => {
    const previous = insidePlayer;
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'UnionRadioPlayer') insidePlayer = true;
    // 13.056 (Salem A): ~~3 SiteWideMuteButtons~~ (out of date): one RadioUnmuteButton on desktop (avatar corner), one on phones.
    if (ts.isJsxSelfClosingElement(node) && ['SiteWideMuteButton', 'RadioUnmuteButton'].includes(node.tagName.getText(source))) buttons++;
    if (insidePlayer && ts.isJsxOpeningElement(node) && ['audio', 'video'].includes(node.tagName.getText(source))) {
      const attributes = node.attributes.properties.map(prop => prop.getText(source));
      assert.ok(attributes.includes('muted={muted}'));
      assert.ok(attributes.includes('data-union-radio-player'));
      assert.ok(attributes.includes('onVolumeChange={enforceSiteMute}'));
      radioMedia++;
    }
    ts.forEachChild(node, visit);
    insidePlayer = previous;
  };
  visit(source);
  assert.equal(buttons, 2);
  // 13.054: the old UnionRadioPlayer (6 <audio>/<video> elements) is commented out; the new UnionRadio has ONE
  // <audio data-union-radio-player="engine"> in lib/radio-engine.ts, which obeys the site mute itself.
  assert.equal(radioMedia, 0);
  const engine = await readFile(path.join(root, 'includes', 'uhub', 'src', 'lib', 'radio-engine.ts'), 'utf8');
  assert.match(engine, /data-union-radio-player/);
  const memes = await readFile(memeSource, 'utf8');
  assert.equal((memes.match(/data-meme-sound-owner=\{memeSoundOwner\}/g) || []).length, 3);
  assert.equal((memes.match(/aria-label=\{memeMuted \? "Unmute MemeBox" : "Mute MemeBox"\}/g) || []).length, 3);
});
