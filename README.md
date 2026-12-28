# FP Management

Aplikasi desktop Windows (Electron) untuk mengecek semua Fanpage di satu akun Facebook: pengikut, status aman, peluang monetisasi beserta kekurangannya, statistik, konten, dan semua detail lain yang disediakan API resmi Facebook.

Aplikasi hanya **membaca**. Tidak ada fitur memposting, mengubah, atau menghapus.

## Mengunduh

Buka [halaman Releases](https://github.com/dirazerita/FP-Management/releases), pilih versi teratas, lalu unduh salah satu:

- `FP-Management-Setup`: dipasang seperti aplikasi biasa.
- `FP-Management-Portable`: langsung dibuka tanpa dipasang.

Berkasnya belum ditandatangani, jadi Windows bisa menampilkan peringatan SmartScreen. Pilih **More info**, lalu **Run anyway**.

Tombol **Lihat dengan data contoh** membuka aplikasi dengan Fanpage karangan, tanpa akun Facebook.

## Menghubungkan akun Facebook

Facebook hanya memberi data lewat sebuah "aplikasi Meta". Buat satu milik Anda sendiri, cukup sekali:

1. Buka <https://developers.facebook.com/apps/creation/> dan masuk dengan akun yang mengelola Fanpage.
2. Isi nama dan email. Di **Use cases** pilih **Manage everything on your Page**.
3. Di **Business** pilih **I don't want to connect a business portfolio yet**, lalu selesaikan.
4. Di dasbor, buka **Customize** pada use case itu dan tekan **Add** untuk izin di bawah.
5. Buka **App settings > Basic**, salin **App ID** dan **App secret** ke FP Management.
6. Tekan **Buka login Facebook**. Di browser, centang **semua** Fanpage, lalu setujui.

Kalau login lewat browser ditolak (misalnya "URL blocked"), pakai **Tempel token**: buka [Graph API Explorer](https://developers.facebook.com/tools/explorer/), pilih aplikasi Meta Anda, tambahkan izin yang sama, tekan **Generate Access Token**, lalu tempel hasilnya. Alternatifnya, daftarkan `http://localhost:47615/callback` di **Valid OAuth Redirect URIs**.

| Izin | Dipakai untuk membaca |
| --- | --- |
| `pages_show_list` | daftar Fanpage (wajib) |
| `pages_read_engagement` | detail, pengikut, postingan (wajib) |
| `pages_manage_metadata` | status aman, pelanggaran, pembatasan |
| `read_insights` | statistik dan pendapatan |
| `pages_read_user_content` | jumlah komentar |
| `business_management` | Fanpage milik portofolio bisnis |

Biarkan aplikasi Meta dalam mode Development. Menurut dokumentasi Meta, izin dengan Standard Access bisa dipakai oleh orang yang punya peran di aplikasi itu, jadi App Review tidak diperlukan untuk Fanpage Anda sendiri.

## Dari mana datanya

| Yang tampil | Sumber |
| --- | --- |
| Status aman, pelanggaran, pembatasan, banding | Page Integrity API, `GET /{page}/page_status` |
| Pengikut dan puluhan detail Fanpage | node `Page` di Graph API |
| Tayangan, penonton, interaksi, video, negara dan kota | Page Insights, 28 dan 60 hari |
| Pendapatan | `content_monetization_earnings`, `monetization_approximate_earnings` |
| Boleh konten bermerek dan promosi | `is_eligible_for_branded_content`, `promotion_eligible` |
| Postingan, video, Reels, orang yang punya akses, pengaturan | edge resmi milik Page |

Setiap data yang ditolak atau tidak dikirim ditulis apa adanya beserta alasannya, tidak pernah diisi tebakan.

### Kelayakan monetisasi

API resmi Facebook **tidak** menyediakan jawaban "bisa dimonetisasi atau tidak". Aplikasi menampilkan tiga hal secara terpisah:

1. **Data Facebook**: pendapatan yang tercatat, konten bermerek, dan promosi.
2. **Perkiraan**: dihitung dari syarat yang ditulis Meta (dibaca 28 Desember 2026), lengkap dengan kekurangannya.
   - [Stars](https://creators.facebook.com/tools/stars/): 500 pengikut selama 30 hari berturut-turut.
   - [Subscriptions](https://creators.facebook.com/tools/subscriptions/): 10.000 pengikut atau 250 penonton kembali, dan 50.000 interaksi atau 180.000 menit ditonton dalam 60 hari.
   - [Content Monetization](https://creators.facebook.com/tools/facebook-content-monetization): hanya undangan, Meta tidak memublikasikan angka syaratnya.
3. **Catatan Anda**: hasil pasti dari **Dasbor Profesional > Monetisasi** di Facebook yang Anda catat sendiri.

Bila syarat Meta berubah, sesuaikan `src/shared/monetization.ts`.

### Yang tidak tersedia di API

Status rekomendasi, peringatan konten tidak orisinal, pembatasan monetisasi, undangan Content Monetization, dan jumlah penonton kembali. Aplikasi menunjukkan menu Facebook tempat melihatnya. Membaca layar Facebook secara otomatis sengaja tidak dibuat karena [dilarang Meta](https://developers.facebook.com/documentation/development/terms-and-policies/automated-data-collection.md) dan bisa membahayakan akun.

## Keamanan

- Kata sandi Facebook hanya diketik di facebook.com, di browser Anda sendiri.
- Token dan App secret dienkripsi oleh Windows (DPAPI lewat `safeStorage`) dan hanya dikirim ke `graph.facebook.com`. Tidak pernah masuk ke layar, CSV, atau log. Tanpa enkripsi, keduanya tidak disimpan.
- Hasil pemeriksaan terakhir disimpan di folder data aplikasi di komputer ini tanpa enkripsi (tanpa token).
- **Putuskan dan hapus data** di layar Akun menghapus token, App secret, dan hasilnya.
- Aplikasi melambat saat pemakaian API mendekati batas Facebook dan berhenti di 95%. **Cek semua** berikutnya melanjutkan dari Fanpage yang belum dicek.

## Pengembangan

```bash
npm ci
npm start          # membangun dan membuka aplikasi
npm test           # uji otomatis dengan Facebook tiruan
npm run dist:win   # membuat Setup dan Portable
```

Release baru: naikkan versi di `package.json`, tulis catatan di `docs/rilis/v<versi>.md`, lalu jalankan workflow **Uji dan bangun** dari tab Actions dengan isian `v<versi>`.

- `src/shared`: daftar field, penilaian status dan monetisasi, CSV
- `src/main`: klien Graph API (hanya GET), pengumpul data, login, penyimpanan
- `src/renderer`: antarmuka
- `src/main/demo.ts`: data contoh, melewati jalur kode yang sama dengan data asli

Semua uji memakai Facebook tiruan. Aplikasi ini belum pernah dijalankan dengan akun Facebook asli.
