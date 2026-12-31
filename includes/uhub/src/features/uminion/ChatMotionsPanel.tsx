// README 22.082 (Salem H, 2026-12-30): chatroom 7's motions, in the right panel above "Users Online".
//   25th 12:01am → end of the 30th   "Motions to Vote on: (on the 31st:)" and "Motions on the Table:" (two green checkmarks each: another
//                                     member gives the first, a different member the second; the maker can click neither)
//   31st 12:01am → 11:59pm           "Motions to Vote on" and, in place of the table, "Time To Vote!" (✓ / ✗, changeable all day, secret;
//                                     the maker may vote on their own motion once, and that vote stays: Salem 2026-12-30)
//   any other time                    "How the Vote Went" (the results of the last cycle) and when the next motions open
// Each motion shows "[Motion 301]", the first letters of its title and "…"; the "…" opens the whole title and text (its own scrollbar)
// ending with "<<<", which closes it again. The rules are checked on the server (uhub-api server/chat-motions.ts).
import React, { useCallback, useEffect, useState } from 'react';
import { Check, X as XIcon } from 'lucide-react';

export type MotionClock = { cycle: string; phase: 'closed' | 'table' | 'vote'; makeOpen: boolean; voteEndsAt: string | null; nextOpensAt: string; timeZone: string };
type Motion = { id: number; number: number; title: string; body: string; maker: string; createdAt: string; mine: boolean };
type TableMotion = Motion & { seconded: boolean; step: 1 | 2; canApprove: boolean; whyNot: string | null };
type VoteMotion = Motion & { myVote: number; locked?: boolean; liveYes?: number; liveNo?: number };
type ResultMotion = Motion & { yes: number; no: number; result: string };
export type MotionsView = {
  page: number; clock: MotionClock; onTable: TableMotion[]; toVote: Motion[]; voting: VoteMotion[];
  results: { cycle: string; name: string; motions: ResultMotion[] } | null;
};

const SHOWN_LETTERS = 10; // "after a few characters, there should be ellipses (so the right panel doesnt get too affected)"

function MotionText({ motion }: { motion: Motion }) {
  const [open, setOpen] = useState(false);
  const short = motion.title.length > SHOWN_LETTERS ? motion.title.slice(0, SHOWN_LETTERS) : motion.title;
  return <span className="min-w-0 flex-1" data-motion-text={motion.number}>
    <b className="uhub-chat-ink">[Motion {motion.number}]</b>{' '}
    {!open ? <>
      <span className="uhub-chat-ink">{short}</span>
      <button type="button" className="ml-0.5 border-0 bg-transparent p-0 font-bold text-orange-300 underline" aria-expanded="false"
        aria-label={`Open Motion ${motion.number}: ${motion.title}`} onClick={() => setOpen(true)} data-motion-open>…</button>
    </> : <span className="mt-1 block max-h-56 overflow-y-auto rounded border border-white/20 bg-black/30 p-2" data-motion-full>
      <b className="uhub-chat-ink block">{motion.title}</b>
      <span className="uhub-chat-ink block text-[0.7em] opacity-80">by {motion.maker}</span>
      <span className="uhub-chat-ink mt-1 block whitespace-pre-wrap break-words">{motion.body}</span>
      <button type="button" className="mt-1 border-0 bg-transparent p-0 font-bold text-orange-300" aria-expanded="true"
        aria-label={`Close Motion ${motion.number}`} onClick={() => setOpen(false)} data-motion-close>&lt;&lt;&lt;</button>
    </span>}
  </span>;
}

const checkClass = (on: boolean, disabled: boolean) => `inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border p-0 ${on
  ? 'border-green-300 bg-gradient-to-br from-green-400 to-green-700 text-white' : 'border-green-500/70 bg-black/30 text-green-300'} ${disabled ? 'cursor-not-allowed opacity-40' : 'cursor-pointer hover:brightness-125'}`;

const when = (iso: string | null, timeZone: string) => {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(iso));
  } catch { return iso; }
};

const ChatMotionsPanel: React.FC<{ page: number; signedIn: boolean; refreshKey: number; onClock?: (clock: MotionClock | null) => void }> = ({ page, signedIn, refreshKey, onClock }) => {
  const [view, setView] = useState<MotionsView | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    if (!signedIn) { setView(null); onClock?.(null); return; }
    fetch(`/api/chat/motions/${page}`, { credentials: 'include', cache: 'no-store' })
      .then(async r => ({ ok: r.ok, body: await r.json().catch(() => ({})) }))
      .then(({ ok, body }) => {
        if (!ok) { setNotice(body.error || 'The motions could not be loaded.'); return; }
        setView(body as MotionsView);
        onClock?.((body as MotionsView).clock);
      })
      .catch(() => setNotice('The motions could not be loaded just now.'));
  }, [page, signedIn, onClock]);
  useEffect(() => { load(); }, [load, refreshKey]);
  // The lists change by themselves at 12:01am on the 25th and the 31st and at 11:59pm on the 31st: look again every minute.
  useEffect(() => { const timer = window.setInterval(load, 60_000); return () => window.clearInterval(timer); }, [load]);

  const act = async (url: string, body: unknown) => {
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch(url, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setNotice(data.error || 'That did not work.'); load(); return; }
      setView(data as MotionsView);
      onClock?.((data as MotionsView).clock);
    } finally {
      setBusy(false);
    }
  };

  if (!signedIn) return null;
  if (!view) return <div className="uhub-skeleton mb-4 h-16 w-full rounded" role="status" aria-label="Loading motions" />;
  const { clock } = view;
  const empty = (text: string) => <p className="uhub-chat-ink text-xs opacity-80">{text}</p>;

  return <div className="mb-6 space-y-4 border-b border-white/20 pb-4 text-sm" data-chat-motions data-motion-phase={clock.phase}>
    {notice && <p role="alert" className="text-xs text-orange-300" onClick={() => setNotice('')}>{notice}</p>}
    {clock.phase !== 'closed' && <section data-motions-to-vote>
      <h3 className="uhub-chat-ink mb-2 font-bold">Motions to Vote on: (on the 31st:)</h3>
      {view.toVote.length ? <ul className="space-y-2">{view.toVote.map(m => <li key={m.id} className="flex items-start gap-2"><MotionText motion={m} /></li>)}</ul>
        : empty('None yet. A motion moves up here once two members approve it.')}
    </section>}
    {clock.phase === 'table' && <section data-motions-on-table>
      <h3 className="uhub-chat-ink mb-2 font-bold">Motions on the Table:</h3>
      {view.onTable.length ? <ul className="space-y-2">{view.onTable.map(m => {
        const firstDone = m.seconded;
        const firstDisabled = busy || firstDone || !m.canApprove;
        const secondDisabled = busy || !firstDone || !m.canApprove;
        return <li key={m.id} className="flex items-start gap-1.5" data-motion-row={m.number}>
          <button type="button" className={checkClass(firstDone, firstDisabled)} disabled={firstDisabled} data-motion-check="1"
            aria-label={firstDone ? `Motion ${m.number} has its first approval` : `Give Motion ${m.number} its first approval`}
            title={m.whyNot || (firstDone ? 'Approved once' : 'First approval')} onClick={() => void act(`/api/chat/motions/${m.id}/approve`, { step: 1 })}><Check className="h-4 w-4" /></button>
          <button type="button" className={checkClass(false, secondDisabled)} disabled={secondDisabled} data-motion-check="2"
            aria-label={`Give Motion ${m.number} its second approval`}
            title={!firstDone ? 'Opens after the first approval' : m.whyNot || 'Second approval: the motion goes to the vote'} onClick={() => void act(`/api/chat/motions/${m.id}/approve`, { step: 2 })}><Check className="h-4 w-4" /></button>
          <MotionText motion={m} />
        </li>;
      })}</ul> : empty('No motions yet. Press "Make a Motion" under the chat to put one on the table.')}
    </section>}
    {clock.phase === 'vote' && <section data-motions-time-to-vote>
      <h3 className="uhub-chat-ink mb-1 font-bold">Time To Vote!</h3>
      <p className="uhub-chat-ink mb-2 text-xs opacity-80">One vote per motion, secret until {when(clock.voteEndsAt, clock.timeZone)}. You can change it until then (your own motion: once).</p>
      {view.voting.length ? <ul className="space-y-2">{view.voting.map(m => { const off = busy || !!m.locked; const tip = m.locked ? 'You voted on your own motion. That vote stays as it is.' : m.mine ? 'Your own motion: you can vote on it once, and it can\'t be changed.' : undefined; return <li key={m.id} className="flex items-start gap-1.5" data-motion-row={m.number}>
        <button type="button" className={checkClass(m.myVote === 1, off)} disabled={off} title={tip} aria-pressed={m.myVote === 1} data-motion-vote="yes"
          aria-label={`Vote yes on Motion ${m.number}`} onClick={() => void act(`/api/chat/motions/${m.id}/vote`, { vote: 1 })}><Check className="h-4 w-4" /></button>
        <button type="button" disabled={off} title={tip} aria-pressed={m.myVote === -1} data-motion-vote="no" aria-label={`Vote no on Motion ${m.number}`}
          className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border p-0 ${m.myVote === -1 ? 'border-red-300 bg-gradient-to-br from-red-400 to-red-700 text-white' : 'border-red-500/70 bg-black/30 text-red-300'} ${off ? 'opacity-40' : 'hover:brightness-125'}`}
          onClick={() => void act(`/api/chat/motions/${m.id}/vote`, { vote: -1 })}><XIcon className="h-4 w-4" /></button>
        <span className="min-w-0 flex-1"><MotionText motion={m} />
          {m.mine && <span className="uhub-chat-ink block text-[0.7em] opacity-80" data-motion-own-vote>{m.locked ? 'Your motion: your vote is in and stays.' : 'Your motion: you can vote once, and it can\'t be changed.'}</span>}
          {typeof m.liveYes === 'number' && <span className="block text-[0.7em] text-yellow-200" data-motion-live>Live tally (only you see this): ✓ {m.liveYes} · ✗ {m.liveNo}</span>}</span>
      </li>; })}</ul> : empty('No motion was approved for this vote.')}
    </section>}
    {clock.phase === 'closed' && <section data-motions-results>
      {view.results ? <>
        <h3 className="uhub-chat-ink mb-2 font-bold">How the Vote Went ({view.results.name}):</h3>
        <ul className="space-y-2">{view.results.motions.map(m => <li key={m.id} className="flex items-start gap-1.5" data-motion-row={m.number}>
          <span className="shrink-0 rounded border border-green-500/60 px-1 text-xs text-green-200" data-motion-yes>✓ {m.yes}</span>
          <span className="shrink-0 rounded border border-red-500/60 px-1 text-xs text-red-200" data-motion-no>✗ {m.no}</span>
          <span className="min-w-0 flex-1"><MotionText motion={m} />
            <b className={`ml-1 text-[0.7em] ${m.result === 'passed' ? 'text-green-300' : 'text-red-300'}`}>{m.result === 'passed' ? 'PASSED' : 'DID NOT PASS'}</b></span>
        </li>)}</ul>
      </> : empty('No votes yet.')}
      <p className="uhub-chat-ink mt-2 text-xs opacity-80" data-motions-next>Next motions open {when(clock.nextOpensAt, clock.timeZone)}.</p>
    </section>}
  </div>;
};

export default ChatMotionsPanel;
