// 22.051 (Salem): "Lets also make it so users when they upload to memebox or gardenbux that limit is 2gb. But when user id 3 Salem
// does it (was it user id 3, the uSalem individual) should get unlimited gb for memebox uploads".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import express from 'express';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const server = path.join(root, 'uhub-api', 'server');
const src = path.join(root, 'includes', 'uhub', 'src');
const read = file => readFile(file, 'utf8');

async function moduleFrom(source, imports) {
  const context = vm.createContext({ console, process, Buffer, queueMicrotask });
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = new vm.SourceTextModule(code, { context });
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

test('uSalem is user id 3: no size cap on MemeBox; members 2 GB on MemeBox and TheGardenBux; pictures 15 MB', async () => {
  const upload = await read(path.join(server, 'meme-upload.ts'));
  assert.match(upload, /export const UNLIMITED_MEME_USER_ID = 3;/);
  assert.match(upload, /export const MAX_MEME_FILE_SIZE = Infinity;/);
  assert.match(upload, /export const MAX_MEMBER_VIDEO_SIZE = 2 \* 1024 \* 1024 \* 1024;/);
  assert.match(upload, /export const PICTURE_UPLOAD_MAX = 15 \* 1024 \* 1024;/);
  assert.match(upload, /parseLimitedMemeUpload = createMediaUpload\(\{\s*maxSize: MAX_MEMBER_VIDEO_SIZE/);
  assert.match(upload, /parseUnlimitedMemeUpload = createMediaUpload\(\{\s*maxSize: MAX_MEME_FILE_SIZE/);
  const garden = await read(path.join(server, 'gardenbux.ts'));
  assert.match(garden, /createMediaUpload\(\{ maxSize: MAX_MEMBER_VIDEO_SIZE,/, 'TheGardenBux: 2 GB for everyone, user 3 too (Salem asked unlimited for MemeBox only)');
  // The seed that gave uSalem tickets also names id 3 as uSalem / Salem.
  assert.match(await read(path.join(root, 'uhub-api', 'scripts', 'init-sweep-batches.cjs')), /WHERE id = 3 AND lower\(username\) IN \('usalem', 'salem'\)/);
});

test('Apache lets TheGardenBux posts through like MemeBox posts (they were held to 64 MB)', async () => {
  const conf = await read(path.join(root, 'apache-uminion-security.conf'));
  assert.match(conf, /^LimitRequestBody 67108864$/m);
  assert.match(conf, /<LocationMatch "\^\/api\/\(memes\/posts\|gardenbux\/posts\|unionradio\/upload\)\/\?\$">\s*LimitRequestBody 0/);
  const streamed = await read(path.join(server, 'streamed-uploads.ts'));
  assert.ok(streamed.includes('memes\\/posts') && streamed.includes('gardenbux\\/posts'), 'both read their own upload stream');
});

test('the browser stops a too-big file before it is sent, in plain words', async () => {
  const meme = await read(path.join(src, 'features', 'profile', 'TheMemeBoxImplementation001.jsx'));
  assert.ok(meme.includes('const MAX_FILE_SIZE = sharedUser?.id === 3 ? Infinity : 2 * 1024 * 1024 * 1024;'));
  assert.ok(meme.includes('Each file can be up to 2 GB.') && meme.includes('Pictures can be up to 15 MB.'));
  const garden = await read(path.join(src, 'features', 'gardenbux', 'GardenBuxModal.tsx'));
  assert.ok(garden.includes('const GARDENBUX_FILE_MAX_BYTES = 2 * 1024 * 1024 * 1024;'));
  assert.ok(garden.includes('const tooBig = gardenBuxTooBig(picked);'));
});

test('a file past the limit is refused with "Each file can be up to …" and its temp folder is removed', async () => {
  const directory = await mkdtemp(path.join(root, 'uhub-api', '.upload-limits-22051-'));
  let listener;
  try {
    const upload = await moduleFrom(await read(path.join(server, 'meme-upload.ts')), {
      busboy: await import('busboy'),
      fs: await import('node:fs'), os: { default: { tmpdir: () => directory } }, path: await import('node:path'),
      stream: await import('node:stream'), 'stream/promises': await import('node:stream/promises'),
      './input-validation.js': { validateInput: () => true },
      './streamed-uploads.js': { uploadAlreadyRead: () => false, ALREADY_READ_MESSAGE: 'already read' },
    });
    assert.equal(upload.sizeWords(2 * 1024 ** 3), '2 GB');
    assert.equal(upload.sizeWords(Infinity), 'any size');
    const app = express();
    // A tiny limit stands in for 2 GB (same code path).
    app.post('/small', upload.createMediaUpload({ maxSize: 1024, maxFiles: 3, extensions: upload.MEME_EXTENSIONS, fields: ['caption'] }),
      (req, res) => res.json({ sizes: req.memeUploads.map(f => f.size) }));
    app.post('/open', upload.createMediaUpload({ maxSize: upload.MAX_MEME_FILE_SIZE, maxFiles: Infinity, extensions: upload.MEME_EXTENSIONS, fields: ['caption'] }),
      (req, res) => res.json({ sizes: req.memeUploads.map(f => f.size) }));
    listener = app.listen(0, '127.0.0.1');
    await new Promise(resolve => listener.once('listening', resolve));
    const base = `http://127.0.0.1:${listener.address().port}`;
    const send = async (route, bytes) => {
      const form = new FormData();
      form.append('media', new Blob([Buffer.alloc(bytes, 1)]), 'clip.mp4');
      const response = await fetch(base + route, { method: 'POST', body: form });
      return { status: response.status, body: await response.json() };
    };
    assert.deepEqual(await send('/small', 1024), { status: 200, body: { sizes: [1024] } });
    const tooBig = await send('/small', 1025);
    assert.equal(tooBig.status, 413);
    assert.equal(tooBig.body.error, 'Each file can be up to 0 MB.'.replace('0 MB', upload.sizeWords(1024)));
    const big = await send('/open', 5 * 1024 * 1024);
    assert.equal(big.status, 200, 'no cap: Infinity works in the upload reader');
    // Temp folders are removed once each answer has finished; under a busy full run that can take a moment, so wait up to 5 s.
    const leftovers = async () => (await readdir(directory)).filter(name => name.startsWith('uhub-meme-'));
    for (let waited = 0; waited < 5000 && (await leftovers()).length; waited += 100) await new Promise(resolve => setTimeout(resolve, 100));
    assert.deepEqual(await leftovers(), []);
  } finally {
    listener?.close();
    await rm(directory, { recursive: true, force: true });
  }
});
