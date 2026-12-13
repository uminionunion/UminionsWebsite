// Seeds DATA_DIRECTORY with the shipped uHub schema/database if it isn't already present
// (mirrors pantry-api's init-db.cjs seeding pattern for a named Docker volume).
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const { ensureLegacyCore, upgradeLegacyProducts, importLegacyEpisodes } = require('./legacy-compat.cjs');

const dataDir = process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data');
const dbPath = path.join(dataDir, 'database.sqlite');
const seedPath = path.join(process.cwd(), 'seed', 'database.sqlite');

if (process.env.UHUB_REQUIRE_MIGRATION === '1') {
  const report = JSON.parse(fs.readFileSync(path.join(dataDir, 'testing01-migration.json'), 'utf8'));
  if (report.version !== 1 || !report.completedAt || !report.sourceFingerprint) {
    throw new Error('The configured data directory has no completed Testing01 migration.');
  }
  for (const filename of ['database.sqlite', 'memebox.sqlite', 'usersAddedProfileAndCoverImages.sqlite']) {
    if (!fs.existsSync(path.join(dataDir, filename))) throw new Error(`Migrated database is missing: ${filename}`);
  }
}

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

if (!fs.existsSync(dbPath) && fs.existsSync(seedPath)) {
  fs.copyFileSync(seedPath, dbPath);
  console.log('[init-data] Seeded database.sqlite from bundled seed file.');
} else {
  console.log('[init-data] Existing database.sqlite found (or no seed available); leaving as-is.');
}

// MemeBox schema/migration is owned by server/meme-db.ts, never recreated in the account database.
const db = new Database(dbPath);
ensureLegacyCore(db);
upgradeLegacyProducts(db);

// Older shipped schemas lack fields used by the current store, gallery and unread-status routes.
db.transaction(() => {
  const addColumns = (table, columns) => {
    const existing = new Set(db.prepare(`PRAGMA table_info("${table}")`).all().map(column => column.name));
    for (const [name, definition] of columns) {
      if (existing.has(name)) continue;
      db.exec(`ALTER TABLE "${table}" ADD COLUMN "${name}" ${definition}`);
      console.log(`[init-data] Added missing ${table}.${name}.`);
    }
  };
  db.exec(`
    CREATE TABLE IF NOT EXISTS MainHubUpgradeV001ForProducts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, subtitle TEXT, description TEXT,
      price REAL, image_url TEXT, store_type TEXT, user_id INTEGER
    );
    CREATE TABLE IF NOT EXISTS MainHubUpgradeV001ForBroadcasts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, name TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS user_stores (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
      name TEXT NOT NULL, subtitle TEXT, description TEXT, badge_url TEXT, banner_url TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS chatroom_unread_status (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id),
      chatroom_room_name TEXT NOT NULL, has_unread INTEGER NOT NULL DEFAULT 0,
      UNIQUE(user_id, chatroom_room_name)
    );
  `);
  addColumns('MainHubUpgradeV001ForProducts', [
    ['store_id', 'INTEGER'], ['user_store_id', 'INTEGER'], ['payment_method', 'TEXT'],
    ['payment_url', 'TEXT'], ['is_in_trash', 'INTEGER NOT NULL DEFAULT 0'],
    ['sku_id', 'TEXT'], ['url', 'TEXT'], ['created_at', 'TEXT'],
  ]);
  addColumns('MainHubUpgradeV001ForBroadcasts', [
    ['image_url', 'TEXT'], ['click_url', 'TEXT'], ['description', 'TEXT'],
    ['display_order', 'INTEGER NOT NULL DEFAULT 0'], ['created_at', 'TEXT'],
  ]);
  for (const table of ['MainHubUpgradeV001ForProducts', 'MainHubUpgradeV001ForBroadcasts']) {
    db.exec(`CREATE TRIGGER IF NOT EXISTS "${table}_created_at_default"
      AFTER INSERT ON "${table}" WHEN NEW.created_at IS NULL
      BEGIN UPDATE "${table}" SET created_at = CURRENT_TIMESTAMP WHERE id = NEW.id; END`);
  }
  db.prepare("UPDATE MainHubUpgradeV001ForProducts SET store_id = 0 WHERE store_type = 'main' AND store_id IS NULL").run();
})();

// Heal older uhub_data volumes that predate the role/admin columns auth.ts relies on for signup/login.
const usersTableExists = db
  .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'")
  .get();

if (usersTableExists) {
  const existingUserColumns = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  const requiredUserColumns = [
    ['profile_image_url', 'TEXT'],
    ['cover_photo_url', 'TEXT'],
    ['is_high_high_high_admin', 'INTEGER NOT NULL DEFAULT 0'],
    ['is_high_high_admin', 'INTEGER NOT NULL DEFAULT 0'],
    ['is_high_admin', 'INTEGER NOT NULL DEFAULT 0'],
    ['is_special_user', 'INTEGER NOT NULL DEFAULT 0'],
    ['is_special_special_user', 'INTEGER NOT NULL DEFAULT 0'],
    ['is_special_special_special_user', 'INTEGER NOT NULL DEFAULT 0'],
    ['is_blocked', 'INTEGER NOT NULL DEFAULT 0'],
    ['is_banned_from_chatrooms', 'INTEGER NOT NULL DEFAULT 0'],
    ['is_new_user', 'INTEGER NOT NULL DEFAULT 0'],
  ];

  for (const [columnName, columnDefinition] of requiredUserColumns) {
    if (!existingUserColumns.includes(columnName)) {
      db.exec(`ALTER TABLE users ADD COLUMN ${columnName} ${columnDefinition}`);
      console.log(`[init-data] Added missing users.${columnName} column.`);
    }
  }
  console.log('[init-data] users table role/admin columns verified.');
} else {
  console.log('[init-data] users table not found; skipping role/admin column check.');
}

// Social Media Posts ("My Posts" / "My Feed") tables.
db.exec(`
  CREATE TABLE IF NOT EXISTS SocialMediaPosts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    content TEXT NOT NULL,
    upvotes INTEGER NOT NULL DEFAULT 0,
    downvotes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    is_edited INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS SocialMediaPostVotes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    vote_type INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(post_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS SocialMediaPostFavorites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(post_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS SocialMediaPostComments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL,
    user_id INTEGER,
    content TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS UserPrivacySettings (
    user_id INTEGER PRIMARY KEY,
    allow_logged_in_friends_list INTEGER NOT NULL DEFAULT 1,
    allow_anonymous_posts INTEGER NOT NULL DEFAULT 1,
    allow_anonymous_interactions INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS SocialMediaPostAnonymousVotes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL,
    visitor_id TEXT NOT NULL,
    vote_type INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(post_id, visitor_id)
  );
`);
console.log('[init-data] SocialMediaPosts tables verified.');

// Real user-created broadcasts/episodes (separate from MainHubUpgradeV001ForBroadcasts, which is
// already used unfiltered for the UnionNews14 image carousel - reusing it here would leak into that carousel).
db.exec(`
  CREATE TABLE IF NOT EXISTS UserBroadcasts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS UserBroadcastEpisodes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    broadcast_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    media_url TEXT,
    media_type TEXT,
    cover_image_url TEXT,
    scheduled_at TEXT,
    tags TEXT,
    website TEXT,
    upvotes INTEGER NOT NULL DEFAULT 0,
    downvotes INTEGER NOT NULL DEFAULT 0,
    is_edited INTEGER NOT NULL DEFAULT 0,
    last_played_at TEXT,
    play_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS UserBroadcastEpisodePlays (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    episode_id INTEGER NOT NULL,
    completed_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS UserBroadcastEpisodeMedia (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    episode_id INTEGER NOT NULL,
    media_url TEXT NOT NULL,
    media_type TEXT NOT NULL,
    display_order INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS UserBroadcastEpisodeVotes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    episode_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    vote_type INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(episode_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS UserBroadcastEpisodeFavorites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    episode_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(episode_id, user_id)
  );
  CREATE TABLE IF NOT EXISTS UserBroadcastEpisodeComments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    episode_id INTEGER NOT NULL,
    user_id INTEGER,
    content TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);
const episodeColumns = db.prepare('PRAGMA table_info(UserBroadcastEpisodes)').all().map((c) => c.name);
if (!episodeColumns.includes('last_played_at')) {
  db.exec('ALTER TABLE UserBroadcastEpisodes ADD COLUMN last_played_at TEXT');
}
if (!episodeColumns.includes('play_count')) {
  db.exec('ALTER TABLE UserBroadcastEpisodes ADD COLUMN play_count INTEGER NOT NULL DEFAULT 0');
}
console.log('[init-data] UserBroadcasts/UserBroadcastEpisodes tables verified.');
importLegacyEpisodes(db);

db.exec(`
  CREATE TABLE IF NOT EXISTS UhubManagedCarouselItems (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slot TEXT NOT NULL,
    image_url TEXT NOT NULL,
    title TEXT,
    description TEXT,
    price TEXT,
    website TEXT,
    button_number INTEGER,
    display_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);
console.log('[init-data] UhubManagedCarouselItems table verified.');
if (!db.prepare('PRAGMA table_info(UhubManagedCarouselItems)').all().some(column => column.name === 'button_number')) {
  db.exec('ALTER TABLE UhubManagedCarouselItems ADD COLUMN button_number INTEGER');
}

// Main Cart: saved-for-later flag plus snapshots for carousel entries, which are not store products.
const cartColumns = new Set(db.prepare('PRAGMA table_info(MainHubUpgradeV001ForInternalCart)').all().map(column => column.name));
for (const [name, definition] of [
  ['saved_for_later', 'INTEGER NOT NULL DEFAULT 0'],
  ['carousel_item_id', 'INTEGER'],
  ['item_name', 'TEXT'],
  ['item_price', 'TEXT'],
  ['item_image_url', 'TEXT'],
  ['item_sku', 'TEXT'],
]) {
  if (!cartColumns.has(name)) db.exec(`ALTER TABLE MainHubUpgradeV001ForInternalCart ADD COLUMN ${name} ${definition}`);
}
console.log('[init-data] MainHubUpgradeV001ForInternalCart Main Cart columns verified.');

// Import previously hard-coded display entries once. The marker preserves intentionally empty collections.
db.exec('CREATE TABLE IF NOT EXISTS UhubCarouselDefaultsImported (slot TEXT PRIMARY KEY)');
const defaultCover = '/defaultUminionUassets/defaultUminionUbanneriArt06,505.19.jpg';
const today = new Date();
const eventDate = new Date(today.getFullYear(), today.getMonth() + (today.getDate() >= 25 ? 1 : 0), 24);
const defaults = {
  'left-top': [
    { image_url: '/includesUserPictures/Uminionad001.webp', title: `Next Union Event: ${eventDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })} 9am to 9pm` },
    { image_url: '/includesUserPictures/WYSad001.webp', title: 'AD - Sponsored By: WhatsYorStory.com', website: 'https://WhatsYorStory.com' },
    { image_url: '/includesUserPictures/Uminionad001.webp', title: `Next Union Event: ${eventDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} (9am to 9pm)` },
    { image_url: '/includesUserPictures/WYSad001.webp', title: 'AD - Sponsored By: WhatsYorStory.com', website: 'https://WhatsYorStory.com' },
  ],
  left: [
    { image_url: '/includesUserPictures/UkraineLogo001.webp', title: 'Ukraine Poster', price: 'u24.gov.ua', website: 'https://u24.gov.ua' },
    // Quest 50 (2026-12-12): the tapestry is retired; the T-shirt shows in its place (two T-shirts is fine).
    { image_url: '/includesUserPictures/Tshirtbatchversion001.webp', title: 'Union Shirts' },
    { image_url: '/includesUserPictures/Tshirtbatchversion001.webp', title: 'Union Shirts' },
  ],
  right: [14, 15, 16].map((number, index) => ({
    image_url: `/includesUserPictures/UminionLogo0${number}.00.2024Classic.webp`,
    title: `Sister Union #${number}: ${['Union News', 'Union Radio', 'Union Drive'][index]} - 2024 Classic`,
    price: '$69.95',
    website: `https://page001.uminion.com/cart/?add-to-cart=UStoreButton005.0${26 + index}.01A`,
  })),
  cover: [{ image_url: defaultCover }],
  center: [{ image_url: '/uhub/dist/UminionAnchor.png' }],
  bottom: [
    { image_url: '', title: 'Become an Official Member of the Union via getting your Union Card Today!', website: 'https://page001.uminion.com/product/official-uminion-union-card/' },
    { image_url: defaultCover },
  ],
};
db.transaction(() => {
  const imported = db.prepare('SELECT slot FROM UhubCarouselDefaultsImported WHERE slot = ?');
  const existing = db.prepare('SELECT COUNT(*) AS count FROM UhubManagedCarouselItems WHERE slot = ?');
  const insert = db.prepare('INSERT INTO UhubManagedCarouselItems (slot, image_url, title, description, price, website, display_order) VALUES (?, ?, ?, ?, ?, ?, ?)');
  for (const [slot, entries] of Object.entries(defaults)) {
    if (imported.get(slot)) continue;
    const additive = ['cover', 'center', 'bottom'].includes(slot);
    if (additive || existing.get(slot).count === 0) {
      if (additive) db.prepare('UPDATE UhubManagedCarouselItems SET display_order = display_order + ? WHERE slot = ?').run(entries.length, slot);
      entries.forEach((item, index) => insert.run(slot, item.image_url, item.title || null, null, item.price || null, item.website || null, index));
    }
    db.prepare('INSERT INTO UhubCarouselDefaultsImported (slot) VALUES (?)').run(slot);
  }
})();
console.log('[init-data] Editable carousel defaults imported (existing collections preserved).');

// Quest 44 (README 13.012): saved links to the giant originals in /StoreProductsAndImagery (40-378 MB PNGs)
// now point at the small web versions in /includesUserPictures (shipped with the site from the repo).
// Runs once (marker), touches only rows still pointing at a /StoreProductsAndImagery/*.png address
// (including the retired page001.uminion.com host), and never deletes anything. The originals stay on the server.
db.transaction(() => {
  const marker = 'web-pictures-v1';
  if (db.prepare('SELECT slot FROM UhubCarouselDefaultsImported WHERE slot = ?').get(marker)) return;
  const oldAddress = /^(?:https?:\/\/(?:www\.|page001\.)?uminion\.com)?\/StoreProductsAndImagery\/([^/?#]+)\.png$/i;
  let changed = 0;
  for (const table of ['UhubManagedCarouselItems', 'MainHubUpgradeV001ForBroadcasts']) {
    const exists = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
    if (!exists) continue;
    const rows = db.prepare(`SELECT id, image_url FROM "${table}" WHERE image_url LIKE '%/StoreProductsAndImagery/%'`).all();
    const update = db.prepare(`UPDATE "${table}" SET image_url = ? WHERE id = ?`);
    for (const row of rows) {
      const match = oldAddress.exec(String(row.image_url).trim());
      if (!match) continue;
      update.run(`/includesUserPictures/${match[1]}.webp`, row.id);
      changed += 1;
    }
  }
  db.prepare('INSERT INTO UhubCarouselDefaultsImported (slot) VALUES (?)').run(marker);
  console.log(`[init-data] Web pictures: ${changed} saved image link(s) moved to /includesUserPictures.`);
})();

// Quest 50 (2026-12-12): saved links to the old private-folder pictures under /includes/ move to their small WebP
// copies in /includesUserPictures, and the retired tapestry becomes the T-shirt. Runs once (marker), never deletes rows.
db.transaction(() => {
  const marker = 'web-pictures-v2-includes-tapestry';
  if (db.prepare('SELECT slot FROM UhubCarouselDefaultsImported WHERE slot = ?').get(marker)) return;
  const oldIncludes = /^(?:https?:\/\/(?:www\.|page001\.)?uminion\.com)?\/includes\/([^/?#]+)\.(?:png|gif|jpe?g)$/i;
  const tshirt = '/includesUserPictures/Tshirtbatchversion001.webp';
  let moved = 0;
  let retired = 0;
  for (const table of ['UhubManagedCarouselItems', 'MainHubUpgradeV001ForBroadcasts']) {
    const exists = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
    if (!exists) continue;
    const update = db.prepare(`UPDATE "${table}" SET image_url = ? WHERE id = ?`);
    for (const row of db.prepare(`SELECT id, image_url FROM "${table}" WHERE image_url LIKE '%/includes/%'`).all()) {
      const match = oldIncludes.exec(String(row.image_url).trim());
      if (!match) continue;
      update.run(`/includesUserPictures/${match[1]}.webp`, row.id);
      moved += 1;
    }
    for (const row of db.prepare(`SELECT id FROM "${table}" WHERE image_url LIKE '%TapestryVersion001%'`).all()) {
      update.run(tshirt, row.id);
      retired += 1;
    }
  }
  const tapestryCarouselItems = db.prepare("UPDATE UhubManagedCarouselItems SET title = 'Union Shirts', price = NULL, website = NULL WHERE image_url = ? AND title LIKE '%Tapestry%'").run(tshirt);
  db.prepare('INSERT INTO UhubCarouselDefaultsImported (slot) VALUES (?)').run(marker);
  console.log(`[init-data] Web pictures v2: ${moved} /includes link(s) moved, ${retired} tapestry picture(s) replaced by the T-shirt (${tapestryCarouselItems.changes} carousel title(s) updated).`);
})();

// Quest 50: catalog of the ORIGINAL pictures that open on click. The files live in DATA_DIRECTORY/originals/<folder>/
// (filled by scripts/make-original-pictures.cjs, never in git); catalog.json there is imported on every start.
// Pictures are files, never stored inside the database: big files in SQLite would slow every query down.
db.exec(`CREATE TABLE IF NOT EXISTS UhubPictureOriginals (
  web_path TEXT PRIMARY KEY,
  original_path TEXT NOT NULL,
  legacy_path TEXT,
  bytes INTEGER,
  width INTEGER,
  height INTEGER,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`);
{
  const catalogPath = path.join(dataDir, 'originals', 'catalog.json');
  if (fs.existsSync(catalogPath)) {
    try {
      const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
      const upsert = db.prepare(`INSERT INTO UhubPictureOriginals (web_path, original_path, legacy_path, bytes, width, height, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(web_path) DO UPDATE SET original_path = excluded.original_path, legacy_path = excluded.legacy_path,
          bytes = excluded.bytes, width = excluded.width, height = excluded.height, updated_at = CURRENT_TIMESTAMP`);
      db.transaction(() => {
        for (const [webPath, entry] of Object.entries(catalog)) {
          upsert.run(webPath, entry.original, entry.legacy || null, entry.bytes || null, entry.width || null, entry.height || null);
        }
      })();
      console.log(`[init-data] Picture originals: ${Object.keys(catalog).length} catalogued from ${catalogPath}.`);
    } catch (error) {
      console.error('[init-data] Picture originals catalog could not be read:', error.message);
    }
  } else {
    console.log('[init-data] Picture originals: no catalog yet (clicks use the old picture locations until scripts/make-original-pictures.cjs runs).');
  }
}

db.transaction(() => {
  const marker = 'banner-button-links-v1';
  if (db.prepare('SELECT slot FROM UhubCarouselDefaultsImported WHERE slot = ?').get(marker)) return;
  const redBanner = '/uhub/dist/umimatch-banner.jpg';
  const blueBanner = '/uhub/dist/food-clothing-pantry-banner.jpg';
  db.prepare(`UPDATE UhubManagedCarouselItems SET image_url = ?, button_number = 3
    WHERE slot = 'bottom' AND image_url = ? AND COALESCE(title, '') = ''
      AND COALESCE(website, '') = '' AND COALESCE(description, '') = ''
      AND COALESCE(price, '') = '' AND button_number IS NULL`).run(redBanner, defaultCover);
  const cover = db.prepare("SELECT id, image_url FROM UhubManagedCarouselItems WHERE slot = 'cover' ORDER BY display_order, id").all();
  if (!cover.some(item => item.image_url === blueBanner) && cover.some(item => item.image_url === defaultCover) && cover.length < 10) {
    cover.forEach((item, index) => db.prepare('UPDATE UhubManagedCarouselItems SET display_order = ? WHERE id = ?').run(index === 0 ? 0 : index + 1, item.id));
    db.prepare(`INSERT INTO UhubManagedCarouselItems(slot, image_url, button_number, display_order)
      VALUES ('cover', ?, 5, 1)`).run(blueBanner);
  }
  db.prepare('INSERT INTO UhubCarouselDefaultsImported(slot) VALUES (?)').run(marker);
})();

db.exec(`
  CREATE TABLE IF NOT EXISTS UmiMatchProfiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER UNIQUE NOT NULL,
    bio TEXT DEFAULT '',
    city TEXT DEFAULT '',
    gender TEXT DEFAULT '',
    interested_in TEXT DEFAULT '',
    max_distance INTEGER DEFAULT 100,
    allow_anyone INTEGER NOT NULL DEFAULT 0,
    image1 TEXT,
    image2 TEXT,
    image3 TEXT,
    image4 TEXT,
    image5 TEXT,
    is_enrolled INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    priority_image TEXT DEFAULT 'image1',
    area_lat REAL,
    area_lng REAL,
    adult_confirmed_at TEXT,
    terms_accepted_at TEXT
  );
  CREATE TABLE IF NOT EXISTS UmiMatchSwipes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    target_user_id INTEGER NOT NULL,
    action TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, target_user_id)
  );
  CREATE TABLE IF NOT EXISTS UmiMatchMessages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sender_id INTEGER NOT NULL,
    receiver_id INTEGER NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    read_at TEXT
  );
  CREATE TABLE IF NOT EXISTS DeletedUmiMatchAccounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    profile_json TEXT,
    swipes_json TEXT,
    messages_json TEXT,
    deleted_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS DeletedUserAccounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    user_json TEXT,
    deleted_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);
const umiMatchProfileColumns = db.prepare('PRAGMA table_info(UmiMatchProfiles)').all().map((c) => c.name);
if (!umiMatchProfileColumns.includes('is_enrolled')) db.exec('ALTER TABLE UmiMatchProfiles ADD COLUMN is_enrolled INTEGER NOT NULL DEFAULT 0');
if (!umiMatchProfileColumns.includes('deleted_at')) db.exec('ALTER TABLE UmiMatchProfiles ADD COLUMN deleted_at TEXT');
// Quest 62 (2026-12-12, README 13.040): the code already read/wrote priority_image and lat/lng, but those columns never existed,
// so saving UmiMatch Settings failed for everyone. Rough location only (area_lat/area_lng, snapped to ~1.7 miles; never exact).
for (const [column, type] of [['priority_image', "TEXT DEFAULT 'image1'"], ['area_lat', 'REAL'], ['area_lng', 'REAL'],
  ['adult_confirmed_at', 'TEXT'], ['terms_accepted_at', 'TEXT']]) {
  if (!umiMatchProfileColumns.includes(column)) db.exec(`ALTER TABLE UmiMatchProfiles ADD COLUMN ${column} ${type}`);
}
const umiMatchMessageColumns = db.prepare('PRAGMA table_info(UmiMatchMessages)').all().map((c) => c.name);
if (!umiMatchMessageColumns.includes('read_at')) db.exec('ALTER TABLE UmiMatchMessages ADD COLUMN read_at TEXT');
db.exec(`
  CREATE TABLE IF NOT EXISTS UmiMatchBlocks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    blocked_user_id INTEGER NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, blocked_user_id)
  );
  CREATE TABLE IF NOT EXISTS UmiMatchReports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reporter_id INTEGER NOT NULL,
    reported_user_id INTEGER NOT NULL,
    reason TEXT NOT NULL,
    details TEXT,
    profile_json TEXT,
    messages_json TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    reviewed_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_umimatch_swipes_target ON UmiMatchSwipes(target_user_id, action);
  CREATE INDEX IF NOT EXISTS idx_umimatch_messages_pair ON UmiMatchMessages(sender_id, receiver_id, id);
  CREATE INDEX IF NOT EXISTS idx_umimatch_messages_unread ON UmiMatchMessages(receiver_id, read_at);
  CREATE INDEX IF NOT EXISTS idx_umimatch_blocks_blocked ON UmiMatchBlocks(blocked_user_id);
`);
console.log('[init-data] UmiMatch tables verified.');

db.exec(`
  CREATE TABLE IF NOT EXISTS MillionPixels (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    x INTEGER NOT NULL,
    y INTEGER NOT NULL,
    color TEXT NOT NULL DEFAULT '#ffffff',
    change_count INTEGER NOT NULL DEFAULT 0,
    next_cost_tickets INTEGER NOT NULL DEFAULT 1,
    last_changed_by INTEGER,
    last_changed_at TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(x, y)
  );
  CREATE TABLE IF NOT EXISTS MillionPixelHistory (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    pixel_x INTEGER NOT NULL,
    pixel_y INTEGER NOT NULL,
    change_number INTEGER NOT NULL,
    color TEXT NOT NULL,
    changed_by_user_id INTEGER NOT NULL,
    changed_at TEXT DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(pixel_x, pixel_y, change_number)
  );
  CREATE TABLE IF NOT EXISTS MillionPixelUserTickets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER UNIQUE NOT NULL,
    total_pixeltickets INTEGER NOT NULL DEFAULT 1000,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);
console.log('[init-data] MillionPixel tables verified.');

// Quest 7 (2026-12-12): chat reads messages by room (and newest first); without an index every read scanned the whole table.
{
  const hasMessages = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'messages'").get();
  if (hasMessages) db.exec('CREATE INDEX IF NOT EXISTS idx_messages_room_timestamp ON messages(room, timestamp)');
}

db.close();

// Quest 8 (2026-12-12): MemeBox pictures move OUT of the database into files.
// Old posts stored each picture as a "data:image/...;base64,..." text inside MemeImplementation001Images (27 MB for
// 85 pictures), so every feed request read and sent all of it (26 MB, 35-96 s). Each one becomes a file in
// DATA_DIRECTORY/uploads/memes/<uuid>.<ext>, the row keeps only its /api/uploads/memes/... address, and the
// uHub API makes the small WebP copies (server/picture-assets.ts). Comment pictures get the same treatment.
// Runs once (marker). A full backup of memebox.sqlite is written first to DATA_DIRECTORY/backups/.
// Undo: stop the API, copy the backup back over memebox.sqlite (README 13.016).
{
  const memePath = path.join(dataDir, 'memebox.sqlite');
  if (fs.existsSync(memePath)) {
    const { randomUUID } = require('crypto');
    const meme = new Database(memePath);
    try {
      meme.exec('CREATE TABLE IF NOT EXISTS UhubDataMigrations (name TEXT PRIMARY KEY, ran_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)');
      const marker = 'meme-pictures-to-files-v1';
      if (!meme.prepare('SELECT name FROM UhubDataMigrations WHERE name = ?').get(marker)) {
        const pending = (table) => {
          const exists = meme.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
          return exists ? meme.prepare(`SELECT COUNT(*) AS n FROM "${table}" WHERE image_url LIKE 'data:image/%'`).get().n : 0;
        };
        const total = pending('MemeImplementation001Images') + pending('MemeImplementation001Comments');
        if (total > 0) {
          const backupDir = path.join(dataDir, 'backups');
          fs.mkdirSync(backupDir, { recursive: true });
          const backupPath = path.join(backupDir, `memebox.before-quest8-${new Date().toISOString().replace(/[:.]/g, '-')}.sqlite`);
          meme.prepare('VACUUM INTO ?').run(backupPath);
          console.log(`[init-data] MemeBox backup written before moving pictures to files: ${backupPath}`);
        }
        const memesDir = path.join(dataDir, 'uploads', 'memes');
        fs.mkdirSync(memesDir, { recursive: true });
        const extensionFor = { jpeg: 'jpg', jpg: 'jpg', png: 'png', gif: 'gif', webp: 'webp' };
        let moved = 0;
        let skipped = 0;
        for (const table of ['MemeImplementation001Images', 'MemeImplementation001Comments']) {
          const exists = meme.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
          if (!exists) continue;
          const ids = meme.prepare(`SELECT id FROM "${table}" WHERE image_url LIKE 'data:image/%'`).all().map(row => row.id);
          const read = meme.prepare(`SELECT image_url FROM "${table}" WHERE id = ?`);
          const update = meme.prepare(`UPDATE "${table}" SET image_url = ? WHERE id = ?`);
          for (const id of ids) {
            const value = String(read.get(id).image_url);
            const match = /^data:image\/(jpeg|jpg|png|gif|webp);base64,([\s\S]+)$/i.exec(value);
            if (!match) { skipped += 1; continue; }
            const bytes = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
            if (!bytes.length) { skipped += 1; continue; }
            const fileName = `${randomUUID()}.${extensionFor[match[1].toLowerCase()]}`;
            fs.writeFileSync(path.join(memesDir, fileName), bytes);
            update.run(`/api/uploads/memes/${fileName}`, id);
            moved += 1;
          }
        }
        meme.prepare('INSERT INTO UhubDataMigrations (name) VALUES (?)').run(marker);
        if (moved) meme.exec('VACUUM');
        console.log(`[init-data] MemeBox pictures: ${moved} moved from the database into files${skipped ? `, ${skipped} left as they were (not a readable picture)` : ''}.`);
      }
    } finally {
      meme.close();
    }
  }
}
