# SIMPECA 3D Game — Panduan Deploy Gratis

Aplikasi ini adalah Next.js dengan API server dan PostgreSQL. Karena ada fitur ruang, kode undangan, QR, sinkronisasi pemain, dan peringkat, aplikasi **tidak bisa dipasang sebagai situs statis GitHub Pages**. Deploy sebagai aplikasi Next.js penuh.

## Pilihan hosting biaya Rp0

- **Vercel Hobby** untuk aplikasi Next.js.
- **Neon Free** untuk database PostgreSQL.

Keduanya memiliki kuota gratis dan batas pemakaian. Gratis bukan berarti tanpa batas; jika kuota habis, layanan dapat dibatasi sampai periode kuota berikutnya. Periksa ketentuan paket sebelum dipakai untuk acara besar.

## Persiapan

1. Buat akun Vercel dan Neon menggunakan akun yang kamu miliki/diizinkan untuk digunakan.
2. Di Neon, buat project PostgreSQL baru.
3. Salin connection string PostgreSQL dari Neon. Gunakan string pooled atau direct yang disediakan Neon, dengan SSL aktif.
4. Masukkan kode proyek ini ke repository GitHub milikmu, atau unggah folder proyek melalui alur impor yang disediakan Vercel.

## Deploy di Vercel

1. Pilih **Add New → Project**, lalu impor repository proyek ini.
2. Framework akan terdeteksi sebagai **Next.js**. Biarkan Build Command dan Output Directory menggunakan nilai default.
3. Pada **Environment Variables**, tambahkan:
   - Name: `POSTGRES_URL`
   - Value: connection string PostgreSQL dari Neon.
   - Environment: Production, Preview, dan Development (minimal Production).
4. Tekan **Deploy**.
5. Setelah selesai, buka alamat `.vercel.app` yang diberikan Vercel.
6. Buka `/api/health`. Jika tampil `{"ok":true}`, koneksi database berhasil.

Tabel dan soal bawaan dibuat otomatis saat API pertama kali digunakan. Tidak perlu menjalankan migrasi manual untuk instalasi baru.

## Tes mabar

1. Buka situs dari dua perangkat/browser berbeda.
2. Buat atau pilih ruang permainan pada perangkat pertama.
3. Bagikan link, kode ruang, atau QR yang tampil di panel undangan.
4. Buka undangan dari perangkat kedua dan masukkan nama pemain.
5. Pastikan kedua pemain terlihat di area permainan dan peringkat berubah setelah menjawab.

**Penting:** bagikan URL produksi Vercel yang sama kepada semua pemain. Link/QR undangan dibuat dari domain tempat ruang dibuat.

## Catatan teknis

- Ini aplikasi Next.js penuh dengan route API dan PostgreSQL; jangan deploy sebagai static export atau GitHub Pages.
- Sinkronisasi pemain menggunakan request API berkala, bukan koneksi WebSocket.
- Database Neon Free dapat tidur saat tidak aktif sehingga permintaan pertama setelah jeda mungkin lebih lambat.
- Kuota gratis Vercel dan Neon dapat berubah. Pantau penggunaan dan jangan memasukkan data pribadi sensitif siswa.
- Jangan pernah memasukkan connection string database ke kode frontend atau membagikannya di repository publik.

## Environment variable

Lihat `.env.example`. File `.env.local` berisi rahasia lokal dan jangan diunggah ke GitHub.
