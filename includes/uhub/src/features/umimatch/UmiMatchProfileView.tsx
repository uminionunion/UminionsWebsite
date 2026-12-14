// UmiMatch#22 swipe gestures and the full profile view (13.041, Salem; README section 17).
//  - useSwipe(): drag with a finger or the mouse. Discover cards: right = Like, left = Skip, up = Supah-Interested; a tap without
//    dragging opens the full profile. The "It's a Match!" screen: up = talk, down = keep swiping (no buttons on purpose, so a
//    bot can't just click through matches).
//  - ProfileView: a member's whole profile: every photo (swipe left/right or the arrows), name, city, rough distance and bio.
//    The X in the top-left closes it and you are back on the card to swipe.
// 13.042 (Salem): interests, intention, prompts (heart one answer to like it with a note), the voice button (nothing loads until
// pressed), and for matches only: press-and-hold a photo (or its Flip button) to read the prompt written behind it.
// 13.043 (Salem): a heart on each photo likes that photo (with an optional note); "liked your photo" and "sent you a voice note"
// show on the profile of whoever did it.
import React, { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X, Star, Heart, RotateCw, Gamepad2, Mic } from 'lucide-react';
import QueuedImage from '../../components/QueuedImage';
import { type UmiCard, distanceLabel, intentionLabel, photoOf, umiApi } from './umimatch-shared';
import { VoiceButton } from './UmiMatchVoice';
import { pictureAsset } from '../../lib/picture-assets';

export type SwipeDirection = 'left' | 'right' | 'up' | 'down';

/** Pointer-based drag (works for touch and mouse). `axes` limits which way the thing may move. */
export function useSwipe(options: {
  onSwipe: (direction: SwipeDirection) => void;
  onTap?: () => void;
  axes?: 'both' | 'horizontal' | 'vertical';
  threshold?: number;
  allowed?: SwipeDirection[];
}) {
  const { onSwipe, onTap, axes = 'both', threshold = 90, allowed = ['left', 'right', 'up', 'down'] } = options;
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const direction = (x: number, y: number): SwipeDirection | null => {
    const horizontal = Math.abs(x) >= Math.abs(y);
    const dir: SwipeDirection = horizontal ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up');
    const distance = horizontal ? Math.abs(x) : Math.abs(y);
    return distance >= threshold && allowed.includes(dir) ? dir : null;
  };

  const handlers = {
    onPointerDown: (event: React.PointerEvent) => {
      if (event.button !== 0 || (event.target as HTMLElement).closest('[data-no-swipe]')) return;
      start.current = { x: event.clientX, y: event.clientY, id: event.pointerId };
      (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
      setDragging(true);
    },
    onPointerMove: (event: React.PointerEvent) => {
      if (!start.current || start.current.id !== event.pointerId) return;
      const x = axes === 'vertical' ? 0 : event.clientX - start.current.x;
      const y = axes === 'horizontal' ? 0 : event.clientY - start.current.y;
      setOffset({ x, y });
    },
    onPointerUp: (event: React.PointerEvent) => {
      if (!start.current || start.current.id !== event.pointerId) return;
      const x = axes === 'vertical' ? 0 : event.clientX - start.current.x;
      const y = axes === 'horizontal' ? 0 : event.clientY - start.current.y;
      start.current = null;
      setDragging(false);
      setOffset({ x: 0, y: 0 });
      const dir = direction(x, y);
      if (dir) onSwipe(dir);
      else if (Math.abs(x) < 6 && Math.abs(y) < 6) onTap?.();
    },
    onPointerCancel: () => { start.current = null; setDragging(false); setOffset({ x: 0, y: 0 }); },
  };
  return { handlers, offset, dragging, hint: direction(offset.x, offset.y) };
}

/** Photos of one member with left/right swiping and arrows. `backs` (matches only): which photos have a prompt behind them. */
export const PhotoStrip = ({ card, className = 'h-[55vh]', backs, onLikePhoto }: { card: UmiCard; className?: string; backs?: boolean[]; onLikePhoto?: (index: number) => void }) => {
  const count = Math.max(card.profile.photos.length, 1);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState<{ index: number; text: string } | null>(null);
  const [flipError, setFlipError] = useState('');
  const hold = useRef<number | null>(null);
  const holdStart = useRef({ x: 0, y: 0 });
  const step = (by: number) => { setFlipped(null); setIndex(i => (i + by + count) % count); };
  const canFlip = !!backs?.[index];
  const flip = async () => {
    if (flipped?.index === index) { setFlipped(null); return; }
    setFlipError('');
    try { setFlipped({ index, text: (await umiApi<{ text: string }>('flip', { json: { userId: card.id, index } })).text }); }
    catch (e) { setFlipError(e instanceof Error ? e.message : 'Flipping failed.'); }
  };
  const { handlers, offset } = useSwipe({ axes: 'horizontal', threshold: 50, allowed: ['left', 'right'], onSwipe: dir => step(dir === 'left' ? 1 : -1) });
  // Press and hold (half a second, without dragging) flips the photo, on touch screens and with a mouse.
  const cancelHold = () => { if (hold.current) window.clearTimeout(hold.current); hold.current = null; };
  const withHold = {
    ...handlers,
    onPointerDown: (e: React.PointerEvent) => {
      handlers.onPointerDown(e); cancelHold(); holdStart.current = { x: e.clientX, y: e.clientY };
      if (canFlip && !(e.target as HTMLElement).closest('[data-no-swipe]')) hold.current = window.setTimeout(() => { hold.current = null; void flip(); }, 500);
    },
    onPointerMove: (e: React.PointerEvent) => {
      handlers.onPointerMove(e);
      if (Math.abs(e.clientX - holdStart.current.x) > 8 || Math.abs(e.clientY - holdStart.current.y) > 8) cancelHold();
    },
    onPointerUp: (e: React.PointerEvent) => { cancelHold(); handlers.onPointerUp(e); },
    onPointerCancel: () => { cancelHold(); handlers.onPointerCancel(); },
  };
  return <div className={`relative w-full touch-pan-y select-none overflow-hidden bg-gray-900 ${className}`} {...withHold} onContextMenu={e => { if (canFlip) e.preventDefault(); }}>
    <QueuedImage key={`${card.id}-${index}`} src={photoOf(card, index)} data-original={card.profile.photos[index]} alt={card.username}
      className="pointer-events-none h-full w-full object-cover" style={{ transform: `translateX(${offset.x / 3}px)` }} draggable={false} />
    {flipped?.index === index && <div className="absolute inset-0 flex items-center justify-center bg-black/85 p-6 text-center text-lg text-white" role="note">
      <p className="whitespace-pre-wrap break-words">{flipped.text}</p>
    </div>}
    {canFlip && <button type="button" data-no-swipe onClick={() => void flip()} className="absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full border-0 bg-black/70 px-3 py-1 text-xs text-white">
      <RotateCw className="h-3 w-3" />{flipped?.index === index ? 'Flip back' : 'Flip (or press and hold)'}
    </button>}
    {onLikePhoto && card.profile.photos[index] && <button type="button" data-no-swipe onClick={() => onLikePhoto(index)} aria-label={`Like this photo (photo ${index + 1})`} title="Like this photo and send a note"
      className="absolute bottom-3 left-3 flex h-11 w-11 items-center justify-center rounded-full border-2 border-red-500 bg-black/70 p-0 text-red-500 hover:bg-red-950"><Heart className="h-5 w-5" /></button>}
    {flipError && <p className="absolute inset-x-3 bottom-12 rounded bg-red-950 p-1 text-center text-xs text-red-300">{flipError}</p>}
    {count > 1 && <>
      <div className="absolute inset-x-0 top-2 flex gap-1 px-3">
        {Array.from({ length: count }, (_, i) => <div key={i} className={`h-1 flex-1 rounded-full ${i === index ? 'bg-white' : 'bg-white/35'}`} />)}
      </div>
      <button type="button" data-no-swipe aria-label="Previous photo" onClick={() => step(-1)} className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border-0 bg-black/50 p-0 text-white"><ChevronLeft className="h-5 w-5" /></button>
      <button type="button" data-no-swipe aria-label="Next photo" onClick={() => step(1)} className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border-0 bg-black/50 p-0 text-white"><ChevronRight className="h-5 w-5" /></button>
    </>}
  </div>;
};

/** Interest chips and intention, used on cards and the full profile. */
export const Chips = ({ card }: { card: UmiCard }) => {
  const tags = card.profile.interests || [];
  const intention = intentionLabel(card.profile.intention);
  if (!tags.length && !intention) return null;
  return <div className="flex flex-wrap gap-1">
    {intention && <span className="rounded-full border border-red-500 px-2 py-0.5 text-xs text-red-200">Here for: {intention}</span>}
    {tags.map(tag => <span key={tag} className="rounded-full bg-gray-800 px-2 py-0.5 text-xs">{tag}</span>)}
  </div>;
};

/** A member's full profile, over the whole UmiMatch window. X (top-left) closes it.
 *  onLikeAnswer: shown on Discover (heart one answer to like it with a note). backs: matches only (photo flips). */
export const ProfileView = ({ card, onClose, footer, onLikeAnswer, onLikePhoto, backs }: {
  card: UmiCard; onClose: () => void; footer?: React.ReactNode; onLikeAnswer?: (index: number) => void; onLikePhoto?: (index: number) => void; backs?: boolean[];
}) => (
  <div className="fixed inset-0 z-[100001] flex justify-center bg-black/90" role="dialog" aria-label={`${card.username}'s profile`}>
    <div className="relative flex h-full w-full max-w-md flex-col overflow-y-auto bg-black text-white">
      <button type="button" aria-label="Close profile" onClick={onClose}
        className="absolute left-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full border-0 bg-black/60 p-0 text-white hover:bg-black"><X className="h-6 w-6" /></button>
      <PhotoStrip card={card} backs={backs} onLikePhoto={onLikePhoto} />
      <div className="space-y-2 p-4">
        {card.supah && <p className="inline-flex items-center gap-1 rounded-full bg-blue-600 px-2 py-0.5 text-xs font-bold"><Star className="h-3 w-3" fill="currentColor" />Supah-Interested in you!</p>}
        {card.gameInvite && <p className="inline-flex items-center gap-1 rounded-full bg-purple-700 px-2 py-0.5 text-xs font-bold"><Gamepad2 className="h-3 w-3" />Wants to play a game with you! Swipe down to play.</p>}
        {card.likedAnswer && <div className="rounded border border-red-700 bg-red-950/40 p-2 text-sm">
          <p className="text-xs text-gray-400">Liked your answer to “{card.likedAnswer.question}”</p>
          <p className="whitespace-pre-wrap break-words">{card.likedAnswer.note}</p>
        </div>}
        {card.likedPhoto && <div className="flex items-center gap-2 rounded border border-red-700 bg-red-950/40 p-2 text-sm">
          <img src={pictureAsset(card.likedPhoto.photo)} alt="Your photo they liked" className="h-12 w-12 shrink-0 rounded object-cover" />
          <span className="min-w-0"><span className="block text-xs text-gray-400">Liked your photo #{card.likedPhoto.index + 1}</span>
            {card.likedPhoto.note && <span className="block whitespace-pre-wrap break-words">{card.likedPhoto.note}</span>}</span>
        </div>}
        {card.voiceNote && <p className="inline-flex items-center gap-1 rounded-full bg-purple-800 px-2 py-0.5 text-xs font-bold"><Mic className="h-3 w-3" />Sent you a voice note: like them back to hear it.</p>}
        <h3 className="text-2xl font-bold">{card.username}{card.profile.gender ? <span className="text-lg font-normal text-gray-300">, {card.profile.gender}</span> : null}</h3>
        <p className="text-sm text-gray-400">{card.profile.city || 'Location unknown'}{card.distance !== null ? ` · ${distanceLabel(card.distance)}` : ''}</p>
        <Chips card={card} />
        {card.profile.hasVoice && <VoiceButton userId={card.id} />}
        <p className="whitespace-pre-wrap break-words pt-2 text-base">{card.profile.bio || 'No bio yet.'}</p>
        {(card.profile.prompts || []).map((prompt, i) => (
          <div key={i} className="relative rounded-lg border border-gray-800 bg-gray-950 p-3 pr-12">
            <p className="text-xs font-bold text-gray-400">{prompt.q}</p>
            <p className="whitespace-pre-wrap break-words text-lg">{prompt.a}</p>
            {onLikeAnswer && <button type="button" aria-label={`Like this answer: ${prompt.q}`} title="Like this answer and send a note"
              onClick={() => onLikeAnswer(i)} className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full border border-red-600 bg-black p-0 text-red-500 hover:bg-red-950">
              <Heart className="h-4 w-4" /></button>}
          </div>
        ))}
      </div>
      {footer && <div className="sticky bottom-0 mt-auto border-t border-gray-800 bg-black/95 p-3">{footer}</div>}
    </div>
  </div>
);
