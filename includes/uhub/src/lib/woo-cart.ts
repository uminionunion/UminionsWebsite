// README 21.011 (V3.06, Salem M): the bridge between the uHub's Main Cart and the WooCommerce cart.
//
// The uHub Main Cart (/api/products/cart) is the person's list. At checkout, the right-side panel copies that list into the
// WooCommerce cart through WooCommerce's own Store API (/wp-json/wc/store/v1, same website, same cookies), so WooCommerce works
// out prices, tax, shipping and the total, and its checkout page takes the payment (Stripe). Nothing about money is computed here.
// Which WooCommerce product a uHub product is comes from /api/store/woo-info (matched by SKU).
import { changeGuestLine, isGuestLineId } from './guest-cart'; // 22.062
export const OPEN_CHECKOUT_EVENT = 'uhub-open-checkout';
/** One WooCommerce product bought straight away (22.043: a Million-Pixel cash stack), without touching the Main Cart. */
export interface QuickBuy { wcId: number; name: string; quantity: number; permalink: string | null; }
// 22.043: takes no arguments on purpose: MainCartView used to pass it straight to onClick, so a click event arrived here.
// ~~export const openCheckout = () => window.dispatchEvent(new CustomEvent(OPEN_CHECKOUT_EVENT));~~ (same thing, now says so)
export const openCheckout = () => { window.dispatchEvent(new CustomEvent(OPEN_CHECKOUT_EVENT, { detail: null })); };
/** 22.043: opens the right-side checkout panel with only this product in the WooCommerce cart, straight to the pay step. */
export const openQuickBuy = (item: QuickBuy) => {
  if (!Number.isInteger(item.wcId) || item.wcId <= 0) return;
  const quantity = Number.isInteger(item.quantity) && item.quantity > 0 && item.quantity <= 99 ? item.quantity : 1;
  window.dispatchEvent(new CustomEvent(OPEN_CHECKOUT_EVENT, { detail: { quickBuy: { ...item, quantity } } }));
};
/** 22.043: sent when the checkout panel sees WooCommerce's "order received" page (MillionPixelView reloads its tickets). */
export const ORDER_PLACED_EVENT = 'uhub-order-placed';
/** 22.082: sent when the checkout panel closes (the umiRO window steps behind the panel while it is open, then comes back on top). */
export const CHECKOUT_CLOSED_EVENT = 'uhub-checkout-closed';

export interface WooVariation { wc_id: number; name: string; price: string; purchasable: boolean; attributes: Record<string, string> | null; sku: string; }
export interface WooInfo {
  wc_id: number; parent_id: number; type: string; sku: string; name: string; status: string; price: string; purchasable: boolean;
  permalink: string; image_url: string | null; pixeltickets: number; variations: WooVariation[];
}
export interface WooInfoAnswer { bySku: Record<string, WooInfo>; byProduct: Record<string, WooInfo | null>; }

export const fetchWooInfo = async (productIds: number[], skus: string[]): Promise<WooInfoAnswer> => {
  const query = new URLSearchParams({ products: productIds.join(','), skus: skus.join(',') });
  const response = await fetch(`/api/store/woo-info?${query}`, { credentials: 'include' });
  if (!response.ok) throw new Error('The store could not be read just now.');
  return response.json();
};

export interface StoreCartItem {
  key: string; id: number; quantity: number; name: string; sku: string;
  prices: { price: string; currency_minor_unit: number; currency_symbol: string };
  totals: { line_total: string; line_total_tax: string; currency_minor_unit: number };
  variation: { attribute: string; value: string }[];
  images: { thumbnail: string }[];
  quantity_limits?: { minimum: number; maximum: number };
}
export interface StoreShippingRate { rate_id: string; name: string; price: string; selected: boolean; currency_minor_unit: number }
export interface StoreCart {
  items: StoreCartItem[];
  needs_shipping: boolean;
  shipping_rates: { package_id: number; shipping_rates: StoreShippingRate[] }[];
  shipping_address: { country: string; state: string; postcode: string; city: string };
  totals: {
    total_items: string; total_items_tax: string; total_shipping: string | null; total_shipping_tax: string | null; total_tax: string;
    total_price: string; total_discount: string; currency_code: string; currency_symbol: string; currency_minor_unit: number;
  };
  errors: { code: string; message: string }[];
}

let nonce = '';
const STORE = '/wp-json/wc/store/v1';

const storeFetch = async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
  const response = await fetch(`${STORE}${path}`, {
    credentials: 'include',
    ...init,
    headers: { Accept: 'application/json', ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(nonce ? { Nonce: nonce } : {}), ...(init.headers || {}) },
  });
  const fresh = response.headers.get('Nonce');
  if (fresh) nonce = fresh;
  const body = await response.json().catch(() => null);
  if (response.status === 404 && !body) throw new Error('The WooCommerce store is not switched on yet.');
  if (!response.ok) throw new Error(stripTags(body?.message) || `The store answered ${response.status}.`);
  return body as T;
};

export const stripTags = (text: unknown) => String(text ?? '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').trim();

export const getStoreCart = () => storeFetch<StoreCart>('/cart');
export const clearStoreCart = async () => { await storeFetch('/cart/items', { method: 'DELETE' }); };
export const addStoreItem = (id: number, quantity: number) => storeFetch<StoreCart>('/cart/add-item', { method: 'POST', body: JSON.stringify({ id, quantity }) });
export const updateStoreItem = (key: string, quantity: number) => storeFetch<StoreCart>('/cart/update-item', { method: 'POST', body: JSON.stringify({ key, quantity }) });
export const removeStoreItem = (key: string) => storeFetch<StoreCart>('/cart/remove-item', { method: 'POST', body: JSON.stringify({ key }) });
export const estimateShipping = (address: { country: string; state?: string; postcode?: string; city?: string }) =>
  storeFetch<StoreCart>('/cart/update-customer', { method: 'POST', body: JSON.stringify({ shipping_address: address }) });
export const selectShippingRate = (packageId: number, rateId: string) =>
  storeFetch<StoreCart>('/cart/select-shipping-rate', { method: 'POST', body: JSON.stringify({ package_id: packageId, rate_id: rateId }) });

/** "1999" with minor unit 2 → "$19.99" */
export const formatMinor = (value: string | null | undefined, unit = 2, symbol = '$') => {
  const n = Number(value || 0) / Math.pow(10, unit);
  return `${symbol}${n.toFixed(unit)}`;
};

export const setMainCartQuantity = async (entryId: number, quantity: number) => {
  if (isGuestLineId(entryId)) { changeGuestLine(entryId, { quantity }); return; } // 22.062: a guest line lives only in this browser
  const response = await fetch(`/api/products/cart/${entryId}`, {
    method: 'PATCH', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ quantity }),
  });
  if (!response.ok) throw new Error('The quantity could not be saved.');
};
