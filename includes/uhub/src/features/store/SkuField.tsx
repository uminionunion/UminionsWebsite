// README 21.007 (V3.06, Salem L): every product has its own SKU. It is the product's id in the WooCommerce store too, so no two
// products may share one. Members type one, or press "Make one" and the uHub makes one up. The server checks it again.
import React from 'react';
import { Input } from '../../components/ui/input';
import { Button } from '../../components/ui/button';

export const SKU_PATTERN = /^[A-Za-z0-9][A-Za-z0-9.,_-]{1,63}$/; // 22.031: commas allowed (iArt06,505.02.01A)
export const makeSkuSuggestion = (userId?: number | null) =>
  `U${userId || 0}-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;

export function SkuField({ value, onChange, userId }: { value: string; onChange: (value: string) => void; userId?: number | null }) {
  const bad = value.trim() !== '' && !SKU_PATTERN.test(value.trim());
  return (
    <div>
      <label className="block font-semibold mb-2" htmlFor="uhub-product-sku">SKU (required, your own code for this product)</label>
      <div className="flex gap-2">
        <Input
          id="uhub-product-sku"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="For example: BLUE-SHIRT-L"
          maxLength={64}
          required
          aria-invalid={bad}
        />
        <Button type="button" variant="outline" onClick={() => onChange(makeSkuSuggestion(userId))}>Make one</Button>
      </div>
      <p className={`mt-1 text-xs ${bad ? 'text-red-400' : 'text-gray-400'}`}>
        {bad ? 'Use 2 to 64 letters, numbers, dots, commas, dashes or underscores.' : 'No two products can share a SKU. Deleting the product deletes its SKU from the store too.'}
      </p>
    </div>
  );
}
