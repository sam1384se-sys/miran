// The two addresses of the same system, on two unrelated domains. The key proves that an address really is ours: an expired
// domain can be bought by a stranger, and then answers, but cannot sign.
export const HOSTS = ['miran.sam4.lol', 'miran.saman84.loc.cc'];
export const HELLO = 'MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEXOroEw4A8W3zqNTMCEeRM1bfD427e3SN8t4ySKj1Q+X7P5c0ZnhCFcYV1Ibz+JJV095oM9q2r2qWEmSoHDFMhg==';
const raw = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
/** 'ok' ours, 'wrong' somebody else or broken, 'down' no answer. */
export async function hello(host) {
  const n = crypto.randomUUID(); let r;
  try { r = await fetch(`https://${host}/api/hello?n=${n}`, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(7000) }); } catch { return 'down'; }
  try {
    const { sig } = await r.json(), k = await crypto.subtle.importKey('spki', raw(HELLO), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, raw(sig), new TextEncoder().encode(`miran|${host}|${n}`)) ? 'ok' : 'wrong';
  } catch { return 'wrong'; }
}
/** In a browser on one of our addresses: the other address, if this one no longer works and the other one does. */
export async function otherHome() { const me = location.host, o = HOSTS.includes(me) && HOSTS.find((h) => h !== me); return o && await hello(me) !== 'ok' && await hello(o) === 'ok' ? `https://${o}/` : ''; }
