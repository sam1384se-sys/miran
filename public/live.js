// Notifications on this device. Windows program: a live connection that hands news to the program. Android app: the app has its
// own background service. Browsers and iPhone home-screen apps: Web Push, shown by sw.js.
import { h, icon, $, toast } from './lib.js';

const M = globalThis.MiranApp, HTTP = '/api';
const web = () => !M && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const mem = { get: (k) => { try { return localStorage.getItem('miran.' + k); } catch { return null; } }, set: (k, v) => { try { v === null ? localStorage.removeItem('miran.' + k) : localStorage.setItem('miran.' + k, v); } catch { /* storage blocked */ } } };
const post = async (p, b) => { const r = await fetch(HTTP + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).catch(() => { throw new Error('اینترنت وصل نیست.'); }), d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.error || 'انجام نشد. دوباره تلاش کنید.'); return d; };
let who = '', ws = null, timer, wait = 5e3, heard = 0;

async function news() {
  const last = mem.get('note'), r = await fetch(HTTP + '/notices' + (last === null ? '' : '?after=' + last), { cache: 'no-store' });
  if (r.status === 401) { stop(); return false; }
  if (!r.ok) throw new Error('news');
  const d = await r.json(); mem.set('note', d.last); if (d.list.length) M.note(d.list.map((n) => ({ title: n.title, body: n.body, link: n.link }))); return true;
}
function stop() { who = ''; clearTimeout(timer); const w = ws; ws = null; w?.close(); }
const later = () => { clearTimeout(timer); if (who) timer = setTimeout(connect, wait); wait = Math.min(wait * 2, 3e5); };
async function connect() {
  clearTimeout(timer); if (!who || ws) return;
  try { if (!await news()) return; } catch { return later(); }
  if (!who || ws) return;
  const w = ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${HTTP}/live`); heard = Date.now();
  // News that arrived between the question above and the open connection is asked for again here.
  w.onopen = () => { wait = 5e3; news().catch(() => {}); };
  w.onmessage = (m) => { heard = Date.now(); if (m.data === 'n') news().catch(() => {}); };
  w.onclose = () => { if (ws === w) { ws = null; later(); } };
}
if (M?.note) {
  // After sleep a connection can look open and be dead: no answer for three minutes means start again.
  setInterval(() => { if (!ws) return; if (Date.now() - heard > 18e4) { const w = ws; ws = null; w.close(); connect(); } else if (ws.readyState === 1) ws.send('p'); }, 6e4);
  addEventListener('online', () => { wait = 5e3; connect(); });
}

const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function subscribe() {
  const reg = await navigator.serviceWorker.ready; let s = await reg.pushManager.getSubscription();
  if (!s) { const { key } = await fetch(HTTP + '/push').then((r) => r.json()); if (!key) throw new Error('اعلان مرورگر روی این سرور روشن نیست.'); s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }); }
  const mark = who + ' ' + s.endpoint; if (mem.get('push') === mark) return;
  await post('/push', { endpoint: s.endpoint, shop: who.startsWith('shop') }); mem.set('push', mark);
}

/** Call after every successful sign-in. `id` names the account, so a device passes to the next person correctly. */
export function live(id) {
  if (who === id) return; who = id; wait = 5e3;
  if (M?.note) connect(); else if (M?.live) M.live(); else if (web() && Notification.permission === 'granted') subscribe().catch(() => {});
}
/** Call on sign-out: this device gets no more news. */
export function mute() {
  stop(); if (M?.mute) M.mute();
  if (web()) { mem.set('push', null); navigator.serviceWorker.getRegistration().then((r) => r?.pushManager.getSubscription()).then((s) => s && (post('/push', { endpoint: s.endpoint, off: true }).catch(() => {}), s.unsubscribe())).catch(() => {}); }
}

const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const state = () => M ? M.note ? 'pc' : M.live ? M.noteState() : 'old' : !web() ? IOS && !navigator.standalone ? 'ios' : 'none' : { granted: 'on', denied: 'denied' }[Notification.permission] || 'off';
const test = h`<button type="button" class="btn" data-do="noteTest">${icon('bell')}فرستادن اعلان آزمایشی</button>`, turnOn = (t) => h`<button type="button" class="btn pri" data-do="noteOn">${icon('bell')}${t}</button>`;
const TEXT = {
  pc: () => h`<p>روشن است. اگر پنجره را ببندید، میران کنار ساعت ویندوز روشن می‌ماند و خبرهای تازه همان لحظه می‌رسد. برای بستن کامل، روی نشان میران کنار ساعت راست‌کلیک کنید و «خروج» را بزنید.</p>${test}`,
  on: () => h`<p>روشن است. خبرهای تازه حتی وقتی برنامه بسته است روی این دستگاه می‌آید.</p>${test}`,
  battery: () => h`<p>روشن است، ولی گوشی ممکن است برای صرفه‌جویی باتری جلوی رسیدن خبرها را بگیرد. اجازه کار در پس‌زمینه را بدهید.</p>${turnOn('اجازه کار در پس‌زمینه')}${test}`,
  off: () => h`<p>با روشن کردن اعلان، خبرهای تازه حتی وقتی برنامه بسته است روی این دستگاه می‌آید.</p>${turnOn('روشن کردن اعلان')}`,
  denied: () => h`<p>اعلان میران در این مرورگر بسته شده است. از تنظیمات مرورگر، بخش اعلان‌ها، اجازه بدهید و صفحه را تازه کنید.</p>`,
  ios: () => h`<p>برای گرفتن اعلان در آیفون، اول میران را به صفحه اصلی اضافه کنید، از همان‌جا بازش کنید و دوباره به این صفحه بیایید. آی‌اواس ۱۶٫۴ یا بالاتر لازم است.</p>`,
  old: () => h`<p>نسخه برنامه شما قدیمی است و اعلان ندارد. نسخه تازه را در مرورگر از miran.sam4.lol بگیرید و نصب کنید.</p>`,
  none: () => h`<p>این مرورگر اعلان ندارد. برنامه میران را نصب کنید.</p>`,
};
const inside = () => h`<h2>اعلان‌ها</h2>${TEXT[state()]()}`;
export const noteBox = () => h`<div class="stack" data-note>${inside()}</div>`;
const redraw = () => { const e = $('[data-note]'); if (e) e.innerHTML = inside(); };
// Coming back from the phone's settings or its permission question.
document.addEventListener('visibilitychange', () => { if (!document.hidden) redraw(); }); globalThis.noteChanged = redraw;
export const noteActs = {
  noteOn: async () => {
    if (M) return M.noteFix();
    if (await Notification.requestPermission() === 'granted') { await subscribe(); toast('اعلان روشن شد.'); }
    redraw();
  },
  noteTest: async () => { if (web()) await subscribe(); await post('/notices/test', { shop: who.startsWith('shop') }); toast('فرستاده شد. باید تا چند ثانیه دیگر اعلان بیاید.'); },
};
