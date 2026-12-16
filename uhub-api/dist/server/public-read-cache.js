const SHORT_LISTS = [
    /^\/api\/broadcasts\/union-news-14\/images$/,
    /^\/api\/products\/store\/\d{1,3}$/,
    /^\/api\/uhome-hub-buttons$/,
    /^\/api\/site-pages\/[A-Za-z0-9_-]{1,40}$/,
];
export const PUBLIC_READ_SECONDS = 60;
export const isShortList = (pathname) => SHORT_LISTS.some(pattern => pattern.test(pathname));
export function publicReadCache(req, res, next) {
    if ((req.method === 'GET' || req.method === 'HEAD') && isShortList(req.path)) {
        res.setHeader('Cache-Control', `private, max-age=${PUBLIC_READ_SECONDS}`);
    }
    next();
}
//# sourceMappingURL=public-read-cache.js.map