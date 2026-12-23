// 22.062 (Salem, minarureeePatch): "Every every every potential customer that wants to buy anything (except pixel tickets) must be
// able to purchase and checkout without logging in ... without ... seeing each others purchases or make purchases under others
// accounts. And if they add stuff to cart; it still works; and when they checkout with cart items; its only the stuff in their cart
// their checking out and only theyre stuff that they can see."
//
// A logged-out visitor's Main Cart (a "guest cart") is kept ONLY in their own browser (localStorage). The server never stores it, so
// nobody else can read it, change it or check it out, and it can never land in someone's account by itself. Its lines carry negative
// ids (-1, -2, ...), so every cart action knows at once that a line is the guest's and not a saved member line (those are positive).
// The server is only asked to turn the list into cart lines (POST /api/products/cart/preview: names, prices, sellers, whether each
// can be bought); it keeps nothing. At checkout the right-side panel copies only these lines into this browser's own WooCommerce
// cart (it empties that cart first), and WooCommerce takes the order as a guest order: the receipt goes to the email they type there.
// When someone logs in, this list is left alone (it may be a stranger's, on a shared computer): their Main Cart offers to move it in.
export const GUEST_CART_KEY = 'uhub-guest-cart-v1';
export const GUEST_CART_MAX = 50;

export interface GuestCartLine {
  key: number; // negative, unique in this browser
  product_id?: number;
  carousel_item_id?: number;
  quantity: number;
  saved_for_later: boolean;
}

export const isGuestLineId = (id: number) => Number.isInteger(id) && id < 0;

const validLine = (line: any): line is GuestCartLine =>
  line && Number.isInteger(line.key) && line.key < 0
  && ((Number.isInteger(line.product_id) && line.product_id > 0) || (Number.isInteger(line.carousel_item_id) && line.carousel_item_id > 0))
  && Number.isInteger(line.quantity) && line.quantity >= 1 && line.quantity <= 99;

export const readGuestCart = (): GuestCartLine[] => {
  try {
    const raw = JSON.parse(window.localStorage.getItem(GUEST_CART_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter(validLine).slice(0, GUEST_CART_MAX).map(l => ({ ...l, saved_for_later: l.saved_for_later === true })) : [];
  } catch {
    return [];
  }
};

export const writeGuestCart = (lines: GuestCartLine[]) => {
  try {
    if (lines.length) window.localStorage.setItem(GUEST_CART_KEY, JSON.stringify(lines.slice(0, GUEST_CART_MAX)));
    else window.localStorage.removeItem(GUEST_CART_KEY);
  } catch { /* private browsing with no storage: the cart lasts only as long as the page */ }
};

export const clearGuestCart = () => writeGuestCart([]);

const nextKey = (lines: GuestCartLine[]) => Math.min(0, ...lines.map(l => l.key)) - 1;

export type GuestSource = { id?: number | null; carousel_item_id?: number | null };
const sameItem = (line: GuestCartLine, source: GuestSource) => source.carousel_item_id
  ? !line.product_id && line.carousel_item_id === source.carousel_item_id
  : Boolean(source.id) && line.product_id === source.id;

/** Adds an item (or one more of it). `ensure` (the Checkout buttons) only makes sure it is there: the quantity stays. */
export const addGuestLine = (source: GuestSource, ensure = false): GuestCartLine[] => {
  const lines = readGuestCart();
  const found = lines.find(line => sameItem(line, source));
  if (found) {
    found.saved_for_later = false;
    if (!ensure) found.quantity = Math.min(99, found.quantity + 1);
  } else {
    if (lines.length >= GUEST_CART_MAX) throw new Error(`Your cart can hold ${GUEST_CART_MAX} different items.`);
    lines.unshift({ key: nextKey(lines), ...(source.carousel_item_id ? { carousel_item_id: source.carousel_item_id } : { product_id: Number(source.id) }), quantity: 1, saved_for_later: false });
  }
  writeGuestCart(lines);
  return lines;
};

export const changeGuestLine = (key: number, change: Partial<Pick<GuestCartLine, 'quantity' | 'saved_for_later'>>) => {
  const lines = readGuestCart();
  const line = lines.find(l => l.key === key);
  if (!line) throw new Error('That item is no longer in your cart.');
  if (change.quantity !== undefined) {
    if (!Number.isInteger(change.quantity) || change.quantity < 1 || change.quantity > 99) throw new Error('The quantity must be 1 to 99.');
    line.quantity = change.quantity;
  }
  if (change.saved_for_later !== undefined) line.saved_for_later = change.saved_for_later;
  writeGuestCart(lines);
};

export const removeGuestLine = (key: number) => writeGuestCart(readGuestCart().filter(l => l.key !== key));
