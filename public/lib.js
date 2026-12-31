import { ICONS } from './icons.js';
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (v) => v instanceof Raw ? v.s : Array.isArray(v) ? v.map(esc).join('') : v === null || v === undefined || v === false ? '' : String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Tagged template: every value is HTML-escaped unless it is itself an h`` result. */
export const h = (s, ...v) => new Raw(s.reduce((a, x, i) => a + esc(v[i - 1]) + x));
/** Every icon has its own movement (see the end of app.css); it plays when the link or button around it is pointed at or tapped. */
export const icon = (n) => new Raw(`<svg class="i an an-${n}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`);
// A finger does not hover, so a tap plays the icon.
document.addEventListener('pointerdown', (e) => { const b = e.pointerType !== 'mouse' && e.target.closest?.('a,button'); if (b && $('.an', b)) { b.classList.add('play'); setTimeout(() => b.classList.remove('play'), 1300); } }, { passive: true });
// Phones and tablets have no mouse to point with, so there the icons on the screen also move by themselves, one after another.
const FINGER = matchMedia('(hover:none),(pointer:coarse),(max-width:900px)'), CALM = matchMedia('(prefers-reduced-motion:reduce)');
const seen = (root) => { const l = new Set(); for (const s of $$('.an,.os', root)) { const r = s.getBoundingClientRect(); if (r.width && r.top >= 0 && r.bottom <= innerHeight) l.add(s.closest('a,button') || s.parentElement); } return [...l]; };
const playOne = (e, wait = 0) => setTimeout(() => { if (e.isConnected) { e.classList.add('play'); setTimeout(() => e.classList.remove('play'), 1300); } }, wait);
let turn = 0;
setInterval(() => { if (document.hidden || !FINGER.matches || CALM.matches) return; const l = seen($('dialog[open]') || document).filter((e) => !e.classList.contains('play')); if (l.length) playOne(l[turn++ % l.length]); }, 1100);
let menuAt = null, menuFrom = 0, menuAll = false;
/** Call after drawing a menu: all icons move once when the program opens, afterwards the one of the page just opened. A second drawing meanwhile carries on where the first one was. */
export function playMenu(page) {
  const now = performance.now(); if (page !== menuAt) { menuAll = menuAt === null; menuAt = page; menuFrom = now; }
  // The rows and cards of a page just opened come in one after another.
  const main = $('main'), left = menuFrom + 950 - now;
  if (main && left > 0) { main.classList.add('in'); main.getAnimations?.({ subtree: true }).forEach((a) => { if (a.animationName === 'a-in') a.currentTime = now - menuFrom; }); setTimeout(() => main.classList.remove('in'), left); }
  if (main && now === menuFrom && FINGER.matches) seen(main).slice(0, 12).forEach((e, i) => playOne(e, 250 + i * 110));
  for (const bar of $$('.side,.tabbar')) $$(':scope > :is(a,button)', bar).forEach((e, i) => {
    const wait = menuAll ? i * 80 : 0, left = menuFrom + wait + 1300 - now; if (left <= 0 || (!menuAll && !e.hasAttribute('aria-current'))) return;
    e.classList.add('play'); e.getAnimations?.({ subtree: true }).forEach((a) => { a.currentTime = now - menuFrom - wait; }); setTimeout(() => e.classList.remove('play'), left);
  });
}
export const $ = (q, r = document) => r.querySelector(q);
export const $$ = (q, r = document) => [...r.querySelectorAll(q)];

const nf = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 3 });
export const num = (n) => nf.format(n || 0);
export const money = (n) => (n < 0 ? h`<bdi>${num(-n)}−</bdi> <small>تومان</small>` : h`<bdi>${num(n)}</bdi> <small>تومان</small>`);
export const short = (n) => (n >= 1e9 ? `${num(Math.round(n / 1e8) / 10)} میلیارد` : n >= 1e6 ? `${num(Math.round(n / 1e5) / 10)} میلیون` : num(n));
export const latin = (s) => String(s ?? '').replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/٫/g, '.');
export const norm = (s) => latin(s).replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\s\u200c]+/g, ' ').toLowerCase().trim();

const TZ = 'Asia/Tehran';
const df = (o) => new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: TZ, ...o });
const F = { d: df({ day: 'numeric', month: 'long' }), full: df({ day: 'numeric', month: 'long', year: 'numeric' }), t: df({ hour: '2-digit', minute: '2-digit' }), wd: df({ weekday: 'long', day: 'numeric', month: 'long' }), n: df({ day: 'numeric' }) };
const D = (s) => new Date(s.length === 10 ? s + 'T08:00:00Z' : s);
export const fdate = (s) => (s ? F.full.format(D(s)) : '—');
export const fday = (s) => F.d.format(D(s));
export const fnum = (s) => F.n.format(D(s));
export const fweek = () => F.wd.format(new Date());
export const ftime = (s) => F.t.format(D(s));
export const fdt = (s) => `${fday(s)}، ${ftime(s)}`;
/** Today in Tehran, as a Gregorian YYYY-MM-DD, shifted by n days. */
export const today = (n = 0) => new Date(Date.now() + 126e5 + n * 864e5).toISOString().slice(0, 10);
export const g2j = (s) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US-u-ca-persian', { timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(D(s)).map((x) => [x.type, parseInt(x.value)])); return [p.year, p.month, p.day]; };
export function j2g(y, m, d) {
  y += 1595;
  let n = -355668 + 365 * y + ~~(y / 33) * 8 + ~~(((y % 33) + 3) / 4) + d + (m < 7 ? (m - 1) * 31 : (m - 7) * 30 + 186), g = 400 * ~~(n / 146097);
  n %= 146097;
  if (n > 36524) { g += 100 * ~~(--n / 36524); n %= 36524; if (n >= 365) n++; }
  g += 4 * ~~(n / 1461); n %= 1461;
  if (n > 365) { g += ~~((n - 1) / 365); n = (n - 1) % 365; }
  return new Date(Date.UTC(g, 0, 1 + n)).toISOString().slice(0, 10);
}
export const monthStart = () => { const [y, m] = g2j(today()); return j2g(y, m, 1); };
export const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
/** First day of the Persian month that is n months away from the given day. */
export const monthAt = (s, n = 0) => { const [y, m] = g2j(s), i = y * 12 + m - 1 + n; return j2g(Math.floor(i / 12), i % 12 + 1, 1); };
export const fmonth = (s) => { const [y, m] = g2j(s); return `${MONTHS[m - 1]} ${String(y).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d])}`; };
/** Packaging colours of the products. A product may also carry its own colour as #rrggbb. */
export const SKINS = { red: ['قرمز', '#d3141c'], navy: ['سرمه‌ای', '#17145a'], gold: ['طلایی', '#cfa04c'], green: ['سبز', '#1f9d3d'], amber: ['نارنجی', '#f08a1d'], sky: ['آبی', '#1c86d1'], pink: ['صورتی', '#e0567f'], brown: ['قهوه‌ای', '#7a4526'], silver: ['نقره‌ای', '#97a0b4'] };
export const skinHex = (t) => (/^#[\da-f]{6}$/.test(t) ? t : (SKINS[t] || SKINS.navy)[1]);
/** Style of a product card: --sk is the packaging colour, --skd the same colour dark enough to read on white. */
export function skin(t) {
  const x = skinHex(t), c = [1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16)); let d = c;
  const lum = (l) => l.map((v) => ((v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)).reduce((a, v, i) => a + v * [.2126, .7152, .0722][i], 0);
  while (1.05 / (lum(d) + .05) < 4.6) d = d.map((v) => Math.floor(v * .94));
  return `--sk:${c};--skd:${d}`;
}
export const dayPlus = (n) => new Date(Date.parse(today()) + n * 864e5).toISOString().slice(0, 10);
export function dateField(name, label, value, extra = '') {
  const v = value ? g2j(value) : [0, 0, 0], y = g2j(today())[0];
  const opt = (list, s, ph) => [h`<option value="">${ph}</option>`, ...list.map(([a, b]) => h`<option value="${a}" ${a === s ? 'selected' : ''}>${b}</option>`)];
  return h`<fieldset class="f jdate" data-jdate="${name}" ${extra}><legend>${label}</legend><div>
    <select aria-label="روز">${opt(Array.from({ length: 31 }, (_, i) => [i + 1, num(i + 1)]), v[2], 'روز')}</select>
    <select aria-label="ماه">${opt(MONTHS.map((x, i) => [i + 1, x]), v[1], 'ماه')}</select>
    <select aria-label="سال">${opt([y - 1, y, y + 1].map((x) => [x, String(x).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d])]), v[0], 'سال')}</select></div></fieldset>`;
}
/** Reads a form: Persian digits, grouped money and Jalali dates become plain values. */
export function read(form) {
  const o = {};
  for (const el of form.elements) {
    if (!el.name || (el.type === 'radio' && !el.checked)) continue;
    o[el.name] = el.type === 'checkbox' ? el.checked : el.hasAttribute('data-money') ? latin(el.value).replace(/\D/g, '') || '0' : el.hasAttribute('data-num') ? latin(el.value).replace(/[^\d.-]/g, '') : el.value.trim();
  }
  for (const f of $$('[data-jdate]', form)) {
    const [d, m, y] = $$('select', f).map((s) => +s.value), n = [d, m, y].filter(Boolean).length;
    if (n && n < 3) throw new Error('تاریخ را کامل انتخاب کنید.');
    const g = n ? j2g(y, m, d) : ''; if (g && g2j(g)[1] !== m) throw new Error('این تاریخ وجود ندارد.');
    o[f.dataset.jdate] = g;
  }
  return o;
}
export async function stretch(phone, pass) {
  const e = new TextEncoder(), k = await crypto.subtle.importKey('raw', e.encode(latin(pass)), 'PBKDF2', false, ['deriveBits']);
  const b = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: e.encode('miran:' + phone), iterations: 310000 }, k, 256);
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
// randomUUID only exists on https and in newer browsers.
export const uid = () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
export function toast(msg, kind = 'ok') {
  const t = document.createElement('div'); t.className = 'toast ' + kind; t.innerHTML = h`${icon(kind === 'ok' ? 'check' : 'alert')}<span>${msg}</span>`;
  $('#toasts').append(t); setTimeout(() => t.remove(), kind === 'ok' ? 3000 : 6000);
}
export function csv(name, head, rows) {
  // A leading = + - @ would run as a formula in Excel
  const cell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return `"${s.replace(/"/g, '""')}"`; };
  save(name + '.csv', '\ufeff' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n'), 'text/csv');
}
export function save(name, text, type) { if (globalThis.MiranApp) return MiranApp.save(name, text, type.split(';')[0]); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
/** Blob or piece of one as base64 text. */
export const b64 = (f) => new Promise((ok, no) => { const x = new FileReader(); x.onload = () => ok(x.result.slice(x.result.indexOf(',') + 1)); x.onerror = () => no(new Error('فایل خوانده نشد.')); x.readAsDataURL(f); });
/** Hands a finished file to the person: the Android program's own save window, the share sheet of an iPhone home-screen app, or a download. */
export async function saveFile(f) {
  if (globalThis.MiranApp) { if (!MiranApp.saveData) throw new Error('برای گرفتن فایل، نسخه تازه برنامه را نصب کنید یا سایت را در مرورگر گوشی باز کنید.'); return MiranApp.saveData(f.name, await b64(f), f.type); }
  if (navigator.standalone === true && navigator.canShare?.({ files: [f] })) { try { return await navigator.share({ files: [f] }); } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
/** The PDF guide: saved by the Android program itself, through the share sheet on an iPhone, as a download elsewhere. */
export async function saveGuide(b, shop) {
  const name = shop ? 'miran-guide-shop.pdf' : 'miran-guide.pdf', type = 'application/pdf'; b.disabled = true;
  try {
    const r = await fetch('/api/guide' + (shop ? '?shop' : '')).catch(() => { throw new Error('اینترنت وصل نیست.'); }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'راهنما گرفته نشد. دوباره بزنید.');
    await saveFile(new File([await r.blob()], name, { type }));
  } catch (e) { toast(e.message, 'bad'); } finally { b.disabled = false; }
}
export const guideBox = (shop) => h`<h2>راهنمای کامل (PDF)</h2><p>${shop ? 'ثبت‌نام، سفارش، پیگیری و نصب برنامه، با عکس.' : 'همه بخش‌ها و همه نقش‌ها، قدم به قدم و با عکس.'}</p><button type="button" class="btn navy" data-do="guide" ${shop ? h`data-shop="1"` : ''}>${icon('down')}گرفتن راهنما</button>`;
export const geo = () => new Promise((ok) => navigator.geolocation ? navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }), () => ok({}), { timeout: 6000, enableHighAccuracy: true }) : ok({}));
// The installers open the real site, so the test copy does not offer them.
// The brand banner on top of everyone's first page; the numbers are always that person's own.
export const hero = (label, big, line) => h`<section class="hero"><div><p>${label}</p><b>${big}</b><p>${line}</p></div><img src="/img/logo.webp" alt="میران"></section>`;
export const inApp = () => !!globalThis.MiranApp || matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
// Android and Windows logos (shapes from simple-icons, CC0), only on the download buttons.
const os = (d) => new Raw(`<svg class="os" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`), OS = {
  android: os('<path d="M18.4395 5.5586c-.675 1.1664-1.352 2.3318-2.0274 3.498-.0366-.0155-.0742-.0286-.1113-.043-1.8249-.6957-3.484-.8-4.42-.787-1.8551.0185-3.3544.4643-4.2597.8203-.084-.1494-1.7526-3.021-2.0215-3.4864a1.1451 1.1451 0 0 0-.1406-.1914c-.3312-.364-.9054-.4859-1.379-.203-.475.282-.7136.9361-.3886 1.5019 1.9466 3.3696-.0966-.2158 1.9473 3.3593.0172.031-.4946.2642-1.3926 1.0177C2.8987 12.176.452 14.772 0 18.9902h24c-.119-1.1108-.3686-2.099-.7461-3.0683-.7438-1.9118-1.8435-3.2928-2.7402-4.1836a12.1048 12.1048 0 0 0-2.1309-1.6875c.6594-1.122 1.312-2.2559 1.9649-3.3848.2077-.3615.1886-.7956-.0079-1.1191a1.1001 1.1001 0 0 0-.8515-.5332c-.5225-.0536-.9392.3128-1.0488.5449zm-.0391 8.461c.3944.5926.324 1.3306-.1563 1.6503-.4799.3197-1.188.0985-1.582-.4941-.3944-.5927-.324-1.3307.1563-1.6504.4727-.315 1.1812-.1086 1.582.4941zM7.207 13.5273c.4803.3197.5506 1.0577.1563 1.6504-.394.5926-1.1038.8138-1.584.4941-.48-.3197-.5503-1.0577-.1563-1.6504.4008-.6021 1.1087-.8106 1.584-.4941z"/>'),
  win: os('<path d="M0,0H11.377V11.372H0ZM12.623,0H24V11.372H12.623ZM0,12.623H11.377V24H0Zm12.623,0H24V24H12.623"/>'),
  win7: os('<path fill="#f6623b" d="M9.302 1.415c-1.184.02-2.592.32-4.341 1.044l-2.283 7.949c1.846-.761 3.311-1.114 4.537-1.1a7.596 7.596 0 014.37 1.593l2.296-7.92c-1.26-.855-2.607-1.599-4.58-1.566z"/><path fill="#8cc63f" d="M15.052 3.826l-2.256 7.949c2.016 1.367 4.44 2.494 8.907.493L24 4.333h-.042c-4.651 1.931-6.906.846-8.907-.507z"/><path fill="#3fb4f2" d="M6.617 10.77c-1.184.018-2.591.315-4.335 1.034L0 19.779c4.65-1.93 6.863-.803 8.878.55l2.326-7.99c-1.26-.855-2.613-1.6-4.586-1.57z"/><path fill="#ffc928" d="M12.412 13.122l-2.294 7.898c2.015 1.367 4.256 2.453 8.906.522l2.297-7.92c-4.641 1.927-6.882.85-8.909-.5Z"/>'),
};
export const installBox = () => (inApp() || location.hostname.startsWith('miran-test.') ? '' : h`<h2>نصب برنامه میران</h2><div class="dls"><a class="btn dl-a" href="/app/miran.apk" download>${OS.android}اندروید (APK)</a><a class="btn dl-w" href="/app/miran-setup.exe" download>${OS.win}ویندوز ۱۰ و ۱۱</a><a class="btn dl-7" href="/app/miran-setup-win7.exe" download>${OS.win7}ویندوز ۷ و ۸</a></div><p class="mute">برنامه مستقل نصب می‌شود و مرورگر لازم ندارد. حجم ویندوز ۶۰ تا ۹۵ مگابایت و اندروید حدود ۲ مگابایت است؛ اندروید موتور لازم را خودش روی گوشی دارد، برای همین سبک است. اگر ویندوز ۱۰ شما ۳۲ بیتی است، نسخه ویندوز ۷ را بگیرید.</p><p class="mute">آیفون و آیپد: در سافاری دکمه اشتراک‌گذاری و بعد «Add to Home Screen»؛ برنامه تمام‌صفحه باز می‌شود.</p>`);
