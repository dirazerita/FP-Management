import { useState } from 'react';
import { PERMISSIONS } from '../shared/permissions';
import type { AppState } from '../shared/types';
import { Brand } from './Brand';
import { Icon } from './Icon';
import { dateTime, fp } from './util';

const Link = ({ href, children }: { href: string; children: string }) => <button type="button" className="tautan" onClick={() => void fp.openLink(href)}>{children}</button>;

export function Connect({ state, onClose, onDone }: { state: AppState; onClose: (() => void) | null; onDone: () => void }) {
  const [way, setWay] = useState<'login' | 'token'>('login');
  const [appId, setAppId] = useState(state.metaApp?.appId ?? '');
  const [secret, setSecret] = useState('');
  const [token, setToken] = useState('');
  const [scopes, setScopes] = useState(PERMISSIONS.map((p) => p.name));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saved = state.metaApp?.hasSecret && state.metaApp.appId === appId.trim();

  const run = async (p: Promise<{ ok: boolean; message?: string }>) => {
    setBusy(true); setError(null);
    const r = await p;
    setBusy(false);
    if (r.ok) { setSecret(''); setToken(''); onDone(); } else setError(r.message ?? 'Gagal menghubungkan akun.');
  };
  const submit = () => void run(way === 'login' ? fp.startLogin({ appId, appSecret: secret, scopes }) : fp.useToken({ token, appId, appSecret: secret }));

  return (
    <div className="layar" data-gulir="">
    <main className="sambung">
      <header className="atas">
        <strong className="merek">FP Management</strong>
        {onClose ? <button onClick={onClose}>Kembali ke daftar</button>
          : <button data-uji="contoh" disabled={busy} onClick={() => void run(fp.openDemo())}>Lihat dengan data contoh</button>}
      </header>

      <div className="pembuka besar">
        <h1>{onClose ? 'Akun Facebook' : 'Cek semua Fanpage Anda'}</h1>
        <p>Aplikasi membaca Fanpage lewat API resmi Facebook, memakai aplikasi Meta milik Anda sendiri. Menyiapkannya cukup sekali. Aplikasi ini hanya membaca dan tidak pernah memposting atau mengubah apa pun.</p>
      </div>

      {state.account && !state.account.demo && (
        <section className="kartu">
          <h2>{state.account.name}</h2>
          <p>{state.account.tokenExpiresAt ? `Terhubung sampai sekitar ${dateTime(state.account.tokenExpiresAt)}.` : 'Terhubung.'}{state.account.grantedPageCount !== null && ` ${state.account.grantedPageCount} Fanpage dicentang saat memberi izin.`}</p>
          <button className="bahaya" onClick={() => void fp.disconnect().then(onDone)}>Putuskan dan hapus data dari komputer ini</button>
        </section>
      )}
      {state.account?.demo && <section className="kartu"><p>Anda sedang melihat data contoh.</p><button onClick={() => void fp.disconnect().then(onDone)}>Tutup data contoh</button></section>}

      <div className="dua">
        <section className="kartu-besar">
          <h2><Icon name="kunci" />Siapkan aplikasi Meta</h2>
          <ol className="langkah">
            <li>Buka <Link href="https://developers.facebook.com/apps/creation/">halaman buat aplikasi Meta</Link> dan masuk dengan akun Facebook yang mengelola Fanpage.</li>
            <li>Isi nama aplikasi dan email. Di bagian <b>Use cases</b>, pilih <b>Manage everything on your Page</b>.</li>
            <li>Di bagian <b>Business</b>, pilih <b>I don't want to connect a business portfolio yet</b>, lalu selesaikan.</li>
            <li>Di dasbor aplikasi, buka <b>Customize</b> pada use case tadi dan tekan <b>Add</b> untuk keenam izin ini:
              <ul className="izin">{PERMISSIONS.map((p) => <li key={p.name}><code>{p.name}</code> {p.use}</li>)}</ul>
            </li>
            <li>Buka <b>App settings</b>, lalu <b>Basic</b>. Salin <b>App ID</b> dan <b>App secret</b> ke kolom di sebelah.</li>
          </ol>
          <p className="catatan">Biarkan aplikasi Meta dalam mode Development. Karena Anda sendiri pemiliknya, peninjauan oleh Meta (App Review) tidak diperlukan untuk membaca Fanpage Anda sendiri.</p>
        </section>

        <form className="kartu-besar" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <h2><Icon name="sambung" />Hubungkan akun</h2>
          <div className="pilih" role="group" aria-label="Cara menghubungkan">
            <button type="button" aria-pressed={way === 'login'} onClick={() => setWay('login')}>Login lewat browser</button>
            <button type="button" aria-pressed={way === 'token'} onClick={() => setWay('token')}>Tempel token</button>
          </div>
          {way === 'token' && (
            <>
              <p className="catatan">Pakai cara ini bila login lewat browser ditolak. Buka <Link href="https://developers.facebook.com/tools/explorer/">Graph API Explorer</Link>, pilih aplikasi Meta Anda, tambahkan keenam izin, tekan <b>Generate Access Token</b>, lalu centang semua Fanpage.</p>
              <label>Access token<textarea rows={3} value={token} onChange={(e) => setToken(e.target.value)} spellCheck={false} autoComplete="off" /></label>
            </>
          )}
          <label>App ID<input value={appId} onChange={(e) => setAppId(e.target.value)} inputMode="numeric" autoComplete="off" /></label>
          <label>App secret<input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" placeholder={saved ? 'Sudah tersimpan' : ''} /></label>
          {way === 'token' && <p className="catatan">App ID dan App secret boleh kosong, tetapi tokennya hanya berlaku beberapa jam. Kalau diisi, berlaku sekitar 60 hari.</p>}
          {way === 'login' && (
            <details>
              <summary>Pilih izin yang diminta</summary>
              <p className="catatan">Hapus centang bila izin itu tidak bisa ditambahkan di aplikasi Meta Anda.</p>
              {PERMISSIONS.map((p) => (
                <label key={p.name} className="centang">
                  <input type="checkbox" checked={scopes.includes(p.name)} disabled={p.required} onChange={(e) => setScopes(e.target.checked ? [...scopes, p.name] : scopes.filter((s) => s !== p.name))} />
                  <span><code>{p.name}</code> {p.use}</span>
                </label>
              ))}
            </details>
          )}
          {error && <p className="galat" role="alert">{error}</p>}
          {busy && way === 'login'
            ? <><p role="status">Selesaikan login di browser. Centang semua Fanpage yang ingin dicek.</p><button type="button" onClick={() => void fp.cancelLogin()}>Batalkan</button></>
            : <button className="utama" disabled={busy}>{busy ? 'Memeriksa token' : way === 'login' ? 'Buka login Facebook' : 'Hubungkan'}</button>}
          <p className="catatan">{state.encryption ? 'Token dan App secret disimpan terenkripsi di komputer ini dan hanya dikirim ke Facebook.' : 'Komputer ini tidak menyediakan enkripsi, jadi token tidak disimpan dan hilang saat aplikasi ditutup.'}</p>
        </form>
      </div>
    </main>
    <Brand />
    </div>
  );
}
