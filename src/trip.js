// The driver's round: puts the stops in the best order and fetches the road between them.
// Driving times come from FOSSGIS's public OSRM server (OpenStreetMap roads). It is asked rarely, answers are kept for a day, and when it
// does not answer the order is worked out from the distances alone, so a driver is never left without a route.
const ROADS = 'https://routing.openstreetmap.de/routed-car', ASK = { headers: { 'user-agent': 'shop-delivery-route/1.0' }, cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 86400, '400-599': 0 } } };
// The middle of phase 2 of the Toos industrial estate, until a manager puts the exact gate on the map.
export const FACTORY = { lat: 36.422781, lng: 59.418469 };

const R = Math.PI / 180;
/** Straight distance in metres. */
export const metres = (a, b) => 12742000 * Math.asin(Math.sqrt(Math.sin((b.lat - a.lat) * R / 2) ** 2 + Math.cos(a.lat * R) * Math.cos(b.lat * R) * Math.sin((b.lng - a.lng) * R / 2) ** 2));
// Streets are about a third longer than the straight line; 30 km/h is a normal average for a van in town.
const guess = (a, b) => { const m = metres(a, b) * 1.35; return { m, s: m / 8.33 }; };

async function ask(kind, points, query) {
  try {
    const r = await fetch(`${ROADS}/${kind}/v1/driving/${points.map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';')}?${query}`, { ...ASK, signal: AbortSignal.timeout(7000) });
    const j = r.ok ? await r.json() : null; if (j?.code === 'Ok') return j;
    console.error('roads', kind, r.status);
  } catch (e) { console.error('roads', kind, e.message); }
  return null;
}

/** Up to nine stops, a normal day: the exact answer. best[set][i] is the cheapest way to have seen every stop of the set and to stand at i. */
function exact(d) {
  const n = d.length - 2, full = (1 << n) - 1, best = [], from = [];
  for (let set = 1; set <= full; set++) {
    best[set] = Array(n).fill(Infinity); from[set] = Array(n).fill(-1);
    for (let i = 0; i < n; i++) if (set >> i & 1) {
      const rest = set ^ (1 << i); if (!rest) { best[set][i] = d[0][i + 1]; continue; }
      for (let k = 0; k < n; k++) if (rest >> k & 1) { const c = best[rest][k] + d[k + 1][i + 1]; if (c < best[set][i]) { best[set][i] = c; from[set][i] = k; } }
    }
  }
  let at = 0; for (let i = 1; i < n; i++) if (best[full][i] + d[i + 1][n + 1] < best[full][at] + d[at + 1][n + 1]) at = i;
  const out = []; for (let set = full; set; ) { out.unshift(at + 1); const prev = from[set][at]; set ^= 1 << at; at = prev; }
  return out;
}

/**
 * Best order for a round that starts at point 0, sees every point once and ends at the last point.
 * d[i][j] is the cost from i to j and may differ from d[j][i] (one-way streets). Cheapest insertion, then 2-opt and moving short pieces.
 * Running totals in both directions make every trial O(1), so sixty stops still take only a few milliseconds.
 */
export function bestOrder(d) {
  if (d.length < 12) return exact(d);
  const end = d.length - 1; let p = [0, end];
  const left = Array.from({ length: end - 1 }, (_, i) => i + 1);
  while (left.length) {
    let best = [Infinity];
    for (const [k, x] of left.entries()) for (let i = 1; i < p.length; i++) { const c = d[p[i - 1]][x] + d[x][p[i]] - d[p[i - 1]][p[i]]; if (c < best[0]) best = [c, k, i]; }
    p.splice(best[2], 0, left.splice(best[1], 1)[0]);
  }
  for (let round = 0; round < 60; round++) {
    const n = p.length, F = [0], B = [0]; for (let i = 1; i < n; i++) { F[i] = F[i - 1] + d[p[i - 1]][p[i]]; B[i] = B[i - 1] + d[p[i]][p[i - 1]]; }
    let win = -1e-6, next = null;
    for (let i = 1; i < n - 1; i++) for (let j = i; j < n - 1; j++) {
      const a = p[i - 1], x = p[i], y = p[j], b = p[j + 1], turn = (B[j] - B[i]) - (F[j] - F[i]);
      const flip = d[a][y] + d[x][b] + turn - d[a][x] - d[y][b];
      if (flip < win) { win = flip; next = [i, j, -1, 1]; }
      if (j - i > 2) continue;
      const out = d[a][b] - d[a][x] - d[y][b];
      for (let k = 0; k < n - 1; k++) {
        if (k >= i - 1 && k <= j) continue; const u = p[k], v = p[k + 1], gap = out - d[u][v], same = gap + d[u][x] + d[y][v], back = gap + d[u][y] + d[x][v] + turn;
        if (same < win) { win = same; next = [i, j, k, 0]; } if (back < win) { win = back; next = [i, j, k, 1]; }
      }
    }
    if (!next) break;
    const [i, j, k, rev] = next, piece = p.slice(i, j + 1); if (rev) piece.reverse();
    if (k < 0) p.splice(i, piece.length, ...piece); else { p.splice(i, piece.length); p.splice(k < i ? k + 1 : k + 1 - piece.length, 0, ...piece); }
  }
  return p.slice(1, -1);
}

/**
 * start, end: { lat, lng }; stops: [{ lat, lng, ... }] → the stops in driving order, each with the way to it (m, s), and the road as an encoded line.
 * The way back to `end` counts when choosing the order, because the van has to drive it too.
 */
export async function plan(start, stops, end) {
  if (!stops.length) return { stops: [], line: '', m: 0, s: 0, back: null, road: true };
  const pts = [start, ...stops, end], t = stops.length > 1 ? await ask('table', pts, 'annotations=duration') : null;
  const d = pts.map((a, i) => pts.map((b, j) => t?.durations?.[i]?.[j] ?? guess(a, b).s)), order = bestOrder(d).map((i) => stops[i - 1]);
  const all = [start, ...order, end], r = await ask('route', all, 'overview=full&geometries=polyline&steps=false'), legs = r?.routes?.[0]?.legs;
  const way = all.slice(1).map((x, i) => (legs?.[i] ? { m: legs[i].distance, s: legs[i].duration } : guess(all[i], x))).map((x) => ({ m: Math.round(x.m), s: Math.round(x.s) }));
  const sum = (k) => way.slice(0, -1).reduce((a, x) => a + x[k], 0);
  return { stops: order.map((x, i) => ({ ...x, ...way[i] })), line: legs ? r.routes[0].geometry : '', m: sum('m'), s: sum('s'), back: way.at(-1), road: !!legs };
}
