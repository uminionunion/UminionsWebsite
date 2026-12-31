// README 22.083 / 32.5 (Salem): safe link previews in the chat rooms. The first https:// address in a member's message gets a small card
// (the page's title, its site and a small picture) under the message. Safety rules, all in this file:
//   - https only, ports 443 only, no user:password@ in the address, no IP-address hosts, at most 500 characters
//   - the host's every DNS answer must be a PUBLIC address (no 127.x, 10.x, 172.16–31.x, 192.168.x, 169.254.x, 100.64/10, ::1, fc00::/7,
//     fe80::/10, multicast, 0.0.0.0, …), and the connection is pinned to the address that was checked (no DNS switch in between)
//   - at most 3 redirects, each checked the same way; 5 seconds and 512 KB at most; only text/html is read
//   - the picture (og:image) goes through the same checks, at most 3 MB, and is re-saved by sharp as a 240-px WebP in uploads/link-previews
//     (so a picture can never carry a script, and the reader's browser never contacts the other site)
//   - each address is fetched ONCE (LinkPreviews keeps the answer 30 days, a failure too), so a link posted 1,000 times is fetched once
//   - the title and site are plain text (control characters and < > removed); the page's own words are never run or shown as HTML
//   - members only (guests can't post links at all), and the low-data option in A hides previews for that reader
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { db } from './db.js';
export const PREVIEW_TIMEOUT_MS = 5000;
export const PREVIEW_MAX_HTML = 512 * 1024;
export const PREVIEW_MAX_PICTURE = 3 * 1024 * 1024;
export const PREVIEW_MAX_REDIRECTS = 3;
export const PREVIEW_URL_MAX = 500;
export const PREVIEW_FOLDER = 'link-previews';
/** True for any address that is not on the public internet. */
export function isPrivateAddress(address) {
    const ip = String(address || '').toLowerCase().replace(/^\[|\]$/g, '');
    if (net.isIPv4(ip)) {
        const [a, b] = ip.split('.').map(Number);
        return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
            || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
    }
    if (net.isIPv6(ip)) {
        if (ip === '::' || ip === '::1')
            return true;
        const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
        if (mapped)
            return isPrivateAddress(mapped[1]);
        if (/^::ffff:[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(ip))
            return true; // mapped IPv4 in hex form: refuse rather than decode
        const first = parseInt(ip.split(':')[0] || '0', 16);
        return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xff00) === 0xff00 || ip.startsWith('64:ff9b:') || ip.startsWith('2001:db8');
    }
    return true;
}
/** The address as a URL when it passes the plain rules (https, port 443, no login part, a name not a number), else null. */
export function checkPreviewUrl(value) {
    if (!value || value.length > PREVIEW_URL_MAX)
        return null;
    let url;
    try {
        url = new URL(value);
    }
    catch {
        return null;
    }
    if (url.protocol !== 'https:' || url.username || url.password)
        return null;
    if (url.port && url.port !== '443')
        return null;
    const host = url.hostname.toLowerCase();
    if (!host || net.isIP(host.replace(/^\[|\]$/g, '')) || !host.includes('.') || host.endsWith('.local') || host.endsWith('.internal')
        || host.endsWith('.localhost') || host === 'localhost')
        return null;
    url.hash = '';
    return url;
}
let testLookup = null;
export const setPreviewLookupForTests = (fn) => { if (process.env.NODE_ENV === 'test')
    testLookup = fn; };
const realLookup = async (host) => (await dns.promises.lookup(host, { all: true, verbatim: true })).map(r => r.address);
/** Every DNS answer must be public; answers the first one (the connection is pinned to it). */
export async function publicAddressFor(host) {
    try {
        const answers = await (testLookup || realLookup)(host);
        if (!answers.length || answers.some(isPrivateAddress))
            return null;
        return answers[0];
    }
    catch {
        return null;
    }
}
// Tests can serve pages themselves (NODE_ENV=test only).
let testFetch = null;
export const setPreviewFetchForTests = (fn) => { if (process.env.NODE_ENV === 'test')
    testFetch = fn; };
function getOnce(url, address, max) {
    if (testFetch)
        return testFetch(url, address, max);
    return new Promise((resolve, reject) => {
        const request = https.request({
            host: address, servername: url.hostname, port: 443, path: `${url.pathname}${url.search}`, method: 'GET',
            headers: { Host: url.host, 'User-Agent': 'uminion-link-preview/1.0', Accept: 'text/html,image/*;q=0.8', 'Accept-Encoding': 'identity' },
            timeout: PREVIEW_TIMEOUT_MS,
            lookup: (_host, _options, callback) => callback(null, address, net.isIPv6(address) ? 6 : 4),
        }, response => {
            const chunks = [];
            let size = 0;
            response.on('data', (chunk) => {
                size += chunk.length;
                if (size > max) {
                    response.destroy();
                    request.destroy();
                    return;
                }
                chunks.push(chunk);
            });
            response.on('end', () => resolve({ status: response.statusCode || 0, type: String(response.headers['content-type'] || ''),
                location: typeof response.headers.location === 'string' ? response.headers.location : null, body: Buffer.concat(chunks) }));
            response.on('error', reject);
            response.on('close', () => resolve({ status: response.statusCode || 0, type: String(response.headers['content-type'] || ''),
                location: typeof response.headers.location === 'string' ? response.headers.location : null, body: Buffer.concat(chunks) }));
        });
        request.on('timeout', () => request.destroy(new Error('timeout')));
        request.on('error', reject);
        request.end();
    });
}
/** Follows at most 3 redirects, checking every address. */
async function safeGet(start, max) {
    let url = start;
    for (let hop = 0; hop <= PREVIEW_MAX_REDIRECTS && url; hop++) {
        const address = await publicAddressFor(url.hostname);
        if (!address)
            return null;
        const answer = await Promise.race([getOnce(url, address, max), new Promise(r => setTimeout(() => r(null), PREVIEW_TIMEOUT_MS + 500))]).catch(() => null);
        if (!answer)
            return null;
        if (answer.status >= 300 && answer.status < 400 && answer.location) {
            let next = null;
            try {
                next = checkPreviewUrl(new URL(answer.location, url).toString());
            }
            catch {
                next = null;
            }
            url = next;
            continue;
        }
        return answer.status >= 200 && answer.status < 300 ? answer : null;
    }
    return null;
}
const decode = (text) => text.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d{1,6});/g, (_m, n) => { const c = Number(n); return c > 31 && c < 0x110000 ? String.fromCodePoint(c) : ''; });
export const cleanPreviewText = (value, max) => decode(String(value || '')).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
function metaContent(html, names) {
    for (const name of names) {
        const re = new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]*>`, 'i');
        const tag = re.exec(html)?.[0];
        const content = tag && /content=["']([^"']*)["']/i.exec(tag)?.[1];
        if (content)
            return content;
    }
    return '';
}
/** Title, site name and picture address from a page's HTML (plain text only). */
export function readPreviewHtml(html, page) {
    const head = html.slice(0, PREVIEW_MAX_HTML);
    const title = cleanPreviewText(metaContent(head, ['og:title', 'twitter:title']) || /<title[^>]*>([^<]{1,400})<\/title>/i.exec(head)?.[1] || '', 140);
    const site = cleanPreviewText(metaContent(head, ['og:site_name']) || page.hostname.replace(/^www\./, ''), 60);
    let image = null;
    const raw = metaContent(head, ['og:image', 'og:image:url', 'twitter:image']);
    if (raw) {
        try {
            image = checkPreviewUrl(new URL(decode(raw), page).toString());
        }
        catch {
            image = null;
        }
    }
    return { title, site, image };
}
const folder = () => path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), 'uploads', PREVIEW_FOLDER);
const inFlight = new Map();
/** The preview for an https address: from LinkPreviews if it was fetched before (even a failure), else fetched once now. */
export async function linkPreview(address) {
    const url = checkPreviewUrl(address);
    if (!url)
        return null;
    const key = url.toString();
    const saved = await db.selectFrom('LinkPreviews').selectAll().where('url', '=', key).executeTakeFirst().catch(() => undefined);
    if (saved)
        return saved.status === 'ok' ? { url: key, title: saved.title || '', site: saved.site || '', image: saved.image_file ? `/api/uploads/${PREVIEW_FOLDER}/${saved.image_file}` : null } : null;
    if (inFlight.has(key))
        return inFlight.get(key);
    const job = (async () => {
        let result = null;
        let row = { title: null, site: null, image_file: null, status: 'failed' };
        try {
            const page = await safeGet(url, PREVIEW_MAX_HTML);
            if (page && /text\/html|application\/xhtml/i.test(page.type)) {
                const info = readPreviewHtml(page.body.toString('utf8'), url);
                let imageFile = null;
                if (info.image) {
                    const picture = await safeGet(info.image, PREVIEW_MAX_PICTURE);
                    if (picture && /^image\//i.test(picture.type)) {
                        try {
                            const name = `${createHash('sha256').update(key).digest('hex').slice(0, 32)}.webp`;
                            fs.mkdirSync(folder(), { recursive: true });
                            await sharp(picture.body, { limitInputPixels: 40000000 }).rotate().resize(240, 240, { fit: 'inside', withoutEnlargement: true })
                                .webp({ quality: 70 }).toFile(path.join(folder(), name));
                            imageFile = name;
                        }
                        catch {
                            imageFile = null;
                        }
                    }
                }
                if (info.title) {
                    row = { title: info.title, site: info.site, image_file: imageFile, status: 'ok' };
                    result = { url: key, title: info.title, site: info.site, image: imageFile ? `/api/uploads/${PREVIEW_FOLDER}/${imageFile}` : null };
                }
            }
        }
        catch {
            result = null;
        }
        await db.insertInto('LinkPreviews').values({ url: key, ...row, fetched_at: new Date().toISOString() })
            .onConflict(oc => oc.column('url').doNothing()).execute().catch(() => undefined);
        return result;
    })();
    inFlight.set(key, job);
    try {
        return await job;
    }
    finally {
        inFlight.delete(key);
    }
}
//# sourceMappingURL=chat-previews.js.map