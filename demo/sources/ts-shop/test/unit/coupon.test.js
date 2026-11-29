'use strict';

const { couponDiscountCents, normalizeCouponCode } = require('../../lib/coupon');

describe('coupons', () => {
  const tenOff = { code: 'TEN', percentOff: 10, minimumCents: 2000 };

  test('takes ten percent off a qualifying cart', () => {
    expect(couponDiscountCents(tenOff, 5000)).toBe(500);
  });

  test('ignores carts under the minimum', () => {
    expect(couponDiscountCents(tenOff, 1999)).toBe(0);
  });

  test('normalizes typed codes', () => {
    expect(normalizeCouponCode('  ten off ')).toBe('TENOFF');
  });
});
