// The Friends screen in the hub's centre (top-left "Friends" button). README 13.044 (2026-12-13, Salem: "fix the non umimatch
// friends"): ~~Accept/Deny/Block/Report on requests only, and "Direct messaging is under construction"~~ (out of date). Now:
//   Requests to you (Accept · Decline · Block · Report) · Requests you sent (Cancel) · Friends (unread counts) ·
//   Direct messages with a friend (live; Unfriend · Block · Report in the header) · People you blocked (Unblock).
// Friends are added from a person's name in a chat room, their profile, or the World Feed (features/friends/PersonActions.tsx).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import { MessageSquare, ShieldAlert, UserMinus, UserX } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { blocksChanged, friendsApi, OPEN_FRIEND_CHAT_EVENT, type Friend, type FriendMessage } from '../friends/friends-api';
import ReportDialog, { type ReportTarget } from '../friends/ReportDialog';

type Pending = { id: number; user_id1: number; user1_username: string; user1_profile_image_url: string | null };
type Sent = { id: number; user_id: number; username: string; profile_image_url: string | null };
const DM_MAX = 2000;

const initial = (name?: string) => (name || '?').replace(/^u(?=[A-Z0-9])/, '').charAt(0).toUpperCase() || '?';
const time = (iso: string) => { const d = new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };

const Person = ({ name, image, sub }: { name: string; image?: string | null; sub?: string }) => (
  <div className="flex min-w-0 items-center gap-3">
    <Avatar className="h-9 w-9 shrink-0"><AvatarImage src={image || undefined} /><AvatarFallback>{initial(name)}</AvatarFallback></Avatar>
    <div className="min-w-0"><p className="truncate font-semibold">{name}</p>{sub && <p className="text-xs text-muted-foreground">{sub}</p>}</div>
  </div>
);

const MainUhubFeatureV001ForFriendsView = ({ pendingRequests, setPendingRequests, openWith }: {
  pendingRequests: Pending[];
  setPendingRequests: (list: Pending[] | ((list: Pending[]) => Pending[])) => void;
  openWith?: number | null;
}) => {
  const { user } = useAuth();
  const [friends, setFriends] = useState<Friend[]>([]);
  const [sent, setSent] = useState<Sent[]>([]);
  const [blocked, setBlocked] = useState<{ id: number; username: string }[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(openWith ?? null);
  const [messages, setMessages] = useState<FriendMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [reporting, setReporting] = useState<ReportTarget | null>(null);
  const selectedRef = useRef<number | null>(selectedId);
  selectedRef.current = selectedId;
  const endRef = useRef<HTMLDivElement>(null);
  const selected = friends.find(f => f.id === selectedId) || null;

  const loadLists = useCallback(async () => {
    if (!user) return;
    try {
      const [f, p, s, b] = await Promise.all([
        friendsApi<Friend[]>(''), friendsApi<Pending[]>('/requests/pending'), friendsApi<Sent[]>('/requests/sent'), friendsApi<{ id: number; username: string }[]>('/blocked'),
      ]);
      setFriends(f); setPendingRequests(p); setSent(s); setBlocked(b);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Friends could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [user, setPendingRequests]);
  useEffect(() => { void loadLists(); }, [loadLists]);

  // Opened from someone's "Direct Message" button while this screen is already showing.
  useEffect(() => { if (openWith) setSelectedId(openWith); }, [openWith]);
  useEffect(() => {
    const open = (event: Event) => { const id = (event as CustomEvent<{ userId: number }>).detail?.userId; if (id) setSelectedId(id); };
    window.addEventListener(OPEN_FRIEND_CHAT_EVENT, open);
    return () => window.removeEventListener(OPEN_FRIEND_CHAT_EVENT, open);
  }, []);

  const loadMessages = useCallback(async (friendId: number, before?: number) => {
    try {
      const answer = await friendsApi<{ messages: FriendMessage[]; hasMore: boolean }>(`/messages/${friendId}${before ? `?before=${before}` : ''}`);
      if (selectedRef.current !== friendId) return;
      setMessages(list => (before ? [...answer.messages, ...list] : answer.messages));
      setHasMore(answer.hasMore);
      if (!before) {
        void friendsApi(`/messages/${friendId}/read`, {}).catch(() => {});
        setFriends(list => list.map(f => (f.id === friendId ? { ...f, unread: 0 } : f)));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Messages could not be loaded.');
    }
  }, []);
  useEffect(() => { setMessages([]); setError(''); if (selectedId) void loadMessages(selectedId); }, [selectedId, loadMessages]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [messages.length]);

  // Live: new messages and friend-request changes are pushed to this member's own room (uhub-api/server/friends.ts).
  useEffect(() => {
    if (!user) return;
    const socket = io(window.location.origin, { withCredentials: true, reconnection: true, reconnectionDelay: 1000, reconnectionDelayMax: 5000, transports: ['polling', 'websocket'] });
    socket.on('friendMessage', ({ with: from, message }: { with: number; message: FriendMessage }) => {
      if (selectedRef.current === from) {
        setMessages(list => (list.some(m => m.id === message.id) ? list : [...list, message]));
        void friendsApi(`/messages/${from}/read`, {}).catch(() => {});
      } else setFriends(list => list.map(f => (f.id === from ? { ...f, unread: (f.unread || 0) + 1 } : f)));
    });
    socket.on('friendsChanged', () => { void loadLists(); });
    return () => { socket.disconnect(); };
  }, [user, loadLists]);

  const act = async (path: string, body: unknown, confirmText?: string) => {
    if (confirmText && !confirm(confirmText)) return;
    setError('');
    try {
      await friendsApi(path, body);
      if (path === '/block' || path === '/unblock') blocksChanged();
      if ((path === '/block' || path === '/remove') && (body as { userId?: number }).userId === selectedRef.current) setSelectedId(null);
      await loadLists();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not work.');
    }
  };

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || !selected) return;
    setDraft('');
    try {
      const { message } = await friendsApi<{ message: FriendMessage }>(`/messages/${selected.id}`, { content: text });
      setMessages(list => (list.some(m => m.id === message.id) ? list : [...list, message]));
    } catch (e) {
      setDraft(text);
      setError(e instanceof Error ? e.message : 'The message was not sent.');
    }
  };

  if (!user) return <div className="flex h-full items-center justify-center text-muted-foreground">Log in to see your friends.</div>;

  return (
    <div className="uhub-friends grid h-full grid-cols-1 gap-4 md:grid-cols-3">
      <div className="space-y-4 overflow-y-auto pr-2 md:col-span-1 md:border-r">
        <section aria-label="Friend requests">
          <h4 className="mb-2 text-lg font-bold">Friend Requests</h4>
          {pendingRequests.length ? <div className="space-y-2">{pendingRequests.map(req => (
            <div key={req.id} className="space-y-2 rounded-md bg-accent/50 p-2">
              <Person name={req.user1_username} image={req.user1_profile_image_url} sub="Wants to be your friend" />
              <div className="flex flex-wrap gap-1">
                <Button size="sm" onClick={() => void act('/accept', { requestId: req.id })}>Accept</Button>
                <Button size="sm" variant="destructive" onClick={() => void act('/reject', { requestId: req.id })}>Decline</Button>
                <Button size="sm" variant="outline" onClick={() => void act('/block', { userId: req.user_id1 }, `Block ${req.user1_username}?`)}>Block</Button>
                <Button size="sm" variant="outline" onClick={() => setReporting({ context: 'profile', reportedId: req.user_id1, username: req.user1_username })}>Report</Button>
              </div>
            </div>
          ))}</div> : <p className="text-sm text-muted-foreground">{loading ? 'Loading…' : 'No new friend requests.'}</p>}
        </section>

        {sent.length > 0 && <section aria-label="Requests you sent">
          <h4 className="mb-2 font-bold">Requests you sent</h4>
          <div className="space-y-2">{sent.map(s => (
            <div key={s.id} className="flex items-center justify-between gap-2 rounded-md p-2 hover:bg-muted/50">
              <Person name={s.username} image={s.profile_image_url} sub="Waiting for an answer" />
              <Button size="sm" variant="outline" onClick={() => void act('/reject', { requestId: s.id }, `Cancel your request to ${s.username}?`)}>Cancel</Button>
            </div>
          ))}</div>
        </section>}

        <section aria-label="Friends list">
          <h4 className="mb-2 text-lg font-bold">Friends List</h4>
          {friends.length ? <div className="space-y-1">{friends.map(friend => (
            <button type="button" key={friend.id} aria-current={selectedId === friend.id}
              className={`flex w-full items-center justify-between gap-2 rounded-md border-0 p-2 text-left text-inherit ${selectedId === friend.id ? 'bg-accent' : 'bg-transparent hover:bg-muted/50'}`}
              onClick={() => setSelectedId(friend.id)}>
              <Person name={friend.username} image={friend.profile_image_url} />
              <span className="flex items-center gap-1">
                {!!friend.unread && <span className="rounded-full bg-orange-500 px-2 text-xs font-bold text-black" aria-label={`${friend.unread} unread`}>{friend.unread}</span>}
                <MessageSquare className="h-5 w-5" />
              </span>
            </button>
          ))}</div> : <p className="text-sm text-muted-foreground">{loading ? 'Loading…' : 'No friends yet. Click someone’s name in a chat room or the World Feed to add them.'}</p>}
        </section>

        {blocked.length > 0 && <section aria-label="People you blocked">
          <h4 className="mb-2 font-bold">People you blocked</h4>
          <div className="space-y-1">{blocked.map(b => (
            <div key={b.id} className="flex items-center justify-between gap-2 p-1 text-sm">
              <span className="truncate">{b.username}</span>
              <Button size="sm" variant="outline" onClick={() => void act('/unblock', { userId: b.id })}>Unblock</Button>
            </div>
          ))}</div>
        </section>}
      </div>

      <div className="flex h-full min-h-[18rem] flex-col md:col-span-2">
        {selected ? <>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b pb-2">
            <h4 className="text-lg font-bold">Messages with {selected.username}</h4>
            <div className="flex flex-wrap gap-1">
              <Button size="sm" variant="outline" onClick={() => void act('/remove', { userId: selected.id }, `Remove ${selected.username} from your friends? You can't message each other until you are friends again.`)}><UserMinus className="mr-1 h-4 w-4" />Unfriend</Button>
              <Button size="sm" variant="outline" onClick={() => void act('/block', { userId: selected.id }, `Block ${selected.username}? This also unfriends them.`)}><UserX className="mr-1 h-4 w-4" />Block</Button>
              <Button size="sm" variant="destructive" onClick={() => setReporting({ context: 'dm', reportedId: selected.id, username: selected.username })}><ShieldAlert className="mr-1 h-4 w-4" />Report</Button>
            </div>
          </div>
          <div className="flex-grow space-y-2 overflow-y-auto pr-2" aria-live="polite">
            {hasMore && <Button size="sm" variant="ghost" className="w-full" onClick={() => messages[0] && void loadMessages(selected.id, messages[0].id)}>Show older messages</Button>}
            {!messages.length && <p className="p-6 text-center text-sm text-muted-foreground">No messages yet. Say hi!</p>}
            {messages.map(m => {
              const mine = m.sender_id === user.id;
              return <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[80%] rounded-lg px-3 py-2 text-sm ${mine ? 'bg-blue-700 text-white' : 'bg-gray-800 text-white'}`}>
                  <p className="whitespace-pre-wrap break-words">{m.content}</p>
                  <p className="mt-1 text-[10px] text-gray-300">{time(m.created_at)}</p>
                </div>
              </div>;
            })}
            <div ref={endRef} />
          </div>
          {error && <p role="alert" className="mt-2 text-sm text-red-400">{error}</p>}
          <form className="mt-3 flex gap-2" onSubmit={send}>
            <Input aria-label={`Message ${selected.username}`} placeholder={`Message ${selected.username}...`} value={draft} maxLength={DM_MAX} onChange={e => setDraft(e.target.value)} />
            <Button type="submit" disabled={!draft.trim()}>Send</Button>
          </form>
        </> : <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-muted-foreground">
          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
          <p>{selectedId ? 'You can only message your friends.' : 'Select a friend to start chatting.'}</p>
        </div>}
      </div>
      {reporting && <ReportDialog target={reporting} onClose={() => { setReporting(null); void loadLists(); }} />}
    </div>
  );
};

export default MainUhubFeatureV001ForFriendsView;
