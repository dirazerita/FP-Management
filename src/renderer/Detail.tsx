import { useState, type ReactNode } from 'react';
import { FIELD_GROUPS, formatField, nf, PAGE_FIELDS } from '../shared/fields';
import { NOTE_LABEL, type Criterion, type Program } from '../shared/monetization';
import { actionLabel, eventLabel, featureLabel, isActiveRestriction } from '../shared/status';
import type { DailyPoint, ManualNote, ManualState, PageRecord, Result } from '../shared/types';
import { Avatar, MonetPill, SafetyPill, type Row } from './App';
import { Icon } from './Icon';
import { ago, dateOnly, dateTime, fp } from './util';

const TABS = ['Ringkasan', 'Status aman', 'Monetisasi', 'Statistik', 'Konten', 'Semua detail'] as const;
type Tab = (typeof TABS)[number];

const Asal = ({ children }: { children: ReactNode }) => <p className="asal">{children}</p>;
const Gagal = ({ r, what }: { r: Result<unknown> | null; what: string }) => <p className="kosong">{r === null ? `${what} belum dicek.` : r.ok ? `${what} kosong.` : `${what} tidak tersedia. ${r.error.message}`}</p>;

export function Detail({ row, note, busy, onClose, onRefresh, onError }: {
  row: Row; note: ManualNote | undefined; busy: boolean; onClose(): void; onRefresh(): void; onError(m: string): void;
}) {
  const [tab, setTab] = useState<Tab>('Ringkasan');
  const { page } = row;
  const open = (url: string) => void fp.openLink(url).then((r) => { if (!r.ok) onError(r.message); });
  return (
    <section className="detail" aria-label={`Detail ${page.name}`}>
      <header>
        <Avatar page={page} size={52} />
        <div><h2>{page.name}</h2><p>{page.category ?? 'Tanpa kategori'} · ID {page.id}</p></div>
        <div className="aksi">
          <button onClick={() => open(`https://www.facebook.com/${encodeURIComponent(page.id)}`)}>Buka di Facebook</button>
          <button disabled={busy} onClick={onRefresh}>Cek lagi</button>
          <button aria-label="Tutup detail" className="tutup" onClick={onClose}>×</button>
        </div>
      </header>
      <div role="tablist" className="tab">{TABS.map((t) => <button key={t} role="tab" aria-selected={t === tab} onClick={() => setTab(t)}>{t}</button>)}</div>
      <div className="badan" role="tabpanel">
        {page.accessError && <p className="galat">{page.accessError.message}</p>}
        {tab === 'Ringkasan' && <Ringkasan row={row} go={setTab} />}
        {tab === 'Status aman' && <Status row={row} open={open} />}
        {tab === 'Monetisasi' && <Uang row={row} note={note} open={open} />}
        {tab === 'Statistik' && <Statistik page={page} />}
        {tab === 'Konten' && <Konten page={page} open={open} />}
        {tab === 'Semua detail' && <Semua page={page} />}
      </div>
    </section>
  );
}

function Angka({ label, value, sub }: { label: string; value: string | null; sub?: string }) {
  return <div className="kotak"><dt>{label}</dt><dd>{value ?? <em>tidak ada data</em>}</dd>{sub && <small>{sub}</small>}</div>;
}

function Ringkasan({ row, go }: { row: Row; go(t: Tab): void }) {
  const { page, safety, monet } = row;
  const ins = page.insights?.ok ? page.insights.value : null;
  const f = page.fields.followers_count;
  const d = ins?.daily.page_follows;
  const change = d && d.length > 28 ? d.at(-1)!.value - d.at(-29)!.value : null;
  const n = (k: string) => (ins?.last28[k] === undefined ? null : nf.format(ins.last28[k]));
  const last = page.posts?.ok ? page.posts.value[0] : undefined;
  const pub = page.fields.is_published;
  return (
    <>
      <div className="vonis">
        <button onClick={() => go('Status aman')}><span><Icon name="perisai" />Status aman</span><SafetyPill s={safety} /><p>{safety.summary}</p></button>
        <button onClick={() => go('Monetisasi')}><span><Icon name="koin" />Monetisasi</span><MonetPill m={monet} /><p>{monet.shortages.length ? `${monet.shortages.length} kekurangan. ${monet.shortages[0]}` : monet.summary}</p></button>
      </div>
      <dl className="kisi">
        <Angka label="Pengikut" value={typeof f === 'number' ? nf.format(f) : null} sub={change === null ? undefined : `${change >= 0 ? '+' : ''}${nf.format(change)} dalam 28 hari`} />
        <Angka label="Tayangan" value={n('page_media_view')} sub="28 hari" />
        <Angka label="Penonton" value={n('page_total_media_view_unique')} sub="28 hari, perkiraan Facebook" />
        <Angka label="Interaksi" value={n('page_post_engagements')} sub="28 hari" />
        <Angka label="Postingan terakhir" value={last ? ago(last.createdTime) : null} />
        <Angka label="Terbit untuk umum" value={typeof pub === 'boolean' ? (pub ? 'Ya' : 'Tidak') : null} />
        <Angka label="Verifikasi" value={formatField(PAGE_FIELDS.find((x) => x.key === 'verification_status')!, page.fields)} />
      </dl>
      {page.tasks.length > 0 && <p>Akses Anda di Fanpage ini: {page.tasks.map((t) => TASKS[t] ?? t).join(', ')}.</p>}
      <Asal>Sumber: API resmi Facebook. {page.checkedAt ? `Dicek ${dateTime(page.checkedAt)}.` : 'Belum selesai dicek.'}{page.foundVia === 'bisnis' ? ' Ditemukan lewat portofolio bisnis.' : ''}</Asal>
    </>
  );
}
const TASKS: Record<string, string> = { ADVERTISE: 'iklan', ANALYZE: 'statistik', CREATE_CONTENT: 'konten', MESSAGING: 'pesan', MODERATE: 'moderasi', MANAGE: 'kelola penuh' };

function Status({ row, open }: { row: Row; open(u: string): void }) {
  const { page, safety } = row;
  const r = page.status;
  const s = r?.ok ? r.value : null;
  const t = (x?: number) => (x ? dateTime(x * 1000) : 'tidak disebutkan');
  return (
    <>
      <div className="judul"><SafetyPill s={safety} /><p>{safety.summary}</p></div>
      {s && (
        <>
          <h3>Pembatasan</h3>
          {(s.restrictions ?? []).length ? <ul className="kartu-daftar">{s.restrictions!.map((x, i) => (
            <li key={i} className={isActiveRestriction(x) ? 'aktif' : ''}>
              <strong>{featureLabel(x.feature)}</strong>
              {x.description && <p lang="en">{x.description}</p>}
              <small>{isActiveRestriction(x) ? 'Masih berlaku' : 'Sudah tidak berlaku'} · mulai {t(x.applied_time)} · berakhir {t(x.expiration_time)}{x.violation_type?.length ? ` · karena ${x.violation_type.join(', ')}` : ''}</small>
            </li>))}</ul> : <p className="kosong">Tidak ada pembatasan yang dicantumkan Facebook.</p>}
          <h3>Pelanggaran</h3>
          {(s.violations ?? []).length ? <ul className="kartu-daftar">{s.violations!.map((x, i) => (
            <li key={i}><strong>{x.type ?? 'Pelanggaran'}</strong>{x.description && <p lang="en">{x.description}</p>}{x.url && <button className="tautan" onClick={() => open(x.url!)}>Baca kebijakannya</button>}</li>))}</ul> : <p className="kosong">Tidak ada pelanggaran yang dicantumkan Facebook.</p>}
          {(s.recommended_actions ?? []).length > 0 && <><h3>Yang disarankan Facebook</h3><p className="barisan">{s.recommended_actions!.map((x, i) => x.url ? <button key={i} onClick={() => open(x.url!)}>{actionLabel(x.action_type)}</button> : <span key={i}>{actionLabel(x.action_type)}</span>)}</p></>}
          {(s.actions_events ?? []).length > 0 && <><h3>Yang sudah diajukan</h3><ul className="kartu-daftar">{s.actions_events!.map((x, i) => <li key={i}><strong>{actionLabel(x.type)}: {eventLabel(x.status)}</strong><small>Diajukan {t(x.created_time)} · diperbarui {t(x.updated_time)}</small></li>)}</ul></>}
        </>
      )}
      <h3>Yang tidak ada di API</h3>
      <p>Status rekomendasi (apakah Fanpage disarankan ke orang baru), peringatan konten tidak orisinal, dan pembatasan monetisasi hanya terlihat di Facebook. Di Facebook, beralih ke Fanpage ini, buka <b>Dasbor Profesional</b>, lalu <b>Status Halaman</b>.</p>
      <p className="barisan"><button onClick={() => open(`https://www.facebook.com/${encodeURIComponent(page.id)}`)}>Buka Fanpage di Facebook</button><button onClick={() => open('https://www.facebook.com/help/1985220725104252')}>Bantuan Status Halaman</button></p>
      <Asal>Sumber: Page Integrity API Facebook (<code>page_status</code>){r ? `, diambil ${dateTime(r.at)}` : ''}. Teks berbahasa Inggris ditampilkan persis seperti dikirim Facebook.</Asal>
    </>
  );
}

const MARK = { ya: 'Terpenuhi', tidak: 'Kurang', 'tak-tahu': 'Tidak diketahui' };
const VERDICT: Record<Program['verdict'], string> = {
  kurang: 'Belum memenuhi', 'terukur-terpenuhi': 'Yang bisa diukur sudah terpenuhi', 'belum-cukup-data': 'Belum bisa dipastikan', undangan: 'Hanya lewat undangan',
};
const Syarat = ({ c }: { c: Criterion }) => <li><span className={`tanda syarat-${c.state}`}>{MARK[c.state]}</span><div><strong>{c.label}</strong><small>{c.actual}</small></div></li>;

function Uang({ row, note, open }: { row: Row; note: ManualNote | undefined; open(u: string): void }) {
  const { page, monet: m } = row;
  return (
    <>
      <div className="judul"><MonetPill m={m} /><p>{m.summary}</p></div>
      <h3>Kekurangannya</h3>
      {m.shortages.length ? <ul className="kurang">{m.shortages.map((s) => <li key={s}>{s}</li>)}</ul> : <p className="kosong">Tidak ada kekurangan yang bisa diukur dari data Facebook.</p>}

      <h3>Yang dijawab langsung oleh Facebook</h3>
      {m.facts.length ? <table className="fakta"><tbody>{m.facts.map((f) => <tr key={f.field}><th scope="row">{f.label}</th><td className={`nada-${f.tone}`}>{f.value}</td></tr>)}</tbody></table> : <p className="kosong">Facebook tidak mengirim data terkait monetisasi.</p>}

      <h3>Perkiraan per program</h3>
      <p>Dihitung aplikasi dari syarat yang ditulis Meta, bukan jawaban dari Facebook. Keputusan akhirnya tetap di Meta.</p>
      {m.programs.map((p) => (
        <article key={p.id} className="program">
          <header><h4>{p.name}</h4><span className={`vonis-${p.verdict}`}>{VERDICT[p.verdict]}</span></header>
          <p>{p.about} {p.join}</p>
          <ul className="syarat">{p.criteria.map((c) => <Syarat key={c.id} c={c} />)}</ul>
          <Asal><button className="tautan" onClick={() => open(p.criteria[0]!.source.url)}>{p.criteria[0]!.source.name}</button>, dibaca {p.criteria[0]!.source.readAt}.</Asal>
        </article>
      ))}

      <h3>Catat hasil dari Facebook</h3>
      <p>Jawaban pasti ada di Facebook: beralih ke Fanpage ini, buka <b>Dasbor Profesional</b>, lalu <b>Monetisasi</b>. Catat hasilnya di sini supaya tampil di daftar.</p>
      <Catatan key={note?.at ?? 'baru'} id={page.id} note={note} open={() => open(`https://www.facebook.com/${encodeURIComponent(page.id)}`)} />
    </>
  );
}

function Catatan({ id, note, open }: { id: string; note: ManualNote | undefined; open(): void }) {
  const [state, setState] = useState<ManualState | ''>(note?.state ?? '');
  const [text, setText] = useState(note?.note ?? '');
  return (
    <form className="catat" onSubmit={(e) => { e.preventDefault(); if (state) void fp.saveNote(id, { state, note: text }); }}>
      <label>Hasil di Facebook<select value={state} onChange={(e) => setState(e.target.value as ManualState | '')}><option value="">Pilih</option>{(Object.keys(NOTE_LABEL) as ManualState[]).map((k) => <option key={k} value={k}>{NOTE_LABEL[k]}</option>)}</select></label>
      <label>Catatan<input value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} /></label>
      <p className="barisan"><button className="utama" disabled={!state}>Simpan catatan</button><button type="button" onClick={open}>Buka Fanpage di Facebook</button>{note && <button type="button" onClick={() => void fp.saveNote(id, null)}>Hapus catatan</button>}</p>
      {note && <Asal>Dicatat {dateTime(note.at)}.</Asal>}
    </form>
  );
}

const METRICS: [string, string, ((n: number) => string)?][] = [
  ['page_media_view', 'Tayangan'], ['page_total_media_view_unique', 'Penonton'], ['page_post_engagements', 'Interaksi'], ['page_views_total', 'Kunjungan ke profil'],
  ['page_daily_follows_unique', 'Pengikut baru'], ['page_daily_unfollows_unique', 'Berhenti mengikuti'], ['page_video_views', 'Video ditonton 3 detik'], ['page_video_complete_views_30s', 'Video ditonton 30 detik'],
];

function Grafik({ title, points }: { title: string; points: DailyPoint[] }) {
  const W = 560; const H = 110;
  const values = points.map((p) => p.value);
  const top = Math.max(...values); const low = Math.min(...values);
  const floor = title === 'Pengikut' ? low : 0; const span = top - floor || 1;
  const line = title === 'Pengikut';
  const y = (v: number) => (H - 4 - ((v - floor) / span) * (H - 12));
  const xy = points.map((p, i) => `${((i / Math.max(1, points.length - 1)) * W).toFixed(1)},${y(p.value).toFixed(1)}`);
  const slot = W / points.length;
  return (
    <figure>
      <figcaption>{title}<small>{dateOnly(points[0]!.date)} sampai {dateOnly(points.at(-1)!.date)} · terendah {nf.format(low)}, tertinggi {nf.format(top)}</small></figcaption>
      <svg className="grafik" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Grafik ${title}, terendah ${nf.format(low)}, tertinggi ${nf.format(top)}`} preserveAspectRatio="none">
        <defs>
          <linearGradient id="batang" x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="g1" /><stop offset="1" className="g2" /></linearGradient>
          <linearGradient id="batang-puncak" x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="g3" /><stop offset="1" className="g4" /></linearGradient>
        </defs>
        {line
          ? <><polygon points={`0,${H} ${xy.join(' ')} ${W},${H}`} /><polyline points={xy.join(' ')} vectorEffect="non-scaling-stroke" /></>
          : points.map((p, i) => <rect key={p.date} className={p.value === top && top > 0 ? 'puncak' : undefined} x={i * slot + slot * 0.14} width={slot * 0.72} y={y(p.value)} height={H - y(p.value)}><title>{`${dateOnly(p.date)}: ${nf.format(p.value)}`}</title></rect>)}
      </svg>
    </figure>
  );
}

const region = new Intl.DisplayNames(['id'], { type: 'region' });
const country = (c: string) => { try { return region.of(c) ?? c; } catch { return c; } };

function Statistik({ page }: { page: PageRecord }) {
  const r = page.insights;
  if (!r?.ok) return <Gagal r={r} what="Statistik" />;
  const v = r.value;
  const charts = ([['page_follows', 'Pengikut'], ['page_media_view', 'Tayangan per hari'], ['page_post_engagements', 'Interaksi per hari']] as const).filter(([k]) => (v.daily[k]?.length ?? 0) > 1);
  const watch = v.daily.page_video_view_time;
  const missing = Object.entries(v.missing);
  return (
    <>
      <dl className="kisi">
        {METRICS.map(([k, label]) => <Angka key={k} label={label} value={v.last28[k] === undefined ? null : nf.format(v.last28[k])} sub="28 hari" />)}
        <Angka label="Menit ditonton" value={watch ? nf.format(Math.round(watch.reduce((a, p) => a + p.value, 0) / 60_000)) : null} sub={watch ? `${watch.length} hari` : undefined} />
      </dl>
      {charts.map(([k, title]) => <Grafik key={k} title={title} points={v.daily[k]!} />)}
      <div className="dua">
        {([['Negara pengikut', v.audience.country.map(([k, n]) => [country(k), n])], ['Kota pengikut', v.audience.city]] as [string, [string, number][]][]).map(([title, list]) => list.length > 0 && (
          <section key={title}><h3>{title}</h3><table className="fakta"><tbody>{list.map(([k, n]) => <tr key={k}><th scope="row">{k}</th><td className="angka">{nf.format(n)}</td></tr>)}</tbody></table></section>
        ))}
      </div>
      {missing.length > 0 && <details><summary>{missing.length} angka tidak dikirim Facebook</summary><table className="fakta"><tbody>{missing.map(([k, why]) => <tr key={k}><th scope="row"><code>{k}</code></th><td>{why}</td></tr>)}</tbody></table></details>}
      <Asal>Sumber: Page Insights Facebook, diambil {dateTime(r.at)}. Facebook hanya menyediakan statistik untuk Fanpage dengan minimal 100 suka, dan sebagian besar angka diperbarui sekali sehari.</Asal>
    </>
  );
}

function Konten({ page, open }: { page: PageRecord; open(u: string): void }) {
  const posts = page.posts; const videos = page.videos;
  const n = (x: number | null) => (x === null ? '-' : nf.format(x));
  return (
    <>
      <h3>Postingan terbaru</h3>
      {posts?.ok && posts.value.length ? (
        <table className="isi-tabel"><thead><tr><th>Tanggal</th><th>Isi</th><th className="angka">Reaksi</th><th className="angka">Komentar</th><th className="angka">Dibagikan</th></tr></thead>
          <tbody>{posts.value.map((p) => <tr key={p.id}><td>{dateOnly(p.createdTime)}</td><td>{p.link ? <button className="tautan" onClick={() => open(p.link!)}>{p.message || 'Tanpa teks'}</button> : p.message || 'Tanpa teks'}</td><td className="angka">{n(p.reactions)}</td><td className="angka">{n(p.comments)}</td><td className="angka">{n(p.shares)}</td></tr>)}</tbody></table>
      ) : <Gagal r={posts} what="Daftar postingan" />}
      <h3>Video dan Reels terbaru</h3>
      {videos?.ok && videos.value.length ? (
        <table className="isi-tabel"><thead><tr><th>Tanggal</th><th>Judul</th><th>Jenis</th><th className="angka">Durasi</th><th className="angka">Ditonton</th></tr></thead>
          <tbody>{videos.value.map((v) => <tr key={v.id}><td>{dateOnly(v.createdTime)}</td><td>{v.link ? <button className="tautan" onClick={() => open(v.link!)}>{v.title || 'Tanpa judul'}</button> : v.title || 'Tanpa judul'}</td><td>{v.kind === 'reel' ? 'Reel' : 'Video'}</td><td className="angka">{v.seconds === null ? '-' : `${Math.floor(v.seconds / 60)}.${String(Math.round(v.seconds % 60)).padStart(2, '0')}`}</td><td className="angka">{n(v.views)}</td></tr>)}</tbody></table>
      ) : <Gagal r={videos} what="Daftar video" />}
      <Asal>Sumber: API resmi Facebook. Paling banyak 25 postingan, 25 video, dan 25 Reels terbaru.</Asal>
    </>
  );
}

function Semua({ page }: { page: PageRecord }) {
  const [all, setAll] = useState(false);
  let hidden = 0;
  const groups = FIELD_GROUPS.map((g) => ({
    g, rows: PAGE_FIELDS.filter((f) => f.group === g).map((f) => {
      const value = formatField(f, page.fields);
      const why = value !== null ? null : page.fieldErrors[f.key]?.message ?? 'Tidak diisi, atau tidak dikirim Facebook.';
      if (value === null) hidden++;
      return { f, value, why };
    }).filter((r) => all || r.value !== null),
  })).filter((x) => x.rows.length);
  return (
    <>
      <label className="centang"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /><span>Tampilkan juga {hidden} detail yang kosong atau ditolak, beserta alasannya</span></label>
      {groups.map(({ g, rows }) => <section key={g}><h3>{g}</h3><table className="fakta"><tbody>{rows.map(({ f, value, why }) => <tr key={f.key}><th scope="row">{f.label}<code>{f.key}</code></th><td>{value ?? <em>{why}</em>}{value !== null && f.note && <small>{f.note}</small>}</td></tr>)}</tbody></table></section>)}
      <h3>Orang yang punya akses</h3>
      {page.roles?.ok && page.roles.value.length ? <table className="fakta"><tbody>{page.roles.value.map((r, i) => <tr key={i}><th scope="row">{r.name}</th><td>{r.role}</td></tr>)}</tbody></table> : <Gagal r={page.roles} what="Daftar akses" />}
      <h3>Pengaturan Fanpage</h3>
      {page.settings?.ok && page.settings.value.length ? <table className="fakta"><tbody>{page.settings.value.map((r) => <tr key={r.setting}><th scope="row"><code>{r.setting}</code></th><td>{r.value === 'true' ? 'Ya' : r.value === 'false' ? 'Tidak' : r.value}</td></tr>)}</tbody></table> : <Gagal r={page.settings} what="Pengaturan" />}
      <Asal>Sumber: API resmi Facebook. Nama teknis di bawah tiap label adalah nama data di Graph API.</Asal>
    </>
  );
}
