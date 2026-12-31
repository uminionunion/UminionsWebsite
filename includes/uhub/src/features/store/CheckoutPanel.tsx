// README 21.011 (V3.06, Salem M): the right-side checkout panel.
// It slides in from the right with everything in the Main Cart: quantity +/-, remove, the size/colour choice for products that
// have them, then WooCommerce's own numbers (items, shipping, tax, total). "Checkout" at the bottom opens WooCommerce's checkout
// page inside the panel, where Stripe takes the payment. When the order is placed the panel says thank you and empties the cart.
// 22.043: the panel is drawn into uhubPortalRoot() (a `.uhub-root` box at the end of <body>). It was portaled straight into <body>,
// where the uHub's Tailwind classes don't work (tailwind.config `important: '.uhub-root'`), so pressing Checkout drew it with no
// styles at the very bottom of the page, out of sight: the button seemed to do nothing. Also new: a "quick buy" for one product
// (openQuickBuy in lib/woo-cart.ts, used by the Million-Pixel cash stacks) that puts only that product in the WooCommerce cart and
// opens the pay step at once, leaving the Main Cart alone.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { uhubPortalRoot } from '../../lib/uhub-portal';
import { ExternalLink, Loader2, Minus, Plus, ShoppingCart, Trash2, X } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { removeFromMainCart, requestLogin, useMainCart, MAIN_CART_UPDATED_EVENT, type MainCartEntry } from '../../lib/internal-cart';
import {
  OPEN_CHECKOUT_EVENT, ORDER_PLACED_EVENT, CHECKOUT_CLOSED_EVENT, addStoreItem, clearStoreCart, estimateShipping, fetchWooInfo, formatMinor, getStoreCart, removeStoreItem,
  selectShippingRate, setMainCartQuantity, stripTags, updateStoreItem, type QuickBuy, type StoreCart, type WooInfo,
} from '../../lib/woo-cart';
import { isNativeApp } from '../../lib/native-app';
import { CHECKOUT_ADDRESS_KEY } from '../../lib/forget-checkout';

type Line = { entry: MainCartEntry; info: WooInfo | null; wcId: number | null; problem: string | null; storeKey?: string };

const ADDRESS_KEY = CHECKOUT_ADDRESS_KEY; // 22.063: ~~'uhub-checkout-address'~~ (same key, forgotten on logout)

// 22.044 (G): what the thank-you screen says was bought. A PixelTicket pack = "Your PixelTickets are added";
// anything else is named ("Your Poster- UnionLegal#23 (2026) is added", "Your 3 items are added").
export const boughtPhrase = (quickName: string, cartNames: string[]): string => {
  const names = quickName ? [quickName] : cartNames;
  if (names.length && names.every(n => /pixel\s*tickets?/i.test(n))) return 'Your PixelTickets are added';
  if (names.length === 1) return `Your ${names[0]} is added`;
  if (names.length === 2) return `Your ${names[0]} and ${names[1]} are added`;
  if (names.length > 2) return `Your ${names.length} items are added`;
  return 'Your items are added';
};

const CheckoutPanel = ({ isLoggedIn }: { isLoggedIn: boolean }) => {
  const [open, setOpen] = useState(false);
  // 22.043: 'quick' = getting a quick-buy product into the WooCommerce cart before the pay step.
  const [mode, setMode] = useState<'cart' | 'quick' | 'pay' | 'done'>('cart');
  const [quick, setQuick] = useState<QuickBuy | null>(null);
  const [quickTry, setQuickTry] = useState(0);
  // ~~useMainCart(isLoggedIn && open)~~ (22.062, Salem: anyone can check out; a logged-out visitor's cart is their own browser's guest cart)
  const { cart, isLoading, reload } = useMainCart(open, !isLoggedIn);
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
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const quickRef = useRef(quick);
  const boughtNames = useRef<string[]>([]); // 22.044 (G): named on the thank-you screen
  quickRef.current = quick;
  const native = useMemo(() => isNativeApp(), []);

  useEffect(() => {
    // ~~const show = () => { setOpen(true); setMode('cart'); setError(null); syncedSig.current = ''; };~~ (22.043: + quick buy)
    const show = (event: Event) => {
      const asked = (event as CustomEvent<{ quickBuy?: QuickBuy } | null>).detail?.quickBuy;
      const item = asked && Number.isInteger(asked.wcId) && asked.wcId > 0 ? asked : null;
      setQuick(item);
      setOpen(true);
      setMode(item ? 'quick' : 'cart');
      setError(null);
      setStoreCart(null);
      syncedSig.current = '';
    };
    window.addEventListener(OPEN_CHECKOUT_EVENT, show);
    return () => window.removeEventListener(OPEN_CHECKOUT_EVENT, show);
  }, []);

  // 22.082: tell the umiRO window when the panel closes (it steps behind the panel while a unionTokens pack is being bought).
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) window.dispatchEvent(new CustomEvent(CHECKOUT_CLOSED_EVENT));
    wasOpen.current = open;
  }, [open]);

  // 22.062: logging in or out closes the panel, so one person's cart never stays on screen for the next.
  const wasLoggedIn = useRef(isLoggedIn);
  useEffect(() => {
    if (wasLoggedIn.current !== isLoggedIn) { setOpen(false); setInfo(null); setStoreCart(null); syncedSig.current = ''; }
    wasLoggedIn.current = isLoggedIn;
  }, [isLoggedIn]);

  // Which WooCommerce product each cart entry is.
  useEffect(() => {
    if (!open) return; // ~~|| !isLoggedIn~~ (22.062)
    const ids = cart.items.map(e => e.product_id).filter((id): id is number => !!id);
    const skus = cart.items.filter(e => !e.product_id && e.sku).map(e => String(e.sku));
    if (!ids.length && !skus.length) { setInfo({ bySku: {}, byProduct: {} }); return; }
    fetchWooInfo(ids, skus).then(setInfo).catch(failure => setError(failure.message));
  }, [open, cart.items]);

  const lines: Line[] = useMemo(() => cart.items.map(entry => {
    const found = !info ? null : entry.product_id ? info.byProduct[String(entry.product_id)] ?? null : entry.sku ? info.bySku[String(entry.sku).trim().toLowerCase()] ?? null : null;
    if (!info) return { entry, info: null, wcId: null, problem: null };
    if (entry.unavailable) return { entry, info: found, wcId: null, problem: 'No longer available.' };
    if (entry.paused) return { entry, info: found, wcId: null, problem: 'This seller\'s items are paused for now. Remove it to check out the rest.' }; // 22.062
    if (entry.own_sale) return { entry, info: found, wcId: null, problem: 'This seller takes payment directly (cash, their website or Venmo), not here. Remove it to check out the rest.' }; // 22.061 (Salem, miniPatch)
    if (!found) return { entry, info: null, wcId: null, problem: 'Not in the checkout store yet (no matching SKU in WooCommerce).' };
    // 22.043: a product moved to WooCommerce's Trash (or a draft) can't be bought; say so plainly, the rest still checks out.
    if (found.status === 'trash') return { entry, info: found, wcId: null, problem: 'Removed from the store, so it can\'t be bought. Remove it to check out the rest.' };
    if (found.status && found.status !== 'publish') return { entry, info: found, wcId: null, problem: 'Not for sale in the store right now. Remove it to check out the rest.' };
    // 22.062 (Salem: everyone can buy "anything (except pixel tickets)" without logging in): PixelTickets go into an account.
    if (!isLoggedIn && found.pixeltickets > 0) return { entry, info: found, wcId: null, problem: 'PixelTickets go into your uHub account, so please log in to buy them. Remove it to check out the rest.' };
    if (native && found.pixeltickets > 0) return { entry, info: found, wcId: null, problem: "PixelTickets aren't sold inside the app yet." }; // 22.057 (Salem: + "yet"): ~~'PixelTickets can be bought on www.uminion.com.'~~ (Apple 3.1.1: no pointing to buy digital items elsewhere, outside the US)
    if (found.type === 'variable') {
      const chosen = choices[entry.id];
      const variation = found.variations.find(v => v.wc_id === chosen);
      if (!variation) return { entry, info: found, wcId: null, problem: 'Choose an option.' };
      if (!variation.purchasable) return { entry, info: found, wcId: null, problem: 'That option is sold out.' };
      return { entry, info: found, wcId: variation.wc_id, problem: null };
    }
    if (!found.purchasable) return { entry, info: found, wcId: null, problem: 'Sold out or not for sale right now.' };
    return { entry, info: found, wcId: found.wc_id, problem: null };
  }), [cart.items, info, choices, native, isLoggedIn]);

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

  // 22.043: quick buy: only this product goes into the WooCommerce cart, then straight to the pay step.
  useEffect(() => {
    if (!open || mode !== 'quick' || !quick || !isLoggedIn) return;
    let cancelled = false;
    (async () => {
      setBusy(true);
      setError(null);
      try {
        await getStoreCart(); // gets the Store API's Nonce
        await clearStoreCart();
        const latest = await addStoreItem(quick.wcId, quick.quantity);
        if (!latest.items.some(item => item.id === quick.wcId)) throw new Error('The store did not take this item just now.');
        if (!cancelled) { setStoreCart(latest); setMode('pay'); }
      } catch (failure) {
        if (!cancelled) setError(failure instanceof Error ? failure.message : 'The store could not be reached.');
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => { cancelled = true; };
  }, [open, mode, quick, isLoggedIn, quickTry]);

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
    if (modeRef.current === 'done') return; // 22.043: the page's message and the frame's load can both say "order received"
    modeRef.current = 'done';
    boughtNames.current = lines.filter(l => l.wcId).map(l => l.info?.name || l.entry.name || 'Item');
    setMode('done');
    window.dispatchEvent(new CustomEvent(ORDER_PLACED_EVENT));
    syncedSig.current = '';
    if (quickRef.current) return; // 22.043: a quick buy never touches the Main Cart
    // The bought lines leave the Main Cart (WooCommerce already emptied its own cart).
    const bought = lines.filter(l => l.wcId).map(l => l.entry.id);
    for (const id of bought) { try { await removeFromMainCart(id); } catch { /* the cart can be tidied by hand */ } }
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
  const isQuick = Boolean(quick);
  // 22.044 (G): "Your PixelTickets are added as soon as the payment is confirmed! A receipt is on its way to your UmiMail."
  // (or whatever they bought, when it isn't PixelTickets)
  const doneWords = isLoggedIn
    ? `${boughtPhrase(isQuick ? quick?.name || '' : '', boughtNames.current)} as soon as the payment is confirmed! A receipt is on its way to your UmiMail.`
    // 22.062: a guest has no UmiMail: WooCommerce emails the receipt and order updates to the email typed at checkout.
    : 'Your order is placed. Your receipt and order updates are on their way to the email you typed at checkout.';
  const t = storeCart?.totals;
  const unit = t?.currency_minor_unit ?? 2;
  const symbol = t?.currency_symbol || '$';
  const storeErrors = (storeCart?.errors || []).map(e => stripTags(e.message)).filter(Boolean);

  return createPortal(
    <div className="uhub-checkout-backdrop fixed inset-0 z-[2147483000] flex justify-end bg-[#04121c]/60" onClick={() => setOpen(false)}>
      <aside
        className="uhub-checkout-panel uhub-checkout-blue flex h-full w-full max-w-[560px] flex-col text-white shadow-2xl animate-in slide-in-from-right"
        onClick={event => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Checkout"
      >
        <header className="flex items-center justify-between gap-2 border-b border-[#2f6f94] p-3">
          <h2 className="flex items-center gap-2 text-lg font-bold"><ShoppingCart className="h-5 w-5" />{mode === 'pay' || mode === 'quick' ? 'Pay' : mode === 'done' ? 'Thank you' : 'Checkout'}</h2>
          <div className="flex items-center gap-1">
            {/* 22.043: a quick buy has no cart to go back to */}
            {mode === 'pay' && !isQuick && <Button type="button" variant="ghost" size="sm" onClick={() => { setMode('cart'); syncedSig.current = ''; }}>Back to cart</Button>}
            <Button type="button" variant="ghost" size="icon" onClick={() => setOpen(false)} aria-label="Close checkout"><X className="h-5 w-5" /></Button>
          </div>
        </header>

        {/* ~~!isLoggedIn → "Please log in to check out."~~ (22.062: only a quick buy, which is always PixelTickets, needs a login) */}
        {!isLoggedIn && isQuick ? (
          <div className="p-4 text-sm text-[#d8ebf6]" data-checkout-login-for-tickets>
            <p className="mb-3">PixelTickets go into your uHub account, so please log in to buy them.</p>
            <Button type="button" size="sm" className="uhub-checkout-go" onClick={() => { setOpen(false); requestLogin(); }}>Log in</Button>
          </div>
        ) : mode === 'quick' ? (
          <div className="p-4 text-sm" data-checkout-quick>
            <p className="mb-2 font-semibold">{quick?.name}</p>
            {error ? (
              <>
                <p role="alert" className="mb-3 rounded border border-red-800 p-2 text-xs text-red-400">{error}</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" className="uhub-checkout-go" disabled={busy} onClick={() => setQuickTry(n => n + 1)}>Try again</Button>
                  {quick?.permalink && <a href={quick.permalink} target="_blank" rel="noopener" className="flex items-center gap-1 text-xs text-[#b9d6e8] underline">Open it in the store instead <ExternalLink className="h-3 w-3" /></a>}
                </div>
              </>
            ) : (
              <p className="flex items-center gap-2 text-[#b9d6e8]" role="status"><Loader2 className="h-4 w-4 animate-spin" />Getting the payment page ready</p>
            )}
          </div>
        ) : mode === 'pay' ? (
          <div className="flex min-h-0 flex-1 flex-col">
            {isQuick && <p className="border-b border-[#2f6f94] px-3 py-2 text-xs text-[#d8ebf6]" data-checkout-quick-pay>Buying {quick?.name}. Your Main Cart is left as it is.</p>}
            <iframe ref={frameRef} title="Checkout" src="/checkout/" allow="payment *" onLoad={onFrameLoad} className="min-h-0 w-full flex-1 border-0 bg-white" />
            <a href="/checkout/" target="_blank" rel="noopener" className="flex items-center justify-center gap-1 p-2 text-xs text-[#b9d6e8] underline">
              Open the checkout in its own page <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        ) : mode === 'done' ? (
          // 22.044 (G): ~~"Your order was placed." at the top~~ → Salem's words, in the centre of the panel.
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center p-6 text-center" data-checkout-done>
            <p className="mb-3 text-xl font-bold text-green-400" data-checkout-done-title>Thank-YOU, for supporting our Union!</p>
            <p className="max-w-sm text-base text-[#d8ebf6]" data-checkout-done-words>{doneWords}</p>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {(isLoading && !cart.items.length) || !info ? (
                <p className="flex items-center gap-2 py-6 text-sm text-[#b9d6e8]"><Loader2 className="h-4 w-4 animate-spin" />Getting your cart ready</p>
              ) : !cart.items.length ? (
                <p className="py-6 text-center text-sm text-[#b9d6e8]">Your cart is empty.</p>
              ) : (
                <ul className="flex flex-col gap-2" aria-label="Items">
                  {lines.map(line => {
                    const store = line.wcId ? storeCart?.items.find(item => item.id === line.wcId) : undefined;
                    return (
                      <li key={line.entry.id} className="rounded border border-[#2f6f94] p-2 text-sm">
                        <div className="flex items-start gap-2">
                          {(line.info?.image_url || line.entry.image_url) && <img src={line.info?.image_url || line.entry.image_url || ''} alt="" className="exclude-zoom h-12 w-12 flex-shrink-0 rounded object-cover" />}
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold">{line.info?.name || line.entry.name || 'Item'}</p>
                            <p className="text-xs text-[#b9d6e8]">
                              {store ? formatMinor(store.totals.line_total, store.totals.currency_minor_unit, symbol) : line.info?.price ? `$${line.info.price}` : line.entry.price || ''}
                            </p>
                            {line.info?.type === 'variable' && (
                              <select
                                className="mt-1 w-full rounded bg-[#0b2a40] p-1 text-xs"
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
                            {line.problem && <p className="mt-1 text-xs text-[#ffd98a]">{line.problem}</p>}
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
                <div className="mt-3 rounded border border-[#2f6f94] p-2 text-xs">
                  <p className="mb-1 font-semibold">Shipping estimate</p>
                  <div className="flex gap-1">
                    <input className="w-16 rounded bg-[#0b2a40] p-1" value={address.country} maxLength={2} aria-label="Country code" onChange={e => setAddress(a => ({ ...a, country: e.target.value.toUpperCase() }))} />
                    <input className="flex-1 rounded bg-[#0b2a40] p-1" value={address.postcode} placeholder="ZIP / postcode" aria-label="ZIP or postcode" onChange={e => setAddress(a => ({ ...a, postcode: e.target.value }))} />
                    <Button type="button" size="sm" variant="outline" className="border-[#5fa8d3] bg-[#0b2a40] text-white" disabled={busy} onClick={applyAddress}>Update</Button>
                  </div>
                  {/* 22.043: ~~<label>~~ now that the panel is inside the uHub: front-page.php's old `label { opacity: .4; font-size: 24px … }`
                      leaks into it (Quest 89), so each rate is a button with a radio dot. */}
                  {storeCart.shipping_rates.map(pkg => pkg.shipping_rates.map(rate => (
                    <button key={`${pkg.package_id}-${rate.rate_id}`} type="button" role="radio" aria-checked={rate.selected} disabled={busy}
                      onClick={() => chooseRate(pkg.package_id, rate.rate_id)} className="mt-1 flex w-full items-center gap-2 rounded bg-transparent p-1 text-left text-xs text-white hover:bg-[#0b2a40]">
                      <span aria-hidden className={`h-3 w-3 flex-shrink-0 rounded-full border border-[#9cc7e0] ${rate.selected ? 'bg-[#f5c542]' : 'bg-transparent'}`} />
                      {stripTags(rate.name)}: {formatMinor(rate.price, rate.currency_minor_unit, symbol)}
                    </button>
                  )))}
                </div>
              )}

              {/* 22.043: say it plainly when nothing in the cart can be bought (each line already says why) */}
              {info && lines.length > 0 && !ready.length && (
                <p className="mt-3 rounded border border-[#5fa8d3] p-2 text-xs text-[#ffe6a8]" data-checkout-nothing-ready>None of these items can be bought right now. The note under each one says why.</p>
              )}

              {(error || storeErrors.length > 0) && (
                <div role="alert" className="mt-3 rounded border border-red-800 p-2 text-xs text-red-400">{error || storeErrors.join(' ')}</div>
              )}
            </div>

            <footer className="border-t border-[#2f6f94] p-3 text-sm">
              {t && (
                <dl className="mb-2 grid grid-cols-2 gap-y-0.5 text-xs">
                  <dt className="text-[#b9d6e8]">Items</dt><dd className="text-right">{formatMinor(t.total_items, unit, symbol)}</dd>
                  <dt className="text-[#b9d6e8]">Shipping</dt><dd className="text-right">{t.total_shipping === null ? 'at checkout' : formatMinor(t.total_shipping, unit, symbol)}</dd>
                  <dt className="text-[#b9d6e8]">Tax</dt><dd className="text-right">{formatMinor(t.total_tax, unit, symbol)}</dd>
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
              <p className="mt-1 text-center text-[11px] text-[#9cc7e0]">Payment is taken by Stripe on the next page. Tax and shipping are final there.</p>
            </footer>
          </>
        )}
      </aside>
    </div>,
    // ~~document.body~~ (22.043: outside `.uhub-root` the panel had no styles at all and sat out of sight at the bottom of the page)
    uhubPortalRoot(),
  );
};

export default CheckoutPanel;
