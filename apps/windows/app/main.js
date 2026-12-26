// Miran desktop program: its own window, engine, icon and saved login. It does not use any installed browser.
const { app, BrowserWindow, Menu, Notification, Tray, dialog, ipcMain, net, session, shell } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os'), tls = require('tls'), crypto = require('crypto');
// The same system on two unrelated domains. The key proves an address is really ours, because an expired domain can be bought by a stranger.
const HOSTS = ['miran.sam4.lol', 'miran.saman84.loc.cc'], SCHEME = 'https:';
const HELLO = crypto.createPublicKey({ key: Buffer.from('MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEXOroEw4A8W3zqNTMCEeRM1bfD427e3SN8t4ySKj1Q+X7P5c0ZnhCFcYV1Ibz+JJV095oM9q2r2qWEmSoHDFMhg==', 'base64'), format: 'der', type: 'spki' });
let host = HOSTS[0];
const home = () => `${SCHEME}//${host}/`, file = (n) => path.join(__dirname, n), note = (n) => path.join(app.getPath('userData'), n);
const ours = (u) => { try { const x = new URL(u); return x.protocol === SCHEME && x.host === host; } catch { return false; } };
const outside = (u) => { if (/^(https?|tel|sms|mailto):/i.test(u)) shell.openExternal(u).catch(() => {}); };
let win, splash, tray, quitting = false, hidden = process.argv.includes('--hidden'), waiting = '';
const APP_ID = 'lol.sam4.miran';
// Windows 7 and 8: old graphics drivers often give a black window, so draw without them.
const old = process.platform === 'win32' && parseInt(os.release(), 10) < 10; if (old) app.disableHardwareAcceleration();

/** Old Windows copies may lack newer root certificates. If Windows does not know the issuer, check the same certificate fully against the roots inside this program. */
const secondLook = (host, fingerprint) => new Promise((done) => {
  const s = tls.connect({ host, port: 443, servername: host, ALPNProtocols: ['http/1.1'] }, () => { const c = s.getPeerCertificate(); done(s.authorized && !!c.raw && 'sha256/' + crypto.createHash('sha256').update(c.raw).digest('base64') === fingerprint); s.destroy(); });
  s.setTimeout(8000, () => { s.destroy(); done(false); }); s.on('error', () => done(false));
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => show());
  app.on('before-quit', () => { quitting = true; });
  app.setAppUserModelId(APP_ID);
  Menu.setApplicationMenu(null);
  app.whenReady().then(start);
  app.on('window-all-closed', () => app.quit());
}

/** 'ok' ours, 'wrong' somebody else or broken, 'down' no answer. */
const hello = (h) => new Promise((done) => {
  const n = crypto.randomUUID(), q = net.request({ url: `${SCHEME}//${h}/api/hello?n=${n}`, session: session.defaultSession, credentials: 'omit', cache: 'no-store' }), end = (v) => { clearTimeout(t); done(v); };
  const t = setTimeout(() => { q.abort(); done('down'); }, 7000);
  q.on('error', () => end('down'));
  q.on('response', (r) => { let b = ''; r.on('data', (d) => { if (b.length < 5000) b += d; }); r.on('error', () => end('down')); r.on('end', () => { try { end(crypto.verify('sha256', Buffer.from(`miran|${h}|${n}`), { key: HELLO, dsaEncoding: 'ieee-p1363' }, Buffer.from(JSON.parse(b).sig, 'base64')) ? 'ok' : 'wrong'); } catch { end('wrong'); } }); });
  q.end();
});
let packed = '';
/** Remembers what only this computer has (orders waiting to be sent), in case the address has to change. */
async function pack() { if (win && ours(win.webContents.getURL())) try { const s = await win.webContents.executeJavaScript('globalThis.carry?.()'); if (s) fs.writeFileSync(note('carry.json'), s); } catch { /* page is changing */ } }
/** Moves to the other address with the saved sign-in: both addresses use the same database, so the same session is valid there. */
async function moveTo(next) {
  const jar = session.defaultSession.cookies, was = host; await pack();
  for (const c of await jar.get({ url: `${SCHEME}//${was}/api` })) if (/^miran_(s|shop)$/.test(c.name)) await jar.set({ url: `${SCHEME}//${next}/api`, name: c.name, value: c.value, path: '/api', secure: SCHEME === 'https:', httpOnly: true, sameSite: 'strict', expirationDate: c.expirationDate }).catch(() => {});
  host = next; try { fs.writeFileSync(note('host'), next); packed = fs.readFileSync(note('carry.json'), 'utf8'); } catch { /* nothing waiting */ }
}
let opening = false;
/** Opens the first address that proves to be ours. Without internet the last one is opened from the program's own cache. */
async function open() {
  if (opening || !win) return; opening = true;
  try {
    const asks = HOSTS.map(hello); // all at once, so a dead address costs no extra time
    let state, mine; for (const [i, h] of HOSTS.entries()) { state = await asks[i]; if (state === 'ok') { if (h !== host) await moveTo(h); break; } if (h === host) mine = state; }
    if (!win) return;
    if (state !== 'ok' && mine === 'wrong') win.loadFile(file('offline.html')); else win.loadURL(home());
  } finally { opening = false; }
}
/** While the program is open: leave an address that died, and go back to the main one when nobody is looking. */
async function watch() {
  if (!win || opening || !ours(win.webContents.getURL())) return; await pack();
  const [main, spare] = HOSTS; let next = '';
  if (host !== main) { if (!win.isFocused() && await hello(main) === 'ok') next = main; }
  else if (await hello(main) !== 'ok' && await hello(spare) === 'ok' && await hello(main) !== 'ok') next = spare;
  if (next && win && !opening) { await moveTo(next); win.loadURL(home()); }
}

/** Brings the window up, on the page a notification points at if there is one. */
function show(link = '') {
  if (!win) return; hidden = false;
  if (link) { if (ours(win.webContents.getURL()) && !win.webContents.isLoading()) win.webContents.executeJavaScript(`globalThis.openNotice?.(${JSON.stringify(link)})`).catch(() => {}); else waiting = link; }
  if (win.isMinimized()) win.restore();
  if (!splash) { if (!win.isVisible()) win.maximize(); win.show(); win.focus(); }
  win.flashFrame(false);
}

/** First run: start with Windows (it can be turned off in the menu beside the clock), and let Windows 10 and 11 know whose notifications these are. */
const login = { name: 'Miran', args: ['--hidden'] };
function settle() {
  if (process.platform !== 'win32' || !app.isPackaged) return;
  const mark = note('settled');
  if (!fs.existsSync(mark)) { app.setLoginItemSettings({ ...login, openAtLogin: true }); try { fs.writeFileSync(mark, '1'); } catch { /* asked again next time */ } }
  const link = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'میران.lnk');
  try { if (shell.readShortcutLink(link).appUserModelId !== APP_ID) shell.writeShortcutLink(link, 'update', { target: process.execPath, appUserModelId: APP_ID }); } catch { /* the shortcut was removed: the bubble beside the clock is used */ }
}
function trayMenu() {
  const win32 = process.platform === 'win32' && app.isPackaged;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'باز کردن میران', click: () => show() },
    ...(win32 ? [{ label: 'روشن شدن همراه ویندوز', type: 'checkbox', checked: app.getLoginItemSettings(login).openAtLogin, click: (i) => app.setLoginItemSettings({ ...login, openAtLogin: i.checked }) }] : []),
    { type: 'separator' }, { label: 'خروج', click: () => { quitting = true; app.quit(); } },
  ]));
}
let bubble = '';
const balloon = (title, body, link) => { bubble = link; try { tray.displayBalloon({ title, content: body || title, icon: file('miran.ico'), iconType: 'custom', noSound: false }); } catch { /* no tray on this computer */ } };
const alive = new Set(); // keeps shown notifications from being collected before they are clicked
function notify({ title, body, link }) {
  if (win && win.isFocused() && link.startsWith('#/chat/') && win.webContents.getURL().endsWith(link)) return;
  if (win && !win.isFocused()) win.flashFrame(true);
  if (old || !Notification.isSupported()) return balloon(title, body, link);
  const n = new Notification({ title, body, icon: file('logo.png') }); alive.add(n); if (alive.size > 20) alive.delete(alive.values().next().value);
  n.on('click', () => { alive.delete(n); show(link); }); n.on('failed', () => balloon(title, body, link)); n.show();
}

function start() {
  const allow = (wc, p) => p === 'geolocation' && !!wc && ours(wc.getURL());
  session.defaultSession.setPermissionRequestHandler((wc, p, done) => done(allow(wc, p)));
  session.defaultSession.setPermissionCheckHandler((wc, p) => allow(wc, p));
  session.defaultSession.setCertificateVerifyProc(async (r, done) => { if (r.errorCode === -202 && HOSTS.includes(r.hostname) && await secondLook(r.hostname, r.certificate.fingerprint)) return done(0); done(-3); });
  const common = { icon: file('miran.ico'), backgroundColor: '#17145a', title: 'میران', show: false };
  splash = new BrowserWindow({ ...common, width: 420, height: 440, frame: false, resizable: false, center: true, skipTaskbar: true, webPreferences: { sandbox: true } });
  splash.loadFile(file('splash.html')); splash.once('ready-to-show', () => hidden || splash?.show());
  win = new BrowserWindow({ ...common, width: 1280, height: 820, minWidth: 380, minHeight: 560, webPreferences: { preload: file('preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: !app.isPackaged, spellcheck: false } });
  const ready = () => { if (!splash) return; splash.destroy(); splash = null; if (!hidden) { win.maximize(); win.show(); } }, wc = win.webContents;
  try { const h = fs.readFileSync(note('host'), 'utf8'); if (HOSTS.includes(h)) host = h; } catch { /* first run */ }
  tray = new Tray(file('miran.ico')); tray.setToolTip('میران'); trayMenu(); tray.on('click', () => show()); tray.on('right-click', trayMenu); tray.on('balloon-click', () => show(bubble)); settle();
  wc.on('did-finish-load', () => { setTimeout(ready, 500); if (packed && ours(wc.getURL())) { const p = packed; packed = ''; wc.executeJavaScript(`globalThis.unpack?.(${JSON.stringify(p)})`).catch(() => {}); } if (waiting && ours(wc.getURL())) { const l = waiting; waiting = ''; setTimeout(() => show(l), 1500); } });
  // Started with Windows before the internet was up, or the connection dropped: try again by itself.
  setInterval(() => { if (win && wc.getURL().startsWith('file:') && !wc.isLoading()) open(); }, 30000);
  setInterval(() => watch().catch(() => {}), 600000);
  // Closing the window keeps the program beside the clock, so news still arrives. "خروج" in its menu ends it.
  win.on('session-end', () => { quitting = true; });
  win.on('close', (e) => { if (quitting) return; e.preventDefault(); win.hide(); pack(); const m = note('told'); if (!fs.existsSync(m)) { try { fs.writeFileSync(m, '1'); } catch { /* told again next time */ } notify({ title: 'میران کنار ساعت روشن است', body: 'خبرهای تازه همین‌جا می‌آید. برای خروج، روی نشان میران راست‌کلیک کنید.', link: '#/' }); } });
  wc.on('did-fail-load', (e, code, text, url, main) => { if (main && code !== -3) win.loadFile(file('offline.html'), { hash: code === -201 ? 'date' : '' }); });
  wc.on('render-process-gone', () => open());
  wc.on('page-title-updated', (e) => e.preventDefault());
  // Only our own site stays inside; maps, phone calls and other links open in their own program.
  wc.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => { if (!ours(url)) { e.preventDefault(); outside(url); } });
  wc.on('before-input-event', (e, k) => { if (k.type !== 'keyDown') return; if (k.key === 'F11') win.setFullScreen(!win.isFullScreen()); else if (k.key === 'F5') open(); });
  win.on('closed', () => { win = null; });
  open();
}

const trusted = (e) => win && e.sender === win.webContents && (ours(e.senderFrame.url) || e.senderFrame.url.startsWith('file:'));
ipcMain.on('note', (e, list) => {
  if (!trusted(e) || !Array.isArray(list)) return;
  for (const n of list.slice(0, 5)) notify({ title: String(n?.title || 'میران').slice(0, 120), body: String(n?.body || '').slice(0, 300), link: /^#\/[\w/:-]{0,80}$/.test(n?.link) ? n.link : '#/' });
});
ipcMain.on('retry', (e) => { if (trusted(e)) open(); });
ipcMain.on('print', (e) => { if (trusted(e)) e.sender.print({ pageSize: 'A4', printBackground: true }, (ok, why) => { if (!ok && !/cancel/i.test(why || '')) dialog.showMessageBox(win, { type: 'warning', title: 'میران', message: 'چاپ انجام نشد. چاپگر را بررسی کنید.' }); }); });
ipcMain.on('save', async (e, name, text) => {
  if (!trusted(e)) return;
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), path.basename(String(name))) });
  if (r.canceled) return;
  try { fs.writeFileSync(r.filePath, String(text)); } catch { dialog.showMessageBox(win, { type: 'warning', title: 'میران', message: 'فایل ذخیره نشد. شاید همین فایل در اکسل باز است.' }); }
});
