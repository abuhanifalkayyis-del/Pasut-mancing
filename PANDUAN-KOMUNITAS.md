# Fitur Laporan Pemancing (gratis, Supabase)

Dengan fitur ini, pemancing bisa melaporkan **kondisi aktual di spot** (arus tenang/sedang/deras dan arahnya, ombak landai/sedang/tinggi, air jernih/keruh) serta **hasil tangkapan** (jenis ikan, jumlah, berat, umpan/teknik, foto). Laporan tampil untuk semua pengguna dalam radius 25 km dari spot selama 3 hari.

- Ringkasan "Kondisi aktual" diambil dari laporan 6 jam terakhir, dan laporan terbaru (di bawah 3 jam) ikut tampil di kartu skor.
- **Tanpa sinyal di laut:** laporan disimpan di HP dan terkirim otomatis saat ada sinyal.
- **Privasi:** foto diperkecil dan data GPS di dalam foto (EXIF) dihapus sebelum diunggah. Pilihan "Samarkan titik persis" (aktif bawaan) menggeser titik ke kisi ±3 km agar spot rahasia aman.
- **Anti-spam:** maksimal 5 laporan per HP per 10 menit. Laporan yang ditandai "tidak pantas" oleh 3 orang otomatis disembunyikan. Laporan tidak bisa diubah atau dihapus oleh pengguna.

## Langkah 1: Buat proyek Supabase (sekali, ±10 menit)

1. Buka **supabase.com**, klik **Start your project**, lalu masuk dengan akun **GitHub** Anda.
2. Klik **New project**:
   - Name: `pasut-mancing`
   - Database Password: klik **Generate**, lalu simpan di tempat aman
   - Region: **Southeast Asia (Singapore)**, yang paling dekat
   - Plan: **Free**
3. Tunggu 1–2 menit sampai proyek siap.

## Langkah 2: Buat database

1. Di menu kiri, buka **SQL Editor**, lalu **New query**.
2. Buka file **SETUP-KOMUNITAS.sql**, salin **semua** isinya, tempel, lalu klik **Run**.
3. Pastikan muncul *Success. No rows returned*.

## Langkah 3: Isi config.js

1. Buka **Project Settings → API Keys** (atau tombol **Connect** di atas).
2. Salin **Project URL** (contoh: `https://abcdefghijkl.supabase.co`).
3. Salin kunci **anon public**. Biasanya ada di tab **Legacy API Keys** dan diawali `eyJ...`.
   - **Jangan** pakai kunci `service_role` atau `secret`. Kunci itu rahasia dan tidak boleh dimasukkan ke aplikasi.
4. Buka **config.js** dan isi kedua nilainya:

```js
window.PM_CONFIG = {
  supabaseUrl: "https://abcdefghijkl.supabase.co",
  supabaseKey: "eyJhbGciOi....."
};
```

Kunci *anon* memang dirancang untuk aplikasi publik. Keamanannya dijaga oleh aturan di SETUP-KOMUNITAS.sql, jadi aman diunggah ke GitHub.

## Langkah 4: Unggah ke GitHub

Di repo **Pasut-mancing**, pilih **Add file → Upload files**, lalu unggah file-file ini untuk menimpa yang lama:

`index.html`, `app.js`, `community.js`, `config.js`, `sw.js`

Tunggu 1–2 menit, lalu buka aplikasinya. Jika masih tampil versi lama, tutup aplikasi dan buka lagi; akan muncul pesan "Versi baru tersedia".

## Batas paket gratis Supabase

- Database 500 MB dan penyimpanan foto 1 GB. Satu foto ±100–250 KB, jadi muat sekitar 5.000 foto atau lebih.
- **Proyek dijeda jika 7 hari tidak ada aktivitas sama sekali.** Selama aplikasi dipakai, proyek tetap aktif. Jika terjeda, buka supabase.com lalu klik **Restore project**.
- Gratis tanpa kartu kredit.

## Mengelola laporan (moderasi)

- **Hapus laporan:** Supabase, lalu **Table Editor → reports**, pilih barisnya, lalu **Delete**.
- **Hapus foto:** **Storage → catch**, lalu pilih file (nama file ada di kolom `photo` laporan).
- **Lihat laporan yang ditandai:** di Table Editor, urutkan kolom `flags`.
- Jika ruang hampir penuh, hapus foto lama di folder bulan sebelumnya (misalnya `catch/2026/11`).
