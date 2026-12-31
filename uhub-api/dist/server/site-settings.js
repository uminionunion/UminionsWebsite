// README 13.056 (Salem F, GG, BB, QQ, JJ, A): site settings switched by user id 1 in the Admin Hub → "Site settings".
// Saved on the server (table SiteSettings, one row per setting, value = JSON) and read by every browser when the page
// loads, so a change shows on the NEXT page load / refresh (not live). Missing rows = the defaults below.
// Also each member's own "UnionRadio takes over the front page while something is live" switch (users.unionradio_takeover).
import { Router } from 'express';
import { db } from './db.js';
import { authenticateOptional, requireAuth } from './auth-middleware.js';
export const SITE_SETTING_DEFAULTS = {
    advertiseUpTop: true, // off = the top banner stops rotating and the whole top section is half as tall
    advertiseDownBottom: true, // off = the bottom bar (social links + bottom banner) is gone
    defaultStore: 20, // the far-right column's store when the page opens (1–30; 20 = UnionSAM#20)
    leftCarouselAds: true, // the carousel under the uHome-Hub (bottom left)
    rightCarouselAds: true, // the carousel in the far-right store column
    bookScrollbar: true, // the 10,000-button scrollbar in the middle ("book"); off = on the right, the original layout
    showAccountNumbers: false, // "#817" next to names, for members (admins always see them where they did before)
    monthly24thBackground: '', // picture behind the "Next Union Event" words ('' = the carousel's own picture)
    monthly24thWords: 'Next Union Event: {date} · 9am to 9pm', // {date} = the next 24th
    // 13.058 (Salem E): phones have their own upTop switch and their own extra banners (the desktop switch never reached phones).
    advertiseUpTopMobile: true, // off = the phone's top banner stays on its first picture
    mobileUpTopBanners: [], // extra pictures in the phone's top banner rotation (max 20)
    // 13.058 (Salem H): the titles of the far-right stores 1–30 ("Store 15" etc.); missing = "Store NN".
    storeTitles: {},
    // 13.059 (Salem B.2.9): "Only logged-in users can use Share-A-Thought / Go-Live!" (on by default). Off = logged-out visitors may
    // post too (stored as anonymous visitors in AnonymousPosters, at most 30 a day per connection); switch back on if it gets out of hand.
    shareAThoughtNeedsLogin: true,
    goLiveNeedsLogin: true,
    // 22.030 (Salem, 2026-12-17): the big platinum record button at the top of the phone layout. Off (the default) = everyone can use it,
    // logged-out visitors too (kept as anonymous visitors, same 30-a-day limit per connection); on = only logged-in members.
    frontPageMicNeedsLogin: false,
    // 13.060 (Salem A): the Quest 115 switch. On = logged-out visitors can read the World Feed (posting, replies, votes still need an
    // account); off = they see "Log-in to: View & Use" (the 13.055 behaviour). Only user id 1 changes it (Admin Hub → Site settings → Posting).
    worldFeedVisitorsCanRead: true,
    // 22.041 (Salem I): "Bux From TheGardenBux Being Given Out: Yes or no?" Yes (the default) = a TheGardenBux post that reaches +10, +20 …
    // pays its poster a Black ticket; No = paused (a mark reached meanwhile is paid at that post's next vote after Yes). User id 1 only.
    gardenBuxGivingTickets: true,
    // README-UnionWaterfall11.md (V5.01.01, UnionWaterfall#11): on (the default) = the server reads a shared job link's own page, under strict
    // safety rules (waterfall-links.ts), to find its pay, company and location; off = only what the member typed is checked.
    waterfallReadLinks: true,
    // README-UnionWaterfall11.md: the paid business tiers (High $20/month, High-High $100/week, High-High-High $100/day, paid in unionDollars).
    // Off (the default) = nobody can buy one; the free business plan (10 postings a month) keeps working. Only user id 1 switches it.
    waterfallBusinessPaidTiers: false,
    // 22.047 (Salem F): crypto withdrawals are READY but commented out and off. To turn them on later, uncomment this line, the toggle in
    // SiteSettingsPanel.tsx and the lines marked CRYPTO in server/store/withdrawals.ts + SellerAccountPanel.tsx (README 23.4).
    // withdrawCryptoOpen: false,
};
const SETTINGS_ADMIN_ID = 1; // Salem: "user id 1" only
const PICTURE = /^\/(api\/uploads|includesUserPictures|defaultUminionUassets)\/[A-Za-z0-9._\-/,]+\.(jpe?g|png|gif|webp)$/i;
const clean = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, max);
/** Checks one value; returns undefined when it is not allowed (then it is not saved). */
function checked(key, value) {
    const fallback = SITE_SETTING_DEFAULTS[key];
    if (typeof fallback === 'boolean')
        return typeof value === 'boolean' ? value : undefined;
    if (key === 'defaultStore') {
        const n = Number(value);
        return Number.isInteger(n) && n >= 1 && n <= 30 ? n : undefined;
    }
    if (key === 'monthly24thBackground') {
        const url = clean(value, 400);
        return url === '' || (PICTURE.test(url) && !url.includes('..')) ? url : undefined;
    }
    if (key === 'monthly24thWords') {
        const words = clean(value, 200);
        return words || undefined;
    }
    if (key === 'mobileUpTopBanners') {
        if (!Array.isArray(value) || value.length > 20)
            return undefined;
        const out = [];
        for (const item of value) {
            const url = clean(item?.image_url, 400);
            if (!PICTURE.test(url) || url.includes('..'))
                return undefined;
            const site = clean(item?.website, 400);
            if (site && !/^https:\/\/[^\s"'<>]+$/i.test(site))
                return undefined;
            out.push(site ? { image_url: url, website: site } : { image_url: url });
        }
        return out;
    }
    if (key === 'storeTitles') {
        if (!value || typeof value !== 'object' || Array.isArray(value))
            return undefined;
        const out = {};
        for (const [n, title] of Object.entries(value)) {
            const number = Number(n);
            if (!Number.isInteger(number) || number < 1 || number > 30)
                return undefined;
            const words = clean(title, 60);
            if (words)
                out[String(number)] = words;
        }
        return out;
    }
    return undefined;
}
let cache = null;
export async function siteSettings() {
    if (cache && Date.now() - cache.at < 10000)
        return cache.values;
    const rows = await db.selectFrom('SiteSettings').select(['key', 'value']).execute().catch(() => []);
    const values = { ...SITE_SETTING_DEFAULTS };
    for (const row of rows) {
        if (!(row.key in SITE_SETTING_DEFAULTS))
            continue;
        try {
            const ok = checked(row.key, JSON.parse(row.value));
            if (ok !== undefined)
                values[row.key] = ok;
        }
        catch { /* a hand-edited value that is not JSON: the default stays */ }
    }
    cache = { values: values, at: Date.now() };
    return cache.values;
}
const router = Router();
router.get('/api/site-settings', async (_req, res) => {
    try {
        res.set('Cache-Control', 'no-store');
        res.json({ settings: await siteSettings() });
    }
    catch (error) {
        console.error('[SITE SETTINGS] read failed:', error);
        res.json({ settings: SITE_SETTING_DEFAULTS });
    }
});
router.put('/api/site-settings', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        if (userId !== SETTINGS_ADMIN_ID)
            return res.status(403).json({ error: 'Only the site owner (user id 1) can change site settings.' });
        const changes = (req.body && typeof req.body === 'object' ? req.body.settings : null) || {};
        const saved = [];
        const refused = [];
        for (const [key, value] of Object.entries(changes)) {
            if (!(key in SITE_SETTING_DEFAULTS)) {
                refused.push(key);
                continue;
            }
            const ok = checked(key, value);
            if (ok === undefined) {
                refused.push(key);
                continue;
            }
            await db.insertInto('SiteSettings').values({ key, value: JSON.stringify(ok), updated_at: new Date().toISOString(), updated_by: userId })
                .onConflict(oc => oc.column('key').doUpdateSet({ value: JSON.stringify(ok), updated_at: new Date().toISOString(), updated_by: userId })).execute();
            saved.push(key);
        }
        cache = null;
        if (refused.length && !saved.length)
            return res.status(400).json({ error: `Not saved (not allowed): ${refused.join(', ')}` });
        res.json({ settings: await siteSettings(), saved, refused });
    }
    catch (error) {
        console.error('[SITE SETTINGS] save failed:', error);
        res.status(500).json({ error: 'Could not save the site settings' });
    }
});
/** 13.056 (Salem A): your own switch. Guests always get the takeover (they have no settings). */
router.get('/api/my/radio-takeover', authenticateOptional, async (req, res) => {
    const userId = Number(req.user?.userId) || 0;
    if (!userId)
        return res.json({ takeover: true });
    const row = await db.selectFrom('users').select('unionradio_takeover').where('id', '=', userId).executeTakeFirst().catch(() => undefined);
    res.json({ takeover: row ? Number(row.unionradio_takeover ?? 1) !== 0 : true });
});
router.put('/api/my/radio-takeover', requireAuth, async (req, res) => {
    const userId = Number(req.user?.userId) || 0;
    if (typeof req.body?.takeover !== 'boolean')
        return res.status(400).json({ error: 'takeover must be true or false' });
    await db.updateTable('users').set({ unionradio_takeover: req.body.takeover ? 1 : 0 }).where('id', '=', userId).execute();
    res.json({ takeover: req.body.takeover });
});
export default router;
//# sourceMappingURL=site-settings.js.map