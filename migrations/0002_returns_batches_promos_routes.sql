ALTER TABLE order_items ADD COLUMN gift REAL NOT NULL DEFAULT 0;

CREATE TABLE batches (
  id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id), code TEXT NOT NULL, produced TEXT, expires TEXT NOT NULL,
  qty REAL NOT NULL DEFAULT 0 CHECK (qty >= 0), created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')), UNIQUE (product_id, code)
);
CREATE INDEX batches_expires ON batches(expires);
CREATE TABLE order_batches (order_id INTEGER NOT NULL REFERENCES orders(id), product_id INTEGER NOT NULL, batch_id INTEGER NOT NULL REFERENCES batches(id), qty REAL NOT NULL, PRIMARY KEY (order_id, batch_id));
CREATE INDEX order_batches_batch ON order_batches(batch_id);

CREATE TABLE returns (
  id INTEGER PRIMARY KEY, uid TEXT NOT NULL UNIQUE, customer_id INTEGER NOT NULL REFERENCES customers(id), user_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')), total INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '', status_note TEXT NOT NULL DEFAULT '', op TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX returns_customer ON returns(customer_id);
CREATE TABLE return_items (
  id INTEGER PRIMARY KEY, return_id INTEGER NOT NULL REFERENCES returns(id), product_id INTEGER NOT NULL REFERENCES products(id), name TEXT NOT NULL, unit TEXT NOT NULL,
  qty REAL NOT NULL CHECK (qty > 0), price INTEGER NOT NULL DEFAULT 0, reason TEXT NOT NULL, sellable INTEGER NOT NULL DEFAULT 0, batch_id INTEGER REFERENCES batches(id)
);
CREATE INDEX return_items_return ON return_items(return_id);

CREATE TABLE promos (
  id INTEGER PRIMARY KEY, type TEXT NOT NULL CHECK (type IN ('tier','gift')), product_id INTEGER NOT NULL REFERENCES products(id), customer_kind TEXT NOT NULL DEFAULT '',
  min_qty REAL NOT NULL CHECK (min_qty > 0), price INTEGER NOT NULL DEFAULT 0, gift_product_id INTEGER REFERENCES products(id), gift_qty REAL NOT NULL DEFAULT 0,
  starts TEXT, ends TEXT, active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE route_stops (visitor_id INTEGER NOT NULL REFERENCES users(id), day INTEGER NOT NULL CHECK (day BETWEEN 0 AND 6), customer_id INTEGER NOT NULL REFERENCES customers(id), pos INTEGER NOT NULL, PRIMARY KEY (visitor_id, day, customer_id));

DROP VIEW balances;
CREATE VIEW balances AS SELECT c.id,
  COALESCE((SELECT SUM(total) FROM orders o WHERE o.customer_id=c.id AND o.status IN ('approved','shipped','delivered')),0)
  - COALESCE((SELECT SUM(amount) FROM payments p WHERE p.customer_id=c.id AND p.status='confirmed'),0)
  - COALESCE((SELECT SUM(total) FROM returns r WHERE r.customer_id=c.id AND r.status='approved'),0) AS balance FROM customers c;

-- Last line of defence against two people selling the same goods at once: total stock can never drop below what the batches hold (or below zero).
CREATE TRIGGER products_stock_guard BEFORE UPDATE OF stock ON products
WHEN NEW.stock < COALESCE((SELECT SUM(qty) FROM batches WHERE product_id = NEW.id), 0) - 0.0005
BEGIN SELECT RAISE(ABORT, 'stock_guard'); END;
