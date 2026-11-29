'use strict';

const { useSharedFixture } = require('./helpers/sharedDb');

describe('checkout', () => {
  const db = useSharedFixture();

  test('creates an order for a returning customer', () => {
    db().prepare("INSERT INTO orders (id, customer_id, status, total_cents) VALUES (1001, 3, 'open', 2599)").run();
    const { n } = db().prepare('SELECT COUNT(*) AS n FROM orders WHERE customer_id = 3').get();
    expect(n).toBe(2);
  });

  test('starts from the seeded order lines', () => {
    const { n } = db().prepare('SELECT COUNT(*) AS n FROM order_lines').get();
    expect(n).toBe(3200);
  });
});
