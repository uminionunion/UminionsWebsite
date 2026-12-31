// README 22.083 / 32.11 (Salem): what a PermaBanned member sees after logging in with the right password: only their chance to appeal.
// One appeal per ban (up to 1,000 characters, cleaned by the server), sent to the admin by umiMail. The admin's answers show here (and in
// their umiMail); after each answer they may reply once. The key that opens this lasts 2 hours (uhub-api server/ban-appeals.ts).
import React, { useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';

type Turn = { from: 'admin' | 'member'; text: string; at: string };
type Appeal = { id: number; message: string; createdAt: string; status: string; turns: Turn[]; mayReply: boolean };

export default function BanAppealView({ token, onDone }: { token: string; onDone: () => void }) {
  const [appeal, setAppeal] = useState<Appeal | null | undefined>(undefined);
  const [text, setText] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const call = async (path: string, method = 'GET', body?: unknown) => {
    const response = await fetch(path, { method, credentials: 'omit', headers: { 'X-Ban-Appeal': token, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'That did not work.');
    return data;
  };
  const load = () => call('/api/ban-appeal').then(d => setAppeal(d.banned ? d.appeal : null)).catch(e => { setNotice(e.message); setAppeal(null); });
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const send = async (reply: boolean) => {
    setBusy(true);
    setNotice('');
    try {
      await call(reply ? '/api/ban-appeal/reply' : '/api/ban-appeal', 'POST', { message: text });
      setText('');
      setNotice(reply ? 'Your reply was sent.' : 'Your appeal was sent. The admin answers by umiMail; log in again to see the answer here.');
      void load();
    } catch (e) { setNotice((e as Error).message); } finally { setBusy(false); }
  };
  const canWrite = appeal === null || (appeal && appeal.status === 'open' && appeal.mayReply);
  return <div className="space-y-3 text-white" data-ban-appeal-view>
    <p className="rounded border border-orange-500 bg-black p-2 text-sm font-bold text-orange-300">Your account is PermaBanned. You can send one appeal for this ban.</p>
    {appeal === undefined && <div className="uhub-skeleton h-20 rounded" role="status" aria-label="Loading your appeal" />}
    {appeal && <div className="space-y-1 text-sm">
      <p className="text-xs text-gray-400">Your appeal ({new Date(appeal.createdAt).toLocaleString()}):</p>
      <p className="whitespace-pre-wrap break-words rounded bg-gray-900 p-2">{appeal.message}</p>
      {appeal.turns.map((t, i) => <p key={i} className={`whitespace-pre-wrap break-words rounded p-2 text-xs ${t.from === 'admin' ? 'bg-sky-950' : 'bg-gray-900'}`}><b>{t.from === 'admin' ? 'Admin' : 'You'}:</b> {t.text}</p>)}
      {appeal.status === 'open' && !appeal.mayReply && <p className="text-xs text-gray-300">Waiting for the admin's answer (it comes by umiMail; log in again to see it here).</p>}
      {appeal.status === 'unbanned' && <p className="text-sm text-green-300">Your ban was lifted. Close this and log in again.</p>}
    </div>}
    {canWrite && <div className="space-y-1">
      <textarea value={text} onChange={e => setText(e.target.value)} maxLength={1000} rows={5} className="w-full rounded border border-gray-600 bg-gray-900 p-2 text-sm text-white"
        placeholder={appeal ? 'Your reply to the admin (once per answer)' : 'Why should the ban be lifted? (10 to 1,000 characters)'} data-ban-appeal-text />
      <div className="flex items-center justify-between"><span className="text-xs text-gray-400">{text.length}/1,000</span>
        <Button disabled={busy || text.trim().length < (appeal ? 1 : 10)} onClick={() => void send(!!appeal)} data-ban-appeal-send>{appeal ? 'Send reply' : 'Send appeal'}</Button></div>
    </div>}
    {notice && <p role="status" className="text-xs text-orange-300">{notice}</p>}
    <div className="flex justify-end"><Button variant="outline" onClick={onDone}>Close</Button></div>
  </div>;
}
