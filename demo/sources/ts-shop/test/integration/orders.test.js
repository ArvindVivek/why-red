'use strict';

const { useSharedFixture } = require('./helpers/sharedDb');

describe('orders', () => {
  const db = useSharedFixture();

  test('lists open orders', () => {
    const { n } = db().prepare("SELECT COUNT(*) AS n FROM orders WHERE status = 'open'").get();
    expect(n).toBe(320);
  });

  test('sums an order total from its lines', () => {
    const { total } = db().prepare('SELECT SUM(quantity * unit_cents) AS total FROM order_lines WHERE order_id = 1').get();
    expect(total).toBe(3804);
  });
});
