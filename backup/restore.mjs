// Turns a backup copy into SQL for an empty, migrated database.
// Usage: node backup/restore.mjs <backup export .json> > restore.sql
//   1. npx wrangler d1 execute miran-backup --remote --json --command "SELECT tbl,page,cols,data FROM parts WHERE snapshot=(SELECT MAX(id) FROM snapshots WHERE done=1) ORDER BY tbl,page" > backup.json
//   2. node backup/restore.mjs backup.json > restore.sql
//   3. npx wrangler d1 create <new name>, put its id in wrangler.jsonc, then `d1 migrations apply` and `d1 execute <new name> --remote --file restore.sql`
//   4. node backup/restore-files.mjs <id of miran-backup> <id of the new database>   (photos and files of messages)
import fs from 'fs';
const d = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), parts = (Array.isArray(d) ? d[0].results : d.results);
const q = (v) => (v === null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`), seen = new Set(), out = ['PRAGMA defer_foreign_keys = true;', 'DROP TRIGGER IF EXISTS products_stock_guard;'];
for (const t of new Set(parts.map((p) => p.tbl))) out.push(`DELETE FROM "${t}";`);
for (const p of parts) { seen.add(p.tbl); const cols = JSON.parse(p.cols).map((c) => `"${c}"`).join(','); for (const r of JSON.parse(p.data)) out.push(`INSERT INTO "${p.tbl}" (${cols}) VALUES (${r.map(q).join(',')});`); }
out.push("CREATE TRIGGER products_stock_guard BEFORE UPDATE OF stock ON products WHEN NEW.stock < COALESCE((SELECT SUM(qty) FROM batches WHERE product_id = NEW.id), 0) - 0.0005 BEGIN SELECT RAISE(ABORT, 'stock_guard'); END;");
console.log(out.join('\n'));
