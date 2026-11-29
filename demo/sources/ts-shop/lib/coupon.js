'use strict';

function couponDiscountCents(coupon, subtotalCents) {
  if (subtotalCents < coupon.minimumCents) return 0;
  return Math.round((subtotalCents * coupon.percentOff) / 100);
}

function normalizeCouponCode(raw) {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

module.exports = { couponDiscountCents, normalizeCouponCode };
