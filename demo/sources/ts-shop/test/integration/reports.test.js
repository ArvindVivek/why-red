'use strict';

const { useSharedFixture } = require('./helpers/sharedDb');

describe('reports', () => {
  const db = useSharedFixture();

  test('daily revenue counts only open orders', () => {
    const { total } = db().prepare("SELECT SUM(total_cents) AS total FROM orders WHERE status = 'open'").get();
    expect(total).toBe(384000);
  });

  test('top SKU by units', () => {
    const row = db()
      .prepare('SELECT sku, SUM(quantity) AS units FROM order_lines GROUP BY sku ORDER BY units DESC, sku LIMIT 1')
      .get();
    expect(row.sku).toBe('SKU-2');
  });
});
