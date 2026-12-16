// README 22.018 (Quest 5, code side): public lists that rarely change may be kept by the visitor's own browser for a minute.
// After that minute the browser asks again with the answer's ETag, and an unchanged list costs a tiny "304 Not modified".
// "private" = only the visitor's own browser keeps it (never a shared cache in between), so per-member answers stay safe.
// A route that sets its own Cache-Control (for example the carousels, 60 s public) keeps its own.
// Undo: remove `app.use(publicReadCache)` in index.ts.
import type { Request, Response, NextFunction } from 'express';

const SHORT_LISTS = [
  /^\/api\/broadcasts\/union-news-14\/images$/,
  /^\/api\/products\/store\/\d{1,3}$/,
  /^\/api\/uhome-hub-buttons$/,
  /^\/api\/site-pages\/[A-Za-z0-9_-]{1,40}$/,
];
export const PUBLIC_READ_SECONDS = 60;

export const isShortList = (pathname: string) => SHORT_LISTS.some(pattern => pattern.test(pathname));

export function publicReadCache(req: Request, res: Response, next: NextFunction) {
  if ((req.method === 'GET' || req.method === 'HEAD') && isShortList(req.path)) {
    res.setHeader('Cache-Control', `private, max-age=${PUBLIC_READ_SECONDS}`);
  }
  next();
}
