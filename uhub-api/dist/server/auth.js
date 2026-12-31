import { appealOpenFor, makeAppealToken } from './ban-appeals.js'; // 22.083: one appeal per ban
import { PERMABAN_TEXT } from './site-bans.js';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { adminFieldsFor } from './admin-roles.js'; // 22.034
import { db } from './db.js';
import { sql } from 'kysely';
const router = Router();
import { readTokenUser } from './auth-middleware.js'; // Quest 24: one place reads the secret
import { issueLoginCookie, clearLoginCookie, tokenVersionOk } from './session-cookie.js'; // 21.002
import { cleanEmail, cleanPhone } from './account-settings.js'; // 21.004
import { clientAddress, hashAddress } from './client-address.js';
import { giveWelcomeGift } from './welcome-gift.js'; // 22.050
// ---------------------------------------------------------------------------------------------------------------------------
// 13.059 (Salem FF, Quest 29): "locked out after 5 attempts for 3 hours" and "the same IP can only create a new account
// 10x a month, 20 max". Wrong passwords are counted twice: per username (someone guessing one account) and per address
// (someone trying many accounts). Either one reaching 5 within 3 hours locks it for 3 hours. A right password clears the
// username's count. Rows live in LoginAttempts / SignupsByAddress (database.sqlite); the address is stored only as a hash.
// Undo: comment out the checkLock / noteFailure / signupLimit calls below.
// ---------------------------------------------------------------------------------------------------------------------------
const LOCK_AFTER_FAILURES = 5;
const LOCK_MS = 3 * 60 * 60 * 1000;
const SIGNUPS_PER_30_DAYS = 10;
const SIGNUPS_EVER = 20;
const LOCKED_TEXT = 'Too many wrong passwords. This log-in is locked for 3 hours; please try again later.';
const lockKeys = (req, username) => {
    const name = String(username).trim().toLowerCase();
    const keys = [`user:${name.startsWith('u') ? name : 'u' + name}`];
    const address = hashAddress(clientAddress(req));
    if (address)
        keys.push(`addr:${address}`);
    return keys;
};
async function lockedUntil(keys) {
    const now = new Date().toISOString();
    const row = await db.selectFrom('LoginAttempts').select('locked_until').where('key', 'in', keys)
        .where('locked_until', '>', now).orderBy('locked_until', 'desc').executeTakeFirst();
    return row?.locked_until ?? null;
}
async function noteFailure(keys) {
    const now = Date.now();
    for (const key of keys) {
        const row = await db.selectFrom('LoginAttempts').selectAll().where('key', '=', key).executeTakeFirst();
        const fresh = !row || !row.first_failure_at || now - Date.parse(row.first_failure_at) > LOCK_MS;
        const failures = fresh ? 1 : Number(row.failures) + 1;
        const values = {
            failures,
            first_failure_at: fresh ? new Date(now).toISOString() : row.first_failure_at,
            locked_until: failures >= LOCK_AFTER_FAILURES ? new Date(now + LOCK_MS).toISOString() : (fresh ? null : row.locked_until),
            updated_at: new Date(now).toISOString(),
        };
        if (row)
            await db.updateTable('LoginAttempts').set(values).where('id', '=', row.id).execute();
        else
            await db.insertInto('LoginAttempts').values({ key, ...values }).execute();
        if (failures >= LOCK_AFTER_FAILURES)
            console.warn(`[LOGIN] Locked for 3 hours after ${failures} wrong passwords (${key.split(':')[0]})`);
    }
    // Old rows are not needed once their 3 hours are over.
    await db.deleteFrom('LoginAttempts').where('updated_at', '<', new Date(now - 2 * LOCK_MS).toISOString()).execute().catch(() => undefined);
}
// 22.041 (Salem 2026-12-17): "to help stop bots from ever taking advantagae of this; lets also limit how many people can sign up to 50,000
// per day". Site-wide: at most 50,000 new accounts per day, counted from users.signed_up_at. Salem 2026-12-18: the day starts at
// "midnight est time" (America/New_York, so it follows daylight saving: 05:00 UTC in winter, 04:00 UTC in summer).
// Undo: comment out the signupCapReached call in /signup below.
export const SIGNUPS_PER_DAY_SITE = 50000;
export const SIGNUP_CAP_TEXT = 'So many people joined today that sign-ups are paused for a little while. Please try again tomorrow.';
const EASTERN = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
/** How far New York's wall clock is from UTC at this moment, in ms (−5 h in winter, −4 h in summer). */
function easternOffset(at) {
    const part = Object.fromEntries(EASTERN.formatToParts(new Date(at)).map(p => [p.type, Number(p.value)]));
    return Date.UTC(part.year, part.month - 1, part.day, part.hour % 24, part.minute, part.second) - Math.floor(at / 1000) * 1000;
}
/** The moment today's day began in New York (midnight Eastern time), as a UTC Date. */
export function easternDayStart(at = Date.now()) {
    const part = Object.fromEntries(EASTERN.formatToParts(new Date(at)).map(p => [p.type, Number(p.value)]));
    const wallMidnight = Date.UTC(part.year, part.month - 1, part.day, 0, 0, 0);
    let start = wallMidnight - easternOffset(wallMidnight);
    start = wallMidnight - easternOffset(start); // second pass: uses the offset in force at that midnight (daylight saving days)
    return new Date(start);
}
export async function signupCapReached(limit = SIGNUPS_PER_DAY_SITE, at = Date.now()) {
    const since = easternDayStart(at).toISOString();
    const row = await db.selectFrom('users').select(db.fn.countAll().as('n')).where('signed_up_at', '>=', since).executeTakeFirst().catch(() => undefined);
    return Number(row?.n || 0) >= limit;
}
async function signupLimit(req) {
    const address = hashAddress(clientAddress(req));
    if (!address)
        return null; // no real address seen (the preview on your own computer): nothing to count
    const month = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const counts = await db.selectFrom('SignupsByAddress')
        .select([db.fn.countAll().as('ever'), db.fn.sum(db.case().when('created_at', '>=', month).then(1).else(0).end()).as('month')])
        .where('address_hash', '=', address).executeTakeFirst();
    if (Number(counts?.ever || 0) >= SIGNUPS_EVER)
        return 'This connection has already made the most accounts allowed (20).';
    if (Number(counts?.month || 0) >= SIGNUPS_PER_30_DAYS)
        return 'This connection has made 10 accounts in the last 30 days. Please try again later.';
    return null;
}
/**
 * POST /api/auth/signup
 * Create a new user account
 *
 * Body: {
 *   username: string (will be prefixed with 'u')
 *   password: string
 * }
 *
 * Response: { message, user: { id, username } }
 *
 * Automatically assigns admin roles if username matches known admins:
 * - "uAdmin", "uminion", "uminionunion", "uSalem" -> high-high-high admin
 * - (Other high-high admins can be added later)
 */
router.post('/signup', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        res.status(400).json({ error: 'Username and password required' });
        return;
    }
    // 21.004 (Salem N): the email and phone number the sign-up form asks for are saved now (both optional; checked if given).
    const signupEmail = cleanEmail(req.body?.email);
    const signupPhone = cleanPhone(req.body?.phoneNumber ?? req.body?.phone);
    if (signupEmail === undefined) {
        res.status(400).json({ error: 'That email address does not look right.' });
        return;
    }
    if (signupPhone === undefined) {
        res.status(400).json({ error: 'That phone number does not look right (7 to 20 digits).' });
        return;
    }
    // 22.013 (Quest 87, Salem): at least one of email or phone, so a member who forgets the password can get back in.
    if (!signupEmail && !signupPhone) {
        res.status(400).json({ error: 'Add an email or a phone number so you can get back in if you forget your password.' });
        return;
    }
    try {
        const prefixedUsername = 'u' + username;
        if (String(username).length > 60) {
            res.status(400).json({ error: 'Usernames can be up to 60 characters.' });
            return;
        }
        if (await signupCapReached()) { // 22.041 (Salem): 50,000 new accounts a day at most, site-wide
            console.warn('[SIGNUP] Refused: the site-wide 50,000 sign-ups in 24 hours were reached');
            res.status(429).json({ error: SIGNUP_CAP_TEXT });
            return;
        }
        const limited = await signupLimit(req);
        if (limited) {
            console.warn('[SIGNUP] Refused: too many accounts from one connection');
            res.status(429).json({ error: limited });
            return;
        }
        // 22.005 (Quest 121 item 7): log lines no longer carry what was typed as a name (it can be a password typed in the wrong box).
        console.log(`[SIGNUP] Sign-up try`);
        // Check if either the unprefixed OR prefixed username already exists
        const existingUser = await db
            .selectFrom('users')
            .select('id')
            .where((eb) => eb.or([
            eb('username', '=', username),
            eb('username', '=', prefixedUsername)
        ]))
            .executeTakeFirst();
        // 13.059 (Salem DD): a deleted account keeps its username in the users table, so this check also stops it ever being re-created.
        // Case is ignored too ("uSalem" and "usalem" count as the same name).
        const caseTwin = existingUser ? null : await db.selectFrom('users').select('id')
            .where(sql `lower(username) IN (lower(${username}), lower(${prefixedUsername}))`).executeTakeFirst();
        if (existingUser || caseTwin) {
            console.log(`[SIGNUP] COLLISION: Username already taken`);
            res.status(400).json({ error: 'Username already taken' });
            return;
        }
        // Hash the password
        const hashedPassword = await bcrypt.hash(password, 10);
        // Determine admin roles
        const highHighHighAdmins = ['uAdmin', 'uminion', 'uminionunion', 'uSalem'];
        const highHighAdmins = ['uStorytellingSalem'];
        // Add more special user assignments here later as needed
        const isHighHighHighAdmin = highHighHighAdmins.includes(prefixedUsername) ? 1 : 0;
        const isHighHighAdmin = highHighAdmins.includes(prefixedUsername) ? 1 : 0;
        // Create the user with all role fields
        const newUser = await db
            .insertInto('users')
            .values({
            username: prefixedUsername,
            password: hashedPassword,
            email: signupEmail, // 21.004
            phone_number: signupPhone, // 21.004
            is_high_high_high_admin: isHighHighHighAdmin,
            is_high_admin: 0, // Only assign via database/admin panel
            is_high_high_admin: isHighHighAdmin,
            is_special_user: 0,
            is_special_special_user: 0,
            is_special_special_special_user: 0,
            is_blocked: 0,
            is_banned_from_chatrooms: 0,
            is_new_user: 1 // NEW: Mark all new signups as new users
        })
            .returning('id')
            .executeTakeFirstOrThrow();
        console.log(`[SIGNUP] SUCCESS: account created with ID ${newUser.id}`);
        // 13.045: the sign-up time, for "came back after 1/7/30 days" (Traffic → Members). Separate and allowed to fail, so a
        // database without the column (init-data.cjs adds it) can never stop a sign-up.
        await db.updateTable('users').set({ signed_up_at: new Date().toISOString() }).where('id', '=', newUser.id).execute()
            .catch(() => undefined);
        void giveWelcomeGift(newUser.id); // 22.050 (Salem): the first 1,000 members get 3 Black PixelTickets + the welcome umiMail (never stops a sign-up)
        const signupAddress = hashAddress(clientAddress(req)); // 13.059: counted for the 10-a-month / 20-ever limit
        if (signupAddress)
            await db.insertInto('SignupsByAddress').values({ address_hash: signupAddress, user_id: newUser.id }).execute().catch(() => undefined);
        console.log(`[SIGNUP] Roles - HighHighHigh: ${isHighHighHighAdmin}, HighHigh: ${isHighHighAdmin}`);
        // Auto-assign default friends (IDs: 2, 9, 10)
        const defaultFriendIds = [2, 9, 10];
        let friendshipsCreated = 0;
        for (const friendId of defaultFriendIds) {
            try {
                const [user_id1, user_id2] = [newUser.id, friendId].sort((a, b) => a - b);
                await db.insertInto('friends')
                    .values({
                    user_id1: user_id1,
                    user_id2: user_id2,
                    status: 'accepted'
                })
                    .execute();
                friendshipsCreated++;
                console.log(`[SIGNUP] ✅ Auto-assigned friendship: newUser ${newUser.id} <-> ${friendId}`);
            }
            catch (friendError) {
                console.error(`[SIGNUP] ❌ Error assigning friend ${friendId}:`, friendError);
            }
        }
        console.log(`[SIGNUP] ✅ Account ID ${newUser.id} created with ${friendshipsCreated}/3 default friendships`);
        // Log the new user in immediately (same as /login) so the session cookie actually exists,
        // instead of leaving the frontend showing a "logged in" UI with no real auth token behind it.
        await issueLoginCookie(res, { id: newUser.id, username: prefixedUsername }); // 21.002: 7-day cookie with token_version
        res.status(201).json({
            id: newUser.id,
            username: prefixedUsername,
            profile_image_url: null,
            is_high_high_high_admin: isHighHighHighAdmin,
            is_high_high_admin: isHighHighAdmin,
            is_high_admin: 0,
            is_special_user: 0,
            is_special_special_user: 0,
            is_special_special_special_user: 0,
            is_blocked: 0,
            is_banned_from_chatrooms: 0,
            is_new_user: 1,
            friendshipsCreated: friendshipsCreated,
        });
    }
    catch (error) {
        console.error('[SIGNUP] Error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});
/**
 * POST /api/auth/login
 * Authenticate user and return JWT token
 *
 * Body: {
 *   username: string (can be with or without 'u' prefix)
 *   password: string
 * }
 *
 * Response: { id, username, is_high_high_high_admin, is_high_admin, etc. }
 * Sets httpOnly cookie with JWT token
 */
router.post('/login', async (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        res.status(400).json({ error: 'Username and password required' });
        return;
    }
    try {
        // 22.005 (Quest 121 item 7): what was typed is never logged (a password typed in the name box would land in the logs).
        console.log(`[LOGIN] Log-in try`);
        const keys = lockKeys(req, username);
        if (await lockedUntil(keys)) {
            console.warn('[LOGIN] Refused: locked after too many wrong passwords');
            res.status(429).json({ error: LOCKED_TEXT, locked: true });
            return;
        }
        // Step 1: Search for exact username as typed
        let user = await db
            .selectFrom('users')
            .selectAll()
            .where('username', '=', username)
            .executeTakeFirst();
        console.log(`[LOGIN] Step 1 - exact match: ${user ? 'FOUND' : 'NOT FOUND'}`);
        // Step 2: If not found and doesn't start with 'u', try adding 'u' prefix
        if (!user && !username.startsWith('u')) {
            const prefixedUsername = 'u' + username;
            user = await db
                .selectFrom('users')
                .selectAll()
                .where('username', '=', prefixedUsername)
                .executeTakeFirst();
            console.log(`[LOGIN] Step 2 - with the 'u' prefix: ${user ? 'FOUND' : 'NOT FOUND'}`);
        }
        if (!user || user.account_deleted_at) {
            // 13.059 (Salem DD): a deleted account can't log in; it answers like a wrong password.
            console.log(`[LOGIN] FAILED: User not found`);
            await noteFailure(keys);
            res.status(401).json({ error: 'Invalid username or password' });
            return;
        }
        // 22.004 (Quest 71): the chat-room ban answer moved BELOW the password check, so a stranger can't learn without the
        // password that a username exists and is banned.
        // Verify password
        const isPasswordValid = await bcrypt.compare(password, user.password);
        if (!isPasswordValid) {
            console.log(`[LOGIN] FAILED: wrong password for account ID ${user.id}`);
            await noteFailure(keys);
            res.status(401).json({ error: 'Invalid username or password' });
            return;
        }
        // Check if user is banned from chatrooms (22.004: only after the right password)
        if (user.is_banned_from_chatrooms === 1) {
            console.log(`[LOGIN] BLOCKED: User id ${user.id} is banned from chatrooms`);
            res.status(403).json({ error: 'Your account has been banned from chatrooms' });
            return;
        }
        await db.deleteFrom('LoginAttempts').where('key', '=', keys[0]).execute().catch(() => undefined);
        // 13.047 (Salem): a PermaBanned account can't log in (users.is_permabanned = 1; set it back to 0 to undo). Checked after the
        // password, so the notice never tells a stranger whether an account is banned. User 1 is never treated as banned.
        if (Number(user.is_permabanned) === 1 && user.id !== 1) {
            // 22.083 (Salem): a PermaBanned member who logs in sees only the chance to appeal (one appeal per ban, ban-appeals.ts), unless
            // user 1 closed their appeal with "Keep PermaBan" (users.ban_appeal_blocked = 1): then login is simply refused.
            // ~~res.status(403).json({ error: PERMABAN_TEXT, permabanned: true });~~
            if (await appealOpenFor(user.id)) {
                res.status(403).json({ error: PERMABAN_TEXT, permabanned: true, appeal: { token: makeAppealToken(user.id) } });
            }
            else {
                res.status(403).json({ error: PERMABAN_TEXT, permabanned: true, appealClosed: true });
            }
            return;
        }
        console.log(`[LOGIN] SUCCESS: account ID ${user.id} logged in`);
        console.log(`[LOGIN] Admin roles - HighHighHigh: ${user.is_high_high_high_admin}, HighHigh: ${user.is_high_high_admin}`);
        await issueLoginCookie(res, { id: user.id, username: user.username }); // 21.002: 7-day cookie with token_version
        // IMPORTANT: Return admin fields so frontend knows user is admin
        res.status(200).json({
            id: user.id,
            username: user.username,
            profile_image_url: user.profile_image_url,
            cover_photo_url: user.cover_photo_url,
            is_high_high_high_admin: user.is_high_high_high_admin || 0,
            is_high_high_admin: user.is_high_high_admin || 0,
            is_high_admin: user.is_high_admin || 0,
            is_special_user: user.is_special_user,
            is_special_special_user: user.is_special_special_user,
            is_special_special_special_user: user.is_special_special_special_user,
            is_blocked: user.is_blocked,
            is_banned_from_chatrooms: user.is_banned_from_chatrooms,
            is_new_user: user.is_new_user || 0,
            ...adminFieldsFor(user), // 22.034: limited admins (effective is_high_high_admin, can_view_traffic, is_radio_moderator)
        });
    }
    catch (error) {
        console.error('[LOGIN] Error:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});
/**
 * POST /api/auth/logout
 * Clear authentication token
 *
 * Response: { message }
 */
router.post('/logout', (req, res) => {
    clearLoginCookie(res); // 21.002
    res.status(200).json({ message: 'Logged out successfully' });
});
/**
 * GET /api/auth/me
 * Get current authenticated user info
 * Returns admin status from database
 *
 * Response: { id, username, is_high_high_high_admin, is_high_high_admin, is_high_admin }
 */
router.get('/me', async (req, res) => {
    const token = req.cookies.token;
    if (!token) {
        res.status(401).json({ message: 'Not authenticated' });
        return;
    }
    const payload = readTokenUser(token);
    if (!payload || !(await tokenVersionOk(payload.userId, payload.tv))) {
        res.status(401).json({ message: 'Invalid token' });
        return;
    }
    try {
        // Fetch fresh user data from database to get admin status
        const user = await db
            .selectFrom('users')
            .selectAll()
            .where('id', '=', payload.userId)
            .executeTakeFirst();
        if (!user) {
            res.status(401).json({ message: 'User not found' });
            return;
        }
        // IMPORTANT: Return admin fields
        res.set('Cache-Control', 'no-store').status(200).json({
            id: user.id,
            username: user.username,
            profile_image_url: user.profile_image_url,
            cover_photo_url: user.cover_photo_url,
            is_high_high_high_admin: user.is_high_high_high_admin || 0,
            is_high_high_admin: user.is_high_high_admin || 0,
            is_high_admin: user.is_high_admin || 0,
            is_special_user: user.is_special_user,
            is_special_special_user: user.is_special_special_user,
            is_special_special_special_user: user.is_special_special_special_user,
            is_blocked: user.is_blocked,
            is_banned_from_chatrooms: user.is_banned_from_chatrooms,
            is_new_user: user.is_new_user || 0,
            ...adminFieldsFor(user), // 22.034: limited admins (WordPress's limited Traffic routes read can_view_traffic)
        });
    }
    catch (error) {
        console.error('[AUTH] Failed to retrieve current account:', error);
        res.status(500).json({ message: 'Unable to retrieve the current account' });
    }
});
/**
 * POST /api/auth/profile-image
 * Upload and update user's profile image using express-fileupload
 *
 * Body: multipart/form-data with 'profileImage' file
 * Response: { success: true, profile_image_url: string }
 */
router.post('/profile-image', (_req, res) => {
    res.status(410).json({ error: 'Please refresh the page and use the preview-and-save photo editor' });
});
/**
 * GET /api/auth/user/:userIdentifier
 * Get public user profile data (for shared profile links)
 * Supports both numeric ID and username
 * No authentication required
 *
 * Response: { id, username, profile_image_url, cover_photo_url }
 */
router.get('/user/:userIdentifier', async (req, res) => {
    const { userIdentifier } = req.params;
    try {
        let user;
        const numericId = parseInt(userIdentifier);
        // If it's a number, search by ID; otherwise search by username
        if (!isNaN(numericId)) {
            console.log(`[AUTH] Fetching user by ID: ${numericId}`);
            user = await db
                .selectFrom('users')
                .select(['id', 'username', 'profile_image_url', 'cover_photo_url'])
                .where('id', '=', numericId)
                .executeTakeFirst();
        }
        else {
            console.log(`[AUTH] Fetching user by username`);
            user = await db
                .selectFrom('users')
                .select(['id', 'username', 'profile_image_url', 'cover_photo_url'])
                .where('username', '=', userIdentifier)
                .executeTakeFirst();
        }
        if (!user) {
            res.status(404).json({ error: 'User not found' });
            return;
        }
        console.log(`[AUTH] Public user data fetched for user ${userIdentifier}`);
        res.status(200).json(user);
    }
    catch (error) {
        console.error('[AUTH] Error fetching user:', error);
        res.status(500).json({ error: 'Failed to fetch user' });
    }
});
export default router;
//# sourceMappingURL=auth.js.map