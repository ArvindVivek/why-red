"""Sales tax for invoices. Amounts are Decimal dollars; tax is rounded to whole cents."""

from decimal import ROUND_HALF_UP, Decimal

CENT = Decimal("0.01")


def tax_for(amount: Decimal, rate: Decimal) -> Decimal:
    """Tax on one invoice line. Half cents round up, as the tax office's worked examples do."""
    return (amount * rate).quantize(CENT, rounding=ROUND_HALF_UP)


def total_with_tax(amount: Decimal, rate: Decimal) -> Decimal:
    return amount + tax_for(amount, rate)
