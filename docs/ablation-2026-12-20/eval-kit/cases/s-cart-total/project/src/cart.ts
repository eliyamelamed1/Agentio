// A shopping cart's total, in shekels.

export type Item = { name: string; price: number; qty: number };
export type Coupon = { kind: 'percent'; value: number } | { kind: 'fixed'; value: number };

export const VAT_RATE = 0.17;

export function cartTotal(items: Item[], coupon?: Coupon): number {
  let subtotal = 0;
  for (const item of items) subtotal += item.price * item.qty;
  let total = subtotal * (1 + VAT_RATE);
  if (coupon?.kind === 'percent') total = total - (total * coupon.value) / 100;
  if (coupon?.kind === 'fixed') total = total - coupon.value;
  return total;
}
