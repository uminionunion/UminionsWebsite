// README 22.083 (MiiiiniPatchUpdate, Salem 2026-12-31): the tables and columns of the chatrooms' third batch, called at the end of
// init-chatrooms.cjs at every start. Everything is "add only when missing", so running it twice changes nothing. Full guide: README section 32.
//   messages / ChatArchiveMessages   + picture_url (one picture per message), thread_parent_id (side threads), system_kind ('roll' | 'flip':
//                                    lines the server makes, nobody can fake them), preview_url (the link a safe preview was made for)
//   ChatroomLooks.room_descriptions  each of the 7 rooms' own description on each page (Admin Hub → 💬 Chatrooms), like room_titles
//   ChatRoomFollows                  who follows which room, and when they were last told ("12 new messages in #28 Sports, Chatroom 1")
//   ChatPictures                     a picture uploaded for one chat message (used once, within an hour, by the member who sent it)
//   LinkPreviews                     one safe preview per web address (title + a small picture saved here), fetched once
//   ChatRaidLocks                    a room switched to members-only for 15 minutes or 3 hours (user id 1, Admin Hub → 🛡 Chat safety)
//   ChatHoldWords, ChatHeldMessages  words that hold a message for user id 1's look instead of showing it; the held messages
//   ChatDownvoteLog                  one row per voter + person + day: the pile-on limit (10 thumbs-down a day on the same person)
//   ChatDailyStats                   counts only, per room per day (messages, hours, guests, pictures, time to first messages): the
//                                    Traffic window's Chat page. Kept 400 days; it never holds what anyone wrote.
//   reports.reason_kind              the one-tap reason (spam, hate, scam, personal-info, other)
//   users.permabanned_at, users.ban_appeal_blocked, BanAppeals       one appeal per ban (README 32.11)
//   user_chatrooms.is_private, user_chatroom_members, ChatroomInvites member-made rooms that only invited friends can open
//   PushPreferences.chat_mentions, .chat_follows                     two more phone switches
//   ChatReplyTokens                  a one-use key inside a reply notification, so "Reply" on the phone can answer without opening the app
// Undo: older code ignores these tables and columns.
'use strict';

module.exports = function initChatExtras(db, { tableExists, addColumn }) {
  db.transaction(() => {
    for (const table of ['messages', 'ChatArchiveMessages']) {
      if (!tableExists(table)) continue;
      addColumn(table, 'picture_url', 'TEXT');
      addColumn(table, 'thread_parent_id', 'INTEGER');
      addColumn(table, 'system_kind', 'TEXT');
      addColumn(table, 'preview_url', 'TEXT');
    }
    if (tableExists('messages')) db.exec('CREATE INDEX IF NOT EXISTS messages_thread ON messages(thread_parent_id)');
    if (tableExists('ChatroomLooks')) addColumn('ChatroomLooks', 'room_descriptions', 'TEXT');

    db.exec(`CREATE TABLE IF NOT EXISTS ChatRoomFollows (
      user_id INTEGER NOT NULL, room TEXT NOT NULL, created_at TEXT NOT NULL, notified_at TEXT, mailed_at TEXT, PRIMARY KEY (user_id, room))`);
    db.exec('CREATE INDEX IF NOT EXISTS ChatRoomFollows_room ON ChatRoomFollows(room)');
    db.exec(`CREATE TABLE IF NOT EXISTS ChatPictures (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, file_name TEXT NOT NULL, created_at TEXT NOT NULL, used_at TEXT)`);
    db.exec(`CREATE TABLE IF NOT EXISTS LinkPreviews (
      url TEXT PRIMARY KEY, title TEXT, site TEXT, image_file TEXT, status TEXT NOT NULL DEFAULT 'ok', fetched_at TEXT NOT NULL)`);
    db.exec(`CREATE TABLE IF NOT EXISTS ChatRaidLocks (room TEXT PRIMARY KEY, until TEXT NOT NULL, set_by INTEGER, set_at TEXT NOT NULL)`);
    db.exec(`CREATE TABLE IF NOT EXISTS ChatHoldWords (word TEXT PRIMARY KEY, added_by INTEGER, added_at TEXT NOT NULL)`);
    db.exec(`CREATE TABLE IF NOT EXISTS ChatHeldMessages (
      id INTEGER PRIMARY KEY AUTOINCREMENT, room TEXT NOT NULL, user_id INTEGER, is_anonymous INTEGER NOT NULL DEFAULT 0, anonymous_username TEXT,
      content TEXT NOT NULL, picture_url TEXT, reply_to_id INTEGER, thread_parent_id INTEGER, word TEXT, created_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'held' CHECK (status IN ('held', 'released', 'deleted')), handled_by INTEGER, handled_at TEXT)`);
    db.exec(`CREATE TABLE IF NOT EXISTS ChatDownvoteLog (
      voter_id INTEGER NOT NULL, target_key TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (voter_id, target_key, day))`);
    db.exec(`CREATE TABLE IF NOT EXISTS ChatDailyStats (
      room TEXT NOT NULL, day TEXT NOT NULL, messages INTEGER NOT NULL DEFAULT 0, guest_messages INTEGER NOT NULL DEFAULT 0,
      pictures INTEGER NOT NULL DEFAULT 0, hours TEXT NOT NULL DEFAULT '[]', first_ms_total INTEGER NOT NULL DEFAULT 0,
      first_ms_count INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (room, day))`);

    if (tableExists('reports')) addColumn('reports', 'reason_kind', 'TEXT');
    if (tableExists('users')) {
      addColumn('users', 'permabanned_at', 'TEXT');
      addColumn('users', 'ban_appeal_blocked', 'INTEGER NOT NULL DEFAULT 0');
    }
    db.exec(`CREATE TABLE IF NOT EXISTS BanAppeals (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, ban_key TEXT NOT NULL, message TEXT NOT NULL, created_at TEXT NOT NULL,
      replies TEXT DEFAULT '[]', status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'unbanned', 'kept')),
      handled_by INTEGER, handled_at TEXT, UNIQUE (user_id, ban_key))`);

    if (tableExists('user_chatrooms')) addColumn('user_chatrooms', 'is_private', 'INTEGER NOT NULL DEFAULT 0');
    db.exec(`CREATE TABLE IF NOT EXISTS user_chatroom_members (room_id INTEGER NOT NULL, user_id INTEGER NOT NULL, added_at TEXT NOT NULL,
      invite_token TEXT, PRIMARY KEY (room_id, user_id))`);
    db.exec(`CREATE TABLE IF NOT EXISTS ChatroomInvites (
      token TEXT PRIMARY KEY, room_id INTEGER NOT NULL, created_by INTEGER NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL,
      uses INTEGER NOT NULL DEFAULT 0, revoked_at TEXT)`);

    if (tableExists('PushPreferences')) {
      addColumn('PushPreferences', 'chat_mentions', 'INTEGER NOT NULL DEFAULT 1');
      addColumn('PushPreferences', 'chat_follows', 'INTEGER NOT NULL DEFAULT 1');
    }
    db.exec(`CREATE TABLE IF NOT EXISTS ChatReplyTokens (
      token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, room TEXT NOT NULL, message_id INTEGER, expires_at TEXT NOT NULL, used_at TEXT)`);
  })();
};
