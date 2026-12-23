import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '../../components/ui/dialog';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import { ShoppingCart, Mail, CreditCard, Share2, ExternalLink } from 'lucide-react';
import { productShareKey, shareProduct } from '../../lib/product-share'; // 22.050 (Salem, miniSharePatch)
import { showUhubToast } from '../../lib/uhub-toast';
import { useAuth } from '../../hooks/useAuth';
import { addToMainCart, checkoutNow, sellsThroughUnion } from '../../lib/internal-cart';

// 22.044 (Salem B): the description under the picture, up to the halfway mark of the row. A few lines are shown; "Read more" appears
// only when the text is longer than that, and opens the rest in place ("Show less" closes it).
const ProductDescription = ({ text, lines = 4 }: { text: string; lines?: number }) => {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element || open) return;
    setLong(element.scrollHeight > element.clientHeight + 2);
  }, [text, open]);
  // 22.046 (Salem A): ~~sm:w-1/2, left of the buttons~~ → under the button row, as wide as the picture.
  return <div className="w-full min-w-0" data-product-detail-description>
    <div ref={box} className="whitespace-pre-wrap text-sm text-gray-200"
      style={open ? undefined : { display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{text}</div>
    {(long || open) && <button type="button" className="mt-1 bg-transparent p-0 text-xs font-semibold text-orange-400 hover:underline" onClick={() => setOpen(value => !value)}
      aria-expanded={open} data-product-detail-read-more>{open ? 'Show less' : 'Read more'}</button>}
  </div>;
};

// 22.045 (Salem A, v3.6.12): who sells it, for the right-aligned "-<seller>" line under the title. Union-owned products (main store,
// stores 01–30, the Union's carousel items) say "UnionStore"; a member's product says that member's username. Most lists already
// carry the name; when one doesn't, it is asked once from /api/products/<id>/seller (and remembered for the visit).
const sellerCache = new Map<number, string | null>();
const isUnionOwned = (product: any) => product?.store_type === 'main' || product?.store_type === 'store' || Boolean(product?.carousel_item_id);
const knownSellerName = (product: any): string | null => {
  if (!product) return null;
  if (isUnionOwned(product)) return 'UnionStore';
  const name = product.creator_username || product.seller_username || product.store_owner_username
    || (product.seller_name && product.seller_name !== 'Unknown seller' ? product.seller_name : null);
  return typeof name === 'string' && name.trim() ? name.trim() : null;
};
export const useSellerName = (product: any): string | null => {
  const known = knownSellerName(product);
  const id = Number(product?.id);
  const [fetched, setFetched] = useState<string | null>(() => (Number.isInteger(id) && sellerCache.has(id) ? sellerCache.get(id)! : null));
  useEffect(() => {
    if (known || !Number.isInteger(id) || id <= 0) return;
    if (sellerCache.has(id)) { setFetched(sellerCache.get(id)!); return; }
    let cancelled = false;
    setFetched(null);
    fetch(`/api/products/${id}/seller`, { credentials: 'include' })
      .then(response => (response.ok ? response.json() : null))
      .then(body => {
        const name = typeof body?.seller === 'string' && body.seller ? body.seller : null;
        sellerCache.set(id, name);
        if (!cancelled) setFetched(name);
      })
      .catch(() => { /* no seller line; nothing else changes */ });
    return () => { cancelled = true; };
  }, [known, id]);
  return known || fetched;
};

interface MainUhubFeatureV001ForProductDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: any;
}

const MainUhubFeatureV001ForProductDetailModal: React.FC<MainUhubFeatureV001ForProductDetailModalProps> = ({ isOpen, onClose, product }) => {
  const { user } = useAuth();
  const [messageText, setMessageText] = useState('');
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const sellerName = useSellerName(product); // 22.045 (Salem A)

  if (!product) return null;

  // 22.043 (Salem): Union-owned products (the main store, stores 01–30 and the Union's carousel items) are sold through WooCommerce
  // and paid in the uHub's own checkout panel (Stripe), so they always show "Through the Union". Many were entered long ago with
  // "Purchase through user's website" and a uminion.com link, which sent people off to another page; that old setting is ignored
  // for them (still saved on the product). Members' own products keep the payment method the member chose.
  const isUnionProduct = product.store_type === 'main' || product.store_type === 'store' || Boolean(product.carousel_item_id);
  const paymentMethod = isUnionProduct ? 'through_union' : product.payment_method;

  // ~~getPaymentMethodDisplay(): "Cash" / "Venmo …" / "Through the Union: add to cart, then pay here by card (Stripe)"~~ (22.044, Salem B: the
  // payment-method bar became the Checkout button; every product is paid in the checkout panel).

  // 22.061 (Salem, miniPatch): cash / own website / Venmo items are the seller's own sales, never through WooCommerce or the Union's cart.
  // Their close-up shows how to pay the seller in place of Add to cart and Checkout.
  const throughUnion = isUnionProduct || sellsThroughUnion(product);
  const sellerSite = typeof product.payment_url === 'string' && /^https?:\/\//i.test(product.payment_url.trim()) ? product.payment_url.trim() : '';
  const ownSaleText = paymentMethod === 'cash' ? 'Paid to the seller in cash (local pickup). Message the seller below.'
    : paymentMethod === 'through_site' ? 'Bought on the seller\'s own website.'
    : paymentMethod === 'venmo_cashapp' ? 'Paid to the seller by Venmo, Cash App or another app. Message the seller below.'
    : 'Paid to the seller directly. Message the seller below.';

  const description = typeof product.description === 'string' ? product.description.trim() : '';
  const priceText = product.price_label ?? `$${product.price ? Number(product.price).toFixed(2) : '0.00'}`;

  const handleSendMessage = async () => {
    if (!user) {
      alert('You must be logged in to contact the seller');
      return;
    }

    if (!messageText.trim()) {
      alert('Please enter a message');
      return;
    }

    setIsSendingMessage(true);
    try {
      const response = await fetch('/api/chat/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipient_id: product.user_id,
          message: messageText,
          product_id: product.id,
        }),
      });

      if (response.ok) {
        setMessageText('');
        alert('Message sent to seller');
      } else {
        alert('Failed to send message');
      }
    } catch (error) {
      console.error('Error sending message:', error);
      alert('Error sending message');
    } finally {
      setIsSendingMessage(false);
    }
  };

  const handleAddToCart = () => addToMainCart(product, Boolean(user));
  // 22.044 (Salem B): Checkout puts this product in the Main Cart (once; its quantity stays if it is already there) and opens the
  // right-side checkout panel. Every product pays there, never in a new tab (Salem E). 22.046 (Salem): the panel checks out everything
  // in the Main Cart, this item and anything already there; a buyer who wants less removes items from the cart first.
  const handleCheckout = () => { void checkoutNow(product, Boolean(user)); };
  // 22.050 (Salem, miniSharePatch): Share, right under the X. A phone opens its own share sheet; elsewhere the link is copied. The link opens
  // the site straight into this close-up (lib/product-share.ts, App.tsx, the hub's shared-product step).
  const canShare = Boolean(productShareKey(product));
  const handleShare = async () => {
    const result = await shareProduct(product);
    if (result === 'copied') showUhubToast('Link copied. Anyone who opens it lands on this product.', { tone: 'black' });
    else if (result === 'failed') showUhubToast('The link could not be shared just now.', { tone: 'orange' });
  };

  // 22.043: ~~two panels: picture on the left, title / description / price / payment method on the right~~ (out of date).
  // 22.044 (Salem B): ~~the description to the right of the picture, then Add to cart | payment method | price~~ (out of date).
  // ~~Title on top, picture in the middle, and everything else in one row UNDER the picture: the description (up to the halfway mark), then
  // Add to cart, Checkout and the price~~ (22.046, Salem A: it looked thrown together).
  // 22.046: title on top (with "-<seller>" right-aligned under it), the picture, then ONE line lined up with the picture's own edges: Add to
  // cart at its bottom-left, Checkout right next to it, the price at its bottom-right. The description (Read more only when it is long) comes
  // under that line, as wide as the picture. No description = nothing shown. Checkout pays for the WHOLE Main Cart, like every other
  // Checkout (Salem, 2026-12-19: "When they click checkout? All items in their cart; are being checked out; unless they remove an item").
  // The payment-method bar stays gone: every product is paid in the uHub's own checkout panel.
  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="flex max-h-[90vh] max-w-4xl flex-col gap-0 overflow-y-auto p-0" data-product-detail-layout="title-top picture-middle under-picture-row">
        {/* 22.050 (Salem, miniSharePatch): the Share button sits right UNDER the X at the top right (the X is at right-4 top-4). */}
        {canShare && (
          <button type="button" onClick={() => void handleShare()} aria-label="Share this product" title="Share this product (copies a link that opens this close-up)"
            className="absolute right-2 top-10 z-10 flex flex-col items-center gap-0.5 rounded px-1 py-0.5 text-white opacity-80 hover:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
            style={{ background: 'transparent', border: 'none', cursor: 'pointer' }} data-product-detail-share>
            <Share2 className="h-4 w-4" />
            <span className="text-[10px] leading-none">Share</span>
          </button>
        )}
        {/* Top - Title */}
        <DialogHeader className="border-b border-gray-800 px-12 py-4 text-center sm:text-center" data-product-detail-title>
          <DialogTitle className="text-2xl font-bold sm:text-3xl">{product.name}</DialogTitle>
          {product.subtitle && <DialogDescription className="mt-1 text-base text-muted-foreground">{product.subtitle}</DialogDescription>}
          {/* 22.045 (Salem A): who sells it, right-aligned under the title */}
          {sellerName && <p className="mt-1 w-full text-right text-sm font-semibold text-gray-300" data-product-detail-seller>-{sellerName}</p>}
        </DialogHeader>

        {/* Middle - Picture, then (22.046, Salem A) the buy row lined up with the picture's own edges. 22.047 (Salem A): the description sits
            BESIDE the picture, in the empty space on its right, right under the "-<seller>" line (on a phone it goes under the buy row). */}
        <div className="flex flex-col items-center gap-4 p-4 sm:flex-row sm:items-start sm:justify-center sm:p-6" data-product-detail-middle>
          <div className="flex w-full flex-col sm:w-2/3" data-product-detail-column>
            <div className="flex w-full items-center justify-center overflow-hidden rounded bg-black" data-product-detail-picture>
              {product.image_url ? (
                <img src={product.image_url} alt={product.name} className="max-h-[52vh] max-w-full object-contain" />
              ) : (
                <div className="flex h-40 items-center justify-center text-muted-foreground">
                  No image available
                </div>
              )}
            </div>

            {/* 22.046 (Salem A): one line under the picture. Add to cart starts at the picture's bottom-left edge, Checkout sits right next to
                it, and the price ends at the picture's bottom-right edge. The row is exactly as wide as the picture's box (same column), never
                wraps, and keeps the same shape on a phone (smaller text there). */}
            {throughUnion ? (
            <div className="mt-3 flex w-full flex-nowrap items-center gap-2" data-product-detail-buy-row>
              <Button
                variant="ghost"
                onClick={handleAddToCart}
                className="uhub-store-action uhub-detail-cart-button h-10 shrink-0 gap-1.5 px-2 sm:h-11 sm:px-3"
                aria-label={user ? 'Add to cart' : 'Log in to add to cart'}
                title={user ? 'Add to cart' : 'Log in to add to cart'}
                data-product-detail-cart
              >
                <ShoppingCart className="h-5 w-5" />
                <span className="text-sm font-semibold">Add to cart</span>
              </Button>
              <Button
                type="button"
                onClick={handleCheckout}
                className="uhub-detail-checkout-button h-10 shrink-0 gap-1.5 px-3 sm:h-11 sm:px-4"
                aria-label={user ? 'Checkout' : 'Log in to check out'}
                title={user ? 'Check out everything in your cart, here in the checkout panel' : 'Log in to check out'}
                data-product-detail-checkout
              >
                <CreditCard className="h-5 w-5" />
                <span className="text-sm font-semibold">Checkout</span>
              </Button>
              <p className="ml-auto shrink-0 text-right text-xl font-bold leading-none text-orange-400 sm:text-3xl" data-product-detail-price>{priceText}</p>
            </div>
            ) : (
            <div className="mt-3 flex w-full flex-wrap items-center gap-2" data-product-detail-own-sale-row>
              <p className="min-w-0 flex-1 text-sm text-gray-200">{ownSaleText}</p>
              {paymentMethod === 'through_site' && sellerSite && (
                <a href={sellerSite} target="_blank" rel="noopener noreferrer nofollow"
                  className="uhub-detail-checkout-button inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md px-3 text-sm font-semibold sm:h-11 sm:px-4" data-product-detail-seller-site>
                  <ExternalLink className="h-5 w-5" />
                  <span>Seller's website</span>
                </a>
              )}
              <p className="ml-auto shrink-0 text-right text-xl font-bold leading-none text-orange-400 sm:text-3xl" data-product-detail-price>{priceText}</p>
            </div>
            )}

            {/* ~~{product.description || "No description available."}~~ (22.043: no description = nothing shown) */}
            {/* ~~{description && <div className="mt-3 w-full border-t border-gray-800 pt-3" data-product-detail-description-row>…</div>}~~
                (22.047, Salem A: "the description would look better underneath the author", in the black space right of the picture) */}
          </div>
          {description && <div className="w-full min-w-0 border-t border-gray-800 pt-3 sm:flex-1 sm:border-l sm:border-t-0 sm:pl-4 sm:pt-0" data-product-detail-description-side><ProductDescription text={description} lines={16} /></div>}
        </div>

        {/* ~~Under the picture: Description (left half) · Add to cart · Checkout · Price in one wrapping row~~ (22.046, Salem A: "almost like they
            were thrown in there": the row now lines up with the picture's edges, above) */}

        {/* Contact Seller - members' own products only, and not when they are bought on the seller's website */}
        {!isUnionProduct && paymentMethod !== 'through_site' && (
          user ? (
            <div className="mx-4 mb-4 rounded-lg border border-gray-700 bg-gray-800 p-4 sm:mx-6" data-product-detail-contact>
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                <Mail className="h-4 w-4 text-orange-400" />
                Contact Seller
              </h3>
              <Textarea
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                placeholder="Send a message to the seller..."
                className="mb-2 border-gray-600 bg-gray-900 text-white"
                rows={3}
              />
              <Button
                onClick={handleSendMessage}
                disabled={isSendingMessage || !messageText.trim()}
                className="w-full bg-orange-400 text-white hover:bg-orange-500"
              >
                {isSendingMessage ? 'Sending...' : 'Send Message'}
              </Button>
            </div>
          ) : (
            <div className="mx-4 mb-4 rounded-lg border border-gray-700 bg-gray-800 p-4 sm:mx-6">
              <p className="text-xs text-gray-300">Log in to contact the seller</p>
            </div>
          )
        )}
      </DialogContent>
    </Dialog>
  );
};

export default MainUhubFeatureV001ForProductDetailModal;
