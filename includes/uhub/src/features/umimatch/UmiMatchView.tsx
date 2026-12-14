// UmiMatch#22 window (Quest 62, 2026-12-12; README section 17). Moved out of MainUhubFeatureV001ForMyProfileModal.tsx
// (it was `UmiMatchView` there, ~270 lines) and loaded only when UmiMatch opens (heart button, page 1 button 3; on phones it
// takes the MemeBox's place; the bottom umiMatch banner). The old version is in git (commit 6353d179, the hub file).
// New here: 18+ and rules before signing up; Discover in batches of 10 with undo; a match screen instead of alert();
// messages only between matches, live over Socket.IO, with unread counts; unmatch / block / report on every match;
// a Reports tab for top admins (is_high_high_high_admin); every error is shown instead of failing silently.
// 13.041 (Salem): swipe the card (right Like, left Skip, up Supah-Interested) or use the buttons; tap a card for the full profile
// (UmiMatchProfileView.tsx); "It's a Match!" must be swiped up (talk) or down (keep swiping); "Would you like notifications?"
// right after signing up (and never before); Undo = the previous person only; Reports only for user id 1, with
// Archive / Delete / Remove user / PermaBan buttons; no read receipts.
// 13.042 (Salem): swipe down = game invite (both down = a game match: play first, chat after 90 s of play); tic-tac-toe in any
// match's chat; arrow keys (desktop) and clickable on-screen arrows (desktop always, phones only with "On-screen arrows" in
// Settings; phones otherwise swipe); Supah-Interested 3 a day; like one prompt answer with a note; reactions; scam warnings;
// the scamMessagesButton (user 1); PermaBan switched on in 13.044 (Lift ban undoes a ban).
// 13.043 (Salem): like one photo (heart on the photo, optional note); voice notes (one a day from the Discover card; sending one is
// your like; the other person hears it in your chat once they like you back, then Keep / Delete / Report); games are random and
// include Make Art Together; reaction emojis the admin uploads (reactionEmojisButton: Admin Hub since 13.044). No swipe sounds.
import { noteBanAnswer, UMIMATCH_BAN_TEXT } from '@/lib/ban-status';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { ChevronLeft, ChevronUp, ChevronDown, Heart, Undo2, X, Flag, Ban, Star, Gamepad2, ArrowLeft, ArrowRight, ArrowUp, ArrowDown, SmilePlus, AlertTriangle, Mic } from 'lucide-react';
import { Button } from '../../components/ui/button';
import QueuedImage from '../../components/QueuedImage';
import { useAuth } from '../../hooks/useAuth';
import {
  type OwnProfile, type UmiCard, type UmiMatch, type UmiMessage, type PairInfo, REPORT_REASONS, UMIMATCH_RULES, SUPAH_PER_DAY, LIKE_NOTE_MAX,
  VOICE_NOTES_PER_DAY, distanceLabel, photoOf, umiApi, charCount,
} from './umimatch-shared';
import { Chips, ProfileView, useSwipe, type SwipeDirection } from './UmiMatchProfileView';
import { askBrowserPermission, setUmiMatchOpen } from './umimatch-notify';
import { ChatLockNote, GamePanel, type UmiGame } from './UmiMatchGames';
import type { ArtStroke } from './UmiMatchArt';
import { type Reaction, reactionByKey, useReactions } from './umimatch-reactions';
import { VoiceButton, VoiceNoteDialog, VoiceNotesPanel } from './UmiMatchVoice';
import { useMobileViewport } from '../../hooks/useMobileViewport';

const UmiMatchSettings = React.lazy(() => import('./UmiMatchSettings'));
type Screen = 'discover' | 'matches' | 'messages' | 'settings' | 'reports';
/** Salem (13.041): only the account with user id 1 sees the Reports tab (the server checks this too). */
const UMIMATCH_ADMIN_ID = 1;

// ---------- sign-up (18+ and rules) ----------
const SignUpGate = ({ again, onDone, onExit }: { again: boolean; onDone: (p: OwnProfile) => void; onExit: () => void }) => {
  const [adult, setAdult] = useState(false);
  const [rules, setRules] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [joined, setJoined] = useState<OwnProfile | null>(null);
  const enroll = async () => {
    setBusy(true);
    setError('');
    try {
      setJoined((await umiApi<{ profile: OwnProfile }>('enroll', { json: { confirmAdult: true, acceptRules: true } })).profile);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to sign up for UmiMatch.');
    } finally {
      setBusy(false);
    }
  };
  // 13.041: asked only now, right after the member said Yes to signing up (never before).
  const answerNotifications = async (yes: boolean) => {
    setBusy(true);
    setError('');
    try {
      if (yes) await askBrowserPermission();
      onDone((await umiApi<{ profile: OwnProfile }>('profile', { method: 'PUT', json: { notify_opt_in: yes } })).profile);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Saving your answer failed.');
      setBusy(false);
    }
  };
  if (joined) return <div className="flex h-full items-center justify-center overflow-y-auto rounded-md border bg-black p-6 text-white">
    <div className="max-w-md space-y-4 text-center">
      <h3 className="text-xl font-bold">Welcome to UmiMatch!</h3>
      <p className="text-lg">Would you like notifications?</p>
      <p className="text-sm text-gray-400">We'll let you know when someone likes you, is Supah-Interested in you, matches with you or messages you. You can change this any time in UmiMatch Settings.</p>
      {error && <p className="rounded bg-red-950 p-2 text-sm text-red-300">{error}</p>}
      <div className="flex justify-center gap-3">
        <Button onClick={() => answerNotifications(true)} disabled={busy}>Yes, notify me</Button>
        <Button variant="outline" onClick={() => answerNotifications(false)} disabled={busy}>No thanks</Button>
      </div>
    </div>
  </div>;
  return <div className="flex h-full items-center justify-center overflow-y-auto rounded-md border bg-black p-6 text-white">
    <div className="max-w-lg space-y-4">
      <h3 className="text-center text-xl font-bold">This Section Here is Called: UmiMatch#22!</h3>
      <p className="text-center text-sm text-muted-foreground">{again
        ? 'UmiMatch has new safety rules. Please confirm them once to keep matching.'
        : 'A Place to Match with others and see where it goes! Would you like to be signed up and start Matching?'}</p>
      <ul className="list-disc space-y-1 rounded border border-gray-700 bg-gray-950 p-3 pl-6 text-left text-xs text-gray-300">
        {UMIMATCH_RULES.map(rule => <li key={rule}>{rule}</li>)}
      </ul>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={adult} onChange={e => setAdult(e.target.checked)} /> I am 18 or older.</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rules} onChange={e => setRules(e.target.checked)} /> I agree to the UmiMatch rules above.</label>
      {error && <p className="rounded bg-red-950 p-2 text-sm text-red-300">{error}</p>}
      <div className="flex justify-center gap-3">
        <Button onClick={enroll} disabled={busy || !adult || !rules}>{busy ? 'Signing up...' : 'Yes'}</Button>
        <Button variant="outline" onClick={onExit}>No</Button>
      </div>
    </div>
  </div>;
};

// ---------- report dialog ----------
const ReportDialog = ({ target, onClose, onDone }: { target: UmiCard; onClose: () => void; onDone: () => void }) => {
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const send = async () => {
    setBusy(true);
    setError('');
    try {
      await umiApi('report', { json: { targetUserId: target.id, reason, details } });
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Report failed.');
    } finally {
      setBusy(false);
    }
  };
  return <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/80 p-4">
    <div className="w-full max-w-md space-y-3 rounded-xl border bg-gray-950 p-4 text-white">
      <h3 className="font-bold">Report {target.username}</h3>
      <p className="text-xs text-gray-400">The Uminion admins will see your report with a copy of your chat. {target.username} is also blocked, so you won't see each other again.</p>
      <select value={reason} onChange={e => setReason(e.target.value)} className="w-full rounded border bg-gray-900 p-2 text-sm">
        <option value="">Choose a reason…</option>
        {REPORT_REASONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <textarea value={details} onChange={e => setDetails(e.target.value)} maxLength={1000} placeholder="Anything else the admins should know (optional)" className="min-h-20 w-full rounded border bg-gray-900 p-2 text-sm" />
      {error && <p className="rounded bg-red-950 p-2 text-sm text-red-300">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="destructive" disabled={!reason || busy} onClick={send}>{busy ? 'Sending…' : 'Report and block'}</Button>
      </div>
    </div>
  </div>;
};

// ---------- reports list (user id 1 only, 13.041) ----------
const REPORT_FILTERS: [string, string][] = [['open', 'Open'], ['archived', 'Archived'], ['removed', 'Removed users'], ['permabanned', 'PermaBanned']];
const REPORT_BUTTONS: { action: string; label: string; question: string; danger?: boolean; disabled?: boolean }[] = [
  { action: 'archive', label: 'archiveButton', question: 'Archive this report? It is kept and moves to Archived.' },
  { action: 'delete', label: 'delete', question: 'Delete this report? It disappears from every list (it is still kept in the database as a log).' },
  { action: 'remove', label: 'removeUser', question: 'Remove this member from UmiMatch? They are taken out of UmiMatch and cannot sign up again.', danger: true },
  // 13.042: ~~switched off until Quest 66~~ (out of date). 13.044 (Salem: "this time; turn on permaban"): switched on.
  { action: 'permaban', label: 'PermaBan', question: 'PermaBan this member? Their account AND the internet address they last used UmiMatch from can never use UmiMatch again. (Lift ban undoes it.)', danger: true },
];
const PERMABAN_OFF_TEXT = 'PermaBan is switched off. Use removeUser for now.';
// 13.044: a ban set by mistake can be lifted from the Removed users / PermaBanned lists.
const LIFT_BAN = { action: 'liftban', label: 'Lift ban', question: 'Lift this ban? They (and, for a PermaBan, that internet address) can use UmiMatch again. Their old UmiMatch profile does not come back; they sign up again.' };
const ReportsList = ({ kind = 'all' }: { kind?: 'all' | 'scam' }) => {
  const [filter, setFilter] = useState('open');
  const [reports, setReports] = useState<any[] | null>(null);
  const [error, setError] = useState('');
  const [scamOpen, setScamOpen] = useState(false);
  const load = useCallback(() => { setReports(null); return umiApi<{ reports: any[] }>(`reports?status=${filter}${kind === 'scam' ? '&kind=scam' : ''}`).then(d => setReports(d.reports)).catch(e => setError(e.message)); }, [filter, kind]);
  useEffect(() => { void load(); }, [load]);
  const act = (id: number, button: { action: string; question: string }) => {
    if (!confirm(button.question)) return;
    // 13.046: the server says when it banned the account only (the address was the admin's own); shown in the error line.
    umiApi<{ note?: string }>(`reports/${id}/action`, { json: { action: button.action } }).then(d => { setError(d?.note || ''); return load(); }).catch(e => setError(e.message));
  };
  return <div className="space-y-3">
    <div className="flex flex-wrap gap-2">
      {REPORT_FILTERS.map(([value, label]) => <Button key={value} size="sm" variant={filter === value ? 'default' : 'outline'} onClick={() => setFilter(value)}>{label}</Button>)}
      {kind === 'all' && <Button size="sm" className="bg-yellow-500 text-black hover:bg-yellow-600" onClick={() => setScamOpen(true)}><AlertTriangle className="mr-1 h-4 w-4" />scamMessagesButton</Button>}
      {/* 13.044 (Salem): ~~reactionEmojisButton~~ moved to the Admin Hub (out of date here) */}
    </div>
    {scamOpen && <ScamPanel onClose={() => setScamOpen(false)} />}
    {error && <p className="text-red-300">{error}</p>}
    {!reports ? <div className="uhub-skeleton h-24 w-full rounded" role="status" aria-label="Loading reports" />
      : !reports.length ? <p className="text-muted-foreground">No reports here.</p>
      : <div className="space-y-2">{reports.map(r => (
        <details key={r.id} className={`rounded border p-2 text-sm ${r.status === 'open' ? 'border-red-700' : 'border-gray-800'}`}>
          <summary className="cursor-pointer">#{r.id} · {r.created_at} · <b>{r.reporter || r.reporter_id}</b> reported <b>{r.reported || r.reported_user_id}</b>: {r.reason}{r.status !== 'open' ? ` · ${r.status}` : ''}</summary>
          {r.details && <p className="mt-2 whitespace-pre-wrap">{r.details}</p>}
          {r.reason === 'voice' && /Voice note #(\d+)/.test(r.details || '') && r.status === 'open' && <div className="mt-2">
            <VoiceButton src={`/api/umimatch/voice-note/${/Voice note #(\d+)/.exec(r.details)![1]}/audio`} label="Hear the reported voice note" />
            <p className="mt-1 text-xs text-gray-500">Kept only until you close this report (any button below), then deleted.</p>
          </div>}
          {REPORT_BUTTONS.some(b => b.disabled) && r.status === 'open' && <p className="mt-1 text-xs text-gray-500">{PERMABAN_OFF_TEXT}</p>}
          <p className="mt-2 text-xs text-gray-400">Chat copy:</p>
          <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded bg-gray-900 p-2 text-xs">{(JSON.parse(r.messages_json || '[]') as UmiMessage[]).map(m => `${m.created_at} ${m.sender_id === r.reporter_id ? r.reporter : r.reported}: ${m.content}`).join('\n') || '(no messages)'}</pre>
          {(r.status === 'removed' || r.status === 'permabanned') && <div className="mt-2"><Button size="sm" variant="outline" onClick={() => act(r.id, LIFT_BAN)}>{LIFT_BAN.label}</Button></div>}
          {r.status === 'open' && <div className="mt-2 flex flex-wrap gap-2">
            {REPORT_BUTTONS.map(button => <Button key={button.action} size="sm" variant={button.danger ? 'destructive' : 'outline'} disabled={button.disabled}
              title={button.disabled ? PERMABAN_OFF_TEXT : undefined} onClick={() => act(r.id, button)}>{button.label}</Button>)}
          </div>}
        </details>
      ))}</div>}
  </div>;
};

// ---------- scamMessagesButton (user id 1 only, 13.042) ----------
// The warning words (a message using one gets a warning for whoever receives it) and every report with the reason "Scam".
const ScamPanel = ({ onClose }: { onClose: () => void }) => {
  const [words, setWords] = useState<{ id: number; word: string }[] | null>(null);
  const [word, setWord] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => umiApi<{ words: { id: number; word: string }[] }>('scam-words').then(d => setWords(d.words)).catch(e => setError(e.message)), []);
  useEffect(() => { void load(); }, [load]);
  const add = (event: React.FormEvent) => {
    event.preventDefault();
    if (!word.trim()) return;
    umiApi('scam-words', { json: { word } }).then(() => { setWord(''); return load(); }).catch(e => setError(e.message));
  };
  const remove = (id: number, text: string) => { if (confirm(`Stop warning about "${text}"?`)) umiApi(`scam-words/${id}`, { method: 'DELETE' }).then(load).catch(e => setError(e.message)); };
  return <div className="fixed inset-0 z-[100001] flex justify-center overflow-y-auto bg-black/90 p-4">
    <div className="h-fit w-full max-w-3xl space-y-4 rounded-xl border border-yellow-500 bg-gray-950 p-4 text-white">
      <div className="flex items-center justify-between"><h3 className="text-lg font-bold">scamMessagesButton</h3><Button size="sm" variant="outline" onClick={onClose}><X className="h-4 w-4" />Close</Button></div>
      <section className="space-y-2">
        <h4 className="font-bold">Warning words</h4>
        <p className="text-xs text-gray-400">A message that uses one of these (whole words, capitals and punctuation ignored) shows the person who receives it a warning about money, gift cards or moving to another app. New words count for new messages.</p>
        <form onSubmit={add} className="flex gap-2"><input value={word} onChange={e => setWord(e.target.value)} maxLength={60} placeholder="Add a word or phrase, e.g. paypal me" className="flex-1 rounded border bg-gray-900 p-2 text-sm" /><Button type="submit">Add</Button></form>
        {error && <p className="text-sm text-red-300">{error}</p>}
        {!words ? <div className="uhub-skeleton h-16 w-full rounded" role="status" aria-label="Loading words" /> : <div className="flex flex-wrap gap-1">
          {words.map(w => <span key={w.id} className="inline-flex items-center gap-1 rounded-full bg-gray-800 px-2 py-0.5 text-xs">{w.word}
            <button type="button" aria-label={`Remove ${w.word}`} onClick={() => remove(w.id, w.word)} className="border-0 bg-transparent p-0 text-gray-400 hover:text-red-400"><X className="h-3 w-3" /></button></span>)}
        </div>}
      </section>
      <section className="space-y-2"><h4 className="font-bold">Scam reports</h4><ReportsList kind="scam" /></section>
    </div>
  </div>;
};

// ---------- liking one photo with a note (13.043) ----------
const LikePhotoDialog = ({ card, index, onSend, onClose }: { card: UmiCard; index: number; onSend: (note: string) => void; onClose: () => void }) => {
  const [note, setNote] = useState('');
  if (!card.profile.photos[index]) return null;
  return <div className="fixed inset-0 z-[100002] flex items-center justify-center bg-black/80 p-4">
    <div className="w-full max-w-md space-y-3 rounded-xl border border-red-600 bg-gray-950 p-4 text-white">
      <p className="text-xs text-gray-400">You're liking {card.username}'s photo #{index + 1}</p>
      <img src={photoOf(card, index)} alt={`${card.username}'s photo ${index + 1}`} className="mx-auto h-48 w-full rounded object-cover" />
      <textarea autoFocus value={note} maxLength={LIKE_NOTE_MAX} onChange={e => setNote(e.target.value)} placeholder="Say something about it (optional)" className="min-h-24 w-full rounded border bg-gray-900 p-2 text-sm" />
      <p className="text-right text-xs text-gray-500">{charCount(note)}/{LIKE_NOTE_MAX}</p>
      <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button className="bg-red-600 text-white hover:bg-red-700" onClick={() => onSend(note)}><Heart className="mr-1 h-4 w-4" fill="currentColor" />Like this photo</Button></div>
    </div>
  </div>;
};

// ---------- liking one prompt answer with a note (13.042) ----------
const LikeAnswerDialog = ({ card, index, onSend, onClose }: { card: UmiCard; index: number; onSend: (note: string) => void; onClose: () => void }) => {
  const [note, setNote] = useState('');
  const prompt = card.profile.prompts?.[index];
  if (!prompt) return null;
  return <div className="fixed inset-0 z-[100002] flex items-center justify-center bg-black/80 p-4">
    <div className="w-full max-w-md space-y-3 rounded-xl border border-red-600 bg-gray-950 p-4 text-white">
      <p className="text-xs text-gray-400">You're liking {card.username}'s answer to</p>
      <p className="font-bold">“{prompt.q}”</p>
      <p className="rounded bg-gray-900 p-2 text-sm">{prompt.a}</p>
      <textarea autoFocus value={note} maxLength={LIKE_NOTE_MAX} onChange={e => setNote(e.target.value)} placeholder="Say something about it (optional)" className="min-h-28 w-full rounded border bg-gray-900 p-2 text-sm" />
      <p className="text-right text-xs text-gray-500">{charCount(note)}/{LIKE_NOTE_MAX}</p>
      <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button className="bg-red-600 text-white hover:bg-red-700" onClick={() => onSend(note)}><Heart className="mr-1 h-4 w-4" fill="currentColor" />Send like</Button></div>
    </div>
  </div>;
};

// ---------- arrows: ← Skip, → Like, ↑ Supah-Interested, ↓ game invite (13.042) ----------
const ArrowPad = ({ onSwipe, supahLeft }: { onSwipe: (d: SwipeDirection) => void; supahLeft: number }) => {
  const key = 'flex h-12 flex-col items-center justify-center gap-0 rounded-lg px-2 py-1 text-[11px] leading-tight';
  return <div className="mx-auto grid w-64 grid-cols-3 gap-1" aria-label="Swipe with arrows">
    <span />
    <Button className={`${key} bg-blue-600 text-white hover:bg-blue-700`} disabled={supahLeft < 1} onClick={() => onSwipe('up')} title="Supah-Interested (↑ key)" aria-label={`Supah-Interested, ${supahLeft} left today`}><ArrowUp className="h-4 w-4" />Supah ({supahLeft})</Button>
    <span />
    <Button variant="outline" className={key} onClick={() => onSwipe('left')} title="Skip (← key)" aria-label="Skip"><ArrowLeft className="h-4 w-4" />Skip</Button>
    <Button className={`${key} bg-purple-700 text-white hover:bg-purple-800`} onClick={() => onSwipe('down')} title="Game invite (↓ key)" aria-label="Game invite"><ArrowDown className="h-4 w-4" />Game</Button>
    <Button className={`${key} bg-red-600 text-white hover:bg-red-700`} onClick={() => onSwipe('right')} title="Like (→ key)" aria-label="Like"><ArrowRight className="h-4 w-4" />Like</Button>
  </div>;
};

// ---------- reactions under a message (13.042) ----------
const MessageReactions = ({ message, me, onReact, reactions }: { message: UmiMessage; me: number; onReact: (key: string) => void; reactions: Reaction[] }) => {
  const [open, setOpen] = useState(false);
  const counts = new Map<string, { n: number; mine: boolean }>();
  for (const r of message.reactions || []) { const c = counts.get(r.emoji) || { n: 0, mine: false }; counts.set(r.emoji, { n: c.n + 1, mine: c.mine || r.user_id === me }); }
  const face = (key: string) => { const r = reactionByKey(key); return r?.image ? <img src={r.image} alt={r.label} className="h-4 w-4" /> : <span aria-label={r?.label}>{r?.text || '?'}</span>; };
  return <span className="relative mt-0.5 inline-flex flex-wrap items-center gap-1">
    {[...counts.entries()].map(([key, c]) => <button key={key} type="button" onClick={() => onReact(key)} title={reactionByKey(key)?.label}
      className={`inline-flex h-6 items-center gap-0.5 rounded-full border px-1.5 py-0 text-sm text-white ${c.mine ? 'border-red-500 bg-red-950' : 'border-gray-700 bg-gray-900'}`}>{face(key)}{c.n > 1 ? c.n : ''}</button>)}
    <button type="button" aria-label="Add a reaction" aria-expanded={open} onClick={() => setOpen(o => !o)} className="border-0 bg-transparent p-0 text-gray-500 hover:text-white"><SmilePlus className="h-4 w-4" /></button>
    {open && <span className="absolute bottom-6 z-10 flex w-max max-w-[16rem] flex-wrap gap-1 rounded-lg border border-gray-700 bg-gray-950 p-1 shadow-xl">
      {reactions.filter(r => !r.hidden).map(r => <button key={r.key} type="button" title={r.label} aria-label={r.label} onClick={() => { setOpen(false); onReact(r.key); }}
        className="flex h-8 w-8 items-center justify-center rounded border-0 bg-transparent p-0 text-lg text-white hover:bg-gray-800">{r.image ? <img src={r.image} alt="" className="h-6 w-6" /> : r.text}</button>)}
    </span>}
  </span>;
};

// ---------- the "It's a Match!" screen: swipe up to talk, down to keep swiping (13.041) ----------
const MatchScreen = ({ me, them, onTalk, onLater, gameMatch }: { me: string; them: UmiCard; onTalk: () => void; onLater: () => void; gameMatch?: boolean }) => {
  const { handlers, offset, hint } = useSwipe({ axes: 'vertical', allowed: ['up', 'down'], onSwipe: dir => (dir === 'up' ? onTalk() : onLater()) });
  return <div className="fixed inset-0 z-[100001] flex touch-none select-none items-center justify-center bg-black/90 p-4" {...handlers}>
    <div className="w-full max-w-sm space-y-4 rounded-xl border border-red-600 bg-gray-950 p-6 text-center text-white transition-transform"
      style={{ transform: `translateY(${offset.y}px)` }}>
      <p className={`flex flex-col items-center text-sm font-bold ${hint === 'up' ? 'text-green-400' : 'text-gray-300'}`}><ChevronUp className="h-6 w-6 animate-bounce" />{gameMatch ? 'Swipe Up To Play!' : 'Swipe Up To Talk!'}</p>
      <h3 className="text-3xl font-bold text-red-500">{gameMatch ? "It's a Game Match!" : "It's a Match!"}</h3>
      <div className="flex items-center justify-center gap-3">
        <img src={me} alt="You" draggable={false} className="h-24 w-24 rounded-full border-2 border-white object-cover" />
        <Heart className="h-8 w-8 text-red-500" fill="currentColor" />
        <img src={photoOf(them)} alt={them.username} draggable={false} className="h-24 w-24 rounded-full border-2 border-white object-cover" />
      </div>
      <p className="text-sm text-gray-300">{gameMatch ? `You and ${them.username} both want to play. Your chat opens after 90 seconds of playing together.` : `You and ${them.username} like each other.`}</p>
      <p className={`flex flex-col items-center text-sm font-bold ${hint === 'down' ? 'text-yellow-300' : 'text-gray-300'}`}>Swipe Down To Keep Swiping!<ChevronDown className="h-6 w-6" /></p>
    </div>
  </div>;
};

// ---------- one Discover card: drag it (right Like, left Skip, up Supah-Interested) or tap it for the full profile ----------
const SwipeCard = ({ card, onSwipe, onOpen }: { card: UmiCard; onSwipe: (d: SwipeDirection) => void; onOpen: () => void }) => {
  const { handlers, offset, dragging, hint } = useSwipe({ allowed: ['left', 'right', 'up', 'down'], onSwipe, onTap: onOpen });
  const label = hint === 'right' ? ['LIKE', 'border-green-400 text-green-400'] : hint === 'left' ? ['SKIP', 'border-red-400 text-red-400']
    : hint === 'up' ? ['SUPAH!', 'border-blue-400 text-blue-400'] : hint === 'down' ? ['GAME!', 'border-purple-400 text-purple-300'] : null;
  return <div {...handlers} role="button" tabIndex={0} aria-label={`${card.username}. Drag right to like, left to skip, up for Supah-Interested, down for a game invite, or tap for the full profile.`}
    onKeyDown={e => { if (e.key === 'Enter') onOpen(); }}
    className={`relative cursor-grab touch-none select-none overflow-hidden rounded-xl border bg-gray-900 text-left ${dragging ? '' : 'transition-transform duration-200'}`}
    style={{ transform: `translate(${offset.x}px, ${offset.y}px) rotate(${offset.x / 20}deg)` }}>
    <QueuedImage key={card.id} src={photoOf(card)} data-original={card.profile.photos[0]} alt={card.username} draggable={false} className="pointer-events-none h-80 w-full object-cover" />
    <span className="absolute left-3 top-3 flex flex-col items-start gap-1">
      {card.supah && <span className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2 py-0.5 text-xs font-bold"><Star className="h-3 w-3" fill="currentColor" />Supah-Interested in you!</span>}
      {card.gameInvite && <span className="inline-flex items-center gap-1 rounded-full bg-purple-700 px-2 py-0.5 text-xs font-bold"><Gamepad2 className="h-3 w-3" />Wants to play!</span>}
      {card.likedAnswer && <span className="inline-flex items-center gap-1 rounded-full bg-red-700 px-2 py-0.5 text-xs font-bold"><Heart className="h-3 w-3" fill="currentColor" />Liked your answer</span>}
      {card.likedPhoto && <span className="inline-flex items-center gap-1 rounded-full bg-red-700 px-2 py-0.5 text-xs font-bold"><Heart className="h-3 w-3" fill="currentColor" />Liked your photo</span>}
      {card.voiceNote && <span className="inline-flex items-center gap-1 rounded-full bg-purple-800 px-2 py-0.5 text-xs font-bold"><Mic className="h-3 w-3" />Sent you a voice note</span>}
    </span>
    {label && <span className={`absolute right-4 top-6 rotate-12 rounded border-4 px-2 text-2xl font-black ${label[1]}`}>{label[0]}</span>}
    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/70 to-transparent p-3 pt-10">
      <h3 className="text-xl font-bold">{card.username}{card.profile.gender ? `, ${card.profile.gender}` : ''}</h3>
      <p className="text-sm text-gray-300">{card.profile.city || 'Location unknown'}{card.distance !== null ? ` · ${distanceLabel(card.distance)}` : ''}</p>
      <div className="mt-1"><Chips card={card} /></div>
      {card.profile.bio && <p className="mt-1 line-clamp-2 text-sm text-gray-200">{card.profile.bio}</p>}
      <p className="mt-1 text-xs text-gray-400">Tap for the full profile{card.profile.photos.length > 1 ? ` and ${card.profile.photos.length} photos` : ''}</p>
    </div>
  </div>;
};

// ---------- the window ----------
const UmiMatchView = ({ onExit }: { onExit: () => void }) => {
  const { user } = useAuth();
  const [screen, setScreen] = useState<Screen>('discover');
  const [profile, setProfile] = useState<OwnProfile | null>(null);
  const [cards, setCards] = useState<UmiCard[] | null>(null);
  const [more, setMore] = useState(false);
  const [viewing, setViewing] = useState<UmiCard | null>(null);
  const [canUndo, setCanUndo] = useState(false);
  const [matches, setMatches] = useState<UmiMatch[]>([]);
  const [unread, setUnread] = useState(0);
  const matchesRef = useRef<UmiMatch[]>([]);
  useEffect(() => { matchesRef.current = matches; }, [matches]); // 13.047: read by the live-message handler
  const reloadTimer = useRef<number | null>(null); // 13.047: one Matches reload at most every 2 s for unknown senders
  const [chatWith, setChatWith] = useState<UmiCard | null>(null);
  const [messages, setMessages] = useState<UmiMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [newMatch, setNewMatch] = useState<UmiCard | null>(null);
  const [newMatchIsGame, setNewMatchIsGame] = useState(false);
  const [supahLeft, setSupahLeft] = useState(SUPAH_PER_DAY);
  const [likingAnswer, setLikingAnswer] = useState<number | null>(null);
  const [likingPhoto, setLikingPhoto] = useState<number | null>(null);
  const [voiceNoteFor, setVoiceNoteFor] = useState<UmiCard | null>(null);
  const [voiceNotesLeft, setVoiceNotesLeft] = useState(VOICE_NOTES_PER_DAY);
  const reactionList = useReactions();
  const [game, setGame] = useState<UmiGame | null>(null);
  const [pair, setPair] = useState<PairInfo | null>(null);
  const [gameOpen, setGameOpen] = useState(false);
  const [gameBusy, setGameBusy] = useState(false);
  const isMobile = useMobileViewport();
  const [adminJoining, setAdminJoining] = useState(false);
  const [reporting, setReporting] = useState<UmiCard | null>(null);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const [banned, setBanned] = useState(false);
  const chatWithRef = useRef<UmiCard | null>(null);
  chatWithRef.current = chatWith;
  const messagesEnd = useRef<HTMLDivElement | null>(null);

  const say = useCallback((text: string, error = false) => {
    setNotice({ text, error });
    window.setTimeout(() => setNotice(current => (current?.text === text ? null : current)), 6000);
  }, []);
  const fail = useCallback((e: unknown) => say(e instanceof Error ? e.message : 'Something went wrong.', true), [say]);

  const active = !!profile && profile.is_enrolled === 1 && !!profile.adult_confirmed_at;

  const loadProfile = useCallback(() => umiApi<{ profile: OwnProfile; banned?: boolean }>('profile')
    .then(d => { setProfile(d.profile); setBanned(!!d.banned); if (d.banned) noteBanAnswer({ umimatchBanned: true }); }).catch(e => { setProfile({}); fail(e); }), [fail]);
  // While this window is open, page notifications are not needed (umimatch-notify.ts).
  useEffect(() => { setUmiMatchOpen(true); return () => setUmiMatchOpen(false); }, []);
  const loadMatches = useCallback(() => umiApi<{ matches: UmiMatch[]; unread: number }>('matches')
    .then(d => { setMatches(d.matches); setUnread(d.unread); }).catch(fail), [fail]);
  const loadCards = useCallback((keep: UmiCard[] = []) => umiApi<{ users: UmiCard[]; more: boolean; supahLeft?: number; voiceNotesLeft?: number; undiscoverable?: boolean }>(`discover?exclude=${keep.map(c => c.id).join(',')}`)
    .then(d => {
      if (d.undiscoverable) { setCards([]); setMore(false); return; } // 13.050: Discover paused while Undiscoverable is on
      setCards([...keep, ...d.users.filter(u => !keep.some(k => k.id === u.id))]); setMore(d.more);
      if (typeof d.supahLeft === 'number') setSupahLeft(d.supahLeft);
      if (typeof d.voiceNotesLeft === 'number') setVoiceNotesLeft(d.voiceNotesLeft);
    })
    .catch(e => { setCards(keep); fail(e); }), [fail]);

  useEffect(() => { if (user) void loadProfile(); }, [user, loadProfile]);
  useEffect(() => { if (active) { void loadCards(); void loadMatches(); } }, [active, loadCards, loadMatches]);
  useEffect(() => { messagesEnd.current?.scrollIntoView({ block: 'end' }); }, [messages]);

  // Live updates: the server pushes to this member's own room (uhub-api/server/umimatch.ts attachUmiMatchSockets).
  useEffect(() => {
    if (!user || !active) return;
    // The real site and the preview both serve the API from the page's own address (the old hub code's localhost:3001 was for `vite dev`).
    const socket = io(window.location.origin, {
      withCredentials: true, reconnection: true, reconnectionDelay: 1000, reconnectionDelayMax: 5000, transports: ['polling', 'websocket'],
    });
    socket.on('umimatchMessage', ({ message }: { message: UmiMessage }) => {
      const other = chatWithRef.current;
      const inOpenChat = other && (message.sender_id === other.id || message.receiver_id === other.id);
      if (inOpenChat) {
        setMessages(list => (list.some(m => m.id === message.id) ? list : [...list, message]));
        if (message.sender_id === other.id) void umiApi(`messages/${other.id}/read`, { json: {} }).catch(() => {});
      } else {
        // ~~void loadMatches();~~ Out of date (13.047 heavy test): every incoming message re-downloaded the whole Matches list.
        // Now that one match is updated in place and moved to the top; only an unknown sender (a brand-new match) reloads, at most
        // once every 2 seconds.
        const otherId = message.sender_id === user.id ? message.receiver_id : message.sender_id;
        const fromThem = message.sender_id === otherId;
        const known = matchesRef.current.some(m => m.id === otherId);
        setMatches(list => {
          const found = list.find(m => m.id === otherId);
          if (!found) return list;
          const updated = { ...found, lastMessage: { content: message.content.slice(0, 120), mine: !fromThem, created_at: message.created_at }, unread: found.unread + (fromThem ? 1 : 0) };
          return [updated, ...list.filter(m => m.id !== otherId)];
        });
        if (fromThem) setUnread(n => n + 1);
        if (!known && !reloadTimer.current) reloadTimer.current = window.setTimeout(() => { reloadTimer.current = null; void loadMatches(); }, 2000);
      }
    });
    socket.on('umimatchMatch', ({ user: matched, gameMatch }: { user: UmiCard; gameMatch?: boolean }) => { setNewMatch(matched); setNewMatchIsGame(!!gameMatch); void loadMatches(); });
    socket.on('umimatchGame', (data: { with: number; game: UmiGame | null; pair: PairInfo }) => {
      if (chatWithRef.current?.id === data.with) { setGame(data.game); setPair(data.pair); }
      setMatches(list => list.map(m => (m.id === data.with ? { ...m, pair: data.pair } : m)));
    });
    socket.on('umimatchArt', (data: { with: number; gameId: number; stroke: ArtStroke | null; pair: PairInfo }) => {
      if (chatWithRef.current?.id === data.with) {
        setPair(data.pair);
        if (data.stroke) setGame(g => (g && g.id === data.gameId ? { ...g, strokes: [...(g.strokes || []), data.stroke!] } : g));
      }
      setMatches(list => list.map(m => (m.id === data.with ? { ...m, pair: data.pair } : m)));
    });
    socket.on('umimatchReaction', ({ messageId, reactions }: { messageId: number; reactions: UmiMessage['reactions'] }) => {
      setMessages(list => list.map(m => (m.id === messageId ? { ...m, reactions } : m)));
    });
    socket.on('umimatchGone', ({ userId }: { userId: number }) => {
      setMatches(list => list.filter(m => m.id !== userId));
      if (chatWithRef.current?.id === userId) { setChatWith(null); setScreen('matches'); say('This match has ended.'); }
    });
    return () => { socket.disconnect(); };
  }, [user, active, loadMatches, say]);

  const current = cards?.[0];
  const swipe = async (action: 'like' | 'skip' | 'super' | 'game', answer?: { promptIndex?: number; photoIndex?: number; note: string }) => {
    if (!current) return;
    if (action === 'super' && supahLeft < 1) { say(`You've used your ${SUPAH_PER_DAY} Supah-Interested for today. They come back 24 hours after you used them.`, true); return; }
    const rest = (cards || []).slice(1);
    setCards(rest);
    setViewing(null);
    setLikingAnswer(null);
    setLikingPhoto(null);
    try {
      const result = await umiApi<{ isMatch: boolean; gameMatch?: boolean; supahLeft?: number }>(action === 'game' ? 'game-invite' : action, { json: { targetUserId: current.id, ...(answer || {}) } });
      setCanUndo(true);
      if (typeof result.supahLeft === 'number') setSupahLeft(result.supahLeft);
      if (result.isMatch) { setNewMatch(current); setNewMatchIsGame(!!result.gameMatch); void loadMatches(); }
      else if (action === 'game') say(`Game invite sent to ${current.username}. If they swipe down on you too, you'll play!`);
    } catch (e) {
      setCards(list => [current, ...(list || []).filter(c => c.id !== current.id)]);
      fail(e);
    }
    if (rest.length <= 2 && more) void loadCards(rest);
  };
  const undo = async () => {
    try {
      const result = await umiApi<{ user: UmiCard | null; action: string }>('undo', { json: {} });
      setCanUndo(false);
      if (result.user) setCards(list => [result.user!, ...(list || []).filter(c => c.id !== result.user!.id)]);
      if (result.action !== 'skip') void loadMatches();
      say(result.user ? `${result.user.username} is back.` : 'Your last swipe was undone.');
    } catch (e) {
      setCanUndo(false);
      fail(e);
    }
  };

  // 13.043: a voice note was sent from the Discover card (it was also the like).
  const voiceNoteSent = (target: UmiCard, result: { isMatch: boolean; voiceNotesLeft?: number }) => {
    setVoiceNoteFor(null);
    setViewing(null);
    setCards(list => (list || []).filter(c => c.id !== target.id));
    setCanUndo(true);
    if (typeof result.voiceNotesLeft === 'number') setVoiceNotesLeft(result.voiceNotesLeft);
    if (result.isMatch) { setNewMatch(target); setNewMatchIsGame(false); void loadMatches(); }
    else say(`Voice note sent to ${target.username}. They can hear it once they like you back.`);
    const rest = (cards || []).filter(c => c.id !== target.id);
    if (rest.length <= 2 && more) void loadCards(rest);
  };

  const openChat = async (match: UmiCard) => {
    setNewMatch(null);
    setChatWith(match);
    setMessages([]);
    setGame(null);
    setPair(null);
    setGameOpen(false);
    setScreen('messages');
    try {
      const [chat, play] = await Promise.all([
        umiApi<{ messages: UmiMessage[]; pair: PairInfo }>(`messages/${match.id}`),
        umiApi<{ game: UmiGame | null; pair: PairInfo }>(`games/${match.id}`),
      ]);
      setMessages(chat.messages);
      setGame(play.game);
      setPair(play.pair);
      setGameOpen(play.pair.chatLocked || play.game?.status === 'playing');
      void loadMatches();
    } catch (e) {
      fail(e);
    }
  };
  const gameAction = async (path: string, body: unknown = {}) => {
    if (!chatWith) return;
    setGameBusy(true);
    try {
      const result = await umiApi<{ game: UmiGame | null; pair: PairInfo }>(`games/${chatWith.id}/${path}`, { json: body });
      setGame(result.game);
      setPair(result.pair);
    } catch (e) {
      fail(e);
    } finally {
      setGameBusy(false);
    }
  };
  const drawStroke = async (stroke: Omit<ArtStroke, 'by'>) => {
    if (!chatWith) return false;
    try {
      const result = await umiApi<{ stroke: ArtStroke; pair: PairInfo }>(`games/${chatWith.id}/move`, { json: { stroke } });
      setGame(g => (g ? { ...g, strokes: [...(g.strokes || []), result.stroke] } : g));
      setPair(result.pair);
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  };
  const react = async (messageId: number, emoji: string) => {
    try {
      const { reactions } = await umiApi<{ reactions: UmiMessage['reactions'] }>(`reactions/${messageId}`, { json: { emoji } });
      setMessages(list => list.map(m => (m.id === messageId ? { ...m, reactions } : m)));
    } catch (e) {
      fail(e);
    }
  };
  const send = async () => {
    const text = draft.trim();
    if (!chatWith || !text) return;
    setDraft('');
    try {
      const { message } = await umiApi<{ message: UmiMessage }>(`messages/${chatWith.id}`, { json: { content: text } });
      setMessages(list => (list.some(m => m.id === message.id) ? list : [...list, message]));
    } catch (e) {
      setDraft(text);
      fail(e);
    }
  };
  const endWith = async (target: UmiCard, kind: 'unmatch' | 'block') => {
    const question = kind === 'unmatch'
      ? `Unmatch ${target.username}? This deletes your chat.`
      : `Block ${target.username}? You won't see each other on UmiMatch again, and your chat is deleted.`;
    if (!confirm(question)) return;
    try {
      await umiApi(kind, { json: { targetUserId: target.id } });
      setMatches(list => list.filter(m => m.id !== target.id));
      setCards(list => (list || []).filter(c => c.id !== target.id));
      if (chatWith?.id === target.id) { setChatWith(null); setScreen('matches'); }
      say(kind === 'unmatch' ? `Unmatched ${target.username}.` : `Blocked ${target.username}.`);
    } catch (e) {
      fail(e);
    }
  };
  const reported = (target: UmiCard) => {
    setReporting(null);
    setMatches(list => list.filter(m => m.id !== target.id));
    setCards(list => (list || []).filter(c => c.id !== target.id));
    if (chatWith?.id === target.id) { setChatWith(null); setScreen('matches'); }
    say(`Thank you. ${target.username} was reported and blocked.`);
  };

  // 13.042: arrow keys swipe on desktop (← Skip, → Like, ↑ Supah-Interested, ↓ game invite). Not while typing or a dialog is open.
  const keyRef = useRef<(d: SwipeDirection) => void>(() => {});
  const keysOn = !isMobile && screen === 'discover' && !!current && !newMatch && !reporting && likingAnswer === null && likingPhoto === null && !voiceNoteFor && (!viewing || viewing.id === current?.id);
  useEffect(() => {
    if (!keysOn) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      const dir = ({ ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' } as Record<string, SwipeDirection>)[event.key];
      if (!dir) return;
      event.preventDefault();
      keyRef.current(dir);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [keysOn]);

  if (!user) return <div className="uhub-umimatch-login-prompt flex h-full min-h-[50vh] items-center justify-center p-6 text-center text-muted-foreground">Log-in or SignUp to use UmiMatch</div>;
  if (!profile) return <div className="uhub-skeleton h-full min-h-[50vh] w-full rounded-md" role="status" aria-label="Loading UmiMatch" />;
  if (banned) return <div className="flex h-full min-h-[50vh] items-center justify-center p-6 text-center text-muted-foreground">{UMIMATCH_BAN_TEXT}</div>; // 13.047: ~~"You can no longer use UmiMatch."~~ (out of date: Salem's wording)
  // 13.042: the UmiMatch admin (user 1) can look after reports without signing up for UmiMatch themselves.
  if (!active && user.id === UMIMATCH_ADMIN_ID && !adminJoining) return <div className="relative h-full overflow-y-auto rounded-md border bg-black p-4 text-white">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded border border-gray-800 p-2 text-sm text-gray-300">
      <span>You haven't signed up for UmiMatch yourself. As the UmiMatch admin you can still look after reports.</span>
      <Button size="sm" variant="outline" onClick={() => setAdminJoining(true)}>Sign up for UmiMatch</Button>
    </div>
    <ReportsList />
  </div>;
  if (!active) return <SignUpGate again={profile.is_enrolled === 1} onDone={setProfile} onExit={onExit} />;

  const tab = (name: Screen, label: React.ReactNode) => (
    <Button size="sm" variant={screen === name || (name === 'matches' && screen === 'messages') ? 'default' : 'outline'} onClick={() => { setScreen(name); if (name === 'matches') void loadMatches(); if (name === 'settings') void loadProfile(); }}>{label}</Button>
  );
  const onCardSwipe = (direction: SwipeDirection) => void swipe(direction === 'right' ? 'like' : direction === 'up' ? 'super' : direction === 'down' ? 'game' : 'skip');
  keyRef.current = onCardSwipe;
  // Salem (13.042): desktop shows clickable arrows; phones swipe, and show the arrows only with "On-screen arrows" in Settings.
  const showArrows = !isMobile || Number(profile.onscreen_keys) === 1;
  const swipeButtons = showArrows ? <ArrowPad onSwipe={onCardSwipe} supahLeft={supahLeft} /> : null;
  const chatLocked = !!pair?.chatLocked;

  return <div className="relative h-full overflow-y-auto rounded-md border bg-black p-4 text-white">
    <div className="mb-4 flex flex-wrap gap-2">
      {tab('discover', 'Discover')}
      {tab('matches', <>Matches{unread > 0 && <span className="ml-1 rounded-full bg-red-600 px-1.5 text-xs" aria-label={`${unread} unread`}>{unread}</span>}</>)}
      {tab('settings', 'Settings')}
      {user.id === UMIMATCH_ADMIN_ID && tab('reports', 'Reports')}
    </div>
    {notice && <p role="status" className={`mb-3 rounded p-2 text-sm ${notice.error ? 'bg-red-950 text-red-300' : 'bg-green-950 text-green-300'}`}>{notice.text}</p>}

    {screen === 'discover' && <div className="mx-auto max-w-md text-center">
      {cards === null ? <div className="uhub-skeleton h-96 w-full rounded-md" role="status" aria-label="Loading people" /> : current ? (
        <div className="space-y-3">
          <SwipeCard key={current.id} card={current} onSwipe={onCardSwipe} onOpen={() => setViewing(current)} />
          {swipeButtons}
          {!showArrows && <p className="text-xs text-gray-500">Swipe: right Like · left Skip · up Supah-Interested ({supahLeft} left today) · down game invite</p>}
          {showArrows && !isMobile && <p className="text-xs text-gray-500">Or use your keyboard's arrow keys.</p>}
          <Button size="sm" variant="outline" className="border-purple-600" disabled={voiceNotesLeft < 1} onClick={() => setVoiceNoteFor(current)}
            title="Send a 10-second voice note. It counts as your like; they hear it after they like you back.">
            <Mic className="mr-1 h-4 w-4" />Send a voice note ({voiceNotesLeft} left today)</Button>
          <div className="flex justify-center gap-4 text-xs text-gray-400">
            {canUndo && <button type="button" className="flex items-center gap-1 border-0 bg-transparent p-0 text-gray-400 hover:text-white" onClick={undo}><Undo2 className="h-3 w-3" />Bring back the previous person</button>}
            <button type="button" className="flex items-center gap-1 border-0 bg-transparent p-0 text-gray-400 hover:text-white" onClick={() => setReporting(current)}><Flag className="h-3 w-3" />Report</button>
          </div>
        </div>
      ) : Number(profile?.undiscoverable) === 1 ? (
        // 13.050 (Salem): taking a break
        <div className="space-y-3 text-muted-foreground" role="status">
          <p><b>You're undiscoverable.</b> Discover is paused, and nobody new can swipe on you. Your matches, chats and games still work.</p>
          <Button size="sm" variant="outline" onClick={() => setScreen('settings')}>Turn it off in Settings</Button>
        </div>
      ) : (
        <div className="space-y-3 text-muted-foreground">
          <p>That's everyone who fits your settings for now. Skipped people come back after 30 days.</p>
          <p className="text-xs">Tip: a bigger distance or "Interested in: Everyone" in Settings shows more people.</p>
          {canUndo && <Button size="sm" variant="outline" onClick={undo}><Undo2 className="mr-1 h-4 w-4" />Bring back the previous person</Button>}
        </div>
      )}
    </div>}

    {screen === 'matches' && <div className="space-y-2">{matches.length ? matches.map(match => (
      <div key={match.id} className="flex w-full items-center gap-3 rounded border p-2 text-left hover:bg-gray-900">
        <button type="button" className="flex min-w-0 flex-1 items-center gap-3 border-0 bg-transparent p-0 text-left text-white" onClick={() => openChat(match)}>
          <QueuedImage src={photoOf(match)} alt="" className="h-12 w-12 shrink-0 rounded object-cover" />
          <span className="min-w-0">
            <span className="block font-semibold">{match.username}{match.unread > 0 && <span className="ml-2 rounded-full bg-red-600 px-1.5 text-xs">{match.unread} new</span>}</span>
            <span className="block truncate text-xs text-gray-400">{match.pair?.chatLocked ? '🎮 Game match: play to open your chat' : match.voiceNote ? '🎤 A voice note is waiting for you' : match.lastMessage ? `${match.lastMessage.mine ? 'You: ' : ''}${match.lastMessage.content}` : 'Say hello!'}</span>
          </span>
        </button>
        <Button size="sm" variant="outline" onClick={() => endWith(match, 'unmatch')}>Unmatch</Button>
      </div>
    )) : <p className="text-muted-foreground">No matches yet. When someone you liked likes you back, they show up here.</p>}</div>}

    {screen === 'messages' && chatWith && <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button size="sm" variant="outline" onClick={() => { setChatWith(null); setScreen('matches'); void loadMatches(); }}><ChevronLeft className="h-4 w-4" />Back</Button>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => endWith(chatWith, 'unmatch')}>Unmatch</Button>
          <Button size="sm" variant="outline" onClick={() => endWith(chatWith, 'block')}><Ban className="mr-1 h-3 w-3" />Block</Button>
          <Button size="sm" variant="destructive" onClick={() => setReporting(chatWith)}><Flag className="mr-1 h-3 w-3" />Report</Button>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2">
        <button type="button" className="flex items-center gap-2 border-0 bg-transparent p-0 text-white" title="See their profile" onClick={() => setViewing(chatWith)}><QueuedImage src={photoOf(chatWith)} alt="" className="h-8 w-8 rounded-full object-cover" /><h3 className="font-bold">{chatWith.username}</h3></button>
        {!chatLocked && <Button size="sm" variant={gameOpen ? 'default' : 'outline'} onClick={() => setGameOpen(o => !o)} aria-expanded={gameOpen}><Gamepad2 className="mr-1 h-4 w-4" />{gameOpen ? 'Hide game' : 'Play a game'}</Button>}
      </div>
      <VoiceNotesPanel key={chatWith.id} match={chatWith} onError={fail} onReported={() => reported(chatWith)} />
      {(gameOpen || chatLocked) && <div className="rounded border border-purple-800 bg-gray-950 p-3">
        <GamePanel game={game} me={user.id} them={chatWith.username} busy={gameBusy} onMove={cell => void gameAction('move', { cell })}
          onStroke={drawStroke} onNewGame={() => void gameAction('start')} />
      </div>}
      {chatLocked && pair ? <ChatLockNote pair={pair} /> : <>
      <div className="h-64 overflow-y-auto rounded border p-2">
        {messages.length === 0 && <p className="text-center text-xs text-gray-500">No messages yet. Say hello!</p>}
        {messages.map(message => {
          const mine = message.sender_id === user.id;
          return <div key={message.id} className={`mb-2 flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
            <span className={`inline-block max-w-[80%] whitespace-pre-wrap break-words rounded px-2 py-1 text-left text-sm ${mine ? 'bg-red-900' : 'bg-gray-800'}`}>{message.content}</span>
            {!mine && Number(message.scam_warning) === 1 && <span role="note" className="mt-0.5 flex max-w-[80%] items-start gap-1 rounded bg-yellow-950 px-2 py-1 text-xs text-yellow-200">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />Careful: this message talks about money, gift cards or moving to another app. Never send money or codes to a match. You can report them.</span>}
            <MessageReactions message={message} me={user.id} reactions={reactionList} onReact={key => void react(message.id, key)} />
          </div>;
        })}
        <div ref={messagesEnd} />
      </div>
      <div className="flex gap-2">
        <input value={draft} maxLength={2000} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void send(); }} className="flex-1 rounded border bg-gray-900 p-2" placeholder="Type a message..." />
        <Button onClick={send}>Send</Button>
      </div>
      </>}
    </div>}

    {screen === 'settings' && <React.Suspense fallback={<div className="uhub-skeleton h-96 w-full rounded-md" role="status" aria-label="Loading settings" />}>
      <UmiMatchSettings profile={profile} onProfile={p => { setProfile(p); void loadCards(); }} />
    </React.Suspense>}

    {screen === 'reports' && <ReportsList />}

    {viewing && <ProfileView card={viewing} onClose={() => setViewing(null)}
      footer={viewing.id === current?.id && swipeButtons ? swipeButtons : undefined}
      onLikeAnswer={viewing.id === current?.id ? index => setLikingAnswer(index) : undefined}
      onLikePhoto={viewing.id === current?.id ? index => setLikingPhoto(index) : undefined}
      backs={(matches.find(m => m.id === viewing.id) as UmiMatch | undefined)?.photoBacks} />}

    {likingAnswer !== null && current && <LikeAnswerDialog card={current} index={likingAnswer} onClose={() => setLikingAnswer(null)}
      onSend={note => void swipe('like', { promptIndex: likingAnswer, note })} />}

    {likingPhoto !== null && current && <LikePhotoDialog card={current} index={likingPhoto} onClose={() => setLikingPhoto(null)}
      onSend={note => void swipe('like', { photoIndex: likingPhoto, note })} />}

    {voiceNoteFor && <VoiceNoteDialog card={voiceNoteFor} left={voiceNotesLeft} onClose={() => setVoiceNoteFor(null)} onSent={result => voiceNoteSent(voiceNoteFor, result)} />}

    {newMatch && <MatchScreen them={newMatch} gameMatch={newMatchIsGame}
      me={photoOf({ profile: { bio: '', city: '', gender: '', photos: profile.photos || [] }, profile_image_url: user.profile_image_url || null })}
      onTalk={() => openChat(newMatch)} onLater={() => setNewMatch(null)} />}

    {reporting && <ReportDialog target={reporting} onClose={() => setReporting(null)} onDone={() => reported(reporting)} />}
  </div>;
};

// 13.046: clicks inside UmiMatch are counted under "UmiMatch" in the Traffic window (display: contents keeps the layout unchanged).
const UmiMatchViewTracked = (props: { onExit: () => void }) => <div data-track-area="UmiMatch" className="contents"><UmiMatchView {...props} /></div>;
export default UmiMatchViewTracked;
