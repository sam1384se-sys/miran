// Maps: Leaflet with OpenStreetMap tiles, plus hand-off to Neshan and Google Maps for turn-by-turn directions.
import { h, icon, $, $$, num, geo, toast } from './lib.js';

const digits = (s) => s.replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));

const MASHHAD = [36.297, 59.606], IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
let lib;
const load = () => lib ||= new Promise((ok, no) => {
  document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="/vendor/leaflet.css">');
  const s = document.createElement('script'); s.src = '/vendor/leaflet.js'; s.onload = () => ok(window.L); s.onerror = () => { lib = null; s.remove(); no(new Error('نقشه باز نشد. اینترنت را بررسی کنید.')); }; document.head.append(s);
});
// The brand as a map pin: the shop on the way there, and the pin the map moves under.
const BRAND = h`<i class="bp"><img src="/img/pin.webp" alt="" width="46" height="46" draggable="false"></i>`;
const brandPin = (L) => L.divIcon({ className: 'mk-brand', html: String(BRAND), iconSize: [58, 58], iconAnchor: [29, 69] });
const pin = (L, text, cls = '') => L.divIcon({ className: 'mk ' + cls, html: h`<b>${text}</b>`, iconSize: [36, 36], iconAnchor: [18, 43] });
const me = (L, p) => L.marker([p.lat, p.lng], { icon: L.divIcon({ className: 'mk-me', iconSize: [20, 20] }), title: 'موقعیت من', alt: 'موقعیت من', keyboard: false });
async function create(el, center = MASHHAD, zoom = 12) {
  const L = await load(); if (!el.isConnected) return {};
  const map = L.map(el, { zoomSnap: .5 }).setView(center, zoom); map.attributionControl.setPrefix(false);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }).addTo(map);
  return { L, map };
}

// Neshan's published links: https://nshn.ir on Android and the web, neshan:// on iPhone. A route needs an origin, so without one we open the point.
export const neshan = (to, from) => (IOS ? 'neshan://?' : 'https://nshn.ir/?') + (from ? `origin=${from.lat},${from.lng}&destination=${to.lat},${to.lng}&vehicle=d` : IOS ? `ll=${to.lat},${to.lng}` : `lat=${to.lat}&lng=${to.lng}`);
export const google = (stops) => { const l = stops.map((c) => `${c.lat},${c.lng}`), last = l.pop(); return `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${last}${l.length ? `&waypoints=${encodeURIComponent(l.join('|'))}` : ''}`; };
const km = (a, b) => { const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };

// Named maps live across re-renders, so zoom and position are not lost when the page or dialog redraws.
const kept = {};
/** Reads the road line the server sends (Google's polyline format, five decimals). */
const lineOf = (s) => { const out = []; let i = 0, a = 0, b = 0; const next = () => { let r = 0, k = 0, c; do { c = s.charCodeAt(i++) - 63; r |= (c & 31) << k; k += 5; } while (c >= 32); return r & 1 ? ~(r >> 1) : r >> 1; }; while (i < s.length) { a += next(); b += next(); out.push([a / 1e5, b / 1e5]); } return out; };
/** `round`: a driver's trip with its road line, its starting point and the factory. */
export async function stopsMap(name, slot, stops, onPick, round) {
  const r = kept[name] ||= { el: Object.assign(document.createElement('div'), { className: 'map' }) }; slot.replaceWith(r.el);
  try { r.wait ||= create(r.el).then((x) => { if (x.map) Object.assign(r, x, { layer: x.L.layerGroup().addTo(x.map) }); }); await r.wait; } catch (e) { delete kept[name]; r.el.innerHTML = h`<p class="mapmsg">${e.message}</p>`; return; }
  if (!r.map) { delete kept[name]; return; }
  const { L, map, layer } = r, key = JSON.stringify(stops.map((c) => [c.id, c.lat, c.lng]).sort((a, b) => a[0] - b[0])), line = stops.filter((c) => c.no);
  map.invalidateSize(); layer.clearLayers(); r.at = stops.map((c) => [c.lat, c.lng]);
  if (round) {
    const home = round.factory, road = round.line ? lineOf(round.line) : [round.start, ...line, home].map((c) => [c.lat, c.lng]);
    L.polyline(road, { color: '#fff', weight: 9, opacity: .9, interactive: false }).addTo(layer); L.polyline(road, { color: '#17145A', weight: 5, ...(round.line ? {} : { dashArray: '2 9' }), interactive: false }).addTo(layer);
    L.marker([home.lat, home.lng], { icon: brandPin(L), title: 'کارخانه میران', alt: 'کارخانه میران', zIndexOffset: -200, keyboard: false }).addTo(layer);
    if (round.start.at === 'me') me(L, round.start).addTo(layer); r.at.push([home.lat, home.lng]);
  } else L.polyline(line.map((c) => [c.lat, c.lng]), { color: '#17145A', weight: 3, dashArray: '2 8', opacity: .7, interactive: false }).addTo(layer);
  for (const c of stops) { const m = L.marker([c.lat, c.lng], { icon: pin(L, c.no ? num(c.no) : '+', c.no ? c.done ? 'done' : c.next ? 'next' : '' : 'off'), title: c.shop, alt: `${c.shop}${c.done ? '، ویزیت شده' : ''}`, zIndexOffset: c.next ? 500 : c.done || !c.no ? -500 : 0 }).on('click', () => onPick(c)).on('keydown', (e) => e.originalEvent.key === 'Enter' && onPick(c)).addTo(layer); if (round ? c.next || stops.length === 1 : stops.length <= 25) m.bindTooltip(String(h`${c.shop}`), { permanent: true, direction: 'bottom', className: 'mk-name', offset: [0, 0] }); }
  if (r.key !== key) { r.key = key; map.fitBounds(r.at, { padding: [44, 44], maxZoom: 16 }); }
}
export async function showMe() {
  const p = await geo(), r = kept.route; if (!p.lat) return toast('موقعیت پیدا نشد. دسترسی موقعیت مکانی را روشن کنید.', 'bad');
  if (!r?.map) return; r.dot?.remove(); r.dot = me(r.L, p).addTo(r.map); r.map.fitBounds([[p.lat, p.lng], ...r.at], { padding: [44, 44], maxZoom: 16 });
}

// Destination card inside a dialog: small map, my position, and the two navigation apps.
export const goView = (c) => h`<div class="map sm" data-map></div><p class="mute" data-dist>${[c.area, c.address].filter(Boolean).join('، ')}</p><div class="df"><a class="btn pri" data-neshan href="${neshan(c)}" ${IOS ? '' : h`target="_blank" rel="noopener noreferrer"`}>${icon('route')}مسیریابی با نشان</a><a class="btn navy" target="_blank" rel="noopener noreferrer" href="${google([c])}">${icon('pin')}مسیریابی با گوگل‌مپ</a></div>`;
export async function goMount(box, c) {
  const el = $('[data-map]', box), a = $('[data-neshan]', box); let m = {};
  if (IOS) a.addEventListener('click', () => setTimeout(() => document.visibilityState === 'visible' && toast('اگر نشان باز نشد، یعنی روی گوشی نصب نیست. از گوگل‌مپ استفاده کنید.', 'bad'), 2200));
  const here = geo();
  try { m = await create(el, [c.lat, c.lng], 15); if (m.map) m.L.marker([c.lat, c.lng], { icon: brandPin(m.L), title: c.shop, alt: c.shop }).addTo(m.map); } catch (e) { el.innerHTML = h`<p class="mapmsg">${e.message}</p>`; }
  const p = await here; if (!p.lat || !el.isConnected) return;
  a.href = neshan(c, p); const d = km(p, c);
  $('[data-dist]', box).append(` · فاصله مستقیم از شما: ${d < 1 ? `${num(Math.round(d * 100) * 10)} متر` : `${num(Math.round(d * 10) / 10)} کیلومتر`}`);
  if (m.map) { me(m.L, p).addTo(m.map); m.map.fitBounds([[c.lat, c.lng], [p.lat, p.lng]], { paddingTopLeft: [44, 84], paddingBottomRight: [44, 30], maxZoom: 16 }); }
}

// Choose a point: the map moves under a fixed pin, which is easy to use with one thumb.
export function pickPlace(start) {
  return new Promise((ok) => {
    const d = $('#picker'); let res = null, m = {}, turn = 0, timer, plaque = '', wanted;
    d.innerHTML = h`<div class="dh"><h2>موقعیت روی نقشه</h2><button type="button" class="ic" data-x aria-label="بستن">${icon('x')}</button></div><div class="db"><form class="find" data-find role="search"><input name="q" type="search" enterkeyhint="search" autocomplete="off" maxlength="160" aria-label="نشانی را بنویسید" placeholder="نشانی را بنویسید؛ مثل طبرسی ۱۱"><button class="btn navy">${icon('search')}پیدا کن</button></form><div class="pickbox"><div class="map" data-map></div><div class="mk-brand aim" aria-hidden="true">${BRAND}</div><div class="found" data-found role="status" hidden></div></div><p class="aimhint" data-hint></p><div class="df"><button type="button" class="btn pri" data-ok disabled>ثبت همین نقطه</button><button type="button" class="btn" data-me>${icon('pin')}موقعیت الان من</button></div></div>`;
    const hint = (p) => { $('[data-hint]', d).innerHTML = p ? h`${icon('check')}<span><b>${p.name}</b>${p.near ? ` · ${p.near}` : ''}</span>` : 'نوک نشانگر قرمز را روی محل فروشگاه ببرید و بعد ثبت را بزنید.'; }; hint();
    const fit = new ResizeObserver(() => m.map?.invalidateSize({ animate: false })); fit.observe($('.pickbox', d));
    d.onclose = () => { d.onclose = null; clearTimeout(timer); fit.disconnect(); m.map?.remove(); d.innerHTML = ''; ok(res); }; d.showModal();
    const mine = async (quiet) => { const p = await geo(); if (!m.map || !d.open || (quiet && wanted)) return; if (p.lat) { m.map.setView([p.lat, p.lng], 17); m.dot?.remove(); m.dot = me(m.L, p).addTo(m.map); } else if (!quiet) toast('موقعیت پیدا نشد. دسترسی موقعیت مکانی را روشن کنید یا نقشه را دستی ببرید.', 'bad'); };
    // Typed address: the map follows the best match, the other matches stay below the field. Coordinates copied from another map work too.
    const form = $('[data-find]', d), box = $('[data-found]', d), q = form.elements.q;
    const show = (p, i) => { wanted = p; $$('button', box).forEach((b, k) => b.setAttribute('aria-pressed', k === i)); hint(p.name && p); m.map?.setView([p.lat, p.lng], 17); };
    const find = async (typing) => {
      clearTimeout(timer); const t = q.value.trim(), my = ++turn, say = (s) => { box.hidden = !s; box.innerHTML = s ? h`<p>${s}</p>` : ''; };
      plaque = digits(t).match(/پلاک\s*:?\s*(\d{1,6})/)?.[1] || ''; const at = digits(t).match(/(-?\d{1,2}\.\d{3,})[\s,،]+(-?\d{1,3}\.\d{3,})/);
      if (at && Math.abs(at[1]) <= 85 && Math.abs(at[2]) <= 180) { say(''); return show({ lat: +at[1], lng: +at[2] }, -1); }
      if (t.length < 3) return say(typing ? '' : 'نام خیابان یا محله را بنویسید.'); if (!typing) say('در حال گشتن…');
      let l, other;
      try {
        const r = await fetch(`/api/places?q=${encodeURIComponent(t)}${typing ? '&typing' : ''}`); if (!r.ok) throw new Error(r.status === 429 ? 'جست‌وجو زیاد شد. نقشه را با دست جابه‌جا کنید.' : 'الان جست‌وجو انجام نشد. نقشه را با دست جابه‌جا کنید.');
        ({ list: l, other } = await r.json());
      } catch (e) { if (my === turn && !typing) say(e instanceof TypeError ? 'اینترنت وصل نیست.' : e.message); return; }
      if (my !== turn || !d.open) return; if (!l.length && typing) { say(''); timer = setTimeout(() => find(false), 1200); return; } if (!l.length) return say('این نشانی روی نقشه پیدا نشد. نام خیابان اصلی را بنویسید، یا نقشه را با دست ببرید.');
      box.hidden = false; box.scrollTop = 0; box.innerHTML = h`<p>${other ? 'خود این کوچه روی نقشه ثبت نشده. نزدیک‌ترین را بزنید و نقشه را کمی جابه‌جا کنید:' : l.length > 1 ? 'کدام یکی است؟ روی آن بزنید:' : 'پیدا شد. روی آن بزنید:'}</p>` + l.map((p, i) => h`<button type="button" data-i="${i}">${icon('pin')}<span><b>${p.name}</b>${p.near ? h`<small>${p.near}</small>` : ''}</span></button>`).join('');
      box.onclick = (e) => { const b = e.target.closest('button'); if (b) { show(l[b.dataset.i], +b.dataset.i); box.hidden = true; q.blur(); } }; show(l[0], 0);
    };
    // Text dragged from the page by accident must not land in the field; a touch on the map puts the list away, the field brings it back.
    q.ondrop = q.ondragover = (e) => e.preventDefault(); q.onfocus = () => { if ($('button', box)) box.hidden = false; };
    $('[data-map]', d).addEventListener('pointerdown', () => { box.hidden = true; });
    form.onsubmit = (e) => { e.preventDefault(); q.blur(); find(false); }; q.oninput = () => { clearTimeout(timer); turn++; timer = setTimeout(() => find(true), 700); };
    $('[data-x]', d).onclick = () => d.close(); $('[data-me]', d).onclick = () => { box.hidden = true; hint(); mine(); };
    $('[data-ok]', d).onclick = () => { const c = m.map.getCenter(); if (m.map.getZoom() < 14) return toast('کمی بیشتر زوم کنید تا محل دقیق‌تر باشد.', 'bad'); res = { lat: +c.lat.toFixed(6), lng: +c.lng.toFixed(6), plaque }; d.close(); };
    create($('[data-map]', d), start?.lat ? [start.lat, start.lng] : undefined, start?.lat ? 17 : 12).then((x) => { if (!x.map) return; m = x; if (!d.open) return m.map.remove(); const aim = $('.aim', d); m.map.on('movestart', () => aim.classList.add('up')).on('moveend', () => aim.classList.remove('up')); $('[data-ok]', d).disabled = false; if (wanted) m.map.setView([wanted.lat, wanted.lng], 17); else if (!start?.lat) mine(true); }, (e) => { $('[data-map]', d).innerHTML = h`<p class="mapmsg">${e.message}</p>`; });
  });
}
export const placeField = (has) => h`<div class="f place"><span>موقعیت روی نقشه</span><input type="hidden" name="lat"><input type="hidden" name="lng"><button type="button" class="cust ${has ? 'set' : ''}" data-do="placePick">${icon('pin')}<span class="grow">${has ? 'ثبت شده. برای تغییر بزنید' : 'انتخاب روی نقشه'}</span></button></div>`;
export const place = (d) => ({ lat: d.lat ? +d.lat : null, lng: d.lng ? +d.lng : null });
