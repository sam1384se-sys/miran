-- Separate database with full copies of the live one. Nothing in the running system reads it; it is there for a rescue (see backup/restore.mjs).
CREATE TABLE snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, rows INTEGER NOT NULL DEFAULT 0);
CREATE TABLE parts (snapshot INTEGER NOT NULL, tbl TEXT NOT NULL, page INTEGER NOT NULL, cols TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (snapshot, tbl, page));
CREATE TABLE images (product_id INTEGER NOT NULL, v TEXT NOT NULL, mime TEXT NOT NULL, data BLOB NOT NULL, PRIMARY KEY (product_id, v));
