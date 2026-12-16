// README 22.012 (Quest 135, 2026-12-16): recordings from phones' and computers' own recorder apps. Each accepted kind is made with
// ffmpeg here, uploaded as a Share-A-Thought, and must come out as a file the site made itself (.m4a, or an untouched-format copy for
// MP3/WAV/M4A); a file whose bytes don't fit its name ending, and a kind that is not accepted, are refused with the allowed list.
// Needs ffmpeg (skipped without it). Build first: `npm run build` (the test runs dist/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, execFile, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import jwt from 'jsonwebtoken';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = 'radio-recordings-fixture-secret-that-is-long-enough';
const hasFfmpeg = spawnSync(process.env.FFMPEG_PATH || 'ffmpeg', ['-version']).status === 0;
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};
// The recorder apps' formats that this ffmpeg can make (AMR needs an encoder most builds lack; its first-bytes check is unit-tested).
const MADE = [
  ['flac', ['-c:a', 'flac']], ['aiff', ['-c:a', 'pcm_s16be']], ['caf', ['-c:a', 'pcm_s16le']], ['wma', ['-c:a', 'wmav2']],
  ['3gp', ['-c:a', 'aac']], ['m4a', ['-c:a', 'aac']], ['ogg', ['-c:a', 'libvorbis']], ['mp3', ['-c:a', 'libmp3lame']], ['wav', []],
];

test('first-bytes check: each ending must hold what it says', async () => {
  const { bytesFitEnding, familyOf } = await import(pathToFileURL(path.join(root, 'dist', 'server', 'media-signature.js')).href);
  const b = (...parts) => Buffer.concat(parts.map(p => (typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p))));
  assert.equal(familyOf(b('#!AMR\n', [0, 0, 0])), 'amr');
  assert.equal(bytesFitEnding(b('#!AMR\n', [0, 0]), '.amr'), true);
  assert.equal(bytesFitEnding(b([0, 0, 0, 0x20], 'ftypM4A ', [0, 0, 0, 0]), '.m4a'), true);
  assert.equal(bytesFitEnding(b([0, 0, 0, 0x20], 'ftyp3gp4', [0, 0, 0, 0]), '.3gp'), true);
  assert.equal(bytesFitEnding(b('caff', [0, 1, 0, 0]), '.caf'), true);
  assert.equal(bytesFitEnding(b('FORM', [0, 0, 0, 4], 'AIFC'), '.aiff'), true);
  assert.equal(bytesFitEnding(b([0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11, 0xa6]), '.wma'), true);
  assert.equal(bytesFitEnding(b([0x1a, 0x45, 0xdf, 0xa3, 0x9f]), '.mkv'), true);
  assert.equal(bytesFitEnding(b('ID3', [4, 0, 0, 0, 0, 0, 0], 'fLaC'), '.flac'), true, 'FLAC behind an ID3 tag');
  assert.equal(bytesFitEnding(b([0xff, 0xf1, 0x50, 0x80]), '.aac'), true);
  assert.equal(bytesFitEnding(b([0xff, 0xfb, 0x90, 0x64]), '.mp3'), true);
  // Wrong insides for the name.
  assert.equal(bytesFitEnding(b('RIFF', [0, 0, 0, 0], 'WAVE'), '.mp3'), false);
  assert.equal(bytesFitEnding(b('<?php echo 1; ?>'), '.m4a'), false);
  assert.equal(bytesFitEnding(b('#!/bin/sh\nrm -rf /'), '.amr'), false);
  assert.equal(bytesFitEnding(b('OggS', [0]), '.exe'), false);
});

test('recordings from recorder apps upload, are re-made by the site, and wrong files are refused', { skip: !hasFfmpeg && 'ffmpeg is not installed', timeout: 180000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-radio-recordings-'));
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  let child;
  let errors = '';
  try {
    seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
    seed.close();
    for (let id = 1; id <= 12; id += 1) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, `urec${id}`, 'not-a-real-password');
    fixture.close();
    const apiPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const ffmpeg = process.env.FFMPEG_PATH || 'ffmpeg';
    const files = {};
    for (const [ext, args] of MADE) {
      const out = path.join(directory, `made.${ext}`);
      const made = spawnSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=8', ...args, '-y', out]);
      if (made.status === 0) files[ext] = out;
    }
    assert.ok(Object.keys(files).length >= 6, `ffmpeg made most sample files (${Object.keys(files).join(', ')})`);

    const entry = pathToFileURL(path.join(root, 'dist', 'server', 'index.js')).href;
    child = spawn(process.execPath, ['--input-type=module', '-e', `const {startServer}=await import(${JSON.stringify(entry)}); await startServer(${apiPort});`],
      { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stderr.on('data', chunk => { errors = (errors + chunk.toString()).slice(-16000); });
    await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error(`API startup timed out: ${output}\n${errors}`)), 45000);
      child.stdout.on('data', chunk => { output = (output + chunk.toString()).slice(-8000); if (output.includes('API Server running')) { clearTimeout(timer); resolve(); } });
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`API exited ${code}: ${errors}`)); });
    });
    const base = `http://127.0.0.1:${apiPort}`;
    const upload = async (user, buffer, name) => {
      const form = new FormData();
      form.append('kind', 'talk');
      form.append('adult', '0');
      form.append('media', new Blob([buffer]), name);
      const token = jwt.sign({ userId: user, username: `urec${user}`, tv: 0 }, SECRET, { expiresIn: '1h' });
      const response = await fetch(`${base}/api/unionradio/upload`, { method: 'POST', headers: { Cookie: `token=${token}`, Origin: base }, body: form });
      return { status: response.status, body: await response.json().catch(() => ({})) };
    };
    const db = new Database(path.join(directory, 'database.sqlite'), { readonly: true });
    let user = 2;
    for (const [ext, file] of Object.entries(files)) {
      const result = await upload(user, await readFile(file), `My recording.${ext}`);
      assert.ok(result.status >= 200 && result.status < 300, `.${ext} is accepted (${result.status} ${JSON.stringify(result.body)})`);
      const row = db.prepare('SELECT media_url FROM UserBroadcastEpisodes WHERE user_id = ? ORDER BY id DESC').get(user);
      assert.ok(row?.media_url, `.${ext} made an episode row`);
      assert.match(row.media_url, /^\/api\/uploads\/unionradio\/[0-9a-f-]{36}\.(m4a|mp3|wav)$/, `.${ext} is stored as a file the site made (${row.media_url})`);
      user = user >= 12 ? 2 : user + 1;
    }
    // A WAV renamed to .m4a is refused before ffmpeg opens it.
    const renamed = await upload(3, await readFile(files.wav), 'sneaky.m4a');
    assert.equal(renamed.status, 400);
    assert.match(renamed.body.error, /not really M4A/);
    // A kind that is not on the list is refused with the list of what is allowed.
    const refused = await upload(4, Buffer.from('MZ not a sound'), 'tool.exe');
    assert.equal(refused.status, 400);
    assert.match(refused.body.error || '', /\.mp3|MP3/);
    db.close();
  } finally {
    if (child && child.exitCode === null) { child.kill(); await new Promise(resolve => child.once('exit', resolve)); }
    if (fixture.open) fixture.close();
    if (seed.open) seed.close();
    await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
