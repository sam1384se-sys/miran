// Finds a typed address on the map: OpenStreetMap's Nominatim for a finished text, and Photon (same data, forgives typing errors, meant for
// search-as-you-type) while somebody is still typing. Mashhad comes first; the rest of Iran only if Mashhad has nothing.
import { addressOf, faNum } from './address.js';

const HERE = [36.297, 59.606], AGENT = { 'user-agent': 'shop-address-lookup/1.0' }, KEEP = { cacheEverything: true, cacheTtlByStatus: { '200-299': 86400, '400-599': 0 } };
const km = (a, b) => Math.hypot((a.lat - b.lat) * 111, (a.lng - b.lng) * 89), far = (p) => km(p, { lat: HERE[0], lng: HERE[1] });
const latin = (t) => t.replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
const trim = (t) => t.replace(/\s+/g, ' ').replace(/^[،\s]+|[،\s]+$/g, '');
const FILLER = /(^|[\s،])(مشهد|خیابان|خ|کوچه|بلوار|نبش|بین|جنب|انتهای|ابتدای|روبروی|شماره)(?=[\s،]|$)/g;

/** The ways to write the same place, best first. House numbers and floors are not on the map and only spoil the search. */
export function spellings(text) {
  let t = String(text).replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  t = faNum(t).replace(/(پلاک|واحد|طبقه|کد\s*پستی)\s*:?\s*[۰-۹]+/g, ' ').replace(/[،,;/\\–-]+/g, '،').replace(/([آ-ی])([۰-۹])/g, '$1 $2').replace(/([۰-۹])([آ-ی])/g, '$1 $2');
  const parts = t.split('،').map(trim).filter((x) => x.length > 2), bare = (x) => trim(x.replace(FILLER, '$1'));
  t = parts.join('، ') || trim(t);
  // In a long address the numbered alley says the most, so it goes first.
  // Whatever comes after the number of an alley is a remark ("عبادی ۳۲ کنار نانوایی").
  const head = (x) => { const b = bare(x), m = b.match(/^[^۰-۹]*[آ-ی][^۰-۹]*[۰-۹]+(?![۰-۹])/)?.[0]; return m || b; };
  const alley = /[۰-۹]/.test(t) ? head(parts.findLast((x) => /[۰-۹]/.test(x)) || t) : '';
  const l = [alley, t, bare(t), latin(bare(t)), ...parts.slice(1).reverse().map(bare), parts.length > 1 ? bare(parts[0]) : ''];
  return [...new Set(l)].filter((x) => x.length > 1);
}

async function ask(url) {
  try {
    const r = await fetch(url, { headers: AGENT, signal: AbortSignal.timeout(5000), cf: KEEP });
    if (r.ok) return await r.json();
    console.error('place search', r.status);
  } catch (e) { console.error('place search', e.message); }
  return null;
}
const list = (l, name) => [...new Set(l.map((s) => (s || '').replace(/^شهر\s+/, '')))].filter((s) => s && s !== name).join('، ');

async function nominatim(q, inside) {
  const r = await ask(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=6&countrycodes=ir&accept-language=fa&viewbox=59.35,36.45,59.8,36.13&bounded=${inside ? 1 : 0}&q=${encodeURIComponent(q)}`);
  return (r || []).map((x) => {
    const a = addressOf(x.address || {}), name = faNum(x.name || a.address || String(x.display_name).split('،')[0]);
    return { lat: +x.lat, lng: +x.lon, name, near: list([a.address, a.area, x.address?.city || x.address?.town || ''], name) };
  });
}
async function photon(q) {
  const r = await ask(`https://photon.komoot.io/api/?limit=8&lat=${HERE[0]}&lon=${HERE[1]}&zoom=11&location_bias_scale=0.1&bbox=44,25,63.4,39.8&q=${encodeURIComponent(q)}`);
  return (r?.features || []).map(({ properties: p, geometry: g }) => {
    const name = faNum(p.name || p.street || '');
    return { lat: g.coordinates[1], lng: g.coordinates[0], name, near: list([p.street, p.locality || p.district, p.city].map((s) => faNum(s || '')), name) };
  });
}
const flat = (t) => faNum(t).replace(/[آأإ]/g, 'ا').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\u200c\s]+/g, ' ');
const NUM = /[۰-۹]+/g, TITLE = /^(شهید|شهدای|ایت|الله|دکتر|استاد|سردار|حجت|الاسلام|میدان|چهارراه|ایستگاه|و)$/;
const wordsOf = (q) => flat(q).replace(NUM, ' ').replace(FILLER, '$1').split(/[\s،]+/).filter((w) => w.length > 1 && !TITLE.test(w));

/** Best match first, without doubles (a long street comes in several pieces). `exact`: the numbers in the text are there too. */
function tidy(l, q) {
  const words = wordsOf(q), numbers = faNum(q).match(NUM) || [], out = [];
  for (const p of l) {
    if (!p.name || !isFinite(p.lat) || !isFinite(p.lng)) continue;
    const n = flat(p.name), all = `${n} ${flat(p.near)}`, has = all.match(NUM) || [], own = n.match(NUM) || [], part = (t) => words.length ? words.filter((w) => t.includes(w)).length / words.length : 0;
    const exact = numbers.every((x) => has.includes(x)), score = 4 * part(n) + 2 * part(all) + (exact ? 3 : 0) + (numbers.every((x) => own.includes(x)) ? 2 : 0) - (own.length && !numbers.length ? 1 : 0) - (/ایستگاه/.test(n) ? 2 : 0) - (/دهستان|روستا/.test(all) ? 3 : 0) + (/مشهد/.test(all) ? 2.5 : 0);
    out.push({ lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6), name: p.name.slice(0, 80), near: p.near.slice(0, 120), exact, hit: part(all), score });
  }
  out.sort((a, b) => b.score - a.score);
  const one = out.filter((p, i) => !out.slice(0, i).some((o) => o.name === p.name && km(o, p) < 0.4)), near = one.filter((p) => far(p) < 35);
  return near.length ? near : one;
}
const give = (l) => l.slice(0, 7).map(({ lat, lng, name, near }) => ({ lat, lng, name, near }));

/** `other` is true when the exact alley is not on the map and the list holds only its street or things around it. */
export async function findPlaces(text, typing) {
  const l = spellings(text), q = l[0]; if (!q) return { list: [], other: false };
  const seen = [], good = () => tidy(seen, q).filter((p) => p.exact && (p.hit > 0 || !wordsOf(q).length)), home = (r) => r.some((p) => far(p) < 35);
  // On the map the same alley may be written "عبادی ۳۲" or "عبادی۳۲", and both services take these for different words.
  const plain = trim(q.replace(FILLER, '$1')) || q, joined = plain.replace(/ (?=[۰-۹])/g, ''), forms = [...new Set([plain, joined])], fetchAll = async (f, list) => { for (const r of await Promise.all(list.map((x) => f(x)))) seen.push(...r); };
  await fetchAll(photon, forms); let r = good();
  if (typing) return { list: home(r) ? give(r) : [], other: false };
  for (const x of [...new Set([q, joined, ...l.slice(1, 4)])]) { if (home(r) && r[0].score >= 10) break; await fetchAll((y) => nominatim(y, true), [x]); r = good(); }
  if (home(r)) return { list: give(r), other: false };
  // The street without the alley's number is still a good start: the rest is a short move by hand.
  const street = trim(q.replace(NUM, ' '));
  if (/[۰-۹]/.test(q) && street.length > 1) { await fetchAll(photon, [street]); await fetchAll((y) => nominatim(y, true), [street]); }
  const some = tidy(seen, q).filter((p) => far(p) < 35 && p.hit > 0); if (some.length) return { list: give(some), other: true };
  if (r.length) return { list: give(r), other: false };
  await fetchAll((y) => nominatim(y, false), [q]); r = good(); return { list: give(r), other: false };
}
