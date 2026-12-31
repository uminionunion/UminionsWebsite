// README 22.083 / 32.11 (Salem, MiiiiniPatchUpdate): Admin Hub → Members + reports → ⚖ Ban appeals (user id 1 only).
// One appeal per ban. Each appeal shows the member, when the ban began, their appeal (up to 1,000 characters, cleaned) and the conversation.
//   Answer          a umiMail to the member (they read it in their umiMail and in the appeal panel when they log in; they may reply once
//                   after each answer)
//   Unban           the PermaBan is lifted and the member can log in again
//   Keep PermaBan   the appeal closes: that account can no longer log in at all, and gets and sends no umiMail
// From uhub-api server/ban-appeals.ts.
import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '../../components/ui/button';

type Turn = { from: 'admin' | 'member'; text: string; at: string };
type Appeal = { id: number; userId: number; username: string; bannedSince: string | null; message: string; createdAt: string; turns: Turn[]; status: string; handledAt: string | null; stillBanned: boolean };

const BanAppealsPanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [appeals, setAppeals] = useState<Appeal[] | null>(null);
  const [notice, setNotice] = useState('');
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const call = async (url: string, method = 'GET', body?: unknown) => {
    const response = await fetch(url, { method, credentials: 'include', cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `That did not work (${response.status}).`);
    return data;
  };
  const load = () => call('/api/admin/ban-appeals').then(d => setAppeals(d.appeals)).catch(e => setNotice(e.message));
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (id: number, action: 'answer' | 'unban' | 'keep') => {
    if (action === 'keep' && !confirm('Keep the PermaBan? This account will no longer be able to log in or use umiMail.')) return;
    if (action === 'unban' && !confirm('Lift the PermaBan for this member?')) return;
    try {
      await call(`/api/admin/ban-appeals/${id}/${action}`, 'POST', action === 'answer' ? { message: answers[id] || '' } : undefined);
      if (action === 'answer') setAnswers(current => ({ ...current, [id]: '' }));
      setNotice(action === 'answer' ? 'Answer sent by umiMail.' : action === 'unban' ? 'Unbanned: they can log in again.' : 'PermaBan kept; login and umiMail closed for that account.');
      void load();
    } catch (e) { setNotice((e as Error).message); }
  };

  return <div className="fixed inset-0 z-[100300] flex items-center justify-center bg-black/75 p-2">
    <div role="dialog" aria-modal="true" aria-label="Ban appeals" className="flex max-h-[92vh] w-[96vw] max-w-3xl flex-col rounded-md border bg-black p-3 text-white" data-ban-appeals-admin>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="font-bold">⚖ Ban appeals</h3>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => void load()}>Refresh</Button>
          <Button type="button" variant="outline" size="icon" aria-label="Close Ban appeals" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>
      </div>
      {notice && <p role="status" className="mb-2 text-xs text-orange-300" onClick={() => setNotice('')}>{notice}</p>}
      {!appeals ? <div className="uhub-skeleton h-40 w-full rounded" role="status" aria-label="Loading appeals" /> : <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1 text-sm">
        {!appeals.length && <p className="text-gray-400">No appeals yet.</p>}
        {appeals.map(a => <div key={a.id} className={`rounded border p-2 ${a.status === 'open' ? 'border-yellow-600' : 'border-gray-700 opacity-80'}`} data-ban-appeal={a.id}>
          <div className="text-xs text-gray-400">{a.username} · banned {a.bannedSince ? new Date(a.bannedSince).toLocaleDateString() : '(before appeals)'} · appealed {new Date(a.createdAt).toLocaleString()} ·{' '}
            <b className={a.status === 'open' ? 'text-yellow-300' : a.status === 'unbanned' ? 'text-green-300' : 'text-red-300'}>{a.status === 'open' ? 'Open' : a.status === 'unbanned' ? 'Unbanned' : 'PermaBan kept'}</b></div>
          <p className="mt-1 whitespace-pre-wrap break-words">{a.message}</p>
          {a.turns.map((t, i) => <p key={i} className={`mt-1 whitespace-pre-wrap break-words rounded p-1 text-xs ${t.from === 'admin' ? 'bg-sky-950' : 'bg-gray-900'}`}>
            <b>{t.from === 'admin' ? 'You' : a.username}:</b> {t.text} <span className="text-gray-500">({new Date(t.at).toLocaleString()})</span></p>)}
          {a.status === 'open' && <div className="mt-2 space-y-1">
            <textarea value={answers[a.id] || ''} onChange={e => setAnswers(current => ({ ...current, [a.id]: e.target.value }))} maxLength={1000} rows={2}
              placeholder="Ask for more information or explain (sent by umiMail)" className="w-full rounded border border-gray-600 bg-gray-900 p-1 text-white" style={{ color: '#fff' }} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void act(a.id, 'answer')} disabled={!(answers[a.id] || '').trim()}>Answer</Button>
              <Button size="sm" className="bg-green-700 text-white hover:bg-green-600" onClick={() => void act(a.id, 'unban')} data-ban-appeal-unban>Unban</Button>
              <Button size="sm" variant="destructive" onClick={() => void act(a.id, 'keep')} data-ban-appeal-keep>Keep PermaBan</Button>
            </div>
          </div>}
        </div>)}
      </div>}
    </div>
  </div>;
};

export default BanAppealsPanel;
