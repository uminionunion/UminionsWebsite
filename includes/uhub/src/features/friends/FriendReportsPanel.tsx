// README 13.044: Admin Hub → Reports (top admin). Reports from chat rooms, the World Feed, direct messages and profiles, each with
// a copy of what was reported. (UmiMatch reports stay in UmiMatch → Reports.) Buttons, all written to CommunityModerationLog:
//   Archive · Delete (hidden, kept) · Remove what was reported (chat message / World Feed post / comment) ·
//   Talking ban (no chat, direct messages, friend requests, World Feed posts or comments) · Lift talking ban · Reopen
import React, { useCallback, useEffect, useState } from 'react';
import { ShieldAlert, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { friendsApi } from './friends-api';
// README 13.055 (Salem, question K): ONE list for every report: chat rooms, World Feed, direct messages, profiles AND UnionRadio
// (episodes, talks, broadcasts). Shown in Admin Hub → Reports and inside Traffic → UnionRadio (`inline`). Each report shows
// who reported (username + account number) or "Automatic" (10 more 👎 than 👍), and the ID numbers of what was reported
// (admins only). New buttons: Ban from chats, Ban from World Feed, PermaBan (and lifting each), Delete episode.

type Report = {
  id: number; reason: string; context: string | null; evidence: any; created_at: string; status: string; handled_at: string | null;
  reporter_id: number; reported_id: number | null; reporter: string | null; reported: string | null; banned: boolean;
  auto?: boolean; chatsBanned?: boolean; worldFeedBanned?: boolean; permabanned?: boolean;
  // 22.083 (Salem): the one-tap reason, and (user id 1 only) the reported member's history
  reason_kind?: string | null;
  history?: { totalReports: number; reports: Record<string, number>; autoReports: number; hiddenToday: number; removed: number; chatBans: number;
    worldFeedBans: number; permabans: number; talkingBans: number; recent: { action: string; at: string | null }[] } | null;
};
const REASON_LABELS: Record<string, string> = { spam: 'Spam', hate: 'Hate', scam: 'Scam', 'personal-info': 'Personal info', other: 'Other' };
/** 22.083 (Salem): "member history in reports": past reports, hides and bans, for user id 1 only (the server sends it to nobody else). */
const MemberHistory = ({ h }: { h: NonNullable<Report['history']> }) => <div className="rounded border border-gray-700 bg-gray-950 p-2 text-xs" data-report-history>
  <b>Member history:</b> {h.totalReports} report{h.totalReports === 1 ? '' : 's'} in all ({Object.entries(h.reports).map(([k, v]) => `${v} ${k}`).join(', ') || 'none'}),
  {' '}{h.autoReports} automatic, {h.hiddenToday} hidden by thumbs today, {h.removed} removed, {h.chatBans} chat bans, {h.worldFeedBans} World Feed bans,
  {' '}{h.talkingBans} talking bans, {h.permabans} PermaBans.
  {h.recent.length > 0 && <ul className="mt-1 list-disc pl-4">{h.recent.map((a, i) => <li key={i}>{a.action}{a.at ? ` · ${a.at}` : ''}</li>)}</ul>}
</div>;
const GROUPS: [string, string][] = [['all', 'All'], ['radio', 'UnionRadio'], ['tv', 'unionTV#15'], ['memebox', 'MemeBox'], ['chat', 'Chat rooms'], ['worldfeed', 'World Feed'], ['people', 'Profiles + DMs']]; // 13.059: + unionTV#15, MemeBox
const FILTERS: [string, string][] = [['open', 'Open'], ['archived', 'Archived'], ['banned', 'Talking-banned'], ['deleted', 'Deleted']];
const WHERE: Record<string, string> = { chat: 'Chat room message', worldfeed: 'World Feed post', comment: 'World Feed comment', dm: 'Direct messages', profile: 'Profile',
  episode: 'unionRadio#15 episode', talk: 'Share-A-Thought', broadcast: 'UnionRadio broadcast', golive: 'Go-Live!', tv: 'unionTV#15 episode', meme: 'MemeBox post' }; // 13.059

const Evidence = ({ r }: { r: Report }) => {
  const e = r.evidence || {};
  if (r.context === 'dm') return <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded bg-gray-900 p-2 text-xs">
    {(e.messages || []).map((m: any) => `${m.at} ${m.from === 'reporter' ? r.reporter : r.reported}: ${m.content}`).join('\n') || '(no messages between them)'}</pre>;
  if (['episode', 'talk', 'broadcast', 'golive', 'tv'].includes(r.context || '')) return <div className="rounded bg-gray-900 p-2 text-xs" data-report-ids>
    {e.episodeId && <p>{WHERE[r.context || ''] || 'Episode'} <b>#{e.episodeId}</b>{e.name ? ` "${e.name}"` : ''}</p>}
    {e.anonymous && <p className="text-yellow-300">Posted anonymously{e.anonPosterId ? ` by logged-out visitor #${e.anonPosterId}` : ''}{e.hiddenFromModerator ? ' (who posted it is hidden from moderators)' : ''}</p>}
    {e.broadcastId && <p>Broadcast <b>#{e.broadcastId}</b>{e.broadcastName ? ` "${e.broadcastName}"` : ''}</p>}
    {e.host && <p className="text-gray-400">Host: {e.host}</p>}
    {e.scheduledAt && <p className="text-gray-500">Aired / airs: {e.scheduledAt}</p>}
    {e.auto && <p className="text-orange-300">{e.downvotes} 👎 · {e.upvotes} 👍</p>}
  </div>;
  if (e.content) return <div className="rounded bg-gray-900 p-2 text-xs">
    {e.messageId && <p className="text-gray-400">Message #{e.messageId}</p>}
    {e.postId && <p className="text-gray-400">Post #{e.postId}</p>}
    {e.auto && <p className="text-orange-300">{e.downvotes} 👎 · {e.upvotes} 👍</p>}
    {e.room && <p className="text-gray-400">Room: {e.room}</p>}
    {e.shownAs && <p className="text-gray-400">Posted anonymously as {e.shownAs} (the reporter was not told who it was)</p>}
    <p className="whitespace-pre-wrap">{e.content}</p>
    {e.at && <p className="mt-1 text-gray-500">{e.at}</p>}
  </div>;
  return null;
};

const FriendReportsPanel = ({ onClose, inline = false, startGroup = 'all' }: { onClose?: () => void; inline?: boolean; startGroup?: string }) => {
  const [filter, setFilter] = useState('open');
  const [group, setGroup] = useState(startGroup);
  const [reasonFilter, setReasonFilter] = useState('all'); // 22.083: the one-tap reasons sort the list
  const [reports, setReports] = useState<Report[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [error, setError] = useState('');
  // 22.036 (Salem, answer 2): a UnionRadio moderator (uA) reads every report, with no buttons; the server says so (readOnly) and
  // hides who posted anything anonymous from them.
  const [readOnly, setReadOnly] = useState(false);
  const load = useCallback(() => {
    setReports(null);
    return friendsApi<{ reports: Report[]; counts: Record<string, number>; readOnly?: boolean }>(`/admin/reports?status=${filter}${group !== 'all' ? `&group=${group}` : ''}`)
      .then(d => { setReports(d.reports); setCounts(d.counts); setReadOnly(!!d.readOnly); }).catch(e => setError(e.message));
  }, [filter, group]);
  useEffect(() => { void load(); }, [load]);
  const act = (r: Report, action: string, question: string) => {
    if (!confirm(question)) return;
    setError('');
    friendsApi(`/admin/reports/${r.id}/action`, { action }).then(load).catch(e => setError(e.message));
  };
  const removable = (r: Report) => ['chat', 'worldfeed', 'comment', 'episode', 'talk', 'golive', 'tv', 'meme'].includes(r.context || ''); // 13.059: + golive, tv, meme
  const removeLabel = (r: Report) => (['episode', 'talk', 'golive', 'tv'].includes(r.context || '') ? `Delete ${WHERE[r.context || ''] || r.context} #${r.evidence?.episodeId ?? ''}` : 'Remove what was reported');
  const who = (r: Report) => (r.auto ? <b className="text-orange-300">Automatic (10+ more 👎 than 👍)</b> : <><b>{r.reporter || 'someone'}</b> (#{r.reporter_id})</>);

  const body = <div role={inline ? 'region' : 'dialog'} aria-modal={inline ? undefined : true} aria-label="Reports" data-reports-panel
      className={`${inline ? '' : 'h-fit max-w-3xl rounded-xl border border-red-700 p-4'} w-full space-y-3 bg-gray-950 text-white`}>
      <div className="flex items-center justify-between"><h3 className="flex items-center gap-2 text-lg font-bold"><ShieldAlert className="h-5 w-5 text-red-400" />Reports</h3>
        {onClose && <Button size="sm" variant="outline" onClick={onClose}><X className="h-4 w-4" />Close</Button>}</div>
      <p className="text-xs text-gray-400">Every report in one list: UnionRadio, chat rooms, World Feed, direct messages and profiles. ID numbers are shown to admins only. UmiMatch reports are in UmiMatch → Reports.</p>
      <div className="flex flex-wrap gap-2">{GROUPS.map(([value, label]) => <Button key={value} size="sm" variant={group === value ? 'default' : 'outline'} onClick={() => setGroup(value)}>{label}</Button>)}</div>
      <div className="flex flex-wrap gap-1" data-report-reason-filter>{[['all', 'Every reason'], ...Object.entries(REASON_LABELS)].map(([value, label]) =>
        <Button key={value} size="sm" variant={reasonFilter === value ? 'default' : 'outline'} onClick={() => setReasonFilter(value)}>{label}{value !== 'all' && reports ? ` (${reports.filter(r => r.reason_kind === value).length})` : ''}</Button>)}</div>
      <div className="flex flex-wrap gap-2">{FILTERS.map(([value, label]) => <Button key={value} size="sm" variant={filter === value ? 'default' : 'outline'} onClick={() => setFilter(value)}>{label} ({counts[value] || 0})</Button>)}</div>
      {readOnly && <p className="text-xs text-gray-300" data-reports-read-only>You can read every report. The buttons on them are the top admins'; use Admin Hub → UnionRadio#15 moderation to delete or ban.</p>}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {!reports ? <div className="uhub-skeleton h-24 w-full rounded" role="status" aria-label="Loading reports" />
        : !reports.length ? <p className="text-sm text-gray-400">No reports here.</p>
        : <div className="space-y-2">{reports.filter(r => reasonFilter === 'all' || r.reason_kind === reasonFilter).map(r => (
          <details key={r.id} className={`rounded border p-2 text-sm ${r.status === 'open' ? 'border-red-700' : 'border-gray-800'}`} data-report={r.id}>
            <summary className="cursor-pointer">#{r.id} · {r.created_at} · {WHERE[r.context || ''] || 'Report'} · {who(r)} reported <b>{r.reported || (r.reported_id ? `#${r.reported_id}` : 'a guest')}</b>{r.reported_id ? ` (#${r.reported_id})` : ''}
              {r.banned ? ' · talking-banned' : ''}{r.chatsBanned ? ' · banned from chats' : ''}{r.worldFeedBanned ? ' · banned from World Feed' : ''}{r.permabanned ? ' · PermaBanned' : ''}: {r.reason_kind ? <b className="mr-1 rounded bg-red-900 px-1 text-xs" data-report-reason-kind={r.reason_kind}>{REASON_LABELS[r.reason_kind] || r.reason_kind}</b> : null}{r.reason}</summary>
            <div className="mt-2 space-y-2">
              {r.history && <MemberHistory h={r.history} />}
              <Evidence r={r} />
              {!readOnly && <div className="flex flex-wrap gap-2">
                {r.status === 'open' && <>
                  <Button size="sm" variant="outline" onClick={() => act(r, 'archive', 'Archive this report? It is kept and moves to Archived.')}>Archive</Button>
                  <Button size="sm" variant="outline" onClick={() => act(r, 'delete', 'Delete this report? It is hidden from the lists (still kept in the database as a log).')}>Delete report</Button>
                </>}
                {removable(r) && <Button size="sm" variant="outline" onClick={() => act(r, 'removeContent', `${removeLabel(r)} from the site? (This report keeps its copy.)`)}>{removeLabel(r)}</Button>}
                {/* 13.059 (Salem B.2.5): undelete (also after an automatic delete at 30 net 👎), and ban/unban a logged-out visitor */}
                {removable(r) && <Button size="sm" variant="outline" className="border-green-700 text-green-200" onClick={() => act(r, 'restoreContent', 'Bring it back (undelete)? It shows again within about 30 seconds, and is never deleted automatically again.')} data-report-undelete>Undelete</Button>}
                {r.evidence?.anonPosterId && <Button size="sm" variant="destructive" onClick={() => act(r, 'banVisitor', 'Ban this logged-out visitor (their browser and connection) from posting?')} data-report-ban-visitor>Ban visitor</Button>}
                {r.evidence?.anonPosterId && <Button size="sm" variant="outline" onClick={() => act(r, 'unbanVisitor', 'Let this visitor post again?')}>Lift visitor ban</Button>}
                {r.reported_id && !r.banned && <Button size="sm" variant="destructive" onClick={() => act(r, 'ban', `Talking ban for ${r.reported || 'this account'}? They can no longer write in chat rooms, send direct messages or friend requests, or post/comment on the World Feed. Everything else still works.`)}>Talking ban</Button>}
                {r.reported_id && r.banned && <Button size="sm" variant="outline" onClick={() => act(r, 'unban', 'Lift the talking ban? They can write again.')}>Lift talking ban</Button>}
                {r.reported_id && (r.chatsBanned
                  ? <Button size="sm" variant="outline" onClick={() => act(r, 'unbanChats', 'Let them write in the chat rooms again?')}>Lift chat ban</Button>
                  : <Button size="sm" variant="destructive" onClick={() => act(r, 'banChats', `Ban ${r.reported || 'this account'} from the chat rooms? They can still read them, but not write, like or make rooms.`)}>Ban from chats</Button>)}
                {r.reported_id && (r.worldFeedBanned
                  ? <Button size="sm" variant="outline" onClick={() => act(r, 'unbanWorldFeed', 'Let them post on the World Feed again?')}>Lift World Feed ban</Button>
                  : <Button size="sm" variant="destructive" onClick={() => act(r, 'banWorldFeed', `Ban ${r.reported || 'this account'} from the World Feed? They can still read it, but not post, reply or like.`)}>Ban from World Feed</Button>)}
                {r.reported_id && (r.permabanned
                  ? <Button size="sm" variant="outline" onClick={() => act(r, 'unpermaban', 'Lift the PermaBan? The uHub opens for them again.')}>Lift PermaBan</Button>
                  : <Button size="sm" variant="destructive" className="bg-black text-orange-400 hover:bg-gray-900" onClick={() => act(r, 'permaban', `PermaBan ${r.reported || 'this account'}? The uHub closes for them (the black-and-orange notice). Can be lifted here or by hand.`)}>PermaBan</Button>)}
                {r.status !== 'open' && <Button size="sm" variant="ghost" className="bg-transparent text-white hover:bg-gray-800" onClick={() => act(r, 'reopen', 'Move this report back to Open?')}>Reopen</Button>}
              </div>}
            </div>
          </details>
        ))}</div>}
    </div>;
  if (inline) return body;
  return <div className="fixed inset-0 z-[100001] flex justify-center overflow-y-auto bg-black/90 p-4" onClick={event => { if (event.target === event.currentTarget) onClose?.(); }}>
    {body}
  </div>;
};

export default FriendReportsPanel;
