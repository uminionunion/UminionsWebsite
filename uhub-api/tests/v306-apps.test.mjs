// README 21.017 (V3.06): the website installs as an app (manifest + service worker), and apps/uminion-app wraps it for
// Android and iPhone. These checks keep the store rules and the "never cache private things" rule from breaking.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import vm from 'node:vm';

const repo = new URL('../../', import.meta.url);
const read = path => readFile(new URL(path, repo), 'utf8');
const exists = path => access(new URL(path, repo)).then(() => true, () => false);

test('the manifest is valid and every icon it names exists', async () => {
  const manifest = JSON.parse(await read('app-web/uminion.webmanifest'));
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable' && icon.sizes === '512x512'));
  for (const icon of manifest.icons) {
    assert.ok(icon.src.startsWith('/app-icons/'), 'not /icons/: Apache already uses that address for its own pictures');
    assert.ok(await exists(`app-web${icon.src}`), icon.src);
  }
  const frontPage = await read('wp-content/themes/astra-child/front-page.php');
  assert.ok(frontPage.includes('<link rel="manifest" href="/uminion.webmanifest">'));
  assert.ok(frontPage.includes("navigator.serviceWorker.register('/uminion-sw.js')"));
  // The social links use simple-icons' own /icons/ folder on GitHub; only OUR icons moved to /app-icons/.
  assert.ok(!frontPage.includes('simple-icons/develop/app-icons/'), 'outside icon addresses were not renamed');
  assert.ok(frontPage.includes('simple-icons/develop/icons/x.svg'));
  for (const dockerfile of ['Dockerfile', 'Dockerfile.preview']) {
    assert.ok((await read(dockerfile)).includes('COPY ./app-web /opt/uminion-assets/'), dockerfile);
  }
});

test('the service worker never answers for logins, the API, the store checkout or admin pages', async () => {
  const source = await read('app-web/uminion-sw.js');
  const listeners = {};
  const sandbox = {
    self: { addEventListener: (name, fn) => { listeners[name] = fn; }, location: { origin: 'https://www.uminion.com' } },
    caches: { match: async () => 'cached', open: async () => ({ addAll: async () => {} }), keys: async () => [] },
    fetch: async () => 'network',
    URL,
  };
  vm.runInNewContext(source, sandbox);
  const answered = path => {
    let used = false;
    listeners.fetch({
      request: { method: 'GET', url: `https://www.uminion.com${path}`, mode: 'navigate', headers: new Map() },
      respondWith: () => { used = true; },
    });
    return used;
  };
  for (const path of ['/api/auth/me', '/checkout/', '/cart/', '/my-account/', '/wp-admin/', '/wp-login.php', '/wp-json/wc/store/v1/cart',
    '/socket.io/?EIO=4', '/?rest_route=/uminion/v1/store/catalog', '/?add-to-cart=12', '/data/x', '/pantry-api/pantries']) {
    assert.equal(answered(path), false, path);
  }
  assert.equal(answered('/'), true, 'pages get the offline fallback');
  let posted = false;
  listeners.fetch({ request: { method: 'POST', url: 'https://www.uminion.com/', mode: 'navigate', headers: new Map() }, respondWith: () => { posted = true; } });
  assert.equal(posted, false, 'never touches form posts');
});

test('the Android/iPhone app opens www.uminion.com, marks itself, and asks only for what the site uses', async () => {
  const config = JSON.parse(await read('apps/uminion-app/capacitor.config.json'));
  assert.ok(config.server.url.startsWith('https://www.uminion.com/'));
  assert.match(config.appendUserAgent, /^UminionApp\//);
  const nativeApp = await read('includes/uhub/src/lib/native-app.ts');
  assert.ok(nativeApp.includes('UminionApp\\/'), 'the website recognises the app by the same mark');
  const manifest = await read('apps/uminion-app/android/app/src/main/AndroidManifest.xml');
  for (const permission of ['CAMERA', 'RECORD_AUDIO', 'ACCESS_FINE_LOCATION']) assert.ok(manifest.includes(`android.permission.${permission}`));
  const plist = await read('apps/uminion-app/ios/App/App/Info.plist');
  for (const key of ['NSCameraUsageDescription', 'NSMicrophoneUsageDescription', 'NSPhotoLibraryUsageDescription', 'NSLocationWhenInUseUsageDescription']) {
    assert.ok(plist.includes(`<key>${key}</key>`), key);
  }
  const gradle = await read('apps/uminion-app/android/app/build.gradle');
  assert.ok(gradle.includes('System.getenv("UMINION_KEYSTORE_FILE")'), 'the upload key comes from outside the repo');
});

test('store-review pages exist, and digital PixelTickets are not sold inside the apps', async () => {
  const privacy = await read('app-web/privacy-policy.html');
  const deletion = await read('app-web/delete-account.html');
  assert.ok(privacy.includes('Stripe') && privacy.includes('27 years'));
  assert.ok(deletion.includes('Delete My Account'));
  const pixel = await read('includes/uhub/src/features/profile/MillionPixelView.tsx');
  assert.ok(pixel.includes('isNativeApp'), 'Buy PixelTickets is hidden in the apps');
  const panel = await read('includes/uhub/src/features/store/CheckoutPanel.tsx');
  assert.ok(panel.includes('isNativeApp'), 'the checkout panel refuses PixelTickets in the apps');
});
