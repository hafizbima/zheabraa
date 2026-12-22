# DATABASE-AUDIT — Audit Skema, Performa & Migrasi Supabase/PostgreSQL

- **Tanggal:** 2026-12-22
- **Database Target:** Supabase PostgreSQL 17.11 (Free Plan — single production database)
- **Status Eksekusi Produksi:** **TIDAK ADA SQL YANG DIJALANKAN DI PRODUKSI** (seluruh file baru bersifat lokal).

## Review Index & Pola Query

| Tabel | Index Eksisting | Gap Teridentifikasi | Rekomendasi (`migration-audit-hardening.sql`) |
| :--- | :--- | :--- | :--- |
| `wallets` | `PK(id, user_id)`, `idx_wallets_user(user_id)` | Cukup | — |
| `months` | `PK(id, user_id)`, `idx_months_user(user_id)` | Cukup | — |
| `categories` | `PK(id, user_id)`, `idx_categories_month(user_id, month_id)`, `idx_categories_key(user_id, month_id, key)` | Cukup | — |
| `transactions` | `PK(id, user_id)`, `idx_transactions_month(user_id, month_id)`, `idx_transactions_recurring_template(user_id, recurring_template_id)` | Tidak ada index untuk `wallet_id`, `to_wallet_id`, `(user_id, month_id, category_id)`, dan partial index `goal_type IS NOT NULL` | Tambahkan 4 index baru (sudah ditulis) |
| `recurring_templates` | `PK(id, user_id)`, `idx_templates_user(user_id)`, `idx_templates_to_wallet(user_id, to_wallet_id)` | Cukup untuk ukuran personal | — |
| `budget_templates` | `PK(id, user_id)`, `idx_budget_templates_user(user_id)` | Cukup | — |
| `zheabraa_widget_private.tokens` | `PK(token_hash)`, `zheabraa_widget_tokens_user_idx(user_id)` | Cukup | — |

## Temuan Database

### DB-01 — Kekurangan Index Komposit & Partial Index pada `transactions`
- **Severity:** MEDIUM (skalabilitas jangka panjang & efisiensi RLS/RPC)
- **Status:** **PENDING** (SQL siap di `supabase/migration-audit-hardening.sql`)
- **Dampak:** Query agregasi `v_used` di dalam `zheabraa_save_goal` / `zheabraa_reallocate_budget` dan pengecekan kepemilikan wallet melakukan scan berdasarkan `(user_id, month_id)` lalu filter `category_id`/`goal_type`. Pada dataset bertahun-tahun, index baru memperkecil *pages read*.

### DB-02 — Constraint Domain Nilai Moneter & Tipe Transaksi Belum Ada di Tabel
- **Severity:** MEDIUM
- **Status:** **PENDING** (SQL siap di `supabase/migration-audit-hardening.sql`)
- **Remediasi:** Menambahkan `CHECK` constraints dengan mode `NOT VALID` terlebih dahulu agar aman terhadap data historis: `categories_amounts_non_negative`, `transactions_amount_non_negative`, `transactions_type_valid`. Validasi penuh dijalankan terpisah setelah `preflight-audit-hardening.sql` mengembalikan 0 pelanggaran.

### DB-03 — Pagination & Full Snapshot Load di Frontend
- **Severity:** LOW / INFORMATIONAL
- **Status:** **PASS (Trade-off Terdokumentasi)**
- **File:** `src/store/backends/supabase.js`
- **Analisis:** `fetchPages()` membaca dengan batch `500` baris secara deterministik (`.order('id')`). Seluruh snapshot pengguna dimuat karena perhitungan saldo dompet lintas seluruh bulan (`walletBalance`). Untuk penggunaan keuangan pribadi (ribuan transaksi), pola ini masih sangat efisien dan terhindar dari N+1 query.

### DB-04 — Validasi `supabase/migration-audit-hardening.sql`
Skrip lokal baru yang disiapkan (tidak dijalankan di produksi):
- `supabase/preflight-audit-hardening.sql` (read-only)
- `supabase/migration-audit-hardening.sql` (additive, `lock_timeout = '5s'`, transaksi atomik)
- `supabase/postflight-audit-hardening.sql` (read-only)

### DB-05 — Keterbatasan Backup & Disaster Recovery (Phase 9)
- Skrip `scripts/backup-supabase.ps1` menghasilkan custom-format `pg_dump` untuk skema `public` saja (tidak mencakup `auth`, `storage`, maupun setting platform) dan memverifikasi TOC + dekompresi `pg_restore --file=NUL`. **Bukan bukti uji restore penuh.**
- Skrip `scripts/verify-supabase-export.ps1` dan `compare-supabase-exports.ps1` memvalidasi checksum MD5 UTF-8 dari 9 section CSV export SQL Editor. **Bukan full PostgreSQL dump.**
- **Status uji restore aktual ke database terpisah:** `NOT TESTED` (keterbatasan 1 DB produksi & tidak ada PostgreSQL/Docker lokal).
