-- Content of the files sent in messages; their names are in the `files` table of every snapshot.
CREATE TABLE file_parts (file_id INTEGER NOT NULL, n INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (file_id, n));
