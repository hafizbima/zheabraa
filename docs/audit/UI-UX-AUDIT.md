# UI-UX-AUDIT — Audit Antarmuka, Aksesibilitas & Responsivitas

- **Tanggal:** 2026-12-22
- **Referensi Audit Sebelumnya:** [docs/UI-UX-AUDIT.md](../UI-UX-AUDIT.md) (2026-10-29) & [anti-slop/audit-001-2026-10-28.md](../../anti-slop/audit-001-2026-10-28.md) (seluruh temuan P0-P3 & Tier 1-3 sebelumnya telah diselesaikan).

## Hasil Live Smoke Check Responsivitas & Mode Privat (`https://zheabraa.vercel.app`)

Diperiksa read-only tanpa login menggunakan browser subagent:

| Viewport / Halaman | Overflow Horizontal | Error Konsol | Status | Catatan |
| :--- | :---: | :---: | :---: | :--- |
| Desktop `1280×800` `/` -> `/login` | Tidak (`html`/`body` = `1280×800`) | 0 | **PASS** | Mode privat aktif; tidak ada tautan `"Buat akun"`; 14/14 request HTTP 200 |
| Desktop `1280×800` `/register` -> `/login` | Tidak | 0 | **PASS** | Pendaftaran ditutup dan diarahkan ke `/login`; 28/28 request kumulatif HTTP 200 |
| Mobile `390×844` `/login` | Tidak (`html`/`body` = `390×844`, form `358×338.5`) | 0 | **PASS** | Teks kontras baik, tidak ada clipping |
| PWA Metadata | — | — | **PASS** | `<link rel="manifest" href="/manifest.webmanifest">` (HTTP 200 valid JSON) & `<meta name="robots" content="noindex, nofollow">` hadir |

## Temuan UI/UX Baru

| ID | Severity | Status | File | Detail & Rekomendasi |
| :--- | :---: | :---: | :--- | :--- |
| UX-NEW-01 | LOW | **PENDING** | `src/components/Login.jsx` | Pada viewport mobile `390×844`, tombol teks `"Lupa password?"` memiliki kotak klik `99.16 × 16` px dan ikon `"Tampilkan password"` `36 × 36` px (di bawah batas ideal `44 × 44` px). Input Email, Password, dan tombol `"Masuk"` sudah memenuhi `44px`. |
| UX-NEW-02 | LOW | **FIXED** | `src/components/TransactionForm.jsx` | Saat memilih pocket tabungan pada form pengeluaran biasa, UI kini menampilkan saldo *budget bulan ini* dan pesan jelas agar penarikan tabungan tersimpan dilakukan lewat menu Tabungan. |
| UX-NEW-03 | LOW | **FIXED** | `src/components/Stats.jsx` | Warna indikator selisih `Pemasukan` dan `Sisa` pada bagian "Perbandingan Bulan" diperbaiki: kenaikan `Pemasukan`/`Sisa` kini berwarna `teal` (positif), bukan `rose`. |
| UX-NEW-04 | LOW | **FIXED** | `src/components/CategoryManager.jsx` | Kolom `terkumpul` kini menampilkan nilai `goalSaved(cat, txs).saved` yang sebenarnya, bukan `Rp 0`. |

## Catatan Keterbatasan

- Halaman terautentikasi di produksi (`Dashboard`, `Tabungan`, `Riwayat`, `Statistik`, `Laporan`, `Dompet`) **NOT TESTED** secara visual langsung di sesi ini karena tidak ada kredensial akun QA fiktif yang diberikan. Validasi visual & perilaku dijalankan via React Testing Library (`jsdom`).
- Tidak dilakukan redesain kosmetik yang tidak diperlukan; identitas visual Zheabraa dan prinsip Anti-Slop dipertahankan.
