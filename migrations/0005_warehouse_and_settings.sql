-- Adds the warehouse role. SQLite cannot change a CHECK in place, so the table is rebuilt; foreign keys are checked again at the end of the transaction.
PRAGMA defer_foreign_keys = true;
CREATE TABLE users_copy AS SELECT * FROM users;
DROP TABLE users;
CREATE TABLE users (
  id INTEGER PRIMARY KEY, phone TEXT NOT NULL UNIQUE, first TEXT NOT NULL DEFAULT '', last TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('manager','sales_manager','phone_visitor','field_visitor','accountant','warehouse')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('invited','pending','active','disabled')),
  pass_hash TEXT, salt TEXT, code_hash TEXT, code_expires TEXT, target INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
INSERT INTO users (id,phone,first,last,role,status,pass_hash,salt,code_hash,code_expires,target,created_at) SELECT id,phone,first,last,role,status,pass_hash,salt,code_hash,code_expires,target,created_at FROM users_copy;
DROP TABLE users_copy;
CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT NOT NULL);
INSERT INTO settings VALUES ('cash_discount', '8');
