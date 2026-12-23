import { useCallback, useEffect, useState } from 'react';
import { openCheckout } from './woo-cart'; // 22.044: checkoutNow opens the right-side panel
import { // 22.062: logged-out visitors' cart lives only in their browser
  addGuestLine, changeGuestLine, clearGuestCart, isGuestLineId, readGuestCart, removeGuestLine, GUEST_CART_KEY, type GuestCartLine,
} from './guest-cart';

// uHub's internal Main Cart (MainHubUpgradeV001ForInternalCart, /api/products/cart).
export const MAIN_CART_UPDATED_EVENT = 'uhub-cart-updated';
export const MAIN_CART_OPEN_EVENT = 'uhub-open-main-cart';
export const LOGIN_REQUEST_EVENT = 'uhub-request-login';

export interface MainCartEntry {
  id: number;
  product_id: number | null;
  carousel_item_id: number | null;
  quantity: number;
  saved_for_later: boolean;
  name: string | null;
  price: string | null;
  image_url: string | null;
  sku: string | null;
  seller_id: number | null;
  seller_name: string;
  unavailable: boolean;
  own_sale?: boolean; // 22.061: a member's cash / website / Venmo item (paid to the seller, not in the Union checkout)
  paused?: boolean; // 22.062: the seller owes from a refunded sale, so it can't be bought right now
  product: Record<string, any> | null;
}

export interface MainCartContents {
  items: MainCartEntry[];
  saved: MainCartEntry[];
}

// Anything with a product id, or a header/footer carousel entry id.
export type MainCartSource = { id?: number | null; carousel_item_id?: number | null };

export const requestLogin = () => window.dispatchEvent(new CustomEvent(LOGIN_REQUEST_EVENT));
// Carousel buttons whose text is a price ("$69.95") add to the cart; other text (e.g. "u24.gov.ua") is a website link.
export const isCartPriceLabel = (label?: string | null) => /^\s*[$€£]?\s*\d/.test(label || '');
export const openMainCart = () => window.dispatchEvent(new CustomEvent(MAIN_CART_OPEN_EVENT));
const announceCartChange = () => window.dispatchEvent(new CustomEvent(MAIN_CART_UPDATED_EVENT));

const cartFetch = async (path: string, init: RequestInit = {}) => {
  const response = await fetch(`/api/products/cart${path}`, {
    credentials: 'include',
    ...init,
    headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.headers || {}) },
  });
  if (response.status === 401) {
    requestLogin();
    throw new Error('Please log in to use the cart.');
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.message || 'The cart could not be updated.');
  }
  return response.json();
};

/**
 * 22.061 (Salem, miniPatch): "Only when someone clicks through the union payment option; does it get added to woocommerce and goes through
 * our whole thing." The Union's own products (main store, stores 01–30, carousel items) always sell through the Union; a member's product
 * only when its payment method is "Through the Union". Cash, own website and Venmo/Cash App items are paid to the seller directly, so
 * they get no cart or Checkout buttons (the close-up shows how to pay instead). The server refuses them too (products.ts /cart/add).
 */
export const sellsThroughUnion = (product?: { store_type?: string | null; payment_method?: string | null; carousel_item_id?: number | null } | null) =>
  !product || Boolean(product.carousel_item_id) || product.store_type !== 'user' || product.payment_method === 'through_union';

const OWN_SALE_WORDS = 'This seller takes payment directly (cash, their website or Venmo/Cash App), not through the Union checkout. Open the item to see how to pay.';
const PAUSED_WORDS = 'This seller\'s items are paused for now. Please try again later.';

/** 22.062: turns a guest's own list (kept in their browser) into cart lines. The server reads the products and keeps nothing. */
export const previewGuestCart = async (lines: GuestCartLine[]): Promise<MainCartContents> => {
  if (!lines.length) return { items: [], saved: [] };
  const response = await fetch('/api/products/cart/preview', {
    method: 'POST',
    credentials: 'omit', // nothing about any account goes with it: it is only this browser's own list
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: lines }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new Error(body?.message || 'The cart could not be loaded.');
  }
  return response.json();
};

/** 22.062: checks one item the way the server checks a member's add (still for sale, through the Union, seller not paused). */
const checkGuestItem = async (source: MainCartSource) => {
  const probe: GuestCartLine = { key: -1, ...(source.carousel_item_id ? { carousel_item_id: source.carousel_item_id } : { product_id: Number(source.id) }), quantity: 1, saved_for_later: false };
  const answer = await previewGuestCart([probe]);
  const entry = answer.items[0];
  if (!entry || entry.unavailable) throw new Error('This item can\'t be bought right now.');
  if (entry.own_sale) throw new Error(OWN_SALE_WORDS);
  if (entry.paused) throw new Error(PAUSED_WORDS);
};

const addForGuest = async (source: MainCartSource, ensure: boolean) => {
  if (!source.carousel_item_id && !(Number(source.id) > 0)) throw new Error('This item can\'t be added to the cart.');
  await checkGuestItem(source);
  addGuestLine(source, ensure);
};

/**
 * Adds a product (or carousel entry) to the Main Cart. Logged in: the member's saved cart on the server.
 * ~~logged-out visitors get the login screen~~ (22.062, Salem: everyone can buy without logging in): logged out, it goes into this
 * browser's own guest cart.
 */
export const addToMainCart = async (source: MainCartSource, isLoggedIn: boolean): Promise<boolean> => {
  try {
    if (isLoggedIn) {
      const body = source.carousel_item_id ? { carousel_item_id: source.carousel_item_id } : { product_id: source.id };
      await cartFetch('/add', { method: 'POST', body: JSON.stringify(body) });
    } else {
      await addForGuest(source, false);
    }
    announceCartChange();
    showCartToast('Added to your cart');
    return true;
  } catch (error) {
    showCartToast(error instanceof Error ? error.message : 'The cart could not be updated.', true);
    return false;
  }
};

/**
 * 22.044 (Salem B/E): the Checkout buttons (product close-up, carousel items). Makes sure this item is in the Main Cart (adds it once;
 * one already there keeps its quantity, and a saved-for-later one comes back), then opens the right-side checkout panel. Never a new tab.
 * 22.062: logged out, the same happens in the guest cart.
 */
export const checkoutNow = async (source: MainCartSource, isLoggedIn: boolean): Promise<boolean> => {
  try {
    if (isLoggedIn) {
      const body = source.carousel_item_id ? { carousel_item_id: source.carousel_item_id, ensure: true } : { product_id: source.id, ensure: true };
      await cartFetch('/add', { method: 'POST', body: JSON.stringify(body) });
    } else {
      await addForGuest(source, true);
    }
    announceCartChange();
    openCheckout();
    return true;
  } catch (error) {
    showCartToast(error instanceof Error ? error.message : 'The cart could not be updated.', true);
    return false;
  }
};

// 22.062: a negative id is a guest line (this browser only); a positive one is a member's saved line (the server checks the owner).
export const setSavedForLater = async (entryId: number, saved: boolean) => {
  if (isGuestLineId(entryId)) changeGuestLine(entryId, { saved_for_later: saved });
  else await cartFetch(`/${entryId}`, { method: 'PATCH', body: JSON.stringify({ saved_for_later: saved }) });
  announceCartChange();
};

export const removeFromMainCart = async (entryId: number) => {
  if (isGuestLineId(entryId)) removeGuestLine(entryId);
  else await cartFetch(`/${entryId}`, { method: 'DELETE' });
  announceCartChange();
};

/** 22.062: the quantity (1–99) of one line, a guest's or a member's. */
export const setCartLineQuantity = async (entryId: number, quantity: number) => {
  if (isGuestLineId(entryId)) { changeGuestLine(entryId, { quantity }); return; }
  await cartFetch(`/${entryId}`, { method: 'PATCH', body: JSON.stringify({ quantity }) });
};

/** 22.062: how many items a guest cart in this browser holds (shown to a member after logging in, who may move them in). */
export const guestCartCount = () => readGuestCart().length;

/**
 * 22.062: a member who just logged in can move the items they added before logging in into their own cart, by pressing a button.
 * Never automatic: on a shared computer the list may be someone else's. Saved-for-later lines stay saved. Lines that can't be
 * added (no longer for sale) are dropped. The guest list is emptied afterwards, so nothing is added twice.
 */
export const moveGuestCartIntoAccount = async (): Promise<{ moved: number; skipped: number }> => {
  const lines = readGuestCart();
  let moved = 0;
  let skipped = 0;
  for (const line of lines.slice().reverse()) {
    try {
      const added = await cartFetch('/add', { method: 'POST', body: JSON.stringify({
        ...(line.carousel_item_id ? { carousel_item_id: line.carousel_item_id } : { product_id: line.product_id }), quantity: line.quantity,
      }) });
      if (line.saved_for_later && added?.item_id) await cartFetch(`/${added.item_id}`, { method: 'PATCH', body: JSON.stringify({ saved_for_later: true }) });
      moved += 1;
    } catch {
      skipped += 1;
    }
  }
  clearGuestCart();
  announceCartChange();
  return { moved, skipped };
};

export const forgetGuestCart = () => { clearGuestCart(); announceCartChange(); };

/** The Main Cart: the member's saved cart, or (22.062) for a logged-out visitor (`guest` true) this browser's own guest cart. */
export const useMainCart = (enabled: boolean, guest = false) => {
  const [cart, setCart] = useState<MainCartContents>({ items: [], saved: [] });
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!enabled) return;
    setIsLoading(true);
    try {
      setCart(guest ? await previewGuestCart(readGuestCart()) : await cartFetch(''));
      setError(null);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'The cart could not be loaded.');
    } finally {
      setIsLoading(false);
    }
  }, [enabled, guest]);

  useEffect(() => {
    // 22.062: switching between logged in and logged out never shows the other cart for a moment
    setCart({ items: [], saved: [] });
  }, [guest]);

  useEffect(() => {
    if (!enabled) return;
    reload();
    // 22.062: another tab of this browser changed the guest cart
    const onStorage = (event: StorageEvent) => { if (guest && event.key === GUEST_CART_KEY) reload(); };
    window.addEventListener(MAIN_CART_UPDATED_EVENT, reload);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(MAIN_CART_UPDATED_EVENT, reload);
      window.removeEventListener('storage', onStorage);
    };
  }, [enabled, guest, reload]);

  return { cart, isLoading, error, reload };
};

/** Turns a cart entry into the shape the product details window expects. */
export const cartEntryToProduct = (entry: MainCartEntry) => entry.product || {
  id: null,
  carousel_item_id: entry.carousel_item_id,
  name: entry.name || 'Uminion Union item',
  description: entry.sku ? `SKU: ${entry.sku}` : null,
  price: null,
  price_label: entry.price,
  image_url: entry.image_url,
  sku_id: entry.sku,
  user_id: null,
  payment_method: 'through_union',
};

let toastTimer: number | undefined;
const showCartToast = (message: string, isError = false) => {
  if (typeof document === 'undefined') return;
  let toast = document.getElementById('uhub-cart-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'uhub-cart-toast';
    toast.setAttribute('role', 'status');
    (document.querySelector('.uhub-root') || document.body).appendChild(toast);
  }
  toast.textContent = message;
  toast.className = `uhub-cart-toast${isError ? ' uhub-cart-toast-error' : ''}`;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast?.remove(), 2600);
};
