'use strict';

const { fetchShippingQuote } = require('../../lib/shippingQuote');
const { withDeadline } = require('../../lib/deadline');

describe('shipping quote', () => {
  // The checkout page budget is 50 ms, but the quote's answer time varies, so this fails at random.
  test('answers within the 50 ms checkout budget', async () => {
    const quote = await withDeadline(fetchShippingQuote('94107'), 50);
    expect(quote.cents).toBe(799);
  });
});
