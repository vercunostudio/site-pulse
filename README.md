# SitePulse

Audit satu halaman publik by VERCUNO untuk Kai Launchpad Season 1. MVP mengukur satu halaman
dalam satu profil mobile dan menyajikan hasil dalam bahasa Inggris.

## Dokumen proyek

Spesifikasi, arsitektur, kontrak, keamanan, arahan visual, dan rencana implementasi ada di
folder [`docs/`](docs/). Aturan kerja tim ada di [`AGENTS.md`](AGENTS.md). WP01 hanya
menyiapkan fondasi: scaffold, kontrak TS, dan state instrumen.

## Prasyarat

- Node.js `22.x` (LTS yang didukung Vercel, dipatok lewat `engines` di `package.json`)
- npm `10.9.9` (package manager proyek, lockfile `package-lock.json`)

## Mulai cepat

```bash
npm install
cp .env.example .env.local   # isi nilai lokal; jangan pernah commit secret
npm run dev
```

Buka `http://localhost:3000`. Build lokal berjalan tanpa credential: live audit mati secara
default (`AUDITS_ENABLED=false`) dan CTA konsultasi nonaktif bila `CONSULTATION_URL` kosong.

## Skrip

| Skrip | Perintah | Kegunaan |
| --- | --- | --- |
| `npm run dev` | `next dev` | Server pengembangan |
| `npm run build` | `next build` | Build produksi |
| `npm run start` | `next start` | Menjalankan hasil build produksi |
| `npm run lint` | `eslint .` | Lint (flat config ESLint; `next lint` sudah dihapus di Next 16) |
| `npm run typecheck` | `tsc --noEmit` | Pemeriksaan tipe, TypeScript strict |
| `npm run test` | `tsx --test --import ./tests/bootstrap.mjs "tests/**/*.test.ts"` | Seluruh unit test backend lewat `node:test` (runner `tsx` 4.23.15, dipatok) |

## Struktur WP01

```
src/app/            App Router: layout.tsx, page.tsx, globals.css (shell sementara)
src/lib/contracts/  Kontrak API v1 dari docs/API_CONTRACTS.md
src/lib/instrument/ State instrumen ('idle' | 'input-focus' | 'running' | 'success' | 'error')
```

Halaman shell bersifat sementara dan diserahkan ke WP06D setelah merge; ia tidak boleh
menjadi acuan arah visual akhir. Token warna mengikuti `docs/DESIGN_DIRECTION.md`.

## Catatan lingkungan

- Semua variabel di `.env.example` bersifat server-only; tidak ada `NEXT_PUBLIC_*`.
- Preview dan Production memakai keyspace Redis serta credential terpisah (lihat
  `docs/ARCHITECTURE.md`). Provisioning dilakukan di paket berikutnya setelah otorisasi.

## Pengujian

`npm test` adalah satu-satunya cara kanonis menjalankan unit test backend. Ia memakai
`node:test` melalui runner `tsx` (dipatok di `devDependencies`) dan memuat
`tests/bootstrap.mjs` yang (1) memetakan `server-only` ke modul kosong Next dan (2)
memasang guard jaringan offline: setiap percobaan socket, HTTP(S), DNS, atau `fetch`
yang keluar dari proses test langsung gagal. Network asli dalam test hanya boleh lewat
seam yang disuntikkan (`PsiRequest` pada adapter PSI atau resolver pengganti WP02).
Jangan melewati atau melemahkan guard; jalankan test tanpa credential API.
