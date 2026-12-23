import { nativeShare } from './native-app'; // 22.058
// README 22.050 (Salem, miniSharePatch): "Add each close up product, UNDERNEATH the x at the top right that closes the close up product
// modal, there should be a share button. That way i can share individual products to ppl. And when they click that share link; it brings
// em up to the close up product."
//
// The link is the site's own address + ?uhubproduct=<product id> (or ?uhubproduct=c<id> for a header/footer carousel item), for example
// https://www.uminion.com/?uhubproduct=123 (never ?product=: WordPress/WooCommerce owns that one and would open its own product page). App.tsx reads it once when the page loads and opens the uHub; the hub then asks
// GET /api/products/shared/<key> and opens that product's close-up. The address bar is cleaned afterwards (like ?unionradio=).
export type SharedProductKey = string; // '123' or 'c45'

let pending: SharedProductKey | null = null;

/** The share key of a product in the close-up, or null when it can't be shared (no product number). */
export function productShareKey(product: any): SharedProductKey | null {
  const id = Number(product?.id);
  if (Number.isInteger(id) && id > 0) return String(id);
  const carousel = Number(product?.carousel_item_id);
  if (Number.isInteger(carousel) && carousel > 0) return `c${carousel}`;
  return null;
}

export function productShareLink(product: any): string | null {
  const key = productShareKey(product);
  if (!key || typeof window === 'undefined') return null;
  return `${window.location.origin}/?uhubproduct=${key}`;
}

/** Reads ?uhubproduct= from the address; remembers it for the hub. */
export function readSharedProductFromUrl(): SharedProductKey | null {
  if (typeof window === 'undefined') return null;
  const value = (new URLSearchParams(window.location.search).get('uhubproduct') || '').trim();
  if (!/^c?[1-9]\d{0,9}$/.test(value)) return null;
  pending = value;
  return pending;
}

/** The hub takes it once (later openings of the hub don't reopen it). */
export function takeSharedProduct(): SharedProductKey | null {
  const key = pending;
  pending = null;
  return key;
}

/** Share: the phone's own share sheet when there is one, otherwise the link is copied. Answers what happened, for a short notice. */
export async function shareProduct(product: any): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  const url = typeof product?.__url === 'string' ? product.__url : productShareLink(product); // __url: shareLink() below
  if (!url) return 'failed';
  const title = typeof product?.name === 'string' && product.name ? product.name : 'Uminion product';
  // 22.058 (v3.7): inside the app, the phone's own share menu (Android's app WebView has no navigator.share).
  const native = await nativeShare(title, `${title} on Uminion`, url);
  if (native) return native;
  const nav: any = typeof navigator !== 'undefined' ? navigator : null;
  if (nav?.share) {
    try {
      await nav.share({ title, text: `${title} on Uminion`, url });
      return 'shared';
    } catch (error) {
      if ((error as Error)?.name === 'AbortError') return 'cancelled';
      // fall through to copying
    }
  }
  try {
    if (nav?.clipboard?.writeText) { await nav.clipboard.writeText(url); return 'copied'; }
  } catch { /* fall through */ }
  try {
    const box = document.createElement('textarea');
    box.value = url;
    box.setAttribute('readonly', '');
    box.style.position = 'fixed';
    box.style.opacity = '0';
    document.body.appendChild(box);
    box.select();
    const ok = document.execCommand('copy');
    box.remove();
    return ok ? 'copied' : 'failed';
  } catch {
    return 'failed';
  }
}

// 22.050 (Salem, miniSharePatch): "Lets make sure undenewth the layer "10" button, inside millionpixels, that theres also a share button
// that brings folks to millionPixel." Same idea, its own link: https://www.uminion.com/?uhubopen=millionpixel opens the uHub on
// Million-Pixel#23 (only when Million-Pixel is open to that visitor, like the palm-tree button; otherwise a short notice).
export type SharedPlace = 'millionpixel' | 'umimail'; // 22.058: 'umimail' = a tapped phone notification (never from an address)
let pendingPlace: SharedPlace | null = null;

export function placeShareLink(place: SharedPlace): string | null {
  if (typeof window === 'undefined') return null;
  return `${window.location.origin}/?uhubopen=${place}`;
}

/** Reads ?uhubopen= from the address; remembers it for the hub. */
export function readSharedPlaceFromUrl(): SharedPlace | null {
  if (typeof window === 'undefined') return null;
  const value = (new URLSearchParams(window.location.search).get('uhubopen') || '').trim().toLowerCase();
  if (value !== 'millionpixel') return null;
  pendingPlace = value;
  return pendingPlace;
}

/** 22.058 (v3.7): a tapped phone notification asks the hub to open a place (it may still be opening, so it is also remembered). */
export function queueOpenPlace(place: SharedPlace) {
  pendingPlace = place;
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(OPEN_PLACE_EVENT, { detail: { place } }));
}

export function takeSharedPlace(): SharedPlace | null {
  const place = pendingPlace;
  pendingPlace = null;
  return place;
}

/** Share a link (phone share sheet, otherwise copied). Used for places like Million-Pixel#23. */
export async function shareLink(url: string | null, title: string): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  if (!url) return 'failed';
  return shareProduct({ id: 0, name: title, __url: url });
}

// 22.050 (Salem): "At the end of that umiMail message, after the last sentence, there should be a button that when clicked, clicks the
// millionpixelButton so they are brought to the millionpixelboard". A umiMail whose link is the Million-Pixel link shows that button; it
// asks the hub (already open) to open Million-Pixel#23 the same way the palm-tree button does, without reloading the page.
export const OPEN_PLACE_EVENT = 'uhub:open-place';
export const MILLION_PIXEL_LINK = '/?uhubopen=millionpixel';
export function requestOpenPlace(place: SharedPlace) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(OPEN_PLACE_EVENT, { detail: { place } }));
}
