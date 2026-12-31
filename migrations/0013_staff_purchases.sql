-- Purchases of the factory's own people. Each buyer gets one account in the books, made by the system at the first purchase.
ALTER TABLE customers ADD COLUMN staff_id INTEGER REFERENCES users(id);
CREATE UNIQUE INDEX customers_staff ON customers(staff_id);
