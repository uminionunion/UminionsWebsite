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
import { ShoppingCart, Mail, CreditCard } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { addToMainCart, checkoutNow } from '../../lib/internal-cart';

// 22.044 (Salem B): the description under the picture, up to the halfway mark of the row. A few lines are shown; "Read more" appears
// only when the text is longer than that, and opens the rest in place ("Show less" closes it).
const ProductDescription = ({ text }: { text: string }) => {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element || open) return;
    setLong(element.scrollHeight > element.clientHeight + 2);
  }, [text, open]);
  return <div className="w-full min-w-0 sm:w-1/2" data-product-detail-description>
    <div ref={box} className="whitespace-pre-wrap text-sm text-gray-200"
      style={open ? undefined : { display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{text}</div>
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
  // right-side checkout panel. Every product pays there, never in a new tab (Salem E).
  const handleCheckout = () => { void checkoutNow(product, Boolean(user)); };

  // 22.043: ~~two panels: picture on the left, title / description / price / payment method on the right~~ (out of date).
  // 22.044 (Salem B): ~~the description to the right of the picture, then Add to cart | payment method | price~~ (out of date).
  // Title on top, picture in the middle, and everything else in one row UNDER the picture: the description (up to the halfway mark,
  // with "Read more" only when there is one and it is longer than fits), then Add to cart, Checkout and the price. The payment-method
  // bar is gone: every product is paid in the uHub's own checkout panel. No description = nothing shown (never "No description
  // available."). On a phone the description takes the whole width and the buttons and price go under it.
  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="flex max-h-[90vh] max-w-4xl flex-col gap-0 overflow-y-auto p-0" data-product-detail-layout="title-top picture-middle under-picture-row">
        {/* Top - Title */}
        <DialogHeader className="border-b border-gray-800 px-12 py-4 text-center sm:text-center" data-product-detail-title>
          <DialogTitle className="text-2xl font-bold sm:text-3xl">{product.name}</DialogTitle>
          {product.subtitle && <DialogDescription className="mt-1 text-base text-muted-foreground">{product.subtitle}</DialogDescription>}
          {/* 22.045 (Salem A): who sells it, right-aligned under the title */}
          {sellerName && <p className="mt-1 w-full text-right text-sm font-semibold text-gray-300" data-product-detail-seller>-{sellerName}</p>}
        </DialogHeader>

        {/* Middle - Picture */}
        <div className="flex flex-col items-center p-4 sm:p-6" data-product-detail-middle>
          <div className="flex w-full items-center justify-center overflow-hidden rounded bg-black sm:w-2/3" data-product-detail-picture>
            {product.image_url ? (
              <img src={product.image_url} alt={product.name} className="max-h-[52vh] max-w-full object-contain" />
            ) : (
              <div className="flex h-40 items-center justify-center text-muted-foreground">
                No image available
              </div>
            )}
          </div>
        </div>

        {/* Under the picture - Description (left half), Add to cart, Checkout, Price */}
        <div className="flex flex-wrap items-center gap-3 border-t border-gray-800 px-4 py-3 sm:flex-nowrap sm:px-6" data-product-detail-buy-row>
          {/* ~~{product.description || "No description available."}~~ (22.043: no description = nothing shown) */}
          {description && <ProductDescription text={description} />}
          <div className={`flex min-w-0 flex-wrap items-center gap-3 sm:flex-nowrap ${description ? 'w-full sm:w-1/2 sm:justify-end' : 'w-full justify-center'}`} data-product-detail-actions>
            <Button
              variant="ghost"
              onClick={handleAddToCart}
              className="uhub-store-action uhub-detail-cart-button h-12 shrink-0 gap-2 px-3"
              aria-label={user ? 'Add to cart' : 'Log in to add to cart'}
              title={user ? 'Add to cart' : 'Log in to add to cart'}
              data-product-detail-cart
            >
              <ShoppingCart className="h-6 w-6" />
              <span className="text-sm font-semibold">{user ? 'Add to cart' : 'Log in to add to cart'}</span>
            </Button>
            {/* ~~Payment Method box (Through the Union: add to cart, then pay here by card (Stripe))~~ (22.044, Salem B: a Checkout button instead) */}
            <Button
              type="button"
              onClick={handleCheckout}
              className="uhub-detail-checkout-button h-12 shrink-0 gap-2 px-4"
              aria-label={user ? 'Checkout' : 'Log in to check out'}
              title={user ? 'Pay for it here, in the checkout panel' : 'Log in to check out'}
              data-product-detail-checkout
            >
              <CreditCard className="h-5 w-5" />
              <span className="text-sm font-semibold">{user ? 'Checkout' : 'Log in to check out'}</span>
            </Button>
            {/* Price */}
            <p className="ml-auto shrink-0 text-2xl font-bold text-orange-400 sm:ml-0 sm:text-3xl" data-product-detail-price>{priceText}</p>
          </div>
        </div>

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
