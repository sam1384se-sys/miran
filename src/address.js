// Turns OpenStreetMap's address parts into the two fields of the shop form.
export const faNum = (t) => String(t).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
/** The district has its own field, so the address does not repeat it; the city is named only outside Mashhad. */
export function addressOf(a) {
  const clean = (t) => faNum(t || '').replace(/^(محله|شهر)\s+/, '').trim(), city = clean(a.city || a.town || a.village || a.municipality), road = clean(a.road || a.pedestrian || a.footway);
  const area = clean(a.neighbourhood || a.quarter || a.suburb || a.village || a.town) || (city === 'مشهد' ? '' : city);
  const address = road ? [city && city !== 'مشهد' && city !== area ? city : '', road, a.house_number ? `پلاک ${faNum(a.house_number)}` : ''].filter(Boolean).join('، ') : '';
  return { area: area.slice(0, 60), address: address.slice(0, 300) };
}
