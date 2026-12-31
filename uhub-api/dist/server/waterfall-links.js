// README-UnionWaterfall11.md (V5.01.01): reading a shared job link SAFELY, to find its pay, company, location and title.
//
// Salem: "id like ways to safely and securly analyze if links and images offer work thats $30.22+ and or $62,500+".
// A link a member shares is untrusted, so the server only reads it under these rules (all of them, every time):
//   * the link must already be cleaned by sanitizeJobLink (https, port 443, a real public host name, no user/password);
//   * the host name is looked up FIRST and every address it gives must be a public one: no 127.x, 10.x, 172.16–31.x, 192.168.x,
//     169.254.x (cloud metadata), 100.64–127.x, 0.x, multicast, or IPv6 loopback / link-local / unique-local. The connection is then
//     made to that checked address only (so a second, different answer from the name server cannot sneak in: "DNS rebinding");
//   * at most 3 redirects, and each new address is checked again the same way;
//   * at most 1.5 MB is read, for at most 6 seconds; only text/html pages; no cookies are sent and none are kept;
//   * nothing from the page is ever shown as HTML: only short, cleaned words (title, company, location, pay) are kept.
// Many big job sites refuse robots; then nothing is found and the post is judged by what the member typed (README-UnionWaterfall11.md: Contest).
// Switch: Admin Hub → Site settings → "UnionWaterfall#11 reads shared links" (waterfallReadLinks). WATERFALL_NO_FETCH=1 turns it off
// for tests.
import https from 'https';
import dns from 'dns/promises';
import net from 'net';
import { sanitizeJobLink, parsePay, payFromBaseSalary, cleanText } from './waterfall-rules.js';
const MAX_BYTES = 1500000;
const TIMEOUT_MS = 6000;
const MAX_REDIRECTS = 3;
/** True when this address is not on the public internet (or cannot be judged). */
export function isPrivateAddress(address) {
    const v = net.isIP(address);
    if (v === 4) {
        const [a, b] = address.split('.').map(Number);
        return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
            || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));
    }
    if (v === 6) {
        const lower = address.toLowerCase();
        if (lower === '::' || lower === '::1')
            return true;
        const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
        if (mapped)
            return isPrivateAddress(mapped[1]);
        return /^(fe[89ab]|fc|fd|ff)/.test(lower) || lower.startsWith('64:ff9b') || lower.startsWith('2001:db8');
    }
    return true;
}
/** Looks the host up and answers ONE public address to connect to, or null when any answer is private. */
async function publicAddressOf(host) {
    try {
        const answers = await dns.lookup(host, { all: true, verbatim: true });
        if (!answers.length || answers.some(a => isPrivateAddress(a.address)))
            return null;
        return answers[0];
    }
    catch {
        return null;
    }
}
function fetchOnce(url, pinned) {
    return new Promise((resolve, reject) => {
        const request = https.request({
            host: url.hostname, servername: url.hostname, port: 443, path: `${url.pathname}${url.search}`, method: 'GET',
            // the connection goes to the address we checked, never to a new lookup
            lookup: (_host, _options, callback) => callback(null, pinned.address, pinned.family),
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; JobLinkReader/1.0)', Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en-US,en;q=0.8' },
            timeout: TIMEOUT_MS,
        }, response => {
            const status = response.statusCode || 0;
            const type = String(response.headers['content-type'] || '');
            if (status >= 300 && status < 400 && response.headers.location) {
                response.resume();
                return resolve({ status, location: String(response.headers.location), type, body: '' });
            }
            if (!/text\/html|application\/xhtml/i.test(type)) {
                response.resume();
                return resolve({ status, type, body: '' });
            }
            let size = 0;
            const chunks = [];
            response.on('data', (chunk) => {
                size += chunk.length;
                if (size > MAX_BYTES) {
                    request.destroy();
                    resolve({ status, type, body: Buffer.concat(chunks).toString('utf8') });
                    return;
                }
                chunks.push(chunk);
            });
            response.on('end', () => resolve({ status, type, body: Buffer.concat(chunks).toString('utf8') }));
            response.on('error', reject);
        });
        request.on('timeout', () => request.destroy(new Error('timed out')));
        request.on('error', reject);
        request.end();
    });
}
/** The page's words, without scripts, styles or tags, squeezed to one line (for the pay reader). */
export function pageWords(html) {
    return html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#36;|&dollar;/g, '$').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').slice(0, 200000);
}
/** Reads schema.org JobPosting data (the JSON-LD that job pages give Google), an og:title and the page's words. */
export function readJobPage(html) {
    const out = {};
    for (const block of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
        let data;
        try {
            data = JSON.parse(block[1].trim());
        }
        catch {
            continue;
        }
        const list = Array.isArray(data) ? data : Array.isArray(data?.['@graph']) ? data['@graph'] : [data];
        const job = list.find((item) => String(item?.['@type'] || '').includes('JobPosting'));
        if (!job)
            continue;
        out.title = cleanText(job.title, 140) || out.title;
        out.company = cleanText(job.hiringOrganization?.name, 120) || out.company;
        const site = job.hiringOrganization?.sameAs || job.hiringOrganization?.url;
        if (typeof site === 'string')
            out.companyWebsite = site;
        const place = Array.isArray(job.jobLocation) ? job.jobLocation[0] : job.jobLocation;
        const address = place?.address || {};
        const where = [address.addressLocality, address.addressRegion].filter(Boolean).join(', ');
        out.location = cleanText(where || (job.jobLocationType === 'TELECOMMUTE' ? 'Remote' : ''), 120) || out.location;
        out.pay = payFromBaseSalary(job.baseSalary) || out.pay || null;
        break;
    }
    if (!out.title) {
        const og = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']{1,300})["']/i) || html.match(/<title[^>]*>([^<]{1,300})<\/title>/i);
        if (og)
            out.title = cleanText(og[1].replace(/&amp;/g, '&'), 140);
    }
    if (!out.pay)
        out.pay = parsePay(pageWords(html));
    return out;
}
/** Reads one shared job link under the rules at the top. Never throws. */
export async function readJobLink(raw) {
    if (process.env.WATERFALL_NO_FETCH === '1')
        return { ok: false, reason: 'reading links is off' };
    const clean = sanitizeJobLink(raw);
    if ('error' in clean)
        return { ok: false, reason: clean.error };
    let url = new URL(clean.url);
    try {
        for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
            const pinned = await publicAddressOf(url.hostname);
            if (!pinned)
                return { ok: false, reason: 'the link does not go to a public website' };
            const answer = await fetchOnce(url, pinned);
            if (answer.location) {
                const next = sanitizeJobLink(new URL(answer.location, url).toString());
                if ('error' in next)
                    return { ok: false, reason: 'the link sends visitors somewhere we will not follow' };
                url = new URL(next.url);
                continue;
            }
            if (answer.status >= 400 || !answer.body)
                return { ok: false, reason: `the site answered ${answer.status || 'nothing'}` };
            return { ok: true, ...readJobPage(answer.body) };
        }
        return { ok: false, reason: 'too many redirects' };
    }
    catch (error) {
        return { ok: false, reason: String(error?.message || 'could not read it').slice(0, 80) };
    }
}
//# sourceMappingURL=waterfall-links.js.map