// UmiMatch#22 rules (Quest 62, 2026-12-12, README 13.040 + section 17). Plain functions with no database, so tests can check them.
// The routes that use them are in ./umimatch.ts; the screens are in includes/uhub/src/features/umimatch/.

export const GENDERS = ['Male', 'Female', 'EveryoneElse'] as const;
export const INTERESTS = ['Male', 'Female', 'EveryoneElse', 'Everyone'] as const;
export const PHOTO_SLOTS = ['image1', 'image2', 'image3', 'image4', 'image5'] as const;
export type PhotoSlot = typeof PHOTO_SLOTS[number];
export const REPORT_REASONS = ['fake', 'harassment', 'inappropriate', 'underage', 'spam', 'scam', 'other', 'voice'] as const; // 'scam' added 13.042; 'voice' (a reported voice note) 13.043

/** A skipped person shows up in Discover again after this many days. */
export const SKIP_COMES_BACK_DAYS = 30;
// "Undo" brings back only the previous person (Salem, 13.041; it was "any swipe from the last 10 minutes" in 13.040).
/** Swipe actions. 'super' = Supah-Interested: counts as a like and tells the other person (13.041).
 *  'game' = game invite (swipe down, 13.042): also counts as interest. Two game invites = a game match (chat opens after
 *  CHAT_UNLOCK_SECONDS of playing); a game invite + a like/Supah = an ordinary match. */
export const SWIPE_ACTIONS = ['like', 'skip', 'super', 'game'] as const;
export const isLikeAction = (action: string | null | undefined) => action === 'like' || action === 'super' || action === 'game';
/** Salem (13.042): 3 Supah-Interested per member in any 24 hours. */
export const SUPAH_PER_DAY = 3;
/** ~~Salem (13.042): PermaBan is switched off (button kept, greyed) until production shows the real visitor address is saved (Quest 66).~~
 *  (out of date) Salem (13.044, "this time; turn on permaban"): switched on. A mistaken ban is undone with "Lift ban". */
export const PERMABAN_ENABLED = true;
/** The one notification text for now (Salem, 13.041). Different texts per kind can come later. */
export const NOTIFY_TEXT = "There's ppl Chanting Yo Name Ovah-at: UmiMatch";
/** At most one notification per member per this many seconds, so a burst of likes or messages is one ping. */
export const NOTIFY_QUIET_SECONDS = 60;
/** Closed reports and left/removed members' copies are packed (gzip) once they are this many days old. */
export const PACK_AFTER_DAYS = 7;
export const MAX_DISTANCE_MILES = 300;
export const DISCOVER_PAGE_SIZE = 10;

// Location privacy (Quest 32): the exact spot clicked on the map is never stored. It is snapped to the centre of a grid square
// about 1.7 miles across, so everyone in the same square gets the same point. Snapping (not random noise) means saving many
// times can't be averaged back to the real spot. Other members only ever see the city name and a rounded distance.
const GRID_DEGREES = 0.025; // ~1.73 miles north-south

export function snapToArea(lat: unknown, lng: unknown): { lat: number; lng: number } | null {
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln) || Math.abs(la) > 85 || Math.abs(ln) > 180) return null;
  const snappedLat = (Math.floor(la / GRID_DEGREES) + 0.5) * GRID_DEGREES;
  // East-west squares get wider in degrees towards the poles so they stay ~1.7 miles across.
  const lngStep = GRID_DEGREES / Math.max(Math.cos((snappedLat * Math.PI) / 180), 0.2);
  const snappedLng = (Math.floor(ln / lngStep) + 0.5) * lngStep;
  return { lat: Number(snappedLat.toFixed(5)), lng: Number(snappedLng.toFixed(5)) };
}

export function distanceMiles(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** What other members are told: never closer than "under 2 miles", otherwise whole miles. */
export function roundedDistance(miles: number | null): number | null {
  if (miles === null || !Number.isFinite(miles)) return null;
  return miles < 2 ? 1 : Math.round(miles);
}

export const pickOne = <T extends readonly string[]>(value: unknown, allowed: T): T[number] | '' =>
  typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T[number]) : '';

/** One side wants the other: an empty choice or "Everyone" means anyone. */
const wants = (interestedIn: string | null | undefined, gender: string | null | undefined) =>
  !interestedIn || interestedIn === 'Everyone' || interestedIn === (gender || '');

/** Both people must fit what the other is looking for (Quest 33). */
export function mutualInterest(
  me: { gender?: string | null; interested_in?: string | null },
  them: { gender?: string | null; interested_in?: string | null },
): boolean {
  return wants(me.interested_in, them.gender) && wants(them.interested_in, me.gender);
}

export interface AreaProfile { area_lat?: number | null; area_lng?: number | null; max_distance?: number | null }
const areaOf = (p: AreaProfile) => (typeof p.area_lat === 'number' && typeof p.area_lng === 'number' ? { lat: p.area_lat, lng: p.area_lng } : null);

/** Miles between two members, or null if either hasn't chosen a city on the map yet. */
export function distanceBetween(me: AreaProfile, them: AreaProfile): number | null {
  const a = areaOf(me);
  const b = areaOf(them);
  return a && b ? distanceMiles(a, b) : null;
}

/** Within BOTH people's chosen distance. Unknown locations are allowed (they're shown after the nearby ones). */
export function withinDistance(me: AreaProfile, them: AreaProfile): boolean {
  const miles = distanceBetween(me, them);
  if (miles === null) return true;
  const limit = Math.min(clampDistance(me.max_distance), clampDistance(them.max_distance));
  return miles <= limit + 1; // +1: both points are grid centres, so allow the rounding
}

export function clampDistance(value: unknown): number {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, MAX_DISTANCE_MILES) : 100;
}

/** The member's photos in showing order: the chosen first photo, then the others in slot order. */
export function orderedPhotos(profile: Partial<Record<PhotoSlot | 'priority_image', string | null>> | null | undefined): string[] {
  if (!profile) return [];
  const first = pickOne(profile.priority_image, PHOTO_SLOTS);
  const slots = first ? [first, ...PHOTO_SLOTS.filter(slot => slot !== first)] : [...PHOTO_SLOTS];
  return slots.map(slot => profile[slot]).filter((url): url is string => typeof url === 'string' && url.length > 0);
}

/** Fisher–Yates shuffle (Discover shows people in a fresh random order each time). */
export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Discover order: people with a known distance (nearby) first, then people who haven't set a city, each group shuffled. */
export function discoverOrder<T extends { distance: number | null }>(cards: T[], random?: () => number): T[] {
  return [...shuffle(cards.filter(card => card.distance !== null), random), ...shuffle(cards.filter(card => card.distance === null), random)];
}

/** The photo slots in showing order (same order as orderedPhotos, but the slot names), e.g. for photo backs. */
export function orderedSlots(profile: Partial<Record<PhotoSlot | 'priority_image', string | null>> | null | undefined): PhotoSlot[] {
  if (!profile) return [];
  const first = pickOne(profile.priority_image, PHOTO_SLOTS);
  const slots = first ? [first, ...PHOTO_SLOTS.filter(slot => slot !== first)] : [...PHOTO_SLOTS];
  return slots.filter(slot => typeof profile[slot] === 'string' && (profile[slot] as string).length > 0);
}

// ---------- 13.042: profile extras (Salem) ----------
export const MAX_PROMPTS = 3;
export const PROMPT_QUESTION_MAX = 80;
export const PROMPT_ANSWER_MAX = 250;
/** A like on one prompt answer can carry a note of up to this many characters. */
export const LIKE_NOTE_MAX = 500;
export const PHOTO_BACK_MAX = 200;
export const INTEREST_TAGS = 3;
/** Each interest: an emoji and/or words, up to 15 characters (an emoji counts as one). */
export const INTEREST_TAG_MAX = 15;
export const INTENTIONS = ['dating', 'friends', 'long-term'] as const;

const parseJson = (value: unknown): unknown => {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return null; }
};
const chars = (text: string) => Array.from(text);
const cut = (text: unknown, max: number) => chars(String(text ?? '').replace(/\s+/g, ' ').trim()).slice(0, max).join('');

export interface Prompt { q: string; a: string }
/** Up to 3 prompts, each a question (80) and an answer (250); empty ones are dropped. */
export function cleanPrompts(value: unknown): Prompt[] {
  const list = parseJson(value);
  if (!Array.isArray(list)) return [];
  return list.map(item => ({ q: cut((item as Prompt)?.q, PROMPT_QUESTION_MAX), a: String((item as Prompt)?.a ?? '').trim().slice(0, PROMPT_ANSWER_MAX) }))
    .filter(p => p.q && p.a).slice(0, MAX_PROMPTS);
}
/** Up to 3 interests of up to 15 characters each. */
export function cleanTags(value: unknown): string[] {
  const list = parseJson(value);
  if (!Array.isArray(list)) return [];
  return list.map(tag => cut(tag, INTEREST_TAG_MAX)).filter(Boolean).slice(0, INTEREST_TAGS);
}
/** Which intentions a member wants to see (empty = everyone). */
export function cleanIntentionFilter(value: unknown): string[] {
  const list = parseJson(value);
  return Array.isArray(list) ? INTENTIONS.filter(i => list.includes(i)) : [];
}
/** Five photo-back texts (one per slot, in slot order). */
export function cleanBacks(value: unknown): string[] {
  const list = parseJson(value);
  return PHOTO_SLOTS.map((_, i) => (Array.isArray(list) ? String(list[i] ?? '').trim().slice(0, PHOTO_BACK_MAX) : ''));
}
export const readList = (value: unknown): any[] => { const list = parseJson(value); return Array.isArray(list) ? list : []; };

// ---------- 13.042: draw-your-own search area ----------
export const SHAPE_MAX_POINTS = 80;
/** A traced shape: 3–80 points, each [lat, lng] rounded to 3 decimals. Returns null if it isn't a usable shape. */
export function cleanShape(value: unknown): [number, number][] | null {
  const list = parseJson(value);
  if (!Array.isArray(list)) return null;
  let points = list.map(p => (Array.isArray(p) ? [Number(p[0]), Number(p[1])] : [NaN, NaN]))
    .filter(([la, ln]) => Number.isFinite(la) && Number.isFinite(ln) && Math.abs(la) <= 85 && Math.abs(ln) <= 180)
    .map(([la, ln]) => [Number(la.toFixed(3)), Number(ln.toFixed(3))] as [number, number]);
  if (points.length > SHAPE_MAX_POINTS) {
    const step = points.length / SHAPE_MAX_POINTS;
    points = Array.from({ length: SHAPE_MAX_POINTS }, (_, i) => points[Math.floor(i * step)]);
  }
  return points.length >= 3 ? points : null;
}
/** Ray casting: is the point inside the shape? */
export function pointInShape(point: { lat: number; lng: number }, shape: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const [yi, xi] = shape[i];
    const [yj, xj] = shape[j];
    if ((yi > point.lat) !== (yj > point.lat) && point.lng < ((xj - xi) * (point.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
export interface SearchProfile extends AreaProfile { search_mode?: string | null; search_shape?: string | null }
/** Does `other` fall inside what `searcher` asked for: their drawn shape, or their distance? Unknown spots are allowed. */
function fitsSearch(searcher: SearchProfile, other: SearchProfile): boolean {
  const spot = areaOf(other);
  if (!spot || !areaOf(searcher)) return true;
  const shape = searcher.search_mode === 'shape' ? cleanShape(searcher.search_shape) : null;
  if (shape) return pointInShape(spot, shape);
  return distanceMiles(areaOf(searcher)!, spot) <= clampDistance(searcher.max_distance) + 1;
}
/** Both people must be inside each other's search area (13.042: a drawn shape counts like a distance). */
export function withinSearchAreas(me: SearchProfile, them: SearchProfile): boolean {
  return fitsSearch(me, them) && fitsSearch(them, me);
}
/** My intention filter (empty = everyone; people who haven't chosen an intention are always shown). */
export function intentionFits(me: { intention_filter?: string | null }, them: { intention?: string | null }): boolean {
  const filter = cleanIntentionFilter(me.intention_filter);
  return !filter.length || !them.intention || filter.includes(them.intention);
}

// ---------- 13.042: scam-message shield ----------
const normalize = (text: string) => ` ${text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim()} `;
/** The warning words found in a message (whole words only, capitals and punctuation ignored). */
export function scamMatches(text: string, words: string[]): string[] {
  const hay = normalize(text);
  return words.filter(word => { const needle = normalize(word); return needle.trim() && hay.includes(needle); });
}
export const cleanScamWord = (word: unknown) => normalize(String(word ?? '')).trim().slice(0, 60);

// ---------- 13.042: reactions (README section 17 "Adding reactions") ----------
/** Keep in step with REACTIONS in includes/uhub/src/features/umimatch/umimatch-reactions.ts (a test checks both lists match). */
export const REACTION_KEYS = ['thumbsup', 'favorite', 'thumbsdown', 'mail', 'megaphone', 'memebox', 'lion', 'bison', 'mammoth', 'buffalo', 'paw', 'peace'] as const;

// ---------- 13.042: games ----------
/** Games two matches can play. Salem (13.043): the game is always picked at random (nobody chooses). 'art' = Make Art Together:
 *  a shared drawing page for ART_SECONDS, only once per match. More ideas: Quest 67. */
export const GAME_KINDS = ['tictactoe', 'art'] as const;
export type GameKind = typeof GAME_KINDS[number];
/** The games still open to a pair (Make Art Together only if they haven't done it yet). */
export const availableGames = (artDone: boolean): GameKind[] => GAME_KINDS.filter(kind => kind !== 'art' || !artDone);
export const pickGame = (artDone: boolean, random = Math.random): GameKind => { const list = availableGames(artDone); return list[Math.floor(random() * list.length)] || 'tictactoe'; };
/** The chat of a game match opens after this many seconds of playing together. */
export const CHAT_UNLOCK_SECONDS = 90;
/** A long pause between moves counts as at most this many seconds of playing (walking away doesn't count). */
export const PLAY_GAP_CAP_SECONDS = 20;
export const playSecondsAfterMove = (before: number, lastMoveAt: string | null | undefined, now = Date.now()) => {
  const last = lastMoveAt ? Date.parse(lastMoveAt) : NaN;
  const gap = Number.isFinite(last) ? Math.max(0, Math.min((now - last) / 1000, PLAY_GAP_CAP_SECONDS)) : 0;
  return Math.round(before + gap);
};

export interface TicTacToe { board: ('X' | 'O' | null)[]; x: number; o: number }
const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
export const newTicTacToe = (x: number, o: number): TicTacToe => ({ board: Array(9).fill(null), x, o });
/** 'X' / 'O' = that mark won, 'draw' = board full, null = still playing. */
export function ticTacToeResult(board: TicTacToe['board']): 'X' | 'O' | 'draw' | null {
  for (const [a, b, c] of LINES) if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
  return board.every(Boolean) ? 'draw' : null;
}
/** Plays one move for `userId`; returns the new state or an error text. */
export function ticTacToeMove(state: TicTacToe, userId: number, turnUserId: number | null, cell: unknown): TicTacToe | string {
  const index = Number(cell);
  if (userId !== turnUserId) return "It's not your turn.";
  if (!Number.isInteger(index) || index < 0 || index > 8) return 'Pick a square.';
  if (state.board[index]) return 'That square is taken.';
  if (ticTacToeResult(state.board)) return 'This game is over.';
  const board = state.board.slice();
  board[index] = userId === state.x ? 'X' : 'O';
  return { ...state, board };
}

// ---------- 13.042: voice hello ----------
export const VOICE_SECONDS = 10;
/** 10 seconds of recorded voice is far below this; anything bigger isn't a 10-second clip. */
export const VOICE_MAX_BYTES = 400 * 1024;
/** Recognises the recording formats browsers make (WebM/Ogg/MP4/M4A/WAV/MP3) by their first bytes. */
export function voiceFormat(head: Buffer): { ext: string; type: string } | null {
  if (head.length < 12) return null;
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return { ext: '.webm', type: 'audio/webm' };
  if (head.toString('latin1', 0, 4) === 'OggS') return { ext: '.ogg', type: 'audio/ogg' };
  if (head.toString('latin1', 4, 8) === 'ftyp') return { ext: '.m4a', type: 'audio/mp4' };
  if (head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WAVE') return { ext: '.wav', type: 'audio/wav' };
  if (head.toString('latin1', 0, 3) === 'ID3' || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)) return { ext: '.mp3', type: 'audio/mpeg' };
  return null;
}

// ---------- 13.043: Make Art Together (a shared drawing page) ----------
export const ART_SECONDS = 10 * 60;
/** The page is ART_WIDTH x ART_HEIGHT points (each screen scales it); every stroke is a list of points on it. */
export const ART_WIDTH = 1000;
export const ART_HEIGHT = 700;
export const ART_MAX_STROKE_POINTS = 300;
export const ART_MAX_STROKES = 1500;
export const ART_MAX_POINTS = 60000;
export const ART_COLORS = ['#ffffff', '#000000', '#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#8b5a2b'] as const;
export const ART_WIDTHS = [3, 8, 18] as const;
export interface ArtStroke { by: number; c: string; w: number; p: [number, number][] }
export interface ArtState { strokes: ArtStroke[]; endsAt: string; a: number; b: number }
export const newArt = (a: number, b: number, now = Date.now()): ArtState => ({ strokes: [], endsAt: new Date(now + ART_SECONDS * 1000).toISOString(), a, b });
export const artOver = (state: Pick<ArtState, 'endsAt'>, now = Date.now()) => Date.parse(state.endsAt) <= now;
/** Checks one stroke from `userId` and returns the new page, or an error text. */
export function artStroke(state: ArtState, userId: number, stroke: unknown, now = Date.now()): ArtState | string {
  if (artOver(state, now)) return "Time's up: this drawing is finished.";
  const raw = stroke as { c?: unknown; w?: unknown; p?: unknown } | null;
  const color = String(raw?.c ?? '');
  const width = Number(raw?.w);
  if (!(ART_COLORS as readonly string[]).includes(color)) return 'Pick one of the colours.';
  if (!(ART_WIDTHS as readonly number[]).includes(width)) return 'Pick one of the brush sizes.';
  if (!Array.isArray(raw?.p) || raw!.p.length < 1 || raw!.p.length > ART_MAX_STROKE_POINTS) return 'That line was too long. Lift and draw again.';
  const points = (raw!.p as unknown[]).map(pt => (Array.isArray(pt) ? [Math.round(Number(pt[0])), Math.round(Number(pt[1]))] : [NaN, NaN]) as [number, number]);
  if (points.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y) || x < 0 || y < 0 || x > ART_WIDTH || y > ART_HEIGHT)) return 'That line went off the page.';
  if (state.strokes.length >= ART_MAX_STROKES || state.strokes.reduce((n, s) => n + s.p.length, 0) + points.length > ART_MAX_POINTS) return 'The page is full.';
  return { ...state, strokes: [...state.strokes, { by: userId, c: color, w: width, p: points }] };
}

// ---------- 13.043: voice notes (one a day, sending one = a like; the other person hears it after they like back) ----------
export const VOICE_NOTES_PER_DAY = 1;
export const VOICE_NOTE_KEEP_DAYS = 7;

// ---------- 13.043: liking a photo, map fog ----------
export const LIKE_PHOTO_NOTE_MAX = 500;
/** Fog (Salem): a town stays misty until you've swiped through everyone there who can show up for you; newcomers bring it back.
 *  `people` = the town's members who could appear in your Discover; `swiped` = the ones you've already swiped. */
export const townCleared = (people: number[], swiped: Set<number>) => people.length > 0 && people.every(id => swiped.has(id));
