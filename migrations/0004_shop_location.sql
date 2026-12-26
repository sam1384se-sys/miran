-- Where the shop is, chosen on the map at sign-up.
ALTER TABLE shop_users ADD COLUMN lat REAL;
ALTER TABLE shop_users ADD COLUMN lng REAL;
