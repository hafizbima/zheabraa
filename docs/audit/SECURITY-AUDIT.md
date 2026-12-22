# SECURITY-AUDIT — Audit Keamanan, Privasi & Kredensial Zheabraa

- **Tanggal:** 2026-12-22
- **Cakupan:** Frontend auth/routing/storage/XSS/CSV, Supabase RLS & RPC SQL, headers deployment Vercel, dan pemindaian secret di repo & seluruh 79 commit Git.

## Hasil Pemindaian Secret & Kredensial (Phase 3)

| Item | Status | Bukti (Nilai Dimask) |
| :--- | :---: | :--- |
| File `.env` terlacak Git | **PASS** | `git ls-files .env .env.local *.dump *.csv` mengembalikan kosong |
| Isi key `.env` lokal | **PASS** | Hanya 3 variabel publik: `VITE_SUPABASE_URL` (len 40), `VITE_SUPABASE_ANON_KEY` (len 208), `VITE_BACKEND` (len 8) |
| `service_role` / `sb_secret_` / `sbp_` / private key / DB URI | **PASS** | 0 temuan di seluruh 79 commit (`git log --all -S / -G`). Kemunculan teks `service_role` hanya pada komentar/pesan peringatan di `Zheabraa-Widget.js` & `README.md` |
| Hardcoded UUID / data finansial pribadi | **PASS** | 0 UUID di luar `package-lock.json` / `docs/` |
| Email publik di repo | **INFO** | `hafizbimaaa@gmail.com` tercantum sebagai email kontak resmi pada halaman legal (`LegalPage.jsx`) dan test |

## Temuan Keamanan & Privasi

### SEC-01 — Header `Strict-Transport-Security` (HSTS) Belum Diset di `vercel.json`
- **Severity:** MEDIUM
- **Status:** **FIXED**
- **File:** `vercel.json`
- **Remediasi:** Menambahkan header `Strict-Transport-Security: max-age=63072000; includeSubDomains` bersama header eksisting (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`).
- **Catatan CSP:** Content-Security-Policy (CSP) belum ditambahkan otomatis karena `index.html` memiliki inline script tema dan Google Fonts; penerapan CSP yang aman membutuhkan hash SHA-256 atau pemindahan script inline agar tidak memutus render produksi (direkomendasikan sebagai hardening lanjutan).

### SEC-02 — Immutabilitas Transaksi Tabungan Belum Ditegakkan di Level Database
- **Severity:** HIGH (Defense-in-Depth)
- **Status:** **PENDING** (Migrasi SQL lokal telah dibuat; belum diterapkan ke produksi)
- **File:** `supabase/migration-audit-hardening.sql`
- **Akar Masalah:** Saat ini frontend memblokir `UPDATE`/`DELETE` pada transaksi dengan `goal_type IS NOT NULL`, tetapi kebijakan RLS `transactions_update` dan `transactions_delete` masih mengizinkan pemilik akun mengubah/menghapus baris tabungan langsung lewat PostgREST API (yang dapat membuat `transactions` dan `categories.saved_amount` tidak sinkron).
- **Remediasi Disiapkan:** Trigger `trg_guard_goal_transaction` (`SECURITY INVOKER`, `SET search_path = ''`) menolak `DELETE` dan `UPDATE` field finansial langsung pada baris tabungan kecuali dalam RPC terotorisasi yang menyetel GUC lokal transaksi `zheabraa.allow_goal_mutation = 'on'`.

### SEC-03 — `zheabraa_restore_backup` Belum Memvalidasi Bentuk Array JSON Secara Eksplisit
- **Severity:** MEDIUM
- **Status:** **PENDING** (Migrasi SQL lokal telah dibuat; belum diterapkan ke produksi)
- **File:** `supabase/migration-audit-hardening.sql`
- **Remediasi Disiapkan:** Validasi `jsonb_typeof` pada objek root dan 6 array koleksi (`wallets`, `months`, `categories`, `transactions`, `templates`, `budgetTemplates`) + `coalesce(..., '[]'::jsonb)`.

### SEC-04 — `resetAll` di Supabase Melakukan 6 Operasi `DELETE` Terpisah (Tidak Atomik)
- **Severity:** MEDIUM
- **Status:** **PENDING** (RPC SQL `zheabraa_reset_all()` disiapkan di `supabase/migration-audit-hardening.sql`)
- **File:** `src/store/backends/supabase.js`, `supabase/migration-audit-hardening.sql`
- **Dampak:** Jika koneksi terputus di tengah `resetAll`, sebagian tabel terhapus sementara tabel lain masih tersisa.
- **Remediasi Disiapkan:** RPC `public.zheabraa_reset_all()` (`SECURITY INVOKER`, `SET search_path = ''`, di-revoke dari `PUBLIC`/`anon`, hanya `authenticated`) yang menghapus semua 6 tabel milik `auth.uid()` dalam satu transaksi PostgreSQL. Setelah migrasi diterapkan ke produksi, frontend `supabase.js` dapat diarahkan memanggil RPC ini.

### SEC-05 — Cache Offline `localStorage` Tidak Terenkripsi
- **Severity:** LOW / INFORMATIONAL
- **Status:** **PASS (Documented Risk)**
- **File:** `src/store/DataContext.jsx`, `src/store/backends/supabase.js`
- **Analisis:** Cache offline `gmm_cache_<uid>` bersifat *account-scoped* dan dihapus saat `signOut()` bersama `gmm:notification*`. Namun data di `localStorage` tersimpan dalam bentuk plaintext JSON dan dapat dibaca oleh siapa pun yang memiliki akses fisik ke browser yang sudah login. Sesuai desain aplikasi pribadi (sudah didokumentasikan di `README.md`).

### SEC-06 — `public/sitemap.xml` Masih Mencantumkan URL Saat Mode Privat Aktif
- **Severity:** LOW / INFORMATIONAL
- **Status:** **PENDING**
- **File:** `public/sitemap.xml`, `public/robots.txt`
- **Analisis:** `robots.txt` sudah memblokir seluruh crawler (`Disallow: /`) dan `<meta name="robots" content="noindex, nofollow">` aktif di produksi (terverifikasi). Sitemap masih memuat `/`, `/privasi`, `/syarat`. Tidak membocorkan data pengguna, tetapi sebaiknya diselaraskan bila mode privat bersifat permanen.

## Verifikasi Kontrol Keamanan Eksisting

| Kontrol | Status | Bukti |
| :--- | :---: | :--- |
| Mode Privat Frontend (`/` dan `/register` -> `/login`) | **PASS** | Terverifikasi di `test/private-mode.test.jsx` dan live smoke check di `https://zheabraa.vercel.app` |
| RLS Aktif di 6 Tabel Publik | **VERIFIED (Static SQL)** | `SETUP-FULL.sql`, `migration-financial-integrity.sql`, `preflight-financial-integrity.sql` (verifikasi runtime DB produksi butuh SQL Editor) |
| Cross-Month & Transfer RLS `WITH CHECK` | **VERIFIED (Static SQL)** | `migration-financial-integrity.sql` baris 39-64 memvalidasi `auth.uid()`, `month_id`, `category_id`, `wallet_id`, `to_wallet_id`, dan `wallet_id <> to_wallet_id` |
| RPC `SECURITY INVOKER` + `search_path = ''` + Revoke `PUBLIC`/`anon` | **VERIFIED (Static SQL)** | Seluruh RPC finansial di `migration-financial-integrity.sql` & `migration-virtual-savings.sql` |
| XSS / `dangerouslySetInnerHTML` | **PASS** | React auto-escaping; tidak ada `dangerouslySetInnerHTML` atau `innerHTML` pada komponen React |
| CSV Formula Injection | **PASS** | `sanitizeCSVCell()` di `src/lib/csv.js` menetralkan `=`, `+`, `-`, `@`, `\t`, `\r` |
| PWA / Cross-Account Isolation | **PASS** | `signOut()` membersihkan `gmm_cache_*` & `gmm:notification*`; `DataContext` meng-gate state dengan `dataUid === user?.uid` |

## Pernyataan Kejujuran

Tidak ada sistem yang dapat diklaim 100% aman atau bebas bug. Status `VERIFIED (Static SQL)` menandakan inspeksi kode migrasi; isolasi RLS antar dua akun terautentikasi secara langsung di PostgreSQL 17.11 produksi belum diuji pada audit ini.
