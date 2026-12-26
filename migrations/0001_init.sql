CREATE TABLE users (
  id INTEGER PRIMARY KEY, phone TEXT NOT NULL UNIQUE, first TEXT NOT NULL DEFAULT '', last TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('manager','sales_manager','phone_visitor','field_visitor','accountant')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('invited','pending','active','disabled')),
  pass_hash TEXT, salt TEXT, code_hash TEXT, code_expires TEXT, target INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER, kind TEXT NOT NULL DEFAULT 'user', expires TEXT NOT NULL);
CREATE TABLE attempts (k TEXT PRIMARY KEY, n INTEGER NOT NULL, reset_at INTEGER NOT NULL);
CREATE TABLE products (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, unit TEXT NOT NULL, image TEXT, tint TEXT NOT NULL DEFAULT 'navy',
  price INTEGER NOT NULL DEFAULT 0 CHECK (price >= 0), stock REAL, low_stock REAL NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 100
);
CREATE TABLE product_images (product_id INTEGER PRIMARY KEY, mime TEXT NOT NULL, data BLOB NOT NULL, v TEXT NOT NULL);
CREATE TABLE customers (
  id INTEGER PRIMARY KEY, uid TEXT UNIQUE, shop TEXT NOT NULL, owner TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', area TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL DEFAULT '', credit_limit INTEGER NOT NULL DEFAULT 0, lat REAL, lng REAL, note TEXT NOT NULL DEFAULT '',
  created_by INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE TABLE orders (
  id INTEGER PRIMARY KEY, uid TEXT NOT NULL UNIQUE, customer_id INTEGER NOT NULL REFERENCES customers(id), user_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','approved','shipped','delivered','rejected','cancelled')),
  pay_method TEXT NOT NULL, discount REAL NOT NULL DEFAULT 0, subtotal INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0,
  delivery_date TEXT, note TEXT NOT NULL DEFAULT '', status_note TEXT NOT NULL DEFAULT '', op TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX orders_created ON orders(created_at); CREATE INDEX orders_customer ON orders(customer_id); CREATE INDEX orders_user ON orders(user_id);
CREATE TABLE order_items (order_id INTEGER NOT NULL REFERENCES orders(id), product_id INTEGER NOT NULL REFERENCES products(id), name TEXT NOT NULL, unit TEXT NOT NULL, qty REAL NOT NULL, price INTEGER NOT NULL, PRIMARY KEY (order_id, product_id));
CREATE TABLE payments (
  id INTEGER PRIMARY KEY, uid TEXT NOT NULL UNIQUE, customer_id INTEGER NOT NULL REFERENCES customers(id), user_id INTEGER NOT NULL, amount INTEGER NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '', due_date TEXT, status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','bounced')),
  note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX payments_customer ON payments(customer_id);
CREATE TABLE expenses (id INTEGER PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL, amount INTEGER NOT NULL CHECK (amount > 0), user_id INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')));
CREATE TABLE visits (id INTEGER PRIMARY KEY, uid TEXT NOT NULL UNIQUE, customer_id INTEGER NOT NULL REFERENCES customers(id), user_id INTEGER NOT NULL, result TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', next_date TEXT, lat REAL, lng REAL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')));
CREATE INDEX visits_created ON visits(created_at);
CREATE TABLE messages (id INTEGER PRIMARY KEY, channel TEXT NOT NULL, user_id INTEGER NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')));
CREATE INDEX messages_channel ON messages(channel, id);
CREATE TABLE reads (user_id INTEGER NOT NULL, channel TEXT NOT NULL, last_id INTEGER NOT NULL, PRIMARY KEY (user_id, channel));
CREATE TABLE stock_moves (id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL, delta REAL NOT NULL, reason TEXT NOT NULL, user_id INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')));
CREATE TABLE audit (id INTEGER PRIMARY KEY, user_id INTEGER, action TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')));
CREATE VIEW balances AS SELECT c.id,
  COALESCE((SELECT SUM(total) FROM orders o WHERE o.customer_id=c.id AND o.status IN ('approved','shipped','delivered')),0)
  - COALESCE((SELECT SUM(amount) FROM payments p WHERE p.customer_id=c.id AND p.status='confirmed'),0) AS balance FROM customers c;

INSERT INTO users (phone, first, last, role, status) VALUES
  ('09000000001','مدیر','نمونه','manager','invited'), ('09000000002','مدیر فروش','نمونه','sales_manager','invited');
INSERT INTO products (name, category, unit, image, tint, sort) VALUES
  ('همبرگر ۳۰٪','همبرگر','بسته','/img/burger30.webp','amber',10),
  ('سوسیس آلمانی درجه A','سوسیس','کیلوگرم','/img/german.webp','navy',20),
  ('سوسیس آلمانی درجه B','سوسیس','کیلوگرم','/img/german.webp','sky',30),
  ('هات داگ ۵۵٪','سوسیس','کیلوگرم','/img/hotdog.webp','red',40),
  ('کوکتل ۵۵٪','سوسیس','کیلوگرم','/img/cocktail.webp','navy',50),
  ('کالباس خشک ۶۰٪ خانواده','کالباس','عدد','/img/dry-roll.webp','amber',60),
  ('کالباس خشک ۶۰٪ رول بزرگ','کالباس','عدد','/img/dry-roll.webp','navy',70),
  ('مارتادلا ۴۰٪ خانواده','کالباس','عدد','/img/mortadella-family.webp','sky',80),
  ('مارتادلا ۴۰٪ رول بزرگ','کالباس','عدد','/img/mortadella-roll.webp','amber',90);
