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
    // 22.084 (Salem: skip the umiMail's buzz for follow notes): a queued umiMail can be delivered without its phone notification.
    if (tableExists('UmiMailQueue')) addColumn('UmiMailQueue', 'no_phone', 'INTEGER NOT NULL DEFAULT 0');

    db.exec(`CREATE TABLE IF NOT EXISTS ChatRoomFollows (
      user_id INTEGER NOT NULL, room TEXT NOT NULL, created_at TEXT NOT NULL, notified_at TEXT, mailed_at TEXT, PRIMARY KEY (user_id, room))`);
    // 22.084 (Salem): followed rooms send a umiMail to everyone, with a switch to turn those umiMails off (the phone switch is PushPreferences.chat_follows).
    db.exec(`CREATE TABLE IF NOT EXISTS ChatFollowSettings (
      user_id INTEGER PRIMARY KEY, mail_on INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL)`);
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
  addChatRoomsToTermsPage(db, tableExists);
};

// 22.084 (Salem: "Modify it in button 9999 too"): the Terms of Use & Service page (button 9999) is text an admin saves in the uHub,
// stored in UhubManagedCarouselItems, slot 'page-terms' (description = the page's HTML, title '1'/'0' = shown or not, price = the
// "Last Updated" date). Once, at start, this adds the CHAT ROOMS paragraph to the END of whatever is saved there (it never replaces or
// removes anything an admin wrote) and sets "Last Updated" to December 31, 2026. It skips the change if the page already holds the
// paragraph, and a row in ChatInitMarkers ('terms-chat-rooms-v1') makes sure it never runs again, even if an admin later removes the
// paragraph on purpose. A database with no Terms page yet gets a hidden page (title '0') holding only this paragraph, for the admin to
// finish and switch on. The same paragraph is in the sign-up terms (AuthModal.tsx termsText) and the front page tooltip (front-page.php).
const TERMS_CHAT_ROOMS_MARKER = 'CHAT ROOMS (uHome-Hub chatrooms #01–#30):';
const TERMS_CHAT_ROOMS_TEXT = "Everything you write in the uHome-Hub chat rooms is public to everyone who can open that room. Each room shows only today's messages; earlier days are kept 7 days. To keep the rooms safe: everyone may send 3 messages a minute; logged-out visitors may send one message every 5 minutes, up to 1,000 characters, with no pictures or links; the same message sent to 3 rooms within 2 minutes pauses the sender for 100 seconds; a member may give the same person at most 10 thumbs-down a day; messages with certain words wait for the admin to look at them; the admin may make a room members-only for a while. A PermaBanned member may send one appeal per ban; if the admin keeps the ban, that account can no longer log in or use umiMail. Links in messages may show a preview read by our server, and Translate uses your own browser's translator.";
const TERMS_CHAT_ROOMS_HTML = `<p><strong>${TERMS_CHAT_ROOMS_MARKER}</strong> ${TERMS_CHAT_ROOMS_TEXT}</p><p>Last Updated: 12/31/26</p>`;
const TERMS_LAST_UPDATED = 'December 31, 2026';
function addChatRoomsToTermsPage(db, tableExists) {
  try {
    if (!tableExists('UhubManagedCarouselItems')) return 'no-table';
    db.exec(`CREATE TABLE IF NOT EXISTS ChatInitMarkers (name TEXT PRIMARY KEY, done_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
    if (db.prepare('SELECT name FROM ChatInitMarkers WHERE name = ?').get('terms-chat-rooms-v1')) return 'done-before';
    const row = db.prepare("SELECT id, description FROM UhubManagedCarouselItems WHERE slot = 'page-terms' ORDER BY id LIMIT 1").get();
    let result = 'made';
    db.transaction(() => {
      if (!row) {
        db.prepare("INSERT INTO UhubManagedCarouselItems (slot, image_url, title, description, price, display_order, website) VALUES ('page-terms', '', '0', ?, ?, 0, NULL)")
          .run(TERMS_CHAT_ROOMS_HTML, TERMS_LAST_UPDATED);
        console.log('[INIT] Terms page (button 9999): none saved yet, so a hidden page with the CHAT ROOMS paragraph was made (22.084)');
      } else if (String(row.description || '').includes(TERMS_CHAT_ROOMS_MARKER)) {
        result = 'already';
        console.log('[INIT] Terms page (button 9999) already has the CHAT ROOMS paragraph; left as it is (22.084)');
      } else {
        db.prepare('UPDATE UhubManagedCarouselItems SET description = ?, price = ? WHERE id = ?')
          .run(`${row.description || ''}${TERMS_CHAT_ROOMS_HTML}`, TERMS_LAST_UPDATED, row.id);
        result = 'updated';
        console.log('[INIT] Terms page (button 9999): CHAT ROOMS paragraph added at the end, Last Updated December 31, 2026 (22.084)');
      }
      db.prepare('INSERT OR IGNORE INTO ChatInitMarkers (name) VALUES (?)').run('terms-chat-rooms-v1');
    })();
    return result;
  } catch (error) {
    console.error('[INIT] Terms page CHAT ROOMS paragraph failed (the page is unchanged):', error.message);
    return 'failed';
  }
}
module.exports.addChatRoomsToTermsPage = addChatRoomsToTermsPage;
module.exports.TERMS_CHAT_ROOMS_MARKER = TERMS_CHAT_ROOMS_MARKER;
