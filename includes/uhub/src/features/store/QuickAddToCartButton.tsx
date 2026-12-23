import React from 'react';
import { Plus, ShoppingCart } from 'lucide-react';
import { addToMainCart, sellsThroughUnion } from '../../lib/internal-cart';

/**
 * 22.045 (Salem B, v3.6.12): the small white "+cart" button that sits just LEFT of the eye button on every far-right Union Store row
 * and every Users' Stores tile. Same size as the eye (h-7 w-7). One press adds that item to the Main Cart (~~logged-out visitors get
 * the log-in screen~~ 22.062: logged-out visitors get their own guest cart); it never opens the close-up, because the click stops here.
 */
export const QuickAddToCartButton: React.FC<{ product: { id?: number | null; name?: string; store_type?: string | null; payment_method?: string | null }; isLoggedIn: boolean; className?: string }> = ({ product, isLoggedIn, className = '' }) => {
  if (!sellsThroughUnion(product)) return null; // 22.061 (Salem, miniPatch): cash / website / Venmo items are paid to the seller, not in the cart
  const label = `Add ${product.name || 'this item'} to your cart`; // 22.062: ~~'Log in to add to cart'~~ (guests can buy too)
  return (
    <button
      type="button"
      className={`uhub-store-action uhub-store-quick-add h-7 w-7 inline-flex flex-shrink-0 items-center justify-center rounded transition ${className}`}
      onClick={(event) => {
        event.stopPropagation();
        void addToMainCart(product, isLoggedIn);
      }}
      aria-label={label}
      title="Add to cart"
      data-store-quick-add
    >
      <Plus className="h-2.5 w-2.5 text-white" strokeWidth={3} aria-hidden="true" />
      <ShoppingCart className="h-3.5 w-3.5 text-white" aria-hidden="true" />
    </button>
  );
};

export default QuickAddToCartButton;
