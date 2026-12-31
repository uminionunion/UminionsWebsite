// README 22.082 (Salem H, 2026-12-30): motions and votes in chatroom 7 of every Sister Union page (not #10, which has rooms 1–3 only).
// The clock rules live in chat-days.ts (motionClock), in the page's own time zone, only in months that have a 31st:
//   25th 12:01am → 31st 11:59pm   "Make a Motion" (logged in, not "Post Anonymously?"): a title of up to 24 characters + up to 10,000
//                                 characters. The message shows in chatroom 7 as "[Motion 301] name"; the motion goes on the table.
//   25th 12:01am → end of the 30th "Motions on the Table" (newest first). Two OTHER members approve it: the first green checkmark (second),
//                                 then a different member the second one (third). The maker can click neither. Seconded + thirded =
//                                 it moves up to "Motions to Vote on: (on the 31st:)".
//   31st 12:01am → 11:59pm        "Time To Vote!" (oldest first): ✓ or ✗, one vote per member per motion, changeable all day, a secret tally.
//   31st 11:59pm                  the vote ends (closeFinishedMotions, run by the chat's minute sweeper): yes > no = passed, else failed;
//                                 a motion never seconded and thirded ends "not-seconded". The results stay up until the next 25th of a
//                                 month with a 31st. Nothing carries over to the next cycle.
// Numbers start at 301 and are shared by every page (Motion 301, 302, 303 … whoever makes them).
// User id 1 gets Admin Hub → 🗳 Motions (GET /api/admin/motions): every cycle by month and year, who made, seconded and thirded each motion,
// who voted (never which way), the live tally while a vote is open, the results, and who made the most motions / the most passed motions.
import { Router } from 'express';
import { db } from './db.js';
import { requireAuth } from './auth-middleware.js';
import { accountBans, CHATS_BAN_TEXT } from './site-bans.js';
import { isTalkingBanned, TALKING_BANNED_TEXT } from './community.js';
import { CHAT_PAGE_NAMES } from './chat-rooms.js';
import { chatNow, cycleName, cycleVoteOver, FIRST_MOTION_NUMBER, motionClock, motionPassed, MOTION_ROOM, MOTION_TEXT_MAX, MOTION_TITLE_MAX, pageOfRoom, pageTimeZone, roomNumberOf, } from './chat-days.js';
// Salem 2026-12-30: "3 please per chatroom 7 per months" (each page's chatroom 7 counts on its own). ~~10~~ (out of date)
export const MOTIONS_PER_MEMBER_PER_CYCLE = 3;
const SITE_OWNER = 1;
const NO_MOTIONS_PAGE = 10; // The Great Hall has chatrooms 1–3 only
let io = null;
export const setMotionsIo = (server) => { io = server; };
const roomSevenOf = (page) => `${CHAT_PAGE_NAMES[page - 1]}-chatroom-${MOTION_ROOM}`;
/** Everyone in that page's chatroom 7 reloads the motion lists. */
function motionsChanged(page) { io?.to(roomSevenOf(page)).emit('motionsChanged', { page }); }
/** Why this member may not make a motion in this room now (null = they may). Checked before anything is saved. */
export function motionRefusal(userId, room, anonymous, title, now = chatNow()) {
    const page = pageOfRoom(room);
    if (!page || roomNumberOf(room) !== MOTION_ROOM || page === NO_MOTIONS_PAGE)
        return 'Motions can only be made in chatroom 7.';
    if (!userId)
        return 'Log in to make a motion.';
    if (anonymous)
        return 'Motions are only for logged-in members who are not posting anonymously. Turn off "Post Anonymously?" first.';
    if (!motionClock(now, pageTimeZone(page)).makeOpen)
        return 'Motions can be made from 12:01am on the 25th until the 30th ends, in months that have a 31st. Voting is on the 31st.';
    if (!title)
        return 'Give your motion a title (up to 24 characters).';
    if (title.length > MOTION_TITLE_MAX)
        return `A motion's title can be up to ${MOTION_TITLE_MAX} characters.`;
    return null;
}
const capText = () => `You can make up to ${MOTIONS_PER_MEMBER_PER_CYCLE} motions in this chatroom 7 each month.`;
/** The monthly cap, checked before the 3-messages-a-minute count, so a refused motion costs no send. */
export async function motionCapProblem(userId, room, now = chatNow()) {
    const page = pageOfRoom(room);
    if (!page)
        return null;
    const clock = motionClock(now, pageTimeZone(page));
    const mine = await db.selectFrom('ChatMotions').select(db.fn.countAll().as('n'))
        .where('user_id', '=', userId).where('page', '=', page).where('cycle', '=', clock.cycle).executeTakeFirstOrThrow();
    return Number(mine.n) >= MOTIONS_PER_MEMBER_PER_CYCLE ? capText() : null;
}
/** Saves the chat message and its motion together (one transaction), and returns the message row. */
export async function makeMotionMessage({ userId, room, content, title, replyToId, now = chatNow() }) {
    const page = pageOfRoom(room);
    const clock = motionClock(now, pageTimeZone(page));
    const body = content.slice(0, MOTION_TEXT_MAX);
    const message = await db.transaction().execute(async (trx) => {
        const mine = await trx.selectFrom('ChatMotions').select(db.fn.countAll().as('n'))
            .where('user_id', '=', userId).where('page', '=', page).where('cycle', '=', clock.cycle).executeTakeFirstOrThrow();
        if (Number(mine.n) >= MOTIONS_PER_MEMBER_PER_CYCLE)
            throw new MotionError(capText());
        const top = await trx.selectFrom('ChatMotions').select(db.fn.max('number').as('n')).executeTakeFirst();
        const number = Math.max(FIRST_MOTION_NUMBER, (Number(top?.n) || 0) + 1);
        const row = await trx.insertInto('messages').values({
            content: body, room, user_id: userId, is_anonymous: 0, anonymous_username: null, reply_to_id: replyToId,
            motion_number: number, motion_title: title,
        }).returningAll().executeTakeFirstOrThrow();
        await trx.insertInto('ChatMotions').values({
            number, page, cycle: clock.cycle, user_id: userId, title, body, message_id: row.id, created_at: now.toISOString(),
            seconded_by: null, seconded_at: null, thirded_by: null, thirded_at: null, status: 'table', result: null, closed_at: null,
        }).execute();
        return row;
    });
    console.log(`[MOTIONS] Motion ${message.motion_number} made on page ${page} (${clock.cycle}) by user ${userId}`);
    motionsChanged(page);
    return message;
}
export class MotionError extends Error {
}
/** Ends every vote whose 31st 11:59pm has passed (run every minute with the chat's sweeper). Returns how many motions were closed. */
export async function closeFinishedMotions(now = chatNow()) {
    try {
        const open = await db.selectFrom('ChatMotions').select(['id', 'page', 'cycle', 'status', 'number']).where('status', 'in', ['table', 'vote']).execute();
        const touched = new Set();
        let closed = 0;
        for (const motion of open) {
            if (!cycleVoteOver(motion.cycle, now, pageTimeZone(motion.page)))
                continue;
            let yes = 0;
            let no = 0;
            let result = 'not-seconded';
            if (motion.status === 'vote') {
                const votes = await db.selectFrom('ChatMotionVotes').select(['vote', db.fn.countAll().as('n')]).where('motion_id', '=', motion.id).groupBy('vote').execute();
                for (const v of votes) {
                    if (Number(v.vote) === 1)
                        yes = Number(v.n);
                    else if (Number(v.vote) === -1)
                        no = Number(v.n);
                }
                result = motionPassed(yes, no) ? 'passed' : 'failed';
            }
            const changed = await db.updateTable('ChatMotions').set({ status: 'closed', result, yes_votes: yes, no_votes: no, closed_at: now.toISOString() })
                .where('id', '=', motion.id).where('status', 'in', ['table', 'vote']).executeTakeFirst();
            if (Number(changed.numUpdatedRows)) {
                closed += 1;
                touched.add(motion.page);
                console.log(`[MOTIONS] Motion ${motion.number} closed: ${result} (${yes} ✓, ${no} ✗)`);
            }
        }
        touched.forEach(motionsChanged);
        return closed;
    }
    catch (error) {
        console.error('[MOTIONS] closing finished votes failed:', error);
        return 0;
    }
}
const MOTION_COLUMNS = ['m.id', 'm.number', 'm.page', 'm.cycle', 'm.user_id', 'm.title', 'm.body', 'm.created_at', 'm.status', 'm.result',
    'm.yes_votes', 'm.no_votes', 'm.seconded_by', 'm.thirded_by', 'u.username as maker'];
const motionsWhere = (page, cycle) => db.selectFrom('ChatMotions as m').leftJoin('users as u', 'u.id', 'm.user_id')
    .select(MOTION_COLUMNS).where('m.page', '=', page).where('m.cycle', '=', cycle);
/** What one member sees in a page's chatroom 7 right now. */
export async function motionsView(page, viewerId, now = chatNow()) {
    const clock = motionClock(now, pageTimeZone(page));
    const rows = await motionsWhere(page, clock.cycle).orderBy('m.number', 'desc').execute();
    const base = (m) => ({ id: m.id, number: m.number, title: m.title, body: m.body, maker: m.maker || 'a member', createdAt: m.created_at, mine: m.user_id === viewerId });
    const onTable = clock.phase === 'table' ? rows.filter(m => m.status === 'table').map(m => {
        const step = m.seconded_by ? 2 : 1;
        const blocked = m.user_id === viewerId ? 'mine' : (step === 2 && m.seconded_by === viewerId ? 'seconded' : null);
        return { ...base(m), seconded: !!m.seconded_by, step, canApprove: !blocked, whyNot: blocked === 'mine' ? 'You made this motion: two other members approve it.' : blocked === 'seconded' ? 'You already gave the first approval: a different member gives the second.' : null };
    }) : [];
    const toVote = clock.phase === 'closed' ? [] : rows.filter(m => m.status === 'vote').map(base);
    let voting = [];
    if (clock.phase === 'vote') {
        const ids = rows.filter(m => m.status === 'vote').map(m => m.id);
        const mine = ids.length ? await db.selectFrom('ChatMotionVotes').select(['motion_id', 'vote']).where('user_id', '=', viewerId).where('motion_id', 'in', ids).execute() : [];
        const myVotes = new Map(mine.map(v => [v.motion_id, Number(v.vote)]));
        const tally = viewerId === SITE_OWNER && ids.length ? await liveTally(ids) : new Map();
        voting = rows.filter(m => m.status === 'vote').sort((a, b) => a.number - b.number).map(m => ({
            ...base(m), myVote: myVotes.get(m.id) || 0, locked: m.user_id === viewerId && myVotes.has(m.id), // the maker votes once
            ...(viewerId === SITE_OWNER ? { liveYes: tally.get(m.id)?.yes || 0, liveNo: tally.get(m.id)?.no || 0 } : {}),
        }));
    }
    let results = null;
    if (clock.phase === 'closed') {
        const last = await db.selectFrom('ChatMotions').select('cycle').where('page', '=', page).where('status', '=', 'closed')
            .where('result', 'in', ['passed', 'failed']).orderBy('cycle', 'desc').limit(1).executeTakeFirst();
        if (last) {
            const done = await motionsWhere(page, last.cycle).where('m.status', '=', 'closed').where('m.result', 'in', ['passed', 'failed'])
                .orderBy('m.number', 'asc').execute();
            results = { cycle: last.cycle, name: cycleName(last.cycle), motions: done.map(m => ({ ...base(m), yes: Number(m.yes_votes) || 0, no: Number(m.no_votes) || 0, result: m.result || 'failed' })) };
        }
    }
    return { page, clock, onTable, toVote, voting, results, limits: { title: MOTION_TITLE_MAX, text: MOTION_TEXT_MAX, perMember: MOTIONS_PER_MEMBER_PER_CYCLE } };
}
async function liveTally(ids) {
    const rows = await db.selectFrom('ChatMotionVotes').select(['motion_id', 'vote', db.fn.countAll().as('n')]).where('motion_id', 'in', ids).groupBy(['motion_id', 'vote']).execute();
    const tally = new Map();
    for (const r of rows) {
        const t = tally.get(r.motion_id) || { yes: 0, no: 0 };
        if (Number(r.vote) === 1)
            t.yes = Number(r.n);
        else
            t.no = Number(r.n);
        tally.set(r.motion_id, t);
    }
    return tally;
}
/** Who may act on motions at all (logged in, not banned from talking or from the chats). */
async function actingProblem(userId) {
    if (await isTalkingBanned(userId))
        return TALKING_BANNED_TEXT;
    if ((await accountBans(userId)).chatsBanned)
        return CHATS_BAN_TEXT;
    return null;
}
const router = Router();
const pageParam = (value) => {
    const page = Number(value);
    return Number.isInteger(page) && page >= 1 && page <= CHAT_PAGE_NAMES.length && page !== NO_MOTIONS_PAGE ? page : null;
};
router.get('/api/chat/motions/:page', requireAuth, async (req, res) => {
    try {
        const page = pageParam(req.params.page);
        if (!page)
            return res.status(400).json({ error: 'That page has no chatroom 7.' });
        res.set('Cache-Control', 'no-store');
        res.json(await motionsView(page, Number(req.user.userId)));
    }
    catch (error) {
        console.error('[MOTIONS] list failed:', error);
        res.status(500).json({ error: 'Could not load the motions' });
    }
});
/** The first (step 1) or second (step 2) green checkmark. The step must be the one still open, so two clicks at once cannot both count. */
router.post('/api/chat/motions/:id/approve', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user.userId);
        const id = Number(req.params.id);
        const step = Number(req.body?.step);
        if (!Number.isInteger(id) || id <= 0 || (step !== 1 && step !== 2))
            return res.status(400).json({ error: 'Which checkmark?' });
        const problem = await actingProblem(userId);
        if (problem)
            return res.status(403).json({ error: problem });
        const motion = await db.selectFrom('ChatMotions').selectAll().where('id', '=', id).executeTakeFirst();
        if (!motion)
            return res.status(404).json({ error: 'That motion is gone.' });
        const clock = motionClock(chatNow(), pageTimeZone(motion.page));
        if (motion.status !== 'table' || motion.cycle !== clock.cycle || clock.phase !== 'table')
            return res.status(409).json({ error: 'This motion can no longer be approved.' });
        if (motion.user_id === userId)
            return res.status(403).json({ error: 'You made this motion: two other members approve it.' });
        const now = chatNow().toISOString();
        if (step === 1) {
            const done = await db.updateTable('ChatMotions').set({ seconded_by: userId, seconded_at: now })
                .where('id', '=', id).where('status', '=', 'table').where('seconded_by', 'is', null).executeTakeFirst();
            if (!Number(done.numUpdatedRows))
                return res.status(409).json({ error: 'Someone else gave the first approval just now.' });
        }
        else {
            if (!motion.seconded_by)
                return res.status(409).json({ error: 'The first checkmark comes first.' });
            if (motion.seconded_by === userId)
                return res.status(403).json({ error: 'You already gave the first approval: a different member gives the second.' });
            const done = await db.updateTable('ChatMotions').set({ thirded_by: userId, thirded_at: now, status: 'vote' })
                .where('id', '=', id).where('status', '=', 'table').where('seconded_by', 'is not', null).where('thirded_by', 'is', null).executeTakeFirst();
            if (!Number(done.numUpdatedRows))
                return res.status(409).json({ error: 'Someone else gave the second approval just now.' });
            console.log(`[MOTIONS] Motion ${motion.number} seconded and thirded: on to the vote`);
        }
        motionsChanged(motion.page);
        res.json(await motionsView(motion.page, userId));
    }
    catch (error) {
        console.error('[MOTIONS] approve failed:', error);
        res.status(500).json({ error: 'That did not work. Please try again.' });
    }
});
/** Voting day: ✓ (1) or ✗ (-1). A member may change it as often as they like until 11:59pm; it counts once. */
router.post('/api/chat/motions/:id/vote', requireAuth, async (req, res) => {
    try {
        const userId = Number(req.user.userId);
        const id = Number(req.params.id);
        const vote = Number(req.body?.vote);
        if (!Number.isInteger(id) || id <= 0 || (vote !== 1 && vote !== -1))
            return res.status(400).json({ error: 'Vote with a checkmark or an X.' });
        const problem = await actingProblem(userId);
        if (problem)
            return res.status(403).json({ error: problem });
        const motion = await db.selectFrom('ChatMotions').select(['id', 'page', 'cycle', 'status', 'user_id']).where('id', '=', id).executeTakeFirst();
        if (!motion)
            return res.status(404).json({ error: 'That motion is gone.' });
        const clock = motionClock(chatNow(), pageTimeZone(motion.page));
        if (motion.status !== 'vote' || motion.cycle !== clock.cycle || clock.phase !== 'vote')
            return res.status(409).json({ error: 'Voting on this motion is not open.' });
        const now = chatNow().toISOString();
        if (Number(motion.user_id) === userId) {
            // Salem 2026-12-30: the maker may vote on their own motion: "Yes. Once." Their vote can't be changed afterwards.
            const saved = await db.insertInto('ChatMotionVotes').values({ motion_id: id, user_id: userId, vote, updated_at: now })
                .onConflict(oc => oc.columns(['motion_id', 'user_id']).doNothing()).executeTakeFirst();
            if (!Number(saved?.numInsertedOrUpdatedRows ?? 0))
                return res.status(409).json({ error: 'You already voted on your own motion. That vote stays as it is.' });
        }
        else {
            await db.insertInto('ChatMotionVotes').values({ motion_id: id, user_id: userId, vote, updated_at: now })
                .onConflict(oc => oc.columns(['motion_id', 'user_id']).doUpdateSet({ vote, updated_at: now })).execute();
        }
        res.json(await motionsView(motion.page, userId));
    }
    catch (error) {
        console.error('[MOTIONS] vote failed:', error);
        res.status(500).json({ error: 'That did not work. Please try again.' });
    }
});
/** Admin Hub → 🗳 Motions (user id 1 only). */
router.get('/api/admin/motions', requireAuth, async (req, res) => {
    try {
        if (Number(req.user?.userId) !== SITE_OWNER)
            return res.status(403).json({ error: 'Only user id 1 can see the motions log.' });
        const rows = await db.selectFrom('ChatMotions as m')
            .leftJoin('users as u', 'u.id', 'm.user_id').leftJoin('users as s', 's.id', 'm.seconded_by').leftJoin('users as t', 't.id', 'm.thirded_by')
            .select(['m.id', 'm.number', 'm.page', 'm.cycle', 'm.user_id', 'm.title', 'm.body', 'm.created_at', 'm.status', 'm.result', 'm.yes_votes',
            'm.no_votes', 'm.seconded_at', 'm.thirded_at', 'm.closed_at', 'u.username as maker', 's.username as seconder', 't.username as thirder'])
            .orderBy('m.cycle', 'desc').orderBy('m.number', 'asc').execute();
        const openIds = rows.filter(r => r.status === 'vote').map(r => r.id);
        const tally = openIds.length ? await liveTally(openIds) : new Map();
        const voterRows = await db.selectFrom('ChatMotionVotes as v').innerJoin('ChatMotions as m', 'm.id', 'v.motion_id').leftJoin('users as u', 'u.id', 'v.user_id')
            .select(['m.cycle', 'm.page', 'v.user_id', 'u.username']).distinct().execute();
        const cycles = new Map();
        const cycleOf = (cycle) => {
            if (!cycles.has(cycle))
                cycles.set(cycle, { cycle, name: cycleName(cycle), motions: [], voters: new Map() });
            return cycles.get(cycle);
        };
        for (const r of rows) {
            cycleOf(r.cycle).motions.push({
                id: r.id, number: r.number, page: r.page, pageName: CHAT_PAGE_NAMES[r.page - 1], title: r.title, body: r.body, maker: r.maker || `user ${r.user_id}`,
                createdAt: r.created_at, seconder: r.seconder, secondedAt: r.seconded_at, thirder: r.thirder, thirdedAt: r.thirded_at, status: r.status,
                result: r.result, yes: Number(r.yes_votes) || 0, no: Number(r.no_votes) || 0, closedAt: r.closed_at,
                ...(r.status === 'vote' ? { liveYes: tally.get(r.id)?.yes || 0, liveNo: tally.get(r.id)?.no || 0 } : {}),
            });
        }
        for (const v of voterRows) {
            const entry = cycleOf(v.cycle).voters;
            const who = entry.get(v.user_id) || { username: v.username || `user ${v.user_id}`, pages: new Set() };
            who.pages.add(v.page);
            entry.set(v.user_id, who);
        }
        const counts = (filter) => {
            const by = new Map();
            for (const r of rows.filter(filter))
                by.set(r.maker || `user ${r.user_id}`, (by.get(r.maker || `user ${r.user_id}`) || 0) + 1);
            return [...by.entries()].map(([username, count]) => ({ username, count })).sort((a, b) => b.count - a.count || a.username.localeCompare(b.username)).slice(0, 25);
        };
        res.set('Cache-Control', 'no-store');
        res.json({
            cycles: [...cycles.values()].map(c => ({ cycle: c.cycle, name: c.name, motions: c.motions,
                voters: [...c.voters.values()].map(v => ({ username: v.username, pages: [...v.pages].sort((a, b) => a - b) })).sort((a, b) => a.username.localeCompare(b.username)) })),
            mostMotions: counts(() => true),
            mostPassed: counts(r => r.result === 'passed'),
            failed: rows.filter(r => r.result === 'failed').map(r => ({ number: r.number, title: r.title, cycle: r.cycle, page: r.page, yes: Number(r.yes_votes) || 0, no: Number(r.no_votes) || 0, maker: r.maker })),
            totals: { motions: rows.length, passed: rows.filter(r => r.result === 'passed').length, failed: rows.filter(r => r.result === 'failed').length,
                notSeconded: rows.filter(r => r.result === 'not-seconded').length, open: rows.filter(r => r.status !== 'closed').length },
        });
    }
    catch (error) {
        console.error('[MOTIONS] admin list failed:', error);
        res.status(500).json({ error: 'Could not load the motions log' });
    }
});
export default router;
//# sourceMappingURL=chat-motions.js.map