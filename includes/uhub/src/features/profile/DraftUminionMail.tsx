// README 13.059 (Salem AA): Admin Hub → "Draft uminionMail": one umiMail to EVERY account (from uminion@umiMail.com, kept 3 years).
// Top admins only (the server checks: POST /api/umimail/announce). A second click confirms, because it cannot be taken back.
import React, { useState } from 'react';
import { Button } from '../../components/ui/button';

export default function DraftUminionMail({ onClose }: { onClose: () => void }) {
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const send = async () => {
    if (!confirming) { setConfirming(true); return; }
    setSending(true);
    setError('');
    try {
      const response = await fetch('/api/umimail/announce', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subject, body }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || `Could not send (${response.status}).`);
      setNote(`Sent to ${data.sent} account${data.sent === 1 ? '' : 's'}.`);
      setSubject('');
      setBody('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send.');
    } finally {
      setSending(false);
      setConfirming(false);
    }
  };
  const field = 'w-full rounded border border-gray-700 bg-black px-2 py-1 text-sm text-white';
  return (
    <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/75 p-4">
      <div role="dialog" aria-modal="true" aria-label="Draft uminionMail" className="w-[94vw] max-w-xl rounded-md border bg-black p-4 text-white" data-draft-uminionmail>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-bold">Draft uminionMail (to every account)</h3>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>Close</Button>
        </div>
        <p className="mb-2 text-xs text-gray-400">Arrives in every member's umiMail (Settings), from uminion@umiMail.com, and is kept 3 years. Deleted accounts get nothing.</p>
        <label className="mb-2 block text-sm" style={{ opacity: 1, width: 'auto', fontSize: '0.85rem', fontWeight: 600 }}>Subject ({subject.length}/150)
          <input value={subject} maxLength={150} onChange={e => { setSubject(e.target.value); setConfirming(false); }} className={field} data-draft-subject />
        </label>
        <label className="mb-2 block text-sm" style={{ opacity: 1, width: 'auto', fontSize: '0.85rem', fontWeight: 600 }}>Message ({body.length}/5000)
          <textarea value={body} maxLength={5000} rows={8} onChange={e => { setBody(e.target.value); setConfirming(false); }} className={field} data-draft-body />
        </label>
        {error && <p className="mb-2 rounded bg-red-950 p-2 text-sm text-red-200" role="alert">{error}</p>}
        {note && <p className="mb-2 rounded bg-green-950 p-2 text-sm text-green-200" role="status">{note}</p>}
        <Button type="button" className={`${confirming ? 'bg-red-600 hover:bg-red-700' : 'uhub-orange-shine bg-orange-600 hover:bg-orange-500'} font-bold text-black`} disabled={sending || !subject.trim() || !body.trim()} onClick={() => void send()} data-draft-send>
          {sending ? 'Sending…' : confirming ? 'Click again to send it to EVERY account' : 'Send to everyone'}
        </Button>
      </div>
    </div>
  );
}
