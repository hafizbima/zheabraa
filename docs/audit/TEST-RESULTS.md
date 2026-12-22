# TEST-RESULTS — Bukti Eksekusi Pengujian Otomatis

- **Tanggal:** 2026-12-22
- **Commit Dasar:** `edb44ef` (+ perubahan lokal belum di-commit)

## Ringkasan Hasil Final

| Pemeriksaan | Perintah | Exit Code | Hasil Aktual |
| :--- | :--- | :---: | :--- |
| Automated Tests (Run 1) | `npm test` | `0` | **18 file passed, 114 tests passed** (0 failed, 0 skipped) |
| Automated Tests (Run 2 — Flakiness Check) | `npm test` | `0` | **18 file passed, 114 tests passed** (`31.23s`, 0 failed, 0 flaky) |
| iOS Widget Parity & Runtime Mock | `node Zheabraa-iOS-Widget/test-widget.mjs src/lib/calc.js` | `0` | `PASS: calculation parity, totals, refunds, goals, planned bills, 6 widget families, demo, privacy, no setup, expiry, invalid token.` |
| Production Build + PWA | `npm run build` | `0` | 941 modul, `11.33s`, PWA precache 29 entries (`1742.06 KiB`) |
| Whitespace / Diff Check | `git diff --check` | `0` | Bersih (hanya peringatan normalisasi LF/CRLF Git Windows) |
| Widget ZIP SHA256 Check | PowerShell `Get-FileHash` vs `ZipFile` | `0` | 5/5 file identik byte-for-byte |
| Public Production Smoke Check | Browser read-only (`https://zheabraa.vercel.app`) | — | PASS pada desktop `1280×800`, `/register` redirect, mobile `390×844`, dan `/manifest.webmanifest` |

## Cakupan Test Baru yang Ditambahkan

1. **`test/financial-invariants.test.js`** (6 tests):
   - Reproduksi penuh skenario PENDING Bagian 7 (`2026-12` -> `2027-01` rollover -> tarik campuran Rp9.000 [Rp2.000 fisik + Rp7.000 virtual terbawa] -> tarik tambahan Rp3.000 dari budget bulan ini) dengan verifikasi konservasi `monthLeftTotal === sum(wallets) + sum(physicalSavings) === Rp97.000` di setiap langkah.
   - *Property-based test* deterministik (Mulberry32, 60 seed × 3 bulan × 12 operasi acak termasuk batas tahun Des->Jan dan tahun kabisat Feb 2028) yang memverifikasi konservasi kekayaan setelah **setiap mutasi** dan rollover.
   - Regresi `formatNumberInput` / `toInt` untuk saldo awal negatif & tanda minus berlebih.
   - Regresi `rolloverCategories` untuk kategori legacy tanpa `key` dan pelestarian `goalAmount` / `goalDeadline`.
   - Regresi `backup.validateBackup` untuk `fromSavedAmount`, `dayOfMonth`, dan `type` template berulang.
   - Regresi `recurringTransactions` untuk melewati transfer tidak valid (`toWalletId` kosong atau sama dengan `walletId`).

2. **`test/audit-regression.test.jsx`** (5 tests):
   - `WalletManager`: saldo awal berformat & negatif (`Rp 1.250.000`, `Rp -50.000`), `Sesuaikan Saldo` menyimpan integer tepat (`1250000`), dan reorder mengaktifkan `Simpan Perubahan (1)`.
   - `Header`: `Pulihkan Backup` tidak lagi melempar `ReferenceError: setBusy is not defined`.
   - `Report` & `CategoryManager`: pocket tabungan tanpa `goalAmount` muncul di laporan dan kolom `terkumpul` menampilkan `goalSaved` aktual (`Rp 17.000`).
   - `Stats`: agregasi kategori lintas bulan menggunakan `key` stabil dan kenaikan `Pemasukan` berwarna `text-teal-600`.
   - `TransactionList`: filter `Tabungan` menangkap deskripsi kustom dan pencarian global meresolusi nama kategori dari bulan asal transaksi.

3. **`Zheabraa-iOS-Widget/test-widget.mjs`** (+2 assertion parity):
   - Parity `savingOverspend` (`total = 98000`) dan `savingRefund` (`total = 113000`) terhadap `src/lib/calc.js`.

## Warning Non-Fatal yang Diamati (Backlog `TD-10`)

- `stderr` menampilkan warning `jsdom` dari Recharts (`width(0) and height(0) of chart should be greater than 0`) dan `window.scrollTo` pada `test/app.test.jsx` / `test/private-mode.test.jsx`. Tidak menggagalkan test maupun build produksi.

## Ruang Lingkup Belum Diuji (`NOT TESTED` / `BLOCKED`)

- Uji integrasi PostgreSQL staging (`supabase/test-financial-integrity.sql`, `supabase/test-virtual-savings.sql`) — `BLOCKED` (hanya ada 1 database produksi Free Plan; tanpa PostgreSQL/Docker lokal).
- Uji restore fisik backup `pg_dump` ke database kosong — `NOT TESTED`.
- Uji visual & eksekusi Scriptable pada perangkat iPhone fisik — `NOT TESTED`.
- Smoke test halaman terautentikasi & penarikan Januari 2027 langsung pada akun QA produksi — `PENDING / BLOCKED` (memerlukan kredensial QA fiktif, izin deploy, dan pembatasan bulan kalender berjalan).
