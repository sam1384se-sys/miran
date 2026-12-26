-- Shop owners live in their own table with their own sessions, so no staff route can ever accept them.
CREATE TABLE shop_users (
  id INTEGER PRIMARY KEY, phone TEXT NOT NULL UNIQUE, shop TEXT NOT NULL, owner TEXT NOT NULL, kind TEXT NOT NULL DEFAULT '', area TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','disabled')), customer_id INTEGER REFERENCES customers(id), visitor_id INTEGER REFERENCES users(id),
  pass_hash TEXT NOT NULL, salt TEXT NOT NULL, code_hash TEXT, code_expires TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
ALTER TABLE orders ADD COLUMN source TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN shop_user_id INTEGER REFERENCES shop_users(id);
