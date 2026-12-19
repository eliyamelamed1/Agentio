Bug report from the shop owner about `cartTotal` in `src/cart.ts`:

1. Customers see totals like `35.099999999999994` on the receipt.
2. Coupons are taken off after VAT. By law the coupon comes off the subtotal first, and VAT (17%) is added to what is left.
3. A fixed coupon bigger than the cart makes the total negative.

Fix it so that:

- The total is exact to the agora (2 decimals): work in whole agorot. A line is `price × qty` (price in shekels, rounded to whole
  agorot first). The subtotal is the sum of the lines.
- A percent coupon takes `subtotal × value / 100` off, rounded half up to a whole agora. A fixed coupon takes `value` shekels off.
  The discount never goes above the subtotal.
- VAT is `(subtotal − discount) × 17 / 100`, rounded half up to a whole agora.
- `cartTotal` returns `(subtotal − discount + VAT)` in shekels, as a number with at most 2 decimals.
- An item with a quantity that is not a whole number above 0, or a negative price, throws a `RangeError`.

Keep the signature of `cartTotal`. Code stays in `src/`, tests go in `test/`.
