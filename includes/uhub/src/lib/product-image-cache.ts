import { IMAGE_LOAD_PRIORITY, preloadQueuedImage } from './image-load-queue';

type ProductImageQueue = 'union' | 'users';

// Out of date (2026-12-12, final lag batch): this file used to be a 4-at-a-time product picture QUEUE with a 90 s timeout.
// Store pictures are small WebP copies now and must all load at once (Salem: "they must all load"), so the
// queue is gone. These two functions remain for older callers and simply load at high priority, in parallel.

export function enqueueProductImageBatch(urls: string[], _queue: ProductImageQueue): Promise<void> {
  return Promise.all([...new Set(urls.filter(Boolean))].map(url => preloadProductImage(url, _queue)))
    .then(() => undefined);
}

export function preloadProductImage(url: string, _queue: ProductImageQueue): Promise<HTMLImageElement> {
  return preloadQueuedImage(url, IMAGE_LOAD_PRIORITY.critical);
}
