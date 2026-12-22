# DEPLOYMENT-CHECKLIST — Panduan Rilis & Rollback

- **Tanggal:** 2026-12-22
- **Status:** Menunggu persetujuan Commander untuk commit/push dan (opsional) eksekusi migrasi SQL hardening di produksi.

## 1. Sebelum Deploy Frontend (Wajib)

- [ ] Review `git diff` dan pastikan tidak ada file rahasia atau data pribadi.
- [ ] Pastikan `npm test` (2x run berurutan), `npm run build`, `node Zheabraa-iOS-Widget/test-widget.mjs src/lib/calc.js`, dan `git diff --check` seluruhnya exit code `0`.
- [ ] Verifikasi variabel lingkungan di Vercel:
  - `VITE_SUPABASE_URL` terisi
  - `VITE_SUPABASE_ANON_KEY` (anon/publishable key, **bukan** `service_role`)
  - `VITE_BACKEND=supabase`
  - `VITE_PRIVATE_MODE=true`
- [ ] Pastikan **Signups** dinonaktifkan di Supabase Auth Dashboard.

## 2. Opsional: Menerapkan `supabase/migration-audit-hardening.sql` (Database Produksi)

*Hanya jalankan saat jendela perawatan sepi (tidak ada write aktif) setelah persetujuan Commander:*

1. Buat backup terverifikasi via `scripts/backup-supabase.ps1` (atau fallback CSV via `supabase/export-financial-integrity-data.sql` + `scripts/verify-supabase-export.ps1`).
2. Jalankan `supabase/preflight-audit-hardening.sql` (read-only). Hentikan jika ada `BLOCKER` atau selidiki setiap `REVIEW`.
3. Jalankan `supabase/migration-audit-hardening.sql` di SQL Editor.
4. Jalankan `supabase/postflight-audit-hardening.sql` (read-only). Pastikan semua baris berstatus `PASS`.
5. Setelah preflight bersih dan `postflight` hijau, opsional jalankan `ALTER TABLE ... VALIDATE CONSTRAINT ...` untuk ketiga constraint `NOT VALID`.

## 3. Verifikasi Pasca-Deploy (Smoke Test Akun QA Fiktif)

- [ ] Konfirmasi `/` dan `/register` tetap redirect ke `/login`.
- [ ] Login ke akun QA fiktif; pastikan cache PWA memuat versi build terbaru.
- [ ] Uji ubah `openingBalance` dan `Sesuaikan Saldo` di `Kelola Dompet` (memverifikasi `FIN-01`).
- [ ] Uji reorder dompet & kategori -> tombol `Simpan Perubahan` aktif dan menyimpan.
- [ ] Uji filter `Tabungan` dan pencarian global di `Riwayat` (memverifikasi `FIN-04`).
- [ ] Uji tampilan `Laporan` dan `Statistik` (memverifikasi warna diff positif `Pemasukan`/`Sisa` berwarna teal).
- [ ] Uji import backup JSON yang tidak valid -> muncul toast error tanpa crash (`ReferenceError: setBusy`).
- [ ] Perbarui `Zheabraa-Widget.js` di Scriptable iOS dari `Zheabraa-iOS-Widget.zip` (hanya jika ingin menyamakan logika residual overspend/refund tabungan).

## 4. Prosedur Rollback

- **Frontend (Vercel):** Gunakan fitur *Instant Rollback* di Vercel Dashboard ke deployment `edb44ef`, atau `git revert <commit-hash>` lalu push.
- **Database (`migration-audit-hardening.sql`):** Seluruh perubahan bersifat *additive* (`CREATE INDEX IF NOT EXISTS`, `NOT VALID` constraint, trigger baru, RPC baru). Jika perlu di-rollback:
  ```sql
  drop trigger if exists trg_guard_goal_transaction on public.transactions;
  drop function if exists public.zheabraa_guard_goal_transaction();
  drop function if exists public.zheabraa_reset_all();
  alter table public.categories drop constraint if exists categories_amounts_non_negative;
  alter table public.transactions drop constraint if exists transactions_amount_non_negative;
  alter table public.transactions drop constraint if exists transactions_type_valid;
  drop index if exists public.idx_transactions_wallet;
  drop index if exists public.idx_transactions_to_wallet;
  drop index if exists public.idx_transactions_month_category;
  drop index if exists public.idx_transactions_month_goal;
  ```
  (Kembalikan fungsi `zheabraa_restore_backup` ke versi `supabase/migration-virtual-savings.sql` jika diperlukan.)
