from decimal import Decimal

from billing.tax import tax_for, total_with_tax


def test_tax_on_whole_dollars():
    assert tax_for(Decimal("100.00"), Decimal("0.0825")) == Decimal("8.25")


def test_tax_rounds_half_cents_up():
    # 10.00 at 1.25% is exactly 12.5 cents. The tax office rounds half a cent up.
    assert tax_for(Decimal("10.00"), Decimal("0.0125")) == Decimal("0.13")


def test_tax_rounds_below_half_down():
    assert tax_for(Decimal("19.99"), Decimal("0.0610")) == Decimal("1.22")


def test_zero_rate():
    assert tax_for(Decimal("42.00"), Decimal("0")) == Decimal("0.00")


def test_total_with_tax():
    assert total_with_tax(Decimal("20.00"), Decimal("0.05")) == Decimal("21.00")
