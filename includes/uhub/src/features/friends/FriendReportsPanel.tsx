// README 13.044: Admin Hub → Reports (top admin). Reports from chat rooms, the World Feed, direct messages and profiles, each with
// a copy of what was reported. (UmiMatch reports stay in UmiMatch → Reports.) Buttons, all written to CommunityModerationLog:
//   Archive · Delete (hidden, kept) · Remove what was reported (chat message / World Feed post / comment) ·
//   Talking ban (no chat, direct messages, friend requests, World Feed posts or comments) · Lift talking ban · Reopen
import React, { useCallback, useEffect, useState } from 'react';
import { ShieldAlert, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { friendsApi } from './friends-api';

type Report = {
  id: number; reason: string; context: string | null; evidence: any; created_at: string; status: string; handled_at: string | null;
  reporter_id: number; reported_id: number | null; reporter: string | null; reported: string | null; banned: boolean;
};
const FILTERS: [string, string][] = [['open', 'Open'], ['archived', 'Archived'], ['banned', 'Talking-banned'], ['deleted', 'Deleted']];
const WHERE: Record<string, string> = { chat: 'Chat room message', worldfeed: 'World Feed post', comment: 'World Feed comment', dm: 'Direct messages', profile: 'Profile' };

const Evidence = ({ r }: { r: Report }) => {
  const e = r.evidence || {};
  if (r.context === 'dm') return <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded bg-gray-900 p-2 text-xs">
    {(e.messages || []).map((m: any) => `${m.at} ${m.from === 'reporter' ? r.reporter : r.reported}: ${m.content}`).join('\n') || '(no messages between them)'}</pre>;
  if (e.content) return <div className="rounded bg-gray-900 p-2 text-xs">
    {e.room && <p className="text-gray-400">Room: {e.room}</p>}
    {e.shownAs && <p className="text-gray-400">Posted anonymously as {e.shownAs} (the reporter was not told who it was)</p>}
    <p className="whitespace-pre-wrap">{e.content}</p>
    {e.at && <p className="mt-1 text-gray-500">{e.at}</p>}
  </div>;
  return null;
};

const FriendReportsPanel = ({ onClose }: { onClose: () => void }) => {
  const [filter, setFilter] = useState('open');
  const [reports, setReports] = useState<Report[] | null>(null);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setReports(null);
    return friendsApi<{ reports: Report[]; counts: Record<string, number> }>(`/admin/reports?status=${filter}`)
      .then(d => { setReports(d.reports); setCounts(d.counts); }).catch(e => setError(e.message));
  }, [filter]);
  useEffect(() => { void load(); }, [load]);
  const act = (r: Report, action: string, question: string) => {
    if (!confirm(question)) return;
    setError('');
    friendsApi(`/admin/reports/${r.id}/action`, { action }).then(load).catch(e => setError(e.message));
  };
  const removable = (r: Report) => ['chat', 'worldfeed', 'comment'].includes(r.context || '');

  return <div className="fixed inset-0 z-[100001] flex justify-center overflow-y-auto bg-black/90 p-4" onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div role="dialog" aria-modal="true" aria-label="Reports" className="h-fit w-full max-w-3xl space-y-3 rounded-xl border border-red-700 bg-gray-950 p-4 text-white">
      <div className="flex items-center justify-between"><h3 className="flex items-center gap-2 text-lg font-bold"><ShieldAlert className="h-5 w-5 text-red-400" />Reports</h3>
        <Button size="sm" variant="outline" onClick={onClose}><X className="h-4 w-4" />Close</Button></div>
      <p className="text-xs text-gray-400">Chat rooms, World Feed, direct messages and profiles. UmiMatch reports are in UmiMatch → Reports.</p>
      <div className="flex flex-wrap gap-2">{FILTERS.map(([value, label]) => <Button key={value} size="sm" variant={filter === value ? 'default' : 'outline'} onClick={() => setFilter(value)}>{label} ({counts[value] || 0})</Button>)}</div>
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
      {!reports ? <div className="uhub-skeleton h-24 w-full rounded" role="status" aria-label="Loading reports" />
        : !reports.length ? <p className="text-sm text-gray-400">No reports here.</p>
        : <div className="space-y-2">{reports.map(r => (
          <details key={r.id} className={`rounded border p-2 text-sm ${r.status === 'open' ? 'border-red-700' : 'border-gray-800'}`}>
            <summary className="cursor-pointer">#{r.id} · {r.created_at} · {WHERE[r.context || ''] || 'Report'} · <b>{r.reporter || r.reporter_id}</b> reported <b>{r.reported || (r.reported_id ? `#${r.reported_id}` : 'a guest')}</b>{r.banned ? ' · talking-banned' : ''}: {r.reason}</summary>
            <div className="mt-2 space-y-2">
              <Evidence r={r} />
              <div className="flex flex-wrap gap-2">
                {r.status === 'open' && <>
                  <Button size="sm" variant="outline" onClick={() => act(r, 'archive', 'Archive this report? It is kept and moves to Archived.')}>Archive</Button>
                  <Button size="sm" variant="outline" onClick={() => act(r, 'delete', 'Delete this report? It is hidden from the lists (still kept in the database as a log).')}>Delete</Button>
                </>}
                {removable(r) && <Button size="sm" variant="outline" onClick={() => act(r, 'removeContent', 'Remove what was reported from the site? (This report keeps its copy.)')}>Remove what was reported</Button>}
                {r.reported_id && !r.banned && <Button size="sm" variant="destructive" onClick={() => act(r, 'ban', `Talking ban for ${r.reported || 'this account'}? They can no longer write in chat rooms, send direct messages or friend requests, or post/comment on the World Feed. Everything else still works.`)}>Talking ban</Button>}
                {r.reported_id && r.banned && <Button size="sm" variant="outline" onClick={() => act(r, 'unban', 'Lift the talking ban? They can write again.')}>Lift talking ban</Button>}
                {r.status !== 'open' && <Button size="sm" variant="ghost" onClick={() => act(r, 'reopen', 'Move this report back to Open?')}>Reopen</Button>}
              </div>
            </div>
          </details>
        ))}</div>}
    </div>
  </div>;
};

export default FriendReportsPanel;
