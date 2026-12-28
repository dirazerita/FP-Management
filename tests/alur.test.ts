import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { beginLogin, exchangeCode } from '../src/main/auth';
import { findPages, inspectPage } from '../src/main/collector';
import { Controller } from '../src/main/controller';
import { DEMO_TOKEN, demoTransport } from '../src/main/demo';
import { GraphClient, type Transport } from '../src/main/graph';
import { Store, type Cipher } from '../src/main/store';
import { err, json, recorder } from './util';

const cipher = (available: boolean): Cipher => ({
  available, encrypt: async (t) => Buffer.from(Buffer.from(t).map((b) => b ^ 0x5a)), decrypt: async (b) => Buffer.from(b.map((x) => x ^ 0x5a)).toString(),
});
const dir = () => mkdtempSync(join(tmpdir(), 'fp-'));
const until = async (f: () => boolean) => { for (let i = 0; i < 400 && !f(); i++) await new Promise((r) => setTimeout(r, 10)); assert.ok(f(), 'waktu tunggu habis'); };

test('data contoh melewati seluruh alur baca, tanpa satu pun permintaan ke luar', async () => {
  const c = new GraphClient(demoTransport(), null);
  const { pages, notes } = await findPages(c, DEMO_TOKEN, null, true);
  assert.equal(pages.length, 9); assert.deepEqual(notes, []);
  assert.equal(pages.find((p) => p.page.name === 'Toko Hijab Contoh')!.page.foundVia, 'bisnis');
  const done = await Promise.all(pages.map((p) => inspectPage(c, p, () => {})));
  const first = done.find((p) => p.name === 'Dapur Kampung Contoh')!;
  assert.ok(first.status?.ok && first.insights?.ok && first.posts?.ok && first.videos?.ok);
  assert.equal(first.insights.value.daily.page_follows!.length, 60);
  assert.equal(first.insights.value.money.content_monetization_earnings!.currency, 'USD');
  assert.equal(first.fieldErrors.members!.kind, 'tidak-didukung');
  assert.ok(first.insights.value.missing.page_actions_post_reactions_total);
  const denied = done.find((p) => p.name === 'Jasa Desain Contoh')!;
  assert.ok(denied.status && !denied.status.ok); assert.ok(denied.insights && !denied.insights.ok);
  assert.ok(!JSON.stringify(done).includes('token-contoh'), 'token tidak boleh ikut ke hasil');
});

test('Fanpage yang dicentang tetapi tidak ada di me/accounts tetap ditemukan', async () => {
  const { transport } = recorder((u) => {
    if (u.pathname.endsWith('/me/accounts')) return json({ data: [{ id: '1', name: 'A', access_token: 'pa' }] });
    if (u.pathname.endsWith('/2')) return json({ id: '2', name: 'B', access_token: 'pb' });
    return err(100, 'Unsupported get request');
  });
  const { pages } = await findPages(new GraphClient(transport, null), 't', ['1', '2', '3'], false);
  assert.deepEqual(pages.map((p) => [p.page.id, p.page.foundVia, p.token]), [['1', 'akun', 'pa'], ['2', 'izin', 'pb'], ['3', 'izin', null]]);
  assert.ok(pages[2]!.page.accessError);
});

test('login: hanya menerima balasan dengan kode state yang benar', async () => {
  const login = await beginLogin('12345', ['pages_show_list'], 0);
  const u = new URL(login.url);
  assert.equal(u.origin + u.pathname, 'https://www.facebook.com/v27.0/dialog/oauth');
  assert.equal(u.searchParams.get('redirect_uri'), login.redirectUri);
  assert.equal((await fetch(`${login.redirectUri}?code=PALSU&state=salah`)).status, 400);
  assert.equal((await fetch(login.redirectUri.replace('/callback', '/lain'))).status, 404);
  const ok = await fetch(`${login.redirectUri}?code=ASLI&state=${u.searchParams.get('state')}`);
  assert.equal(ok.status, 200); assert.ok(!(await ok.text()).includes('ASLI'));
  assert.equal(await login.code, 'ASLI');
});
test('login dibatalkan di Facebook dan App Secret salah memberi pesan yang jelas', async () => {
  const login = await beginLogin('12345', [], 0);
  await fetch(`${login.redirectUri}?error=access_denied&state=${new URL(login.url).searchParams.get('state')}`);
  await assert.rejects(login.code, /dibatalkan/);
  await assert.rejects(exchangeCode(async () => err(1, 'Error validating client secret.'), '1', 's', 'c', 'r'), /bermasalah/);
  await assert.rejects(exchangeCode(async () => err(101, 'Error validating application.'), '1', 's', 'c', 'r'), /App Secret/);
});

const TOKEN = 'EAAuji-token-pengguna-sangat-rahasia';
const LONG = 'EAAuji-token-panjang-sangat-rahasia';
const SECRET = '0123456789abcdef0123456789abcdef';
function fakeFacebook(onCall?: (u: URL) => void): Transport {
  const demo = demoTransport();
  return async (raw, headers, signal) => {
    const u = new URL(raw); onCall?.(u);
    if (u.pathname.endsWith('/oauth/access_token')) return json({ access_token: u.searchParams.get('grant_type') ? LONG : TOKEN, expires_in: 5_183_944 });
    return demo(raw, headers, signal);
  };
}

test('alur penuh dengan Facebook tiruan: login, cek, simpan, buka lagi, putuskan', async () => {
  const folder = dir();
  const deps = {
    version: 'uji', store: new Store(folder, cipher(true)), transport: fakeFacebook(), encryption: true, loginPort: 0,
    openExternal: async (url: string) => { const u = new URL(url); void fetch(`${u.searchParams.get('redirect_uri')}?code=K&state=${u.searchParams.get('state')}`); },
  };
  const c = await Controller.create(deps);
  assert.equal((await c.startLogin({ appId: 'bukan angka', appSecret: SECRET, scopes: [] })).ok, false);
  const r = await c.startLogin({ appId: '1234567890', appSecret: SECRET, scopes: ['pages_show_list'] });
  assert.deepEqual(r, { ok: true, value: undefined });
  await until(() => !c.getState().progress.running && c.getState().pages.length > 0);
  const s = c.getState();
  assert.equal(s.pages.length, 9); assert.ok(s.pages.every((p) => p.checkedAt)); assert.equal(s.account!.stored, true);
  for (const secret of [TOKEN, LONG, SECRET, 'token-contoh']) {
    assert.ok(!JSON.stringify(s).includes(secret), 'rahasia bocor ke layar'); assert.ok(!c.csv().includes(secret), 'rahasia bocor ke CSV');
    for (const f of readdirSync(folder)) assert.ok(!readFileSync(join(folder, f)).includes(secret), `rahasia bocor ke ${f}`);
  }
  c.saveNote('900000000000001', { state: 'aktif', note: 'dilihat di dasbor' });

  const again = await Controller.create(deps);
  assert.equal(again.getState().pages.length, 9); assert.equal(again.getState().notes['900000000000001']!.state, 'aktif');
  assert.equal(again.getState().metaApp!.hasSecret, true);
  assert.equal((await again.refresh('900000000000002')).ok, true);

  // Mode contoh tidak boleh menimpa data asli.
  await again.openDemo(); again.saveNote('900000000000001', null); again.disconnect();
  assert.equal(again.getState().notes['900000000000001']!.state, 'aktif');
  again.disconnect();
  assert.equal(existsSync(join(folder, 'rahasia.bin')), false); assert.equal(existsSync(join(folder, 'hasil.json')), false);
  assert.equal(again.getState().account, null);
});

test('tanpa enkripsi, token tidak pernah ditulis ke disk', async () => {
  const folder = dir();
  const c = await Controller.create({ version: 'uji', store: new Store(folder, cipher(false)), transport: fakeFacebook(), encryption: false, openExternal: async () => {} });
  assert.equal((await c.useToken({ token: TOKEN, appId: '', appSecret: '' })).ok, true);
  await until(() => !c.getState().progress.running && c.getState().pages.length > 0);
  assert.equal(c.getState().account!.stored, false);
  assert.equal(existsSync(join(folder, 'rahasia.bin')), false);
});

test('sesi yang dicabut di tengah jalan menghentikan pemeriksaan dengan pesan jelas', async () => {
  const demo = fakeFacebook(); let cut = false;
  const c = await Controller.create({
    version: 'uji', store: new Store(dir(), cipher(true)), encryption: true, openExternal: async () => {},
    transport: async (u, h, s) => { if (u.includes('900000000000003')) cut = true; return cut ? err(190, 'Session has expired') : demo(u, h, s); },
  });
  await c.useToken({ token: TOKEN, appId: '', appSecret: '' });
  await until(() => !c.getState().progress.running && Boolean(c.getState().notice));
  assert.match(c.getState().notice!, /Sesi Facebook berakhir/);
  assert.equal(c.getState().pages.filter((p) => p.checkedAt).length, 2);
});

test('izin daftar Fanpage yang ditolak dilaporkan, bukan ditampilkan sebagai kosong', async () => {
  const c = await Controller.create({
    version: 'uji', store: new Store(dir(), cipher(true)), encryption: true, openExternal: async () => {},
    transport: async (u) => (u.includes('/me/permissions') ? json({ data: [{ permission: 'pages_show_list', status: 'declined' }] }) : json({ id: '1', name: 'A' })),
  });
  const r = await c.useToken({ token: TOKEN, appId: '', appSecret: '' });
  assert.ok(!r.ok && /pages_show_list/.test(r.message)); assert.equal(c.getState().account, null);
});

test('pemeriksaan yang terhenti dilanjutkan dari Fanpage yang belum dicek', async () => {
  const demo = fakeFacebook(); let limit = true; const order: string[] = [];
  const c = await Controller.create({
    version: 'uji', store: new Store(dir(), cipher(true)), encryption: true, openExternal: async () => {},
    transport: async (u, h, s) => {
      const id = /\/(\d+)\/page_status/.exec(u)?.[1];
      if (id) order.push(id);
      return limit && id === '900000000000003' ? err(4, 'Application request limit reached') : demo(u, h, s);
    },
  });
  await c.useToken({ token: TOKEN, appId: '', appSecret: '' });
  await until(() => !c.getState().progress.running && Boolean(c.getState().notice));
  limit = false; order.length = 0;
  assert.equal((await c.refresh()).ok, true);
  assert.equal(order[0], '900000000000003'); assert.deepEqual(order.slice(-2), ['900000000000001', '900000000000002']);
});
