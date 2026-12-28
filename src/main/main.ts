import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeTheme, net, safeStorage, session, shell } from 'electron';
import { BRAND_LINK, BRAND_TEXT } from '../shared/brand';
import { safeLink } from '../shared/links';
import { PERMISSION_NAMES } from '../shared/permissions';
import type { ManualState, Reply } from '../shared/types';
import { Controller } from './controller';
import type { Transport } from './graph';
import { Store } from './store';

/** `--uji-asap=<folder>`: membuka data contoh, menyimpan gambar layar, lalu keluar. Dipakai untuk menguji paket jadi. */
const smokeDir = process.argv.find((a) => a.startsWith('--uji-asap='))?.slice('--uji-asap='.length);
if (smokeDir) app.setPath('userData', join(smokeDir, 'data'));

const transport: Transport = async (url, headers, signal) => {
  const u = new URL(url);
  if (u.origin !== 'https://graph.facebook.com') throw new Error('Alamat di luar API resmi Facebook ditolak.');
  const timeout = AbortSignal.timeout(45_000);
  const res = await net.fetch(url, { method: 'GET', headers, signal: signal ? AbortSignal.any([signal, timeout]) : timeout, credentials: 'omit', cache: 'no-store' });
  return { status: res.status, headers: Object.fromEntries(res.headers.entries()), body: await res.text() };
};

let win: BrowserWindow | null = null;

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 900, minHeight: 600, show: false, title: 'FP Management', backgroundColor: '#1d2b4e',
    webPreferences: { preload: join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, devTools: !app.isPackaged },
  });
  win.once('ready-to-show', () => win?.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('closed', () => { win = null; });
  void win.loadFile(join(__dirname, 'index.html'));
}

const str = (v: unknown, max = 4000): string => (typeof v === 'string' ? v.slice(0, max) : '');
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const NOTE_STATES: ManualState[] = ['aktif', 'diundang', 'belum', 'masalah'];

async function start() {
  // Di Linux tanpa penyimpanan kunci, Electron memakai sandi tetap. Itu bukan enkripsi, jadi dianggap tidak tersedia.
  const available = await safeStorage.isAsyncEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text');
  const store = new Store(app.getPath('userData'), {
    available, encrypt: (t) => safeStorage.encryptStringAsync(t), decrypt: async (b) => (await safeStorage.decryptStringAsync(b)).result,
  });
  const openFacebook = async (raw: string): Promise<Reply> => {
    const url = safeLink(raw);
    if (!url) return { ok: false, message: 'Alamat ini tidak bisa dibuka dari aplikasi.' };
    await shell.openExternal(url);
    return { ok: true, value: undefined };
  };
  const c = await Controller.create({
    version: app.getVersion(), store, transport, encryption: available,
    openExternal: async (url) => { const r = await openFacebook(url); if (!r.ok) throw new Error(r.message); },
  });

  // Banyak perubahan kecil digabung supaya layar tidak digambar ulang terus-menerus.
  let pending = false;
  c.onChange(() => {
    if (pending) return;
    pending = true;
    setTimeout(() => { pending = false; win?.webContents.send('state', c.getState()); }, 60);
  });

  const handle = (name: string, fn: (...a: unknown[]) => unknown) => ipcMain.handle(name, (e, ...args: unknown[]) => {
    if (e.senderFrame !== win?.webContents.mainFrame) throw new Error('Ditolak');
    return fn(...args);
  });
  handle('getState', () => c.getState());
  handle('startLogin', (x) => {
    const i = rec(x);
    const scopes = Array.isArray(i.scopes) ? i.scopes.filter((s): s is string => PERMISSION_NAMES.includes(s as string)) : [];
    return c.startLogin({ appId: str(i.appId, 64), appSecret: str(i.appSecret, 128), scopes });
  });
  handle('cancelLogin', () => c.cancelLogin());
  handle('useToken', (x) => { const i = rec(x); return c.useToken({ token: str(i.token), appId: str(i.appId, 64), appSecret: str(i.appSecret, 128) }); });
  handle('openDemo', () => c.openDemo());
  handle('disconnect', () => c.disconnect());
  handle('refresh', (id) => c.refresh(typeof id === 'string' ? id : undefined));
  handle('stop', () => c.stop());
  handle('saveNote', (id, n) => {
    const i = rec(n);
    const state = NOTE_STATES.find((s) => s === i.state);
    c.saveNote(str(id, 64), n === null || !state ? null : { state, note: str(i.note, 1000) });
  });
  handle('openLink', (url) => openFacebook(str(url)));
  handle('exportCsv', async (): Promise<Reply<string | null>> => {
    const name = `fanpage-${new Date().toISOString().slice(0, 10)}.csv`;
    const r = await dialog.showSaveDialog(win!, { title: 'Simpan daftar Fanpage', defaultPath: join(app.getPath('documents'), name), filters: [{ name: 'CSV', extensions: ['csv'] }] });
    if (r.canceled || !r.filePath) return { ok: true, value: null };
    try { writeFileSync(r.filePath, c.csv()); return { ok: true, value: r.filePath }; } catch { return { ok: false, message: 'Berkas tidak bisa disimpan. Tutup dulu bila sedang terbuka di Excel.' }; }
  });
  return c;
}

async function smoke(c: Controller, dir: string) {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const js = <T>(code: string): Promise<T> => win!.webContents.executeJavaScript(code) as Promise<T>;
  const shot = async (name: string) => { await wait(400); writeFileSync(join(dir, `${name}.png`), (await win!.webContents.capturePage()).toPNG()); };
  const errors: string[] = [];
  win!.webContents.on('console-message', (e) => { if (e.level === 'error') errors.push(e.message); });
  await wait(1500);
  await shot('1-sambutan');
  await js(`document.querySelector('[data-uji="contoh"]').click()`);
  for (let i = 0; i < 200 && (c.getState().progress.running || !c.getState().pages.length); i++) await wait(100);
  await wait(400);
  const rows = await js<number>(`document.querySelectorAll('[data-uji="baris"]').length`);
  const brand = await js<string>(`document.querySelector('[data-uji="brand"]').textContent`);
  await shot('2-daftar');
  // Lapisan latar harus bergeser dengan kecepatan berbeda saat digulir, dan diam bila Windows meminta gerak dikurangi.
  const gulir = (sel: string, y: number) => js<{ y: number; geser: number[]; diam: boolean; ms: number }>(`(async () => {
    const el = document.querySelector('${sel}'); const t = []; let last = performance.now();
    el.scrollTop = ${y};
    for (let i = 0; i < 45; i++) { await new Promise(requestAnimationFrame); const n = performance.now(); t.push(n - last); last = n; }
    const geser = [...document.querySelectorAll('[data-laju]')].map((e) => new DOMMatrix(getComputedStyle(e).transform).m42);
    return { y: el.scrollTop, geser, diam: matchMedia('(prefers-reduced-motion: reduce)').matches, ms: Math.round(t.sort((a, b) => a - b)[Math.floor(t.length * .95)]) };
  })()`);
  const lapisan = await gulir('.daftar', 400);
  const parallax = lapisan.geser.length === 5 && lapisan.y > 0
    && (lapisan.diam ? lapisan.geser.every((g) => g === 0) : lapisan.geser.every((g, i) => g < 0 && (i === 0 || g < lapisan.geser[i - 1]!)));
  await shot('2-daftar-digulir');
  await js(`document.querySelectorAll('[data-uji="baris"]')[3].click()`);
  const tabs: string[] = [];
  const total = await js<number>(`document.querySelectorAll('[role="tab"]').length`);
  for (let i = 0; i < total; i++) {
    tabs.push(await js<string>(`(() => { const t = document.querySelectorAll('[role="tab"]')[${i}]; t.click(); return t.textContent; })()`));
    await shot(`3-detail-${i + 1}`);
  }
  const result = { ok: rows === c.getState().pages.length && rows > 0 && total >= 5 && brand === BRAND_TEXT + BRAND_LINK && parallax && !errors.length, rows, brand, parallax, lapisan, tabs, errors, version: app.getVersion(), encryption: c.getState().encryption };
  writeFileSync(join(dir, 'hasil.json'), JSON.stringify(result, null, 2));
  app.exit(result.ok ? 0 : 1);
}

if (!smokeDir && !app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus(); });
  app.on('window-all-closed', () => app.quit());
  void app.whenReady().then(async () => {
    app.setAppUserModelId('id.fpmanagement.desktop');
    if (app.isPackaged) Menu.setApplicationMenu(null);
    nativeTheme.themeSource = 'dark';
    session.defaultSession.setPermissionRequestHandler((_w, _p, cb) => cb(false));
    const c = await start();
    createWindow();
    if (smokeDir) {
      setTimeout(() => app.exit(2), 90_000);
      try { await smoke(c, smokeDir); } catch (e) { writeFileSync(join(smokeDir, 'hasil.json'), JSON.stringify({ ok: false, error: String(e) })); app.exit(1); }
    }
  });
}
