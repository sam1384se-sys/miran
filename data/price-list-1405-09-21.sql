-- Factory price list dated 1405/09/21. The sheet is in Rial; prices here are Toman (Rial / 10). Run once. Only products that are really sold and have a photo are listed.
UPDATE products SET price=115000, sort=10 WHERE name='همبرگر ۳۰٪';
UPDATE products SET price=250000, sort=20 WHERE name='سوسیس آلمانی درجه A';
UPDATE products SET price=185000, sort=30 WHERE name='سوسیس آلمانی درجه B';
UPDATE products SET price=320000, sort=40 WHERE name='هات داگ ۵۵٪';
UPDATE products SET price=210000, sort=50, name='کوکتل درجه B' WHERE name='کوکتل ۵۵٪';
UPDATE products SET price=350000, sort=60, unit='کیلوگرم' WHERE name='کالباس خشک ۶۰٪ خانواده';
UPDATE products SET price=420000, sort=70, unit='کیلوگرم' WHERE name='کالباس خشک ۶۰٪ رول بزرگ';
UPDATE products SET price=250000, sort=80, unit='کیلوگرم' WHERE name='مارتادلا ۴۰٪ خانواده';
UPDATE products SET price=300000, sort=90, unit='کیلوگرم' WHERE name='مارتادلا ۴۰٪ رول بزرگ';
-- Taken off the order list for now at the owner's request; switch it back on from the product form.
UPDATE products SET active=0 WHERE name='سوسیس آلمانی درجه A';
