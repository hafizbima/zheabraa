# BASELINE-REPORT — Kondisi Awal Repositori Zheabraa

- **Tanggal:** 2026-12-22
- **Status Working Tree Awal:** Bersih (`git status --short` kosong)
- **Total Commit:** 79

## Riwayat Commit Terkini (Verifikasi Git)

| Hash | Pesan Commit |
| :--- | :--- |
| `edb44ef` | `fix: preserve savings rollover during month navigation` |
| `213a078` | `fix: separate virtual savings rollover from physical funds` |
| `78ff550` | `fix: reconcile savings withdrawal wallet credits` |
| `56598cc` | `feat: harden Zheabraa privacy and financial integrity` |
| `0a8f7fc` | `feat(savings): integrasikan pilihan pocket tersedia pada fitur menabung` |

## Arsitektur & Aliran Data

- **Frontend:** React 18.3, Vite 5.4, Tailwind CSS 3.4, Recharts 2.13, `vite-plugin-pwa` 1.3.
- **State Management:** `AuthContext` -> `DataContext` (snapshot user-scoped + cache `localStorage` `gmm_cache_<uid>` untuk fallback offline read-only) -> `MonthContext` (mutasi optimistik + `refresh()`).
- **Backend Abstraction:** `src/store/backend.js` memilih `src/store/backends/supabase.js` (default produksi) atau `src/store/backends/local.js` (demo lokal saja; dilarang saat `privateMode=true`).
- **Database:** Supabase PostgreSQL 17.11 (6 tabel utama: `wallets`, `months`, `categories`, `transactions`, `recurring_templates`, `budget_templates`) + skema privat widget `zheabraa_widget_private.tokens`.
- **RPC Finansial:** `zheabraa_save_goal`, `zheabraa_create_month`, `zheabraa_reallocate_budget`, `zheabraa_restore_backup` (`SECURITY INVOKER`, `SET search_path = ''`).
- **Widget iOS:** `Zheabraa-iOS-Widget/Zheabraa-Widget.js` (read-only Scriptable) memanggil RPC `zheabraa_widget_read` (`SECURITY DEFINER`, token SHA-256).

## Hasil Pengukuran Baseline

| Pemeriksaan | Perintah | Exit Code | Hasil |
| :--- | :--- | :---: | :--- |
| Test Suite | `npm test` | `0` | 16 file test, **103 passed**, durasi 34.06s |
| Production Build | `npm run build` | `0` | Build sukses 14.31s, 941 modul, PWA precache 29 entries (`1740.07 KiB`) |
| Widget Parity Test | `node Zheabraa-iOS-Widget/test-widget.mjs src/lib/calc.js` | `0` | `PASS` (parity, 6 families, demo, privacy, expiry, invalid token) |
| Widget ZIP Integrity | SHA256 compare | `0` | 5/5 file dalam `Zheabraa-iOS-Widget.zip` identik byte-for-byte dengan folder sumber |
| Secret Scan (`.env` & Git) | `git ls-files` + `git log --all` | `0` | `.env` untracked; hanya berisi 3 key (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_BACKEND`); 0 secret/JWT ter-commit |

## Ukuran Bundle Baseline (`vite build`)

| Asset | Raw | Gzip |
| :--- | ---: | ---: |
| `vendor-charts` | 411.00 kB | 110.77 kB |
| `index` | 264.41 kB | 63.91 kB |
| `vendor-supabase` | 219.36 kB | 57.22 kB |
| `vendor-react` | 141.96 kB | 45.49 kB |
| `index.css` | 63.31 kB | 10.74 kB |
| `SavingsView` (lazy) | 23.79 kB | 5.15 kB |
| `Stats` (lazy) | 23.30 kB | 6.68 kB |
| `WalletManager` (lazy) | 12.11 kB | 3.91 kB |
| `CategoryManager` (lazy) | 10.48 kB | 3.51 kB |
| `RecurringManager` (lazy) | 10.33 kB | 3.16 kB |
| `Report` (lazy) | 8.06 kB | 1.96 kB |
| `TransferForm` (lazy) | 5.53 kB | 2.09 kB |
| `BudgetTemplateManager` (lazy) | 3.44 kB | 1.46 kB |
