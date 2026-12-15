// README 13.044: the buttons for one person, wherever their name is clicked (chat rooms, a profile, the World Feed):
// View Profile · Add Friend / Request sent (Cancel) / Accept + Decline / Friends (Unfriend) · Direct Message (friends only) ·
// Block / Unblock · Report. A name alone is looked up once (/api/users/by-username). Logged out: View Profile only.
import React, { useCallback, useEffect, useState } from 'react';
import { Check, MessageSquare, ShieldAlert, UserMinus, UserPlus, UserX, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { useAuth } from '../../hooks/useAuth';
import { blocksChanged, friendsApi, openFriendChat, type FriendStatus } from './friends-api';
import ReportDialog, { type ReportTarget } from './ReportDialog';

type Props = {
  userId?: number | null;
  username: string;
  onViewProfile?: () => void;
  /** What a Report sends besides the person (a chat message, a World Feed post…). Defaults to reporting the profile. */
  report?: Omit<ReportTarget, 'reportedId' | 'username'>;
  /** Called after "Direct Message" (e.g. to close the chat room so the Friends screen is visible). */
  onOpenedMessages?: () => void;
  className?: string;
};

// 13.055 (Salem, question M): ~~variant="ghost" alone~~ (out of date): the uHub has no style reset (Tailwind preflight is off),
// so a ghost button with no background of its own showed the browser's light grey (Add Friend, Block…). Now they are
// see-through with light text, like the dark menus around them; Report keeps its red.
export const menuGhost = 'justify-start border-0 bg-transparent text-gray-100 hover:bg-gray-700 hover:text-white'; // 13.055: also the chat / World Feed menus
const ghost = menuGhost;

const PersonActions = ({ userId, username, onViewProfile, report, onOpenedMessages, className = 'grid gap-2' }: Props) => {
  const { user } = useAuth();
  const [id, setId] = useState<number | null>(userId ?? null);
  const [status, setStatus] = useState<FriendStatus | null>(null);
  const [requestId, setRequestId] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);

  useEffect(() => {
    if (userId) { setId(userId); return; }
    if (!username || username.startsWith('Anonymous')) return;
    let gone = false;
    fetch(`/api/users/by-username/${encodeURIComponent(username)}`, { credentials: 'include' })
      .then(r => (r.ok ? r.json() : null)).then(found => { if (!gone && found?.id) setId(found.id); }).catch(() => {});
    return () => { gone = true; };
  }, [userId, username]);

  const load = useCallback(async () => {
    if (!user || !id) return;
    try {
      const answer = await friendsApi<{ status: FriendStatus; requestId?: number }>(`/status/${id}`);
      setStatus(answer.status);
      setRequestId(answer.requestId ?? null);
    } catch { setStatus(null); }
  }, [user, id]);
  useEffect(() => { void load(); }, [load]);

  const run = async (path: string, body: unknown, confirmText?: string) => {
    if (confirmText && !confirm(confirmText)) return;
    setBusy(true);
    setNote('');
    try {
      const answer = await friendsApi<{ message?: string }>(path, body);
      setNote(answer.message || 'Done.');
      if (path === '/block' || path === '/unblock') blocksChanged();
      await load();
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'That did not work.');
    } finally {
      setBusy(false);
    }
  };

  const isSelf = status === 'self' || (!!user && id === user.id);
  const anonymous = username.startsWith('Anonymous');
  return <div className={className}>
    {onViewProfile && !anonymous && <Button variant="ghost" className={ghost} onClick={onViewProfile}>View Profile</Button>}
    {!user && !anonymous && <p className="px-2 text-xs text-gray-400">Log in to add friends or send messages.</p>}
    {user && id && !isSelf && <>
      {status === 'none' && <Button variant="ghost" className={ghost} disabled={busy} onClick={() => void run('/request', { userId: id })}><UserPlus className="mr-2 h-4 w-4" />Add Friend</Button>}
      {status === 'sent' && <Button variant="ghost" className={ghost} disabled={busy} onClick={() => void run('/reject', { requestId }, 'Cancel your friend request?')}><X className="mr-2 h-4 w-4" />Request sent · Cancel</Button>}
      {status === 'received' && <>
        <Button variant="ghost" className={ghost} disabled={busy} onClick={() => void run('/accept', { requestId })}><Check className="mr-2 h-4 w-4" />Accept friend request</Button>
        <Button variant="ghost" className={ghost} disabled={busy} onClick={() => void run('/reject', { requestId })}><X className="mr-2 h-4 w-4" />Decline</Button>
      </>}
      {status === 'friends' && <Button variant="ghost" className={ghost} disabled={busy} onClick={() => void run('/remove', { userId: id }, `Remove ${username} from your friends?`)}><UserMinus className="mr-2 h-4 w-4" />Friends ✓ · Unfriend</Button>}
      {status !== 'blocked' && <Button variant="ghost" className={ghost} disabled={status !== 'friends'} title={status === 'friends' ? undefined : 'Become friends first'}
        onClick={() => { openFriendChat(id); onOpenedMessages?.(); }}><MessageSquare className="mr-2 h-4 w-4" />Direct Message{status === 'friends' ? '' : ' (friends only)'}</Button>}
      {status === 'blocked'
        ? <Button variant="ghost" className={ghost} disabled={busy} onClick={() => void run('/unblock', { userId: id })}><UserX className="mr-2 h-4 w-4" />Unblock</Button>
        : <Button variant="ghost" className={ghost} disabled={busy} onClick={() => void run('/block', { userId: id }, `Block ${username}? You won't see their chat messages, and neither of you can send friend requests or messages.`)}><UserX className="mr-2 h-4 w-4" />Block/Ignore</Button>}
    </>}
    {user && !isSelf && (id || report) && <Button variant="destructive" className="justify-start" onClick={() => setReporting(true)}><ShieldAlert className="mr-2 h-4 w-4" />Report</Button>}
    {note && <p role="status" className="px-2 text-xs text-gray-300">{note}</p>}
    {reporting && <ReportDialog target={{ context: 'profile', ...report, reportedId: id ?? undefined, username: anonymous ? undefined : username }} onClose={() => { setReporting(false); void load(); }} />}
  </div>;
};

export default PersonActions;
