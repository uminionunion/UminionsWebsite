// README 22.058 (v3.7 UpgradingMiniFeature, Salem: "upgrade our code ... so its an app app"): phone notifications.
// Real API with a throwaway database, a fake Google (sign-in + Firebase Cloud Messaging) and a fake Apple push server (HTTP/2), with keys
// made fresh by this test. Checks: phones are saved per member, a direct message and a umiMail reach the right phone with the right
// "open" data, the signatures are real (checked with the public keys), a member's switch stops that kind, a dead phone address is
// forgotten, only the owner can remove their phone, and user id 1 sees the status. Build first: `npm run build`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import http from 'node:http';
import http2 from 'node:http2';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = path.resolve(root, '..');
const src = path.join(repo, 'includes', 'uhub', 'src');
const SECRET = 'push-22058-fixture-secret-long-enough-xyz';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const freePort = async () => {
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
};

function freshDatabase(directory) {
  const seed = new Database(path.join(root, 'seed', 'database.sqlite'), { readonly: true });
  const fixture = new Database(path.join(directory, 'database.sqlite'));
  seed.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND sql IS NOT NULL").all().forEach(row => fixture.exec(row.sql));
  seed.close();
  for (const [id, name] of [[1, 'uadmin'], [3, 'usalem'], [5, 'ugardener']]) fixture.prepare('INSERT INTO users(id,username,password) VALUES (?,?,?)').run(id, name, 'not-a-real-password');
  fixture.close();
}


const b64url = buffer => Buffer.from(buffer).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const fromB64url = text => Buffer.from(text.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

test('phone notifications: saved per member, sent to Google and Apple with real signatures, switches and dead phones respected', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22058-'));
  let child;
  let errors = '';
  const google = { tokens: 0, sends: [] };
  const apple = { sends: [] };
  const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const ec = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const googleServer = http.createServer((req, res) => {
    let raw = '';
    req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      if (req.url === '/token') {
        const assertion = new URLSearchParams(raw).get('assertion');
        const [h, c, s] = assertion.split('.');
        const ok = crypto.verify('RSA-SHA256', Buffer.from(`${h}.${c}`), rsa.publicKey, fromB64url(s));
        const claims = JSON.parse(fromB64url(c).toString());
        if (!ok || claims.scope !== 'https://www.googleapis.com/auth/firebase.messaging') { res.writeHead(401); return res.end('{}'); }
        google.tokens += 1;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ access_token: 'fake-google-access', expires_in: 3600 }));
      }
      const body = JSON.parse(raw || '{}');
      google.sends.push({ url: req.url, auth: req.headers.authorization, body });
      if (body.message?.token === 'deadAndroidPhone') { res.writeHead(404, { 'Content-Type': 'application/json' }); return res.end('{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}'); }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end('{"name":"projects/p/messages/1"}');
    });
  });
  const appleServer = http2.createServer();
  appleServer.on('stream', (stream, headers) => {
    let raw = '';
    stream.on('data', chunk => { raw += chunk; });
    stream.on('end', () => {
      const jwtText = String(headers.authorization || '').replace(/^bearer /, '');
      const [h, c, s] = jwtText.split('.');
      const ok = h && crypto.verify('sha256', Buffer.from(`${h}.${c}`), { key: ec.publicKey, dsaEncoding: 'ieee-p1363' }, fromB64url(s));
      apple.sends.push({ path: headers[':path'], topic: headers['apns-topic'], ok, header: h ? JSON.parse(fromB64url(h).toString()) : null, body: JSON.parse(raw || '{}') });
      stream.respond({ ':status': ok ? 200 : 403 });
      stream.end(ok ? '' : '{"reason":"InvalidProviderToken"}');
    });
  });
  try {
    freshDatabase(directory);
    await new Promise(resolve => googleServer.listen(0, '127.0.0.1', resolve));
    await new Promise(resolve => appleServer.listen(0, '127.0.0.1', resolve));
    const serviceAccount = { project_id: 'uminion-test', client_email: 'push@uminion-test.iam.gserviceaccount.com', private_key: rsa.privateKey.export({ type: 'pkcs8', format: 'pem' }) };
    const apiPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET,
      UMINION_WP_INTERNAL: 'http://127.0.0.1:9', UMIMAIL_QUIET_REQUESTS: '100000', UMIMAIL_QUEUE: 'off', UMINION_STORE_SYNC: 'off',
      UMINION_FCM_SERVICE_ACCOUNT_BASE64: Buffer.from(JSON.stringify(serviceAccount)).toString('base64'),
      UMINION_GOOGLE_TOKEN_URL: `http://127.0.0.1:${googleServer.address().port}/token`, UMINION_FCM_URL: `http://127.0.0.1:${googleServer.address().port}`,
      UMINION_APNS_KEY_BASE64: Buffer.from(ec.privateKey.export({ type: 'pkcs8', format: 'pem' })).toString('base64'),
      UMINION_APNS_KEY_ID: 'KEY1234567', UMINION_APNS_TEAM_ID: 'TEAM123456', UMINION_APNS_HOST: `http://127.0.0.1:${appleServer.address().port}` };
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const fix = new Database(path.join(directory, 'database.sqlite'));
    fix.prepare("INSERT INTO friends(user_id1, user_id2, status) VALUES (3, 5, 'accepted')").run();
    fix.close();
    const entry = pathToFileURL(path.join(root, 'dist', 'server', 'index.js')).href;
    child = spawn(process.execPath, ['--input-type=module', '-e', `const {startServer}=await import(${JSON.stringify(entry)}); await startServer(${apiPort});`],
      { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stderr.on('data', chunk => { errors = (errors + chunk.toString()).slice(-16000); });
    await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error(`API startup timed out: ${output}\n${errors}`)), 45000);
      child.stdout.on('data', chunk => { output = (output + chunk.toString()).slice(-8000); if (output.includes('API Server running')) { clearTimeout(timer); resolve(); } });
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`API exited ${code}: ${errors}`)); });
    });
    const base = `http://127.0.0.1:${apiPort}`;
    const tokenFor = userId => jwt.sign({ userId, username: userId === 3 ? 'usalem' : `ugardener`, tv: 0 }, SECRET, { expiresIn: '1h' });
    const call = (pathname, { user, method = 'GET', json } = {}) => fetch(base + pathname, { method,
      headers: { ...(user ? { Cookie: `token=${tokenFor(user)}`, Origin: base } : {}), ...(json ? { 'Content-Type': 'application/json' } : {}) },
      body: json ? JSON.stringify(json) : undefined });
    const waitFor = async (check, what) => { for (let i = 0; i < 60; i += 1) { if (check()) return; await sleep(100); } assert.fail(`waited for ${what}`); };

    // Visitors can't register a phone; bad input is refused.
    assert.equal((await call('/api/push/devices', { method: 'POST', json: { token: 'x', platform: 'android' } })).status, 401);
    assert.equal((await call('/api/push/devices', { user: 5, method: 'POST', json: { token: 'bad token!', platform: 'android' } })).status, 400);
    assert.equal((await call('/api/push/devices', { user: 5, method: 'POST', json: { token: 'abc', platform: 'windows' } })).status, 400);

    // Member 5 (Android) and member 3 (iPhone) say yes on their phones.
    const androidToken = 'fcmToken:APA91b-Android_phone.1';
    const iphoneToken = 'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
    let saved = await call('/api/push/devices', { user: 5, method: 'POST', json: { token: androidToken, platform: 'android' } });
    assert.equal(saved.status, 201, await saved.clone().text());
    assert.deepEqual(await saved.json(), { ok: true, ready: true });
    assert.equal((await call('/api/push/devices', { user: 3, method: 'POST', json: { token: iphoneToken, platform: 'ios' } })).status, 201);
    const prefs = await (await call('/api/push/preferences', { user: 5 })).json();
    // ~~{ umimail, direct_messages, chat_replies, phones, ready }~~ (22.083: + chat_mentions, chat_follows)
    assert.deepEqual(prefs, { umimail: true, direct_messages: true, chat_replies: true, chat_mentions: true, chat_follows: true, phones: 1, ready: { android: true, ios: true } });

    // A direct message 3 → 5 reaches the Android phone (through Google), without the words.
    const dm = await call('/api/friends/messages/5', { user: 3, method: 'POST', json: { content: 'secret words here' } });
    assert.equal(dm.status, 201, await dm.clone().text());
    await waitFor(() => google.sends.length === 1, 'the Android notification');
    const sent = google.sends[0];
    assert.equal(sent.url, '/v1/projects/uminion-test/messages:send');
    assert.equal(sent.auth, 'Bearer fake-google-access');
    assert.equal(sent.body.message.token, androidToken);
    assert.equal(sent.body.message.notification.title, 'usalem sent you a message');
    assert.ok(!JSON.stringify(sent.body).includes('secret words'), 'the message words stay off the lock screen');
    assert.deepEqual(sent.body.message.data, { open: 'dm', userId: '3' });
    assert.equal(google.tokens, 1);

    // A umiMail 5 → 3 reaches the iPhone (straight to Apple), signed with the .p8 key.
    const mail = await call('/api/umimail', { user: 5, method: 'POST', json: { to: 'usalem@umiMail.com', subject: 'Garden swap Saturday', body: 'Bring seeds' } });
    assert.equal(mail.status, 201, await mail.clone().text());
    await waitFor(() => apple.sends.length === 1, 'the iPhone notification');
    const ios = apple.sends[0];
    assert.equal(ios.ok, true, 'Apple sign-in checks out with the public key');
    assert.equal(ios.path, `/3/device/${iphoneToken}`);
    assert.equal(ios.topic, 'com.uminion.app');
    assert.deepEqual(ios.header, { alg: 'ES256', kid: 'KEY1234567' });
    assert.equal(ios.body.aps.alert.title, 'umiMail from ugardener');
    assert.equal(ios.body.aps.alert.body, 'Garden swap Saturday');
    assert.equal(ios.body.open, 'umimail');

    // Member 3 turns umiMail notifications off: the next umiMail makes no buzz.
    const off = await call('/api/push/preferences', { user: 3, method: 'PUT', json: { umimail: false } });
    assert.deepEqual(await off.json(), { umimail: false, direct_messages: true, chat_replies: true, chat_mentions: true, chat_follows: true }); // 22.083: + two switches
    assert.equal((await call('/api/umimail', { user: 5, method: 'POST', json: { to: 'usalem@umiMail.com', subject: 'Second', body: 'x' } })).status, 201);
    await sleep(800);
    assert.equal(apple.sends.length, 1, 'switched off = no notification');

    // Someone else can't remove member 5's phone; member 5 can (signing out).
    await call('/api/push/devices', { user: 3, method: 'DELETE', json: { token: androidToken } });
    let check = new Database(path.join(directory, 'database.sqlite'), { readonly: true });
    assert.equal(check.prepare('SELECT COUNT(*) AS n FROM PushDevices WHERE token = ?').get(androidToken).n, 1);
    check.close();
    await call('/api/push/devices', { user: 5, method: 'DELETE', json: { token: androidToken } });

    // A phone address Google says is gone is forgotten.
    assert.equal((await call('/api/push/devices', { user: 5, method: 'POST', json: { token: 'deadAndroidPhone', platform: 'android' } })).status, 201);
    assert.equal((await call('/api/friends/messages/5', { user: 3, method: 'POST', json: { content: 'hello?' } })).status, 201);
    await waitFor(() => google.sends.length === 2, 'the try to the dead phone');
    await sleep(300);
    check = new Database(path.join(directory, 'database.sqlite'), { readonly: true });
    assert.equal(check.prepare('SELECT COUNT(*) AS n FROM PushDevices WHERE user_id = 5').get().n, 0, 'dead and signed-out phones are gone');
    check.close();

    // User id 1 sees the status; others don't.
    assert.equal((await call('/api/push/admin/status', { user: 3 })).status, 403);
    const status = await (await call('/api/push/admin/status', { user: 1 })).json();
    assert.deepEqual(status.ready, { android: true, ios: true });
    assert.equal(status.phones.ios, 1);
    assert.equal(status.sinceStart.sent, 2);
    assert.equal(status.sinceStart.removed, 1);
  } finally {
    child?.kill();
    googleServer.close();
    appleServer.close();
    await sleep(300);
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('without keys nothing is sent; keys dropped into push-keys/ switch notifications on without a restart', async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'uhub-22058b-'));
  let child;
  let errors = '';
  try {
    freshDatabase(directory);
    const apiPort = await freePort();
    const env = { ...process.env, DATA_DIRECTORY: directory, LOGS_DIRECTORY: directory, NODE_ENV: 'test', JWT_SECRET: SECRET,
      UMINION_WP_INTERNAL: 'http://127.0.0.1:9', UMIMAIL_QUIET_REQUESTS: '100000', UMINION_STORE_SYNC: 'off', UMINION_PUSH_RECHECK_MS: '200' };
    for (const name of ['UMINION_FCM_SERVICE_ACCOUNT_BASE64', 'UMINION_APNS_KEY_BASE64', 'UMINION_APNS_KEY_ID', 'UMINION_APNS_TEAM_ID']) delete env[name];
    await promisify(execFile)(process.execPath, ['scripts/init-data.cjs'], { cwd: root, env });
    const entry = pathToFileURL(path.join(root, 'dist', 'server', 'index.js')).href;
    child = spawn(process.execPath, ['--input-type=module', '-e', `const {startServer}=await import(${JSON.stringify(entry)}); await startServer(${apiPort});`],
      { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stderr.on('data', chunk => { errors = (errors + chunk.toString()).slice(-16000); });
    await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error(`API startup timed out: ${output}\n${errors}`)), 45000);
      child.stdout.on('data', chunk => { output = (output + chunk.toString()).slice(-8000); if (output.includes('API Server running')) { clearTimeout(timer); resolve(); } });
      child.once('exit', code => { clearTimeout(timer); reject(new Error(`API exited ${code}: ${errors}`)); });
    });
    const base = `http://127.0.0.1:${apiPort}`;
    const cookie = { Cookie: `token=${jwt.sign({ userId: 5, username: 'ugardener', tv: 0 }, SECRET, { expiresIn: '1h' })}`, Origin: base };
    const ready = async () => (await (await fetch(`${base}/api/push/preferences`, { headers: cookie })).json()).ready;
    assert.deepEqual(await ready(), { android: false, ios: false });
    const saved = await fetch(`${base}/api/push/devices`, { method: 'POST', headers: { ...cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ token: 'phoneA', platform: 'android' }) });
    assert.deepEqual(await saved.json(), { ok: true, ready: false }, 'the phone is still saved, ready for when the keys come');

    const keys = path.join(directory, 'push-keys');
    const { mkdir, writeFile } = await import('node:fs/promises');
    await mkdir(keys, { recursive: true });
    const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const ec = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    await writeFile(path.join(keys, 'firebase-service-account.json'), JSON.stringify({ project_id: 'p', client_email: 'e@p.iam.gserviceaccount.com', private_key: rsa.privateKey.export({ type: 'pkcs8', format: 'pem' }) }));
    await writeFile(path.join(keys, 'AuthKey_ABCDE12345.p8.txt'), ec.privateKey.export({ type: 'pkcs8', format: 'pem' }));
    await writeFile(path.join(keys, 'apple-team-id.txt'), 'team123456\n');
    await sleep(400);
    assert.deepEqual(await ready(), { android: true, ios: true });
    // The keys folder is never served.
    for (const url of ['/data/push-keys/firebase-service-account.json', '/push-keys/apple-team-id.txt'])
      assert.notEqual((await fetch(base + url)).status, 200, url);
  } finally {
    child?.kill();
    await sleep(300);
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});

test('the apps ask for notifications, open what was tapped, forget the phone on sign-out, share and use the camera natively', async () => {
  const read = file => readFile(path.join(repo, file), 'utf8');
  const nativePush = await read('includes/uhub/src/lib/native-push.ts');
  assert.match(nativePush, /push\.addListener\('pushNotificationActionPerformed'/);
  assert.match(nativePush, /window\.location\.assign\(`\/\?uhubchat=/);
  assert.match(await read('includes/uhub/src/hooks/useAuth.tsx'), /await forgetThisPhone\(\)[\s\S]*\/api\/auth\/logout/);
  assert.match(await read('includes/uhub/src/App.tsx'), /syncPhonePush\(user\?\.id \?\? null\)/);
  assert.match(await read('includes/uhub/src/features/profile/MainUhubFeatureV001ForSettingsView.tsx'), /<PhoneNotificationsPanel \/>/);
  assert.match(await read('includes/uhub/src/lib/product-share.ts'), /const native = await nativeShare\(/);
  assert.match(await read('includes/uhub/src/components/CameraButtons.tsx'), /capture="environment"/);
  for (const file of ['includes/uhub/src/features/profile/TheMemeBoxImplementation001.jsx', 'includes/uhub/src/features/gardenbux/GardenBuxModal.tsx', 'includes/uhub/src/features/store/SalesSection.tsx'])
    assert.match(await read(file), /<CameraButtons /, file);
  // Chat replies and umiMail delivery call the phones; site-wide announcements never do.
  assert.match(await read('uhub-api/server/chat.ts'), /if \(replyToId\) void notifyChatReply\(/);
  assert.match(await read('uhub-api/server/umimail-queue.ts'), /row\.kind === 'mail' \|\| \(row\.kind === 'notice' && ids\.length <= PUSH_NOTICE_MAX\)/);
  // The app shell: plugins, Android permission, iPhone entitlement + token hand-off, Firebase file from a GitHub secret only.
  const app = JSON.parse(await read('apps/uminion-app/package.json'));
  assert.ok(app.dependencies['@capacitor/push-notifications'] && app.dependencies['@capacitor/share']);
  assert.match(await read('apps/uminion-app/android/app/src/main/AndroidManifest.xml'), /android\.permission\.POST_NOTIFICATIONS/);
  assert.match(await read('apps/uminion-app/ios/App/App/App.entitlements'), /aps-environment/);
  assert.match(await read('apps/uminion-app/ios/App/App.xcodeproj/project.pbxproj'), /CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;/);
  assert.match(await read('apps/uminion-app/ios/App/App/AppDelegate.swift'), /capacitorDidRegisterForRemoteNotifications/);
  assert.match(await read('.github/workflows/build-android-app.yml'), /secrets\.UMINION_ANDROID_GOOGLE_SERVICES_JSON \}\}/);
  assert.match(await read('.gitignore'), /apps\/uminion-app\/android\/app\/google-services\.json/);
});
