// Loads for the warehouse, the driver's round, and sign-in keys for shops.
import { h, icon, $, $$, num, money, fdate, fdt, ftime, fweek, today, latin, toast, hero, geo } from './lib.js';
import { stopsMap, goView, goMount, google, pickPlace } from './map.js';

const far = (m) => (m < 950 ? `${num(Math.max(1, Math.round(m / 50)) * 50)} متر` : `${num(Math.round(m / 100) / 10)} کیلومتر`);
const long = (s) => { const t = Math.max(1, Math.round(s / 60)), a = Math.floor(t / 60), b = t % 60; return [a && `${num(a)} ساعت`, (b || !a) && `${num(b)} دقیقه`].filter(Boolean).join(' و '); };
const colleague = (o) => o.source === 'staff'; // bought for themselves: handed over at the factory
const where = (o) => (colleague(o) ? 'تحویل در کارخانه' : [o.area, o.address].filter(Boolean).join('، ') || 'نشانی ثبت نشده');
const call = (o) => (o.phone ? h`<a class="ic" href="tel:${latin(o.phone)}" aria-label="تماس با ${o.shop}">${icon('phone')}</a>` : '');
const goodsOf = (l) => h`<ul class="goodl">${l.map((i) => h`<li><span>${i.name}</span><b>${num(i.qty)} ${i.unit}</b></li>`)}</ul>`;

export function loadPages({ S, A, SUB, is, api, sheet, close, ask, go, render, head, tag, empty, select, field, submit, uname, docBtns, custField, ADMIN, SELL, ROLE, KINDS }) {
  const drivers = () => S.users.filter((u) => u.role === 'driver' && u.status !== 'disabled'), mine = () => S.me.role === 'driver', wh = () => S.me.role === 'warehouse';
  const papers = (o) => h`${docBtns(o.docs)}${o.docs.length > 1 ? h`<button class="btn" data-do="docOpen" data-id="${o.docs.map((d) => d.id).join()}">${icon('print')}چاپ هر دو</button>` : ''}`;
  const about = (o) => h`${o.delivery_date ? h`<p>${icon('cal')} تاریخ ارسال: ${fdate(o.delivery_date)}${o.delivery_date < today() ? h` <span class="tag bad">گذشته</span>` : ''}</p>` : ''}${o.note ? h`<p class="mute">توضیح سفارش: ${o.note}</p>` : ''}${o.status_note ? h`<p class="formerr">${o.status_note}</p>` : ''}`;
  const noDriver = () => h`<p class="mute">${is(ADMIN) ? h`هنوز راننده‌ای در سامانه نیست. از <a href="#/users">کاربران</a> برایش کد با نقش «راننده» بسازید.` : 'هنوز راننده‌ای در سامانه نیست. از مدیر بخواهید برای راننده کد بسازد.'}</p>`;

  // ---------- warehouse and managers ----------
  const loadCard = (o) => {
    const way = o.docs.some((d) => d.kind === 'waybill'), l = drivers();
    return h`<article class="card stack loadc"><div class="row"><span class="grow"><b>${o.shop}</b>${colleague(o) ? h` <span class="tag on">پرسنل</span>` : ''}<br><span class="mute">سفارش ${num(o.id)}</span></span>${tag(o.status === 'shipped' ? ['در راه', 'go'] : o.status === 'delivered' ? ['تحویل شد', 'good'] : way ? [colleague(o) ? 'آماده تحویل' : 'آماده بارگیری', 'wait'] : ['منتظر حواله', ''])}</div>
      <p>${where(o)}</p>${goodsOf(o.items)}${about(o)}
      ${o.docs.length ? h`<div class="df">${papers(o)}</div>` : h`<p class="mute">حسابدار هنوز حواله و فاکتور را صادر نکرده است. جنس‌ها را از حالا می‌شود کنار گذاشت.</p>`}
      ${o.status === 'delivered' ? h`<p class="mute">${o.driver ? `${o.driver}، ` : ''}ساعت ${ftime(o.delivered_at)}</p>` : l.length && !colleague(o) ? h`<label class="f"><span>راننده</span><select data-driver="${o.id}"><option value="">انتخاب نشده</option>${l.map((u) => h`<option value="${u.id}" ${u.id === o.driver_id ? 'selected' : ''}>${uname(u)}</option>`)}</select></label>` : ''}
      ${o.status === 'approved' && way ? h`<div class="df"><button class="btn pri" data-do="${colleague(o) ? 'loadHand' : 'loadOut'}" data-id="${o.id}">${icon(colleague(o) ? 'check' : 'truck')}${colleague(o) ? 'تحویل خریدار شد' : 'تحویل راننده شد'}</button></div>` : ''}</article>`;
  };
  function loads() {
    const l = S.data.loads, has = (o) => o.docs.some((d) => d.kind === 'waybill'), ready = l.filter((o) => o.status === 'approved' && has(o)), wait = l.filter((o) => o.status === 'approved' && !has(o)), road = l.filter((o) => o.status === 'shipped'), done = l.filter((o) => o.status === 'delivered');
    const part = (t, x, i, none) => (x.length || none ? h`<section class="stack loadp"><h2>${t} <small>${num(x.length)}</small></h2>${x.length ? h`<div class="lgrid">${x.map(loadCard)}</div>` : h`<div class="card">${empty(i, none)}</div>`}</section>` : '');
    const team = drivers().map((u) => ({ u, n: road.filter((o) => o.driver_id === u.id).length, w: ready.filter((o) => o.driver_id === u.id).length }));
    return h`${wh() ? head(`سلام ${S.me.first || uname(S.me)}`, `${fweek()} · ${ROLE[S.me.role]}`) : ''}${hero('بارهای آماده ارسال', h`${num(ready.length)} <small>بار</small>`, h`${num(road.length)} بار در راه · ${num(done.length)} بار امروز تحویل شد`)}
    ${head('ارسال بار', 'بعد از تأیید سفارش و صدور حواله، بار اینجا آماده می‌شود و به راننده می‌رسد.')}
    ${team.length ? h`<div class="lgrid">${team.map(({ u, n, w }) => { const t = h`${icon('truck')}<span class="grow"><b>${uname(u)}</b><span>${num(n)} بار در راه · ${num(w)} بار منتظر بارگیری</span></span>`; return is(ADMIN) ? h`<a class="item" href="#/trip/${u.id}">${t}<span class="tag go">مسیر</span></a>` : h`<div class="item">${t}</div>`; })}</div>` : noDriver()}
    ${part('آماده بارگیری', ready, 'truck', 'بار آماده‌ای نیست. با صدور حواله، بار اینجا می‌آید.')}${part('تأیید شده، منتظر حواله', wait)}${part('در راه', road)}${part('تحویل‌شده امروز', done)}`;
  }

  // ---------- the driver's round ----------
  const who = () => (mine() ? S.me.id : drivers().some((u) => u.id === +S.arg) ? +S.arg : drivers()[0]?.id);
  const pay = (o) => h`<span class="mute">${money(o.total)} · ${o.pay_method}</span>`;
  const stopCard = (s, i) => h`<li class="card stop ${i === 0 && S.data.moving ? 'nextup' : ''}"><span class="no">${num(i + 1)}</span><div class="grow"><b>${s.shop}</b><p class="mute">${where(s)}</p><p class="legw">${icon('route')}${far(s.m)}، حدود ${long(s.s)}${s.rough ? h` <span class="tag wait">جای تقریبی از روی نشانی</span>` : ''}</p></div>
    <div class="row">${call(s)}<button class="ic" data-do="tripNav" data-i="${i}" aria-label="مسیریابی به ${s.shop}">${icon('pin')}</button></div>${stopOrders(s)}</li>`;
  const stopOrders = (s) => h`<div class="stopo">${s.orders.map((o) => h`<div class="stack"><div class="row wrap"><b>سفارش ${num(o.id)}</b>${pay(o)}</div>${goodsOf(o.items)}${about(o)}<div class="df">${docBtns(o.docs)}</div></div>`)}
    <div class="df">${mine() && s.orders[0].status === 'shipped' ? h`<button class="btn pri" data-do="tripDone" data-id="${s.orders.map((o) => o.id).join()}" data-n="${s.shop}">${icon('check')}تحویل شد</button><button class="btn" data-do="tripNo" data-id="${s.orders.map((o) => o.id).join()}" data-n="${s.shop}">تحویل نشد</button>` : ''}${mine() && (s.rough || s.lat === null) ? h`<button class="btn" data-do="tripPlace" data-id="${s.id}">${icon('pin')}ثبت جای درست فروشگاه</button>` : ''}</div></div>`;
  function trip() {
    const d = S.data, l = drivers(), id = who(), u = S.users.find((x) => x.id === id);
    if (!d) return h`${head('مسیر راننده‌ها')}<div class="card">${empty('truck', 'هنوز راننده‌ای در سامانه نیست. از «کاربران» برایش کد با نقش «راننده» بسازید.', h`<a class="btn pri" href="#/users">ساخت کد راننده</a>`)}</div>`;
    const n = d.stops.length, all = n + d.lost.length + d.again.length, plain = (t, m, x) => h`<section class="stack loadp"><h2>${t}</h2><p class="mute">${m}</p><ol class="stops">${x.map((s) => h`<li class="card stop"><span class="no">؟</span><div class="grow"><b>${s.shop}</b><p class="mute">${where(s)}</p></div><div class="row">${call(s)}</div>${stopOrders(s)}</li>`)}</ol></section>`;
    return h`${mine() ? head(`سلام ${S.me.first || uname(S.me)}`, `${fweek()} · ${ROLE.driver}`) : head('مسیر راننده‌ها', 'بهترین ترتیب را خود سامانه می‌چیند.', h`<button class="btn" data-do="factorySet">${icon('pin')}محل کارخانه</button>`)}
    ${mine() ? '' : h`<div class="chips">${l.map((x) => h`<a class="chip" href="#/trip/${x.id}" aria-pressed="${x.id === id}">${uname(x)}</a>`)}</div>`}
    ${hero(mine() ? 'مسیر من' : `مسیر ${uname(u)}`, h`${num(all)} <small>مقصد</small>`, n ? h`${far(d.m)} · حدود ${long(d.s)} رانندگی · ${num(d.done.length)} بار امروز تحویل شد` : h`${num(d.done.length)} بار امروز تحویل شد`)}
    ${n && !d.moving ? h`<p class="notice2">${icon('clock')}<span>این مسیرِ بار بعدی است. وقتی انباردار بار را تحویل داد، دکمه‌های تحویل روشن می‌شود.</span></p>` : ''}
    ${n ? h`<section class="card mapcard"><div id="tripmap" class="map"></div><div class="df"><button class="btn pri" data-do="tripNav" data-i="0">${icon('route')}برو به ${d.moving ? 'بعدی' : 'اولی'}: ${d.stops[0].shop}</button>${mine() ? h`<button class="btn" data-do="tripHere">${icon('pin')}مسیر از جایی که هستم</button>` : ''}${n > 1 ? h`<a class="btn" target="_blank" rel="noopener noreferrer" href="${google(d.stops.slice(0, 10))}">کل مسیر در گوگل‌مپ</a>` : ''}</div>
      <p class="mute">${d.road ? 'ترتیب از روی زمان رانندگی در خیابان‌ها چیده شده و ترافیک لحظه‌ای را حساب نمی‌کند. نشان و گوگل‌مپ ترافیک را هم می‌بینند.' : 'سرویس خیابان‌ها جواب نداد؛ ترتیب از روی فاصله‌ها چیده شد. مسیر دقیق را نشان یا گوگل‌مپ نشان می‌دهد.'} برگشت به کارخانه از آخرین مقصد ${far(d.back.m)} است.</p></section>
      <ol class="stops">${d.stops.map(stopCard)}</ol>` : ''}
    ${d.lost.length ? plain('روی نقشه پیدا نشد', 'نشانی این فروشگاه‌ها روی نقشه نیست. تماس بگیرید و جای درست را ثبت کنید تا وارد مسیر شوند.', d.lost) : ''}
    ${d.again.length ? plain('تحویل نشد، آخر مسیر دوباره سر بزنید', 'این‌ها از مسیر الان کنار رفته‌اند. بعد از بقیه مقصدها، خودشان به مسیر برمی‌گردند.', d.again) : ''}
    ${all ? '' : h`<div class="card">${empty('truck', mine() ? 'الان باری برای شما نیست. وقتی بار تازه برسد، همین‌جا با بهترین مسیر می‌آید.' : 'الان باری به نام این راننده نیست. از «ارسال بار» راننده هر بار را انتخاب کنید.')}</div>`}
    ${d.later.length ? h`<section class="stack loadp"><h2>بار بعدی، هنوز در انبار</h2><div class="list">${d.later.map((o) => h`<div class="item"><span class="grow"><b>${o.shop}</b><span>سفارش ${num(o.id)} · ${where(o)}</span></span></div>`)}</div></section>` : ''}
    ${d.done.length ? h`<section class="stack loadp"><h2>تحویل‌شده امروز</h2><div class="list">${d.done.map((o) => h`<div class="item">${icon('check')}<span class="grow"><b>${o.shop}</b><span>سفارش ${num(o.id)} · ساعت ${ftime(o.delivered_at)}</span></span></div>`)}</div></section>` : ''}`;
  }
  const drawTrip = () => { const el = $('#tripmap'), d = S.data; if (el) stopsMap('trip', el, d.stops.map((s, i) => ({ ...s, no: i + 1, next: i === 0 && d.moving })), (s) => A.tripNav({ dataset: { i: s.no - 1 } }), d); };

  // ---------- keys for shops ----------
  const keyCard = (k) => {
    const used = !!k.shop_user_id, name = k.sshop || k.shop || k.customer;
    return h`<article class="card stack"><div class="row"><span class="grow"><b>${name || 'بدون نام'}</b><br><span class="mute">${name ? k.sowner || k.owner : 'نام فروشگاه را خود مشتری وارد می‌کند'}</span></span>${tag(k.status === 'disabled' ? ['حساب بسته', 'bad'] : used ? ['وارد شده', 'good'] : ['هنوز استفاده نشده', 'wait'])}</div>
      <dl class="kv">${[['تلفن', (k.sphone || k.phone) && h`<a href="tel:${k.sphone || k.phone}"><bdi>${(k.sphone || k.phone).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d])}</bdi></a>`], ['نشانی', [k.area, k.address].filter(Boolean).join('، ')], ['سازنده', `${k.maker}، ${fdt(k.created_at)}`], ['اولین ورود', used && fdt(k.used_at)], ['سفارش آنلاین', used && num(k.orders)]].filter((x) => x[1]).map(([a, b]) => h`<dt>${a}</dt><dd>${b}</dd>`)}</dl>
      <div class="df"><button class="btn sm" data-do="keyAgain" data-id="${k.id}" data-n="${name || ''}">${icon('key')}کلید تازه</button>${used ? is(SELL) ? h`<a class="btn sm" href="#/shops">در فروشگاه‌ها</a>` : '' : h`<button class="btn sm" data-do="keyOff" data-id="${k.id}">باطل کردن</button>`}</div></article>`;
  };
  const keys = () => { const l = S.data, w = l.filter((k) => !k.shop_user_id).length; return h`${head('ساخت کلید', 'کلید را به مشتری بدهید. با همان کلید وارد می‌شود و سفارش می‌دهد.', h`<button class="btn pri" data-do="keyNew">${icon('key')}ساخت کلید مشتری</button>`)}
    ${l.length ? h`<p class="mute">${num(l.length - w)} مشتری با کلید وارد شده · ${num(w)} کلید هنوز استفاده نشده</p><div class="lgrid">${l.map(keyCard)}</div>` : h`<div class="card">${empty('key', 'هنوز کلیدی نساخته‌اید. نام فروشگاه را می‌توانید خودتان بزنید یا خالی بگذارید تا مشتری وارد کند.')}</div>`}`; };
  const keyText = (code, name) => `${name ? name + '، ' : ''}کلید خرید شما از کارخانه میران:\n${code}\nاز این لینک وارد شوید و سفارش بدهید:\n${location.origin}/#/shop/key/${code.replace('-', '')}`;
  function showKey(code, name) {
    S.keyText = keyText(code, name);
    sheet(name ? `کلید ${name}` : 'کلید مشتری', h`<div class="code">${code}</div><p>این کلید را فقط به خود مشتری بدهید. با لینک، کلید خودش پر می‌شود. در صفحه ورود هم می‌تواند «مشتری / فروشگاه» را بزند و کلید را وارد کند. هر بار خارج شد، همین کلید دوباره کار می‌کند.</p><div class="df"><button class="btn pri" data-do="keySend">${icon('send')}فرستادن کلید و لینک</button><button class="btn" data-do="copyKey" data-k="${code}">${icon('copy')}کپی خود کلید</button></div><p class="mute">کلید دوباره نشان داده نمی‌شود. اگر گم شد، «کلید تازه» بسازید.</p>`);
  }

  Object.assign(A, {
    loadHand: async (b) => { const o = S.data.loads.find((x) => x.id === +b.dataset.id); if (!await ask('تحویل خریدار', `جنس‌های سفارش ${num(o.id)} به ${o.shop} تحویل داده شد؟`, 'بله، تحویل شد')) return; await api(`/orders/${o.id}/status`, { status: 'delivered' }); toast('تحویل ثبت شد.'); await go(); },
    loadOut: async (b) => {
      const id = +b.dataset.id, o = S.data.loads.find((x) => x.id === id), l = drivers(); let d = o.driver_id;
      if (!d && l.length > 1) { const s = $(`[data-driver="${id}"]`); s?.focus(); return toast('اول راننده را انتخاب کنید.', 'bad'); }
      const name = d ? o.driver : l[0] && uname(l[0]);
      if (!await ask('تحویل بار', name ? `بار ${o.shop} به ${name} تحویل شد؟ برای راننده و مشتری خبر می‌رود.` : `بار ${o.shop} از انبار رفت؟ راننده‌ای در سامانه نیست، پس فقط به مشتری خبر می‌رود.`, 'تحویل شد')) return;
      if (!d && l.length) await api('/loads/' + id, { driver_id: l[0].id });
      await api(`/orders/${id}/status`, { status: 'shipped' }); toast('بار در راه است.'); await go();
    },
    tripNav: async (b) => { const c = S.data.stops[+b.dataset.i]; sheet(c.shop, goView(c)); await goMount($('#sheet'), c); },
    tripHere: async () => { const p = await geo(); if (!p.lat) return toast('موقعیت پیدا نشد. دسترسی موقعیت مکانی را روشن کنید.', 'bad'); S.at = p; await go(); toast('مسیر از جایی که هستید دوباره چیده شد.'); },
    tripDone: async (b) => {
      if (!await ask('تحویل بار', `بار ${b.dataset.n} تحویل شد و حواله امضا شد؟`, 'تحویل شد')) return;
      for (const id of b.dataset.id.split(',')) await api(`/orders/${id}/status`, { status: 'delivered' }); S.at = null; toast('تحویل ثبت شد. مقصد بعدی آماده است.'); await go();
    },
    tripNo: async (b) => {
      const why = await ask('تحویل نشد', `علت را بنویسید تا مدیر، حسابدار و انبار بدانند. بار ${b.dataset.n} در مسیر شما می‌ماند.`, 'ثبت', 'pri', 'علت'); if (why === null) return; if (!why.trim()) throw new Error('علت را بنویسید.');
      for (const id of b.dataset.id.split(',')) await api(`/loads/${id}/problem`, { note: why }); toast('ثبت شد و خبرش رفت.'); await go();
    },
    tripPlace: async (b) => { const s = [...S.data.stops, ...S.data.lost, ...S.data.again].find((x) => x.id === +b.dataset.id), p = await pickPlace(s); if (!p) return; await api(`/customers/${s.id}/place`, { lat: p.lat, lng: p.lng }); toast('جای فروشگاه ثبت شد و مسیر دوباره چیده شد.'); await go(); },
    factorySet: async () => { const p = await pickPlace(S.data?.factory); if (!p) return; await api('/factory', { lat: p.lat, lng: p.lng }); toast('محل کارخانه ثبت شد. مسیرها از همین‌جا شروع می‌شود.'); await go(); },
    keyNew: () => { const team = S.users.filter((u) => u.status === 'active' && SELL.includes(u.role)); sheet('ساخت کلید مشتری', h`<form class="stack" data-form="keyNew">${select('link', 'این کلید برای', [['new', 'مشتری تازه'], ['old', 'مشتری ثبت‌شده در لیست مشتریان']], 'new')}
      <div class="stack" data-link="new"><p class="mute">همه خانه‌ها اختیاری است. هر چه خالی بماند، مشتری بار اول خودش وارد می‌کند.</p>${field('shop', 'نام فروشگاه (اختیاری)', '', h`maxlength="100"`)}<div class="g2">${field('owner', 'نام صاحب (اختیاری)', '', h`maxlength="80"`)}${field('phone', 'موبایل (اختیاری)', '', h`type="tel" class="ltr" placeholder="09…"`)}</div>${select('kind', 'نوع مشتری (روی قیمت ویژه اثر دارد)', [['', 'خود مشتری بگوید'], ...KINDS])}</div>
      <div class="stack" data-link="old" hidden>${custField('')}<p class="mute">با این کلید، مشتری سفارش‌های قبلی و مانده حساب خودش را هم می‌بیند.</p></div>
      ${select('visitor_id', 'همکار مسئول', [['', 'خودکار (اول ویزیتور تلفنی)'], ...team.map((u) => [u.id, `${uname(u)}، ${ROLE[u.role]}`])], ['phone_visitor', 'field_visitor'].includes(S.me.role) ? S.me.id : '')}${submit('ساخت کلید')}</form>`); },
    keyAgain: async (b) => { if (!await ask('کلید تازه', 'کلید تازه ساخته شود؟ کلید قبلی از کار می‌افتد و اگر مشتری جایی وارد مانده، بیرون می‌آید.', 'ساخت کلید')) return; showKey((await api(`/keys/${b.dataset.id}/code`, {})).code, b.dataset.n); },
    keyOff: async (b) => { if (!await ask('باطل کردن کلید', 'این کلید دیگر کار نمی‌کند و از لیست می‌رود.', 'باطل شود')) return; await api(`/keys/${b.dataset.id}/delete`, {}); toast('کلید باطل شد.'); await go(); },
    keySend: async () => { if (navigator.share) try { return await navigator.share({ text: S.keyText }); } catch (e) { if (e.name === 'AbortError') return; } try { await navigator.clipboard.writeText(S.keyText); toast('کلید و لینک کپی شد. برای مشتری بفرستید.'); } catch { toast('کپی نشد؛ کلید را دستی بردارید.', 'bad'); } },
  });
  SUB.keyNew = async (d) => {
    const old = d.link === 'old'; if (old && !d.customer_id) throw new Error('مشتری را انتخاب کنید.');
    const r = await api('/keys', old ? { customer_id: d.customer_id, visitor_id: d.visitor_id } : { shop: d.shop, owner: d.owner, phone: d.phone, kind: d.kind, visitor_id: d.visitor_id });
    const name = old ? S.customers.find((c) => c.id === +d.customer_id)?.shop : d.shop; await go(); showKey(r.code, name);
  };
  document.addEventListener('change', async (e) => {
    const t = e.target; if (!t.matches('[data-driver]')) return;
    try { await api('/loads/' + t.dataset.driver, { driver_id: t.value }); toast(t.value ? `بار به ${t.selectedOptions[0].textContent} سپرده شد.` : 'راننده برداشته شد.'); await refresh(true); } catch (x) { toast(x.message, 'bad'); await refresh(true); }
  });

  const LOAD = {
    loads: () => api('/loads'), keys: () => api('/keys'),
    trip: () => { const id = who(); if (!id) return null; const p = new URLSearchParams(); if (!mine()) p.set('driver', id); else if (S.at) { p.set('lat', S.at.lat); p.set('lng', S.at.lng); } return api('/trip?' + p); },
  };
  /** Fresh news for the screen that is open, without a jump: nothing is drawn again unless something changed. */
  async function refresh(now) {
    const p = S.page; if (!S.me || !['loads', 'trip'].includes(p) || !$('.shell') || (!now && (document.hidden || document.querySelector('dialog[open]') || document.activeElement?.matches('select')))) return;
    const was = JSON.stringify(S.data), a = S.arg, d = await LOAD[p](); if (S.page !== p || S.arg !== a || (!now && document.querySelector('dialog[open]')) || JSON.stringify(d) === was) return; S.data = d; render();
  }
  setInterval(() => refresh().catch(() => {}), 30000); document.addEventListener('visibilitychange', () => refresh().catch(() => {}));
  return { LOAD, PAGE: { loads, trip, keys }, drawTrip, showKey };
}
