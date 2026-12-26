// Usage: node pack.mjs <folder with electron-v*-win32-x64.zip> <electron version> <out dir> [x64|ia32]
import { packager } from '@electron/packager'; import fs from 'fs'; import path from 'path';
const [zips, version, out, arch = 'x64'] = process.argv.slice(2), here = import.meta.dirname;
fs.copyFileSync(here + '/miran.ico', here + '/app/miran.ico');
const [dir] = await packager({ dir: here + '/app', out, overwrite: true, platform: 'win32', arch, electronVersion: version, electronZipDir: zips, name: 'Miran', icon: here + '/miran.ico', asar: true, prune: false, appCopyright: 'Miran',
  win32metadata: { CompanyName: 'Miran', FileDescription: 'میران', ProductName: 'میران', InternalName: 'Miran', OriginalFilename: 'Miran.exe' } });
for (const f of fs.readdirSync(dir + '/locales')) if (!/^(fa|en-US)\.pak$/.test(f)) fs.rmSync(path.join(dir, 'locales', f));
console.log(dir);
