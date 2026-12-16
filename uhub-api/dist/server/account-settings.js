// README 21.004 (V3.06, Salem N + CC): contact details and account security in Settings.
//   - Sign-up now SAVES the email and phone number the form already asked for (auth.ts used to drop them).
//   - GET  /api/account/contact          your saved email and phone (only you see them)
//   - PUT  /api/account/contact          change them (needs your current password)
//   - PUT  /api/account/password         change your password (needs the current one); every OTHER device is logged out
//   - POST /api/account/logout-everywhere  ends every login of your account, then logs this browser in again
// Nothing here is ever shown to other members. Email and phone are used only as the sign-up terms say.
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { db } from './db.js';
import { requireAuth } from './auth-middleware.js';
import { bumpTokenVersion, issueLoginCookie } from './session-cookie.js';
import { makeRateLimiter } from './request-guards.js';
const EMAIL = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,190}\.[A-Za-z]{2,24}$/;
/** A tidy email (lower-cased domain) or null; '' means "remove it"; undefined means "not valid". */
export function cleanEmail(value) {
    if (value === undefined || value === null)
        return null;
    const text = String(value).trim();
    if (!text)
        return null;
    if (text.length > 254 || !EMAIL.test(text))
        return undefined;
    const at = text.lastIndexOf('@');
    return `${text.slice(0, at)}@${text.slice(at + 1).toLowerCase()}`;
}
/** Digits with an optional leading +, spaces, dashes, dots and brackets kept as typed; 7 to 20 digits. */
export function cleanPhone(value) {
    if (value === undefined || value === null)
        return null;
    const text = String(value).trim();
    if (!text)
        return null;
    if (text.length > 30 || !/^\+?[0-9\s().-]+$/.test(text))
        return undefined;
    const digits = text.replace(/\D/g, '').length;
    return digits >= 7 && digits <= 20 ? text : undefined;
}
const tries = makeRateLimiter(10, 15 * 60000);
async function passwordOk(userId, password) {
    if (typeof password !== 'string' || !password)
        return false;
    const row = await db.selectFrom('users').select('password').where('id', '=', userId).executeTakeFirst();
    return !!row?.password && bcrypt.compare(password, row.password);
}
const router = Router();
const me = (req) => Number(req.user?.userId) || 0;
router.get('/api/account/contact', requireAuth, async (req, res) => {
    const row = await db.selectFrom('users').select(['email', 'phone_number']).where('id', '=', me(req)).executeTakeFirst();
    res.set('Cache-Control', 'no-store').json({ email: row?.email || '', phone: row?.phone_number || '' });
});
router.put('/api/account/contact', requireAuth, async (req, res) => {
    const userId = me(req);
    if (!tries(`contact:${userId}`))
        return res.status(429).json({ error: 'Too many tries. Wait 15 minutes.' });
    const email = cleanEmail(req.body?.email);
    const phone = cleanPhone(req.body?.phone ?? req.body?.phoneNumber);
    if (email === undefined)
        return res.status(400).json({ error: 'That email address does not look right.' });
    if (phone === undefined)
        return res.status(400).json({ error: 'That phone number does not look right (7 to 20 digits).' });
    if (!(await passwordOk(userId, req.body?.currentPassword)))
        return res.status(403).json({ error: 'Your current password is not right.' });
    await db.updateTable('users').set({ email, phone_number: phone }).where('id', '=', userId).execute();
    res.json({ ok: true, email: email || '', phone: phone || '' });
});
router.put('/api/account/password', requireAuth, async (req, res) => {
    const userId = me(req);
    if (!tries(`password:${userId}`))
        return res.status(429).json({ error: 'Too many tries. Wait 15 minutes.' });
    const next = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (next.length < 8 || next.length > 200)
        return res.status(400).json({ error: 'Use 8 to 200 characters for the new password.' });
    if (!(await passwordOk(userId, req.body?.currentPassword)))
        return res.status(403).json({ error: 'Your current password is not right.' });
    await db.updateTable('users').set({ password: await bcrypt.hash(next, 10) }).where('id', '=', userId).execute();
    await bumpTokenVersion(userId); // every other device is logged out
    const user = await db.selectFrom('users').select(['id', 'username']).where('id', '=', userId).executeTakeFirstOrThrow();
    await issueLoginCookie(res, user); // this browser stays logged in
    res.json({ ok: true });
});
router.post('/api/account/logout-everywhere', requireAuth, async (req, res) => {
    const userId = me(req);
    await bumpTokenVersion(userId);
    const user = await db.selectFrom('users').select(['id', 'username']).where('id', '=', userId).executeTakeFirstOrThrow();
    await issueLoginCookie(res, user);
    res.json({ ok: true });
});
export default router;
//# sourceMappingURL=account-settings.js.map