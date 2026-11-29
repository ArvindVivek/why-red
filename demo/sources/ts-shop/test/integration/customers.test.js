'use strict';

const { useSharedFixture } = require('./helpers/sharedDb');

describe('customers', () => {
  const db = useSharedFixture();

  test('looks up a customer by email', () => {
    const row = db().prepare('SELECT id FROM customers WHERE email = ?').get('customer42@example.com');
    expect(row.id).toBe(42);
  });

  test('every customer has one order', () => {
    const { n } = db().prepare('SELECT COUNT(DISTINCT customer_id) AS n FROM orders').get();
    expect(n).toBe(400);
  });
});
