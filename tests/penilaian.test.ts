import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BRAND_LINK, BRAND_TEXT, BRAND_URL } from '../src/shared/brand';
import { cell, toCsv } from '../src/shared/csv';
import { formatField, PAGE_FIELDS } from '../src/shared/fields';
import { safeLink } from '../src/shared/links';
import { assess } from '../src/shared/monetization';
import { safetyOf, safetyOfStatus } from '../src/shared/status';
import { insights, page } from './util';

const NOW = Date.UTC(2026, 11, 28);
const sec = NOW / 1000;

test('status aman mengikuti jawaban Facebook', () => {
  assert.equal(safetyOfStatus({ status: 'ok' }, NOW).level, 'aman');
  assert.equal(safetyOfStatus({ status: 'warning' }, NOW).level, 'waspada');
  assert.equal(safetyOfStatus({ status: 'restricted' }, NOW).level, 'dibatasi');
  assert.equal(safetyOfStatus({ status: 'suspended' }, NOW).level, 'ditangguhkan');
});
test('status ok dengan pembatasan aktif tidak disebut aman', () => {
  assert.equal(safetyOfStatus({ status: 'ok', restrictions: [{ feature: 'page_messaging', status: 'RESTRICTED', expiration_time: sec + 10 }] }, NOW).level, 'waspada');
  assert.equal(safetyOfStatus({ status: 'ok', restrictions: [{ feature: 'page_messaging', status: 'UNRESTRICTED' }] }, NOW).level, 'aman');
  assert.equal(safetyOfStatus({ status: 'ok', restrictions: [{ feature: 'page_messaging', expiration_time: sec - 10 }] }, NOW).level, 'aman');
});
test('status yang tidak diketahui tidak pernah ditampilkan sebagai aman', () => {
  assert.equal(safetyOfStatus({}, NOW).level, 'tidak-diketahui');
  assert.equal(safetyOfStatus({ status: 'baru' }, NOW).level, 'tidak-diketahui');
  assert.equal(safetyOf(page({}, null)).level, 'tidak-diketahui');
  assert.equal(safetyOf({ accessError: null, status: { ok: false, at: '', error: { kind: 'izin', message: 'x' } } }).level, 'tidak-diketahui');
});

const flat = (n: number, v: number) => Array.from({ length: n }, () => v);
const stars = (m: ReturnType<typeof assess>) => m.programs.find((p) => p.id === 'stars')!;

test('Stars: kekurangan pengikut dihitung tepat', () => {
  const m = assess(page({ followers_count: 187, is_published: true }), undefined, NOW);
  assert.equal(m.level, 'kurang'); assert.equal(m.basis, 'perkiraan');
  assert.match(m.shortages[0]!, /Kurang 313 pengikut/);
});
test('Stars: harus bertahan 30 hari, dan riwayat yang tidak lengkap tidak dianggap terpenuhi', () => {
  const ok = assess(page({ followers_count: 600, is_published: true }, { status: 'ok' }, insights({ follows: flat(60, 600) })), undefined, NOW);
  assert.equal(stars(ok).verdict, 'terukur-terpenuhi'); assert.equal(ok.level, 'berpeluang');
  const baru = assess(page({ followers_count: 600, is_published: true }, { status: 'ok' }, insights({ follows: [...flat(40, 450), ...flat(20, 600)] })), undefined, NOW);
  assert.equal(stars(baru).verdict, 'kurang');
  const kurangData = assess(page({ followers_count: 600, is_published: true }, { status: 'ok' }, insights({ follows: flat(10, 600) })), undefined, NOW);
  assert.equal(stars(kurangData).verdict, 'belum-cukup-data'); assert.equal(kurangData.level, 'tidak-diketahui');
});
test('Langganan: interaksi ATAU menit ditonton; 60 hari yang tidak lengkap tidak divonis kurang', () => {
  const act = (e: [number, number], w: [number, number]) => assess(page({ followers_count: 20_000 }, { status: 'ok' }, insights({ engagement: e, watchMs: w })), undefined, NOW)
    .programs.find((p) => p.id === 'subscriptions')!.criteria.find((c) => c.id === 'aktivitas')!;
  assert.equal(act([60, 1000], [60, 0]).state, 'ya');
  assert.equal(act([60, 1], [60, 3000 * 60_000]).state, 'ya');
  const kurang = act([60, 100], [60, 60_000]);
  assert.equal(kurang.state, 'tidak'); assert.match(kurang.gap!, /44\.000 interaksi, atau 179\.940 menit/);
  assert.equal(act([20, 100], [20, 60_000]).state, 'tak-tahu');
});
test('pembatasan menghalangi, kecuali Facebook sendiri mencatat pendapatan atau pengguna mencatat hasilnya', () => {
  assert.equal(assess(page({ followers_count: 9999, is_published: false }), undefined, NOW).level, 'terhalang');
  assert.equal(assess(page({ followers_count: 9999 }, { status: 'restricted' }), undefined, NOW).level, 'terhalang');
  const paid = assess(page({ followers_count: 9999 }, { status: 'ok' }, insights({ money: { content_monetization_earnings: { value: 5, unit: 'microAmount', currency: 'USD' } } })), undefined, NOW);
  assert.equal(paid.level, 'aktif'); assert.equal(paid.basis, 'facebook');
  const noted = assess(page({ followers_count: 10 }), { state: 'aktif', note: '', at: '' }, NOW);
  assert.equal(noted.basis, 'catatan'); assert.equal(noted.label, 'Sudah aktif');
});
test('pendapatan nol tidak dianggap bukti, dan Monetisasi Konten selalu ditulis hanya undangan', () => {
  const m = assess(page({ followers_count: 10 }, { status: 'ok' }, insights({ money: { content_monetization_earnings: { value: 0, unit: 'microAmount', currency: 'USD' } } })), undefined, NOW);
  assert.notEqual(m.level, 'aktif');
  assert.equal(m.programs.find((p) => p.id === 'content')!.verdict, 'undangan');
});

test('brand ditulis persis dan mengarah ke Vibetool.Id', () => {
  assert.equal(BRAND_TEXT + BRAND_LINK, 'Dibuat Oleh : Harindra Darmawan. Powered By Vibetool.Id');
  assert.equal(safeLink(BRAND_URL), 'https://vibetool.id/');
  for (const u of ['http://vibetool.id/', 'https://vibetool.id/lain', 'https://vibetool.id.jahat.com/']) assert.equal(safeLink(u), null, u);
});
test('hanya alamat Facebook dan Meta yang bisa dibuka', () => {
  for (const u of ['https://www.facebook.com/1', 'https://transparency.meta.com/x', 'https://developers.facebook.com/apps/creation/']) assert.ok(safeLink(u), u);
  for (const u of ['http://facebook.com', 'https://facebook.com.jahat.id', 'https://jahatfacebook.com', 'javascript:alert(1)', 'file:///etc/passwd', 'https://a@facebook.com', 'https://facebook.com:8443/', 'x']) assert.equal(safeLink(u), null, u);
});
test('isi Fanpage tidak bisa menjadi rumus di Excel, dan data contoh ditandai', () => {
  assert.equal(cell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  const csv = toCsv([page({ name: '+62' })], {}, true);
  assert.match(csv, /DATA CONTOH/); assert.match(csv, /"'\+62"/);
});
test('nilai kosong dibedakan dari nilai nol dan tidak', () => {
  const f = (k: string) => PAGE_FIELDS.find((x) => x.key === k)!;
  assert.equal(formatField(f('checkins'), { checkins: 0 }), '0');
  assert.equal(formatField(f('is_published'), { is_published: false }), 'Tidak');
  assert.equal(formatField(f('about'), {}), null);
  assert.equal(formatField(f('verification_status'), { verification_status: 'gray_verified' }), 'Terverifikasi (centang abu-abu)');
  assert.equal(new Set(PAGE_FIELDS.map((x) => x.key)).size, PAGE_FIELDS.length);
});
