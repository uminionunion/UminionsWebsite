// README 22.007 (Quest 55, 2026-12-16): JSON answers are squeezed before they are sent (brotli, or gzip for older browsers), the
// way the pantry list already is (13.024). JSON shrinks about 5 to 8 times, so lists like the MemeBox feed, the store and the
// UnionRadio schedule reach phones faster. Pictures, sound and video are already squeezed and are not touched (they are not JSON).
//
// Safety (BREACH): an answer is never squeezed when it sets a cookie or comes from a log-in / account address, so a secret and
// something a visitor typed are never squeezed together. Login tokens live only in httpOnly cookies, never in a JSON body.
// nginx leaves an answer that is already squeezed alone, so nothing is squeezed twice.
//
// Undo: remove `app.use(compressJsonAnswers)` in index.ts (everything still works, just bigger).
import zlib from 'zlib';
import { createHash } from 'crypto';
const SMALLEST = 1024; // below 1 KB squeezing saves nothing worth the work
const NEVER = /^\/api\/(auth|account|csp-report|store\/internal|store\/webhooks)(\/|$)/i;
export function pickEncoding(acceptEncoding) {
    const accepted = String(acceptEncoding || '').toLowerCase().split(',').map(part => {
        const [name, ...params] = part.trim().split(';');
        const q = params.map(x => x.trim()).find(x => x.startsWith('q='));
        return { name: name.trim(), q: q ? Number(q.slice(2)) : 1 };
    }).filter(entry => entry.q > 0).map(entry => entry.name);
    if (accepted.includes('br'))
        return 'br';
    if (accepted.includes('gzip') || accepted.includes('*'))
        return 'gzip';
    return null;
}
export function compressJsonAnswers(req, res, next) {
    const encoding = pickEncoding(req.headers['accept-encoding']);
    if (!encoding || NEVER.test(req.path))
        return next();
    const plainJson = res.json.bind(res);
    res.json = (body) => {
        // Anything unusual goes out exactly as before.
        if (res.headersSent || res.getHeader('Set-Cookie') || res.getHeader('Content-Encoding') || req.method === 'HEAD' || res.statusCode === 204 || res.statusCode === 304) {
            return plainJson(body);
        }
        let text;
        try {
            text = JSON.stringify(body);
        }
        catch {
            return plainJson(body);
        }
        if (text === undefined)
            return plainJson(body);
        const raw = Buffer.from(text, 'utf8');
        res.vary('Accept-Encoding');
        if (raw.length < SMALLEST)
            return plainJson(body);
        // 22.018 (Quest 5): a squeezed answer keeps an ETag, so a browser that already has it gets a tiny 304 (Express does this
        // itself for answers that are not squeezed). A weak tag, with Vary: Accept-Encoding set. Like Express, a request that says
        // "Cache-Control: no-cache" always gets the full answer.
        if (res.statusCode === 200 && req.method === 'GET' && !res.getHeader('ETag')) {
            const tag = `W/"${raw.length.toString(16)}-${createHash('sha1').update(raw).digest('base64url').slice(0, 27)}"`;
            res.setHeader('ETag', tag);
            const asked = String(req.headers['if-none-match'] || '').split(',').map(part => part.trim());
            const noCache = /(?:^|,)\s*no-cache\s*(?:,|$)/i.test(String(req.headers['cache-control'] || ''));
            if (!noCache && (asked.includes(tag) || asked.includes(tag.slice(2)))) {
                res.statusCode = 304;
                res.removeHeader('Content-Type');
                res.removeHeader('Content-Length');
                res.end();
                return res;
            }
        }
        const done = (error, squeezed) => {
            if (res.headersSent)
                return;
            if (error || !squeezed) {
                res.json = plainJson;
                plainJson(body);
                return;
            }
            if (!res.getHeader('Content-Type'))
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.setHeader('Content-Encoding', encoding);
            res.setHeader('Content-Length', String(squeezed.length));
            res.end(squeezed);
        };
        if (encoding === 'br') {
            zlib.brotliCompress(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }, done);
        }
        else {
            zlib.gzip(raw, { level: 6 }, done);
        }
        return res;
    };
    next();
}
//# sourceMappingURL=compress-answers.js.map