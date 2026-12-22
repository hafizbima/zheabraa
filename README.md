# Zheabraa

Private pocket budgeting PWA (React, Vite, Supabase PostgreSQL). The iOS Scriptable widget is read-only; the browser app owns data writes.

## Setup

1. `npm ci`
2. Copy `.env.example` to `.env`. Set your Supabase URL and **anon/publishable key**, never a service-role key. Keep `VITE_BACKEND=supabase` and `VITE_PRIVATE_MODE=true` for personal data.
3. For a new staging database, run `supabase/SETUP-FULL.sql`, then `supabase/migration-financial-integrity.sql`. Existing databases should only run the new migration after verifying the earlier migrations are present. Do not rerun the full initial setup on live data.
4. If using the widget, apply `Zheabraa-iOS-Widget/migration-ios-widget.sql` after the financial migration, then update the Scriptable code.
5. `npm run dev` to preview; `npm test` and `npm run build` before deployment.

## Release checklist (existing accounts)

- Export a JSON backup and obtain a recoverable database-level backup before changing the database. The app export is not a complete database backup. Keep both private: they contain financial information.
- Apply the migration on a disposable/staging Supabase project first. Use `supabase/test-financial-integrity.sql` only against that staging project. Verify rollover, withdrawal split, restore, and two-account isolation, then apply the migration to production before deploying the frontend.
- Review any historical transactions whose category is missing or belongs to another month. Query below is read-only; don't guess the old category or reconstruct savings amounts from descriptions.

```sql
select t.month_id, t.id, t.category_id
from public.transactions t
left join public.categories c on c.id = t.category_id and c.user_id = t.user_id
where t.category_id is not null and (c.id is null or c.month_id <> t.month_id);
```

- Disable new user signups in Supabase Auth and verify only your authorized accounts exist. Frontend routing and `noindex` are not access control. A server-side private deployment gate is optional additional protection.
- Deploy the frontend and verify production using a small test transaction, a two-wallet transfer and a reversible savings entry. No live deployment is performed by these repository changes.

### If only one Supabase database is available

- Run `supabase/preflight-financial-integrity.sql` in the SQL Editor of the existing database first. This read-only query returns counts, not financial records. Stop on a SQL error or `BLOCKER`; investigate every `REVIEW` (do not invent historical savings splits).
- On Windows with Supabase Free and no Docker, install or extract the native PostgreSQL client binaries (a version at least as recent as the server). Download the database SSL root certificate and use the Session pooler host and username from the Dashboard. Run `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\backup-supabase.ps1` and enter your database password only at the native prompt. This creates and checks a custom-format archive of the public schema in `%LOCALAPPDATA%\Zheabraa\Backups`. It covers the schema and data affected by this migration, not a full Supabase project backup (Auth, Storage and platform settings are not included). Keep the archive private and preserve a separate copy; successful archive verification is not a tested restore.
- If native client binaries cannot be used, `supabase/export-financial-integrity-data.sql` is a SELECT-only browser fallback. Download the nine result rows as CSV from the SQL Editor and keep them outside the repository. Verify the file using `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\verify-supabase-export.ps1`. This preserves application rows and relevant policy, column, and function metadata, including historical/deleted records. It is not a complete schema dump or a validated recovery procedure; it does not include Auth or Storage and must not be treated as equivalent to a recoverable database backup.
- If the pre-migration fingerprint results were not saved, download another snapshot with the same export query and use `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\compare-supabase-exports.ps1` to compare the original CSV against the new one locally. Both snapshots must pass their checksums and row counts; the comparison excludes the four new migration columns and does not compare schema/token metadata. Do not open the CSVs in a spreadsheet editor or commit them.
- Never run `SETUP-FULL.sql` or the staging fixture `test-financial-integrity.sql` on the live database. The preflight checks schema/policy presence and existing references; it does not prove authenticated RLS isolation or RPC behavior.
- After reviewing the results and obtaining a recoverable backup, pause app writes during a quiet maintenance window. Run `supabase/verify-financial-integrity-data.sql` and save the counts and fingerprints privately. Apply the financial migration, then run the same verification again while writes are still paused. The counts and fingerprints should match; the four new migration columns are excluded. Stop on a mismatch before deploying. Apply the widget migration if used and run the preflight again before deploying the updated frontend and verifying real, controlled entries. Without staging, SQL integration behavior remains unverified until exercised.
- The financial migration itself also checks fingerprints of all six protected tables before committing. It holds write-blocking table locks during the transaction and uses a short lock timeout, so close the app and avoid other writes while it runs. An error must not be ignored or committed; do not deploy on failure.
- Run `supabase/postflight-financial-integrity.sql` after a successful migration. It verifies new columns, RPC presence and execution permissions, RLS flags, and savings classification. It cannot verify authenticated RPC behavior; stop on any BLOCKER or unexpected REVIEW.

## Data behavior

- Virtual savings rollover requires `supabase/migration-virtual-savings.sql` after the financial migration. `saved_amount` is accumulated savings (cash plus virtual), `virtual_saved_amount` is the virtual subset, and `budget_amount` is this month's allocation. Cash returned by a withdrawal is recorded in `from_saved_amount`; released carried virtual budget is recorded separately in `from_virtual_saved_amount`. The latter increases available free budget but never credits a wallet. Ordinary spending statistics exclude savings movements and transfers.
- With a single live database: run `supabase/preflight-virtual-savings.sql` first. Inspect the count of positive legacy balances and resolve how to classify them **before deploying**. Keep a fresh verified snapshot from `supabase/export-financial-integrity-data.sql` (not a full restore-tested dump). During a quiet window, apply the additive migration, then run `supabase/postflight-virtual-savings.sql` and export again. Compare using `powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\compare-supabase-exports.ps1 -VirtualSavings`; only the two new columns are excluded. Stop on any BLOCKER or unexpected difference. Review legacy categories with `supabase/review-virtual-savings.sql` privately. A category with a positive but unclassified saved amount blocks new goal transactions and rollover until a verified virtual portion has been recorded. No historical amount is rewritten automatically. Existing widget tokens remain unchanged. Refresh all clients after migration and deployment; older clients cannot safely preview the new split.
- Month rollover creates new category IDs and keeps stable category keys. Savings entries update the transaction and category in one SQL operation. Historical savings entries are immutable through the UI; correct mistakes via a compensating deposit or withdrawal in the calendar month.
- New recurring records use a stable monthly ID and never overwrite already-posted values. Legacy dated IDs are recognized. Inactive/skip-month templates do not create new entries.
- Supabase reads are paginated; the full user snapshot is still loaded to calculate wallet balances across months. The local storage cache is read-only offline for Supabase and is account-scoped, not encrypted.
- Local backend is a **demo only**, not authenticated private storage. For deliberate local demo, set `VITE_BACKEND=local` and `VITE_PRIVATE_MODE=false`. Missing Supabase credentials no longer trigger a local fallback.
- Restoring a backup in Supabase merges IDs in one database transaction, not a destructive replacement. Export retains visible wallets; a backup with deleted-wallet references may require the original wallet to exist for restore. Old savings withdrawals without a recorded split cannot be reconstructed automatically.

## Checks

```sh
npm test
npm run build
node Zheabraa-iOS-Widget/test-widget.mjs src/lib/calc.js
```

The automated frontend and widget tests use local/mock data, not a production database. The SQL fixture is for staging integration testing. Never run reset, migration, or credential changes against production until the release checklist is satisfied.
