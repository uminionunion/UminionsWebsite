// README 21.003 (V3.06, 2026-12-15): every table and column added by the V3.06 "TeenyTinyUpgrade" lives in this ONE file, so
// the next coder can see (and undo) the whole change in one place. init-data.cjs calls it once at every start, after the older
// schema is in place. Everything here is "IF NOT EXISTS" / "add the column only when missing", so running it again is harmless.
//
// Undo (by hand, VPS, sqlite-web or the sqlite3 shell): the new tables can be dropped (DROP TABLE <name>), and the new columns
// simply ignored by older code. Never drop the store tables without a backup: they hold purchases that must be kept 27 years.
'use strict';

module.exports = function initV306(db) {
  const columnsOf = table => db.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name);
  const tableExists = table => !!db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
  const addColumn = (table, column, definition) => {
    if (!tableExists(table)) return;
    if (!columnsOf(table).includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  };

  db.exec('CREATE TABLE IF NOT EXISTS UhubDataMigrations (name TEXT PRIMARY KEY, ran_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)');
  const migrated = name => !!db.prepare('SELECT name FROM UhubDataMigrations WHERE name = ?').get(name);
  const markMigrated = name => db.prepare('INSERT OR IGNORE INTO UhubDataMigrations (name) VALUES (?)').run(name);

  db.transaction(() => {
    // 21.002: raising users.token_version ends every login token made before (password change, log out everywhere).
    addColumn('users', 'token_version', 'INTEGER NOT NULL DEFAULT 0');
    // 21.004: email and phone are saved at sign-up and in Settings (the columns already existed, kept here for older copies).
    addColumn('users', 'email', 'TEXT');
    addColumn('users', 'phone_number', 'TEXT');

    // 21.005: settings that must NEVER be sent to browsers (unlike SiteSettings, which every page reads).
    db.exec(`CREATE TABLE IF NOT EXISTS SecretSettings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);

    // 21.006: the umiMail queue. Mail is written here first, then delivered when the server is quiet (or at once when "immediate").
    db.exec(`CREATE TABLE IF NOT EXISTS UmiMailQueue (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL DEFAULT 'mail',
      from_user_id INTEGER,
      to_user_id INTEGER,
      recipients_json TEXT,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      link TEXT,
      keep_saved INTEGER NOT NULL DEFAULT 0,
      immediate INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'queued',
      attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      deliver_by TEXT NOT NULL,
      delivered_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_umimail_queue_status ON UmiMailQueue(status, immediate DESC, id);
    CREATE TABLE IF NOT EXISTS UmiMailImmediateUse (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      week_key TEXT NOT NULL,
      used_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE INDEX IF NOT EXISTS idx_umimail_immediate_user_week ON UmiMailImmediateUse(user_id, week_key);`);

    // 21.007: WooCommerce is the source of truth for products. WooProducts is a read-only MIRROR of the WooCommerce catalog
    // (products and variations), refreshed from WordPress. Never edit it by hand: the next sync overwrites it.
    db.exec(`CREATE TABLE IF NOT EXISTS WooProducts (
      wc_id INTEGER PRIMARY KEY,
      parent_id INTEGER NOT NULL DEFAULT 0,
      type TEXT NOT NULL DEFAULT 'simple',
      sku TEXT,
      sku_lower TEXT,
      name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'publish',
      price TEXT,
      regular_price TEXT,
      sale_price TEXT,
      stock_status TEXT,
      stock_quantity INTEGER,
      purchasable INTEGER NOT NULL DEFAULT 1,
      virtual INTEGER NOT NULL DEFAULT 0,
      permalink TEXT,
      image_url TEXT,
      categories_json TEXT,
      attributes_json TEXT,
      uhub_product_id INTEGER,
      pixeltickets INTEGER NOT NULL DEFAULT 0,
      synced_at TEXT NOT NULL,
      missing_since TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_wooproducts_sku ON WooProducts(sku_lower);
    CREATE INDEX IF NOT EXISTS idx_wooproducts_parent ON WooProducts(parent_id);`);
    addColumn('MainHubUpgradeV001ForProducts', 'wc_product_id', 'INTEGER');
    addColumn('MainHubUpgradeV001ForProducts', 'woo_status', 'TEXT');
    addColumn('MainHubUpgradeV001ForProducts', 'woo_synced_at', 'TEXT');
    addColumn('MainHubUpgradeV001ForProducts', 'woo_error', 'TEXT');

    // 21.008: orders (money only, never addresses), their lines, and seller escrow (97% seller / 3% Union, paid out by user 1).
    db.exec(`CREATE TABLE IF NOT EXISTS StoreOrders (
      wc_order_id INTEGER PRIMARY KEY,
      status TEXT NOT NULL,
      is_paid INTEGER NOT NULL DEFAULT 0,
      currency TEXT,
      total_cents INTEGER NOT NULL DEFAULT 0,
      tax_cents INTEGER NOT NULL DEFAULT 0,
      shipping_cents INTEGER NOT NULL DEFAULT 0,
      refunded_cents INTEGER NOT NULL DEFAULT 0,
      payment_method TEXT,
      buyer_user_id INTEGER,
      created_at TEXT,
      paid_at TEXT,
      synced_at TEXT NOT NULL,
      delivered_at TEXT,
      retain_until TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_storeorders_buyer ON StoreOrders(buyer_user_id);
    CREATE TABLE IF NOT EXISTS StoreOrderLines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      wc_order_id INTEGER NOT NULL,
      wc_item_id INTEGER NOT NULL,
      wc_product_id INTEGER,
      wc_variation_id INTEGER,
      sku TEXT,
      name TEXT,
      quantity INTEGER NOT NULL DEFAULT 1,
      line_cents INTEGER NOT NULL DEFAULT 0,
      tax_cents INTEGER NOT NULL DEFAULT 0,
      shipping_share_cents INTEGER NOT NULL DEFAULT 0,
      refunded_cents INTEGER NOT NULL DEFAULT 0,
      uhub_product_id INTEGER,
      seller_user_id INTEGER,
      kind TEXT NOT NULL DEFAULT 'union',
      pixeltickets_each INTEGER NOT NULL DEFAULT 0,
      UNIQUE(wc_order_id, wc_item_id)
    );
    CREATE INDEX IF NOT EXISTS idx_storeorderlines_seller ON StoreOrderLines(seller_user_id);
    CREATE TABLE IF NOT EXISTS SellerEscrow (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      wc_order_id INTEGER NOT NULL,
      wc_item_id INTEGER NOT NULL,
      seller_user_id INTEGER NOT NULL,
      uhub_product_id INTEGER,
      gross_cents INTEGER NOT NULL,
      seller_cents INTEGER NOT NULL,
      union_cents INTEGER NOT NULL,
      state TEXT NOT NULL DEFAULT 'awaiting_shipment',
      carrier TEXT,
      tracking TEXT,
      proof_image_url TEXT,
      proof_at TEXT,
      approved_by INTEGER,
      approved_at TEXT,
      payout_reference TEXT,
      payout_at TEXT,
      payout_error TEXT,
      refunded_at TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      retain_until TEXT NOT NULL,
      UNIQUE(wc_order_id, wc_item_id)
    );
    CREATE INDEX IF NOT EXISTS idx_sellerescrow_seller ON SellerEscrow(seller_user_id, state);
    CREATE INDEX IF NOT EXISTS idx_sellerescrow_state ON SellerEscrow(state);`);

    // 21.009: "log first, then do, then confirm" for every store action. One row per action (action_key is unique, so the same
    // order or payout can never be done twice). Retention: log 7 days, error 90 days, purchase 27 years (retain_until).
    db.exec(`CREATE TABLE IF NOT EXISTS StoreActionLog (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action_key TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL,
      ref TEXT,
      state TEXT NOT NULL DEFAULT 'logged',
      category TEXT NOT NULL DEFAULT 'log',
      detail_json TEXT,
      error TEXT,
      attempts INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      retain_until TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_storeactionlog_state ON StoreActionLog(state, kind);
    CREATE INDEX IF NOT EXISTS idx_storeactionlog_retain ON StoreActionLog(retain_until);`);

    // 21.010: PixelTickets come only from WooCommerce purchases (and the one-time gift below). Every change is one ledger row with
    // a unique ref, so an order line is credited once and a refund is taken back once.
    db.exec(`CREATE TABLE IF NOT EXISTS PixelTicketLedger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      delta INTEGER NOT NULL,
      reason TEXT NOT NULL,
      ref TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE INDEX IF NOT EXISTS idx_pixelticketledger_user ON PixelTicketLedger(user_id);`);

    // 21.026 (Salem C, H, I): user id 1 can DENY a member's sale; the buyer then gets that sale's whole amount back.
    addColumn('SellerEscrow', 'denied_at', 'TEXT');
    addColumn('SellerEscrow', 'denied_reason', 'TEXT');
    addColumn('SellerEscrow', 'refund_state', 'TEXT'); // pending | done | failed (only for denied sales)
    addColumn('SellerEscrow', 'refund_error', 'TEXT');
    addColumn('SellerEscrow', 'wc_refund_id', 'INTEGER');
    // 21.026: where every cent is. One row per movement, never edited: union_held (UnionWallet holding a member's sale until user 1
    // releases or denies it), union (UnionWallet's own money: Union store sales, PixelTickets, the 3%), seller (what the Union owes
    // one seller; their payout takes it back to 0). A balance is the SUM of delta_cents. Kept 27 years (purchases).
    db.exec(`CREATE TABLE IF NOT EXISTS WalletLedger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account TEXT NOT NULL,
      user_id INTEGER,
      delta_cents INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      reason TEXT NOT NULL,
      ref TEXT NOT NULL UNIQUE,
      wc_order_id INTEGER,
      escrow_id INTEGER,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      retain_until TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_walletledger_account ON WalletLedger(account, user_id);
    CREATE INDEX IF NOT EXISTS idx_walletledger_escrow ON WalletLedger(escrow_id);`);
    // 21.027 (Salem J): a deleted account's leftover personal data is erased 30 days after the delete; this marks it done.
    addColumn('users', 'personal_data_purged_at', 'TEXT');
    // 21.029 (Salem B): up to 5 shipping photos per sale (JPG/PNG, cleaned). SellerEscrow.proof_image_url stays the first one.
    db.exec(`CREATE TABLE IF NOT EXISTS SellerEscrowPhotos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      escrow_id INTEGER NOT NULL,
      file_name TEXT NOT NULL,
      bytes INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      retain_until TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sellerescrowphotos_escrow ON SellerEscrowPhotos(escrow_id);`);
  })();

  // 21.007: one SKU belongs to one product. The unique index is made only when the existing data has no duplicates; otherwise the
  // Admin Hub's "SKU match report" lists the duplicates to fix first (the API refuses NEW duplicates either way).
  if (tableExists('MainHubUpgradeV001ForProducts') && columnsOf('MainHubUpgradeV001ForProducts').includes('sku_id')) {
    const dup = db.prepare(`SELECT lower(trim(sku_id)) AS s, COUNT(*) AS n FROM MainHubUpgradeV001ForProducts
      WHERE sku_id IS NOT NULL AND trim(sku_id) <> '' GROUP BY lower(trim(sku_id)) HAVING n > 1 LIMIT 1`).get();
    if (dup) console.warn(`[init-v306] Duplicate SKUs exist (e.g. "${dup.s}"), so the unique SKU index waits; see Admin Hub → SKU match report.`);
    else db.exec("CREATE UNIQUE INDEX IF NOT EXISTS ux_products_sku_lower ON MainHubUpgradeV001ForProducts(lower(trim(sku_id))) WHERE sku_id IS NOT NULL AND trim(sku_id) <> ''");
  }

  // 21.010 (Salem P): nobody gets the free 1,000 PixelTickets any more. The first 300 accounts ever made (lowest ids) get ONE
  // PixelTicket each; everyone else starts at 0 and buys PixelTickets in the WooCommerce store. Runs once (marker).
  if (tableExists('MillionPixelUserTickets') && tableExists('users') && !migrated('v306-pixeltickets-first-300')) {
    db.transaction(() => {
      const first300 = db.prepare('SELECT id FROM users ORDER BY id ASC LIMIT 300').all().map(r => r.id);
      const gifted = new Set(first300);
      db.prepare('UPDATE MillionPixelUserTickets SET total_pixeltickets = 0').run();
      const upsert = db.prepare(`INSERT INTO MillionPixelUserTickets (user_id, total_pixeltickets) VALUES (?, 1)
        ON CONFLICT(user_id) DO UPDATE SET total_pixeltickets = 1`);
      const ledger = db.prepare("INSERT OR IGNORE INTO PixelTicketLedger (user_id, delta, reason, ref) VALUES (?, 1, 'first-300 gift', ?)");
      for (const id of gifted) { upsert.run(id); ledger.run(id, `gift:first300:${id}`); }
      markMigrated('v306-pixeltickets-first-300');
      console.log(`[init-v306] PixelTickets: the free 1,000 were removed; ${gifted.size} first account(s) got 1 PixelTicket each.`);
    })();
  }

  // 21.014 (Quest 15, Salem Q): page001.uminion.com is retired (expired certificate). Saved links and pictures that still point
  // there are rewritten to www.uminion.com, the only website. Safe to run at every start: it only touches rows that still contain
  // the old host, and changes nothing else. Columns are checked first, so older copies without a column are skipped.
  {
    const linkColumns = ['website', 'payment_url', 'image_url', 'logo_url', 'cover_image_url', 'media_url', 'url', 'link'];
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map(r => r.name);
    let changed = 0;
    db.transaction(() => {
      for (const table of tables) {
        const columns = columnsOf(table);
        for (const column of linkColumns) {
          if (!columns.includes(column)) continue;
          const result = db.prepare(`UPDATE "${table}" SET "${column}" =
              replace(replace(replace("${column}", 'http://page001.uminion.com', 'https://www.uminion.com'),
                'https://page001.uminion.com', 'https://www.uminion.com'), '//page001.uminion.com', '//www.uminion.com')
            WHERE "${column}" LIKE '%page001.uminion.com%'`).run();
          changed += result.changes;
        }
      }
    })();
    if (changed) console.log(`[init-v306] Quest 15: ${changed} saved link(s) moved from the retired page001 host to www.uminion.com.`);
  }

  console.log('[init-v306] V3.06 tables verified (store mirror, orders, escrow, action log, umiMail queue, PixelTicket ledger, wallet ledger, shipping photos).');
};
