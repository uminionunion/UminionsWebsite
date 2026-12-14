// UmiMatch#22 voice (README section 17).
//  - VoiceRecorder (Settings only, 13.042): record your 10-second voice hello. Listen, keep or remove.
//  - VoiceButton (someone's opened profile, 13.042): nothing is downloaded until the button is pressed; then the clip is fetched
//    from /api/umimatch/voice/<id> (signed-up members only; there is no public address for voice clips) and played.
//  - 13.043 (Salem) voice notes: VoiceNoteDialog sends ONE voice note a day to the person on your Discover card, and sending it IS
//    your like. VoiceNotesPanel (in a match's chat) lets the receiver hear it; after pressing play they get Keep / Delete / Report.
//    If they ignore them, those buttons fade away (20 s after the clip ends) until they press play again. Voice notes are deleted
//    7 days after they were sent.
import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, Play, Pause, Trash2, X, Send } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { type OwnProfile, type UmiCard, umiApi } from './umimatch-shared';

const VOICE_SECONDS = 10;

/** The best recording format this browser can make (Safari makes MP4, most others WebM/Opus). */
const recorderType = () => ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
  .find(type => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(type)) || '';
const clipName = (clip: Blob) => `voice.${clip.type.includes('mp4') ? 'm4a' : clip.type.includes('ogg') ? 'ogg' : 'webm'}`;

/** Recording up to 10 seconds with the microphone (stops by itself). Shared by the voice hello and voice notes. */
function useVoiceClip(onError: (text: string) => void) {
  const [recording, setRecording] = useState(false);
  const [left, setLeft] = useState(VOICE_SECONDS);
  const [clip, setClip] = useState<Blob | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | null>(null);
  const clipUrl = React.useMemo(() => (clip ? URL.createObjectURL(clip) : ''), [clip]);
  useEffect(() => () => { if (clipUrl) URL.revokeObjectURL(clipUrl); }, [clipUrl]);
  useEffect(() => () => { if (timer.current) window.clearInterval(timer.current); recorder.current?.stream.getTracks().forEach(t => t.stop()); }, []);
  const stop = () => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    if (recorder.current?.state === 'recording') recorder.current.stop();
    setRecording(false);
  };
  const start = async () => {
    setClip(null);
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) { onError('This browser cannot record sound.'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = recorderType();
      const rec = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 64000 } : undefined);
      const parts: Blob[] = [];
      rec.ondataavailable = event => { if (event.data.size) parts.push(event.data); };
      rec.onstop = () => { stream.getTracks().forEach(t => t.stop()); setClip(new Blob(parts, { type: rec.mimeType || type || 'audio/webm' })); };
      recorder.current = rec;
      rec.start();
      setRecording(true);
      setLeft(VOICE_SECONDS);
      const began = Date.now();
      timer.current = window.setInterval(() => {
        setLeft(Math.max(0, VOICE_SECONDS - Math.floor((Date.now() - began) / 1000)));
        if (Date.now() - began >= VOICE_SECONDS * 1000) stop();
      }, 200);
    } catch {
      onError('The microphone could not be used. Please allow microphone access and try again.');
    }
  };
  return { recording, left, clip, clipUrl, start, stop, clear: () => setClip(null) };
}

export const VoiceRecorder = ({ profile, onProfile }: { profile: OwnProfile; onProfile: (p: OwnProfile) => void }) => {
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const voice = useVoiceClip(text => setStatus({ text, error: true }));
  const keep = async () => {
    if (!voice.clip) return;
    setBusy(true);
    try {
      const data = new FormData();
      data.append('voice', voice.clip, clipName(voice.clip));
      onProfile((await umiApi<{ profile: OwnProfile }>('voice', { method: 'POST', body: data })).profile);
      voice.clear();
      setStatus({ text: 'Your voice hello is saved.' });
    } catch (error) {
      setStatus({ text: error instanceof Error ? error.message : 'Saving failed.', error: true });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!confirm('Remove your voice hello?')) return;
    setBusy(true);
    try {
      onProfile((await umiApi<{ profile: OwnProfile }>('voice', { method: 'DELETE' })).profile);
      setStatus({ text: 'Your voice hello was removed.' });
    } catch (error) {
      setStatus({ text: error instanceof Error ? error.message : 'Removing failed.', error: true });
    } finally {
      setBusy(false);
    }
  };
  return <div className="grid gap-2">
    <p className="text-xs text-gray-400">Optional. Up to 10 seconds. Others only hear it if they open your profile and press your voice button.</p>
    <div className="flex flex-wrap items-center gap-2">
      {voice.recording
        ? <Button type="button" variant="destructive" onClick={voice.stop}><Square className="mr-1 h-4 w-4" />Stop ({voice.left}s left)</Button>
        : <Button type="button" variant="outline" disabled={busy} onClick={() => { setStatus(null); void voice.start(); }}><Mic className="mr-1 h-4 w-4" />{profile.has_voice ? 'Record a new one' : 'Record my voice hello'}</Button>}
      {profile.has_voice && !voice.recording && !voice.clip && <>
        {profile.user_id ? <VoiceButton userId={profile.user_id} label="Hear mine" /> : null}
        <Button type="button" variant="outline" disabled={busy} onClick={remove}><Trash2 className="mr-1 h-4 w-4" />Remove</Button>
      </>}
    </div>
    {voice.clip && <div className="flex flex-wrap items-center gap-2">
      <audio controls src={voice.clipUrl} className="h-10" />
      <Button type="button" disabled={busy} onClick={keep}>{busy ? 'Saving…' : 'Keep this one'}</Button>
      <Button type="button" variant="outline" disabled={busy} onClick={voice.clear}>Throw away</Button>
    </div>}
    {status && <p role="status" className={`rounded p-2 text-xs ${status.error ? 'bg-red-950 text-red-300' : 'bg-green-950 text-green-300'}`}>{status.text}</p>}
  </div>;
};

/** Plays a voice clip from the server. Downloads nothing until pressed. */
export const VoiceButton = ({ userId, src, label = 'Hear their voice', onPlay, onEnded }: {
  userId?: number; src?: string; label?: string; onPlay?: () => void; onEnded?: () => void;
}) => {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => { audio.current?.pause(); }, []);
  const toggle = () => {
    setError('');
    if (!audio.current) {
      const a = new Audio(src || `/api/umimatch/voice/${userId}`);
      a.onended = () => { setPlaying(false); onEnded?.(); };
      a.onpause = () => setPlaying(false);
      a.onplay = () => setPlaying(true);
      a.onerror = () => { setPlaying(false); setError('This voice clip could not be played.'); audio.current = null; };
      audio.current = a;
    }
    if (playing) audio.current.pause();
    else { onPlay?.(); void audio.current.play().catch(() => setError('This voice clip could not be played.')); }
  };
  return <span className="inline-flex flex-col">
    <Button type="button" variant="outline" size="sm" data-no-swipe onClick={toggle} aria-pressed={playing}>
      {playing ? <Pause className="mr-1 h-4 w-4" /> : <Play className="mr-1 h-4 w-4" />}{playing ? 'Pause' : label}
    </Button>
    {error && <span className="text-xs text-red-300">{error}</span>}
  </span>;
};

// ---------- 13.043 voice notes ----------
/** Record and send a voice note to the person on your Discover card. Sending it counts as your like. */
export const VoiceNoteDialog = ({ card, left, onSent, onClose }: {
  card: UmiCard; left: number; onSent: (result: { isMatch: boolean; voiceNotesLeft?: number }) => void; onClose: () => void;
}) => {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const voice = useVoiceClip(setError);
  const send = async () => {
    if (!voice.clip) return;
    setBusy(true);
    setError('');
    try {
      const data = new FormData();
      data.append('targetUserId', String(card.id));
      data.append('voice', voice.clip, clipName(voice.clip));
      onSent(await umiApi<{ isMatch: boolean; voiceNotesLeft?: number }>('voice-note', { method: 'POST', body: data }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sending failed.');
      setBusy(false);
    }
  };
  return <div className="fixed inset-0 z-[100002] flex items-center justify-center bg-black/80 p-4" role="dialog" aria-label={`Voice note for ${card.username}`}>
    <div className="w-full max-w-md space-y-3 rounded-xl border border-purple-600 bg-gray-950 p-4 text-white">
      <div className="flex items-center justify-between"><h3 className="font-bold">Voice note for {card.username}</h3>
        <button type="button" aria-label="Close" onClick={onClose} className="border-0 bg-transparent p-0 text-gray-400 hover:text-white"><X className="h-5 w-5" /></button></div>
      <p className="text-xs text-gray-400">Up to 10 seconds. You can send one voice note a day ({left} left today). Sending it counts as your like: {card.username} can only hear it after they like you back. Voice notes are deleted after 7 days.</p>
      <div className="flex flex-wrap items-center gap-2">
        {voice.recording
          ? <Button type="button" variant="destructive" onClick={voice.stop}><Square className="mr-1 h-4 w-4" />Stop ({voice.left}s left)</Button>
          : <Button type="button" variant="outline" disabled={busy || left < 1} onClick={() => { setError(''); void voice.start(); }}><Mic className="mr-1 h-4 w-4" />{voice.clip ? 'Record again' : 'Record'}</Button>}
      </div>
      {voice.clip && <audio controls src={voice.clipUrl} className="h-10 w-full" />}
      {error && <p className="rounded bg-red-950 p-2 text-sm text-red-300">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button className="bg-purple-700 text-white hover:bg-purple-800" disabled={!voice.clip || busy || left < 1} onClick={send}><Send className="mr-1 h-4 w-4" />{busy ? 'Sending…' : 'Send (counts as a Like)'}</Button>
      </div>
    </div>
  </div>;
};

export interface VoiceNote { id: number; status: 'new' | 'kept'; heard: boolean; created_at: string | null; expires_at: string | null }
const OPTIONS_LINGER_MS = 20_000;

const VoiceNoteRow = ({ note, from, onAction }: { note: VoiceNote; from: string; onAction: (id: number, action: 'keep' | 'delete' | 'report') => void }) => {
  const [options, setOptions] = useState(false);
  const hideTimer = useRef<number | null>(null);
  useEffect(() => () => { if (hideTimer.current) window.clearTimeout(hideTimer.current); }, []);
  const expires = note.expires_at ? new Date(note.expires_at).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : '';
  return <div className="flex flex-wrap items-center gap-2 rounded border border-purple-800 bg-purple-950/30 p-2 text-sm">
    <span>🎤 Voice note from {from}{note.status === 'kept' ? ' · kept' : ''}{expires ? ` · gone ${expires}` : ''}</span>
    <VoiceButton src={`/api/umimatch/voice-note/${note.id}/audio`} label={note.heard ? 'Play again' : 'Play'}
      onPlay={() => { if (hideTimer.current) window.clearTimeout(hideTimer.current); setOptions(true); }}
      onEnded={() => { hideTimer.current = window.setTimeout(() => setOptions(false), OPTIONS_LINGER_MS); }} />
    {options && <span className="flex gap-1">
      {note.status !== 'kept' && <Button size="sm" onClick={() => onAction(note.id, 'keep')}>Keep</Button>}
      <Button size="sm" variant="outline" onClick={() => onAction(note.id, 'delete')}>Delete</Button>
      <Button size="sm" variant="destructive" onClick={() => onAction(note.id, 'report')}>Report</Button>
    </span>}
  </div>;
};

/** The voice notes a match sent you (in your chat with them). */
export const VoiceNotesPanel = ({ match, onError, onReported }: { match: UmiCard; onError: (e: unknown) => void; onReported: () => void }) => {
  const [notes, setNotes] = useState<VoiceNote[]>([]);
  useEffect(() => {
    let live = true;
    umiApi<{ notes: VoiceNote[] }>(`voice-notes/${match.id}`).then(d => { if (live) setNotes(d.notes); }).catch(() => {});
    return () => { live = false; };
  }, [match.id]);
  const act = async (id: number, action: 'keep' | 'delete' | 'report') => {
    if (action === 'delete' && !confirm('Delete this voice note? It is gone for good.')) return;
    if (action === 'report' && !confirm(`Report this voice note? The Uminion admins will hear it, and ${match.username} is blocked (your match and chat end).`)) return;
    try {
      const result = await umiApi<{ status: string; ended?: boolean }>(`voice-note/${id}`, { json: { action } });
      if (result.ended) { onReported(); return; }
      setNotes(list => (result.status === 'kept' ? list.map(n => (n.id === id ? { ...n, status: 'kept' as const } : n)) : list.filter(n => n.id !== id)));
    } catch (e) {
      onError(e);
    }
  };
  if (!notes.length) return null;
  return <div className="space-y-1">{notes.map(note => <VoiceNoteRow key={note.id} note={note} from={match.username} onAction={(id, a) => void act(id, a)} />)}</div>;
};
