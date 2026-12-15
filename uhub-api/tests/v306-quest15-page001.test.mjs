// README 21.014 (V3.06, Quest 15): page001.uminion.com is retired. These checks keep it from coming back in code, and prove the
// start-up clean-up rewrites saved links in the database to www.uminion.com.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import Database from 'better-sqlite3';

const require = createRequire(import.meta.url);
const repo = new URL('../../', import.meta.url);
const read = path => readFile(new URL(path, repo), 'utf8');

test('no source file links to the retired page001 host', async () => {
  const files = [
    'wp-content/themes/astra-child/front-page.php',
    'includes/uhub/index.html',
    'includes/uhub/src/main.tsx',
    'includes/uhub/src/App.tsx',
    'includes/uhub/src/features/profile/MainUhubFeatureV001ForMyProfileModal.tsx',
    'includes/pantry-finder/src/pages/home/host-pantry-form.tsx',
    'uhub-api/scripts/init-data.cjs',
  ];
  for (const file of files) {
    const text = await read(file);
    // init-data.cjs may still RECOGNISE the old host inside its picture-migration patterns ("page001\.").
    assert.ok(!/page001\.uminion\.com/i.test(text), `${file} still links to page001.uminion.com`);
  }
  const frontPage = await read('wp-content/themes/astra-child/front-page.php');
  assert.ok(!frontPage.includes('FrontPage001'), 'the front page mount div was renamed');
  assert.ok(frontPage.includes('id="emojiLineForGitHubQuest34onFrontPage"'), 'the uHub mount div is still on the front page');
  assert.ok(!/Page002\.uminion\.com/i.test(frontPage), 'the Beta Button no longer links to a retired page host');
  const main = await read('includes/uhub/src/main.tsx');
  assert.ok(main.includes("'emojiLineForGitHubQuest34onFrontPage'"), 'the uHub mounts into the renamed div');
});

test('start-up clean-up moves saved page001 links to www.uminion.com, once, without touching other text', () => {
  const db = new Database(':memory:');
  db.exec(`CREATE TABLE UhubManagedCarouselItems (id INTEGER PRIMARY KEY, slot TEXT, image_url TEXT NOT NULL, title TEXT, website TEXT);
    CREATE TABLE MainHubUpgradeV001ForProducts (id INTEGER PRIMARY KEY, name TEXT, payment_url TEXT, sku_id TEXT);`);
  db.prepare("INSERT INTO UhubManagedCarouselItems (slot, image_url, title, website) VALUES ('right', '/a.webp', 'page001.uminion.com stays in titles', 'https://page001.uminion.com/cart/?add-to-cart=X1')").run();
  db.prepare("INSERT INTO UhubManagedCarouselItems (slot, image_url, website) VALUES ('right', 'http://page001.uminion.com/wp-content/a.png', 'https://u24.gov.ua')").run();
  db.prepare("INSERT INTO MainHubUpgradeV001ForProducts (name, payment_url) VALUES ('Shirt', '//page001.uminion.com/product/shirt/')").run();
  const initV306 = require('../scripts/init-v306.cjs');
  initV306(db);
  initV306(db); // running again changes nothing
  const rows = db.prepare('SELECT title, website, image_url FROM UhubManagedCarouselItems ORDER BY id').all();
  assert.equal(rows[0].website, 'https://www.uminion.com/cart/?add-to-cart=X1');
  assert.equal(rows[0].title, 'page001.uminion.com stays in titles', 'only link columns are rewritten');
  assert.equal(rows[1].image_url, 'https://www.uminion.com/wp-content/a.png');
  assert.equal(rows[1].website, 'https://u24.gov.ua');
  assert.equal(db.prepare('SELECT payment_url FROM MainHubUpgradeV001ForProducts').get().payment_url, '//www.uminion.com/product/shirt/');
  db.close();
});

test('the WordPress store bridge turns a SKU cart link into a product id before WooCommerce reads it', async () => {
  const bridge = await read('wp-content/themes/astra-child/inc/uminion-store-bridge.php');
  assert.match(bridge, /add_action\('wp_loaded', function \(\) \{\s*if \(!isset\(\$_REQUEST\['add-to-cart'\]\)/);
  assert.ok(bridge.includes('wc_get_product_id_by_sku($wanted)'));
  assert.match(bridge, /\}, 1\);\s*$/, 'runs before WooCommerce\'s own add-to-cart handler (priority 20)');
});
