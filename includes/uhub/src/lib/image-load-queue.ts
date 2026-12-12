// Image loading helper (rewritten 2026-12-12, final lag batch).
//
// Out of date: this file used to be a QUEUE that let only 4 pictures load at a time and preloaded every carousel picture
// up front. That helped when pictures were tens of megabytes; now every picture on screen is a small WebP copy
// (README section 5 "Uploads and pictures"), and the queue itself made pictures wait in line (Salem's lag check 4).
//
// Now: the browser loads pictures directly and in parallel. The exported names stay the same so older callers keep working.
// - preloadQueuedImage(src): starts loading at once (no waiting line) and remembers the result, so the same picture
//   is never downloaded twice in one visit.
// - retainQueuedImages(): no longer preloads anything up front (carousels load only their next picture).
// - IMAGE_LOAD_PRIORITY: kept for old callers; 'critical' maps to the browser's high fetch priority.

export const IMAGE_LOAD_PRIORITY = {
  critical: 0,
  carousel: 1,
  normal: 2,
} as const;

const MAX_REMEMBERED = 300;
const loaded = new Map<string, Promise<HTMLImageElement>>();

export function retainQueuedImages(_sources: string[]): () => void {
  return () => undefined;
}

export function preloadQueuedImage(
  src: string,
  priority: number = IMAGE_LOAD_PRIORITY.normal,
  _retain = false,
): Promise<HTMLImageElement> {
  if (!src) return Promise.reject(new Error('An image URL is required.'));
  const existing = loaded.get(src);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    if (priority === IMAGE_LOAD_PRIORITY.critical) (image as HTMLImageElement & { fetchPriority?: string }).fetchPriority = 'high';
    image.onload = () => resolve(image);
    image.onerror = () => {
      loaded.delete(src); // a failed picture may be tried again later
      reject(new Error(`Failed to load image: ${src}`));
    };
    image.src = src;
  });
  loaded.set(src, promise);
  if (loaded.size > MAX_REMEMBERED) loaded.delete(loaded.keys().next().value as string);
  return promise;
}
