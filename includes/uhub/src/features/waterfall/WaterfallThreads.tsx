// README-UnionWaterfall11.md (V5.01.01): Messages between verified businesses and people looking for work. The candidate shows as
// "Candidate W-XXXX" (no name, no gender) until they themselves press "Show my name". Every new message also sends a umiMail notice.
import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, ArrowLeft, Send, Eye, EyeOff } from 'lucide-react';
import { call, postJson } from './waterfall-api';
import { uhubPortalRoot } from '../../lib/uhub-portal';
import { trackWaterfall } from '../../lib/site-monitor';

type Thread = { id: number; iAmBusiness: boolean; with: string; candidate: string; headline: string; business: string; businessVerified: boolean; revealed: boolean; postTitle: string | null; lastAt: string };
type Message = { id: number; mine: boolean; body: string; at: string };
const when = (at: string) => new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export default function WaterfallThreads({ onClose, openId }: { onClose: () => void; openId?: number | null }) {
  const [threads, setThreads] = useState<Thread[] | null>(null);
  const [open, setOpen] = useState<number | null>(openId || null);
  const [thread, setThread] = useState<Thread | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const loadList = useCallback(() => call<{ threads: Thread[] }>('/api/waterfall/threads').then(r => setThreads(r.threads)).catch(p => setError((p as Error).message)), []);
  const loadOne = useCallback((id: number) => call<{ thread: Thread; messages: Message[] }>(`/api/waterfall/threads/${id}`).then(r => { setThread(r.thread); setMessages(r.messages); }).catch(p => setError((p as Error).message)), []);
  useEffect(() => { trackWaterfall('open threads'); void loadList(); }, [loadList]);
  useEffect(() => { if (open) void loadOne(open); }, [open, loadOne]);
  const send = async () => {
    if (!open || !text.trim()) return;
    try { await postJson(`/api/waterfall/threads/${open}/messages`, { body: text.trim() }); setText(''); trackWaterfall('message'); await loadOne(open); } catch (p) { setError((p as Error).message); }
  };
  const reveal = async (yes: boolean) => {
    if (!open) return;
    try { await postJson(`/api/waterfall/threads/${open}/reveal`, { reveal: yes }); trackWaterfall('reveal'); await loadOne(open); } catch (p) { setError((p as Error).message); }
  };
  return createPortal(
    <div className="fixed inset-0 z-[2147483646] flex items-center justify-center bg-black/75 p-3" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="UnionWaterfall#11 messages" className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-lg border border-pink-400/40 bg-[#0b0b0f] p-3 text-white" onClick={e => e.stopPropagation()}>
        <div className="mb-2 flex items-center justify-between gap-2">
          {open ? <button type="button" onClick={() => { setOpen(null); setThread(null); void loadList(); }} className="inline-flex items-center gap-1 text-sm text-pink-200"><ArrowLeft className="h-4 w-4" /> All messages</button> : <h3 className="font-bold">Messages</h3>}
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-7 w-7 items-center justify-center rounded-full bg-black ring-1 ring-white/20"><X className="h-4 w-4" /></button>
        </div>
        {error && <p className="mb-2 text-sm text-red-300">{error}</p>}
        {!open && <div className="min-h-0 flex-1 overflow-y-auto">
          {threads && !threads.length && <p className="text-sm text-gray-400">No messages yet. When a business writes to you, or a candidate applies to your posting, it shows here.</p>}
          {threads?.map(t => (
            <button key={t.id} type="button" onClick={() => setOpen(t.id)} className="mb-1 block w-full rounded border border-gray-800 bg-black/60 p-2 text-left hover:border-pink-400" data-waterfall-thread={t.id}>
              <span className="block text-sm font-bold">{t.with}{!t.iAmBusiness && t.businessVerified ? ' ✓' : ''}</span>
              <span className="block truncate text-xs text-gray-400">{t.postTitle ? `About "${t.postTitle}" · ` : ''}{t.iAmBusiness ? t.headline : 'Your name stays hidden unless you show it'} · {when(t.lastAt)}</span>
            </button>
          ))}
        </div>}
        {open && thread && <>
          <div className="mb-2 rounded border border-gray-800 bg-black/60 p-2 text-xs text-gray-300">
            <b className="text-white">{thread.with}</b>{thread.postTitle ? ` · about "${thread.postTitle}"` : ''}
            {!thread.iAmBusiness && <div className="mt-1 flex items-center gap-2">
              <span>{thread.revealed ? 'They can see your username.' : 'Your name and gender are hidden from them.'}</span>
              <button type="button" onClick={() => void reveal(!thread.revealed)} className="inline-flex items-center gap-1 rounded border border-gray-600 px-1.5 py-0.5 text-[11px]" data-waterfall-reveal>
                {thread.revealed ? <><EyeOff className="h-3 w-3" /> Hide my name again</> : <><Eye className="h-3 w-3" /> Show my name</>}
              </button>
            </div>}
          </div>
          <div className="min-h-[8rem] flex-1 space-y-1 overflow-y-auto">
            {messages.map(m => <div key={m.id} className={`max-w-[85%] rounded px-2 py-1 text-sm ${m.mine ? 'ml-auto bg-pink-600/80' : 'bg-gray-800'}`}><p className="whitespace-pre-wrap break-words">{m.body}</p><p className="text-[10px] text-gray-300">{when(m.at)}</p></div>)}
          </div>
          <form className="mt-2 flex gap-1" onSubmit={e => { e.preventDefault(); void send(); }}>
            <input value={text} onChange={e => setText(e.target.value.slice(0, 2000))} placeholder="Write a message" className="min-w-0 flex-1 rounded border border-gray-700 bg-black px-2 py-1 text-sm text-white" />
            <button type="submit" className="uhub-waterfall-apply inline-flex items-center gap-1 rounded px-2 text-sm font-bold text-black"><Send className="h-4 w-4" /> Send</button>
          </form>
        </>}
      </div>
    </div>, uhubPortalRoot());
}
