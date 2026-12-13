// UmiMatch#22 shared pieces (Quest 62, 2026-12-12; README section 17). Everything UmiMatch on the page lives in this folder:
//   UmiMatchView.tsx         the window (sign-up, Discover, Matches, Messages, Reports for top admins); loaded only when opened
//   UmiMatchSettings.tsx     the Settings screen (photos, bio, gender, interested in, distance, city)
//   UmiMatchLocationMap.tsx  the map for choosing a city (Leaflet, loaded only when the map opens)
//   umimatch-shared.ts       this file: types, the API helper and the rules text
// The server side is uhub-api/server/umimatch.ts (+ umimatch-rules.ts). Leaving UmiMatch is in the uHub Settings window
// (MainUhubFeatureV001ForSettingsView.tsx, "remove account").
import { pictureAsset } from '../../lib/picture-assets';

export interface UmiCard {
  id: number;
  username: string;
  profile_image_url: string | null;
  profile: { bio: string; city: string; gender: string; photos: string[] };
  distance: number | null;
}

export interface UmiMatch extends UmiCard {
  lastMessage: { content: string; mine: boolean; created_at: string } | null;
  unread: number;
}

export interface UmiMessage { id: number; sender_id: number; receiver_id: number; content: string; created_at: string; read_at: string | null }

export type PhotoSlot = 'image1' | 'image2' | 'image3' | 'image4' | 'image5';
export const PHOTO_SLOTS: PhotoSlot[] = ['image1', 'image2', 'image3', 'image4', 'image5'];

export interface OwnProfile {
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
}

export const GENDERS = ['Male', 'Female', 'EveryoneElse'];
export const INTERESTS = ['Male', 'Female', 'EveryoneElse', 'Everyone'];
export const REPORT_REASONS: [string, string][] = [
  ['fake', 'Fake profile or pretending to be someone else'],
  ['harassment', 'Harassment, threats or hate'],
  ['inappropriate', 'Inappropriate photos or messages'],
  ['underage', 'May be under 18'],
  ['spam', 'Spam, selling or asking for money'],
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
  if (!response.ok) throw new Error((data && data.error) || `Something went wrong (${response.status}). Please try again.`);
  return data as T;
}
