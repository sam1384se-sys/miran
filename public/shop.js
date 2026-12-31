// Shop owner portal: catalogue, own orders, own account. Talks only to /api/shop/*.
import { h, icon, playMenu, $, num, money, latin, fdate, fdt, fday, today, dateField, read, stretch, uid, toast, installBox, guideBox, hero, monthStart, skin } from './lib.js';
import { priceCart } from './pricing.js';
import { pickPlace } from './map.js';
import { live, mute, noteBox } from './live.js';
import { HOSTS } from './hosts.js';

/** The shelf and the basket for whoever buys for themselves: shops here, colleagues in own.js. x starts the action names. D: products, promos, cash, and the buyer's kind. */
export function buyDesk({ x, select, area, submit, PAY, date, done }) {
  const calc = (D, C) => priceCart(Object.entries(C.items).map(([i, q]) => [+i, q]), D.products, D.promos, D.kind ?? D.me.kind, today());
  const offers = (D, p) => D.promos.filter((r) => r.product_id === p.id && (!r.starts || r.starts <= today()) && (!r.ends || r.ends >= today())).map((r) => {
    const g = D.products.find((y) => y.id === r.gift_product_id); if (r.type === 'gift' && !g) return '';
    return h`<span class="tag ${r.type === 'gift' ? 'good' : 'go'}">${r.type === 'tier' ? `از ${num(r.min_qty)} ${p.unit}: ${num(r.price)} تومان` : `هر ${num(r.min_qty)} ${p.unit}، ${num(r.gift_qty)} ${g.unit} ${g.id === p.id ? '' : g.name} هدیه`}</span>`; });
  return {
    shelf(D, C, cat) {
      const cats = [...new Set(D.products.map((p) => p.category))];
      return h`<div class="chips"><button class="chip" data-do="${x}Cat" data-c="" aria-pressed="${!cat}">همه</button>${cats.map((c) => h`<button class="chip" data-do="${x}Cat" data-c="${c}" aria-pressed="${cat === c}">${c}</button>`)}</div>
      <div class="grid">${D.products.filter((p) => !cat || p.category === cat).map((p) => { const q = C.items[p.id]; return h`<article class="p ${q ? 'on' : ''}" style="${skin(p.tint)}"><button class="pic" data-do="${x}Inc" data-id="${p.id}" aria-label="افزودن ${p.name}"><img src="${p.image || '/img/logo.webp'}" alt="" loading="lazy"></button><div class="b"><div><h3>${p.name}</h3><div class="row wrap" style="gap:4px 8px"><span class="pr">${p.price ? money(p.price) : h`<span class="mute">قیمت هنگام تأیید</span>`}</span><small>هر ${p.unit}</small></div>${offers(D, p)}</div>
        <div class="step"><button data-do="${x}Inc" data-id="${p.id}" aria-label="بیشتر">${icon('plus')}</button><input id="s${p.id}" data-q="${x}" data-id="${p.id}" value="${q ? num(q) : ''}" placeholder="۰" inputmode="decimal" autocomplete="off" aria-label="تعداد ${p.name}"><button data-do="${x}Dec" data-id="${p.id}" aria-label="کمتر">${icon('minus')}</button></div></div></article>`; })}</div>`;
    },
    cart(D, C) { const { lines, subtotal } = calc(D, C), pct = C.pay_method === 'نقد' ? D.cash : 0, tot = Math.round(subtotal * (1 - pct / 100)); return h`<form class="stack" data-form="${x}Order"><h2>${x === 'own' ? 'سبد خرید' : 'سبد سفارش'}</h2>
    ${lines.length ? h`<div>${lines.map((l) => h`<div class="line"><span>${l.name}<br>${l.qty ? h`<small>${num(l.qty)} ${l.unit}${l.price < l.base ? h` × ${num(l.price)} <s>${num(l.base)}</s>` : ''}</small>` : ''}${l.gift ? h`<span class="tag good">${num(l.gift)} ${l.unit} هدیه</span>` : ''}</span><span class="row">${l.price ? money(Math.round(l.qty * l.price)) : l.qty ? h`<small>قیمت هنگام تأیید</small>` : ''}${l.qty ? h`<button type="button" class="ic" data-do="${x}Rm" data-id="${l.id}" aria-label="حذف ${l.name}">${icon('trash')}</button>` : ''}</span></div>`)}</div>` : h`<p class="mute">هنوز محصولی انتخاب نشده.</p>`}
    ${select('pay_method', 'روش پرداخت', PAY, C.pay_method)}${dateField('delivery_date', date, C.delivery_date)}${area('note', 'توضیحات', C.note)}${D.cash ? h`<p class="mute">پرداخت نقدی ${num(D.cash)}٪ تخفیف دارد.</p>` : ''}<div class="sum">${pct ? h`<div><span>جمع</span><span>${money(subtotal)}</span></div><div><span>تخفیف نقدی ${num(pct)}٪</span><span>${money(subtotal - tot)}</span></div>` : ''}<div class="tot"><span>قابل پرداخت</span><span>${money(tot)}</span></div></div>${submit(done)}</form>`; },
    bar: (D, C) => h`<button class="cartbar" data-do="${x}Cart">${icon('cart')}<span>${num(Object.keys(C.items).length)} محصول</span><span class="end">${money(calc(D, C).subtotal)}</span></button>`,
    sync(C) { const f = $('#sheet').open ? $(`#sheet [data-form=${x}Order]`) : $(`.cart [data-form=${x}Order]`); if (!f) return; C.pay_method = f.elements.pay_method.value; C.note = f.elements.note.value; try { C.delivery_date = read(f).delivery_date; } catch { /* date half chosen */ } },
    put(C, id, q) { q = Math.max(0, Math.min(1e6, Math.round(q * 1000) / 1000)) || 0; if (q) C.items[id] = q; else delete C.items[id]; },
  };
}

export function shopPortal({ A, SUB, api, sheet, close, ask, tag, empty, select, area, field, submit, invoice, docBtns, ST, PST, PAY, onOut }) {
  let D = null, page = 'sell', cat = '';
  const key = () => 'miran.shopcart.' + D.me.phone;
  const fresh = () => ({ uid: uid(), items: {}, pay_method: 'نقد', note: '', delivery_date: '' });
  let C = null;
  const keep = () => { try { localStorage.setItem(key(), JSON.stringify(C)); } catch { /* storage blocked */ } };
  const TABS = [['sell', 'سفارش', 'cart'], ['orders', 'سفارش‌های من', 'orders'], ['account', 'حساب من', 'me']];
  const nav = () => TABS.map(([k, t, i]) => h`<a href="#/shop/${k}" ${page === k ? h`aria-current="page"` : ''}>${icon(i)}<span>${t}</span></a>`);
  const desk = buyDesk({ x: 'shop', select, area, submit, PAY, date: 'تاریخ ارسال دلخواه (اختیاری)', done: 'ثبت سفارش' }), cart = () => desk.cart(D, C);
  const mine = () => {
    const m = monthStart(), ok = D.orders.filter((o) => ['approved', 'shipped', 'delivered'].includes(o.status) && new Date(Date.parse(o.created_at) + 126e5).toISOString().slice(0, 10) >= m), wait = D.orders.filter((o) => o.status === 'submitted').length;
    return hero('خرید این ماه من', money(ok.reduce((s, o) => s + o.total, 0)), `${num(ok.length)} سفارش تأییدشده · ${num(wait)} در انتظار تأیید`);
  };
  const P = {
    sell() {
      const n = Object.keys(C.items).length;
      return h`<div class="top"><div class="grow"><h1>${D.me.shop}</h1><p>محصول‌ها را بزنید و سفارش دهید.</p></div></div>${mine()}<div class="pos"><div class="stack">${desk.shelf(D, C, cat)}</div><aside class="card cart">${cart()}</aside></div>
      ${n ? desk.bar(D, C) : ''}`;
    },
    orders: () => h`<div class="top"><h1 class="grow">سفارش‌های من</h1></div>${D.orders.length ? h`<div class="lgrid">${D.orders.map((o) => h`<button class="item" data-do="shopOrd" data-id="${o.id}"><span class="grow"><b>سفارش ${num(o.id)}</b><span>${fdt(o.created_at)} · ${num(o.items.length)} محصول</span></span><span style="text-align:left">${tag(ST[o.status])}<br><b>${o.total ? money(o.total) : 'بدون قیمت'}</b></span></button>`)}</div>` : h`<div class="card">${empty('orders', 'هنوز سفارشی ندارید.', h`<a class="btn pri" href="#/shop/sell">اولین سفارش</a>`)}</div>`}`,
    account: () => h`<div class="top"><div class="grow"><h1>${D.me.shop}</h1><p>${D.me.owner}</p></div></div>${hero(D.me.balance < 0 ? 'بستانکاری شما' : 'مانده بدهی شما', money(Math.abs(D.me.balance)), D.me.visitor ? `همکار مسئول شما: ${D.me.visitor}` : '')}
      <div class="two"><section class="card"><h2>پرداخت‌های من</h2>${D.payments.length ? h`<div class="list">${D.payments.map((p) => h`<div class="item"><span class="grow"><b>${money(p.amount)}</b><span>${p.method} · ${fday(p.created_at)}${p.due_date ? ` · سررسید ${fdate(p.due_date)}` : ''}</span></span>${tag(PST[p.status])}</div>`)}</div>` : empty('money', 'پرداختی ثبت نشده.')}</section>
      <section class="card stack"><h2>موقعیت فروشگاه</h2><p class="mute">${D.me.lat ? `روی نقشه ثبت شده است: ${[D.me.area, D.me.address].filter(Boolean).join('، ')}` : 'ثبت نشده. برای اینکه ویزیتور و ماشین پخش راحت پیدایتان کنند، روی نقشه مشخص کنید.'}</p><button class="btn ${D.me.lat ? '' : 'pri'}" data-do="shopPlace">${icon('pin')}${D.me.lat ? 'تغییر موقعیت' : 'انتخاب روی نقشه'}</button></section>
      <form class="card stack" data-form="shopInfo"><h2>مشخصات فروشگاه</h2><p class="mute">همکاران میران با همین مشخصات شما را می‌شناسند.</p>${field('shop', 'نام فروشگاه', D.me.shop, h`required maxlength="100"`)}${field('owner', 'نام و نام خانوادگی', D.me.owner, h`required maxlength="80"`)}${field('area', 'منطقه', D.me.area, h`maxlength="60"`)}${field('address', 'نشانی', D.me.address, h`required maxlength="300"`)}${submit('ذخیره مشخصات')}</form>
      ${D.me.keyed ? h`<section class="card stack"><h2>ورود با کلید</h2><p>با کلید خودتان وارد می‌شوید و بعد از خروج هم همان کلید کار می‌کند. کلید را به کسی ندهید. اگر گم شد، از کارخانه کلید تازه بگیرید.</p><button type="button" class="btn" data-do="shopOut">${icon('out')}خروج از حساب</button></section>` : h`<form class="card stack" data-form="shopPass"><h2>تغییر رمز عبور</h2>${field('old', 'رمز فعلی', '', h`type="password" autocomplete="current-password" required`)}${field('pass', 'رمز جدید (حداقل ۸ حرف)', '', h`type="password" minlength="8" autocomplete="new-password" required`)}${submit('ذخیره رمز جدید')}<button type="button" class="btn" data-do="shopOut">${icon('out')}خروج از حساب</button></form>`}<section class="card stack">${noteBox()}${guideBox(true)}${installBox()}${HOSTS.includes(location.host) ? h`<h2>آدرس پشتیبان</h2><p class="mute">اگر آدرس اصلی باز نشد، با همین ${D.me.keyed ? 'کلید' : 'شماره و رمز'} از اینجا وارد شوید: <bdi>${HOSTS[1]}</bdi></p>` : ''}</section></div>`,
  };
  function draw() {
    const f = document.activeElement?.id;
    $('#app').innerHTML = h`<div class="shell ${page === 'sell' && Object.keys(C.items).length ? 'has-bar' : ''}"><nav class="side" aria-label="منوی اصلی"><div class="logo"><img src="/img/logo.webp" alt="میران"><span>سفارش آنلاین میران</span></div>${nav()}</nav><main>${P[page]()}</main><nav class="tabbar three" aria-label="منوی پایین">${nav()}</nav></div>`; playMenu(page);
    if (f) $('#' + CSS.escape(f))?.focus();
    if ($('#sheet').open && $('#sheet [data-form=shopOrder]')) sheet('سبد سفارش', cart());
  }
  const sync = () => desk.sync(C);
  const set = (id, q) => { sync(); desk.put(C, id, q); keep(); draw(); };
  const guard = async (f) => { try { return await f(); } catch (e) { if (e.status === 401 && D) { D = null; onOut(); } throw e; } };
  async function load() {
    D = await guard(() => api('/shop/bootstrap')); live('shop:' + D.me.phone);
    if (!C) { try { C = JSON.parse(localStorage.getItem(key())); } catch { /* corrupt or blocked */ } C ||= fresh(); }
    for (const id of Object.keys(C.items)) if (!D.products.some((p) => p.id === +id)) delete C.items[id];
  }
  Object.assign(A, {
    shopCat: (b) => { sync(); cat = b.dataset.c; draw(); }, shopInc: (b) => set(b.dataset.id, (C.items[b.dataset.id] || 0) + 1), shopDec: (b) => set(b.dataset.id, (C.items[b.dataset.id] || 0) - 1), shopRm: (b) => set(b.dataset.id, 0),
    shopCart: () => { sync(); sheet('سبد سفارش', cart()); },
    shopOrd: (b) => { const o = D.orders.find((x) => x.id === +b.dataset.id); sheet(`سفارش ${num(o.id)}`, h`<div class="row wrap">${tag(ST[o.status])}${o.status_note ? h`<span class="mute">${o.status_note}</span>` : ''}</div>${invoice({ ...o, shop: D.me.shop, owner: D.me.owner, address: D.me.address, uname: D.me.visitor })}${o.docs.length ? h`<div class="df">${docBtns(o.docs)}</div>` : ''}<div class="df"><button class="btn pri" data-do="shopAgain" data-id="${o.id}">سفارش دوباره همین‌ها</button>${o.status === 'submitted' && o.online ? h`<button class="btn" data-do="shopCancel" data-id="${o.id}">لغو سفارش</button>` : ''}</div>`, 'lg'); },
    shopAgain: (b) => { const o = D.orders.find((x) => x.id === +b.dataset.id); C = fresh(); let gone = 0; for (const i of o.items) if (i.qty) { if (D.products.some((p) => p.id === i.product_id)) C.items[i.product_id] = i.qty; else gone++; } keep(); close(); if (gone) toast(`${num(gone)} محصول دیگر موجود نیست.`, 'bad'); location.hash = '#/shop/sell'; if (page === 'sell') draw(); },
    shopCancel: async (b) => { if (!await ask('لغو سفارش', 'سفارش لغو شود؟', 'لغو سفارش')) return; await guard(() => api(`/shop/orders/${b.dataset.id}/cancel`, {})); toast('سفارش لغو شد.'); close(); await load(); draw(); },
    shopPlace: async () => {
      const p = await pickPlace(D.me); if (!p) return; const f = $('[data-form=shopInfo]'), typed = f && { shop: f.elements.shop.value, owner: f.elements.owner.value };
      const r = await guard(() => api('/shop/place', p)); await load(); draw();
      const n = $('[data-form=shopInfo]'); if (n && typed) for (const k in typed) n.elements[k].value = typed[k];
      if (r.address) toast('موقعیت، منطقه و نشانی ثبت شد. پلاک یا نشانه نزدیک را هم به نشانی اضافه کنید.'); else toast(r.area ? 'موقعیت و منطقه ثبت شد. نقشه نام این خیابان را ندارد؛ نشانی را خودتان بنویسید.' : 'موقعیت ثبت شد، ولی نقشه نشانی این نقطه را پیدا نکرد. منطقه و نشانی را خودتان بنویسید.');
    },
    shopOut: async () => { await api('/shop/logout', {}); mute(); D = null; C = null; onOut(); },
  });
  Object.assign(SUB, {
    async shopOrder() {
      sync(); const items = Object.entries(C.items).map(([product_id, qty]) => ({ product_id: +product_id, qty })); if (!items.length) throw new Error('حداقل یک محصول انتخاب کنید.');
      const r = await guard(() => api('/shop/orders', { uid: C.uid, items, pay_method: C.pay_method, note: C.note, delivery_date: C.delivery_date }));
      C = fresh(); keep(); if ($('#sheet').open) close(); toast(`سفارش ${num(r.id)} ثبت شد. پس از تأیید کارخانه ارسال می‌شود.`); await load(); location.hash = '#/shop/orders';
    },
    async shopInfo(d) { await guard(() => api('/shop/profile', d)); await load(); draw(); toast('مشخصات فروشگاه ذخیره شد.'); },
    async shopPass(d, f) { await guard(async () => api('/shop/password', { old: await stretch(D.me.phone, d.old), key: await stretch(D.me.phone, d.pass) })); f.reset(); toast('رمز عبور عوض شد.'); },
  });
  document.addEventListener('change', (e) => { const t = e.target; if (!D) return; if (t.dataset.q === 'shop') setTimeout(() => set(t.dataset.id, +latin(t.value).replace(/[^\d.]/g, ''))); else if (t.closest('[data-form=shopOrder]')) { sync(); keep(); if (t.name === 'pay_method') draw(); } });
  return {
    async go() { const p = location.hash.split('/')[2]; page = P[p] ? p : 'sell'; if ($('#sheet').open) close(); await load(); draw(); scrollTo(0, 0); const o = location.hash.split('/')[3]; if (page === 'orders' && o) { history.replaceState(null, '', '#/shop/orders'); if (D.orders.some((x) => x.id === +o)) A.shopOrd({ dataset: { id: o } }); } },
    async refresh() { if (D && page === 'orders' && !document.hidden && !$('#sheet').open) { await load(); draw(); } },
  };
}
