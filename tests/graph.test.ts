import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { explain, GraphClient, GraphError, usagePercent } from '../src/main/graph';
import { err, json, recorder } from './util';

test('token hanya ada di header, tidak pernah di alamat', async () => {
  const { calls, transport } = recorder(() => json({ id: '1' }));
  await new GraphClient(transport, 'rahasia').get('me', { fields: 'id' }, 'TOKEN-UJI');
  assert.equal(calls[0]!.headers.Authorization, 'Bearer TOKEN-UJI');
  assert.ok(!calls[0]!.url.toString().includes('TOKEN-UJI'));
  assert.equal(calls[0]!.url.searchParams.get('appsecret_proof'), createHmac('sha256', 'rahasia').update('TOKEN-UJI').digest('hex'));
});

test('daftar diikuti sampai habis memakai kursor, bukan tautan next', async () => {
  const { calls, transport } = recorder((u) => (u.searchParams.get('after') === 'K1'
    ? json({ data: [{ id: '3' }], paging: { cursors: { after: 'K2' } } })
    : json({ data: [{ id: '1' }, { id: '2' }], paging: { cursors: { after: 'K1' }, next: 'https://graph.facebook.com/x?access_token=BOCOR' } })));
  const rows = await new GraphClient(transport, null).list('me/accounts', {}, 't', 100);
  assert.deepEqual(rows.map((r) => r.id), ['1', '2', '3']);
  assert.ok(calls.every((c) => !c.url.toString().includes('BOCOR')));
});

test('satu field yang ditolak tidak menggagalkan yang lain, dan tidak diminta lagi', async () => {
  const { calls, transport } = recorder((u) => {
    const f = u.searchParams.get('fields')!.split(',');
    if (f.includes('hilang')) return err(100, '(#100) Tried accessing nonexisting field (hilang) on node type (Page)');
    if (f.includes('terlarang')) return err(200, '(#200) Permissions error');
    return json(Object.fromEntries(f.map((k) => [k, `nilai ${k}`])));
  });
  const c = new GraphClient(transport, null);
  const run = async () => {
    const got: Record<string, unknown> = {};
    const errors = await c.resilient('page', ['a', 'hilang', 'b', 'terlarang', 'c'], (n) => c.get('1', { fields: n.join(',') }, 't'), (p) => Object.assign(got, p));
    return { got, errors };
  };
  const first = await run();
  assert.deepEqual(first.got, { a: 'nilai a', b: 'nilai b', c: 'nilai c' });
  assert.equal(first.errors.hilang!.kind, 'tidak-didukung');
  assert.equal(first.errors.terlarang!.kind, 'izin');
  calls.length = 0;
  const second = await run();
  assert.equal(second.errors.hilang!.kind, 'tidak-didukung');
  assert.ok(calls.every((x) => !x.url.searchParams.get('fields')!.includes('hilang')));
});

test('kalau semua field ditolak, jumlah panggilan tetap dibatasi', async () => {
  const { calls, transport } = recorder(() => err(200));
  const c = new GraphClient(transport, null);
  const names = Array.from({ length: 80 }, (_, i) => `f${i}`);
  const errors = await c.resilient('page', names, (n) => c.get('1', { fields: n.join(',') }, 't'), () => assert.fail());
  assert.equal(Object.keys(errors).length, 80);
  assert.ok(calls.length < 60, String(calls.length));
});

test('sesi habis, akun diblokir, dan batas aplikasi menghentikan semuanya; batas satu Fanpage tidak', () => {
  for (const code of [190, 4, 17, 32, 613, 368]) assert.equal(explain({ code }).stopsAll, true, String(code));
  for (const code of [80001, 100, 200, 10]) assert.equal(explain({ code }).stopsAll, false, String(code));
});

test('berhenti sebelum batas Facebook tercapai', async () => {
  assert.equal(usagePercent({ 'x-app-usage': '{"call_count":28,"total_time":97,"total_cputime":3}' }), 97);
  assert.equal(usagePercent({ 'x-app-usage': 'rusak' }), 0);
  const { calls, transport } = recorder(() => json({}, 200, { 'x-app-usage': '{"call_count":96}' }));
  const c = new GraphClient(transport, null);
  await c.get('me', {}, 't');
  await assert.rejects(c.get('me', {}, 't'), (e: unknown) => e instanceof GraphError && e.info.kind === 'batas');
  assert.equal(calls.length, 1);
});
