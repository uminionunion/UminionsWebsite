// README 22.083 / 32.9 and 32.13 (Salem, MiiiiniPatchUpdate): Admin Hub → Members + reports → 🛡 Chat safety (user id 1 only).
//   Raid lock      pick a page and a room: "Members-only 15 min" or "Members-only 3 hrs" (logged-out guests can't join or write meanwhile),
//                  "Open again" ends it early. From uhub-api server/chat-safety.ts.
//   Hold words     words or phrases that hold a chat message for your look instead of showing it. Add or remove them here.
//   Held messages  the messages a hold word stopped: "Let it through" posts it as written, "Delete" throws it away.
import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '../../components/ui/button';

type Safety = {
  raidLocks: { room: string; until: string }[]; holdWords: { word: string; added_at: string }[]; holdWordMax: number;
  held: { id: number; room: string; who: string; content: string; picture: string | null; word: string | null; createdAt: string; status: string; handledAt: string | null }[];
};
const pad = (n: number, width: number) => String(n).padStart(width, '0');
// The page names from the API already start with SisterUnion0NN (chat-rooms.ts CHAT_PAGE_NAMES).
export const roomNameFor = (pageNames: string[], page: number, room: number) => `${pageNames[page - 1] || ''}-chatroom-${room}`;
const readable = (room: string) => {
  const m = /^SisterUnion(\d{3})([A-Za-z0-9]*)-chatroom-([1-7])$/.exec(room);
  return m ? `#${m[1].slice(1)} ${m[2]} · Chatroom ${m[3]}` : room.replace(/^userroom-/, 'Member room ');
};

const ChatSafetyAdminPanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [data, setData] = useState<Safety | null>(null);
  const [pageNames, setPageNames] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [room, setRoom] = useState(1);
  const [word, setWord] = useState('');
  const [notice, setNotice] = useState('');
  const call = async (url: string, method = 'GET', body?: unknown) => {
    const response = await fetch(url, { method, credentials: 'include', cache: 'no-store', headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
    const answer = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(answer.error || `That did not work (${response.status}).`);
    return answer;
  };
  const load = () => call('/api/admin/chat-safety').then(setData).catch(e => setNotice(e.message));
  useEffect(() => {
    void load();
    call('/api/admin/chatroom-looks').then(body => setPageNames(body.pageNames || [])).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const lock = async (minutes: number) => {
    try {
      const target = roomNameFor(pageNames, page, room);
      await call('/api/admin/chat-safety/raid-lock', 'POST', { room: target, minutes });
      setNotice(minutes ? `${readable(target)} is members-only for ${minutes === 15 ? '15 minutes' : '3 hours'}.` : `${readable(target)} is open again.`);
      void load();
    } catch (e) { setNotice((e as Error).message); }
  };
  const addWord = async () => {
    try { await call('/api/admin/chat-safety/hold-words', 'POST', { word }); setWord(''); void load(); } catch (e) { setNotice((e as Error).message); }
  };
  const removeWord = async (w: string) => { try { await call('/api/admin/chat-safety/hold-words', 'DELETE', { word: w }); void load(); } catch (e) { setNotice((e as Error).message); } };
  const handle = async (id: number, action: 'release' | 'delete') => {
    try { await call(`/api/admin/chat-safety/held/${id}/${action}`, 'POST'); setNotice(action === 'release' ? 'Let through: it is in the room now.' : 'Deleted.'); void load(); }
    catch (e) { setNotice((e as Error).message); }
  };
  const held = data?.held.filter(h => h.status === 'held') || [];
  const done = data?.held.filter(h => h.status !== 'held').slice(0, 20) || [];

  return <div className="fixed inset-0 z-[100300] flex items-center justify-center bg-black/75 p-2">
    <div role="dialog" aria-modal="true" aria-label="Chat safety" className="flex max-h-[92vh] w-[96vw] max-w-3xl flex-col rounded-md border bg-black p-3 text-white" data-chat-safety-admin>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="font-bold">🛡 Chat safety</h3>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => void load()}>Refresh</Button>
          <Button type="button" variant="outline" size="icon" aria-label="Close Chat safety" onClick={onClose}><X className="h-4 w-4" /></Button>
        </div>
      </div>
      {notice && <p role="status" className="mb-2 text-xs text-orange-300" onClick={() => setNotice('')}>{notice}</p>}
      {!data ? <div className="uhub-skeleton h-40 w-full rounded" role="status" aria-label="Loading chat safety" /> : <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1 text-sm">
        <section className="space-y-2" data-chat-safety-raid>
          <h4 className="font-semibold">Raid lock (members-only for a while, during a spam wave)</h4>
          <div className="flex flex-wrap items-center gap-2">
            <select value={page} onChange={e => setPage(Number(e.target.value))} className="rounded border border-gray-600 bg-gray-900 p-1 text-white" aria-label="Page">
              {Array.from({ length: 30 }, (_, i) => i + 1).map(n => <option key={n} value={n}>#{pad(n, 2)} {(pageNames[n - 1] || '').replace(/^SisterUnion\d{3}/, '')}</option>)}
            </select>
            <select value={room} onChange={e => setRoom(Number(e.target.value))} className="rounded border border-gray-600 bg-gray-900 p-1 text-white" aria-label="Chatroom">
              {Array.from({ length: page === 10 ? 3 : 7 }, (_, i) => i + 1).map(n => <option key={n} value={n}>Chatroom {n}</option>)}
            </select>
            <Button size="sm" className="uhub-orange-shine bg-orange-600 text-black hover:bg-orange-500" onClick={() => void lock(15)} data-chat-safety-lock="15">Members-only 15 min</Button>
            <Button size="sm" className="bg-red-700 text-white hover:bg-red-600" onClick={() => void lock(180)} data-chat-safety-lock="180">Members-only 3 hrs</Button>
            <Button size="sm" variant="outline" onClick={() => void lock(0)} data-chat-safety-lock="0">Open again</Button>
          </div>
          {data.raidLocks.length ? <ul className="text-xs">{data.raidLocks.map(l => <li key={l.room}>{readable(l.room)}: members-only until {new Date(l.until).toLocaleString()}</li>)}</ul>
            : <p className="text-xs text-gray-400">No room is locked right now.</p>}
        </section>
        <section className="space-y-2" data-chat-safety-words>
          <h4 className="font-semibold">Hold-for-check words</h4>
          <p className="text-xs text-gray-400">A message with one of these words waits for your look instead of showing. Whole words for plain words ("scam" holds "SCAM!" but not "scampi").</p>
          <form className="flex gap-2" onSubmit={e => { e.preventDefault(); void addWord(); }}>
            <input value={word} onChange={e => setWord(e.target.value)} maxLength={data.holdWordMax} placeholder="Add a word or phrase" className="min-w-0 flex-1 rounded border border-gray-600 bg-gray-900 p-1 text-white" style={{ color: '#fff' }} data-chat-safety-word-input />
            <Button type="submit" size="sm" disabled={word.trim().length < 2}>Add</Button>
          </form>
          {data.holdWords.length ? <div className="flex flex-wrap gap-1">{data.holdWords.map(w => <span key={w.word} className="inline-flex items-center gap-1 rounded-full border border-gray-600 px-2 py-0.5 text-xs">{w.word}
            <button type="button" className="border-0 bg-transparent p-0 text-red-300" aria-label={`Remove ${w.word}`} onClick={() => void removeWord(w.word)}>×</button></span>)}</div>
            : <p className="text-xs text-gray-400">The list is empty.</p>}
        </section>
        <section className="space-y-2" data-chat-safety-held>
          <h4 className="font-semibold">Held messages ({held.length})</h4>
          {!held.length && <p className="text-xs text-gray-400">Nothing is waiting.</p>}
          {held.map(h => <div key={h.id} className="rounded border border-yellow-700 p-2">
            <div className="text-xs text-gray-400">{readable(h.room)} · {h.who} · {new Date(h.createdAt).toLocaleString()} · word: <b>{h.word}</b></div>
            <p className="whitespace-pre-wrap break-words">{h.content}</p>
            {h.picture && <img src={h.picture} alt="Held picture" className="mt-1 max-h-32 rounded" />}
            <div className="mt-1 flex gap-2">
              <Button size="sm" className="bg-green-700 text-white hover:bg-green-600" onClick={() => void handle(h.id, 'release')}>Let it through</Button>
              <Button size="sm" variant="destructive" onClick={() => void handle(h.id, 'delete')}>Delete</Button>
            </div>
          </div>)}
          {done.length > 0 && <details className="text-xs"><summary className="cursor-pointer">Handled recently</summary>
            <ul>{done.map(h => <li key={h.id}>{h.status === 'released' ? 'Let through' : 'Deleted'} · {readable(h.room)} · {h.content.slice(0, 80)}</li>)}</ul></details>}
        </section>
      </div>}
    </div>
  </div>;
};

export default ChatSafetyAdminPanel;
