'use strict';

const { useSharedFixture } = require('./helpers/sharedDb');

describe('cart lines', () => {
  const db = useSharedFixture();

  test('keeps eight lines per order', () => {
    const { n } = db().prepare('SELECT COUNT(*) AS n FROM order_lines WHERE order_id = 7').get();
    expect(n).toBe(8);
  });

  test('counts units across all lines', () => {
    const { units } = db().prepare('SELECT SUM(quantity) AS units FROM order_lines').get();
    expect(units).toBe(6000);
  });
});
