-- News for one person: what their phone or computer shows as a notification.
CREATE TABLE notices (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL CHECK (kind IN ('user','shop')), user_id INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, link TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')));
CREATE INDEX notices_owner ON notices(kind, user_id, id);
-- Browsers and iPhone home-screen apps that asked for notifications. The installed Windows and Android programs do not need a row here.
CREATE TABLE push_subs (endpoint TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK (kind IN ('user','shop')), user_id INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')));
CREATE INDEX push_subs_owner ON push_subs(kind, user_id);
