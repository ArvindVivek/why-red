'use strict';

const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');

// Every integration test file uses this one database file. Jest runs test files in parallel
// workers, so two workers can try to reset the fixture at the same moment. With no busy timeout,
// the second one gets SQLITE_BUSY ("database is locked") instead of waiting its turn.
const DB_FILE = path.join(os.tmpdir(), 'ts-shop-fixture.db');

function createSchema() {
  const db = new Database(DB_FILE);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS customers (id INTEGER PRIMARY KEY, email TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, customer_id INTEGER, status TEXT, total_cents INTEGER);
    CREATE TABLE IF NOT EXISTS order_lines (order_id INTEGER, sku TEXT, quantity INTEGER, unit_cents INTEGER);
  `);
  db.close();
}

function resetFixture() {
  const db = new Database(DB_FILE, { timeout: 0 });
  db.exec('BEGIN IMMEDIATE');
  db.exec('DELETE FROM order_lines; DELETE FROM orders; DELETE FROM customers;');
  const customer = db.prepare('INSERT INTO customers (id, email) VALUES (?, ?)');
  const order = db.prepare('INSERT INTO orders (id, customer_id, status, total_cents) VALUES (?, ?, ?, ?)');
  const line = db.prepare('INSERT INTO order_lines (order_id, sku, quantity, unit_cents) VALUES (?, ?, ?, ?)');
  for (let id = 1; id <= 400; id += 1) {
    customer.run(id, `customer${id}@example.com`);
    order.run(id, id, id % 5 === 0 ? 'refunded' : 'open', 1000 + id);
    for (let n = 0; n < 8; n += 1) line.run(id, `SKU-${n}`, 1 + (n % 3), 250 + n);
  }
  db.exec('COMMIT');
  return db;
}

// Registers the shared fixture for the calling test file and returns a getter for its connection.
function useSharedFixture() {
  let db;
  beforeEach(() => {
    db = resetFixture();
  });
  afterEach(() => {
    if (db) db.close();
    db = undefined;
  });
  return () => db;
}

module.exports = { DB_FILE, createSchema, useSharedFixture };
