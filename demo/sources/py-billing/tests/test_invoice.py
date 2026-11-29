from decimal import Decimal

from billing.invoice import Line, invoice_total, subtotal

LINES = [
    Line("Widget", 3, Decimal("2.50")),
    Line("Gadget", 1, Decimal("2.50")),
]


def test_subtotal():
    assert subtotal(LINES) == Decimal("10.00")


def test_empty_invoice():
    assert invoice_total([], Decimal("0.0825")) == Decimal("0.00")


def test_invoice_total_rounds_tax_per_invoice():
    assert invoice_total(LINES, Decimal("0.0825")) == Decimal("10.83")
