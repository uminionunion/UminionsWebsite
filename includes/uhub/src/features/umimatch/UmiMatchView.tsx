// UmiMatch#22 window (Quest 62, 2026-12-12; README section 17). Moved out of MainUhubFeatureV001ForMyProfileModal.tsx
// (it was `UmiMatchView` there, ~270 lines) and loaded only when UmiMatch opens (heart button, page 1 button 3; on phones it
// takes the MemeBox's place; the bottom umiMatch banner). The old version is in git (commit 6353d179, the hub file).
// New here: 18+ and rules before signing up; Discover in batches of 10 with undo; a match screen instead of alert();
// messages only between matches, live over Socket.IO, with unread counts; unmatch / block / report on every match;
// a Reports tab for top admins (is_high_high_high_admin); every error is shown instead of failing silently.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { ChevronLeft, ChevronRight, Heart, Undo2, X, Flag, Ban } from 'lucide-react';
import { Button } from '../../components/ui/button';
import QueuedImage from '../../components/QueuedImage';
import { useAuth } from '../../hooks/useAuth';
import {
  type OwnProfile, type UmiCard, type UmiMatch, type UmiMessage, REPORT_REASONS, UMIMATCH_RULES, distanceLabel, photoOf, umiApi,
} from './umimatch-shared';

const UmiMatchSettings = React.lazy(() => import('./UmiMatchSettings'));
type Screen = 'discover' | 'matches' | 'messages' | 'settings' | 'reports';

// ---------- sign-up (18+ and rules) ----------
const SignUpGate = ({ again, onDone, onExit }: { again: boolean; onDone: (p: OwnProfile) => void; onExit: () => void }) => {
  const [adult, setAdult] = useState(false);
  const [rules, setRules] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const enroll = async () => {
    setBusy(true);
    setError('');
    try {
      onDone((await umiApi<{ profile: OwnProfile }>('enroll', { json: { confirmAdult: true, acceptRules: true } })).profile);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to sign up for UmiMatch.');
    } finally {
      setBusy(false);
    }
  };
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

// ---------- reports list (top admins only) ----------
const ReportsList = () => {
  const [reports, setReports] = useState<any[] | null>(null);
  const [error, setError] = useState('');
  const load = () => umiApi<{ reports: any[] }>('reports').then(d => setReports(d.reports)).catch(e => setError(e.message));
  useEffect(() => { void load(); }, []);
  if (error) return <p className="text-red-300">{error}</p>;
  if (!reports) return <div className="uhub-skeleton h-24 w-full rounded" role="status" aria-label="Loading reports" />;
  if (!reports.length) return <p className="text-muted-foreground">No UmiMatch reports.</p>;
  return <div className="space-y-2">{reports.map(r => (
    <details key={r.id} className={`rounded border p-2 text-sm ${r.reviewed_at ? 'border-gray-800 opacity-60' : 'border-red-700'}`}>
      <summary className="cursor-pointer">#{r.id} · {r.created_at} · <b>{r.reporter || r.reporter_id}</b> reported <b>{r.reported || r.reported_user_id}</b>: {r.reason}{r.reviewed_at ? ' · reviewed' : ''}</summary>
      {r.details && <p className="mt-2 whitespace-pre-wrap">{r.details}</p>}
      <p className="mt-2 text-xs text-gray-400">Chat copy:</p>
      <pre className="max-h-48 overflow-auto whitespace-pre-wrap rounded bg-gray-900 p-2 text-xs">{(JSON.parse(r.messages_json || '[]') as UmiMessage[]).map(m => `${m.created_at} ${m.sender_id === r.reporter_id ? r.reporter : r.reported}: ${m.content}`).join('\n') || '(no messages)'}</pre>
      {!r.reviewed_at && <Button size="sm" className="mt-2" onClick={() => umiApi(`reports/${r.id}/reviewed`, { json: {} }).then(load).catch(e => setError(e.message))}>Mark reviewed</Button>}
    </details>
  ))}</div>;
};

// ---------- the window ----------
const UmiMatchView = ({ onExit }: { onExit: () => void }) => {
  const { user } = useAuth();
  const [screen, setScreen] = useState<Screen>('discover');
  const [profile, setProfile] = useState<OwnProfile | null>(null);
  const [cards, setCards] = useState<UmiCard[] | null>(null);
  const [more, setMore] = useState(false);
  const [photoIndex, setPhotoIndex] = useState(0);
  const [canUndo, setCanUndo] = useState(false);
  const [matches, setMatches] = useState<UmiMatch[]>([]);
  const [unread, setUnread] = useState(0);
  const [chatWith, setChatWith] = useState<UmiCard | null>(null);
  const [messages, setMessages] = useState<UmiMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [newMatch, setNewMatch] = useState<UmiCard | null>(null);
  const [reporting, setReporting] = useState<UmiCard | null>(null);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const chatWithRef = useRef<UmiCard | null>(null);
  chatWithRef.current = chatWith;
  const messagesEnd = useRef<HTMLDivElement | null>(null);

  const say = useCallback((text: string, error = false) => {
    setNotice({ text, error });
    window.setTimeout(() => setNotice(current => (current?.text === text ? null : current)), 6000);
  }, []);
  const fail = useCallback((e: unknown) => say(e instanceof Error ? e.message : 'Something went wrong.', true), [say]);

  const active = !!profile && profile.is_enrolled === 1 && !!profile.adult_confirmed_at;

  const loadProfile = useCallback(() => umiApi<{ profile: OwnProfile }>('profile').then(d => setProfile(d.profile)).catch(e => { setProfile({}); fail(e); }), [fail]);
  const loadMatches = useCallback(() => umiApi<{ matches: UmiMatch[]; unread: number }>('matches')
    .then(d => { setMatches(d.matches); setUnread(d.unread); }).catch(fail), [fail]);
  const loadCards = useCallback((keep: UmiCard[] = []) => umiApi<{ users: UmiCard[]; more: boolean }>(`discover?exclude=${keep.map(c => c.id).join(',')}`)
    .then(d => { setCards([...keep, ...d.users.filter(u => !keep.some(k => k.id === u.id))]); setMore(d.more); })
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
        void loadMatches();
      }
    });
    socket.on('umimatchMatch', ({ user: matched }: { user: UmiCard }) => { setNewMatch(matched); void loadMatches(); });
    socket.on('umimatchGone', ({ userId }: { userId: number }) => {
      setMatches(list => list.filter(m => m.id !== userId));
      if (chatWithRef.current?.id === userId) { setChatWith(null); setScreen('matches'); say('This match has ended.'); }
    });
    return () => { socket.disconnect(); };
  }, [user, active, loadMatches, say]);

  const current = cards?.[0];
  const swipe = async (action: 'like' | 'skip') => {
    if (!current) return;
    const rest = (cards || []).slice(1);
    setCards(rest);
    setPhotoIndex(0);
    try {
      const result = await umiApi<{ isMatch: boolean }>(action, { json: { targetUserId: current.id } });
      setCanUndo(true);
      if (result.isMatch) { setNewMatch(current); void loadMatches(); }
    } catch (e) {
      fail(e);
    }
    if (rest.length <= 2 && more) void loadCards(rest);
  };
  const undo = async () => {
    try {
      const result = await umiApi<{ user: UmiCard | null; action: string }>('undo', { json: {} });
      setCanUndo(false);
      if (result.user) { setCards(list => [result.user!, ...(list || []).filter(c => c.id !== result.user!.id)]); setPhotoIndex(0); }
      if (result.action === 'like') void loadMatches();
      say(`Your last ${result.action} was undone.`);
    } catch (e) {
      setCanUndo(false);
      fail(e);
    }
  };

  const openChat = async (match: UmiCard) => {
    setNewMatch(null);
    setChatWith(match);
    setMessages([]);
    setScreen('messages');
    try {
      setMessages((await umiApi<{ messages: UmiMessage[] }>(`messages/${match.id}`)).messages);
      void loadMatches();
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

  if (!user) return <div className="uhub-umimatch-login-prompt flex h-full min-h-[50vh] items-center justify-center p-6 text-center text-muted-foreground">Log-in or SignUp to use UmiMatch</div>;
  if (!profile) return <div className="uhub-skeleton h-full min-h-[50vh] w-full rounded-md" role="status" aria-label="Loading UmiMatch" />;
  if (!active) return <SignUpGate again={profile.is_enrolled === 1} onDone={setProfile} onExit={onExit} />;

  const tab = (name: Screen, label: React.ReactNode) => (
    <Button size="sm" variant={screen === name || (name === 'matches' && screen === 'messages') ? 'default' : 'outline'} onClick={() => { setScreen(name); if (name === 'matches') void loadMatches(); if (name === 'settings') void loadProfile(); }}>{label}</Button>
  );
  const photos = current ? Math.max(current.profile.photos.length, 1) : 1;

  return <div className="relative h-full overflow-y-auto rounded-md border bg-black p-4 text-white">
    <div className="mb-4 flex flex-wrap gap-2">
      {tab('discover', 'Discover')}
      {tab('matches', <>Matches{unread > 0 && <span className="ml-1 rounded-full bg-red-600 px-1.5 text-xs" aria-label={`${unread} unread`}>{unread}</span>}</>)}
      {tab('settings', 'Settings')}
      {user.is_high_high_high_admin === 1 && tab('reports', 'Reports')}
    </div>
    {notice && <p role="status" className={`mb-3 rounded p-2 text-sm ${notice.error ? 'bg-red-950 text-red-300' : 'bg-green-950 text-green-300'}`}>{notice.text}</p>}

    {screen === 'discover' && <div className="mx-auto max-w-md text-center">
      {cards === null ? <div className="uhub-skeleton h-96 w-full rounded-md" role="status" aria-label="Loading people" /> : current ? (
        <div className="space-y-3">
          <div className="group relative overflow-hidden rounded-md border bg-gray-900">
            <QueuedImage key={`${current.id}-${photoIndex}`} src={photoOf(current, photoIndex % photos)} data-original={current.profile.photos[photoIndex % photos]} alt={current.username} className="h-72 w-full object-cover" />
            {photos > 1 && <>
              <div className="pointer-events-none absolute inset-x-0 top-36 flex -translate-y-1/2 justify-between px-2">
                <Button variant="ghost" size="icon" aria-label="Previous photo" className="pointer-events-auto h-8 w-8 rounded-full bg-black/50 text-white" onClick={() => setPhotoIndex(i => (i + photos - 1) % photos)}><ChevronLeft className="h-4 w-4" /></Button>
                <Button variant="ghost" size="icon" aria-label="Next photo" className="pointer-events-auto h-8 w-8 rounded-full bg-black/50 text-white" onClick={() => setPhotoIndex(i => (i + 1) % photos)}><ChevronRight className="h-4 w-4" /></Button>
              </div>
              <div className="absolute left-1/2 top-[17rem] flex -translate-x-1/2 gap-1">
                {Array.from({ length: photos }, (_, i) => <div key={i} className={`h-1.5 w-1.5 rounded-full ${i === photoIndex % photos ? 'bg-white' : 'bg-white/40'}`} />)}
              </div>
            </>}
            <div className="p-3">
              <h3 className="text-xl font-bold">{current.username}{current.profile.gender ? `, ${current.profile.gender}` : ''}</h3>
              <p className="text-sm text-muted-foreground">{current.profile.city || 'Location unknown'}{current.distance !== null ? ` · ${distanceLabel(current.distance)}` : ''}</p>
              <p className="mt-2 whitespace-pre-wrap text-sm">{current.profile.bio || 'No bio yet.'}</p>
            </div>
          </div>
          <div className="flex justify-center gap-3">
            <Button variant="outline" onClick={() => swipe('skip')}><X className="mr-1 h-4 w-4" />Skip</Button>
            <Button className="bg-red-600 text-white hover:bg-red-700" onClick={() => swipe('like')}><Heart className="mr-1 h-4 w-4" fill="currentColor" />Like</Button>
          </div>
          <div className="flex justify-center gap-4 text-xs text-gray-400">
            {canUndo && <button type="button" className="flex items-center gap-1 border-0 bg-transparent p-0 text-gray-400 hover:text-white" onClick={undo}><Undo2 className="h-3 w-3" />Undo last swipe</button>}
            <button type="button" className="flex items-center gap-1 border-0 bg-transparent p-0 text-gray-400 hover:text-white" onClick={() => setReporting(current)}><Flag className="h-3 w-3" />Report</button>
          </div>
        </div>
      ) : (
        <div className="space-y-3 text-muted-foreground">
          <p>That's everyone who fits your settings for now. Skipped people come back after 30 days.</p>
          <p className="text-xs">Tip: a bigger distance or "Interested in: Everyone" in Settings shows more people.</p>
          {canUndo && <Button size="sm" variant="outline" onClick={undo}><Undo2 className="mr-1 h-4 w-4" />Undo last swipe</Button>}
        </div>
      )}
    </div>}

    {screen === 'matches' && <div className="space-y-2">{matches.length ? matches.map(match => (
      <div key={match.id} className="flex w-full items-center gap-3 rounded border p-2 text-left hover:bg-gray-900">
        <button type="button" className="flex min-w-0 flex-1 items-center gap-3 border-0 bg-transparent p-0 text-left text-white" onClick={() => openChat(match)}>
          <QueuedImage src={photoOf(match)} alt="" className="h-12 w-12 shrink-0 rounded object-cover" />
          <span className="min-w-0">
            <span className="block font-semibold">{match.username}{match.unread > 0 && <span className="ml-2 rounded-full bg-red-600 px-1.5 text-xs">{match.unread} new</span>}</span>
            <span className="block truncate text-xs text-gray-400">{match.lastMessage ? `${match.lastMessage.mine ? 'You: ' : ''}${match.lastMessage.content}` : 'Say hello!'}</span>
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
      <div className="flex items-center gap-2"><QueuedImage src={photoOf(chatWith)} alt="" className="h-8 w-8 rounded-full object-cover" /><h3 className="font-bold">{chatWith.username}</h3></div>
      <div className="h-64 overflow-y-auto rounded border p-2">
        {messages.length === 0 && <p className="text-center text-xs text-gray-500">No messages yet. Say hello!</p>}
        {messages.map(message => <div key={message.id} className={`mb-2 ${message.sender_id === user.id ? 'text-right' : 'text-left'}`}>
          <span className={`inline-block max-w-[80%] whitespace-pre-wrap break-words rounded px-2 py-1 text-left text-sm ${message.sender_id === user.id ? 'bg-red-900' : 'bg-gray-800'}`}>{message.content}</span>
        </div>)}
        <div ref={messagesEnd} />
      </div>
      <div className="flex gap-2">
        <input value={draft} maxLength={2000} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void send(); }} className="flex-1 rounded border bg-gray-900 p-2" placeholder="Type a message..." />
        <Button onClick={send}>Send</Button>
      </div>
    </div>}

    {screen === 'settings' && <React.Suspense fallback={<div className="uhub-skeleton h-96 w-full rounded-md" role="status" aria-label="Loading settings" />}>
      <UmiMatchSettings profile={profile} onProfile={p => { setProfile(p); void loadCards(); }} />
    </React.Suspense>}

    {screen === 'reports' && <ReportsList />}

    {newMatch && <div className="fixed inset-0 z-[100001] flex items-center justify-center bg-black/85 p-4">
      <div className="w-full max-w-sm space-y-4 rounded-xl border border-red-600 bg-gray-950 p-6 text-center text-white">
        <h3 className="text-2xl font-bold text-red-500">It's a Match!</h3>
        <div className="flex items-center justify-center gap-3">
          <img src={photoOf({ profile: { bio: '', city: '', gender: '', photos: profile.photos || [] }, profile_image_url: user.profile_image_url || null })} alt="You" className="h-24 w-24 rounded-full border-2 border-white object-cover" />
          <Heart className="h-8 w-8 text-red-500" fill="currentColor" />
          <img src={photoOf(newMatch)} alt={newMatch.username} className="h-24 w-24 rounded-full border-2 border-white object-cover" />
        </div>
        <p className="text-sm text-gray-300">You and {newMatch.username} like each other.</p>
        <div className="flex justify-center gap-2">
          <Button className="bg-red-600 text-white hover:bg-red-700" onClick={() => openChat(newMatch)}>Send a message</Button>
          <Button variant="outline" onClick={() => setNewMatch(null)}>Keep looking</Button>
        </div>
      </div>
    </div>}

    {reporting && <ReportDialog target={reporting} onClose={() => setReporting(null)} onDone={() => reported(reporting)} />}
  </div>;
};

export default UmiMatchView;
