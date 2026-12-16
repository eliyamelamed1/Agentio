'use strict';
const SHIPPING = 4.9;
const FREE_FROM = 50;
/** The order total: the items, then shipping (free from FREE_FROM). */
function total(items) {
  const sum = items.reduce((n, x) => n + x.price * x.qty, 0);
  const shipping = sum > FREE_FROM ? 0 : SHIPPING;
  return Math.round((sum + shipping) * 100) / 100;
}
module.exports = { total, SHIPPING, FREE_FROM };
