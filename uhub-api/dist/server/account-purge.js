// README 21.027 (V3.06, Salem J): what's left of a deleted account is erased 30 days after the delete (Google Play and App Store
// account-deletion rules). "Delete My Account" (my-stuff.ts) already logs the member out everywhere, empties the profile, blanks the
// password and takes everything they posted off the site, keeping a copy for 30 days so a mistake or an abuse report can be handled.
// Once a day, for every account deleted more than 30 days ago, this erases for good:
//   - the copies of everything they posted (DeletedContent rows they owned) and their uploaded files (episodes, covers, memes, photos);
//   - the saved copy of their profile (DeletedUserAccounts);
//   - their umiMail (their inbox and outbox copies) and anything of theirs still waiting in the umiMail queue.
// Kept on purpose, and said so on delete-account.html: the username (reserved, so nobody can pretend to be them), and purchase
// records (orders, payouts, the wallet ledger), which tax law requires for years.
// users.personal_data_purged_at marks an account as done, so it is erased once. Undo: remove startAccountPurge() from index.ts.
import fs from 'fs/promises';
import path from 'path';
import { sql } from 'kysely';
import { db } from './db.js';
import { uploadsDirectory, removePictureAsset } from './picture-assets.js';
export const PURGE_AFTER_DAYS = 30;
// Only folders where every file belongs to the member who uploaded it (never shared pictures such as carousels).
const OWN_FOLDERS = ['memes/', 'unionradio/', 'uniontv/', 'unionradio-covers/', 'user-photos/', 'gardenbux/']; // 22.041: + TheGardenBux posts
/** Every /api/uploads/<own folder>/... address inside a saved copy (JSON text). */
export function ownUploadsIn(text) {
    const found = new Set();
    for (const match of String(text || '').matchAll(/\/api\/uploads\/([A-Za-z0-9_\-./%]+)/g)) {
        const relative = decodeURIComponent(match[1]).split(/[?#]/)[0];
        if (relative.includes('..') || !OWN_FOLDERS.some(folder => relative.startsWith(folder)))
            continue;
        found.add(`/api/uploads/${relative}`);
    }
    return [...found];
}
async function removeUpload(url) {
    const relative = url.slice('/api/uploads/'.length);
    const file = path.join(uploadsDirectory(), relative);
    if (!file.startsWith(uploadsDirectory()))
        return;
    await fs.rm(file, { force: true }).catch(() => undefined);
    await removePictureAsset(url).catch(() => undefined);
}
/** Erases what is left of accounts deleted more than PURGE_AFTER_DAYS ago. Returns how many accounts were done. */
export async function purgeDeletedAccounts(now = new Date()) {
    const before = new Date(now.getTime() - PURGE_AFTER_DAYS * 86400000).toISOString();
    const due = await db.selectFrom('users').select(['id'])
        .where('account_deleted_at', 'is not', null).where('account_deleted_at', '<=', before).where('personal_data_purged_at', 'is', null)
        .where('id', '<>', 1).limit(200).execute();
    let done = 0;
    for (const { id } of due) {
        try {
            const copies = await db.selectFrom('DeletedContent').select(['id', 'saved_rows']).where('owner_id', '=', id).where('restored_at', 'is', null).execute();
            const profiles = await db.selectFrom('DeletedUserAccounts').select(['id', 'user_json']).where('user_id', '=', id).execute();
            const files = new Set([...copies.flatMap(c => ownUploadsIn(c.saved_rows)), ...profiles.flatMap(p => ownUploadsIn(p.user_json))]);
            await db.transaction().execute(async (trx) => {
                if (copies.length)
                    await trx.deleteFrom('DeletedContent').where('id', 'in', copies.map(c => c.id)).execute();
                await trx.deleteFrom('DeletedUserAccounts').where('user_id', '=', id).execute();
                await trx.deleteFrom('UmiMail').where('owner_id', '=', id).execute();
                await trx.deleteFrom('UmiMailQueue').where(eb => eb.or([eb('to_user_id', '=', id), eb('from_user_id', '=', id)])).where('status', '<>', 'delivered').execute();
                await trx.deleteFrom('UmiMailImmediateUse').where('user_id', '=', id).execute();
                await trx.updateTable('users').set({ email: null, phone_number: null, profile_image_url: null, cover_photo_url: null, password: '', personal_data_purged_at: now.toISOString() })
                    .where('id', '=', id).execute();
            });
            for (const url of files)
                await removeUpload(url);
            done += 1;
            console.log(`[ACCOUNT PURGE] account ${id}: ${copies.length} saved post(s), ${profiles.length} profile copy(ies), ${files.size} file(s) erased`);
        }
        catch (error) {
            console.error(`[ACCOUNT PURGE] account ${id} failed (tried again tomorrow):`, error.message);
        }
    }
    return done;
}
let started = false;
export function startAccountPurge() {
    if (started)
        return;
    started = true;
    const first = setTimeout(() => { void purgeDeletedAccounts().catch(() => undefined); }, 10 * 60000);
    first.unref?.();
    const daily = setInterval(() => { void purgeDeletedAccounts().catch(() => undefined); }, 24 * 3600000);
    daily.unref?.();
}
// For tests and the Admin Hub: how many deleted accounts still wait for their purge.
export async function accountsWaitingForPurge() {
    const row = await db.selectFrom('users').select(sql `count(*)`.as('n'))
        .where('account_deleted_at', 'is not', null).where('personal_data_purged_at', 'is', null).executeTakeFirst();
    return Number(row?.n || 0);
}
//# sourceMappingURL=account-purge.js.map