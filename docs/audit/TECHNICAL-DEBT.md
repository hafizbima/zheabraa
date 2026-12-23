# TECHNICAL-DEBT — Audit Arsitektur & Technical Debt

- **Tanggal:** 2026-12-22

## Item yang Telah Diselesaikan

| ID | Severity | Status | File | Deskripsi |
| :--- | :---: | :---: | :--- | :--- |
| TD-01 | HIGH | **FIXED** | `src/components/Header.jsx` | `ReferenceError: setBusy is not defined` pada flow "Pulihkan Backup" -> state `restoring` terpisah ditambahkan |
| TD-02 | MEDIUM | **FIXED** | `src/store/backends/local.js` | Baris duplikat `store.budgetTemplates = migrated.budgetTemplates` di `restoreAll()` dihapus |
| TD-03 | MEDIUM | **FIXED** | `src/store/backends/supabase.js` | Rekursi tanpa batas pada `loadAll()` jika `ensureSeeded()` gagal membuat wallet/month -> ditambah guard `_attempt` |
| TD-04 | MEDIUM | **FIXED** | `src/components/WalletManager.jsx`, `src/components/CategoryManager.jsx` | Bug closure basi `if (saveStatus === 'saving')` di dalam blok `finally` dan `dirtyCount` yang mengabaikan `orderDirty` diperbaiki |
| TD-05 | LOW | **FIXED** | `src/store/DataContext.jsx` | Timer global `notify._t` yang menempel pada fungsi diganti `useRef` dengan cleanup unmount |
| TD-06 | LOW | **FIXED** | `src/components/TransactionForm.jsx`, `TransferForm.jsx`, `ReallocateForm.jsx`, `AddPocketModal.jsx` | Menghapus `onClick` redundan pada tombol `type="submit"` dan menambahkan `submittingRef` sinkron |

## Backlog Teknis Terdokumentasi (Belum Diubah agar Perubahan Tetap Minimal)

| ID | Severity | Status | File | Catatan |
| :--- | :---: | :---: | :--- | :--- |
| TD-07 | LOW | **PENDING** | `src/components/Dashboard.jsx` (916 baris) | Komponen utama relatif besar; sudah sempat dipecah sebagian (`DashboardWallets`, `DashboardRecurring`). Pemecahan lanjutan bersifat opsional bila fitur bertambah. |
| TD-08 | LOW | **PENDING** | `src/lib/calc.js` vs `Zheabraa-iOS-Widget/Zheabraa-Widget.js` | Helper kalkulasi disalin ke file widget standalone karena keterbatasan Scriptable iOS (single-file). Parity dijamin oleh `test-widget.mjs`. |
| TD-09 | LOW | **PENDING** | `src/components/TransactionList.jsx` | Import CSV melakukan request `addTransaction` satu per baris; dapat di-batch untuk file CSV besar (>100 baris). |
| TD-10 | LOW | **FIXED** | `test/app.test.jsx`, `test/private-mode.test.jsx` | Warning stderr jsdom dari `Recharts` dan `window.scrollTo` dibersihkan melalui mock komponen `recharts` di `test/app.test.jsx` dan `window.scrollTo = vi.fn()` di `test/private-mode.test.jsx`. |
