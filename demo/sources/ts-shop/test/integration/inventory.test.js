'use strict';

const { useSharedFixture } = require('./helpers/sharedDb');

describe('inventory', () => {
  const db = useSharedFixture();

  test('lists the eight stocked SKUs', () => {
    const rows = db().prepare('SELECT DISTINCT sku FROM order_lines ORDER BY sku').all();
    expect(rows).toHaveLength(8);
  });

  test('reserves units for open orders', () => {
    const { units } = db()
      .prepare("SELECT SUM(l.quantity) AS units FROM order_lines l JOIN orders o ON o.id = l.order_id WHERE o.status = 'open'")
      .get();
    expect(units).toBe(4800);
  });
});
