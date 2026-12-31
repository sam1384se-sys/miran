// Printable documents issued by the accountant: the sales invoice and the delivery order (havaleh).
import { h, num, money, fdate } from './lib.js';

export const DOC = { invoice: 'فاکتور فروش', waybill: 'حواله تحویل کالا' };
const FACTORY = { name: 'کارخانه میران', address: 'مشهد، شهرک صنعتی توس، فاز ۲، انتهای اندیشه ۹' };
const box = (t, rows) => h`<div><h3>${t}</h3><dl class="kv">${rows.filter((r) => r[1]).map(([k, v]) => h`<dt>${k}</dt><dd>${v}</dd>`)}</dl></div>`;

export function docView(d) {
  const o = d.data, inv = d.kind === 'invoice', place = [o.area, o.address].filter(Boolean).join('، ');
  const buyer = [[o.staff ? 'نام' : 'فروشگاه', o.shop], [o.staff ? 'سمت' : 'صاحب', o.staff ? 'پرسنل میران' : o.owner], ['تلفن', o.phone && h`<bdi>${o.phone}</bdi>`], ['نشانی', place]];
  const series = (i) => o.batches.filter((b) => b.product_id === i.product_id).map((b) => `${b.code} (${num(b.qty)})`).join('، ');
  const rows = inv ? o.items.flatMap((i) => [i.qty ? [i.name, `${num(i.qty)} ${i.unit}`, num(i.price), num(Math.round(i.qty * i.price))] : null, i.gift ? [`${i.name} (اشانتیون)`, `${num(i.gift)} ${i.unit}`, 'هدیه', num(0)] : null]).filter(Boolean)
    : o.items.map((i) => [i.name, `${num(i.qty + i.gift)} ${i.unit}`, ...(o.batches.length ? [series(i) || '—'] : [])]);
  const cols = inv ? ['محصول', 'مقدار', 'قیمت واحد (تومان)', 'جمع (تومان)'] : ['محصول', 'مقدار', ...(o.batches.length ? ['سری ساخت'] : [])];
  return h`<div class="inv doc ${d.void ? 'void' : ''}"><header><div><h2>${DOC[d.kind]}</h2><p>شماره ${num(d.number)} · ${fdate(d.created_at)} · سفارش ${num(o.order_id)}${o.request_date ? ` · درخواست ${fdate(o.request_date)}` : ''}</p></div><img src="/img/logo.webp" alt="میران"></header>
  ${d.void ? h`<p class="formerr">این سند باطل است، چون سفارش آن لغو شده.</p>` : ''}
  <div class="parties">${box(inv ? 'فروشنده' : 'فرستنده', [['نام', FACTORY.name], ['نشانی', FACTORY.address], ['ویزیتور', o.staff ? '' : o.uname]])}${box(inv ? 'خریدار' : 'تحویل‌گیرنده', buyer)}</div>
  ${inv ? '' : o.staff ? h`<p>تحویل در کارخانه${o.delivery_date ? ` · ${fdate(o.delivery_date)}` : ''}</p>` : h`<div class="parties">${box('حمل', [['راننده', d.driver || '....................'], ['پلاک', d.plate || '....................'], ['تاریخ ارسال', o.delivery_date && fdate(o.delivery_date)]])}</div>`}
  <div class="tw"><table><thead><tr><th>ردیف</th>${cols.map((x) => h`<th>${x}</th>`)}</tr></thead><tbody>${rows.map((r, i) => h`<tr><td>${num(i + 1)}</td>${r.map((x) => h`<td>${x}</td>`)}</tr>`)}</tbody></table></div>
  ${inv ? h`<div class="sum"><div><span>جمع</span><span>${money(o.subtotal)}</span></div>${o.discount ? h`<div><span>تخفیف ${num(o.discount)}٪</span><span>${money(o.subtotal - o.total)}</span></div>` : ''}<div class="tot"><span>قابل پرداخت</span><span>${money(o.total)}</span></div></div><p>روش پرداخت: ${o.pay_method}</p>` : ''}
  ${d.note || o.note ? h`<p>توضیحات: ${[d.note, o.note].filter(Boolean).join(' · ')}</p>` : ''}
  <div class="signs">${(inv ? ['مهر و امضای فروشنده', 'امضای خریدار'] : [...(o.staff ? [] : ['امضای راننده']), 'امضای انباردار', 'امضای تحویل‌گیرنده']).map((x) => h`<div>${x}</div>`)}</div>
  <p class="mute">صادرکننده: ${d.issuer}</p></div>`;
}
