import Database from 'better-sqlite3';
import { Kysely, SqliteDialect } from 'kysely';
import { kyselyLogOption } from './lag-trace.js';
import { monitorQueryLog } from './monitor-db.js';
import path from 'path';
import fs from 'fs';
const migrationName = 'memebox-separated-v1';
const quote = (name) => `"${name.replace(/"/g, '""')}"`;
const schema = `
CREATE TABLE IF NOT EXISTS MemeImplementation001Posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, title TEXT NOT NULL,
  description TEXT, upvotes INTEGER NOT NULL DEFAULT 0, downvotes INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, is_edited INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS MemeImplementation001Images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES MemeImplementation001Posts(id) ON DELETE CASCADE,
  image_url TEXT NOT NULL, title TEXT, description TEXT,
  display_order INTEGER NOT NULL DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS MemeImplementation001Comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES MemeImplementation001Posts(id) ON DELETE CASCADE,
  user_id INTEGER, title TEXT, description TEXT, image_url TEXT,
  upvotes INTEGER NOT NULL DEFAULT 0, downvotes INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP, is_deleted INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS MemeImplementation001PostVotes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES MemeImplementation001Posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL, vote_type INTEGER NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(post_id, user_id)
);
CREATE TABLE IF NOT EXISTS MemeImplementation001CommentVotes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  comment_id INTEGER NOT NULL REFERENCES MemeImplementation001Comments(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL, vote_type INTEGER NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(comment_id, user_id)
);
CREATE TABLE IF NOT EXISTS MemeImplementation001Favorites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES MemeImplementation001Posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE(post_id, user_id)
);
`;
function separateAccountReferences(sql) {
    const users = '(?:"users"|`users`|\\[users\\]|users)';
    const actions = '(?:\\s+ON\\s+(?:DELETE|UPDATE)\\s+(?:CASCADE|RESTRICT|NO\\s+ACTION|SET\\s+(?:NULL|DEFAULT)))*';
    // SQLite cannot enforce a foreign key into an attached database. API ownership checks use accounts.users.
    return sql.replace(new RegExp(`,\\s*(?:CONSTRAINT\\s+\\S+\\s+)?FOREIGN\\s+KEY\\s*\\([^)]+\\)\\s*REFERENCES\\s+${users}\\s*\\([^)]+\\)${actions}`, 'gi'), '').replace(new RegExp(`\\s+REFERENCES\\s+${users}\\s*\\([^)]+\\)${actions}`, 'gi'), '');
}
/** Moves legacy tables, rather than retaining a second source of truth in the account database. */
export function migrateMemeDatabase(main, memePath) {
    const foreignKeys = main.pragma('foreign_keys', { simple: true });
    const journalMode = String(main.pragma('journal_mode', { simple: true }));
    const synchronous = main.pragma('synchronous', { simple: true });
    if (main.inTransaction)
        throw new Error('MemeBox migration must run before application transactions.');
    main.pragma('foreign_keys = OFF');
    // SQLite's super-journal makes the attached-file move atomic, including crash recovery.
    main.pragma('journal_mode = DELETE');
    main.pragma('synchronous = FULL');
    let attached = false;
    try {
        main.prepare('ATTACH DATABASE ? AS memebox_move').run(memePath);
        attached = true;
        main.pragma('memebox_move.journal_mode = DELETE');
        main.pragma('memebox_move.synchronous = FULL');
        main.transaction(() => {
            main.exec('CREATE TABLE IF NOT EXISTS memebox_move.MigrationHistory (name TEXT PRIMARY KEY, completed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)');
            const migrated = main.prepare('SELECT 1 FROM memebox_move.MigrationHistory WHERE name = ?').get(migrationName);
            const objects = main.prepare(`
        SELECT type, name, tbl_name, sql FROM main.sqlite_master
        WHERE substr(tbl_name, 1, 21) = 'MemeImplementation001'
        ORDER BY CASE type WHEN 'table' THEN 0 WHEN 'index' THEN 1 ELSE 2 END
      `).all();
            const tables = objects.filter(object => object.type === 'table');
            if (!migrated) {
                for (const table of tables) {
                    if (!table.sql)
                        throw new Error(`Missing schema for ${table.name}`);
                    const existing = main.prepare('SELECT 1 FROM memebox_move.sqlite_master WHERE type = ? AND name = ?').get('table', table.name);
                    if (existing)
                        throw new Error(`Refusing to overwrite untracked MemeBox table ${table.name}`);
                    const create = separateAccountReferences(table.sql).replace(/^CREATE TABLE\s+(?:IF NOT EXISTS\s+)?(?:"[^"]+"|`[^`]+`|\[[^\]]+\]|[^\s(]+)/i, `CREATE TABLE memebox_move.${quote(table.name)}`);
                    main.exec(create);
                    const references = main.prepare(`PRAGMA memebox_move.foreign_key_list(${quote(table.name)})`).all();
                    if (references.some(reference => reference.table.toLowerCase() === 'users')) {
                        throw new Error(`Unsupported cross-database user reference in ${table.name}`);
                    }
                    main.exec(`INSERT INTO memebox_move.${quote(table.name)} SELECT * FROM main.${quote(table.name)}`);
                }
                const hasSequence = main.prepare("SELECT 1 FROM main.sqlite_master WHERE name = 'sqlite_sequence'").get();
                if (hasSequence) {
                    for (const table of tables) {
                        const sequence = main.prepare('SELECT seq FROM main.sqlite_sequence WHERE name = ?').get(table.name);
                        if (sequence) {
                            main.prepare('DELETE FROM memebox_move.sqlite_sequence WHERE name = ?').run(table.name);
                            main.prepare('INSERT INTO memebox_move.sqlite_sequence(name, seq) VALUES (?, ?)').run(table.name, sequence.seq);
                        }
                    }
                }
                for (const object of objects.filter(object => object.type !== 'table' && object.sql)) {
                    main.exec(object.sql.replace(/^CREATE\s+(UNIQUE\s+)?(INDEX|TRIGGER|VIEW)\s+(?:IF NOT EXISTS\s+)?(?:"[^"]+"|`[^`]+`|\[[^\]]+\]|[^\s(]+)/i, (_match, unique = '', type) => `CREATE ${unique}${type} memebox_move.${quote(object.name)}`));
                }
                main.prepare('INSERT INTO memebox_move.MigrationHistory(name) VALUES (?)').run(migrationName);
            }
            // A completed marker deliberately prevents old startup scripts/backups resurrecting deleted memes.
            for (const table of tables.reverse())
                main.exec(`DROP TABLE main.${quote(table.name)}`);
        }).immediate();
    }
    finally {
        if (attached)
            main.exec('DETACH DATABASE memebox_move');
        main.pragma(`journal_mode = ${journalMode}`);
        main.pragma(`synchronous = ${synchronous}`);
        main.pragma(`foreign_keys = ${foreignKeys ? 'ON' : 'OFF'}`);
    }
}
/**
 * README 13.045 (found by the big MemeBox upload test): some memebox.sqlite files (production's included, judging by the preview's
 * copy) were made from a full copy of the old account database. Their MemeBox tables still say "user_id REFERENCES users(id)",
 * which points at a stale `users` table INSIDE memebox.sqlite (22 people). With foreign keys on, every member who is not one
 * of those 22 got "FOREIGN KEY constraint failed" when posting, commenting, voting or favoriting.
 * This rebuilds only the MemeImplementation001* tables that still have such a reference, with SQLite's documented steps
 * (new table without the user reference → copy every row → drop → rename), keeping ids, the next-id counter, indexes and triggers.
 * A full copy of the file is written to DATA_DIRECTORY/backups first. Runs once: afterwards no table has the reference.
 */
export function dropStaleUserReferences(sqlite, memePath) {
    const tables = sqlite.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND substr(name, 1, 21) = 'MemeImplementation001'").all()
        .filter(table => sqlite.prepare(`PRAGMA foreign_key_list(${quote(table.name)})`).all().some(ref => ref.table.toLowerCase() === 'users'));
    if (!tables.length)
        return [];
    const backups = path.join(path.dirname(memePath), 'backups');
    fs.mkdirSync(backups, { recursive: true });
    const backupFile = path.join(backups, `memebox.before-13045-user-references-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`);
    sqlite.prepare('VACUUM INTO ?').run(backupFile);
    const foreignKeys = sqlite.pragma('foreign_keys', { simple: true });
    sqlite.pragma('foreign_keys = OFF');
    sqlite.pragma('legacy_alter_table = ON'); // rename without rewriting/checking other tables' text (they keep their own references)
    try {
        sqlite.transaction(() => {
            for (const table of tables) {
                const extras = sqlite.prepare("SELECT sql FROM sqlite_master WHERE tbl_name = ? AND type IN ('index', 'trigger') AND sql IS NOT NULL").all(table.name);
                const sequence = sqlite.prepare("SELECT seq FROM sqlite_sequence WHERE name = ?").get(table.name);
                const before = sqlite.prepare(`SELECT COUNT(*) AS n FROM ${quote(table.name)}`).get().n;
                const temp = `${table.name}__13045`;
                sqlite.exec(separateAccountReferences(table.sql).replace(/^CREATE TABLE\s+(?:IF NOT EXISTS\s+)?(?:"[^"]+"|`[^`]+`|\[[^\]]+\]|[^\s(]+)/i, `CREATE TABLE ${quote(temp)}`));
                if (sqlite.prepare(`PRAGMA foreign_key_list(${quote(temp)})`).all().some(ref => ref.table.toLowerCase() === 'users')) {
                    throw new Error(`Could not remove the users reference from ${table.name}`);
                }
                sqlite.exec(`INSERT INTO ${quote(temp)} SELECT * FROM ${quote(table.name)}`);
                sqlite.exec(`DROP TABLE ${quote(table.name)}`);
                sqlite.exec(`ALTER TABLE ${quote(temp)} RENAME TO ${quote(table.name)}`);
                for (const extra of extras)
                    sqlite.exec(extra.sql);
                if (sequence) {
                    sqlite.prepare('DELETE FROM sqlite_sequence WHERE name = ?').run(table.name);
                    sqlite.prepare('INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)').run(table.name, sequence.seq);
                }
                const after = sqlite.prepare(`SELECT COUNT(*) AS n FROM ${quote(table.name)}`).get().n;
                if (after !== before)
                    throw new Error(`Row count changed in ${table.name} (${before} → ${after})`);
            }
            const broken = sqlite.prepare('PRAGMA foreign_key_check').all();
            if (broken.some(row => row.table.startsWith('MemeImplementation001')))
                throw new Error('MemeBox links broken after the rebuild');
        }).immediate();
    }
    finally {
        sqlite.pragma('legacy_alter_table = OFF');
        sqlite.pragma(`foreign_keys = ${foreignKeys ? 'ON' : 'OFF'}`);
    }
    console.log(`[MEMEBOX] Removed the stale users reference from ${tables.length} table(s): ${tables.map(t => t.name).join(', ')}. Backup: ${backupFile}`);
    return tables.map(t => t.name);
}
export let memeDb;
export function initializeMemeDatabase(main, mainPath) {
    if (memeDb)
        return;
    const memePath = path.join(path.dirname(mainPath), 'memebox.sqlite');
    migrateMemeDatabase(main, memePath);
    const sqlite = new Database(memePath);
    try {
        sqlite.exec(schema);
        const columns = sqlite.prepare('PRAGMA table_info(MemeImplementation001Posts)').all();
        if (!columns.some(column => column.name === 'is_edited')) {
            sqlite.exec('ALTER TABLE MemeImplementation001Posts ADD COLUMN is_edited INTEGER NOT NULL DEFAULT 0');
        }
        // 13.059 (Salem B.2.5): MemeBox follows the 5 / 10 / 30 rule; "an automatic report was already sent".
        if (!columns.some(column => column.name === 'auto_reported')) {
            sqlite.exec('ALTER TABLE MemeImplementation001Posts ADD COLUMN auto_reported INTEGER NOT NULL DEFAULT 0');
        }
        dropStaleUserReferences(sqlite, memePath); // 13.045: new members could not post/comment/vote (see the function)
        // 13.046 (Salem): views per post per day (counts only, never who), and user 3's big uploads waiting to be posted 20 at a time.
        sqlite.exec(`
      CREATE TABLE IF NOT EXISTS MemeBoxPostViews (post_id INTEGER NOT NULL, day TEXT NOT NULL, views INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (post_id, day));
      CREATE INDEX IF NOT EXISTS memebox_views_day ON MemeBoxPostViews(day);
      CREATE TABLE IF NOT EXISTS MemeBoxPostQueue (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, title TEXT NOT NULL,
        description TEXT, images TEXT NOT NULL, publish_at INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        post_id INTEGER, published_at INTEGER, error TEXT);
      CREATE INDEX IF NOT EXISTS memebox_queue_due ON MemeBoxPostQueue(post_id, publish_at);
    `);
        // Legacy volumes had no foreign keys: keep their schema/data, but still cascade future deletions.
        sqlite.exec(`
      CREATE TRIGGER IF NOT EXISTS memebox_delete_post AFTER DELETE ON MemeImplementation001Posts BEGIN
        DELETE FROM MemeImplementation001Images WHERE post_id = OLD.id;
        DELETE FROM MemeImplementation001Comments WHERE post_id = OLD.id;
        DELETE FROM MemeImplementation001PostVotes WHERE post_id = OLD.id;
        DELETE FROM MemeImplementation001Favorites WHERE post_id = OLD.id;
      END;
      CREATE TRIGGER IF NOT EXISTS memebox_delete_comment AFTER DELETE ON MemeImplementation001Comments BEGIN
        DELETE FROM MemeImplementation001CommentVotes WHERE comment_id = OLD.id;
      END;
    `);
        sqlite.pragma('foreign_keys = ON');
        // Quest 7 (2026-12-12): WAL + NORMAL sync (crash-safe in WAL) + wait instead of failing when the file is busy.
        sqlite.pragma('journal_mode = WAL');
        sqlite.pragma('synchronous = NORMAL');
        sqlite.pragma('busy_timeout = 5000');
        sqlite.prepare('ATTACH DATABASE ? AS accounts').run(mainPath);
        memeDb = new Kysely({ dialect: new SqliteDialect({ database: sqlite }), log: monitorQueryLog('memebox', kyselyLogOption('memebox')) }); // 13.044: timed for site health
    }
    catch (error) {
        sqlite.close();
        throw error;
    }
}
//# sourceMappingURL=meme-db.js.map