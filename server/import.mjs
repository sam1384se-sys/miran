// Fills a new, empty data folder from the live database: node server/import.mjs <export.sql> <data folder>
// The export is made with: npx wrangler d1 export miran-main-eu --remote --output export.sql   (this only reads the live database)
import fs from 'node:fs'; import path from 'node:path'; import { DatabaseSync } from 'node:sqlite';
const [src, dir] = process.argv.slice(2); if (!src || !dir) { console.error('usage: node server/import.mjs <export.sql> <data folder>'); process.exit(1); }
const f = path.join(dir, 'miran.db'); if (fs.existsSync(f)) { console.error(f + ' exists already; nothing was changed'); process.exit(1); }
fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); const part = f + '.part'; fs.rmSync(part, { force: true });
const db = new DatabaseSync(part, { enableForeignKeyConstraints: false });
db.exec('BEGIN'); db.exec(fs.readFileSync(src, 'utf8').replace(/^PRAGMA[^;]*;/gm, '')); db.exec('COMMIT');
const bad = db.prepare('PRAGMA foreign_key_check').all(), ok = db.prepare('PRAGMA integrity_check').get(); if (bad.length || Object.values(ok)[0] !== 'ok') { console.error('the copy is damaged', bad.slice(0, 5), ok); process.exit(1); }
for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()) console.log(name.padEnd(20), db.prepare(`SELECT COUNT(*) n FROM "${name}"`).get().n);
db.close(); fs.renameSync(part, f); console.log('ready: ' + f);
