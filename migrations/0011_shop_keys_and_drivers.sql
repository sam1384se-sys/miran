-- Adds the driver role. SQLite cannot change a CHECK in place, so the table is rebuilt; foreign keys are checked again at the end of the transaction.
PRAGMA defer_foreign_keys = true;
CREATE TABLE users_copy AS SELECT * FROM users;
DROP TABLE users;
CREATE TABLE users (
  id INTEGER PRIMARY KEY, phone TEXT NOT NULL UNIQUE, first TEXT NOT NULL DEFAULT '', last TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('manager','sales_manager','phone_visitor','field_visitor','accountant','warehouse','driver')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('invited','pending','active','disabled')),
  pass_hash TEXT, salt TEXT, code_hash TEXT, code_expires TEXT, target INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')), trial INTEGER
);
INSERT INTO users (id,phone,first,last,role,status,pass_hash,salt,code_hash,code_expires,target,created_at,trial) SELECT id,phone,first,last,role,status,pass_hash,salt,code_hash,code_expires,target,created_at,trial FROM users_copy;
DROP TABLE users_copy;

-- Who drives an order to the shop, and when it got there.
ALTER TABLE orders ADD COLUMN driver_id INTEGER REFERENCES users(id);
ALTER TABLE orders ADD COLUMN delivered_at TEXT;
CREATE INDEX orders_driver ON orders(driver_id, status);

-- Sign-in keys for shops, made by the managers. What the manager leaves empty, the shop fills in the first time. Only the hash of a key is stored.
CREATE TABLE shop_keys (
  id INTEGER PRIMARY KEY, code_hash TEXT NOT NULL UNIQUE, shop TEXT NOT NULL DEFAULT '', owner TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL DEFAULT '',
  customer_id INTEGER REFERENCES customers(id), visitor_id INTEGER REFERENCES users(id), created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')), shop_user_id INTEGER UNIQUE REFERENCES shop_users(id), used_at TEXT
);
