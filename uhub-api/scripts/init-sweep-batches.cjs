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

  // 22.034 (v3.6.6, Salem C): limited admins + the UnionRadio ban + the moderation log.
  grantLimitedAdmins(db, tableExists, columnsOf, addColumn);

  // 22.011 (Quest 82, the LAST UnionRadio quest): the preview-only "legacy" test entries (Quest 78) are removed for good: their rows,
  // everything that points at them, their copied files (uploads/legacy-unionradio) and then the `legacy` column itself. Production
  // never had any; the start log says how many were found ("0 legacy rows" in production), which is the production check.
  removeLegacyRadio(db, dataDir, tableExists, columnsOf);

  // 22.039 (Salem): "Lets remove everything umimatch related for user id 10." A limited admin (uA) who once signed up for UmiMatch is
  // taken out of it (is_enrolled = 0, like "remove" in Settings: hidden from Discover and the map; the old rows stay). Every start.
  if (tableExists('UmiMatchProfiles') && tableExists('users') && columnsOf('users').includes('is_limited_admin')) {
    const hidden = db.prepare(`UPDATE UmiMatchProfiles SET is_enrolled = 0 WHERE is_enrolled = 1
      AND user_id IN (SELECT id FROM users WHERE is_limited_admin = 1 AND coalesce(is_high_high_high_admin, 0) = 0)`).run().changes;
    if (hidden) console.log(`[init] 22.039: ${hidden} limited admin(s) taken out of UmiMatch.`);
  }

  // 22.040 (Salem 2026-12-17): every PixelTicket ledger row says where the tickets came from or went (`source`) and the balance right
  // after it (`balance_after`). Old rows are filled in once (marker v3610-pixelticket-ledger-sources).
  addColumn('PixelTicketLedger', 'source', 'TEXT');
  addColumn('PixelTicketLedger', 'balance_after', 'INTEGER');

  // 22.037 (v3.6.9, Salem 2026-12-17): the first 300 accounts' gift of 1 PixelTicket is taken back, once, until Salem has tested.
  takeBackFirst300Gift(db, tableExists);
  fillPixelTicketLedgerSources(db, tableExists);

  // 22.040 (Salem): "Give user id 3 "Salem" and/or "uSalem" (same user) 1 ticket of each so i can test them correctly". Once only.
  grantSalemTickets(db, tableExists);

  // 22.038 (Salem 2026-12-17): "Inventory needs easy way to add items, so other 10,000 buttons can add items to inventory".
  // One list of what each member owns (UserInventoryItems) and one ledger of every change (UserInventoryLedger, ref UNIQUE = never
  // counted twice). PixelTickets keep their own tables (MillionPixelUserTickets + PixelTicketLedger); server/inventory.ts shows both.
  db.exec(`CREATE TABLE IF NOT EXISTS UserInventoryItems (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL, item_key TEXT NOT NULL, name TEXT,
    quantity INTEGER NOT NULL DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, kind, item_key))`);
  db.exec(`CREATE TABLE IF NOT EXISTS UserInventoryLedger (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL, item_key TEXT NOT NULL, delta INTEGER NOT NULL,
    reason TEXT, ref TEXT NOT NULL UNIQUE, source TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`);
  db.exec('CREATE INDEX IF NOT EXISTS UserInventoryLedger_user ON UserInventoryLedger(user_id, id)');

  // 22.041 (Salem 2026-12-17): TheGardenBux (server/gardenbux.ts). Posts of up to 30 pictures/videos, votes, and one GardenBuxRewards
  // row per post per +10 mark (UNIQUE: a mark is paid once, ever; these rows are never deleted, they are paid Black tickets). Bans from
  // TheGardenBux, reports (to user id 1 only) and every admin action with its undo.
  createGardenBuxTables(db);
  // 22.044 (Salem C): a member edits their own post's description (500 characters) and the order of its pictures/videos; edited_at is
  // set the first time (the post then shows "Edited"). Comments on posts, like the MemeBox's, with their own 👍 / 👎.
  addColumn('GardenBuxPosts', 'edited_at', 'TEXT');
  createGardenBuxCommentTables(db);
  // 22.046 (Salem, v3.6.13): a comment may carry one picture (JPG, PNG, WebP or a phone's HEIC/HEIF, stored as a cleaned file).
  addColumn('GardenBuxComments', 'picture_url', 'TEXT');

  // 22.047 (Salem, 2026-12-19): the seller's SellerAccount and Withdraw. A released sale can now be paid out in parts (paid_out_cents,
  // filled by withdrawals oldest sale first); each withdrawal request is a SellerWithdrawals row (held against the seller's "Approved to
  // cash out" from the moment it is asked for: no approval step, Salem's approval of the shipping photos is the check), and
  // SellerWithdrawalAllocations records which sale paid how much of it. States: queued (waiting to be sent), sending (kept for a future
  // automatic sender, Stripe Connect), sent, returned (could not be sent: the money is free again), cancelled (by the seller while queued).
  // Ways: bank, card, crypto. No bank or card numbers are ever stored; for crypto the coin, network and public wallet address (crypto-options.ts).
  addColumn('SellerEscrow', 'paid_out_cents', 'INTEGER NOT NULL DEFAULT 0');
  createSellerWithdrawalTables(db);

  // 22.047 (Salem, "Union doesnt pay. Its just a middle man. Seller covers all costs"): a sale's sales tax and its share of Stripe's card fee
  // come out of the seller's side before the 97/3 split, and the Union's 3% comes last. StoreOrders.card_fee_cents = Stripe's real fee for the
  // order (WooCommerce's `_stripe_fee`; NULL = not known yet, an estimate is used and marked). SellerEscrow keeps what was taken off.
  addColumn('StoreOrders', 'card_fee_cents', 'INTEGER');
  addColumn('SellerEscrow', 'tax_cents', 'INTEGER NOT NULL DEFAULT 0');
  addColumn('SellerEscrow', 'card_fee_cents', 'INTEGER NOT NULL DEFAULT 0');
  addColumn('SellerEscrow', 'card_fee_source', 'TEXT');
  // unionDollars (1 unionDollar = $1): what the Union holds for a seller after user id 1 approves the shipping photos. The balance IS the
  // ledger's `seller` account; UnionDollarLog is its paper copy: one append-only row for every unionDollar that arrives or leaves (where it
  // came from, where it went, the balance after). SellerDebtPayoffs = a seller paying off what a refunded sale left them owing.
  createUnionDollarTables(db, tableExists);
  addColumn('SellerDebtPayoffs', 'rounding_penalty_cents', 'INTEGER NOT NULL DEFAULT 0'); // 22.048: the roundingUpPenaltyFee (Salem: debts round UP)

  // 22.048 (Salem): "make sure the database that tracks these logs also tracks any umiMails we sent to these individuals more specifically
  // like their receipts from purchases made. So that way we can double check if we sent them the right tax percentage or wrong numbers".
  // StoreMailRecords = one row per store umiMail per person, written when it is sent (server/store/store-mail.ts): the exact subject and
  // text they got, the order / sale / withdrawal / payoff it belongs to and the numbers it was built from. Append-only; kept 27 years.
  createStoreMailRecords(db);

  // 22.050 (Salem): the first 1,000 members get 3 Black PixelTickets + a welcome umiMail, once (server/welcome-gift.ts). One row per member
  // (user_id is the key); place = their place in sign-up order (1–1,000, UNIQUE). The ledger row is ref welcome:first1000:<user id>.
  db.exec(`CREATE TABLE IF NOT EXISTS WelcomeGifts (
    user_id INTEGER PRIMARY KEY, place INTEGER NOT NULL UNIQUE CHECK (place BETWEEN 1 AND 1000), tickets INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`);

  // 22.044 (Salem A): "be sure we are logging what each user colored which pixel ... we have the logs of the history for which pixel was
  // painted by who when." MillionPixelPaintLog = one row per coat of paint, written in the same transaction as the paint: who (id + the
  // username at that moment), which pixel, which layer, the colour, the colour it covered, the tickets it cost and when (UTC). It is
  // append-only: two triggers refuse any UPDATE or DELETE, so the history can always rebuild the board. Old coats (MillionPixelHistory,
  // which already held who/where/layer/colour/when) are copied in once, marked from_history = 1.
  createMillionPixelPaintLog(db, tableExists);

  // 22.058 (v3.7, Salem: make it "an app app"): phone notifications (server/push.ts). PushDevices = one row per phone that said yes (its
  // notification address from Google/Apple, which phone kind, whose account); signing out or a dead address removes the row.
  // PushPreferences = each member's three switches (umiMail, direct messages, replies in chat rooms), all on until they turn one off.
  db.exec(`CREATE TABLE IF NOT EXISTS PushDevices (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, token TEXT NOT NULL UNIQUE,
    platform TEXT NOT NULL CHECK (platform IN ('android', 'ios')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), last_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`);
  db.exec('CREATE INDEX IF NOT EXISTS PushDevices_user ON PushDevices(user_id)');
  db.exec(`CREATE TABLE IF NOT EXISTS PushPreferences (
    user_id INTEGER PRIMARY KEY, umimail INTEGER NOT NULL DEFAULT 1, direct_messages INTEGER NOT NULL DEFAULT 1,
    chat_replies INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`);

  // 22.082 (Salem 2026-12-30, MiiiiniPatch): unionTokens. WooCommerce products named "1 -UnionToken" … "100 -UnionToken" (WooProducts.uniontokens,
  // StoreOrderLines.uniontokens_each), bought in the UnionArena#25 store and kept in the member's inventory (UserInventoryItems, kind
  // 'uniontokens'). UnionTokenLog = every try: bought, spent in umiRO, refused, failed, or "not enough" (with why and where). When tokens are
  // spent, they go to the uminionUnionTokenWallet (UminionUnionTokenWallet: one row per purchase, ref UNIQUE; only user id 1 sees it).
  addColumn('WooProducts', 'uniontokens', 'INTEGER NOT NULL DEFAULT 0');
  addColumn('StoreOrderLines', 'uniontokens_each', 'INTEGER NOT NULL DEFAULT 0');
  db.exec(`CREATE TABLE IF NOT EXISTS UnionTokenLog (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, world TEXT, what TEXT NOT NULL, tokens INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL, result TEXT NOT NULL, reason TEXT, ref TEXT, balance_after INTEGER,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`);
  db.exec('CREATE INDEX IF NOT EXISTS UnionTokenLog_user ON UnionTokenLog(user_id, id)');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS UnionTokenLog_ref ON UnionTokenLog(ref) WHERE ref IS NOT NULL');
  db.exec(`CREATE TABLE IF NOT EXISTS UminionUnionTokenWallet (
    id INTEGER PRIMARY KEY AUTOINCREMENT, tokens INTEGER NOT NULL, from_user_id INTEGER, world TEXT, what TEXT NOT NULL, source TEXT NOT NULL,
    ref TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`);

  // 22.041 (Salem): at most 50,000 new accounts a day, site-wide (server/auth.ts signupCapReached counts users.signed_up_at).
  if (tableExists('users') && columnsOf('users').includes('signed_up_at')) db.exec('CREATE INDEX IF NOT EXISTS users_signed_up_at ON users(signed_up_at)');

  // 22.082 (Salem, 2026-12-30): the uHome-Hub chatrooms #01–#30 upgrade (archive with names, green dots, chatroom 7 motions, chat looks).
  require('./init-chatrooms.cjs')(db, { tableExists, columnsOf, addColumn });
};

function createStoreMailRecords(db) {
  const ISO_NOW = "(strftime('%Y-%m-%dT%H:%M:%fZ','now'))";
  db.exec(`CREATE TABLE IF NOT EXISTS StoreMailRecords (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL, link TEXT,
    wc_order_id INTEGER, escrow_id INTEGER, withdrawal_id INTEGER, payoff_id INTEGER, amounts_json TEXT, delivered INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT ${ISO_NOW}, retain_until TEXT NOT NULL)`);
  db.exec('CREATE INDEX IF NOT EXISTS StoreMailRecords_user ON StoreMailRecords(user_id, id)');
  db.exec('CREATE INDEX IF NOT EXISTS StoreMailRecords_order ON StoreMailRecords(wc_order_id)');
  db.exec('CREATE INDEX IF NOT EXISTS StoreMailRecords_escrow ON StoreMailRecords(escrow_id)');
  db.exec(`CREATE TRIGGER IF NOT EXISTS StoreMailRecords_no_update BEFORE UPDATE ON StoreMailRecords
    BEGIN SELECT RAISE(ABORT, 'StoreMailRecords is append-only (22.048)'); END`);
  db.exec(`CREATE TRIGGER IF NOT EXISTS StoreMailRecords_no_delete BEFORE DELETE ON StoreMailRecords
    BEGIN SELECT RAISE(ABORT, 'StoreMailRecords is append-only (22.048)'); END`);
}

function createUnionDollarTables(db, tableExists) {
  const ISO_NOW = "(strftime('%Y-%m-%dT%H:%M:%fZ','now'))";
  db.exec(`CREATE TABLE IF NOT EXISTS UnionDollarLog (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, delta_cents INTEGER NOT NULL, balance_after_cents INTEGER NOT NULL,
    kind TEXT NOT NULL, purpose TEXT, ref TEXT NOT NULL UNIQUE, escrow_id INTEGER, wc_order_id INTEGER, withdrawal_id INTEGER, detail_json TEXT,
    created_at TEXT NOT NULL DEFAULT ${ISO_NOW})`);
  db.exec('CREATE INDEX IF NOT EXISTS UnionDollarLog_user ON UnionDollarLog(user_id, id)');
  db.exec(`CREATE TRIGGER IF NOT EXISTS UnionDollarLog_no_update BEFORE UPDATE ON UnionDollarLog
    BEGIN SELECT RAISE(ABORT, 'UnionDollarLog is append-only (22.047)'); END`);
  db.exec(`CREATE TRIGGER IF NOT EXISTS UnionDollarLog_no_delete BEFORE DELETE ON UnionDollarLog
    BEGIN SELECT RAISE(ABORT, 'UnionDollarLog is append-only (22.047)'); END`);
  db.exec(`CREATE TABLE IF NOT EXISTS SellerDebtPayoffs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, method TEXT NOT NULL CHECK (method IN ('uniondollars', 'pixeltickets')),
    request_key TEXT NOT NULL, owed_cents INTEGER NOT NULL, pay_cents INTEGER NOT NULL, writeoff_cents INTEGER NOT NULL DEFAULT 0,
    tickets INTEGER NOT NULL DEFAULT 0, rounding_penalty_cents INTEGER NOT NULL DEFAULT 0, state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'paid', 'cancelled', 'expired')),
    wc_order_id INTEGER, created_at TEXT NOT NULL DEFAULT ${ISO_NOW}, paid_at TEXT, UNIQUE(user_id, request_key))`);
  db.exec('CREATE INDEX IF NOT EXISTS SellerDebtPayoffs_user ON SellerDebtPayoffs(user_id, state)');
  // An account whose `seller` ledger rows came before the log gets one opening row, so the paper copy adds up to the ledger from day one.
  if (!tableExists('WalletLedger')) return;
  const gaps = db.prepare(`SELECT w.user_id AS user_id, w.cents AS ledger, coalesce(l.cents, 0) AS logged FROM
    (SELECT user_id, sum(delta_cents) AS cents FROM WalletLedger WHERE account = 'seller' AND user_id IS NOT NULL GROUP BY user_id) w
    LEFT JOIN (SELECT user_id, sum(delta_cents) AS cents FROM UnionDollarLog GROUP BY user_id) l ON l.user_id = w.user_id
    WHERE w.cents <> coalesce(l.cents, 0)`).all();
  const insert = db.prepare(`INSERT OR IGNORE INTO UnionDollarLog (user_id, delta_cents, balance_after_cents, kind, purpose, ref) VALUES (?, ?, ?, 'opening', ?, ?)`);
  for (const gap of gaps) {
    insert.run(gap.user_id, gap.ledger - gap.logged, gap.ledger, 'unionDollars the Union already held for this seller when the log started (22.047)', `ud-opening:${gap.user_id}:${Date.now()}`);
  }
}

function createSellerWithdrawalTables(db) {
  const ISO_NOW = "(strftime('%Y-%m-%dT%H:%M:%fZ','now'))";
  db.exec(`CREATE TABLE IF NOT EXISTS SellerWithdrawals (
    id INTEGER PRIMARY KEY AUTOINCREMENT, seller_user_id INTEGER NOT NULL, amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    currency TEXT NOT NULL DEFAULT 'USD', method TEXT NOT NULL CHECK (method IN ('bank', 'card', 'crypto')),
    crypto_asset TEXT, crypto_network TEXT, crypto_address TEXT, fee_cents INTEGER NOT NULL DEFAULT 0,
    state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'sending', 'sent', 'returned', 'cancelled')), request_key TEXT NOT NULL,
    reference TEXT, return_reason TEXT, provider TEXT, provider_ref TEXT, provider_status TEXT, provider_error TEXT, checked_at TEXT,
    decided_by INTEGER, decided_at TEXT, created_at TEXT NOT NULL DEFAULT ${ISO_NOW}, retain_until TEXT NOT NULL,
    UNIQUE(seller_user_id, request_key))`);
  db.exec('CREATE INDEX IF NOT EXISTS SellerWithdrawals_state ON SellerWithdrawals(state, id)');
  db.exec('CREATE INDEX IF NOT EXISTS SellerWithdrawals_seller ON SellerWithdrawals(seller_user_id, id)');
  db.exec(`CREATE TABLE IF NOT EXISTS SellerWithdrawalAllocations (
    id INTEGER PRIMARY KEY AUTOINCREMENT, withdrawal_id INTEGER NOT NULL, escrow_id INTEGER NOT NULL, cents INTEGER NOT NULL CHECK (cents > 0),
    created_at TEXT NOT NULL DEFAULT ${ISO_NOW}, UNIQUE(withdrawal_id, escrow_id))`);
}

function createGardenBuxCommentTables(db) {
  const ISO_NOW = "(strftime('%Y-%m-%dT%H:%M:%fZ','now'))";
  db.exec(`CREATE TABLE IF NOT EXISTS GardenBuxComments (
    id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER NOT NULL, user_id INTEGER NOT NULL, body TEXT NOT NULL, upvotes INTEGER NOT NULL DEFAULT 0,
    downvotes INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT ${ISO_NOW})`);
  db.exec('CREATE INDEX IF NOT EXISTS GardenBuxComments_post ON GardenBuxComments(post_id, id)');
  db.exec(`CREATE TABLE IF NOT EXISTS GardenBuxCommentVotes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, comment_id INTEGER NOT NULL, post_id INTEGER NOT NULL, user_id INTEGER NOT NULL, vote INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT ${ISO_NOW}, UNIQUE(comment_id, user_id))`);
  db.exec('CREATE INDEX IF NOT EXISTS GardenBuxCommentVotes_post ON GardenBuxCommentVotes(post_id)');
}

function createMillionPixelPaintLog(db, tableExists) {
  db.exec(`CREATE TABLE IF NOT EXISTS MillionPixelPaintLog (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, username TEXT, pixel_x INTEGER NOT NULL, pixel_y INTEGER NOT NULL,
    layer INTEGER NOT NULL, color TEXT NOT NULL, previous_color TEXT, tickets_spent INTEGER, from_history INTEGER NOT NULL DEFAULT 0,
    painted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))`);
  db.exec('CREATE INDEX IF NOT EXISTS MillionPixelPaintLog_pixel ON MillionPixelPaintLog(pixel_x, pixel_y, layer)');
  db.exec('CREATE INDEX IF NOT EXISTS MillionPixelPaintLog_user ON MillionPixelPaintLog(user_id, id)');
  db.exec(`CREATE TRIGGER IF NOT EXISTS MillionPixelPaintLog_no_update BEFORE UPDATE ON MillionPixelPaintLog
    BEGIN SELECT RAISE(ABORT, 'MillionPixelPaintLog is append-only (22.044)'); END`);
  db.exec(`CREATE TRIGGER IF NOT EXISTS MillionPixelPaintLog_no_delete BEFORE DELETE ON MillionPixelPaintLog
    BEGIN SELECT RAISE(ABORT, 'MillionPixelPaintLog is append-only (22.044)'); END`);
  if (!tableExists('MillionPixelHistory')) return;
  const marker = 'v3611-paint-log-from-history';
  if (tableExists('UhubDataMigrations') && db.prepare('SELECT 1 FROM UhubDataMigrations WHERE name = ?').get(marker)) return;
  const copied = db.prepare(`INSERT INTO MillionPixelPaintLog (user_id, username, pixel_x, pixel_y, layer, color, previous_color, tickets_spent, from_history, painted_at)
    SELECT h.changed_by_user_id, u.username, h.pixel_x, h.pixel_y, h.change_number, h.color,
      (SELECT p.color FROM MillionPixelHistory p WHERE p.pixel_x = h.pixel_x AND p.pixel_y = h.pixel_y AND p.change_number = h.change_number - 1),
      NULL, 1, COALESCE(h.changed_at, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    FROM MillionPixelHistory h LEFT JOIN users u ON u.id = h.changed_by_user_id
    WHERE NOT EXISTS (SELECT 1 FROM MillionPixelPaintLog l WHERE l.pixel_x = h.pixel_x AND l.pixel_y = h.pixel_y AND l.layer = h.change_number)
    ORDER BY h.id`).run().changes;
  if (tableExists('UhubDataMigrations')) db.prepare('INSERT OR IGNORE INTO UhubDataMigrations (name) VALUES (?)').run(marker);
  if (copied) console.log(`[init] 22.044: ${copied} earlier coat(s) of paint copied into MillionPixelPaintLog.`);
}

function createGardenBuxTables(db) {
  const ISO_NOW = "(strftime('%Y-%m-%dT%H:%M:%fZ','now'))";
  db.exec(`CREATE TABLE IF NOT EXISTS GardenBuxPosts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, caption TEXT, upvotes INTEGER NOT NULL DEFAULT 1, downvotes INTEGER NOT NULL DEFAULT 0,
    admin_bonus INTEGER NOT NULL DEFAULT 0, reported_at TEXT, created_at TEXT NOT NULL DEFAULT ${ISO_NOW})`);
  db.exec('CREATE INDEX IF NOT EXISTS GardenBuxPosts_user ON GardenBuxPosts(user_id, id)');
  db.exec(`CREATE TABLE IF NOT EXISTS GardenBuxMedia (
    id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER NOT NULL, url TEXT NOT NULL, kind TEXT NOT NULL, display_order INTEGER NOT NULL DEFAULT 0)`);
  db.exec('CREATE INDEX IF NOT EXISTS GardenBuxMedia_post ON GardenBuxMedia(post_id, display_order)');
  db.exec(`CREATE TABLE IF NOT EXISTS GardenBuxVotes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER NOT NULL, user_id INTEGER NOT NULL, vote INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT ${ISO_NOW},
    UNIQUE(post_id, user_id))`);
  db.exec(`CREATE TABLE IF NOT EXISTS GardenBuxRewards (
    id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER NOT NULL, mark INTEGER NOT NULL, user_id INTEGER NOT NULL, ref TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL DEFAULT ${ISO_NOW}, UNIQUE(post_id, mark))`);
  db.exec('CREATE INDEX IF NOT EXISTS GardenBuxRewards_user ON GardenBuxRewards(user_id)');
  db.exec(`CREATE TABLE IF NOT EXISTS GardenBuxBans (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, banned_by INTEGER, reason TEXT, created_at TEXT NOT NULL DEFAULT ${ISO_NOW},
    lifted_at TEXT, lifted_by INTEGER)`);
  db.exec('CREATE INDEX IF NOT EXISTS GardenBuxBans_user ON GardenBuxBans(user_id, lifted_at)');
  db.exec(`CREATE TABLE IF NOT EXISTS GardenBuxReports (
    id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER NOT NULL, reporter_id INTEGER, owner_id INTEGER, auto INTEGER NOT NULL DEFAULT 0, reason TEXT,
    status TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL DEFAULT ${ISO_NOW}, handled_at TEXT)`);
  db.exec(`CREATE TABLE IF NOT EXISTS GardenBuxAdminLog (
    id INTEGER PRIMARY KEY AUTOINCREMENT, admin_id INTEGER, action TEXT NOT NULL, post_id INTEGER, target_user_id INTEGER, detail TEXT,
    undo_of INTEGER, undone_at TEXT, undone_by INTEGER, created_at TEXT NOT NULL DEFAULT ${ISO_NOW})`);
}

/**
 * 22.037: "its 0 tickets even for first 300 accounts till i test it. Then reimplement later" (Salem). Every account that got the
 * 21.010 gift (a PixelTicketLedger row with ref gift:first300:<id>) gives back exactly that 1 PixelTicket: one ledger row each, ref
 * gift-removed:first300:<id>, so it can never happen twice. Only the gift is taken back, never below 0, so a ticket someone BOUGHT
 * stays theirs. Runs once (marker v369-first300-gift-taken-back). Bringing the gift back later is Quest 153.
 * Undo by hand: there is nothing to undo in code; to give the tickets back, Quest 153 adds them with new ledger rows.
 */
function takeBackFirst300Gift(db, tableExists) {
  if (!tableExists('UhubDataMigrations') || !tableExists('PixelTicketLedger') || !tableExists('MillionPixelUserTickets')) return;
  const marker = 'v369-first300-gift-taken-back';
  if (db.prepare('SELECT name FROM UhubDataMigrations WHERE name = ?').get(marker)) return;
  let users = 0;
  let tickets = 0;
  db.transaction(() => {
    const gifts = db.prepare("SELECT user_id, delta FROM PixelTicketLedger WHERE ref LIKE 'gift:first300:%' AND delta > 0").all();
    const balanceOf = db.prepare('SELECT total_pixeltickets FROM MillionPixelUserTickets WHERE user_id = ?');
    const setBalance = db.prepare('UPDATE MillionPixelUserTickets SET total_pixeltickets = ? WHERE user_id = ?');
    const ledger = db.prepare("INSERT OR IGNORE INTO PixelTicketLedger (user_id, delta, reason, ref, source, balance_after) VALUES (?, ?, ?, ?, 'gift-removed', ?)");
    for (const gift of gifts) {
      const balance = Number(balanceOf.get(gift.user_id)?.total_pixeltickets || 0);
      const take = Math.min(Number(gift.delta), Math.max(0, balance));
      const reason = take > 0 ? 'first-300 gift taken back until Salem has tested (22.037)' : 'first-300 gift taken back: it was already used (22.037)';
      const added = ledger.run(gift.user_id, -take, reason, `gift-removed:first300:${gift.user_id}`, balance - take).changes;
      if (!added) continue;
      if (take > 0) setBalance.run(balance - take, gift.user_id);
      users += 1;
      tickets += take;
    }
    db.prepare('INSERT OR IGNORE INTO UhubDataMigrations (name) VALUES (?)').run(marker);
  })();
  console.log(`[INIT] 22.037: the first-300 PixelTicket gift was taken back from ${users} account(s) (${tickets} ticket(s)); every account starts at 0.`);
}

/**
 * 22.040: fills `source` and `balance_after` on ledger rows written before those columns existed (once). The balance is replayed the
 * way the old code kept it (never below 0), member by member, oldest row first. Rows written from now on fill both themselves.
 */
function fillPixelTicketLedgerSources(db, tableExists) {
  if (!tableExists('UhubDataMigrations') || !tableExists('PixelTicketLedger')) return;
  const marker = 'v3610-pixelticket-ledger-sources';
  if (db.prepare('SELECT name FROM UhubDataMigrations WHERE name = ?').get(marker)) return;
  let filled = 0;
  db.transaction(() => {
    db.exec(`UPDATE PixelTicketLedger SET source = CASE
      WHEN ref LIKE 'wc:%' THEN 'purchase' WHEN ref LIKE 'wc-refund:%' THEN 'refund' WHEN ref LIKE 'spend:%' THEN 'spend'
      WHEN ref LIKE 'gift-removed:%' THEN 'gift-removed' WHEN ref LIKE 'gift:%' THEN 'gift' WHEN ref LIKE 'admin-grant:%' THEN 'admin-grant'
      WHEN ref LIKE 'gardenbux:%' THEN 'gardenbux' ELSE 'other' END WHERE source IS NULL`);
    const rows = db.prepare('SELECT id, user_id, delta, balance_after FROM PixelTicketLedger ORDER BY user_id, id').all();
    const setAfter = db.prepare('UPDATE PixelTicketLedger SET balance_after = ? WHERE id = ?');
    let user = null;
    let balance = 0;
    for (const row of rows) {
      if (row.user_id !== user) { user = row.user_id; balance = 0; }
      if (row.balance_after != null) { balance = Number(row.balance_after); continue; }
      balance = Math.max(0, balance + Number(row.delta));
      setAfter.run(balance, row.id);
      filled += 1;
    }
    db.prepare('INSERT OR IGNORE INTO UhubDataMigrations (name) VALUES (?)').run(marker);
  })();
  if (filled) console.log(`[INIT] 22.040: ${filled} older PixelTicket ledger row(s) got their source and balance.`);
}

/**
 * 22.040: user id 1 gives Salem (user id 3, username uSalem or Salem) one ticket of each colour = 1,000 + 500 + 250 + 100 + 50 + 25 +
 * 10 + 5 + 1 = 1,941 PixelTickets. Salem: "these are real": they are ordinary tickets, counted in every total like any other. The ledger
 * row only says where they came in from: source 'admin-grant', ref admin-grant:22040:user3. Runs once (the ref is unique; a later start
 * does nothing even after they are spent). Only when id 3 is really Salem's account (by username), so a copy where id 3 is someone else
 * gets nothing.
 * Undo by hand: uhub-sqlite-web → MillionPixelUserTickets → user_id 3 → lower total_pixeltickets by what is left of the 1,941, and add
 * a PixelTicketLedger row (user_id 3, delta = minus that, ref admin-grant-removed:22040:user3, source admin-grant, balance_after = new balance).
 */
const SALEM_GRANT = 1941;
function grantSalemTickets(db, tableExists) {
  if (!tableExists('users') || !tableExists('PixelTicketLedger') || !tableExists('MillionPixelUserTickets')) return;
  const user = db.prepare("SELECT id, username FROM users WHERE id = 3 AND lower(username) IN ('usalem', 'salem')").get();
  if (!user) return;
  const ref = 'admin-grant:22040:user3';
  let given = false;
  db.transaction(() => {
    if (db.prepare('SELECT id FROM PixelTicketLedger WHERE ref = ?').get(ref)) return;
    const before = Number(db.prepare('SELECT total_pixeltickets FROM MillionPixelUserTickets WHERE user_id = 3').get()?.total_pixeltickets || 0);
    const after = before + SALEM_GRANT;
    db.prepare("INSERT INTO PixelTicketLedger (user_id, delta, reason, ref, source, balance_after) VALUES (3, ?, ?, ?, 'admin-grant', ?)")
      .run(SALEM_GRANT, 'given by user id 1: one ticket of each colour (22.040)', ref, after);
    const changed = db.prepare('UPDATE MillionPixelUserTickets SET total_pixeltickets = ? WHERE user_id = 3').run(after).changes;
    if (!changed) db.prepare('INSERT INTO MillionPixelUserTickets (user_id, total_pixeltickets) VALUES (3, ?)').run(after);
    given = true;
  })();
  if (given) console.log(`[INIT] 22.040: user id 1 gave user id 3 (${user.username}) ${SALEM_GRANT} PixelTickets, one of each colour.`);
}

/**
 * 22.034: four 0/1 switches on `users` (admin-roles.ts, site-bans.ts) and RadioModerationLog. The FIRST time the switches are made,
 * user id 10 gets them if (and only if) its username is "uA" (Salem: user id 10, "A" / "uA"): a high-high admin limited to the
 * Traffic button and Admin Hub → UnionRadio#15 moderation. This runs once (when the column is new), so a switch Salem later turns
 * off by hand stays off. Undo by hand: uhub-sqlite-web → users → id 10 → set is_traffic_viewer, is_radio_moderator and
 * is_high_high_admin to 0 (is_limited_admin can stay 1).
 */
function grantLimitedAdmins(db, tableExists, columnsOf, addColumn) {
  if (!tableExists('users')) return;
  const isNew = !columnsOf('users').includes('is_radio_moderator');
  db.transaction(() => {
    addColumn('users', 'is_traffic_viewer', 'INTEGER NOT NULL DEFAULT 0');
    addColumn('users', 'is_radio_moderator', 'INTEGER NOT NULL DEFAULT 0');
    addColumn('users', 'is_limited_admin', 'INTEGER NOT NULL DEFAULT 0');
    addColumn('users', 'is_banned_from_unionradio', 'INTEGER NOT NULL DEFAULT 0');
    db.exec(`CREATE TABLE IF NOT EXISTS RadioModerationLog (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      moderator_id INTEGER NOT NULL,
      action TEXT NOT NULL,
      episode_id INTEGER,
      target_user_id INTEGER,
      was_anonymous INTEGER NOT NULL DEFAULT 0,
      title TEXT,
      score INTEGER,
      reason TEXT
    )`);
    db.exec('CREATE INDEX IF NOT EXISTS idx_radio_moderation_log_at ON RadioModerationLog(at)');
    if (isNew) {
      const changed = db.prepare(`UPDATE users SET is_traffic_viewer = 1, is_radio_moderator = 1, is_limited_admin = 1, is_high_high_admin = 1
        WHERE id = 10 AND username = 'uA' AND coalesce(is_high_high_high_admin, 0) = 0`).run().changes;
      console.log(`[init] 22.034: limited admin switches added; user id 10 (uA) ${changed ? 'is now the UnionRadio moderator + Traffic viewer' : 'was not found as "uA", so nobody was given them'}.`);
    }
  })();
}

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
