// README-UnionWaterfall11.md (V5.01.01 ItBegins, 2026-12-29): every table and column UnionWaterfall#11 (TheWaterfallButton's job board) needs.
// Called by init-data.cjs at every start, after init-sweep-batches.cjs. Everything here is "add only when missing", so running it again
// is harmless. Undo: older code ignores these tables and columns; drop them by hand (sqlite-web) only if UnionWaterfall#11 is taken out
// for good (README-UnionWaterfall11.md "How to undo").
'use strict';

module.exports = function initWaterfall(db) {
  const columnsOf = table => db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
  const tableExists = table => !!db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
  const addColumn = (table, column, definition) => {
    if (!tableExists(table)) return;
    if (!columnsOf(table).includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  };
  const ISO_NOW = "(strftime('%Y-%m-%dT%H:%M:%fZ','now'))";

  db.transaction(() => {
    // Salem: the business tiers are "characters" like the special ones (is_special_user …), so they are switches on users too.
    // is_business_user = a business user id 1 verified; the higher ones = a paid tier that is running now (waterfall.ts keeps them true).
    addColumn('users', 'is_business_user', 'INTEGER NOT NULL DEFAULT 0');
    addColumn('users', 'is_high_business_user', 'INTEGER NOT NULL DEFAULT 0');
    addColumn('users', 'is_high_high_business_user', 'INTEGER NOT NULL DEFAULT 0');
    addColumn('users', 'is_high_high_high_business_user', 'INTEGER NOT NULL DEFAULT 0');
    // W.002 (Salem, Dec 30): 1 = the member hides their job shares from their profile's U$ grid (and the U$ button there).
    addColumn('users', 'waterfall_hide_shares', 'INTEGER NOT NULL DEFAULT 0');

    // One job: a shared link, a shared picture (screenshot / photo of a flyer) or a business's own posting.
    // status: live | rejected (under the pay floor or no pay found; the poster got a umiMail with Contest) | contested (waits for user id 1)
    //         | waiting_verify (a business's posting before user id 1 verifies the business) | removed (by user id 1 or the poster)
    db.exec(`CREATE TABLE IF NOT EXISTS WaterfallPosts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, kind TEXT NOT NULL, source TEXT NOT NULL, url TEXT, url_host TEXT, picture_url TEXT,
      title TEXT, company TEXT, location TEXT, company_website TEXT, description TEXT,
      pay_low_cents INTEGER, pay_high_cents INTEGER, pay_unit TEXT, pay_hourly_cents INTEGER, pay_yearly_cents INTEGER, pay_text TEXT, pay_found_in TEXT,
      status TEXT NOT NULL DEFAULT 'live', reason TEXT, job_title_key TEXT, posted_by_ai INTEGER NOT NULL DEFAULT 0, is_example INTEGER NOT NULL DEFAULT 0,
      example_look TEXT, views INTEGER NOT NULL DEFAULT 0, clicks INTEGER NOT NULL DEFAULT 0, applies INTEGER NOT NULL DEFAULT 0,
      contested_at TEXT, contest_note TEXT, decided_at TEXT, decided_by INTEGER,
      created_at TEXT NOT NULL DEFAULT ${ISO_NOW}, updated_at TEXT)`);
    db.exec('CREATE INDEX IF NOT EXISTS WaterfallPosts_status ON WaterfallPosts(status, id)');
    db.exec('CREATE INDEX IF NOT EXISTS WaterfallPosts_user ON WaterfallPosts(user_id, created_at)');
    db.exec('CREATE INDEX IF NOT EXISTS WaterfallPosts_title ON WaterfallPosts(user_id, job_title_key, created_at)');

    // An apply: inside the board (a business posting: the business hears through umiMail and a WaterfallThreads conversation) or by link.
    db.exec(`CREATE TABLE IF NOT EXISTS WaterfallApplications (
      id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER NOT NULL, user_id INTEGER NOT NULL, method TEXT NOT NULL, thread_id INTEGER,
      created_at TEXT NOT NULL DEFAULT ${ISO_NOW}, UNIQUE(post_id, user_id))`);
    db.exec('CREATE INDEX IF NOT EXISTS WaterfallApplications_user ON WaterfallApplications(user_id, created_at)');

    // A member's anonymous tile in "Looking for Workers": no name, gender, picture or location, ever. code = the tile's public label.
    db.exec(`CREATE TABLE IF NOT EXISTS WaterfallProfiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER UNIQUE, code TEXT NOT NULL UNIQUE, headline TEXT NOT NULL, experience_json TEXT,
      cv_text TEXT, skills TEXT, is_ai INTEGER NOT NULL DEFAULT 0, visible INTEGER NOT NULL DEFAULT 1, is_example INTEGER NOT NULL DEFAULT 0,
      example_week INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT ${ISO_NOW}, updated_at TEXT)`);

    // A business: its card (name, location, website, optional logo + background picture) and user id 1's verdict.
    db.exec(`CREATE TABLE IF NOT EXISTS WaterfallBusinesses (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER UNIQUE, name TEXT NOT NULL, location TEXT NOT NULL, website TEXT NOT NULL,
      logo_url TEXT, background_url TEXT, status TEXT NOT NULL DEFAULT 'waiting', verified_at TEXT, verified_by INTEGER, refused_reason TEXT,
      tier TEXT NOT NULL DEFAULT 'free', tier_until TEXT, is_example INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT ${ISO_NOW}, updated_at TEXT)`);
    // Each paid tier period (unionDollars). One request_key = one payment, never twice.
    db.exec(`CREATE TABLE IF NOT EXISTS WaterfallTierPayments (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, tier TEXT NOT NULL, cents INTEGER NOT NULL, starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL, request_key TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL DEFAULT ${ISO_NOW})`);

    // Who saw / opened what today (one row per viewer per thing per day; kept 7 days, then only the daily totals stay).
    db.exec(`CREATE TABLE IF NOT EXISTS WaterfallSeen (
      day TEXT NOT NULL, viewer TEXT NOT NULL, target_kind TEXT NOT NULL, target_id INTEGER NOT NULL, action TEXT NOT NULL DEFAULT 'view',
      UNIQUE(day, viewer, target_kind, target_id, action))`);
    // Daily totals per tile / posting / member (views, clicks, contributions, top-3 showings, featured showings). Kept 400 days.
    db.exec(`CREATE TABLE IF NOT EXISTS WaterfallDaily (
      day TEXT NOT NULL, target_kind TEXT NOT NULL, target_id INTEGER NOT NULL, views INTEGER NOT NULL DEFAULT 0, clicks INTEGER NOT NULL DEFAULT 0,
      contributions INTEGER NOT NULL DEFAULT 0, top3 INTEGER NOT NULL DEFAULT 0, featured INTEGER NOT NULL DEFAULT 0,
      UNIQUE(day, target_kind, target_id))`);

    // Business ↔ candidate conversations. The candidate stays "Candidate W-XXXX" (no name, no gender) until they press Reveal.
    db.exec(`CREATE TABLE IF NOT EXISTS WaterfallThreads (
      id INTEGER PRIMARY KEY AUTOINCREMENT, business_user_id INTEGER NOT NULL, worker_user_id INTEGER NOT NULL, profile_id INTEGER, post_id INTEGER,
      revealed INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT ${ISO_NOW}, last_at TEXT NOT NULL DEFAULT ${ISO_NOW},
      UNIQUE(business_user_id, worker_user_id))`);
    db.exec(`CREATE TABLE IF NOT EXISTS WaterfallMessages (
      id INTEGER PRIMARY KEY AUTOINCREMENT, thread_id INTEGER NOT NULL, from_user_id INTEGER NOT NULL, body TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT ${ISO_NOW})`);
    db.exec('CREATE INDEX IF NOT EXISTS WaterfallMessages_thread ON WaterfallMessages(thread_id, id)');

    // Bans from UnionWaterfall#11: ban (until lifted), suspend7, suspend30. Reports from members. Every user id 1 action.
    db.exec(`CREATE TABLE IF NOT EXISTS WaterfallBans (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL, until TEXT, reason TEXT, banned_by INTEGER,
      created_at TEXT NOT NULL DEFAULT ${ISO_NOW}, lifted_at TEXT, lifted_by INTEGER)`);
    db.exec('CREATE INDEX IF NOT EXISTS WaterfallBans_user ON WaterfallBans(user_id, lifted_at)');
    db.exec(`CREATE TABLE IF NOT EXISTS WaterfallReports (
      id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER, profile_id INTEGER, reporter_id INTEGER NOT NULL, reason TEXT,
      status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL DEFAULT ${ISO_NOW}, handled_at TEXT)`);
    db.exec(`CREATE TABLE IF NOT EXISTS WaterfallAdminLog (
      id INTEGER PRIMARY KEY AUTOINCREMENT, admin_id INTEGER, action TEXT NOT NULL, post_id INTEGER, target_user_id INTEGER, detail TEXT,
      created_at TEXT NOT NULL DEFAULT ${ISO_NOW})`);
  })();
};
