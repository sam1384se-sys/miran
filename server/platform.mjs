// Stands in for the Cloudflare services that src/worker.js uses, on one ordinary Linux server with nothing but Node.js:
// the database (SQLite), the static files, the live connections and the streams. No packages to download.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib'; import crypto from 'node:crypto'; import { DatabaseSync } from 'node:sqlite';

// ---------- database: the same calls as D1 ----------
/** `?` and `?3` become `:p1`, `:p3`; texts, names and comments stay as they are. */
export function named(sql) {
  let max = 0; const used = new Set();
  const out = sql.replace(/'(?:[^']|'')*'|"(?:[^"]|"")*"|--[^\n]*|\/\*[\s\S]*?\*\/|\?(\d*)/g, (m, n) => { if (m[0] !== '?') return m; const i = n ? +n : max + 1; max = Math.max(max, i); used.add(i); return ':p' + i; });
  return { sql: out, used: [...used], max };
}
export class Database {
  #db; #ready = new Map();
  constructor(file) { this.#db = new DatabaseSync(file); this.#db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON'); this.file = file; }
  exec(sql) { this.#db.exec(sql); }
  close() { this.#db.close(); }
  prepare(sql) { return new Statement(this, sql, []); }
  run(sql, args) {
    let s = this.#ready.get(sql);
    if (!s) { const n = named(sql); s = { ...n, st: this.#db.prepare(n.sql) }; if (this.#ready.size > 800) this.#ready.clear(); this.#ready.set(sql, s); }
    if (args.length !== s.max) throw new Error(`database: ${s.max} values expected, ${args.length} given`);
    const v = {}; for (const i of s.used) { const a = args[i - 1]; if (a === undefined) throw new Error('database: a value is undefined'); v['p' + i] = typeof a === 'boolean' ? +a : a instanceof ArrayBuffer ? new Uint8Array(a) : a; }
    const count = () => this.#db.prepare('SELECT total_changes() t, changes() c, last_insert_rowid() r').get(), was = count(), results = (s.used.length ? s.st.all(v) : s.st.all()).map((r) => ({ ...r })), is = count();
    return { success: true, results, meta: { changes: is.t === was.t ? 0 : is.c, last_row_id: is.r } };
  }
  /** All or nothing. Nothing else can come in between, because SQLite answers at once. */
  async batch(list) {
    this.#db.exec('BEGIN IMMEDIATE');
    try { const r = list.map((s) => this.run(s.sql, s.args)); this.#db.exec('COMMIT'); return r; } catch (e) { try { this.#db.exec('ROLLBACK'); } catch { /* SQLite has already done it */ } throw e; }
  }
}
class Statement {
  constructor(db, sql, args) { this.db = db; this.sql = sql; this.args = args; }
  bind(...args) { return new Statement(this.db, this.sql, args); }
  async all() { return this.db.run(this.sql, this.args); }
  async run() { return this.db.run(this.sql, this.args); }
  async first(col) { const r = this.db.run(this.sql, this.args).results[0]; return r ? (col ? r[col] : r) : null; }
}
/** Brings a database up to date with the files of a migrations folder; the names are kept where wrangler keeps them. */
export function migrate(db, dir) {
  db.exec("CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)");
  const have = new Set(db.run('SELECT name FROM d1_migrations', []).results.map((x) => x.name)), done = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) if (!have.has(f)) {
    db.exec('BEGIN'); try { db.exec(fs.readFileSync(path.join(dir, f), 'utf8')); db.run('INSERT INTO d1_migrations (name) VALUES (?)', [f]); db.exec('COMMIT'); done.push(f); } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  return done;
}

// ---------- static files: public/ with its _headers ----------
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', webmanifest: 'application/manifest+json', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg', svg: 'image/svg+xml', woff2: 'font/woff2', pdf: 'application/pdf', apk: 'application/vnd.android.package-archive', txt: 'text/plain; charset=utf-8' };
export class Files {
  #seen = new Map(); #rules = [];
  constructor(dir) {
    this.dir = path.resolve(dir); let r;
    for (const l of fs.readFileSync(path.join(dir, '_headers'), 'utf8').split('\n')) if (/^\S/.test(l)) this.#rules.push(r = { at: new RegExp('^' + l.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$'), h: [] }); else if (l.trim()) { const i = l.indexOf(':'); r.h.push([l.slice(0, i).trim().toLowerCase(), l.slice(i + 1).trim()]); }
  }
  #load(p) {
    const f = path.join(this.dir, p); if (!f.startsWith(this.dir + path.sep) || path.basename(f).startsWith('_')) return null;
    let st; try { st = fs.statSync(f); } catch { return null; } if (!st.isFile()) return null;
    const old = this.#seen.get(p); if (old?.at === st.mtimeMs) return old;
    const ext = path.extname(f).slice(1), body = fs.readFileSync(f), x = { at: st.mtimeMs, body, type: TYPES[ext] || 'application/octet-stream', etag: `"${crypto.createHash('sha256').update(body).digest('hex').slice(0, 24)}"` };
    if (/^(html|js|css|json|webmanifest|svg|txt)$/.test(ext)) { x.br = zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }); x.gzip = zlib.gzipSync(body, { level: 9 }); }
    if (body.length < 5e6) this.#seen.set(p, x); return x;
  }
  /** Unknown addresses show the program itself, like a single-page site on Cloudflare. */
  async fetch(input) {
    const req = input instanceof Request ? input : new Request(input), at = new URL(req.url).pathname; let p; try { p = decodeURIComponent(at); } catch { p = '/'; }
    if (!/^(GET|HEAD)$/.test(req.method)) return new Response(null, { status: 405 });
    if (p === '/index.html') return new Response(null, { status: 307, headers: { location: '/' } });
    const x = (p !== '/' && this.#load(p)) || this.#load('/index.html'), h = new Headers({ 'content-type': x.type, 'cache-control': 'public, max-age=0, must-revalidate', etag: x.etag });
    for (const r of this.#rules) if (r.at.test(at)) for (const [k, v] of r.h) h.set(k, v);
    if ((req.headers.get('if-none-match') || '').includes(x.etag)) return new Response(null, { status: 304, headers: h });
    const want = req.headers.get('accept-encoding') || '', enc = x.br && /\bbr\b/.test(want) ? 'br' : x.gzip && /\bgzip\b/.test(want) ? 'gzip' : '', body = enc ? x[enc] : x.body;
    if (x.br) h.set('vary', 'accept-encoding'); if (enc) h.set('content-encoding', enc); h.set('content-length', String(body.length));
    return new Response(req.method === 'HEAD' ? null : body, { headers: h });
  }
}

// ---------- live connections: what the Hub object does on Cloudflare ----------
/** Told apart from a normal answer by the server, which then upgrades the connection. */
export class Upgrade extends Response { constructor(keys) { super(null, { status: 204 }); this.keys = keys; } }
export class Live {
  #all = new Set(); #timer = setInterval(() => { for (const c of this.#all) if (Date.now() - c.seen > 12e4) c.socket.destroy(); else this.#send(c, 0x9, ''); }, 45000).unref();
  get size() { return this.#all.size; }
  idFromName() { return 0; }
  get() {
    return { fetch: async (url, init) => {
      const keys = JSON.parse(init.headers['x-keys'] || '[]'); if (url.endsWith('/live')) return new Upgrade(keys);
      let n = 0; for (const c of this.#all) if (c.keys.some((k) => keys.includes(k))) { this.#send(c, 0x1, 'n'); n++; } return new Response(String(n));
    } };
  }
  #send(c, op, text) { const b = Buffer.from(text); if (!c.socket.destroyed && b.length < 126) c.socket.write(Buffer.concat([Buffer.from([0x80 | op, b.length]), b])); }
  /** RFC 6455. The programs only ever send the letter p and get an o back, so long or split messages end the connection. */
  accept(req, socket, head, keys) {
    const key = req.headers['sec-websocket-key']; if (!key) return socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
    socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n');
    const c = { socket, keys, seen: Date.now() }; let buf = head; this.#all.add(c); socket.setNoDelay(true); socket.setTimeout(0);
    const eat = (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 2) {
        const op = buf[0] & 15, len = buf[1] & 127; if (len > 125 || !(buf[1] & 128) || !(buf[0] & 128)) return socket.destroy(); if (buf.length < 6 + len) return;
        const data = Buffer.from(buf.subarray(6, 6 + len)); for (let i = 0; i < len; i++) data[i] ^= buf[2 + i % 4]; buf = buf.subarray(6 + len); c.seen = Date.now();
        if (op === 1 && String(data) === 'p') this.#send(c, 0x1, 'o'); else if (op === 9) this.#send(c, 0xa, data); else if (op === 8) { this.#send(c, 0x8, len >= 2 ? data.subarray(0, 2) : ''); return socket.end(); }
      }
    };
    const bye = () => this.#all.delete(c); socket.on('data', eat).on('close', bye).on('error', bye); if (head.length) { buf = Buffer.alloc(0); eat(head); }
  }
  stop() { clearInterval(this.#timer); for (const c of this.#all) { this.#send(c, 0x8, Buffer.from([0x03, 0xe9])); c.socket.end(); } }
}

/** A stream whose length is known beforehand, so that a download shows its progress. */
export const lengths = new WeakMap();
globalThis.FixedLengthStream ||= class extends TransformStream { constructor(n) { super(); lengths.set(this.readable, n); } };
