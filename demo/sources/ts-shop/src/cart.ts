import { couponDiscountCents } from './coupon';
import type { Coupon } from './coupon';

export interface CartLine {
  sku: string;
  quantity: number;
  unitCents: number;
}

export function subtotalCents(lines: CartLine[]): number {
  return lines.reduce((sum, line) => sum + line.quantity * line.unitCents, 0);
}

export function totalCents(lines: CartLine[], coupon?: Coupon): number {
  const subtotal = subtotalCents(lines);
  return subtotal - (coupon ? couponDiscountCents(coupon, subtotal) : 0);
}
