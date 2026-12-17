// README 22.031 (Salem 2026-12-17): Admin Hub → Store → "Fix WooCommerce pictures", for the logged-in user id 1.
//
// Goes through EVERY uHub product that is linked to a WooCommerce product (one SKU = one product) and asks WordPress
// (inc/uminion-store-bridge.php, route picture-sync) about its main picture:
//   ok                → left alone (a working WooCommerce picture is never replaced: WooCommerce is the truth)
//   missing           → the uHub picture is copied in ('set')
//   broken            → the picture's file is gone (shows as a broken picture): the uHub picture replaces it ('repaired');
//                       if the uHub picture can't be copied either, the broken one is taken off ('broken-cleared') so the shop shows
//                       WooCommerce's stand-in picture until a later run can copy one
//   removed-by-admin  → removed on purpose in the WooCommerce editor: left alone
// Gallery pictures whose file is gone are taken out of the gallery. WooCommerce's own stand-in picture (shown on products with no
// picture) is checked first and put back if its file is gone (route picture-placeholder).
// "Check only" asks the same questions and changes nothing. Every run is logged first in StoreActionLog. Money never moves here.
import { db } from '../db.js';
import { wpStore, WordPressError } from './wp-bridge.js';
import { logAction, setActionState } from './store-log.js';
import { saveWooItem } from './catalog.js';
import { sendRestRunning } from './woo-editor.js';
const emptyJob = () => ({
    running: false, mode: null, startedAt: null, finishedAt: null, step: '', total: 0, done: 0, counts: {}, galleryCleared: 0, placeholder: '', items: [],
});
let job = emptyJob();
export const pictureSyncRunning = () => job.running;
const MAX_ITEMS = 1500;
/** The reasons WordPress gives, in plain words. */
export const PICTURE_REASON = {
    'outside': 'the uHub picture lives on another website, so WordPress does not copy it',
    'not-found': 'the uHub picture file was not found',
    'not-a-picture': 'the uHub file is not a JPG, PNG, GIF or WebP picture',
    'download-failed': 'WordPress could not fetch the picture from the uHub',
    'save-failed': 'WordPress could not save the picture',
    'too-big': 'the picture is bigger than 20 MB and has no small copy',
    'no-uhub-picture': 'the uHub product has no picture',
};
export const pictureReason = (result, detail = '') => `${PICTURE_REASON[result] || result}${detail ? ` (${detail})` : ''}`;
/** Every linked uHub ↔ WooCommerce pair (not variations, not gone from WooCommerce, not in WooCommerce's trash). */
export async function linkedPairs() {
    const rows = await db.selectFrom('MainHubUpgradeV001ForProducts')
        .innerJoin('WooProducts', 'WooProducts.wc_id', 'MainHubUpgradeV001ForProducts.wc_product_id')
        .select(['MainHubUpgradeV001ForProducts.id as productId', 'MainHubUpgradeV001ForProducts.name as name',
        'MainHubUpgradeV001ForProducts.image_url as picture', 'WooProducts.wc_id as wcId', 'WooProducts.type as type',
        'WooProducts.status as status', 'WooProducts.image_url as wooPicture'])
        .where('WooProducts.missing_since', 'is', null)
        .orderBy('MainHubUpgradeV001ForProducts.id')
        .execute();
    return rows.filter(r => r.type !== 'variation' && r.status !== 'trash');
}
/** What the box shows before a run (from what is saved now, no WordPress call), and how the last run went. */
export async function pictureSyncPreview() {
    const pairs = await linkedPairs();
    return {
        job,
        preview: {
            linked: pairs.length,
            withUhubPicture: pairs.filter(p => String(p.picture || '').trim()).length,
            wooShowsNoPicture: pairs.filter(p => !String(p.wooPicture || '').trim()).length,
        },
    };
}
function count(key) { job.counts[key] = (job.counts[key] || 0) + 1; }
/** Starts "Fix WooCommerce pictures" (mode fix) or "Check only" (mode check) in the background. Returns a reason when it can't start. */
export function startPictureSync(byUserId, mode) {
    if (job.running)
        return 'Fix WooCommerce pictures is already running.';
    if (sendRestRunning())
        return 'Send the rest is running. Try again when it is done.';
    job = { ...emptyJob(), running: true, mode, startedAt: new Date().toISOString(), step: 'Checking WooCommerce\'s stand-in picture' };
    const key = `picture-sync:${mode}:${job.startedAt}`;
    void (async () => {
        await logAction(key, 'picture-sync', null, 'log', { by: byUserId, mode });
        try {
            await setActionState(key, 'doing');
            try {
                const placeholder = await wpStore('picture-placeholder', { mode }, 60000);
                job.placeholder = placeholder.state;
            }
            catch (error) {
                job.placeholder = `could not check (${error.message.slice(0, 120)})`;
            }
            const pairs = await linkedPairs();
            job.total = pairs.length;
            job.step = mode === 'fix' ? 'Fixing pictures' : 'Checking pictures (nothing is changed)';
            for (const pair of pairs) {
                const picture = String(pair.picture || '').trim();
                const item = { productId: pair.productId, wcId: pair.wcId, name: String(pair.name || '').slice(0, 120), state: '', result: '', why: '' };
                try {
                    const answer = await wpStore('picture-sync', { wc_id: pair.wcId, image_url: picture, mode }, 90000);
                    if (answer.item)
                        await saveWooItem(answer.item);
                    item.state = answer.state;
                    job.galleryCleared += Number(answer.gallery_cleared || 0);
                    if (mode === 'check') {
                        item.result = answer.state === 'ok' ? 'has-picture' : answer.state;
                        if ((answer.state === 'missing' || answer.state === 'broken') && answer.can !== 'yes') {
                            item.why = picture ? pictureReason(String(answer.can || ''), answer.detail) : PICTURE_REASON['no-uhub-picture'];
                            count('cannot');
                        }
                        else if (answer.state === 'missing' || answer.state === 'broken')
                            count('canFix');
                        if (answer.broken_gallery)
                            count('brokenGallery');
                    }
                    else {
                        item.result = answer.result;
                        if (!['set', 'repaired', 'has-picture', 'removed-by-admin'].includes(answer.result)) {
                            const why = answer.result === 'broken-cleared' ? String(answer.detail_result || '') : answer.result;
                            item.why = picture ? pictureReason(why || 'not-found', answer.detail) : PICTURE_REASON['no-uhub-picture'];
                            if (answer.result === 'broken-cleared')
                                item.why = `the broken picture was taken off; ${item.why}`;
                            count('cannot');
                        }
                    }
                    count(answer.state);
                    if (mode === 'fix')
                        count(`result:${answer.result}`);
                }
                catch (error) {
                    item.state = 'error';
                    item.result = 'error';
                    item.why = error instanceof WordPressError ? error.message : String(error.message || error);
                    count('error');
                }
                if (job.items.length < MAX_ITEMS)
                    job.items.push(item);
                job.done += 1;
            }
            job.step = 'Done';
            await setActionState(key, 'confirmed', null, { counts: job.counts, galleryCleared: job.galleryCleared, placeholder: job.placeholder });
        }
        catch (error) {
            const message = error instanceof WordPressError ? error.message : String(error?.message || error);
            job.step = `Stopped: ${message}`.slice(0, 300);
            await setActionState(key, 'failed', message).catch(() => undefined);
        }
        finally {
            job.running = false;
            job.finishedAt = new Date().toISOString();
        }
    })();
    return null;
}
//# sourceMappingURL=picture-sync.js.map