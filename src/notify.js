// Notifications. An event writes one row per person, then wakes their devices: the installed programs through a live
// connection (Hub), browsers and iPhone home-screen apps through Web Push. A wake-up carries no content; the device then
// asks for its own news with its own login, so nothing leaks to a device whose owner has signed out.
const now = () => new Date().toISOString().slice(0, 19) + 'Z';
const PUSH_HOSTS = /^(fcm\.googleapis\.com|web\.push\.apple\.com|[a-z0-9-]+\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
export const goodEndpoint = (e) => { try { const u = new URL(e); return u.protocol === 'https:' && !u.port && !u.username && PUSH_HOSTS.test(u.hostname) && e.length < 1000; } catch { return false; } };

/** Holds the live connections of every installed program. Sleeping connections cost nothing (WebSocket hibernation). */
export class Hub {
  constructor(state) { this.state = state; state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('p', 'o')); }
  async fetch(request) {
    const keys = JSON.parse(request.headers.get('x-keys') || '[]');
    if (new URL(request.url).pathname === '/live') { const [client, server] = Object.values(new WebSocketPair()); this.state.acceptWebSocket(server, keys); return new Response(null, { status: 101, webSocket: client }); }
    const all = new Set(keys.flatMap((k) => this.state.getWebSockets(k)));
    for (const ws of all) try { ws.send('n'); } catch { /* already gone */ }
    return new Response(String(all.size));
  }
  webSocketMessage() {}
  webSocketClose(ws, code) { try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* closed */ } }
  webSocketError() {}
}
const hub = (env) => env.HUB.get(env.HUB.idFromName('all'));
export const connect = (env, keys) => hub(env).fetch('https://hub/live', { headers: { upgrade: 'websocket', 'x-keys': JSON.stringify(keys) } });

const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** Signs who is sending (VAPID, RFC 8292). The push services accept a token for up to a day. */
async function vapid(env, origin) {
  const e = new TextEncoder(), k = await crypto.subtle.importKey('jwk', JSON.parse(env.VAPID_KEY), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const t = [{ typ: 'JWT', alg: 'ES256' }, { aud: origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: 'https://miran.sam4.lol' }].map((x) => b64(e.encode(JSON.stringify(x)))).join('.');
  return `vapid t=${t}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, e.encode(t)))}, k=${env.VAPID_PUB}`;
}
async function push(env, db, endpoints) {
  const sign = {};
  await Promise.all(endpoints.map(async (endpoint) => {
    const o = new URL(endpoint).origin;
    const r = await fetch(endpoint, { method: 'POST', headers: { authorization: await (sign[o] ||= vapid(env, o)), ttl: '86400', urgency: 'high', 'content-length': '0' }, signal: AbortSignal.timeout(8000) }).catch((e) => ({ status: 0, text: () => e.message }));
    if (r.status === 404 || r.status === 410) await db.prepare('DELETE FROM push_subs WHERE endpoint=?').bind(endpoint).run();
    else if (!(r.status >= 200 && r.status < 300)) console.error('push', o, r.status, String(await r.text()).slice(0, 200));
  }));
}

/**
 * to: { roles, users, customer } — every match gets it once, never the person who did it.
 * once: true drops a repeat of the same title within ten minutes (for example when many prices are changed in a row).
 */
export async function deliver(env, db, actor, to, title, body, link, once = false) {
  const rows = (await db.prepare(`INSERT INTO notices (kind,user_id,title,body,link)
    SELECT kind,id,?1,?2,?3 FROM (
      SELECT 'user' kind,id FROM users WHERE status='active' AND (trial IS NULL OR code_expires>?4) AND id<>?5 AND (role IN (SELECT value FROM json_each(?6)) OR id IN (SELECT value FROM json_each(?7)))
      UNION SELECT 'shop',id FROM shop_users WHERE status='active' AND customer_id=?8) w
    WHERE ?9=0 OR NOT EXISTS (SELECT 1 FROM notices n WHERE n.kind=w.kind AND n.user_id=w.id AND n.title=?1 AND n.created_at>strftime('%Y-%m-%dT%H:%M:%SZ','now','-10 minutes'))
    RETURNING kind,user_id`).bind(title.slice(0, 120), body.slice(0, 300), link, now(), actor ?? 0, JSON.stringify(to.roles || []), JSON.stringify(to.users || []), to.customer ?? 0, once ? 1 : 0).all()).results;
  await wake(env, db, rows);
}
export async function wake(env, db, rows) {
  if (!rows.length) return;
  const keys = rows.map((r) => `${r.kind}:${r.user_id}`);
  const jobs = [hub(env).fetch('https://hub/wake', { headers: { 'x-keys': JSON.stringify(keys) } })];
  if (env.VAPID_KEY) jobs.push(db.prepare("SELECT endpoint FROM push_subs WHERE (kind,user_id) IN (SELECT json_extract(value,'$.kind'),json_extract(value,'$.user_id') FROM json_each(?)) LIMIT 40").bind(JSON.stringify(rows)).all().then((s) => push(env, db, s.results.map((x) => x.endpoint))));
  if (Math.random() < 0.02) jobs.push(db.prepare("DELETE FROM notices WHERE created_at<strftime('%Y-%m-%dT%H:%M:%SZ','now','-14 days')").run());
  for (const r of await Promise.allSettled(jobs)) if (r.status === 'rejected') console.error('wake', r.reason?.stack || r.reason);
}
