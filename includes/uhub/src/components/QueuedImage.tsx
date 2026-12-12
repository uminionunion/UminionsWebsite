import React, { useEffect, useState } from 'react';
import { IMAGE_LOAD_PRIORITY } from '../lib/image-load-queue';

type QueuedImageProps = Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> & {
  src: string;
  queueExempt?: boolean;
  queuePriority?: number;
  fallbackSrc?: string;
  retainInCache?: boolean;
  keepPreviousWhileLoading?: boolean;
  onQueueError?: (error: Error) => void;
};

// Final lag batch (2026-12-12): the picture is drawn at once and the browser loads it directly; a loading skeleton
// shows behind it until it arrives. Out of date: waiting for a slot in the 4-at-a-time image queue before drawing
// anything. The old props stay so callers don't change; queuePriority 'critical' asks the browser for high priority.
const QueuedImage: React.FC<QueuedImageProps> = ({
  src,
  queueExempt: _queueExempt,
  queuePriority = IMAGE_LOAD_PRIORITY.normal,
  fallbackSrc,
  retainInCache: _retainInCache,
  keepPreviousWhileLoading: _keepPrevious,
  onQueueError,
  className,
  onLoad,
  onError,
  ...imageProps
}) => {
  const [currentSrc, setCurrentSrc] = useState(src);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => { setCurrentSrc(src); setLoaded(false); setFailed(false); }, [src]);

  if (failed) {
    return <div className={className} role="img" aria-label={imageProps.alt || 'Image unavailable'} title="Image unavailable" />;
  }
  return (
    <img
      {...imageProps}
      className={loaded ? className : `${className || ''} uhub-skeleton`}
      src={currentSrc}
      decoding="async"
      {...({ fetchpriority: queuePriority === IMAGE_LOAD_PRIORITY.critical ? 'high' : 'auto' } as Record<string, string>)}
      onLoad={event => { setLoaded(true); onLoad?.(event); }}
      onError={event => {
        if (fallbackSrc && currentSrc !== fallbackSrc) { setCurrentSrc(fallbackSrc); return; }
        setFailed(true);
        onError?.(event);
        onQueueError?.(new Error(`Failed to load image: ${currentSrc}`));
      }}
    />
  );
};

export default QueuedImage;
