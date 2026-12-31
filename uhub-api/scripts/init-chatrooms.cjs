// README 22.082 (Salem, 2026-12-30): the tables of the uHome-Hub chatrooms #01–#30 upgrade, called by init-sweep-batches.cjs at every
// start. Everything here is "add only when missing"; the two one-time jobs are guarded by rows in ChatInitMarkers, so they never run again:
//   chat-archive-blobs-v1    the old archive (one JSON blob per room per day, members shown as "Anonymous") copied into ChatArchiveMessages,
//                            one row per message, with each member's name looked up again (anonymous posts stay anonymous)
//   chatroom-backgrounds-v1  Salem I.6 BigExtra: every Sister Union store's product pictures (the Mountain button's stores #01–#30) become
//                            that page's chat background list ("Background image 1"), shown as one picture over the whole window. Pictures
//                            user id 1 removes later in the Admin Hub stay removed: this never fills them in again.
//
// Undo: older code ignores these tables and columns. To run a one-time job again, delete its row from ChatInitMarkers.
'use strict';

const PAGE_NAMES = [
  'SisterUnion001NewEngland', 'SisterUnion002CentralEastCoast', 'SisterUnion003SouthEast', 'SisterUnion004TheGreatLakesAndAppalachia',
  'SisterUnion005CentralSouth', 'SisterUnion006CentralNorth', 'SisterUnion007SouthWest', 'SisterUnion008NorthWest', 'SisterUnion009International',
  'SisterUnion010TheGreatHall', 'SisterUnion011WaterFall', 'SisterUnion012UnionEvent', 'SisterUnion013UnionSupport', 'SisterUnion014UnionNews',
  'SisterUnion015UnionRadio', 'SisterUnion016UnionDrive', 'SisterUnion017UnionArchiveAndEducation', 'SisterUnion018UnionTech',
  'SisterUnion019UnionPolitic', 'SisterUnion020UnionSAM', 'SisterUnion021UnionUkraineAndTheCrystalPalace', 'SisterUnion022FestyLove',
  'SisterUnion023UnionLegal', 'SisterUnion024UnionMarket', 'SisterUnion025UnionArena', 'SisterUnion026UnionTradeEnergyAndCommunityWIFI',
  'SisterUnion027Secret027', 'SisterUnion028Sports', 'SisterUnion029WheelsVehiclesAndeMods', 'SisterUnion030HousingAndHealthcare',
];
const BACKGROUNDS_PER_PAGE = 200;

// Same rule as server/chat-days.ts pageTimeZone (Salem E).
function pageTimeZone(page) {
  if (page === 5 || page === 6) return 'America/Chicago';
  if (page === 7) return 'America/Denver';
  if (page === 8) return 'America/Los_Angeles';
  return 'America/New_York';
}
function roomTimeZone(room) {
  const match = /^SisterUnion(\d{3})/.exec(String(room || ''));
  return pageTimeZone(match ? Number(match[1]) : 0);
}
function localDay(timestamp, timeZone) {
  const text = String(timestamp || '');
  const date = new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(text) ? `${text.replace(' ', 'T')}Z` : text);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

module.exports = function initChatrooms(db, { tableExists, columnsOf, addColumn }) {
  db.exec(`CREATE TABLE IF NOT EXISTS ChatInitMarkers (name TEXT PRIMARY KEY, done_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
  const done = name => !!db.prepare('SELECT name FROM ChatInitMarkers WHERE name = ?').get(name);
  const markDone = name => db.prepare('INSERT OR IGNORE INTO ChatInitMarkers (name) VALUES (?)').run(name);

  db.transaction(() => {
    // C, D, G: earlier days, one row per message (paged 50 at a time), the writer's name kept.
    db.exec(`CREATE TABLE IF NOT EXISTS ChatArchiveMessages (
      id INTEGER PRIMARY KEY AUTOINCREMENT, original_id INTEGER, room TEXT NOT NULL, user_id INTEGER, username TEXT, content TEXT NOT NULL,
      is_anonymous INTEGER NOT NULL DEFAULT 0, anonymous_username TEXT, timestamp TEXT, reply_to_id INTEGER,
      upvotes INTEGER NOT NULL DEFAULT 0, downvotes INTEGER NOT NULL DEFAULT 0, motion_number INTEGER, motion_title TEXT, local_day TEXT,
      archived_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
    db.exec('CREATE INDEX IF NOT EXISTS ChatArchiveMessages_room ON ChatArchiveMessages(room, id)');
    db.exec('CREATE INDEX IF NOT EXISTS ChatArchiveMessages_original ON ChatArchiveMessages(original_id)');
    // H: a motion's chat message carries its number and title.
    addColumn('messages', 'motion_number', 'INTEGER');
    addColumn('messages', 'motion_title', 'TEXT');
    if (tableExists('messages')) {
      db.exec('CREATE INDEX IF NOT EXISTS messages_room_time ON messages(room, timestamp)');
    }
    // F: when each member last opened each page's chat. At most 30 rows per member, replaced in place (never grows per message).
    db.exec(`CREATE TABLE IF NOT EXISTS ChatPageReads (
      user_id INTEGER NOT NULL, page INTEGER NOT NULL, read_at TEXT NOT NULL, PRIMARY KEY (user_id, page))`);
    // H: motions in chatroom 7, their second + third, and one vote row per member per motion.
    db.exec(`CREATE TABLE IF NOT EXISTS ChatMotions (
      id INTEGER PRIMARY KEY AUTOINCREMENT, number INTEGER NOT NULL UNIQUE, page INTEGER NOT NULL, cycle TEXT NOT NULL, user_id INTEGER NOT NULL,
      title TEXT NOT NULL, body TEXT NOT NULL, message_id INTEGER, created_at TEXT NOT NULL,
      seconded_by INTEGER, seconded_at TEXT, thirded_by INTEGER, thirded_at TEXT,
      status TEXT NOT NULL DEFAULT 'table' CHECK (status IN ('table', 'vote', 'closed')),
      result TEXT CHECK (result IS NULL OR result IN ('passed', 'failed', 'not-seconded')),
      yes_votes INTEGER NOT NULL DEFAULT 0, no_votes INTEGER NOT NULL DEFAULT 0, closed_at TEXT)`);
    db.exec('CREATE INDEX IF NOT EXISTS ChatMotions_page_cycle ON ChatMotions(page, cycle, status)');
    db.exec(`CREATE TABLE IF NOT EXISTS ChatMotionVotes (
      id INTEGER PRIMARY KEY AUTOINCREMENT, motion_id INTEGER NOT NULL, user_id INTEGER NOT NULL, vote INTEGER NOT NULL CHECK (vote IN (1, -1)),
      updated_at TEXT NOT NULL, UNIQUE (motion_id, user_id))`);
    // I.6: each page's chat title, room titles and background pictures (user id 1, Admin Hub → Chatrooms).
    db.exec(`CREATE TABLE IF NOT EXISTS ChatroomLooks (
      page INTEGER PRIMARY KEY CHECK (page BETWEEN 1 AND 30), title TEXT, room_titles TEXT, bg1 TEXT, bg2 TEXT, bg3 TEXT, bg4 TEXT,
      merge_mode TEXT NOT NULL DEFAULT 'none' CHECK (merge_mode IN ('none', 'all', '1and3')), updated_at TEXT, updated_by INTEGER)`);
  })();

  // F: the old green-dot table was written once per member per message and never cleared (22.082 replaced it with ChatPageReads).
  // Emptied at every start; nothing writes to it any more.
  if (tableExists('chatroom_unread_status')) {
    const cleared = db.prepare('DELETE FROM chatroom_unread_status').run().changes;
    if (cleared) console.log(`[init] 22.082: ${cleared} old green-dot row(s) removed (chatroom_unread_status).`);
  }
  // F: reads of accounts that are gone are removed, so the table only holds real members.
  if (tableExists('users')) db.prepare('DELETE FROM ChatPageReads WHERE user_id NOT IN (SELECT id FROM users)').run();

  if (!done('chat-archive-blobs-v1')) copyOldArchive(db, tableExists, columnsOf);
  markDone('chat-archive-blobs-v1');
  if (!done('chatroom-backgrounds-v1')) fillBackgroundsFromStores(db, tableExists, columnsOf);
  markDone('chatroom-backgrounds-v1');
  // 22.083 (MiiiiniPatchUpdate): the third batch's tables (pictures, threads, previews, follows, safety, appeals, invites).
  require('./init-chat-extras.cjs')(db, { tableExists, columnsOf, addColumn });
};

function copyOldArchive(db, tableExists, columnsOf) {
  if (!tableExists('chat_message_archives')) return;
  const blobs = db.prepare('SELECT id, room, archived_messages, archived_at FROM chat_message_archives ORDER BY archived_at, id').all();
  if (!blobs.length) return;
  const names = new Map();
  const usersHave = tableExists('users') && columnsOf('users').includes('username');
  const nameOf = id => {
    if (!usersHave || !id) return null;
    if (!names.has(id)) names.set(id, db.prepare('SELECT username FROM users WHERE id = ?').get(id)?.username || null);
    return names.get(id);
  };
  const insert = db.prepare(`INSERT INTO ChatArchiveMessages (original_id, room, user_id, username, content, is_anonymous, anonymous_username,
    timestamp, reply_to_id, upvotes, downvotes, local_day, archived_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  let copied = 0;
  db.transaction(() => {
    for (const blob of blobs) {
      let rows = [];
      try { rows = JSON.parse(blob.archived_messages); } catch { rows = []; }
      if (!Array.isArray(rows)) continue;
      rows.sort((a, b) => (Number(a?.id) || 0) - (Number(b?.id) || 0));
      for (const row of rows) {
        if (!row || typeof row.content !== 'string') continue;
        const anonymous = Number(row.is_anonymous) === 1 || row.is_anonymous === true || !row.user_id;
        insert.run(Number(row.id) || null, row.room || blob.room, row.user_id ?? null, anonymous ? null : nameOf(row.user_id),
          row.content, anonymous ? 1 : 0, anonymous ? (row.anonymous_username || 'Anonymous') : null, row.timestamp || blob.archived_at,
          row.reply_to_id ?? null, Number(row.upvotes) || 0, Number(row.downvotes) || 0, localDay(row.timestamp || blob.archived_at, roomTimeZone(row.room || blob.room)),
          blob.archived_at);
        copied += 1;
      }
    }
  })();
  console.log(`[init] 22.082: ${copied} archived chat message(s) copied with names into ChatArchiveMessages (old table kept).`);
}

function fillBackgroundsFromStores(db, tableExists, columnsOf) {
  const table = 'MainHubUpgradeV001ForProducts';
  if (!tableExists(table)) return;
  const cols = columnsOf(table);
  if (!cols.includes('store_id') || !cols.includes('image_url')) return;
  const trash = cols.includes('is_in_trash') ? 'AND coalesce(is_in_trash, 0) = 0' : '';
  const order = cols.includes('created_at') ? 'ORDER BY created_at DESC, id DESC' : 'ORDER BY id DESC';
  const pick = db.prepare(`SELECT image_url FROM ${table} WHERE store_id = ? AND image_url IS NOT NULL AND trim(image_url) != '' ${trash} ${order}`);
  const existing = db.prepare('SELECT bg1 FROM ChatroomLooks WHERE page = ?');
  const save = db.prepare(`INSERT INTO ChatroomLooks (page, bg1, merge_mode, updated_at, updated_by) VALUES (?, ?, 'all', ?, NULL)
    ON CONFLICT(page) DO UPDATE SET bg1 = excluded.bg1, merge_mode = 'all', updated_at = excluded.updated_at`);
  let pages = 0;
  let pictures = 0;
  db.transaction(() => {
    for (let page = 1; page <= PAGE_NAMES.length; page++) {
      const current = existing.get(page);
      let list = [];
      try { list = JSON.parse(current?.bg1 || '[]'); } catch { list = []; }
      if (Array.isArray(list) && list.length) continue; // user id 1 already chose pictures for this page
      const seen = new Set();
      const urls = [];
      for (const row of pick.all(page)) {
        const url = String(row.image_url).trim();
        if (!url.startsWith('/') || url.includes('..') || seen.has(url)) continue;
        seen.add(url);
        urls.push(url);
        if (urls.length >= BACKGROUNDS_PER_PAGE) break;
      }
      if (!urls.length) continue;
      save.run(page, JSON.stringify(urls), new Date().toISOString());
      pages += 1;
      pictures += urls.length;
    }
  })();
  console.log(`[init] 22.082: chat backgrounds filled once from the stores: ${pictures} picture(s) on ${pages} page(s).`);
}

module.exports.PAGE_NAMES = PAGE_NAMES;
