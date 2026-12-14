// README 13.046 (Salem: "guarantee that it works now"): the "no such column" guard.
// 1. server/schema-expected.ts must match db-types.ts (run `node scripts/schema-list.cjs` after changing db-types.ts).
// 2. A brand-new data folder: init-data.cjs + the API's own start-up code create every table and column the code expects.
// 3. An OLD data folder (the MemeBox/UmiMatch/users tables as they were before the later columns) gets every missing column too.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

const api = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

let hasTypeScript = true;
try { await import('typescript'); } catch { hasTypeScript = false; }
test('schema-expected.ts is up to date with db-types.ts', { skip: !hasTypeScript && 'no TypeScript here (Docker image)' }, async () => {
  const printed = execFileSync(process.execPath, [path.join(api, 'scripts', 'schema-list.cjs'), '--print'], { encoding: 'utf8' });
  const saved = await readFile(path.join(api, 'server', 'schema-expected.ts'), 'utf8');
  assert.equal(saved.replace(/\r\n/g, '\n'), printed.replace(/\r\n/g, '\n'), 'Run: node scripts/schema-list.cjs');
});

// The compiled list (dist), so this also runs inside the API's Docker image, which has no TypeScript (the first test checks the source).
const { EXPECTED_SCHEMA } = await import(new URL('../dist/server/schema-expected.js', import.meta.url).href);
function gaps(directory) {
  const found = [];
  for (const [file, tables] of Object.entries(EXPECTED_SCHEMA)) {
    const db = new Database(path.join(directory, file), { readonly: true, fileMustExist: true });
    try {
      for (const [table, columns] of Object.entries(tables)) {
        const have = new Set(db.prepare(`PRAGMA table_info("${table}")`).all().map(c => c.name));
        if (!have.size) { found.push(`${file}: table ${table}`); continue; }
        for (const c of columns) if (!have.has(c)) found.push(`${file}: ${table}.${c}`);
      }
    } finally { db.close(); }
  }
  return found;
}
/** init-data.cjs, then the compiled API (dist) until it prints its schema line, then stop it. */
async function startOnce(directory) {
  const env = { ...process.env, DATA_DIRECTORY: directory, PORT: '0', UMINION_LOGS_DB: path.join(directory, 'logs.sqlite'), JWT_SECRET: 'schema-test-only', UMINION_PUBLIC_SITE_URL: 'off' };
  execFileSync(process.execPath, [path.join(api, 'scripts', 'init-data.cjs')], { env, cwd: api, stdio: 'pipe' });
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(api, 'dist', 'server', 'index.js')], { env, cwd: api, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error(`API did not report its schema check:\n${output.slice(-2000)}`)); }, 60_000);
    const read = chunk => { output += chunk; if (/\[SCHEMA\] (OK|.*missing|.*Check failed)/.test(output)) { clearTimeout(timer); child.kill(); } };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('exit', () => { clearTimeout(timer); resolve(output); });
  });
}

test('a brand-new data folder gets every table and column', { timeout: 180_000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uminion-schema-new-'));
  try {
    await startOnce(directory);
    assert.deepEqual(gaps(directory), []);
  } finally { await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
});

test('an old data folder (before the later columns) gets every missing column', { timeout: 180_000 }, async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uminion-schema-old-'));
  try {
    // The tables as early volumes had them: UmiMatch before Quest 62 (no priority_image / area_lat / area_lng ...), users without
    // signed_up_at or phone, MemeBox posts without is_edited.
    const main = new Database(path.join(directory, 'database.sqlite'));
    main.exec(`
      CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE, password TEXT NOT NULL, email TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
      INSERT INTO users (id, username, password) VALUES (1, 'admin', 'x'), (2, 'two', 'x'), (9, 'nine', 'x'), (10, 'ten', 'x');
      CREATE TABLE UmiMatchProfiles (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL UNIQUE, bio TEXT, city TEXT, gender TEXT, interested_in TEXT,
        max_distance INTEGER, allow_anyone INTEGER, image1 TEXT, image2 TEXT, image3 TEXT, image4 TEXT, image5 TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        is_enrolled INTEGER DEFAULT 0, deleted_at TEXT);
      INSERT INTO UmiMatchProfiles (user_id, bio, city, is_enrolled) VALUES (2, 'hi', 'Town', 1); -- signed up (never-signed-up rows are removed on start, 13.041)
      CREATE TABLE UmiMatchSwipes (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, target_user_id INTEGER NOT NULL, action TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
      CREATE TABLE UmiMatchMessages (id INTEGER PRIMARY KEY AUTOINCREMENT, sender_id INTEGER NOT NULL, receiver_id INTEGER NOT NULL, content TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    `);
    main.close();
    await startOnce(directory);
    assert.deepEqual(gaps(directory), []);
    const check = new Database(path.join(directory, 'database.sqlite'), { readonly: true });
    try {
      assert.equal(check.prepare('SELECT bio FROM UmiMatchProfiles WHERE user_id = 2').get().bio, 'hi', 'old rows are kept');
      assert.equal(check.prepare('SELECT COUNT(*) AS n FROM users').get().n, 4);
    } finally { check.close(); }
  } finally { await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
});
