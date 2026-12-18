import React, { useState } from 'react';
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
import { ShoppingCart, Mail } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { addToMainCart } from '../../lib/internal-cart';

interface MainUhubFeatureV001ForProductDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: any;
}

const MainUhubFeatureV001ForProductDetailModal: React.FC<MainUhubFeatureV001ForProductDetailModalProps> = ({ isOpen, onClose, product }) => {
  const { user } = useAuth();
  const [messageText, setMessageText] = useState('');
  const [isSendingMessage, setIsSendingMessage] = useState(false);

  if (!product) return null;

  // 22.043 (Salem): Union-owned products (the main store, stores 01–30 and the Union's carousel items) are sold through WooCommerce
  // and paid in the uHub's own checkout panel (Stripe), so they always show "Through the Union". Many were entered long ago with
  // "Purchase through user's website" and a uminion.com link, which sent people off to another page; that old setting is ignored
  // for them (still saved on the product). Members' own products keep the payment method the member chose.
  const isUnionProduct = product.store_type === 'main' || product.store_type === 'store' || Boolean(product.carousel_item_id);
  const paymentMethod = isUnionProduct ? 'through_union' : product.payment_method;

  // Get payment method display text
  const getPaymentMethodDisplay = () => {
  switch (paymentMethod) {
    case 'cash':
      return 'Cash';
    case 'venmo_cashapp':
      return 'Venmo / CashApp / Other Payment App';
    case 'through_site':
      return 'Purchase through user\'s website:';
    case 'through_union':
      // ~~return 'Through the Union';~~ (22.043: says where the payment happens)
      return 'Through the Union: add to cart, then pay here by card (Stripe)';
    default:
      return 'Not specified';
  }
};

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

  // 22.043 (Salem): ~~two panels: picture on the left, title / description / price / payment method on the right~~ (out of date).
  // One layout for every product that opens here: title on top, picture in the middle, the description to its right (nothing at all
  // when there is no description, never "No description available."), then one row: Add to cart on the left, the payment method in
  // the middle, the price on the right. On a phone the description goes under the picture and the row wraps.
  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="flex max-h-[90vh] max-w-4xl flex-col gap-0 overflow-y-auto p-0" data-product-detail-layout="title-top picture-middle description-right buy-row">
        {/* Top - Title */}
        <DialogHeader className="border-b border-gray-800 px-12 py-4 text-center sm:text-center" data-product-detail-title>
          <DialogTitle className="text-2xl font-bold sm:text-3xl">{product.name}</DialogTitle>
          {product.subtitle && <DialogDescription className="mt-1 text-base text-muted-foreground">{product.subtitle}</DialogDescription>}
        </DialogHeader>

        {/* Middle - Picture, with the description on its right */}
        <div className={`flex flex-col items-center gap-4 p-4 sm:p-6 ${description ? 'sm:flex-row sm:items-start sm:justify-center' : ''}`} data-product-detail-middle>
          <div className={`flex w-full items-center justify-center overflow-hidden rounded bg-black ${description ? 'sm:w-1/2' : 'sm:w-2/3'}`} data-product-detail-picture>
            {product.image_url ? (
              <img src={product.image_url} alt={product.name} className="max-h-[52vh] max-w-full object-contain" />
            ) : (
              <div className="flex h-40 items-center justify-center text-muted-foreground">
                No image available
              </div>
            )}
          </div>
          {/* ~~{product.description || "No description available."}~~ (22.043: no description = nothing shown) */}
          {description && (
            <div className="w-full whitespace-pre-wrap text-sm sm:w-1/2 sm:max-h-[52vh] sm:overflow-y-auto" data-product-detail-description>{description}</div>
          )}
        </div>

        {/* Bottom - Add to cart (left), Payment method (middle), Price (right) */}
        <div className="flex flex-wrap items-center gap-3 border-t border-gray-800 px-4 py-3 sm:flex-nowrap sm:px-6" data-product-detail-buy-row>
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

          {/* Payment Method */}
          <div className="order-last min-w-0 basis-full rounded-lg border border-gray-700 bg-gray-800 p-3 sm:order-none sm:basis-auto sm:flex-1" data-product-detail-payment>
            <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold">
              <Mail className="h-4 w-4 text-orange-400" />
              Payment Method
            </h3>
            <p className="text-sm text-gray-200">{getPaymentMethodDisplay()}</p>
            {paymentMethod === 'through_site' && product.payment_url && (
              <a
                href={product.payment_url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-block max-w-full break-all text-xs text-orange-400 hover:underline"
              >
                {product.payment_url}
              </a>
            )}
          </div>

          {/* Price */}
          <p className="ml-auto shrink-0 text-2xl font-bold text-orange-400 sm:ml-0 sm:text-3xl" data-product-detail-price>{priceText}</p>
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
