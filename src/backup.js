// Copies the whole live database into the separate backup database, and watches the expiry date of the main domain.
// SQLite builds the JSON itself, so the Worker only carries it across and stays inside the free CPU limit.
const PAGE = 1000, SKIP = ['product_images', 'file_parts', 'sessions', 'attempts', 'notices', 'push_subs', 'd1_migrations'];

export async function snapshot(env) {
  const { DB: db, BACKUP: to } = env, at = new Date().toISOString().slice(0, 19) + 'Z';
  const tables = (await db.prepare("SELECT m.name, (SELECT json_group_array(p.name) FROM pragma_table_info(m.name) p) cols FROM sqlite_master m WHERE m.type='table' AND m.name NOT LIKE 'sqlite_%' AND m.name NOT LIKE '_cf_%' ORDER BY m.name").all()).results.filter((t) => !SKIP.includes(t.name));
  const n = await db.prepare(`SELECT ${tables.map((t) => `(SELECT COUNT(*) FROM "${t.name}") "${t.name}"`).join(',')}`).first();
  const pages = tables.flatMap((t) => Array.from({ length: Math.max(1, Math.ceil(n[t.name] / PAGE)) }, (_, page) => ({ ...t, page })));
  const { id } = await to.prepare('INSERT INTO snapshots (at) VALUES (?) RETURNING id').bind(at).first();
  let rows = 0;
  for (let i = 0; i < pages.length; i += 12) {
    const l = pages.slice(i, i + 12);
    const r = await db.prepare(`SELECT ${l.map((p, k) => `(SELECT json_group_array(json_array(${JSON.parse(p.cols).map((c) => `"${c}"`).join(',')})) FROM (SELECT * FROM "${p.name}" ORDER BY rowid LIMIT ${PAGE} OFFSET ${p.page * PAGE})) p${k}`).join(',')}`).first();
    await to.prepare(`INSERT INTO parts (snapshot,tbl,page,cols,data) VALUES ${l.map(() => '(?,?,?,?,?)').join(',')}`).bind(...l.flatMap((p, k) => [id, p.name, p.page, p.cols, r['p' + k]])).run();
  }
  for (const t of tables) rows += n[t.name];
  // Product photos change rarely: each version is copied once, a few per run.
  const have = new Set((await to.prepare("SELECT product_id||'/'||v k FROM images").all()).results.map((x) => x.k));
  const missing = (await db.prepare('SELECT product_id,v FROM product_images').all()).results.filter((x) => !have.has(`${x.product_id}/${x.v}`)).slice(0, 5);
  for (const m of missing) { const x = await db.prepare('SELECT mime,data FROM product_images WHERE product_id=? AND v=?').bind(m.product_id, m.v).first(); if (x) await to.prepare('INSERT OR IGNORE INTO images VALUES (?,?,?,?)').bind(m.product_id, m.v, x.mime, x.data).run(); }
  // Files of messages: each part once, a few per run, newest runs catch up. What was deleted by its sender leaves the backup too.
  const last = await to.prepare('SELECT COALESCE(MAX(file_id),0) f FROM file_parts').first(), got = (await to.prepare('SELECT n FROM file_parts WHERE file_id=?').bind(last.f).all()).results.map((x) => x.n);
  const next = (await db.prepare('SELECT p.file_id,p.n FROM file_parts p JOIN files f ON f.id=p.file_id WHERE f.ready=1 AND f.gone=0 AND (p.file_id>?1 OR (p.file_id=?1 AND p.n NOT IN (SELECT value FROM json_each(?2)))) ORDER BY p.file_id,p.n LIMIT 8').bind(last.f, JSON.stringify(got)).all()).results;
  for (const m of next) { const x = await db.prepare('SELECT data FROM file_parts WHERE file_id=? AND n=?').bind(m.file_id, m.n).first(); if (x) await to.prepare('INSERT OR IGNORE INTO file_parts VALUES (?,?,?)').bind(m.file_id, m.n, x.data).run(); }
  const gone = JSON.stringify((await db.prepare('SELECT id FROM files WHERE gone=1 LIMIT 500').all()).results.map((x) => x.id));
  if (gone !== '[]') { await to.prepare('DELETE FROM file_parts WHERE file_id IN (SELECT value FROM json_each(?))').bind(gone).run(); await db.prepare('UPDATE files SET gone=2 WHERE id IN (SELECT value FROM json_each(?))').bind(gone).run(); }
  // Finished only now, so a copy that broke half-way is never taken for a good one. Kept: the last eight, and the last of each day for three weeks.
  await to.prepare('UPDATE snapshots SET done=1,rows=? WHERE id=?').bind(rows, id).run();
  await to.prepare(`DELETE FROM snapshots WHERE id NOT IN (SELECT id FROM snapshots WHERE done=1 ORDER BY id DESC LIMIT 8) AND id NOT IN (SELECT MAX(id) FROM snapshots WHERE done=1 AND at>strftime('%Y-%m-%dT%H:%M:%SZ','now','-21 days') GROUP BY substr(at,1,10))`).run();
  await to.prepare('DELETE FROM parts WHERE snapshot NOT IN (SELECT id FROM snapshots)').run();
  return { id, rows };
}
export const lastSnapshot = async (env) => (env.BACKUP ? env.BACKUP.prepare('SELECT at,rows FROM snapshots WHERE done=1 ORDER BY id DESC LIMIT 1').first() : null);

/** The registry's own WHOIS service (port 43). */
async function whois(domain) {
  const { connect } = await import('cloudflare:sockets'), s = connect({ hostname: 'whois.nic.' + domain.split('.').pop(), port: 43 }), w = s.writable.getWriter(); let t;
  try { await Promise.race([w.write(new TextEncoder().encode(domain + '\r\n')).then(() => new Response(s.readable).text()).then((x) => { t = x; }), new Promise((_, no) => setTimeout(() => no(new Error('whois timeout')), 10000))]); } finally { s.close().catch(() => {}); }
  const at = /^\s*(?:Registry )?Expir(?:y|ation) Date:\s*(\S+)/im.exec(t)?.[1]; if (!at) throw new Error('whois: no date'); return at;
}
/** Three ways to learn the date, because registries often turn shared servers away: WHOIS, the registry's RDAP (address from IANA's public list), rdap.org. */
async function expiryOf(domain, fetcher, sock) {
  const ask = async (url) => { const r = await fetcher(url, { headers: { accept: 'application/rdap+json, application/json', 'user-agent': 'domain-expiry-check/1.0' }, signal: AbortSignal.timeout(10000) }); if (!r.ok) throw new Error(`rdap ${r.status} ${new URL(url).host}`); return r.json(); };
  const registry = async () => { const end = domain.split('.').pop(), l = (await ask('https://data.iana.org/rdap/dns.json')).services.find((x) => x[0].includes(end))?.[1]; if (!l) throw new Error('rdap: no registry'); return (l.find((x) => x.startsWith('https:')) || l[0]).replace(/\/?$/, '/') + 'domain/' + domain; };
  const why = [];
  try { const at = await sock(domain); if (isNaN(Date.parse(at))) throw new Error('whois: no date'); return at; } catch (e) { why.push(e.message); }
  for (const from of [registry, async () => 'https://rdap.org/domain/' + domain]) try {
    const at = (await ask(await from())).events?.find((e) => e.eventAction === 'expiration')?.eventDate; if (at && !isNaN(Date.parse(at))) return at; throw new Error('rdap: no date');
  } catch (e) { why.push(e.message); }
  throw new Error(why.join(' | '));
}
/** Expiry date of the main domain from the public registry (RDAP). Returns { expires, warn } and warns once at each step. */
export async function domainWatch(env, domain, fetcher = fetch, sock = whois) {
  const get = async (k) => (await env.DB.prepare('SELECT v FROM settings WHERE k=?').bind(k).first())?.v, set = (k, v) => env.DB.prepare('INSERT INTO settings VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(k, v).run();
  // Nobody answers: go on with the last date that was learnt, or the one in the settings of the Worker.
  const expires = await expiryOf(domain, fetcher, sock).catch(async (e) => { const last = await get('domain_expires') || env.MAIN_DOMAIN_EXPIRES; if (!last) throw e; console.warn('domain', e.message); return last; });
  const days = Math.ceil((Date.parse(expires) - Date.now()) / 864e5), step = [1, 3, 7, 14, 30].find((s) => days <= s), mark = step ? `${expires.slice(0, 10)}/${step}` : '';
  await set('domain_expires', expires.slice(0, 10)); const warn = !!mark && (await get('domain_warned')) !== mark; if (warn) await set('domain_warned', mark);
  return { expires, days, warn };
}
