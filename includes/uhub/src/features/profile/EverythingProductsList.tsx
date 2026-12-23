import React, { useEffect, useMemo, useState, startTransition } from 'react';
import { Button } from '../../components/ui/button';
import { Search, ShoppingCart } from 'lucide-react';
import ProductQueuedImage from '../../components/ProductQueuedImage';
import ProductSkeletons from '../../components/ProductSkeletons';
import { sellsThroughUnion } from '../../lib/internal-cart'; // 22.061 (Salem, miniPatch)

interface Product {
  id: number;
  name: string;
  price?: number | null;
  image_url: string | null;
  store_type: string;
  user_id?: number;
  store_id?: number;
  sku_id?: string;
  payment_url?: string | null;
  payment_method?: string | null;
}

interface EverythingProductsListProps {
  products: Product[];
  isLoading: boolean;
  onProductView: (product: Product) => void;
  onAddToCart?: (product: Product) => void;
  error?: string;
  onRetry?: () => void;
}

const FIRST_ROWS = 40;
const STEP_ROWS = 60;

const EverythingProductsList: React.FC<EverythingProductsListProps> = ({ 
  products = [], 
  isLoading,
  onProductView,
  onAddToCart,
  error,
  onRetry
}) => {
  const shuffledProducts = useMemo(() => [...products].sort(() => Math.random() - 0.5), [products]);
  // Lag session 5 (13.026): drawing all 433 tiles at once froze the page ~0.65 s when the stores window opened.
  // The first 40 (more than fill the box) draw at once; the rest follow in steps of 60 as interruptible background work.
  const [shownCount, setShownCount] = useState(FIRST_ROWS);
  useEffect(() => { setShownCount(FIRST_ROWS); }, [shuffledProducts]);
  useEffect(() => {
    if (shownCount >= shuffledProducts.length) return;
    const timer = window.setTimeout(() => startTransition(() => setShownCount(count => count + STEP_ROWS)), 50);
    return () => window.clearTimeout(timer);
  }, [shownCount, shuffledProducts.length]);

  if (isLoading) {
    // Final lag batch (2026-12-12): loading skeletons instead of "Loading products...".
    return <div className="space-y-2"><ProductSkeletons layout="rows" count={8} /></div>;
  }

  if (error) {
    return <div role="alert" className="py-4 text-center text-red-400">
      <p>Products could not be loaded: {error}</p>
      {onRetry && <Button type="button" variant="outline" size="sm" onClick={onRetry}>Retry</Button>}
    </div>;
  }

  if (!products || products.length === 0) {
    return <div className="text-center text-muted-foreground py-4">No products available</div>;
  }

  return (
    <div className="everything-store-scrollable" style={{ maxHeight: '500px', overflow: 'hidden', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
      <div className="grid grid-cols-2 gap-3">
        {shuffledProducts.slice(0, shownCount).map((product) => (
          <div 
             key={product.id}
             className="border rounded-md p-2 cursor-pointer hover:border-orange-400 transition flex flex-col h-32 relative overflow-hidden"
             style={{ 
               background: 'linear-gradient(to bottom, #2a2a2a, #1a1a1a)',
             }}
             onClick={() => onProductView(product)}
             title="Click to view product details"
           >
            {product.image_url && <ProductQueuedImage src={product.image_url} queue="users" lazy alt="" className="absolute inset-0 h-full w-full object-cover" />}
            {/* Overlay for better text visibility */}
            <div className="absolute inset-0 bg-black bg-opacity-40"></div>

            {/* Product Details - ON TOP OF IMAGE */}
            <div className="relative z-10 mb-2 flex-shrink-0">
              <p className="font-semibold text-xs truncate text-white">{product.name}</p>
              {product.price && <p className="text-orange-400 text-xs font-semibold">${product.price.toFixed(2)}</p>}
            </div>

            {/* Spacer for middle area */}
            <div className="flex-1"></div>

            {/* Action Buttons - ON TOP OF IMAGE */}
            <div className="relative z-10 flex gap-1 flex-shrink-0">
              <Button 
                size="icon" 
                variant="ghost" 
                className="uhub-store-action h-7 w-7 flex-1"
                onClick={(e) => {
                  e.stopPropagation();
                  onProductView(product);
                }}
                title="View product details"
                aria-label={`View ${product.name} details`}
              >
                <Search className="h-4 w-4" />
              </Button>
              {onAddToCart && sellsThroughUnion(product) && ( /* 22.061: no cart for cash / website / Venmo items */
                <Button 
                  size="icon" 
                  variant="ghost" 
                  className="uhub-store-action h-7 w-7 flex-1"
                  onClick={(e) => { e.stopPropagation(); onAddToCart(product); }}
                  title="Add to cart"
                  aria-label={`Add ${product.name} to cart`}
                >
                  <ShoppingCart className="h-4 w-4" />
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default EverythingProductsList;
