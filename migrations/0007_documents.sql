-- Invoices and delivery orders (havaleh) issued by the accountant. `data` is a frozen copy of the order at issue time.
CREATE TABLE documents (id INTEGER PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('invoice','waybill')), number INTEGER NOT NULL, order_id INTEGER NOT NULL, user_id INTEGER NOT NULL,
  driver TEXT NOT NULL DEFAULT '', plate TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', data TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (kind, number), UNIQUE (kind, order_id));
