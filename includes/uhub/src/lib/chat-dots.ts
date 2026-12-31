// README 22.082 (Salem F, 2026-12-30): the green "new messages" dot on the uHome-Hub's 30 Sister Union buttons, browser side.
// A page's dot is lit when its newest message is newer than the last time THIS person opened that page's chat; opening it clears the dot.
// Members: the read times live on the server (GET /api/chat/unread-status, POST /api/chat/mark-as-read, one row per page).
// Visitors who are not logged in: the read times live in this browser (localStorage), the newest times come from GET /api/chat/page-activity.
// Live: the hub's socket asks for the notes ('watchChatDots') and gets { page, at } when a page has a new message.
// ~~Every visitor saw a dot on every page with any message at all (rooms-with-messages), the open chat lit its own dot, and closing a chat
// cleared a room name that did not exist~~ (out of date).
export type DotTimes = Record<number, string>;
const KEY = 'uhub-chat-reads-v1';
const PAGES = 30;

export function guestReads(): DotTimes {
  let reads: DotTimes = {};
  try { reads = JSON.parse(window.localStorage.getItem(KEY) || '{}') || {}; } catch { reads = {}; }
  // A page never opened in this browser starts as read "now", so a first visit does not light 30 dots for old messages.
  const now = new Date().toISOString();
  let changed = false;
  for (let page = 1; page <= PAGES; page++) if (typeof reads[page] !== 'string') { reads[page] = now; changed = true; }
  if (changed) saveGuestReads(reads);
  return reads;
}
function saveGuestReads(reads: DotTimes) {
  try { window.localStorage.setItem(KEY, JSON.stringify(reads)); } catch { /* private mode: the dots last this visit */ }
}

/** Opening (or closing) a page's chat: read now. Members are saved on the server; visitors in this browser. */
export async function markChatPageRead(page: number, signedIn: boolean): Promise<string> {
  const now = new Date().toISOString();
  if (!signedIn) {
    const reads = guestReads();
    reads[page] = now;
    saveGuestReads(reads);
    return now;
  }
  try {
    const response = await fetch('/api/chat/mark-as-read', {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chatroomNumber: page }),
    });
    const data = await response.json().catch(() => ({}));
    return typeof data.read_at === 'string' ? data.read_at : now;
  } catch {
    return now;
  }
}

/** The pages whose newest message is newer than their read time (never the page whose chat is open). */
export function unreadPages(latest: DotTimes, reads: DotTimes, openPage: number | null): Set<number> {
  const out = new Set<number>();
  for (const [key, at] of Object.entries(latest)) {
    const page = Number(key);
    if (page === openPage || !at) continue;
    const read = reads[page];
    if (read && Date.parse(at) > Date.parse(read)) out.add(page);
  }
  return out;
}

/** The newest times and this person's read times, when the uHub opens. */
export async function loadChatDots(signedIn: boolean): Promise<{ latest: DotTimes; reads: DotTimes }> {
  if (signedIn) {
    const response = await fetch('/api/chat/unread-status', { credentials: 'include', cache: 'no-store' });
    if (!response.ok) throw new Error(`Could not load unread chat status (HTTP ${response.status}).`);
    const data = await response.json();
    if (!data || typeof data !== 'object' || !data.latest || !data.reads) throw new Error('The server returned invalid unread chat status.');
    return { latest: data.latest, reads: data.reads };
  }
  const response = await fetch('/api/chat/page-activity', { cache: 'no-store' });
  if (!response.ok) throw new Error(`Could not load chatroom message status (HTTP ${response.status}).`);
  const data = await response.json();
  return { latest: data?.latest || {}, reads: guestReads() };
}
