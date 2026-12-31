// umiRO (Salem's front-page "Play umiRO?" button, 2026-12-25): the Uminion Union's Ragnarok Online, in a window like Snake's.
// The game itself runs on the VPS in its own Docker Compose project (umiro/README.md); this window only:
//   1. shows the three worlds (Odin = Chapter 1 Episode 1, 1x/1x/1x; Loki = latest episode, 100x/100x/10x; Salem = umiRO's custom
//      world, 50x/50x/10x) and each world's War of Emperium (Odin and Loki Tuesdays and Saturdays, Salem every day, 5:30 to 7:30 PM ET),
//   2. tells the member to log in to the game with their Uminion username and password (round 152, Salem: "same username and
//      password"; the umiRO portal checks it with the website and makes the game account on the first game login),
//   3. opens the browser game (roBrowser, /umiro/play/umiro.html?world=...) in a frame filling the window.
// Loaded only when opened (React.lazy in MainUhubFeatureV001ForMyProfileModal.tsx), like Snake.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Info, Maximize2, Swords, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { showUhubToast } from '../../lib/uhub-toast';
import { offerUnionTokens } from '../../lib/union-tokens'; // 22.082 (MiiiiniPatch): not enough unionTokens → the next pack size up
import { CHECKOUT_CLOSED_EVENT, ORDER_PLACED_EVENT } from '../../lib/woo-cart';
import { UMIRO_COPY_NAMES, UMIRO_COPY_UNDER, UMIRO_DISPLAY_NAMES, UMIRO_WORLD_ORDER, type UmiroCopyId } from './umiro-names';

type WorldId = 'odin' | 'loki' | 'salem';
interface WoeStatus { active: boolean; timeZone: string; currentEnd: string | null; nextStart: string | null; nextEnd: string | null; opensAt?: string }
interface PvpStatus { on: boolean; rule: 'nightly' | 'days' | 'weekends' | 'locked'; days?: number[]; opensAt?: string; currentEnd: string | null; nextStart: string | null; nextEnd: string | null }
interface UnlockStep { step: number; name: string; need: number; lands: string; reached: boolean }
interface WorldStatus { id: WorldId; name: string; episode: string; step?: number; rates: string; mode: string; online: boolean; players: number | null; woe?: WoeStatus; pvp?: PvpStatus; unlocks?: { step: number; players: number | null; next: UnlockStep[] } }
interface StatusAnswer { worlds: WorldStatus[]; woe: WoeStatus }
interface AthenaDead { charId: number; name: string; hoursLeft: number | null; revivable: boolean; auctioned?: boolean }
// Athena's two servers (OneeeMorePatchhh): every episode with its own switch; `world` = the server that runs it ('odinre' = Chapters 5 to 7).
interface AthenaStepOption { step: number; name: string; open?: boolean; world?: AthenaServer }
interface AthenaForMember { choice: number; steps: AthenaStepOption[]; dead: AthenaDead[]; revivePrice?: number; world?: AthenaServer; playing?: number; choiceOpen?: boolean }
type AthenaServer = 'odin' | 'odinre';
/** What the game frame opens: a world, or Athena's renewal server (Athena's card's Play button, for a Chapter 5 to 7 episode). */
type PlayId = WorldId | 'odinre' | UmiroCopyId; // aRO and ScholahRO (2026-12-31): copies of Salem's Server, ids 1 and 3 only
interface AccountAnswer { member: string; hasAccount: boolean; gameUsername: string; locked: boolean; athena?: AthenaForMember }

// Shown while the game servers can't be reached, so the window still explains what umiRO is.
export const UMIRO_WORLDS_FALLBACK: WorldStatus[] = [
  { id: 'odin', name: 'Odin', episode: 'Chapter 1, Episode 1', rates: '1x / 1x / 1x', mode: 'prere', online: false, players: null },
  { id: 'loki', name: 'Loki', episode: 'Latest episode and classes', rates: '100x / 100x / 10x', mode: 'renewal', online: false, players: null },
  { id: 'salem', name: 'Salem', episode: 'umiRO customs: new maps, quests, mounts and NPCs', rates: '50x / 50x / 10x', mode: 'renewal', online: false, players: null },
];
// Odin and Loki hold WoE on Tuesdays and Saturdays, Salem every day; always 5:30 to 7:30 PM Eastern.
export const UMIRO_WOE_DAYS: Record<WorldId, string> = { odin: 'Tuesdays and Saturdays', loki: 'Tuesdays and Saturdays', salem: 'Every day' };
export const UMIRO_PLAY_URL = (world: PlayId) => `/umiro/play/umiro.html?world=${world}`;
// Salem's words for each world (2026-12-27, second list). Where a text is long, the first part shows with "..." after it; pressing the
// "..." shows the rest with a "<<<" to fold it again (More, below). { short, rest } = the part shown first, and the rest.
type Folded = { short: string; rest?: string; gap?: string };
// F.1, F.2: the line under each world's name. Athena's Server shows its own step and unlocks instead (AthenaSteps).
export const UMIRO_WORLD_ABOUT: Record<'loki' | 'salem', Folded> = {
  // Salem (2026-12-28, 7A): the 18+ part is now the "18+" label's note by the title (UMIRO_AGE_NOTES). ~~(18+only; Not Moderated [There's
  // no one to report to ...])~~ after "Classes".
  loki: { short: 'Latest Chapter/Episode & Classes' },
  salem: {
    // Salem (2026-12-28, 7B): the 18+ part is now the "18+" label's note by the title (UMIRO_AGE_NOTES), so it no longer repeats here.
    short: 'umiRO customs: [new maps, quests, mounts, NPCs, &', // Salem (2026-12-28, A.4): a space after the comma
    rest: ' more] Latest Chapter/Episode & Classes',
  },
};
// GG (Salem, 2026-12-27): on computers, Salem's line folds earlier, right after "NPCs, &", so it takes less room (phones keep the fold
// after "try"). Pressing "..." shows the same whole text either way.
export const UMIRO_SALEM_ABOUT_COMPUTER: Folded = UMIRO_WORLD_ABOUT.salem; // both fold after "NPCs, &" now (round 6)
// Salem (2026-12-28, 7A to 7C): a faded "18+" by each world's Online and "i"; hovering it (or tapping it on a phone) shows this note in
// the yellow label's look. Loki's and Salem's were the end of their about lines; Athena's was the end of its left group.
export const UMIRO_AGE_NOTES: Record<WorldId, string> = {
  loki: "(18+only; Not Moderated [There's no one to report to but a rarely checked mailbox. Please only report illegal stuff/bugs/racism&other-isms; thanks.])",
  salem: '(18+only; Semi-Moderated ["We\'re all just trying to have fun" -vibes. Try not to be rude/mean/toxic; [keep that for the Loki Server]. Everyone else start here; try to have fun and/or build something here; then go release your demons under some anonymous name in Loki during their 8pm-8am all-Map-pvpHours. Duck out in here; build up in here. Release your rage over at Loki. Ppl are inclined to report toxic folk. Keep your uglyness over at Loki. Build, lvlUp, Connect, here. "Have Fun & Keep the Posvibes up Yall!!"])',
  odin: '(18+only. Semi-Moderated-around: Chapter/&Episode Upgrades.)',
};
// EE (Salem, 2026-12-27): on phones, a line above the worlds and "World 1:" to "World 3:" before each world's name.
export const UMIRO_PICK_LINE = 'Pick a Server (World) to Start Playing:';
export const UMIRO_WORLD_NUMBER: Record<WorldId, string> = { loki: 'World 1:', salem: 'World 2:', odin: 'World 3:' };
// G.1 to G.3: each world's rates line.
export const UMIRO_WORLD_RATES: Record<WorldId, string> = {
  loki: 'Renewal: Rates 100x / 100x / 10x (Base EXP / Job EXP / drops). Little-to-Medium Customizations',
  salem: 'Renewal: Rates 50x / 50x / 10x (Base EXP / Job EXP / drops) Very-Heavy-in-Customizations.',
  odin: 'preRenewal: Rates 1x / 1x / 1x (Base EXP / Job EXP / drops) - Classic. Very Very Very-Tiiiiiiny-Modifications. Just a Real, Core, Hard: Game.',
};
// J.1 to J.3: a few words under each world's Play button. Salem's "It's Recommended to Start Here" is bright, bold and underlined (J.2).
export const UMIRO_WORLD_NOTES: Record<WorldId, Folded> = {
  // Salem (2026-12-28, A.9): ~~"... progress slowly over months]. Not Really Recommended for NewFolk unless" + the rest~~; the advice
  // moved into Athena's "i" box (UMIRO_ATHENA_INFO_EXTRA).
  odin: { short: 'Max lvl of: 99/70 (Really Hard & Slow [Chapters & Episodes progress very-slowly- over MONTHS!])' },
  // Salem (2026-12-28, A.3): ~~"Max lvl 255/70 (Easy-Medium Server [with faster lvling] & UpToDate with latest Class&Job releases)."~~
  loki: { short: 'Max lvl 255/70 (An Easy-Medium Server)' }, // Salem (2026-12-28): ~~(Easy-Medium Server)~~
  // Salem (2026-12-28, D4): no "[It's Recommended to Start Here:]" here any more; the yellow label over the Play button says it.
  // Salem (2026-12-28, A.5): ~~"Max lvl 255/70 (A Medium-Hard Server that's UpToDate with the latest Class&Job releases.)"~~
  salem: { short: 'Max lvl 255/70 (A Medium-Hard Server)' },
};
// Salem (2026-12-28, A.9): Athena's advice, moved from under its Play button into its "i" box, with its "..." and "<<<".
export const UMIRO_ATHENA_INFO_EXTRA: Folded = {
  short: 'Not Really Recommended for NewFolk unless',
  rest: " you're really into HardCoreMode. It's Really Recommended to start with Salem's Server, get a hang of the everything while you build overTime. Get out your frustrations and innerDemons over at Loki's Server (especially around Loki's pvp times). and: THEN, when you are EXPERIENCED, AND GOT THE HANG OF IT ALL, join usss here at Athena. Where you can only ever create one character. And when this (Athena's Server) reaches the last chapter and episode? when your character dies? it: \"dies.\"",
};
// Salem (2026-12-28, A.10): ~~"Log in to Uminion to play umiRO. The game uses the same username and password."~~
export const UMIRO_SIGNED_OUT_TEXT = 'Log in to Uminion to play umiRO. the game uses the same username and password for initial-Log-in.';
// J.1: moved from under Salem's Play button to the bottom of its "i" box. (Salem's PvP days today: Sunday, Tuesday, Wednesday, Thursday.)
export const UMIRO_SALEM_INFO_EXTRA = 'This is a Very Heavily Customized Game with PVP also enabled 90% of the week.';
// I.1 to I.3: each world's Play button.
const PLAY_BUTTON_STYLE: Record<WorldId, { button: React.CSSProperties; text: React.CSSProperties }> = {
  // Loki: black, with red letters going from dark red at the bottom to bright red at the top, outlined in black.
  loki: { button: { background: '#000', border: '1px solid #3f0000' }, text: { backgroundImage: 'linear-gradient(to top, #7a0000, #ff2b2b)', WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', WebkitTextStroke: '1px #000' } },
  // Athena: bright blue at the bottom to a cloudy heavenly white at the top, white letters outlined in black.
  odin: { button: { backgroundImage: 'linear-gradient(to top, #1e90ff, #f4f8ff)', border: '1px solid #9cc9ff' }, text: { color: '#fff', WebkitTextStroke: '1px #000', paintOrder: 'stroke fill' } },
  // Salem: black coming in from the left, cloudy white from the right; black letters. Salem (2026-12-28): "is backwards. black should
  // start from left and go right. while white should start right and go left." (~~cloudy white from the left, black from the right~~)
  salem: { button: { backgroundImage: 'linear-gradient(to right, #000, #f4f8ff)', border: '1px solid #555' }, text: { color: '#000' } },
};
// Salem (2026-12-27): "Triple each font": every size in the window (but the fine print at the bottom) is 3 times its old size on
// computers. On phones, 1.5 times, so the cards still fit. Change UMIRO_TEXT_SCALE to try another size.
// Salem (2026-12-28): "this font is way too large. lets see one size smaller all around": 2.5 on computers (~~3~~); then "all of this
// font is still wayy too large. lets lower it one more font each": 2 (~~2.5~~).
export const UMIRO_TEXT_SCALE = { computer: 2, phone: 1.5 };
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_TWO = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']; // Salem's PvP days (2026-12-28)
const DARK = '#9ca3af'; // the rates line's dark gray (text-gray-400)
const BRIGHT = '#d1d5db'; // the episode line's bright gray (text-gray-300)
const GREEN = '#86efac'; // "Online" (text-green-300)
const GREEN_DOT = '#4ade80'; // the dot by "Online" (bg-green-400)
const DARK_DOT = '#4b5563'; // a dark gray dot (bg-gray-600)
// Salem (2026-12-28, CC.2): the PvP lines are platinum, like UnionRadio's platinum (.uhub-radio-platinum in index.css), so gold is
// War of Emperium's alone. ~~the WoE row's gold (text-amber-200/80)~~ on the PvP side. The dots stay as they are (green on, bright gray off).
const PLATINUM_TEXT: React.CSSProperties = {
  backgroundImage: 'linear-gradient(45deg, #9aa0a6 0%, #c9ced4 25%, #eef1f4 50%, #ffffff 60%, #d5d9de 80%, #aeb3b8 100%)',
  WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', WebkitTextFillColor: 'transparent',
};
// Salem (2026-12-28, CC.3): the words that say which rules a world runs ("Renewal", "preRenewal", "Classic") in the bright gray of
// the episode line; the rest of the rates line stays dark gray.
const RULE_WORDS = /(preRenewal|Renewal|Classic)/;
const RatesLine = ({ text }: { text: string }) => (
  <>{text.split(RULE_WORDS).map((part, i) => (RULE_WORDS.test(part) ? <span key={i} style={{ color: BRIGHT }} data-umiro-rule-word={part}>{part}</span> : part))}</>
);
// Salem (2026-12-28, CC.4): a little yellow label pointing down at Salem's Play button, the same look as the job names that show on
// the character creation screen (patch-skin-tone.mjs, .umiro-job-tip: #1f2937 with #fcd34d words and border, bold).
export const UMIRO_START_HERE = 'Recommended to start here:';
const JOB_TIP_YELLOW = '#fcd34d';
// Salem (2026-12-28, D3): the label sits at the left and its point comes out of its left side, down at the button's left end
// (~~centred, with the point in the middle~~).
const TIP_LEFT = '0.9em';
const StartHere = ({ fs }: { fs: Sizer }) => (
  <div className="mb-2 flex justify-start" data-umiro-start-here>
    <span className="relative inline-block whitespace-nowrap font-bold" style={{ ...fs(11), padding: '0.15em 0.55em', background: '#1f2937', color: JOB_TIP_YELLOW, border: `1px solid ${JOB_TIP_YELLOW}`, borderRadius: 3 }}>
      {UMIRO_START_HERE}
      {/* the point: a yellow triangle under the label, with a dark one inside it so it looks like the label's own border */}
      <span aria-hidden className="absolute" data-umiro-start-point style={{ left: TIP_LEFT, top: '100%', transform: 'translateX(-50%)', width: 0, height: 0, borderLeft: '0.45em solid transparent', borderRight: '0.45em solid transparent', borderTop: `0.45em solid ${JOB_TIP_YELLOW}` }} />
      <span aria-hidden className="absolute" style={{ left: TIP_LEFT, top: 'calc(100% - 1.5px)', transform: 'translateX(-50%)', width: 0, height: 0, borderLeft: '0.36em solid transparent', borderRight: '0.36em solid transparent', borderTop: '0.36em solid #1f2937' }} />
    </span>
  </div>
);
/** Salem (2026-12-28, 7A to 7C): the faded "18+" above the Online and "i"; hover it (or tap it) for the world's note, in the yellow label's look. */
const AgeNote = ({ world, fs }: { world: WorldId; fs: Sizer }) => {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  // A tap or click opens it (a hover already did on a computer); a tap or click anywhere else closes it.
  useEffect(() => {
    if (!open) return undefined;
    const away = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  return (
    <span ref={box} className="absolute" style={{ right: '1.3em', bottom: '100%' }} onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} data-umiro-age={world}>
      <button type="button" onClick={() => setOpen(true)} aria-expanded={open} aria-label="18+ note" className="cursor-pointer border-0 p-0 font-bold shadow-none"
        style={{ ...fs(11), background: 'transparent', color: '#4b5563', opacity: 0.85, lineHeight: 1 }}>18+</button>
      {open && (
        <span className="absolute right-0 z-20 block font-bold" style={{ ...fs(11), top: '100%', marginTop: '0.4em', width: 'max-content', maxWidth: 'min(18em, 80vw)', padding: '0.3em 0.55em', background: '#1f2937', color: JOB_TIP_YELLOW, border: `1px solid ${JOB_TIP_YELLOW}`, borderRadius: 3, whiteSpace: 'normal', textAlign: 'left' }} data-umiro-age-note={world}>
          {UMIRO_AGE_NOTES[world]}
        </span>
      )}
    </span>
  );
};
// ~~const GOLD_DOT = '#fbbf24'; // bright gold: War of Emperium is on (bg-amber-400)~~ Salem (2026-12-28): "lets change gold bulletin to
// greenBulletin. gold doesnt look as good as i thought." The WoE dot is the PvP light's green while War of Emperium is on (GREEN_DOT).

/** The first part of a long text with "..." after it; "..." shows the rest, followed by "<<<", which folds it again. */
const More = ({ text }: { text: Folded }) => {
  const [open, setOpen] = useState(false);
  const fold = 'cursor-pointer border-0 bg-transparent p-0 font-[inherit] text-[length:inherit] leading-[inherit] text-amber-300 underline-offset-2 hover:underline';
  if (!text.rest) return <>{text.short}</>;
  return open
    ? <>{text.short}{text.rest} <button type="button" className={fold} style={{ background: 'transparent' }} onClick={() => setOpen(false)} aria-label="Show less" data-umiro-fold="close">&lt;&lt;&lt;</button></>
    : <>{text.short}{text.gap ?? ''}<button type="button" className={fold} style={{ background: 'transparent' }} onClick={() => setOpen(true)} aria-label="Show the rest" data-umiro-fold="open">...</button></>;
};
/** "8:00 PM" in the viewer's own time zone. */
const clock = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '');
// Salem (2026-12-28, 5A to 6C): shorter times ("they'll figure it out"): "5:30PM", "8PM", or "5:30" with no AM or PM.
const tight = (iso: string | null, keepMinutes = true) => clock(iso).replace(/\s+/g, '').replace(/\.?([AaPp])\.?[Mm]\.?/, (_m, a) => `${a.toUpperCase()}M`).replace(keepMinutes ? /$^/ : /:00(?=[AP]M|$)/, '');
const dayTight = (iso: string | null) => (iso ? `${new Date(iso).toLocaleDateString(undefined, { weekday: 'short' })} ${tight(iso)}` : '');
/** "Ch 2, Ep 1" for "Chapter 2, Episode 1". */
const shortStep = (name?: string | null) => (name || '').replace(/Chapter (\d+), Episode (\d+)/, 'Ch $1, Ep $2');
/** "Play aRO" / "Play ScholahRO" (Salem, 2026-12-31): copies of Salem's Server, at the bottom of Loki's and Salem's cards. Drawn only
 * when the umiRO portal lists the copy, which it does only for Uminion user ids 1 and 3; the portal's game bridge checks again. */
function CopyPlay({ copy, status, canPlay, fs, onPlay }: { copy?: UmiroCopyId; status: (id: UmiroCopyId) => WorldStatus | null; canPlay: boolean; fs: (px: number) => React.CSSProperties; onPlay: (id: UmiroCopyId) => void }) {
  const world = copy ? status(copy) : null;
  if (!copy || !world) return null;
  return (
    <div className="mt-auto pt-3" data-umiro-copy={copy}>
      <button
        type="button"
        disabled={!canPlay || !world.online}
        onClick={() => onPlay(copy)}
        className="w-full rounded-md px-3 py-2 font-bold disabled:cursor-not-allowed disabled:opacity-50"
        style={{ ...PLAY_BUTTON_STYLE.salem.button, ...fs(14) }}
        data-umiro-play={copy}
      >
        <span style={PLAY_BUTTON_STYLE.salem.text}>Play {UMIRO_COPY_NAMES[copy]}</span>
      </button>
      <p className="mt-1 text-gray-500" style={fs(11)}>A copy of Salem&apos;s Server. Only you and uSalem see this.{world.online ? '' : ' Offline right now.'}</p>
    </div>
  );
}
const shown = (id: PlayId) => (id === 'aro' || id === 'scholah' ? UMIRO_COPY_NAMES[id] : UMIRO_DISPLAY_NAMES[id === 'odinre' ? 'odin' : id]);
// Messages the game (inside the frame, /umiro/play/umiro.html) sends this window: a toast to show in the site's colours, leave the
// game (back to the worlds), or switch to another world from the game's login box. Only this site's own page is listened to.
type GameMessage = { type: 'umiro:toast'; text: string; tone?: 'orange' | 'black' } | { type: 'umiro:leave' } | { type: 'umiro:world'; world: WorldId } // aRO and ScholahRO are only reached from their own buttons
  | { type: 'umiro:buy-tokens'; tokens: number }; // 22.082: the game says how many unionTokens are missing

async function readJson<T>(res: Response): Promise<T | null> {
  try { return (await res.json()) as T; } catch { return null; }
}

/** "Tue 5:30 PM" in the viewer's own time zone. */
function localTime(iso: string | null) {
  if (!iso) return '';
  return new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

type Sizer = (px: number) => React.CSSProperties;
const Dot = ({ color, icon }: { color: string; icon: Sizer }) => <span className="mr-1 inline-block shrink-0 rounded-full align-middle" style={{ ...icon(10), background: color }} />;
// Shown while the game can't be reached: Athena's Server's first two unlocks.
const ATHENA_FIRST_STEPS: UnlockStep[] = [
  { step: 21, name: 'Chapter 1, Episode 2', need: 100, lands: 'Lutie and the Toy Factory', reached: false },
  { step: 31, name: 'Chapter 1, Episode 3', need: 250, lands: 'Comodo and the 2-2 classes', reached: false },
];

/** H.1 to H.3: War of Emperium on the left, PvP on the right (its light green while PvP is on), all in the viewer's own time. */
const WoePvpRow = ({ world, fs, icon, woeFor, wideRow = false }: { world: WorldStatus; fs: Sizer; icon: Sizer; woeFor: (w: WorldStatus) => string; wideRow?: boolean }) => {
  const w = world.woe;
  const p = world.pvp;
  let woe: string[];
  if (world.id === 'salem') {
    const start = w?.active && w.currentEnd ? new Date(new Date(w.currentEnd).getTime() - 2 * 3600_000).toISOString() : w?.nextStart ?? null;
    const end = w?.active ? w.currentEnd : w?.nextEnd ?? null;
    // Salem (2026-12-28, 5B): one line. ~~['WoE: Every- Day-', 'From 5:30 PM-7:30 PM your time.']~~
    // Salem (2026-12-28, MiniPatchOneMore A): "WoE: Every- Day-" then "From 5:30PM-7:30PM" (~~one line, which broke inside the time~~).
    woe = w ? ['WoE: Every- Day-', `From ${tight(start)}-${tight(end)}`] : [`WoE: Every- Day- ${woeFor(world)}`];
  } else if (w?.opensAt) {
    // Salem (2026-12-28, 5C): two lines. ~~['WoE- Becomes: Unlocked;', 'During: Chapter 1, Episode 4.']~~
    woe = ['WoE- Becomes Unlocked', `During: ${shortStep(w.opensAt)}`];
  } else {
    // Salem (2026-12-28, 5A): "WoE: Tuesdays & Saturdays" on one line, then "Next WoE: Tue 5:30". ~~"... your time"~~
    // Salem (2026-12-28, A.1): "Tue 5:30PM", with the PM. ~~dayBare (no AM or PM)~~
    woe = ['WoE: Tuesdays & Saturdays', w ? (w.active ? `Live now, until ${tight(w.currentEnd)}` : `Next WoE: ${dayTight(w.nextStart)}`) : woeFor(world)];
  }
  let pvp: string[] = [];
  if (p) {
    const days = (p.days ?? []).map(d => DAY_NAMES[d]).join(', ');
    const now = p.on ? `On now, until ${localTime(p.currentEnd)} your time` : p.nextStart ? `Next: ${localTime(p.nextStart)} your time` : '';
    // Salem (2026-12-28, 6A to 6C): fewer lines ("they'll figure it out"). ~~"Every night, 8:00 PM to 8:00 AM your time", "Every map but
    // Prontera", "On now, until ..."~~; ~~"Sun, Tue, Wed, Thu, all day (Eastern)"~~; ~~"Opens at Chapter 2, Episode 16, then weekends"~~.
    // Athena's weekends run midnight to midnight: Saturday 12:00 AM to Monday 12:00 AM, Eastern (npc/umiro_pvp_odin.txt).
    void now;
    // Salem (2026-12-28, A.2, A.6, A.8): Loki's and Salem's on one line each (kept from wrapping), Athena's in two.
    // ~~`Every Night, 8PM-8AM.`~~ ~~"Sun, Tue, Wed, Thu"~~ ~~'Then on Weekends; Midnight to Midnight.'~~
    // Salem (2026-12-28, minatureModifications): "8PM-8AM" alone (~~`EveryNight: 8PM-8AM`~~ didn't fit), and Salem's days as
    // "Su Tu We Th" (~~"Sun, Tue, Wed, & Thurs"~~).
    if (p.rule === 'nightly') pvp = [`${tight(p.nextStart, false)}-${tight(p.nextEnd, false)}`];
    else if (p.rule === 'days') pvp = [(p.days ?? []).map(d => DAY_TWO[d]).join(' ')];
    else if (p.rule === 'weekends') pvp = ['Weekends;', 'Midnight to Midnight.'];
    else pvp = ['Then on Weekends;', 'Midnight to Midnight.'];
  }
  // Salem (2026-12-27): a dot by the WoE lines, dark gray, bright gold while WoE is on. Athena's has none until its War of Emperium
  // opens (Chapter 2, Episode 1): then take its id out of the line below so it shows there too.
  const woeDot = world.id !== 'odin'; // ~~world.id !== 'odin'~~ -> true once Athena's War of Emperium is open
  return (
    <div className={`mb-3 flex justify-between gap-3 ${w?.active ? 'font-bold' : 'text-amber-200/80'}`} style={{ ...fs(12), ...(w?.active ? { color: WOE_LIVE_TEXT } : {}) }} data-umiro-world-woe={world.id}>
      {/* Salem (2026-12-28, CC.1): no gap inside a group (the WoE lines, the PvP lines), like Athena's groups: margin 0 on every line. */}
      <div data-umiro-woe-group={world.id}>{woe.map((line, i) => <p key={i} className={wideRow && (line.startsWith('WoE: Tuesdays') || line.startsWith('WoE- Becomes') || line.startsWith('During: Ch')) ? 'whitespace-nowrap' : ''} style={{ margin: 0 }}>{i === 0 && woeDot && <span className="mr-1 inline-block rounded-full align-middle" style={{ ...icon(10), background: w?.active ? GREEN_DOT : DARK_DOT }} data-umiro-woe-dot={w?.active ? 'on' : 'off'} />}{line}</p>)}</div>
      {p && (
        <div className="flex-none text-right" data-umiro-pvp={world.id} data-umiro-pvp-on={p.on ? 'yes' : 'no'}>
          {/* Salem (2026-12-28, DD): "PVP: Ch 2, Ep 16" and its dot on one line (~~"PVP Opens Ch 2, Ep 16"~~, which took two). */}
          <p className="whitespace-nowrap" style={{ margin: 0 }}><span style={PLATINUM_TEXT} data-umiro-pvp-head>{p.rule === 'locked' ? `PVP: ${shortStep(p.opensAt)}` : 'PVP:'}</span> <span className="ml-1 inline-block rounded-full align-middle" style={{ ...icon(10), background: p.on ? GREEN_DOT : BRIGHT }} /></p>
          {pvp.filter(Boolean).map((line, i) => <p key={i} className={p.rule === 'nightly' || p.rule === 'days' ? 'whitespace-nowrap' : ''} style={{ margin: 0 }}><span style={PLATINUM_TEXT} data-umiro-pvp-line>{line}</span></p>)}
        </div>
      )}
    </div>
  );
};

/** "Chapter 1, Episode 3" as two lines, each ending in a comma: "Chapter 1," and "Episode 3,". */
export const nameLines = (name: string): [string, string] => {
  const m = /^(.*?,)\s*(.+)$/.exec(name || '');
  return m ? [m[1], `${m[2]},`] : [`${name},`, ''];
};
/** F.3, F.4: Athena's Server's step on the left; its next two unlocks on the right (Salem's connections 1 to 5, README Part 9). */
const AthenaSteps = ({ world, fs, icon, episodeBox = null }: { world: WorldStatus; fs: Sizer; icon: Sizer; episodeBox?: React.ReactNode }) => {
  const players = world.unlocks?.players ?? null;
  const [first, second] = world.unlocks?.next ?? ATHENA_FIRST_STEPS;
  // The first unlock's words turn green once half its count is online (or it was reached); its dot only once the count is reached.
  const firstColor = first && (first.reached || (players ?? 0) >= first.need / 2) ? GREEN : DARK;
  const secondColor = second && first?.reached && (second.reached || (players ?? 0) >= second.need / 2) ? GREEN : DARK;
  // Salem (2026-12-28, D1, D2, 7C): "(18+only. Semi-Moderated-around: Chapter/&Episode Upgrades.)" is now the "18+" label's note
  // (UMIRO_AGE_NOTES.odin), and "Latest Chapter/Episode & Classes" moved down beside the second unlock, left of it.
  const stepLine = world.episode;
  const right: React.ReactNode[] = first ? [
    // Salem (2026-12-28, EE): "Chapter 1," and "Episode 3," on lines of their own (~~"Chapter 1, Episode" then "3,"~~).
    <span key="a" style={{ color: firstColor }} data-umiro-unlock={first.step} data-umiro-unlock-reached={first.reached ? 'yes' : 'no'}><Dot color={first.reached ? GREEN_DOT : DARK} icon={icon} />{nameLines(first.name)[0]}</span>,
    <span key="a2" style={{ color: firstColor }}>{nameLines(first.name)[1]}</span>,
    <span key="b" style={{ color: firstColor }}>unlocks at:</span>,
    <span key="c" style={{ color: firstColor }}>{first.need.toLocaleString()}ppl*<sup>2</sup></span>,
    '',
    ...(second ? [
      <span key="d" style={{ color: secondColor }} data-umiro-unlock={second.step}>{first.reached && <Dot color={second.reached ? GREEN_DOT : DARK} icon={icon} />}{nameLines(second.name)[0]}</span>,
      <span key="d2" style={{ color: secondColor }}>{nameLines(second.name)[1]}</span>,
      <span key="e" style={{ color: secondColor }}>unlocks at:</span>,
      <span key="f" style={{ color: secondColor }}>{second.need.toLocaleString()}ppl</span>,
    ] : []),
  ] : [];
  // Salem (2026-12-28): groups kept together on their own lines, no gaps inside them. Round 6 (D2): two rows: the step beside the first
  // unlock, then "Latest Chapter/Episode & Classes" (left) beside the second unlock (right). ~~One left group of five lines (the step,
  // "Latest ...", the 18+ lines) beside both unlocks~~.
  const line = { margin: 0 };
  const yellow = right.slice(0, 4);
  const blue = right.slice(5);
  return (
    // Both sides share the width, and the right side wraps (~~'minmax(0, 1fr) auto'~~ squeezed the left side at the bigger text).
    <div className="mb-1 grid gap-x-3 gap-y-4" style={{ gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)' }} data-umiro-athena-steps>
      <p className="min-w-0 break-words text-gray-300" style={{ ...fs(14), ...line }} data-umiro-athena-group="text">{stepLine}</p>
      <div className="min-w-0 break-words text-right" style={fs(12)} data-umiro-athena-group="first">{yellow.map((t, i) => <p key={i} style={line}>{t}</p>)}</div>
      {/* Salem (2026-12-28, A.7): ~~"Latest Chapter/Episode & Classes" on the left~~; the second unlock keeps its place on the right. */}
      {/* MiiiiniPatch (Salem, 2026-12-30, C): "Athena's episode:" moved here, the empty space under "Chapter 1, Episode 1" (the purple
          area of Salem's picture), from the bottom right of the card. The unlock lines on the right keep their place and alignment. */}
      <div className="min-w-0" data-umiro-athena-group="latest">{episodeBox}</div>
      {blue.length > 0 ? <div className="min-w-0 break-words text-right" style={fs(12)} data-umiro-athena-group="second">{blue.map((t, i) => <p key={i} style={line}>{t}</p>)}</div> : <span />}
    </div>
  );
};

/** Note 4: under Athena's note, "*²=100ppl online at once." and, from half the count up, how many are on now. */
// Salem (2026-12-28, MiniPatchOneMore): in the window's small print at the bottom, the same size as the lines there (~~under Athena's
// note, where it didn't fit~~).
const AthenaCount = ({ world, fs, icon, small = false }: { world: WorldStatus; fs: Sizer; icon: Sizer; small?: boolean }) => {
  const players = world.unlocks?.players ?? 0;
  const first = (world.unlocks?.next ?? ATHENA_FIRST_STEPS)[0];
  if (!first) return null;
  const need = first.need.toLocaleString();
  const mark = <>*<sup>2</sup>={need}ppl online at once</>;
  if (first.reached || players >= first.need) {
    return <p className={small ? 'mt-2 text-xs' : 'mt-1'} style={{ ...(small ? {} : fs(12)), color: GREEN }} data-umiro-athena-count="reached"><Dot color={GREEN_DOT} icon={icon} />{mark} = {players.toLocaleString()} out of {need} logged on now at once.</p>;
  }
  if (players >= first.need / 2) {
    return <p className={small ? 'mt-2 text-xs' : 'mt-1'} style={{ ...(small ? {} : fs(12)), color: BRIGHT }} data-umiro-athena-count="half">{mark} = <span style={{ color: GREEN }}>{players.toLocaleString()} out of {need}</span> logged on now at once.</p>;
  }
  return <p className={small ? 'mt-2 text-xs text-gray-500' : 'mt-1'} style={small ? {} : { ...fs(12), color: DARK }} data-umiro-athena-count="below">{mark}.</p>;
};

// Athena's Server for the signed-in member (Salem, 2026-12-27): play an earlier episode (the list shows once Episode 2 is open, newest
// first), and the revive for a character that died on the last episode: 100 Union Tokens, then 10 more each time (the portal says
// what this member's next revive costs). The game reads the episode choice at the next login.
export const UMIRO_REVIVE_TOKENS = 100;
/** Why a character stayed on the other Athena's server when its member picked an episode (the umiRO portal's moveAthenaChars). */
export const UMIRO_STAYED_WHY: Record<string, string> = {
  dead: 'it died on the last episode; revive it first', 'guild leader': 'it leads a guild', 'party leader': 'it leads a party',
  'name taken': 'its name is taken on the other server', 'no free slot': 'no free character slot there',
};
// AAA (Salem, 2026-12-27): War of Emperium while it's live is gold, never red ("red font makes it seem like errors are going on. WoE is
// a wonderful thing"). The words take the gold of the signed-in name; the box takes umiRadio's gold (.uhub-radio-gold in index.css:
// #8a5a00, #c99700, #ffd84d, #fff3b0, #f5c400, #b07d00), a shade or two lighter, and see-through so the gold words stay readable.
export const WOE_LIVE_TEXT = '#fcd34d';
export const WOE_LIVE_BOX: React.CSSProperties = {
  backgroundImage: 'linear-gradient(45deg, rgba(167,116,0,.30) 0%, rgba(220,176,0,.26) 22%, rgba(255,226,122,.22) 48%, rgba(255,247,200,.18) 62%, rgba(255,214,51,.24) 80%, rgba(201,154,26,.30) 100%)',
  border: '1px solid #ffd633', color: WOE_LIVE_TEXT,
};
const AthenaPicker = ({ athena, fs, onChanged, count = null }: { athena: AthenaForMember; fs: Sizer; onChanged: () => void; count?: React.ReactNode }) => {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [sure, setSure] = useState<number | null>(null);
  const post = async (path: string, body: object) => {
    setBusy(true);
    try {
      const res = await fetch(path, { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const answer = await readJson<{ ok?: boolean; error?: string; name?: string; tokensLeft?: number }>(res);
      return { ok: res.ok && Boolean(answer?.ok), answer };
    } catch { return { ok: false, answer: { error: "The umiRO server isn't answering right now." } }; } finally { setBusy(false); }
  };
  const pick = async (step: number) => {
    const { ok, answer } = await post('/umiro/api/athena/episode', { step });
    const a = answer as { name?: string; error?: string; moved?: { name: string }[]; stayed?: { name: string; why: string; opensAt?: string }[] } | null;
    let text = ok ? `You'll play ${a?.name} on Athena's Server from your next login.` : a?.error ?? 'That didn\'t work.';
    // Salem (2026-12-28): characters go with the member between Athena's two servers; one whose class came later stays behind.
    if (ok && a?.moved?.length) text += ` ${a.moved.map(m => m.name).join(', ')} came along.`;
    if (ok && a?.stayed?.length) text += ' ' + a.stayed.map(x => (x.why === 'class' ? `${x.name} stayed behind: its class opens at ${x.opensAt}. You can make a new character for this episode.` : `${x.name} stayed behind (${UMIRO_STAYED_WHY[x.why] ?? x.why}).`)).join(' ');
    setMessage(text);
    if (ok) onChanged();
  };
  const revive = async (dead: AthenaDead) => {
    if (sure !== dead.charId) { setSure(dead.charId); return; }
    setSure(null);
    const { ok, answer } = await post('/umiro/api/athena/revive', { charId: dead.charId });
    setMessage(ok ? `${answer?.name} is back. ${answer?.tokensLeft ?? 0} Union Tokens left on your Athena's characters.` : answer?.error ?? 'That didn\'t work.');
    if (ok) onChanged();
  };
  // Salem (2026-12-28, OneeeMorePatchhh): every episode in the list, each one open or closed on its own switch (~~only the episodes
  // up to the world's step, "Play an earlier episode"~~). A closed one shows but can't be picked.
  const closedPick = athena.choice > 0 && athena.choiceOpen === false;
  if (!athena.dead.length && !count && !closedPick && !message) return null; // MiiiiniPatch: ~~!athena.steps.length && ...~~ (the episode list moved to AthenaEpisodeBox)
  return (
    <div style={fs(12)} data-umiro-athena-picker>
      <div className="flex flex-wrap items-start justify-between gap-x-3 lg:flex-nowrap" data-umiro-athena-count-row>
      <div className="min-w-0 lg:flex-1">{count}</div>
      {/* MiiiiniPatch (Salem, 2026-12-30, C): ~~the "Athena's episode:" list here, at the bottom right~~; it is under "Chapter 1, Episode 1" now (AthenaEpisodeBox). */}
      </div>
      {closedPick && <p className="mt-1 text-amber-200" data-umiro-athena-closed>The episode you picked is closed for now. Pick another one to play.</p>}
      {athena.dead.map(d => {
        const price = athena.revivePrice ?? UMIRO_REVIVE_TOKENS;
        return (
          <p key={d.charId} className="mt-1" style={{ color: '#fca5a5' }} data-umiro-athena-dead={d.charId}>
            {d.name}: unavailable, dead.{' '}
            <button type="button" disabled={busy} onClick={() => { void revive(d); }} className="rounded border border-red-300/60 px-2 py-0.5 font-bold" style={{ ...fs(12), background: 'transparent', color: '#fecaca' }} data-umiro-athena-revive={d.charId}>
              {sure === d.charId ? `Press again to pay ${price} Union Tokens` : `Revive? =${price}uniTokens`}
            </button>
            <span className="ml-1" style={{ color: DARK }}>
              {d.auctioned ? '(its belongings went to the Auctioneer)' : d.hoursLeft !== null ? `(${d.hoursLeft} hours left before its belongings go to the Auctioneer)` : '(play your other character meanwhile)'}
            </span>
          </p>
        );
      })}
      {message && <p className="mt-1 text-amber-200" role="status" data-umiro-athena-message>{message}</p>}
    </div>
  );
};

/** MiiiiniPatch (Salem, 2026-12-30, C): "Athena's episode:" and its list, in the space under "Chapter 1, Episode 1" (AthenaSteps). */
const AthenaEpisodeBox = ({ athena, fs, onChanged }: { athena: AthenaForMember; fs: Sizer; onChanged: () => void }) => {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // MinorPatchUpdate (Salem, 2026-12-31, A.1): the box shows only while more than one of Athena's episodes is open (~~whenever the list
  // had any episode~~), or while the member's own pick is closed, so they can move. With one open, Play goes to it and there is nothing to pick.
  const openSteps = athena.steps.filter(x => x.open !== false);
  const pickClosed = athena.choice > 0 && athena.choiceOpen === false;
  if (!athena.steps.length || (openSteps.length < 2 && !pickClosed)) return null;
  const pick = async (step: number) => {
    setBusy(true);
    let ok = false;
    let a: { name?: string; error?: string; moved?: { name: string }[]; stayed?: { name: string; why: string; opensAt?: string }[] } | null = null;
    try {
      const res = await fetch('/umiro/api/athena/episode', { method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ step }) });
      a = await readJson(res);
      ok = res.ok && Boolean((a as { ok?: boolean } | null)?.ok);
    } catch { a = { error: "The umiRO server isn't answering right now." }; } finally { setBusy(false); }
    let text = ok ? `You'll play ${a?.name} on Athena's Server from your next login.` : a?.error ?? 'That didn\'t work.';
    // Salem (2026-12-28): characters go with the member between Athena's two servers; one whose class came later stays behind.
    if (ok && a?.moved?.length) text += ` ${a.moved.map(m => m.name).join(', ')} came along.`;
    if (ok && a?.stayed?.length) text += ' ' + a.stayed.map(x => (x.why === 'class' ? `${x.name} stayed behind: its class opens at ${x.opensAt}. You can make a new character for this episode.` : `${x.name} stayed behind (${UMIRO_STAYED_WHY[x.why] ?? x.why}).`)).join(' ');
    setMessage(text);
    if (ok) onChanged();
  };
  return (
    <div style={fs(12)}>
      <label className="flex flex-col items-start gap-1 text-left text-gray-300" data-umiro-athena-episode-box>
        <span>Athena's episode:</span>
        <select value={athena.choice} disabled={busy} onChange={e => { void pick(Number(e.target.value)); }}
          className="rounded border border-white/20 bg-[#0b1220] px-2 py-1 text-white" style={{ ...fs(12), maxWidth: '100%', width: '14em' }} data-umiro-athena-episode>
          {/* A.2: the default (0) is the newest open episode; a member who picks another plays that one when they press Play. */}
          <option value={0}>The newest open episode</option>
          {athena.steps.map(x => (
            <option key={x.step} value={x.step} disabled={x.open === false && x.step !== athena.choice} data-umiro-athena-step={x.step} data-umiro-athena-open={x.open === false ? 'no' : 'yes'}>
              {x.name}{x.open === false ? ' (closed for now)' : ''}
            </option>
          ))}
        </select>
      </label>
      {message && <p className="mt-1 text-amber-200" role="status" data-umiro-athena-message>{message}</p>}
    </div>
  );
};

function useTextScale() {
  const pick = () => (typeof window !== 'undefined' && window.innerWidth >= 1024 ? UMIRO_TEXT_SCALE.computer : UMIRO_TEXT_SCALE.phone);
  const [scale, setScale] = useState(pick);
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.innerWidth >= 1500);
  useEffect(() => {
    const onResize = () => { setScale(pick()); setWide(window.innerWidth >= 1500); };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return { scale, wide };
}

const UmiroGame = ({ onClose, isSignedIn, onAuth }: { onClose: () => void; isSignedIn: boolean; onAuth?: (mode: 'login' | 'signup') => void }) => {
  const [status, setStatus] = useState<StatusAnswer | null>(null);
  const [statusFailed, setStatusFailed] = useState(false);
  const [account, setAccount] = useState<AccountAnswer | null>(null);
  const [accountState, setAccountState] = useState<'loading' | 'signed-out' | 'ready' | 'blocked' | 'error'>('loading');
  const [playing, setPlaying] = useState<PlayId | null>(null);
  const [infoOpen, setInfoOpen] = useState<WorldId | null>(null); // Salem: the white "i" shows that world's War of Emperium
  // ~~showPasswordForm, password, password2, sex, saving, formMessage~~ (rounds 1 to 151: a separate game password form).
  // Phones (round 152, Salem: "works for mobile aswell very well"): full screen only where the browser offers it (not iPhones).
  const canFullScreen = typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);
  const frameRef = React.useRef<HTMLIFrameElement | null>(null);
  // 22.082: while a unionTokens pack is in the checkout panel, the window sits just under it; it comes back on top when the panel closes.
  const [behindCheckout, setBehindCheckout] = useState(false);
  const offeredTokens = useRef(false);
  useEffect(() => { if (behindCheckout) offeredTokens.current = true; }, [behindCheckout]);
  useEffect(() => {
    const back = () => setBehindCheckout(false);
    const paid = () => offeredTokens.current && showUhubToast('Thank you! Your unionTokens show up in umiRO once the payment is confirmed (usually within a minute).', { tone: 'black', ms: 7000 });
    window.addEventListener(CHECKOUT_CLOSED_EVENT, back);
    window.addEventListener(ORDER_PLACED_EVENT, paid);
    return () => { window.removeEventListener(CHECKOUT_CLOSED_EVENT, back); window.removeEventListener(ORDER_PLACED_EVENT, paid); };
  }, []);
  const { scale, wide } = useTextScale();
  /** A font size: the old size in pixels times the window's scale (D). */
  const fs = (px: number): React.CSSProperties => ({ fontSize: `${px * scale}px`, lineHeight: 1.3 });
  const icon = (px: number): React.CSSProperties => ({ width: `${px * scale}px`, height: `${px * scale}px` });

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
      else if (data.type === 'umiro:world' && (data.world === 'odin' || data.world === 'loki' || data.world === 'salem')) setPlaying(data.world === 'odin' && account?.athena?.world === 'odinre' ? 'odinre' : data.world);
      else if (data.type === 'umiro:buy-tokens' && Number.isInteger(data.tokens) && data.tokens > 0 && data.tokens <= 10_000) {
        // 22.082 (Salem 2026-12-30): "if they dont have enough unionTokens, the woocommerce sidebar pops up offering the unionToken pack" (the
        // next pack size up: 3 → 5, 8 → 10, 21 → 25, 90 → 100). The window steps behind the checkout panel until it closes; full screen ends
        // first, since nothing can show over a full-screen game.
        if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
        void offerUnionTokens(data.tokens).then(offer => {
          if (!offer) { showUhubToast('No unionToken pack is for sale right now. Please try again later.', { tone: 'orange', ms: 6000 }); return; }
          setBehindCheckout(true);
          showUhubToast(`You need ${data.tokens} more unionToken${data.tokens === 1 ? '' : 's'}. The ${offer.pack.tokens}-token pack${offer.quantity > 1 ? ` × ${offer.quantity}` : ''} is in the checkout on the right.`, { tone: 'orange', ms: 7000 });
        }).catch(() => showUhubToast('The unionToken packs could not be read. Please try again.', { tone: 'orange', ms: 6000 }));
      }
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
  // aRO and ScholahRO (2026-12-31): only in the list the portal sends user ids 1 and 3, so nobody else ever sees their buttons.
  const copyStatus = (id: UmiroCopyId) => status?.worlds?.find(world => (world.id as string) === id) ?? null;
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
    <div className={`fixed inset-0 ${behindCheckout ? 'z-[2147482000]' : 'z-[2147483647]'} flex items-center justify-center bg-black/80 ${playing ? 'p-0 sm:p-4' : 'p-2 sm:p-4'}`} data-umiro-window data-umiro-behind-checkout={behindCheckout ? 'yes' : 'no'}>
      {/* On a phone the game fills the whole screen (100dvh: the height left by the phone's own address bar). */}
      <div className={`relative ${behindCheckout ? 'z-[2147482000]' : 'z-[2147483647]'} flex w-full flex-col border border-white/10 bg-[#0b0b0f] shadow-2xl shadow-amber-500/20 ${playing ? 'box-border h-[100dvh] max-w-none rounded-none border-0 p-1 sm:h-[96vh] sm:border sm:max-w-[1280px] sm:rounded-2xl sm:p-2' : 'max-h-[94dvh] overflow-y-auto rounded-2xl p-3 sm:p-4'}`} style={playing ? undefined : { maxWidth: scale >= UMIRO_TEXT_SCALE.computer ? 'min(1800px, 98vw)' : '980px' }} data-umiro-playing={playing ?? ''}>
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
            {/* Salem (2026-12-28, CC.5): the small umiRO sits over the two swords, on the top row with the X (far right); the title sits
                right beside the swords on the row under it. ~~The small umiRO above the title, both to the right of the swords.~~ */}
            <div className="mb-4 grid items-center gap-x-3 pr-10" style={{ gridTemplateColumns: 'auto minmax(0, 1fr)' }} data-umiro-top>
              {/* Salem (A): umiRO is always written umiRO ("umi" for uminion), never UMIRO, so this label is no longer in capitals. */}
              <p className="m-0 justify-self-center tracking-[0.12em] text-amber-400" style={{ ...fs(12), margin: 0 }} data-umiro-top-label>umiRO</p>
              <span />
              <Swords className="shrink-0 justify-self-center text-amber-400" style={icon(32)} aria-hidden data-umiro-top-swords />
              {/* Salem (2026-12-28, D9): a few pixels up, so its middle meets the swords' middle. */}
              <h2 className="font-black text-white" style={{ ...fs(24), margin: 0, position: 'relative', top: '-0.09em' }} data-umiro-top-title>umiRO · uminion.com's Private RagnarokOnline Server*</h2>
            </div>

            {/* Salem (2026-12-27): the War of Emperium box moved into each world's white "i" button. It still shows here while a war is on.
            <div className={...} data-umiro-woe=...><span className="font-bold">War of Emperium:</span> {woeLine}</div> */}
            {anyWoeLive && (
              <div className="mb-4 rounded-xl p-3" style={{ ...fs(14), ...WOE_LIVE_BOX }} data-umiro-woe="live">
                <span className="font-bold">War of Emperium:</span> {woeLine}
              </div>
            )}

            <div className="mb-4" data-umiro-grid>
              {/* Three cards side by side where they fit at the bigger text; one under the other otherwise. */}
              {scale < UMIRO_TEXT_SCALE.computer && (
                <div className="mb-3 rounded-xl border border-white/10 bg-[#111827] p-3 text-center" data-umiro-pick>
                  <h3 className="font-black text-white" style={fs(20)}>{UMIRO_PICK_LINE}</h3>
                </div>
              )}
              <div className={`grid gap-3 ${wide ? 'grid-cols-3' : scale < UMIRO_TEXT_SCALE.computer ? 'sm:grid-cols-3' : 'grid-cols-1'}`}>
              {worlds.map(world => (
                <div key={world.id} className="flex flex-col rounded-xl border border-white/10 bg-[#111827] p-3" data-umiro-world={world.id}>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <h3 className="font-black text-white" style={fs(20)}>{scale < UMIRO_TEXT_SCALE.computer && <span className="mr-2 text-amber-300" data-umiro-world-number>{UMIRO_WORLD_NUMBER[world.id]}</span>}{shown(world.id)}</h3>
                    <span className="relative flex shrink-0 items-center gap-2">
                      <AgeNote world={world.id} fs={fs} />
                      <span className={`flex items-center gap-1 ${world.online ? 'text-green-300' : 'text-gray-400'}`} style={fs(12)}>
                        <span className={`inline-block rounded-full ${world.online ? 'bg-green-400' : 'bg-gray-500'}`} style={icon(10)} />
                        {/* ~~`Online${world.players !== null ? ` · ${world.players} playing` : ''}`~~ Salem (2026-12-27): the player count comes back once people are playing. */}
                        {statusFailed && !status ? 'Checking…' : world.online ? 'Online' : 'Offline'}
                      </span>
                      {/* Salem (C): no background behind the "i", like the window's X. Salem (2026-12-28): one circle only, the one drawn
                          round the "i" itself; the button's own ring is gone ("the outside one should be transparent"). */}
                      <button type="button" onClick={() => setInfoOpen(open => (open === world.id ? null : world.id))} aria-expanded={infoOpen === world.id} aria-label={`War of Emperium on ${shown(world.id)}`} title="War of Emperium"
                        className="flex items-center justify-center rounded-full border-0 p-0 text-white shadow-none hover:text-amber-300"
                        style={{ ...icon(24), background: 'transparent', backgroundColor: 'transparent', boxShadow: 'none', border: '0 solid transparent' }} data-umiro-info={world.id}>
                        <Info style={icon(16)} />
                      </button>
                    </span>
                  </div>
                  {infoOpen === world.id && (
                    <div className={`mb-2 rounded-lg border p-2 ${world.woe?.active ? '' : 'border-amber-400/30 bg-amber-500/10 text-amber-100'}`} style={{ ...fs(12), ...(world.woe?.active ? WOE_LIVE_BOX : {}) }} data-umiro-woe={world.woe?.active ? 'live' : 'scheduled'} data-umiro-woe-for={world.id}>
                      <span className="font-bold">War of Emperium:</span> {woeInfo(world)}
                      {world.id === 'salem' && <p className="mt-1" data-umiro-info-extra>{UMIRO_SALEM_INFO_EXTRA}</p>}
                      {world.id === 'odin' && <p className="mt-1" data-umiro-info-extra><More text={UMIRO_ATHENA_INFO_EXTRA} /></p>}
                    </div>
                  )}
                  {world.id === 'odin'
                    ? <AthenaSteps world={world} fs={fs} icon={icon} episodeBox={account?.athena ? <AthenaEpisodeBox athena={account.athena} fs={fs} onChanged={() => { void loadAccount(); }} /> : null} />
                    : <p className="text-gray-300" style={fs(14)} data-umiro-about={world.id}><More text={world.id === 'salem' && scale >= UMIRO_TEXT_SCALE.computer ? UMIRO_SALEM_ABOUT_COMPUTER : UMIRO_WORLD_ABOUT[world.id]} /></p>}
                  <p className="text-gray-400" style={fs(12)} data-umiro-rates={world.id}><RatesLine text={UMIRO_WORLD_RATES[world.id]} /></p>
                  <WoePvpRow world={world} fs={fs} icon={icon} woeFor={woeFor} wideRow={scale >= UMIRO_TEXT_SCALE.computer} />
                  {world.id === 'salem' && <StartHere fs={fs} />}
                  <button
                    type="button"
                    disabled={!canPlay || !world.online}
                    onClick={() => setPlaying(world.id === 'odin' && account?.athena?.world === 'odinre' ? 'odinre' : world.id)}
                    className="w-full rounded-md px-3 py-2 font-bold disabled:cursor-not-allowed disabled:opacity-50"
                    style={{ ...PLAY_BUTTON_STYLE[world.id].button, ...fs(14) }}
                    data-umiro-play={world.id}
                  >
                    <span style={PLAY_BUTTON_STYLE[world.id].text}>Play on {shown(world.id)}</span>
                  </button>
                  <p className="mt-2 text-gray-400" style={fs(12)} data-umiro-note={world.id}>
                    {/* Salem (2026-12-28, D4): ~~[<span data-umiro-recommended>It's Recommended to Start Here</span>:]~~ in Salem's note; the
                        yellow label over Salem's Play button says it now (StartHere). */}
                    {world.id === 'salem'
                      ? UMIRO_WORLD_NOTES.salem.short
                      : <More text={UMIRO_WORLD_NOTES[world.id]} />}
                  </p>
                  {/* Salem (2026-12-28, CC): the episode dropdown on the right of the "*2=100ppl online at once." row (~~below it~~). */}
                  {/* MiniPatchOneMore: the count moved to the small print at the bottom; the dropdown keeps its place on the right. */}
                  {world.id === 'odin' && account?.athena && <AthenaPicker athena={account.athena} fs={fs} onChanged={() => { void loadAccount(); }} />}
                  {/* aRO under Loki's card, ScholahRO under Salem's (Salem, 2026-12-31: the empty space at the bottom of each card). */}
                  <CopyPlay copy={UMIRO_COPY_UNDER[world.id]} status={copyStatus} canPlay={canPlay} fs={fs} onPlay={setPlaying} />
                </div>
              ))}
              </div>
            </div>

            {/* MinorPatchUpdate (Salem, 2026-12-31, E): signed in, the sign-in note moves into the small print under the devices line (SignedInNote);
                signed out, this box stays as it was, at this size. */}
            {accountState !== 'ready' && <div className="rounded-xl border border-white/10 bg-[#111827] p-3 text-gray-200" style={fs(14)} data-umiro-account={accountState}>
              {accountState === 'loading' && <p>Checking your umiRO account…</p>}
              {accountState === 'signed-out' && (
                <div className="flex flex-wrap items-center gap-2" data-umiro-signed-out>
                  {/* Salem (2026-12-27): Log In and Sign Up right here, as bright as the Play buttons; they go once you're logged in.
                      Salem (2026-12-28, A.10): the buttons on the left, then the words. ~~words first, buttons on the right~~ */}
                  {onAuth && <>
                    <Button type="button" onClick={() => onAuth('login')} className="h-auto bg-amber-500 font-bold text-black hover:bg-amber-400" style={fs(14)} data-umiro-auth="login">Log In</Button>
                    <Button type="button" onClick={() => onAuth('signup')} className="h-auto bg-amber-500 font-bold text-black hover:bg-amber-400" style={fs(14)} data-umiro-auth="signup">Sign Up</Button>
                  </>}
                  <p className="min-w-0 flex-1" data-umiro-signed-out-text>{UMIRO_SIGNED_OUT_TEXT}</p>
                </div>
              )}
              {accountState === 'blocked' && <p>This Uminion account can't use umiRO.</p>}
              {accountState === 'error' && (
                <p>The umiRO server isn't answering right now. <button type="button" className="border-0 bg-transparent p-0 underline text-amber-300" onClick={() => { setAccountState('loading'); void loadAccount(); }}>Try again</button></p>
              )}
            </div>}

            <p className="mt-3 text-xs text-gray-500" data-umiro-devices>Plays on computers and phones. On a phone, turn it sideways for the most room: on-screen controls (a joystick to walk, an attack button and your skill bar) appear the first time you touch the game. The first visit downloads the game's pictures and maps.</p>
            {accountState === 'ready' && account && (
              // E: the same size and colour as the devices line above it (~~bigger, in its own box above that line~~).
              <p className="mt-2 text-xs text-gray-500" data-umiro-account="ready" data-umiro-login="uminion">
                You're signed in{account.member ? <> as <span className="font-bold" data-umiro-username>{account.member}</span></> : null}, so the
                game logs you in with your <span className="font-bold">Uminion account</span>: press Login on the game's login box. There is no
                separate game password: signing up on Uminion is all it takes. Your game account is made the first time you log in{account.gameUsername && account.gameUsername !== account.member ? <> (in the game it is called <span className="font-bold">{account.gameUsername}</span>)</> : null}.
                {account.locked && <span className="ml-2 text-red-300">(locked by a Game Master)</span>}
              </p>
            )}
            {worlds.filter(x => x.id === 'odin').map(x => <AthenaCount key="count" world={x} fs={fs} icon={icon} small />)}
            <p className="mt-2 text-xs text-gray-500" data-umiro-fan-note>*This is a Fan Server, filled with customization; &amp; no association tied to iRO nor Gravity.</p>
          </>
        )}
      </div>
    </div>
  );
};

export default UmiroGame;
