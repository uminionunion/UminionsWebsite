// README-UnionWaterfall11.md (V5.01.01 ItBegins, Salem 2026-12-28): UnionWaterfall#11, TheWaterfallButton's job board.
// The PURE rules (no database, no network), so they can be tested alone and changed in one place:
//   * the pay floor ($30.22 an hour and/or $62,500 a year) and the pay reader,
//   * cleaning ("sanitizing") a job link before anyone can click it, and which job site it is,
//   * the contribution tiers (10+ / 25+ / 100+ a week) and the business tiers (free / high / high-high / high-high-high),
//   * the order of the endless 3×3 grids (who sits in the top 3, the 5th, 15th, 25th … places).
// Everything that touches the database is in waterfall.ts; the guide is README-UnionWaterfall11.md.

// ---------------------------------------------------------------- the pay floor
export const PAY_FLOOR_HOURLY_CENTS = 3022;        // $30.22 an hour
export const PAY_FLOOR_YEARLY_CENTS = 6_250_000;   // $62,500 a year
export const HOURS_PER_YEAR = 2080;                // 40 hours × 52 weeks (used only to compare a yearly pay with the hourly floor)
export const PAY_FLOOR_TEXT = '$30.22+/hr and/or $62,500+/yr';

export type PayUnit = 'hour' | 'day' | 'week' | 'month' | 'year';
export type Pay = { lowCents: number; highCents: number; unit: PayUnit; hourlyCents: number; yearlyCents: number; text: string };

const UNIT_WORDS: [RegExp, PayUnit][] = [
  [/^(?:\/|per |an? |each )?\s*(?:hr|hrs|hour|hours|hourly|h)\b/i, 'hour'],
  [/^(?:\/|per |an? |each )?\s*(?:day|daily|shift)\b/i, 'day'],
  [/^(?:\/|per |an? |each )?\s*(?:wk|week|weekly)\b/i, 'week'],
  [/^(?:\/|per |an? |each )?\s*(?:mo|month|monthly)\b/i, 'month'],
  [/^(?:\/|per |an? |each )?\s*(?:yr|year|yearly|annual|annually|annum|salary|a year)\b/i, 'year'],
];
const PER_YEAR: Record<PayUnit, number> = { hour: HOURS_PER_YEAR, day: 260, week: 52, month: 12, year: 1 };

/** "$62.5k", "62,500", "30.22" → cents. */
function amountCents(raw: string, k: string | undefined): number {
  const n = Number(raw.replace(/,/g, ''));
  if (!Number.isFinite(n) || n <= 0) return 0;
  const mult = k && /k/i.test(k) ? 1000 : k && /m/i.test(k) ? 1_000_000 : 1;
  return Math.round(n * mult * 100);
}

/**
 * Reads a pay out of free text: "$30.22/hr", "$28 - $35 an hour", "$62,500 a year", "$70k–$90k", "USD 95,000 per annum", "$5,500/month".
 * A range keeps both ends; the job counts when its TOP end reaches the floor (Salem's range rule is an open question in the README).
 * With no unit, a number of 1,000 or more is read as a year and a smaller one as an hour. Returns null when no pay is written.
 */
export function parsePay(text: unknown): Pay | null {
  const source = String(text ?? '').replace(/\s+/g, ' ').slice(0, 20000);
  const money = /(?:\$|usd\s?|us\$)\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)\s?(k|m)?\b(?:\s?(?:-|–|—|to)\s?(?:\$|usd\s?|us\$)?\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d{1,2})?)\s?(k|m)?\b)?/gi;
  let best: Pay | null = null;
  for (const m of source.matchAll(money)) {
    const low = amountCents(m[1], m[2]);
    const high = m[3] ? amountCents(m[3], m[4] || m[2]) : low;
    if (!low || !high) continue;
    const after = source.slice((m.index || 0) + m[0].length, (m.index || 0) + m[0].length + 24).trim();
    let unit: PayUnit | null = null;
    for (const [re, u] of UNIT_WORDS) if (re.test(after)) { unit = u; break; }
    const top = Math.max(low, high);
    if (!unit) unit = top >= 100_000 ? 'year' : 'hour'; // $1,000+ with no unit = a year; less = an hour
    if (unit === 'hour' && top > 100_000) continue; // "$2,000/hr" is not a wage, it is a typo or a fee
    const yearlyCents = Math.round(top * PER_YEAR[unit]);
    const hourlyCents = unit === 'hour' ? top : Math.round(yearlyCents / HOURS_PER_YEAR);
    const pay: Pay = { lowCents: Math.min(low, high), highCents: top, unit, hourlyCents, yearlyCents, text: '' };
    pay.text = payLabel(pay);
    if (!best || pay.yearlyCents > best.yearlyCents) best = pay;
  }
  return best;
}

/** Pay from JSON-LD baseSalary ({ value: { minValue, maxValue, value, unitText } }), as job pages publish it for Google. */
export function payFromBaseSalary(baseSalary: any): Pay | null {
  try {
    const value = baseSalary?.value ?? baseSalary;
    const unitText = String(value?.unitText ?? baseSalary?.unitText ?? '').toLowerCase();
    const min = Number(value?.minValue ?? value?.value ?? (typeof value === 'number' ? value : NaN));
    const max = Number(value?.maxValue ?? value?.value ?? min);
    if (!Number.isFinite(min) && !Number.isFinite(max)) return null;
    const unit: PayUnit = unitText.startsWith('hour') ? 'hour' : unitText.startsWith('day') ? 'day' : unitText.startsWith('week') ? 'week'
      : unitText.startsWith('month') ? 'month' : unitText.startsWith('year') ? 'year' : (Math.max(min || 0, max || 0) >= 1000 ? 'year' : 'hour');
    const lowCents = Math.round((Number.isFinite(min) ? min : max) * 100);
    const highCents = Math.round((Number.isFinite(max) ? max : min) * 100);
    const top = Math.max(lowCents, highCents);
    if (top <= 0) return null;
    const yearlyCents = Math.round(top * PER_YEAR[unit]);
    return { lowCents: Math.min(lowCents, highCents), highCents: top, unit, yearlyCents, hourlyCents: unit === 'hour' ? top : Math.round(yearlyCents / HOURS_PER_YEAR),
      text: payLabel({ lowCents: Math.min(lowCents, highCents), highCents: top, unit }) };
  } catch { return null; }
}

/** Salem's floor: $30.22+ an hour and/or $62,500+ a year (a yearly pay is also compared as hours, so both readings agree). */
// An hourly pay is held to the hourly floor and a yearly pay to the yearly floor ($30.21/hr fails even though x 2,080 hours tops $62,500).
// A daily, weekly or monthly pay may meet either one.
export const payMeetsFloor = (pay: Pay | null) => !!pay && (pay.unit === 'hour' ? pay.hourlyCents >= PAY_FLOOR_HOURLY_CENTS
  : pay.unit === 'year' ? pay.yearlyCents >= PAY_FLOOR_YEARLY_CENTS
  : pay.hourlyCents >= PAY_FLOOR_HOURLY_CENTS || pay.yearlyCents >= PAY_FLOOR_YEARLY_CENTS);

export const showMoney = (cents: number) => {
  const dollars = cents / 100;
  return dollars >= 1000 ? `$${Math.round(dollars).toLocaleString('en-US')}` : `$${dollars.toFixed(dollars % 1 ? 2 : 0)}`;
};
/** The short price shown in a tile's top-left corner. */
export function payLabel(pay: Pick<Pay, 'lowCents' | 'highCents' | 'unit'> | null): string {
  if (!pay) return '';
  const short = (c: number) => (pay.unit === 'year' && c >= 1_000_000 ? `$${Math.round(c / 10_000) / 10}k` : showMoney(c));
  const unit = pay.unit === 'hour' ? '/hr' : pay.unit === 'year' ? '/yr' : `/${pay.unit}`;
  return `${short(pay.lowCents)}${pay.highCents !== pay.lowCents ? `–${short(pay.highCents)}` : ''}${unit}`;
}

// ---------------------------------------------------------------- links
export type JobSource = 'linkedin' | 'indeed' | 'ziprecruiter' | 'glassdoor' | 'monster' | 'usajobs' | 'dice' | 'careerbuilder' | 'simplyhired'
  | 'wellfound' | 'upwork' | 'instawork' | 'bluecrew' | 'greenhouse' | 'lever' | 'workday' | 'company' | 'picture' | 'business';

/** One colour per job site (Salem: "diff tile colors would represent linkedin indeed ziprecruiter and or other niches one color per one"). */
export const SOURCE_LOOK: Record<JobSource, { name: string; colour: string; text: string }> = {
  linkedin: { name: 'LinkedIn', colour: '#0a66c2', text: '#ffffff' },
  indeed: { name: 'Indeed', colour: '#1e3a8a', text: '#ffffff' },
  ziprecruiter: { name: 'ZipRecruiter', colour: '#15803d', text: '#ffffff' },
  glassdoor: { name: 'Glassdoor', colour: '#0f766e', text: '#ffffff' },
  monster: { name: 'Monster', colour: '#6d28d9', text: '#ffffff' },
  usajobs: { name: 'USAJobs', colour: '#b91c1c', text: '#ffffff' },
  dice: { name: 'Dice', colour: '#be123c', text: '#ffffff' },
  careerbuilder: { name: 'CareerBuilder', colour: '#0369a1', text: '#ffffff' },
  simplyhired: { name: 'SimplyHired', colour: '#4338ca', text: '#ffffff' },
  wellfound: { name: 'Wellfound', colour: '#111827', text: '#ffffff' },
  upwork: { name: 'Upwork', colour: '#4d7c0f', text: '#ffffff' },
  instawork: { name: 'Instawork', colour: '#c2410c', text: '#ffffff' },
  bluecrew: { name: 'Bluecrew', colour: '#1d4ed8', text: '#ffffff' },
  greenhouse: { name: 'Greenhouse', colour: '#166534', text: '#ffffff' },
  lever: { name: 'Lever', colour: '#334155', text: '#ffffff' },
  workday: { name: 'Workday', colour: '#b45309', text: '#ffffff' },
  company: { name: 'Company website', colour: '#a16207', text: '#ffffff' },
  picture: { name: 'Screenshot', colour: '#be185d', text: '#ffffff' },
  business: { name: 'Business posting', colour: '#16a34a', text: '#052e16' },
};
const HOSTS: [RegExp, JobSource][] = [
  [/(^|\.)linkedin\.com$/, 'linkedin'], [/(^|\.)lnkd\.in$/, 'linkedin'], [/(^|\.)indeed\.(com|ca|co\.uk)$/, 'indeed'],
  [/(^|\.)ziprecruiter\.com$/, 'ziprecruiter'], [/(^|\.)glassdoor\.(com|ca)$/, 'glassdoor'], [/(^|\.)monster\.com$/, 'monster'],
  [/(^|\.)usajobs\.gov$/, 'usajobs'], [/(^|\.)dice\.com$/, 'dice'], [/(^|\.)careerbuilder\.com$/, 'careerbuilder'],
  [/(^|\.)simplyhired\.com$/, 'simplyhired'], [/(^|\.)wellfound\.com$/, 'wellfound'], [/(^|\.)upwork\.com$/, 'upwork'],
  [/(^|\.)instawork\.com$/, 'instawork'], [/(^|\.)bluecrew\.com$/, 'bluecrew'], [/(^|\.)greenhouse\.io$/, 'greenhouse'],
  [/(^|\.)lever\.co$/, 'lever'], [/(^|\.)myworkdayjobs\.com$/, 'workday'], [/(^|\.)workday\.com$/, 'workday'],
];
export const sourceOfHost = (host: string): JobSource => HOSTS.find(([re]) => re.test(host.toLowerCase()))?.[1] || 'company';
/** The job sites whose apply step lives on their own site (the Apply button opens a new tab there). Grows over time. */
export const KNOWN_JOB_SITES = new Set<JobSource>(HOSTS.map(([, s]) => s));

// Tracking bits that say nothing about the job and may follow a person around: removed from every link.
const TRACKING = /^(utm_[a-z]+|fbclid|gclid|dclid|msclkid|mc_[a-z]+|_hs[a-z]+|igshid|trk|trkInfo|trackingId|refId|lipi|midToken|midSig|eid|otpToken|src|from|ref|referrer|ref_src|campaign|cmp|share_id|shareId|si|spm)$/i;
const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|.*\.localhost|.*\.lan|.*\.home|.*\.corp|.*\.intranet)$/i;

export type CleanLink = { url: string; host: string; source: JobSource } | { error: string };

/**
 * Salem: "when a link gets uploaded … it gets 'sanitized' before offering it as a click for people". Only plain web addresses survive:
 * https (an http address is upgraded), no user name or password in it, no odd port, no bare IP address or private name, no look-alike
 * (punycode) host, at most 600 characters; tracking bits and the #part are removed. The result is what every Apply button opens.
 */
export function sanitizeJobLink(raw: unknown): CleanLink {
  const text = String(raw ?? '').trim().replace(/[\u0000-\u001f\u007f\s]+/g, '');
  if (!text) return { error: 'Add a link or a picture of the job.' };
  if (text.length > 1200) return { error: 'That link is too long.' };
  let url: URL;
  try { url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`); } catch { return { error: 'That is not a web address we can use.' }; }
  if (url.protocol === 'http:') url.protocol = 'https:';
  if (url.protocol !== 'https:') return { error: 'Only web links (https://…) can be shared.' };
  if (url.username || url.password) return { error: 'Links with a user name or password in them cannot be shared.' };
  if (url.port && url.port !== '443') return { error: 'Links with a special port cannot be shared.' };
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host.includes('.') || PRIVATE_HOST.test(host)) return { error: 'That link does not go to a public website.' };
  if (/^[\d.]+$/.test(host) || host.startsWith('[') || host.includes(':')) return { error: 'Links to a bare number address cannot be shared.' };
  if (host.split('.').some(part => part.startsWith('xn--'))) return { error: 'That link uses look-alike letters, so it cannot be shared.' };
  if (!/^[a-z0-9.-]+$/.test(host) || host.length > 253) return { error: 'That link does not go to a website we can check.' };
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) if (TRACKING.test(key)) url.searchParams.delete(key);
  url.hostname = host;
  const clean = url.toString();
  if (clean.length > 600) return { error: 'That link is too long.' };
  return { url: clean, host, source: sourceOfHost(host) };
}

/** A company's own website for its card (top right, under the location): the bare https://host only. */
export function cleanCompanyWebsite(raw: unknown): string | null {
  if (!String(raw ?? '').trim()) return null;
  const link = sanitizeJobLink(raw);
  return 'error' in link ? null : `https://${link.host}`;
}

// ---------------------------------------------------------------- tiers
export type ContributorTier = 'base' | 'blue10' | 'purple25' | 'gold100';
export const TIER_AT = { blue10: 10, purple25: 25, gold100: 100 } as const;
/** Approved contributions in the last 7 days (Salem: "a week; even first week counts") → the tile's tier. */
export const contributorTier = (weekCount: number): ContributorTier =>
  weekCount >= TIER_AT.gold100 ? 'gold100' : weekCount >= TIER_AT.purple25 ? 'purple25' : weekCount >= TIER_AT.blue10 ? 'blue10' : 'base';
/** The users table's own "special" switches each tier turns on (README-UnionWaterfall11.md: they stay on once earned; Salem can flip them by hand). */
export const TIER_USER_COLUMN: Record<Exclude<ContributorTier, 'base'>, 'is_special_user' | 'is_special_special_user' | 'is_special_special_special_user'> = {
  blue10: 'is_special_user', purple25: 'is_special_special_user', gold100: 'is_special_special_special_user',
};
export const TIER_NAME: Record<ContributorTier, string> = { base: 'Member', blue10: 'Special (10+ this week)', purple25: 'Special-Special (25+ this week)', gold100: 'Special-Special-Special (100+ this week)' };

export type BusinessTier = 'free' | 'high' | 'high_high' | 'high_high_high';
/** Salem's business tiers. Prices are in unionDollars (cents). These numbers can change later; change them here only. */
export const BUSINESS_TIERS: Record<BusinessTier, { name: string; priceCents: number; per: 'month' | 'week' | 'day' | null; posts: number; postsPer: 'month' | 'week'; featured: boolean; column: string | null }> = {
  free: { name: 'Business', priceCents: 0, per: null, posts: 10, postsPer: 'month', featured: false, column: 'is_business_user' },
  // W.009 (Salem, 2027-01-01): High $20 a day, High-High $100 a week, High-High-High $200 a month (~~High $20/month, High-High-High $100/day~~).
  // Each is a one-time purchase for that time (no WooCommerce subscription plugin); buying again adds the same time on.
  // W.010 (Salem, 2027-01-01 01:42 UTC): 25 posts for the next month (each High posting stays up 7 days at most), 50 a week, 100 a week
  // (~~25 a month, 25 a week, 25 a week~~). Every paid rank: a purple check by the name, Resumés and umiMail to people; High-High and up also
  // AI agents' tiles; High-High-High also the 5th, 15th, 25th … places (at least 100 a day, with up to 30 days of catch-up per payment).
  high: { name: 'High Business', priceCents: 2000, per: 'day', posts: 25, postsPer: 'month', featured: false, column: 'is_high_business_user' },
  high_high: { name: 'High-High Business', priceCents: 10000, per: 'week', posts: 50, postsPer: 'week', featured: false, column: 'is_high_high_business_user' },
  high_high_high: { name: 'High-High-High Business', priceCents: 20000, per: 'month', posts: 100, postsPer: 'week', featured: true, column: 'is_high_high_high_business_user' },
};
/** W.010: a High Business posting stays up 7 days at most, then it comes down by itself. */
export const HIGH_POST_DAYS = 7;
/** W.012 (Salem, Jan 1 2027): a photo dump = up to 10 pictures shared at once; each is its own tile with no other fields, up 7 days. */
export const PHOTO_DUMP_MAX = 10;
export const PHOTO_DUMP_DAYS = 7;
/** W.010: High-High-High's catch-up: showings it missed carry over to the next days, for at most 30 days after its payment ends. */
export const FEATURED_OVERFLOW_DAYS = 30;
export const BUSINESS_POSTS_PER_TITLE_PER_YEAR = 10; // "once 10 for a certain job is reached; no more for one year"
export const FEATURED_SHOWINGS_PER_DAY = 100;        // High-High-High (W.009: $200/month; was $100/day): "showing up … for atleast 100times"
export const PERIOD_MS = { day: 86_400_000, week: 7 * 86_400_000, month: 30 * 86_400_000 } as const;

/** "Sr. Project Manager!!" and "senior project manager" are one job title for the 10-a-year rule. */
export function jobTitleKey(title: unknown): string {
  return String(title ?? '').toLowerCase().replace(/\b(sr|snr)\b\.?/g, 'senior').replace(/\b(jr)\b\.?/g, 'junior').replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 80);
}

// ---------------------------------------------------------------- limits
export const POSTS_PER_WINDOW = 100;    // logged-in members: up to 100 jobs and links per 3 hours
export const APPLIES_PER_WINDOW = 100;  // logged-in members: up to 100 applies per 3 hours
export const LIMIT_WINDOW_MS = 3 * 3_600_000;
export const TOP3_SHOWINGS_PER_DAY = 10; // 25+ contributors: in the top 3 at least 10 times a day
export const TOP3_SHOWINGS_PER_WEEK = 70; // … at most 70 a week
export const GOLD_SHOWINGS_PER_DAY = 25; // 100+ contributors: the 5th, 15th, 25th … place, at least 25 times a day (all of them together)
export const VIEWS_SHOWN_FROM = 11;     // "only starts to show how many people looked at their tile when it goes over 10"
export const CLICKS_SHOWN_FROM = 1;     // "only shows how many people clicked it starting at 1+"

// ---------------------------------------------------------------- the grids' order
/** A small seeded random number source, so one viewer's endless scroll keeps the same order page after page. */
export function seededRandom(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i += 1) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}
export function shuffled<T>(items: T[], random: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i -= 1) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

export type WorkerCard = { id: number; tier: ContributorTier; isAi: boolean; todayTop3: number; weekTop3: number; owedFromYesterday: number };

/**
 * "Looking for Workers": blocks of 10. Places 1–3 = members with 10+ contributions this week (the 25+ members who still owe showings go
 * first: yesterday's shortfall, then today's 10, never past 70 a week); places 4–10 = everyone else at random; place 5 of every block
 * (5th, 15th, 25th …) = a 100+ member when there is one (100+ members go in the top 3 only after every 10+ and 25+ member). People always come before AI agents. Each person shows once per pass; after
 * everyone has shown, a new pass starts in a new random order, so the scroll never ends.
 */
export function orderWorkers(cards: WorkerCard[], seed: string, length: number): number[] {
  const random = seededRandom(seed);
  const people = cards.filter(c => !c.isAi);
  const agents = shuffled(cards.filter(c => c.isAi), random);
  if (!cards.length) return [];
  const out: number[] = [];
  let pass = 0;
  while (out.length < length && pass < 50) {
    pass += 1;
    // 100+ members have their own place (the 5th, 15th …), so the top-3 quota is for 25+ members; 100+ members fill the top 3 only last.
    const owes = (c: WorkerCard) => c.tier === 'purple25' ? (c.weekTop3 < TOP3_SHOWINGS_PER_WEEK ? c.owedFromYesterday + Math.max(0, TOP3_SHOWINGS_PER_DAY - c.todayTop3) : 0) : 0;
    const top = [
      ...shuffled(people.filter(c => owes(c) > 0), random).sort((a, b) => b.owedFromYesterday - a.owedFromYesterday || owes(b) - owes(a)),
      ...shuffled(people.filter(c => (c.tier === 'blue10' || c.tier === 'purple25') && owes(c) === 0), random),
      ...shuffled(people.filter(c => c.tier === 'gold100'), random),
    ];
    const gold = shuffled(people.filter(c => c.tier === 'gold100'), random);
    const used = new Set<number>();
    const rest = shuffled(people, random);
    const take = (list: WorkerCard[]) => { const next = list.find(c => !used.has(c.id)); if (next) used.add(next.id); return next; };
    const passLength = people.length;
    let block = 0;
    while (used.size < passLength && out.length < length) {
      for (let slot = 0; slot < 10 && used.size < passLength && out.length < length; slot += 1) {
        const pick = slot < 3 ? (take(top) || take(rest)) : slot === 4 ? (take(gold) || take(rest)) : take(rest);
        if (pick) out.push(pick.id);
      }
      block += 1;
      if (block > 100000) break;
    }
    for (const agent of agents) { if (out.length >= length) break; out.push(agent.id); }
  }
  return out;
}

export type JobCard = { id: number; isAi: boolean; featured: boolean; createdAt: string; featuredToday: number; owed?: number };

/**
 * "Looking for Work": jobs posted by people first (newest first), then jobs posted by AI agents (Salem: "ppl always get top priority over
 * ai"). The 5th, 15th, 25th … places go to High-High-High businesses' postings, the ones shown least today first, again and again.
 */
export function orderJobs(cards: JobCard[], length: number): number[] {
  const byNewest = (a: JobCard, b: JobCard) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.id - a.id);
  // W.010: the business owed the most showings (its catch-up) goes first, then the posting shown least today.
  const featured = cards.filter(c => c.featured).sort((a, b) => (b.owed || 0) - (a.owed || 0) || a.featuredToday - b.featuredToday || byNewest(a, b));
  const normal = [...cards.filter(c => !c.isAi).sort(byNewest), ...cards.filter(c => c.isAi).sort(byNewest)];
  const out: number[] = [];
  let f = 0;
  let n = 0;
  while (out.length < length && n < normal.length) {
    if (featured.length && (out.length + 1) % 10 === 5) { out.push(featured[f % featured.length].id); f += 1; continue; }
    out.push(normal[n++].id);
  }
  return out;
}

// ---------------------------------------------------------------- text
export const cleanText = (value: unknown, max: number) => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f<>]/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, max);
/** A worker tile must never carry a name, an email, a phone number or a link (it is anonymous on purpose). */
export function scrubTileText(value: unknown, max: number): string {
  return cleanText(value, max)
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email removed]')
    .replace(/(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g, '[phone removed]')
    .replace(/\bhttps?:\/\/\S+|\bwww\.\S+/gi, '[link removed]');
}

// ================================================================ v5.01.09 SOOOSMALLPATCH (Salem, 2027-01-01): roles, wage multipliers, the Min
// Each member has up to three roles; each role is its own tile in "Looking for Workers". No database or network here.
export const ROLES_PER_MEMBER = 3;        // "each user can have a max of 3 Tiles that have different Roles"
export const NOTES_MAX_BULLETS = 7;       // "Notes (Max: 7 …)": a hard return starts a new bullet, a soft return stays in the bullet
export const NOTES_MAX_CHARS = 2400;      // "This 'Note' Can carry 2,400 Characters"
export const EXTRA_DEGREES_MAX = 7;       // "Allow users to add a max of 7 'Another Degrees'"
export const TRADES_MAX = 20;             // the number wheel for "How many Trades?"
export const MONTHS_MAX = 12 * 80;        // a role or trade of at most 80 years
export const LOOKING_DAYS = 30;           // the "Looking for Work?" switch keeps a member's tiles up for 30 days (open question: 30 or 7)
export const STREAK_KEEPS_LISTED_FROM = TIER_AT.blue10; // a sharing streak (10+ shares this week) keeps the tiles up past the 30 days
export const RESUME_MAX_BYTES = 5 * 1024 * 1024;
export const RESUME_EXTENSIONS = ['.pdf', '.jpg', '.jpeg', '.png', '.webp'];
export const AI_MAIL_TOKENS = 100;        // a business pays 100 unionTokens for each umiMail to an AI agent's tile
/** The lowest business tier that opens Resumés, the mail button and AI agents' tiles (Salem: "preferably high high business"). */
// W.010 (Salem): every paid rank opens Resumés and umiMail to people (~~'high_high'~~); AI agents' tiles need High-High or higher.
export const RESUME_MIN_TIER: BusinessTier = 'high';
export const AI_TILES_MIN_TIER: BusinessTier = 'high_high';
const TIER_RANK: Record<BusinessTier, number> = { free: 0, high: 1, high_high: 2, high_high_high: 3 };
export const tierAtLeast = (tier: BusinessTier, min: BusinessTier = RESUME_MIN_TIER) => TIER_RANK[tier] >= TIER_RANK[min];

export type DegreeLevel = 'associates' | 'bachelors' | 'masters' | 'phd' | 'phdplus';
export const DEGREE_LEVELS: DegreeLevel[] = ['associates', 'bachelors', 'masters', 'phd', 'phdplus'];
export const DEGREE_NAME: Record<DegreeLevel, string> = { associates: 'Associates', bachelors: 'Bachelors', masters: 'Masters', phd: 'PhD', phdplus: 'PhD+' };
/** The Min's multiplier for the top degree (Salem: Associate 1.5x, Bachelors 3x, Masters 4x, PhD 5x, PhD+ 6x) and a trade's (2x). */
export const DEGREE_MULTIPLIER: Record<DegreeLevel, number> = { associates: 1.5, bachelors: 3, masters: 4, phd: 5, phdplus: 6 };
export const TRADE_MULTIPLIER = 2;
/** Each degree after the first adds 15% times its rank (Associates 15%, Bachelors 30%, Masters 45%, PhD 60%, PhD+ 75%). */
export const DEGREE_RANK: Record<DegreeLevel, number> = { associates: 1, bachelors: 2, masters: 3, phd: 4, phdplus: 5 };
export const EXTRA_DEGREE_PERCENT_PER_RANK = 15;
export const EXTRA_TRADE_PERCENT = 10;            // each trade after the first
export const EXPERIENCE_PERCENT = 5;              // every full 50 months in the role
export const EXPERIENCE_MONTHS_STEP = 50;

export type Trade = { name: string; months: number };
export type Degree = { level: DegreeLevel; field: string };
// W.011 (Salem J): each role also says where the member wants to work and how (Remote, Hybrid and/or On-Scene; none, one or all three).
export type WorkMode = 'remote' | 'hybrid' | 'onscene';
export const WORK_MODES: WorkMode[] = ['remote', 'hybrid', 'onscene'];
export const WORK_MODE_NAME: Record<WorkMode, string> = { remote: 'Remote', hybrid: 'Hybrid', onscene: 'On-Scene' };
export type RoleInput = { role: string; months: number; notes: string[]; trades: Trade[]; degrees: Degree[]; mainLanguage: string; multilingual: boolean; languages: string;
  desiredLocation: string; workModes: WorkMode[] };

const monthsOf = (years: unknown, months: unknown) => Math.max(0, Math.min(MONTHS_MAX, Math.round((Number(years) || 0) * 12 + (Number(months) || 0))));
export { monthsOf as roleMonths };
export const showMonths = (months: number) => {
  const y = Math.floor(months / 12); const m = months % 12;
  return [y ? `${y} yr${y === 1 ? '' : 's'}` : '', m ? `${m} mo` : ''].filter(Boolean).join(' ') || '0 mo';
};

/** Notes: up to 7 bullets (a bullet may hold soft line breaks), 2,400 characters in all; emails, phone numbers and links are removed. */
export function cleanNotes(value: unknown): string[] {
  const list = Array.isArray(value) ? value : String(value ?? '').split(/\n{2,}|\r\n\r\n/);
  const out: string[] = [];
  let left = NOTES_MAX_CHARS;
  for (const raw of list) {
    if (out.length >= NOTES_MAX_BULLETS || left <= 0) break;
    const text = scrubTileText(String(raw ?? '').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n'), left).replace(/^\s+|\s+$/g, '');
    if (!text) continue;
    out.push(text);
    left -= text.length;
  }
  return out;
}

/** Reads one role from the browser (years + months, notes, trades, degrees, languages), cleaned and capped. */
export function cleanRole(input: any): RoleInput {
  const trades = (Array.isArray(input?.trades) ? input.trades : []).slice(0, TRADES_MAX)
    .map((t: any) => ({ name: scrubTileText(t?.name, 80), months: monthsOf(t?.years, t?.months) }))
    .filter((t: Trade) => t.name);
  const degrees = (Array.isArray(input?.degrees) ? input.degrees : []).slice(0, 1 + EXTRA_DEGREES_MAX)
    .filter((d: any) => DEGREE_LEVELS.includes(d?.level))
    .map((d: any) => ({ level: d.level as DegreeLevel, field: scrubTileText(d?.field, 100) }));
  return {
    role: scrubTileText(input?.role, 80),
    months: monthsOf(input?.years, input?.months),
    notes: cleanNotes(input?.notes),
    trades,
    degrees,
    mainLanguage: scrubTileText(input?.mainLanguage ?? 'English', 40) || 'English',
    multilingual: !!input?.multilingual,
    languages: input?.multilingual ? scrubTileText(input?.languages, 160) : '',
    desiredLocation: scrubTileText(input?.desiredLocation, 80), // "Town/City/State": emails, phones and links removed
    workModes: WORK_MODES.filter(m => Array.isArray(input?.workModes) && input.workModes.includes(m)),
  };
}

export type MinBase = { hourlyCents: number; yearlyCents: number };
export const MIN_BASE_DEFAULT: MinBase = { hourlyCents: PAY_FLOOR_HOURLY_CENTS, yearlyCents: PAY_FLOOR_YEARLY_CENTS };

/**
 * The "Min" on a tile: the base ($30.22/hr and/or $62,500/yr; user id 1 can change both) times the highest of the trade (2x) and degree
 * multipliers, then the extra percentages added once at the end: +10% for each trade after the first, +15% × rank for each degree after
 * the top one, +5% for every full 50 months in the role. Example: Bachelors and 100 months = base × 3 × 1.10.
 */
export function roleMinimum(role: Pick<RoleInput, 'months' | 'trades' | 'degrees'>, base: MinBase = MIN_BASE_DEFAULT) {
  const degrees = [...role.degrees].sort((a, b) => DEGREE_MULTIPLIER[b.level] - DEGREE_MULTIPLIER[a.level]);
  const top = degrees[0] ? DEGREE_MULTIPLIER[degrees[0].level] : 1;
  const multiplier = Math.max(1, top, role.trades.length ? TRADE_MULTIPLIER : 1);
  const extraTrades = Math.max(0, role.trades.length - 1) * EXTRA_TRADE_PERCENT;
  const extraDegrees = degrees.slice(1).reduce((sum, d) => sum + DEGREE_RANK[d.level] * EXTRA_DEGREE_PERCENT_PER_RANK, 0);
  const experience = Math.floor(Math.max(0, role.months) / EXPERIENCE_MONTHS_STEP) * EXPERIENCE_PERCENT;
  const percent = extraTrades + extraDegrees + experience;
  const factor = multiplier * (1 + percent / 100);
  const hourlyCents = Math.round(base.hourlyCents * factor);
  const yearlyCents = Math.round(base.yearlyCents * factor);
  return { multiplier, percent, factor, hourlyCents, yearlyCents, text: `${showMoney(hourlyCents)}/hr and/or ${showMoney(yearlyCents)}+` };
}

/** The right side of a tile: one line per wage multiplier the member ticked (trades, degrees, languages). */
export function multiplierLines(role: Pick<RoleInput, 'trades' | 'degrees' | 'mainLanguage' | 'multilingual' | 'languages'> & Partial<Pick<RoleInput, 'desiredLocation' | 'workModes'>>): string[] {
  const lines: string[] = [];
  for (const t of role.trades) lines.push(`Trade: ${t.name}${t.months ? ` (${showMonths(t.months)})` : ''}`);
  for (const d of role.degrees) lines.push(`${DEGREE_NAME[d.level]}${d.field ? `: ${d.field}` : ''}`);
  // W.011 (Salem J): below the degrees, where they want to work, then how ("it shows up below Location")
  if (role.desiredLocation) lines.push(`Location: ${role.desiredLocation}`);
  if (role.workModes?.length) lines.push(`Looking for: ${role.workModes.map(m => WORK_MODE_NAME[m]).join(' · ')}`);
  if (role.mainLanguage && role.mainLanguage.toLowerCase() !== 'english') lines.push(`Main language: ${role.mainLanguage}`);
  if (role.multilingual && role.languages) lines.push(`Multilingual: ${role.languages}`);
  return lines;
}

/** Whether a member's tiles show in "Looking for Workers": the switch is on and either its 30 days are running or a streak keeps them up. */
export const listedNow = (profile: { looking?: number | null; looking_until?: string | null }, weekShares: number, nowMs = Date.now()) =>
  !!profile.looking && ((!!profile.looking_until && Date.parse(profile.looking_until) > nowMs) || weekShares >= STREAK_KEEPS_LISTED_FROM);

/** The first bytes of a Resumé must match its ending (a renamed program is refused). */
export function resumeKind(name: unknown, head: Buffer): 'pdf' | 'picture' | null {
  const ext = String(name ?? '').toLowerCase().replace(/^.*(\.[a-z0-9]+)$/, '$1');
  if (!RESUME_EXTENSIONS.includes(ext)) return null;
  if (ext === '.pdf') return head.subarray(0, 5).toString('latin1') === '%PDF-' ? 'pdf' : null;
  return 'picture';
}

// ================================================================ W.010 (Salem, 2027-01-01 01:42 UTC): High-High-High's daily showings with catch-up
/**
 * One High-High-High payment: every paid day owes FEATURED_SHOWINGS_PER_DAY showings of the business's postings in the 5th, 15th, 25th … places.
 * What a day missed carries over to the next day; after the payment ends the business keeps its places only while showings are still owed,
 * and for FEATURED_OVERFLOW_DAYS days at most. Answers how many are owed now and whether its postings take the featured places now.
 */
export function featuredOwed(payments: { startsAt: string; endsAt: string }[], shown: number, nowMs = Date.now()) {
  const DAY = 86_400_000;
  let target = 0;
  let paidNow = false;
  let inOverflow = false;
  for (const p of payments) {
    const start = Date.parse(p.startsAt);
    const end = Date.parse(p.endsAt);
    if (!(start <= nowMs) || !(nowMs < end + FEATURED_OVERFLOW_DAYS * DAY)) continue;
    if (nowMs < end) paidNow = true; else inOverflow = true;
    const paidDays = Math.ceil((end - start) / DAY);
    const elapsed = Math.min(paidDays, Math.floor((nowMs - start) / DAY) + 1);
    target += elapsed * FEATURED_SHOWINGS_PER_DAY;
  }
  const owed = Math.max(0, target - Math.max(0, shown));
  return { owed, featured: paidNow || (inOverflow && owed > 0) };
}
