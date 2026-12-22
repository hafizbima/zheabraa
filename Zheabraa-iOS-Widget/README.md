# Zheabraa — iOS Widget (Scriptable)

Widget pribadi yang terhubung ke Supabase project Zheabraa. Dibuat berdasarkan source code lokal gimme-money (React/Vite) dan skema Supabase yang tersedia. Tidak memerlukan Mac, Apple Developer, build iOS, atau perubahan deploy Vercel.

## Isi paket
- **Zheabraa-Widget.js** — satu script mandiri, untuk SEMUA ukuran.
- **migration-ios-widget.sql** - tambahkan RPC serta tabel token widget yang terisolasi. Jalankan `supabase/migration-financial-integrity.sql` lalu `supabase/migration-virtual-savings.sql` dari repository Zheabraa agar split penarikan tabungan tersedia. Instalasi widget lama otomatis mendapat pembaruan RPC dari migrasi virtual savings; perbarui juga script Scriptable.
- **postflight-ios-widget.sql** - pemeriksaan read-only untuk memastikan hak akses RPC dan tabel token privat setelah migrasi.
- **test-widget.mjs** — tes perhitungan dan simulasi runtime Scriptable.
- **README.md** — panduan ini.

## 1. Jalankan migration di Supabase (sekali)
1. Buka https://supabase.com/dashboard dan pilih project yang dipakai Zheabraa.
2. Masuk SQL Editor > New query.
3. Salin seluruh isi `migration-ios-widget.sql`, lalu klik Run.
4. Pastikan tidak ada error. Migration memerlukan skema Zheabraa yang sudah digunakan web app (months, categories, transactions, recurring_templates, termasuk recurring_template_id dan skip_months).
5. SQL tidak mengubah saldo/data transaksi, atau kebijakan RLS tabel yang sudah ada. Ia menambahkan schema privat, satu tabel token, serta tiga fungsi RPC.

Jangan jalankan SETUP-FULL.sql lagi pada database yang sudah dipakai hanya untuk memasang widget.
Jalankan `postflight-ios-widget.sql` setelah migrasi. Keempat hasil harus PASS. Pemeriksaan ini memeriksa metadata izin, bukan penerbitan atau penggunaan token secara langsung.

## 2. Siapkan di iPhone
1. Install **Scriptable** dari App Store.
2. Buka aplikasi Scriptable, ketuk **+** untuk membuat script baru.
3. Salin SELURUH isi `Zheabraa-Widget.js`, lalu paste di editor Scriptable. Ubah nama script menjadi **Zheabraa Widget**.
4. Ketuk Run/play, pilih **Hubungkan akun**.
5. Masukkan project URL (format https://<project>.supabase.co) dan publishable key atau legacy anon key milik project yang sama dengan Zheabraa. Nilai ini tersedia pada Dashboard Supabase > Project Settings > API Keys atau dari VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY di file .env lokal.
6. Masuk memakai email serta password akun Zheabraa.
7. Setelah tersambung, pilih **Pratinjau data asli**. Cocokkan Sisa Uang Bebas dan Total Pemasukan dengan Dashboard untuk bulan kalender yang sedang berjalan. Pilih ukuran sesuai kebutuhan.

Tidak perlu memasukkan kredensial di kode. Jangan pernah menggunakan service_role atau secret key, dan jangan mengirim password ke orang lain. Password hanya digunakan untuk login langsung ke project Supabase yang dimasukkan; script tidak menyimpan password atau access/refresh token Auth. Token widget disimpan di Keychain Scriptable.

## 3. Tambahkan widget ke iOS

### Home Screen
1. Tekan lama Home Screen hingga ikon bergoyang.
2. Ketuk Edit > Add Widget (atau tombol + pada versi iOS tertentu).
3. Cari **Scriptable**, lalu pilih ukuran Small, Medium atau Large.
4. Tambahkan widget. Tekan lama widget > Edit Widget; pilih script **Zheabraa Widget** pada pilihan Script.
5. Jika ingin beberapa ukuran sekaligus, ulangi langkah 2-4. Ketukan widget membuka https://zheabraa.vercel.app/.

### Lock Screen (iOS 16+)
1. Tekan lama Lock Screen, pilih Customize > Lock Screen.
2. Pilih area widget: di bawah jam untuk kotak/bulat, atau area tanggal untuk inline jika Scriptable tersedia pada perangkat.
3. Pilih Scriptable dan atur script **Zheabraa Widget**.
4. Nominal disembunyikan secara default. Jika ingin menampilkan angka, buka Scriptable > jalankan script > **Atur privasi Lock Screen** > **Tampilkan nominal**. Ingat angka bisa terlihat oleh orang lain, bahkan ketika layar terkunci.

Script yang sama mengenali keenam family secara otomatis. Mode demo dapat dipratinjau dari Scriptable tanpa menghubungkan Supabase dan diberi label DEMO.

## Informasi per ukuran

| Ukuran | Isi |
|---|---|
| Small | Sisa total dan Uang Bebas |
| Medium | Uang Bebas, pemasukan + carry-over, belanja neto, sisa total |
| Large | Medium + alokasi pocket, 3 pocket awal, progres terpakai/target dan total jumlah pocket |
| Lock Screen rectangular | Uang Bebas dan total sisa |
| Lock Screen circular | Uang Bebas ringkas |
| Lock Screen inline | Uang Bebas ringkas di samping tanggal |

Large sengaja membatasi tiga pocket pertama sesuai urutan sort_order yang dikembalikan database agar tidak terpotong pada iPhone kecil. Pocket lainnya bisa dilihat dengan membuka web app.

## Arti angka dan sinkronisasi
- Widget memilih bulan kalender berjalan berdasarkan tanggal lokal iPhone (bukan bulan historis yang sedang dipilih di browser). Tidak membuat bulan baru atau menjalankan transaksi berulang; jika belum ada data bulan, widget menampilkan status kosong. Transaksi berulang yang belum dibuat oleh web app tidak dihitung sebagai transaksi riil.
- Sisa Uang Bebas, Sisa Total, pemasukan + carry-over, alokasi dan status pocket menggunakan fungsi yang disalin dari src/lib/calc.js. Sisa Total mencakup sisa pocket biasa + uang bebas + tabungan sesuai logika Zheabraa; ini bukan saldo rekening bank.
- Belanja neto mengikuti perhitungan Stats.jsx, yaitu transaksi non-income/non-transfer dikurangi refund. Perpindahan dana ke/dari goal dapat masuk konvensi belanja yang dipakai Stats. Ini berbeda dari pengukuran arus kas bank.
- Data diambil ulang pada setiap refresh widget; refresh diminta setelah 15 menit. iOS dapat menjadwalkan ulang, jadi bukan sinkronisasi real-time atau jaminan pembaruan setiap 15 menit.
- Tidak menyimpan snapshot transaksi atau ringkasan offline. Saat koneksi gagal atau token kedaluwarsa, widget menampilkan status, bukan angka lama yang terlihat seperti data terbaru. Sistem iOS masih dapat mempertahankan tampilan sebelumnya sampai menjalankan refresh.

## Keamanan dan pencabutan akses
- Login awal hanya membuat token widget berumur 180 hari. Sekitar waktu kedaluwarsa, buka script > Hubungkan ulang.
- Fungsi penerbit hanya untuk authenticated user dan mengambil user_id dari auth.uid(), bukan dari input iPhone.
- Token acak disimpan sebagai hash SHA-256 pada tabel privat dan plaintext hanya di Keychain.
- Fungsi zheabraa_widget_read menerima token dan month ID, memeriksa hash + masa berlaku, dan membatasi setiap query ke user_id token tersebut. Fungsi mengembalikan hanya field bulan yang diperlukan untuk menghitung ringkasan, termasuk jumlah, kategori dan tipe transaksi tanpa uraian transaksi, nomor rekening, atau data user lain. Pemegang token bisa mengambil data minim ini untuk bulan lain dengan parameter month, tetapi tidak mempunyai akses CRUD langsung ke tabel keuangan melalui token tersebut.
- Akses token widget tidak sama dengan session JWT Supabase; token tidak dapat dipakai untuk menulis transaksi. Endpoint revoke hanya mencabut token widget sendiri.
- Untuk mencabut dari iPhone: Scriptable > jalankan script > Putuskan koneksi > Cabut token dan hapus koneksi.
- Jika iPhone hilang, cabut semua token widget akun sendiri dari SQL Editor (ubah email contoh sebelum menjalankan):

```sql
delete from zheabraa_widget_private.tokens
where user_id = (select id from auth.users where email = 'EMAIL_AKUN_SENDIRI');
```

Ini hanya menghapus token widget untuk akun tersebut, tidak menghapus transaksi. Widget pada perangkat lain dengan token akun itu juga perlu dihubungkan ulang.

## Pengujian
Dari folder paket, jalankan dengan Node.js:

```powershell
node .\test-widget.mjs "D:\OpenCode\gimme-money\src\lib\calc.js"
```

Tes membandingkan Sisa Uang Bebas, Sisa Total, pemasukan, alokasi, goal dan tagihan terhadap file kalkulasi asli; juga menguji 6 ukuran melalui mock, demo, akun belum tersambung, privasi Lock Screen, dan token tidak valid/kedaluwarsa.
Tes tersebut bukan pengujian visual di iPhone atau eksekusi migration pada Supabase produksi. Setelah migration, cek akun sendiri dan (bila memiliki akun uji) akun kedua untuk memastikan ringkasan masing-masing terisolasi.

## Periksa jika ada masalah
- "RPC widget belum tersedia": pastikan migration berhasil pada project yang tepat. Jika baru selesai, tunggu sejenak agar schema cache PostgREST tersedia.
- "Akses tidak valid": cek key/akun, lalu hubungkan ulang. Supabase Auth harus menggunakan provider email+password sebagaimana web app.
- "Belum ada budget bulan ini": pastikan bulan kalender sekarang sudah dibuat di web app.
- Widget Lock Screen hanya menunjukkan Zheabraa/ZB: angka masih disembunyikan di pengaturan privasi.
- Data belum berubah: iOS menentukan waktu refresh; jalankan pratinjau data asli untuk memeriksa data terkini.

## Catatan integrasi
Paket ini dibuat tanpa mengedit folder asli D:\OpenCode\gimme-money, tanpa mengakses file .env, tanpa menjalankan migration produksi, dan tanpa mengirim perubahan ke GitHub/Vercel. Bila ingin menyimpan source ke repository, salin SQL ke folder supabase dan script serta README ke folder widgets/ios/ secara manual.
