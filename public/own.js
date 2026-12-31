// «خرید من»: what the factory's own people buy for themselves. Talks only to /api/own.
import { h, icon, num, money, latin, fdt, today, uid, toast, hero, monthStart } from './lib.js';
import { buyDesk } from './shop.js';

const SOLD = ['approved', 'shipped', 'delivered'];
const iran = (t) => new Date(Date.parse(t) + 126e5).toISOString().slice(0, 10);

export function ownPages({ S, A, SUB, api, sheet, close, ask, go, render, head, tag, empty, select, area, submit, invoice, docBtns, uname, ST, PAY }) {
  const desk = buyDesk({ x: 'own', select, area, submit, PAY, date: 'تاریخ دلخواه برای تحویل (اختیاری)', done: 'ثبت خرید' });
  let C = null, who = 0, tab = 'buy', cat = '';
  const key = () => 'miran.own.' + S.me.id, fresh = () => ({ uid: uid(), items: {}, pay_method: 'نقد', note: '', delivery_date: '' });
  const keep = () => { try { localStorage.setItem(key(), JSON.stringify(C)); } catch { /* storage blocked */ } };
  const on = () => S.me && S.page === 'own' && S.data?.products, sync = () => { if (C) desk.sync(C); };
  const draw = () => { render(); if (document.querySelector('#sheet[open] [data-form=ownOrder]')) sheet('سبد خرید', desk.cart(S.data, C)); };
  const set = (id, q) => { sync(); desk.put(C, id, q); keep(); draw(); };
  const find = (id) => S.data.orders.find((o) => o.id === +id);
  const show = (id) => { const o = find(id); if (!o) return toast('این خرید پیدا نشد.', 'bad'); sheet(`خرید ${num(o.id)}`, h`<div class="row wrap">${tag(ST[o.status])}${o.status_note ? h`<span class="mute">${o.status_note}</span>` : ''}</div>${step(o)}${invoice({ ...o, source: 'staff', shop: uname(S.me) })}${o.docs.length ? h`<div class="df">${docBtns(o.docs)}</div>` : ''}<div class="df"><button class="btn pri" data-do="ownAgain" data-id="${o.id}">خرید دوباره همین‌ها</button>${o.status === 'submitted' ? h`<button class="btn" data-do="ownCancel" data-id="${o.id}">لغو خرید</button>` : ''}</div>`, 'lg'); };
  const step = (o) => { const t = { submitted: 'منتظر تأیید مدیر فروش است.', approved: o.docs.length ? 'حواله صادر شده. جنس را از انبار کارخانه بگیرید.' : 'مدیر فروش تأیید کرد. منتظر حواله و فاکتور حسابداری است.' }[o.status]; return t ? h`<p class="mute">${t}</p>` : ''; };

  function own() {
    const D = S.data, l = D.orders, wait = l.filter((o) => o.status === 'submitted').length, ok = l.filter((o) => SOLD.includes(o.status) && iran(o.created_at) >= monthStart()), n = Object.keys(C.items).length;
    const tabs = h`<div class="chips">${[['buy', 'محصولات'], ['list', `خریدهای من${l.length ? ` (${num(l.length)})` : ''}`]].map(([k, t]) => h`<button class="chip" data-do="ownTab" data-t="${k}" aria-pressed="${tab === k}">${t}</button>`)}</div>`;
    return h`${head('خرید من', 'برای خودتان بخرید. مدیر فروش تأیید می‌کند و حسابداری حواله و فاکتور می‌دهد.')}
    ${hero(D.balance < 0 ? 'بستانکاری من' : 'مانده بدهی من', money(Math.abs(D.balance)), `این ماه ${num(ok.length)} خرید تأییدشده · ${num(wait)} در انتظار تأیید`)}${tabs}
    ${tab === 'buy' ? h`<div class="pos"><div class="stack">${desk.shelf(D, C, cat)}</div><aside class="card cart">${desk.cart(D, C)}</aside></div>${n ? desk.bar(D, C) : ''}`
      : l.length ? h`<div class="lgrid">${l.map((o) => h`<button class="item" data-do="ownOrd" data-id="${o.id}"><span class="grow"><b>خرید ${num(o.id)}</b><span>${fdt(o.created_at)} · ${num(o.items.length)} محصول</span></span><span style="text-align:left">${tag(ST[o.status])}<br><b>${o.total ? money(o.total) : 'بدون قیمت'}</b></span></button>`)}</div>` : h`<div class="card">${empty('bag', 'هنوز خریدی ثبت نکرده‌اید.', h`<button class="btn pri" data-do="ownTab" data-t="buy">اولین خرید</button>`)}</div>`}`;
  }
  async function load() {
    const D = await api('/own');
    if (who !== S.me.id) { who = S.me.id; tab = 'buy'; cat = ''; C = null; try { C = JSON.parse(localStorage.getItem(key())); } catch { /* corrupt or blocked */ } C ||= fresh(); }
    for (const id of Object.keys(C.items)) if (!D.products.some((p) => p.id === +id)) delete C.items[id];
    return D;
  }

  Object.assign(A, {
    ownTab: (b) => { sync(); tab = b.dataset.t; render(); }, ownCat: (b) => { sync(); cat = b.dataset.c; render(); },
    ownInc: (b) => set(b.dataset.id, (C.items[b.dataset.id] || 0) + 1), ownDec: (b) => set(b.dataset.id, (C.items[b.dataset.id] || 0) - 1), ownRm: (b) => set(b.dataset.id, 0),
    ownCart: () => { sync(); sheet('سبد خرید', desk.cart(S.data, C)); }, ownOrd: (b) => show(b.dataset.id),
    ownAgain: (b) => { const o = find(b.dataset.id); let gone = 0; C = fresh(); for (const i of o.items) if (i.qty) { if (S.data.products.some((p) => p.id === i.product_id)) C.items[i.product_id] = i.qty; else gone++; } keep(); close(); tab = 'buy'; cat = ''; render(); scrollTo(0, 0); if (gone) toast(`${num(gone)} محصول دیگر موجود نیست.`, 'bad'); },
    ownCancel: async (b) => { if (!await ask('لغو خرید', 'این خرید لغو شود؟', 'لغو خرید')) return; await api(`/own/${b.dataset.id}/cancel`, {}); toast('خرید لغو شد.'); await go(); },
  });
  SUB.ownOrder = async () => {
    sync(); const items = Object.entries(C.items).map(([product_id, qty]) => ({ product_id: +product_id, qty })); if (!items.length) throw new Error('حداقل یک محصول انتخاب کنید.');
    const r = await api('/own/orders', { uid: C.uid, items, pay_method: C.pay_method, note: C.note, delivery_date: C.delivery_date });
    C = fresh(); keep(); tab = 'list'; toast(`خرید ${num(r.id)} ثبت شد و برای تأیید مدیر فروش رفت.`); await go();
  };
  document.addEventListener('change', (e) => { const t = e.target; if (!on()) return; if (t.dataset.q === 'own') setTimeout(() => set(t.dataset.id, +latin(t.value).replace(/[^\d.]/g, ''))); else if (t.closest('[data-form=ownOrder]')) { sync(); keep(); if (t.name === 'pay_method') draw(); } });
  return { LOAD: { own: load }, PAGE: { own }, DEEP: { own: async (id) => { tab = 'list'; render(); show(id); } }, bar: () => tab === 'buy' && !!C && Object.keys(C.items).length > 0 };
}
