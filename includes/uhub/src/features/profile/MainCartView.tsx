import React, { useEffect, useState } from 'react';
import { Bookmark, Loader2, Plus, ShoppingCart, Trash2, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import ProductQueuedImage from '../../components/ProductQueuedImage';
import {
  cartEntryToProduct,
  forgetGuestCart,
  guestCartCount,
  moveGuestCartIntoAccount,
  MAIN_CART_UPDATED_EVENT,
  removeFromMainCart,
  setSavedForLater,
  useMainCart,
  type MainCartEntry,
} from '../../lib/internal-cart';
import { openCheckout } from '../../lib/woo-cart';

interface MainCartViewProps {
  isLoggedIn: boolean;
  onClose: () => void;
  onViewProduct: (product: any) => void;
  closeLabel: string;
}

// 21.011 (V3.06): ~~Checkout disabled until WooCommerce is connected~~ now opens the right-side checkout panel (features/store/CheckoutPanel.tsx).
const CHECKOUT_NOTE = 'Tax, shipping and payment (Stripe) are on the next screen.';

const MainCartView = ({ isLoggedIn, onClose, onViewProduct, closeLabel }: MainCartViewProps) => {
  // ~~useMainCart(isLoggedIn)~~ (22.062, Salem: logged-out visitors get their own guest cart, kept only in their browser)
  const { cart, isLoading, error, reload } = useMainCart(true, !isLoggedIn);
  const [busyEntryId, setBusyEntryId] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  // 22.062: items added in this browser before logging in. Never moved in by itself (on a shared computer they may be someone else's).
  const [guestWaiting, setGuestWaiting] = useState(0);
  const [moveNote, setMoveNote] = useState<string | null>(null);
  useEffect(() => {
    if (!isLoggedIn) { setGuestWaiting(0); return; }
    const count = () => setGuestWaiting(guestCartCount());
    count();
    window.addEventListener(MAIN_CART_UPDATED_EVENT, count);
    return () => window.removeEventListener(MAIN_CART_UPDATED_EVENT, count);
  }, [isLoggedIn]);
  const moveGuestItems = async () => {
    setBusyEntryId(-1);
    try {
      const { moved, skipped } = await moveGuestCartIntoAccount();
      setMoveNote(`${moved} item${moved === 1 ? '' : 's'} moved into your cart${skipped ? `, ${skipped} could not be (no longer for sale)` : ''}.`);
    } finally {
      setBusyEntryId(null);
    }
  };

  const runAction = async (entryId: number, action: () => Promise<void>) => {
    setBusyEntryId(entryId);
    setActionError(null);
    try {
      await action();
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'The cart could not be updated.');
    } finally {
      setBusyEntryId(null);
    }
  };

  const renderEntry = (entry: MainCartEntry, saved: boolean) => {
    const busy = busyEntryId === entry.id;
    return (
      <li key={entry.id} className="uhub-main-cart-entry flex items-center gap-3 rounded border border-gray-700 p-2 text-xs" data-cart-entry-id={entry.id}>
        <button
          type="button"
          className="uhub-main-cart-picture h-14 w-14 flex-shrink-0 overflow-hidden rounded bg-gray-900"
          onClick={() => onViewProduct(cartEntryToProduct(entry))}
          aria-label={`View ${entry.name || 'product'}`}
          title="View product"
        >
          {entry.image_url
            ? <ProductQueuedImage src={entry.image_url} queue="union" alt={entry.name || 'Product'} className="h-full w-full object-cover" />
            : <ShoppingCart className="m-auto h-6 w-6 text-gray-500" />}
        </button>
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-orange-400">{entry.price || 'Price not listed'}</p>
          <p className="truncate font-semibold text-white" title={entry.name || undefined}>{entry.name || 'Unnamed product'}</p>
          {entry.sku && <p className="truncate text-gray-400">SKU: {entry.sku}</p>}
          <p className="truncate text-gray-400">Sold by {entry.seller_name}</p>
          {entry.quantity > 1 && <p className="text-gray-400">Qty {entry.quantity}</p>}
          {entry.unavailable && <p className="text-red-400">No longer available</p>}
          {entry.own_sale && <p className="text-red-400">Paid to the seller directly, not in this checkout</p>}
          {entry.paused && <p className="text-red-400">This seller's items are paused for now</p>}
        </div>
        {saved ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="uhub-store-action h-8 w-8 flex-shrink-0"
            disabled={busy}
            onClick={() => runAction(entry.id, () => setSavedForLater(entry.id, false))}
            aria-label="Move back to cart"
            title="Move back to cart"
          >
            <Plus className="h-5 w-5" />
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="uhub-store-action uhub-cart-bookmark h-8 w-8 flex-shrink-0"
            disabled={busy}
            onClick={() => runAction(entry.id, () => setSavedForLater(entry.id, true))}
            aria-label="Save for later"
            title="Save for later"
          >
            <Bookmark className="h-5 w-5" />
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="uhub-store-action h-8 w-8 flex-shrink-0"
          disabled={busy}
          onClick={() => runAction(entry.id, () => removeFromMainCart(entry.id))}
          aria-label="Remove from cart"
          title="Remove"
        >
          <Trash2 className="h-5 w-5" />
        </Button>
      </li>
    );
  };

  const isFirstLoad = isLoading && cart.items.length === 0 && cart.saved.length === 0;

  return (
    <section id="MainUhubFeatureV001ForMainCart" className="uhub-main-cart flex flex-col gap-3 text-white" aria-label="Your cart">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-lg font-bold"><ShoppingCart className="h-5 w-5" />Your Cart</h3>
        <Button type="button" variant="ghost" size="icon" className="uhub-store-action h-8 w-8" onClick={onClose} aria-label={closeLabel} title={closeLabel}>
          <X className="h-5 w-5" />
        </Button>
      </div>

      {(error || actionError) && (
        <div role="alert" className="flex items-center justify-between gap-2 rounded border border-red-700 p-2 text-xs text-red-400">
          <span>{actionError || error}</span>
          {error && <Button type="button" size="sm" variant="outline" onClick={reload}>Retry</Button>}
        </div>
      )}

      {/* 22.062: a logged-out visitor checks out as a guest; WooCommerce emails the receipt */}
      {!isLoggedIn && (
        <p className="rounded border border-gray-700 p-2 text-xs text-gray-300" data-guest-cart-note>
          No account needed to buy. Your receipt and order updates go to the email you type at checkout. PixelTickets need you to be logged in.
        </p>
      )}
      {isLoggedIn && guestWaiting > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded border border-gray-700 p-2 text-xs text-gray-300" data-guest-cart-waiting>
          <span className="flex-1">{guestWaiting} item{guestWaiting === 1 ? ' was' : 's were'} added on this browser before logging in.</span>
          <Button type="button" size="sm" variant="outline" disabled={busyEntryId !== null} onClick={moveGuestItems}>Add to my cart</Button>
          <Button type="button" size="sm" variant="ghost" disabled={busyEntryId !== null} onClick={() => forgetGuestCart()}>Clear them</Button>
        </div>
      )}
      {moveNote && <p className="text-xs text-green-400" role="status">{moveNote}</p>}

      {isFirstLoad ? (
        <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground" role="status"><Loader2 className="h-4 w-4 animate-spin" />Loading your cart</div>
      ) : cart.items.length === 0 ? (
        <p className="py-4 text-center text-sm text-gray-400">Your cart is empty. Use the 🛒 buttons in the stores to add products.</p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Items in your cart">{cart.items.map(entry => renderEntry(entry, false))}</ul>
      )}

      <div className="border-t border-gray-700 pt-3">
        {/* 22.043: ~~onClick={openCheckout}~~ (passed the click event along); the grey "not allowed" look is gone from index.css. */}
        <Button type="button" className="uhub-cart-checkout h-10 w-full" disabled={!cart.items.length} onClick={() => openCheckout()} data-cart-checkout>
          Checkout
        </Button>
        <p className="mt-1 text-center text-[11px] text-gray-500">{CHECKOUT_NOTE}</p>
      </div>

      {cart.saved.length > 0 && (
        <div className="border-t border-gray-700 pt-3">
          <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-300"><Bookmark className="h-4 w-4" />Saved for later</h4>
          <ul className="flex flex-col gap-2" aria-label="Saved for later">{cart.saved.map(entry => renderEntry(entry, true))}</ul>
        </div>
      )}
    </section>
  );
};

export default MainCartView;
