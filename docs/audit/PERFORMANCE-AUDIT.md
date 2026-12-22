# PERFORMANCE-AUDIT — Audit Performa Frontend & Database

- **Tanggal:** 2026-12-22

## Perbandingan Ukuran Bundle (Baseline vs Post-Fix)

| Asset | Baseline Raw / Gzip | Post-Fix Raw / Gzip | Delta |
| :--- | ---: | ---: | ---: |
| `vendor-charts` | 411.00 kB / 110.77 kB | 411.00 kB / 110.77 kB | 0 |
| `index` | 264.41 kB / 63.91 kB | 265.76 kB / 64.32 kB | +1.35 kB (+0.41 kB gz) |
| `vendor-supabase` | 219.36 kB / 57.22 kB | 219.36 kB / 57.22 kB | 0 |
| `vendor-react` | 141.96 kB / 45.49 kB | 141.96 kB / 45.49 kB | 0 |
| `SavingsView` (lazy) | 23.79 kB / 5.15 kB | 23.79 kB / 5.15 kB | 0 |
| `Stats` (lazy) | 23.30 kB / 6.68 kB | 23.45 kB / 6.73 kB | +0.15 kB |
| `WalletManager` (lazy) | 12.11 kB / 3.91 kB | 12.12 kB / 3.90 kB | +0.01 kB |
| `CategoryManager` (lazy) | 10.48 kB / 3.51 kB | 10.40 kB / 3.47 kB | -0.08 kB |
| `RecurringManager` (lazy) | 10.33 kB / 3.16 kB | 10.88 kB / 3.31 kB | +0.55 kB |
| `Report` (lazy) | 8.06 kB / 1.96 kB | 8.06 kB / 1.97 kB | 0 |
| `index.css` | 63.31 kB / 10.74 kB | 63.31 kB / 10.74 kB | 0 |
| PWA Precache | 29 entries (`1740.07 KiB`) | 29 entries (`1742.06 KiB`) | +1.99 KiB |

## Temuan & Perbaikan Performa

| ID | Area | Severity | Status | Keterangan |
| :--- | :--- | :---: | :---: | :--- |
| PERF-01 | `DataContext.jsx` timer leak | LOW | **FIXED** | `notify._t` diganti `useRef` + cleanup `clearTimeout` pada unmount |
| PERF-02 | `transactions` SQL indexes | MEDIUM | **PENDING** | 4 index komposit/partial ditambahkan di `supabase/migration-audit-hardening.sql` |
| PERF-03 | `vendor-charts` (`411 kB` raw / `110.77 kB` gz) | LOW | **PASS** | Sudah terisolasi di chunk terpisah dan hanya dimuat saat membuka tab `Statistik` (lazy load) |
| PERF-04 | `TransactionList` DOM pagination | LOW | **PASS** | Sudah memakai *incremental rendering* (`visibleCount = 30` + `IntersectionObserver`) |
| PERF-05 | Re-render Context (`DataContext`/`MonthContext`) | LOW | **PASS (Monitored)** | Seluruh value dimemoisasi dengan `useMemo`; tidak dilakukan *premature splitting* tanpa bukti bottleneck runtime |
