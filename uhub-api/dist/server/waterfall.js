// README-UnionWaterfall11.md (V5.01.01 ItBegins, Salem 2026-12-28) + README-UnionWaterfall11.md: UnionWaterfall#11, the job board behind
// TheWaterfallButton (pink U$ logo: phones' bottom bar rotation, desktop button 20 on button page 2 (v5.01.02, was 24)).
//
//   Goal (Salem): "No board today promises that a job is real, that an applicant is real, or that anyone will answer." Free for everyone;
//   for people first (signed-in members most of all), AI agents welcome after them; only work that pays $30.22+/hr and/or $62,500+/yr.
//
//   Two endless 3×3 grids:
//     Looking for Work    = jobs: links members found (LinkedIn, Indeed, ZipRecruiter … one colour each), screenshots, business postings.
//     Looking for Workers = anonymous tiles: what a member does and has done, never a name, gender, picture or location.
//   Posting (logged in, up to 100 per 3 hours): a link OR a picture is required, price / company / location / website optional. The pay is
//     looked for in what they typed, then in the title, then (switch on) on the link's own page (waterfall-links.ts, read safely). No pay
//     found, or under the floor = rejected + a umiMail with a Contest button. Contested = back up, and user id 1 is told (Admin Hub →
//     UnionWaterfall#11) to keep it, take it down, and/or ban the poster (ban, 7 days, 30 days).
//   Applying (logged in, up to 100 per 3 hours): a business posting = inside (the business gets a umiMail + a conversation with
//     "Candidate W-XXXX", name hidden until the candidate presses Reveal); anything else = the cleaned link opens in a new tab.
//   Contributions (approved shares in the last 7 days): 10+ blue tile and a top-3 place, 25+ purple and 10 top-3 showings a day (max 70 a
//     week, shortfall carried to tomorrow), 100+ gold and the 5th, 15th, 25th … places. They also turn on users.is_special_user,
//     is_special_special_user, is_special_special_special_user (kept on once earned).
//   Businesses: a card (name, location, website; logo/background optional) that user id 1 verifies; postings wait until then. 10 postings a
//     month, 10 per job title a year; paid tiers (unionDollars; W.009: one-time purchases): High $20/day = 25 a month, High-High $100/week = 25 a week
//     + Resumés, umiMail to tiles and AI agents' tiles, High-High-High $200/month = all that and also the 5th, 15th, 25th … places in Looking for Work. Paid tiers are OFF until user id 1 switches them on
//     (Admin Hub → Site settings → "UnionWaterfall#11 paid business tiers"): the Union never pays anything, a member pays only after they
//     press Buy, and every unionDollar goes through the ledger + UnionDollarLog (store/wallet.ts ledgerRow).
//   Examples: in the preview only (UMINION_ENVIRONMENT=preview) a set of example tiles/postings for every tier is added (waterfall-examples.ts);
//     production never shows rows marked is_example.
import { Router } from 'express';
import path from 'path';
import { randomUUID, randomBytes, createHash } from 'crypto';
import { sql } from 'kysely';
import { db } from './db.js';
import { requireAuth, authenticateOptional } from './auth-middleware.js';
import { storeUploadedPicture, PHONE_PICTURE_EXTENSIONS } from './safe-picture.js';
import { pictureAssetUrl, queuePictureAsset } from './picture-assets.js';
import { sendSystemNotice, sendNotices } from './umimail.js';
import { promises as fsp } from 'fs';
import { unionTokenBalance, unionTokenPacks, packFor, packQuantity, logUnionTokens, WALLET_NAME } from './union-tokens.js';
import { addInventoryItemIn } from './inventory.js';
import { softDelete } from './soft-delete.js';
import { siteSettings } from './site-settings.js';
import { makeRateLimiter } from './request-guards.js';
import { ledgerRow } from './store/wallet.js';
import { unionDollarsOf } from './store/union-dollars.js';
import { recordTrace } from './error-trace.js';
import { readJobLink } from './waterfall-links.js';
import { noteWaterfall } from './waterfall-stats.js';
import { PAY_FLOOR_TEXT, POSTS_PER_WINDOW, APPLIES_PER_WINDOW, LIMIT_WINDOW_MS, BUSINESS_TIERS, BUSINESS_POSTS_PER_TITLE_PER_YEAR, PERIOD_MS, TOP3_SHOWINGS_PER_DAY, VIEWS_SHOWN_FROM, CLICKS_SHOWN_FROM, SOURCE_LOOK, KNOWN_JOB_SITES, TIER_USER_COLUMN, TIER_NAME, parsePay, payMeetsFloor, payLabel, sanitizeJobLink, cleanCompanyWebsite, contributorTier, jobTitleKey, orderWorkers, orderJobs, cleanText, ROLES_PER_MEMBER, LOOKING_DAYS, RESUME_MAX_BYTES, AI_MAIL_TOKENS, MIN_BASE_DEFAULT, RESUME_MIN_TIER, AI_TILES_MIN_TIER, HIGH_POST_DAYS, PHOTO_DUMP_DAYS, PHOTO_DUMP_MAX, FEATURED_SHOWINGS_PER_DAY, featuredOwed, STREAK_KEEPS_LISTED_FROM, cleanRole, roleMinimum, multiplierLines, listedNow, resumeKind, tierAtLeast, showMonths, } from './waterfall-rules.js';
export const WATERFALL_TITLE = 'UnionWaterfall#11';
export const WATERFALL_INTRO = 'This is a Job Board For $30.22+ and/or $62,500+ work. Post any work you see of that range here; and: "Find People Looking For Work" only in that Range+ here, in: "UnionWaterfall#11".';
export const WATERFALL_GOAL = 'No board today promises that a job is real, that an applicant is real, or that anyone will answer. A board that fixes those three, and puts full-time jobs and same-day shifts in one app, beats everything out there.';
export const COMPANY_SITE_NOTE = "It's Recommended to Apply through a Company's Website for any of their Job Postings. You get placed in a different pile when you apply through a company's website. Be in that pile.";
export const WATERFALL_ADMIN_ID = 1;
export const CONTEST_LINK_PREFIX = 'waterfall-contest:'; // a umiMail whose link is this + a post id shows the Contest button (UmiMailPanel.tsx)
const PAGE = 9 * 3; // three rows of three, three times: 27 tiles per page of the endless scroll
const now = () => new Date().toISOString();
const dayOf = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 10);
const ago = (ms) => new Date(Date.now() - ms).toISOString();
const asId = (value) => { const n = Number(value); return Number.isInteger(n) && n > 0 ? n : null; };
const isProduction = () => String(process.env.UMINION_ENVIRONMENT || '').trim().toLowerCase() === 'production';
/** Rows marked is_example are shown everywhere except production (README-UnionWaterfall11.md). */
const showExamples = () => !isProduction();
const uploadDirectory = () => path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), 'uploads', 'waterfall');
function traceError(error, req, area) {
    console.error(`[WATERFALL] ${area}:`, error);
    recordTrace({ source: 'api', error, req, area: `UnionWaterfall#11 ${area}` });
}
const fail = (res, status, error, extra = {}) => res.status(status).json({ error, ...extra });
// ---------------------------------------------------------------- bans
export async function activeBan(userId) {
    if (!userId || userId === WATERFALL_ADMIN_ID)
        return null;
    return db.selectFrom('WaterfallBans').select(['id', 'kind', 'until', 'reason']).where('user_id', '=', userId).where('lifted_at', 'is', null)
        .where(eb => eb.or([eb('until', 'is', null), eb('until', '>', now())])).orderBy('id', 'desc').executeTakeFirst();
}
const banText = (ban) => ban.kind === 'ban'
    ? "You've been banned from posting in UnionWaterfall#11. Please Contact an Admin if you think this is Wrong or a Mistake."
    : `You can't post in UnionWaterfall#11 until ${new Date(ban.until || Date.now()).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}. Please Contact an Admin if you think this is Wrong or a Mistake.`;
// ---------------------------------------------------------------- contributions and tiers
export async function weekContributions(userId) {
    const row = await db.selectFrom('WaterfallPosts').select(db.fn.countAll().as('n')).where('user_id', '=', userId)
        .where('kind', 'in', ['link', 'picture']).where('status', 'in', ['live', 'contested']).where('created_at', '>=', ago(PERIOD_MS.week)).executeTakeFirst();
    return Number(row?.n || 0);
}
/** Turns on the users table's special switches for the tier reached (never off by itself; Salem can flip them by hand). */
async function raiseSpecialSwitches(userId, tier) {
    const columns = tier === 'gold100' ? ['blue10', 'purple25', 'gold100'] : tier === 'purple25' ? ['blue10', 'purple25'] : tier === 'blue10' ? ['blue10'] : [];
    if (!columns.length)
        return;
    const set = {};
    for (const t of columns)
        set[TIER_USER_COLUMN[t]] = 1;
    await db.updateTable('users').set(set).where('id', '=', userId).execute().catch(() => undefined);
}
async function bumpDaily(kind, id, field, by = 1, day = dayOf()) {
    await db.insertInto('WaterfallDaily').values({ day, target_kind: kind, target_id: id, [field]: by })
        .onConflict(oc => oc.columns(['day', 'target_kind', 'target_id']).doUpdateSet({ [field]: sql `${sql.ref(field)} + ${by}` })).execute();
}
export const tierNow = (b) => b && b.tier !== 'free' && b.tier_until && b.tier_until > now() && (b.tier in BUSINESS_TIERS) ? b.tier : 'free';
export async function businessOf(userId) {
    return db.selectFrom('WaterfallBusinesses').selectAll().where('user_id', '=', userId).executeTakeFirst();
}
/** Keeps the users table's business switches the same as the business's verdict and running tier. */
async function syncBusinessSwitches(userId) {
    const b = await businessOf(userId);
    const tier = tierNow(b);
    await db.updateTable('users').set({
        is_business_user: b?.status === 'verified' ? 1 : 0, is_high_business_user: tier === 'high' ? 1 : 0,
        is_high_high_business_user: tier === 'high_high' ? 1 : 0, is_high_high_high_business_user: tier === 'high_high_high' ? 1 : 0,
    }).where('id', '=', userId).execute().catch(() => undefined);
}
function businessCard(b) {
    if (!b)
        return null;
    return { name: b.name, location: b.location, website: b.website, logo_url: b.logo_url, background_url: b.background_url ? pictureAssetUrl(b.background_url) || b.background_url : null,
        verified: b.status === 'verified', tier: tierNow(b), tierName: BUSINESS_TIERS[tierNow(b)].name, example: !!b.is_example,
        paid: tierNow(b) !== 'free' && b.status !== 'refused' }; // W.010: the purple check by the name
}
/** How many business postings are left now, and for this job title this year. */
export async function businessAllowance(userId, titleKey) {
    const b = await businessOf(userId);
    const tier = BUSINESS_TIERS[tierNow(b)];
    const since = ago(tier.postsPer === 'week' ? PERIOD_MS.week : PERIOD_MS.month);
    const inPeriod = Number((await db.selectFrom('WaterfallPosts').select(db.fn.countAll().as('n')).where('user_id', '=', userId).where('kind', '=', 'business')
        .where('status', '!=', 'rejected').where('created_at', '>=', since).executeTakeFirst())?.n || 0);
    const forTitle = titleKey ? Number((await db.selectFrom('WaterfallPosts').select(db.fn.countAll().as('n')).where('user_id', '=', userId).where('kind', '=', 'business')
        .where('status', '!=', 'rejected').where('job_title_key', '=', titleKey).where('created_at', '>=', ago(365 * 86400000)).executeTakeFirst())?.n || 0) : 0;
    return { tier: tierNow(b), allowed: tier.posts, per: tier.postsPer, used: inPeriod, left: Math.max(0, tier.posts - inPeriod), titleUsed: forTitle,
        titleLeft: Math.max(0, BUSINESS_POSTS_PER_TITLE_PER_YEAR - forTitle) };
}
// ---------------------------------------------------------------- the feeds
const rowToJob = (p, business, extra = {}) => {
    const source = (p.source in SOURCE_LOOK ? p.source : 'company');
    const look = SOURCE_LOOK[source];
    const example = p.is_example ? safeJson(p.example_look) : null;
    return {
        id: Number(p.id), kind: p.kind, source, sourceName: look.name, colour: look.colour, textColour: look.text,
        url: p.url || null, picture: p.picture_url ? (pictureAssetUrl(p.picture_url) || p.picture_url) : null, pictureOriginal: p.picture_url || null,
        title: p.title, company: p.company, location: p.location, companyWebsite: p.company_website, description: p.description,
        pay: p.pay_high_cents ? payLabel({ lowCents: p.pay_low_cents || p.pay_high_cents, highCents: p.pay_high_cents, unit: (p.pay_unit || 'hour') }) : '',
        postedByAi: !!p.posted_by_ai, underReview: p.status === 'contested', createdAt: p.created_at, example: !!p.is_example, exampleNote: example?.note || null,
        business: p.kind === 'business' ? businessCard(business) : null, featured: !!extra.featured, applied: !!extra.applied, mine: !!extra.mine,
        applyInside: p.kind === 'business', knownSite: KNOWN_JOB_SITES.has(source),
    };
};
function safeJson(text) { try {
    return text ? JSON.parse(String(text)) : null;
}
catch {
    return null;
} }
const feedCache = new Map();
const FEED_TTL = 20 * 60000;
function cacheGet(key) { const hit = feedCache.get(key); if (hit && Date.now() - hit.at < FEED_TTL)
    return hit; feedCache.delete(key); return null; }
function cacheSet(key, value) {
    if (feedCache.size > 400)
        for (const [k, v] of feedCache)
            if (Date.now() - v.at > FEED_TTL || feedCache.size > 300)
                feedCache.delete(k);
    feedCache.set(key, { ...value, at: Date.now() });
}
export const forgetFeeds = () => feedCache.clear();
const words = (q) => cleanText(q, 80).toLowerCase().split(/\s+/).filter(w => w.length >= 2).slice(0, 6);
const likeAll = (columns, terms) => terms.map(term => sql `(${sql.join(columns.map(c => sql `lower(coalesce(${sql.ref(c)}, '')) LIKE ${`%${term.replace(/[%_]/g, '')}%`}`), sql ` OR `)})`);
/**
 * W.010 (Salem): High-High-High businesses whose postings take the 5th, 15th, 25th … places now, with how many showings each is still owed
 * (100 a paid day; a day that fell short carries over, up to 30 days after the payment ends). A business user id 1 refused gets none.
 */
async function featuredBusinesses(nowMs = Date.now()) {
    const since = new Date(nowMs - (31 + 30) * 86400000).toISOString();
    const payments = await db.selectFrom('WaterfallTierPayments as t').innerJoin('WaterfallBusinesses as b', 'b.user_id', 't.user_id')
        .select(['t.user_id', 't.starts_at', 't.ends_at']).where('t.tier', '=', 'high_high_high').where('t.refunded_at', 'is', null).where('t.ends_at', '>', since)
        .where('b.status', '!=', 'refused').where('b.is_example', '=', 0).execute();
    const byUser = new Map();
    for (const p of payments)
        byUser.set(Number(p.user_id), [...(byUser.get(Number(p.user_id)) || []), { startsAt: p.starts_at, endsAt: p.ends_at }]);
    const out = new Map();
    for (const [userId, list] of byUser) {
        const first = list.map(p => p.startsAt).sort()[0];
        const shown = Number((await sql `SELECT COALESCE(SUM(d.featured), 0) AS n FROM WaterfallDaily d JOIN WaterfallPosts p ON p.id = d.target_id
      WHERE d.target_kind = 'post' AND p.user_id = ${userId} AND d.day >= ${first.slice(0, 10)}`.execute(db)).rows[0]?.n || 0);
        const { owed, featured } = featuredOwed(list, shown, nowMs);
        if (featured)
            out.set(userId, owed);
    }
    return out;
}
async function jobsFeed(seed, q, source) {
    const terms = words(q);
    const src = typeof source === 'string' && source in SOURCE_LOOK ? source : '';
    const key = `jobs|${seed}|${terms.join(' ')}|${src}`;
    const hit = cacheGet(key);
    if (hit)
        return hit;
    let query = db.selectFrom('WaterfallPosts').select(['id', 'user_id', 'kind', 'posted_by_ai', 'created_at']).where('status', 'in', ['live', 'contested'])
        .where(eb => eb.or([eb('ends_at', 'is', null), eb('ends_at', '>', now())])); // W.010: a High posting's 7 days
    if (!showExamples())
        query = query.where('is_example', '=', 0);
    if (src)
        query = query.where('source', '=', src);
    for (const clause of likeAll(['title', 'company', 'location', 'description', 'source'], terms))
        query = query.where(clause);
    const rows = await query.orderBy('id', 'desc').limit(5000).execute();
    // ~~featuredUsers = verified businesses with High-High-High running~~ (W.010: paid businesses not refused, with catch-up; featuredBusinesses)
    const featuring = await featuredBusinesses();
    const exampleFeatured = showExamples() ? new Set((await db.selectFrom('WaterfallPosts').select(['id', 'example_look']).where('is_example', '=', 1).execute())
        .filter(r => safeJson(r.example_look)?.featured).map(r => Number(r.id))) : new Set();
    const today = new Map((await db.selectFrom('WaterfallDaily').select(['target_id', 'featured']).where('day', '=', dayOf()).where('target_kind', '=', 'post').execute())
        .map(r => [Number(r.target_id), Number(r.featured)]));
    const cards = rows.map(r => ({ id: Number(r.id), isAi: !!r.posted_by_ai, createdAt: r.created_at,
        featured: (r.kind === 'business' && featuring.has(Number(r.user_id))) || exampleFeatured.has(Number(r.id)), featuredToday: today.get(Number(r.id)) || 0,
        owed: r.kind === 'business' ? featuring.get(Number(r.user_id)) || 0 : 0 }));
    const ids = orderJobs(cards, 3000);
    const featured = new Set(cards.filter(c => c.featured).map(c => c.id));
    const value = { ids, top3: new Set(), gold: new Set(), featured };
    cacheSet(key, value);
    return cacheGet(key);
}
// ---------------------------------------------------------------- v5.01.09: roles (each its own tile), the Min, Resumé access
const resumeDirectory = () => path.join(process.env.DATA_DIRECTORY || path.join(process.cwd(), 'data'), 'waterfall-resumes'); // never served by /data or /api/uploads
/** The Min's base: $30.22/hr and $62,500/yr unless user id 1 changed them (Admin Hub → UnionWaterfall#11). */
export async function minBase() {
    const rows = await db.selectFrom('WaterfallSettings').select(['key', 'value']).where('key', 'in', ['min_hourly_cents', 'min_yearly_cents']).execute().catch(() => []);
    const read = (key, fallback) => { const n = Number(rows.find(r => r.key === key)?.value); return Number.isInteger(n) && n > 0 ? n : fallback; };
    return { hourlyCents: read('min_hourly_cents', MIN_BASE_DEFAULT.hourlyCents), yearlyCents: read('min_yearly_cents', MIN_BASE_DEFAULT.yearlyCents) };
}
const jsonList = (text) => { const v = safeJson(text); return Array.isArray(v) ? v : []; };
export function roleOf(r) {
    const role = cleanRole({ role: r.role, months: Number(r.months) || 0, notes: jsonList(r.notes_json), trades: jsonList(r.trades_json).map((t) => ({ name: t?.name, months: t?.months })),
        degrees: jsonList(r.degrees_json), mainLanguage: r.main_language, multilingual: !!r.multilingual, languages: r.languages || '',
        desiredLocation: r.desired_location || '', workModes: jsonList(r.work_modes) });
    return { ...role, role: String(r.role || role.role), id: Number(r.id), position: Number(r.position) || 0, hasResume: !!r.resume_path, resumeKind: r.resume_kind || null };
}
/**
 * W.010 (Salem): any paid rank (High and up) opens Resumés and umiMail to people; High-High and up also AI agents' tiles. Paying is enough
 * (user id 1 is told when a business paid before being approved); a business user id 1 refused (pulled back) loses them.
 * ~~A business sees Resumés … when user id 1 verified it and a High-High (or higher) tier is running.~~
 */
export async function resumeAccess(userId) {
    if (!userId)
        return { ok: false, ai: false, verified: false, tier: 'free' };
    if (userId === WATERFALL_ADMIN_ID)
        return { ok: true, ai: true, verified: true, tier: 'high_high_high' };
    const b = await businessOf(userId);
    const tier = tierNow(b);
    const open = !!b && b.status !== 'refused';
    return { ok: open && tierAtLeast(tier, RESUME_MIN_TIER), ai: open && tierAtLeast(tier, AI_TILES_MIN_TIER), verified: b?.status === 'verified', tier };
}
async function weekCountsOf(userIds) {
    const counts = new Map();
    if (userIds.length)
        for (const c of await db.selectFrom('WaterfallPosts').select(['user_id', db.fn.countAll().as('n')]).where('user_id', 'in', userIds)
            .where('kind', 'in', ['link', 'picture']).where('status', 'in', ['live', 'contested']).where('created_at', '>=', ago(PERIOD_MS.week)).groupBy('user_id').execute())
            counts.set(Number(c.user_id), Number(c.n));
    return counts;
}
async function workersFeed(seed, q, seeAi) {
    const terms = words(q);
    const key = `workers|${seed}|${terms.join(' ')}|${seeAi ? 'ai' : 'people'}`;
    const hit = cacheGet(key);
    if (hit)
        return hit;
    let query = db.selectFrom('WaterfallRoles as r').innerJoin('WaterfallProfiles as p', 'p.id', 'r.profile_id')
        .select(['r.id', 'r.role', 'r.user_id', 'p.is_ai', 'p.is_example', 'p.example_week', 'p.looking', 'p.looking_until']).where('p.visible', '=', 1);
    if (!showExamples())
        query = query.where('p.is_example', '=', 0);
    if (!seeAi)
        query = query.where('p.is_ai', '=', 0);
    for (const clause of likeAll(['r.role', 'r.notes_json', 'r.trades_json', 'r.degrees_json', 'r.languages', 'r.desired_location'], terms))
        query = query.where(clause);
    const all = await query.limit(20000).execute();
    const weekCounts = await weekCountsOf([...new Set(all.map(r => Number(r.user_id)).filter(Boolean))]);
    const rows = all.filter(r => r.is_example || listedNow(r, weekCounts.get(Number(r.user_id)) || 0));
    const showings = await db.selectFrom('WaterfallDaily').select(['day', 'target_id', 'top3']).where('target_kind', '=', 'role').where('day', '>=', dayOf(Date.now() - 6 * 86400000)).execute();
    const today = dayOf();
    const yesterday = dayOf(Date.now() - 86400000);
    const cardOf = (r) => {
        const id = Number(r.id);
        const tier = contributorTier(r.is_example ? Number(r.example_week) : weekCounts.get(Number(r.user_id)) || 0);
        const mine = showings.filter(s => Number(s.target_id) === id);
        const y = mine.find(s => s.day === yesterday)?.top3 || 0;
        return { id, tier, isAi: !!r.is_ai, todayTop3: mine.find(s => s.day === today)?.top3 || 0, weekTop3: mine.reduce((sum, s) => sum + Number(s.top3), 0),
            owedFromYesterday: tier === 'purple25' ? Math.max(0, TOP3_SHOWINGS_PER_DAY - Number(y)) : 0 };
    };
    // Salem: a business's search finds Roles first, then words in Notes (and the rest of the tile).
    const inRole = (r) => terms.every(t => String(r.role || '').toLowerCase().includes(t));
    const first = terms.length ? rows.filter(inRole) : rows;
    const second = terms.length ? rows.filter(r => !inRole(r)) : [];
    const ids = [...orderWorkers(first.map(cardOf), seed, 3000), ...(second.length ? orderWorkers(second.map(cardOf), `${seed}-notes`, 3000) : [])].slice(0, 3000);
    const tierOf = new Map([...first, ...second].map(r => [Number(r.id), cardOf(r).tier]));
    const top3 = new Set();
    const gold = new Set();
    ids.forEach((id, index) => {
        if (index % 10 < 3 && tierOf.get(id) === 'purple25')
            top3.add(index);
        if (index % 10 === 4 && tierOf.get(id) === 'gold100')
            gold.add(index);
    });
    cacheSet(key, { ids, top3, gold, featured: new Set() });
    return cacheGet(key);
}
/** The tiles: Role (top left), Notes under it, the Min and the wage multipliers on the right, the Resumé / mail / robot buttons top right. */
async function workerCards(ids, viewerId, access) {
    if (!ids.length)
        return [];
    const rows = await db.selectFrom('WaterfallRoles as r').innerJoin('WaterfallProfiles as p', 'p.id', 'r.profile_id')
        .select(['r.id', 'r.profile_id', 'r.user_id', 'r.position', 'r.role', 'r.months', 'r.notes_json', 'r.trades_json', 'r.degrees_json', 'r.main_language', 'r.multilingual', 'r.languages',
        'r.desired_location', 'r.work_modes',
        'r.resume_path', 'r.resume_kind', 'p.code', 'p.is_ai', 'p.is_example', 'p.example_week']).where('r.id', 'in', ids).execute();
    const counts = await weekCountsOf([...new Set(rows.map(r => Number(r.user_id)).filter(Boolean))]);
    const base = await minBase();
    const byId = new Map(rows.map(r => [Number(r.id), r]));
    return ids.map(id => byId.get(id)).filter(Boolean).map(r => {
        const tier = contributorTier(r.is_example ? Number(r.example_week) : counts.get(Number(r.user_id)) || 0);
        const role = roleOf(r);
        const mine = !!viewerId && Number(r.user_id) === viewerId;
        const real = !r.is_example && !!r.user_id;
        return { id: role.id, profileId: Number(r.profile_id), code: r.code, role: role.role, months: role.months, monthsText: showMonths(role.months), notes: role.notes,
            min: roleMinimum(role, base).text, multipliers: multiplierLines(role), tier, tierName: TIER_NAME[tier], isAi: !!r.is_ai, example: !!r.is_example, mine,
            hasResume: role.hasResume, canResume: role.hasResume && (mine || access.ok), canMail: access.ok && real && !mine && !r.is_ai, canAiMail: access.ai && real && !mine && !!r.is_ai };
    });
}
export async function analyse(input) {
    let pay = parsePay(input.payText);
    let foundIn = pay ? 'typed' : null;
    if (!pay) {
        pay = parsePay(`${input.title} ${input.description}`);
        if (pay)
            foundIn = 'title';
    }
    const out = { pay, foundIn };
    if (input.url && input.readLinks) {
        const found = await readJobLink(input.url);
        if (found.ok) {
            out.title = found.title;
            out.company = found.company;
            out.location = found.location;
            out.companyWebsite = found.companyWebsite ? cleanCompanyWebsite(found.companyWebsite) : null;
            if (!out.pay && found.pay) {
                out.pay = found.pay;
                out.foundIn = 'link';
            }
        }
        else
            out.linkNote = found.reason;
    }
    return out;
}
// ---------------------------------------------------------------- router
const router = Router();
const reportsPerHour = makeRateLimiter(20, 3600000);
const messagesPerHour = makeRateLimiter(120, 3600000);
const seenPerMinute = makeRateLimiter(120, 60000);
const editsPerHour = makeRateLimiter(60, 3600000);
const viewerKey = (req) => {
    const userId = Number(req.user?.userId) || 0;
    if (userId)
        return `u${userId}`;
    const client = cleanText(req.body?.viewer ?? req.query.viewer, 40).replace(/[^A-Za-z0-9-]/g, '');
    return client ? `c${createHash('sha256').update(client).digest('hex').slice(0, 20)}` : '';
};
const seedOf = (value) => cleanText(value, 40).replace(/[^A-Za-z0-9-]/g, '') || 'start';
router.get('/api/waterfall/feed/jobs', authenticateOptional, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        const offset = Math.max(0, Math.min(3000, Number(req.query.offset) || 0));
        const feed = await jobsFeed(seedOf(req.query.seed), req.query.q, req.query.source);
        const ids = feed.ids.slice(offset, offset + PAGE);
        const unique = [...new Set(ids)];
        const rows = unique.length ? await db.selectFrom('WaterfallPosts').selectAll().where('id', 'in', unique).execute() : [];
        const businesses = new Map();
        const bizUsers = [...new Set(rows.filter(r => r.kind === 'business').map(r => Number(r.user_id)))];
        if (bizUsers.length)
            for (const b of await db.selectFrom('WaterfallBusinesses').selectAll().where('user_id', 'in', bizUsers).execute())
                businesses.set(Number(b.user_id), b);
        const exampleBusiness = (p) => { const look = safeJson(p.example_look); return look?.business ? { ...look.business, id: 0, user_id: null, status: look.business.verified ? 'verified' : 'waiting', tier: look.business.tier || 'free', tier_until: '9999', is_example: 1 } : undefined; };
        const applied = userId && unique.length ? new Set((await db.selectFrom('WaterfallApplications').select('post_id').where('user_id', '=', userId).where('post_id', 'in', unique).execute()).map(r => Number(r.post_id))) : new Set();
        const byId = new Map(rows.map(r => [Number(r.id), r]));
        const jobs = ids.map((id, i) => {
            const p = byId.get(id);
            if (!p)
                return null;
            const featured = feed.featured.has(id) && (offset + i + 1) % 10 === 5;
            return rowToJob(p, p.is_example ? exampleBusiness(p) : businesses.get(Number(p.user_id)), { applied: applied.has(id), mine: !!userId && Number(p.user_id) === userId, featured });
        }).filter(Boolean);
        // featured showings counted for the High-High-High queue
        for (const job of jobs)
            if (job.featured)
                void bumpDaily('post', job.id, 'featured');
        if (!offset)
            noteWaterfall('feed_jobs');
        res.set('Cache-Control', 'no-store, private').json({ jobs, more: offset + PAGE < feed.ids.length, next: offset + PAGE, total: feed.ids.length });
    }
    catch (error) {
        traceError(error, req, 'jobs feed');
        fail(res, 500, 'Could not load the jobs.');
    }
});
router.get('/api/waterfall/feed/workers', authenticateOptional, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        const offset = Math.max(0, Math.min(3000, Number(req.query.offset) || 0));
        const access = await resumeAccess(userId);
        const feed = await workersFeed(seedOf(req.query.seed), req.query.q, access.ai);
        const ids = feed.ids.slice(offset, offset + PAGE);
        const cards = await workerCards([...new Set(ids)], userId, access);
        const byId = new Map(cards.map(c => [c.id, c]));
        const workers = ids.map(id => byId.get(id)).filter(Boolean);
        // showings for the 25+ (top 3) and 100+ (5th, 15th …) queues
        ids.forEach((id, i) => {
            if (feed.top3.has(offset + i))
                void bumpDaily('role', id, 'top3');
            if (feed.gold.has(offset + i))
                void bumpDaily('role', id, 'featured');
        });
        if (!offset)
            noteWaterfall('feed_workers');
        res.set('Cache-Control', 'no-store, private').json({ workers, more: offset + PAGE < feed.ids.length, next: offset + PAGE, total: feed.ids.length, access: access.ok, aiAccess: access.ai, aiMailTokens: AI_MAIL_TOKENS });
    }
    catch (error) {
        traceError(error, req, 'workers feed');
        fail(res, 500, 'Could not load the people looking for work.');
    }
});
/** A tile or posting was on screen (counted once per viewer per day). Logged-out visitors count too, by a random key their browser keeps. */
// V5.01.01 (Salem, Dec 30): the U$ button at the bottom left of a member's profile. A 3x3 endless grid of the job shares and job pictures that
// member (a person or a business) put on UnionWaterfall#11, newest first, only the last 14 days. Logged-in viewers only. Anonymous
// "Looking for Workers" tiles are NEVER listed here: a tile has no name on it, ever.
export const PROFILE_SHARES_DAYS = 14;
// W.002 (Salem, Dec 30): a member can hide their job shares from their profile (the U$ button goes away there too). The anonymous tile never
// lists shares at all, so nothing ties a tile to a member either way.
// W.011 (Salem G): hidden by default, switched in the member's Settings (~~waterfall_hide_shares, shown by default~~).
export async function sharesHidden(userId) {
    const row = await db.selectFrom('users').select('waterfall_show_shares').where('id', '=', userId).executeTakeFirst();
    return Number(row?.waterfall_show_shares || 0) !== 1;
}
router.get('/api/waterfall/settings', requireAuth, async (req, res) => {
    try {
        res.set('Cache-Control', 'no-store, private').json({ hideShares: await sharesHidden(Number(req.user?.userId) || 0) });
    }
    catch (error) {
        traceError(error, req, 'settings read');
        fail(res, 500, 'Could not load that.');
    }
});
router.put('/api/waterfall/settings', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        if (typeof req.body?.hideShares !== 'boolean')
            return fail(res, 400, 'Say whether to hide your job shares.');
        await db.updateTable('users').set({ waterfall_show_shares: req.body.hideShares ? 0 : 1 }).where('id', '=', userId).execute();
        noteWaterfall(req.body.hideShares ? 'shares_hidden' : 'shares_shown');
        res.json({ hideShares: req.body.hideShares });
    }
    catch (error) {
        traceError(error, req, 'settings');
        fail(res, 500, 'Could not save that.');
    }
});
/** Whether the profile shows the U$ button: the member has not hidden their shares (their own profile always "sees" its own). */
router.get('/api/waterfall/people/:userId/visible', requireAuth, async (req, res) => {
    try {
        const memberId = Number(req.params.userId);
        if (!Number.isInteger(memberId) || memberId <= 0)
            return fail(res, 400, 'Pick a member.');
        res.set('Cache-Control', 'no-store, private').json({ visible: Number(req.user?.userId) === memberId || !(await sharesHidden(memberId)) });
    }
    catch (error) {
        traceError(error, req, 'shares visible');
        fail(res, 500, 'Could not check.');
    }
});
router.get('/api/waterfall/people/:userId/posts', requireAuth, async (req, res) => {
    try {
        const viewerId = Number(req.user?.userId) || 0;
        const memberId = Number(req.params.userId);
        if (!Number.isInteger(memberId) || memberId <= 0)
            return fail(res, 400, 'Pick a member.');
        const offset = Math.max(0, Math.min(3000, Number(req.query.offset) || 0));
        if (viewerId !== memberId && await sharesHidden(memberId)) {
            return res.set('Cache-Control', 'no-store, private').json({ jobs: [], more: false, next: 0, days: PROFILE_SHARES_DAYS, hidden: true });
        }
        let query = db.selectFrom('WaterfallPosts').selectAll().where('user_id', '=', memberId).where('status', 'in', ['live', 'contested'])
            .where('created_at', '>=', ago(PROFILE_SHARES_DAYS * 86400000));
        if (!showExamples())
            query = query.where('is_example', '=', 0);
        const rows = await query.orderBy('id', 'desc').offset(offset).limit(PAGE + 1).execute();
        const page = rows.slice(0, PAGE);
        const business = page.some(r => r.kind === 'business') ? await businessOf(memberId) : undefined;
        const ids = page.map(r => Number(r.id));
        const applied = viewerId && ids.length ? new Set((await db.selectFrom('WaterfallApplications').select('post_id').where('user_id', '=', viewerId).where('post_id', 'in', ids).execute()).map(r => Number(r.post_id))) : new Set();
        const jobs = page.map(p => rowToJob(p, business, { applied: applied.has(Number(p.id)), mine: viewerId === memberId }));
        if (!offset)
            noteWaterfall('profile_shares');
        res.set('Cache-Control', 'no-store, private').json({ jobs, more: rows.length > PAGE, next: offset + PAGE, days: PROFILE_SHARES_DAYS });
    }
    catch (error) {
        traceError(error, req, 'profile shares');
        fail(res, 500, 'Could not load these job shares.');
    }
});
router.post('/api/waterfall/seen', authenticateOptional, async (req, res) => {
    try {
        const viewer = viewerKey(req);
        const kind = req.body?.kind === 'role' || req.body?.kind === 'profile' ? 'role' : req.body?.kind === 'post' ? 'post' : null; // v5.01.09: tiles are roles
        const ids = Array.isArray(req.body?.ids) ? [...new Set(req.body.ids.map(asId).filter(Boolean))].slice(0, 60) : [];
        if (!viewer || !kind || !ids.length)
            return res.json({ counted: 0 });
        if (!seenPerMinute(`wf-seen:${viewer}`))
            return res.json({ counted: 0 });
        const day = dayOf();
        let counted = 0;
        for (const id of ids) {
            const result = await db.insertInto('WaterfallSeen').values({ day, viewer, target_kind: kind, target_id: id, action: 'view' }).onConflict(oc => oc.doNothing()).executeTakeFirst();
            if (Number(result.numInsertedOrUpdatedRows || 0) > 0) {
                counted += 1;
                await bumpDaily(kind, id, 'views', 1, day);
                if (kind === 'post')
                    await db.updateTable('WaterfallPosts').set({ views: sql `views + 1` }).where('id', '=', id).execute();
            }
        }
        res.json({ counted });
    }
    catch (error) {
        traceError(error, req, 'seen');
        res.json({ counted: 0 });
    }
});
/** v5.01.09: open one tile (a role) in full: all its notes and multipliers. */
router.post('/api/waterfall/roles/:id/open', authenticateOptional, async (req, res) => {
    try {
        const id = asId(req.params.id);
        const row = id ? await db.selectFrom('WaterfallRoles as r').innerJoin('WaterfallProfiles as p', 'p.id', 'r.profile_id')
            .select(['r.id', 'r.user_id', 'p.is_example', 'p.is_ai', 'p.visible', 'r.updated_at', 'r.created_at']).where('r.id', '=', id).executeTakeFirst() : undefined;
        const viewerId = Number(req.user?.userId) || 0;
        const access = await resumeAccess(viewerId);
        const mine = !!viewerId && Number(row?.user_id) === viewerId;
        if (!row || !row.visible || (row.is_example && !showExamples()) || (row.is_ai && !access.ai && !mine))
            return fail(res, 404, 'That tile is gone.');
        const viewer = viewerKey(req);
        if (viewer && !mine) {
            const result = await db.insertInto('WaterfallSeen').values({ day: dayOf(), viewer, target_kind: 'role', target_id: id, action: 'click' }).onConflict(oc => oc.doNothing()).executeTakeFirst();
            if (Number(result.numInsertedOrUpdatedRows || 0) > 0)
                await bumpDaily('role', id, 'clicks');
        }
        noteWaterfall('open_tile');
        const [card] = await workerCards([id], viewerId, access);
        res.json({ tile: { ...card, updatedAt: row.updated_at || row.created_at }, access: access.ok, verified: access.verified });
    }
    catch (error) {
        traceError(error, req, 'open tile');
        fail(res, 500, 'Could not open that tile.');
    }
});
/** The member's anonymous profile row (made the first time they save a role or flip the switch). */
async function profileFor(userId) {
    const found = await db.selectFrom('WaterfallProfiles').selectAll().where('user_id', '=', userId).executeTakeFirst();
    if (found)
        return found;
    let code = '';
    for (let i = 0; i < 10 && !code; i += 1) {
        const tryCode = `W-${randomBytes(3).toString('hex').toUpperCase().slice(0, 5)}`;
        if (!(await db.selectFrom('WaterfallProfiles').select('id').where('code', '=', tryCode).executeTakeFirst()))
            code = tryCode;
    }
    await db.insertInto('WaterfallProfiles').values({ user_id: userId, code: code || `W-${randomUUID().slice(0, 8).toUpperCase()}`, headline: 'Looking for work', roles_migrated: 1, updated_at: now() }).execute();
    return (await db.selectFrom('WaterfallProfiles').selectAll().where('user_id', '=', userId).executeTakeFirst());
}
const lookingUntil = () => new Date(Date.now() + LOOKING_DAYS * 86400000).toISOString();
/** "Looking for Work?" (left of the X, off by default): on = the member's tiles show in "Looking for Workers" for 30 days (or longer while a streak keeps them up). */
router.put('/api/waterfall/looking', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        if (!editsPerHour(`wf-edit:${userId}`))
            return fail(res, 429, 'Too many changes in an hour. Please try again later.');
        const on = req.body?.looking === true;
        const profile = await profileFor(userId);
        const until = on ? lookingUntil() : null;
        await db.updateTable('WaterfallProfiles').set({ looking: on ? 1 : 0, looking_until: until, updated_at: now() }).where('id', '=', Number(profile.id)).execute();
        forgetFeeds();
        noteWaterfall(on ? 'looking_on' : 'looking_off');
        res.json({ looking: on, until });
    }
    catch (error) {
        traceError(error, req, 'looking');
        fail(res, 500, 'Could not change that.');
    }
});
/**
 * "Save my Tile": the member's roles (up to 3, each its own tile) with notes, trades, degrees and languages. A role sent without an id is
 * new; a saved role left out is removed (with its Resumé). Saving while "Looking for Work?" is on starts the 30 days again.
 */
router.put('/api/waterfall/roles', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        if (!editsPerHour(`wf-edit:${userId}`))
            return fail(res, 429, 'Too many saves in an hour. Please try again later.');
        const sent = Array.isArray(req.body?.roles) ? req.body.roles : [];
        if (sent.length > ROLES_PER_MEMBER)
            return fail(res, 400, `Up to ${ROLES_PER_MEMBER} roles (each one is its own tile).`);
        const roles = sent.map((r) => ({ id: asId(r?.id), ...cleanRole(r) }));
        if (roles.some((r) => !r.role))
            return fail(res, 400, 'Each tile needs its Role (for example "Project manager" or "Registered nurse").');
        const profile = await profileFor(userId);
        const saved = await db.selectFrom('WaterfallRoles').select(['id', 'resume_path']).where('profile_id', '=', Number(profile.id)).execute();
        const keep = new Set(roles.map((r) => r.id).filter(Boolean));
        const gone = saved.filter(s => !keep.has(Number(s.id)));
        await db.transaction().execute(async (trx) => {
            for (const g of gone)
                await trx.deleteFrom('WaterfallRoles').where('id', '=', Number(g.id)).execute();
            for (const [position, r] of roles.entries()) {
                const values = { position, role: r.role, months: r.months, notes_json: JSON.stringify(r.notes), trades_json: JSON.stringify(r.trades), degrees_json: JSON.stringify(r.degrees),
                    main_language: r.mainLanguage, multilingual: r.multilingual ? 1 : 0, languages: r.languages || null,
                    desired_location: r.desiredLocation || null, work_modes: JSON.stringify(r.workModes), updated_at: now() };
                if (r.id && saved.some(s => Number(s.id) === r.id))
                    await trx.updateTable('WaterfallRoles').set(values).where('id', '=', r.id).execute();
                else
                    await trx.insertInto('WaterfallRoles').values({ ...values, profile_id: Number(profile.id), user_id: userId, created_at: now() }).execute();
            }
            await trx.updateTable('WaterfallProfiles').set({ headline: roles[0]?.role || 'Looking for work', is_ai: req.body?.isAi ? 1 : 0, visible: 1, roles_migrated: 1, updated_at: now(),
                ...(profile.looking ? { looking_until: lookingUntil() } : {}) }).where('id', '=', Number(profile.id)).execute();
        });
        for (const g of gone)
            if (g.resume_path)
                await fsp.unlink(path.join(resumeDirectory(), path.basename(String(g.resume_path)))).catch(() => undefined);
        forgetFeeds();
        noteWaterfall('tile_edit');
        const ids = await db.selectFrom('WaterfallRoles').select('id').where('profile_id', '=', Number(profile.id)).orderBy('position').execute();
        res.json({ saved: true, ids: ids.map(r => Number(r.id)), looking: !!profile.looking });
    }
    catch (error) {
        traceError(error, req, 'save roles');
        fail(res, 500, 'Could not save your tile.');
    }
});
async function ownRole(userId, id) {
    return id ? db.selectFrom('WaterfallRoles').selectAll().where('id', '=', id).where('user_id', '=', userId).executeTakeFirst() : undefined;
}
/** "Upload Resumé" (bottom right of Notes): one PDF or picture per role, 5 MB. Kept outside every served folder; only the member and businesses with access can open it. */
router.post('/api/waterfall/roles/:id/resume', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        const role = await ownRole(userId, asId(req.params.id));
        if (!role)
            return fail(res, 404, 'Save this tile first, then add its Resumé.');
        const files = req.files;
        const names = files ? Object.keys(files) : [];
        const file = files?.resume;
        if (!file || Array.isArray(file) || names.some(n => n !== 'resume'))
            return fail(res, 400, 'One Resumé file at a time (PDF, JPG, PNG or WebP).');
        if (Number(file.size || 0) > RESUME_MAX_BYTES)
            return fail(res, 400, `A Resumé can be up to ${Math.round(RESUME_MAX_BYTES / 1024 / 1024)} MB.`);
        const head = file.tempFilePath ? await fsp.readFile(file.tempFilePath).then(b => b.subarray(0, 8)).catch(() => Buffer.alloc(0)) : Buffer.from(file.data || []).subarray(0, 8);
        const kind = resumeKind(file.name, head);
        if (!kind)
            return fail(res, 400, 'A Resumé must be a PDF, JPG, PNG or WebP.');
        const folder = resumeDirectory();
        await fsp.mkdir(folder, { recursive: true });
        let fileName = '';
        if (kind === 'pdf') {
            fileName = `${randomUUID()}.pdf`;
            await file.mv(path.join(folder, fileName));
        }
        else {
            const stored = await storeUploadedPicture(file, folder, randomUUID(), { extensions: new Set(['.jpg', '.jpeg', '.png', '.webp']), kindsText: 'PDF, JPG, PNG or WebP', maxBytes: RESUME_MAX_BYTES });
            if ('error' in stored)
                return fail(res, 400, stored.error);
            fileName = stored.fileName;
        }
        await db.updateTable('WaterfallRoles').set({ resume_path: fileName, resume_kind: kind, resume_at: now(), updated_at: now() }).where('id', '=', Number(role.id)).execute();
        if (role.resume_path)
            await fsp.unlink(path.join(folder, path.basename(String(role.resume_path)))).catch(() => undefined);
        noteWaterfall('resume_added');
        res.json({ saved: true, kind });
    }
    catch (error) {
        traceError(error, req, 'resume upload');
        fail(res, 500, 'Could not save the Resumé.');
    }
});
router.post('/api/waterfall/roles/:id/resume/remove', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        const role = await ownRole(userId, asId(req.params.id));
        if (!role)
            return fail(res, 404, 'That tile is gone.');
        if (role.resume_path)
            await fsp.unlink(path.join(resumeDirectory(), path.basename(String(role.resume_path)))).catch(() => undefined);
        await db.updateTable('WaterfallRoles').set({ resume_path: null, resume_kind: null, resume_at: null, updated_at: now() }).where('id', '=', Number(role.id)).execute();
        res.json({ removed: true });
    }
    catch (error) {
        traceError(error, req, 'resume remove');
        fail(res, 500, 'Could not remove the Resumé.');
    }
});
/** Opening a Resumé: the member themselves, or a verified business with High-High (or higher) running. Every business look is logged for user id 1. */
router.get('/api/waterfall/roles/:id/resume', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        const id = asId(req.params.id);
        const role = id ? await db.selectFrom('WaterfallRoles as r').innerJoin('WaterfallProfiles as p', 'p.id', 'r.profile_id')
            .select(['r.id', 'r.user_id', 'r.resume_path', 'r.resume_kind', 'p.is_example', 'p.is_ai']).where('r.id', '=', id).executeTakeFirst() : undefined;
        if (!role || !role.resume_path)
            return fail(res, 404, 'This tile has no Resumé.');
        const mine = Number(role.user_id) === userId;
        const access = await resumeAccess(userId);
        if (!mine && !access.ok)
            return fail(res, 403, 'Only for Businesses. Apply to be a Business Today.', { locked: true });
        if (!mine) {
            await db.insertInto('WaterfallResumeLog').values({ business_user_id: userId, role_id: Number(role.id), worker_user_id: role.user_id ?? null, action: 'resume', detail: null, created_at: now() }).execute();
            noteWaterfall('resume_opened');
        }
        const fileName = path.basename(String(role.resume_path));
        const type = role.resume_kind === 'pdf' ? 'application/pdf' : fileName.endsWith('.png') ? 'image/png' : fileName.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
        res.set({ 'Content-Type': type, 'Content-Disposition': `inline; filename="resume-${role.id}${path.extname(fileName)}"`, 'X-Content-Type-Options': 'nosniff',
            'Content-Security-Policy': "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'", 'Cache-Control': 'no-store, private' });
        res.sendFile(path.join(resumeDirectory(), fileName), err => { if (err && !res.headersSent)
            fail(res, 404, 'This tile has no Resumé.'); });
    }
    catch (error) {
        traceError(error, req, 'resume open');
        fail(res, 500, 'Could not open the Resumé.');
    }
});
/** The words of a business's umiMail to a tile (Salem's template). */
function tileMailBody(body) {
    const name = cleanText(body?.name, 80);
    const company = cleanText(body?.company, 120);
    const offer = cleanText(body?.offer, 1200);
    if (!name || !company || !offer)
        return null;
    return { name, company, offer, text: `Hi; My name is: ${name}\nI'm with: ${company}\nI saw your unionTile; would you be interested in: ${offer}` };
}
async function mailTarget(req, res, wantAi) {
    const userId = Number(req.user?.userId) || 0;
    const access = await resumeAccess(userId);
    if (!access.ok) {
        fail(res, 403, 'Only for Businesses. Apply to be a Business Today.', { locked: true });
        return null;
    }
    if (wantAi && !access.ai) {
        fail(res, 403, "AI agents' tiles come with High-High Business ($100 a week) or High-High-High ($200 a month).", { locked: true });
        return null;
    }
    const ban = await activeBan(userId);
    if (ban) {
        fail(res, 403, banText(ban), { banned: true });
        return null;
    }
    const id = asId(req.params.id);
    const role = id ? await db.selectFrom('WaterfallRoles as r').innerJoin('WaterfallProfiles as p', 'p.id', 'r.profile_id')
        .select(['r.id', 'r.user_id', 'r.role', 'p.code', 'p.is_ai', 'p.is_example', 'p.visible']).where('r.id', '=', id).executeTakeFirst() : undefined;
    if (!role || !role.visible) {
        fail(res, 404, 'That tile is gone.');
        return null;
    }
    if (role.is_example || !role.user_id) {
        fail(res, 400, 'This is an example tile (development server only), so nothing was sent.');
        return null;
    }
    if (Number(role.user_id) === userId) {
        fail(res, 400, 'This is your own tile.');
        return null;
    }
    if (!!role.is_ai !== wantAi) {
        fail(res, 400, wantAi ? 'This tile is a person: use the mail button (no unionTokens).' : 'This tile is an AI agent: use the robot button (100 unionTokens).');
        return null;
    }
    const body = tileMailBody(req.body);
    if (!body) {
        fail(res, 400, 'Fill in your name, who you are with, and what you would like to offer.');
        return null;
    }
    if (!messagesPerHour(`wf-msg:${userId}`)) {
        fail(res, 429, 'Too many messages in an hour.');
        return null;
    }
    const biz = await businessOf(userId);
    return { userId, role, body, businessName: biz?.name || 'A business' };
}
/** The mail button beside Resumé: a umiMail from the business to the person behind the tile (free for businesses with access). */
router.post('/api/waterfall/roles/:id/mail', requireAuth, async (req, res) => {
    try {
        const t = await mailTarget(req, res, false);
        if (!t)
            return;
        const sent = await sendNotices([Number(t.role.user_id)], t.userId, `UnionWaterfall#11: ${t.businessName} saw your unionTile (${t.role.role})`, t.body.text, null);
        if (!sent)
            return fail(res, 403, 'This member cannot get umiMail from you.');
        await db.insertInto('WaterfallResumeLog').values({ business_user_id: t.userId, role_id: Number(t.role.id), worker_user_id: Number(t.role.user_id), action: 'mail', detail: t.body.offer.slice(0, 300), created_at: now() }).execute();
        noteWaterfall('tile_mail');
        res.status(201).json({ sent: true });
    }
    catch (error) {
        traceError(error, req, 'tile mail');
        fail(res, 500, 'Could not send the umiMail.');
    }
});
/**
 * The robot button on an AI agent's tile: the business pays 100 unionTokens (from its uminion inventory) into the uminionUnionTokenWallet
 * (only user id 1 sees it), once per request_key, then the umiMail goes to the agent. The agent's email and phone are never shown.
 * Not enough tokens: nothing is taken, and the answer names the pack to buy (the side-panel checkout).
 */
router.post('/api/waterfall/roles/:id/ai-mail', requireAuth, async (req, res) => {
    try {
        const t = await mailTarget(req, res, true);
        if (!t)
            return;
        const key = String(req.body?.request_key || '').trim();
        if (!/^[A-Za-z0-9-]{8,64}$/.test(key))
            return fail(res, 400, 'Missing request key.');
        const ref = `wf-ai-mail:${t.userId}:${key}`;
        if (await db.selectFrom('WaterfallAiMails').select('id').where('ref', '=', ref).executeTakeFirst())
            return res.json({ sent: true, again: true });
        const what = `UnionWaterfall#11: umiMail to AI agent ${t.role.code} (${t.role.role})`.slice(0, 200);
        let short = 0;
        let balance = 0;
        await db.transaction().execute(async (trx) => {
            const have = await unionTokenBalance(t.userId, trx);
            if (have < AI_MAIL_TOKENS) {
                short = AI_MAIL_TOKENS - have;
                balance = have;
                return;
            }
            const taken = await addInventoryItemIn(trx, t.userId, { kind: 'uniontokens', delta: -AI_MAIL_TOKENS, ref: `spend:${ref}`, reason: what, source: 'unionwaterfall11' });
            if (taken !== -AI_MAIL_TOKENS)
                throw new Error('the tokens changed just now');
            balance = have - AI_MAIL_TOKENS;
            await trx.insertInto('UminionUnionTokenWallet').values({ tokens: AI_MAIL_TOKENS, from_user_id: t.userId, world: 'unionwaterfall11', what, source: 'unionwaterfall11', ref }).execute();
            await trx.insertInto('WaterfallAiMails').values({ business_user_id: t.userId, role_id: Number(t.role.id), worker_user_id: Number(t.role.user_id), tokens: AI_MAIL_TOKENS, ref, created_at: now() }).execute();
            await logUnionTokens({ userId: t.userId, world: 'unionwaterfall11', what, tokens: AI_MAIL_TOKENS, source: 'unionwaterfall11', result: 'paid', ref, balanceAfter: balance }, trx);
        });
        if (short) {
            const pack = packFor(await unionTokenPacks(), short);
            await logUnionTokens({ userId: t.userId, world: 'unionwaterfall11', what, tokens: AI_MAIL_TOKENS, source: 'unionwaterfall11', result: 'short', reason: `Needed ${AI_MAIL_TOKENS}, had ${balance}.`, balanceAfter: balance });
            return res.status(402).json({ error: `A umiMail to an AI agent costs ${AI_MAIL_TOKENS} unionTokens, and you have ${balance}.`, short: true, missing: short, balance, pack, quantity: pack ? packQuantity(pack, short) : 0 });
        }
        await sendNotices([Number(t.role.user_id)], t.userId, `UnionWaterfall#11: ${t.businessName} saw your unionTile (${t.role.role})`, t.body.text, null);
        await db.insertInto('WaterfallResumeLog').values({ business_user_id: t.userId, role_id: Number(t.role.id), worker_user_id: Number(t.role.user_id), action: 'ai-mail', detail: t.body.offer.slice(0, 300), created_at: now() }).execute();
        noteWaterfall('tile_ai_mail');
        res.status(201).json({ sent: true, balance, wallet: WALLET_NAME });
    }
    catch (error) {
        traceError(error, req, 'ai mail');
        fail(res, 500, 'Nothing was taken: the umiMail could not be sent just now.');
    }
});
/** The signed-in member's own corner of the board: their tile, limits, tier, business, and their traffic. */
router.get('/api/waterfall/me', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        const profile = await db.selectFrom('WaterfallProfiles').selectAll().where('user_id', '=', userId).executeTakeFirst();
        const week = await weekContributions(userId);
        const tier = contributorTier(week);
        const postsUsed = Number((await db.selectFrom('WaterfallPosts').select(db.fn.countAll().as('n')).where('user_id', '=', userId).where('created_at', '>=', ago(LIMIT_WINDOW_MS)).executeTakeFirst())?.n || 0);
        const appliesUsed = Number((await db.selectFrom('WaterfallApplications').select(db.fn.countAll().as('n')).where('user_id', '=', userId).where('created_at', '>=', ago(LIMIT_WINDOW_MS)).executeTakeFirst())?.n || 0);
        const business = await businessOf(userId);
        const ban = await activeBan(userId);
        const settings = await siteSettings();
        // W.011 (Salem F): conversations with a message from the other side that the member has not opened since (the green tick on Messages)
        const unread = Number((await sql `SELECT COUNT(*) AS n FROM WaterfallThreads t WHERE (t.business_user_id = ${userId} OR t.worker_user_id = ${userId})
      AND EXISTS (SELECT 1 FROM WaterfallMessages m WHERE m.thread_id = t.id AND m.from_user_id <> ${userId}
        AND m.created_at > COALESCE(CASE WHEN t.business_user_id = ${userId} THEN t.business_read_at ELSE t.worker_read_at END, ''))`.execute(db)).rows[0]?.n || 0);
        const roles = profile ? await db.selectFrom('WaterfallRoles').selectAll().where('profile_id', '=', Number(profile.id)).orderBy('position').execute() : [];
        const base = await minBase();
        const access = await resumeAccess(userId);
        const mine = await db.selectFrom('WaterfallPosts').select(['id', 'kind', 'title', 'company', 'status', 'reason', 'url_host', 'pay_text', 'created_at', 'views', 'clicks', 'applies'])
            .where('user_id', '=', userId).orderBy('id', 'desc').limit(30).execute();
        res.set('Cache-Control', 'no-store, private').json({
            profile: profile ? { id: Number(profile.id), code: profile.code, isAi: !!profile.is_ai, looking: !!profile.looking, lookingUntil: profile.looking_until || null,
                listed: listedNow(profile, week), streakKeepsListed: week >= STREAK_KEEPS_LISTED_FROM } : null,
            roles: roles.map(r => ({ ...roleOf(r), min: roleMinimum(roleOf(r), base).text, multipliers: multiplierLines(roleOf(r)) })), maxRoles: ROLES_PER_MEMBER, lookingDays: LOOKING_DAYS,
            minBase: base, access: access.ok, aiAccess: access.ai, resumeTier: RESUME_MIN_TIER, aiMailTokens: AI_MAIL_TOKENS, unionTokens: await unionTokenBalance(userId),
            contributionsThisWeek: week, tier, tierName: TIER_NAME[tier], postsLeft: Math.max(0, POSTS_PER_WINDOW - postsUsed), appliesLeft: Math.max(0, APPLIES_PER_WINDOW - appliesUsed),
            business: business ? { ...businessCard(business), status: business.status, tierUntil: tierNow(business) === 'free' ? null : business.tier_until,
                allowance: await businessAllowance(userId, '') } : null,
            ban: ban ? { kind: ban.kind, until: ban.until, text: banText(ban) } : null, paidTiersOpen: settings.waterfallBusinessPaidTiers === true,
            tiers: BUSINESS_TIERS, floor: PAY_FLOOR_TEXT, threadsWithNews: unread, mine, hideShares: await sharesHidden(userId),
        });
    }
    catch (error) {
        traceError(error, req, 'me');
        fail(res, 500, 'Could not load your corner of the board.');
    }
});
/** The member's own traffic: views (shown past 10), clicks (from 1), contributions; one point per day for the line graphs. */
router.get('/api/waterfall/traffic', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        const days = Math.max(7, Math.min(90, Number(req.query.days) || 30));
        const from = dayOf(Date.now() - (days - 1) * 86400000);
        const profile = await db.selectFrom('WaterfallProfiles').select('id').where('user_id', '=', userId).executeTakeFirst();
        // v5.01.09: each role is its own tile, so the member's numbers are the sum of their roles' days (plus the old one-tile rows).
        const roleIds = profile ? (await db.selectFrom('WaterfallRoles').select('id').where('profile_id', '=', Number(profile.id)).execute()).map(r => Number(r.id)) : [];
        const raw = profile ? await db.selectFrom('WaterfallDaily').select(['day', 'views', 'clicks']).where('day', '>=', from)
            .where(eb => eb.or([eb.and([eb('target_kind', '=', 'profile'), eb('target_id', '=', Number(profile.id))]), ...(roleIds.length ? [eb.and([eb('target_kind', '=', 'role'), eb('target_id', 'in', roleIds)])] : [])])).execute() : [];
        const byDay = new Map();
        for (const r of raw) {
            const d = byDay.get(r.day) || { day: r.day, views: 0, clicks: 0 };
            d.views += Number(r.views || 0);
            d.clicks += Number(r.clicks || 0);
            byDay.set(r.day, d);
        }
        const rows = [...byDay.values()];
        const posts = await db.selectFrom('WaterfallPosts').select(['created_at']).where('user_id', '=', userId).where('kind', 'in', ['link', 'picture'])
            .where('status', 'in', ['live', 'contested']).where('created_at', '>=', `${from}T00:00:00.000Z`).execute();
        const series = Array.from({ length: days }, (_, i) => {
            const day = dayOf(Date.now() - (days - 1 - i) * 86400000);
            const row = rows.find(r => r.day === day);
            return { day, views: Number(row?.views || 0), clicks: Number(row?.clicks || 0), contributions: posts.filter(p => p.created_at.slice(0, 10) === day).length };
        });
        const views = series.reduce((s, d) => s + d.views, 0);
        const clicks = series.reduce((s, d) => s + d.clicks, 0);
        noteWaterfall('traffic_open');
        res.set('Cache-Control', 'no-store, private').json({ days, series, views: views >= VIEWS_SHOWN_FROM ? views : null, clicks: clicks >= CLICKS_SHOWN_FROM ? clicks : null,
            viewsHiddenUntil: VIEWS_SHOWN_FROM, contributions: series.reduce((s, d) => s + d.contributions, 0), hasTile: !!profile });
    }
    catch (error) {
        traceError(error, req, 'traffic');
        fail(res, 500, 'Could not load your traffic.');
    }
});
function onePicture(files) {
    if (!files)
        return null;
    const names = Object.keys(files);
    if (names.some(n => n !== 'picture' && n !== 'logo' && n !== 'background'))
        return 'many';
    const pick = (f) => (Array.isArray(f) ? (f.length > 1 ? 'many' : f[0] || null) : f || null);
    return { picture: pick(files.picture), logo: pick(files.logo), background: pick(files.background) };
}
async function savePicture(file) {
    const stored = await storeUploadedPicture(file, uploadDirectory(), randomUUID(), { extensions: PHONE_PICTURE_EXTENSIONS, kindsText: 'JPG, PNG, WebP or HEIC (iPhone/Android)' });
    if ('error' in stored)
        return stored;
    queuePictureAsset(`waterfall/${stored.fileName}`);
    return { url: `/api/uploads/waterfall/${stored.fileName}` };
}
/**
 * Share a job: a link OR a picture (one is required); title, pay, company, location and company website are optional, unless "Business
 * Posting" is ticked, then every field is required and the business card must exist. The pay check decides live or rejected.
 */
router.post('/api/waterfall/posts', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        const ban = await activeBan(userId);
        if (ban) {
            noteWaterfall('refused_banned');
            return fail(res, 403, banText(ban), { banned: true });
        }
        const used = Number((await db.selectFrom('WaterfallPosts').select(db.fn.countAll().as('n')).where('user_id', '=', userId).where('created_at', '>=', ago(LIMIT_WINDOW_MS)).executeTakeFirst())?.n || 0);
        if (used >= POSTS_PER_WINDOW) {
            noteWaterfall('refused_limit');
            return fail(res, 429, 'You can share up to 100 jobs and links every 3 hours. Please try again a little later.');
        }
        const files = onePicture(req.files);
        if (files === 'many' || files?.picture === 'many')
            return fail(res, 400, 'One picture per posting.');
        const business = String(req.body?.business || '') === '1' || req.body?.business === true;
        const rawUrl = cleanText(req.body?.url, 1200);
        const title = cleanText(req.body?.title, 140);
        const company = cleanText(req.body?.company, 120);
        const location = cleanText(req.body?.location, 120);
        const description = cleanText(req.body?.description, 2000);
        const payText = cleanText(req.body?.pay, 80);
        const websiteRaw = cleanText(req.body?.companyWebsite, 300);
        const postedByAi = String(req.body?.postedByAi || '') === '1' || req.body?.postedByAi === true;
        if (!rawUrl && !files?.picture)
            return fail(res, 400, 'Add a link or a picture of the job (one of them is needed).');
        // W.012 (Salem, Jan 1 2027): a photo dump. The browser sends each picture (up to 10 at a time) as its own request, so each is its own
        // tile: only the picture (nothing typed goes with it), no pay check (the pay is in the picture), up 7 days, counted like any share.
        if (String(req.body?.photoDump || '') === '1') {
            if (!files?.picture || rawUrl)
                return fail(res, 400, 'A photo dump shares pictures only.');
            const saved = await savePicture(files.picture);
            if ('error' in saved)
                return fail(res, 400, saved.error);
            const dumped = await db.insertInto('WaterfallPosts').values({
                user_id: userId, kind: 'picture', source: 'picture', url: null, url_host: null, picture_url: saved.url, title: null, company: null, location: null,
                company_website: null, description: null, pay_low_cents: null, pay_high_cents: null, pay_unit: null, pay_hourly_cents: null, pay_yearly_cents: null,
                pay_text: null, pay_found_in: null, status: 'live', reason: null, job_title_key: null, posted_by_ai: postedByAi ? 1 : 0, example_look: null,
                contested_at: null, contest_note: null, decided_at: null, decided_by: null, updated_at: null,
                ends_at: new Date(Date.now() + PHOTO_DUMP_DAYS * 86400000).toISOString(), photo_dump: 1,
            }).returning('id').executeTakeFirstOrThrow();
            forgetFeeds();
            noteWaterfall('post_photo_dump');
            noteWaterfall('contribution');
            await bumpDaily('user', userId, 'contributions');
            await raiseSpecialSwitches(userId, contributorTier(await weekContributions(userId)));
            return res.status(201).json({ id: Number(dumped.id), status: 'live', reason: null, pay: null, foundIn: null, photoDump: true, days: PHOTO_DUMP_DAYS, most: PHOTO_DUMP_MAX });
        }
        let link = null;
        if (rawUrl) {
            const clean = sanitizeJobLink(rawUrl);
            if ('error' in clean)
                return fail(res, 400, clean.error);
            link = clean;
        }
        const companyWebsite = websiteRaw ? cleanCompanyWebsite(websiteRaw) : null;
        if (websiteRaw && !companyWebsite)
            return fail(res, 400, "That company website isn't a web address we can use.");
        let biz;
        if (business) {
            biz = await businessOf(userId);
            if (!biz)
                return fail(res, 400, 'Fill out your business card first (name, location and website), then post.');
            if (biz.status === 'refused')
                return fail(res, 403, 'Your business was not verified, so business postings are closed. Please Contact an Admin if you think this is Wrong or a Mistake.');
            const missing = [!title && 'job title', !payText && 'pay', !location && 'location', !description && 'description'].filter(Boolean);
            if (missing.length)
                return fail(res, 400, `A business posting needs every field: please add the ${missing.join(', ')}.`);
            const allowance = await businessAllowance(userId, jobTitleKey(title));
            if (allowance.left <= 0)
                return fail(res, 429, `Your ${BUSINESS_TIERS[allowance.tier].name} plan allows ${allowance.allowed} postings a ${allowance.per}, and they are used. ${allowance.tier === 'free' ? 'More postings come with a paid business tier.' : ''}`.trim());
            if (allowance.titleLeft <= 0)
                return fail(res, 429, `You have posted "${title}" ${BUSINESS_POSTS_PER_TITLE_PER_YEAR} times in the last year, the most for one job title.`);
        }
        let pictureUrl = null;
        if (files?.picture) {
            const saved = await savePicture(files.picture);
            if ('error' in saved)
                return fail(res, 400, saved.error);
            pictureUrl = saved.url;
        }
        const settings = await siteSettings();
        const found = await analyse({ payText, title, description, url: link?.url || null, readLinks: settings.waterfallReadLinks !== false });
        const finalTitle = title || found.title || null;
        const finalCompany = company || (business ? biz.name : found.company) || null;
        const finalLocation = location || found.location || (business ? biz.location : null) || null;
        const finalWebsite = companyWebsite || (business ? biz.website : found.companyWebsite) || null;
        const meets = payMeetsFloor(found.pay);
        let status = meets ? 'live' : 'rejected';
        let reason = null;
        if (!found.pay)
            reason = `No pay was found. UnionWaterfall#11 only shares work that pays ${PAY_FLOOR_TEXT}.${link && found.linkNote ? ` (We could not read the link: ${found.linkNote}.)` : ''}`;
        else if (!meets)
            reason = `The pay we found (${found.pay.text}) is under ${PAY_FLOOR_TEXT}.`;
        // W.010 (Salem): a business that paid for a rank gets its privileges at once, approved or not (user id 1 is told and can pull it back).
        const bizTier = business ? tierNow(biz) : 'free';
        if (meets && business && biz.status !== 'verified' && bizTier === 'free')
            status = 'waiting_verify';
        const endsAt = business && bizTier === 'high' ? new Date(Date.now() + HIGH_POST_DAYS * 86400000).toISOString() : null; // High: 7 days at most
        const source = business ? 'business' : link ? link.source : 'picture';
        const pay = found.pay;
        const inserted = await db.insertInto('WaterfallPosts').values({
            user_id: userId, kind: business ? 'business' : link ? 'link' : 'picture', source, url: link?.url || null, url_host: link?.host || null, picture_url: pictureUrl,
            title: finalTitle, company: finalCompany, location: finalLocation, company_website: finalWebsite, description: description || null,
            pay_low_cents: pay?.lowCents ?? null, pay_high_cents: pay?.highCents ?? null, pay_unit: pay?.unit ?? null, pay_hourly_cents: pay?.hourlyCents ?? null,
            pay_yearly_cents: pay?.yearlyCents ?? null, pay_text: pay?.text ?? (payText || null), pay_found_in: found.foundIn, status, reason,
            job_title_key: finalTitle ? jobTitleKey(finalTitle) : null, posted_by_ai: postedByAi ? 1 : 0, example_look: null, contested_at: null, contest_note: null,
            decided_at: null, decided_by: null, updated_at: null, ends_at: endsAt,
        }).returning('id').executeTakeFirstOrThrow();
        const postId = Number(inserted.id);
        forgetFeeds();
        noteWaterfall(`post_${business ? 'business' : link ? 'link' : 'picture'}`);
        if (status === 'rejected') {
            noteWaterfall('rejected');
            void sendSystemNotice([userId], 'UnionWaterfall#11: your posting was rejected', `${reason}\n\nIf this is a mistake (for example, the pay is in the picture or on the page), press Contest below. Your posting goes back up and an admin checks it.`, `${CONTEST_LINK_PREFIX}${postId}`, true, true);
        }
        else if (status === 'live' && !business) {
            noteWaterfall('contribution');
            await bumpDaily('user', userId, 'contributions');
            await raiseSpecialSwitches(userId, contributorTier(await weekContributions(userId)));
        }
        else if (status === 'waiting_verify') {
            noteWaterfall('waiting_verify');
            void sendSystemNotice([WATERFALL_ADMIN_ID], `UnionWaterfall#11: a business posting waits for "${biz.name}" to be verified`, `"${finalTitle}" from ${biz.name} is waiting. Open the Admin Hub → UnionWaterfall#11 to verify the business (its postings then go live).`, null, true, false);
        }
        res.status(201).json({ id: postId, status, reason, pay: pay ? payLabel(pay) : null, foundIn: found.foundIn });
    }
    catch (error) {
        traceError(error, req, 'post');
        fail(res, 500, 'Could not share that job.');
    }
});
/** The poster presses Contest (in the umiMail or in "My postings"): the posting goes back up; user id 1 decides. */
router.post('/api/waterfall/posts/:id/contest', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        const id = asId(req.params.id);
        const post = id ? await db.selectFrom('WaterfallPosts').select(['id', 'user_id', 'status', 'title', 'reason', 'url_host']).where('id', '=', id).executeTakeFirst() : undefined;
        if (!post)
            return fail(res, 404, 'That posting is gone.');
        if (Number(post.user_id) !== userId)
            return fail(res, 403, 'Only the person who shared this posting can contest it.');
        if (post.status === 'contested')
            return res.json({ contested: true, already: true });
        if (post.status !== 'rejected')
            return fail(res, 400, 'Only a rejected posting can be contested.');
        const ban = await activeBan(userId);
        if (ban)
            return fail(res, 403, banText(ban), { banned: true });
        const note = cleanText(req.body?.note, 300) || null;
        await db.updateTable('WaterfallPosts').set({ status: 'contested', contested_at: now(), contest_note: note, updated_at: now() }).where('id', '=', id).execute();
        forgetFeeds();
        noteWaterfall('contested');
        void sendSystemNotice([WATERFALL_ADMIN_ID], `UnionWaterfall#11: posting #${id} was contested`, `A member contested posting #${id} ("${post.title || post.url_host || 'a picture'}"). It was rejected because: ${post.reason || '—'}${note ? `\nTheir note: ${note}` : ''}\n\nIt is back up while you check it: Admin Hub → UnionWaterfall#11.`, null, true, false);
        res.json({ contested: true });
    }
    catch (error) {
        traceError(error, req, 'contest');
        fail(res, 500, 'Could not contest it.');
    }
});
router.post('/api/waterfall/posts/:id/delete', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        const id = asId(req.params.id);
        const post = id ? await db.selectFrom('WaterfallPosts').select(['id', 'user_id', 'title']).where('id', '=', id).executeTakeFirst() : undefined;
        if (!post)
            return fail(res, 404, 'That posting is gone.');
        if (Number(post.user_id) !== userId)
            return fail(res, 403, 'Only the person who shared this posting can delete it.');
        await softDelete('waterfall', id, { reason: 'Deleted by the poster', deletedBy: userId, title: post.title || `UnionWaterfall#11 posting #${id}`, ownerId: userId });
        forgetFeeds();
        noteWaterfall('delete_own');
        res.json({ deleted: true });
    }
    catch (error) {
        traceError(error, req, 'delete');
        fail(res, 500, 'Could not delete it.');
    }
});
/** Apply (logged in, 100 per 3 hours). Business posting = inside; anything else = the cleaned link (the browser opens it in a new tab). */
router.post('/api/waterfall/posts/:id/apply', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        const id = asId(req.params.id);
        const post = id ? await db.selectFrom('WaterfallPosts').selectAll().where('id', '=', id).where('status', 'in', ['live', 'contested']).executeTakeFirst() : undefined;
        if (!post || (post.is_example && !showExamples()))
            return fail(res, 404, 'That posting is gone.');
        const already = await db.selectFrom('WaterfallApplications').select(['id', 'thread_id']).where('post_id', '=', id).where('user_id', '=', userId).executeTakeFirst();
        if (already)
            return res.json({ applied: true, already: true, url: post.kind === 'business' ? null : post.url, threadId: already.thread_id });
        const used = Number((await db.selectFrom('WaterfallApplications').select(db.fn.countAll().as('n')).where('user_id', '=', userId).where('created_at', '>=', ago(LIMIT_WINDOW_MS)).executeTakeFirst())?.n || 0);
        if (used >= APPLIES_PER_WINDOW) {
            noteWaterfall('refused_apply_limit');
            return fail(res, 429, 'You can apply up to 100 times every 3 hours. Please try again a little later.');
        }
        if (post.is_example) {
            noteWaterfall('apply_example');
            return res.json({ applied: false, example: true, url: post.url, note: 'This is an example posting (development server only), so nothing was sent.' });
        }
        if (post.kind === 'business') {
            if (Number(post.user_id) === userId)
                return fail(res, 400, 'This is your own posting.');
            const profile = await db.selectFrom('WaterfallProfiles').select(['id', 'code', 'headline']).where('user_id', '=', userId).executeTakeFirst();
            const threadId = await db.transaction().execute(async (trx) => {
                let thread = await trx.selectFrom('WaterfallThreads').select('id').where('business_user_id', '=', Number(post.user_id)).where('worker_user_id', '=', userId).executeTakeFirst();
                if (!thread)
                    thread = await trx.insertInto('WaterfallThreads').values({ business_user_id: Number(post.user_id), worker_user_id: userId, profile_id: profile ? Number(profile.id) : null,
                        post_id: id, revealed: 0, created_at: now(), last_at: now() }).returning('id').executeTakeFirstOrThrow();
                const tid = Number(thread.id);
                await trx.insertInto('WaterfallMessages').values({ thread_id: tid, from_user_id: userId,
                    body: `Applied to "${post.title}". ${profile ? `My tile: ${profile.code} · ${profile.headline}` : 'I have not filled out my tile yet.'}`, created_at: now() }).execute();
                await trx.updateTable('WaterfallThreads').set({ last_at: now(), post_id: id }).where('id', '=', tid).execute();
                await trx.insertInto('WaterfallApplications').values({ post_id: id, user_id: userId, method: 'inside', thread_id: tid, created_at: now() }).execute();
                await trx.updateTable('WaterfallPosts').set({ applies: sql `applies + 1`, clicks: sql `clicks + 1` }).where('id', '=', id).execute();
                return tid;
            });
            noteWaterfall('apply_inside');
            void sendSystemNotice([Number(post.user_id)], `UnionWaterfall#11: a new candidate applied to "${post.title}"`, `${profile ? `Candidate ${profile.code} (${profile.headline})` : 'A member'} applied to your posting "${post.title}". Their name and gender stay hidden unless they choose to show them.\n\nOpen TheWaterfallButton → Messages to read their tile and write back.`, null, false, true);
            return res.json({ applied: true, threadId, url: null });
        }
        await db.insertInto('WaterfallApplications').values({ post_id: id, user_id: userId, method: 'link', thread_id: null, created_at: now() }).execute();
        await db.updateTable('WaterfallPosts').set({ applies: sql `applies + 1`, clicks: sql `clicks + 1` }).where('id', '=', id).execute();
        noteWaterfall('apply_link');
        res.json({ applied: true, url: post.url, companyWebsite: post.company_website, note: post.url ? null : 'This posting is a picture: apply where it says, or on the company website.' });
    }
    catch (error) {
        traceError(error, req, 'apply');
        fail(res, 500, 'Could not apply just now.');
    }
});
router.post('/api/waterfall/report', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        const postId = asId(req.body?.postId);
        const profileId = asId(req.body?.profileId);
        if (!postId && !profileId)
            return fail(res, 400, 'What are you reporting?');
        if (!reportsPerHour(`wf-report:${userId}`))
            return fail(res, 429, 'Too many reports in an hour.');
        const reason = cleanText(req.body?.reason, 500) || 'No reason given';
        await db.insertInto('WaterfallReports').values({ post_id: postId, profile_id: profileId, reporter_id: userId, reason, status: 'open', created_at: now(), handled_at: null }).execute();
        noteWaterfall('report');
        void sendSystemNotice([WATERFALL_ADMIN_ID], `UnionWaterfall#11: ${postId ? `posting #${postId}` : `tile #${profileId}`} was reported`, `${reason}\n\nAdmin Hub → UnionWaterfall#11.`, null, true, false);
        res.status(201).json({ reported: true });
    }
    catch (error) {
        traceError(error, req, 'report');
        fail(res, 500, 'Could not send the report.');
    }
});
// ---------------------------------------------------------------- businesses
/** Fill out / change the business card. A new or changed card waits for user id 1 to verify it (a umiMail tells them). */
router.post('/api/waterfall/business', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        const ban = await activeBan(userId);
        if (ban)
            return fail(res, 403, banText(ban), { banned: true });
        const name = cleanText(req.body?.name, 120);
        const location = cleanText(req.body?.location, 120);
        const website = cleanCompanyWebsite(req.body?.website);
        if (!name || !location || !website)
            return fail(res, 400, "A business card needs the business's name, location and website.");
        const files = onePicture(req.files);
        if (files === 'many' || files?.logo === 'many' || files?.background === 'many')
            return fail(res, 400, 'One logo and one background picture at most.');
        const existing = await businessOf(userId);
        let logoUrl = existing?.logo_url || null;
        let backgroundUrl = existing?.background_url || null;
        if (files?.logo) {
            const saved = await savePicture(files.logo);
            if ('error' in saved)
                return fail(res, 400, saved.error);
            logoUrl = saved.url;
        }
        if (files?.background) {
            const saved = await savePicture(files.background);
            if ('error' in saved)
                return fail(res, 400, saved.error);
            backgroundUrl = saved.url;
        }
        if (req.body?.removeLogo === '1')
            logoUrl = null;
        if (req.body?.removeBackground === '1')
            backgroundUrl = null;
        const changedWho = !existing || existing.name !== name || existing.website !== website;
        const status = existing && !changedWho ? existing.status : 'waiting';
        if (existing)
            await db.updateTable('WaterfallBusinesses').set({ name, location, website, logo_url: logoUrl, background_url: backgroundUrl, status, updated_at: now(),
                ...(changedWho ? { verified_at: null, verified_by: null } : {}) }).where('id', '=', existing.id).execute();
        else
            await db.insertInto('WaterfallBusinesses').values({ user_id: userId, name, location, website, logo_url: logoUrl, background_url: backgroundUrl, status: 'waiting',
                verified_at: null, verified_by: null, refused_reason: null, tier: 'free', tier_until: null, updated_at: null }).execute();
        await syncBusinessSwitches(userId);
        forgetFeeds();
        if (changedWho) {
            noteWaterfall('business_waiting');
            void sendSystemNotice([WATERFALL_ADMIN_ID], `UnionWaterfall#11: is "${name}" a real business?`, `${name} (${location}, ${website}) asked to post as a business. Their postings wait until you verify them: Admin Hub → UnionWaterfall#11.`, null, true, false);
        }
        res.json({ saved: true, status });
    }
    catch (error) {
        traceError(error, req, 'business');
        fail(res, 500, 'Could not save the business card.');
    }
});
/**
 * Buy (or extend) a paid business tier with unionDollars. OFF until user id 1 switches "UnionWaterfall#11 paid business tiers" on.
 * One request_key = one payment. The member's unionDollars go down, the Union's account goes up, both in the ledger + UnionDollarLog.
 */
router.post('/api/waterfall/business/tier', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        if ((await siteSettings()).waterfallBusinessPaidTiers !== true)
            return fail(res, 403, 'Paid business tiers are not open yet.', { closed: true });
        const tier = String(req.body?.tier || '');
        const key = String(req.body?.request_key || '').trim();
        if (!(tier in BUSINESS_TIERS) || tier === 'free')
            return fail(res, 400, 'Pick a business tier.');
        if (!/^[A-Za-z0-9-]{8,64}$/.test(key))
            return fail(res, 400, 'Missing request key.');
        const b = await businessOf(userId);
        // W.010 (Salem): "technically i cant stop people from buying"; a business card is enough (~~must be verified first~~). User id 1 is told,
        // and can pull the approval back, refund, suspend or ban from the Admin Hub. A business user id 1 refused cannot buy.
        if (!b)
            return fail(res, 400, 'Fill out your business card first (name, location and website), then pick a package.');
        if (b.status === 'refused')
            return fail(res, 403, 'Your business was not verified, so packages are closed. Please Contact an Admin if you think this is Wrong or a Mistake.');
        const approved = b.status === 'verified';
        const plan = BUSINESS_TIERS[tier];
        const again = await db.selectFrom('WaterfallTierPayments').select(['id', 'ends_at']).where('request_key', '=', key).executeTakeFirst();
        if (again)
            return res.json({ paid: true, again: true, until: again.ends_at });
        const period = PERIOD_MS[plan.per];
        let problem = '';
        let until = '';
        await db.transaction().execute(async (trx) => {
            const { available } = await unionDollarsOf(userId, trx);
            if (available < plan.priceCents) {
                problem = `${plan.name} is $${(plan.priceCents / 100).toFixed(2)} unionDollars a ${plan.per}, and you have $${(available / 100).toFixed(2)} to use.`;
                return;
            }
            const current = await trx.selectFrom('WaterfallBusinesses').select(['tier', 'tier_until']).where('id', '=', b.id).executeTakeFirst();
            const start = current?.tier === tier && current.tier_until && current.tier_until > now() ? current.tier_until : now();
            until = new Date(Date.parse(start) + period).toISOString();
            const ref = `wf-tier:${userId}:${key}`;
            await ledgerRow(trx, 'seller', userId, -plan.priceCents, `UnionWaterfall#11 ${plan.name} (one ${plan.per})`, `${ref}:seller`, { kind: 'spent', detail: { for: 'waterfall-tier', tier } });
            await ledgerRow(trx, 'union', null, plan.priceCents, `UnionWaterfall#11 ${plan.name} bought by user ${userId}`, `${ref}:union`);
            await trx.insertInto('WaterfallTierPayments').values({ user_id: userId, tier, cents: plan.priceCents, starts_at: start, ends_at: until, request_key: key, created_at: now(),
                approved_when_bought: approved ? 1 : 0 }).execute();
            await trx.updateTable('WaterfallBusinesses').set({ tier, tier_until: until, updated_at: now() }).where('id', '=', b.id).execute();
            // the privileges start at once: postings waiting for approval go live (a High posting still comes down after 7 days)
            await trx.updateTable('WaterfallPosts').set({ status: 'live', updated_at: now(), ...(tier === 'high' ? { ends_at: new Date(Date.now() + HIGH_POST_DAYS * 86400000).toISOString() } : {}) })
                .where('user_id', '=', userId).where('status', '=', 'waiting_verify').execute();
        });
        if (problem)
            return fail(res, 409, problem);
        if (!approved) {
            noteWaterfall('tier_bought_unapproved');
            void sendSystemNotice([WATERFALL_ADMIN_ID], `UnionWaterfall#11: "${b.name}" bought ${plan.name} before you approved it`, `${b.name} (${b.location}, ${b.website}) paid $${(plan.priceCents / 100).toFixed(2)} unionDollars for ${plan.name} (one ${plan.per}) and has its privileges now. Admin Hub → U$ UnionWaterfall#11 → Packages: approve it, pull the approval back, refund it, or suspend or ban the member.`, null, true, true);
        }
        await syncBusinessSwitches(userId);
        forgetFeeds();
        noteWaterfall('tier_bought');
        res.json({ paid: true, tier, until });
    }
    catch (error) {
        traceError(error, req, 'buy tier');
        fail(res, 500, 'Nothing was charged: the tier could not be bought just now.');
    }
});
// ---------------------------------------------------------------- conversations
async function threadFor(userId, id) {
    const t = await db.selectFrom('WaterfallThreads').selectAll().where('id', '=', id).executeTakeFirst();
    if (!t || (Number(t.business_user_id) !== userId && Number(t.worker_user_id) !== userId))
        return null;
    return t;
}
async function markThreadRead(t, userId) {
    await db.updateTable('WaterfallThreads').set(Number(t.business_user_id) === userId ? { business_read_at: now() } : { worker_read_at: now() }).where('id', '=', Number(t.id)).execute();
}
async function threadView(t, userId) {
    const biz = await businessOf(Number(t.business_user_id));
    const profile = t.profile_id ? await db.selectFrom('WaterfallProfiles').select(['code', 'headline']).where('id', '=', Number(t.profile_id)).executeTakeFirst() : undefined;
    const worker = t.revealed ? await db.selectFrom('users').select('username').where('id', '=', Number(t.worker_user_id)).executeTakeFirst() : undefined;
    const post = t.post_id ? await db.selectFrom('WaterfallPosts').select(['title']).where('id', '=', Number(t.post_id)).executeTakeFirst() : undefined;
    const iAmBusiness = Number(t.business_user_id) === userId;
    const candidateName = worker?.username ? `${worker.username}` : `Candidate ${profile?.code || '(no tile yet)'}`;
    const readAt = (iAmBusiness ? t.business_read_at : t.worker_read_at) || '';
    const unread = !!(await db.selectFrom('WaterfallMessages').select('id').where('thread_id', '=', Number(t.id)).where('from_user_id', '!=', userId).where('created_at', '>', readAt).executeTakeFirst());
    return { id: Number(t.id), iAmBusiness, unread, with: iAmBusiness ? candidateName : (biz?.name || 'A business'), candidate: candidateName, headline: profile?.headline || '',
        business: biz?.name || '', businessVerified: biz?.status === 'verified', revealed: !!t.revealed, postTitle: post?.title || null, lastAt: t.last_at };
}
router.get('/api/waterfall/threads', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        const rows = await db.selectFrom('WaterfallThreads').selectAll().where(eb => eb.or([eb('business_user_id', '=', userId), eb('worker_user_id', '=', userId)])).orderBy('last_at', 'desc').limit(100).execute();
        res.set('Cache-Control', 'no-store, private').json({ threads: await Promise.all(rows.map(t => threadView(t, userId))) });
    }
    catch (error) {
        traceError(error, req, 'threads');
        fail(res, 500, 'Could not load your messages.');
    }
});
router.get('/api/waterfall/threads/:id', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        const t = asId(req.params.id) ? await threadFor(userId, asId(req.params.id)) : null;
        if (!t)
            return fail(res, 404, 'That conversation is gone.');
        const messages = await db.selectFrom('WaterfallMessages').select(['id', 'from_user_id', 'body', 'created_at']).where('thread_id', '=', Number(t.id)).orderBy('id', 'asc').limit(500).execute();
        await markThreadRead(t, userId); // W.011: opening it = read
        res.set('Cache-Control', 'no-store, private').json({ thread: await threadView(t, userId), messages: messages.map(m => ({ id: Number(m.id), mine: Number(m.from_user_id) === userId, body: m.body, at: m.created_at })) });
    }
    catch (error) {
        traceError(error, req, 'thread');
        fail(res, 500, 'Could not load the conversation.');
    }
});
/** A verified business writes to a tile's owner (the owner hears through umiMail; their name stays hidden). */
router.post('/api/waterfall/threads', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        const biz = await businessOf(userId);
        if (!biz || biz.status !== 'verified')
            return fail(res, 403, 'Only verified businesses can write to people looking for work.');
        const ban = await activeBan(userId);
        if (ban)
            return fail(res, 403, banText(ban), { banned: true });
        const profileId = asId(req.body?.profileId);
        const profile = profileId ? await db.selectFrom('WaterfallProfiles').select(['id', 'user_id', 'is_example', 'code']).where('id', '=', profileId).where('visible', '=', 1).executeTakeFirst() : undefined;
        if (!profile)
            return fail(res, 404, 'That tile is gone.');
        if (profile.is_example || !profile.user_id)
            return fail(res, 400, 'This is an example tile (development server only), so nothing was sent.');
        if (Number(profile.user_id) === userId)
            return fail(res, 400, 'This is your own tile.');
        const body = cleanText(req.body?.body, 2000);
        if (!body)
            return fail(res, 400, 'Write a message first.');
        if (!messagesPerHour(`wf-msg:${userId}`))
            return fail(res, 429, 'Too many messages in an hour.');
        const threadId = await db.transaction().execute(async (trx) => {
            let t = await trx.selectFrom('WaterfallThreads').select('id').where('business_user_id', '=', userId).where('worker_user_id', '=', Number(profile.user_id)).executeTakeFirst();
            if (!t)
                t = await trx.insertInto('WaterfallThreads').values({ business_user_id: userId, worker_user_id: Number(profile.user_id), profile_id: Number(profile.id), post_id: null,
                    revealed: 0, created_at: now(), last_at: now() }).returning('id').executeTakeFirstOrThrow();
            await trx.insertInto('WaterfallMessages').values({ thread_id: Number(t.id), from_user_id: userId, body, created_at: now() }).execute();
            await trx.updateTable('WaterfallThreads').set({ last_at: now() }).where('id', '=', Number(t.id)).execute();
            return Number(t.id);
        });
        noteWaterfall('message_business');
        void sendSystemNotice([Number(profile.user_id)], `UnionWaterfall#11: ${biz.name} wrote to you`, `${biz.name} read your tile (${profile.code}) and wrote to you. Your name and gender stay hidden unless you choose to show them.\n\nOpen TheWaterfallButton → Messages to read it.`, null, false, true);
        res.status(201).json({ threadId });
    }
    catch (error) {
        traceError(error, req, 'new thread');
        fail(res, 500, 'Could not send the message.');
    }
});
router.post('/api/waterfall/threads/:id/messages', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        const t = asId(req.params.id) ? await threadFor(userId, asId(req.params.id)) : null;
        if (!t)
            return fail(res, 404, 'That conversation is gone.');
        const body = cleanText(req.body?.body, 2000);
        if (!body)
            return fail(res, 400, 'Write a message first.');
        if (!messagesPerHour(`wf-msg:${userId}`))
            return fail(res, 429, 'Too many messages in an hour.');
        await db.insertInto('WaterfallMessages').values({ thread_id: Number(t.id), from_user_id: userId, body, created_at: now() }).execute();
        await db.updateTable('WaterfallThreads').set({ last_at: now() }).where('id', '=', Number(t.id)).execute();
        await markThreadRead(t, userId);
        const other = Number(t.business_user_id) === userId ? Number(t.worker_user_id) : Number(t.business_user_id);
        noteWaterfall('message');
        void sendSystemNotice([other], 'UnionWaterfall#11: a new message', 'You have a new message in TheWaterfallButton → Messages.', null, false, false);
        res.status(201).json({ sent: true });
    }
    catch (error) {
        traceError(error, req, 'message');
        fail(res, 500, 'Could not send the message.');
    }
});
/** Only the candidate can show their name (Salem: "the name and gender still stays redacted unless that individual wishes to reveal"). */
router.post('/api/waterfall/threads/:id/reveal', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user?.userId) || 0;
        const t = asId(req.params.id) ? await threadFor(userId, asId(req.params.id)) : null;
        if (!t)
            return fail(res, 404, 'That conversation is gone.');
        if (Number(t.worker_user_id) !== userId)
            return fail(res, 403, 'Only the candidate can show their own name.');
        await db.updateTable('WaterfallThreads').set({ revealed: req.body?.reveal === false ? 0 : 1 }).where('id', '=', Number(t.id)).execute();
        noteWaterfall('reveal');
        res.json({ revealed: req.body?.reveal !== false });
    }
    catch (error) {
        traceError(error, req, 'reveal');
        fail(res, 500, 'Could not change that.');
    }
});
/** The packages a newly approved business can pick (the paid tiers, in unionDollars). */
export function packageText() {
    const gets = {
        high: `${BUSINESS_TIERS.high.posts} postings for the next month (each stays up ${HIGH_POST_DAYS} days), the purple check by your name, Resumés and umiMail to people`,
        high_high: `${BUSINESS_TIERS.high_high.posts} postings a week, everything in High Business, and AI agents' tiles`,
        high_high_high: `${BUSINESS_TIERS.high_high_high.posts} postings a week, everything in High-High, and your postings in the 5th, 15th, 25th … places at least ${FEATURED_SHOWINGS_PER_DAY} times a day (a day that falls short catches up for up to 30 days)`,
    };
    const lines = ['high', 'high_high', 'high_high_high'].map(t => {
        const plan = BUSINESS_TIERS[t];
        return `• ${plan.name}: $${(plan.priceCents / 100).toFixed(2)} unionDollars for one ${plan.per}: ${gets[t]}`;
    });
    return `${lines.join('\n')}\n\nOpen TheWaterfallButton → your business card to pick one. Each is a one-time purchase for that time; buy again to add more time.`;
}
// ---------------------------------------------------------------- user id 1 (Admin Hub → UnionWaterfall#11)
function adminOnly(req, res, next) {
    if (Number(req.user?.userId) !== WATERFALL_ADMIN_ID)
        return void fail(res, 403, 'Only user id 1 can do this in UnionWaterfall#11.');
    next();
}
async function logAdmin(action, opts) {
    await db.insertInto('WaterfallAdminLog').values({ admin_id: WATERFALL_ADMIN_ID, action, post_id: opts.postId ?? null, target_user_id: opts.targetUserId ?? null,
        detail: opts.detail ? JSON.stringify(opts.detail).slice(0, 2000) : null, created_at: now() }).execute();
}
router.get('/api/waterfall/admin', requireAuth, adminOnly, async (_req, res) => {
    try {
        const postCols = ['p.id', 'p.user_id', 'u.username', 'p.kind', 'p.source', 'p.url', 'p.picture_url', 'p.title', 'p.company', 'p.location', 'p.pay_text', 'p.pay_found_in',
            'p.status', 'p.reason', 'p.contest_note', 'p.contested_at', 'p.created_at'];
        const contested = await db.selectFrom('WaterfallPosts as p').leftJoin('users as u', 'u.id', 'p.user_id').select(postCols).where('p.status', '=', 'contested').orderBy('p.contested_at', 'asc').limit(100).execute();
        const rejected = await db.selectFrom('WaterfallPosts as p').leftJoin('users as u', 'u.id', 'p.user_id').select(postCols).where('p.status', '=', 'rejected').orderBy('p.id', 'desc').limit(30).execute();
        const businesses = await db.selectFrom('WaterfallBusinesses as b').leftJoin('users as u', 'u.id', 'b.user_id')
            .select(['b.id', 'b.user_id', 'u.username', 'b.name', 'b.location', 'b.website', 'b.logo_url', 'b.background_url', 'b.status', 'b.tier', 'b.tier_until', 'b.created_at'])
            .where('b.is_example', '=', 0).orderBy(sql `b.status = 'waiting'`, 'desc').orderBy('b.id', 'desc').limit(100).execute();
        const waitingPosts = await db.selectFrom('WaterfallPosts').select(['user_id', db.fn.countAll().as('n')]).where('status', '=', 'waiting_verify').groupBy('user_id').execute();
        const reports = await db.selectFrom('WaterfallReports as r').leftJoin('users as w', 'w.id', 'r.reporter_id')
            .select(['r.id', 'r.post_id', 'r.profile_id', 'w.username as reporter', 'r.reason', 'r.status', 'r.created_at']).orderBy('r.id', 'desc').limit(50).execute();
        const bans = await db.selectFrom('WaterfallBans as b').leftJoin('users as u', 'u.id', 'b.user_id').select(['b.id', 'b.user_id', 'u.username', 'b.kind', 'b.until', 'b.reason', 'b.created_at'])
            .where('b.lifted_at', 'is', null).where(eb => eb.or([eb('b.until', 'is', null), eb('b.until', '>', now())])).orderBy('b.id', 'desc').execute();
        const log = await db.selectFrom('WaterfallAdminLog').selectAll().orderBy('id', 'desc').limit(60).execute();
        const settings = await siteSettings();
        const examples = Number((await db.selectFrom('WaterfallPosts').select(db.fn.countAll().as('n')).where('is_example', '=', 1).executeTakeFirst())?.n || 0);
        // v5.01.09: which businesses opened whose Resumé (and wrote to whose tile), and the AI agents' umiMails paid in unionTokens. User id 1 only.
        const resumeLog = await db.selectFrom('WaterfallResumeLog as l').leftJoin('users as bu', 'bu.id', 'l.business_user_id').leftJoin('WaterfallBusinesses as b', 'b.user_id', 'l.business_user_id')
            .leftJoin('users as wu', 'wu.id', 'l.worker_user_id').leftJoin('WaterfallRoles as r', 'r.id', 'l.role_id')
            .select(['l.id', 'l.action', 'l.created_at', 'l.role_id', 'bu.username as business_username', 'b.name as business_name', 'wu.username as worker_username', 'r.role'])
            .orderBy('l.id', 'desc').limit(200).execute();
        const aiTokens = Number((await db.selectFrom('WaterfallAiMails').select(db.fn.sum('tokens').as('n')).executeTakeFirst())?.n || 0);
        // W.010: every package bought (newest first), marked when the business was not approved yet, and refunds
        const payments = await db.selectFrom('WaterfallTierPayments as t').leftJoin('WaterfallBusinesses as b', 'b.user_id', 't.user_id').leftJoin('users as u', 'u.id', 't.user_id')
            .select(['t.id', 't.user_id', 'u.username', 'b.name as business_name', 'b.status as business_status', 'b.id as business_id', 't.tier', 't.cents', 't.starts_at', 't.ends_at', 't.approved_when_bought', 't.refunded_at', 't.created_at'])
            .orderBy('t.id', 'desc').limit(100).execute();
        res.set('Cache-Control', 'no-store, private').json({ contested, rejected, businesses: businesses.map(b => ({ ...b, waitingPosts: Number(waitingPosts.find(w => Number(w.user_id) === Number(b.user_id))?.n || 0) })),
            reports, bans, log, readLinks: settings.waterfallReadLinks !== false, paidTiers: settings.waterfallBusinessPaidTiers === true,
            environment: isProduction() ? 'production' : (process.env.UMINION_ENVIRONMENT || 'preview'), examples, resumeLog, aiTokens, payments, minBase: await minBase(), minBaseDefault: MIN_BASE_DEFAULT });
    }
    catch (error) {
        console.error('[WATERFALL] admin list failed:', error);
        fail(res, 500, 'Could not load the admin list.');
    }
});
/** Contested posting: keep it up (live) or take it down (removed). */
router.post('/api/waterfall/admin/posts/:id/decide', requireAuth, adminOnly, async (req, res) => {
    try {
        const id = asId(req.params.id);
        const post = id ? await db.selectFrom('WaterfallPosts').select(['id', 'user_id', 'title', 'status']).where('id', '=', id).executeTakeFirst() : undefined;
        if (!post)
            return fail(res, 404, 'That posting is gone.');
        const keep = req.body?.decision === 'keep';
        if (keep) {
            await db.updateTable('WaterfallPosts').set({ status: 'live', decided_at: now(), decided_by: WATERFALL_ADMIN_ID, updated_at: now() }).where('id', '=', id).execute();
            if (post.user_id) {
                await bumpDaily('user', Number(post.user_id), 'contributions');
                await raiseSpecialSwitches(Number(post.user_id), contributorTier(await weekContributions(Number(post.user_id))));
                void sendSystemNotice([Number(post.user_id)], 'UnionWaterfall#11: your contest was accepted', `Your posting "${post.title || `#${id}`}" stays up. Thank you for sharing work!`, null, false, true);
            }
        }
        else {
            await softDelete('waterfall', id, { reason: cleanText(req.body?.reason, 300) || 'Under the pay floor (checked by user id 1)', deletedBy: WATERFALL_ADMIN_ID, title: post.title || `UnionWaterfall#11 posting #${id}`, ownerId: post.user_id });
            if (post.user_id)
                void sendSystemNotice([Number(post.user_id)], 'UnionWaterfall#11: your contest was not accepted', `Your posting "${post.title || `#${id}`}" was taken down: it is not work that pays ${PAY_FLOOR_TEXT}.`, null, false, true);
        }
        await logAdmin(keep ? 'keep' : 'take-down', { postId: id, targetUserId: post.user_id });
        forgetFeeds();
        noteWaterfall(keep ? 'admin_keep' : 'admin_take_down');
        res.json({ done: true });
    }
    catch (error) {
        console.error('[WATERFALL] decide failed:', error);
        fail(res, 500, 'Could not save that.');
    }
});
router.post('/api/waterfall/admin/posts/:id/remove', requireAuth, adminOnly, async (req, res) => {
    try {
        const id = asId(req.params.id);
        const post = id ? await db.selectFrom('WaterfallPosts').select(['id', 'user_id', 'title']).where('id', '=', id).executeTakeFirst() : undefined;
        if (!post)
            return fail(res, 404, 'That posting is gone.');
        await softDelete('waterfall', id, { reason: cleanText(req.body?.reason, 300) || 'Removed by user id 1', deletedBy: WATERFALL_ADMIN_ID, title: post.title || `UnionWaterfall#11 posting #${id}`, ownerId: post.user_id });
        await logAdmin('remove', { postId: id, targetUserId: post.user_id });
        forgetFeeds();
        res.json({ removed: true });
    }
    catch (error) {
        console.error('[WATERFALL] remove failed:', error);
        fail(res, 500, 'Could not remove it.');
    }
});
/** Verify (or refuse) a business. Verified: its waiting postings go live, its green "Verified" mark shows. */
router.post('/api/waterfall/admin/businesses/:id/verify', requireAuth, adminOnly, async (req, res) => {
    try {
        const id = asId(req.params.id);
        const b = id ? await db.selectFrom('WaterfallBusinesses').selectAll().where('id', '=', id).executeTakeFirst() : undefined;
        if (!b || !b.user_id)
            return fail(res, 404, 'That business is gone.');
        const yes = req.body?.decision === 'verify';
        const reason = cleanText(req.body?.reason, 300) || null;
        await db.updateTable('WaterfallBusinesses').set({ status: yes ? 'verified' : 'refused', verified_at: yes ? now() : null, verified_by: WATERFALL_ADMIN_ID, refused_reason: yes ? null : reason, updated_at: now() }).where('id', '=', id).execute();
        let released = 0;
        if (yes)
            released = Number((await db.updateTable('WaterfallPosts').set({ status: 'live', updated_at: now() }).where('user_id', '=', Number(b.user_id)).where('status', '=', 'waiting_verify').executeTakeFirst()).numUpdatedRows || 0);
        await syncBusinessSwitches(Number(b.user_id));
        await logAdmin(yes ? 'verify-business' : 'refuse-business', { targetUserId: Number(b.user_id), detail: { business: b.name, released, reason } });
        void sendSystemNotice([Number(b.user_id)], yes ? `UnionWaterfall#11: ${b.name} is verified` : `UnionWaterfall#11: ${b.name} was not verified`, yes ? `Your business card now shows the green "Verified" check${released ? `, and ${released} waiting posting${released === 1 ? ' is' : 's are'} live` : ''}.` : `Business postings stay closed${reason ? `: ${reason}` : ''}. Please Contact an Admin if you think this is Wrong or a Mistake.`, null, true, true);
        // v5.01.09 (Salem): "You've Been Approved! Please Pick Your Package:" (the packages are the paid business tiers; Resumés and umiMail to tiles come with High-High and up).
        if (yes)
            void sendSystemNotice([Number(b.user_id)], "UnionWaterfall#11: You've Been Approved! Please Pick Your Package:", packageText(), null, true, true);
        forgetFeeds();
        res.json({ done: true, released });
    }
    catch (error) {
        console.error('[WATERFALL] verify failed:', error);
        fail(res, 500, 'Could not save that.');
    }
});
/** Ban from posting in UnionWaterfall#11: 'ban' (until lifted), 'suspend7', 'suspend30'. */
router.post('/api/waterfall/admin/users/:id/ban', requireAuth, adminOnly, async (req, res) => {
    try {
        const target = asId(req.params.id);
        if (!target || target === WATERFALL_ADMIN_ID)
            return fail(res, 400, 'User id 1 can never be banned.');
        const kind = ['ban', 'suspend7', 'suspend30'].includes(req.body?.kind) ? req.body.kind : null;
        if (!kind)
            return fail(res, 400, 'Pick ban, 7 days or 30 days.');
        if (!(await db.selectFrom('users').select('id').where('id', '=', target).executeTakeFirst()))
            return fail(res, 404, 'No such member.');
        const until = kind === 'ban' ? null : new Date(Date.now() + (kind === 'suspend7' ? 7 : 30) * 86400000).toISOString();
        const reason = cleanText(req.body?.reason, 300) || 'Posting work under $30.22/hr and/or $62,500/yr';
        await db.insertInto('WaterfallBans').values({ user_id: target, kind, until, reason, banned_by: WATERFALL_ADMIN_ID, created_at: now(), lifted_at: null, lifted_by: null }).execute();
        await logAdmin(kind, { targetUserId: target, detail: { reason, until } });
        noteWaterfall('admin_ban');
        res.json({ banned: true, until });
    }
    catch (error) {
        console.error('[WATERFALL] ban failed:', error);
        fail(res, 500, 'Could not ban the member.');
    }
});
router.post('/api/waterfall/admin/bans/:id/lift', requireAuth, adminOnly, async (req, res) => {
    try {
        const id = asId(req.params.id);
        const ban = id ? await db.selectFrom('WaterfallBans').select(['id', 'user_id']).where('id', '=', id).executeTakeFirst() : undefined;
        if (!ban)
            return fail(res, 404, 'No such ban.');
        await db.updateTable('WaterfallBans').set({ lifted_at: now(), lifted_by: WATERFALL_ADMIN_ID }).where('id', '=', id).execute();
        await logAdmin('lift-ban', { targetUserId: Number(ban.user_id), detail: { banId: id } });
        res.json({ lifted: true });
    }
    catch (error) {
        console.error('[WATERFALL] lift failed:', error);
        fail(res, 500, 'Could not lift the ban.');
    }
});
router.post('/api/waterfall/admin/reports/:id/handled', requireAuth, adminOnly, async (req, res) => {
    const id = asId(req.params.id);
    if (!id)
        return fail(res, 400, 'Which report?');
    await db.updateTable('WaterfallReports').set({ status: 'handled', handled_at: now() }).where('id', '=', id).execute();
    await logAdmin('report-handled', { detail: { reportId: id } });
    res.json({ handled: true });
});
/**
 * W.010: user id 1 refunds a package: the exact unionDollars go back (the Union's account down, the member's unionDollars up, both in the
 * ledger + UnionDollarLog), once, and the rank's time is taken off (it ends now when nothing is left). Approval, suspending and banning stay
 * their own buttons.
 */
router.post('/api/waterfall/admin/tier-payments/:id/refund', requireAuth, adminOnly, async (req, res) => {
    try {
        const id = asId(req.params.id);
        const pay = id ? await db.selectFrom('WaterfallTierPayments').selectAll().where('id', '=', id).executeTakeFirst() : undefined;
        if (!pay)
            return fail(res, 404, 'No such payment.');
        if (pay.refunded_at)
            return res.json({ refunded: true, again: true });
        const period = Date.parse(pay.ends_at) - Date.parse(pay.starts_at);
        await db.transaction().execute(async (trx) => {
            const ref = `wf-tier-refund:${pay.id}`;
            await ledgerRow(trx, 'union', null, -Number(pay.cents), `UnionWaterfall#11 refund of payment ${pay.id} to user ${pay.user_id}`, `${ref}:union`);
            await ledgerRow(trx, 'seller', Number(pay.user_id), Number(pay.cents), `UnionWaterfall#11 refund: ${BUSINESS_TIERS[pay.tier]?.name || pay.tier}`, `${ref}:seller`, { kind: 'refund', detail: { for: 'waterfall-tier', payment: pay.id } });
            await trx.updateTable('WaterfallTierPayments').set({ refunded_at: now() }).where('id', '=', pay.id).execute();
            const b = await trx.selectFrom('WaterfallBusinesses').select(['id', 'tier', 'tier_until']).where('user_id', '=', Number(pay.user_id)).executeTakeFirst();
            if (b && b.tier === pay.tier && b.tier_until) {
                const left = new Date(Math.max(Date.now(), Date.parse(b.tier_until) - period)).toISOString();
                await trx.updateTable('WaterfallBusinesses').set(left <= now() ? { tier: 'free', tier_until: null, updated_at: now() } : { tier_until: left, updated_at: now() }).where('id', '=', b.id).execute();
            }
        });
        await syncBusinessSwitches(Number(pay.user_id));
        await logAdmin('refund-package', { targetUserId: Number(pay.user_id), detail: { payment: pay.id, cents: pay.cents, tier: pay.tier } });
        void sendSystemNotice([Number(pay.user_id)], 'UnionWaterfall#11: your package was refunded', `$${(Number(pay.cents) / 100).toFixed(2)} unionDollars went back to you for ${BUSINESS_TIERS[pay.tier]?.name || pay.tier}.`, null, true, true);
        forgetFeeds();
        res.json({ refunded: true });
    }
    catch (error) {
        console.error('[WATERFALL] refund failed:', error);
        fail(res, 500, 'Nothing was refunded: it could not be done just now.');
    }
});
/** v5.01.09: the Min's base ($30.22/hr and $62,500/yr) that every tile's multipliers start from. User id 1 can change both. */
router.post('/api/waterfall/admin/min-base', requireAuth, adminOnly, async (req, res) => {
    try {
        const cents = (v) => { const n = Math.round(Number(String(v ?? '').replace(/[$,\s]/g, '')) * 100); return Number.isInteger(n) && n >= 100 && n <= 10000000000 ? n : null; };
        const hourly = cents(req.body?.hourly);
        const yearly = cents(req.body?.yearly);
        if (!hourly || !yearly)
            return fail(res, 400, 'Write both amounts in dollars, for example 30.22 and 62500.');
        for (const [key, value] of [['min_hourly_cents', hourly], ['min_yearly_cents', yearly]])
            await db.insertInto('WaterfallSettings').values({ key, value: String(value), updated_at: now() }).onConflict(oc => oc.column('key').doUpdateSet({ value: String(value), updated_at: now() })).execute();
        await logAdmin('min-base', { detail: { hourly, yearly } });
        forgetFeeds();
        res.json({ saved: true, minBase: await minBase() });
    }
    catch (error) {
        console.error('[WATERFALL] min base failed:', error);
        fail(res, 500, 'Could not save the Min.');
    }
});
/** Development server only: put the example tiles back, or take them all away. Production refuses. */
router.post('/api/waterfall/admin/examples', requireAuth, adminOnly, async (req, res) => {
    try {
        if (isProduction())
            return fail(res, 403, 'Examples are for the development server only.');
        const { addExamples, removeExamples } = await import('./waterfall-examples.js');
        const count = req.body?.action === 'remove' ? await removeExamples() : await addExamples(true);
        await logAdmin(req.body?.action === 'remove' ? 'examples-removed' : 'examples-added', { detail: { count } });
        forgetFeeds();
        res.json({ done: true, count });
    }
    catch (error) {
        console.error('[WATERFALL] examples failed:', error);
        fail(res, 500, 'Could not change the examples.');
    }
});
/** The words the window shows (one place, so the README and the window never disagree). */
router.get('/api/waterfall/info', (_req, res) => {
    res.set('Cache-Control', 'public, max-age=300').json({ title: WATERFALL_TITLE, intro: WATERFALL_INTRO, goal: WATERFALL_GOAL, note: COMPANY_SITE_NOTE, floor: PAY_FLOOR_TEXT,
        sources: SOURCE_LOOK, tiers: BUSINESS_TIERS, examples: showExamples() });
});
// ---------------------------------------------------------------- housekeeping
/** Every hour: WaterfallSeen older than 7 days is deleted (the daily totals stay); businesses whose paid tier ended get their switches back. */
export function startWaterfallHousekeeping() {
    const run = async () => {
        try {
            await db.deleteFrom('WaterfallSeen').where('day', '<', dayOf(Date.now() - 7 * 86400000)).execute();
            await db.deleteFrom('WaterfallDaily').where('day', '<', dayOf(Date.now() - 400 * 86400000)).execute();
            // W.010: a High Business posting comes down after its 7 days (the feed already hides it; this marks it ended)
            if (Number((await db.updateTable('WaterfallPosts').set({ status: 'ended', updated_at: now() }).where('status', 'in', ['live', 'contested']).where('ends_at', 'is not', null).where('ends_at', '<=', now()).executeTakeFirst()).numUpdatedRows || 0))
                forgetFeeds();
            const ended = await db.selectFrom('WaterfallBusinesses').select('user_id').where('tier', '!=', 'free').where('tier_until', '<=', now()).execute();
            for (const b of ended)
                if (b.user_id) {
                    await db.updateTable('WaterfallBusinesses').set({ tier: 'free', updated_at: now() }).where('user_id', '=', Number(b.user_id)).execute();
                    await syncBusinessSwitches(Number(b.user_id));
                }
            if (!isProduction()) {
                const { addExamples } = await import('./waterfall-examples.js');
                if (await addExamples(false))
                    forgetFeeds();
            }
        }
        catch (error) {
            console.error('[WATERFALL] housekeeping failed:', error);
        }
    };
    setTimeout(() => void run(), 5000).unref?.();
    setInterval(() => void run(), 3600000).unref?.();
}
export default router;
//# sourceMappingURL=waterfall.js.map