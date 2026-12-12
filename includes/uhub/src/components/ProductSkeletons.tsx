import React from 'react';

// Loading skeletons for product lists (final lag batch, 2026-12-12, Salem): shown while a store's products are on their way,
// instead of "Loading products..." or a wrong "No products" before the answer arrives.
const ProductSkeletons = ({ layout, count = 6 }: { layout: 'tiles' | 'rows'; count?: number }) => (
  <>
    {Array.from({ length: count }, (_, i) => layout === 'tiles'
      ? <div key={i} role="status" aria-label="Loading product" className="uhub-skeleton rounded-md h-24 border border-gray-800" />
      : <div key={i} role="status" aria-label="Loading product" className="border rounded p-2 flex items-center gap-2"><span className="uhub-skeleton w-8 h-8 rounded flex-shrink-0" /><span className="flex-1 space-y-1"><span className="uhub-skeleton block h-3 w-3/4 rounded" /><span className="uhub-skeleton block h-3 w-1/3 rounded" /></span></div>)}
  </>
);

export default ProductSkeletons;
