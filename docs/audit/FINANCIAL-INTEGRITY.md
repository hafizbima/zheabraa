# FINANCIAL-INTEGRITY — Audit Integritas Finansial Zheabraa

- **Tanggal:** 2026-12-22
- **Prinsip Utama:** Kekayaan total (`totalWealth = sum(walletBalances) + sum(physicalSavings)`) **wajib konservatif** terhadap alokasi, re-alokasi, transfer antar dompet, setor fisik, tarik fisik/virtual, dan rollover antar bulan.

## Validasi Skenario PENDING Bagian 7 (Desember 2026 -> Januari 2027)

Diperiksa secara terisolasi di `test/financial-invariants.test.js` menggunakan backend lokal yang mencerminkan aturan `zheabraa_save_goal` dan `rolloverCategories`:

| Tahap | Wallet Operasional | Tabungan Fisik | Virtual Akumulasi | Budget Bulan Ini | Total Progres Tabungan | Uang Bebas | Carry-Over | Total Kekayaan (`monthLeftTotal`) | Status |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :---: |
| Des 2026 (setelah setor fisik Rp2.000 & belanja Transport Rp3.000) | Rp95.000 | Rp2.000 | Rp0 | Rp7.000 | Rp9.000 | Rp76.000 | Rp88.000 | Rp97.000 | **PASS** |
| Jan 2027 (setelah rollover) | Rp95.000 | Rp2.000 | Rp7.000 | Rp7.000 | Rp16.000 | Rp66.000 | Rp88.000 | Rp97.000 | **PASS** |
| Jan 2027 (eksekusi tarik Rp9.000: Rp2.000 fisik + Rp7.000 virtual terbawa) | Rp97.000 | Rp0 | Rp0 | Rp7.000 | Rp7.000 | Rp75.000 | — | Rp97.000 | **PASS** |
| Jan 2027 (eksekusi tarik tambahan Rp3.000 dari budget bulan ini) | Rp97.000 | Rp0 | Rp0 | Rp4.000 | Rp4.000 | Rp78.000 | — | Rp97.000 | **PASS** |

*Catatan jujur:* Eksekusi transaksi penarikan Januari 2027 langsung pada database produksi **tetap PENDING** karena aplikasi membatasi transaksi tabungan pada bulan kalender berjalan dan tidak boleh memanipulasi jam sistem atau melewati pembatasan produksi.

## Daftar Temuan Finansial

### FIN-01 — Korupsinya `openingBalance` & `Sesuaikan Saldo` di `WalletManager`
- **Severity:** CRITICAL
- **Status:** **FIXED & VERIFIED**
- **File:** `src/components/WalletManager.jsx`, `src/lib/money.js`
- **Reproduksi:** Buka Kelola Dompet dengan `openingBalance = 1000000`. State `drafts[w.id].openingBalance` menyimpan string berformat `"1.000.000"`. Nilai string itu langsung dikirim ke `walletBalance()` dan `singleWalletBalance()`, menyebabkan konkatenasi string (`"1.000.000" + 250000`) dan angka saldo/adjust salah besar. Selain itu `formatNumberInput()` menghapus tanda minus untuk saldo awal negatif, dan `dirtyCount` mengabaikan perubahan urutan (*reorder*) karena `savedOrderIds` awalnya `null`.
- **Expected:** Kalkulasi saldo dan penyesuaian menggunakan integer bersih; saldo awal negatif didukung; perubahan urutan mengaktifkan tombol `Simpan Perubahan`.
- **Actual (sebelum fix):** String terformat masuk ke operator `+` di `calc.js`, `dirty` selalu true/salah tipe, saldo awal negatif terbalik jadi positif, tombol simpan tetap nonaktif saat reorder.
- **Root Cause:** Tidak ada konversi `toInt(d.openingBalance)` sebelum diteruskan ke fungsi kalkulasi dan penyimpanan `ADJUST`.
- **Remediasi:** Tambahkan opsi `{ allowNegative: true }` di `formatNumberInput()`, perketat `toInt()` agar hanya mempertahankan minus di awal, konversi semua pembacaan `d.openingBalance` dengan `toInt()`, perbaiki `dirtyCount` memakai `orderDirty`, dan perbaiki flag lokal di `saveAll()`.
- **Test Evidence:** `test/financial-invariants.test.js` (helper `money.js`), `test/audit-regression.test.jsx` (`WalletManager`).

### FIN-02 — Pelanggaran Konservasi Kekayaan saat Pengeluaran/Refund Biasa pada Pocket Tabungan
- **Severity:** CRITICAL
- **Status:** **FIXED**
- **File:** `src/lib/calc.js`, `Zheabraa-iOS-Widget/Zheabraa-Widget.js`, `src/components/TransactionForm.jsx`
- **Reproduksi:** Buat pocket tabungan dengan `budgetAmount: 7000`, `savedAmount: 10000`, lalu catat pengeluaran biasa (`goalType == null`) sebesar `12000` atau refund biasa sebesar `3000`.
- **Expected:** Selisih `used > budget` (-5.000) atau `used < 0` (+3.000) tercermin pada `monthLeftTotal` dan `carryOverAmount` sehingga kekayaan tetap sama dengan `sum(wallets) + sum(physicalSavings)`.
- **Actual (sebelum fix):** `goalSaved()` melakukan clamp `Math.max(0, budget - Math.max(0, used))`, sementara `monthLeftTotal()` dan `carryOverAmount()` mengecualikan pocket tabungan sepenuhnya, sehingga selisih overspend/refund lenyap dari kekayaan total. `TransactionForm` juga menampilkan `goalSaved` (termasuk tabungan tersimpan) sebagai sisa budget untuk pengeluaran biasa.
- **Root Cause:** Tidak ada komponen residual untuk selisih `(budget - used) - clampedBudgetSaved` pada kategori tabungan.
- **Remediasi:** Tambahkan helper murni `savingCategoryOrdinaryResidual(category, transactions)` di `src/lib/calc.js` dan mirror identik di `Zheabraa-iOS-Widget/Zheabraa-Widget.js`. Di `TransactionForm.jsx`, gunakan `isSavingCategory()` dan `categoryLeft()` dengan penjelasan eksplisit agar pengguna memakai menu Tabungan untuk saldo tersimpan.
- **Test Evidence:** 60 skenario *seeded property-based* (`test/financial-invariants.test.js`) dan tes parity baru di `Zheabraa-iOS-Widget/test-widget.mjs` — seluruhnya **PASS**.

### FIN-03 — Inkonsistensi Rollover & Template Budget
- **Severity:** HIGH
- **Status:** **FIXED**
- **File:** `src/lib/rollover.js`, `src/store/MonthContext.jsx`
- **Reproduksi:** Lakukan rollover dengan template budget terhadap kategori lama tanpa `key`, atau kategori tabungan dengan `goalAmount` / `goalDeadline`, atau simpan template budget untuk pocket tabungan.
- **Expected:** Kategori lama cocok dengan slug template tanpa duplikasi; `goalAmount`, `goalDeadline`, `pocketType`, dan `walletId` terjaga; `startNewMonth` selalu memakai `activeMonthId`.
- **Actual (sebelum fix):** `key(c)` hanya memakai `c.key || c.name` (case/spacing mismatch membuat kategori duplikat), `goalAmount`/`goalDeadline` hilang bila template kosong, `saveBudgetTemplate` membuang `pocketType`/`walletId`, `startNewMonth` membaca `currentMonthId` alih-alih `activeMonthId`, dan `addCategory` mengabaikan `data.virtualSavedAmount`.
- **Root Cause:** Normalisasi key dan propagasi metadata kategori tidak lengkap.
- **Remediasi:** Perbarui `key = c => c?.key || slugify(c?.name || '')`, pertahankan `goalAmount`/`goalDeadline`, perbarui `startNewMonth` memakai `activeMonthId`, simpan `pocketType`/`walletId` di `saveBudgetTemplate`, dan hormati `data.virtualSavedAmount` bila disediakan di `addCategory`.
- **Test Evidence:** `test/financial-invariants.test.js` dan `test/rollover.test.js`.

### FIN-04 — Inkonsistensi Laporan, Statistik, Daftar Kategori, & Riwayat Transaksi
- **Severity:** HIGH
- **Status:** **FIXED**
- **File:** `src/components/Report.jsx`, `src/components/Stats.jsx`, `src/components/CategoryManager.jsx`, `src/components/TransactionList.jsx`
- **Ringkasan Masalah & Perbaikan:**
  1. `Report.jsx`: Filter `c.goalAmount > 0` melewatkan pocket tabungan tanpa target nominal -> diganti `isSavingCategory(c)`.
  2. `Stats.jsx`: Agregasi `catMap` menggunakan `cat.id` sehingga duplikat lintas bulan setelah rollover -> diganti `cat.key || cat.name || cat.id`. Warna selisih `Pemasukan` dan `Sisa` terbalik (kenaikan tampil merah!) -> ditambah flag `higherIsBetter`.
  3. `CategoryManager.jsx`: Kolom "terkumpul" menampilkan `d.savedAmount || 0` (selalu `Rp 0` karena draft tidak memuat `savedAmount`) -> diganti `goalSaved(cat, txs).saved`. `dirtyCount` dan `finally` pada `saveAll()` juga diperbaiki.
  4. `TransactionList.jsx`: Filter `Tabungan` hanya cek prefix `"Menabung ke "` -> diganti `isGoalDeposit(t) || isGoalWithdraw(t)`. Pencarian global mengambil nama/warna kategori dari bulan aktif, bukan bulan transaksi -> kini memakai `months[mId]?.categories`. Import CSV kini menolak baris `transfer` jika dompet asal/tujuan tidak ditemukan atau sama.

### FIN-05 — Validasi Backup, Recurring Transfer & Double-Submit Form
- **Severity:** MEDIUM
- **Status:** **FIXED**
- **File:** `src/lib/backup.js`, `src/lib/recurring.js`, `src/components/RecurringManager.jsx`, `src/components/TransactionForm.jsx`, `src/components/TransferForm.jsx`, `src/components/ReallocateForm.jsx`, `src/components/AddPocketModal.jsx`
- **Remediasi:**
  - `validateBackup()` kini memvalidasi `fromSavedAmount` secara eksplisit serta `dayOfMonth` (`1..31`) dan `type` template berulang.
  - `recurringTransactions()` melewati transfer tidak valid (`!walletId || !toWalletId || walletId === toWalletId`).
  - `RecurringManager.jsx` meng-clamp `dayOfMonth` ke `1..28` dan menolak pembuatan/edit transfer dengan dompet sama/kosong.
  - Seluruh form transaksi (`TransactionForm`, `TransferForm`, `ReallocateForm`, `AddPocketModal`) menghapus `onClick={submit}` ganda pada tombol `type="submit"` dan menambahkan guard sinkron `submittingRef`.

## Keterbatasan yang Masih Ada

- Pengujian integrasi SQL PostgreSQL sesungguhnya (`supabase/test-financial-integrity.sql` dan `supabase/test-virtual-savings.sql`) belum dijalankan karena tidak ada staging DB terpisah dan eksekusi dilarang pada database produksi tunggal.
- Pembatasan mutasi transaksi tabungan di sisi server (`trg_guard_goal_transaction`) baru berupa file migrasi lokal (`supabase/migration-audit-hardening.sql`) dan belum diterapkan di produksi.
