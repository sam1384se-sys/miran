// Shared by the browser (preview) and the Worker (the price that counts), so both always agree.
const live = (r, kind, today) => r.active && (!r.customer_kind || r.customer_kind === kind) && (!r.starts || r.starts <= today) && (!r.ends || r.ends >= today);
const best = (list) => list.reduce((a, r) => (!a || r.min_qty > a.min_qty || (r.min_qty === a.min_qty && r.customer_kind && !a.customer_kind) ? r : a), null);

/** Unit price after the best tier: the cheapest applicable price wins, never above the list price. */
export function unitPrice(p, qty, promos, kind, today) {
  if (!p.price) return 0;
  return Math.min(p.price, ...promos.filter((r) => r.type === 'tier' && r.product_id === p.id && r.price > 0 && qty >= r.min_qty && live(r, kind, today)).map((r) => r.price));
}
/** One gift rule applies per product: the highest step reached (a customer-type rule beats a general one). */
export function giftFor(p, qty, promos, kind, today) {
  const r = best(promos.filter((x) => x.type === 'gift' && x.product_id === p.id && qty >= x.min_qty && live(x, kind, today)));
  return r && { product_id: r.gift_product_id, qty: Math.round(Math.floor(qty / r.min_qty + 1e-9) * r.gift_qty * 1000) / 1000 };
}
/** items: [[product id, qty]]. Returns priced lines; a gift of a product not in the cart becomes a line with qty 0. */
export function priceCart(items, products, promos, kind, today) {
  const by = new Map(products.map((p) => [p.id, p])), out = new Map();
  for (const [id, qty] of items) { const p = by.get(+id); if (p) out.set(p.id, { id: p.id, name: p.name, unit: p.unit, qty, base: p.price, price: unitPrice(p, qty, promos, kind, today), gift: 0 }); }
  for (const [id, qty] of items) {
    const p = by.get(+id), g = p && giftFor(p, qty, promos, kind, today), gp = g && by.get(g.product_id);
    if (!gp || !gp.active) continue;
    if (!out.has(gp.id)) out.set(gp.id, { id: gp.id, name: gp.name, unit: gp.unit, qty: 0, base: gp.price, price: 0, gift: 0 });
    const l = out.get(gp.id); l.gift = Math.round((l.gift + g.qty) * 1000) / 1000;
  }
  const lines = [...out.values()];
  return { lines, subtotal: lines.reduce((s, l) => s + Math.round(l.qty * l.price), 0) };
}
