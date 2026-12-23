# CHANGELOG — Perubahan Audit Zheabraa

## 2026-12-23 (Post-Deploy Polish & Audit Sync)

- **`src/components/Login.jsx` (`UX-NEW-01`)**: Tombol `"Tampilkan password"` diperbesar ke `h-11 w-11` (`44×44` px) dengan input `pr-12`, dan tombol `"Lupa password?"` diberi `inline-flex min-h-[44px] items-center justify-center px-3`.
- **`public/sitemap.xml` (`SEC-06`)**: Dikosongkan menjadi `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" />` agar tetap valid untuk PWA precache tanpa mengiklankan rute publik di mode privat.
- **`test/app.test.jsx`, `test/private-mode.test.jsx` (`TD-10`)**: Membersihkan warning stderr jsdom dari `Recharts` dan `window.scrollTo`.
- **`docs/audit/*.md`**: Disinkronkan dengan hasil smoke test produksi `6b1ecd6` (PASS), konfirmasi widget iPhone fisik terhubung, serta status `UX-NEW-01`, `SEC-06`, dan `TD-10`.

## 2026-12-22 (Audit Utama — Commit `6b1ecd6`)

## Diubah (Source Fixes)

- **`src/lib/money.js`**: Dukungan `{ allowNegative: true }` pada `formatNumberInput()` dan sanitasi tanda minus tunggal di awal string pada `toInt()`.
- **`src/components/WalletManager.jsx`**: Konversi `toInt(d.openingBalance)` di seluruh perhitungan saldo dan `ADJUST`, dukungan saldo awal negatif, perbaikan `dirtyCount` agar mendeteksi `orderDirty`, dan perbaikan flag lokal `completed` di `saveAll()`.
- **`src/components/Header.jsx`**: Menambahkan state `restoring` untuk menggantikan pemanggilan `setBusy` yang tidak terdefinisi pada flow "Pulihkan Backup".
- **`src/lib/calc.js`**: Menambahkan `savingCategoryOrdinaryResidual()` dan memasukkannya ke `monthLeftTotal()` serta `carryOverAmount()` agar overspend/refund biasa pada pocket tabungan tetap menjaga konservasi kekayaan.
- **`Zheabraa-iOS-Widget/Zheabraa-Widget.js`**: Menyelaraskan `savingCategoryOrdinaryResidual()` dengan `src/lib/calc.js`.
- **`Zheabraa-iOS-Widget.zip`**: Di-rebuild dari folder sumber dan diverifikasi SHA256 5/5 cocok.
- **`src/components/TransactionForm.jsx`**: Menggunakan `isSavingCategory()` dan `categoryLeft()` untuk pengeluaran biasa pada pocket tabungan, memperjelas teks panduan UI, menghapus `onClick` redundan pada tombol submit, dan menambahkan `submittingRef`.
- **`src/lib/rollover.js`**: Normalisasi `key` memakai `slugify(c?.name || '')` dan pelestarian `goalAmount`/`goalDeadline` dari kategori sebelumnya saat memakai template.
- **`src/store/MonthContext.jsx`**: `startNewMonth` menggunakan `activeMonthId`, `saveBudgetTemplate` menyimpan `pocketType` & `walletId`, dan `addCategory` menghormati `data.virtualSavedAmount`.
- **`src/components/Report.jsx`**: Menggunakan `isSavingCategory(c)` agar pocket tabungan tanpa `goalAmount` ikut terhitung dan ditampilkan.
- **`src/components/Stats.jsx`**: Agregasi kategori lintas bulan memakai key stabil (`cat.key || cat.name || cat.id`) dan warna indikator perbandingan memakai `higherIsBetter`.
- **`src/components/CategoryManager.jsx`**: Menampilkan `goalSaved(cat, txs).saved` di kolom `terkumpul`, memperbaiki `dirtyCount` (`orderDirty`), dan flag lokal di `saveAll()`.
- **`src/components/TransactionList.jsx`**: Filter `Tabungan` memakai `isGoalDeposit`/`isGoalWithdraw`, pencarian global memakai kategori bulan asal transaksi, dan import CSV menolak transfer dengan dompet tidak valid/sama.
- **`src/lib/backup.js`**: Validasi ketat `fromSavedAmount`, `dayOfMonth` (`1..31`), dan `type` template berulang di `validateBackup()`.
- **`src/lib/recurring.js`**: Melewati pembuatan transaksi transfer berulang jika dompet kosong atau identik.
- **`src/components/RecurringManager.jsx`**: Clamp `dayOfMonth` ke `1..28` dan validasi inline untuk dompet asal/tujuan transfer.
- **`src/store/backends/local.js`**: Menghapus baris duplikat `store.budgetTemplates = migrated.budgetTemplates`.
- **`src/store/backends/supabase.js`**: Menambahkan guard `_attempt` pada rekursi `loadAll()`.
- **`src/store/DataContext.jsx`**: Mengganti `notify._t` dengan `useRef` + cleanup timer saat unmount.
- **`src/components/TransferForm.jsx`, `ReallocateForm.jsx`, `AddPocketModal.jsx`**: Menghapus `onClick` redundan pada tombol `type="submit"` dan menambahkan `submittingRef`.
- **`vercel.json`**: Menambahkan header `Strict-Transport-Security: max-age=63072000; includeSubDomains`.

## Ditambahkan (Pengujian, SQL Hardening Lokal & Dokumentasi)

- **`test/financial-invariants.test.js`**: 6 test termasuk reproduksi penuh skenario PENDING Bagian 7 & 60 skenario *property-based* konservasi kekayaan.
- **`test/audit-regression.test.jsx`**: 5 component regression tests.
- **`Zheabraa-iOS-Widget/test-widget.mjs`**: 2 skenario parity tambahan (`savingOverspend`, `savingRefund`).
- **`supabase/preflight-audit-hardening.sql`**, **`supabase/migration-audit-hardening.sql`**, **`supabase/postflight-audit-hardening.sql`**: Migrasi additive lokal (belum dijalankan di produksi).
- **`docs/audit/*.md`**: 13 dokumen audit lengkap.
