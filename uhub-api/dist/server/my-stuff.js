// 13.059 (Salem DD): "My stuff" in Settings + the upgraded "delete my account".
//
//   GET  /api/my-stuff                 everything the signed-in member made, grouped by category (MemeBox, unionRadio#15, unionTV#15,
//                                      World Feed, chat, comments), newest first, up to 300 per category
//   POST /api/my-stuff/delete          { kind, id }  one item. A SOFT delete: gone from the site, kept in DeletedContent (soft-delete.ts),
//                                      so an admin can still bring it back (is_deleted = 0)
//   POST /api/account/delete           { password }  "Are you sure you wanna delete everything?" Everything the member made is soft-deleted,
//                                      the profile is emptied, the password is blanked and users.account_deleted_at is set. The USERNAME
//                                      STAYS in users, so it can never be signed up again (auth.ts), and the account can never log in again.
//                                      A copy of the profile goes into DeletedUserAccounts as before.
// Undo: remove `app.use(myStuffRouter)` in index.ts and un-comment the old /api/account/delete there.
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { db } from './db.js';
import { memeDb } from './meme-db.js';
import { requireAuth } from './auth-middleware.js';
import { softDelete } from './soft-delete.js';
import { deleteEpisodeById } from './unionradio-stats.js';
import { forgetSiteBans } from './site-bans.js';
import { bumpTokenVersion, clearLoginCookie } from './session-cookie.js';
import { forgetPushDevices } from './push.js'; // 22.058
const router = Router();
const LIMIT = 300;
const short = (text, size = 90) => {
    const value = String(text ?? '').replace(/\s+/g, ' ').trim();
    return value.length > size ? `${value.slice(0, size - 1)}…` : value;
};
async function myStuff(userId) {
    const [memes, memeComments, broadcasts, episodes, posts, postComments, episodeComments, chats, gardenPosts] = await Promise.all([
        memeDb.selectFrom('MemeImplementation001Posts').select(['id', 'title', 'created_at']).where('user_id', '=', userId).orderBy('id', 'desc').limit(LIMIT).execute(),
        memeDb.selectFrom('MemeImplementation001Comments').select(['id', 'title', 'description', 'created_at']).where('user_id', '=', userId).orderBy('id', 'desc').limit(LIMIT).execute(),
        db.selectFrom('UserBroadcasts').select(['id', 'name', 'medium', 'created_at']).where('user_id', '=', userId).orderBy('id', 'desc').limit(LIMIT).execute(),
        db.selectFrom('UserBroadcastEpisodes').select(['id', 'name', 'kind', 'created_at']).where('user_id', '=', userId).orderBy('id', 'desc').limit(LIMIT).execute(),
        db.selectFrom('SocialMediaPosts').select(['id', 'content', 'created_at']).where('user_id', '=', userId).orderBy('id', 'desc').limit(LIMIT).execute(),
        db.selectFrom('SocialMediaPostComments').select(['id', 'content', 'created_at']).where('user_id', '=', userId).orderBy('id', 'desc').limit(LIMIT).execute(),
        db.selectFrom('UserBroadcastEpisodeComments').select(['id', 'content', 'created_at']).where('user_id', '=', userId).orderBy('id', 'desc').limit(LIMIT).execute(),
        db.selectFrom('messages').select(['id', 'content', 'room', 'timestamp']).where('user_id', '=', userId).orderBy('id', 'desc').limit(LIMIT).execute(),
        db.selectFrom('GardenBuxPosts').select(['id', 'caption', 'created_at']).where('user_id', '=', userId).orderBy('id', 'desc').limit(LIMIT).execute().catch(() => []), // 22.041
    ]);
    const radioKinds = new Set(['talk', 'episode']);
    const kindName = { talk: 'Share-A-Thought', episode: 'unionRadio#15 episode', golive: 'Go-Live!', tv: 'unionTV#15 episode' };
    return [
        { key: 'memebox', label: 'MemeBox', items: [
                ...memes.map(m => ({ kind: 'meme', id: m.id, title: short(m.title) || 'Meme', created_at: m.created_at, detail: 'Post' })),
                ...memeComments.map(c => ({ kind: 'memecomment', id: c.id, title: short(c.description || c.title) || 'Comment', created_at: c.created_at, detail: 'Comment' })),
            ] },
        { key: 'unionradio', label: 'unionRadio#15', items: [
                ...broadcasts.filter(b => b.medium !== 'tv').map(b => ({ kind: 'broadcast', id: b.id, title: short(b.name), created_at: b.created_at, detail: 'Broadcast (and its episodes)' })),
                ...episodes.filter(e => radioKinds.has(String(e.kind))).map(e => ({ kind: 'episode', id: e.id, title: short(e.name), created_at: e.created_at, detail: kindName[String(e.kind)] })),
            ] },
        { key: 'uniontv', label: 'unionTV#15', items: [
                ...broadcasts.filter(b => b.medium === 'tv').map(b => ({ kind: 'broadcast', id: b.id, title: short(b.name), created_at: b.created_at, detail: 'TV show (and its episodes)' })),
                ...episodes.filter(e => !radioKinds.has(String(e.kind))).map(e => ({ kind: 'episode', id: e.id, title: short(e.name), created_at: e.created_at, detail: kindName[String(e.kind)] || 'Video' })),
            ] },
        { key: 'worldfeed', label: 'World Feed', items: [
                ...posts.map(p => ({ kind: 'worldfeed', id: p.id, title: short(p.content), created_at: p.created_at, detail: 'Post' })),
                ...postComments.map(c => ({ kind: 'comment', id: c.id, title: short(c.content), created_at: c.created_at, detail: 'Reply' })),
            ] },
        { key: 'comments', label: 'Comments on episodes', items: episodeComments.map(c => ({ kind: 'episodecomment', id: c.id, title: short(c.content), created_at: c.created_at })) },
        { key: 'chat', label: 'Chat messages', items: chats.map(m => ({ kind: 'chat', id: m.id, title: short(m.content), created_at: m.timestamp, detail: `Room ${m.room}` })) },
        // 22.041: TheGardenBux posts (a removed post keeps the Black tickets it already earned)
        { key: 'gardenbux', label: 'TheGardenBux', items: gardenPosts.map(p => ({ kind: 'gardenbux', id: p.id, title: short(p.caption) || 'Garden post', created_at: p.created_at, detail: 'Post' })) },
    ];
}
/** Checks the item is the member's own, then soft-deletes it. Returns false when it isn't theirs (or is gone). */
async function deleteMine(userId, kind, id, reason) {
    const owned = async (rowP) => {
        const row = await rowP;
        return row && Number(row.user_id) === userId ? row : null;
    };
    switch (kind) {
        case 'meme': {
            const row = await owned(memeDb.selectFrom('MemeImplementation001Posts').select(['user_id', 'title as label']).where('id', '=', id).executeTakeFirst());
            if (!row)
                return false;
            await softDelete('meme', id, { reason, deletedBy: userId, title: row.label ?? null, ownerId: userId });
            return true;
        }
        case 'memecomment': {
            const row = await owned(memeDb.selectFrom('MemeImplementation001Comments').select(['user_id', 'description as label']).where('id', '=', id).executeTakeFirst());
            if (!row)
                return false;
            await softDelete('memecomment', id, { reason, deletedBy: userId, title: short(row.label, 60), ownerId: userId });
            return true;
        }
        case 'broadcast': {
            const row = await owned(db.selectFrom('UserBroadcasts').select(['user_id', 'name as label']).where('id', '=', id).executeTakeFirst());
            if (!row)
                return false;
            const episodes = await db.selectFrom('UserBroadcastEpisodes').select('id').where('broadcast_id', '=', id).execute();
            for (const e of episodes)
                await deleteEpisodeById(e.id, { reason: `its broadcast was deleted (${reason})`, deletedBy: userId });
            await softDelete('broadcast', id, { reason, deletedBy: userId, title: row.label ?? null, ownerId: userId });
            return true;
        }
        case 'episode': {
            const row = await owned(db.selectFrom('UserBroadcastEpisodes').select(['user_id']).where('id', '=', id).executeTakeFirst());
            if (!row)
                return false;
            await deleteEpisodeById(id, { reason, deletedBy: userId });
            return true;
        }
        case 'worldfeed': {
            const row = await owned(db.selectFrom('SocialMediaPosts').select(['user_id', 'content as label']).where('id', '=', id).executeTakeFirst());
            if (!row)
                return false;
            await softDelete('worldfeed', id, { reason, deletedBy: userId, title: short(row.label, 60), ownerId: userId });
            return true;
        }
        case 'comment': {
            const row = await owned(db.selectFrom('SocialMediaPostComments').select(['user_id', 'content as label']).where('id', '=', id).executeTakeFirst());
            if (!row)
                return false;
            await softDelete('comment', id, { reason, deletedBy: userId, title: short(row.label, 60), ownerId: userId });
            return true;
        }
        case 'episodecomment': {
            const row = await owned(db.selectFrom('UserBroadcastEpisodeComments').select(['user_id', 'content as label']).where('id', '=', id).executeTakeFirst());
            if (!row)
                return false;
            await softDelete('episodecomment', id, { reason, deletedBy: userId, title: short(row.label, 60), ownerId: userId });
            return true;
        }
        case 'chat': {
            const row = await owned(db.selectFrom('messages').select(['user_id', 'content as label']).where('id', '=', id).executeTakeFirst());
            if (!row)
                return false;
            await softDelete('chat', id, { reason, deletedBy: userId, title: short(row.label, 60), ownerId: userId });
            return true;
        }
        case 'gardenbux': { // 22.041
            const row = await owned(db.selectFrom('GardenBuxPosts').select(['user_id', 'caption as label']).where('id', '=', id).executeTakeFirst());
            if (!row)
                return false;
            await softDelete('gardenbux', id, { reason, deletedBy: userId, title: short(row.label, 60) || 'Garden post', ownerId: userId });
            return true;
        }
        default:
            return false;
    }
}
const KINDS = new Set(['meme', 'memecomment', 'broadcast', 'episode', 'worldfeed', 'comment', 'episodecomment', 'chat', 'gardenbux']); // 22.041: + gardenbux
router.get('/api/my-stuff', requireAuth, async (req, res) => {
    try {
        res.set('Cache-Control', 'no-store').json({ categories: await myStuff(req.user.userId) });
    }
    catch (error) {
        console.error('[MY STUFF] list failed:', error);
        res.status(500).json({ error: 'Could not load your things' });
    }
});
router.post('/api/my-stuff/delete', requireAuth, async (req, res) => {
    try {
        const kind = String(req.body?.kind || '');
        const id = Number(req.body?.id);
        if (!KINDS.has(kind) || !Number.isInteger(id) || id <= 0)
            return res.status(400).json({ error: 'Unknown item' });
        const done = await deleteMine(req.user.userId, kind, id, 'deleted by its owner (Settings → My stuff)');
        if (!done)
            return res.status(404).json({ error: 'Not found or not yours' });
        console.log(`[MY STUFF] user ${req.user.userId} deleted ${kind} #${id}`);
        res.json({ ok: true });
    }
    catch (error) {
        console.error('[MY STUFF] delete failed:', error);
        res.status(500).json({ error: 'Could not delete it' });
    }
});
router.post('/api/account/delete', requireAuth, async (req, res) => {
    try {
        const userId = req.user.userId;
        if (userId === 1)
            return res.status(400).json({ error: 'The site owner account cannot be deleted here.' });
        const user = await db.selectFrom('users').selectAll().where('id', '=', userId).executeTakeFirst();
        if (!user || user.account_deleted_at)
            return res.status(404).json({ error: 'Account not found' });
        const password = String(req.body?.password || '');
        if (!password || !(await bcrypt.compare(password, user.password))) {
            return res.status(403).json({ error: 'That password is not right. Nothing was deleted.' });
        }
        // 1. A copy of the profile, as before (13.0xx) + friends and UmiMatch.
        const [friends, umiMatchProfile] = await Promise.all([
            db.selectFrom('friends').selectAll().where(eb => eb.or([eb('user_id1', '=', userId), eb('user_id2', '=', userId)])).execute(),
            db.selectFrom('UmiMatchProfiles').selectAll().where('user_id', '=', userId).executeTakeFirst(),
        ]);
        const { password: _hidden, ...profile } = user;
        await db.insertInto('DeletedUserAccounts').values({ user_id: userId, user_json: JSON.stringify({ user: profile, friends, umiMatchProfile, version: '13.059' }) }).execute();
        // 2. Everything they made → DeletedContent (gone from the site, kept in the database). Loops until nothing is left.
        let removed = 0;
        for (let round = 0; round < 50; round += 1) {
            const categories = await myStuff(userId);
            const items = categories.flatMap(c => c.items).sort((a, b) => (a.kind === 'broadcast' ? -1 : 0) - (b.kind === 'broadcast' ? -1 : 0));
            if (!items.length)
                break;
            for (const item of items) {
                if (await deleteMine(userId, item.kind, item.id, 'the member deleted their account').catch(error => { console.error('[ACCOUNT] item delete failed:', item.kind, item.id, error); return false; }))
                    removed += 1;
            }
        }
        // 3. The account itself: profile emptied, password blanked, username KEPT (never signed up again), marked deleted.
        await db.deleteFrom('friends').where(eb => eb.or([eb('user_id1', '=', userId), eb('user_id2', '=', userId)])).execute();
        await db.deleteFrom('UmiMatchProfiles').where('user_id', '=', userId).execute().catch(() => undefined);
        await forgetPushDevices(userId); // 22.058: the account's phones stop getting notifications
        await db.updateTable('users').set({
            email: null, phone_number: null, profile_image_url: null, cover_photo_url: null, password: '',
            account_deleted_at: new Date().toISOString(),
        }).where('id', '=', userId).execute();
        forgetSiteBans(userId);
        await bumpTokenVersion(userId).catch(() => undefined); // 21.002: every device is logged out
        clearLoginCookie(res);
        console.log(`[ACCOUNT] user ${userId} deleted their account (${removed} item(s) moved to DeletedContent)`);
        res.json({ success: true, removed });
    }
    catch (error) {
        console.error('[ACCOUNT] Error deleting account:', error);
        res.status(500).json({ error: 'Failed to delete account' });
    }
});
export default router;
//# sourceMappingURL=my-stuff.js.map