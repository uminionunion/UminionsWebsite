// README 22.082 (Salem 2026-12-30, V4.01.10 MiiiiniPatch): unionTokens for umiRO, bought on uminion and spent in the game.
//
//   "I went ahead and added into woocommerce: 1 -UnionToken / 5 -UnionToken / 10 -UnionToken / 25 -UnionToken / 100 -UnionToken. lets make
//    sure our website (uminion) recognizes these unionTokens (and places them from woocommerce as products in our UnionArena#25 store."
//   "when they pay; and our database confirmed they paid; then the database can release such unionTokens into their uminion user's inventory
//    (like where the pixelTickets go). and when there's X amount unionTokens there? they show up in RO as they have X amount of unionTokens."
//   "the unionToken they had, gets spent, got logged it got spent; user acquires item; logs show user acquired item; umiMail sends them and
//    user id 1 admin that purchases went through; and the unionTokens go to the uminionUnionTokenWallet. all people who buy anything with
//    unionTokens; end up going to the uminionUnionTokenWallet that only user id 1 can see from the admin hub when logged in. There is also
//    logs for how many people tried to purchase, purchased, if it went through and or if it failed and where or why."
//   "lets make sure that the code allows unionDollars to turn into unionTokens (for this umiRO game). but unionTokens can never turn into
//    unionDollars."
//
// How it fits together:
//   1. Buying: store/catalog.ts knows a pack by its WooCommerce name (UNIONTOKEN_NAME, "5 -UnionToken" = 5). GET /api/uniontokens/packs lists
//      the packs; the UnionArena#25 store shows them (QuadrantsModal.tsx) and the umiRO window opens one in the checkout side panel when a
//      player is short (UmiroGame.tsx, the next pack size up: packFor). When WooCommerce says the order is paid, store/orders.ts adds the
//      tokens to the buyer's inventory (inventory.ts, kind 'uniontokens', only for a paid order line) and writes UnionTokenLog 'paid'.
//   2. Seeing them in the game: the umiRO portal asks GET /api/uniontokens (with the player's own login, while they have the game open) and
//      writes the number into each world's umiro_web_tokens, where the NPCs read it (umiro/rathena/npc/umiro_tokens.txt F_UmiTokens).
//   3. Spending: an NPC (character slot, Union Mirror) or the creation screen (the Ghost race) asks the portal, and the portal asks
//      POST /api/uniontokens/umiro-spend as the player: spendUnionTokens takes the tokens from the inventory and puts them in the
//      uminionUnionTokenWallet in ONE transaction, logs it, and umiMails the player and user id 1. Tokens the game itself held (item 1500001,
//      from the unionDollar exchange) are reported the same way (source 'game': nothing is taken here, they were taken in the game), and a
//      player who didn't have enough is logged too (result 'short', with what they needed and the pack offered).
//   4. unionDollars → unionTokens: store/union-dollars.ts spendOnUnionTokens (the exchange with Salem / the Union Token Exchanger in the game,
//      switched off until Salem says so). Nothing turns unionTokens into unionDollars: this file never writes WalletLedger or UnionDollarLog,
//      and uhub-api/tests/union-tokens.test.mjs checks that it stays that way.
import { Router, Request, Response, NextFunction } from 'express';
import { sql } from 'kysely';
import { db } from './db.js';
import { requireAuth } from './auth-middleware.js';
import { makeRateLimiter } from './request-guards.js';
import { addInventoryItemIn } from './inventory.js';
import { sendSystemNotice } from './store/store-mail.js';
import { UNIONTOKEN_STORE } from './store/catalog.js';

export const ADMIN_ID = 1;
export const WALLET_NAME = 'uminionUnionTokenWallet';
export const UMIRO_WORLD_NAMES: Record<string, string> = { salem: "Salem's Server", loki: "Loki's Server", odin: "Athena's Server", odinre: "Athena's Server", aro: "aRO", scholah: "ScholahRO" }; // aRO, ScholahRO: copies of Salem's Server (2026-12-31)
export const MAX_SPEND = 10_000;
const KEY = /^[A-Za-z0-9_.:-]{6,80}$/;
const plain = (text: unknown, max: number) => String(text ?? '').replace(/[^\x20-\x7e]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const worldOf = (value: unknown) => (typeof value === 'string' && value in UMIRO_WORLD_NAMES ? value : null);

export type TokenLog = { userId: number | null; world?: string | null; what: string; tokens: number; source: string; result: string; reason?: string | null; ref?: string | null; balanceAfter?: number | null };
/** One row in UnionTokenLog (never throws: the purchase itself stands on its own tables). A ref is written once. */
export async function logUnionTokens(row: TokenLog, trx: any = db): Promise<void> {
  try {
    await trx.insertInto('UnionTokenLog').values({
      user_id: row.userId, world: row.world ?? null, what: plain(row.what, 200) || 'unionTokens', tokens: Math.trunc(Number(row.tokens) || 0), source: plain(row.source, 40),
      result: plain(row.result, 20), reason: row.reason ? plain(row.reason, 300) : null, ref: row.ref ? String(row.ref).slice(0, 200) : null,
      balance_after: Number.isInteger(row.balanceAfter) ? row.balanceAfter : null,
    }).onConflict((oc: any) => oc.doNothing()).execute();
  } catch (error) { console.warn('[UNIONTOKENS] log row not written:', (error as Error).message); }
}

/** How many unionTokens a member has in their uminion inventory. */
export async function unionTokenBalance(userId: number, trx: any = db): Promise<number> {
  const row = await trx.selectFrom('UserInventoryItems').select('quantity').where('user_id', '=', userId).where('kind', '=', 'uniontokens').where('item_key', '=', 'uniontokens').executeTakeFirst();
  return Math.max(0, Number(row?.quantity || 0));
}

/** The packs for sale (WooCommerce products named "N -UnionToken" that can be bought), smallest first. */
export async function unionTokenPacks() {
  const rows = await db.selectFrom('WooProducts').select(['wc_id', 'name', 'price', 'uniontokens', 'permalink', 'image_url'])
    .where('uniontokens', '>', 0).where('purchasable', '=', 1).where('status', '=', 'publish').where('missing_since', 'is', null)
    .where(eb => eb.or([eb('stock_status', 'is', null), eb('stock_status', '!=', 'outofstock')]))
    .orderBy('uniontokens').orderBy('wc_id').execute();
  const seen = new Set<number>();
  return rows.filter(r => (seen.has(Number(r.uniontokens)) ? false : (seen.add(Number(r.uniontokens)), true)))
    .map(r => ({ wc_id: r.wc_id, name: r.name, price: r.price, tokens: Number(r.uniontokens), permalink: r.permalink, image_url: r.image_url }));
}

/** Salem: "if it costs 3? itd offer 5. if it costs 8? itd offer 10. if it costs 21? itd offer 25. if it costs 90? itd offer 100". The
 *  smallest pack that covers what is missing, or the biggest pack when none does (they can buy it more than once). */
export function packFor<T extends { tokens: number }>(packs: T[], missing: number): T | null {
  const sorted = [...packs].sort((a, b) => a.tokens - b.tokens);
  if (!sorted.length) return null;
  return sorted.find(p => p.tokens >= missing) || sorted[sorted.length - 1];
}
/** How many of that pack cover what is missing (1 unless what is missing is more than the biggest pack). */
export const packQuantity = (pack: { tokens: number }, missing: number) => Math.max(1, Math.min(99, Math.ceil(missing / Math.max(1, pack.tokens))));

export type SpendBody = { tokens?: unknown; what?: unknown; world?: unknown; request_key?: unknown; character?: unknown; source?: unknown; have?: unknown };
export type SpendResult = { status: number; result: 'paid' | 'again' | 'refused' | 'short' | 'logged'; balance: number; error?: string; pack?: any; quantity?: number; missing?: number };

/**
 * A umiRO purchase with unionTokens. source 'website' (default): takes `tokens` from the member's inventory into the uminionUnionTokenWallet,
 * in one transaction, once per request_key. source 'game': tokens the game already took (item 1500001) are recorded the same way (nothing
 * taken here). source 'short': the player didn't have enough (logged, and the pack to offer is answered).
 */
export async function spendUnionTokens(userId: number, body: SpendBody): Promise<SpendResult> {
  const tokens = Number(body.tokens);
  const world = worldOf(body.world);
  const key = String(body.request_key || '').trim();
  const what = plain(body.what, 120);
  const character = plain(body.character, 30);
  const source = body.source === 'game' ? 'game' : body.source === 'short' ? 'short' : 'website';
  const balanceNow = await unionTokenBalance(userId);
  if (!Number.isInteger(tokens) || tokens < 1 || tokens > MAX_SPEND || !world || !KEY.test(key) || !what) {
    await logUnionTokens({ userId, world, what: what || 'umiRO purchase', tokens: Number.isInteger(tokens) ? tokens : 0, source: `umiro-${source}`, result: 'failed', reason: 'The game sent a purchase this website could not read.' });
    return { status: 400, result: 'refused', balance: balanceNow, error: 'That purchase could not be read. Nothing was taken.' };
  }
  const worldName = UMIRO_WORLD_NAMES[world];
  const ref = `umiro:${userId}:${world}:${key}`;
  const where = `${worldName}${character ? `, ${character}` : ''}`;
  if (source === 'short') {
    const have = Math.max(0, Math.trunc(Number(body.have) || 0));
    const missing = Math.max(1, tokens - have);
    const pack = packFor(await unionTokenPacks(), missing);
    await logUnionTokens({ userId, world, what, tokens, source: 'umiro-short', result: 'short', ref,
      reason: `Needed ${tokens}, had ${have} (${where}).${pack ? ` Offered the ${pack.tokens}-token pack${packQuantity(pack, missing) > 1 ? ` × ${packQuantity(pack, missing)}` : ''}.` : ' No unionToken pack is for sale right now.'}`, balanceAfter: balanceNow });
    return { status: 200, result: 'short', balance: balanceNow, pack, quantity: pack ? packQuantity(pack, missing) : 0, missing };
  }
  const done = await db.selectFrom('UminionUnionTokenWallet').select(['tokens', 'from_user_id']).where('ref', '=', ref).executeTakeFirst();
  if (done) return { status: 200, result: 'again', balance: balanceNow };
  let problem = '';
  let balance = balanceNow;
  await db.transaction().execute(async trx => {
    if (source === 'website') {
      const have = await unionTokenBalance(userId, trx);
      if (have < tokens) { problem = `That costs ${tokens} unionToken${tokens === 1 ? '' : 's'} and you have ${have} on uminion.`; balance = have; return; }
      const taken = await addInventoryItemIn(trx, userId, { kind: 'uniontokens', delta: -tokens, ref: `spend:${ref}`, reason: `umiRO: ${what} (${where})`, source: 'umiro' });
      if (taken !== -tokens) throw new Error('the tokens changed just now');
      balance = have - tokens;
    }
    await trx.insertInto('UminionUnionTokenWallet').values({ tokens, from_user_id: userId, world, what: `${what}${character ? ` for ${character}` : ''}`.slice(0, 200), source: source === 'game' ? 'umiro-game' : 'umiro-website', ref }).execute();
    await logUnionTokens({ userId, world, what: `${what}${character ? ` for ${character}` : ''}`, tokens, source: source === 'game' ? 'umiro-game' : 'umiro-website', result: 'paid', ref,
      reason: source === 'game' ? `Paid with Union Tokens held in the game on ${worldName}.` : null, balanceAfter: balance }, trx);
  }).catch(error => { problem = problem || `Nothing was taken: ${(error as Error).message}.`; });
  if (problem) {
    await logUnionTokens({ userId, world, what, tokens, source: `umiro-${source}`, result: source === 'website' && /you have/.test(problem) ? 'refused' : 'failed', reason: `${problem} (${where})`, balanceAfter: balance });
    return { status: 409, result: 'refused', balance, error: problem };
  }
  const user = await db.selectFrom('users').select('username').where('id', '=', userId).executeTakeFirst().catch(() => undefined);
  const paidWith = source === 'game' ? `${tokens} Union Token${tokens === 1 ? '' : 's'} you held in the game` : `${tokens} unionToken${tokens === 1 ? '' : 's'} from your uminion inventory`;
  await sendSystemNotice([userId], `umiRO purchase: ${what}`, `Your purchase went through on umiRO's ${worldName}${character ? ` for your character ${character}` : ''}: ${what}, paid with ${paidWith}.${source === 'website' ? ` You have ${balance} unionToken${balance === 1 ? '' : 's'} left.` : ''}`, null, true, true,
    { kind: 'uniontokens-spend', amounts: { tokens, balance, world, what, source } }).catch(() => { /* the purchase stands; the notice is a courtesy */ });
  if (userId !== ADMIN_ID) {
    await sendSystemNotice([ADMIN_ID], `umiRO purchase: ${tokens} unionToken${tokens === 1 ? '' : 's'} from ${user?.username || `user ${userId}`}`, `${user?.username || `User ${userId}`} bought "${what}" on ${where} with ${tokens} ${source === 'game' ? 'in-game Union Token' : 'unionToken'}${tokens === 1 ? '' : 's'}. They went to the ${WALLET_NAME} (Admin Hub → Store → unionTokens).`, null, true, true,
      { kind: 'uniontokens-spend-admin', amounts: { tokens, world, what, source, user: userId } }).catch(() => {});
  }
  return { status: 201, result: 'paid', balance };
}

/** User id 1's view: the uminionUnionTokenWallet and the log, with counts of who tried, bought, and what failed and why. */
export async function walletReport(limit = 300) {
  const total = await db.selectFrom('UminionUnionTokenWallet').select([sql<number>`coalesce(sum(tokens), 0)`.as('tokens'), sql<number>`count(*)`.as('purchases')]).executeTakeFirst();
  const bySource = await db.selectFrom('UminionUnionTokenWallet').select(['source', sql<number>`coalesce(sum(tokens), 0)`.as('tokens'), sql<number>`count(*)`.as('purchases')]).groupBy('source').execute();
  const counts = await db.selectFrom('UnionTokenLog').select(['source', 'result', sql<number>`count(*)`.as('n'), sql<number>`count(distinct user_id)`.as('people')]).groupBy('source').groupBy('result').execute();
  const people = await db.selectFrom('UnionTokenLog').select(sql<number>`count(distinct user_id)`.as('n')).where('source', 'like', 'umiro-%').executeTakeFirst();
  const bought = await db.selectFrom('UnionTokenLog').select([sql<number>`coalesce(sum(tokens), 0)`.as('tokens'), sql<number>`count(distinct user_id)`.as('people')]).where('source', '=', 'woocommerce').where('result', '=', 'paid').executeTakeFirst();
  const held = await db.selectFrom('UserInventoryItems').select(sql<number>`coalesce(sum(quantity), 0)`.as('n')).where('kind', '=', 'uniontokens').executeTakeFirst();
  const log = await db.selectFrom('UnionTokenLog as l').leftJoin('users as u', 'u.id', 'l.user_id')
    .select(['l.id', 'l.created_at', 'l.user_id', 'u.username', 'l.world', 'l.what', 'l.tokens', 'l.source', 'l.result', 'l.reason', 'l.balance_after'])
    .orderBy('l.id', 'desc').limit(Math.max(1, Math.min(1000, limit))).execute();
  return {
    name: WALLET_NAME, store: UNIONTOKEN_STORE,
    wallet: { tokens: Number(total?.tokens || 0), purchases: Number(total?.purchases || 0), bySource: bySource.map(r => ({ source: r.source, tokens: Number(r.tokens), purchases: Number(r.purchases) })) },
    bought: { tokens: Number(bought?.tokens || 0), people: Number(bought?.people || 0) },
    heldByMembers: Number(held?.n || 0),
    triedPeople: Number(people?.n || 0),
    counts: counts.map(c => ({ source: c.source, result: c.result, count: Number(c.n), people: Number(c.people) })),
    log: log.map(r => ({ ...r, tokens: Number(r.tokens) })),
  };
}

const spendLimiter = makeRateLimiter(120, 3600_000);
const userOne = (req: Request, res: Response, next: NextFunction) => {
  if (Number(req.user?.userId) === ADMIN_ID) return next();
  res.status(403).json({ error: 'Only user id 1 can see the uminionUnionTokenWallet.' });
};
export const unionTokensRouter = Router();
/** The packs for sale (public: names and prices only). */
unionTokensRouter.get('/api/uniontokens/packs', async (_req: Request, res: Response) => {
  try { res.set('Cache-Control', 'no-store').json({ store: UNIONTOKEN_STORE, packs: await unionTokenPacks() }); }
  catch (error) { console.error('[UNIONTOKENS] packs failed:', error); res.status(500).json({ error: 'The unionToken packs could not be read.' }); }
});
/** The member's own unionTokens (the umiRO portal asks this as the player while they play). */
unionTokensRouter.get('/api/uniontokens', requireAuth, async (req: Request, res: Response) => {
  try { res.set('Cache-Control', 'no-store, private').json({ balance: await unionTokenBalance(req.user!.userId) }); }
  catch (error) { console.error('[UNIONTOKENS] balance failed:', error); res.status(500).json({ error: 'Your unionTokens could not be read.' }); }
});
/** A umiRO purchase (asked by the umiRO portal as the player; see the header). */
unionTokensRouter.post('/api/uniontokens/umiro-spend', requireAuth, async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  if (!spendLimiter(`spend:${userId}`)) return res.status(429).json({ error: 'Too many tries. Please wait a little.' });
  try {
    const answer = await spendUnionTokens(userId, req.body || {});
    res.status(answer.status).json({ ok: answer.result === 'paid' || answer.result === 'again' || answer.result === 'short', ...answer });
  } catch (error) {
    console.error('[UNIONTOKENS] spend failed:', error);
    res.status(500).json({ error: 'The purchase could not be checked. Nothing was taken.' });
  }
});
/** Admin Hub → Store → unionTokens: the uminionUnionTokenWallet and the log (user id 1 only). */
unionTokensRouter.get('/api/uniontokens/admin/wallet', requireAuth, userOne, async (req: Request, res: Response) => {
  try { res.set('Cache-Control', 'no-store, private').json(await walletReport(Number(req.query.limit) || 300)); }
  catch (error) { console.error('[UNIONTOKENS] wallet failed:', error); res.status(500).json({ error: 'The wallet could not be read.' }); }
});
