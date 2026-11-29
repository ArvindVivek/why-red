export interface Coupon {
  code: string;
  percentOff: number;
  minimumCents: number;
}

// Returns the discount in cents for a cart subtotal, or 0 when the coupon does not apply.
export function couponDiscountCents(coupon: Coupon, subtotalCents: number): number {
  if (subtotalCents < coupon.minimumCents) return 0;
  return Math.round((subtotalCents * coupon.percentOff) / 100);
}

export function normalizeCouponCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}
