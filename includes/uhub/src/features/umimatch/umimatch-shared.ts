// UmiMatch#22 shared pieces (Quest 62, 2026-12-12; README section 17). Everything UmiMatch on the page lives in this folder:
//   UmiMatchView.tsx         the window (sign-up, Discover, Matches, Messages, Reports for top admins); loaded only when opened
//   UmiMatchSettings.tsx     the Settings screen (photos, bio, gender, interested in, distance, city)
//   UmiMatchLocationMap.tsx  the map for choosing a city (Leaflet, loaded only when the map opens)
//   UmiMatchProfileView.tsx  a member's full profile (all photos, swipe between them, bio; X closes) and the swipe gestures (13.041)
//   umimatch-notify.ts       shows UmiMatch notifications anywhere on the page (always loaded, tiny; 13.041)
//   UmiMatchGames.tsx        tic-tac-toe between two matches (13.042)
//   UmiMatchVoice.tsx        record / play the 10-second voice hello (13.042)
//   umimatch-reactions.ts    the reactions list (13.042; how to add more: README section 17.1; admin uploads 13.043)
//   UmiMatchArt.tsx          Make Art Together, the shared drawing page (13.043)
//   umimatch-shared.ts       this file: types, the API helper and the rules text
// The server side is uhub-api/server/umimatch.ts (+ umimatch-rules.ts). Leaving UmiMatch is in the uHub Settings window
// (MainUhubFeatureV001ForSettingsView.tsx, "remove account").
import { noteBanAnswer } from '@/lib/ban-status';
import { pictureAsset } from '../../lib/picture-assets';

export interface UmiCard {
  id: number;
  username: string;
  profile_image_url: string | null;
  profile: {
    bio: string; city: string; gender: string; photos: string[];
    // 13.042
    prompts?: Prompt[]; interests?: string[]; intention?: string; hasVoice?: boolean;
  };
  distance: number | null;
  /** 13.041: this person is Supah-Interested in you (their card comes first, with a badge). */
  supah?: boolean;
  /** 13.042: they swiped down on you (a game invite). */
  gameInvite?: boolean;
  /** 13.042: they liked one of YOUR answers and wrote a note. */
  likedAnswer?: { question: string; answer: string; note: string } | null;
  /** 13.043: they liked one of YOUR photos (note may be empty). */
  likedPhoto?: { photo: string; index: number; note: string } | null;
  /** 13.043: they sent you a voice note; you hear it after you like them back. */
  voiceNote?: boolean;
}

export interface Prompt { q: string; a: string }
export interface PairInfo { gameMatch: boolean; chatLocked: boolean; playSeconds: number; unlockSeconds: number }

export interface UmiMatch extends UmiCard {
  lastMessage: { content: string; mine: boolean; created_at: string } | null;
  unread: number;
  photoBacks?: boolean[];
  pair?: PairInfo;
}

// No read receipts (13.041): the server never sends when a message was read.
export interface UmiMessage {
  id: number; sender_id: number; receiver_id: number; content: string; created_at: string;
  scam_warning?: number; reactions?: { user_id: number; emoji: string }[];
}

export type PhotoSlot = 'image1' | 'image2' | 'image3' | 'image4' | 'image5';
export const PHOTO_SLOTS: PhotoSlot[] = ['image1', 'image2', 'image3', 'image4', 'image5'];

export interface OwnProfile {
  user_id?: number;
  is_enrolled?: number;
  adult_confirmed_at?: string | null;
  bio?: string | null;
  city?: string | null;
  gender?: string | null;
  interested_in?: string | null;
  max_distance?: number | null;
  priority_image?: PhotoSlot | null;
  area_lat?: number | null;
  area_lng?: number | null;
  image1?: string | null; image2?: string | null; image3?: string | null; image4?: string | null; image5?: string | null;
  photos?: string[];
  notify_opt_in?: number;
  notify_asked_at?: string | null;
  // 13.042
  prompts?: Prompt[];
  has_voice?: boolean;
  photo_backs?: string[];
  flip_counts?: Partial<Record<PhotoSlot, number>>;
  interest_tags?: string[];
  intention?: string | null;
  intention_filter?: string[];
  search_mode?: 'radius' | 'shape';
  search_shape?: [number, number][] | null;
  region?: string | null;
  hide_town?: number;
  hide_marker?: number;
  onscreen_keys?: number;
  undiscoverable?: number; // 13.050: 1 = taking a break (Settings)
}

export const INTENTIONS: [string, string][] = [['dating', 'Dating'], ['friends', 'Friends'], ['long-term', 'Long-term']];
export const intentionLabel = (value?: string | null) => INTENTIONS.find(([v]) => v === value)?.[1] || '';
/** Ideas for prompts (members can also write their own question). */
export const PROMPT_IDEAS = [
  'My most irrational fear', 'The way to win me over is', 'A shower thought I recently had', 'My simple pleasures',
  "I'll fall for you if", 'Two truths and a lie', 'My go-to karaoke song', 'The best snack ever made is', 'A hill I will die on',
  'Typical Sunday', 'I geek out on', 'Unusual skills', 'Green flags I look for', 'The last thing that made me laugh out loud',
];
export const SUPAH_PER_DAY = 3;
export const LIKE_NOTE_MAX = 500;
/** 13.043 (Salem): one voice note a day; it counts as a like. */
export const VOICE_NOTES_PER_DAY = 1;
/** Letters as people count them (an emoji is one). */
export const charCount = (text: string) => Array.from(text).length;

export const GENDERS = ['Male', 'Female', 'EveryoneElse'];
export const INTERESTS = ['Male', 'Female', 'EveryoneElse', 'Everyone'];
export const REPORT_REASONS: [string, string][] = [
  ['fake', 'Fake profile or pretending to be someone else'],
  ['harassment', 'Harassment, threats or hate'],
  ['inappropriate', 'Inappropriate photos or messages'],
  ['underage', 'May be under 18'],
  ['spam', 'Spam or selling'],
  ['scam', 'Scam: asking for money, gift cards or to move to another app'],
  ['other', 'Something else'],
];

// The short rules shown before signing up (Salem can change the wording here; the server only checks both boxes were ticked).
export const UMIMATCH_RULES = [
  'UmiMatch is only for adults: you must be 18 or older.',
  'Be yourself: real photos of you, no pretending to be someone else.',
  'Be kind: no harassment, threats, hate, nudity, selling or asking for money.',
  'Stay safe: meet in public places, tell a friend, and never send money to a match.',
  'You can unmatch, block or report anyone at any time. Reports go to the Uminion admins.',
  'Your exact location is never saved or shown: only your city and a spot rounded to about 1–2 miles. Others see your city and a rough distance.',
];

const DEFAULT_PHOTO = '/defaultUminionUassets/defaultUminionUbadge.png';

/** The small on-screen copy of a member's photo (the original opens on click via data-original). */
export const photoOf = (card: Pick<UmiCard, 'profile' | 'profile_image_url'>, index = 0) =>
  pictureAsset(card.profile.photos[index] || card.profile_image_url || DEFAULT_PHOTO);

export const distanceLabel = (miles: number | null) =>
  miles === null ? '' : miles <= 1 ? 'less than 2 miles away' : `about ${miles} miles away`;

/** Calls the UmiMatch API. Throws with the server's own explanation, so screens can show what went wrong. */
export async function umiApi<T = any>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, ...rest } = init;
  const response = await fetch(`/api/umimatch/${path}`, {
    credentials: 'include',
    ...rest,
    ...(json !== undefined ? { method: rest.method || 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(json) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok && response.status === 403) noteBanAnswer(data); // 13.047: banned → the black-and-orange notice
  if (!response.ok) throw new Error((data && data.error) || `Something went wrong (${response.status}). Please try again.`);
  return data as T;
}
