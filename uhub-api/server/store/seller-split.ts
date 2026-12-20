// README 22.047 + 23.5 (Salem, 2026-12-19): how a member's sale is split once it is approved.
//   "Its sellers responsibility to cover." "Should be seller. … Comes out of their total. The 3% to union goes last."
//   "Union doesnt pay. Its just a middle man. Seller covers all costs like so."
//
//   gross    = what the buyer paid for this line: item + its sales tax + its share of shipping
//   - tax    = the line's sales tax (kept for the state, ledger account `sales_tax`)
//   - fee    = the line's share of Stripe's card fee for the order (ledger account `card_fee`): Stripe's real fee when WooCommerce has it
//              (`_stripe_fee`), otherwise an estimate (2.9% + 30¢ of the order, Stripe's US card price) marked "estimate" and replaced by
//              the real fee as soon as it is known, while the sale is still held. Seller lines round their share UP, so no cent of a seller's
//              cost lands on the Union.
//   = base;  seller = 97% of base (rounded down) as unionDollars; union = the rest (the Union's 3%, taken last).
//   If the costs are bigger than the sale (a tiny item), the seller gets 0 and owes the difference (`shortfall`, ledger `seller_debt`).
export const SELLER_SHARE = 0.97;
export const CARD_FEE_ESTIMATE = { percent: 0.029, fixedCents: 30 };

export function estimateOrderFee(orderTotalCents: number) {
  return orderTotalCents > 0 ? Math.round(orderTotalCents * CARD_FEE_ESTIMATE.percent) + CARD_FEE_ESTIMATE.fixedCents : 0;
}
/** This line's share of the order's card fee, rounded up (never more than the line itself). */
export function lineFeeShare(orderFeeCents: number, orderTotalCents: number, lineGrossCents: number) {
  if (orderFeeCents <= 0 || orderTotalCents <= 0 || lineGrossCents <= 0) return 0;
  return Math.min(lineGrossCents, Math.ceil(orderFeeCents * lineGrossCents / orderTotalCents));
}
export type SaleSplit = { gross: number; tax: number; fee: number; base: number; seller: number; union: number; shortfall: number };
/** Seller pays the tax and the card fee first; the Union's 3% comes last. */
export function splitSale(grossCents: number, taxCents: number, feeCents: number): SaleSplit {
  const gross = Math.max(0, Math.trunc(grossCents));
  const tax = Math.max(0, Math.min(gross, Math.trunc(taxCents)));
  const fee = Math.max(0, Math.trunc(feeCents));
  const base = gross - tax - fee;
  if (base <= 0) return { gross, tax, fee, base, seller: 0, union: 0, shortfall: -base };
  const seller = Math.floor(base * SELLER_SHARE);
  return { gross, tax, fee, base, seller, union: base - seller, shortfall: 0 };
}
