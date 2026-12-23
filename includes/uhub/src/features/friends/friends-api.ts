// README 13.044 (2026-12-13, Salem: "fix the non umimatch friends"). Browser side of uhub-api/server/friends.ts.
// Files: friends-api.ts (this: calls + events), PersonActions.tsx (Add friend / Message / Block / Report buttons for one person,
// used in chat rooms, profiles and the World Feed), ReportDialog.tsx (the Report window), FriendReportsPanel.tsx (Admin Hub →
// Reports), and profile/MainUhubFeatureV001ForFriendsView.tsx (the Friends screen: requests, friends, direct messages, blocked).

export type FriendStatus = 'none' | 'sent' | 'received' | 'friends' | 'blocked' | 'self';
export type Friend = { id: number; username: string; profile_image_url: string | null; unread?: number };
export type FriendMessage = { id: number; sender_id: number; content: string; created_at: string; read_at: string | null };
export type ReportContext = 'profile' | 'chat' | 'dm' | 'worldfeed' | 'comment' | 'meme'; // 22.057: + meme

export async function friendsApi<T = any>(path: string, json?: unknown): Promise<T> {
  const response = await fetch(`/api/friends${path}`, {
    method: json === undefined ? 'GET' : 'POST',
    credentials: 'include',
    headers: json === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: json === undefined ? undefined : JSON.stringify(json),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || data.error || `That did not work (${response.status}).`);
  return data as T;
}

/** Opens the Friends screen in the hub with this friend's direct messages (MainUhubFeatureV001ForMyProfileModal listens). */
export const OPEN_FRIEND_CHAT_EVENT = 'uhub:open-friend-chat';
export const openFriendChat = (userId: number) => window.dispatchEvent(new CustomEvent(OPEN_FRIEND_CHAT_EVENT, { detail: { userId } }));

/** Sent after a block/unblock so open chat rooms hide or show that person's messages. */
export const BLOCKS_CHANGED_EVENT = 'uhub:blocks-changed';
export const blocksChanged = () => window.dispatchEvent(new Event(BLOCKS_CHANGED_EVENT));
