"""Invoice totals built from lines."""

from dataclasses import dataclass
from decimal import Decimal

from billing.tax import tax_for


@dataclass(frozen=True)
class Line:
    description: str
    quantity: int
    unit_price: Decimal


def subtotal(lines: list[Line]) -> Decimal:
    return sum((line.unit_price * line.quantity for line in lines), Decimal("0"))


def invoice_total(lines: list[Line], rate: Decimal) -> Decimal:
    amount = subtotal(lines)
    return amount + tax_for(amount, rate)
