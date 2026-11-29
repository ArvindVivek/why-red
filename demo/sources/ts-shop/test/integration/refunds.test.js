'use strict';

const { useSharedFixture } = require('./helpers/sharedDb');

describe('refunds', () => {
  const db = useSharedFixture();

  test('finds refunded orders', () => {
    const { n } = db().prepare("SELECT COUNT(*) AS n FROM orders WHERE status = 'refunded'").get();
    expect(n).toBe(80);
  });

  test('refund total matches refunded orders', () => {
    const { total } = db().prepare("SELECT SUM(total_cents) AS total FROM orders WHERE status = 'refunded'").get();
    expect(total).toBe(96200);
  });
});
