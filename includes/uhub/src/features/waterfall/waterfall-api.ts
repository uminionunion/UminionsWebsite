// README-UnionWaterfall11.md (V5.01.01): the browser side of UnionWaterfall#11. The server (uhub-api/server/waterfall.ts) decides everything;
// these are only its answers' shapes and one fetch helper.
export type Job = {
  id: number; kind: 'link' | 'picture' | 'business'; source: string; sourceName: string; colour: string; textColour: string;
  url: string | null; picture: string | null; pictureOriginal: string | null; title: string | null; company: string | null; location: string | null;
  companyWebsite: string | null; description: string | null; pay: string; postedByAi: boolean; underReview: boolean; createdAt: string;
  example: boolean; exampleNote: string | null; featured: boolean; applied: boolean; mine: boolean; applyInside: boolean; knownSite: boolean;
  business: { name: string; location: string; website: string; logo_url: string | null; background_url: string | null; verified: boolean; tier: string; tierName: string; example: boolean; paid?: boolean } | null;
};
export type Experience = { role: string; years: number; where: string; notes: string };
export type ContributorTier = 'base' | 'blue10' | 'purple25' | 'gold100';
// v5.01.09 (SOOOSMALLPATCH): a tile is one role (a member has up to 3). Role top left, Notes under it, the Min and the wage multipliers on the right.
export type Worker = { id: number; profileId: number; code: string; role: string; months: number; monthsText: string; notes: string[]; min: string; multipliers: string[];
  tier: ContributorTier; tierName: string; isAi: boolean; example: boolean; mine: boolean; hasResume: boolean; canResume: boolean; canMail: boolean; canAiMail: boolean };
export type DegreeLevel = 'associates' | 'bachelors' | 'masters' | 'phd' | 'phdplus';
export const DEGREES: [DegreeLevel, string][] = [['associates', 'Associates'], ['bachelors', 'Bachelors'], ['masters', 'Masters'], ['phd', 'PhD'], ['phdplus', 'PhD+']];
export type RoleForm = { id?: number; role: string; years: number; months: number; notes: string[]; trades: { name: string; years: number; months: number }[];
  degrees: { level: DegreeLevel; field: string }[]; mainLanguage: string; multilingual: boolean; languages: string; hasResume?: boolean; resumeKind?: string | null; min?: string;
  notesText: string; desiredLocation: string; workModes: ('remote' | 'hybrid' | 'onscene')[] }; // W.011
export type SavedRole = { id: number; position: number; role: string; months: number; notes: string[]; trades: { name: string; months: number }[]; degrees: { level: DegreeLevel; field: string }[];
  mainLanguage: string; multilingual: boolean; languages: string; hasResume: boolean; resumeKind: string | null; min: string; multipliers: string[];
  desiredLocation: string; workModes: ('remote' | 'hybrid' | 'onscene')[] }; // W.011
export type Me = {
  profile: { id: number; code: string; isAi: boolean; looking: boolean; lookingUntil: string | null; listed: boolean; streakKeepsListed: boolean } | null;
  roles: SavedRole[]; maxRoles: number; lookingDays: number; minBase: { hourlyCents: number; yearlyCents: number }; access: boolean; aiAccess: boolean; resumeTier: string; aiMailTokens: number; unionTokens: number;
  contributionsThisWeek: number; tier: ContributorTier; tierName: string; postsLeft: number; appliesLeft: number;
  business: null | { name: string; location: string; website: string; logo_url: string | null; background_url: string | null; verified: boolean; tier: string; tierName: string;
    status: 'waiting' | 'verified' | 'refused'; tierUntil: string | null; allowance: { tier: string; allowed: number; per: string; used: number; left: number } };
  ban: null | { kind: string; until: string | null; text: string }; paidTiersOpen: boolean; floor: string; threadsWithNews: number; hideShares: boolean;
  tiers: Record<string, { name: string; priceCents: number; per: string | null; posts: number; postsPer: string; featured: boolean }>;
  mine: { id: number; kind: string; title: string | null; company: string | null; status: string; reason: string | null; url_host: string | null; pay_text: string | null; created_at: string; views: number; clicks: number; applies: number }[];
};
export type Info = { title: string; intro: string; goal: string; note: string; floor: string; examples: boolean };

export async function call<T = any>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { credentials: 'include', ...init });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(body.error || 'Something went wrong. Please try again.'), body, { status: response.status });
  return body as T;
}
export const postJson = <T = any>(url: string, data?: unknown) => call<T>(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data ?? {}) });
export const putJson = <T = any>(url: string, data?: unknown) => call<T>(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data ?? {}) });

/** A random key this browser keeps, so a logged-out visitor's tile views count once a day (never tied to anything else). */
export function viewerKey(): string {
  try {
    let key = localStorage.getItem('uhub-waterfall-viewer') || '';
    if (!/^[A-Za-z0-9-]{8,40}$/.test(key)) { key = `v-${Math.random().toString(36).slice(2, 12)}${Date.now().toString(36)}`; localStorage.setItem('uhub-waterfall-viewer', key); }
    return key;
  } catch { return ''; }
}
/** The seed that keeps one visit's endless scroll in the same random order (a new one each time the window opens). */
export const newSeed = () => `s${Math.random().toString(36).slice(2, 10)}`;

/** Tile colours per tier (Salem): black/white/gray with gold accents; 10+ light blue and white; 25+ light-to-dark purple; 100+ light gold. */
export const TIER_LOOK: Record<ContributorTier, { background: string; border: string; text: string; accent: string; label: string }> = {
  base: { background: 'linear-gradient(160deg, #0a0a0a 0%, #262626 55%, #525252 100%)', border: '#d4af37', text: '#f5f5f5', accent: '#d4af37', label: '' },
  blue10: { background: 'linear-gradient(160deg, #ffffff 0%, #e0f2fe 45%, #7dd3fc 100%)', border: '#38bdf8', text: '#0c4a6e', accent: '#0284c7', label: '10+' },
  purple25: { background: 'linear-gradient(160deg, #e9d5ff 0%, #a855f7 50%, #4c1d95 100%)', border: '#c084fc', text: '#ffffff', accent: '#f5d0fe', label: '25+' },
  gold100: { background: 'linear-gradient(160deg, #fef9c3 0%, #fde68a 45%, #eab308 100%)', border: '#ca8a04', text: '#422006', accent: '#a16207', label: '100+' },
};
/** Business cards without their own picture: light green to green, like the bumblebee's background (Salem). */
export const BUSINESS_BACKGROUND = 'linear-gradient(45deg, #14532d 0%, #15803d 25%, #4ade80 50%, #bbf7d0 60%, #22c55e 80%, #166534 100%)';
