// UmiMatch#22 message reactions (13.042, Salem). README section 17.1 "UmiMatch reactions and emojis" explains how to grow this list.
//
// TWO WAYS TO ADD A REACTION
// A) No code (13.043, Salem): the UmiMatch admin (user 1) opens UmiMatch → Reports → reactionEmojisButton, picks a picture and a
//    name, and presses Add. The server makes a 96x96 WebP copy and offers it to everyone at once (key "c<number>"). "Stop offering"
//    hides it from the picker; it is never deleted, because old reactions point at it.
// B) Built into the code (two places, same key):
//   1. Add an entry below: `key` (short, lowercase, letters only), `label` (what screen readers say and the hover text), and
//      EITHER `image` (a picture under includes/uhub/public/EmojisForUminionWebsite/, use the .webp) OR `text` (an emoji/glyph).
//   2. Add the same `key` to REACTION_KEYS in uhub-api/server/umimatch-rules.ts (the server refuses keys it doesn't know).
//   A test (uhub-api/tests/umimatch.test.mjs) fails if the two lists don't match. Then rebuild uHub and the API.
//   Never remove or rename a key that is already used: old reactions in the database still point at it. To stop offering one,
//   add `hidden: true` (it still shows on old messages, but isn't in the picker).
import { useEffect, useState } from 'react';
import { umiApi } from './umimatch-shared';

export interface Reaction { key: string; label: string; image?: string; text?: string; hidden?: boolean; id?: number }

export const REACTIONS: Reaction[] = [
  { key: 'thumbsup', label: 'Thumbs up', image: '/EmojisForUminionWebsite/GreenEmoji002ThumbsUp.webp' },
  { key: 'favorite', label: 'Favorite', image: '/EmojisForUminionWebsite/GreenEmoji001ThumbsUpFavorites.webp' },
  { key: 'thumbsdown', label: 'Thumbs down', image: '/EmojisForUminionWebsite/GreenEmoji003ThumbsDown.webp' },
  { key: 'mail', label: 'You got mail', image: '/EmojisForUminionWebsite/GreenEmoji008YouGotMailicon.webp' },
  { key: 'megaphone', label: 'Megaphone', image: '/EmojisForUminionWebsite/GreenEmoji011BroadCastMegaphone.webp' },
  { key: 'memebox', label: 'MemeBox', image: '/EmojisForUminionWebsite/GreenEmoji009MemeBox.webp' },
  { key: 'lion', label: 'Lion', text: '𓃭' },
  { key: 'bison', label: 'Bison', text: '🦬' },
  { key: 'mammoth', label: 'Mammoth', text: '🦣' },
  { key: 'buffalo', label: 'Water buffalo', text: '🐃' },
  { key: 'paw', label: 'Paw prints', text: '🐾' },
  { key: 'peace', label: 'Peace', text: '✌︎' },
];

// The admin's uploaded reactions (A above), fetched once per page and shared by every chat.
let uploaded: Reaction[] = [];
let loading: Promise<Reaction[]> | null = null;
const listeners = new Set<(list: Reaction[]) => void>();
export function setUploadedReactions(list: Reaction[]) {
  uploaded = list;
  listeners.forEach(fn => fn(list));
}
export function loadUploadedReactions(force = false) {
  if (!loading || force) {
    loading = umiApi<{ emojis: Reaction[] }>('reaction-emojis').then(d => { setUploadedReactions(d.emojis || []); return uploaded; }).catch(() => uploaded);
  }
  return loading;
}
/** Every reaction (built-in first, then the admin's uploads), kept up to date. */
export function useReactions(): Reaction[] {
  const [list, setList] = useState<Reaction[]>(uploaded);
  useEffect(() => {
    listeners.add(setList);
    void loadUploadedReactions();
    return () => { listeners.delete(setList); };
  }, []);
  return [...REACTIONS, ...list];
}

export const reactionByKey = (key: string) => REACTIONS.find(r => r.key === key) || uploaded.find(r => r.key === key);
