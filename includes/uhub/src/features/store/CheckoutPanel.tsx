// README 21.011 (V3.06, Salem M): the right-side checkout panel.
// It slides in from the right with everything in the Main Cart: quantity +/-, remove, the size/colour choice for products that
// have them, then WooCommerce's own numbers (items, shipping, tax, total). "Checkout" at the bottom opens WooCommerce's checkout
// page inside the panel, where Stripe takes the payment. When the order is placed the panel says thank you and empties the cart.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ExternalLink, Loader2, Minus, Plus, ShoppingCart, Trash2, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { removeFromMainCart, useMainCart, MAIN_CART_UPDATED_EVENT, type MainCartEntry } from '../../lib/internal-cart';
import {
  OPEN_CHECKOUT_EVENT, addStoreItem, clearStoreCart, estimateShipping, fetchWooInfo, formatMinor, getStoreCart, removeStoreItem,
  selectShippingRate, setMainCartQuantity, stripTags, updateStoreItem, type StoreCart, type WooInfo,
} from '../../lib/woo-cart';
import { isNativeApp } from '../../lib/native-app';

type Line = { entry: MainCartEntry; info: WooInfo | null; wcId: number | null; problem: string | null; storeKey?: string };

const ADDRESS_KEY = 'uhub-checkout-address';

const CheckoutPanel = ({ isLoggedIn }: { isLoggedIn: boolean }) => {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'cart' | 'pay' | 'done'>('cart');
  const { cart, isLoading, reload } = useMainCart(isLoggedIn && open);
  const [info, setInfo] = useState<{ bySku: Record<string, WooInfo>; byProduct: Record<string, WooInfo | null> } | null>(null);
  const [choices, setChoices] = useState<Record<number, number>>({});
  const [storeCart, setStoreCart] = useState<StoreCart | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [address, setAddress] = useState(() => {
    try { return JSON.parse(localStorage.getItem(ADDRESS_KEY) || '') as { country: string; postcode: string }; } catch { return { country: 'US', postcode: '' }; }
  });
  const syncedSig = useRef('');
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const native = useMemo(() => isNativeApp(), []);

  useEffect(() => {
    const show = () => { setOpen(true); setMode('cart'); setError(null); syncedSig.current = ''; };
    window.addEventListener(OPEN_CHECKOUT_EVENT, show);
    return () => window.removeEventListener(OPEN_CHECKOUT_EVENT, show);
  }, []);

  // Which WooCommerce product each cart entry is.
  useEffect(() => {
    if (!open || !isLoggedIn) return;
    const ids = cart.items.map(e => e.product_id).filter((id): id is number => !!id);
    const skus = cart.items.filter(e => !e.product_id && e.sku).map(e => String(e.sku));
    if (!ids.length && !skus.length) { setInfo({ bySku: {}, byProduct: {} }); return; }
    fetchWooInfo(ids, skus).then(setInfo).catch(failure => setError(failure.message));
  }, [open, isLoggedIn, cart.items]);

  const lines: Line[] = useMemo(() => cart.items.map(entry => {
    const found = !info ? null : entry.product_id ? info.byProduct[String(entry.product_id)] ?? null : entry.sku ? info.bySku[String(entry.sku).trim().toLowerCase()] ?? null : null;
    if (!info) return { entry, info: null, wcId: null, problem: null };
    if (entry.unavailable) return { entry, info: found, wcId: null, problem: 'No longer available.' };
    if (!found) return { entry, info: null, wcId: null, problem: 'Not in the checkout store yet (no matching SKU in WooCommerce).' };
    if (native && found.pixeltickets > 0) return { entry, info: found, wcId: null, problem: 'PixelTickets can be bought on www.uminion.com.' };
    if (found.type === 'variable') {
      const chosen = choices[entry.id];
      const variation = found.variations.find(v => v.wc_id === chosen);
      if (!variation) return { entry, info: found, wcId: null, problem: 'Choose an option.' };
      if (!variation.purchasable) return { entry, info: found, wcId: null, problem: 'That option is sold out.' };
      return { entry, info: found, wcId: variation.wc_id, problem: null };
    }
    if (!found.purchasable) return { entry, info: found, wcId: null, problem: 'Sold out or not for sale right now.' };
    return { entry, info: found, wcId: found.wc_id, problem: null };
  }), [cart.items, info, choices, native]);

  const ready = lines.filter(l => l.wcId);
  const signature = JSON.stringify(ready.map(l => [l.wcId, l.entry.quantity]));

  // Copy the ready lines into the WooCommerce cart (only when they changed).
  useEffect(() => {
    if (!open || !info || mode !== 'cart' || signature === syncedSig.current) return;
    let cancelled = false;
    (async () => {
      setBusy(true);
      setError(null);
      try {
        await getStoreCart(); // gets the Store API's Nonce
        await clearStoreCart();
        let latest: StoreCart | null = null;
        for (const line of ready) latest = await addStoreItem(line.wcId!, line.entry.quantity);
        if (!latest) latest = await getStoreCart();
        if (address.postcode && latest.needs_shipping) latest = await estimateShipping({ country: address.country, postcode: address.postcode });
        if (!cancelled) { setStoreCart(latest); syncedSig.current = signature; }
      } catch (failure) {
        if (!cancelled) setError(failure instanceof Error ? failure.message : 'The store could not be reached.');
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, info, signature, mode]);

  const storeKeyFor = (line: Line) => storeCart?.items.find(item => item.id === line.wcId)?.key;

  const changeQuantity = async (line: Line, quantity: number) => {
    if (quantity < 1 || quantity > 99) return;
    setBusy(true);
    setError(null);
    try {
      const key = storeKeyFor(line);
      if (key) {
        setStoreCart(await updateStoreItem(key, quantity));
        syncedSig.current = JSON.stringify(ready.map(l => [l.wcId, l.entry.id === line.entry.id ? quantity : l.entry.quantity]));
      }
      await setMainCartQuantity(line.entry.id, quantity);
      window.dispatchEvent(new CustomEvent(MAIN_CART_UPDATED_EVENT));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The quantity could not be changed.');
    } finally { setBusy(false); }
  };

  const removeLine = async (line: Line) => {
    setBusy(true);
    try {
      const key = storeKeyFor(line);
      if (key) {
        setStoreCart(await removeStoreItem(key));
        syncedSig.current = JSON.stringify(ready.filter(l => l.entry.id !== line.entry.id).map(l => [l.wcId, l.entry.quantity]));
      }
      await removeFromMainCart(line.entry.id);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'It could not be removed.');
    } finally { setBusy(false); }
  };

  const applyAddress = async () => {
    localStorage.setItem(ADDRESS_KEY, JSON.stringify(address));
    if (!address.postcode) return;
    setBusy(true);
    try { setStoreCart(await estimateShipping({ country: address.country || 'US', postcode: address.postcode })); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Shipping could not be worked out.'); }
    finally { setBusy(false); }
  };

  const chooseRate = async (packageId: number, rateId: string) => {
    setBusy(true);
    try { setStoreCart(await selectShippingRate(packageId, rateId)); } catch (failure) { setError((failure as Error).message); } finally { setBusy(false); }
  };

  const finish = useCallback(async () => {
    setMode('done');
    // The bought lines leave the Main Cart (WooCommerce already emptied its own cart).
    const bought = lines.filter(l => l.wcId).map(l => l.entry.id);
    for (const id of bought) { try { await removeFromMainCart(id); } catch { /* the cart can be tidied by hand */ } }
    syncedSig.current = '';
    reload();
  }, [lines, reload]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin === window.location.origin && event.data?.type === 'uminion-order-received') void finish();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [finish]);

  const onFrameLoad = () => {
    try {
      const path = frameRef.current?.contentWindow?.location.pathname || '';
      if (/order-received/.test(path)) void finish();
    } catch { /* another site (a bank's check page): keep waiting */ }
  };

  if (!open) return null;
  const t = storeCart?.totals;
  const unit = t?.currency_minor_unit ?? 2;
  const symbol = t?.currency_symbol || '$';
  const storeErrors = (storeCart?.errors || []).map(e => stripTags(e.message)).filter(Boolean);

  return createPortal(
    <div className="uhub-checkout-backdrop fixed inset-0 z-[2147483000] flex justify-end bg-black/50" onClick={() => setOpen(false)}>
      <aside
        className="uhub-checkout-panel flex h-full w-full max-w-[560px] flex-col bg-gray-950 text-white shadow-2xl animate-in slide-in-from-right"
        onClick={event => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Checkout"
      >
        <header className="flex items-center justify-between gap-2 border-b border-gray-800 p-3">
          <h2 className="flex items-center gap-2 text-lg font-bold"><ShoppingCart className="h-5 w-5" />{mode === 'pay' ? 'Pay' : mode === 'done' ? 'Thank you' : 'Checkout'}</h2>
          <div className="flex items-center gap-1">
            {mode === 'pay' && <Button type="button" variant="ghost" size="sm" onClick={() => { setMode('cart'); syncedSig.current = ''; }}>Back to cart</Button>}
            <Button type="button" variant="ghost" size="icon" onClick={() => setOpen(false)} aria-label="Close checkout"><X className="h-5 w-5" /></Button>
          </div>
        </header>

        {!isLoggedIn ? (
          <p className="p-4 text-sm text-gray-300">Please log in to check out.</p>
        ) : mode === 'pay' ? (
          <div className="flex min-h-0 flex-1 flex-col">
            <iframe ref={frameRef} title="Checkout" src="/checkout/" allow="payment *" onLoad={onFrameLoad} className="min-h-0 w-full flex-1 border-0 bg-white" />
            <a href="/checkout/" target="_blank" rel="noopener" className="flex items-center justify-center gap-1 p-2 text-xs text-gray-400 underline">
              Open the checkout in its own page <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        ) : mode === 'done' ? (
          <div className="p-4 text-sm">
            <p className="mb-2 text-base font-semibold text-green-400">Your order was placed.</p>
            <p className="text-gray-300">A receipt is on its way to your email and to your UmiMail. You can follow it in Settings → My orders.</p>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {(isLoading && !cart.items.length) || !info ? (
                <p className="flex items-center gap-2 py-6 text-sm text-gray-400"><Loader2 className="h-4 w-4 animate-spin" />Getting your cart ready</p>
              ) : !cart.items.length ? (
                <p className="py-6 text-center text-sm text-gray-400">Your cart is empty.</p>
              ) : (
                <ul className="flex flex-col gap-2" aria-label="Items">
                  {lines.map(line => {
                    const store = line.wcId ? storeCart?.items.find(item => item.id === line.wcId) : undefined;
                    return (
                      <li key={line.entry.id} className="rounded border border-gray-800 p-2 text-sm">
                        <div className="flex items-start gap-2">
                          {(line.info?.image_url || line.entry.image_url) && <img src={line.info?.image_url || line.entry.image_url || ''} alt="" className="exclude-zoom h-12 w-12 flex-shrink-0 rounded object-cover" />}
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold">{line.info?.name || line.entry.name || 'Item'}</p>
                            <p className="text-xs text-gray-400">
                              {store ? formatMinor(store.totals.line_total, store.totals.currency_minor_unit, symbol) : line.info?.price ? `$${line.info.price}` : line.entry.price || ''}
                            </p>
                            {line.info?.type === 'variable' && (
                              <select
                                className="mt-1 w-full rounded bg-gray-900 p-1 text-xs"
                                value={choices[line.entry.id] || ''}
                                onChange={event => setChoices(current => ({ ...current, [line.entry.id]: Number(event.target.value) }))}
                                aria-label="Choose an option"
                              >
                                <option value="">Choose…</option>
                                {line.info.variations.map(v => (
                                  <option key={v.wc_id} value={v.wc_id} disabled={!v.purchasable}>
                                    {Object.values(v.attributes || {}).filter(Boolean).join(' / ') || v.name}{v.price ? ` ($${v.price})` : ''}{v.purchasable ? '' : ' (sold out)'}
                                  </option>
                                ))}
                              </select>
                            )}
                            {line.problem && <p className="mt-1 text-xs text-amber-400">{line.problem}</p>}
                          </div>
                          <div className="flex items-center gap-1">
                            <Button type="button" variant="ghost" size="icon" className="h-7 w-7" disabled={busy || line.entry.quantity <= 1} onClick={() => changeQuantity(line, line.entry.quantity - 1)} aria-label="One fewer"><Minus className="h-4 w-4" /></Button>
                            <span className="w-6 text-center" aria-label="Quantity">{line.entry.quantity}</span>
                            <Button type="button" variant="ghost" size="icon" className="h-7 w-7" disabled={busy || line.entry.quantity >= 99} onClick={() => changeQuantity(line, line.entry.quantity + 1)} aria-label="One more"><Plus className="h-4 w-4" /></Button>
                            <Button type="button" variant="ghost" size="icon" className="h-7 w-7" disabled={busy} onClick={() => removeLine(line)} aria-label="Remove"><Trash2 className="h-4 w-4" /></Button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {storeCart?.needs_shipping && (
                <div className="mt-3 rounded border border-gray-800 p-2 text-xs">
                  <p className="mb-1 font-semibold">Shipping estimate</p>
                  <div className="flex gap-1">
                    <input className="w-16 rounded bg-gray-900 p-1" value={address.country} maxLength={2} aria-label="Country code" onChange={e => setAddress(a => ({ ...a, country: e.target.value.toUpperCase() }))} />
                    <input className="flex-1 rounded bg-gray-900 p-1" value={address.postcode} placeholder="ZIP / postcode" aria-label="ZIP or postcode" onChange={e => setAddress(a => ({ ...a, postcode: e.target.value }))} />
                    <Button type="button" size="sm" variant="outline" disabled={busy} onClick={applyAddress}>Update</Button>
                  </div>
                  {storeCart.shipping_rates.map(pkg => pkg.shipping_rates.map(rate => (
                    <label key={`${pkg.package_id}-${rate.rate_id}`} className="mt-1 flex items-center gap-2">
                      <input type="radio" name={`rate-${pkg.package_id}`} checked={rate.selected} onChange={() => chooseRate(pkg.package_id, rate.rate_id)} />
                      {stripTags(rate.name)}: {formatMinor(rate.price, rate.currency_minor_unit, symbol)}
                    </label>
                  )))}
                </div>
              )}

              {(error || storeErrors.length > 0) && (
                <div role="alert" className="mt-3 rounded border border-red-800 p-2 text-xs text-red-400">{error || storeErrors.join(' ')}</div>
              )}
            </div>

            <footer className="border-t border-gray-800 p-3 text-sm">
              {t && (
                <dl className="mb-2 grid grid-cols-2 gap-y-0.5 text-xs">
                  <dt className="text-gray-400">Items</dt><dd className="text-right">{formatMinor(t.total_items, unit, symbol)}</dd>
                  <dt className="text-gray-400">Shipping</dt><dd className="text-right">{t.total_shipping === null ? 'at checkout' : formatMinor(t.total_shipping, unit, symbol)}</dd>
                  <dt className="text-gray-400">Tax</dt><dd className="text-right">{formatMinor(t.total_tax, unit, symbol)}</dd>
                  <dt className="font-semibold">Total</dt><dd className="text-right font-semibold">{formatMinor(t.total_price, unit, symbol)} {t.currency_code}</dd>
                </dl>
              )}
              <Button
                type="button"
                className="uhub-checkout-go h-11 w-full"
                disabled={busy || !ready.length || !storeCart?.items.length || signature !== syncedSig.current}
                onClick={() => setMode('pay')}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : `Checkout${ready.length < lines.length && ready.length ? ` (${ready.length} of ${lines.length} items)` : ''}`}
              </Button>
              <p className="mt-1 text-center text-[11px] text-gray-500">Payment is taken by Stripe on the next page. Tax and shipping are final there.</p>
            </footer>
          </>
        )}
      </aside>
    </div>,
    document.body,
  );
};

export default CheckoutPanel;
