import { h, icon, playMenu, $, $$, num, money, short, latin, norm, fdate, fday, fnum, fweek, ftime, fdt, today, g2j, monthStart, j2g, dateField, read, stretch, uid, toast, csv, save, geo, inApp, installBox, guideBox, saveGuide, saveFile, b64, hero, monthAt, fmonth, SKINS, skin, skinHex, dayPlus } from './lib.js';
import { DOC, docView } from './docs.js';
import { priceCart } from './pricing.js';
import { loadPages } from './loads.js';
import { shopPortal } from './shop.js';
import { ownPages } from './own.js';
import { live, mute, noteBox, noteActs } from './live.js';
import { HOSTS, otherHome } from './hosts.js';
import { google, stopsMap, showMe, goView, goMount, pickPlace, placeField, place } from './map.js';
// The server already moves plain http to https; this is for a page the browser kept.
if (location.protocol === 'http:' && HOSTS.includes(location.host)) location.replace('https:' + location.href.slice(5));

const ROLE = { manager: 'مدیر', sales_manager: 'مدیر فروش', phone_visitor: 'ویزیتور تلفنی', field_visitor: 'ویزیتور حضوری', accountant: 'حسابدار', warehouse: 'انباردار', driver: 'راننده' };
const ST = { submitted: ['در انتظار تأیید', 'wait'], approved: ['تأیید شده', 'go'], shipped: ['ارسال شده', 'go'], delivered: ['تحویل شده', 'good'], rejected: ['رد شده', 'bad'], cancelled: ['لغو شده', 'bad'] };
const PST = { pending: ['در انتظار وصول', 'wait'], confirmed: ['وصول شده', 'good'], bounced: ['برگشت خورده', 'bad'] };
const RST = { pending: ['در انتظار بررسی', 'wait'], approved: ['تأیید شده', 'good'], rejected: ['رد شده', 'bad'] };
const KINDS = ['سوپرمارکت', 'فست‌فود', 'رستوران', 'پروتئینی', 'عمده‌فروش', 'هایپرمارکت'];
const REASONS = ['منقضی شده', 'نزدیک انقضا', 'خرابی یا نشتی', 'اشتباه در ارسال', 'فروش نرفته'];
const DAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
const PAY = ['نقد', 'کارت‌خوان', 'کارت به کارت', 'چک', 'نسیه'];
const ADMIN = ['manager', 'sales_manager'], OFFICE = [...ADMIN, 'accountant'], STORE = [...OFFICE, 'warehouse'], VISITOR = ['phone_visitor', 'field_visitor'], SELL = [...ADMIN, ...VISITOR], APPROVE = ['sales_manager'], KEYS = ['sales_manager', ...VISITOR, 'accountant'], ISSUE = ['accountant'];
const S = { online: 0, me: null, products: [], customers: [], users: [], promos: [], batches: [], stops: [], visited: [], unread: {}, page: '', arg: '', data: null, cart: null, cat: '', q: '', from: '', to: '', status: '', stale: false };
const is = (r) => r.includes(S.me.role);
const uname = (u) => `${u.first} ${u.last}`.trim();
const tag = (m) => h`<span class="tag ${m[1]}">${m[0]}</span>`;
const empty = (i, t, x = '') => h`<div class="empty">${icon(i)}<p>${t}</p>${x}</div>`;
const store = { get(k) { try { return JSON.parse(localStorage.getItem('miran.' + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem('miran.' + k, JSON.stringify(v)); } catch { /* storage full or blocked */ } }, del(k) { try { localStorage.removeItem('miran.' + k); } catch { /* blocked */ } } };

// ---------- network and offline queue ----------
class Offline extends Error {}
// The address stopped answering: if the backup address works, offer it. The installed programs change over by themselves.
let rescued = 0;
async function rescue() {
  if (globalThis.MiranApp || Date.now() - rescued < 3e5) return; rescued = Date.now(); const u = await otherHome().catch(() => '');
  if (u) sheet('آدرس اصلی پاسخ نمی‌دهد', h`<p>همه اطلاعات در آدرس پشتیبان هم هست. با همان کد یا رمز خودتان وارد شوید.</p><a class="btn pri" href="${u}">رفتن به آدرس پشتیبان</a>`);
}
// What only exists on this device: orders waiting to be sent and half-filled carts. The installed programs take it along when they change address.
globalThis.carry = () => JSON.stringify(Object.fromEntries(Object.keys(localStorage).filter((k) => /^miran\.(queue\.|shopcart\.|mode$)/.test(k)).map((k) => [k, localStorage.getItem(k)])));
globalThis.unpack = (json) => {
  let n = 0;
  for (const [k, v] of Object.entries(JSON.parse(json))) {
    if (!/^miran\.(queue\.|shopcart\.|mode$)/.test(k)) continue; const old = localStorage.getItem(k);
    if (old === null) { if (v !== '[]') { localStorage.setItem(k, v); n++; } } else if (k.startsWith('miran.queue.')) { const a = JSON.parse(old), more = JSON.parse(v).filter((x) => !a.some((y) => y.body.uid === x.body.uid)); if (more.length) { localStorage.setItem(k, JSON.stringify([...more, ...a])); n++; } }
  }
  if (n) location.reload(); return n;
};
async function api(path, body) {
  let r; const get = () => fetch('/api' + path, { signal: AbortSignal.timeout?.(20000) });
  // On a weak line one lost read is asked again by itself. A write is never repeated here: it may already have arrived.
  try { r = body ? await fetch('/api' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) : await get().catch((e) => { if (!navigator.onLine) throw e; return new Promise((ok) => setTimeout(ok, 500)).then(get); }); } catch { rescue(); throw new Offline('اینترنت وصل نیست.'); }
  const d = await r.json().catch(() => ({ error: 'پاسخ سرور خوانده نشد.' }));
  if (r.ok) return d;
  if (r.status === 401 && S.me && !/^\/(db|shop)\//.test(path)) { S.me = null; store.del('boot'); stopPoll(); auth(); }
  throw Object.assign(new Error(d.error || 'خطا در ارتباط با سرور'), { status: r.status, data: d });
}
const qk = () => 'queue.' + S.me.id;
const queue = () => store.get(qk()) || [];
/** Orders, visits and payments survive a dead zone: they wait on the device and carry a uid, so a resend never duplicates. */
async function send(path, body, label) {
  try { return await api(path, body); } catch (e) {
    if (!(e instanceof Offline)) throw e;
    store.set(qk(), [...queue(), { path, body, label, at: new Date().toISOString() }]);
    return { queued: true };
  }
}
let flushing = false;
async function flush(quiet = true) {
  if (flushing || !S.me || !queue().length) return;
  flushing = true; let done = 0;
  try {
    for (const it of queue()) {
      let err = '';
      try { await api(it.path, it.body); done++; } catch (e) { if (e instanceof Offline || e.status >= 500 || e.status === 401) break; err = e.message; }
      if (!S.me) return;
      store.set(qk(), queue().flatMap((x) => (x.body.uid !== it.body.uid ? [x] : err ? [{ ...x, err }] : [])));
    }
  } finally { flushing = false; }
  if (done) { toast(`${num(done)} مورد ذخیره‌شده ارسال شد.`); await boot(); render(); } else if (!quiet) toast('هنوز ارسال نشد.', 'bad');
}
async function boot() {
  try { const b = await api('/bootstrap'); Object.assign(S, b, { stale: false }); store.set('boot', b); live('user:' + b.me.id); return true; } catch (e) {
    const b = store.get('boot');
    if (e instanceof Offline && b) { Object.assign(S, b, { stale: true }); return true; }
    if (e.status === 401) return false; throw e;
  }
}

// ---------- navigation ----------
const NAV = [
  ['home', 'داشبورد', 'home', null], ['sell', 'سفارش جدید', 'cart', SELL], ['orders', 'سفارش‌ها', 'orders', null], ['customers', 'مشتریان', 'cust', null], ['keys', 'ساخت کلید', 'key', KEYS],
  ['route', 'مسیر ویزیت', 'route', SELL], ['visits', 'ویزیت‌ها', 'visit', SELL], ['returns', 'مرجوعی', 'ret', null], ['loads', 'ارسال بار', 'truck', [...ADMIN, 'warehouse']], ['trip', 'مسیر راننده‌ها', 'pin', [...ADMIN, 'driver']], ['stock', 'موجودی انبار', 'box', null], ['own', 'خرید من', 'bag', null], ['chat', 'پیام‌ها', 'chat', null], ['docs', 'حواله و فاکتور', 'print', ISSUE], ['finance', 'مالی', 'money', OFFICE], ['products', 'محصولات و سری‌ها', 'image', ADMIN], ['promos', 'قیمت ویژه و هدیه', 'promo', ADMIN],
  ['reports', 'گزارش‌ها', 'report', OFFICE], ['shops', 'فروشگاه‌ها', 'shop', SELL], ['users', 'کاربران', 'users', ADMIN], ['me', 'حساب من', 'me', null]];
// Fixed menus for the single-purpose roles; the server enforces the same limits.
const ONLY = { driver: ['trip', 'own', 'chat', 'me'], warehouse: ['loads', 'stock', 'own', 'chat', 'me'], accountant: ['home', 'docs', 'finance', 'orders', 'customers', 'keys', 'returns', 'reports', 'own', 'chat', 'me'] };
const allowed = () => NAV.filter((n) => ONLY[S.me.role] ? ONLY[S.me.role].includes(n[0]) : !n[3] || is(n[3])).map((n) => (n[0] === 'trip' && S.me.role === 'driver' ? ['trip', 'مسیر من', 'truck'] : n));
const unread = () => Object.values(S.unread).reduce((a, b) => a + b, 0);
const badge = (k) => { const n = k === 'chat' ? unread() : k === 'orders' ? S.online : k === 'shops' ? S.newShops || 0 : k === 'users' ? S.data?.pendingUsers || S.pendingUsers || 0 : 0; return n ? h`<span class="badge">${num(n)}</span>` : ''; };
const navA = ([k, t, i]) => h`<a href="#/${k}" ${S.page === k ? h`aria-current="page"` : ''}>${icon(i)}<span>${t}</span>${badge(k)}</a>`;
// Time-limited full access: a countdown and a role switch on top of every page.
const leftText = () => { const s = Math.max(0, Math.round((Date.parse(S.me.ends) - Date.now()) / 1000)); return `${num(Math.floor(s / 60))}:${num(s % 60).padStart(2, '۰')} مانده`; };
setInterval(() => { if (!S.me?.trial) return; if (Date.parse(S.me.ends) <= Date.now()) { S.me = null; location.reload(); return; } const e = $('#left'); if (e) e.textContent = leftText(); }, 1000);
async function asRole(role) { try { await api('/me/role', { role }); S.cart = null; S.unread = {}; await boot(); if (location.hash === '#/') await go(); else location.hash = '#/'; toast(`حالا سامانه را مثل «${ROLE[role]}» می‌بینید.`); } catch (e) { toast(e.message, 'bad'); render(); } }
function shell(body) {
  const nav = allowed(), few = ['warehouse', 'driver'].includes(S.me.role), first = few ? ONLY[S.me.role] : S.me.role === 'field_visitor' ? ['home', 'route', 'sell', 'chat'] : is(SELL) ? ['home', 'sell', 'orders', 'chat'] : ['home', 'docs', 'finance', 'chat'];
  const n = S.me ? queue().length : 0, bar = S.page === 'sell' ? S.cart && Object.keys(S.cart.items).length : S.page === 'own' && S.data?.products && own.bar();
  $('#app').innerHTML = h`<div class="shell ${bar ? 'has-bar' : ''}"><nav class="side" aria-label="منوی اصلی"><div class="logo"><img src="/img/logo.webp" alt="میران"><span>سامانه فروش میران</span></div>${nav.map(navA)}</nav>
  <main>${S.me.trial ? h`<div class="trial"><span><b>دسترسی آزمایشی</b> <span id="left">${leftText()}</span></span><label class="f"><select id="asRole" aria-label="دیدن سامانه به‌عنوان">${Object.entries(ROLE).map(([k, t]) => h`<option value="${k}" ${k === S.me.role ? 'selected' : ''}>${t}</option>`)}</select></label></div>` : ''}${S.stale || n ? h`<button class="offline" data-do="queue">${icon('wifi')}<span>${S.stale ? 'آفلاین هستید؛ آخرین اطلاعات ذخیره‌شده را می‌بینید. ' : ''}${n ? `${num(n)} مورد منتظر ارسال است.` : ''}</span></button>` : ''}${body}</main>
  <nav class="tabbar ${few ? (first.length === 4 ? 'four' : '') : ''}" aria-label="منوی پایین">${nav.filter((x) => first.includes(x[0])).map(navA)}${few ? '' : h`<button data-do="more" ${first.includes(S.page) ? '' : h`aria-current="page"`}>${icon('menu')}<span>منو</span></button>`}</nav></div>`;
  playMenu(S.page);
}
const head = (t, sub, act = '') => h`<div class="top"><div class="grow"><h1>${t}</h1>${sub ? h`<p>${sub}</p>` : ''}</div>${act}</div>`;
let seq = 0;
async function go() {
  if (location.hash === '#/database') return dbConsole();
  if (shopMode()) return shopGo();
  if (!S.me) return auth();
  let [, p, a] = location.hash.split('/'); if (!allowed().some((n) => n[0] === p)) p = allowed()[0][0];
  const my = ++seq; stopChat();
  if (p !== S.page) { S.q = ''; S.status = ''; }
  S.page = p; S.arg = a || ''; S.data = null;
  if ($('#sheet').open) close();
  if (LOAD[p]) {
    if (!$('.shell')) shell(h`<p class="mute">در حال بارگذاری…</p>`);
    try { const d = await LOAD[p](); if (my !== seq) return; S.data = d; } catch (e) {
      if (my !== seq || !S.me) return;
      shell(h`${head(NAV.find((n) => n[0] === p)[1])}<div class="card">${empty('wifi', e.message, h`<button class="btn" data-do="reload">تلاش دوباره</button>`)}</div>`); return;
    }
  }
  render(); scrollTo(0, 0);
  if (p === 'me') safety();
  // A notification can point at one order or return: open it, then forget it, so a later refresh does not open it again.
  if (/^\d+$/.test(a || '') && DEEP[p]) { S.arg = ''; history.replaceState(null, '', '#/' + p); await DEEP[p](a).catch((e) => toast(e.message, 'bad')); }
}
/** Front page: the badge and the splash around it are the same picture twice, so the splash can turn behind the badge. A tap plays the opening again. */
const brand = () => h`<section class="brand" data-do="brandPop"><p class="bt"><span class="w1">محصولات</span> <span class="w2">میران</span><svg viewBox="0 0 300 22" aria-hidden="true"><path d="M292 9C236 3 168 4 118 9S38 19 8 13"/></svg></p>
  <div class="bl" aria-hidden="true"><i class="sh"></i><div class="ring"><img src="/img/logo-big.webp" alt="" width="900" height="953"></div>${[8, 52, 97, 141, 188, 230, 281, 322].map((d, i) => h`<i class="dr" style="--r:${d}deg;--z:${[1, .6, .85, .5, .95, .7, .55, .8][i]}"></i>`)}<img class="disc" src="/img/logo-big.webp" alt="" width="900" height="953"><i class="shine"></i></div></section>`;
async function safety() {
  const e = $('[data-safe]'); if (!e) return; const s = await api('/safety').catch(() => null); if (!s?.on || !e.isConnected) return;
  const late = !s.backup || Date.now() - Date.parse(s.backup.at) > 864e5;
  e.innerHTML = h`<p>${s.backup ? h`آخرین نسخه پشتیبان اطلاعات: <b>${fdt(s.backup.at)}</b>` : 'هنوز نسخه پشتیبانی ساخته نشده است.'} ${tag(late ? ['عقب افتاده', 'bad'] : ['به‌روز', 'good'])}</p>${s.domain ? h`<p>دامنه sam4.lol تا <b>${fdate(s.domain)}</b> اعتبار دارد. از ۳۰ روز مانده به پایان، اعلان می‌آید.</p>` : ''}`;
}
const DEEP = { orders: (id) => openOrder(id), returns: (id) => openReturn(id) };
/** Opens the page a notification points at. Called by the installed programs and by sw.js. */
globalThis.openNotice = (link) => { if (!/^#\/[\w/:-]{1,80}$/.test(link)) return; if (location.hash === link) go(); else location.hash = link; };
navigator.serviceWorker?.addEventListener('message', (e) => e.data?.go && openNotice(e.data.go));
function render() { if (!S.me || shopMode()) return; const f = document.activeElement?.id, el = f && document.activeElement, pos = el?.selectionStart; shell(PAGE[S.page]()); if (f && $('#' + f)) { const n = $('#' + f); n.focus(); try { n.setSelectionRange(pos, pos); } catch { /* not a text field */ } } if (S.page === 'chat') startChat(); if (S.page === 'route') drawRoute(); if (S.page === 'trip' && S.data) drawTrip(); }
const reload = async () => { await boot(); await go(); };

// ---------- dialogs ----------
function sheet(title, body, cls = '') { const d = $('#sheet'); d.className = cls; d.innerHTML = h`<div class="dh"><h2>${title}</h2><button class="ic" data-do="close" aria-label="بستن">${icon('x')}</button></div><div class="db">${body}</div>`; if (!d.open) d.showModal(); $('.db', d).scrollTop = 0; }
const close = () => $('#sheet').close();
function ask(title, text, yes, cls = 'pri', input = '') {
  return new Promise((ok) => {
    const d = $('#picker'); let val = null;
    d.innerHTML = h`<div class="dh"><h2>${title}</h2></div><form class="db" method="dialog"><p>${text}</p>${input ? h`<label class="f"><span>${input}</span><input name="v" maxlength="200"></label>` : ''}<div class="df"><button class="btn ${cls}">${yes}</button><button type="button" class="btn" data-x>برگشت</button></div></form>`;
    $('form', d).onsubmit = () => { val = input ? $('input', d).value.trim() : true; }; $('[data-x]', d).onclick = () => d.close();
    d.onclose = () => { d.onclose = null; ok(val); }; d.showModal();
  });
}
const samePhone = (p, but) => { p = latin(p).replace(/\D/g, ''); return p.length > 6 && S.customers.find((c) => c.id !== but && latin(c.phone).replace(/\D/g, '') === p); };
// A visitor may remove only what they entered themselves; the managers any. The server also keeps every customer that has records.
const mayDrop = (c) => is(ADMIN) || (is(SELL) && c.created_by === S.me.id);
/** After a customer is gone: nothing on this device may still point to it. */
async function dropped(id) { await boot(); if (S.cart?.customer_id === id) { S.cart.customer_id = null; saveCart(); } toast('مشتری پاک شد.'); }
function pickCustomer(cur) {
  return new Promise((ok) => {
    const d = $('#picker'); let res = null, q = '';
    const top = (t) => h`<div class="dh"><h2>${t}</h2><button class="ic" data-x aria-label="بستن">${icon('x')}</button></div>`, shut = () => { $('[data-x]', d).onclick = () => d.close(); };
    // A shop that is not in the list yet can be added here, and a wrong one put right, without leaving the order.
    const form = (c = {}) => {
      const id = uid(), typed = q.trim(), tel = /^[\d\s+-]{5,}$/.test(latin(typed)), v0 = c.id ? c : { shop: tel ? '' : typed, phone: tel ? typed : '' };
      d.innerHTML = h`${top(c.id ? 'ویرایش مشتری' : 'مشتری جدید')}<form class="db stack">${field('shop', 'نام فروشگاه', v0.shop, 'required maxlength="100"')}${field('owner', 'نام صاحب فروشگاه', v0.owner, 'required maxlength="80"')}${field('phone', 'تلفن', v0.phone, h`type="tel" class="ltr" required maxlength="20"`)}<div class="g2">${select('kind', 'نوع فروشگاه', [['', 'نامشخص'], ...KINDS], v0.kind)}${field('area', 'منطقه', v0.area, 'maxlength="60"')}</div>${field('address', 'نشانی', v0.address, 'required maxlength="300"')}${submit(c.id ? 'ذخیره و انتخاب' : 'ذخیره و انتخاب برای سفارش')}<div class="df">${c.id ? h`<button class="btn" data-only>فقط ذخیره</button>` : ''}<button type="button" class="btn" data-back>برگشت به لیست</button></div></form>`;
      shut(); $('[data-back]', d).onclick = list;
      $('form', d).onsubmit = async (e) => {
        e.preventDefault(); e.stopPropagation(); const f = e.target, er = $('.formerr', f), b = $('.formerr+button', f), only = !!e.submitter?.matches('[data-only]'); er.hidden = true;
        const v = read(f), old = samePhone(v.phone, c.id);
        if (old) { er.innerHTML = h`این شماره برای «${old.shop}» ثبت شده. <button type="button" class="link" data-old>انتخاب همان مشتری</button>`; er.hidden = false; $('[data-old]', er).onclick = () => { res = old; d.close(); }; return; }
        b.disabled = true;
        try {
          const r = await api('/customers', c.id ? { ...v, id: c.id, note: c.note } : { ...v, uid: id }); await boot(); const now = S.customers.find((x) => x.id === r.id) || null;
          toast(c.id ? c.lat && v.address !== c.address ? 'ذخیره شد. نشانی عوض شد؛ جایش روی نقشه را هم از «مشتریان» درست کنید.' : 'مشتری ویرایش شد.' : 'مشتری ذخیره شد.');
          if (only) { q = now?.shop || q; list(); } else { res = now; d.close(); }
        } catch (x) { er.textContent = x.message; er.hidden = false; b.disabled = false; }
      };
    };
    const drop = (c) => {
      d.innerHTML = h`${top('پاک کردن مشتری')}<div class="db stack"><p>«${c.shop}»${c.owner ? ` (${c.owner})` : ''} از لیست مشتریان پاک شود؟ این کار برگشت ندارد.</p><p class="formerr" role="alert" hidden></p><div class="df"><button class="btn pri" data-yes>${icon('trash')}پاک شود</button><button class="btn" data-fix>${icon('edit')}ویرایش</button><button class="btn" data-back>برگشت به لیست</button></div></div>`;
      shut(); $('[data-back]', d).onclick = list; $('[data-fix]', d).onclick = () => form(c);
      $('[data-yes]', d).onclick = async (e) => { const b = e.currentTarget, er = $('.formerr', d); b.disabled = true; er.hidden = true; try { await api(`/customers/${c.id}/delete`, {}); await dropped(c.id); q = ''; list(); } catch (x) { er.textContent = x.message; er.hidden = false; b.hidden = true; } };
    };
    const list = () => {
      const edit = is(SELL);
      d.innerHTML = h`${top('انتخاب مشتری')}<div class="db"><div class="search">${icon('search')}<input type="search" value="${q}" placeholder="نام فروشگاه، صاحب، تلفن یا منطقه" aria-label="جستجوی مشتری"></div>${edit ? h`<button class="btn" data-new>${icon('plus')}مشتری جدید</button>` : ''}<div class="list"></div></div>`;
      const draw = () => {
        const l = findCustomers(q); if (cur) l.sort((a, b) => (b.id === cur) - (a.id === cur));
        $('.list', d).innerHTML = l.length ? h`${l.slice(0, 60).map((c) => h`<div class="item custrow"><button class="custpick" data-c="${c.id}"><b>${c.shop}</b><span>${[c.owner, c.phone].filter(Boolean).join(' · ') || '—'}</span>${c.area || c.address ? h`<span>${[c.area, c.address].filter(Boolean).join('، ')}</span>` : ''}${c.id === cur ? h`<span class="tag on">انتخاب‌شده</span>` : ''}</button>${edit ? h`<button class="ic" data-edit="${c.id}" aria-label="ویرایش ${c.shop}">${icon('edit')}</button>` : ''}${mayDrop(c) ? h`<button class="ic del" data-drop="${c.id}" aria-label="پاک کردن ${c.shop}">${icon('trash')}</button>` : ''}</div>`)}` : h`${empty('shop', S.customers.length ? 'مشتری‌ای با این مشخصات نیست.' : 'هنوز مشتری ثبت نشده. با «مشتری جدید» اولین مشتری را ثبت کنید.')}`;
      };
      draw(); shut(); if (edit) $('[data-new]', d).onclick = () => form(); $('input', d).oninput = (e) => { q = e.target.value; draw(); };
      $('.list', d).onclick = (e) => { const b = e.target.closest('[data-c],[data-edit],[data-drop]'); if (!b) return; const c = S.customers.find((x) => x.id === +(b.dataset.c || b.dataset.edit || b.dataset.drop)); if (!c) return; if (b.dataset.edit) return form(c); if (b.dataset.drop) return drop(c); res = c; d.close(); };
    };
    list(); d.onclose = () => { d.onclose = null; ok(res); }; d.showModal();
  });
}
const findCustomers = (q) => { q = norm(q); return S.customers.filter((c) => !q || norm(`${c.shop} ${c.owner} ${c.area} ${c.address} ${latin(c.phone)}`).includes(q)); };
const custBtn = (c, act = 'pickInto') => h`<button type="button" class="cust ${c ? 'set' : ''}" data-do="${act}">${icon('shop')}<span class="grow">${c ? h`<b>${c.shop}</b><br><small>${[c.owner, c.phone].filter(Boolean).join(' · ')}${c.area || c.address ? h`<br>${[c.area, c.address].filter(Boolean).join('، ')}` : ''}</small>` : 'انتخاب مشتری'}</span></button>`;
const custField = (id) => h`<div class="f"><span>مشتری</span><input type="hidden" name="customer_id" value="${id || ''}">${custBtn(S.customers.find((c) => c.id === +id))}</div>`;
const field = (name, label, v = '', a = '') => h`<label class="f"><span>${label}</span><input name="${name}" value="${v}" ${a}></label>`;
const moneyF = (name, label, v) => field(name, `${label} (تومان)`, v ? num(v) : '', h`data-money inputmode="numeric" autocomplete="off"`);
const select = (name, label, opts, v) => h`<label class="f"><span>${label}</span><select name="${name}">${opts.map((o) => { const [k, t] = Array.isArray(o) ? o : [o, o]; return h`<option value="${k}" ${k === v ? 'selected' : ''}>${t}</option>`; })}</select></label>`;
const area = (name, label, v = '') => h`<label class="f"><span>${label}</span><textarea name="${name}" maxlength="500">${v}</textarea></label>`;
const submit = (t) => h`<p class="formerr" role="alert" hidden></p><button class="btn pri wide">${t}</button>`;
// The sign-in buttons: a passing light, an arrow that goes in, a turning ring while the server answers and a shake on a wrong code.
const signBtn = (t, i = 'enter') => h`<p class="formerr" role="alert" hidden></p><button class="btn pri wide signin">${icon(i)}<span class="wait" aria-hidden="true"></span>${t}</button>`;

// ---------- cart ----------
const newCart = () => ({ id: null, uid: uid(), customer_id: null, items: {}, pay_method: 'نقد', discount: S.cash ? String(S.cash) : '', note: '', delivery_date: '', request_date: '' });
const ck = () => 'cart.' + S.me.id;
const saveCart = () => store.set(ck(), S.cart);
const kindOf = (id) => S.customers.find((c) => c.id === +id)?.kind || '';
const cartLines = () => priceCart(Object.entries(S.cart.items).map(([id, q]) => [+id, q]), S.products, S.promos, kindOf(S.cart.customer_id), today()).lines.map((l) => ({ p: S.products.find((x) => x.id === l.id), q: l.qty, gift: l.gift, price: l.price, base: l.base, v: Math.round(l.qty * l.price) }));
const cartSum = () => cartLines().reduce((s, l) => s + l.v, 0);
const promoLive = (r) => r.active && (!r.starts || r.starts <= today()) && (!r.ends || r.ends >= today());
const promoText = (r) => { const p = S.products.find((x) => x.id === r.product_id) || {}, g = S.products.find((x) => x.id === r.gift_product_id); return r.type === 'tier' ? `از ${num(r.min_qty)} ${p.unit}: هر ${p.unit} ${num(r.price)} تومان` : `هر ${num(r.min_qty)} ${p.unit}، ${num(r.gift_qty)} ${g?.unit || ''} ${r.gift_product_id === r.product_id ? '' : g?.name || ''} هدیه`; };
const promoTags = (p) => { const k = kindOf(S.cart.customer_id); return S.promos.filter((r) => r.product_id === p.id && promoLive(r) && (!r.customer_kind || r.customer_kind === k)).map((r) => h`<span class="tag ${r.type === 'gift' ? 'good' : 'go'}">${promoText(r)}</span>`); };
function setQty(id, q) { q = Math.max(0, Math.min(1e6, Math.round(q * 1000) / 1000)) || 0; if (q) S.cart.items[id] = q; else delete S.cart.items[id]; saveCart(); }

// ---------- pages ----------
const rangeQ = () => `?from=${S.from || '2000-01-01'}&to=${S.to || '2999-12-31'}`;
const over = (p, q) => (p.stock !== null && q > p.free ? h`<small class="warn">بیشتر از موجودی (${num(p.free)} ${p.unit})</small>` : '');
const stockTag = (p) => (p.stock === null ? h`<span class="tag">موجودی ثبت نشده</span>` : p.free > 0 ? h`<span class="tag good">موجودی: ${num(p.free)} ${p.unit}</span>` : h`<span class="tag bad">ناموجود</span>`);
const stockLists = () => h`<section class="card"><h2>سری‌های تولید و انقضا</h2>${S.batches.some((b) => b.qty > 0) ? h`<div class="lgrid">${S.batches.filter((b) => b.qty > 0).map((b) => { const p = S.products.find((x) => x.id === b.product_id); return h`<button class="item" data-do="batch" data-id="${b.id}"><span class="grow"><b>${p?.name}</b><span>سری ${b.code} · ${num(b.qty)} ${p?.unit}</span></span>${expTag(b)}</button>`; })}</div>` : empty('cal', 'انباردار هنگام ثبت ورود، شماره سری و تاریخ انقضا را وارد کنید. موقع تأیید سفارش، جنسی که زودتر منقضی می‌شود اول می‌رود.')}</section>
    <section class="card"><h2>گردش انبار</h2>${S.data.length ? h`<table class="cards"><thead><tr><th>محصول</th><th>مقدار</th><th>علت</th><th>کاربر</th><th>زمان</th></tr></thead><tbody>${S.data.map((m) => h`<tr><td><b>${m.name}</b></td><td><span class="tag ${m.delta > 0 ? 'good' : 'wait'}">${m.delta > 0 ? 'ورود' : 'خروج'} ${num(Math.abs(m.delta))} ${m.unit}</span></td><td>${m.reason}</td><td>${m.uname}</td><td>${fdt(m.created_at)}</td></tr>`)}</tbody></table>` : empty('box', 'با اولین ورود به انبار، کنترل موجودی آن محصول فعال می‌شود.')}</section>`;
const LOAD = {
  home: async () => { const [d, x] = await Promise.all([api('/dashboard?month=' + monthStart()), S.sm ? salesOf(S.sm) : null]); return { ...d, picked: x }; }, orders: () => api(`/orders${rangeQ()}&status=${S.status}`), visits: () => api('/visits'),
  docs: () => api('/docs'), finance: () => api('/finance' + rangeQ()), reports: () => api('/reports' + rangeQ()), users: () => api('/users'),
  products: () => api('/stock'), stock: () => (is(STORE) ? api('/stock') : []), returns: () => api('/returns'), shops: async () => { const l = await api('/shops'), k = 'shopSeen.' + S.me.id; S.shopSeen = store.get(k) || 0; if (l.length) store.set(k, Math.max(S.shopSeen, l[0].id)); S.newShops = 0; return l; }, route: async () => { await boot(); flush(); return {}; },
};
const rangeBar = (x = '') => { const m = monthStart(), [y, mo] = g2j(today()), pm = j2g(mo > 1 ? y : y - 1, mo > 1 ? mo - 1 : 12, 1), pe = new Date(Date.parse(m) - 864e5).toISOString().slice(0, 10);
  const R = [['', '', 'همه'], [today(), today(), 'امروز'], [today(-6), today(), '۷ روز اخیر'], [m, today(), 'این ماه'], [pm, pe, 'ماه قبل']];
  const hit = R.some((r) => r[0] === S.from && r[1] === S.to);
  return h`<div class="chips">${R.map(([f, t, l]) => h`<button class="chip" data-do="range" data-f="${f}" data-t="${t}" aria-pressed="${f === S.from && t === S.to}">${l}</button>`)}<button class="chip" data-do="customRange" aria-pressed="${!hit}">${hit ? 'بازه دلخواه' : `${fday(S.from)} تا ${fday(S.to)}`}</button>${x}</div>`; };
const orderItem = (o) => h`<button class="item" data-do="order" data-id="${o.id}"><span class="grow"><b>${o.shop || `سفارش ${num(o.id)}`}${o.source ? h` <span class="tag on">${o.source === 'staff' ? 'پرسنل' : 'آنلاین'}</span>` : ''}</b><span>${o.shop ? `سفارش ${num(o.id)} · ` : ''}${fdt(o.created_at)}${o.source === 'staff' ? '' : ` · ${o.uname}`}</span>${o.address || o.owner ? h`<span style="white-space:normal">${[o.owner, o.area, o.address].filter(Boolean).join('، ')}</span>` : ''}${o.delivery_date && ['submitted', 'approved'].includes(o.status) ? h`<span class="sendon">${icon('truck')}ارسال ${fday(o.delivery_date)}</span>` : ''}</span><span style="text-align:left">${tag(ST[o.status])}<br><b>${o.total ? money(o.total) : 'بدون قیمت'}</b></span></button>`;
const bars = (rows, f) => { const max = Math.max(...rows.map((r) => r.v), 1); return h`<div class="bars">${rows.map((r) => h`<div><div class="t"><span>${r.name}</span><b>${f(r)}</b></div><div class="track"><i style="width:${Math.max(0, r.v / max * 100)}%"></i></div></div>`)}</div>`; };

// ---------- daily sales chart: the last 14 days, or any Persian month ----------
const monthEnd = (m) => new Date(Date.parse(monthAt(m, 1)) - 864e5).toISOString().slice(0, 10);
const salesOf = (m) => api(`/sales?from=${m}&to=${monthEnd(m)}`);
function salesCard() {
  const m = S.sm, src = m ? S.data.picked : S.data, now = monthStart(), end = m ? monthEnd(m) : today(), n = m ? g2j(end)[2] : 14;
  const days = Array.from({ length: n }, (_, i) => { const k = new Date(Date.parse(end) - (n - 1 - i) * 864e5).toISOString().slice(0, 10); return { k, v: 0, n: 0, ...src.days.find((x) => x.d === k) }; });
  const max = Math.max(...days.map((x) => x.v), 1), sum = (f) => days.reduce((s, x) => s + x[f], 0), list = [now], first = [monthAt(now, -11), m, S.data.sales.first && monthAt(S.data.sales.first)].filter(Boolean).sort()[0];
  while (list.at(-1) > first) list.push(monthAt(list.at(-1), -1));
  const step = (to, ic, l) => h`<button class="ic" data-do="salesStep" data-m="${to || ''}" aria-label="${l}" ${to ? '' : 'disabled'}>${icon(ic)}</button>`;
  return h`<h2>${is(VISITOR) ? 'فروش روزانه من' : 'فروش روزانه'}</h2><div class="mpick">${step(monthAt(m || now, m ? -1 : 0), 'cr', m ? 'ماه قبل' : 'این ماه')}<label class="f"><select id="salesM" aria-label="انتخاب ماه"><option value="">۱۴ روز اخیر</option>${list.map((x) => h`<option value="${x}" ${x === m ? 'selected' : ''}>${fmonth(x)}</option>`)}</select></label>${step(m && m < now ? monthAt(m, 1) : '', 'cl', 'ماه بعد')}</div>
    <p class="msum"><b>${money(sum('v'))}</b><span>${num(sum('n'))} سفارش</span></p>
    ${sum('n') ? h`<div class="cols ${m ? 'mon' : ''}">${days.map((x) => h`<div tabindex="0" data-tip="${fday(x.k)}: ${num(x.v)} تومان، ${num(x.n)} سفارش" aria-label="${fday(x.k)}: ${num(x.v)} تومان، ${num(x.n)} سفارش"><i style="height:${x.v / max * 100}%"></i></div>`)}</div><div class="xax">${days.map((x, i) => h`<span>${!m || !i || (i + 1) % 5 === 0 ? fnum(x.k) : ''}</span>`)}</div>` : empty('report', m ? `در ${fmonth(m)} فروشی ثبت نشده.` : 'در ۱۴ روز اخیر فروشی نبوده. ماه‌های دیگر را از بالا انتخاب کنید.')}`;
}
let salesSeq = 0;
async function pickMonth(m) {
  const my = ++salesSeq, box = $('#sales'), f = document.activeElement?.closest?.('#sales') ? document.activeElement : null; box.setAttribute('aria-busy', 'true');
  try {
    const x = m ? await salesOf(m) : null; if (my !== salesSeq || S.page !== 'home' || !S.data) return;
    S.sm = m; S.data.picked = x;
  } catch (e) { if (my === salesSeq) toast(e.message, 'bad'); }
  if (my !== salesSeq || S.page !== 'home' || !S.data || !$('#sales')) return;
  $('#sales').removeAttribute('aria-busy'); $('#sales').innerHTML = salesCard();
  if (f) (f.id ? $('#salesM') : $(`#sales [aria-label="${f.getAttribute('aria-label')}"]:not(:disabled)`) || $('#salesM'))?.focus();
}

const PAGE = {
  home() {
    const d = S.data, vis = is(VISITOR), acc = is(ISSUE);
    const noPrice = S.products.filter((p) => p.active && !p.price).length; S.pendingUsers = d.pendingUsers;
    const kpi = (i, t, v, l) => h`<a class="kpi" href="#/${l}"><span>${icon(i)}${t}</span><b>${v}</b></a>`;
    return h`${head(`سلام ${S.me.first || uname(S.me)}`, `${fweek()} · ${ROLE[S.me.role]}`, is(SELL) ? h`<a class="btn pri" href="#/sell">${icon('plus')}سفارش جدید</a>` : '')}
    ${S.me.role === 'accountant' ? hero('وصولی این ماه', money(d.collected), h`طلب از مشتریان ${money(d.debt)} · منتظر وصول ${money(d.pendingPay.v)}`) : hero(vis ? 'فروش این ماه من' : 'فروش این ماه کارخانه', money(d.sales.month), h`امروز ${money(d.sales.today)} · ${num(d.sales.n)} سفارش در این ماه`)}
    ${noPrice && is(ADMIN) ? h`<a class="offline" href="#/products">${icon('alert')}<span>${num(noPrice)} محصول هنوز قیمت ندارد. تا قیمت ثبت نشود، سفارششان تأیید نمی‌شود. ثبت قیمت</span></a>` : ''}
    <div class="kpis">${kpi('clock', 'در انتظار تأیید', num(d.waiting), 'orders')}${vis || is(ADMIN) ? kpi('visit', 'ویزیت امروز', num(d.visits), 'visits') : ''}
    ${vis && myStops().length ? kpi('route', 'مسیر امروز', `${num(myStops().filter((s) => isVisited(S.me.id, s.customer_id)).length)} از ${num(myStops().length)}`, 'route') : ''}${is(ISSUE) ? kpi('print', 'منتظر حواله یا فاکتور', num(d.pendingDocs), 'docs') : ''}${vis ? '' : [kpi('money', 'طلب از مشتریان', money(d.debt), 'finance'), kpi('check', 'وصولی این ماه', money(d.collected), 'finance'), kpi('clock', 'منتظر وصول', money(d.pendingPay.v), 'finance'), d.pendingReturns ? kpi('ret', 'مرجوعی منتظر بررسی', num(d.pendingReturns), 'returns') : '', is(ADMIN) && d.pendingUsers ? kpi('users', 'کاربر منتظر تأیید', num(d.pendingUsers), 'users') : '']}</div>
    <div class="two"><section class="card" id="sales">${salesCard()}</section>
    ${acc ? debtCard() : h`<section class="card"><h2>پرفروش‌های این ماه</h2>${d.top.length ? bars(d.top, (r) => h`${short(r.v)} <small>تومان</small>`) : empty('box', 'هنوز فروشی در این ماه نیست.')}</section>
    ${d.team.length ? h`<section class="card"><h2>${vis ? 'هدف فروش من' : 'عملکرد ویزیتورها'}</h2><div class="bars">${d.team.map((t) => h`<div><div class="t"><span>${t.name} <small>${ROLE[t.role]}</small></span><b>${short(t.v)} <small>تومان، ${num(t.n)} سفارش</small></b></div>${t.target ? h`<div class="track"><i style="width:${Math.min(100, t.v / t.target * 100)}%"></i></div><small>${num(Math.round(t.v / t.target * 100))}٪ از هدف ${short(t.target)} تومان</small>` : h`<small>هدف ماهانه تعیین نشده</small>`}</div>`)}</div></section>` : ''}
    <section class="card"><h2>پیگیری‌های نزدیک</h2>${d.follow.length ? h`<div class="list">${d.follow.map((f) => h`<button class="item" data-do="customer" data-id="${f.id}"><b class="grow">${f.shop}</b><span class="tag ${f.next_date < today() ? 'bad' : f.next_date === today() ? 'wait' : ''}">${f.next_date === today() ? 'امروز' : fday(f.next_date)}</span></button>`)}</div>` : empty('visit', 'پیگیری نزدیکی ثبت نشده.')}</section>`}
    ${d.expiring?.length ? h`<section class="card"><h2>انقضای نزدیک</h2><div class="list">${d.expiring.map((b) => h`<button class="item" data-do="batch" data-id="${b.id}"><span class="grow"><b>${b.name}</b><span>سری ${b.code} · ${num(b.qty)} ${b.unit}</span></span>${expTag(b)}</button>`)}</div></section>` : ''}
    ${d.low?.length ? h`<section class="card"><h2>موجودی رو به اتمام</h2><div class="list">${d.low.map((p) => h`<div class="row"><span class="grow">${p.name}</span><span class="tag bad">${num(p.stock)} ${p.unit}</span></div>`)}</div></section>` : ''}</div>`;
  },

  sell() {
    S.cart ||= store.get(ck()) || newCart();
    const ps = S.products.filter((p) => p.active), cats = [...new Set(ps.map((p) => p.category))], n = Object.keys(S.cart.items).length;
    return h`${head(S.cart.id ? `ویرایش سفارش ${num(S.cart.id)}` : 'سفارش جدید', 'محصول‌ها را بزنید و تعداد را وارد کنید.', S.cart.id ? h`<button class="btn sm" data-do="cartClear">انصراف از ویرایش</button>` : '')}
    <div class="pos"><div class="stack"><div class="chips"><button class="chip" data-do="cat" data-c="" aria-pressed="${!S.cat}">همه</button>${cats.map((c) => h`<button class="chip" data-do="cat" data-c="${c}" aria-pressed="${S.cat === c}">${c}</button>`)}</div>
    <div class="grid">${ps.filter((p) => !S.cat || p.category === S.cat).map((p) => { const q = S.cart.items[p.id]; return h`<article class="p ${q ? 'on' : ''}" style="${skin(p.tint)}"><button class="pic" data-do="inc" data-id="${p.id}" aria-label="افزودن ${p.name}"><img src="${p.image || '/img/logo.webp'}" alt="" loading="lazy"></button>
      <div class="b"><div><h3>${p.name}</h3><div class="row wrap" style="gap:4px 8px"><span class="pr">${p.price ? money(p.price) : h`<span class="mute">بدون قیمت</span>`}</span><small>هر ${p.unit}</small></div>${stockTag(p)}${promoTags(p)}</div>
      <div class="step"><button data-do="inc" data-id="${p.id}" aria-label="بیشتر">${icon('plus')}</button><input id="q${p.id}" data-qty="${p.id}" value="${q ? num(q) : ''}" placeholder="۰" inputmode="decimal" autocomplete="off" aria-label="تعداد ${p.name}"><button data-do="dec" data-id="${p.id}" aria-label="کمتر">${icon('minus')}</button></div></div></article>`; })}</div></div>
    <aside class="card cart">${cartView()}</aside></div>
    ${n ? h`<button class="cartbar" data-do="cartOpen">${icon('cart')}<span>${num(n)} محصول</span><span class="end">${money(cartSum())}</span></button>` : ''}`;
  },

  orders() {
    const q = norm(S.q), l = S.data.filter((o) => !q || norm(`${o.id} ${o.shop} ${o.owner} ${o.uname} ${o.area} ${o.address}`).includes(q));
    return h`${head('سفارش‌ها', `${num(l.length)} سفارش`, is(SELL) ? h`<a class="btn pri" href="#/sell">${icon('plus')}سفارش جدید</a>` : '')}
    <div class="search">${icon('search')}<input id="q" type="search" data-search value="${S.q}" placeholder="شماره سفارش، فروشگاه یا ویزیتور" aria-label="جستجو"></div>
    <div class="chips"><button class="chip" data-do="status" data-s="" aria-pressed="${!S.status}">همه وضعیت‌ها</button>${Object.entries(ST).map(([k, v]) => h`<button class="chip" data-do="status" data-s="${k}" aria-pressed="${S.status === k}">${v[0]}</button>`)}</div>${rangeBar()}
    ${l.length ? h`<div class="lgrid">${l.map(orderItem)}</div>` : h`<div class="card">${empty('orders', 'سفارشی با این شرایط نیست.')}</div>`}`;
  },

  customers() {
    const l = findCustomers(S.q);
    return h`${head('مشتریان', `${num(S.customers.length)} مشتری`, is(ISSUE) ? '' : h`<button class="btn pri" data-do="custForm">${icon('plus')}مشتری جدید</button>`)}
    <div class="search">${icon('search')}<input id="q" type="search" data-search value="${S.q}" placeholder="نام فروشگاه، صاحب، تلفن یا منطقه" aria-label="جستجو"></div>
    ${l.length ? h`<div class="lgrid">${l.map((c) => h`<button class="item" data-do="customer" data-id="${c.id}"><span class="grow"><b>${c.shop}${c.staff_id ? h` <span class="tag on">پرسنل</span>` : ''}</b><span>${[c.owner, c.area].filter(Boolean).join(' · ') || (c.staff_id ? 'خرید برای خودش' : 'بدون مشخصات')}</span></span>${bal(c.balance)}</button>`)}</div>` : h`<div class="card">${empty('shop', S.q ? 'مشتری‌ای با این مشخصات نیست.' : 'هنوز مشتری ثبت نشده.')}</div>`}`;
  },

  visits() {
    return h`${head('ویزیت‌ها', 'نتیجه هر مراجعه یا تماس را ثبت کنید.', h`<button class="btn pri" data-do="visitForm">${icon('plus')}ثبت ویزیت</button>`)}
    ${S.data.length ? h`<div class="lgrid">${S.data.map(visitItem)}</div>` : h`<div class="card">${empty('visit', 'هنوز ویزیتی ثبت نشده.')}</div>`}`;
  },

  products() {
    return h`${head('محصولات و سری‌ها', `${num(S.products.length)} محصول`, h`<div class="row wrap">${is(ADMIN) ? h`<button class="btn pri" data-do="prodForm">${icon('plus')}محصول جدید</button>` : ''}</div>`)}
    <div class="grid">${S.products.map((p) => h`<article class="p" style="${skin(p.tint)}"><button class="pic" data-do="prodForm" ${is(ADMIN) ? '' : 'disabled'} data-id="${p.id}" aria-label="${p.name}"><img src="${p.image || '/img/logo.webp'}" alt="" loading="lazy"></button><div class="b"><div><h3>${p.name}</h3><p class="pr">${p.price ? money(p.price) : h`<span class="tag wait">قیمت ثبت نشده</span>`}</p><small class="mute">هر ${p.unit} · موجودی: ${p.stock === null ? 'ثبت نشده' : num(p.stock)}</small>${p.active ? '' : h` <span class="tag bad">غیرفعال</span>`}</div>
      <div class="df">${is(ADMIN) ? h`<button class="btn sm" data-do="prodForm" data-id="${p.id}">ویرایش</button>` : ''}</div></div></article>`)}</div>
    ${stockLists()}`;
  },

  finance() {
    const d = S.data, tab = S.status || 'pay', can = is(['manager', 'accountant']);
    const tabs = [['pay', 'دریافتی‌ها و چک‌ها'], ['debt', 'مانده مشتریان'], ['exp', 'هزینه‌ها']];
    return h`${head('مالی', '', h`<div class="row wrap">${can ? h`<button class="btn" data-do="expForm">${icon('minus')}ثبت هزینه</button>` : ''}<button class="btn pri" data-do="payForm">${icon('plus')}ثبت دریافتی</button></div>`)}${rangeBar()}
    <div class="kpis">${[['فروش', d.sales], ['مرجوعی', d.returned], ['وصول شده', d.collected], ['هزینه‌ها', d.spent], ['مانده نقدی', d.collected - d.spent]].map(([t, v]) => h`<div class="kpi"><span>${t}</span><b>${money(v)}</b></div>`)}</div>
    <div class="seg">${tabs.map(([k, t]) => h`<button data-do="tab" data-s="${k}" aria-pressed="${tab === k}">${t}</button>`)}</div>
    <section class="card">${tab === 'pay' ? d.payments.length ? h`<table class="cards"><thead><tr><th>مشتری</th><th>مبلغ</th><th>روش</th><th>ثبت‌کننده</th><th>وضعیت</th><th></th></tr></thead><tbody>${d.payments.map((p) => h`<tr><td><b>${p.shop}</b></td><td><b>${money(p.amount)}</b></td><td>${p.method}${p.ref ? ` · ${p.ref}` : ''}${p.due_date ? h`<br><small>سررسید ${fdate(p.due_date)}</small>` : ''}</td><td>${p.uname}<br><small>${fday(p.created_at)}</small></td><td>${tag(PST[p.status])}</td><td class="w">${can ? h`<div class="row">${p.status === 'pending' ? h`<button class="btn sm navy" data-do="payStatus" data-id="${p.id}" data-s="confirmed">وصول شد</button>` : ''}${p.status === 'pending' || (p.status === 'confirmed' && p.method === 'چک') ? h`<button class="btn sm" data-do="payStatus" data-id="${p.id}" data-s="bounced">برگشت خورد</button>` : ''}</div>` : ''}</td></tr>`)}</tbody></table>` : empty('money', 'در این بازه دریافتی ثبت نشده.')
      : tab === 'debt' ? d.debts.length ? h`<table class="cards"><thead><tr><th>مشتری</th><th>منطقه</th><th>مانده</th><th>سقف اعتبار</th></tr></thead><tbody>${d.debts.map((c) => h`<tr><td><button class="link" data-do="customer" data-id="${c.id}">${c.shop}</button></td><td>${c.area || '—'}</td><td>${bal(c.balance)}</td><td data-l="سقف">${c.credit_limit ? money(c.credit_limit) : 'تعیین نشده'}${c.credit_limit && c.balance > c.credit_limit ? h` <span class="tag bad">بیشتر از سقف</span>` : ''}</td></tr>`)}</tbody></table>` : empty('check', 'حساب همه مشتریان تسویه است.')
      : d.expenses.length ? h`<table class="cards"><thead><tr><th>عنوان</th><th>مبلغ</th><th>دسته</th><th>ثبت‌کننده</th><th></th></tr></thead><tbody>${d.expenses.map((e) => h`<tr><td><b>${e.title}</b></td><td>${money(e.amount)}</td><td>${e.category}</td><td>${e.uname}<br><small>${fday(e.created_at)}</small></td><td>${S.me.role === 'manager' ? h`<button class="ic" data-do="expDel" data-id="${e.id}" aria-label="حذف هزینه">${icon('trash')}</button>` : ''}</td></tr>`)}</tbody></table>` : empty('money', 'در این بازه هزینه‌ای ثبت نشده.')}</section>
    <button class="btn" data-do="finCsv">${icon('down')}خروجی اکسل</button>`;
  },

  reports() {
    const d = S.data, t = (title, head, rows) => h`<section class="card"><h2>${title}</h2>${rows.length ? h`<div class="tw"><table><thead><tr>${head.map((x) => h`<th>${x}</th>`)}</tr></thead><tbody>${rows.map((r) => h`<tr>${r.map((x) => h`<td>${x}</td>`)}</tr>`)}</tbody></table></div>` : empty('report', 'داده‌ای در این بازه نیست.')}</section>`;
    return h`${head('گزارش‌ها', 'فقط سفارش‌های تأییدشده حساب می‌شوند.', h`<button class="btn" data-do="repCsv">${icon('down')}خروجی اکسل</button>`)}${rangeBar()}
    <div class="two">${t('فروش محصولات', ['محصول', 'مقدار', 'مبلغ'], d.products.map((r) => [r.name, h`${num(r.q)} ${r.unit}${r.g ? h`<br><small>+ ${num(r.g)} هدیه</small>` : ''}`, money(r.v)]))}${t('فروش هر نفر', ['نام', 'سفارش', 'مبلغ'], d.team.map((r) => [h`${r.name}${r.role ? h`<br><small>${ROLE[r.role]}</small>` : ''}`, num(r.n), money(r.v)]))}
    ${t('مشتریان برتر', ['مشتری', 'سفارش', 'مبلغ'], d.customers.map((r) => [r.name, num(r.n), money(r.v)]))}${is(ISSUE) ? '' : t('ویزیت‌ها', ['نام', 'ویزیت', 'منجر به سفارش'], d.visits.map((r) => [r.name, num(r.n), `${num(r.ok)} (${num(Math.round(r.ok / r.n * 100))}٪)`]))}${t('مرجوعی', ['محصول', 'علت', 'مقدار', 'مبلغ'], d.returns.map((r) => [r.name, r.reason, `${num(r.q)} ${r.unit}`, money(r.v)]))}</div>`;
  },

  chat() {
    const others = is(APPROVE) ? S.users.filter((u) => u.id !== S.me.id && u.status === 'active') : bosses();
    const room = (ch, t, sub) => h`<a class="item room" href="#/chat/${ch}" ${S.arg === ch ? h`aria-current="true"` : ''}>${icon(ch === 'all' ? 'users' : 'me')}<span class="grow"><b>${t}</b><span>${sub}</span></span>${S.unread[ch] ? h`<span class="badge">${num(S.unread[ch])}</span>` : ''}</a>`;
    const cur = S.arg === 'all' ? 'گروه میران' : others.find((u) => dm(u.id) === S.arg); const title = typeof cur === 'string' ? cur : cur && uname(cur);
    return h`${S.arg ? '' : head('پیام‌ها', is(APPROVE) ? 'گروه و پیام خصوصی همکاران' : 'در گروه بنویسید یا به مدیر فروش پیام خصوصی بدهید.')}<div class="chat ${S.arg ? 'open' : ''}"><div class="list rooms">${room('all', 'گروه میران', 'همه همکاران')}${others.map((u) => room(dm(u.id), uname(u), ROLE[u.role]))}</div>
    <section class="card talk">${title ? h`<div class="dh"><a class="ic" href="#/chat" aria-label="برگشت">${icon('back')}</a><h2>${title}${cur?.role ? h` <span class="tag">${ROLE[cur.role]}</span>` : ''}</h2></div><div class="msgs" aria-live="polite"></div><div id="replybar">${replyBar()}</div><div id="attbar">${attBar()}</div><div id="emoji" hidden></div><div id="attach" hidden><button type="button" class="btn" data-do="attPic">${icon('image')}عکس</button><button type="button" class="btn" data-do="attDoc">${icon('file')}فایل و سند</button><input type="file" id="att-pic" accept="image/*" ${globalThis.MiranApp ? '' : 'multiple'} hidden><input type="file" id="att-doc" ${globalThis.MiranApp ? '' : 'multiple'} hidden></div><form class="say" data-form="say"><button type="button" class="ic" data-do="emojiOpen" aria-label="شکلک" aria-expanded="false" aria-controls="emoji">${icon('smile')}</button><button type="button" class="ic" data-do="attOpen" aria-label="فرستادن عکس یا فایل" aria-expanded="false" aria-controls="attach">${icon('clip')}</button><label class="f"><input name="body" maxlength="2000" placeholder="پیام بنویسید" aria-label="متن پیام" autocomplete="off" enterkeyhint="send"></label><button class="btn pri" aria-label="ارسال">${icon('send')}<img src="/img/logo.webp" alt=""></button></form>` : empty('chat', 'یک گفتگو را انتخاب کنید.')}</section></div>`;
  },

  route() {
    const adm = is(ADMIN), team = S.users.filter((u) => u.status === 'active' && VISITOR.includes(u.role)); S.rd ??= dayNo();
    if (!adm) S.rv = S.me.id; else if (!team.some((u) => u.id === S.rv)) S.rv = team[0]?.id;
    if (!S.rv) return h`${head('مسیر ویزیت')}<div class="card">${empty('route', 'هنوز ویزیتور فعالی نیست. بعد از ثبت‌نام و تأیید ویزیتورها، مسیرشان را اینجا بچینید.')}</div>`;
    const l = stopsOf(S.rv, S.rd), now = S.rd === dayNo(), seen = (c) => now && isVisited(S.rv, c.id), done = l.filter(seen).length;
    const togo = l.filter((c) => c.lat && !seen(c)).slice(0, 10), next = now && togo[0];
    return h`${head('مسیر ویزیت', now ? `${num(done)} از ${num(l.length)} مشتری امروز ویزیت شده` : `${num(l.length)} مشتری در ${DAYS[S.rd]}`, h`<div class="row wrap">${adm ? h`<button class="btn pri" data-do="routeEdit">${icon('edit')}چیدن مسیر</button>` : ''}</div>`)}
    ${adm ? h`<div class="chips">${team.map((u) => h`<button class="chip" data-do="routeWho" data-id="${u.id}" aria-pressed="${u.id === S.rv}">${uname(u)}</button>`)}</div>` : ''}
    <div class="chips">${DAYS.map((d, i) => h`<button class="chip" data-do="routeDay" data-d="${i}" aria-pressed="${i === S.rd}">${d}${i === dayNo() ? ' (امروز)' : ''}</button>`)}</div>
    ${now && l.length ? h`<div class="track"><i style="width:${done / l.length * 100}%"></i></div>` : ''}
    ${l.some((c) => c.lat) ? h`<section class="card mapcard"><div id="routemap" class="map"></div><div class="df">${next ? h`<button class="btn pri" data-do="nav" data-id="${next.id}">${icon('route')}برو به بعدی: ${next.shop}</button>` : ''}<button class="btn" data-do="mapMe">${icon('pin')}موقعیت من</button>${togo.length > 1 ? h`<a class="btn" target="_blank" rel="noopener noreferrer" href="${google(togo)}">کل مسیر در گوگل‌مپ</a>` : ''}</div></section>` : ''}
    ${l.length ? h`<ol class="stops">${l.map((c, i) => h`<li class="card stop ${seen(c) ? 'done' : ''}"><span class="no">${seen(c) ? icon('check') : num(i + 1)}</span><div class="grow"><button class="link" data-do="customer" data-id="${c.id}">${c.shop}</button><p class="mute">${[c.area, c.address].filter(Boolean).join('، ') || 'نشانی ثبت نشده'}</p>${seen(c) ? h`<span class="tag good">${isVisited(S.rv, c.id)}</span>` : ''}</div>
      <div class="row">${c.phone ? h`<a class="ic" href="tel:${latin(c.phone)}" aria-label="تماس با ${c.shop}">${icon('phone')}</a>` : ''}${c.lat ? h`<button class="ic" data-do="nav" data-id="${c.id}" aria-label="مسیریابی به ${c.shop}">${icon('route')}</button>` : h`<button class="btn sm" data-do="placeSet" data-id="${c.id}">${icon('pin')}ثبت موقعیت</button>`}</div>${S.rv === S.me.id ? h`<div class="df"><button class="btn sm pri" data-do="custOrder" data-id="${c.id}">سفارش</button><button class="btn sm" data-do="visitForm" data-id="${c.id}">ثبت ویزیت</button></div>` : ''}</li>`)}</ol>` : h`<div class="card">${empty('route', adm ? 'برای این روز مسیری چیده نشده.' : 'برای این روز مسیری ندارید. مدیر فروش مسیر شما را می‌چیند.', adm ? h`<button class="btn pri" data-do="routeEdit">${icon('pin')}چیدن مسیر روی نقشه</button>` : '')}</div>`}`;
  },

  returns() {
    return h`${head('مرجوعی', 'پس از تأیید، مبلغ از بدهی مشتری کم می‌شود.', is(ISSUE) ? '' : h`<button class="btn pri" data-do="retForm">${icon('plus')}ثبت مرجوعی</button>`)}
    ${S.data.length ? h`<div class="lgrid">${S.data.map((r) => h`<button class="item" data-do="ret" data-id="${r.id}"><span class="grow"><b>${r.shop}</b><span>${r.what}</span><span>${fdt(r.created_at)} · ${r.uname}</span></span><span style="text-align:left">${tag(RST[r.status])}<br><b>${money(r.total)}</b></span></button>`)}</div>` : h`<div class="card">${empty('ret', 'مرجوعی ثبت نشده.')}</div>`}`;
  },

  stock() {
    const can = is(['warehouse']), low = (p) => p.stock !== null && p.low_stock && p.free < p.low_stock;
    const act = S.products.filter((p) => p.active), n = (f) => act.filter(f).length;
    return h`${can ? head(`سلام ${S.me.first || uname(S.me)}`, `${fweek()} · ${ROLE[S.me.role]}`) : ''}${can ? hero('محصولات موجود در انبار', h`${num(n((p) => p.free > 0))} <small>از ${num(act.length)} محصول</small>`, h`${num(n(low))} محصول رو به اتمام · ${num(n((p) => p.held > 0))} محصول برای سفارش‌ها کنار گذاشته شده`) : ''}${head('موجودی انبار', can ? 'هر چه الان در انبار هست را بشمارید و بنویسید. خانه خالی یعنی تغییری نکرده.' : 'همین عدد هنگام سفارش هم دیده می‌شود. فقط انباردار می‌تواند آن را تغییر دهد.', can ? h`<button class="btn" data-do="stockForm">${icon('plus')}ورود تولید با شماره سری</button>` : '')}
    <form class="card stack" data-form="count"><div class="cnts">${S.products.filter((p) => p.active).map((p) => h`<div class="cnt"><span class="th" style="${skin(p.tint)}"><img src="${p.image || '/img/logo.webp'}" alt="" loading="lazy"></span><div class="grow"><b>${p.name}</b><div class="row wrap" style="gap:4px 8px">${stockTag(p)}${low(p) ? h`<span class="tag bad">رو به اتمام</span>` : ''}</div>${p.held ? h`<small class="mute">${num(p.held)} ${p.unit} هم برای سفارش‌های تأییدشده کنار بماند</small>` : ''}</div>${can ? h`<label class="cq"><input name="c${p.id}" data-count="${p.id}" data-num inputmode="decimal" autocomplete="off" placeholder="${p.stock === null ? '—' : num(Math.round((p.stock + p.held) * 1000) / 1000)}" aria-label="موجودی شمرده‌شده ${p.name}"><small>${p.unit}</small></label>` : ''}</div>`)}</div>${can ? h`<p class="mute">عددی را بنویسید که واقعاً در انبار است، حتی جنسی که برای سفارش‌ها کنار گذاشته شده. سهم سفارش‌ها خودکار کم می‌شود.</p><div class="stick">${submit('ثبت موجودی')}</div>` : ''}</form>
    ${can ? stockLists() : ''}`;
  },

  promos() {
    const st = (r) => (!r.active ? ['غیرفعال', 'bad'] : r.ends && r.ends < today() ? ['تمام شده', 'bad'] : r.starts && r.starts > today() ? ['شروع نشده', 'wait'] : ['فعال', 'good']);
    return h`${head('قیمت ویژه و هدیه', 'موقع ثبت سفارش خودکار حساب می‌شود.', h`<button class="btn pri" data-do="promoForm">${icon('plus')}طرح جدید</button>`)}
    <form class="card cashf" data-form="cash">${field('cash_discount', 'تخفیف پرداخت نقدی (درصد)', S.cash, h`data-num inputmode="decimal" autocomplete="off"`)}${submit('ذخیره')}<p class="mute">برای سفارش‌هایی که روش پرداختشان «نقد» است خودکار حساب می‌شود.</p></form>
    ${S.promos.length ? h`<div class="lgrid">${S.promos.map((r) => { const p = S.products.find((x) => x.id === r.product_id); return h`<button class="item" data-do="promoForm" data-id="${r.id}">${icon(r.type === 'gift' ? 'gift' : 'promo')}<span class="grow"><b>${p?.name}</b><span style="white-space:normal">${promoText(r)}</span><span>${r.customer_kind ? `فقط ${r.customer_kind}` : 'همه مشتریان'}${r.ends ? ` · تا ${fdate(r.ends)}` : ''}</span></span>${tag(st(r))}</button>`; })}</div>` : h`<div class="card">${empty('promo', 'هنوز طرحی ندارید. مثلاً «هر ۱۰ بسته، ۱ بسته هدیه» یا قیمت جدا برای عمده‌فروش.')}</div>`}`;
  },

  shops() {
    return h`${head('فروشگاه‌ها', 'مشتری‌هایی که حساب خرید دارند. با کلید خرید وارد می‌شوند.', is(KEYS) ? h`<a class="btn pri" href="#/keys">${icon('key')}ساخت کلید</a>` : '')}
    ${S.data.length ? h`<div class="lgrid">${S.data.map((s) => h`<div class="card stack"><div class="row"><span class="grow"><b>${s.shop}</b>${s.id > S.shopSeen ? h` <span class="tag on">تازه</span>` : ''}</span>${tag(s.status === 'disabled' ? ['غیرفعال', 'bad'] : ['فعال', 'good'])}</div>
      <dl class="kv"><dt>صاحب فروشگاه</dt><dd>${s.owner}</dd><dt>تلفن</dt><dd><a href="tel:${s.phone}"><bdi>${s.phone.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d])}</bdi></a></dd><dt>نشانی</dt><dd>${[s.area, s.address].filter(Boolean).join('، ')}</dd>${s.ckind || s.kind ? h`<dt>نوع فروشگاه</dt><dd>${s.ckind || s.kind}</dd>` : ''}<dt>اولین ورود</dt><dd>${fdt(s.created_at)}</dd><dt>ورود با</dt><dd>${s.keyed ? 'کلید' : 'شماره و رمز'}</dd></dl>${s.lat ? h`<button class="btn sm" data-do="nav" data-id="${s.customer_id}">${icon('route')}مسیریابی روی نقشه</button>` : ''}${s.status === 'active' ? h`<p>مشتری: ${s.customer} · همکار مسئول: ${s.visitor} · ${num(s.orders)} سفارش آنلاین</p>` : ''}${is(ADMIN) && s.status === 'active' && s.kind === 'عمده‌فروش' && !s.ckind ? h`<p class="mute">خودش را عمده‌فروش معرفی کرده. برای قیمت ویژه عمده، از «ویرایش» تأیید کنید.</p>` : ''}${is(ADMIN) && s.status === 'active' && twin(s) ? h`<p class="mute">شماره‌اش با مشتری «${twin(s).shop}» یکی است. اگر همان است، از «ویرایش» وصلش کنید.</p>` : ''}
      ${is(ADMIN) ? h`<div class="df">${s.status === 'active' ? h`<button class="btn sm" data-do="shopForm" data-id="${s.id}">ویرایش</button>${is(APPROVE) ? h`<button class="btn sm" data-do="shopCode" data-id="${s.id}">${icon('key')}کلید تازه</button>` : ''}` : h`<button class="btn sm pri" data-do="shopForm" data-id="${s.id}">فعال کردن دوباره</button>`}${s.status !== 'disabled' ? h`<button class="btn sm" data-do="shopOff" data-id="${s.id}">غیرفعال کردن</button>` : ''}</div>` : ''}</div>`)}</div>` : h`<div class="card">${empty('shop', 'هنوز فروشگاهی وارد نشده. مشتری با اولین کلیدی که بگیرد اینجا می‌آید.')}</div>`}`;
  },

  docs() {
    const q = norm(S.q), l = S.data.docs.filter((d) => (!S.dk || d.kind === S.dk) && (!q || norm(`${d.number} ${d.order_id} ${d.shop} ${d.owner}`).includes(q)));
    return h`${head('حواله و فاکتور', 'برای سفارش‌هایی که مدیر فروش تأیید کرده است.')}
    <section class="card stack"><h2>منتظر صدور</h2>${S.data.waiting.length ? h`<div class="list">${S.data.waiting.map((o) => h`<div class="item wrapit"><span class="grow"><b>${o.shop}${o.source === 'staff' ? h` <span class="tag on">پرسنل</span>` : ''}</b><span>سفارش ${num(o.id)} · ${fdt(o.created_at)} · ${num(o.total)} تومان</span></span><span class="df">${issueBtns(o.id, o.has || '', o.source)}<button class="btn sm" data-do="order" data-id="${o.id}">سفارش</button></span></div>`)}</div>` : empty('check', 'همه سفارش‌های تأییدشده حواله و فاکتور دارند.')}</section>
    <section class="stack" style="margin-top:18px"><h2>صادرشده</h2><div class="search">${icon('search')}<input id="q" type="search" data-search value="${S.q}" placeholder="شماره سند، سفارش یا فروشگاه" aria-label="جستجو"></div>
    <div class="chips">${[['', 'همه'], ['invoice', 'فاکتورها'], ['waybill', 'حواله‌ها']].map(([k, t]) => h`<button class="chip" data-do="docKind" data-k="${k}" aria-pressed="${(S.dk || '') === k}">${t}</button>`)}</div>
    ${l.length ? h`<div class="lgrid">${l.map((d) => h`<button class="item" data-do="docOpen" data-id="${d.id}"><span class="grow"><b>${d.kind === 'invoice' ? 'فاکتور' : 'حواله'} ${num(d.number)}</b><span>${d.shop} · سفارش ${num(d.order_id)} · ${fdt(d.created_at)}</span></span>${d.void ? tag(['باطل', 'bad']) : d.kind === 'invoice' ? h`<b>${money(d.total)}</b>` : ''}</button>`)}</div>` : h`<div class="card">${empty('print', 'سندی با این مشخصات نیست.')}</div>`}</section>`;
  },
  users() {
    return h`${head('کاربران', 'هر همکار با کد خودش وارد می‌شود. کد تا وقتی کد تازه نسازید کار می‌کند.', h`<button class="btn pri" data-do="userNew">${icon('key')}کد برای همکار جدید</button>`)}<div class="lgrid">${S.data.map((u) => h`<div class="card stack"><div class="row"><span class="grow"><b>${uname(u)}</b><br><span class="mute">${u.trial ? `دسترسی آزمایشی ${num(u.trial)} دقیقه‌ای` : ROLE[u.role]}${u.phone.startsWith('key:') ? '' : h` · <bdi>${u.phone.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d])}</bdi>`}</span></span>${tag({ pending: ['منتظر تأیید', 'wait'], active: ['فعال', 'good'], disabled: ['غیرفعال', 'bad'], invited: ['هنوز وارد نشده', ''] }[u.status])}</div>
    <div class="df">${u.status === 'pending' ? h`<button class="btn sm pri" data-do="userOk" data-id="${u.id}">تأیید</button>` : ''}<button class="btn sm" data-do="userForm" data-id="${u.id}">ویرایش</button><button class="btn sm" data-do="userCode" data-id="${u.id}">${icon('key')}کد تازه</button></div></div>`)}</div>`;
  },

  me() {
    return h`${head(uname(S.me), ROLE[S.me.role])}<div class="two"><section class="card stack"><h2>ورود با کد</h2><p>با کد خودتان وارد می‌شوید و بعد از خروج هم همان کد کار می‌کند. کد را به کسی ندهید. اگر گم شد یا کسی آن را دید، از مدیر کد تازه بگیرید.</p></section>
    <section class="card stack">${noteBox()}${guideBox()}${installBox()}<h2>کار بدون اینترنت</h2><p>سفارش، ویزیت و دریافتی بدون اینترنت هم ثبت می‌شود و با وصل شدن دوباره خودکار ارسال می‌شود.</p><button class="btn" data-do="logout">${icon('out')}خروج از حساب</button></section>${HOSTS.includes(location.host) ? h`<section class="card stack"><h2>آدرس پشتیبان</h2><p>اگر آدرس اصلی باز نشد، همین سامانه با همین اطلاعات و همین کد در این آدرس هم هست:</p><p class="ltr"><b><bdi>${HOSTS[1]}</bdi></b></p><p class="mute">برنامه ویندوز و اندروید خودش آدرس را عوض می‌کند.</p>${is(ADMIN) ? h`<div data-safe></div>` : ''}</section>` : ''}</div>`;
  },
};
const bal = (b) => (b > 0 ? h`<span class="tag wait">بدهکار <bdi>${num(b)}</bdi></span>` : b < 0 ? h`<span class="tag go">بستانکار <bdi>${num(-b)}</bdi></span>` : h`<span class="tag">تسویه</span>`);
const visitItem = (v) => h`<div class="item"><span class="grow"><b>${v.shop || v.uname}</b><span>${fdt(v.created_at)}${v.shop ? ` · ${v.uname}` : ''}</span>${v.note ? h`<span style="white-space:normal">${v.note}</span>` : ''}${v.next_date ? h`<span>پیگیری: ${fdate(v.next_date)}</span>` : ''}</span><span class="tag ${{ 'سفارش داد': 'good', 'پیگیری لازم': 'wait' }[v.result] || ''}">${v.result}</span>${v.lat ? h`<a class="ic" target="_blank" rel="noopener noreferrer" href="https://maps.google.com/?q=${v.lat},${v.lng}" aria-label="محل روی نقشه">${icon('pin')}</a>` : ''}</div>`;
const dayNo = () => (new Date(today() + 'T00:00:00Z').getUTCDay() + 1) % 7; // 0 = Saturday
const stopsOf = (v, d) => S.stops.filter((s) => s.visitor_id === v && s.day === d).flatMap((s) => S.customers.find((c) => c.id === s.customer_id) || []);
const myStops = () => S.stops.filter((s) => s.visitor_id === S.me.id && s.day === dayNo());
const drawRoute = () => { const el = $('#routemap'); if (!el) return; const now = S.rd === dayNo(), all = stopsOf(S.rv, S.rd).map((c, i) => ({ ...c, no: i + 1, done: now && !!isVisited(S.rv, c.id) })).filter((c) => c.lat), n = now && all.find((c) => !c.done); if (n) n.next = true; stopsMap('route', el, all, (c) => navTo(c.id)); };
function navTo(id) {
  const c = S.customers.find((x) => x.id === +id); if (!c?.lat) return toast('موقعیت این مشتری ثبت نشده.', 'bad');
  sheet(c.shop, h`${goView(c)}<div class="df">${c.phone ? h`<a class="btn" href="tel:${latin(c.phone)}">${icon('phone')}تماس</a>` : ''}${is(SELL) ? h`<button class="btn" data-do="visitForm" data-id="${c.id}">ثبت ویزیت</button><button class="btn" data-do="custOrder" data-id="${c.id}">سفارش</button>` : ''}<button class="btn" data-do="placeSet" data-id="${c.id}">اصلاح موقعیت</button></div>`);
  goMount($('#sheet'), c);
}
const isVisited = (v, c) => S.visited.find((x) => x.user_id === v && x.customer_id === c)?.result || (v === S.me.id && queue().some((x) => +x.body.customer_id === c && ['/visits', '/orders'].includes(x.path)) ? 'منتظر ارسال' : '');
const daysLeft = (d) => Math.round((Date.parse(d) - Date.parse(today())) / 864e5);
const expTag = (b) => { const n = daysLeft(b.expires); return n < 0 ? tag(['منقضی شده', 'bad']) : tag([n ? `${num(n)} روز مانده` : 'امروز منقضی می‌شود', n <= 10 ? 'wait' : 'good']); };
const batchOpts = (pid) => [h`<option value="">نامشخص</option>`, ...S.batches.filter((b) => b.product_id === +pid).map((b) => h`<option value="${b.id}">سری ${b.code}، انقضا ${fday(b.expires)}</option>`)];
const retRow = () => { const p = S.products[0]; return h`<fieldset class="rl card stack"><div class="g2"><label class="f"><span>محصول</span><select data-k="product_id">${S.products.map((x) => h`<option value="${x.id}">${x.name} (${x.unit})</option>`)}</select></label><label class="f"><span>مقدار</span><input data-k="qty" inputmode="decimal" autocomplete="off"></label><label class="f"><span>علت</span><select data-k="reason">${REASONS.map((x) => h`<option>${x}</option>`)}</select></label><label class="f"><span>شماره سری روی بسته</span><select data-k="batch_id">${batchOpts(p?.id)}</select></label></div><div class="row"><label class="row grow"><input type="checkbox" data-k="sellable" class="ck"> سالم است و به انبار برمی‌گردد</label><button type="button" class="ic" data-do="retDel" aria-label="حذف این ردیف">${icon('trash')}</button></div></fieldset>`; };
async function openReturn(id) {
  const r = await api('/returns/' + id), ed = r.status === 'pending' && is(ADMIN);
  sheet(`مرجوعی ${num(r.id)}`, h`<div class="row wrap">${tag(RST[r.status])}${r.status_note ? h`<span class="mute">${r.status_note}</span>` : ''}</div><dl class="kv"><dt>مشتری</dt><dd>${r.shop}</dd><dt>ثبت‌کننده</dt><dd>${r.uname}، ${fdt(r.created_at)}</dd>${r.note ? h`<dt>توضیحات</dt><dd>${r.note}</dd>` : ''}</dl>
  <form class="stack" data-form="retOk" data-id="${r.id}">${r.items.map((i) => h`<fieldset class="rl card stack" data-id="${i.id}"><div class="row wrap"><b class="grow">${i.name}</b><b>${num(i.qty)} ${i.unit}</b></div><p class="mute">${i.reason}${i.code ? ` · سری ${i.code}، انقضا ${fdate(i.expires)}` : ' · سری نامشخص'}</p>${i.returned > i.bought ? h`<p class="formerr">کل خرید ثبت‌شده این مشتری ${num(i.bought)} ${i.unit} است، ولی مرجوعی‌اش به ${num(i.returned)} می‌رسد.</p>` : ''}
    ${ed ? h`<label class="f"><span>قیمت هر ${i.unit} (تومان)</span><input data-k="price" data-money inputmode="numeric" value="${num(i.price)}"></label><label class="row"><input type="checkbox" class="ck" data-k="sellable" ${i.sellable ? 'checked' : ''}> سالم است و به انبار برمی‌گردد</label>` : h`<div class="row wrap"><span class="grow">${i.price ? money(i.price) : 'بدون قیمت'}</span><span class="tag">${i.sellable ? 'برگشت به انبار' : 'ضایعات'}</span></div>`}</fieldset>`)}
    ${ed ? h`<p class="mute">مبلغ از بدهی مشتری کم می‌شود و این کار برگشت ندارد.</p>${submit('تأیید مرجوعی')}<button type="button" class="btn" data-do="retNo" data-id="${r.id}">رد مرجوعی</button>` : h`<div class="sum"><div class="tot"><span>مبلغ مرجوعی</span><span>${money(r.total)}</span></div></div>`}</form>`, 'lg');
}
function routeSheet() {
  const areas = [...new Set(S.customers.map((c) => c.area).filter(Boolean))].sort(), l = S.re.map((id) => S.customers.find((c) => c.id === id)).filter(Boolean);
  const on = l.filter((c) => c.lat).map((c) => ({ ...c, no: l.indexOf(c) + 1 })), off = S.customers.filter((c) => c.lat && !S.re.includes(c.id)), lost = S.customers.filter((c) => !c.lat).length;
  sheet(`مسیر ${DAYS[S.rd]}، ${uname(S.users.find((u) => u.id === S.rv))}`, h`${on.length + off.length ? h`<p class="mute">روی نقشه به ترتیب رفتن، روی فروشگاه‌ها بزنید. با زدن دوباره حذف می‌شوند.</p><div id="editmap" class="map"></div>` : h`<p class="formerr">هنوز موقعیت هیچ مشتری‌ای ثبت نشده، برای همین نقشه خالی است. از صفحه هر مشتری «ثبت موقعیت» را بزنید.</p>`}${lost && on.length + off.length ? h`<p class="mute">${num(lost)} مشتری موقعیت ندارد و روی نقشه نیست. از «افزودن مشتری» اضافه کنید.</p>` : ''}
  <div class="df"><button class="btn" data-do="reAdd">${icon('plus')}افزودن مشتری</button><button class="btn" data-do="reNear" ${on.length > 2 ? '' : 'disabled'}>${icon('sort')}ترتیب نزدیک‌ترین‌ها</button></div>
  ${areas.length ? h`<label class="f"><span>افزودن همه مشتریان یک منطقه</span><select data-area><option value="">انتخاب منطقه</option>${areas.map((a) => h`<option>${a}</option>`)}</select></label>` : ''}
  ${l.length ? h`<div class="list">${l.map((c, i) => h`<div class="item"><b>${num(i + 1)}</b><span class="grow"><b>${c.shop}</b><span>${c.area || 'منطقه ثبت نشده'}${c.lat ? '' : ' · بدون موقعیت'}</span></span><button class="ic" data-do="reUp" data-i="${i}" aria-label="بالاتر" ${i ? '' : 'disabled'}>${icon('up')}</button><button class="ic" data-do="reDel" data-i="${i}" aria-label="حذف ${c.shop}">${icon('x')}</button></div>`)}</div>` : empty('route', 'مشتری‌های این روز را اضافه کنید.')}<button class="btn pri stick" data-do="reSave">ذخیره مسیر</button>`, 'lg');
  if ($('#editmap')) stopsMap('edit', $('#editmap'), [...on, ...off], (c) => { const i = S.re.indexOf(c.id); if (i < 0) S.re.push(c.id); else S.re.splice(i, 1); routeSheet(); });
}
// The sales managers: the only ones who approve orders and get private messages (listed even before their first sign-in).
const bosses = () => S.users.filter((u) => u.role === 'sales_manager' && u.status !== 'disabled' && u.id !== S.me.id);
const REQ = /^درخواست تأیید سفارش ([\d۰-۹٬,]+)/;
const dm = (id) => `dm:${Math.min(id, S.me.id)}-${Math.max(id, S.me.id)}`;

function cartView() {
  const c = S.cart, l = cartLines(), sub = cartSum(), cu = S.customers.find((x) => x.id === c.customer_id), tot = Math.round(sub * (1 - (+latin(c.discount) || 0) / 100));
  return h`<form class="stack" data-form="order"><h2>سبد سفارش</h2>${custBtn(cu, 'cartCust')}${cu?.credit_limit && cu.balance + tot > cu.credit_limit ? h`<p class="formerr">با این سفارش، بدهی مشتری از سقف اعتبارش بیشتر می‌شود.</p>` : ''}
  ${l.length ? h`<div>${l.map((x) => h`<div class="line"><span>${x.p.name}<br>${x.q ? h`<small>${num(x.q)} ${x.p.unit}${x.price < x.base ? h` × ${num(x.price)} <s>${num(x.base)}</s>` : ''}</small>` : ''}${x.gift ? h`<span class="tag good">${num(x.gift)} ${x.p.unit} هدیه</span>` : ''}${over(x.p, x.q + x.gift)}</span><span class="row">${x.v ? money(x.v) : x.q ? h`<small>بدون قیمت</small>` : ''}${x.q ? h`<button type="button" class="ic" data-do="rm" data-id="${x.p.id}" aria-label="حذف ${x.p.name}">${icon('trash')}</button>` : ''}</span></div>`)}</div>` : h`<p class="mute">هنوز محصولی انتخاب نشده.</p>`}
  ${select('pay_method', 'روش پرداخت', PAY, c.pay_method)}${field('discount', 'تخفیف (درصد)', c.discount, h`data-num inputmode="decimal" autocomplete="off"`)}${dateField('request_date', 'تاریخ درخواست مشتری', c.request_date || today())}<div class="sendday">${dateField('delivery_date', 'تاریخ ارسال', c.delivery_date)}<div class="chips">${[['امروز', 0], ['فردا', 1], ['پس‌فردا', 2]].map(([x, n]) => h`<button type="button" class="chip" data-do="sendDay" data-n="${n}" aria-pressed="${c.delivery_date === dayPlus(n)}">${x}</button>`)}</div></div>${area('note', 'توضیحات', c.note)}
  <div class="sum"><div><span>جمع</span><span>${money(sub)}</span></div><div class="tot"><span>قابل پرداخت</span><span data-total>${money(tot)}</span></div></div>${submit(c.id ? 'ذخیره تغییرات' : 'ثبت سفارش')}</form>`;
}
const drawCart = () => { render(); if ($('#sheet').open) sheet('سبد سفارش', cartView()); };
const syncCart = (f) => { if (!f) return; for (const k of ['pay_method', 'discount', 'note']) if (f.elements[k]) S.cart[k] = latin(f.elements[k].value); try { const d = read(f); S.cart.delivery_date = d.delivery_date; S.cart.request_date = d.request_date === today() ? '' : d.request_date; } catch { /* date half chosen */ } saveCart(); };
const openCart = () => ($('#sheet').open ? $('#sheet [data-form=order]') : $('.cart [data-form=order]'));

function invoice(o) {
  return h`<div class="inv"><header><div><h2>پیش‌فاکتور فروش</h2><p>شماره ${num(o.id)} · ${fdate(o.created_at)}</p></div><img src="/img/logo.webp" alt="میران"></header>
  <dl class="kv"><dt>${o.source === 'staff' ? 'خریدار' : 'مشتری'}</dt><dd>${o.shop}${o.owner ? ` (${o.owner})` : ''}</dd>${o.cphone ? h`<dt>تلفن</dt><dd><bdi>${o.cphone}</bdi></dd>` : ''}${o.address ? h`<dt>نشانی</dt><dd>${o.address}</dd>` : ''}${o.uname && o.source !== 'staff' ? h`<dt>ویزیتور</dt><dd>${o.uname}</dd>` : ''}<dt>پرداخت</dt><dd>${o.pay_method}</dd>${o.request_date ? h`<dt>تاریخ درخواست</dt><dd>${fdate(o.request_date)}</dd>` : ''}${o.delivery_date ? h`<dt>تاریخ ارسال</dt><dd>${fdate(o.delivery_date)}</dd>` : ''}${o.note ? h`<dt>توضیحات</dt><dd>${o.note}</dd>` : ''}</dl>
  <div class="tw"><table><thead><tr><th>محصول</th><th>مقدار</th><th>قیمت واحد</th><th>جمع</th></tr></thead><tbody>${o.items.map((i) => h`${i.qty ? h`<tr><td>${i.name}</td><td>${num(i.qty)} ${i.unit}</td><td>${i.price ? num(i.price) : 'ثبت نشده'}</td><td>${num(Math.round(i.qty * i.price))}</td></tr>` : ''}${i.gift ? h`<tr><td>${i.name} (اشانتیون)</td><td>${num(i.gift)} ${i.unit}</td><td>هدیه</td><td>${num(0)}</td></tr>` : ''}`)}</tbody></table></div>
  <div class="sum"><div><span>جمع</span><span>${money(o.subtotal)}</span></div>${o.discount ? h`<div><span>تخفیف ${num(o.discount)}٪</span><span>${money(o.subtotal - o.total)}</span></div>` : ''}<div class="tot"><span>قابل پرداخت</span><span>${money(o.total)}</span></div></div></div>`;
}
let cur = null;
const debtCard = () => { const l = S.customers.filter((c) => c.balance > 0).sort((a, b) => b.balance - a.balance).slice(0, 6); return h`<section class="card"><h2>بیشترین بدهی‌ها</h2>${l.length ? h`<div class="list">${l.map((c) => h`<button class="item" data-do="customer" data-id="${c.id}"><b class="grow">${c.shop}</b>${bal(c.balance)}</button>`)}</div>` : empty('money', 'هیچ مشتری‌ای بدهی ندارد.')}</section>`; };
const issueBtns = (id, has, src) => (has ? ['waybill', 'invoice'].filter((k) => !has.includes(k)) : ['both']).map((k) => h`<button class="btn sm pri" data-do="docIssue" data-id="${id}" data-k="${k}" ${src === 'staff' ? h`data-staff="1"` : ''}>صدور ${{ both: 'حواله و فاکتور', invoice: 'فاکتور', waybill: 'حواله' }[k]}</button>`);
const docBtns = (l) => l.map((d) => h`<button class="btn" data-do="docOpen" data-id="${d.id}">${icon('print')}${d.kind === 'invoice' ? 'فاکتور' : 'حواله'} ${num(d.number)}</button>`);
let curDocs = [];
/** Shows one document, or the delivery order (signed by the driver) together with the invoice (handed to the driver). */
function showDoc(...l) {
  curDocs = l; const w = !shopMode() && is(ISSUE) && l.find((d) => d.kind === 'waybill' && !d.void);
  sheet(l.length > 1 ? `حواله و فاکتور سفارش ${num(l[0].order_id)}` : `${DOC[l[0].kind]} ${num(l[0].number)}`, h`<div class="df"><button class="btn pri" data-do="docPrint">${icon('print')}${l.length > 1 ? 'چاپ هر دو' : 'چاپ یا ذخیره PDF'}</button>${w ? h`<button class="btn" data-do="docIssue" data-id="${w.order_id}" data-k="waybill" data-edit="1" ${w.data.staff ? h`data-staff="1"` : ''}>${icon('edit')}${w.data.staff ? 'توضیحات' : 'راننده و توضیحات'}</button>` : ''}</div>${l.map(docView)}`, 'lg');
}
async function printOut(html) { $('#print').innerHTML = html; await Promise.all($$('#print img').map((i) => i.decode().catch(() => {}))); globalThis.MiranApp ? MiranApp.print() : print(); }
async function openOrder(id) {
  const o = cur = await api('/orders/' + id), b = (s, t, cls = '') => h`<button class="btn ${cls}" data-do="ordStatus" data-id="${o.id}" data-s="${s}">${t}</button>`, own = o.user_id === S.me.id;
  sheet(`سفارش ${num(o.id)}`, h`<div class="row wrap">${tag(ST[o.status])}${o.source ? h`<span class="tag on">${o.source === 'staff' ? 'خرید پرسنل' : 'سفارش آنلاین فروشگاه'}</span>` : ''}${o.status_note ? h`<span class="mute">${o.status_note}</span>` : ''}${o.dname ? h`<span class="mute">راننده: ${o.dname}</span>` : ''}</div>${is(APPROVE) && o.status === 'submitted' && o.credit_limit && o.balance + o.total > o.credit_limit ? h`<p class="formerr">با تأیید این سفارش، بدهی مشتری از سقف اعتبار (${num(o.credit_limit)} تومان) بیشتر می‌شود.</p>` : ''}<section class="card who2">${icon('shop')}<div class="grow"><b>${o.shop}</b><p>${[o.owner && `صاحب: ${o.owner}`, [o.area, o.address].filter(Boolean).join('، ') || (o.source === 'staff' ? 'تحویل در کارخانه' : 'نشانی ثبت نشده')].filter(Boolean).map((x) => h`<span>${x}</span>`)}</p></div>${o.cphone ? h`<a class="ic" href="tel:${latin(o.cphone)}" aria-label="تماس با ${o.shop}">${icon('phone')}</a>` : ''}</section>${invoice(o)}${o.batches.length ? h`<div><h3>سری‌های ارسالی</h3>${o.batches.map((b) => h`<div class="line"><span>${o.items.find((i) => i.product_id === b.product_id)?.name}<br><small>سری ${b.code} · انقضا ${fdate(b.expires)}</small></span><b>${num(b.qty)}</b></div>`)}</div>` : ''}
  ${o.status === 'submitted' && !is(APPROVE) ? h`<p class="mute">تأیید این سفارش با مدیر فروش است${bosses().length ? `: ${bosses().map(uname).join('، ')}` : ''}.</p>` : ''}${o.docs.length || (is(ISSUE) && ['approved', 'shipped', 'delivered'].includes(o.status)) ? h`<div class="df">${docBtns(o.docs)}${is(ISSUE) && o.docs.length > 1 ? h`<button class="btn pri" data-do="docOpen" data-id="${o.docs.map((d) => d.id).join()}">${icon('print')}چاپ هر دو</button>` : ''}${is(ISSUE) && ['approved', 'shipped', 'delivered'].includes(o.status) ? issueBtns(o.id, o.docs.map((d) => d.kind).join(), o.source) : ''}</div>` : ''}<div class="df">${o.status === 'submitted' && is(APPROVE) ? [b('approved', 'تأیید سفارش', 'pri'), b('rejected', 'رد سفارش')] : ''}${o.status === 'submitted' && !is(APPROVE) && bosses().length ? h`<button class="btn pri" data-do="askOk">${icon('send')}درخواست تأیید</button>` : ''}${o.status === 'approved' && is(OFFICE) ? (o.source === 'staff' ? b('delivered', 'تحویل خریدار شد', 'navy') : b('shipped', 'ارسال شد', 'navy')) : ''}${o.status === 'shipped' && is(OFFICE) ? b('delivered', 'تحویل شد', 'navy') : ''}
  ${o.status === 'submitted' && (own || is(ADMIN)) ? h`<button class="btn" data-do="ordEdit">${icon('edit')}ویرایش</button>` : ''}<button class="btn" data-do="ordPrint">${icon('print')}چاپ</button>${o.lat && !is(ISSUE) ? h`<button class="btn" data-do="nav" data-id="${o.customer_id}">${icon('route')}مسیریابی</button>` : ''}${(o.status === 'submitted' && own) || (is(ADMIN) && ['approved', 'shipped'].includes(o.status)) ? b('cancelled', 'لغو سفارش') : ''}</div>`, 'lg');
}
async function openCustomer(id) {
  const c = await api('/customers/' + id); S.cust = c;
  sheet(c.shop, h`<div class="row wrap">${bal(c.balance)}${c.kind ? h`<span class="tag">${c.kind}</span>` : ''}</div><dl class="kv">${[['صاحب', c.owner], ['تلفن', c.phone && h`<a href="tel:${latin(c.phone)}"><bdi>${c.phone}</bdi></a>`], ['منطقه', c.area], ['نشانی', c.address], ['سقف اعتبار', c.credit_limit ? money(c.credit_limit) : ''], ['یادداشت', c.note]].filter((x) => x[1]).map(([a, b]) => h`<dt>${a}</dt><dd>${b}</dd>`)}</dl>
  <div class="df">${is(SELL) ? h`<button class="btn pri" data-do="custOrder" data-id="${c.id}">سفارش جدید</button><button class="btn" data-do="visitForm" data-id="${c.id}">ثبت ویزیت</button>` : ''}<button class="btn" data-do="payForm" data-id="${c.id}">ثبت دریافتی</button>${is(ISSUE) ? '' : h`<button class="btn" data-do="retForm" data-id="${c.id}">ثبت مرجوعی</button><button class="btn" data-do="custForm" data-id="${c.id}">ویرایش</button>${mayDrop(c) && ![c.orders, c.payments, c.returns, c.visits].some((x) => x.length) ? h`<button class="btn" data-do="custDrop" data-id="${c.id}">${icon('trash')}پاک کردن</button>` : ''}${c.lat ? h`<button class="btn" data-do="nav" data-id="${c.id}">${icon('route')}مسیریابی</button>` : h`<button class="btn" data-do="placeSet" data-id="${c.id}">${icon('pin')}ثبت موقعیت</button>`}`}</div>
  <h3>سفارش‌ها</h3>${c.orders.length ? h`<div class="list">${c.orders.map(orderItem)}</div>` : h`<p class="mute">سفارشی ندارد.</p>`}<h3>دریافتی‌ها</h3>${c.payments.length ? h`<div class="list">${c.payments.map((p) => h`<div class="item"><span class="grow"><b>${money(p.amount)}</b><span>${p.method} · ${fday(p.created_at)}</span></span>${tag(PST[p.status])}</div>`)}</div>` : h`<p class="mute">دریافتی ندارد.</p>`}${c.returns.length ? h`<h3>مرجوعی‌ها</h3><div class="list">${c.returns.map((r) => h`<div class="item"><span class="grow"><b>${money(r.total)}</b><span>${fday(r.created_at)} · ${r.uname}</span></span>${tag(RST[r.status])}</div>`)}</div>` : ''}${is(ISSUE) ? '' : h`<h3>ویزیت‌ها</h3>${c.visits.length ? h`<div class="list">${c.visits.map(visitItem)}</div>` : h`<p class="mute">ویزیتی ندارد.</p>`}`}`, 'lg');
}

// ---------- chat ----------
let chatT, chatLast = 0, pollT;
const EMOJI = [['صورتک‌ها', '😀 😃 😄 😁 😆 😅 😂 🤣 😊 🙂 😉 😍 🥰 😘 😋 😎 🤩 🥳 🤗 🤔 🤨 😐 😏 😴 😢 😭 😤 😡 🤯 😱 😳 🥺 😬 🙄 🤒 🤦‍♂️ 🤦‍♀️ 🤷‍♂️ 🤷‍♀️'], ['دست و دل', '👍 👎 👌 ✌️ 🤞 🤝 🙏 👏 🙌 💪 👋 👈 👉 👆 👇 ✍️ ❤️ 🧡 💛 💚 💙 💔 🌹 🌸'], ['کار و محصول', '🍔 🌭 🥩 🥓 🍖 🧀 🥪 🍕 🛒 📦 🚚 🚗 🏭 🏪 📍 🗺️ 📞 📱 📷 🧾 📝 📋 📊 📈 📉 💰 💵 💳 ⏰ 📅 ❄️ ☕'], ['نشانه‌ها', '✅ ❌ ❗ ❓ ⚠️ 🔴 🟡 🟢 🔔 🔥 ⭐ 🎉 🎁 🏆 💯 🚫 ♻️ ⏳']].map(([t, l]) => [t, l.split(' ')]);
// A message made only of one to three emoji is shown large.
const onlyEmoji = (s) => /^(?:\p{Extended_Pictographic}[\u{1F3FB}-\u{1F3FF}\uFE0F]?(?:\u200D\p{Extended_Pictographic}\uFE0F?|\u200D[♂♀]\uFE0F?)*\s*){1,3}$/u.test(s);
const quote = (name, body) => h`<b>${name}</b><span>${body}</span>`;
const replyBar = () => (S.reply?.ch === S.arg ? h`<div class="replying">${icon('reply')}<div class="q">${quote('پاسخ به ' + S.reply.name, S.reply.body)}</div><button class="ic" data-do="replyOff" aria-label="لغو پاسخ">${icon('x')}</button></div>` : '');
const setReply = (x) => { S.reply = x; const b = $('#replybar'); if (b) b.innerHTML = replyBar(); };
function emojiPanel(on) {
  const p = $('#emoji'), b = $('[data-do=emojiOpen]'); if (!p) return;
  if (on) { const last = store.get('emoji') || []; p.innerHTML = h`${[...(last.length ? [['اخیر', last]] : []), ...EMOJI].map(([t, l]) => h`<h3>${t}</h3><div>${l.map((x) => h`<button type="button" data-do="emoji" data-e="${x}">${x}</button>`)}</div>`)}`; p.scrollTop = 0; }
  p.hidden = !on; b.setAttribute('aria-expanded', on); if (on) attPanel(false); const m = $('.msgs'); if (on && m) m.scrollTop = m.scrollHeight;
}
function attPanel(on) { const p = $('#attach'); if (!p) return; p.hidden = !on; $('[data-do=attOpen]').setAttribute('aria-expanded', on); if (on) emojiPanel(false); }

// ---------- files in messages ----------
const FILE_MAX = 10 * 1024 * 1024, FILE_PART = 675000, RUNNABLE = /\.(exe|msi|msix|bat|cmd|com|scr|pif|cpl|js|jse|vbs|vbe|wsf|hta|ps1|jar|apk|lnk|reg|url|sh|app|dmg|iso)$/i;
const fsize = (n) => (n < 1048576 ? `${num(Math.max(1, Math.round(n / 1024)))} کیلوبایت` : `${num(Math.round(n / 104857.6) / 10)} مگابایت`);
const ext = (n) => (/\.([A-Za-z0-9]{1,5})$/.exec(n)?.[1] || 'file').toUpperCase();
const atts = () => (S.att && S.att.ch === S.arg ? S.att.l : []);
const attBar = () => (atts().length ? h`<div class="atts">${atts().map((x) => h`<div class="att" data-a="${x.key}">${x.url ? h`<img src="${x.url}" alt="">` : icon('file')}<span><bdi>${x.name}</bdi><small>${fsize(x.blob.size)}</small></span><button type="button" class="ic" data-do="attOff" data-a="${x.key}" aria-label="برداشتن ${x.name}">${icon('x')}</button><i></i></div>`)}</div>` : '');
const drawAtts = () => { const b = $('#attbar'); if (b) b.innerHTML = attBar(); };
/** Photos are made smaller so they go fast on a weak connection; what cannot be read as a photo goes as it is. */
async function photo(file) {
  if (file.type === 'image/gif') { const g = await createImageBitmap(file).catch(() => null); return g ? { blob: file, w: g.width, h: g.height } : { blob: file, w: 0, h: 0 }; }
  const u = URL.createObjectURL(file), i = new Image(); i.src = u;
  try {
    await i.decode(); const k = Math.min(1, 1600 / Math.max(i.naturalWidth, i.naturalHeight)), w = Math.max(1, Math.round(i.naturalWidth * k)), ht = Math.max(1, Math.round(i.naturalHeight * k));
    if (k === 1 && file.size < 4e5 && /png|webp/.test(file.type)) return { blob: file, w, h: ht };
    const c = document.createElement('canvas'); c.width = w; c.height = ht; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, ht); x.drawImage(i, 0, 0, w, ht);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', .82)); if (!blob) throw 0; return { blob, w, h: ht, name: file.name.replace(/\.[^.]*$/, '') + '.jpg' };
  } catch { return { blob: file, w: 0, h: 0 }; } finally { URL.revokeObjectURL(u); }
}
async function addFiles(list, pics) {
  const ch = S.arg; if (!list.length || !ch) return; attPanel(false); if (S.att?.ch !== ch) S.att = { ch, l: [] };
  for (const f of list) {
    if (S.att.l.length >= 10) { toast('هر بار حداکثر ۱۰ فایل.', 'bad'); break; }
    if (RUNNABLE.test(f.name)) { toast(`«${f.name}» فایل برنامه است و فرستاده نمی‌شود.`, 'bad'); continue; }
    const p = pics && f.type.startsWith('image/') ? await photo(f) : { blob: f, w: 0, h: 0 };
    if (!p.blob.size) { toast(`«${f.name}» خالی است.`, 'bad'); continue; }
    if (p.blob.size > FILE_MAX) { toast(`«${f.name}» بزرگ‌تر از ۱۰ مگابایت است.`, 'bad'); continue; }
    if (S.att?.ch !== ch) return; S.att.l.push({ key: uid(), name: p.name || f.name, blob: p.blob, mime: p.blob.type, w: p.w, h: p.h, url: p.w ? URL.createObjectURL(p.blob) : '', sent: 0 });
  }
  drawAtts(); $('.say [name=body]')?.focus();
}
/** Sends one file in parts. After a lost connection the next try goes on from the part that was missing. */
async function upload(x) {
  const bar = (p) => $(`.att[data-a="${x.key}"]`)?.style.setProperty('--p', p); bar(.04);
  if (!x.id) x.id = (await api('/files', { name: x.name, size: x.blob.size, mime: x.mime, w: x.w, h: x.h })).id;
  const n = Math.ceil(x.blob.size / FILE_PART);
  for (; x.sent < n; x.sent++) { await api(`/files/${x.id}/part`, { n: x.sent, data: await b64(x.blob.slice(x.sent * FILE_PART, (x.sent + 1) * FILE_PART)) }); bar((x.sent + 1) / n); }
  return x.id;
}
const got = new Map();
/** The content of a file, put together from its parts and kept while the app is open. */
function getFile(d, on) {
  if (!got.has(d.f)) got.set(d.f, (async () => {
    const l = []; for (let n = 0; n < +d.n; n++) { const r = await fetch(`/api/files/${d.f}/part?n=${n}`).catch(() => { throw new Error('اینترنت وصل نیست.'); }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'فایل گرفته نشد.'); const s = atob(await r.text()), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); l.push(u); on?.((n + 1) / d.n); }
    const blob = new Blob(l, { type: d.t }); return { blob, url: URL.createObjectURL(blob) };
  })().catch((e) => { got.delete(d.f); throw e; }));
  return got.get(d.f);
}
const dropFile = (id) => { got.get(id)?.then((x) => URL.revokeObjectURL(x.url), () => {}); got.delete(id); };
const seen = globalThis.IntersectionObserver && new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) { seen.unobserve(e.target); const b = e.target; getFile(b.dataset).then((x) => { $('img', b).src = x.url; b.classList.add('ok'); }, () => b.classList.add('no')); } }, { rootMargin: '300px' });
const showPhotos = (box) => $$('.ph:not([data-seen])', box).forEach((b) => { b.dataset.seen = 1; seen?.observe(b); });
const fdata = (m) => h`data-f="${m.fid}" data-n="${m.fparts}" data-t="${m.fmime}" data-name="${m.fname}"`;
const fileView = (m) => { if (!m.fid) return ''; if (!m.fw) return h`<button class="fl" data-do="fileGet" ${fdata(m)}><span class="fx">${icon('file')}<small>${ext(m.fname)}</small></span><span><bdi>${m.fname}</bdi><small data-s>${fsize(m.fsize)}</small></span>${icon('down')}</button>`; const w = Math.max(90, Math.round(Math.min(260, m.fw, 320 * m.fw / m.fh))); return h`<button class="ph" data-do="photo" ${fdata(m)} aria-label="دیدن عکس" style="width:min(${w}px,54vw);aspect-ratio:${m.fw}/${m.fh}"><img alt="${m.fname}"></button>`; };
const when = (m) => (m.created_at.slice(0, 10) === new Date().toISOString().slice(0, 10) ? ftime(m.created_at) : fdt(m.created_at));
function bubble(m) {
  const mine = m.user_id === S.me.id;
  const del = mine || (S.arg === 'all' && S.me.role === 'manager');
  return h`<div class="m ${mine ? 'me' : ''} ${del ? 'mdel' : ''}" data-mid="${m.id}"><b>${m.uname}<span class="tag">${ROLE[m.role]}</span></b>${m.qid ? h`<button class="q" data-do="quoteGo" data-id="${m.qid}">${quote(m.qname, m.qbody)}</button>` : ''}${fileView(m)}${m.body ? h`<div class="${onlyEmoji(m.body) ? 'tx big' : 'tx'}">${m.body}</div>` : ''}${REQ.test(m.body) && S.me.role !== 'warehouse' ? h`<button class="btn sm" data-do="order" data-id="${latin(REQ.exec(m.body)[1]).replace(/\D/g, '')}">${icon('orders')}دیدن سفارش</button>` : ''}<span class="mb">${del ? h`<button class="ic rm" data-do="msgDel" aria-label="حذف پیام">${icon('trash')}</button>` : ''}<button class="ic re" data-do="reply" data-name="${m.uname}" aria-label="پاسخ به ${m.uname}">${icon('reply')}</button></span><time>${when(m)}</time></div>`;
}
/** Messages that somebody deleted leave the screen without a trace, also where they were quoted. */
function goneMsgs(ids) {
  for (const id of ids) {
    if (S.reply?.id === id) setReply(null);
    for (const q of $$(`.msgs .q[data-id="${id}"]`)) q.remove();
    const m = $(`.msgs .m[data-mid="${id}"]:not(.bye)`); if (!m) continue; const f = $('[data-f]', m); if (f) dropFile(f.dataset.f);
    m.style.height = m.offsetHeight + 'px'; m.classList.remove('fresh'); void m.offsetWidth; m.classList.add('bye');
    setTimeout(() => { const box = m.parentElement; m.remove(); if (box && !box.children.length) box.innerHTML = h`<p class="mute" data-none>هنوز پیامی نیست. اولین پیام را بفرستید.</p>`; }, 380);
  }
}
const stopChat = () => { clearInterval(chatT); chatT = null; };
function startChat() { stopChat(); if (!S.arg || !$('.msgs')) return; chatLast = 0; pull(); chatT = setInterval(() => document.hidden || pull(), 5000); }
let pulling = false, pullAgain = false;
// New messages come in with a movement: mine rise from the writing field, others slide in from their side, and the words appear one after another.
function arrive(l, first) {
  l.forEach((m, i) => {
    m.style.setProperty('--d', `${i * 45}ms`); m.classList.add('fresh'); const t = first ? null : $('.tx:not(.big)', m), text = t?.textContent;
    if (t && text.length < 300) { let k = 0; t.innerHTML = h`${text.split(/(\s+)/).map((w) => /\S/.test(w) ? h`<span class="wd">${w}</span>` : w)}`; $$('.wd', t).forEach((w) => w.style.setProperty('--w', `${160 + Math.min(k++ * 45, 900)}ms`)); }
    setTimeout(() => { m.classList.remove('fresh'); if (t && $('.wd', t)) t.textContent = text; }, 1700);
  });
}
async function pull() {
  if (pulling) { pullAgain = true; return; } pulling = true; const ch = S.arg, box = $('.msgs');
  try {
    const { rows: l, gone } = await api(`/messages?channel=${ch}&after=${chatLast}&from=${$('.m', box)?.dataset.mid || 0}`); if (S.arg !== ch || !box?.isConnected) return;
    goneMsgs(gone);
    if (!l.length) { if (!chatLast && !box.children.length) box.innerHTML = h`<p class="mute" data-none>هنوز پیامی نیست. اولین پیام را بفرستید.</p>`; return; }
    $('[data-none]', box)?.remove(); const first = !chatLast; chatLast = l.at(-1).id;
    const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 90;
    box.insertAdjacentHTML('beforeend', h`${l.map(bubble)}`); showPhotos(box);
    if (stick || first || l.at(-1).user_id === S.me.id) box.scrollTop = box.scrollHeight;
    arrive([...box.children].slice(-Math.min(l.length, 10)), first);
    if (S.unread[ch]) { delete S.unread[ch]; badges(); }
  } catch { /* the next poll retries */ } finally { pulling = false; if ((pullAgain || S.arg !== ch) && $('.msgs')) { pullAgain = false; pull(); } }
}
function badges() { for (const k of ['chat', 'orders', 'shops']) for (const a of $$(`a[href="#/${k}"]:is(.side a, .tabbar a, #sheet a)`)) { $('.badge', a)?.remove(); a.insertAdjacentHTML('beforeend', badge(k)); } for (const a of $$('.room')) { const n = S.unread[a.hash.split('/')[2]]; $('.badge', a)?.remove(); if (n) a.insertAdjacentHTML('beforeend', h`<span class="badge">${num(n)}</span>`); } }
async function poll() { if (document.hidden || !S.me) return; try { const l = await api('/unread?shops=' + (store.get('shopSeen.' + S.me.id) || 0)), n = Object.fromEntries(l.chat.map((x) => [x.channel, x.n]));
  if (l.last > (S.lastOnline ?? l.last)) toast('سفارش آنلاین تازه از یک فروشگاه رسید.'); S.lastOnline = Math.max(l.last, S.lastOnline || 0);
  const ns = l.shops || { n: 0 }; if (S.lastShop !== undefined && (ns.id || 0) > S.lastShop) toast(`فروشگاه تازه: ${[ns.shop, ns.owner, ns.area].filter(Boolean).join('، ')}`); S.lastShop = Math.max(ns.id || 0, S.lastShop || 0);
  if (JSON.stringify([n, l.online, ns.n]) !== JSON.stringify([S.unread, S.online, S.newShops])) { S.unread = n; S.online = l.online; S.newShops = ns.n; badges(); } if (S.stale) { await boot(); render(); } flush(); } catch { /* offline */ } }
const startPoll = () => { stopPoll(); poll(); pollT = setInterval(poll, 25000); };
const stopPoll = () => { clearInterval(pollT); stopChat(); };

// ---------- actions ----------
const A = {
  close, reload, guide: (b) => saveGuide(b, !!b.dataset.shop), brandPop: (b) => b.getAnimations?.({ subtree: true }).forEach((a) => { if (a.animationName?.startsWith('b-in')) { a.currentTime = 0; a.play(); } }), more: () => { sheet('منو', h`<div class="list menu">${allowed().map(([k, t, i]) => h`<a class="item" href="#/${k}">${icon(i)}<b class="grow">${t}</b>${badge(k)}</a>`)}</div>`); [$('.tabbar [data-do=more]'), ...$$('#sheet .menu .item')].forEach((e, i) => { if (!e) return; setTimeout(() => e.classList.add('play'), 120 + i * 55); setTimeout(() => e.classList.remove('play'), 1500 + i * 55); }); },
  queue: () => { const l = queue(); sheet('منتظر ارسال', l.length ? h`<div class="list">${l.map((x) => h`<div class="item"><span class="grow"><b>${x.label}</b><span>${fdt(x.at)}</span>${x.err ? h`<span style="color:var(--red2);white-space:normal">${x.err}</span>` : ''}</span><button class="ic" data-do="qDel" data-id="${x.body.uid}" aria-label="حذف">${icon('trash')}</button></div>`)}</div><button class="btn pri" data-do="qSend">ارسال دوباره</button>` : h`<p>همه چیز ارسال شده.</p><button class="btn" data-do="reload">تازه‌سازی</button>`); },
  qSend: async () => { await flush(false); if (S.me) { close(); render(); } },
  qDel: async (b) => { if (await ask('حذف از صف', 'این مورد هنوز به سرور نرسیده و با حذف از بین می‌رود.', 'حذف')) { store.set(qk(), queue().filter((x) => x.body.uid !== b.dataset.id)); render(); A.queue(); } },
  cat: (b) => { S.cat = b.dataset.c; render(); }, status: (b) => { S.status = b.dataset.s; go(); }, tab: (b) => { S.status = b.dataset.s; render(); },
  reply: (b) => { const m = b.closest('.m'); setReply({ ch: S.arg, id: +m.dataset.mid, name: b.dataset.name, body: ($('.tx', m)?.textContent || ($('.ph', m) ? '📷 عکس' : '📎 ' + $('.fl', m).dataset.name)).slice(0, 160) }); emojiPanel(false); $('.say [name=body]').focus(); },
  replyOff: () => { setReply(null); $('.say [name=body]').focus(); },
  quoteGo: (b) => { const m = $(`.msgs [data-mid="${b.dataset.id}"]`); if (!m) return toast('این پیام قدیمی‌تر است و اینجا باز نیست.', 'bad'); m.scrollIntoView({ block: 'center', behavior: 'smooth' }); m.classList.remove('flash'); void m.offsetWidth; m.classList.add('flash'); },
  attOpen: () => attPanel($('#attach').hidden), attPic: () => $('#att-pic').click(), attDoc: () => $('#att-doc').click(),
  attOff: (b) => { const x = atts().find((y) => y.key === b.dataset.a); if (!x) return; if (x.busy) return toast('این فایل در حال ارسال است.', 'bad'); if (x.url) URL.revokeObjectURL(x.url); S.att.l = S.att.l.filter((y) => y !== x); drawAtts(); },
  photo: async (b) => { const x = await getFile(b.dataset), i = $('img', b); if (!i.src) i.src = x.url; b.classList.add('ok'); b.classList.remove('no'); sheet('عکس', h`<img class="full" src="${x.url}" alt="${b.dataset.name}"><div class="df"><button class="btn navy" data-do="fileGet" data-f="${b.dataset.f}" data-n="${b.dataset.n}" data-t="${b.dataset.t}" data-name="${b.dataset.name}">${icon('down')}ذخیره عکس</button></div>`, 'lg'); },
  fileGet: async (b) => { const s = $('[data-s]', b), old = s?.textContent; try { const { blob } = await getFile(b.dataset, (p) => { if (s) s.textContent = `در حال گرفتن… ${num(Math.round(p * 100))}٪`; }); await saveFile(new File([blob], b.dataset.name, { type: b.dataset.t })); } finally { if (s) s.textContent = old; } },
  msgDel: async (b) => { const id = +b.closest('.m').dataset.mid; if (!await ask('حذف پیام', 'این پیام برای همه حذف می‌شود و دیگر برنمی‌گردد.', 'حذف')) return; await api(`/messages/${id}/delete`, {}); goneMsgs([id]); },
  emojiOpen: () => { const on = $('#emoji').hidden; if (on) $('.say [name=body]').blur(); emojiPanel(on); },
  // The keyboard stays closed on phones while picking, so the caret position is kept by hand.
  emoji: (b) => { const f = $('.say [name=body]'), x = b.dataset.e, s = f.selectionStart ?? f.value.length, e = f.selectionEnd ?? s; if (f.value.length + x.length > 2000) return; f.setRangeText(x, s, e, 'end'); store.set('emoji', [x, ...(store.get('emoji') || []).filter((y) => y !== x)].slice(0, 16)); },
  salesStep: (b) => pickMonth(b.dataset.m),
  range: (b) => { S.from = b.dataset.f; S.to = b.dataset.t; go(); },
  customRange: () => sheet('بازه دلخواه', h`<form class="stack" data-form="range">${dateField('from', 'از تاریخ', S.from || monthStart())}${dateField('to', 'تا تاریخ', S.to || today())}${submit('نمایش')}</form>`),
  inc: (b) => { setQty(b.dataset.id, (S.cart.items[b.dataset.id] || 0) + 1); syncCart(openCart()); drawCart(); }, dec: (b) => { setQty(b.dataset.id, (S.cart.items[b.dataset.id] || 0) - 1); syncCart(openCart()); drawCart(); },
  rm: (b) => { syncCart(openCart()); setQty(b.dataset.id, 0); drawCart(); },
  cartOpen: () => sheet('سبد سفارش', cartView()), cartCust: async () => { syncCart(openCart()); const c = await pickCustomer(S.cart.customer_id); if (c) { S.cart.customer_id = c.id; saveCart(); } if (S.page === 'sell') drawCart(); },
  cartClear: () => { S.cart = newCart(); saveCart(); render(); },
  pickInto: async (b) => { const f = b.closest('.f'), now = +$('input[name=customer_id]', f).value, c = await pickCustomer(now); f.outerHTML = custField(c ? c.id : S.customers.some((x) => x.id === now) ? now : ''); },
  sendDay: (b) => { syncCart(openCart()); S.cart.delivery_date = dayPlus(+b.dataset.n); saveCart(); drawCart(); },
  prodDrop: async (b) => { const id = +b.dataset.id, p = S.products.find((x) => x.id === id); if (!await ask('پاک کردن محصول', `«${p.name}» از لیست محصولات پاک شود؟ این کار برگشت ندارد.`, 'پاک شود')) return; await api(`/products/${id}/delete`, {}); await done({}, 'محصول پاک شد.'); },
  skinAuto: async (b) => { const f = b.closest('form'), i = $('[data-prev] img', f); await i.decode().catch(() => {}); setSkin(f, photoSkin(i)); },
  custDrop: async (b) => { const id = +b.dataset.id, c = S.customers.find((x) => x.id === id); if (!await ask('پاک کردن مشتری', `«${c.shop}» از لیست مشتریان پاک شود؟ این کار برگشت ندارد.`, 'پاک شود')) return; await api(`/customers/${id}/delete`, {}); await dropped(id); close(); await go(); },
  order: (b) => openOrder(b.dataset.id), customer: (b) => openCustomer(b.dataset.id),
  askOk: async (b) => { const o = cur; b.disabled = true; try { for (const u of bosses()) await api('/messages', { channel: dm(u.id), body: `درخواست تأیید سفارش ${num(o.id)}\n${o.shop}${o.total ? ` · ${num(o.total)} تومان` : ''}` }); } catch (e) { b.disabled = false; throw e; } b.lastChild.textContent = 'درخواست فرستاده شد'; toast(`درخواست تأیید برای ${bosses().map(uname).join('، ')} فرستاده شد.`); },
  ordStatus: async (b) => {
    const s = b.dataset.s, bad = s === 'rejected' || s === 'cancelled', r = await ask({ approved: 'تأیید سفارش', rejected: 'رد سفارش', cancelled: 'لغو سفارش', shipped: 'ارسال سفارش', delivered: 'تحویل سفارش' }[s], s === 'approved' ? 'با تأیید، مبلغ به حساب مشتری و مقدار از انبار کم می‌شود.' : bad ? 'این کار برگشت ندارد.' + ({ shop: ' علت را فروشگاه هم می‌بیند.', staff: ' علت را خریدار هم می‌بیند.' }[cur?.source] || '') : 'وضعیت سفارش تغییر می‌کند.', 'ادامه', 'pri', bad ? 'علت' : '');
    if (r === null) return; await api(`/orders/${b.dataset.id}/status`, { status: s, note: bad ? r : '' }); toast('وضعیت سفارش ثبت شد.'); await reload();
  },
  ordEdit: () => { const o = cur; S.cart = { id: o.id, uid: uid(), customer_id: o.customer_id, items: Object.fromEntries(o.items.filter((i) => i.qty).map((i) => [i.product_id, i.qty])), pay_method: o.pay_method, discount: o.discount || '', note: o.note, delivery_date: o.delivery_date || '', request_date: o.request_date || '' }; saveCart(); close(); location.hash = '#/sell'; },
  ordPrint: () => printOut(invoice(cur)), docPrint: () => printOut(h`${curDocs.map(docView)}`),
  docKind: (b) => { S.dk = b.dataset.k; render(); },
  docOpen: async (b) => showDoc(...await Promise.all(b.dataset.id.split(',').map((id) => api(`${shopMode() ? '/shop' : ''}/docs/${id}`)))),
  docIssue: async (b) => {
    const { id, k, edit, staff } = b.dataset, team = staff ? [] : S.users.filter((u) => u.role === 'driver' && u.status !== 'disabled'), v = edit ? curDocs.find((d) => d.kind === 'waybill') : {};
    if (k !== 'invoice') return sheet(edit ? 'ویرایش حواله' : `${k === 'both' ? 'حواله و فاکتور' : 'حواله'} سفارش ${num(+id)}`, h`<form class="stack" data-form="waybill"><input type="hidden" name="id" value="${id}"><input type="hidden" name="both" value="${k === 'both' ? 1 : ''}">${team.length ? select('driver_id', 'راننده', [['', 'هنوز معلوم نیست، یا راننده بیرون از سامانه'], ...team.map((u) => [u.id, uname(u)])], v.id ? v.driver_id || '' : team.length === 1 ? team[0].id : '') : ''}<div data-outside ${staff || (v.id ? v.driver_id : team.length === 1) ? 'hidden' : ''}>${field('driver', 'نام راننده (اختیاری)', v.driver, 'maxlength="80"')}</div>${staff ? h`<p class="mute">خرید پرسنل است و در کارخانه تحویل می‌شود؛ راننده نمی‌خواهد.</p>` : field('plate', 'پلاک ماشین (اختیاری)', v.plate, 'maxlength="30"')}${area('note', 'توضیحات (اختیاری)', v.note)}${k === 'both' ? h`<p class="mute">بعد از صدور، انباردار و ${staff ? 'خریدار' : 'راننده'} هم حواله و فاکتور را می‌بینند. شماره و مبلغ عوض نمی‌شود.</p>` : ''}${submit(edit ? 'ذخیره' : k === 'both' ? 'صدور هر دو' : 'صدور حواله')}</form>`);
    if (!await ask('صدور فاکتور', `برای سفارش ${num(+id)} فاکتور فروش صادر شود؟ بعد از صدور، شماره و مبلغ آن عوض نمی‌شود.`, 'صدور فاکتور')) return;
    const d = await api(`/orders/${id}/docs`, { kind: 'invoice' }); await reload(); showDoc(d); toast(`فاکتور ${num(d.number)} صادر شد.`);
  },
  custOrder: (b) => { S.cart = { ...newCart(), customer_id: +b.dataset.id }; saveCart(); close(); location.hash = '#/sell'; },
  custForm: (b) => { const c = S.customers.find((x) => x.id === +b.dataset.id) || {}; sheet(c.id ? 'ویرایش مشتری' : 'مشتری جدید', h`<form class="stack" data-form="customer" data-uid="${uid()}">${c.id ? h`<input type="hidden" name="id" value="${c.id}">` : ''}<div class="g2">${field('shop', 'نام فروشگاه', c.shop, 'required')}${field('owner', 'نام صاحب', c.owner)}${field('phone', 'تلفن', c.phone, h`type="tel" class="ltr"`)}${select('kind', 'نوع', [['', 'نامشخص'], ...KINDS], c.kind)}${field('area', 'منطقه', c.area)}${is(OFFICE) ? moneyF('credit_limit', 'سقف اعتبار', c.credit_limit) : ''}</div>${area('address', 'نشانی', c.address)}${area('note', 'یادداشت', c.note)}${placeField(c.lat)}${submit('ذخیره مشتری')}</form>`); },
  visitForm: (b) => sheet('ثبت ویزیت', h`<form class="stack" data-form="visit" data-uid="${uid()}">${custField(b.dataset.id)}${select('result', 'نتیجه', ['سفارش داد', 'سفارش نداد', 'بسته بود', 'پیگیری لازم'])}${area('note', 'توضیحات')}${dateField('next_date', 'پیگیری بعدی (اختیاری)')}${S.me.role !== 'phone_visitor' ? h`<label class="row"><input type="checkbox" name="here" checked class="ck"> موقعیت مکانی ثبت شود</label>` : ''}${submit('ثبت ویزیت')}</form>`),
  payForm: (b) => sheet('ثبت دریافتی', h`<form class="stack" data-form="payment" data-uid="${uid()}">${custField(b.dataset.id)}${moneyF('amount', 'مبلغ')}${select('method', 'روش پرداخت', PAY.slice(0, 4))}${field('ref', 'شماره پیگیری یا شماره چک')}<div data-due hidden>${dateField('due_date', 'سررسید چک')}</div>${area('note', 'توضیحات')}<p class="mute">پس از تأیید حسابدار، از بدهی مشتری کم می‌شود.</p>${submit('ثبت دریافتی')}</form>`),
  payStatus: async (b) => { const g = b.dataset.s === 'confirmed'; if (!await ask(g ? 'تأیید وصول' : 'برگشت دریافتی', g ? 'مبلغ از بدهی مشتری کم می‌شود.' : 'این مبلغ در حساب مشتری حساب نمی‌شود.', g ? 'وصول شد' : 'برگشت خورد')) return; await api(`/payments/${b.dataset.id}/status`, { status: b.dataset.s }); toast('ثبت شد.'); const t = S.status; await boot(); S.status = t; await go(); },
  expForm: () => sheet('ثبت هزینه', h`<form class="stack" data-form="expense">${field('title', 'عنوان', '', 'required')}${select('category', 'دسته', ['حمل و نقل', 'مواد اولیه', 'بسته‌بندی', 'حقوق', 'تبلیغات', 'تعمیرات', 'سایر'])}${moneyF('amount', 'مبلغ')}${submit('ثبت هزینه')}</form>`),
  expDel: async (b) => { if (await ask('حذف هزینه', 'این هزینه از حساب‌ها حذف می‌شود.', 'حذف')) { await api(`/expenses/${b.dataset.id}/delete`, {}); await go(); } },
  prodForm: (b) => {
    const p = S.products.find((x) => x.id === +b.dataset.id) || { active: 1, tint: 'red', category: 'همبرگر', unit: 'بسته' }, own = !SKINS[p.tint];
    const pickOr = (name, label, l, v) => h`<label class="f"><span>${label}</span><input name="${name}" value="${v}" list="dl-${name}" required maxlength="${name === 'unit' ? 20 : 40}" autocomplete="off"><datalist id="dl-${name}">${[...new Set(l)].map((x) => h`<option value="${x}">`)}</datalist></label>`;
    sheet(p.id ? p.name : 'محصول جدید', h`<form class="stack" data-form="product">${p.id ? h`<input type="hidden" name="id" value="${p.id}">` : ''}
      <div class="prodtop"><article class="p" data-prev style="${skin(p.tint)}"><span class="pic"><img src="${p.image || '/img/logo.webp'}" alt=""></span><div class="b"><h3>${p.name || 'نام محصول'}</h3></div></article>
      <div class="stack"><label class="btn">${icon('image')}<span>${p.image ? 'عوض کردن عکس' : 'انتخاب عکس'}</span><input type="file" name="file" accept="image/*" class="hidefile"></label><p class="mute">عکس بدون پس‌زمینه (PNG) قشنگ‌تر می‌شود. رنگ کارت خودکار از روی پوسته محصول برداشته می‌شود.</p></div></div>
      <fieldset class="f skins"><legend>رنگ پوسته</legend><div>${Object.entries(SKINS).map(([k, [n, x]]) => h`<label style="--c:${x}"><input type="radio" name="tint" value="${k}" ${k === p.tint ? 'checked' : ''}><i></i>${n}</label>`)}<label class="own" style="--c:${skinHex(p.tint)}"><input type="radio" name="tint" value="${skinHex(p.tint)}" ${own ? 'checked' : ''}><i><input type="color" data-own value="${skinHex(p.tint)}" aria-label="انتخاب رنگ دلخواه"></i>دلخواه</label></div><button type="button" class="btn sm" data-do="skinAuto">${icon('image')}از روی عکس</button></fieldset>
      ${field('name', 'نام محصول', p.name, 'required maxlength="100"')}${moneyF('price', 'قیمت هر واحد', p.price)}<div class="g2">${pickOr('category', 'دسته', ['همبرگر', 'سوسیس', 'کالباس', ...S.products.map((x) => x.category)], p.category)}${pickOr('unit', 'واحد فروش', ['بسته', 'کیلوگرم', 'عدد', 'کارتن', ...S.products.map((x) => x.unit)], p.unit)}</div>${field('low_stock', 'هشدار موجودی کمتر از', p.low_stock || '', h`data-num inputmode="decimal"`)}<label class="row"><input type="checkbox" name="active" ${p.active ? 'checked' : ''} class="ck"> قابل سفارش باشد</label>${submit('ذخیره محصول')}</form>${p.id ? h`<button class="btn" data-do="prodDrop" data-id="${p.id}">${icon('trash')}پاک کردن محصول</button>` : ''}`);
  },
  stockForm: (b) => sheet('ورود و خروج انبار', h`<form class="stack" data-form="stock">${select('product_id', 'محصول', S.products.map((p) => [p.id, `${p.name} (${p.unit})`]), +b.dataset.id)}${select('dir', 'نوع', [['1', 'ورود به انبار'], ['-1', 'خروج از انبار']])}${field('qty', 'مقدار', '', h`data-num inputmode="decimal" required autocomplete="off"`)}${select('reason', 'علت', ['تولید', 'ضایعات', 'اصلاح موجودی'])}<div class="stack" data-in>${field('code', 'شماره سری تولید', '', h`class="ltr" autocomplete="off" maxlength="40"`)}${dateField('produced', 'تاریخ تولید (اختیاری)')}${dateField('expires', 'تاریخ انقضا')}<p class="mute">بدون شماره سری هم ثبت می‌شود، ولی انقضایش کنترل نمی‌شود.</p></div><p class="mute" data-out hidden>این فرم برای جنس بدون سری است. خروج جنس دارای سری را از لیست سری‌ها ثبت کنید.</p>${submit('ثبت')}</form>`),
  nav: (b) => navTo(b.dataset.id), mapMe: () => showMe(),
  placePick: async (b) => {
    const f = b.closest('.f'), v = (n) => $(`[name=${n}]`, f), e = f.closest('form').elements, id = +e.id?.value, old = v('lat').value ? { lat: +v('lat').value, lng: +v('lng').value } : S.customers.find((c) => c.id === id), p = await pickPlace(old); if (!p) return;
    v('lat').value = p.lat; v('lng').value = p.lng; b.classList.add('set'); const say = $('.grow', b), my = b.dataset.turn = String(+(b.dataset.turn || 0) + 1), done = 'انتخاب شد. برای تغییر بزنید';
    // A new point brings its own district and address, also over what stands there. The same point again only fills what is empty.
    const same = old?.lat && !p.plaque && Math.abs(old.lat - p.lat) < 2e-5 && Math.abs(old.lng - p.lng) < 2e-5; if (!e.address || (same && e.area?.value && e.address.value)) { say.textContent = done; return; }
    say.textContent = 'در حال گرفتن نشانی از نقشه…'; const was = { area: e.area?.value, address: e.address.value };
    // Not waited for: the button stays usable while the map answers.
    (async () => {
    const w = await fetch(`/api/address?lat=${p.lat}&lng=${p.lng}`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})); if (b.dataset.turn !== my) return; say.textContent = done;
    if (w.address && p.plaque && !w.address.includes('پلاک')) w.address += `، پلاک ${num(p.plaque).replace(/[٬,]/g, '')}`;
    let changed = false; for (const k of ['area', 'address']) {
      // Typed while the map was answering: that stays. What the map wrote for the former point goes, even if this point has no name.
      const x = e[k]; if (!x || x.value !== was[k] || (same && x.value)) continue; const t = w[k] || (x.dataset.map && x.dataset.map === x.value ? '' : x.value); if (x.value && t !== x.value) changed = true; x.value = t; if (w[k]) x.dataset.map = t;
    }
    if (!b.isConnected) return; if (!w.address) toast('نقشه نام این خیابان را ندارد. نشانی را خودتان بنویسید.', 'bad'); else if (changed) toast('منطقه و نشانی با نقطه تازه عوض شد.');
    })();
  },
  placeSet: async (b) => { const p = await pickPlace(S.customers.find((c) => c.id === +b.dataset.id)); if (!p) return; await api(`/customers/${b.dataset.id}/place`, p); if ($('#sheet').open) close(); toast('موقعیت ثبت شد.'); await reload(); },
  shopForm: (b) => { const s = S.data.find((x) => x.id === +b.dataset.id), team = S.users.filter((u) => u.status === 'active' && SELL.includes(u.role));
    sheet(s.shop, h`<form class="stack" data-form="shopOk"><input type="hidden" name="id" value="${s.id}"><dl class="kv"><dt>صاحب</dt><dd>${s.owner}</dd><dt>تلفن</dt><dd><a href="tel:${s.phone}"><bdi>${s.phone}</bdi></a></dd><dt>نشانی</dt><dd>${[s.area, s.address].filter(Boolean).join('، ')}</dd></dl>
    ${select('kind', `نوع مشتری (روی قیمت ویژه اثر دارد)${s.kind ? `، خودش گفته: ${s.kind}` : ''}`, [['', 'نامشخص'], ...KINDS], s.ckind || '')}
    ${select('visitor_id', 'همکار مسئول (فروش آنلاین به نام او ثبت می‌شود)', [['', 'خودکار (اول ویزیتور تلفنی)'], ...team.map((u) => [u.id, `${uname(u)}، ${ROLE[u.role]}`])], s.visitor_id || '')}
    ${select('link', 'حساب مشتری', [['same', `همین حساب: ${s.customer}`], ['old', 'وصل به یک مشتری قدیمی']], 'same')}<div class="stack" data-link="old" hidden>${custField(twin(s)?.id || '')}<p class="mute">سفارش‌های این حساب به مشتری قدیمی منتقل می‌شود و فروشگاه بدهی او را می‌بیند. اول با این شماره تماس بگیرید و مطمئن شوید خودش است.</p></div>${submit('ذخیره')}</form>`); },
  shopOff: async (b) => { if (await ask('غیرفعال کردن', 'این فروشگاه دیگر نمی‌تواند وارد شود. سفارش‌های قبلی‌اش می‌ماند.', 'غیرفعال شود')) { await api('/shops/' + b.dataset.id, { status: 'disabled' }); await reload(); poll(); } },
  shopCode: async (b) => { if (await ask('کلید تازه', 'برای این فروشگاه کلید تازه ساخته شود؟ کلید قبلی از کار می‌افتد و اگر جایی وارد مانده، بیرون می‌آید.', 'ساخت کلید')) showKey((await api(`/shops/${b.dataset.id}/code`, {})).code, S.data.find((x) => x.id === +b.dataset.id)?.shop); },
  authSide: (b) => { S.auth = ''; if (b.dataset.s !== 'shop') store.del('mode'); location.hash = b.dataset.s === 'shop' ? '#/shop' : '#/'; auth(); },
  batch: async (b) => { const x = await api('/batches/' + b.dataset.id); S.bt = x; sheet(`${x.name}، سری ${x.code}`, h`<div class="row wrap">${expTag(x)}</div><dl class="kv"><dt>موجودی این سری</dt><dd>${num(x.qty)} ${x.unit}</dd>${x.produced ? h`<dt>تولید</dt><dd>${fdate(x.produced)}</dd>` : ''}<dt>انقضا</dt><dd>${fdate(x.expires)}</dd></dl>
    ${x.qty && is(['warehouse']) ? h`<form class="card stack" data-form="batchOut"><h3>خروج از این سری</h3><div class="g2">${field('qty', `مقدار (${x.unit})`, '', h`data-num inputmode="decimal" required autocomplete="off"`)}${select('reason', 'علت', ['ضایعات', 'منقضی شده', 'اصلاح موجودی'])}</div>${submit('ثبت خروج')}</form>` : ''}
    <h3>این سری دست چه کسانی است</h3>${x.sold.length ? h`<div class="list">${x.sold.map((s) => h`<div class="item"><span class="grow"><b>${s.shop}</b><span>سفارش ${num(s.id)} · ${fday(s.created_at)}</span></span><b>${num(s.qty)} ${x.unit}</b>${s.phone ? h`<a class="ic" href="tel:${latin(s.phone)}" aria-label="تماس با ${s.shop}">${icon('phone')}</a>` : ''}</div>`)}</div>` : h`<p class="mute">هنوز به مشتری‌ای فروخته نشده.</p>`}`, 'lg'); },
  ret: (b) => openReturn(b.dataset.id),
  retForm: (b) => sheet('ثبت مرجوعی', h`<form class="stack" data-form="ret" data-uid="${uid()}">${custField(b.dataset.id)}<div class="stack" data-rows>${retRow()}</div><button type="button" class="btn" data-do="retAdd">${icon('plus')}محصول دیگر</button>${area('note', 'توضیحات')}<p class="mute">قیمت از آخرین خرید همین مشتری برداشته می‌شود و مدیر آن را تأیید می‌کند.</p>${submit('ثبت مرجوعی')}</form>`, 'lg'),
  retAdd: () => $('[data-rows]').insertAdjacentHTML('beforeend', retRow()), retDel: (b) => { if ($$('[data-rows] .rl').length > 1) b.closest('.rl').remove(); },
  retNo: async (b) => { const n = await ask('رد مرجوعی', 'این کار برگشت ندارد.', 'رد مرجوعی', 'pri', 'علت'); if (n === null) return; await api(`/returns/${b.dataset.id}/status`, { status: 'rejected', note: n }); toast('مرجوعی رد شد.'); await reload(); },
  promoForm: (b) => { const r = S.promos.find((x) => x.id === +b.dataset.id) || { type: 'gift', active: 1 }, ps = S.products.map((p) => [p.id, `${p.name} (${p.unit})`]);
    sheet(r.id ? 'ویرایش طرح' : 'طرح جدید', h`<form class="stack" data-form="promo">${r.id ? h`<input type="hidden" name="id" value="${r.id}">` : ''}<div class="g2">${select('type', 'نوع طرح', [['gift', 'اشانتیون (هدیه)'], ['tier', 'قیمت ویژه یا پلکانی']], r.type)}${select('product_id', 'محصول', ps, r.product_id)}${select('customer_kind', 'برای چه مشتریانی', [['', 'همه مشتریان'], ...KINDS, 'پرسنل'], r.customer_kind)}${field('min_qty', 'از چه مقداری', r.min_qty || '', h`data-num inputmode="decimal" required autocomplete="off"`)}</div>
    <div class="g2" data-type="tier" ${r.type === 'tier' ? '' : 'hidden'}>${moneyF('price', 'قیمت ویژه هر واحد', r.price)}</div><div class="g2" data-type="gift" ${r.type === 'gift' ? '' : 'hidden'}>${select('gift_product_id', 'محصول هدیه', ps, r.gift_product_id)}${field('gift_qty', 'مقدار هدیه', r.gift_qty || '', h`data-num inputmode="decimal" autocomplete="off"`)}</div>
    <p class="mute" data-type="gift" ${r.type === 'gift' ? '' : 'hidden'}>هدیه به ازای هر بار رسیدن به مقدار بالا حساب می‌شود: «از ۱۰» یعنی ۲۰ تا، دو برابر هدیه.</p><p class="mute" data-type="tier" ${r.type === 'tier' ? '' : 'hidden'}>برای قیمت همیشگی عمده‌فروش، مقدار را ۱ و مشتری را «عمده‌فروش» بگذارید.</p>
    ${dateField('starts', 'شروع (اختیاری)', r.starts)}${dateField('ends', 'پایان (اختیاری)', r.ends)}<label class="row"><input type="checkbox" name="active" class="ck" ${r.active ? 'checked' : ''}> فعال باشد</label>${submit('ذخیره طرح')}</form>`); },
  routeWho: (b) => { S.rv = +b.dataset.id; render(); }, routeDay: (b) => { S.rd = +b.dataset.d; render(); },
  routeEdit: () => { S.re = stopsOf(S.rv, S.rd).map((c) => c.id); routeSheet(); },
  reAdd: async () => { const c = await pickCustomer(); if (!c) return; if (S.re.includes(c.id)) return toast('این مشتری در مسیر هست.', 'bad'); S.re.push(c.id); routeSheet(); },
  reUp: (b) => { const i = +b.dataset.i; [S.re[i - 1], S.re[i]] = [S.re[i], S.re[i - 1]]; routeSheet(); }, reDel: (b) => { S.re.splice(+b.dataset.i, 1); routeSheet(); },
  // Greedy nearest neighbour from the first stop; customers without a location keep their order at the end
  reNear: () => { const all = S.re.map((id) => S.customers.find((c) => c.id === id)), left = all.filter((c) => c.lat), out = left.splice(0, 1), k = Math.cos(36.3 * Math.PI / 180); while (left.length) { const a = out.at(-1), d = (c) => (c.lat - a.lat) ** 2 + ((c.lng - a.lng) * k) ** 2; left.sort((x, y) => d(x) - d(y)); out.push(left.shift()); } S.re = [...out, ...all.filter((c) => !c.lat)].map((c) => c.id); routeSheet(); toast('از مشتری اول، بر اساس نزدیکی چیده شد.'); },
  reSave: async () => { await api('/route', { visitor_id: S.rv, day: S.rd, customers: S.re }); toast('مسیر ذخیره شد.'); await reload(); },
  userOk: async (b) => { const u = S.data.find((x) => x.id === +b.dataset.id); if (await ask('تأیید کاربر', `${uname(u)} با نقش «${ROLE[u.role]}» وارد سامانه شود؟`, 'تأیید')) { await api('/users/' + u.id, { status: 'active' }); toast('کاربر فعال شد.'); await reload(); } },
  userForm: (b) => { const u = S.data.find((x) => x.id === +b.dataset.id); const st = { pending: [['pending', 'منتظر تأیید'], ['active', 'فعال'], ['disabled', 'غیرفعال']], invited: [['invited', 'هنوز وارد نشده'], ['disabled', 'غیرفعال']] }[u.status] || [['active', 'فعال'], ['disabled', 'غیرفعال']]; sheet('ویرایش کاربر', h`<form class="stack" data-form="user"><input type="hidden" name="id" value="${u.id}"><div class="g2">${field('first', 'نام', u.first)}${field('last', 'نام خانوادگی', u.last, 'required')}${select('role', 'نقش', Object.entries(ROLE), u.role)}${select('status', 'وضعیت', st, u.status)}</div>${moneyF('target', 'هدف فروش ماهانه', u.target)}${submit('ذخیره')}</form>`); },
  userCode: async (b) => { const u = S.data.find((x) => x.id === +b.dataset.id); if (await ask('کد تازه', `برای ${uname(u)} کد تازه ساخته شود؟ کد قبلی از کار می‌افتد و اگر جایی وارد مانده، بیرون می‌آید.`, 'ساخت کد')) showCode((await api(`/users/${u.id}/code`, {})).code, `${uname(u)}، ${ROLE[u.role]}`); },
  userNew: () => sheet('کد برای همکار جدید', h`<form class="stack" data-form="userNew"><div class="g2">${field('first', 'نام', '')}${field('last', 'نام خانوادگی', '', 'required')}</div>${select('role', 'نقش', Object.entries(ROLE).filter(([k]) => S.me.role === 'manager' || !ADMIN.includes(k)), 'phone_visitor')}${field('phone', 'شماره موبایل (اختیاری)', '', h`type="tel" class="ltr" placeholder="09…"`)}${submit('ساخت کد')}</form>`),
  copyKey: async (b) => { try { await navigator.clipboard.writeText(b.dataset.k); toast('کپی شد.'); } catch { toast('کپی نشد؛ کد را دستی بردارید.'); } },
  logout: async () => { const n = queue().length; if (n && !await ask('خروج از حساب', `${num(n)} مورد هنوز ارسال نشده. با ورود دوباره شما روی همین دستگاه ارسال می‌شود.`, 'خروج')) return; try { await api('/logout', {}); } catch (e) { if (e instanceof Offline) return toast('برای خروج باید اینترنت وصل باشد.', 'bad'); } mute(); store.del('boot'); stopPoll(); Object.assign(S, { me: null, cart: null, page: '', unread: {} }); location.hash = ''; auth(); },
  finCsv: () => { const d = S.data, j = (s) => g2j(s).join('/'); csv('miran-finance', ['نوع', 'عنوان', 'مبلغ', 'روش یا دسته', 'وضعیت', 'سررسید', 'ثبت‌کننده', 'تاریخ'], [...d.payments.map((p) => ['دریافتی', p.shop, p.amount, p.method, PST[p.status][0], p.due_date ? j(p.due_date) : '', p.uname, j(p.created_at)]), ...d.expenses.map((e) => ['هزینه', e.title, e.amount, e.category, '', '', e.uname, j(e.created_at)]), ...d.debts.map((c) => ['مانده مشتری', c.shop, c.balance, '', '', '', '', ''])]); },
  repCsv: () => { const d = S.data; csv('miran-report', ['بخش', 'نام', 'تعداد سفارش', 'مقدار', 'واحد', 'مبلغ', 'هدیه', 'علت'], [...d.products.map((r) => ['محصول', r.name, r.n, r.q, r.unit, r.v, r.g]), ...d.returns.map((r) => ['مرجوعی', r.name, '', r.q, r.unit, r.v, '', r.reason]), ...d.team.map((r) => ['کاربر', r.name, r.n, '', '', r.v]), ...d.customers.map((r) => ['مشتری', r.name, r.n, '', '', r.v])]); },
  authTab: (b) => { S.auth = b.dataset.t; auth(); },
  dbTable: async (b) => dbTable(b.dataset.t), dbCode: async (b) => showCode((await api('/db/code', { id: +b.dataset.id })).code),
  dbExport: async () => save(`miran-backup-${today()}.json`, JSON.stringify(await api('/db/export'), null, 1), 'application/json'), dbOut: async () => { await api('/db/logout', {}); dbConsole(); },
};
const showCode = (c, who) => sheet(who || 'کد تازه', h`<p>این کد را فقط به خود همکار بدهید؛ هر کس کد را داشته باشد با نام او وارد می‌شود. در صفحه ورود «همکار میران» را بزند و کد را وارد کند. هر بار خارج شد، همین کد دوباره کار می‌کند. کد را جایی نگه دارید، دوباره نشان داده نمی‌شود.</p><div class="code">${c}</div><button class="btn" data-do="copyKey" data-k="${c}">کپی</button>`);
/** A product photo, small enough for a weak line. iPhones cannot write WebP: there a see-through picture stays PNG and a photo becomes JPEG. */
async function shrink(file) {
  const u = URL.createObjectURL(file), i = new Image(); i.src = u; try { await i.decode(); } catch { throw new Error('این عکس خوانده نشد.'); } finally { URL.revokeObjectURL(u); }
  for (let max = 480; ; max *= .8) {
    const k = Math.min(1, max / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k));
    const x = c.getContext('2d'); x.drawImage(i, 0, 0, c.width, c.height); let out = c.toDataURL('image/webp', .84);
    if (!out.startsWith('data:image/webp')) { const px = x.getImageData(0, 0, c.width, c.height).data; let clear = false; for (let n = 3; n < px.length && !clear; n += 4) clear = px[n] < 250; if (!clear) out = c.toDataURL('image/jpeg', .85); }
    if (out.length < 3e5 || max < 200) return out;
  }
}
/** The colour a packaging has most of, mainly along its outline, since the middle shows food and print. White, grey, shadows and see-through parts do not count. */
function photoSkin(img) {
  const c = document.createElement('canvas'), k = 72 / Math.max(img.naturalWidth, img.naturalHeight, 1), W = c.width = Math.max(1, Math.round(img.naturalWidth * k)), H = c.height = Math.max(1, Math.round(img.naturalHeight * k));
  const x = c.getContext('2d'); x.drawImage(img, 0, 0, W, H); const d = x.getImageData(0, 0, W, H).data, bins = Array.from({ length: 24 }, () => [0, 0, 0, 0]);
  for (let y = 0; y < H; y++) {
    let a = 0, z = W - 1; while (a < W && d[(y * W + a) * 4 + 3] < 200) a++; while (z > a && d[(y * W + z) * 4 + 3] < 200) z--;
    for (let q = a; q <= z; q++) {
      const i = (y * W + q) * 4, r = d[i], g = d[i + 1], b = d[i + 2], hi = Math.max(r, g, b), s = hi - Math.min(r, g, b); if (d[i + 3] < 200 || hi < 45 || s < 36 || s / hi < .3) continue;
      const hue = ((hi === r ? (g - b) / s : hi === g ? 2 + (b - r) / s : 4 + (r - g) / s) + 6) % 6, o = bins[Math.round(hue * 4) % 24], w = (s / hi) ** 2 * (Math.min(q - a, z - q) < (z - a) * .16 ? 5 : 1); o[0] += w; o[1] += r * w; o[2] += g * w; o[3] += b * w;
    }
  }
  const best = bins.map((_, n) => [0, 1, 2, 3].map((v) => bins[(n + 23) % 24][v] + bins[n][v] + bins[(n + 1) % 24][v])).sort((a, b) => b[0] - a[0])[0]; if (best[0] < 12) return 'silver';
  // A photo is duller than the print itself, so a close ready colour is the better match.
  const rgb = best.slice(1).map((v) => v / best[0]), hsv = ([r, g, b]) => { const hi = Math.max(r, g, b), s = hi - Math.min(r, g, b); return [((hi === r ? (g - b) / s : hi === g ? 2 + (b - r) / s : 4 + (r - g) / s) + 6) % 6 * 60, s / hi, hi / 255]; }, [h0, s0, v0] = hsv(rgb);
  const near = Object.entries(SKINS).filter(([n]) => n !== 'silver').map(([n, [, e]]) => { const [h1, s1, v1] = hsv([1, 3, 5].map((q) => parseInt(e.slice(q, q + 2), 16))), dh = Math.abs(h1 - h0); return [Math.min(dh, 360 - dh) / 22 + Math.abs(s1 - s0) * .8 + (n === 'brown' ? .6 : 0) + Math.abs(v1 - Math.min(1, v0 * 1.3)) * 1.6, n]; }).sort((a, b) => a[0] - b[0])[0];
  return near[0] < 1.6 ? near[1] : '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}
function setSkin(f, t) {
  const own = $('.skins .own', f), hex = skinHex(t);
  if (SKINS[t]) $(`.skins input[value="${t}"]`, f).checked = true; else { own.style.setProperty('--c', hex); $('input[type=radio]', own).value = hex; $('input[type=color]', own).value = hex; $('input[type=radio]', own).checked = true; }
  $('[data-prev]', f).style.cssText = skin(t);
}
const needCust = (d) => { if (!d.customer_id) throw new Error('مشتری را انتخاب کنید.'); };
const done = async (r, msg) => { close(); toast(r.queued ? 'اینترنت وصل نیست؛ روی دستگاه ذخیره شد و خودکار ارسال می‌شود.' : msg); if (r.queued) render(); else await reload(); };
const phoneOf = (v) => { let p = latin(v).replace(/\D/g, ''); if (p.startsWith('0098')) p = p.slice(4); else if (p.startsWith('98')) p = p.slice(2); if (p.length === 10) p = '0' + p; if (!/^09\d{9}$/.test(p)) throw new Error('شماره موبایل باید ۱۱ رقم باشد و با ۰۹ شروع شود.'); return p; };
const SUB = {
  // One code box for everybody: the server says whether it was a colleague's code or a shop's key, and the page follows.
  async login(d) {
    if (d.pass) { const phone = phoneOf(d.phone); await api('/shop/login', { phone, key: await stretch(phone, d.pass) }); return enter(); }
    const r = await api('/login', { code: d.code }), sh = !!r.shop; S.key = '';
    if (sh !== shopMode()) history.replaceState(null, '', sh ? '#/shop' : '#/'); if (!sh) store.del('mode');
    if (r.need) { S.need = r.need; S.key = d.code; S.auth = 'join'; return auth(); }
    S.auth = ''; await enter();
  },
  async join(d) { await api('/shop/join', { ...d, ...place(d), phone: phoneOf(d.phone), code: S.key }); Object.assign(S, { auth: '', need: null, key: '' }); await enter(); toast('خوش آمدید. محصول‌ها را انتخاب کنید و سفارش بدهید.'); },
  async waybill(d) { const r = await api(`/orders/${d.id}/docs`, { kind: 'waybill', driver_id: d.driver_id, driver: d.driver_id ? '' : d.driver, plate: d.plate, note: d.note }), inv = d.both ? await api(`/orders/${d.id}/docs`, { kind: 'invoice' }) : null; await reload(); showDoc(...[r, inv].filter(Boolean)); toast(inv ? `حواله ${num(r.number)} و فاکتور ${num(inv.number)} صادر شد.` : `حواله ${num(r.number)} ذخیره شد.`); },
  async userNew(d) { const r = await api('/users', d); await reload(); showCode(r.code, `${d.first} ${d.last}`.trim() + '، ' + ROLE[d.role]); },
  async range(d) { if (!d.from || !d.to || d.from > d.to) throw new Error('بازه تاریخ درست نیست.'); S.from = d.from; S.to = d.to; close(); await go(); },
  async order(d, f) {
    syncCart(f); const c = S.cart, l = cartLines(); if (!c.customer_id) throw new Error('مشتری را انتخاب کنید.'); if (!l.length) throw new Error('حداقل یک محصول انتخاب کنید.');
    const asked = d.request_date || today(); if (!d.delivery_date) throw new Error('تاریخ ارسال را انتخاب کنید.'); if (asked > today()) throw new Error('تاریخ درخواست نمی‌تواند بعد از امروز باشد.'); if (d.delivery_date < asked) throw new Error('تاریخ ارسال نمی‌تواند قبل از تاریخ درخواست باشد.');
    const body = { uid: c.uid, customer_id: c.customer_id, pay_method: c.pay_method, discount: d.discount || 0, note: c.note, delivery_date: d.delivery_date, request_date: asked, items: l.filter((x) => x.q).map((x) => ({ product_id: x.p.id, qty: x.q })) };
    const r = c.id ? await api('/orders/' + c.id, body) : await send('/orders', body, `سفارش ${S.customers.find((x) => x.id === c.customer_id)?.shop || ''}`);
    S.cart = newCart(); saveCart(); if (r.queued) return done(r); if ($('#sheet').open) close(); toast(`سفارش ${num(r.id)} ثبت شد.`); location.hash = '#/orders';
  },
  async customer(d, f) { const r = await api('/customers', { ...d, ...place(d), uid: f.dataset.uid }); await done(r, 'مشتری ذخیره شد.'); },
  async visit(d, f) { needCust(d); if (d.here) Object.assign(d, await geo()); await done(await send('/visits', { ...d, uid: f.dataset.uid }, 'ویزیت ' + S.customers.find((c) => c.id === +d.customer_id)?.shop), 'ویزیت ثبت شد.'); },
  async payment(d, f) { needCust(d); if (!+d.amount) throw new Error('مبلغ را وارد کنید.'); if (d.method === 'چک' && !d.due_date) throw new Error('تاریخ سررسید چک را وارد کنید.'); await done(await send('/payments', { ...d, uid: f.dataset.uid }, 'دریافتی ' + S.customers.find((c) => c.id === +d.customer_id)?.shop), 'دریافتی ثبت شد.'); },
  async expense(d) { await done(await api('/expenses', d), 'هزینه ثبت شد.'); },
  async product(d, f) { const file = f.elements.file.files[0]; delete d.file; if (file) d.image = await shrink(file); await done(await api('/products', { ...d, low_stock: d.low_stock || 0 }), 'محصول ذخیره شد.'); },
  async count(d, f) { const items = $$('[data-count]', f).filter((i) => i.value.trim()).map((i) => ({ product_id: +i.dataset.count, qty: d[i.name] })); if (!items.length) throw new Error('موجودی حداقل یک محصول را بنویسید.'); await api('/stock/count', { items }); toast(`موجودی ${num(items.length)} محصول ثبت شد.`); await reload(); },
  async cash(d) { await done(await api('/settings', { cash_discount: d.cash_discount || 0 }), 'تخفیف نقدی ذخیره شد.'); },
  async stock(d) { if (!(+d.qty > 0)) throw new Error('مقدار را وارد کنید.'); await done(await api('/stock', { product_id: d.product_id, delta: d.qty * d.dir, reason: d.reason, ...(d.dir === '1' ? { code: d.code, produced: d.produced, expires: d.expires } : {}) }), 'موجودی به‌روز شد.'); },
  async shopOk(d) { if (d.link === 'old') needCust(d); else delete d.customer_id; await done(await api('/shops/' + d.id, { status: 'active', visitor_id: d.visitor_id || null, kind: d.kind, customer_id: d.customer_id || null }), 'ذخیره شد.'); poll(); },
  async batchOut(d) { if (!(+d.qty > 0)) throw new Error('مقدار را وارد کنید.'); await done(await api('/stock', { product_id: S.bt.product_id, batch_id: S.bt.id, delta: -d.qty, reason: d.reason }), 'خروج ثبت شد.'); },
  async promo(d) { await done(await api('/promos', { ...d, gift_qty: d.gift_qty || 0 }), 'طرح ذخیره شد.'); },
  async ret(d, f) { needCust(d); const items = $$('.rl', f).map((r) => { const v = (k) => $(`[data-k=${k}]`, r), q = +latin(v('qty').value).replace(/[^\d.]/g, ''); if (!(q > 0)) throw new Error('مقدار همه ردیف‌ها را وارد کنید.'); return { product_id: +v('product_id').value, qty: q, reason: v('reason').value, batch_id: +v('batch_id').value || null, sellable: v('sellable').checked }; }); await done(await send('/returns', { ...d, items, uid: f.dataset.uid }, 'مرجوعی ' + S.customers.find((c) => c.id === +d.customer_id)?.shop), 'مرجوعی ثبت شد.'); },
  async retOk(d, f) { await done(await api(`/returns/${f.dataset.id}/status`, { status: 'approved', items: $$('.rl', f).map((r) => ({ id: +r.dataset.id, price: latin($('[data-k=price]', r).value).replace(/\D/g, '') || '0', sellable: $('[data-k=sellable]', r).checked })) }), 'مرجوعی تأیید شد.'); },
  async user(d) { await done(await api('/users/' + d.id, d), 'کاربر ذخیره شد.'); },
  // The paper plane flies off, the brand takes its place while the message is on its way, and then the plane is back.
  async say(d, f) {
    const ch = S.arg, l = [...atts()]; if (!d.body && !l.length) return; const go = $('.btn', f), panel = !$('#emoji').hidden, t0 = Date.now(); go.classList.remove('fly', 'sent'); void go.offsetWidth; go.classList.add('fly'); go.dataset.t = t0;
    const post = async (body, file_id) => { const re = S.reply?.ch === ch ? S.reply.id : undefined; await api('/messages', { channel: ch, body, reply_to: re, file_id }); if (S.reply && S.reply.id === re) setReply(null); if (body && f.elements.body.value.trim() === body) f.reset(); };
    try {
      if (!l.length) await post(d.body);
      let body = d.body; for (const x of l) { x.busy = true; try { await post(body, await upload(x)); } catch (e) { if (e.status === 400 || e.status === 404) Object.assign(x, { id: 0, sent: 0 }); throw e; } finally { x.busy = false; } body = ''; if (x.url) URL.revokeObjectURL(x.url); if (S.att) S.att.l = S.att.l.filter((y) => y !== x); drawAtts(); if (S.arg === ch) pull(); }
      attPanel(false); if (panel) emojiPanel(false); else f.elements.body.focus(); await pull(); setTimeout(() => { if (go.dataset.t !== String(t0)) return; go.classList.add('sent'); setTimeout(() => go.dataset.t === String(t0) && go.classList.remove('fly', 'sent'), 450); }, Math.max(0, 1300 - (Date.now() - t0)));
    } catch (e) { go.classList.remove('fly'); throw e; }
  },
  async dblogin(d) { await api('/db/login', d); dbConsole(); },
};
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-do]'); if (!b) { if (e.target === $('#sheet')) close(); if (e.target.closest('#sheet a[href^="#"]')) close(); return; }
  if (b.dataset.busy) return; b.dataset.busy = 1;
  try { await A[b.dataset.do](b); } catch (x) { if (!(x.status === 401 && !S.me)) toast(x.message, 'bad'); } finally { delete b.dataset.busy; }
});
document.addEventListener('submit', async (e) => {
  const f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault(); const btn = $('button:not([type=button])', f), er = $('.formerr[role]', f); if (btn.disabled) return; btn.disabled = true; btn.classList.remove('go-shake'); btn.toggleAttribute('aria-busy', btn.classList.contains('signin')); if (er) er.hidden = true;
  try { await SUB[f.dataset.form](read(f), f); } catch (x) { if (er?.isConnected) { er.textContent = x.message; er.hidden = false; er.scrollIntoView({ block: 'nearest' }); if (btn.classList.contains('signin')) { btn.classList.add('go-shake'); setTimeout(() => btn.classList.remove('go-shake'), 600); } } else toast(x.message, 'bad'); } finally { btn.disabled = false; btn.removeAttribute('aria-busy'); }
});
document.addEventListener('input', (e) => {
  const t = e.target;
  if (t.matches('[data-search]')) { S.q = t.value; render(); }
  if (t.matches('[data-own]')) setSkin(t.form, t.value.toLowerCase());
  if (t.name === 'name' && t.closest('[data-form=product]')) $('[data-prev] h3', t.form).textContent = t.value || 'نام محصول';
  if (t.matches('[data-money]')) { const n = latin(t.value).replace(/\D/g, '').slice(0, 13); t.value = n ? num(+n) : ''; }
  if (t.name === 'discount' && t.closest('[data-form=order]')) { const d = Math.min(100, +latin(t.value) || 0); $('[data-total]', t.form).innerHTML = money(Math.round(cartSum() * (1 - d / 100))); }
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'att-pic' || t.id === 'att-doc') { const l = [...t.files]; t.value = ''; addFiles(l, t.id === 'att-pic'); }
  else if (t.name === 'tint') setSkin(t.form, t.value);
  else if (t.name === 'file' && t.closest('[data-form=product]') && t.files[0]) { const i = $('[data-prev] img', t.form), u = i.src = URL.createObjectURL(t.files[0]); i.decode().then(() => setSkin(t.form, photoSkin(i)), () => toast('این عکس خوانده نشد.', 'bad')).finally(() => URL.revokeObjectURL(u)); }
  else if (t.id === 'salesM') pickMonth(t.value);
  else if (t.id === 'asRole') asRole(t.value);
  else if (t.matches('[data-qty]')) { syncCart(openCart()); setQty(t.dataset.qty, +latin(t.value).replace(/[^\d.]/g, '')); setTimeout(drawCart); }
  else if (t.name === 'pay_method' && t.closest('[data-form=order]')) { const auto = ['', '0', String(S.cash)].includes(String(S.cart.discount)); syncCart(t.form); if (auto) { S.cart.discount = t.value === 'نقد' && S.cash ? String(S.cash) : ''; saveCart(); } drawCart(); }
  else if (t.closest('[data-form=order]')) syncCart(t.form);
  if (t.name === 'type' && t.closest('[data-form=promo]')) for (const x of $$('[data-type]', t.form)) x.hidden = x.dataset.type !== t.value;
  if (t.name === 'link') for (const x of $$('[data-link]', t.form)) x.hidden = x.dataset.link !== t.value;
  if (t.name === 'dir') { $('[data-in]', t.form).hidden = t.value !== '1'; $('[data-out]', t.form).hidden = t.value === '1'; }
  if (t.dataset.k === 'product_id') $('[data-k=batch_id]', t.closest('.rl')).innerHTML = h`${batchOpts(t.value)}`;
  if (t.matches('[data-area]') && t.value) { const a = S.customers.filter((c) => c.area === t.value && !S.re.includes(c.id)); S.re.push(...a.map((c) => c.id)); toast(`${num(a.length)} مشتری اضافه شد.`); routeSheet(); }
  if (t.name === 'driver_id') $('[data-outside]', t.form).hidden = !!t.value;
  if (t.name === 'method') $('[data-due]', t.form).hidden = t.value !== 'چک';
});
// On a computer a file can also be dropped on the conversation, and a copied picture pasted into it.
const talking = () => S.me && S.page === 'chat' && S.arg && $('.say') && !document.querySelector('dialog[open]');
document.addEventListener('paste', (e) => { const l = [...(e.clipboardData?.files || [])]; if (!talking() || !l.length || e.clipboardData.types.includes('text/plain')) return; e.preventDefault(); addFiles(l, true); });
document.addEventListener('dragover', (e) => { if (talking() && e.dataTransfer?.types.includes('Files')) { e.preventDefault(); $('.talk').classList.add('drop'); } });
for (const n of ['dragleave', 'drop']) document.addEventListener(n, (e) => { if (n === 'drop' || !e.relatedTarget) $('.talk')?.classList.remove('drop'); });
document.addEventListener('drop', (e) => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); if (talking()) addFiles([...e.dataTransfer.files], true); });
addEventListener('hashchange', go); addEventListener('online', poll); document.addEventListener('visibilitychange', poll);

const pages = loadPages({ S, A, SUB, is, api, sheet, close, ask, go, render, head, tag, empty, select, field, submit, uname, docBtns, custField, ADMIN, SELL, ROLE, KINDS }), { drawTrip, showKey } = pages;
const own = ownPages({ S, A, SUB, api, sheet, close, ask, go, render, head, tag, empty, select, area, submit, invoice, docBtns, uname, ST, PAY });
for (const p of [pages, own]) { Object.assign(LOAD, p.LOAD); Object.assign(PAGE, p.PAGE); } Object.assign(DEEP, own.DEEP);
const twin = (s) => S.customers.find((c) => c.id !== s.customer_id && latin(c.phone).replace(/\D/g, '') === s.phone);

// ---------- sign in ----------
const shopMode = () => location.hash.startsWith('#/shop/') || location.hash === '#/shop';
const side = () => (shopMode() ? '/shop' : '');
const enter = () => { if (!shopMode()) return start(); store.set('mode', 'shop'); return shopGo(); };
let portal;
async function shopGo() {
  // A link sent by the factory carries the key: it is filled in, and only the button is left to press.
  const k = /^#\/shop\/key\/([A-Za-z0-9]{4})-?([A-Za-z0-9]{4})$/.exec(location.hash);
  if (k) { S.key = `${k[1]}-${k[2]}`.toUpperCase(); S.auth = 'key'; history.replaceState(null, '', '#/shop'); return auth(); }
  portal ||= shopPortal({ A, SUB, api, sheet, close, ask, tag, empty, select, area, field, submit, invoice, docBtns, ST, PST, PAY, onOut: () => { store.del('mode'); location.hash = '#/shop'; auth(); } });
  try { await portal.go(); } catch (e) { if (e.status === 401) return $('.auth')?.dataset.side === 'shop' ? undefined : auth(); /* the form is there already and may have text in it */ $('#app').innerHTML = h`<main style="max-width:460px;margin:auto"><div class="card">${empty('wifi', e.message, h`<button class="btn" data-do="shopRetry">تلاش دوباره</button>`)}</div></main>`; }
}
A.shopRetry = shopGo; Object.assign(A, noteActs);
setInterval(() => portal && shopMode() && portal.refresh().catch(() => {}), 40000);
// The test copy (miran-test.*) has its own database with sample data and one-tap sign-in; none of these accounts exist on the real site.
const DEMO = location.hostname.startsWith('miran-test.');
const DEMO_USERS = ['مدیر', 'مدیر فروش', 'ویزیتور تلفنی', 'ویزیتور حضوری', 'حسابدار', 'انباردار', 'راننده'].map((n, i) => ['DEMO-000' + (i + 1), n]);
A.demoIn = async (b) => { const f = $('.auth form'); if (f.elements.code) f.elements.code.value = b.dataset.p; else { f.elements.phone.value = b.dataset.p; f.elements.pass.value = 'miran-test'; } f.requestSubmit($('.formerr+button', f)); };
if (DEMO) document.body.insertAdjacentHTML('beforeend', '<div class="ribbon">نسخه آزمایشی</div>');
function auth(err = '') {
  const sh = shopMode();
  const m = sh ? (S.auth === 'join' && !S.need ? 'key' : S.auth || 'key') : 'key', n = S.need || {};
  const who = h`<div class="who"><button type="button" data-do="authSide" data-s="staff" aria-pressed="${!sh}">${icon('users')}همکار میران</button><button type="button" data-do="authSide" data-s="shop" aria-pressed="${sh}">${icon('shop')}مشتری / فروشگاه</button></div>`;
  // Everybody types only a code: a colleague's own code, or the key a shop got from the managers.
  const code = field('code', sh ? 'کلید خرید' : 'کد ورود', sh ? S.key || '' : '', h`class="ltr codein" required autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" maxlength="12" placeholder="XXXX-XXXX"`);
  const foot = (to, ic, t) => h`<div class="xtra"><button type="button" class="btn x-code" data-do="authTab" data-t="${to}">${icon(ic)}${t}</button><button type="button" class="btn x-guide" data-do="guide" data-shop="1">${icon('down')}راهنمای ورود و سفارش (PDF)</button></div>`;
  const body = !sh ? h`<form data-form="login">${who}<div><h1>ورود همکاران</h1><p class="mute">کد خودتان را وارد کنید. سیستم شما را می‌شناسد.</p></div>${code}${signBtn('ورود')}<p class="mute">کد ندارید یا گمش کرده‌اید؟ از مدیر بگیرید.</p></form>`
    : m === 'join' ? h`<form data-form="join">${who}<div><h1>به میران خوش آمدید</h1><p class="mute">فقط همین یک بار مشخصات فروشگاه را کامل کنید. بعدش مستقیم سفارش می‌دهید.</p></div>
      ${field('shop', 'نام فروشگاه', n.shop, h`required maxlength="100" autocomplete="organization"`)}${field('owner', 'نام و نام خانوادگی', n.owner, h`required maxlength="80" autocomplete="name"`)}${field('phone', 'شماره موبایل', n.phone, h`type="tel" class="ltr" required autocomplete="tel" placeholder="09…"`)}<div class="g2" style="grid-template-columns:1fr 1fr">${select('kind', 'نوع فروشگاه', [['', 'انتخاب'], ...KINDS], n.kind)}${field('area', 'منطقه', n.area, h`maxlength="60"`)}</div>${field('address', 'نشانی', n.address, h`required maxlength="300" autocomplete="street-address"`)}${placeField(n.lat)}${signBtn('ورود به خرید محصول', 'cart')}${foot('key', 'back', 'برگشت به ورود با کلید')}</form>`
    : m === 'pass' ? h`<form data-form="login">${who}<div><h1>ورود با شماره و رمز</h1><p class="mute">برای مشتری‌هایی که قبلاً با شماره و رمز ثبت‌نام کرده‌اند.</p></div>${field('phone', 'شماره موبایل', '', h`type="tel" class="ltr" required autocomplete="username" placeholder="09…"`)}${field('pass', 'رمز عبور', '', h`type="password" class="ltr" minlength="8" required autocomplete="current-password"`)}${signBtn('ورود')}${foot('key', 'key', 'ورود با کلید خرید')}</form>`
      : h`<form data-form="login">${who}<div><h1>ورود مشتریان</h1><p class="mute">کلیدی را که از کارخانه میران گرفته‌اید وارد کنید.</p></div>${code}${signBtn('ورود')}<p class="mute">کلید ندارید یا گمش کرده‌اید؟ از کارخانه یا ویزیتور خودتان بگیرید.</p>${foot('pass', 'phone', 'ورود با شماره و رمز')}</form>`;
  const demo = DEMO && m !== 'join' ? h`<div class="box demo"><b>ورود سریع آزمایشی</b><div class="df">${(sh ? [m === 'pass' ? ['09000000011', 'فروشگاه نمونه'] : ['DEMO-0011', 'فروشگاه نمونه']] : DEMO_USERS).map(([p, n]) => h`<button class="btn sm" data-do="demoIn" data-p="${p}">${n}</button>`)}</div></div>` : '';
  const side = h`${body}${demo}${inApp() || DEMO ? '' : h`<div class="box inst">${installBox()}</div>`}`, there = $('.auth>.form');
  // Switching between the forms leaves the brand panel alone, so its opening movement runs once.
  if (there) there.innerHTML = side; else $('#app').innerHTML = h`<div class="auth"><section class="form">${side}</section>${brand()}</div>`;
  $('.auth').dataset.side = sh ? 'shop' : 'staff';
  if (err) { const e = $('.formerr'); e.textContent = err; e.hidden = false; }
}

// ---------- database console (#/database) ----------
async function dbConsole() {
  stopPoll(); if ($('#sheet').open) close();
  try { const t = await api('/db/tables'); $('#app').innerHTML = h`<main style="margin:auto">${head('پایگاه داده میران', 'فقط خواندنی، به‌جز ساخت کد فعال‌سازی', h`<div class="row wrap"><button class="btn navy" data-do="dbExport">${icon('down')}پشتیبان کامل</button><button class="btn" data-do="dbOut">خروج</button></div>`)}<div class="chips">${t.map((x) => h`<button class="chip" data-do="dbTable" data-t="${x.name}">${x.name} <small>${num(x.n)}</small></button>`)}</div><section class="card" id="tbl"></section></main>`; await dbTable('users'); }
  catch (e) { if (e.status !== 401) toast(e.message, 'bad'); $('#app').innerHTML = h`<main style="max-width:460px;margin:auto"><form class="card stack" data-form="dblogin"><h1>ورود به پایگاه داده</h1>${field('user', 'نام کاربری', '', h`class="ltr" autocomplete="username" required`)}${field('pass', 'رمز', '', h`type="password" class="ltr" autocomplete="current-password" required`)}${signBtn('ورود')}</form></main>`; }
}
async function dbTable(t) {
  const r = await api('/db/table/' + t); for (const c of $$('.chip')) c.setAttribute('aria-pressed', c.dataset.t === t);
  $('#tbl').innerHTML = r.length ? h`<div class="tw" dir="ltr"><table><thead><tr>${Object.keys(r[0]).map((k) => h`<th>${k}</th>`)}${t === 'users' ? h`<th></th>` : ''}</tr></thead><tbody>${r.map((x) => h`<tr>${Object.values(x).map((v) => h`<td>${v ?? '—'}</td>`)}${t === 'users' ? h`<td><button class="btn sm" data-do="dbCode" data-id="${x.id}">کد</button></td>` : ''}</tr>`)}</tbody></table></div>` : h`${empty('db', 'این جدول خالی است.')}`;
}
/** Whoever was signed in on this device sees the page at once from the last data; the fresh data takes its place when it arrives. */
async function start() {
  const b = store.get('boot'), role = b?.me?.role; let first;
  if (role && !b.me.trial) { Object.assign(S, b, { stale: false }); first = go(); }
  if (!await boot()) return auth(); startPoll();
  if (!first || S.me.role !== role) return go();
  await first; if (S.me && !$('#sheet').open && !$('#picker').open && !document.activeElement?.matches('input,textarea,select')) render();
}
if (!location.hash && store.get('mode') === 'shop') location.hash = '#/shop';
if (location.hash === '#/database') dbConsole(); else if (shopMode()) shopGo(); else start().catch((e) => { auth(e.message); });
// The Android app carries these files itself. Everywhere else a new release replaces an open old page by itself, unless a window or a form is open.
if ('serviceWorker' in navigator) {
  const sw = navigator.serviceWorker;
  if (globalThis.MiranApp?.bundled) sw.getRegistrations().then((l) => l.forEach((r) => r.unregister())).catch(() => {});
  else {
    let fresh = false; const old = !!sw.controller, swap = () => { if (fresh && !$('#sheet').open && !$('#picker').open && !(document.activeElement?.matches('input,textarea,select') && document.activeElement.value)) location.reload(); };
    sw.addEventListener('controllerchange', () => { if (old && !fresh) { fresh = true; swap(); setInterval(swap, 5000); } });
    sw.register('/sw.js').then((r) => { document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); }); setInterval(() => r.update().catch(() => {}), 6e5); }).catch(() => {});
  }
}
