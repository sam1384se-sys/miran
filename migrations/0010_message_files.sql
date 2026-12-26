-- Photos and documents in messages. The content is kept as base64 text in parts of 675000 bytes, because one row may not be larger than 2 MB.
-- gone: 0 in use, 1 deleted (still in the backup copy), 2 deleted everywhere.
CREATE TABLE files (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, w INTEGER NOT NULL DEFAULT 0, h INTEGER NOT NULL DEFAULT 0, parts INTEGER NOT NULL,
  ready INTEGER NOT NULL DEFAULT 0, gone INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')));
CREATE TABLE file_parts (file_id INTEGER NOT NULL, n INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (file_id, n));
ALTER TABLE messages ADD COLUMN file_id INTEGER;
ALTER TABLE messages ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0;
CREATE INDEX messages_file ON messages(file_id) WHERE file_id IS NOT NULL;
CREATE INDEX messages_deleted ON messages(channel, id) WHERE deleted=1;
