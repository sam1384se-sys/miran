-- Minutes of a time-limited full-access account. NULL for everyone else. Such an account can switch its own role to look around.
ALTER TABLE users ADD COLUMN trial INTEGER;
