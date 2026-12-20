// README 22.050 (Salem, 2026-12-20, miniSharePatch): "Lets also give first 1,000ppl who signup to our website uminion, to also be given
// 3 blacktickets each. With a umiMail that goes out to them "Welcome To The Uminion Union! You have been given 3BlackTickets to use on the
// MillionPixelBoard as a "WelcomeWelcome!"" and "At the end of that umiMail message, after the last sentence, there should be a button
// that when clicked, clicks the millionpixelButton so they are brought to the millionpixelboard".
//
// Who counts as the first 1,000: the first 1,000 accounts ever made, in sign-up order (user id order), INCLUDING the accounts that
// already existed before this patch (they signed up first). An account's place = how many accounts have an id at or below its own.
// A deleted account keeps its place (its row stays, 13.059) but gets nothing. Each account gets the gift once, ever:
//   * WelcomeGifts row (user_id is the key, its place is UNIQUE) written in the same transaction as the tickets,
//   * PixelTicketLedger ref `welcome:first1000:<user id>`, source `welcome` (inventory.ts only allows this ref when THIS transaction
//     already holds the WelcomeGifts row for that member, exactly 3 tickets),
//   * then the umiMail, whose link is the Million-Pixel link (lib/product-share.ts MILLION_PIXEL_LINK): the umiMail screen shows it as
//     the "Go to the MillionPixelBoard" button after the last sentence.
// New accounts get it right after sign-up (auth.ts); accounts that existed before get it when the API starts (index.ts), once.
// This is separate from the old first-300 gift, which was taken back in 22.037 (Quest 153); that one stays taken back.
// To change the numbers: WELCOME_GIFT_PLACES / WELCOME_GIFT_TICKETS below (already-given gifts stay as they are).
import { sql } from 'kysely';
import { db } from './db.js';
import { creditPixelTicketsIn } from './inventory.js';
import { sendSystemNotice } from './umimail.js';
export const WELCOME_GIFT_PLACES = 1000;
export const WELCOME_GIFT_TICKETS = 3; // Black = 1 ticket each
export const WELCOME_SUBJECT = 'Welcome To The Uminion Union!';
export const WELCOME_BODY = 'Welcome To The Uminion Union! You have been given 3BlackTickets to use on the MillionPixelBoard as a “WelcomeWelcome!”';
export const WELCOME_LINK = '/?uhubopen=millionpixel'; // the same as MILLION_PIXEL_LINK in includes/uhub/src/lib/product-share.ts
export const welcomeRef = (userId) => `welcome:first1000:${userId}`;
/** Gives the welcome tickets + umiMail once, if this account is among the first 1,000. Never throws; answers whether it was given now. */
export async function giveWelcomeGift(userId) {
    if (!Number.isInteger(userId) || userId <= 0)
        return false;
    let given = false;
    try {
        await db.transaction().execute(async (trx) => {
            const user = await trx.selectFrom('users').select(['id', 'account_deleted_at']).where('id', '=', userId).executeTakeFirst();
            if (!user || user.account_deleted_at)
                return;
            const already = await trx.selectFrom('WelcomeGifts').select('user_id').where('user_id', '=', userId).executeTakeFirst();
            if (already)
                return;
            const place = Number((await sql `SELECT COUNT(*) AS n FROM users WHERE id <= ${userId}`.execute(trx)).rows[0]?.n || 0);
            if (place < 1 || place > WELCOME_GIFT_PLACES)
                return;
            await trx.insertInto('WelcomeGifts').values({ user_id: userId, place, tickets: WELCOME_GIFT_TICKETS }).execute();
            const added = await creditPixelTicketsIn(trx, userId, WELCOME_GIFT_TICKETS, welcomeRef(userId), `Welcome gift: ${WELCOME_GIFT_TICKETS} Black PixelTickets (member #${place} of the first ${WELCOME_GIFT_PLACES.toLocaleString('en-US')})`);
            if (added !== WELCOME_GIFT_TICKETS)
                throw new Error('the welcome tickets could not be added');
            given = true;
        });
    }
    catch (error) {
        console.error(`[WELCOME] gift for user ${userId} not given:`, error?.message || error);
        return false;
    }
    if (given)
        await sendSystemNotice([userId], WELCOME_SUBJECT, WELCOME_BODY, WELCOME_LINK, false, true);
    return given;
}
/** At start: the accounts among the first 1,000 that don't have it yet (accounts made before this patch). Never throws. */
export async function giveWelcomeGiftsToEarlyMembers() {
    let count = 0;
    try {
        const rows = await sql `SELECT id FROM users ORDER BY id LIMIT ${WELCOME_GIFT_PLACES}`.execute(db);
        const done = new Set((await db.selectFrom('WelcomeGifts').select('user_id').execute()).map(row => Number(row.user_id)));
        for (const row of rows.rows) {
            if (done.has(Number(row.id)))
                continue;
            if (await giveWelcomeGift(Number(row.id)))
                count += 1;
        }
        if (count)
            console.log(`[WELCOME] gave the welcome PixelTickets to ${count} early member(s)`);
    }
    catch (error) {
        console.error('[WELCOME] early members not checked:', error?.message || error);
    }
    return count;
}
//# sourceMappingURL=welcome-gift.js.map