-- The day the customer asked for the goods. delivery_date is the day the order must be sent.
ALTER TABLE orders ADD COLUMN request_date TEXT;
UPDATE orders SET request_date = date(created_at, '+3 hours', '+30 minutes');
-- Every card takes the colour of the product's real packaging.
UPDATE products SET tint = 'red' WHERE image IN ('/img/german.webp', '/img/cocktail.webp', '/img/mortadella-family.webp', '/img/mortadella-roll.webp');
UPDATE products SET tint = 'gold' WHERE image = '/img/hotdog.webp';
UPDATE products SET tint = 'green' WHERE image = '/img/dry-roll.webp';
UPDATE products SET tint = 'navy' WHERE image = '/img/burger30.webp';
