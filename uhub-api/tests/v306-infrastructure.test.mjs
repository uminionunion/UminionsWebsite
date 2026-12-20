// README 21.015 (V3.06): WordPress on a named volume, Apache safety settings, WordPress on 127.0.0.1 only, sqlite-web passwords,
// and the deploy rule: the VPS keeps its own edits to the database and JWT lines, so those lines must never change here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const repo = new URL('../../', import.meta.url);
const read = path => readFile(new URL(path, repo), 'utf8');

test('docker-compose.yml keeps the lines the VPS edits exactly as they were (deploy: git stash / pull / stash pop)', async () => {
  const lines = (await read('docker-compose.yml')).split('\n');
  // These four lines hold placeholders in Git and real values on the VPS. Changing them, or the lines right next to
  // them, makes "git stash pop" conflict during Salem's deploy.
  assert.equal(lines[11], '      WORDPRESS_DB_HOST: uminionmysql');
  assert.equal(lines[12], '      WORDPRESS_DB_USER: secret001');
  assert.equal(lines[13], '      WORDPRESS_DB_PASSWORD: secret002');
  assert.equal(lines[14], '      WORDPRESS_DB_NAME: secret003');
  assert.equal(lines[15], '    ports:');
  const jwt = lines.findIndex(line => line.includes('JWT_SECRET:'));
  assert.equal(lines[jwt], '      JWT_SECRET: secret004');
  assert.equal(lines[jwt - 1], '      DATA_DIRECTORY: /app/data');
  assert.equal(lines[jwt + 1], '    volumes:');
});

test('WordPress is reachable only through nginx on the same server, and lives in a named volume', async () => {
  const compose = await read('docker-compose.yml');
  assert.ok(compose.includes('      - "127.0.0.1:4002:80"'), 'port 4002 listens on 127.0.0.1 only');
  assert.ok(!/^\s*- "4002:80"/m.test(compose), 'no port open to the whole internet');
  assert.ok(compose.includes('      - wordpress_site:/var/www/html'));
  assert.match(compose, /wordpress_site:\n {4}name: uminion_wordpress_site/);
  assert.ok(!/down -v|volume prune/.test(compose.replace(/#.*$/gm, '')), 'no command that deletes volumes');
});

test('the WordPress image carries Astra, WooCommerce and Stripe and puts them back only when missing', async () => {
  const dockerfile = await read('Dockerfile');
  assert.ok(dockerfile.includes('a2enconf uminion-security'));
  assert.ok(dockerfile.includes('fetch-uminion-wordpress-extensions'));
  const fetch = await read('scripts/fetch-wordpress-extensions.sh');
  for (const slug of ['fetch theme astra', 'fetch plugin woocommerce', 'fetch plugin woocommerce-gateway-stripe']) assert.ok(fetch.includes(slug));
  assert.match(fetch, /exit 0\s*$/, 'a failed download never fails the build');
  const start = await read('scripts/start-wordpress.sh');
  assert.ok(start.includes('if [ ! -e "$target" ]'), 'an existing copy is never replaced');
  assert.ok(start.indexOf('cp -a /opt/uminion-assets/.') < start.indexOf('exec docker-entrypoint.sh'));
  const preview = await read('Dockerfile.preview');
  assert.ok(preview.includes('uminion-security') && preview.includes('fetch-uminion-wordpress-extensions'));
});

test('Apache limits request size, sends safety headers and closes secret files and the old /includes/*.php', async () => {
  const conf = await read('apache-uminion-security.conf');
  assert.match(conf, /^LimitRequestBody 67108864$/m);
  // ~~(memes\/posts|unionradio\/upload)~~ (22.051: TheGardenBux posts are big streamed uploads too)
  assert.match(conf, /<LocationMatch "\^\/api\/\(memes\/posts\|gardenbux\/posts\|unionradio\/upload\)\/\?\$">\s*LimitRequestBody 0/);
  assert.ok(conf.includes('Header setifempty X-Frame-Options "SAMEORIGIN"'), 'SAMEORIGIN, so the checkout can open inside the uHub');
  assert.ok(!conf.includes('X-Frame-Options "DENY"'));
  assert.ok(conf.includes('https://js.stripe.com'));
  assert.ok(conf.includes('sqlite|sqlite3|db|env|bak'));
  assert.ok(conf.includes('(?i)^/includes/[^/]*\\.php$'));
  const proxy = await read('apache-uhub-proxy.conf');
  assert.ok(!/^LimitRequestBody 0$/m.test(proxy), 'the old "no limit" line is gone');
  // Every big streamed upload route must be in Apache's exception list (or stay under 64 MB).
  const streamed = await read('uhub-api/server/streamed-uploads.ts');
  for (const route of ['memes\\/posts', 'unionradio\\/upload']) assert.ok(streamed.includes(route));
});

test('the one-time volume move script only reads the old volume', async () => {
  const script = await read('scripts/vps-move-wordpress-to-named-volume.sh');
  assert.ok(script.includes('"$source_volume":/from:ro'));
  assert.ok(script.includes("target='uminion_wordpress_site'"));
  assert.ok(!/docker volume rm|volume prune|rm -rf/.test(script));
});
