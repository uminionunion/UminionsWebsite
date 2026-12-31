// README 13.044: the Report window (chat message, World Feed post or comment, direct messages, or a profile). It goes to the top
// admin (Admin Hub → Reports) with a copy of what was reported. "Also block" is ticked by default.
import React, { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '../../components/ui/dialog';
import { blocksChanged, friendsApi, type ReportContext } from './friends-api';

export type ReportTarget = { context: ReportContext; reportedId?: number; username?: string; messageId?: number; postId?: number; commentId?: number; what?: string };

// 22.083 (Salem): one tap picks the reason, so the Reports list sorts itself; the words are optional then (needed only for "Other").
export const REPORT_REASONS: { kind: string; label: string }[] = [
  { kind: 'spam', label: 'Spam' }, { kind: 'hate', label: 'Hate' }, { kind: 'scam', label: 'Scam' }, { kind: 'personal-info', label: 'Personal info' }, { kind: 'other', label: 'Other' },
];
const ReportDialog = ({ target, onClose: close }: { target: ReportTarget; onClose: () => void }) => {
  const [reason, setReason] = useState('');
  const [reasonKind, setReasonKind] = useState<string | null>(null);
  const ready = !!reasonKind && (reasonKind !== 'other' || !!reason.trim()) || (!reasonKind && !!reason.trim());
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [blocked, setBlocked] = useState(false);
  // Hiding a blocked person's messages removes the name this window was opened from (and so this window), so the hub
  // is told about the block only when the window closes, after the thank-you was seen.
  const onClose = () => { if (blocked) blocksChanged(); close(); };
  const canBlock = !!target.reportedId || target.context !== 'chat';

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError('');
    try {
      const { what: _what, username: _username, ...body } = target;
      const answer = await friendsApi<{ message: string }>('/report', { ...body, reason: reason.trim(), ...(reasonKind ? { reasonKind } : {}), alsoBlock: canBlock && alsoBlock });
      if (canBlock && alsoBlock) setBlocked(true);
      setDone(answer.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The report could not be sent.');
    } finally {
      setBusy(false);
    }
  };

  // A real nested window (was a plain overlay at z 100002): the chat and profile windows are modal and sit higher, so the
  // overlay was hidden behind them and could not be clicked or typed in.
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="max-w-md border-red-700 p-4" aria-describedby={undefined}>
    <form aria-label="Report" onSubmit={send} className="space-y-3 text-white">
      <DialogTitle className="flex items-center gap-2 text-base font-bold"><ShieldAlert className="h-4 w-4 text-red-400" />Report{target.username ? ` ${target.username}` : ''}</DialogTitle>
      {target.what && <p className="max-h-24 overflow-auto rounded bg-gray-900 p-2 text-xs text-gray-300 whitespace-pre-wrap">{target.what}</p>}
      {done ? <>
        <p role="status" className="text-sm text-green-300">{done}</p>
        <div className="flex justify-end"><Button type="button" onClick={onClose}>Close</Button></div>
      </> : <>
        <div className="space-y-1" data-report-reasons>
          <p className="text-sm">Why are you reporting?</p>
          <div className="flex flex-wrap gap-1">{REPORT_REASONS.map(r => (
            <button key={r.kind} type="button" aria-pressed={reasonKind === r.kind} onClick={() => setReasonKind(current => (current === r.kind ? null : r.kind))}
              className={`rounded-full border px-3 py-1 text-sm ${reasonKind === r.kind ? 'border-red-400 bg-red-700 text-white' : 'border-gray-600 bg-gray-900 text-gray-200 hover:bg-gray-800'}`}
              data-report-reason={r.kind}>{r.label}</button>
          ))}</div>
        </div>
        <label className="block text-sm">{reasonKind && reasonKind !== 'other' ? 'Anything to add? (optional)' : 'Tell the admin what happened'}
          <textarea value={reason} onChange={e => setReason(e.target.value)} maxLength={1000} rows={3} className="mt-1 w-full rounded border bg-gray-900 p-2 text-sm" placeholder="A few words help the admin decide" />
        </label>
        {canBlock && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={alsoBlock} onChange={e => setAlsoBlock(e.target.checked)} />Also block them (no friend requests or messages; their chat messages are hidden for you)</label>}
        <p className="text-xs text-gray-400">The admin sees your report and a copy of what you reported. The person is not told who reported them.</p>
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="destructive" disabled={busy || !ready}>{busy ? 'Sending…' : 'Send report'}</Button>
        </div>
      </>}
    </form>
    </DialogContent>
  </Dialog>;
};

export default ReportDialog;
