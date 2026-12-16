import { startTransition, useEffect, useRef } from 'react';
import { preloadQueuedImage } from './image-load-queue';
import { pictureAsset } from './picture-assets';

// Carousel rotation (rewritten 2026-12-12, final lag batch).
//
// Out of date: one shared scheduler that hid a carousel's picture, waited for the next one, and showed it again,
// each step forced as an immediate synchronous redraw (flushSync, twice). Inside the big hub that cost 0.6–0.8 s
// of frozen page every 5 seconds (Salem's lag check 4).
//
// Now: every carousel has its own light timer (started at a random offset so they never all switch together).
// The next picture is downloaded first, then the switch happens as a low-priority React update (startTransition),
// so typing and clicking always come first. Nothing rotates while the tab is hidden or the carousel is paused.
// The hook keeps its old name and options so callers don't change; it always reports the picture as visible.
const STEP_MS = 5000;
// 22.017 (Quest 120 item 5): when the visitor's system asks for less motion, carousels stay on their picture (the arrows still work).
export const wantsLessMotion = () => { try { return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true; } catch { return false; } };
const LOAD_TIMEOUT_MS = 4000;

interface QueuedImageSlotOptions {
  carouselId: string;
  urls: string[];
  index: number;
  setIndex: (index: number) => void;
  paused?: boolean;
  firstNextIndex?: number;
  // Plays entries in saved order and loops, instead of picking randomly.
  sequential?: boolean;
}

export function useQueuedImageSlot({ carouselId: _carouselId, urls, index, setIndex, paused = false, firstNextIndex, sequential = false }: QueuedImageSlotOptions) {
  const urlsKey = urls.join('|');
  const latest = useRef({ urls, index, setIndex, paused, sequential, firstNextIndex });
  const firstNextKey = useRef(urlsKey);
  latest.current.urls = urls;
  latest.current.index = index;
  latest.current.setIndex = setIndex;
  latest.current.paused = paused;
  latest.current.sequential = sequential;
  if (firstNextKey.current !== urlsKey) {
    firstNextKey.current = urlsKey;
    latest.current.firstNextIndex = firstNextIndex;
  }

  useEffect(() => {
    if (urls.length < 2) return;
    let cancelled = false;
    let timer: number | undefined;

    const schedule = (delay: number) => { timer = window.setTimeout(step, delay); };
    async function step() {
      const entry = latest.current;
      if (cancelled) return;
      if (entry.paused || document.hidden || entry.urls.length < 2 || wantsLessMotion()) { schedule(STEP_MS); return; }
      const choices = entry.urls.map((_, position) => position).filter(position => position !== entry.index);
      const next = entry.sequential ? (entry.index + 1) % entry.urls.length
        : entry.firstNextIndex !== undefined && choices.includes(entry.firstNextIndex)
          ? entry.firstNextIndex : choices[Math.floor(Math.random() * choices.length)];
      const src = entry.urls[next];
      if (src) {
        await Promise.race([
          preloadQueuedImage(pictureAsset(src)).catch(() => undefined), // the same small copy the carousel shows
          new Promise(resolve => window.setTimeout(resolve, LOAD_TIMEOUT_MS)),
        ]);
      }
      if (cancelled) return;
      if (latest.current.urls === entry.urls) {
        latest.current.firstNextIndex = undefined;
        startTransition(() => entry.setIndex(next));
      }
      schedule(STEP_MS);
    }

    schedule(STEP_MS + Math.floor(Math.random() * STEP_MS));
    return () => { cancelled = true; if (timer !== undefined) window.clearTimeout(timer); };
  }, [urlsKey, urls.length]);

  return true;
}
