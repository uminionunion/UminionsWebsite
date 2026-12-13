// UmiMatch#22 rules (Quest 62, 2026-12-12, README 13.040 + section 17). Plain functions with no database, so tests can check them.
// The routes that use them are in ./umimatch.ts; the screens are in includes/uhub/src/features/umimatch/.
export const GENDERS = ['Male', 'Female', 'EveryoneElse'];
export const INTERESTS = ['Male', 'Female', 'EveryoneElse', 'Everyone'];
export const PHOTO_SLOTS = ['image1', 'image2', 'image3', 'image4', 'image5'];
export const REPORT_REASONS = ['fake', 'harassment', 'inappropriate', 'underage', 'spam', 'other'];
/** A skipped person shows up in Discover again after this many days. */
export const SKIP_COMES_BACK_DAYS = 30;
/** The last swipe can be undone for this many minutes (and only while the two haven't messaged). */
export const UNDO_MINUTES = 10;
export const MAX_DISTANCE_MILES = 300;
export const DISCOVER_PAGE_SIZE = 10;
// Location privacy (Quest 32): the exact spot clicked on the map is never stored. It is snapped to the centre of a grid square
// about 1.7 miles across, so everyone in the same square gets the same point. Snapping (not random noise) means saving many
// times can't be averaged back to the real spot. Other members only ever see the city name and a rounded distance.
const GRID_DEGREES = 0.025; // ~1.73 miles north-south
export function snapToArea(lat, lng) {
    const la = Number(lat);
    const ln = Number(lng);
    if (!Number.isFinite(la) || !Number.isFinite(ln) || Math.abs(la) > 85 || Math.abs(ln) > 180)
        return null;
    const snappedLat = (Math.floor(la / GRID_DEGREES) + 0.5) * GRID_DEGREES;
    // East-west squares get wider in degrees towards the poles so they stay ~1.7 miles across.
    const lngStep = GRID_DEGREES / Math.max(Math.cos((snappedLat * Math.PI) / 180), 0.2);
    const snappedLng = (Math.floor(ln / lngStep) + 0.5) * lngStep;
    return { lat: Number(snappedLat.toFixed(5)), lng: Number(snappedLng.toFixed(5)) };
}
export function distanceMiles(a, b) {
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 3958.8 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** What other members are told: never closer than "under 2 miles", otherwise whole miles. */
export function roundedDistance(miles) {
    if (miles === null || !Number.isFinite(miles))
        return null;
    return miles < 2 ? 1 : Math.round(miles);
}
export const pickOne = (value, allowed) => typeof value === 'string' && allowed.includes(value) ? value : '';
/** One side wants the other: an empty choice or "Everyone" means anyone. */
const wants = (interestedIn, gender) => !interestedIn || interestedIn === 'Everyone' || interestedIn === (gender || '');
/** Both people must fit what the other is looking for (Quest 33). */
export function mutualInterest(me, them) {
    return wants(me.interested_in, them.gender) && wants(them.interested_in, me.gender);
}
const areaOf = (p) => (typeof p.area_lat === 'number' && typeof p.area_lng === 'number' ? { lat: p.area_lat, lng: p.area_lng } : null);
/** Miles between two members, or null if either hasn't chosen a city on the map yet. */
export function distanceBetween(me, them) {
    const a = areaOf(me);
    const b = areaOf(them);
    return a && b ? distanceMiles(a, b) : null;
}
/** Within BOTH people's chosen distance. Unknown locations are allowed (they're shown after the nearby ones). */
export function withinDistance(me, them) {
    const miles = distanceBetween(me, them);
    if (miles === null)
        return true;
    const limit = Math.min(clampDistance(me.max_distance), clampDistance(them.max_distance));
    return miles <= limit + 1; // +1: both points are grid centres, so allow the rounding
}
export function clampDistance(value) {
    const n = Math.round(Number(value));
    return Number.isFinite(n) && n >= 1 ? Math.min(n, MAX_DISTANCE_MILES) : 100;
}
/** The member's photos in showing order: the chosen first photo, then the others in slot order. */
export function orderedPhotos(profile) {
    if (!profile)
        return [];
    const first = pickOne(profile.priority_image, PHOTO_SLOTS);
    const slots = first ? [first, ...PHOTO_SLOTS.filter(slot => slot !== first)] : [...PHOTO_SLOTS];
    return slots.map(slot => profile[slot]).filter((url) => typeof url === 'string' && url.length > 0);
}
/** Fisher–Yates shuffle (Discover shows people in a fresh random order each time). */
export function shuffle(items, random = Math.random) {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}
/** Discover order: people with a known distance (nearby) first, then people who haven't set a city, each group shuffled. */
export function discoverOrder(cards, random) {
    return [...shuffle(cards.filter(card => card.distance !== null), random), ...shuffle(cards.filter(card => card.distance === null), random)];
}
