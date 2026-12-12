import React, { useEffect, useState } from 'react';
import { pictureAsset } from '../lib/picture-assets';

type ProductQueuedImageProps = Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> & {
  src: string;
  // Kept for old callers; no longer a waiting line.
  queue?: 'union' | 'users';
  // Store pictures are money: by default they load at once with high priority (Salem, 2026-12-12).
  // Pass lazy for very long lists (the 440-item Everything list) so far-away pictures wait until scrolled near.
  lazy?: boolean;
};

// Quiet automatic retries while the skeleton stays on screen. No "Retry" box any more.
const RETRY_DELAYS_MS = [3_000, 10_000, 30_000, 90_000];

// Product thumbnails (final lag batch, 2026-12-12):
// - shown as the small WebP copy (pictureAsset); clicking opens the original (data-original);
// - NO queue: the browser loads every store picture at once, in parallel (out of date: the 4-at-a-time
//   product-image-cache queue and the 400 px IntersectionObserver wait, Quests 3/10/45);
// - a loading skeleton shows until the picture arrives, and stays (with quiet retries) if it fails.
const ProductQueuedImage: React.FC<ProductQueuedImageProps> = ({ src, queue: _queue, lazy = false, alt, className, ...imageProps }) => {
  const displaySrc = pictureAsset(src);
  const [loaded, setLoaded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [waitingToRetry, setWaitingToRetry] = useState(false);

  useEffect(() => { setLoaded(false); setAttempt(0); setWaitingToRetry(false); }, [displaySrc]);

  useEffect(() => {
    if (!waitingToRetry) return;
    const delay = RETRY_DELAYS_MS[attempt - 1];
    if (delay === undefined) return; // out of retries: the skeleton stays
    const timer = window.setTimeout(() => setWaitingToRetry(false), delay);
    return () => window.clearTimeout(timer);
  }, [waitingToRetry, attempt]);

  const skeleton = `${className || ''} uhub-skeleton`;
  if (waitingToRetry) return <span role="status" aria-label={`Loading ${alt || 'product'} image`} className={skeleton} />;

  // After a failure, odd tries ask for the original file directly in case only the WebP copy is missing.
  const base = attempt % 2 ? src : displaySrc;
  const requestSrc = attempt === 0 ? displaySrc : `${base}${base.includes('?') ? '&' : '?'}retry=${attempt}`;
  return (
    <img
      {...imageProps}
      alt={alt}
      className={loaded ? className : skeleton}
      src={requestSrc}
      data-original={src}
      decoding="async"
      loading={lazy ? 'lazy' : 'eager'}
      {...({ fetchpriority: lazy ? 'auto' : 'high' } as Record<string, string>)}
      onLoad={() => setLoaded(true)}
      onError={() => { setLoaded(false); setAttempt(value => value + 1); setWaitingToRetry(true); }}
    />
  );
};

export default ProductQueuedImage;
