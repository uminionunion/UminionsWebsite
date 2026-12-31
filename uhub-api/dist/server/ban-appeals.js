// README 22.083 / 32.11 (Salem, MiiiiniPatchUpdate): one appeal per ban.
//   1. A PermaBanned member logs in with the right password. Instead of the uHub they get only the appeal panel: auth.ts answers 403 with
//      { permabanned: true, appeal: { token } }; the token is a short key (2 hours, purpose "ban-appeal") that opens these routes only.
//   2. They write ONE appeal (up to 1,000 characters, cleaned: control characters and < > removed). It goes to user id 1 by umiMail
//      (from the member, so user 1 can see who) and is kept in BanAppeals. One appeal per ban: the ban's start time (users.permabanned_at)
//      is the key, so a new ban later gets a new appeal.
//   3. User id 1 answers in Admin Hub → ⚖ Ban appeals. Each answer reaches the member by umiMail and in the appeal panel the next time
//      they log in; after each answer the member may write ONE reply (up to 1,000 characters, cleaned). The conversation goes on until
//      user 1 presses one of two buttons:
//        Unban               the PermaBan is lifted (users.is_permabanned 0), the member gets a umiMail, and they can log in again
//        Keep PermaBan       the appeal is closed and users.ban_appeal_blocked = 1: that account can no longer log in at all (not even to
//                            the appeal panel) and gets and sends no umiMail (umimail-queue.ts). Undo: set ban_appeal_blocked to 0.
//   Routes for the member (their appeal key in the X-Ban-Appeal header; site-bans.ts lets /api/ban-appeal… through for PermaBanned people):
//     GET  /api/ban-appeal          their appeal and the conversation so far
//     POST /api/ban-appeal          { message }  the one appeal
//     POST /api/ban-appeal/reply    { message }  one reply after each of user 1's answers
//   Routes for user id 1 only:
//     GET  /api/admin/ban-appeals                 every appeal (open first)
//     POST /api/admin/ban-appeals/:id/answer      { message }  an answer (umiMail to the member)
//     POST /api/admin/ban-appeals/:id/unban
//     POST /api/admin/ban-appeals/:id/keep
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { db } from './db.js';
import { JWT_SECRET, requireAuth } from './auth-middleware.js';
import { setAccountSwitch } from './site-bans.js';
import { queueUmiMail, sanitizeMailText } from './umimail-queue.js';
import { makeRateLimiter } from './request-guards.js';
const router = Router();
const SITE_OWNER = 1;
export const APPEAL_MAX = 1000;
export const APPEAL_TOKEN_HOURS = 2;
const APPEAL_PURPOSE = 'ban-appeal';
const appealTries = makeRateLimiter(20, 10 * 60000);
/** The appeal key for a PermaBanned account (auth.ts hands it out after the right password). */
export const makeAppealToken = (userId) => jwt.sign({ userId, purpose: APPEAL_PURPOSE }, JWT_SECRET, { expiresIn: `${APPEAL_TOKEN_HOURS}h` });
export const cleanAppeal = (value) => sanitizeMailText(value, APPEAL_MAX + 1).replace(/[ \t]+/g, ' ').trim();
/** The account's current ban key: its start time, or "before-appeals" for a ban set by hand without one. */
export async function banKeyFor(userId) {
    const row = await db.selectFrom('users').select(['is_permabanned', 'permabanned_at']).where('id', '=', userId).executeTakeFirst();
    if (!row || Number(row.is_permabanned) !== 1)
        return null;
    return row.permabanned_at || 'before-appeals';
}
/** Login: may this PermaBanned account see the appeal panel (true), or was its appeal closed with Keep PermaBan (false)? */
export async function appealOpenFor(userId) {
    const row = await db.selectFrom('users').select('ban_appeal_blocked').where('id', '=', userId).executeTakeFirst().catch(() => undefined);
    return Number(row?.ban_appeal_blocked || 0) !== 1;
}
const readAppealUser = (req) => {
    const token = String(req.headers['x-ban-appeal'] || req.body?.appealToken || '');
    if (!token)
        return null;
    try {
        const payload = jwt.verify(token, JWT_SECRET);
        return payload.purpose === APPEAL_PURPOSE && Number.isInteger(payload.userId) ? Number(payload.userId) : null;
    }
    catch {
        return null;
    }
};
const parseTurns = (value) => { try {
    const list = JSON.parse(value || '[]');
    return Array.isArray(list) ? list : [];
}
catch {
    return [];
} };
/** May the member write a reply now? Only after an answer from user 1 that they have not replied to yet. */
export const memberMayReply = (turns) => turns.length > 0 && turns[turns.length - 1].from === 'admin';
async function memberAppeal(userId) {
    const key = await banKeyFor(userId);
    if (!key)
        return { key: null, appeal: null };
    const appeal = await db.selectFrom('BanAppeals').selectAll().where('user_id', '=', userId).where('ban_key', '=', key).executeTakeFirst();
    return { key, appeal };
}
const shape = (appeal) => appeal ? {
    id: appeal.id, message: appeal.message, createdAt: appeal.created_at, status: appeal.status, turns: parseTurns(appeal.replies),
    mayReply: appeal.status === 'open' && memberMayReply(parseTurns(appeal.replies)),
} : null;
router.get('/api/ban-appeal', async (req, res) => {
    const userId = readAppealUser(req);
    if (!userId)
        return res.status(401).json({ error: 'Log in again to see your appeal.' });
    if (!(await appealOpenFor(userId)))
        return res.status(403).json({ error: 'Your appeal is closed.' });
    const { key, appeal } = await memberAppeal(userId);
    if (!key)
        return res.json({ banned: false });
    res.set('Cache-Control', 'no-store').json({ banned: true, appeal: shape(appeal), max: APPEAL_MAX });
});
router.post('/api/ban-appeal', async (req, res) => {
    try {
        const userId = readAppealUser(req);
        if (!userId)
            return res.status(401).json({ error: 'Log in again to send your appeal.' });
        if (!appealTries(`u:${userId}`))
            return res.status(429).json({ error: 'Please wait a few minutes.' });
        if (!(await appealOpenFor(userId)))
            return res.status(403).json({ error: 'Your appeal is closed.' });
        const { key, appeal } = await memberAppeal(userId);
        if (!key)
            return res.status(400).json({ error: 'Your account is not banned.' });
        if (appeal)
            return res.status(409).json({ error: 'You already sent your appeal for this ban. The admin answers by umiMail.' });
        const message = cleanAppeal(req.body?.message);
        if (message.length < 10 || message.length > APPEAL_MAX)
            return res.status(400).json({ error: `Write 10 to ${APPEAL_MAX.toLocaleString('en-US')} characters.` });
        const now = new Date().toISOString();
        await db.insertInto('BanAppeals').values({ user_id: userId, ban_key: key, message, created_at: now, replies: '[]', status: 'open', handled_by: null, handled_at: null })
            .onConflict(oc => oc.columns(['user_id', 'ban_key']).doNothing()).execute();
        const user = await db.selectFrom('users').select('username').where('id', '=', userId).executeTakeFirst();
        await queueUmiMail({ kind: 'mail', fromUserId: userId, toUserIds: [SITE_OWNER], subject: `Ban appeal from ${user?.username || `member ${userId}`}`,
            body: `${message}\n\n(Answer in Admin Hub → ⚖ Ban appeals: Answer, Unban or Keep PermaBan.)`, link: null, immediate: true });
        res.status(201).json({ sent: true });
    }
    catch (error) {
        console.error('[BAN APPEAL] send failed:', error);
        res.status(500).json({ error: 'Your appeal could not be sent. Please try again.' });
    }
});
router.post('/api/ban-appeal/reply', async (req, res) => {
    try {
        const userId = readAppealUser(req);
        if (!userId)
            return res.status(401).json({ error: 'Log in again to reply.' });
        if (!appealTries(`u:${userId}`))
            return res.status(429).json({ error: 'Please wait a few minutes.' });
        if (!(await appealOpenFor(userId)))
            return res.status(403).json({ error: 'Your appeal is closed.' });
        const { appeal } = await memberAppeal(userId);
        if (!appeal || appeal.status !== 'open')
            return res.status(400).json({ error: 'There is no open appeal to reply to.' });
        const turns = parseTurns(appeal.replies);
        if (!memberMayReply(turns))
            return res.status(409).json({ error: 'You can reply once after each answer from the admin.' });
        const message = cleanAppeal(req.body?.message);
        if (!message || message.length > APPEAL_MAX)
            return res.status(400).json({ error: `Write 1 to ${APPEAL_MAX.toLocaleString('en-US')} characters.` });
        turns.push({ from: 'member', text: message, at: new Date().toISOString() });
        await db.updateTable('BanAppeals').set({ replies: JSON.stringify(turns) }).where('id', '=', appeal.id).execute();
        await queueUmiMail({ kind: 'mail', fromUserId: userId, toUserIds: [SITE_OWNER], subject: 'Ban appeal: a reply', body: message, link: null, immediate: true });
        res.status(201).json({ sent: true });
    }
    catch (error) {
        console.error('[BAN APPEAL] reply failed:', error);
        res.status(500).json({ error: 'Your reply could not be sent. Please try again.' });
    }
});
// ---------------------------------------------------------------- user id 1
const ownerOnly = (req, res) => {
    if (Number(req.user?.userId) === SITE_OWNER)
        return true;
    res.status(403).json({ error: 'Only user id 1 can answer ban appeals.' });
    return false;
};
router.get('/api/admin/ban-appeals', requireAuth, async (req, res) => {
    if (!ownerOnly(req, res))
        return;
    const rows = await db.selectFrom('BanAppeals as a').leftJoin('users as u', 'u.id', 'a.user_id')
        .select(['a.id', 'a.user_id', 'a.ban_key', 'a.message', 'a.created_at', 'a.replies', 'a.status', 'a.handled_at', 'u.username', 'u.is_permabanned'])
        .orderBy(eb => eb.case().when('a.status', '=', 'open').then(0).else(1).end()).orderBy('a.id', 'desc').limit(200).execute();
    res.set('Cache-Control', 'no-store').json({ appeals: rows.map(r => ({ id: r.id, userId: r.user_id, username: r.username || `member ${r.user_id}`,
            bannedSince: r.ban_key === 'before-appeals' ? null : r.ban_key, message: r.message, createdAt: r.created_at, turns: parseTurns(r.replies),
            status: r.status, handledAt: r.handled_at, stillBanned: Number(r.is_permabanned) === 1 })) });
});
async function openAppeal(req, res) {
    const appeal = await db.selectFrom('BanAppeals').selectAll().where('id', '=', Number(req.params.id)).executeTakeFirst();
    if (!appeal) {
        res.status(404).json({ error: 'That appeal does not exist.' });
        return null;
    }
    if (appeal.status !== 'open') {
        res.status(409).json({ error: 'That appeal is already closed.' });
        return null;
    }
    return appeal;
}
router.post('/api/admin/ban-appeals/:id/answer', requireAuth, async (req, res) => {
    if (!ownerOnly(req, res))
        return;
    const appeal = await openAppeal(req, res);
    if (!appeal)
        return;
    const message = cleanAppeal(req.body?.message);
    if (!message || message.length > APPEAL_MAX)
        return res.status(400).json({ error: `Write 1 to ${APPEAL_MAX.toLocaleString('en-US')} characters.` });
    const turns = parseTurns(appeal.replies);
    turns.push({ from: 'admin', text: message, at: new Date().toISOString() });
    await db.updateTable('BanAppeals').set({ replies: JSON.stringify(turns) }).where('id', '=', appeal.id).execute();
    await queueUmiMail({ kind: 'mail', fromUserId: SITE_OWNER, toUserIds: [appeal.user_id], subject: 'About your ban appeal',
        body: `${message}\n\n(Log in to see your appeal and reply once.)`, link: null, immediate: true, keepSaved: true });
    res.json({ turns });
});
router.post('/api/admin/ban-appeals/:id/unban', requireAuth, async (req, res) => {
    if (!ownerOnly(req, res))
        return;
    const appeal = await openAppeal(req, res);
    if (!appeal)
        return;
    await setAccountSwitch(appeal.user_id, 'is_permabanned', false);
    await db.updateTable('BanAppeals').set({ status: 'unbanned', handled_by: SITE_OWNER, handled_at: new Date().toISOString() }).where('id', '=', appeal.id).execute();
    await queueUmiMail({ kind: 'notice', fromUserId: null, toUserIds: [appeal.user_id], subject: 'Your ban was lifted',
        body: 'Your appeal was accepted and your PermaBan is lifted. You can log in again. Welcome back.', link: null, immediate: true, keepSaved: true });
    res.json({ status: 'unbanned' });
});
router.post('/api/admin/ban-appeals/:id/keep', requireAuth, async (req, res) => {
    if (!ownerOnly(req, res))
        return;
    const appeal = await openAppeal(req, res);
    if (!appeal)
        return;
    // The last umiMail goes out first, while the account can still get mail; then login and umiMail are closed for it.
    await queueUmiMail({ kind: 'notice', fromUserId: null, toUserIds: [appeal.user_id], subject: 'Your ban appeal was closed',
        body: 'Your appeal was read and the PermaBan stays. This account can no longer log in.', link: null, immediate: true });
    await db.updateTable('BanAppeals').set({ status: 'kept', handled_by: SITE_OWNER, handled_at: new Date().toISOString() }).where('id', '=', appeal.id).execute();
    await db.updateTable('users').set({ ban_appeal_blocked: 1 }).where('id', '=', appeal.user_id).where('id', '!=', SITE_OWNER).execute();
    res.json({ status: 'kept' });
});
export default router;
//# sourceMappingURL=ban-appeals.js.map