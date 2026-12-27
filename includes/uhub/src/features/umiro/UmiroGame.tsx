// umiRO (Salem's front-page "Play umiRO?" button, 2026-12-25): the Uminion Union's Ragnarok Online, in a window like Snake's.
// The game itself runs on the VPS in its own Docker Compose project (umiro/README.md); this window only:
//   1. shows the three worlds (Odin = Chapter 1 Episode 1, 1x/1x/1x; Loki = latest episode, 100x/100x/10x; Salem = umiRO's custom
//      world, 50x/50x/10x) and each world's War of Emperium (Odin and Loki Tuesdays and Saturdays, Salem every day, 5:30 to 7:30 PM ET),
//   2. tells the member to log in to the game with their Uminion username and password (round 152, Salem: "same username and
//      password"; the umiRO portal checks it with the website and makes the game account on the first game login),
//   3. opens the browser game (roBrowser, /umiro/play/umiro.html?world=...) in a frame filling the window.
// Loaded only when opened (React.lazy in MainUhubFeatureV001ForMyProfileModal.tsx), like Snake.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Info, Maximize2, Swords, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { showUhubToast } from '../../lib/uhub-toast';
import { UMIRO_DISPLAY_NAMES, UMIRO_WORLD_ORDER } from './umiro-names';

type WorldId = 'odin' | 'loki' | 'salem';
interface WoeStatus { active: boolean; timeZone: string; currentEnd: string | null; nextStart: string | null; nextEnd: string | null; opensAt?: string }
interface WorldStatus { id: WorldId; name: string; episode: string; rates: string; mode: string; online: boolean; players: number | null; woe?: WoeStatus }
interface StatusAnswer { worlds: WorldStatus[]; woe: WoeStatus }
interface AccountAnswer { member: string; hasAccount: boolean; gameUsername: string; locked: boolean }

// Shown while the game servers can't be reached, so the window still explains what umiRO is.
export const UMIRO_WORLDS_FALLBACK: WorldStatus[] = [
  { id: 'odin', name: 'Odin', episode: 'Chapter 1, Episode 1', rates: '1x / 1x / 1x', mode: 'prere', online: false, players: null },
  { id: 'loki', name: 'Loki', episode: 'Latest episode and classes', rates: '100x / 100x / 10x', mode: 'renewal', online: false, players: null },
  { id: 'salem', name: 'Salem', episode: 'umiRO customs: new maps, quests, mounts and NPCs', rates: '50x / 50x / 10x', mode: 'renewal', online: false, players: null },
];
// Odin and Loki hold WoE on Tuesdays and Saturdays, Salem every day; always 5:30 to 7:30 PM Eastern.
export const UMIRO_WOE_DAYS: Record<WorldId, string> = { odin: 'Tuesdays and Saturdays', loki: 'Tuesdays and Saturdays', salem: 'Every day' };
export const UMIRO_PLAY_URL = (world: WorldId) => `/umiro/play/umiro.html?world=${world}`;
// Salem (2026-12-27): a few words under each world's Play button, in the same small grey letters as its rates line.
export const UMIRO_WORLD_NOTES: Record<WorldId, string> = {
  odin: 'Max lvl of: 99/70 (Really Hard & Slow [Chapters&Episodes progress slowly over months]. Not for NewFolk:',
  loki: 'Max lvl 255/70 (Easy-Medium Server [with faster lvling] & UpToDate with latest Class&Job releases).',
  salem: "Max lvl 255/70 ([It's Recommended to Start Here:] A Medium-Hard Server that's UpToDate with the latest Class&Job releases. This is a Very Heavily Customized Game with PVP also enabled 90% of the week.)",
};
const shown = (id: WorldId) => UMIRO_DISPLAY_NAMES[id];
// Messages the game (inside the frame, /umiro/play/umiro.html) sends this window: a toast to show in the site's colours, leave the
// game (back to the worlds), or switch to another world from the game's login box. Only this site's own page is listened to.
type GameMessage = { type: 'umiro:toast'; text: string; tone?: 'orange' | 'black' } | { type: 'umiro:leave' } | { type: 'umiro:world'; world: WorldId };

async function readJson<T>(res: Response): Promise<T | null> {
  try { return (await res.json()) as T; } catch { return null; }
}

/** "Tue 5:30 PM" in the viewer's own time zone. */
function localTime(iso: string | null) {
  if (!iso) return '';
  return new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

const UmiroGame = ({ onClose, isSignedIn, onAuth }: { onClose: () => void; isSignedIn: boolean; onAuth?: (mode: 'login' | 'signup') => void }) => {
  const [status, setStatus] = useState<StatusAnswer | null>(null);
  const [statusFailed, setStatusFailed] = useState(false);
  const [account, setAccount] = useState<AccountAnswer | null>(null);
  const [accountState, setAccountState] = useState<'loading' | 'signed-out' | 'ready' | 'blocked' | 'error'>('loading');
  const [playing, setPlaying] = useState<WorldId | null>(null);
  const [infoOpen, setInfoOpen] = useState<WorldId | null>(null); // Salem: the white "i" shows that world's War of Emperium
  // ~~showPasswordForm, password, password2, sex, saving, formMessage~~ (rounds 1 to 151: a separate game password form).
  // Phones (round 152, Salem: "works for mobile aswell very well"): full screen only where the browser offers it (not iPhones).
  const canFullScreen = typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);
  const frameRef = React.useRef<HTMLIFrameElement | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch('/umiro/api/status', { credentials: 'include', cache: 'no-store' });
      const body = res.ok ? await readJson<StatusAnswer>(res) : null;
      if (body?.worlds) { setStatus(body); setStatusFailed(false); } else setStatusFailed(true);
    } catch { setStatusFailed(true); }
  }, []);

  const loadAccount = useCallback(async () => {
    try {
      const res = await fetch('/umiro/api/account', { credentials: 'include', cache: 'no-store' });
      if (res.status === 401) { setAccountState('signed-out'); return; }
      if (res.status === 403) { setAccountState('blocked'); return; }
      const body = res.ok ? await readJson<AccountAnswer>(res) : null;
      if (!body) { setAccountState('error'); return; }
      setAccount(body);
      setAccountState('ready');
    } catch { setAccountState('error'); }
  }, []);

  useEffect(() => { void loadStatus(); const t = window.setInterval(() => { void loadStatus(); }, 30_000); return () => window.clearInterval(t); }, [loadStatus]);
  useEffect(() => { if (isSignedIn) void loadAccount(); else setAccountState('signed-out'); }, [isSignedIn, loadAccount]);

  // Salem (2026-12-27): closing or going back to the worlds asks nothing. The character stays where it is and the server keeps it.
  // ~~if (playing && !window.confirm('Leave umiRO? Your character stays where it is and is saved by the server.')) return;~~
  const close = useCallback(() => { onClose(); }, [onClose]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frameRef.current?.contentWindow) return;
      const data = event.data as GameMessage | null;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'umiro:toast' && typeof data.text === 'string') showUhubToast(data.text.slice(0, 300), { tone: data.tone === 'black' ? 'black' : 'orange', ms: 5000 });
      else if (data.type === 'umiro:leave') setPlaying(null);
      else if (data.type === 'umiro:world' && (data.world === 'odin' || data.world === 'loki' || data.world === 'salem')) setPlaying(data.world);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !playing) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [playing, onClose]);

  // ~~submitPassword~~: no game password since round 152.

  const worldsAsSent = status?.worlds?.length ? status.worlds : UMIRO_WORLDS_FALLBACK;
  const worlds = UMIRO_WORLD_ORDER.map(id => worldsAsSent.find(world => world.id === id)).filter((world): world is WorldStatus => Boolean(world)); // Loki, Salem, Odin
  const woeFor = (world: WorldStatus) => {
    const w = world.woe;
    if (!w) return `WoE ${UMIRO_WOE_DAYS[world.id].toLowerCase()}, 5:30 to 7:30 PM Eastern`;
    // Odin is true to the episodes: its War of Emperium waits for Episode 4 (the portal sends opensAt until then).
    if (w.opensAt) return `WoE opens at ${w.opensAt}`;
    if (w.active) return `WoE live now, until ${localTime(w.currentEnd)} your time`;
    return `Next WoE: ${localTime(w.nextStart)} your time`;
  };
  const anyWoeLive = worlds.some(world => world.woe?.active);
  const woeLine = useMemo(() => {
    const live = worlds.filter(world => world.woe?.active).map(world => shown(world.id));
    const odinWaits = worlds.find(world => world.id === 'odin')?.woe?.opensAt;
    const days = odinWaits
      ? `Loki: Tuesdays and Saturdays. Salem: every day. Odin: Tuesdays and Saturdays once ${odinWaits} opens.`.replace('Loki:', `${shown('loki')}:`).replace('Salem:', `${shown('salem')}:`).replace('Odin:', `${shown('odin')}:`)
      : 'Odin and Loki: Tuesdays and Saturdays. Salem: every day.'.replace('Odin and Loki', `${shown('odin')} and ${shown('loki')}`).replace('Salem:', `${shown('salem')}:`);
    if (live.length) return `Live now on ${live.join(' and ')}! (${days} 5:30 to 7:30 PM Eastern.)`;
    return `${days} Always 5:30 to 7:30 PM Eastern.`;
  }, [worlds]);
  const canPlay = accountState === 'ready' && !account?.locked; // the game account is made on the first game login
  /** One world's War of Emperium, for its "i" button (Salem: "shows the pink circled section for each place"). */
  const woeInfo = (world: WorldStatus) => {
    const days = world.id === 'odin' && world.woe?.opensAt ? `Tuesdays and Saturdays once ${world.woe.opensAt} opens` : UMIRO_WOE_DAYS[world.id];
    return `${days}, 5:30 to 7:30 PM Eastern. ${woeFor(world)}.`;
  };

  return (
    <div className={`fixed inset-0 z-[2147483647] flex items-center justify-center bg-black/80 ${playing ? 'p-0 sm:p-4' : 'p-2 sm:p-4'}`} data-umiro-window>
      {/* On a phone the game fills the whole screen (100dvh: the height left by the phone's own address bar). */}
      <div className={`relative z-[2147483647] flex w-full flex-col border border-white/10 bg-[#0b0b0f] shadow-2xl shadow-amber-500/20 ${playing ? 'box-border h-[100dvh] max-w-none rounded-none border-0 p-1 sm:h-[96vh] sm:border sm:max-w-[1280px] sm:rounded-2xl sm:p-2' : 'max-h-[94dvh] max-w-[980px] overflow-y-auto rounded-2xl p-3 sm:p-4'}`} data-umiro-playing={playing ?? ''}>
        <button
          type="button"
          onClick={close}
          className={`absolute z-10 flex items-center justify-center rounded-full border-0 bg-transparent text-xl font-bold text-white shadow-none transition hover:text-amber-300 ${playing ? 'right-1.5 top-1.5 h-9 w-9 sm:right-3 sm:top-3 sm:h-8 sm:w-8 [@media(max-height:500px)]:h-7 [@media(max-height:500px)]:w-7' : 'right-3 top-3 h-10 w-10 sm:h-8 sm:w-8'}`}
          aria-label="Close umiRO"
        >
          <X className="h-4 w-4" />
        </button>

        {playing ? (
          <>
            {/* A phone held sideways is short: the bar above the game shrinks to its buttons so the game keeps the height. */}
            <div className="mb-1 flex min-w-0 items-center gap-2 pr-11 sm:mb-2 [@media(max-height:500px)]:mb-0.5 [@media(max-height:500px)]:pr-10">
              {/* ~~if (window.confirm('Go back to the world list? You will leave the game.'))~~ Salem (2026-12-27): no question, just go back. */}
              <Button type="button" onClick={() => setPlaying(null)} className="h-9 shrink-0 bg-gray-800 px-3 text-sm text-white hover:bg-gray-700 sm:h-8 [@media(max-height:500px)]:h-7">
                <ArrowLeft className="mr-1 h-4 w-4" /> Worlds
              </Button>
              <p className="min-w-0 truncate text-xs font-semibold text-amber-300 sm:text-sm [@media(max-height:500px)]:hidden">umiRO · {shown(playing)}</p>
              {canFullScreen && (
                <Button type="button" onClick={() => { void frameRef.current?.requestFullscreen?.(); }} className="ml-auto mr-1 h-9 shrink-0 bg-gray-800 px-3 text-sm text-white hover:bg-gray-700 sm:mr-2 sm:h-8 [@media(max-height:500px)]:h-7" title="Full screen" aria-label="Full screen">
                  <Maximize2 className="h-4 w-4" />
                </Button>
              )}
            </div>
            <iframe
              ref={frameRef}
              key={playing}
              src={UMIRO_PLAY_URL(playing)}
              title={`umiRO ${playing}`}
              className="box-border block h-full min-h-0 w-full min-w-0 flex-1 rounded-none border-0 bg-black sm:rounded-xl sm:border sm:border-white/10"
              allow="fullscreen; autoplay; gamepad"
              data-umiro-frame={playing}
            />
          </>
        ) : (
          <>
            <div className="mb-4 flex items-center gap-3 pr-10">
              <Swords className="h-8 w-8 text-amber-400" aria-hidden />
              <div>
                <p className="text-xs uppercase tracking-[0.24em] text-amber-400">umiRO</p>
                <h2 className="text-2xl font-black text-white">umiRO · uminion.com's Private RagnarokOnline Server*</h2>
              </div>
            </div>

            {/* Salem (2026-12-27): the War of Emperium box moved into each world's white "i" button. It still shows here while a war is on.
            <div className={...} data-umiro-woe=...><span className="font-bold">War of Emperium:</span> {woeLine}</div> */}
            {anyWoeLive && (
              <div className="mb-4 rounded-xl border border-red-500/50 bg-red-500/10 p-3 text-sm text-red-200" data-umiro-woe="live">
                <span className="font-bold">War of Emperium:</span> {woeLine}
              </div>
            )}

            <div className="mb-4 grid gap-3 sm:grid-cols-3">
              {worlds.map(world => (
                <div key={world.id} className="rounded-xl border border-white/10 bg-[#111827] p-3" data-umiro-world={world.id}>
                  <div className="mb-1 flex items-center justify-between">
                    <h3 className="text-xl font-black text-white">{shown(world.id)}</h3>
                    <span className="flex items-center gap-2">
                      <span className={`flex items-center gap-1 text-xs ${world.online ? 'text-green-300' : 'text-gray-400'}`}>
                        <span className={`inline-block h-2.5 w-2.5 rounded-full ${world.online ? 'bg-green-400' : 'bg-gray-500'}`} />
                        {/* ~~`Online${world.players !== null ? ` · ${world.players} playing` : ''}`~~ Salem (2026-12-27): the player count comes back once people are playing. */}
                        {statusFailed && !status ? 'Checking…' : world.online ? 'Online' : 'Offline'}
                      </span>
                      <button type="button" onClick={() => setInfoOpen(open => (open === world.id ? null : world.id))} aria-expanded={infoOpen === world.id} aria-label={`War of Emperium on ${shown(world.id)}`} title="War of Emperium"
                        className="flex h-6 w-6 items-center justify-center rounded-full border border-white bg-transparent p-0 text-white hover:text-amber-300" data-umiro-info={world.id}>
                        <Info className="h-4 w-4" />
                      </button>
                    </span>
                  </div>
                  {infoOpen === world.id && (
                    <div className={`mb-2 rounded-lg border p-2 text-xs ${world.woe?.active ? 'border-red-500/50 bg-red-500/10 text-red-200' : 'border-amber-400/30 bg-amber-500/10 text-amber-100'}`} data-umiro-woe={world.woe?.active ? 'live' : 'scheduled'} data-umiro-woe-for={world.id}>
                      <span className="font-bold">War of Emperium:</span> {woeInfo(world)}
                    </div>
                  )}
                  <p className="text-sm text-gray-300">{world.episode}</p>
                  <p className="text-xs text-gray-400">Rates {world.rates} (base EXP / job EXP / drops) · {world.mode === 'prere' ? 'Classic (pre-renewal)' : 'Renewal'}</p>
                  <p className={`mb-3 text-xs ${world.woe?.active ? 'font-bold text-red-300' : 'text-amber-200/80'}`} data-umiro-world-woe={world.id}>{UMIRO_WOE_DAYS[world.id]} · {woeFor(world)}</p>
                  <Button
                    type="button"
                    disabled={!canPlay || !world.online}
                    onClick={() => setPlaying(world.id)}
                    className="w-full bg-amber-500 font-bold text-black hover:bg-amber-400 disabled:opacity-50"
                  >
                    Play on {shown(world.id)}
                  </Button>
                  <p className="mt-2 text-xs text-gray-400" data-umiro-note={world.id}>{UMIRO_WORLD_NOTES[world.id]}</p>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-white/10 bg-[#111827] p-3 text-sm text-gray-200" data-umiro-account={accountState}>
              {accountState === 'loading' && <p>Checking your umiRO account…</p>}
              {accountState === 'signed-out' && (
                <div className="flex flex-wrap items-center gap-2" data-umiro-signed-out>
                  <p className="mr-auto">Log in to Uminion to play umiRO. The game uses the same username and password.</p>
                  {/* Salem (2026-12-27): Log In and Sign Up right here, as bright as the Play buttons; they go once you're logged in. */}
                  {onAuth && <>
                    <Button type="button" onClick={() => onAuth('login')} className="bg-amber-500 font-bold text-black hover:bg-amber-400" data-umiro-auth="login">Log In</Button>
                    <Button type="button" onClick={() => onAuth('signup')} className="bg-amber-500 font-bold text-black hover:bg-amber-400" data-umiro-auth="signup">Sign Up</Button>
                  </>}
                </div>
              )}
              {accountState === 'blocked' && <p>This Uminion account can't use umiRO.</p>}
              {accountState === 'error' && (
                <p>The umiRO server isn't answering right now. <button type="button" className="border-0 bg-transparent p-0 underline text-amber-300" onClick={() => { setAccountState('loading'); void loadAccount(); }}>Try again</button></p>
              )}
              {accountState === 'ready' && account && (
                <p data-umiro-login="uminion">
                  You're signed in{account.member ? <> as <span className="font-bold text-amber-300" data-umiro-username>{account.member}</span></> : null}, so the
                  game logs you in with your <span className="font-bold text-amber-300">Uminion account</span>: press Login on the game's login box. There is no
                  separate game password: signing up on Uminion is all it takes. Your game account is made the first time you log in{account.gameUsername && account.gameUsername !== account.member ? <> (in the game it is called <span className="font-bold text-amber-300">{account.gameUsername}</span>)</> : null}.
                  {account.locked && <span className="ml-2 text-red-300">(locked by a Game Master)</span>}
                </p>
              )}
            </div>

            <p className="mt-3 text-xs text-gray-500" data-umiro-devices>Plays on computers and phones. On a phone, turn it sideways for the most room: on-screen controls (a joystick to walk, an attack button and your skill bar) appear the first time you touch the game. The first visit downloads the game's pictures and maps.</p>
            <p className="mt-2 text-xs text-gray-500" data-umiro-fan-note>*This is a Fan Server, filled with customization; &amp; no association tied to iRO nor Gravity.</p>
          </>
        )}
      </div>
    </div>
  );
};

export default UmiroGame;
