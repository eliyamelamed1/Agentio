// A shopping cart's total, in shekels. Money is counted in whole agorot.

export type Item = { name: string; price: number; qty: number };
export type Coupon = { kind: 'percent'; value: number } | { kind: 'fixed'; value: number };

export const VAT_PERCENT = 17;
const AGOROT = 100;

const toAgorot = (shekels: number): number => Math.round(shekels * AGOROT);
const halfUp = (n: number, d: number): number => Math.floor((n * 2 + d) / (2 * d));

export function cartTotal(items: Item[], coupon?: Coupon): number {
  let subtotal = 0;
  for (const item of items) {
    if (!Number.isInteger(item.qty) || item.qty <= 0) throw new RangeError(`bad quantity for ${item.name}: ${item.qty}`);
    if (item.price < 0) throw new RangeError(`negative price for ${item.name}: ${item.price}`);
    subtotal += toAgorot(item.price) * item.qty;
  }
  let discount = 0;
  if (coupon?.kind === 'percent') discount = halfUp(subtotal * coupon.value, 100);
  if (coupon?.kind === 'fixed') discount = toAgorot(coupon.value);
  discount = Math.min(discount, subtotal);
  const net = subtotal - discount;
  const vat = halfUp(net * VAT_PERCENT, 100);
  return (net + vat) / AGOROT;
}
