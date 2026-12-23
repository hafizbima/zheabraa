# WIDGET-AUDIT — Audit `Zheabraa-iOS-Widget` & Artefak ZIP

- **Tanggal:** 2026-12-22
- **Cakupan:** `Zheabraa-iOS-Widget/` (`migration-ios-widget.sql`, `postflight-ios-widget.sql`, `README.md`, `Zheabraa-Widget.js`, `test-widget.mjs`) dan `Zheabraa-iOS-Widget.zip`.

## Ringkasan Keamanan Widget

| Aspek | Status | Bukti |
| :--- | :---: | :--- |
| Tidak ada `service_role` / password di kode | **PASS** | Diverifikasi di `Zheabraa-Widget.js` + fungsi `validateKey()` menolak key selain `sb_publishable_*` atau JWT `role === 'anon'` |
| Hash Token di Database | **PASS** | Token 64-hex (2× `gen_random_uuid()`) disimpan sebagai SHA-256 (`pg_catalog.sha256`) di `zheabraa_widget_private.tokens` |
| Expiry & Revocation | **PASS** | Kedaluwarsa 180 hari; RPC `zheabraa_widget_revoke` mencabut token sendiri; client memeriksa `expiresAt` sebelum request |
| Isolasi Cross-User & Minimum Exposure | **PASS** | `zheabraa_widget_read` tidak menerima `user_id`, hanya mengembalikan agregat bulanan tanpa deskripsi transaksi, catatan, atau ID dompet |
| Privasi Lock Screen | **PASS** | Jika `lockShow === false`, widget `accessory*` **tidak memanggil RPC jaringan sama sekali** (`calls` tetap `6`) |
| Validasi URL Project | **PASS** | Hanya menerima `^https://[a-z0-9-]+\.supabase\.co$/i` |

## Temuan & Perbaikan

### WDG-01 — Parity Residual Tabungan (`savingCategoryOrdinaryResidual`)
- **Severity:** HIGH
- **Status:** **FIXED & VERIFIED**
- **File:** `Zheabraa-iOS-Widget/Zheabraa-Widget.js`, `Zheabraa-iOS-Widget/test-widget.mjs`
- **Akar Masalah:** Sama seperti `FIN-02` di `src/lib/calc.js`, pengeluaran biasa yang melebihi budget pocket tabungan atau refund biasa pada pocket tabungan belum tercermin pada `monthLeftTotal` dan `carryOverAmount` di widget.
- **Remediasi:** Menambahkan fungsi identik `savingCategoryOrdinaryResidual()` ke `Zheabraa-Widget.js`, menambahkan 2 skenario parity test baru di `test-widget.mjs` (`savingOverspend` dan `savingRefund`), lalu membangun ulang `Zheabraa-iOS-Widget.zip`.

### WDG-02 — Konsistensi Artefak `Zheabraa-iOS-Widget.zip`
- **Status:** **PASS**
- **Bukti SHA256 Post-Rebuild:**
  - `migration-ios-widget.sql`: match=`True` (5810 bytes)
  - `postflight-ios-widget.sql`: match=`True` (1480 bytes)
  - `README.md`: match=`True` (9147 bytes)
  - `test-widget.mjs`: match=`True` (8517 bytes)
  - `Zheabraa-Widget.js`: match=`True` (27119 bytes)

### WDG-03 — Pengujian di Perangkat iPhone Fisik
- **Status:** **PASS (Connected on Physical iPhone)**
- **Catatan:** Pada 2026-12-22, Commander mengonfirmasi script terbaru dari `Zheabraa-Widget.js` sudah terhubung di aplikasi Scriptable pada iPhone fisik dan menampilkan angka live. Pemeriksaan unit/mock tetap mencakup 6 family widget dan mode privasi Lock Screen (`test-widget.mjs` exit `0`).
