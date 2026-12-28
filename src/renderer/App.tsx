import { useEffect, useMemo, useState } from 'react';
import { nf } from '../shared/fields';
import { assess, type Monetization } from '../shared/monetization';
import { safetyOf, type Safety, type SafetyLevel } from '../shared/status';
import type { AppState, PageRecord } from '../shared/types';
import { Brand } from './Brand';
import { Connect } from './Connect';
import { Detail } from './Detail';
import { Icon } from './Icon';
import { ago, dateTime, fp, short } from './util';

export interface Row { page: PageRecord; safety: Safety; monet: Monetization }
type Sort = 'masalah' | 'pengikut' | 'nama' | 'monetisasi' | 'postingan';

const LEVELS: { id: SafetyLevel; label: string }[] = [
  { id: 'aman', label: 'Aman' }, { id: 'waspada', label: 'Perlu dicek' }, { id: 'dibatasi', label: 'Dibatasi' },
  { id: 'ditangguhkan', label: 'Ditangguhkan' }, { id: 'tidak-diketahui', label: 'Tidak diketahui' },
];
const RISK: SafetyLevel[] = ['ditangguhkan', 'dibatasi', 'waspada', 'tidak-diketahui', 'aman'];
const MONET = ['aktif', 'catatan-baik', 'berpeluang', 'tidak-diketahui', 'kurang', 'catatan-buruk', 'terhalang'];
const followers = (p: PageRecord) => (typeof p.fields.followers_count === 'number' ? p.fields.followers_count : null);
const lastPost = (p: PageRecord) => (p.posts?.ok ? p.posts.value[0]?.createdTime ?? null : null);

export function Avatar({ page, size }: { page: PageRecord; size: number }) {
  const [bad, setBad] = useState(false);
  const cls = `avatar avatar-${size}`;
  if (page.picture && !bad) return <img className={cls} src={page.picture} alt="" onError={() => setBad(true)} />;
  return <span className={cls} aria-hidden="true">{page.name.trim().charAt(0).toUpperCase()}</span>;
}
export const SafetyPill = ({ s }: { s: Safety }) => <span className={`pil aman-${s.level}`} title={s.summary}>{s.label}</span>;
const BASIS = { facebook: 'data Facebook', catatan: 'catatan Anda', perkiraan: 'perkiraan', 'tidak-ada': '' };
export const MonetPill = ({ m }: { m: Monetization }) => (
  <span className="monet" title={m.summary}>
    <span className={`titik monet-${m.level}`} aria-hidden="true" /><span>{m.label}{BASIS[m.basis] && <small>{BASIS[m.basis]}</small>}</span>
  </span>
);

export function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [connect, setConnect] = useState(false);
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState<SafetyLevel | null>(null);
  const [sort, setSort] = useState<Sort>('masalah');
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => { void fp.getState().then(setState); return fp.onState(setState); }, []);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 6000); return () => clearTimeout(t); }, [toast]);

  const rows = useMemo<Row[]>(() => (state?.pages ?? []).map((page) => ({ page, safety: safetyOf(page), monet: assess(page, state?.notes[page.id]) })), [state?.pages, state?.notes]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const by: Record<Sort, (a: Row, b: Row) => number> = {
      masalah: (a, b) => RISK.indexOf(a.safety.level) - RISK.indexOf(b.safety.level) || (followers(b.page) ?? -1) - (followers(a.page) ?? -1),
      pengikut: (a, b) => (followers(b.page) ?? -1) - (followers(a.page) ?? -1),
      nama: (a, b) => a.page.name.localeCompare(b.page.name, 'id'),
      monetisasi: (a, b) => MONET.indexOf(a.monet.level) - MONET.indexOf(b.monet.level),
      postingan: (a, b) => (lastPost(b.page) ?? '').localeCompare(lastPost(a.page) ?? ''),
    };
    return rows.filter((r) => (!level || r.safety.level === level) && (!q || `${r.page.name} ${r.page.category ?? ''} ${r.page.id}`.toLowerCase().includes(q))).sort(by[sort]);
  }, [rows, query, level, sort]);

  if (!state) return null;
  if (!state.account || connect) {
    return <Connect state={state} onClose={state.account ? () => setConnect(false) : null} onDone={() => { setConnect(false); setSelected(null); setLevel(null); setQuery(''); }} />;
  }

  const { account, progress } = state;
  const current = rows.find((r) => r.page.id === selected) ?? null;
  const total = rows.reduce((a, r) => a + (followers(r.page) ?? 0), 0);
  const safe = rows.filter((r) => r.safety.level === 'aman').length;
  const unknown = rows.filter((r) => r.safety.level === 'tidak-diketahui').length;
  const missing = account.permissions.filter((p) => p.status !== 'granted');
  const expires = account.tokenExpiresAt ? new Date(account.tokenExpiresAt).getTime() : null;
  const latest = rows.map((r) => r.page.checkedAt).filter((x): x is string => Boolean(x)).sort().at(-1);
  const act = async (p: Promise<{ ok: boolean; message?: string }>) => { const r = await p; if (!r.ok && r.message) setToast(r.message); };

  return (
    <div className="aplikasi">
      <header className="atas">
        <div>
          <h1>FP Management</h1>
          <p>{account.name}{latest && !progress.running ? ` · dicek ${dateTime(latest)}` : ''}</p>
        </div>
        <div className="aksi">
          {progress.running
            ? <button onClick={() => void fp.stop()}>Hentikan</button>
            : <button className="utama" onClick={() => void act(fp.refresh())}>Cek semua</button>}
          <button disabled={!rows.length} onClick={() => void fp.exportCsv().then((r) => setToast(!r.ok ? r.message : r.value ? `Tersimpan di ${r.value}` : null))}>Simpan ke CSV</button>
          <button onClick={() => setConnect(true)}>Akun</button>
        </div>
      </header>

      {account.demo && <p className="pita contoh"><b>Data contoh.</b> Semua Fanpage dan angka di layar ini karangan. <button className="tautan" onClick={() => setConnect(true)}>Hubungkan akun Facebook</button></p>}
      {!account.demo && !account.stored && state.metaApp !== null && <p className="pita">Komputer ini tidak bisa mengenkripsi token, jadi Anda perlu menghubungkan akun lagi setelah aplikasi ditutup.</p>}
      {expires !== null && expires - Date.now() < 7 * 86_400_000 && <p className="pita">{expires < Date.now() ? 'Sesi Facebook sudah berakhir.' : `Sesi Facebook berakhir ${dateTime(expires)}.`} <button className="tautan" onClick={() => setConnect(true)}>Hubungkan lagi</button></p>}
      {missing.length > 0 && <p className="pita">Sebagian data tidak akan tampil karena izin ini belum diberikan: {missing.map((m) => m.name).join(', ')}.</p>}
      {state.notice && <p className="pita">{state.notice}</p>}

      {progress.running && (
        <div className="maju" role="status">
          <progress max={progress.total || undefined} value={progress.total ? progress.done : undefined} />
          <span>{progress.message ?? `${progress.done + 1} dari ${progress.total}: ${progress.current ?? ''}`}</span>
        </div>
      )}

      <div className={current ? 'isi terbelah' : 'isi'}>
        <section className="daftar" data-gulir="" aria-label="Daftar Fanpage">
          {!current && (
            <div className="pembuka">
              <h2>{rows.length ? `${nf.format(rows.length)} Fanpage di akun ini` : progress.running ? 'Mencari Fanpage Anda' : 'Belum ada Fanpage'}</h2>
              {rows.length > 0 && <p>{nf.format(total)} pengikut di semua Fanpage. {safe} aman, {rows.length - safe - unknown} perlu perhatian, {unknown} belum diketahui.</p>}
            </div>
          )}
          <div className="panel">
          <div className="lekat">
          <div className="saring">
            <button aria-pressed={level === null} onClick={() => setLevel(null)}>Semua <b>{rows.length}</b></button>
            {LEVELS.map((l) => {
              const n = rows.filter((r) => r.safety.level === l.id).length;
              return n || level === l.id ? <button key={l.id} aria-pressed={level === l.id} onClick={() => setLevel(level === l.id ? null : l.id)}><span className={`titik aman-${l.id}`} aria-hidden="true" />{l.label} <b>{n}</b></button> : null;
            })}
          </div>
          <div className="cari">
            <span className="kotak-cari"><Icon name="cari" /><input type="search" placeholder="Cari nama, kategori, atau ID" aria-label="Cari Fanpage" value={query} onChange={(e) => setQuery(e.target.value)} /></span>
            <select aria-label="Urutkan" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
              <option value="masalah">Bermasalah dulu</option><option value="pengikut">Pengikut terbanyak</option><option value="monetisasi">Monetisasi</option>
              <option value="postingan">Postingan terbaru</option><option value="nama">Nama</option>
            </select>
          </div>
          {!current && (
            <div className="baris kepala" aria-hidden="true"><span>Fanpage</span><span>Pengikut</span><span>Status aman</span><span>Monetisasi</span><span>Tayangan 28 hari</span><span>Postingan terakhir</span></div>
          )}
          </div>
          <ul>
            {shown.map((r) => {
              const f = followers(r.page); const lp = lastPost(r.page);
              const views = r.page.insights?.ok ? r.page.insights.value.last28.page_media_view : undefined;
              const open = current?.page.id === r.page.id;
              return (
                <li key={r.page.id}>
                  <button className="baris" data-uji="baris" aria-current={open} onClick={() => setSelected(open ? null : r.page.id)}>
                    <span className="siapa"><Avatar page={r.page} size={36} /><span><strong>{r.page.name}</strong><small>{current ? `${f === null ? '?' : short(f)} pengikut` : r.page.category ?? 'Tanpa kategori'}</small></span></span>
                    {!current && <span className="angka">{f === null ? <em>tidak ada data</em> : nf.format(f)}</span>}
                    <span><SafetyPill s={r.safety} /></span>
                    {!current && <><MonetPill m={r.monet} />
                      <span className="angka">{views === undefined ? <em>tidak ada data</em> : nf.format(views)}</span>
                      <span>{lp ? ago(lp) : <em>tidak ada data</em>}</span></>}
                  </button>
                </li>
              );
            })}
          </ul>
          {!shown.length && !progress.running && (
            <p className="kosong">{rows.length ? 'Tidak ada Fanpage yang cocok dengan pencarian ini.' : 'Facebook tidak mengirim satu pun Fanpage. Pastikan Anda mencentang semua Fanpage saat memberi izin, lalu cek lagi.'}</p>
          )}
          </div>
        </section>
        {current && (
          <Detail key={current.page.id} row={current} note={state.notes[current.page.id]} busy={progress.running}
            onClose={() => setSelected(null)} onRefresh={() => void act(fp.refresh(current.page.id))} onError={setToast} />
        )}
      </div>
      <Brand />
      {toast && <p className="pesan" role="alert">{toast}</p>}
    </div>
  );
}
