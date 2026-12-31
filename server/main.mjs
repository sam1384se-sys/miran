// Runs the whole system on one ordinary server, for example in Iran: `node server/main.mjs` (Node.js 22.13 or newer).
// Settings come from the environment, see server/README.md. All data is in DATA_DIR.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { Readable } from 'node:stream'; import { pipeline } from 'node:stream/promises';
import { Database, Files, Live, Upgrade, lengths, migrate } from './platform.mjs';
import worker from '../src/worker.js';

const ROOT = path.resolve(import.meta.dirname, '..'), E = process.env, DATA = path.resolve(E.DATA_DIR || path.join(ROOT, 'data')), PORT = +(E.PORT || 3000), HOPS = +(E.PROXY_HOPS ?? 1);
const LOCAL = /^(localhost|127\.0\.0\.1)(:\d+)?$/, HOSTS = (E.HOSTS || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
for (const k of ['DB_USER', 'DB_PASS', 'VAPID_PUB', 'VAPID_KEY', 'HELLO_KEY']) if (!E[k]) { console.error(`setting ${k} is missing, see server/README.md`); process.exit(1); }
if (!HOSTS.length) console.warn('HOSTS is empty: the server answers only on localhost');
fs.mkdirSync(DATA, { recursive: true, mode: 0o700 });
// Three ways to lose data without a word, all stopped here: a disk that is not attached, an empty start by mistake, and a half-copied file.
if (E.NEED_DISK === '1' && fs.statSync(DATA).dev === fs.statSync(ROOT).dev) { console.error(`no separate disk is attached to ${DATA}; anything saved there would be lost at the next restart. Not starting.`); process.exit(1); }
const FILE = path.join(DATA, 'miran.db'), SEED = path.join(ROOT, 'seed/miran.db');
if (!fs.existsSync(FILE)) {
  if (fs.existsSync(SEED)) { fs.copyFileSync(SEED, FILE + '.part'); fs.renameSync(FILE + '.part', FILE); console.log('first start: data brought in from seed/miran.db'); }
  else if (E.ALLOW_EMPTY !== '1') { console.error(`${FILE} does not exist and there is no seed/miran.db. Not starting with an empty database (ALLOW_EMPTY=1 allows it).`); process.exit(1); }
}
const db = new Database(FILE), backup = new Database(path.join(DATA, 'backup.db')), live = new Live(), files = new Files(path.join(ROOT, 'public'));
console.log('database', migrate(db, path.join(ROOT, 'migrations')), 'backup', migrate(backup, path.join(ROOT, 'backup/migrations')));
const env = { DB: db, BACKUP: backup, ASSETS: files, HUB: live, ...Object.fromEntries(['DB_USER', 'DB_PASS', 'VAPID_PUB', 'VAPID_KEY', 'HELLO_KEY', 'MAIN_DOMAIN', 'MAIN_DOMAIN_EXPIRES'].filter((k) => E[k]).map((k) => [k, E[k]])) };
const jobs = new Set(), ctx = { waitUntil: (p) => { const j = Promise.resolve(p).catch((e) => console.error('job', e?.stack || e)).finally(() => jobs.delete(j)); jobs.add(j); }, passThroughOnException() {} };
const FIRST = /^\/(api\/.*|app\/.*\.exe|guide\/.*)?$/; // the same addresses as run_worker_first in wrangler.jsonc

/** The visitor's address and protocol, as the host's own front server saw them. What the visitor claims about these is dropped. */
async function toRequest(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',').map((x) => x.trim()).filter(Boolean), ip = HOPS && fwd.length >= HOPS ? fwd[fwd.length - HOPS] : req.socket.remoteAddress || '';
  const proto = HOPS && String(req.headers['x-forwarded-proto'] || '').split(',').pop().trim() || 'http', h = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (!/^(cf-|x-forwarded-|connection$|upgrade$|transfer-encoding$|keep-alive$|expect$)/.test(k)) for (const x of [v].flat()) h.append(k, x);
  h.set('cf-connecting-ip', ip); let body;
  if (!/^(GET|HEAD)$/.test(req.method)) { const l = []; let n = 0; for await (const c of req) { if ((n += c.length) > 4e6) throw Object.assign(new Error('too large'), { status: 413 }); l.push(c); } body = Buffer.concat(l); }
  return new Request(`${proto === 'https' ? 'https' : 'http'}://${req.headers.host}${req.url.startsWith('/') ? req.url : '/'}`, { method: req.method, headers: h, body });
}
const known = (req) => { const h = String(req.headers.host || '').toLowerCase(); return HOSTS.includes(h) || LOCAL.test(h); };
const answer = async (request) => (FIRST.test(new URL(request.url).pathname) ? worker.fetch(request, env, ctx) : files.fetch(request));

const server = http.createServer(async (req, res) => {
  try {
    if (req.url === '/healthz') { db.run('SELECT 1', []); return res.writeHead(200, { 'content-type': 'text/plain' }).end('ok'); }
    if (!known(req)) return res.writeHead(421).end();
    const r = await answer(await toRequest(req)); if (r instanceof Upgrade) return res.writeHead(426).end();
    const h = {}; for (const [k, v] of r.headers) if (k !== 'set-cookie') h[k] = v; const ck = r.headers.getSetCookie(); if (ck.length) h['set-cookie'] = ck;
    if (r.body && lengths.has(r.body)) h['content-length'] = String(lengths.get(r.body));
    res.writeHead(r.status, h); if (!r.body || req.method === 'HEAD') return res.end(); await pipeline(Readable.fromWeb(r.body), res);
  } catch (e) { if (e.code !== 'ERR_STREAM_PREMATURE_CLOSE' && !e.status) console.error('request', e.stack || e); if (!res.headersSent) res.writeHead(e.status || 500, { 'content-type': 'application/json', connection: 'close' }).end('{"error":"خطایی در سرور رخ داد. دوباره تلاش کنید."}'); else res.destroy(); }
});
server.on('upgrade', async (req, socket, head) => {
  socket.on('error', () => {});
  try { if (!known(req)) return socket.end('HTTP/1.1 421 Misdirected Request\r\n\r\n'); const q = await toRequest(req); q.headers.set('upgrade', 'websocket'); const r = await answer(q); if (r instanceof Upgrade) live.accept(req, socket, head, r.keys); else socket.end(`HTTP/1.1 ${r.status} No\r\nContent-Length: 0\r\nConnection: close\r\n\r\n`); } catch (e) { console.error('upgrade', e.stack || e); socket.destroy(); }
});
server.headersTimeout = 20000; server.requestTimeout = 120000; server.keepAliveTimeout = 65000;
server.listen(PORT, E.LISTEN || '0.0.0.0', () => console.log(`ready on ${PORT}, data in ${DATA}`));

/** Every four hours: the copy inside backup.db. Once a day: also a plain copy of the whole database file, the last 14 are kept. */
async function chores() {
  await worker.scheduled({}, env, ctx);
  const dir = path.join(DATA, 'copies'), f = path.join(dir, `miran-${new Date().toISOString().slice(0, 10)}.db`); fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(f)) { db.run('VACUUM INTO ?', [f + '.part']); fs.renameSync(f + '.part', f); for (const x of fs.readdirSync(dir).filter((n) => /^miran-[\d-]+\.db$/.test(n)).sort().slice(0, -14)) fs.unlinkSync(path.join(dir, x)); }
}
const tick = () => chores().then(() => console.log('chores done'), (e) => console.error('chores', e.stack || e)); setTimeout(tick, +(E.FIRST_CHORES_MS || 60000)).unref(); setInterval(tick, 4 * 36e5).unref();
let going = false;
async function stop() { if (going) return; going = true; live.stop(); server.close(); server.closeIdleConnections(); await Promise.race([Promise.allSettled([...jobs]), new Promise((ok) => setTimeout(ok, 8000))]); db.close(); backup.close(); process.exit(0); }
process.on('SIGTERM', stop).on('SIGINT', stop);
