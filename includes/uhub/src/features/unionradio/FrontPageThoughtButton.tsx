// README 22.029 (Salem, 2026-12-16): the "front page button version" of Share-A-Thought.
// A big platinum button with UnionRadio's own record emoji (RadioIcon "record" = GreenEmoji025RadioRecord.svg), at the top of the
// phone layout, in Salem's white circle: the account row, between "Uminion Union" / Log In and the sound button
// (MainUhubFeatureV001ForMyProfileModal.tsx, the line with `uhub-mobile-thought-slot`; move that ONE line to move it; CSS 22.029 in index.css).
// Salem's picture of the record button = UnionRadio's "Record" button: the green microphone with the red dot (GreenEmoji025RadioRecord.svg).
//   1. Tap: the browser asks for the microphone, then recording starts by itself.
//   2. Tap the same button again: recording stops (it also stops by itself at 10:00).
//   3. Two choices: "Repeat?" (throws the take away and records a new one at once) or "Put it LIVE ON AIR!!" (goes in the
//      Share-A-Thought queue through the same upload route and checks as UnionRadio's own form).
// What it sends is always: no title, no description, 18+, anonymous, at least 7 seconds, at most 10 minutes. The server enforces
// all of that itself when postedFrom = 'frontpage' (uhub-api/server/unionradio.ts) and keeps posted_from = 'frontpage' on the row.
// Logged-out visitors: allowed only when Admin Hub → Site settings lets visitors use Share-A-Thought (same switch as the form).
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useSiteSettings } from '../../lib/site-settings';
import { formatLength, refreshRadio } from '../../lib/radio-engine';
import { showUhubToast } from '../../lib/uhub-toast';
import { RadioIcon } from './radio-ui';

export const FRONT_PAGE_THOUGHT_MIN_SECONDS = 7;
export const FRONT_PAGE_THOUGHT_MAX_SECONDS = 10 * 60;
export const FRONT_PAGE_SOURCE = 'frontpage';
const MIN_UPLOAD_TEXT = 'Min Upload Time: 7-Seconds Please';

type Phase = 'idle' | 'asking' | 'recording' | 'choose' | 'sending';

/** The form the upload route expects for a front page Share-A-Thought (no name, no description: the server adds neither). */
export function frontPageThoughtForm(recording: Blob, fileName: string, recorderInfo: string) {
  const form = new FormData();
  form.append('kind', 'talk');
  form.append('source', 'recorded');
  form.append('adult', '1');
  form.append('anonymous', '1');
  form.append('postedFrom', FRONT_PAGE_SOURCE);
  form.append('recorderInfo', recorderInfo.slice(0, 1000));
  form.append('media', recording, fileName);
  return form;
}

export function FrontPageThoughtButton({ onNeedLogin }: { onNeedLogin?: () => void }) {
  const { user } = useAuth();
  const settings = useSiteSettings();
  const [phase, setPhase] = useState<Phase>('idle');
  const [seconds, setSeconds] = useState(0);
  const [take, setTake] = useState<{ file: File; seconds: number; info: string } | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef<number | null>(null);
  const began = useRef(0);
  const xhr = useRef<XMLHttpRequest | null>(null);
  const mounted = useRef(true);

  const clearTimer = () => { if (timer.current) window.clearInterval(timer.current); timer.current = null; };
  const stopTracks = () => { stream.current?.getTracks().forEach(t => t.stop()); stream.current = null; };
  const stop = () => {
    clearTimer();
    if (recorder.current && recorder.current.state !== 'inactive') recorder.current.stop();
  };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimer();
      if (recorder.current && recorder.current.state !== 'inactive') { recorder.current.onstop = null; recorder.current.stop(); }
      stopTracks();
      xhr.current?.abort();
    };
  }, []);

  const start = async () => {
    setError('');
    setMessage('');
    setTake(null);
    // ~~settings.shareAThoughtNeedsLogin~~ (out of date, 22.030: this button has its own switch, everyone by default)
    if (!user && settings.frontPageMicNeedsLogin) {
      setError('Log in to use the front page microphone.');
      onNeedLogin?.();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') { setError('This browser cannot record sound.'); return; }
    setPhase('asking');
    try {
      const live = await navigator.mediaDevices.getUserMedia({ audio: true }); // the browser asks for the microphone here
      if (!mounted.current) { live.getTracks().forEach(t => t.stop()); return; }
      stream.current = live;
      const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported?.(t)) || '';
      const rec = new MediaRecorder(live, type ? { mimeType: type } : undefined);
      const chunks: Blob[] = [];
      rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        const length = (Date.now() - began.current) / 1000;
        const track = live.getAudioTracks()[0]?.getSettings();
        stopTracks();
        const mime = rec.mimeType || type || 'audio/webm';
        const ext = mime.includes('mp4') ? '.m4a' : mime.includes('ogg') ? '.ogg' : '.webm';
        const file = new File(chunks, `front-page-thought-${new Date().toISOString().replace(/[:.]/g, '-')}${ext}`, { type: mime });
        const info = JSON.stringify({ recorder: 'microphone', button: FRONT_PAGE_SOURCE, mime, bytes: file.size, chunks: chunks.length,
          seconds: Math.round(length * 10) / 10, sampleRate: track?.sampleRate ?? null, channels: track?.channelCount ?? null, agent: navigator.userAgent.slice(0, 160) });
        if (!mounted.current) return;
        setTake({ file, seconds: length, info });
        setPhase('choose');
        if (length < FRONT_PAGE_THOUGHT_MIN_SECONDS) showUhubToast(MIN_UPLOAD_TEXT);
      };
      recorder.current = rec;
      began.current = Date.now();
      rec.start(1000);
      setSeconds(0);
      setPhase('recording');
      timer.current = window.setInterval(() => {
        const s = Math.floor((Date.now() - began.current) / 1000);
        setSeconds(s);
        if (s >= FRONT_PAGE_THOUGHT_MAX_SECONDS) stop(); // stops by itself at 10:00
      }, 250);
    } catch {
      stopTracks();
      if (!mounted.current) return;
      setPhase('idle');
      setError('The microphone was not allowed. Allow it for this site in your browser settings, then tap again.');
    }
  };

  const press = () => {
    if (phase === 'recording') stop();
    else if (phase === 'idle' || phase === 'choose') void start();
  };

  const putOnAir = () => {
    if (!take || phase !== 'choose') return;
    if (take.seconds < FRONT_PAGE_THOUGHT_MIN_SECONDS) { setError(MIN_UPLOAD_TEXT); showUhubToast(MIN_UPLOAD_TEXT); return; }
    setError('');
    setPhase('sending');
    setProgress(0);
    const request = new XMLHttpRequest();
    xhr.current = request;
    request.open('POST', '/api/unionradio/upload');
    request.withCredentials = true;
    request.upload.onprogress = e => { if (e.lengthComputable) setProgress(Math.round((e.loaded / e.total) * 100)); };
    request.onload = () => {
      xhr.current = null;
      if (!mounted.current) return;
      setProgress(null);
      let data: { error?: string; scheduled_at?: string; name?: string } = {};
      try { data = JSON.parse(request.responseText); } catch { /* not JSON */ }
      if (request.status >= 200 && request.status < 300) {
        const left = Math.max(0, Math.round((Date.parse(data.scheduled_at || '') - Date.now()) / 1000));
        const called = data.name ? ` as ${data.name}` : ''; // 22.030: "AnonymousRecording N"
        setMessage(Number.isFinite(left) && left < 90 ? `It's in the queue${called}! It airs in about ${left} seconds on the talk channel.`
          : `It's in the queue${called}! It airs on the talk channel after the ones ahead of it.`);
        setTake(null);
        setPhase('idle');
        void refreshRadio();
      } else {
        setError(data.error || `It did not go through (${request.status}). Tap "Put it LIVE ON AIR!!" to try again.`);
        if (data.error === MIN_UPLOAD_TEXT) showUhubToast(MIN_UPLOAD_TEXT);
        setPhase('choose');
      }
    };
    request.onerror = () => {
      xhr.current = null;
      if (!mounted.current) return;
      setProgress(null);
      setError('The upload was interrupted. Check your connection and tap "Put it LIVE ON AIR!!" again.');
      setPhase('choose');
    };
    request.send(frontPageThoughtForm(take.file, take.file.name, take.info));
  };

  const recording = phase === 'recording';
  const tooShort = !!take && take.seconds < FRONT_PAGE_THOUGHT_MIN_SECONDS;
  const label = recording ? `Recording ${formatLength(seconds)} of ${formatLength(FRONT_PAGE_THOUGHT_MAX_SECONDS)}. Tap to stop.`
    : phase === 'asking' ? 'Waiting for the microphone' : phase === 'sending' ? 'Sending your Share-A-Thought' : 'Share-A-Thought: tap to record';
  return (
    <div className="uhub-thought" data-front-page-thought data-phase={phase}>
      <button type="button" className={`uhub-radio-top-button uhub-radio-platinum uhub-thought-button${recording ? ' uhub-thought-recording' : ''}`}
        onClick={press} disabled={phase === 'asking' || phase === 'sending'} aria-pressed={recording} aria-label={label} data-front-page-thought-button>
        <RadioIcon name="record" size={30} className="uhub-thought-icon" />
        <span className="uhub-thought-text">
          {recording ? <><span><span className="uhub-thought-dot" aria-hidden />{formatLength(seconds)}</span><small>Tap to stop</small></>
            : phase === 'asking' ? <>Allow the mic…</>
            : phase === 'sending' ? <>Sending{progress !== null ? ` ${progress}%` : '…'}</>
            : <>Share-A-Thought</>}
        </span>
      </button>
      {phase === 'choose' && take && <div className="uhub-thought-choices" role="group" aria-label="What to do with your recording">
        <button type="button" className="uhub-thought-repeat" onClick={() => void start()} data-front-page-thought-repeat>Repeat?</button>
        <button type="button" className="uhub-thought-air" onClick={putOnAir} disabled={tooShort} data-front-page-thought-air>Put it LIVE ON AIR!!</button>
        <span className="uhub-thought-length">{formatLength(Math.floor(take.seconds))}{tooShort ? ' (at least 0:07)' : ''}</span>
      </div>}
      {(message || error) && <p className={`uhub-thought-note${error ? ' uhub-thought-error' : ''}`} role="status" aria-live="polite">{error || message}</p>}
    </div>
  );
}
