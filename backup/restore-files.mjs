// Copies product photos and the files of messages from the backup database into a restored one (they are too large for restore.sql).
// Usage: CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=… node backup/restore-files.mjs <id of miran-backup> <id of the new database>
const [from, to] = process.argv.slice(2), base = `https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/d1/database/`;
if (!from || !to || from === to) throw new Error('two different database ids are needed');
const q = async (id, sql, params = []) => { const r = await (await fetch(base + id + '/query', { method: 'POST', headers: { authorization: 'Bearer ' + process.env.CLOUDFLARE_API_TOKEN, 'content-type': 'application/json' }, body: JSON.stringify({ sql, params }) })).json(); if (!r.success) throw new Error(JSON.stringify(r.errors)); return r.result[0].results; };
let n = 0;
for (const x of await q(from, 'SELECT product_id p,v FROM images')) { const [d] = await q(from, 'SELECT mime,hex(data) d FROM images WHERE product_id=? AND v=?', [x.p, x.v]); if ((await q(to, "INSERT OR REPLACE INTO product_images (product_id,mime,data,v) SELECT ?1,?2,unhex(?3),?4 WHERE EXISTS (SELECT 1 FROM products WHERE id=?1 AND image LIKE '%v='||?4) RETURNING product_id", [x.p, d.mime, d.d, x.v])).length) n++; }
console.log('photos', n); n = 0;
for (const x of await q(from, 'SELECT file_id f,n FROM file_parts ORDER BY 1,2')) { const [d] = await q(from, 'SELECT data FROM file_parts WHERE file_id=? AND n=?', [x.f, x.n]); if ((await q(to, 'INSERT OR REPLACE INTO file_parts SELECT ?1,?2,?3 WHERE EXISTS (SELECT 1 FROM files WHERE id=?1 AND gone=0) RETURNING n', [x.f, x.n, d.data])).length) n++; }
console.log('file parts', n);
