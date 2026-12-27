// Miran sales system API (Cloudflare Worker + D1)
import { addressOf, faNum } from './address.js';
import { Hub, connect, deliver, goodEndpoint, wake } from './notify.js';
import { snapshot, lastSnapshot, domainWatch } from './backup.js';
import { findPlaces } from './places.js';
export { Hub };
import { priceCart, unitPrice } from '../public/pricing.js';
const enc = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const rand = (n = 32) => hex(crypto.getRandomValues(new Uint8Array(n)));
const now = () => new Date().toISOString().slice(0, 19) + 'Z';
const plus = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 19) + 'Z';
const TZ = "'+210 minutes'"; // Iran standard time, no DST

class Err extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (m) => { throw new Err(400, m); };
const json = (d, status = 200, headers = {}) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } });

const ADMIN = ['manager', 'sales_manager'];
const OFFICE = [...ADMIN, 'accountant'];
const VISITOR = ['phone_visitor', 'field_visitor'];
const SELL = [...ADMIN, ...VISITOR];
// Only the sales manager approves or rejects orders; everyone else just sees them.
const APPROVE = ['sales_manager'];
// Only the accountant issues invoices and delivery orders.
const ISSUE = ['accountant'];
const ROLES = [...OFFICE, ...VISITOR, 'warehouse'], STORE = [...OFFICE, 'warehouse'];
// The warehouse keeper can only reach stock, the team chat and their own account.
const STORE_ROUTES = /^(GET \/(bootstrap|stock|unread|messages|batches\/\d+|files\/\d+\/part)|POST \/(stock|stock\/count|messages|messages\/\d+\/delete|files|files\/\d+\/part|logout|me\/role))$/;
// A time-limited account may look at everything but not hand out or change access, or its time limit would mean nothing.
const noTrial = (c) => { if (c.user.trial) throw new Err(403, 'با دسترسی آزمایشی نمی‌شود کد ساخت یا کاربری را تغییر داد.'); };
const need = (u, roles) => { if (!roles.includes(u.role)) throw new Err(403, 'شما به این بخش دسترسی ندارید.'); };

// ---------- input cleaning ----------
const digits = (s) => String(s ?? '').replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const str = (v, max = 200) => String(v ?? '').trim().replace(/ي/g, 'ی').replace(/ك/g, 'ک').slice(0, max);
const req = (v, label, max) => str(v, max) || bad(`${label} را وارد کنید.`);
const mobile = (v) => { let p = digits(v).replace(/[^\d]/g, ''); if (p.startsWith('0098')) p = p.slice(4); else if (p.startsWith('98')) p = p.slice(2); if (p.length === 10 && p[0] === '9') p = '0' + p; return /^09\d{9}$/.test(p) ? p : bad('شماره موبایل درست نیست.'); };
const int = (v, label, min = 0, max = 1e13) => { const n = Number(digits(v ?? 0)); return Number.isSafeInteger(n) && n >= min && n <= max ? n : bad(`${label} درست نیست.`); };
const real = (v, label, min, max) => { const n = Number(digits(v ?? 0)); return v !== '' && Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 1000) / 1000 : bad(`${label} درست نیست.`); };
const oneOf = (v, list, label) => (list.includes(v) ? v : bad(`${label} درست نیست.`));
const day = (v) => (v ? (/^\d{4}-\d\d-\d\d$/.test(v) && !isNaN(Date.parse(v)) ? v : bad('تاریخ درست نیست.')) : null);
const uid = (v) => (/^[\w-]{16,64}$/.test(v || '') ? v : bad('شناسه درخواست درست نیست.'));
const geo = (v, m) => (typeof v === 'number' && Math.abs(v) <= m ? v : null);
const irToday = () => new Date(Date.now() + 126e5).toISOString().slice(0, 10);
const r3 = (n) => Math.round(n * 1000) / 1000;
const REASONS = ['منقضی شده', 'نزدیک انقضا', 'خرابی یا نشتی', 'اشتباه در ارسال', 'فروش نرفته'];
const PAY = ['نقد', 'کارت‌خوان', 'کارت به کارت', 'چک', 'نسیه'];

// ---------- auth ----------
// The browser stretches the password (PBKDF2, 310k rounds) and sends only the derived key; it is salted and hashed again here.
const passHash = async (key, salt) => {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 5000 }, k, 256));
};
const same = async (a, b) => { const [x, y] = await Promise.all([sha('c' + a), sha('c' + b)]); let d = 0; for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i); return d === 0; };
const goodKey = (k) => (/^[0-9a-f]{64}$/.test(k || '') ? k : bad('رمز عبور درست نیست.'));

async function limit(db, k, max) {
  const t = Math.floor(Date.now() / 1000);
  const r = await db.prepare('INSERT INTO attempts (k,n,reset_at) VALUES (?1,1,?2) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN reset_at<?3 THEN 1 ELSE n+1 END, reset_at=CASE WHEN reset_at<?3 THEN ?2 ELSE reset_at END RETURNING n').bind(k, t + 900, t).first();
  if (r.n > max) throw new Err(429, 'تلاش‌ها زیاد شد. یک ربع دیگر دوباره امتحان کنید.');
}
const cookieName = (kind) => ({ db: 'miran_db', shop: 'miran_shop' }[kind] || 'miran_s');
async function openSession(c, userId, kind = 'user', until = null) {
  const token = rand(); const days = kind === 'db' ? 1 / 24 : 30;
  await c.db.batch([
    c.db.prepare('DELETE FROM sessions WHERE expires<?').bind(now()),
    c.db.prepare('INSERT INTO sessions VALUES (?,?,?,?)').bind(await sha(token), userId, kind, until || plus(days)),
  ]);
  return `${cookieName(kind)}=${token}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${Math.round(days * 86400)}${c.url.protocol === 'https:' ? '; Secure' : ''}`;
}
const cookie = (r, n) => (r.headers.get('cookie') || '').split(/;\s*/).find((x) => x.startsWith(n + '='))?.slice(n.length + 1);
async function whoami(c) {
  const t = cookie(c.req, cookieName('user')); if (!t) return null;
  return c.db.prepare("SELECT u.id,u.phone,u.first,u.last,u.role,u.status,u.target,u.trial,CASE WHEN u.trial IS NOT NULL THEN u.code_expires END ends FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?1 AND s.kind='user' AND s.expires>?2 AND u.status='active' AND (u.trial IS NULL OR u.code_expires>?2)").bind(await sha(t), now()).first();
}
const SHOP_VISITOR = "COALESCE((SELECT id FROM users WHERE id=s.visitor_id AND status='active'),(SELECT id FROM users WHERE role IN ('phone_visitor','field_visitor','sales_manager','manager') AND status IN ('active','invited') AND trial IS NULL ORDER BY status='active' DESC, role='phone_visitor' DESC, role='field_visitor' DESC, role='sales_manager' DESC, id LIMIT 1))";
// Sign-up is open: the account gets its own new customer record straight away. The phone is not verified, so it is never linked to an
// existing customer here (that would expose their debt), and nobody can claim the wholesaler price for themselves.
async function activateShop(c, id) {
  const key = `shop-account-${id}`;
  await c.db.batch([
    c.db.prepare(`INSERT INTO customers (shop,owner,phone,area,address,lat,lng,kind,created_by,uid) SELECT s.shop,s.owner,s.phone,s.area,s.address,s.lat,s.lng,CASE WHEN s.kind='عمده‌فروش' THEN '' ELSE s.kind END,${SHOP_VISITOR},?1 FROM shop_users s WHERE s.id=?2 ON CONFLICT(uid) DO NOTHING`).bind(key, id),
    c.db.prepare("UPDATE shop_users SET status='active', customer_id=COALESCE(customer_id,(SELECT id FROM customers WHERE uid=?1)) WHERE id=?2 AND status<>'disabled'").bind(key, id),
  ]);
  return json({ ok: true }, 200, { 'set-cookie': await openSession(c, id, 'shop') });
}
async function whoshop(c) {
  const t = cookie(c.req, cookieName('shop')); if (!t) return null;
  return c.db.prepare(`SELECT s.id,s.phone,s.shop,s.owner,s.customer_id,${SHOP_VISITOR} visitor_id FROM sessions x JOIN shop_users s ON s.id=x.user_id WHERE x.token_hash=? AND x.kind='shop' AND x.expires>? AND s.status='active' AND s.customer_id IS NOT NULL`).bind(await sha(t), now()).first();
}
const log = (c, action, detail = '') => c.db.prepare('INSERT INTO audit (user_id,action,detail) VALUES (?,?,?)').bind(c.user?.id ?? null, action, String(detail).slice(0, 300));
const newCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e8).padStart(8, '0');
// Staff keys look like K7QF-2MXP: no look-alike characters, about 40 bits. They work until a manager replaces them.
const KEYSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
// The accountant works on money and documents only. Everything not listed here answers 403.
const DESK_ROUTES = /^(GET \/(bootstrap|dashboard|sales|orders|orders\/\d+|docs|docs\/\d+|customers\/\d+|finance|reports|returns|returns\/\d+|messages|unread|files\/\d+\/part)|POST \/(orders\/\d+\/(docs|status)|payments|payments\/\d+\/status|expenses|expenses\/\d+\/delete|messages|messages\/\d+\/delete|files|files\/\d+\/part|logout|me\/role))$/;
const newKey = () => [...crypto.getRandomValues(new Uint8Array(8))].map((x) => KEYSET[x % 32]).join('');
const cleanKey = (v) => digits(v).toUpperCase().replace(/[^A-Z0-9]/g, '');
async function issueCode(c, id, table = 'users') {
  const staff = table === 'users', code = staff ? newKey() : newCode();
  const r = await c.db.batch([
    c.db.prepare(`UPDATE ${table} SET code_hash=?, code_expires=?${staff ? ", status=CASE WHEN trial IS NULL THEN status ELSE 'invited' END" : ''} WHERE id=? AND status<>'disabled'`).bind(await sha(code), staff ? ((await c.db.prepare('SELECT trial FROM users WHERE id=?').bind(id).first())?.trial ? plus(1) : null) : plus(7), id),
    ...(staff ? [c.db.prepare("DELETE FROM sessions WHERE kind='user' AND user_id=? AND token_hash<>?").bind(id, await sha(cookie(c.req, 'miran_s') || ''))] : []),
    log(c, 'صدور کد', `${staff ? 'کاربر' : 'فروشگاه'} ${id}`),
  ]);
  if (!r[0].meta.changes) throw new Err(404, 'کاربر پیدا نشد یا غیرفعال است.');
  return { code: staff ? code.slice(0, 4) + '-' + code.slice(4) : code };
}

// ---------- helpers ----------
/** Sends a notification after the answer has gone out; a failure here never breaks the work itself. */
const tell = (c, ...a) => c.ctx.waitUntil(deliver(c.env, c.db, c.user?.id, ...a).catch((e) => console.error('notice', e.stack || e)));
const toman = (n) => faNum(Math.round(n).toLocaleString('en-US').replace(/,/g, '٬')) + ' تومان';
const fullName = (u) => `${u.first || ''} ${u.last || ''}`.trim();
const shopOf = async (c, id) => (await c.db.prepare('SELECT shop FROM customers WHERE id=?').bind(id).first())?.shop || '';
/** Everyone signed in on this device: a colleague, a shop owner, or both. */
const caller = async (c) => { const [u, s] = await Promise.all([whoami(c), whoshop(c)]); return u ? 'u' + u.id : s ? 's' + s.id : 'ip:' + (c.req.headers.get('cf-connecting-ip') || ''); };
async function whoHere(c) {
  const [u, s] = await Promise.all([whoami(c), whoshop(c)]), l = [u && { kind: 'user', user_id: u.id }, s && { kind: 'shop', user_id: s.id }].filter(Boolean);
  if (!l.length) throw new Err(401, 'دوباره وارد شوید.');
  return l;
}
const MINE = "(kind='user' AND user_id=?1 OR kind='shop' AND user_id=?2)", keysOf = (l) => l.map((x) => `${x.kind}:${x.user_id}`);
const all = async (q) => (await q.all()).results;
// What can still be ordered (expired batches do not count), and what is approved but has not left the warehouse yet.
const FREE = `(CASE WHEN p.stock IS NULL THEN NULL ELSE MAX(0,ROUND(p.stock-COALESCE((SELECT SUM(b.qty) FROM batches b WHERE b.product_id=p.id AND b.expires<date('now',${TZ})),0),3)) END)`;
const HELD = `COALESCE((SELECT ROUND(SUM(i.qty+i.gift),3) FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.product_id=p.id AND o.status='approved'),0)`;
const cashPct = async (c) => Number((await c.db.prepare("SELECT v FROM settings WHERE k='cash_discount'").first())?.v) || 0;
const NAME = "TRIM(u.first||' '||u.last)";
async function orderFull(c, id) {
  const o = await c.db.prepare(`SELECT o.*, cu.shop, cu.owner, cu.phone cphone, cu.address, cu.area, cu.lat, cu.lng, cu.credit_limit, b.balance, ${NAME} uname FROM orders o JOIN customers cu ON cu.id=o.customer_id JOIN balances b ON b.id=cu.id JOIN users u ON u.id=o.user_id WHERE o.id=?`).bind(id).first();
  if (!o) throw new Err(404, 'سفارش پیدا نشد.');
  if (VISITOR.includes(c.user.role) && o.user_id !== c.user.id && o.source !== 'shop') throw new Err(403, 'این سفارش برای ویزیتور دیگری است.');
  Object.defineProperty(o, 'op', { value: o.op, enumerable: false }); // edit marker: used to detect a concurrent edit, never sent out
  const r = await c.db.batch([
    c.db.prepare('SELECT * FROM order_items WHERE order_id=? ORDER BY qty=0').bind(id),
    c.db.prepare('SELECT ob.product_id,ob.qty,b.code,b.expires FROM order_batches ob JOIN batches b ON b.id=ob.batch_id WHERE ob.order_id=? ORDER BY b.expires').bind(id),
  ]);
  o.items = r[0].results; o.batches = r[1].results;
  return o;
}
async function orderInput(c, b) {
  const customer = int(b.customer_id, 'مشتری', 1);
  const want = new Map();
  for (const i of Array.isArray(b.items) ? b.items.slice(0, 100) : []) want.set(int(i.product_id, 'محصول', 1), real(i.qty, 'تعداد', 0.001, 1e6));
  if (!want.size) bad('حداقل یک محصول انتخاب کنید.');
  const [cu, ps, promos] = (await c.db.batch([
    c.db.prepare('SELECT kind FROM customers WHERE id=?').bind(customer), c.db.prepare('SELECT id,name,unit,price,active FROM products'), c.db.prepare('SELECT * FROM promos WHERE active=1'),
  ])).map((x) => x.results);
  if (!cu[0]) bad('مشتری پیدا نشد.');
  const active = new Set(ps.filter((p) => p.active).map((p) => p.id));
  if ([...want.keys()].some((id) => !active.has(id))) bad('یکی از محصولات دیگر فعال نیست. صفحه را تازه کنید.');
  const discount = real(b.discount || 0, 'تخفیف', 0, 100);
  const { lines: items, subtotal } = priceCart([...want], ps, promos, cu[0].kind, irToday());
  return { customer, items, discount, subtotal, total: Math.round(subtotal * (1 - discount / 100)), pay: oneOf(b.pay_method, PAY, 'روش پرداخت'), date: day(b.delivery_date), note: str(b.note, 500) };
}
/** Persian district and street of a point from OpenStreetMap. Empty strings when the map does not know, or does not answer in time. */
async function whereIs(lat, lng) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=fa&lat=${lat.toFixed(5)}&lon=${lng.toFixed(5)}`, { headers: { 'user-agent': 'shop-address-lookup/1.0' }, signal: AbortSignal.timeout(6000), cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 86400, '400-599': 0 } } });
    if (!r.ok) { console.error('address lookup', r.status); return { area: '', address: '' }; }
    return addressOf((await r.json()).address || {});
  } catch (e) { console.error('address lookup', e.message); return { area: '', address: '' }; }
}
async function setPlace(c, b, id) {
  const lat = geo(b.lat, 90), lng = geo(b.lng, 180); if (lat === null || lng === null) bad('موقعیت درست نیست.');
  if (!(await c.db.prepare('UPDATE customers SET lat=?,lng=? WHERE id=?').bind(lat, lng, id).run()).meta.changes) throw new Err(404, 'مشتری پیدا نشد.');
  return { ok: true };
}
async function saveOrder(c, u, o, userId, shopId = null) {
  await c.db.batch([
    c.db.prepare('INSERT INTO orders (uid,customer_id,user_id,pay_method,discount,subtotal,total,delivery_date,note,source,shop_user_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)').bind(u, o.customer, userId, o.pay, o.discount, o.subtotal, o.total, o.date, o.note, shopId ? 'shop' : '', shopId),
    c.db.prepare(`INSERT INTO order_items (order_id,product_id,name,unit,qty,price,gift) SELECT o.id,${J('id')},${J('name')},${J('unit')},${J('qty')},${J('price')},${J('gift')} FROM orders o, json_each(?) j WHERE o.uid=?`).bind(JSON.stringify(o.items), u),
  ]);
  return c.db.prepare('SELECT id FROM orders WHERE uid=?').bind(u).first();
}
/** Warns once, at the moment a product falls to its warning level. `qty`: how much has just left, for one product or per id. */
const lowStock = (c, ids, qty) => c.ctx.waitUntil((async () => {
  const l = (await all(c.db.prepare('SELECT id,name,unit,stock,low_stock FROM products WHERE active=1 AND low_stock>0 AND stock<=low_stock AND id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)))).filter((p) => p.stock + (typeof qty === 'number' ? qty : qty[p.id]) > p.low_stock);
  if (l.length) await deliver(c.env, c.db, 0, { roles: [...ADMIN, 'warehouse'] }, 'موجودی رو به اتمام است', l.map((p) => `${p.name}: ${faNum(p.stock)} ${p.unit}`).join('، '), '#/stock');
})().catch((e) => console.error('notice', e.stack || e)));
const J = (k) => `json_extract(j.value,'$.${k}')`;
/** A batch that lost a race for the same goods is rolled back whole by the stock guard; tell the user to try again. */
const guarded = async (c, q) => { try { return await c.db.batch(q); } catch (e) { if (/stock_guard|CHECK/.test(e.message)) throw new Err(409, 'موجودی همین حالا با سفارش دیگری تغییر کرد. دوباره امتحان کنید.'); throw e; } };
// Everyone writes in the group; private chats are only with the sales manager.
const channelFor = async (c, ch) => {
  if (ch === 'all') return ch;
  const u = c.user, m = /^dm:(\d+)-(\d+)$/.exec(ch || '');
  if (!m || +m[1] >= +m[2] || (+m[1] !== u.id && +m[2] !== u.id)) throw new Err(403, 'به این گفتگو دسترسی ندارید.');
  if (u.role !== 'sales_manager' && !(await c.db.prepare("SELECT 1 FROM users WHERE id=? AND role='sales_manager'").bind(+m[1] === u.id ? +m[2] : +m[1]).first())) throw new Err(403, 'پیام خصوصی فقط با مدیر فروش ممکن است. برای بقیه در گروه بنویسید.');
  return ch;
};
const range = (c) => {
  const f = day(c.url.searchParams.get('from')) || '2000-01-01', t = day(c.url.searchParams.get('to')) || '2999-12-31';
  return [f, t];
};
// Files in messages: up to 10 MB each, sent and read in parts so one request stays small. All files together must leave room for the rest of the database.
const FILE_MAX = 10 * 1024 * 1024, FILE_PART = 675000, FILE_ROOM = 300e6;
const RUNNABLE = /\.(exe|msi|msix|bat|cmd|com|scr|pif|cpl|js|jse|vbs|vbe|wsf|hta|ps1|jar|apk|lnk|reg|url|sh|app|dmg|iso)$/i;
const FILE_TYPE = /^(image\/(jpeg|png|webp|gif)|application\/(pdf|zip|msword|vnd\.[\w.+-]+)|(audio|video)\/[\w.+-]+|text\/(plain|csv))$/;
const fileText = (f) => (f.w ? '📷 عکس' : '📎 ' + f.name);
const SOLD = "o.status IN ('approved','shipped','delivered')";
const NODOC = '(SELECT COUNT(*) FROM documents d WHERE d.order_id=o.id)<2';
async function docFull(c, id, where = '1', ...a) {
  const d = await c.db.prepare(`SELECT d.*,o.status='cancelled' void,${NAME} issuer FROM documents d JOIN orders o ON o.id=d.order_id JOIN users u ON u.id=d.user_id WHERE d.id=? AND ${where}`).bind(id, ...a).first();
  if (!d) throw new Err(404, 'سند پیدا نشد.');
  return { ...d, data: JSON.parse(d.data) };
}
/** Goods may only go back on the shelf with a known, unexpired batch once the product is tracked by batch. */
const checkReturn = (i, bs) => {
  const mine = bs.filter((x) => x.product_id === i.p), x = mine.find((y) => y.id === i.b);
  if (i.b && !x) bad(`سری ${i.n} درست نیست.`);
  if (i.s && mine.length && !x) bad(`برای برگشت ${i.n} به انبار، شماره سری را انتخاب کنید.`);
  if (i.s && x && x.expires < irToday()) bad(`این سری از ${i.n} منقضی شده و به انبار فروش برنمی‌گردد.`);
};
const FLOW = { approved: ['submitted'], rejected: ['submitted'], shipped: ['approved'], delivered: ['shipped'], cancelled: ['submitted', 'approved', 'shipped'] };

// ---------- routes ----------
const open = {
  async 'GET /img/:id'(c, _, id) {
    const r = await c.db.prepare('SELECT mime,data FROM product_images WHERE product_id=?').bind(id).first();
    if (!r) throw new Err(404, 'عکس پیدا نشد.');
    return new Response(new Uint8Array(r.data), { headers: { 'content-type': r.mime, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } });
  },
  // Staff sign in with their personal code alone: the code says who they are. It keeps working until a manager makes a new one.
  async 'POST /login'(c, b) {
    const k = 'code:' + c.ip, code = cleanKey(b.code); await limit(c.db, k, 20);
    const u = code.length === 8 && await c.db.prepare("SELECT id,status,trial,code_expires FROM users WHERE code_hash=?").bind(await sha(code)).first();
    if (!u) throw new Err(401, 'کد درست نیست. اگر کدتان عوض شده، کد تازه را از مدیر بگیرید.');
    if (!['active', 'invited'].includes(u.status)) throw new Err(403, 'حساب شما غیرفعال شده است.');
    // A trial starts counting at its first sign-in; the code and every session end together.
    if (u.trial && u.code_expires < now()) throw new Err(401, 'زمان این کد آزمایشی تمام شده است.');
    await c.db.batch([
      c.db.prepare("UPDATE users SET status='active', code_expires=CASE WHEN trial IS NULL THEN code_expires ELSE strftime('%Y-%m-%dT%H:%M:%SZ','now','+'||trial||' minutes') END WHERE id=? AND status='invited'").bind(u.id),
      c.db.prepare('DELETE FROM attempts WHERE k=?').bind(k),
    ]);
    return json({ ok: true }, 200, { 'set-cookie': await openSession(c, u.id, 'user', u.trial ? (await c.db.prepare('SELECT code_expires FROM users WHERE id=?').bind(u.id).first()).code_expires : null) });
  },
  // Proves to the installed programs that this address is really ours and that its database answers.
  async 'GET /hello'(c) {
    const n = c.url.searchParams.get('n') || ''; if (!/^[\w-]{16,64}$/.test(n)) bad('درخواست نامعتبر است.');
    await c.db.prepare('SELECT 1').first(); let sig = '';
    if (c.env.HELLO_KEY) { const k = await crypto.subtle.importKey('jwk', JSON.parse(c.env.HELLO_KEY), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']); sig = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, enc.encode(`miran|${c.url.host}|${n}`))))); }
    return json({ ok: true, sig }, 200, { 'access-control-allow-origin': '*' });
  },
  // News for the devices of whoever is signed in. Without `after` a device only learns where to start, so a new install is not flooded.
  // Map window: a typed address to points on the map, and a point to an address. Also before signing up, so it is limited per device address there.
  async 'GET /places'(c) {
    const q = req(c.url.searchParams.get('q'), 'نشانی', 160), typing = c.url.searchParams.has('typing');
    await limit(c.db, `find${typing ? 't' : ''}:${await caller(c)}`, typing ? 150 : 50); return json(await findPlaces(q, typing));
  },
  // The PDF guides. The one for colleagues only opens for somebody signed in with a staff code; /guide/ itself is closed (see fetch).
  async 'GET /guide'(c) {
    const shop = c.url.searchParams.has('shop'); if (!shop && !(await whoami(c))) throw new Err(401, 'دوباره وارد شوید.');
    const r = await c.env.ASSETS.fetch(new URL(`/guide/${shop ? 'shop' : 'staff'}.pdf`, c.url)); if (!r.ok || !/pdf/.test(r.headers.get('content-type'))) throw new Err(404, 'راهنما پیدا نشد.');
    return new Response(r.body, { headers: { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="miran-guide${shop ? '-shop' : ''}.pdf"`, 'cache-control': 'private, no-cache', 'x-content-type-options': 'nosniff' } });
  },
  async 'GET /address'(c) {
    const [lat, lng] = ['lat', 'lng'].map((k) => c.url.searchParams.get(k)), a = geo(lat ? Number(lat) : null, 90), b = geo(lng ? Number(lng) : null, 180); if (a === null || b === null) bad('موقعیت درست نیست.');
    await limit(c.db, 'where:' + await caller(c), 60); return json(await whereIs(a, b));
  },
  async 'GET /notices'(c) {
    const l = await whoHere(c), me = ['user', 'shop'].map((k) => l.find((x) => x.kind === k)?.user_id ?? 0), a = c.url.searchParams.get('after'), after = a === null ? null : int(a, 'شناسه');
    const r = await c.db.batch([
      c.db.prepare('SELECT COALESCE(MAX(id),0) last FROM notices'),
      c.db.prepare(`SELECT id,title,body,link FROM notices WHERE ${MINE} AND id>?3 AND created_at>strftime('%Y-%m-%dT%H:%M:%SZ','now','-3 days') ORDER BY id DESC LIMIT 5`).bind(...me, after ?? 1e15),
      c.db.prepare(`SELECT id,title,body,link FROM notices WHERE ${MINE} ORDER BY id DESC LIMIT 1`).bind(...me),
    ]);
    return json({ last: r[0].results[0].last, list: r[1].results.reverse(), top: r[2].results[0] || null });
  },
  async 'GET /live'(c) {
    const o = c.req.headers.get('origin'); if (o && new URL(o).host !== c.url.host) throw new Err(403, 'درخواست نامعتبر است.');
    if (c.req.headers.get('upgrade') !== 'websocket') throw new Err(426, 'درخواست نامعتبر است.');
    return connect(c.env, keysOf(await whoHere(c)));
  },
  async 'GET /push'(c) { return json({ key: c.env.VAPID_KEY ? c.env.VAPID_PUB : '' }); },
  async 'POST /push'(c, b) {
    if (!goodEndpoint(b.endpoint)) bad('این مرورگر پشتیبانی نمی‌شود.');
    if (b.off) { await c.db.prepare('DELETE FROM push_subs WHERE endpoint=?').bind(b.endpoint).run(); return json({ ok: true }); }
    const l = await whoHere(c), me = l.find((x) => x.kind === (b.shop ? 'shop' : 'user')) || l[0];
    await limit(c.db, `push:${me.kind}:${me.user_id}`, 30);
    await c.db.prepare('INSERT INTO push_subs (endpoint,kind,user_id) VALUES (?,?,?) ON CONFLICT(endpoint) DO UPDATE SET kind=excluded.kind,user_id=excluded.user_id').bind(b.endpoint, me.kind, me.user_id).run();
    return json({ ok: true });
  },
  async 'POST /notices/test'(c, b) {
    const l = await whoHere(c), me = l.find((x) => x.kind === (b.shop ? 'shop' : 'user')) || l[0];
    await limit(c.db, `ntest:${me.kind}:${me.user_id}`, 10);
    await c.db.prepare('INSERT INTO notices (kind,user_id,title,body,link) VALUES (?,?,?,?,?)').bind(me.kind, me.user_id, 'اعلان‌های میران روشن است', 'خبرهای تازه همین‌جا به شما می‌رسد.', me.kind === 'shop' ? '#/shop/account' : '#/me').run();
    c.ctx.waitUntil(wake(c.env, c.db, [me])); return json({ ok: true });
  },
  async 'POST /shop/register'(c, b) {
    const phone = mobile(b.phone), key = goodKey(b.key);
    await limit(c.db, 'reg:' + c.ip, 20);
    const salt = rand(16), hash = await passHash(key, salt), code = digits(b.code).trim();
    const u = await c.db.prepare('SELECT * FROM shop_users WHERE phone=?').bind(phone).first();
    if (code || u) {
      await limit(c.db, 'scode:' + phone, 8);
      if (!code) return json({ needCode: true, error: 'این شماره قبلاً ثبت شده. وارد شوید، یا برای تغییر رمز از کارخانه کد بگیرید.' }, 409);
      if (!u || u.status === 'disabled' || !u.code_hash || u.code_expires < now() || !(await same(await sha(code), u.code_hash))) bad('کد درست نیست یا منقضی شده.');
      if (!(await c.db.prepare('UPDATE shop_users SET pass_hash=?, salt=?, code_hash=NULL WHERE id=? AND code_hash=?').bind(hash, salt, u.id, u.code_hash).run()).meta.changes) bad('این کد قبلاً استفاده شده.');
      await c.db.prepare("DELETE FROM sessions WHERE kind='shop' AND user_id=?").bind(u.id).run();
      return activateShop(c, u.id);
    }
    const s = await c.db.prepare('INSERT INTO shop_users (phone,shop,owner,kind,area,address,lat,lng,pass_hash,salt) VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING id').bind(phone, req(b.shop, 'نام فروشگاه', 100), req(b.owner, 'نام و نام خانوادگی', 80), str(b.kind, 40), str(b.area, 60), req(b.address, 'نشانی', 300), geo(b.lat, 90), geo(b.lng, 180), hash, salt).first();
    tell(c, { roles: SELL }, 'فروشگاه تازه ثبت‌نام کرد', [str(b.shop, 100), str(b.owner, 80), str(b.area, 60)].filter(Boolean).join('، '), '#/shops');
    return activateShop(c, s.id);
  },
  async 'POST /shop/login'(c, b) {
    const phone = mobile(b.phone), key = goodKey(b.key);
    await limit(c.db, 'ip:' + c.ip, 60); await limit(c.db, 'slogin:' + phone, 10);
    const u = await c.db.prepare('SELECT * FROM shop_users WHERE phone=?').bind(phone).first(), h = await passHash(key, u?.salt || 'none');
    if (!u || !(await same(h, u.pass_hash))) throw new Err(401, 'شماره موبایل یا رمز عبور درست نیست.');
    if (u.status === 'disabled') throw new Err(403, 'حساب شما غیرفعال شده است. با کارخانه تماس بگیرید.');
    await c.db.prepare('DELETE FROM attempts WHERE k=?').bind('slogin:' + phone).run();
    return activateShop(c, u.id);
  },
  async 'POST /db/login'(c, b) {
    await limit(c.db, 'db:' + c.ip, 6); await limit(c.db, 'db:all', 30);
    if (!c.env.DB_USER || !c.env.DB_PASS) throw new Err(503, 'ورود پایگاه داده تنظیم نشده است.');
    const a = await same(String(b.user), c.env.DB_USER), p = await same(String(b.pass), c.env.DB_PASS);
    if (!a || !p) throw new Err(401, 'نام کاربری یا رمز درست نیست.');
    return json({ ok: true }, 200, { 'set-cookie': await openSession(c, null, 'db') });
  },
};

const TABLES = ['users', 'shop_users', 'products', 'customers', 'orders', 'order_items', 'payments', 'expenses', 'visits', 'messages', 'files', 'stock_moves', 'batches', 'order_batches', 'returns', 'return_items', 'promos', 'route_stops', 'settings', 'documents', 'audit'];
const cols = (t) => (t === 'shop_users' ? 'id,phone,shop,owner,kind,area,address,status,customer_id,visitor_id,created_at' : t === 'users' ? 'id,phone,first,last,role,status,target,created_at' : '*');
const dbRoutes = {
  async 'GET /db/tables'(c) {
    const r = await c.db.batch(TABLES.map((t) => c.db.prepare(`SELECT COUNT(*) n FROM ${t}`)));
    return TABLES.map((name, i) => ({ name, n: r[i].results[0].n }));
  },
  async 'GET /db/table/:id'(c, _, t) { oneOf(t, TABLES, 'جدول'); return all(c.db.prepare(`SELECT ${cols(t)} FROM ${t} ORDER BY rowid DESC LIMIT 200`)); },
  async 'GET /db/export'(c) {
    const r = await c.db.batch(TABLES.map((t) => c.db.prepare(`SELECT ${cols(t)} FROM ${t}`)));
    await log(c, 'خروجی کامل پایگاه داده').run();
    return Object.fromEntries(TABLES.map((t, i) => [t, r[i].results]));
  },
  async 'POST /db/code'(c, b) { return issueCode(c, int(b.id, 'کاربر', 1)); },
  async 'POST /db/logout'(c) { await c.db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha(cookie(c.req, 'miran_db'))).run(); return { ok: true }; },
};

// Everything here is limited to the signed-in shop's own customer record.
const shopRoutes = {
  async 'POST /logout'(c) { await c.db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha(cookie(c.req, 'miran_shop'))).run(); return { ok: true }; },
  async 'POST /password'(c, b) {
    await limit(c.db, 'spw:' + c.shop.id, 8);
    const u = await c.db.prepare('SELECT salt,pass_hash FROM shop_users WHERE id=?').bind(c.shop.id).first();
    if (!(await same(await passHash(goodKey(b.old), u.salt), u.pass_hash))) bad('رمز فعلی درست نیست.');
    const salt = rand(16);
    await c.db.batch([
      c.db.prepare('UPDATE shop_users SET pass_hash=?, salt=? WHERE id=?').bind(await passHash(goodKey(b.key), salt), salt, c.shop.id),
      c.db.prepare("DELETE FROM sessions WHERE kind='shop' AND user_id=? AND token_hash<>?").bind(c.shop.id, await sha(cookie(c.req, 'miran_shop'))),
    ]);
    return { ok: true };
  },
  // The shop owner's point on the map also fills in their district and address. What the map does not know stays as it was.
  async 'POST /place'(c, b) {
    await limit(c.db, 'place:' + c.shop.id, 20); await setPlace(c, b, c.shop.customer_id);
    const w = await whereIs(+b.lat, +b.lng), no = digits(b.plaque); if (w.address && /^\d{1,6}$/.test(no) && !w.address.includes('پلاک')) w.address += `، پلاک ${faNum(no)}`;
    if (w.area || w.address) await c.db.batch(['customers', 'shop_users'].map((t) => c.db.prepare(`UPDATE ${t} SET area=CASE WHEN ?1='' THEN area ELSE ?1 END, address=CASE WHEN ?2='' THEN address ELSE ?2 END WHERE id=?3`).bind(w.area, w.address, t === 'customers' ? c.shop.customer_id : c.shop.id)));
    return { ok: true, ...w };
  },
  async 'GET /docs/:id'(c, _, id) { return docFull(c, id, 'o.customer_id=?', c.shop.customer_id); },
  async 'POST /profile'(c, b) {
    const v = [req(b.shop, 'نام فروشگاه', 100), req(b.owner, 'نام و نام خانوادگی', 80), str(b.area, 60), req(b.address, 'نشانی', 300)];
    await c.db.batch([
      c.db.prepare('UPDATE customers SET shop=?,owner=?,area=?,address=? WHERE id=?').bind(...v, c.shop.customer_id),
      c.db.prepare('UPDATE shop_users SET shop=?,owner=?,area=?,address=? WHERE id=?').bind(...v, c.shop.id),
    ]);
    return { ok: true };
  },
  async 'GET /bootstrap'(c) {
    const id = c.shop.customer_id;
    const [cu, products, promos, orders, payments, items, docs] = (await c.db.batch([
      c.db.prepare(`SELECT c.shop,c.owner,c.kind,c.area,c.address,c.lat,c.lng,b.balance,(SELECT ${NAME} FROM users u WHERE u.id=?2) visitor FROM customers c JOIN balances b ON b.id=c.id WHERE c.id=?1`).bind(id, c.shop.visitor_id),
      c.db.prepare('SELECT id,name,category,unit,image,tint,price,active FROM products WHERE active=1 ORDER BY sort,id'),
      c.db.prepare("SELECT r.* FROM promos r JOIN customers c ON c.id=? WHERE r.active=1 AND (r.customer_kind='' OR r.customer_kind=c.kind)").bind(id),
      c.db.prepare('SELECT id,status,status_note,total,subtotal,discount,pay_method,delivery_date,note,created_at,shop_user_id IS NOT NULL online FROM orders WHERE customer_id=? ORDER BY id DESC LIMIT 60').bind(id),
      c.db.prepare('SELECT id,amount,method,due_date,status,created_at FROM payments WHERE customer_id=? ORDER BY id DESC LIMIT 40').bind(id),
      c.db.prepare('SELECT order_id,product_id,name,unit,qty,price,gift FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE customer_id=? ORDER BY id DESC LIMIT 60)').bind(id),
      c.db.prepare('SELECT d.id,d.kind,d.number,d.order_id FROM documents d JOIN orders o ON o.id=d.order_id WHERE o.customer_id=? ORDER BY d.kind DESC').bind(id),
    ])).map((x) => x.results);
    return { cash: await cashPct(c), me: { ...cu[0], phone: c.shop.phone }, products, promos, payments, orders: orders.map((o) => ({ ...o, items: items.filter((i) => i.order_id === o.id), docs: docs.filter((d) => d.order_id === o.id) })) };
  },
  async 'POST /orders'(c, b) {
    const u = uid(b.uid), dup = await c.db.prepare('SELECT id,shop_user_id FROM orders WHERE uid=?').bind(u).first();
    if (dup) return dup.shop_user_id === c.shop.id ? { id: dup.id } : bad('شناسه تکراری است.');
    await limit(c.db, 'sorder:' + c.shop.id, 15);
    // Customer and discount never come from the shop's request; paying cash earns the factory's cash discount.
    const o = await orderInput(c, { ...b, customer_id: c.shop.customer_id, discount: b.pay_method === 'نقد' ? await cashPct(c) : 0 }), r = await saveOrder(c, u, o, c.shop.visitor_id, c.shop.id);
    tell(c, { roles: ADMIN, users: [c.shop.visitor_id] }, `سفارش آنلاین تازه از ${c.shop.shop}`, `سفارش ${faNum(r.id)}، ${o.total ? toman(o.total) : 'بدون قیمت'}`, `#/orders/${r.id}`);
    return r;
  },
  async 'POST /orders/:id/cancel'(c, _, id) {
    const r = await c.db.prepare("UPDATE orders SET status='cancelled', status_note='لغو توسط فروشگاه', op=? WHERE id=? AND shop_user_id=? AND status='submitted'").bind(rand(8), id, c.shop.id).run();
    if (!r.meta.changes) throw new Err(409, 'این سفارش دیگر قابل لغو نیست. با ویزیتور خود تماس بگیرید.');
    tell(c, { roles: ADMIN, users: [c.shop.visitor_id] }, `سفارش ${faNum(id)} لغو شد`, `${c.shop.shop} سفارش خودش را لغو کرد.`, `#/orders/${id}`);
    return { ok: true };
  },
};

const routes = {
  // shop owner accounts
  async 'GET /shops'(c) {
    need(c.user, [...OFFICE, ...VISITOR]);
    return all(c.db.prepare(`SELECT s.id,s.phone,s.shop,s.owner,s.kind,s.area,s.address,s.status,s.customer_id,s.visitor_id,s.created_at,cu.shop customer,cu.kind ckind,cu.lat,cu.lng,(SELECT ${NAME} FROM users u WHERE u.id=${SHOP_VISITOR}) visitor,(SELECT COUNT(*) FROM orders o WHERE o.shop_user_id=s.id) orders FROM shop_users s LEFT JOIN customers cu ON cu.id=s.customer_id ORDER BY s.id DESC LIMIT 500`));
  },
  async 'POST /shops/:id'(c, b, id) {
    need(c.user, ADMIN);
    const s = await c.db.prepare('SELECT * FROM shop_users WHERE id=?').bind(id).first(); if (!s) throw new Err(404, 'فروشگاه پیدا نشد.');
    const status = oneOf(b.status, ['active', 'disabled'], 'وضعیت');
    if (status === 'disabled') {
      await c.db.batch([c.db.prepare("UPDATE shop_users SET status='disabled' WHERE id=?").bind(id), c.db.prepare("DELETE FROM sessions WHERE kind='shop' AND user_id=?").bind(id), log(c, 'غیرفعال کردن فروشگاه', s.shop)]);
      return { ok: true };
    }
    const v = b.visitor_id ? int(b.visitor_id, 'همکار مسئول', 1) : null, u = v && await c.db.prepare("SELECT role FROM users WHERE id=? AND status='active'").bind(v).first();
    if (v && (!u || !SELL.includes(u.role))) bad('همکار مسئول پیدا نشد.');
    const cu = int(b.customer_id || s.customer_id, 'مشتری', 1);
    if (!(await c.db.prepare('SELECT 1 FROM customers WHERE id=?').bind(cu).first())) bad('مشتری پیدا نشد.');
    const q = [c.db.prepare("UPDATE shop_users SET status='active',customer_id=?,visitor_id=? WHERE id=?").bind(cu, v, id), log(c, 'ویرایش فروشگاه', `${s.shop} — مشتری ${cu}`)];
    if (cu === s.customer_id) { if (b.kind !== undefined) q.push(c.db.prepare('UPDATE customers SET kind=? WHERE id=?').bind(str(b.kind, 40), cu)); }
    else {
      // The record made at sign-up turned out to be an existing customer: move its history over and drop the duplicate.
      const old = await c.db.prepare('SELECT id FROM customers WHERE id=? AND uid=?').bind(s.customer_id, `shop-account-${id}`).first();
      if (old) q.push(...['orders', 'payments', 'visits', 'returns', 'shop_users'].map((x) => c.db.prepare(`UPDATE ${x} SET customer_id=? WHERE customer_id=?`).bind(cu, old.id)),
        c.db.prepare('UPDATE OR IGNORE route_stops SET customer_id=? WHERE customer_id=?').bind(cu, old.id), c.db.prepare('DELETE FROM route_stops WHERE customer_id=?').bind(old.id), c.db.prepare('DELETE FROM customers WHERE id=?').bind(old.id));
    }
    await c.db.batch(q);
    if (v && v !== s.visitor_id) tell(c, { users: [v] }, 'یک فروشگاه به شما سپرده شد', s.shop, '#/shops');
    return { ok: true };
  },
  async 'POST /shops/:id/code'(c, _, id) { need(c.user, ADMIN); noTrial(c); return issueCode(c, int(id, 'فروشگاه', 1), 'shop_users'); },
  async 'POST /logout'(c) { await c.db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha(cookie(c.req, 'miran_s'))).run(); return { ok: true }; },
  async 'GET /bootstrap'(c) {
    const mine = VISITOR.includes(c.user.role);
    const r = await c.db.batch([
      c.db.prepare(`SELECT p.*,${FREE} free,${HELD} held FROM products p ORDER BY sort,id`),
      c.db.prepare('SELECT c.*, b.balance FROM customers c JOIN balances b ON b.id=c.id ORDER BY c.shop'),
      c.db.prepare(`SELECT id,first,last,role,status FROM users u WHERE status IN ('active','disabled','invited') AND (trial IS NULL OR id=${c.user.id})`),
      c.db.prepare('SELECT * FROM promos ORDER BY active DESC, product_id, min_qty'),
      c.db.prepare("SELECT id,product_id,code,produced,expires,qty FROM batches WHERE qty>0 OR expires>date('now','-60 days') ORDER BY expires,id LIMIT 500"),
      c.db.prepare(`SELECT visitor_id,day,customer_id FROM route_stops ${mine ? 'WHERE visitor_id=?' : ''} ORDER BY visitor_id,day,pos`).bind(...(mine ? [c.user.id] : [])),
      c.db.prepare(`SELECT user_id,customer_id,result FROM visits WHERE date(created_at,${TZ})=date('now',${TZ}) UNION ALL SELECT user_id,customer_id,'سفارش داد' FROM orders WHERE date(created_at,${TZ})=date('now',${TZ}) AND source='' AND status NOT IN ('cancelled','rejected')`),
    ]);
    const x = r.map((i) => i.results);
    if (c.user.role === 'warehouse') return { me: c.user, products: x[0].map(({ price, ...p }) => p), customers: [], users: x[2], promos: [], batches: x[4], stops: [], visited: [], cash: 0 };
    if (c.user.role === 'accountant') return { me: c.user, products: [], customers: x[1], users: x[2], promos: [], batches: [], stops: [], visited: [], cash: await cashPct(c) };
    return { cash: await cashPct(c), me: c.user, products: x[0], customers: x[1], users: x[2], promos: x[3], batches: x[4], stops: x[5], visited: x[6] };
  },

  // Daily sales of any period, for the month picker on the dashboard. Visitors only ever get their own.
  async 'GET /sales'(c) {
    const [f, t] = range(c), w = VISITOR.includes(c.user.role) ? ` AND o.user_id=${c.user.id}` : '', d = `date(o.created_at,${TZ})`;
    if (!(Date.parse(t) >= Date.parse(f) && Date.parse(t) - Date.parse(f) <= 31 * 864e5)) bad('بازه درست نیست.');
    return { days: await all(c.db.prepare(`SELECT ${d} d, SUM(total) v, COUNT(*) n FROM orders o WHERE ${SOLD}${w} AND ${d} BETWEEN ? AND ? GROUP BY 1`).bind(f, t)) };
  },
  async 'GET /dashboard'(c) {
    const mine = VISITOR.includes(c.user.role), w = mine ? ` AND o.user_id=${c.user.id}` : '', wv = mine ? ` AND user_id=${c.user.id}` : '';
    const d = `date(o.created_at,${TZ})`, today = `date('now',${TZ})`;
    // Persian month start is computed in the browser and passed in.
    const m = day(c.url.searchParams.get('month')) || bad('ماه درست نیست.');
    const q = (s, ...a) => c.db.prepare(s).bind(...a);
    const r = await c.db.batch([
      q(`SELECT COALESCE(SUM(CASE WHEN ${d}=${today} THEN total END),0) today, COALESCE(SUM(total),0) month, COUNT(*) n, (SELECT MIN(${d}) FROM orders o WHERE ${SOLD}${w}) first FROM orders o WHERE ${SOLD}${w} AND ${d}>=?`, m),
      q(`SELECT COUNT(*) n FROM orders o WHERE status='submitted'${w}`),
      q(`SELECT ${d} d, SUM(total) v, COUNT(*) n FROM orders o WHERE ${SOLD}${w} AND ${d}>date('now',${TZ},'-14 days') GROUP BY 1`),
      q(`SELECT i.name, SUM(ROUND(i.qty*i.price*(1-o.discount/100))) v, SUM(i.qty) q, i.unit FROM order_items i JOIN orders o ON o.id=i.order_id WHERE ${SOLD}${w} AND ${d}>=? GROUP BY i.product_id ORDER BY v DESC LIMIT 6`, m),
      q(`SELECT u.id, ${NAME} name, u.role, u.target, COALESCE(SUM(o.total),0) v, COUNT(o.id) n FROM users u LEFT JOIN orders o ON o.user_id=u.id AND ${SOLD} AND ${d}>=?1 WHERE u.status='active' AND (u.trial IS NULL OR u.id=${c.user.id}) AND (u.role IN ('phone_visitor','field_visitor') OR o.id IS NOT NULL)${mine ? ` AND u.id=${c.user.id}` : ''} GROUP BY u.id ORDER BY v DESC`, m),
      q(`SELECT COUNT(*) n FROM visits WHERE date(created_at,${TZ})=${today}${wv}`),
      q(`SELECT v.next_date, c.shop, c.id FROM visits v JOIN customers c ON c.id=v.customer_id WHERE v.next_date IS NOT NULL AND v.next_date>=date('now',${TZ},'-7 days') AND v.next_date<=date('now',${TZ},'+7 days')${mine ? ` AND v.user_id=${c.user.id}` : ''} AND NOT EXISTS (SELECT 1 FROM visits x WHERE x.customer_id=v.customer_id AND x.id>v.id) ORDER BY 1 LIMIT 8`),
      ...(mine ? [] : [
        q('SELECT COALESCE(SUM(balance),0) v FROM balances WHERE balance>0'),
        q(`SELECT COALESCE(SUM(amount),0) v FROM payments WHERE status='confirmed' AND date(created_at,${TZ})>=?`, m),
        q(`SELECT COALESCE(SUM(amount),0) v, COUNT(*) n FROM payments WHERE status='pending'`),
        q("SELECT COUNT(*) n FROM users WHERE status='pending'"),
        q('SELECT id,name,unit,stock FROM products WHERE active=1 AND stock IS NOT NULL AND stock<=low_stock'),
        q("SELECT COUNT(*) n FROM returns WHERE status='pending'"),
        q(`SELECT b.id,b.code,b.expires,b.qty,p.name,p.unit FROM batches b JOIN products p ON p.id=b.product_id WHERE b.qty>0 AND b.expires<=date('now',${TZ},'+10 days') ORDER BY b.expires LIMIT 10`),
        q(`SELECT COUNT(*) n FROM orders o WHERE ${SOLD} AND ${NODOC}`),
      ]),
    ]);
    const x = (i) => r[i]?.results;
    if (c.user.role === 'accountant') return { sales: x(0)[0], waiting: x(1)[0].n, days: x(2), debt: x(7)[0].v, collected: x(8)[0].v, pendingPay: x(9)[0], pendingReturns: x(12)[0].n, pendingDocs: x(14)[0].n };
    return { sales: x(0)[0], waiting: x(1)[0].n, days: x(2), top: x(3), team: x(4), visits: x(5)[0].n, follow: x(6), ...(mine ? {} : { debt: x(7)[0].v, collected: x(8)[0].v, pendingPay: x(9)[0], pendingUsers: x(10)[0].n, low: x(11), pendingReturns: x(12)[0].n, expiring: x(13), pendingDocs: x(14)[0].n }) };
  },

  // products & stock
  async 'POST /products'(c, b) {
    need(c.user, ADMIN);
    const v = [req(b.name, 'نام محصول', 100), req(b.category, 'دسته', 40), req(b.unit, 'واحد', 20), oneOf(b.tint || 'navy', ['navy', 'red', 'amber', 'sky'], 'رنگ'), int(b.price, 'قیمت'), real(b.low_stock || 0, 'حد هشدار', 0, 1e9), b.active ? 1 : 0];
    let id = b.id ? int(b.id, 'محصول', 1) : null; const was = id && await c.db.prepare('SELECT price,active FROM products WHERE id=?').bind(id).first();
    if (id) {
      const r = await c.db.prepare('UPDATE products SET name=?,category=?,unit=?,tint=?,price=?,low_stock=?,active=? WHERE id=?').bind(...v, id).run();
      if (!r.meta.changes) throw new Err(404, 'محصول پیدا نشد.');
    } else id = (await c.db.prepare('INSERT INTO products (name,category,unit,tint,price,low_stock,active) VALUES (?,?,?,?,?,?,?) RETURNING id').bind(...v).first()).id;
    if (b.image) {
      const m = /^data:(image\/(?:webp|png|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(b.image);
      if (!m || m[2].length > 900000) bad('عکس مناسب نیست یا حجمش زیاد است.');
      const data = Uint8Array.from(atob(m[2]), (x) => x.charCodeAt(0)), ver = rand(4);
      await c.db.batch([
        c.db.prepare('INSERT OR REPLACE INTO product_images VALUES (?,?,?,?)').bind(id, m[1], data, ver),
        c.db.prepare('UPDATE products SET image=? WHERE id=?').bind(`/api/img/${id}?v=${ver}`, id),
      ]);
    }
    await log(c, 'ثبت محصول', `${v[0]} — قیمت ${v[4]}`).run();
    if (v[6] && !was?.active) tell(c, { roles: SELL }, `محصول تازه: ${v[0]}`, v[4] ? `هر ${v[2]} ${toman(v[4])}` : 'قیمت هنوز ثبت نشده.', '#/sell');
    else if (v[6] && was.price !== v[4]) tell(c, { roles: SELL }, 'قیمت محصولات عوض شد', `${v[0]}: ${toman(v[4])}. لیست قیمت را ببینید.`, '#/sell', true);
    return { id };
  },
  async 'POST /stock'(c, b) {
    need(c.user, ['warehouse']);
    const id = int(b.product_id, 'محصول', 1), d = real(b.delta, 'مقدار', -1e7, 1e7); if (!d) bad('مقدار را وارد کنید.');
    if (!(await c.db.prepare('SELECT 1 FROM products WHERE id=?').bind(id).first())) bad('محصول پیدا نشد.');
    const why = req(b.reason, 'علت', 100), q = [], code = str(digits(b.code), 40).toUpperCase(), stock = c.db.prepare('UPDATE products SET stock=ROUND(COALESCE(stock,0)+?,3) WHERE id=?').bind(d, id);
    let label = '';
    if (d > 0 && (code || b.expires)) {
      if (!code || !b.expires) bad('شماره سری و تاریخ انقضا را با هم وارد کنید.');
      const made = day(b.produced), exp = day(b.expires); if (made && made > exp) bad('تاریخ تولید نمی‌تواند بعد از انقضا باشد.');
      const old = await c.db.prepare('SELECT expires FROM batches WHERE product_id=? AND code=?').bind(id, code).first();
      if (old && old.expires !== exp) bad('این شماره سری قبلاً با تاریخ انقضای دیگری ثبت شده.');
      q.push(stock, c.db.prepare('INSERT INTO batches (product_id,code,produced,expires,qty) VALUES (?,?,?,?,?) ON CONFLICT(product_id,code) DO UPDATE SET qty=ROUND(qty+excluded.qty,3)').bind(id, code, made, exp, d)); label = ` (سری ${code})`;
    } else if (b.batch_id) {
      const x = await c.db.prepare('SELECT code,expires FROM batches WHERE id=? AND product_id=?').bind(int(b.batch_id, 'سری', 1), id).first(); if (!x) bad('سری پیدا نشد.');
      const u = c.db.prepare('UPDATE batches SET qty=ROUND(qty+?,3) WHERE id=?').bind(d, +b.batch_id); q.push(...(d > 0 ? [stock, u] : [u, stock])); label = ` (سری ${x.code})`;
    } else q.push(stock);
    q.push(c.db.prepare('INSERT INTO stock_moves (product_id,delta,reason,user_id) VALUES (?,?,?,?)').bind(id, d, why + label, c.user.id));
    try { await c.db.batch(q); } catch (e) { if (!/stock_guard|CHECK/.test(e.message)) throw e; bad(b.batch_id ? 'این مقدار از موجودی این سری بیشتر است.' : 'موجودی بدون سری به این مقدار نمی‌رسد. خروج را از لیست سری‌ها ثبت کنید.'); }
    if (d > 0) tell(c, { roles: SELL }, 'موجودی انبار تازه شد', `${(await c.db.prepare('SELECT name FROM products WHERE id=?').bind(id).first()).name} به انبار اضافه شد.`, '#/stock', true);
    else lowStock(c, [id], -d);
    return { ok: true };
  },
  async 'GET /batches/:id'(c, _, id) {
    need(c.user, STORE);
    const r = await c.db.batch([
      c.db.prepare('SELECT b.*, p.name, p.unit FROM batches b JOIN products p ON p.id=b.product_id WHERE b.id=?').bind(id),
      c.db.prepare(`SELECT o.id,o.status,o.created_at,cu.shop,cu.phone,ob.qty FROM order_batches ob JOIN orders o ON o.id=ob.order_id JOIN customers cu ON cu.id=o.customer_id WHERE ob.batch_id=? AND ${SOLD} ORDER BY o.id DESC LIMIT 500`).bind(id),
    ]);
    if (!r[0].results[0]) throw new Err(404, 'سری پیدا نشد.');
    return { ...r[0].results[0], sold: c.user.role === 'warehouse' ? [] : r[1].results };
  },
  // The keeper types what is physically on the shelf. Goods of approved orders are still there but already sold, so they are left out of what can be ordered.
  async 'POST /stock/count'(c, b) {
    need(c.user, ['warehouse']);
    const want = new Map(); for (const i of Array.isArray(b.items) ? b.items.slice(0, 300) : []) want.set(int(i.product_id, 'محصول', 1), real(i.qty, 'موجودی', 0, 1e7));
    if (!want.size) bad('موجودی هیچ محصولی وارد نشده.');
    const [ps, bs] = (await c.db.batch([c.db.prepare(`SELECT p.id,p.name,p.unit,p.stock,${HELD} held FROM products p`), c.db.prepare('SELECT id,product_id,qty FROM batches WHERE qty>0 ORDER BY expires,id')])).map((x) => x.results);
    const q = [];
    for (const [id, qty] of want) {
      const p = ps.find((x) => x.id === id); if (!p) bad('محصول پیدا نشد.');
      if (qty < p.held) bad(`${p.name}: ${p.held} ${p.unit} برای سفارش‌های تأییدشده لازم است، ولی ${qty} شمرده شده. اول با مدیر هماهنگ کنید.`);
      const d = r3(qty - p.held - (p.stock || 0)); if (!d && p.stock !== null) continue;
      let miss = Math.max(0, r3(-d - Math.max(0, r3((p.stock || 0) - bs.filter((x) => x.product_id === id).reduce((s, x) => s + x.qty, 0)))));
      for (const x of bs) if (x.product_id === id && miss > 0) { const t = r3(Math.min(miss, x.qty)); q.push(c.db.prepare('UPDATE batches SET qty=ROUND(qty-?,3) WHERE id=?').bind(t, x.id)); miss = r3(miss - t); }
      q.push(c.db.prepare('UPDATE products SET stock=ROUND(COALESCE(stock,0)+?,3) WHERE id=?').bind(d, id));
      if (d) q.push(c.db.prepare('INSERT INTO stock_moves (product_id,delta,reason,user_id) VALUES (?,?,?,?)').bind(id, d, 'شمارش انبار', c.user.id));
    }
    if (q.length) await guarded(c, q);
    return { ok: true };
  },
  async 'POST /settings'(c, b) {
    need(c.user, ADMIN); const v = real(b.cash_discount, 'تخفیف نقدی', 0, 50);
    await c.db.batch([c.db.prepare("INSERT INTO settings VALUES ('cash_discount',?1) ON CONFLICT(k) DO UPDATE SET v=?1").bind(String(v)), log(c, 'تخفیف نقدی', `${v}٪`)]);
    return { ok: true };
  },
  async 'GET /stock'(c) { need(c.user, STORE); return all(c.db.prepare(`SELECT s.*, p.name, p.unit, ${NAME} uname FROM stock_moves s JOIN products p ON p.id=s.product_id JOIN users u ON u.id=s.user_id ORDER BY s.id DESC LIMIT 100`)); },

  // customers
  async 'POST /customers/:id/place'(c, b, id) { return setPlace(c, b, int(id, 'مشتری', 1)); },
  async 'POST /customers'(c, b) {
    const v = [req(b.shop, 'نام فروشگاه', 100), str(b.owner, 80), str(digits(b.phone), 20), str(b.area, 60), str(b.address, 300), str(b.kind, 40), str(b.note, 500), geo(b.lat, 90), geo(b.lng, 180)];
    if (b.id) {
      const id = int(b.id, 'مشتری', 1);
      const r = await c.db.prepare('UPDATE customers SET shop=?,owner=?,phone=?,area=?,address=?,kind=?,note=?,lat=COALESCE(?,lat),lng=COALESCE(?,lng) WHERE id=?').bind(...v, id).run();
      if (!r.meta.changes) throw new Err(404, 'مشتری پیدا نشد.');
      if (OFFICE.includes(c.user.role) && b.credit_limit !== undefined) await c.db.prepare('UPDATE customers SET credit_limit=? WHERE id=?').bind(int(b.credit_limit, 'سقف اعتبار'), id).run();
      return { id };
    }
    const u = uid(b.uid);
    await c.db.prepare('INSERT INTO customers (shop,owner,phone,area,address,kind,note,lat,lng,credit_limit,created_by,uid) VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(uid) DO NOTHING').bind(...v, OFFICE.includes(c.user.role) ? int(b.credit_limit || 0, 'سقف اعتبار') : 0, c.user.id, u).run();
    return c.db.prepare('SELECT id FROM customers WHERE uid=?').bind(u).first();
  },
  async 'GET /customers/:id'(c, _, id) {
    const w = VISITOR.includes(c.user.role) ? ` AND o.user_id=${c.user.id}` : '';
    const r = await c.db.batch([
      c.db.prepare('SELECT c.*, b.balance FROM customers c JOIN balances b ON b.id=c.id WHERE c.id=?').bind(id),
      c.db.prepare(`SELECT o.id,o.total,o.status,o.created_at,${NAME} uname FROM orders o JOIN users u ON u.id=o.user_id WHERE o.customer_id=?${w} ORDER BY o.id DESC LIMIT 50`).bind(id),
      c.db.prepare('SELECT * FROM payments WHERE customer_id=? ORDER BY id DESC LIMIT 50').bind(id),
      c.db.prepare(`SELECT v.*, ${NAME} uname FROM visits v JOIN users u ON u.id=v.user_id WHERE customer_id=? ORDER BY v.id DESC LIMIT 50`).bind(id),
      c.db.prepare(`SELECT r.id,r.status,r.total,r.created_at,${NAME} uname FROM returns r JOIN users u ON u.id=r.user_id WHERE r.customer_id=? ORDER BY r.id DESC LIMIT 50`).bind(id),
    ]);
    if (!r[0].results[0]) throw new Err(404, 'مشتری پیدا نشد.');
    return { ...r[0].results[0], orders: r[1].results, payments: r[2].results, visits: c.user.role === 'accountant' ? [] : r[3].results, returns: r[4].results };
  },

  // orders
  async 'GET /orders'(c) {
    const [f, t] = range(c), s = c.url.searchParams.get('status') || '';
    const w = VISITOR.includes(c.user.role) ? ` AND (o.user_id=${c.user.id} OR o.source='shop')` : '';
    return all(c.db.prepare(`SELECT o.id,o.source,o.total,o.status,o.pay_method,o.delivery_date,o.created_at,cu.shop,cu.owner,cu.area,cu.address,${NAME} uname,(SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id) n FROM orders o JOIN customers cu ON cu.id=o.customer_id JOIN users u ON u.id=o.user_id WHERE date(o.created_at,${TZ}) BETWEEN ?1 AND ?2 AND (?3='' OR o.status=?3)${w} ORDER BY o.id DESC LIMIT 300`).bind(f, t, s));
  },
  async 'GET /orders/:id'(c, _, id) { return { ...(await orderFull(c, id)), docs: await all(c.db.prepare('SELECT id,kind,number FROM documents WHERE order_id=? ORDER BY kind DESC').bind(id)) }; },
  // Invoices and delivery orders: only the accountant issues them; whoever may see the order may read and print them.
  async 'GET /docs'(c) {
    need(c.user, ISSUE);
    const r = await c.db.batch([
      c.db.prepare(`SELECT o.id,o.total,o.status,o.created_at,cu.shop,cu.owner,(SELECT group_concat(kind) FROM documents d WHERE d.order_id=o.id) has FROM orders o JOIN customers cu ON cu.id=o.customer_id WHERE ${SOLD} AND ${NODOC} ORDER BY o.id DESC LIMIT 200`),
      c.db.prepare("SELECT d.id,d.kind,d.number,d.order_id,d.created_at,o.total,o.status='cancelled' void,json_extract(d.data,'$.shop') shop,json_extract(d.data,'$.owner') owner FROM documents d JOIN orders o ON o.id=d.order_id ORDER BY d.id DESC LIMIT 300"),
    ]);
    return { waiting: r[0].results, docs: r[1].results };
  },
  async 'GET /docs/:id'(c, _, id) { const d = await docFull(c, id); await orderFull(c, d.order_id); return d; },
  async 'POST /orders/:id/docs'(c, b, id) {
    need(c.user, ISSUE); const kind = oneOf(b.kind, ['invoice', 'waybill'], 'نوع سند'), o = await orderFull(c, id);
    const data = JSON.stringify({ order_id: o.id, shop: o.shop, owner: o.owner, phone: o.cphone, area: o.area, address: o.address, uname: o.uname, pay_method: o.pay_method, delivery_date: o.delivery_date, note: o.note, subtotal: o.subtotal, discount: o.discount, total: o.total, items: o.items.map((i) => ({ product_id: i.product_id, name: i.name, unit: i.unit, qty: i.qty, price: i.price, gift: i.gift })), batches: o.batches });
    // One document of each kind per order, numbered without gaps. Issuing the delivery order again only updates driver, plate and note.
    await c.db.batch([
      c.db.prepare(`INSERT INTO documents (kind,number,order_id,user_id,driver,plate,note,data) SELECT ?1,(SELECT COALESCE(MAX(number),0)+1 FROM documents WHERE kind=?1),o.id,?3,?4,?5,?6,?7 FROM orders o WHERE o.id=?2 AND ${SOLD} ON CONFLICT(kind,order_id) DO UPDATE SET driver=excluded.driver,plate=excluded.plate,note=excluded.note WHERE kind='waybill'`).bind(kind, id, c.user.id, str(b.driver, 80), str(b.plate, 30), str(b.note, 300), data),
      log(c, kind === 'invoice' ? 'صدور فاکتور' : 'صدور حواله', `سفارش ${id}`),
    ]);
    const d = await c.db.prepare('SELECT id FROM documents WHERE kind=? AND order_id=?').bind(kind, id).first();
    if (!d || !['approved', 'shipped', 'delivered'].includes(o.status)) bad('حواله و فاکتور فقط برای سفارش تأییدشده صادر می‌شود.');
    if (kind === 'invoice') { const t = `فاکتور سفارش ${faNum(id)} صادر شد`; tell(c, { users: [o.user_id] }, t, o.shop, `#/orders/${id}`, true); tell(c, { customer: o.customer_id }, t, toman(o.total), `#/shop/orders/${id}`, true); }
    return docFull(c, d.id);
  },
  async 'POST /orders'(c, b) {
    need(c.user, SELL);
    const u = uid(b.uid), dup = await c.db.prepare('SELECT id,user_id FROM orders WHERE uid=?').bind(u).first();
    if (dup) return dup.user_id === c.user.id ? { id: dup.id } : bad('شناسه تکراری است.');
    const o = await orderInput(c, b), r = await saveOrder(c, u, o, c.user.id);
    tell(c, { roles: ADMIN }, `سفارش تازه از ${await shopOf(c, o.customer)}`, `سفارش ${faNum(r.id)}، ${o.total ? toman(o.total) : 'بدون قیمت'}، ثبت: ${fullName(c.user)}`, `#/orders/${r.id}`);
    return r;
  },
  async 'POST /orders/:id'(c, b, id) {
    need(c.user, SELL); const was = await orderFull(c, id); if (was.user_id !== c.user.id) need(c.user, ADMIN);
    const o = await orderInput(c, b), op = rand(8), mark = 'EXISTS (SELECT 1 FROM orders WHERE id=? AND op=?)';
    const r = await c.db.batch([
      c.db.prepare("UPDATE orders SET customer_id=?,pay_method=?,discount=?,subtotal=?,total=?,delivery_date=?,note=?,op=? WHERE id=? AND status='submitted'").bind(o.customer, o.pay, o.discount, o.subtotal, o.total, o.date, o.note, op, id),
      c.db.prepare(`DELETE FROM order_items WHERE order_id=? AND ${mark}`).bind(id, id, op),
      c.db.prepare(`INSERT INTO order_items (order_id,product_id,name,unit,qty,price,gift) SELECT ?,${J('id')},${J('name')},${J('unit')},${J('qty')},${J('price')},${J('gift')} FROM json_each(?) j WHERE ${mark}`).bind(id, JSON.stringify(o.items), id, op),
    ]);
    if (!r[0].meta.changes) throw new Err(409, 'فقط سفارش در انتظار تأیید قابل ویرایش است.');
    tell(c, { roles: APPROVE, users: [was.user_id] }, `سفارش ${faNum(id)} ویرایش شد`, `${was.shop}، ویرایش: ${fullName(c.user)}`, `#/orders/${id}`, true);
    return { id: +id };
  },
  async 'POST /orders/:id/status'(c, b, id) {
    const o = await orderFull(c, id), to = oneOf(b.status, Object.keys(FLOW), 'وضعیت'), op = rand(8);
    if (to === 'approved' || to === 'rejected') need(c.user, APPROVE);
    else if (to === 'cancelled') { if (!(o.status === 'submitted' && o.user_id === c.user.id)) need(c.user, ADMIN); }
    else need(c.user, OFFICE);
    if (!FLOW[to].includes(o.status)) throw new Err(409, 'وضعیت این سفارش همین حالا عوض شده. دوباره بازش کنید.');
    const mark = 'EXISTS (SELECT 1 FROM orders WHERE id=? AND op=?)', q = [];
    let { subtotal, total } = o;
    const items = o.items;
    const reason = `سفارش ${id}`;
    if (to === 'approved') {
      const [ps, bs, promos, cu] = (await c.db.batch([
        c.db.prepare('SELECT id,name,price,stock,unit FROM products'), c.db.prepare('SELECT id,product_id,qty,expires FROM batches WHERE qty>0 ORDER BY expires,id'),
        c.db.prepare('SELECT * FROM promos WHERE active=1'), c.db.prepare('SELECT kind FROM customers WHERE id=?').bind(o.customer_id),
      ])).map((x) => x.results);
      const noPrice = [], short = [], take = [], out = [];
      for (const i of items) {
        const p = ps.find((x) => x.id === i.product_id), need = r3(i.qty + i.gift);
        if (i.qty && !i.price) { i.price = unitPrice(p, i.qty, promos, cu[0].kind, irToday()); if (!i.price) noPrice.push(p.name); }
        if (p.stock === null) continue;
        // First expired, first out; expired batches are never sold.
        const mine = bs.filter((x) => x.product_id === p.id), good = mine.filter((x) => x.expires >= irToday());
        const loose = Math.max(0, r3(p.stock - mine.reduce((s, x) => s + x.qty, 0))), free = r3(loose + good.reduce((s, x) => s + x.qty, 0));
        if (free < need) { short.push(`${p.name} (قابل فروش ${free} ${p.unit})`); continue; }
        let left = need;
        for (const x of good) { const q = r3(Math.min(left, x.qty)); if (q > 0) { take.push({ p: p.id, b: x.id, q }); left = r3(left - q); } }
        out.push({ p: p.id, q: need });
      }
      if (noPrice.length) bad(`اول قیمت این محصولات را ثبت کنید: ${noPrice.join('، ')}`);
      if (short.length) bad(`موجودی کافی نیست: ${short.join('، ')}`);
      subtotal = items.reduce((s, i) => s + Math.round(i.qty * i.price), 0); total = Math.round(subtotal * (1 - o.discount / 100));
      const jt = JSON.stringify(take), jo = JSON.stringify(out);
      q.push(
        c.db.prepare(`UPDATE order_items SET price=${J('price')} FROM json_each(?) j WHERE order_id=? AND product_id=${J('product_id')} AND ${mark}`).bind(JSON.stringify(items), id, id, op),
        c.db.prepare(`INSERT INTO order_batches (order_id,product_id,batch_id,qty) SELECT ?,${J('p')},${J('b')},${J('q')} FROM json_each(?) j WHERE ${mark}`).bind(id, jt, id, op),
        c.db.prepare(`UPDATE batches SET qty=ROUND(qty-${J('q')},3) FROM json_each(?) j WHERE batches.id=${J('b')} AND ${mark}`).bind(jt, id, op),
        c.db.prepare(`INSERT INTO stock_moves (product_id,delta,reason,user_id) SELECT ${J('p')},-${J('q')},?,? FROM json_each(?) j WHERE ${mark}`).bind(reason, c.user.id, jo, id, op),
        c.db.prepare(`UPDATE products SET stock=ROUND(stock-${J('q')},3) FROM json_each(?) j WHERE products.id=${J('p')} AND ${mark}`).bind(jo, id, op));
    }
    // Stock moves are the record of what really left the warehouse, so a cancel returns exactly that.
    if (to === 'cancelled' && o.status !== 'submitted') q.push(
      c.db.prepare(`UPDATE products SET stock=ROUND(COALESCE(stock,0)-(SELECT SUM(delta) FROM stock_moves s WHERE s.product_id=products.id AND s.reason=?1),3) WHERE id IN (SELECT product_id FROM stock_moves WHERE reason=?1) AND EXISTS (SELECT 1 FROM orders WHERE id=?2 AND op=?3)`).bind(reason, id, op),
      c.db.prepare(`UPDATE batches SET qty=ROUND(qty+(SELECT qty FROM order_batches ob WHERE ob.order_id=?1 AND ob.batch_id=batches.id),3) WHERE id IN (SELECT batch_id FROM order_batches WHERE order_id=?1) AND EXISTS (SELECT 1 FROM orders WHERE id=?1 AND op=?2)`).bind(id, op),
      c.db.prepare(`INSERT INTO stock_moves (product_id,delta,reason,user_id) SELECT product_id,-delta,?1,?2 FROM stock_moves WHERE reason=?3 AND EXISTS (SELECT 1 FROM orders WHERE id=?4 AND op=?5)`).bind(`برگشت ${reason}`, c.user.id, reason, id, op));
    const r = await guarded(c, [
      c.db.prepare('UPDATE orders SET status=?,status_note=?,subtotal=?,total=?,op=? WHERE id=? AND status=? AND op IS ?').bind(to, str(b.note, 300), subtotal, total, op, id, o.status, o.op),
      ...q, log(c, 'وضعیت سفارش', `${id}: ${o.status} → ${to}`),
    ]);
    if (!r[0].meta.changes) throw new Err(409, 'وضعیت این سفارش همین حالا عوض شده. دوباره بازش کنید.');
    const t = `سفارش ${faNum(id)} ${{ approved: 'تأیید شد', rejected: 'رد شد', shipped: 'ارسال شد', delivered: 'تحویل شد', cancelled: 'لغو شد' }[to]}`, why = str(b.note, 300);
    tell(c, { users: [o.user_id], roles: to === 'cancelled' ? ADMIN : [] }, t, [o.shop, why].filter(Boolean).join('، '), `#/orders/${id}`);
    tell(c, { customer: o.customer_id }, t, why || (total ? toman(total) : ''), `#/shop/orders/${id}`);
    if (to === 'approved') {
      tell(c, { roles: ISSUE }, `سفارش ${faNum(id)} آماده فاکتور و حواله است`, o.shop, '#/docs');
      tell(c, { roles: ['warehouse'] }, `سفارش ${faNum(id)} تأیید شد`, items.map((i) => `${i.name}: ${faNum(r3(i.qty + i.gift))} ${i.unit}`).join('، '), '#/stock');
      lowStock(c, items.map((i) => i.product_id), Object.fromEntries(items.map((i) => [i.product_id, i.qty + i.gift])));
    }
    return { ok: true };
  },

  // money
  async 'GET /finance'(c) {
    need(c.user, OFFICE); const [f, t] = range(c);
    const r = await c.db.batch([
      c.db.prepare(`SELECT p.*, cu.shop, ${NAME} uname FROM payments p JOIN customers cu ON cu.id=p.customer_id JOIN users u ON u.id=p.user_id WHERE p.status='pending' OR date(p.created_at,${TZ}) BETWEEN ? AND ? ORDER BY p.status='pending' DESC, p.id DESC LIMIT 400`).bind(f, t),
      c.db.prepare(`SELECT e.*, ${NAME} uname FROM expenses e JOIN users u ON u.id=e.user_id WHERE date(e.created_at,${TZ}) BETWEEN ? AND ? ORDER BY e.id DESC LIMIT 400`).bind(f, t),
      c.db.prepare('SELECT c.id,c.shop,c.phone,c.area,c.credit_limit,b.balance FROM customers c JOIN balances b ON b.id=c.id WHERE b.balance<>0 ORDER BY b.balance DESC'),
      c.db.prepare(`SELECT COALESCE(SUM(total),0) v FROM orders o WHERE ${SOLD} AND date(created_at,${TZ}) BETWEEN ? AND ?`).bind(f, t),
      c.db.prepare(`SELECT COALESCE(SUM(amount),0) v FROM payments WHERE status='confirmed' AND date(created_at,${TZ}) BETWEEN ? AND ?`).bind(f, t),
      c.db.prepare(`SELECT COALESCE(SUM(amount),0) v FROM expenses WHERE date(created_at,${TZ}) BETWEEN ? AND ?`).bind(f, t),
      c.db.prepare(`SELECT COALESCE(SUM(total),0) v FROM returns WHERE status='approved' AND date(created_at,${TZ}) BETWEEN ? AND ?`).bind(f, t),
    ]);
    const x = r.map((i) => i.results);
    return { payments: x[0], expenses: x[1], debts: x[2], sales: x[3][0].v, collected: x[4][0].v, spent: x[5][0].v, returned: x[6][0].v };
  },
  async 'POST /payments'(c, b) {
    const m = oneOf(b.method, PAY.slice(0, 4), 'روش پرداخت'), due = day(b.due_date), u = uid(b.uid);
    if (m === 'چک' && !due) bad('تاریخ سررسید چک را وارد کنید.');
    const cu = int(b.customer_id, 'مشتری', 1);
    if (!(await c.db.prepare('SELECT 1 FROM customers WHERE id=?').bind(cu).first())) bad('مشتری پیدا نشد.');
    const r = await c.db.prepare('INSERT INTO payments (uid,customer_id,user_id,amount,method,ref,due_date,note) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(uid) DO NOTHING').bind(u, cu, c.user.id, int(b.amount, 'مبلغ', 1), m, str(b.ref, 60), m === 'چک' ? due : null, str(b.note, 300)).run();
    if (r.meta.changes) tell(c, { roles: OFFICE }, `دریافتی تازه: ${toman(int(b.amount, 'مبلغ', 1))}`, `${await shopOf(c, cu)}، ${m}، ثبت: ${fullName(c.user)}`, '#/finance');
    return { ok: true };
  },
  async 'POST /payments/:id/status'(c, b, id) {
    need(c.user, ['manager', 'accountant']);
    const s = oneOf(b.status, ['confirmed', 'bounced'], 'وضعیت');
    const r = await c.db.prepare("UPDATE payments SET status=?1 WHERE id=?2 AND (status='pending' OR (?1='bounced' AND status='confirmed' AND method='چک'))").bind(s, id).run();
    if (!r.meta.changes) throw new Err(409, 'وضعیت این دریافتی قبلاً مشخص شده.');
    await log(c, 'وضعیت دریافتی', `${id} → ${s}`).run();
    const p = await c.db.prepare('SELECT p.user_id,p.customer_id,p.amount,p.method,cu.shop FROM payments p JOIN customers cu ON cu.id=p.customer_id WHERE p.id=?').bind(id).first(), t = s === 'confirmed' ? `دریافتی ${toman(p.amount)} تأیید شد` : `${p.method} ${toman(p.amount)} برگشت خورد`;
    tell(c, { users: [p.user_id], roles: s === 'bounced' ? ADMIN : [] }, t, p.shop, '#/customers');
    tell(c, { customer: p.customer_id }, s === 'confirmed' ? 'پرداخت شما تأیید شد' : 'پرداخت شما برگشت خورد', `${p.method}، ${toman(p.amount)}`, '#/shop/account');
    return { ok: true };
  },
  async 'POST /expenses'(c, b) {
    need(c.user, ['manager', 'accountant']);
    await c.db.prepare('INSERT INTO expenses (title,category,amount,user_id) VALUES (?,?,?,?)').bind(req(b.title, 'عنوان', 120), req(b.category, 'دسته', 40), int(b.amount, 'مبلغ', 1), c.user.id).run();
    return { ok: true };
  },
  async 'POST /expenses/:id/delete'(c, _, id) {
    need(c.user, ['manager']); const e = await c.db.prepare('DELETE FROM expenses WHERE id=? RETURNING title,amount').bind(id).first();
    if (!e) throw new Err(404, 'هزینه پیدا نشد.'); await log(c, 'حذف هزینه', `${e.title} — ${e.amount}`).run(); return { ok: true };
  },
  async 'GET /reports'(c) {
    need(c.user, OFFICE); const [f, t] = range(c), w = `${SOLD} AND date(o.created_at,${TZ}) BETWEEN ? AND ?`;
    const q = (s) => c.db.prepare(s).bind(f, t);
    const r = await c.db.batch([
      q(`SELECT i.name,i.unit,SUM(i.qty) q,SUM(i.gift) g,SUM(ROUND(i.qty*i.price*(1-o.discount/100))) v,COUNT(*) n FROM order_items i JOIN orders o ON o.id=i.order_id WHERE ${w} GROUP BY i.product_id,i.unit ORDER BY v DESC`),
      q(`SELECT ${NAME} name,u.role,COUNT(*) n,SUM(o.total) v FROM orders o JOIN users u ON u.id=o.user_id WHERE ${w} GROUP BY u.id ORDER BY v DESC`),
      q(`SELECT cu.shop name,cu.area,COUNT(*) n,SUM(o.total) v FROM orders o JOIN customers cu ON cu.id=o.customer_id WHERE ${w} GROUP BY cu.id ORDER BY v DESC LIMIT 100`),
      q(`SELECT ${NAME} name,COUNT(*) n,SUM(result='سفارش داد') ok FROM visits v JOIN users u ON u.id=v.user_id WHERE date(v.created_at,${TZ}) BETWEEN ? AND ? GROUP BY u.id ORDER BY n DESC`),
      q(`SELECT i.name,i.unit,i.reason,SUM(i.qty) q,SUM(ROUND(i.qty*i.price)) v FROM return_items i JOIN returns r ON r.id=i.return_id WHERE r.status='approved' AND date(r.created_at,${TZ}) BETWEEN ? AND ? GROUP BY i.product_id,i.reason ORDER BY v DESC`),
    ]);
    return { products: r[0].results, team: r[1].results, customers: r[2].results, visits: c.user.role === 'accountant' ? [] : r[3].results, returns: r[4].results };
  },

  // visits
  async 'GET /visits'(c) {
    const w = VISITOR.includes(c.user.role) ? `WHERE v.user_id=${c.user.id}` : '';
    return all(c.db.prepare(`SELECT v.*, cu.shop, cu.area, ${NAME} uname FROM visits v JOIN customers cu ON cu.id=v.customer_id JOIN users u ON u.id=v.user_id ${w} ORDER BY v.id DESC LIMIT 200`));
  },
  async 'POST /visits'(c, b) {
    need(c.user, SELL);
    await c.db.prepare('INSERT INTO visits (uid,customer_id,user_id,result,note,next_date,lat,lng) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(uid) DO NOTHING').bind(uid(b.uid), int(b.customer_id, 'مشتری', 1), c.user.id, oneOf(b.result, ['سفارش داد', 'سفارش نداد', 'بسته بود', 'پیگیری لازم'], 'نتیجه'), str(b.note, 500), day(b.next_date), geo(b.lat, 90), geo(b.lng, 180)).run();
    return { ok: true };
  },

  // returns
  async 'GET /returns'(c) {
    const w = VISITOR.includes(c.user.role) ? `WHERE r.user_id=${c.user.id}` : '';
    return all(c.db.prepare(`SELECT r.id,r.status,r.total,r.created_at,cu.shop,${NAME} uname,(SELECT GROUP_CONCAT(name,'، ') FROM return_items i WHERE i.return_id=r.id) what FROM returns r JOIN customers cu ON cu.id=r.customer_id JOIN users u ON u.id=r.user_id ${w} ORDER BY r.status='pending' DESC, r.id DESC LIMIT 300`));
  },
  async 'GET /returns/:id'(c, _, id) {
    const r = await c.db.prepare(`SELECT r.*, cu.shop, cu.owner, ${NAME} uname FROM returns r JOIN customers cu ON cu.id=r.customer_id JOIN users u ON u.id=r.user_id WHERE r.id=?`).bind(id).first();
    if (!r) throw new Err(404, 'مرجوعی پیدا نشد.');
    if (VISITOR.includes(c.user.role) && r.user_id !== c.user.id) throw new Err(403, 'این مرجوعی را همکار دیگری ثبت کرده.');
    delete r.op;
    r.items = await all(c.db.prepare(`SELECT i.*, b.code, b.expires,
      (SELECT COALESCE(SUM(x.qty+x.gift),0) FROM order_items x JOIN orders o ON o.id=x.order_id WHERE o.customer_id=?2 AND x.product_id=i.product_id AND ${SOLD}) bought,
      (SELECT COALESCE(SUM(x.qty),0) FROM return_items x JOIN returns y ON y.id=x.return_id WHERE y.customer_id=?2 AND x.product_id=i.product_id AND (y.status='approved' OR y.id=?1)) returned
      FROM return_items i LEFT JOIN batches b ON b.id=i.batch_id WHERE i.return_id=?1 ORDER BY i.id`).bind(id, r.customer_id));
    return r;
  },
  async 'POST /returns'(c, b) {
    const u = uid(b.uid), cu = int(b.customer_id, 'مشتری', 1);
    const dup = await c.db.prepare('SELECT id,user_id FROM returns WHERE uid=?').bind(u).first();
    if (dup) return dup.user_id === c.user.id ? { id: dup.id } : bad('شناسه تکراری است.');
    const items = (Array.isArray(b.items) ? b.items.slice(0, 60) : []).map((i) => ({ p: int(i.product_id, 'محصول', 1), q: real(i.qty, 'تعداد', 0.001, 1e6), r: oneOf(i.reason, REASONS, 'علت'), s: i.sellable ? 1 : 0, b: i.batch_id ? int(i.batch_id, 'سری', 1) : null }));
    if (!items.length) bad('حداقل یک محصول وارد کنید.');
    const ids = JSON.stringify(items.map((i) => i.p));
    const [cs, ps, bs, last] = (await c.db.batch([
      c.db.prepare('SELECT 1 FROM customers WHERE id=?').bind(cu), c.db.prepare('SELECT id,name,unit,price FROM products WHERE id IN (SELECT value FROM json_each(?))').bind(ids),
      c.db.prepare('SELECT id,product_id,expires FROM batches WHERE product_id IN (SELECT value FROM json_each(?))').bind(ids),
      // Credit what this customer actually paid last time, not today's list price.
      c.db.prepare(`SELECT i.product_id,ROUND(i.price*(1-o.discount/100)) price FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.customer_id=? AND ${SOLD} AND i.qty>0 AND i.product_id IN (SELECT value FROM json_each(?)) ORDER BY o.id`).bind(cu, ids),
    ])).map((x) => x.results);
    if (!cs[0]) bad('مشتری پیدا نشد.');
    const paid = new Map(last.map((x) => [x.product_id, x.price]));
    for (const i of items) { const p = ps.find((x) => x.id === i.p) || bad('محصول پیدا نشد.'); i.n = p.name; i.u = p.unit; i.v = paid.get(p.id) ?? p.price; checkReturn(i, bs); }
    await c.db.batch([
      c.db.prepare('INSERT INTO returns (uid,customer_id,user_id,total,note) VALUES (?,?,?,?,?)').bind(u, cu, c.user.id, items.reduce((s, i) => s + Math.round(i.q * i.v), 0), str(b.note, 500)),
      c.db.prepare(`INSERT INTO return_items (return_id,product_id,name,unit,qty,price,reason,sellable,batch_id) SELECT r.id,${J('p')},${J('n')},${J('u')},${J('q')},${J('v')},${J('r')},${J('s')},${J('b')} FROM returns r, json_each(?) j WHERE r.uid=?`).bind(JSON.stringify(items), u),
    ]);
    const r = await c.db.prepare('SELECT id FROM returns WHERE uid=?').bind(u).first();
    tell(c, { roles: ADMIN }, `مرجوعی تازه از ${await shopOf(c, cu)}`, `${items.map((i) => i.n).join('، ')}، ثبت: ${fullName(c.user)}`, `#/returns/${r.id}`);
    return r;
  },
  async 'POST /returns/:id/status'(c, b, id) {
    need(c.user, ADMIN); const s = oneOf(b.status, ['approved', 'rejected'], 'وضعیت'), op = rand(8), q = [];
    const cur = await c.db.prepare('SELECT r.status,r.total,r.user_id,r.customer_id,cu.shop FROM returns r JOIN customers cu ON cu.id=r.customer_id WHERE r.id=?').bind(id).first(); if (!cur) throw new Err(404, 'مرجوعی پیدا نشد.');
    let total = cur.total;
    if (s === 'approved') {
      const rows = await all(c.db.prepare('SELECT id,product_id p,name n,qty q,price v,sellable s,batch_id b FROM return_items WHERE return_id=?').bind(id));
      const bs = await all(c.db.prepare('SELECT id,product_id,expires FROM batches WHERE product_id IN (SELECT product_id FROM return_items WHERE return_id=?)').bind(id));
      for (const i of rows) {
        const e = (Array.isArray(b.items) ? b.items : []).find((x) => +x.id === i.id);
        if (e) { i.v = int(e.price, 'قیمت'); i.s = e.sellable ? 1 : 0; }
        checkReturn(i, bs);
      }
      total = rows.reduce((a, i) => a + Math.round(i.q * i.v), 0);
      const js = JSON.stringify(rows), mark = 'EXISTS (SELECT 1 FROM returns WHERE id=? AND op=?)';
      const sum = (k) => { const m = new Map(); for (const i of rows) if (i.s && i[k]) m.set(i[k], r3((m.get(i[k]) || 0) + i.q)); return JSON.stringify([...m].map(([k2, q2]) => ({ k: k2, q: q2 }))); };
      q.push(
        c.db.prepare(`UPDATE return_items SET price=${J('v')},sellable=${J('s')} FROM json_each(?) j WHERE return_items.id=${J('id')} AND ${mark}`).bind(js, id, op),
        c.db.prepare(`INSERT INTO stock_moves (product_id,delta,reason,user_id) SELECT p.id,${J('q')},?,? FROM json_each(?) j JOIN products p ON p.id=${J('k')} WHERE p.stock IS NOT NULL AND ${mark}`).bind(`مرجوعی ${id}`, c.user.id, sum('p'), id, op),
        c.db.prepare(`UPDATE products SET stock=ROUND(stock+${J('q')},3) FROM json_each(?) j WHERE products.id=${J('k')} AND stock IS NOT NULL AND ${mark}`).bind(sum('p'), id, op),
        c.db.prepare(`UPDATE batches SET qty=ROUND(qty+${J('q')},3) FROM json_each(?) j WHERE batches.id=${J('k')} AND ${mark}`).bind(sum('b'), id, op));
    }
    const r = await guarded(c, [c.db.prepare("UPDATE returns SET status=?,status_note=?,total=?,op=? WHERE id=? AND status='pending'").bind(s, str(b.note, 300), total, op, id), ...q, log(c, 'وضعیت مرجوعی', `${id} → ${s}، مبلغ ${total}`)]);
    if (!r[0].meta.changes) throw new Err(409, 'وضعیت این مرجوعی قبلاً مشخص شده.');
    const ok = s === 'approved', t = `مرجوعی ${faNum(id)} ${ok ? 'تأیید' : 'رد'} شد`, why = str(b.note, 300);
    tell(c, { users: [cur.user_id] }, t, [cur.shop, why].filter(Boolean).join('، '), `#/returns/${id}`);
    tell(c, { customer: cur.customer_id }, t, ok ? toman(total) : why, '#/shop/account');
    return { ok: true };
  },

  // promotions
  async 'POST /promos'(c, b) {
    need(c.user, ADMIN); const type = oneOf(b.type, ['tier', 'gift'], 'نوع'), tier = type === 'tier', s = day(b.starts), e = day(b.ends);
    if (s && e && s > e) bad('تاریخ پایان باید بعد از شروع باشد.');
    const v = [type, int(b.product_id, 'محصول', 1), str(b.customer_kind, 40), real(b.min_qty, 'حداقل مقدار', 0.001, 1e6), tier ? int(b.price, 'قیمت', 1) : 0, tier ? null : int(b.gift_product_id, 'محصول هدیه', 1), tier ? 0 : real(b.gift_qty, 'مقدار هدیه', 0.001, 1e6), s, e, b.active ? 1 : 0];
    const n = (await all(c.db.prepare('SELECT id,name,price FROM products WHERE id IN (?,?)').bind(v[1], v[5] ?? v[1]))), p = n.find((x) => x.id === v[1]);
    if (!p || (v[5] && !n.some((x) => x.id === v[5]))) bad('محصول پیدا نشد.');
    if (tier && !p.price) bad('اول قیمت عادی این محصول را ثبت کنید.');
    if (tier && v[4] >= p.price) bad('قیمت ویژه باید از قیمت عادی کمتر باشد.');
    if (b.id) { const r = await c.db.prepare('UPDATE promos SET type=?,product_id=?,customer_kind=?,min_qty=?,price=?,gift_product_id=?,gift_qty=?,starts=?,ends=?,active=? WHERE id=?').bind(...v, int(b.id, 'طرح', 1)).run(); if (!r.meta.changes) throw new Err(404, 'طرح پیدا نشد.'); }
    else await c.db.prepare('INSERT INTO promos (type,product_id,customer_kind,min_qty,price,gift_product_id,gift_qty,starts,ends,active) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(...v).run();
    await log(c, 'ثبت طرح فروش', `${p.name}: ${tier ? `از ${v[3]} قیمت ${v[4]}` : `هر ${v[3]} هدیه ${v[6]}`}${v[9] ? '' : ' (غیرفعال)'}`).run();
    if (v[9]) tell(c, { roles: SELL }, tier ? 'قیمت ویژه تازه' : 'هدیه تازه', p.name, '#/sell', true);
    return { ok: true };
  },

  // routes
  async 'POST /route'(c, b) {
    need(c.user, ADMIN); const v = int(b.visitor_id, 'ویزیتور', 1), d = int(b.day, 'روز', 0, 6);
    const u = await c.db.prepare('SELECT role FROM users WHERE id=?').bind(v).first(); if (!u || !SELL.includes(u.role)) bad('ویزیتور پیدا نشد.');
    const ids = [...new Set((Array.isArray(b.customers) ? b.customers.slice(0, 200) : []).map((x) => int(x, 'مشتری', 1)))];
    await c.db.batch([
      c.db.prepare('DELETE FROM route_stops WHERE visitor_id=? AND day=?').bind(v, d),
      c.db.prepare('INSERT INTO route_stops (visitor_id,day,customer_id,pos) SELECT ?,?,c.id,j.key FROM json_each(?) j JOIN customers c ON c.id=j.value').bind(v, d, JSON.stringify(ids)),
    ]);
    return { ok: true };
  },

  // chat
  async 'GET /messages'(c) {
    const ch = await channelFor(c, c.url.searchParams.get('channel')), after = int(c.url.searchParams.get('after') || 0, 'شناسه');
    const rows = (await all(c.db.prepare(`SELECT m.id,m.user_id,m.body,m.created_at,${NAME} uname,u.role,f.id fid,f.name fname,f.mime fmime,f.size fsize,f.w fw,f.h fh,f.parts fparts,q.id qid,CASE WHEN q.body='' THEN (SELECT CASE WHEN w>0 THEN '📷 عکس' ELSE '📎 '||name END FROM files WHERE id=q.file_id) ELSE substr(q.body,1,160) END qbody,(SELECT ${NAME} FROM users u WHERE u.id=q.user_id) qname FROM messages m JOIN users u ON u.id=m.user_id LEFT JOIN files f ON f.id=m.file_id LEFT JOIN messages q ON q.id=m.reply_to AND q.channel=m.channel AND q.deleted=0 WHERE m.channel=? AND m.deleted=0 AND m.id>? ORDER BY m.id DESC LIMIT 100`).bind(ch, after))).reverse();
    if (rows.length) await c.db.prepare('INSERT INTO reads VALUES (?,?,?) ON CONFLICT(user_id,channel) DO UPDATE SET last_id=MAX(last_id,excluded.last_id)').bind(c.user.id, ch, rows.at(-1).id).run();
    const from = c.url.searchParams.get('from'); if (from === null) return rows;
    // `from` is the oldest message on the screen: say which of those have been deleted since.
    const gone = +from ? await all(c.db.prepare('SELECT id FROM messages WHERE channel=? AND deleted=1 AND id>=? ORDER BY id DESC LIMIT 300').bind(ch, int(from, 'شناسه'))) : [];
    return { rows, gone: gone.map((x) => x.id) };
  },
  async 'GET /unread'(c) {
    const id = c.user.id;
    const r = await c.db.batch([
      c.db.prepare("SELECT m.channel, COUNT(*) n FROM messages m LEFT JOIN reads r ON r.user_id=?1 AND r.channel=m.channel WHERE m.id>COALESCE(r.last_id,0) AND m.deleted=0 AND m.user_id<>?1 AND (m.channel='all' OR m.channel LIKE ?2 OR m.channel LIKE ?3) GROUP BY 1").bind(id, `dm:${id}-%`, `dm:%-${id}`),
      c.db.prepare(`SELECT COUNT(*) n, COALESCE(MAX(id),0) last${c.user.role === 'sales_manager' ? ", (SELECT COUNT(*) FROM orders WHERE status='submitted') mine" : ''} FROM orders WHERE source='shop' AND status='submitted'`),
      c.db.prepare('SELECT COUNT(*) OVER () n,id,shop,owner,area FROM shop_users WHERE id>? ORDER BY id DESC LIMIT 1').bind(int(c.url.searchParams.get('shops') || 0, 'شماره')),
      c.db.prepare("SELECT id FROM users WHERE role='sales_manager'"),
    ]);
    const sm = new Set(r[3].results.map((u) => u.id)), chat = r[0].results.filter((x) => x.channel === 'all' || sm.has(id) || x.channel.slice(3).split('-').some((n) => +n !== id && sm.has(+n))); if (c.user.role === 'warehouse') return { chat, online: 0, last: 0 };
    return { chat, online: r[1].results[0].mine ?? r[1].results[0].n, last: r[1].results[0].last, shops: r[2].results[0] || { n: 0 } };
  },
  async 'POST /messages'(c, b) {
    const ch = await channelFor(c, b.channel);
    const re = b.reply_to ? int(b.reply_to, 'پیام', 1) : null;
    // A reply may only quote a message of the same conversation, so private chats never leak into another one.
    if (re && !(await c.db.prepare('SELECT 1 FROM messages WHERE id=? AND channel=? AND deleted=0').bind(re, ch).first())) bad('پیامی که به آن پاسخ می‌دهید پیدا نشد.');
    const fid = b.file_id ? int(b.file_id, 'فایل', 1) : null, body = fid ? str(b.body, 2000) : req(b.body, 'متن پیام', 2000);
    // A file goes with one message only, and only after all of it has arrived.
    const f = fid && await c.db.prepare('UPDATE files SET ready=1 WHERE id=?1 AND user_id=?2 AND ready=0 AND gone=0 AND parts=(SELECT COUNT(*) FROM file_parts WHERE file_id=?1) RETURNING name,w').bind(fid, c.user.id).first(); if (fid && !f) bad('فایل کامل فرستاده نشد. دوباره بفرستید.');
    const m = await c.db.prepare('INSERT INTO messages (channel,user_id,body,reply_to,file_id) VALUES (?,?,?,?,?) RETURNING id').bind(ch, c.user.id, body, re, fid).first();
    tell(c, ch === 'all' ? { roles: ROLES } : { users: ch.slice(3).split('-').map(Number) }, fullName(c.user) + (ch === 'all' ? ' در گروه' : ''), (body || fileText(f)).slice(0, 200), '#/chat/' + ch);
    return m;
  },
  // Everyone may delete their own messages; the manager may also delete any message of the group. It disappears for everybody without a trace, with its file; only an empty row stays, so open screens learn that it is gone.
  async 'POST /messages/:id/delete'(c, _, id) {
    const m = await c.db.prepare('SELECT m.*,f.name,f.w FROM messages m LEFT JOIN files f ON f.id=m.file_id WHERE m.id=?').bind(id).first(); if (!m) throw new Err(404, 'پیام پیدا نشد.');
    await channelFor(c, m.channel); if (m.deleted) return { ok: true };
    const mine = m.user_id === c.user.id; if (!mine && (m.channel !== 'all' || c.user.role !== 'manager' || c.user.trial)) throw new Err(403, 'فقط پیام خودتان را می‌توانید حذف کنید.');
    await c.db.batch([
      c.db.prepare("UPDATE messages SET body='',file_id=NULL,deleted=1 WHERE id=?").bind(id),
      ...(m.file_id ? [c.db.prepare("UPDATE files SET gone=1,name='' WHERE id=?").bind(m.file_id), c.db.prepare('DELETE FROM file_parts WHERE file_id=?').bind(m.file_id)] : []),
      c.db.prepare("DELETE FROM notices WHERE link=?1 AND body=?2 AND created_at>=?3 AND created_at<=strftime('%Y-%m-%dT%H:%M:%SZ',?3,'+2 minutes')").bind('#/chat/' + m.channel, (m.body || fileText(m)).slice(0, 200), m.created_at),
      ...(mine ? [] : [log(c, 'حذف پیام همکار', `پیام ${id}`)]),
    ]);
    return { ok: true };
  },
  async 'POST /files'(c, b) {
    const name = req(String(b.name ?? '').replace(/[\\/:*?"<>|\u0000-\u001f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' '), 'نام فایل', 120), size = int(b.size, 'حجم فایل', 1);
    if (size > FILE_MAX) bad('حجم هر فایل حداکثر ۱۰ مگابایت است.'); if (RUNNABLE.test(name)) bad('فایل برنامه را نمی‌شود فرستاد. عکس، سند یا فایل فشرده بفرستید.');
    await limit(c.db, 'file:' + c.user.id, 80);
    if ((await c.db.prepare('SELECT COALESCE(SUM(size),0) n FROM files WHERE gone=0').first()).n + size > FILE_ROOM) throw new Err(413, 'فضای فایل‌ها پر شده است. چند فایل قدیمی را از پیام‌ها حذف کنید.');
    const mime = FILE_TYPE.test(b.mime) ? b.mime : 'application/octet-stream', pic = mime.startsWith('image/');
    return c.db.prepare('INSERT INTO files (user_id,name,mime,size,w,h,parts) VALUES (?,?,?,?,?,?,?) RETURNING id').bind(c.user.id, name, mime, size, pic ? int(b.w, 'عرض عکس', 0, 20000) : 0, pic ? int(b.h, 'ارتفاع عکس', 0, 20000) : 0, Math.ceil(size / FILE_PART)).first();
  },
  async 'POST /files/:id/part'(c, b, id) {
    const f = await c.db.prepare('SELECT size,parts FROM files WHERE id=? AND user_id=? AND ready=0 AND gone=0').bind(id, c.user.id).first(); if (!f) throw new Err(404, 'فایل پیدا نشد.');
    const n = int(b.n, 'بخش فایل', 0, f.parts - 1), want = Math.ceil(Math.min(FILE_PART, f.size - n * FILE_PART) / 3) * 4;
    if (typeof b.data !== 'string' || b.data.length !== want || !/^[A-Za-z0-9+/]+={0,2}$/.test(b.data)) bad('فایل درست نرسید. دوباره بفرستید.');
    await c.db.prepare('INSERT OR REPLACE INTO file_parts VALUES (?,?,?)').bind(id, n, b.data).run(); return { ok: true };
  },
  // Only people who can read the message get its file. It leaves as plain text and the app puts it together, so an uploaded file never runs as a page of this site.
  async 'GET /files/:id/part'(c, _, id) {
    const m = await c.db.prepare('SELECT channel FROM messages WHERE file_id=?').bind(id).first(); if (!m) throw new Err(404, 'فایل پیدا نشد یا حذف شده است.');
    await channelFor(c, m.channel); const r = await c.db.prepare('SELECT data FROM file_parts WHERE file_id=? AND n=?').bind(id, int(c.url.searchParams.get('n') || 0, 'بخش فایل')).first(); if (!r) throw new Err(404, 'فایل پیدا نشد یا حذف شده است.');
    return new Response(r.data, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'private, max-age=604800, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox" } });
  },

  // How safe the data is: last backup copy and the expiry date of the main domain.
  async 'GET /safety'(c) {
    need(c.user, ADMIN); const [b, d] = await Promise.all([lastSnapshot(c.env), c.db.prepare("SELECT v FROM settings WHERE k='domain_expires'").first()]);
    return { on: !!c.env.BACKUP, backup: b, domain: d?.v || null };
  },
  // users
  async 'GET /users'(c) { need(c.user, ADMIN); return all(c.db.prepare("SELECT id,phone,first,last,role,status,target,created_at,trial FROM users ORDER BY status='pending' DESC, id")); },
  // Adds a colleague and returns the key they join with. The phone is optional; with it, the key works only for that number.
  async 'POST /me/role'(c, b) {
    if (!c.user.trial) throw new Err(403, 'شما به این بخش دسترسی ندارید.');
    await c.db.prepare('UPDATE users SET role=? WHERE id=? AND trial IS NOT NULL').bind(oneOf(b.role, ROLES, 'نقش'), c.user.id).run();
    return { ok: true };
  },
  async 'POST /users'(c, b) {
    need(c.user, ADMIN); noTrial(c); const role = oneOf(b.role, ROLES, 'نقش'), last = req(b.last, 'نام خانوادگی', 60), phone = b.phone ? mobile(b.phone) : 'key:' + rand(8);
    if (c.user.role !== 'manager' && ADMIN.includes(role)) throw new Err(403, 'فقط مدیر می‌تواند برای نقش‌های مدیریتی کد بسازد.');
    const u = await c.db.prepare("INSERT INTO users (phone,first,last,role,status) VALUES (?,?,?,?,'invited') ON CONFLICT(phone) DO NOTHING RETURNING id").bind(phone, str(b.first, 60), last, role).first();
    if (!u) bad('این شماره قبلاً ثبت شده.');
    return { id: u.id, ...(await issueCode(c, u.id)) };
  },
  async 'POST /users/:id'(c, b, id) {
    need(c.user, ADMIN); noTrial(c);
    const u = await c.db.prepare('SELECT * FROM users WHERE id=?').bind(id).first(); if (!u) throw new Err(404, 'کاربر پیدا نشد.');
    const role = oneOf(b.role ?? u.role, ROLES, 'نقش'), status = oneOf(b.status ?? u.status, ['active', 'disabled', 'invited', 'pending'], 'وضعیت');
    // Only the manager may touch admin accounts or grant admin roles; nobody can lock themselves out.
    if (c.user.role !== 'manager' && (u.trial || ADMIN.includes(u.role) || ADMIN.includes(role))) throw new Err(403, 'فقط مدیر می‌تواند نقش‌های مدیریتی را تغییر دهد.');
    if (u.id === c.user.id && (role !== u.role || status !== u.status)) bad('نقش یا وضعیت خودتان را نمی‌توانید عوض کنید.');
    await c.db.batch([
      c.db.prepare('UPDATE users SET first=?,last=?,role=?,status=?,target=? WHERE id=?').bind(str(b.first ?? u.first, 60), req(b.last ?? u.last, 'نام خانوادگی', 60), role, status, int(b.target ?? u.target, 'هدف فروش'), id),
      ...(status === 'disabled' ? [c.db.prepare("DELETE FROM sessions WHERE kind='user' AND user_id=?").bind(id)] : []),
      log(c, 'تغییر کاربر', `${u.last}: ${role} / ${status}`),
    ]);
    return { ok: true };
  },
  async 'POST /users/:id/code'(c, _, id) {
    need(c.user, ADMIN); noTrial(c); const u = await c.db.prepare('SELECT role,trial FROM users WHERE id=?').bind(id).first();
    if (!u) throw new Err(404, 'کاربر پیدا نشد.'); if (c.user.role !== 'manager' && (u.trial || ADMIN.includes(u.role))) throw new Err(403, 'فقط مدیر می‌تواند این کار را انجام دهد.');
    return issueCode(c, id);
  },
};

const match = (table, method, path) => {
  const p = path.split('/').slice(1);
  const id = p[1];
  for (const [k, v] of [[`${method} ${path}`, null], [`${method} /${p[0]}/:id${p[2] ? '/' + p[2] : ''}`, id], [`${method} /db/table/:id`, p[2]]]) {
    if (!Object.hasOwn(table, k)) continue;
    if (v === null && !k.includes(':')) return [table[k], null];
    if (k.includes('/db/table') ? p[1] === 'table' && p.length === 3 : p.length <= 3 && /^\d{1,12}$/.test(v || '')) return [table[k], v];
  }
  return null;
};

const SETUPS = { '/app/miran-setup.exe': 'setup', '/app/miran-setup-win7.exe': 'setup-win7' };
/** A Windows installer is larger than one static file may be: join its parts, and let a broken download continue where it stopped. */
async function setupFile(request, env, ctx, name) {
  const get = (n) => env.ASSETS.fetch(new URL(`/app/${name}/${n}`, request.url)), i = await (await get('info.json')).json(), etag = `"${i.tag}"`;
  const m = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') || ''), same = request.headers.get('if-range'), part = m && (!same || same === etag);
  const from = part ? +m[1] : 0, to = part && m[2] ? Math.min(+m[2], i.size - 1) : i.size - 1;
  const head = { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="miran-${name}.exe"`, 'accept-ranges': 'bytes', etag, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' };
  if (from > to) return new Response(null, { status: 416, headers: { ...head, 'content-range': `bytes */${i.size}` } });
  if (part) head['content-range'] = `bytes ${from}-${to}/${i.size}`;
  if (request.method === 'HEAD') return new Response(null, { headers: { ...head, 'content-length': String(i.size) } });
  const { readable, writable } = new FixedLengthStream(to - from + 1);
  const cut = (skip, left) => new TransformStream({ transform(c, o) { const a = Math.min(skip, c.length); skip -= a; const b = c.subarray(a, a + left); left -= b.length; if (b.length) o.enqueue(b); } });
  ctx.waitUntil((async () => {
    for (let n = Math.floor(from / i.part); n * i.part <= to; n++) {
      const body = (await get(n + '.bin')).body, a = Math.max(0, from - n * i.part), whole = !a && Math.min(i.size, (n + 1) * i.part) - 1 <= to;
      await (whole ? body : body.pipeThrough(cut(a, to - n * i.part - a + 1))).pipeTo(writable, { preventClose: true });
    }
    await writable.close();
  })().catch(() => {}));
  return new Response(readable, { status: part ? 206 : 200, headers: head });
}
export default {
  async scheduled(event, env, ctx) {
    // Files that were uploaded but never sent.
    try { const old = "SELECT id FROM files WHERE gone=0 AND created_at<strftime('%Y-%m-%dT%H:%M:%SZ','now','-1 day') AND NOT EXISTS (SELECT 1 FROM messages WHERE file_id=files.id)"; await env.DB.batch([env.DB.prepare(`DELETE FROM file_parts WHERE file_id IN (${old})`), env.DB.prepare(`UPDATE files SET gone=1,name='' WHERE id IN (${old})`)]); } catch (e) { console.error('files', e.stack || e); }
    if (env.BACKUP) try { const r = await snapshot(env); console.log('backup', r.id, r.rows); } catch (e) {
      console.error('backup', e.stack || e); const last = await lastSnapshot(env).catch(() => null);
      if (!last || Date.now() - Date.parse(last.at) > 864e5) await deliver(env, env.DB, 0, { roles: ADMIN }, 'نسخه پشتیبان ساخته نشد', 'یک روز است نسخه تازه‌ای از اطلاعات ذخیره نشده. به مسئول سامانه خبر بدهید.', '#/me', true);
    }
    if (env.MAIN_DOMAIN) try { const d = await domainWatch(env, env.MAIN_DOMAIN); if (d.warn) await deliver(env, env.DB, 0, { roles: ADMIN }, d.days > 0 ? `${faNum(d.days)} روز تا پایان دامنه ${env.MAIN_DOMAIN}` : `دامنه ${env.MAIN_DOMAIN} تمام شده است`, 'دامنه را تمدید کنید. اگر تمدید نشود، برنامه‌ها از آدرس پشتیبان کار می‌کنند.', '#/me'); } catch (e) { console.error('domain', e.message); }
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // Without https a browser switches off what ordering, sign-up, notifications and location need, so everybody is moved to https (not on a developer's own machine).
    if (url.protocol === 'http:' && !/^(localhost|127\.|10\.|192\.168\.)/.test(url.hostname)) { url.protocol = 'https:'; url.port = ''; return new Response(null, { status: 308, headers: { location: url.href, 'cache-control': 'no-store' } }); }
    if (url.pathname === '/') return env.ASSETS.fetch(request);
    if (url.pathname.startsWith('/guide/')) return new Response('Not found', { status: 404 }); if (SETUPS[url.pathname]) return setupFile(request, env, ctx, SETUPS[url.pathname]);
    if (/^\/app\/.*\.exe$/.test(url.pathname)) return new Response('Not found', { status: 404 });
    const path = url.pathname.replace(/^\/api/, '');
    const c = { req: request, env, ctx, db: env.DB, url, ip: request.headers.get('cf-connecting-ip') || 'local' };
    try {
      let body = {};
      if (request.method === 'POST') {
        const origin = request.headers.get('origin');
        if (origin && new URL(origin).host !== url.host) throw new Err(403, 'درخواست نامعتبر است.');
        if (!(request.headers.get('content-type') || '').startsWith('application/json')) throw new Err(415, 'درخواست نامعتبر است.');
        const text = await request.text(); if (text.length > 1e6) throw new Err(413, 'حجم درخواست زیاد است.');
        try { body = JSON.parse(text || '{}'); } catch { bad('درخواست نامعتبر است.'); }
        if (!body || typeof body !== 'object') bad('درخواست نامعتبر است.');
      }
      const o = match(open, request.method, path); if (o) return await o[0](c, body, o[1]);
      const d = match(dbRoutes, request.method, path);
      if (d) {
        const t = cookie(request, 'miran_db');
        if (!t || !(await c.db.prepare("SELECT 1 FROM sessions WHERE token_hash=? AND kind='db' AND expires>?").bind(await sha(t), now()).first())) throw new Err(401, 'وارد پنل پایگاه داده شوید.');
        return json(await d[0](c, body, d[1]));
      }
      if (path.startsWith('/shop/')) {
        const s = match(shopRoutes, request.method, path.slice(5)); if (!s) throw new Err(404, 'پیدا نشد.');
        c.shop = await whoshop(c); if (!c.shop) throw new Err(401, 'دوباره وارد شوید.');
        return json(await s[0](c, body, s[1]));
      }
      const m = match(routes, request.method, path); if (!m) throw new Err(404, 'پیدا نشد.');
      c.user = await whoami(c); if (!c.user) throw new Err(401, 'دوباره وارد شوید.');
      if (c.user.role === 'warehouse' && !STORE_ROUTES.test(`${request.method} ${path}`)) throw new Err(403, 'این بخش در دسترس انباردار نیست.');
      if (c.user.role === 'accountant' && !DESK_ROUTES.test(`${request.method} ${path}`)) throw new Err(403, 'این بخش در دسترس حسابدار نیست.');
      const out = await m[0](c, body, m[1]);
      return out instanceof Response ? out : json(out);
    } catch (e) {
      if (e instanceof Err) return json({ error: e.message }, e.status);
      console.error(e.stack || e); return json({ error: 'خطایی در سرور رخ داد. دوباره تلاش کنید.' }, 500);
    }
  },
};
