# Changelog

Semua perubahan penting pada Zheabraa dicatat di dokumen ini.
Format mengikuti Keep a Changelog dan penomoran versi mengikuti Semantic Versioning (`vMAJOR.MINOR.PATCH`).

Detail audit teknis lengkap tersimpan di [docs/audit/CHANGELOG.md](docs/audit/CHANGELOG.md) dan [anti-slop/audit-002-2026-12-23.md](anti-slop/audit-002-2026-12-23.md).

## [Unreleased]

- Uji eksekusi langsung penarikan tabungan virtual *carry-over* di produksi saat memasuki Januari 2027.

## [1.0.0] - 2026-12-23

Baseline rilis stabil pertama setelah audit finansial, keamanan/RLS, widget iOS Scriptable, Ponytail, dan Anti-Slop #002.

### Ditambahkan
- Mode privat aplikasi, pembatasan registrasi server-side (`disable_signup: true`), header HSTS di `vercel.json`, dan `DESIGN.md` (`ENERGY 1 / RHYTHM 2 / MOTION 1`).
- Migrasi hardening Supabase & optimasi RLS (`audit_hardening`, `rls_initplan_optimization`, `fix_templates_to_wallet_rls`) dan RPC atomik `zheabraa_reset_all` serta `zheabraa_restore_backup`.
- Suite uji regresi dan *property-based* konservasi akuntansi (`test/financial-invariants.test.js`, `test/audit-regression.test.jsx`, tes `resetAll()` di `test/supabase.test.js`) dengan total 18 file / 115 tes.
- Workflow GitHub Actions CI (`.github/workflows/ci.yml`) dan rilis otomatis berbasis tag `v*` (`.github/workflows/release.yml`).
- Dokumentasi audit lengkap (`docs/audit/*.md`) dan paket widget iOS Scriptable (`Zheabraa-iOS-Widget/`, `Zheabraa-iOS-Widget.zip`).

### Diubah
- Memisahkan tabungan fisik dan virtual saat rollover maupun penarikan (`saved_amount`, `virtual_saved_amount`, `from_saved_amount`, `from_virtual_saved_amount`).
- Menyeragamkan format mata uang negatif (`-Rp 50.000`) antara aplikasi web dan widget iOS.
- Menaikkan kontras warna ke WCAG AA (`teal-700`, `slate-500`, `rose-600`, `dark:bg-teal-500 dark:text-slate-950`) dan ukuran target sentuh mobile minimal `44px`.
- Menambahkan dukungan tombol `Escape` pada `DateRangePicker`, mengarahkan CTA `LegalPage` ke `/login` di mode privat, dan mencegah teks tombol hero terlipat ke dua baris.
- Memusatkan `inputClass` di `src/lib/buttons.js`, memakai ulang helper `Calendar.jsx` di `DatePicker.jsx`, menghapus `src/lib/motion.js` dan kelas animasi mati, serta mengurangi `backdrop-blur` ke satu lapisan modal saja.

### Diperbaiki
- Perbaikan saldo awal negatif & `dirtyCount` di `WalletManager`, state `restoring` pada `Header`, validasi backup/transfer berulang, serta pemulihan pemeriksaan kepemilikan `to_wallet_id` pada policy RLS `recurring_templates`.
- Pembersihan em dash (`—`) dari `<title>`, metadata, `ROUTE_TITLES`, README widget, dan komentar kode.
