// README 13.045: memebox.sqlite files made from a copy of the old account database kept "user_id REFERENCES users(id)" (a stale
// users table inside memebox.sqlite), so new members could not post, comment, vote or favorite. dropStaleUserReferences removes
// only that reference, keeps every row, id, next-id counter, index, trigger and the links between MemeBox tables, and writes a backup.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'memebox-repair-'));
process.env.UMINION_LOGS_DB = path.join(directory, 'logs.sqlite');
const { dropStaleUserReferences } = await import('../dist/server/meme-db.js');

test('13.045: stale users references are removed from MemeBox tables, nothing else changes', () => {
  const file = path.join(directory, 'memebox.sqlite');
  const db = new Database(file);
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT);
    INSERT INTO users (id, username) VALUES (1, 'old');
    CREATE TABLE MemeImplementation001Posts (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, title TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE);
    CREATE TABLE MemeImplementation001Images (id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER NOT NULL, image_url TEXT NOT NULL,
      FOREIGN KEY (post_id) REFERENCES MemeImplementation001Posts(id) ON DELETE CASCADE);
    CREATE TABLE MemeImplementation001Favorites (id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER NOT NULL, user_id INTEGER NOT NULL,
      FOREIGN KEY (post_id) REFERENCES MemeImplementation001Posts(id) ON DELETE CASCADE, FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE, UNIQUE(post_id, user_id));
    CREATE INDEX idx_posts_user ON MemeImplementation001Posts(user_id);
    CREATE TRIGGER memebox_delete_post AFTER DELETE ON MemeImplementation001Posts BEGIN DELETE FROM MemeImplementation001Images WHERE post_id = OLD.id; END;
    INSERT INTO MemeImplementation001Posts (id, user_id, title) VALUES (5, 1, 'kept'), (9, 1, 'also kept');
    DELETE FROM MemeImplementation001Posts WHERE id = 9;
    INSERT INTO MemeImplementation001Images (post_id, image_url) VALUES (5, '/a.jpg');
    INSERT INTO MemeImplementation001Favorites (post_id, user_id) VALUES (5, 1);
  `);
  db.pragma('foreign_keys = ON');
  assert.throws(() => db.prepare("INSERT INTO MemeImplementation001Posts (user_id, title) VALUES (500, 'new member')").run(), /FOREIGN KEY/);

  const fixed = dropStaleUserReferences(db, file);
  assert.deepEqual(fixed.sort(), ['MemeImplementation001Favorites', 'MemeImplementation001Posts']);
  const links = name => db.prepare(`PRAGMA foreign_key_list("${name}")`).all().map(row => row.table);
  assert.deepEqual(links('MemeImplementation001Posts'), []);
  assert.deepEqual(links('MemeImplementation001Favorites'), ['MemeImplementation001Posts']);
  assert.deepEqual(links('MemeImplementation001Images'), ['MemeImplementation001Posts']);
  assert.equal(db.prepare("SELECT title FROM MemeImplementation001Posts WHERE id = 5").get().title, 'kept');
  assert.equal(db.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'MemeImplementation001Posts'").get().seq, 9, 'deleted ids are not reused');
  assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'idx_posts_user'").get(), 'index kept');
  assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'memebox_delete_post'").get(), 'trigger kept');
  assert.equal(db.pragma('foreign_keys', { simple: true }), 1, 'foreign keys back on');

  const id = Number(db.prepare("INSERT INTO MemeImplementation001Posts (user_id, title) VALUES (500, 'new member')").run().lastInsertRowid);
  assert.equal(id, 10);
  db.prepare("INSERT INTO MemeImplementation001Favorites (post_id, user_id) VALUES (?, 500)").run(id);
  assert.throws(() => db.prepare("INSERT INTO MemeImplementation001Images (post_id, image_url) VALUES (999, '/x.jpg')").run(), /FOREIGN KEY/, 'MemeBox links still checked');
  db.prepare('DELETE FROM MemeImplementation001Posts WHERE id = 5').run();
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM MemeImplementation001Images').get().n, 0, 'delete still cascades');

  const backups = fs.readdirSync(path.join(directory, 'backups'));
  assert.equal(backups.filter(name => name.startsWith('memebox.before-13045-user-references-')).length, 1, 'backup written first');
  assert.deepEqual(dropStaleUserReferences(db, file), [], 'second run does nothing');
  db.close();
});
