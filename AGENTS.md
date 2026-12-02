# Instruksi proyek SitePulse

SitePulse adalah audit satu halaman publik untuk Kai Launchpad Season 1. Gunakan bahasa Indonesia untuk komunikasi tim dan bahasa Inggris untuk UI rilis. Phase 01 dibatasi pada dokumen. Paket implementasi dimulai setelah diotorisasi.

## Mulai dari paket kerja

1. Baca [IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md), ambil tepat satu paket, dan identifikasi file yang dimiliki. Periksa `git status` bila repo sudah tersedia. Pertahankan perubahan pengguna.
2. Baca [PRODUCT_SPEC.md](docs/PRODUCT_SPEC.md), [ARCHITECTURE.md](docs/ARCHITECTURE.md) dan [API_CONTRACTS.md](docs/API_CONTRACTS.md). Baca [SECURITY_REQUIREMENTS.md](docs/SECURITY_REQUIREMENTS.md) untuk backend atau trust boundary, dan [DESIGN_DIRECTION.md](docs/DESIGN_DIRECTION.md) untuk UI/rendering.
3. Perubahan DTO, env vars, skor, trust boundary, dependency dan file bersama dikoordinasikan dengan Codex dan pemilik file. Pisahkan paket yang menulis file yang sama secara berurutan. Codex mengerjakan arsitektur, renderer, backend kritis dan review. Gunakan model rutin yang direncanakan untuk paket lain.
4. Gunakan Context7 untuk dokumentasi framework, API, SDK, CLI dan cloud service. Resolve ID lebih dulu, kecuali ID sudah diberikan, lalu query konsep yang relevan. Gunakan Playwright untuk perubahan UI dan bukti screenshot. Gunakan Awwwards untuk arahan visual dan Differential Review untuk perubahan trust boundary. Ikuti aturan global bila scope menuntut skill lain.

## Invarian proyek

- Live audit memakai satu panggilan PSI mobile per cache miss yang lolos security gate. URL pengguna tidak menjadi tujuan HTTP dari Vercel. Jaga fail-closed admission di Redis dan validasi URL akhir sebelum menerima hasil. Rahasia, URL lengkap dan data mentah eksternal tetap di batas server.
- Skor dan rekomendasi inti deterministik. Tampilkan `unavailable` dengan alasannya. Demo memakai fixture berlabel. Share harus opt-in, unlisted, immutable, dan berakhir setelah tujuh hari. AI opsional dan mati secara default.
- Status audit berasal dari lifecycle request. ECG dan ASCII adalah dekorasi yang bisa dijeda. Verifikasi desktop, tablet dan mobile, keyboard, dan reduced motion sesuai gate visual.
- Jalankan cek acceptance paket. Catat perintah yang benar-benar berjalan, hasil, bukti, asumsi dan blocker. Jangan menghapus assertion untuk meluluskan tes. Minta otorisasi sebelum commit, push, deploy produksi, provisioning, pembayaran, perubahan credential atau perubahan konfigurasi global.

## Pengujian

Perintah kanonis: `npm test` (`tsx --test --import ./tests/bootstrap.mjs "tests/**/*.test.ts"`). Runner `tsx` dipatok di `devDependencies`; jangan memanggil `node --test` langsung (import direktori TS dan JSON tanpa atribut tidak didukung Node ESM murni). `tests/bootstrap.mjs` memetakan `server-only` dan memasang guard jaringan offline yang menggagalkan setiap panggilan keluar (HTTP(S), socket, DNS, `fetch`) dari proses test — semua test harus offline dan network hanya lewat seam yang disuntikkan seperti `PsiRequest`. Test tidak memerlukan credential API; jangan menonaktifkan guard atau menghapus assertion untuk meluluskan tes.
