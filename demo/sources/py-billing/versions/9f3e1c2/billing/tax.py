"""Sales tax for invoices. Amounts are Decimal dollars; tax is rounded to whole cents."""

from decimal import ROUND_HALF_EVEN, Decimal

CENT = Decimal("0.01")


def tax_for(amount: Decimal, rate: Decimal) -> Decimal:
    """Tax on one invoice line (SHOP-150: use banker's rounding so totals match the ledger export)."""
    return (amount * rate).quantize(CENT, rounding=ROUND_HALF_EVEN)


def total_with_tax(amount: Decimal, rate: Decimal) -> Decimal:
    return amount + tax_for(amount, rate)
