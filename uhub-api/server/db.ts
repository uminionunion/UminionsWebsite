
import { Kysely, SqliteDialect } from 'kysely';
import Database from 'better-sqlite3';
import type { DB } from './db-types.js';
import path from 'path';
import fs from 'fs';
import { initializeMemeDatabase } from './meme-db.js';
import { initializeUnionNewsArchive, addUnionNewsImage } from './union-news-archive.js';
import { kyselyLogOption } from './lag-trace.js';
import { monitorQueryLog } from './monitor-db.js';

const dataDir = process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'database.sqlite');

const sqliteDb = new Database(dbPath);
// Quest 7 (2026-12-12): WAL lets reads continue while a write happens and makes writes cheaper;
// synchronous=NORMAL is the recommended (still crash-safe) setting for WAL. busy_timeout waits instead of failing.
sqliteDb.pragma('journal_mode = WAL');
sqliteDb.pragma('synchronous = NORMAL');
sqliteDb.pragma('busy_timeout = 5000');
initializeMemeDatabase(sqliteDb, dbPath);
initializeUnionNewsArchive(sqliteDb);

export const insertUnionNewsImage = (image: Parameters<typeof addUnionNewsImage>[1]) => addUnionNewsImage(sqliteDb, image);

export const db = new Kysely<DB>({
  dialect: new SqliteDialect({
    database: sqliteDb,
  }),
  // Quest 6 (2026-12-12): log only errors, not every query (printing each query slowed the API).
  // The preview-only lag tracker (Quest 39) still records slow queries.
  // 13.044: every query is also timed for the site-health Databases page (monitor-db.ts); errors are still printed.
  log: monitorQueryLog('database', kyselyLogOption('database', ['error'])),
});
