// README 22.058 (v3.7 UpgradingMiniFeature): phone notifications inside the Android/iPhone app (plugin @capacitor/push-notifications in
// apps/uminion-app; server side uhub-api/server/push.ts). On the website every function here does nothing.
//   - After a member signs in on the app, the phone asks once ("Allow notifications?"); a yes gives the phone a notification address,
//     which is saved for that member (POST /api/push/devices). Settings → Phone notifications can ask again and has the three switches.
//   - Signing out removes this phone's address first (DELETE /api/push/devices), so the next person on the phone gets nothing of theirs.
//   - Tapping a notification opens what it is about: umiMail (Settings), a friend's direct messages, or the chat room (?uhubchat=).
import { nativePlatform, nativePlugin } from './native-app';
import { openFriendChat } from '../features/friends/friends-api';
import { queueOpenPlace } from './product-share';

const TOKEN_KEY = 'uhubPushToken';
const ASKED_KEY = 'uhubPushAsked'; // set once the phone has asked this member (so the question comes once, not at every sign-in)
export const PUSH_OPEN_EVENT = 'uhub:push-open';

let listening = false;
let currentUserId: number | null = null;

const plugin = () => nativePlugin('PushNotifications');
export const phonePushAvailable = () => Boolean(plugin() && nativePlatform());

async function saveToken(token: string) {
  const platform = nativePlatform();
  if (!platform || !currentUserId) return;
  try { localStorage.setItem(TOKEN_KEY, token); } catch { /* private mode */ }
  await fetch('/api/push/devices', {
    method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, platform }),
  }).catch(() => undefined);
}

/** What a tapped notification opens (the data the server put in it). */
export function openFromNotification(data: Record<string, unknown> | null | undefined) {
  const open = String(data?.open || '');
  if (open === 'chat' && /^(\d{1,2}-[1-7]|u\d{1,10})$/.test(String(data?.chat || ''))) {
    window.location.assign(`/?uhubchat=${encodeURIComponent(String(data!.chat))}`);
    return;
  }
  window.dispatchEvent(new Event(PUSH_OPEN_EVENT)); // App.tsx opens the uHub
  if (open === 'dm' && Number(data?.userId) > 0) openFriendChat(Number(data!.userId));
  else if (open === 'umimail') queueOpenPlace('umimail');
}

/** 22.083: sends the words typed in a notification's Reply box (POST /api/chat/notification-reply: the key works once, for 24 hours). */
export async function replyFromNotification(replyToken: string, text: string): Promise<boolean> {
  try {
    const response = await fetch('/api/chat/notification-reply', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: replyToken, text: text.slice(0, 2000) }) });
    return response.ok;
  } catch { return false; }
}

/** Listeners, once per page (they also catch the tap that started the app, which the plugin keeps until someone listens). */
function listen() {
  const push = plugin();
  if (!push || listening) return;
  listening = true;
  push.addListener('registration', (token: { value: string }) => { if (token?.value) void saveToken(token.value); });
  push.addListener('registrationError', () => undefined);
  // ~~push.addListener('pushNotificationActionPerformed', (action: any) => openFromNotification(action?.notification?.data));~~ (22.083)
  // 22.083 (Salem: "reply from the notification"): the iPhone's "Reply" (category CHAT_REPLY, a text box the app registers natively,
  // README 32.17) hands over actionId 'reply' and the typed words; they go to the chat with the notification's one-use key, without
  // opening the app. Any other tap opens what the notification is about, as before.
  push.addListener('pushNotificationActionPerformed', (action: any) => {
    const data = action?.notification?.data;
    if (action?.actionId === 'reply' && typeof action?.inputValue === 'string' && action.inputValue.trim() && data?.replyToken) {
      void replyFromNotification(String(data.replyToken), action.inputValue);
      return;
    }
    openFromNotification(data);
  });
}

/** Asks the phone (when `ask`) and, with a yes, saves its address for the member. Answers what the phone said. */
export async function turnOnPhonePush(ask: boolean): Promise<'granted' | 'denied' | 'prompt' | 'unavailable'> {
  const push = plugin();
  if (!push || !currentUserId) return 'unavailable';
  listen();
  try {
    let status = (await push.checkPermissions())?.receive as string;
    if (status !== 'granted' && ask && status !== 'denied') {
      try { localStorage.setItem(ASKED_KEY, '1'); } catch { /* private mode */ }
      status = (await push.requestPermissions())?.receive;
    }
    if (status !== 'granted') return status === 'denied' ? 'denied' : 'prompt';
    await push.register(); // the 'registration' listener saves the address
    return 'granted';
  } catch {
    return 'unavailable';
  }
}

/** App.tsx calls this whenever the signed-in member changes. */
export function syncPhonePush(userId: number | null) {
  if (!phonePushAvailable()) return;
  listen();
  currentUserId = userId;
  if (!userId) return;
  let asked = false;
  try { asked = localStorage.getItem(ASKED_KEY) === '1'; } catch { /* private mode */ }
  void turnOnPhonePush(!asked);
}

/** Before signing out: this phone stops getting the member's notifications. */
export async function forgetThisPhone() {
  if (!phonePushAvailable()) return;
  let token: string | null = null;
  try { token = localStorage.getItem(TOKEN_KEY); localStorage.removeItem(TOKEN_KEY); } catch { /* private mode */ }
  if (token) {
    await fetch('/api/push/devices', {
      method: 'DELETE', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }),
    }).catch(() => undefined);
  }
  currentUserId = null;
}
