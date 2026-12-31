// README 22.058 (v3.7 UpgradingMiniFeature, Salem: "upgrade our code ... so its an app app"): phone notifications for the Android and
// iPhone apps (apps/uminion-app, plugin @capacitor/push-notifications). A member's phone buzzes for:
//   - a new umiMail written to them by a member, or a umiMail notice sent to a few people (not site-wide announcements),
//   - a new direct message from a friend (friends.ts),
//   - someone replying to their message in a chat room (chat.ts).
// Each member has three switches (PushPreferences, all on until they turn one off) in Settings → Phone notifications, inside the app.
//
// Sending needs keys that only Salem can make (README 24.7): Android goes through Firebase Cloud Messaging (FCM HTTP v1, a service
// account), iPhone straight to Apple (APNs, a .p8 key). Without the keys nothing is sent and nothing breaks: the app still asks, the phone's
// address is still saved, and sending starts within a minute of the keys being added (no restart). Keys are never in the repository (it
// is public). Two ways, the files are the easy one from a phone (README 24.7):
//   Files in DATA_DIRECTORY/push-keys/ (the data volume; /data never serves this folder):
//     firebase-service-account.json   (Firebase → Project settings → Service accounts → Generate new private key)
//     AuthKey_<KEYID>.p8              (Apple → Keys → the push key, kept with Apple's own file name: the Key ID is read from it)
//     apple-team-id.txt               (the 10-character Team ID)
//   Or the environment (docker-compose local edits): UMINION_FCM_SERVICE_ACCOUNT_BASE64, UMINION_APNS_KEY_BASE64 + UMINION_APNS_KEY_ID +
//   UMINION_APNS_TEAM_ID. Optional: UMINION_APNS_BUNDLE_ID (default com.uminion.app), UMINION_APNS_SANDBOX=1 only for builds run from Xcode.
// No new dependency: the sign-ins are made with Node's own crypto, and Apple is reached with Node's own http2.
// What a notification says stays short (who, and the umiMail subject); a direct message's words are never put on the lock screen.
import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import http2 from 'http2';
import fs from 'fs';
import path from 'path';
import { db } from './db.js';
import { authenticate } from './auth-middleware.js';

// 22.083: two more switches, chat_mentions (someone wrote @yourName in a chat room) and chat_follows (a room you follow has new messages).
export type PushKind = 'umimail' | 'direct_messages' | 'chat_replies' | 'chat_mentions' | 'chat_follows';
export const PUSH_KINDS: PushKind[] = ['umimail', 'direct_messages', 'chat_replies', 'chat_mentions', 'chat_follows'];
/** What tapping the notification opens in the app (lib/native-push.ts reads these). A chat notice may carry replyToken (22.083):
 *  the phone's "Reply" button sends { token, text } to POST /api/chat/notification-reply (one use, 24 hours, that room only). */
export type PushOpen = { open: 'umimail' } | { open: 'dm'; userId: number } | { open: 'chat'; chat: string; replyToken?: string };
export type PushMessage = { title: string; body: string; data: PushOpen };

const MAX_TOKEN = 4096;
const PLATFORMS = ['android', 'ios'] as const;
type Platform = typeof PLATFORMS[number];

// ---------- keys (read once; tests may change the environment and call resetPushConfig) ----------
type FcmKey = { projectId: string; clientEmail: string; privateKey: string };
type ApnsKey = { key: string; keyId: string; teamId: string; bundleId: string; host: string };
let fcmKey: FcmKey | null | undefined;
let apnsKey: ApnsKey | null | undefined;
let fcmCheckedAt = 0;
let apnsCheckedAt = 0;
const RECHECK_MS = Number(process.env.UMINION_PUSH_RECHECK_MS) || 60_000; // keys added later are noticed within a minute

export const pushKeysFolder = () => path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), 'push-keys');
const readKeyFile = (name: string) => { try { return fs.readFileSync(path.join(pushKeysFolder(), name), 'utf8'); } catch { return null; } };

const fromBase64 = (value: string | undefined) => {
  if (!value || !value.trim()) return null;
  try { return Buffer.from(value.trim(), 'base64').toString('utf8'); } catch { return null; }
};

function readFcmKey(): FcmKey | null {
  if (fcmKey || (fcmKey === null && Date.now() - fcmCheckedAt < RECHECK_MS)) return fcmKey;
  fcmKey = null;
  fcmCheckedAt = Date.now();
  const text = fromBase64(process.env.UMINION_FCM_SERVICE_ACCOUNT_BASE64) || readKeyFile('firebase-service-account.json');
  if (text) {
    try {
      const json = JSON.parse(text);
      if (json.project_id && json.client_email && json.private_key) fcmKey = { projectId: json.project_id, clientEmail: json.client_email, privateKey: json.private_key };
      else console.error('[PUSH] UMINION_FCM_SERVICE_ACCOUNT_BASE64 is not a Firebase service-account file (project_id, client_email, private_key).');
    } catch { console.error('[PUSH] UMINION_FCM_SERVICE_ACCOUNT_BASE64 is not valid base64 JSON.'); }
  }
  return fcmKey;
}

function readApnsKey(): ApnsKey | null {
  if (apnsKey || (apnsKey === null && Date.now() - apnsCheckedAt < RECHECK_MS)) return apnsKey;
  apnsKey = null;
  apnsCheckedAt = Date.now();
  let key = fromBase64(process.env.UMINION_APNS_KEY_BASE64);
  let keyId = (process.env.UMINION_APNS_KEY_ID || '').trim();
  let teamId = (process.env.UMINION_APNS_TEAM_ID || '').trim();
  if (!key) {
    // Apple's own file name holds the Key ID: AuthKey_ABC123DEFG.p8 (a ".txt" added to open it on a phone is fine).
    const file = (() => { try { return fs.readdirSync(pushKeysFolder()).find(name => /^AuthKey_[A-Z0-9]{10}\.p8(\.txt)?$/i.test(name)); } catch { return undefined; } })();
    if (file) {
      key = readKeyFile(file);
      keyId = keyId || file.slice('AuthKey_'.length, 'AuthKey_'.length + 10).toUpperCase();
      teamId = teamId || (readKeyFile('apple-team-id.txt') || '').trim().toUpperCase();
    }
  }
  if (key && keyId && teamId) {
    const host = process.env.UMINION_APNS_HOST || (process.env.UMINION_APNS_SANDBOX === '1' ? 'https://api.sandbox.push.apple.com' : 'https://api.push.apple.com');
    apnsKey = { key, keyId, teamId, bundleId: (process.env.UMINION_APNS_BUNDLE_ID || 'com.uminion.app').trim(), host };
  } else if (key || keyId || teamId) console.error('[PUSH] Apple push needs all three: UMINION_APNS_KEY_BASE64, UMINION_APNS_KEY_ID, UMINION_APNS_TEAM_ID.');
  return apnsKey;
}

export function resetPushConfig() {
  fcmKey = undefined; apnsKey = undefined; fcmCheckedAt = 0; apnsCheckedAt = 0; googleToken = null; apnsJwt = null;
  if (apnsSession) { try { apnsSession.close(); } catch { /* already closed */ } apnsSession = null; }
}
export const pushReady = () => ({ android: Boolean(readFcmKey()), ios: Boolean(readApnsKey()) });

const base64url = (input: Buffer | string) => Buffer.from(input).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

// ---------- Android: Firebase Cloud Messaging (HTTP v1) ----------
let googleToken: { value: string; until: number } | null = null;

async function googleAccessToken(key: FcmKey): Promise<string> {
  if (googleToken && googleToken.until > Date.now() + 60_000) return googleToken.value;
  const tokenUrl = process.env.UMINION_GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token';
  const now = Math.floor(Date.now() / 1000);
  const head = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(JSON.stringify({ iss: key.clientEmail, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: tokenUrl, iat: now, exp: now + 3600 }));
  const signature = base64url(crypto.sign('RSA-SHA256', Buffer.from(`${head}.${claims}`), key.privateKey));
  const response = await fetch(tokenUrl, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claims}.${signature}` }),
  });
  const json: any = await response.json().catch(() => ({}));
  if (!response.ok || !json.access_token) throw new Error(`Google sign-in for notifications failed (${response.status})`);
  googleToken = { value: json.access_token, until: Date.now() + (Number(json.expires_in) || 3600) * 1000 };
  return googleToken.value;
}

/** 'sent', 'gone' (the phone's address no longer works: forget it) or 'failed' (try again next time). */
async function sendAndroid(key: FcmKey, token: string, message: PushMessage): Promise<'sent' | 'gone' | 'failed'> {
  const access = await googleAccessToken(key);
  const base = process.env.UMINION_FCM_URL || 'https://fcm.googleapis.com';
  const data = Object.fromEntries(Object.entries(message.data).map(([k, v]) => [k, String(v)]));
  const response = await fetch(`${base}/v1/projects/${encodeURIComponent(key.projectId)}/messages:send`, {
    method: 'POST', headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: { token, notification: { title: message.title, body: message.body }, data, android: { priority: 'HIGH' } } }),
  });
  if (response.ok) return 'sent';
  const text = await response.text().catch(() => '');
  if (response.status === 404 || /UNREGISTERED|registration-token-not-registered/i.test(text)) return 'gone';
  if (response.status === 400 && /INVALID_ARGUMENT/.test(text) && /token/i.test(text)) return 'gone';
  if (response.status === 401) googleToken = null;
  return 'failed';
}

// ---------- iPhone: Apple Push Notification service (token sign-in, HTTP/2) ----------
let apnsJwt: { value: string; at: number } | null = null;
let apnsSession: http2.ClientHttp2Session | null = null;

function apnsAuth(key: ApnsKey): string {
  // Apple wants a new sign-in at most once every 20 minutes and refuses one older than an hour: renew after 40 minutes.
  if (apnsJwt && Date.now() - apnsJwt.at < 40 * 60_000) return apnsJwt.value;
  const head = base64url(JSON.stringify({ alg: 'ES256', kid: key.keyId }));
  const claims = base64url(JSON.stringify({ iss: key.teamId, iat: Math.floor(Date.now() / 1000) }));
  const signature = base64url(crypto.sign('sha256', Buffer.from(`${head}.${claims}`), { key: key.key, dsaEncoding: 'ieee-p1363' }));
  apnsJwt = { value: `${head}.${claims}.${signature}`, at: Date.now() };
  return apnsJwt.value;
}

function apnsConnection(key: ApnsKey): http2.ClientHttp2Session {
  if (apnsSession && !apnsSession.closed && !apnsSession.destroyed) return apnsSession;
  apnsSession = http2.connect(key.host);
  apnsSession.on('error', () => { apnsSession = null; });
  apnsSession.on('close', () => { apnsSession = null; });
  apnsSession.unref();
  return apnsSession;
}

function sendIos(key: ApnsKey, token: string, message: PushMessage): Promise<'sent' | 'gone' | 'failed'> {
  return new Promise(resolve => {
    let session: http2.ClientHttp2Session;
    try { session = apnsConnection(key); } catch { resolve('failed'); return; }
    // 22.083: a chat notice with a reply key gets the CHAT_REPLY category, which the iPhone app registers with a text "Reply" button.
    const category = (message.data as any)?.replyToken ? { category: 'CHAT_REPLY' } : {};
    const body = JSON.stringify({ aps: { alert: { title: message.title, body: message.body }, sound: 'default', ...category }, ...message.data });
    const request = session.request({
      ':method': 'POST', ':path': `/3/device/${token}`, authorization: `bearer ${apnsAuth(key)}`,
      'apns-topic': key.bundleId, 'apns-push-type': 'alert', 'apns-priority': '10', 'content-type': 'application/json',
    });
    let status = 0;
    let text = '';
    const timer = setTimeout(() => { request.close(); resolve('failed'); }, 15_000);
    request.on('response', headers => { status = Number(headers[':status']) || 0; });
    request.on('data', chunk => { text += chunk; });
    request.on('end', () => {
      clearTimeout(timer);
      if (status === 200) return resolve('sent');
      if (status === 410 || /BadDeviceToken|Unregistered|DeviceTokenNotForTopic/.test(text)) return resolve('gone');
      if (status === 403 && /ExpiredProviderToken|InvalidProviderToken/.test(text)) apnsJwt = null;
      resolve('failed');
    });
    request.on('error', () => { clearTimeout(timer); resolve('failed'); });
    request.end(body);
  });
}

// ---------- sending to members ----------
export const pushCounts = { sent: 0, failed: 0, removed: 0, skippedNoKeys: 0 };

const truncate = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** Sends one notification to every phone of these members who have this kind switched on. Never throws; never waits for the phones. */
export async function notifyPhones(userIds: number[], kind: PushKind, message: PushMessage): Promise<number> {
  try {
    const ids = [...new Set(userIds.filter(id => Number.isInteger(id) && id > 0))];
    if (!ids.length) return 0;
    const devices = await db.selectFrom('PushDevices').select(['id', 'user_id', 'token', 'platform']).where('user_id', 'in', ids).execute();
    if (!devices.length) return 0;
    const off = new Set((await db.selectFrom('PushPreferences').select(['user_id']).where('user_id', 'in', ids).where(kind, '=', 0).execute()).map(row => row.user_id));
    const wanted = devices.filter(device => !off.has(device.user_id));
    const shown = { title: truncate(message.title, 80), body: truncate(message.body, 160), data: message.data };
    let sent = 0;
    for (const device of wanted) {
      const fcm = device.platform === 'android' ? readFcmKey() : null;
      const apns = device.platform === 'ios' ? readApnsKey() : null;
      if (!fcm && !apns) { pushCounts.skippedNoKeys += 1; continue; }
      let result: 'sent' | 'gone' | 'failed' = 'failed';
      try { result = fcm ? await sendAndroid(fcm, device.token, shown) : await sendIos(apns!, device.token, shown); } catch { result = 'failed'; }
      if (result === 'sent') { sent += 1; pushCounts.sent += 1; }
      else if (result === 'gone') { pushCounts.removed += 1; await db.deleteFrom('PushDevices').where('id', '=', device.id).execute().catch(() => undefined); }
      else pushCounts.failed += 1;
    }
    return sent;
  } catch (error) {
    console.error('[PUSH] notifyPhones failed:', (error as Error)?.message || error);
    return 0;
  }
}

/** Fire and forget: callers (umiMail, direct messages, chat) never wait for Google or Apple. */
export function notifyPhonesLater(userIds: number[], kind: PushKind, message: PushMessage) {
  void notifyPhones(userIds, kind, message);
}

/** Signing out on a phone and deleting an account: that phone (or every phone of that account) stops getting notifications. */
export async function forgetPushDevices(userId: number) {
  await db.deleteFrom('PushDevices').where('user_id', '=', userId).execute().catch(() => undefined);
}

// ---------- routes (all for the signed-in member, from inside the app) ----------
const router = Router();
const me = (req: Request) => req.user!.userId;

async function preferencesFor(userId: number) {
  const row = await db.selectFrom('PushPreferences').selectAll().where('user_id', '=', userId).executeTakeFirst();
  const on = (value: unknown) => (row ? Number(value ?? 1) === 1 : true);
  return { umimail: on(row?.umimail), direct_messages: on(row?.direct_messages), chat_replies: on(row?.chat_replies),
    chat_mentions: on(row?.chat_mentions), chat_follows: on(row?.chat_follows) };
}

/** The phone tells us its notification address after the member said yes (Settings or the first ask). */
router.post('/api/push/devices', authenticate, async (req: Request, res: Response) => {
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  const platform = (PLATFORMS as readonly string[]).includes(req.body?.platform) ? req.body.platform as Platform : null;
  if (!token || token.length > MAX_TOKEN || !/^[\w:.\-]+$/.test(token)) return res.status(400).json({ error: 'That notification address is not valid.' });
  if (!platform) return res.status(400).json({ error: 'Which phone kind? (android or ios)' });
  try {
    const now = new Date().toISOString();
    // One phone belongs to whoever signed in on it last.
    await db.insertInto('PushDevices').values({ user_id: me(req), token, platform, created_at: now, last_seen_at: now })
      .onConflict(oc => oc.column('token').doUpdateSet({ user_id: me(req), platform, last_seen_at: now })).execute();
    res.status(201).json({ ok: true, ready: pushReady()[platform] });
  } catch (error) {
    console.error('[PUSH] save device failed:', error);
    res.status(500).json({ error: 'Could not turn on notifications just now.' });
  }
});

/** Signing out on the phone, or turning notifications off for this phone. Only the member's own phone can be removed. */
router.delete('/api/push/devices', authenticate, async (req: Request, res: Response) => {
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  if (!token) return res.status(400).json({ error: 'Which phone?' });
  await db.deleteFrom('PushDevices').where('token', '=', token).where('user_id', '=', me(req)).execute().catch(() => undefined);
  res.json({ ok: true });
});

router.get('/api/push/preferences', authenticate, async (req: Request, res: Response) => {
  const phones = await db.selectFrom('PushDevices').select(db.fn.countAll<number>().as('n')).where('user_id', '=', me(req)).executeTakeFirst();
  res.set('Cache-Control', 'no-store').json({ ...(await preferencesFor(me(req))), phones: Number(phones?.n || 0), ready: pushReady() });
});

router.put('/api/push/preferences', authenticate, async (req: Request, res: Response) => {
  const current = await preferencesFor(me(req));
  const next = { ...current };
  for (const kind of PUSH_KINDS) if (typeof req.body?.[kind] === 'boolean') next[kind] = req.body[kind];
  const values = { umimail: next.umimail ? 1 : 0, direct_messages: next.direct_messages ? 1 : 0, chat_replies: next.chat_replies ? 1 : 0,
    chat_mentions: next.chat_mentions ? 1 : 0, chat_follows: next.chat_follows ? 1 : 0, updated_at: new Date().toISOString() };
  await db.insertInto('PushPreferences').values({ user_id: me(req), ...values })
    .onConflict(oc => oc.column('user_id').doUpdateSet(values)).execute();
  res.json(await preferencesFor(me(req)));
});

/** User id 1 only: are the keys in, how many phones, and what happened since the API started. */
router.get('/api/push/admin/status', authenticate, async (req: Request, res: Response) => {
  if (me(req) !== 1) return res.status(403).json({ error: 'Only user id 1 can see this.' });
  const rows = await db.selectFrom('PushDevices').select(['platform', db.fn.countAll<number>().as('n')]).groupBy('platform').execute();
  res.set('Cache-Control', 'no-store').json({ ready: pushReady(), phones: Object.fromEntries(rows.map(row => [row.platform, Number(row.n)])), sinceStart: pushCounts });
});

export default router;
