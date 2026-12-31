// README 22.052 (Salem): "Lets make sure all the individual memebox posts and gardenbux posts also have their own share buttons in the very
// bottom right of their posts. So this way if someone wants to share with someone a share link from one of them, if someone clicks that
// share link; it takes em directly to that memebox post or gardenbux post not some random one".
//
// Links: https://www.uminion.com/?uhubmeme=<post id> (a MemeBox post) and ?uhubgarden=<post id> (a TheGardenBux post). App.tsx reads them
// once when the page loads and opens the uHub; the hub shows UnionNews#14 (whose first MemeBox then starts on that post and stays on it
// until the viewer moves on) or opens TheGardenBux on that post. The address bar is cleaned afterwards, like ?uhubproduct=.
// The Share button itself works like the product close-up's: the phone's share sheet, otherwise the link is copied (shareLink()).
import { shareLink } from './product-share';

export type SharedPostKind = 'meme' | 'garden';
const PARAM: Record<SharedPostKind, string> = { meme: 'uhubmeme', garden: 'uhubgarden' };
const pending: Record<SharedPostKind, number | null> = { meme: null, garden: null };

export function postShareLink(kind: SharedPostKind, postId: unknown): string | null {
  const id = Number(postId);
  if (!Number.isInteger(id) || id <= 0 || typeof window === 'undefined') return null;
  return `${window.location.origin}/?${PARAM[kind]}=${id}`;
}

/** Reads ?uhubmeme= / ?uhubgarden= from the address and remembers the post for the hub. Answers which kinds were found. */
export function readSharedPostsFromUrl(): SharedPostKind[] {
  if (typeof window === 'undefined') return [];
  const params = new URLSearchParams(window.location.search);
  const found: SharedPostKind[] = [];
  (Object.keys(PARAM) as SharedPostKind[]).forEach(kind => {
    const value = (params.get(PARAM[kind]) || '').trim();
    if (/^[1-9]\d{0,9}$/.test(value)) { pending[kind] = Number(value); found.push(kind); }
  });
  return found;
}

/** The shared post waiting to be shown (it stays until clearSharedPost, so a remounted MemeBox still finds it). */
export const peekSharedPost = (kind: SharedPostKind) => pending[kind];
// 22.053: afterMs keeps it a little longer. The MemeBox can be built twice while the uHub settles (phone layout), like UnionRadio's shared
// links (radio-share.ts); the second copy must still find the post, so the MemeBox clears it 10 s after it first showed it.
export function clearSharedPost(kind: SharedPostKind, afterMs = 0) {
  if (!afterMs) { pending[kind] = null; return; }
  const id = pending[kind];
  setTimeout(() => { if (pending[kind] === id) pending[kind] = null; }, afterMs);
}
/** Takes it once. */
export function takeSharedPost(kind: SharedPostKind) { const id = pending[kind]; pending[kind] = null; return id; }

export function sharePost(kind: SharedPostKind, postId: unknown, title?: string | null) {
  const name = (title || '').trim() || (kind === 'meme' ? 'A MemeBox post' : 'A TheGardenBux post');
  return shareLink(postShareLink(kind, postId), name);
}

/** A short notice for what Share did. */
export function shareResultText(result: 'shared' | 'copied' | 'cancelled' | 'failed') {
  if (result === 'copied') return 'Link copied. Paste it anywhere to share this post.';
  if (result === 'failed') return 'The link could not be shared just now.';
  return '';
}

// 22.053 (Salem): "lets also make sure the bottom right of each individual chatroom of uHome-Hub (even user created ones from uHub chat 10)
// has a share button that leads back to that specific chatroom."
// Links: ?uhubchat=<page>-<room> for a Sister Union page's chatroom (page 1–30, room 1–7; page 10 has rooms 1–3), for example ?uhubchat=10-2,
// and ?uhubchat=u<id> for a member-made room (page 10's "+ User Created Chatrooms" tab). The hub opens that page's chat window on that room.
export type SharedChat = { page: number; room: number } | { page: 10; userRoomId: number };
let pendingChat: SharedChat | null = null;

export function chatShareLink(chat: SharedChat | null): string | null {
  if (!chat || typeof window === 'undefined') return null;
  return 'userRoomId' in chat ? `${window.location.origin}/?uhubchat=u${chat.userRoomId}` : `${window.location.origin}/?uhubchat=${chat.page}-${chat.room}`;
}

/** Reads ?uhubchat= from the address; remembers it for the hub. */
export function readSharedChatFromUrl(): SharedChat | null {
  if (typeof window === 'undefined') return null;
  const value = (new URLSearchParams(window.location.search).get('uhubchat') || '').trim().toLowerCase();
  const member = value.match(/^u([1-9]\d{0,9})$/);
  if (member) { pendingChat = { page: 10, userRoomId: Number(member[1]) }; return pendingChat; }
  const room = value.match(/^([1-9]\d?)-([1-7])$/);
  if (!room) return null;
  const page = Number(room[1]);
  const number = Number(room[2]);
  if (page > 30 || (page === 10 && number > 3)) return null;
  pendingChat = { page, room: number };
  return pendingChat;
}
export const peekSharedChat = () => pendingChat;
export function clearSharedChat() { pendingChat = null; }
/** 22.083: an invite link (?uhubinvite=) that let this member into a member-made room opens that room the same way as a shared link. */
export function setSharedChat(chat: SharedChat) { pendingChat = chat; }

export function shareChat(chat: SharedChat | null, title: string) {
  return shareLink(chatShareLink(chat), title);
}
