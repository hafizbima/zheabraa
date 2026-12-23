# DESIGN.md: Zheabraa Design Direction

Dokumen ini menjadi sumber arah desain tunggal agar seluruh tampilan Zheabraa tetap konsisten, tenang, dan mudah dibaca di mobile maupun desktop.

## Identitas & Dial

- **Reading:** Aplikasi keuangan pribadi (pocket budgeting PWA) untuk penggunaan privat, dengan bahasa visual tenang, fungsional, dan presisi angka tinggi.
- **Dial:** `ENERGY 1 / RHYTHM 2 / MOTION 1`
  - **ENERGY 1 (Calm):** Antarmuka finansial mengutamakan kejelasan saldo daripada ornamen.
  - **RHYTHM 2 (Balanced):** Kartu ringkasan utama menjadi fokus atas, diikuti grid pocket yang seragam dan tabel/daftar riwayat yang padat.
  - **MOTION 1 (Minimal):** Hanya transisi state hover/press singkat (`120ms-220ms`, `cubic-bezier(0.23, 1, 0.32, 1)`), menghormati `prefers-reduced-motion`, tanpa animasi loop dekoratif.

## Palet Warna (WCAG AA terverifikasi)

- **Netral terang:** latar `#F4F5F7`, permukaan kartu `#FFFFFF`, teks utama `#0F172A` (`slate-900`), teks sekunder `#64748B` (`slate-500`, 4.76:1 di atas putih).
- **Netral gelap:** latar `#0D1117`, permukaan kartu `#0F172A` (`slate-900`), teks utama `#F8FAFC`, teks sekunder `#94A3B8` (`slate-400`, 6.96:1 di atas `slate-900`).
- **Aksen primer:**
  - Mode terang: `teal-700` (`#0F766E`, 5.47:1 di atas putih, 5.02:1 di atas `#F4F5F7`; teks putih di atas `teal-700` juga 5.47:1).
  - Mode gelap: `teal-400` (`#2DD4BF`, 9.59:1 di atas `slate-900`) untuk teks; `bg-teal-500 text-slate-950` (8.10:1) untuk tombol terisi.
- **Status bahaya / keluar:** `rose-600` (`#E11D48`, 4.70:1 di atas putih) pada mode terang, `rose-400` pada mode gelap.
- **Brand landing/legal:** navy `#0F1B3D` di atas tint `#DCEEFF` (14.24:1).
- Warna kategori (`src/lib/palette.js`) hanya dipakai sebagai penanda data (dot pocket, grafik donut/tren).

## Tipografi

- **Font utama:** `Poppins` dengan fallback sistem (`-apple-system, BlinkMacSystemFont, 'SF Pro Display', sans-serif`).
- **Alasan:** Bentuk geometris yang bersih dan terbaca jelas pada ukuran kecil serta angka finansial pada layar ponsel.
- **Angka:** Wajib memakai `tabular-nums` untuk nominal, persentase, dan tanggal agar kolom sejajar.
- **Label:** Gunakan sentence case (`font-semibold`), hindari `uppercase tracking-wider` berlebih.

## Skala Radius, Elevasi, dan Efek

- **Radius:**
  - Kontrol (`input`, `select`, `button`, toast, badge teks): `rounded-xl` (12px).
  - Kartu & panel: `rounded-2xl` (16px).
  - Modal & kontainer utama hero: `rounded-3xl` (24px).
  - `rounded-full` hanya untuk lingkaran penuh (dot warna, indikator langkah, avatar, progress bar).
- **Elevasi (shadow):** Default elemen datar (border tipis `border-slate-200/80` / `dark:border-slate-800`). Shadow hanya untuk elemen yang benar-benar melayang atau butuh fokus (modal, popover, toast, FAB, kartu utama).
- **Glassmorphism (`backdrop-blur`):** Maksimal 1 lapisan aktif sekaligus (backdrop `Modal.jsx`). Header tetap solid agar ringan dan kontras terjaga.

## Aksesibilitas & Mobile

- Minimal target sentuh interaktif `44x44px` pada mobile (`min-h-[44px] min-w-[44px]` atau `h-11 w-11`).
- Semua modal dan popover harus bisa ditutup dengan `Escape`.
- Jangan gunakan `outline-none` tanpa pengganti `focus-visible:ring-2`.
- Semua format mata uang negatif konsisten: `'-Rp 50.000'` di aplikasi web maupun widget iOS.
- Hindari em dash (`—`) pada teks antarmuka, judul halaman, dan komentar baru.
