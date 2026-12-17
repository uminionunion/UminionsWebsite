// README 22.002 (security sweep, 2026-12-16): every table and column added by the security sweep and the batches after it
// (README section 22) lives in this ONE file, called by init-data.cjs at every start after init-v306.cjs. Everything here is
// "add only when missing", so running it again is harmless.
//
// Undo: older code ignores the new columns; a new table can be dropped by hand (sqlite-web or the sqlite3 shell).
'use strict';
const fs = require('fs');
const path = require('path');

module.exports = function initSweepBatches(db, dataDir) {
  const columnsOf = table => db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
  const tableExists = table => !!db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
  const addColumn = (table, column, definition) => {
    if (!tableExists(table)) return;
    if (!columnsOf(table).includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  };

  db.transaction(() => {
    // 22.003 (Quest 30): a room maker who bans the writer of a "Post Anonymously?" message never learns who it was.
    addColumn('user_chatroom_bans', 'banned_anonymously', 'INTEGER NOT NULL DEFAULT 0');
    // 22.029 (Salem): which button made a Share-A-Thought. 'frontpage' = the big platinum record button at the top of the phone layout.
    addColumn('UserBroadcastEpisodes', 'posted_from', 'TEXT');
  })();

  // 22.011 (Quest 82, the LAST UnionRadio quest): the preview-only "legacy" test entries (Quest 78) are removed for good: their rows,
  // everything that points at them, their copied files (uploads/legacy-unionradio) and then the `legacy` column itself. Production
  // never had any; the start log says how many were found ("0 legacy rows" in production), which is the production check.
  removeLegacyRadio(db, dataDir, tableExists, columnsOf);
};

function removeLegacyRadio(db, dataDir, tableExists, columnsOf) {
  const hasEpisodes = tableExists('UserBroadcastEpisodes') && columnsOf('UserBroadcastEpisodes').includes('legacy');
  const hasBroadcasts = tableExists('UserBroadcasts') && columnsOf('UserBroadcasts').includes('legacy');
  if (!hasEpisodes && !hasBroadcasts) return;
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map(r => r.name);
  const pointing = column => tables.filter(t => !['UserBroadcastEpisodes', 'UserBroadcasts'].includes(t) && columnsOf(t).includes(column));
  let episodes = 0;
  let broadcasts = 0;
  db.transaction(() => {
    if (hasEpisodes) {
      const ids = db.prepare('SELECT id FROM UserBroadcastEpisodes WHERE legacy = 1').all().map(r => r.id);
      for (const table of pointing('episode_id')) {
        const remove = db.prepare(`DELETE FROM ${table} WHERE episode_id = ?`);
        ids.forEach(id => remove.run(id));
      }
      episodes = db.prepare('DELETE FROM UserBroadcastEpisodes WHERE legacy = 1').run().changes;
    }
    if (hasBroadcasts) {
      const ids = db.prepare('SELECT id FROM UserBroadcasts WHERE legacy = 1').all().map(r => r.id);
      for (const table of pointing('broadcast_id')) {
        const remove = db.prepare(`DELETE FROM ${table} WHERE broadcast_id = ?`);
        ids.forEach(id => remove.run(id));
      }
      broadcasts = db.prepare('DELETE FROM UserBroadcasts WHERE legacy = 1').run().changes;
    }
    if (hasEpisodes) db.exec('ALTER TABLE UserBroadcastEpisodes DROP COLUMN legacy');
    if (hasBroadcasts) db.exec('ALTER TABLE UserBroadcasts DROP COLUMN legacy');
  })();
  let files = 0;
  const folder = path.join(dataDir || '', 'uploads', 'legacy-unionradio');
  if (dataDir && fs.existsSync(folder)) {
    files = fs.readdirSync(folder).length;
    fs.rmSync(folder, { recursive: true, force: true });
  }
  console.log(`[INIT] 22.011 (Quest 82): removed ${episodes} legacy episode row(s), ${broadcasts} legacy broadcast row(s) and ${files} legacy file(s); the legacy column is gone.`);
}
