# Rencana implementasi

Phase 01 menyepakati spesifikasi, kontrak, dan pemilik file. Referensi visual live menunggu akses browser yang bekerja. Semua paket berikut dijalankan sesudah persetujuan implementasi. Jalankan pekerjaan paralel hanya pada file berbeda. `→` menunjukkan dependensi penerimaan.

## Paket kerja

| Paket dan model | Prasyarat | File yang dimiliki | Acceptance |
| --- | --- | --- | --- |
| **WP01 Fondasi — GLM Flash** | Dokumen Phase 01 dibaca, implementasi diotorisasi | `package.json`, lockfile, konfigurasi root TypeScript/Next/Tailwind/lint, `.gitignore`, `.env.example`, `src/lib/contracts/**`, `src/lib/instrument/state.ts`, serta `src/app/{layout,page}.tsx` dan `globals.css` selama bootstrap | Patok Node LTS yang didukung Vercel dan versi dependensi kompatibel. Scaffold App Router minimal, TS strict, `src/`, kontrak dari dokumen, dan state `'idle' \| 'input-focus' \| 'running' \| 'success' \| 'error'`. Build, lint, typecheck lulus. Halaman awal merender tanpa key. |
| **WP02 Kebijakan target — Codex** | WP01 | `src/lib/server/target/**`, `tests/target/**` | Parser dan resolusi A/AAAA memenuhi seluruh aturan. Input terlarang, alamat campuran, resolver tidak lengkap/gagal, dan hasil akhir tidak aman ditolak. Semua unit test offline dengan resolver substitusi. |
| **WP03 Adapter PSI — DeepSeek Flash, review Codex** | WP01, lalu integrasi dengan WP02 saat WP07 | `src/lib/server/psi/**`, `tests/psi/**` | Host tetap, empat kategori dalam satu mobile call, timer/abort, no redirect/retry, ukuran respons, dan deteksi runtime error. Normalisasi allowlist dan unit, uji satu data lengkap, partial, 0, malformed, timeout dan quota. Pakai fixture lokal yang dibersihkan. |
| **WP04 Skor, rekomendasi, dan demo — GLM Flash** | WP01 | `src/lib/audit/**`, `src/data/demo-audit.ts`, `tests/audit/**` | Cocok dengan rumus, ambang, pembulatan, prioritas, batas lima, dan data tidak tersedia. Fixture demo lengkap dengan source `demo`. Fungsi murni tanpa jaringan. |
| **WP05 Admission dan penyimpanan — Codex** | WP01 | `src/lib/server/store/**`, `tests/store/**` | Redis menerapkan throttle, cap global/host dan share, lease, cache TTL, compare-token, snapshot immutable dan TTL. Uji concurrency, stale lease, dan kegagalan Redis. Gunakan akun test terisolasi hanya setelah akses disetujui. |
| **WP06A Arahan visual — ClassAI Claude Sonnet** | [Design direction](DESIGN_DIRECTION.md) | `docs/DESIGN_DIRECTION.md` selama tahap referensi | Coba ulang Playwright untuk referensi utama. Bila dapat diakses, dokumentasikan tipografi, glyph, pointer, scroll dan timing yang teramati dengan capture tiga viewport. Catat keterbatasan akses. Tekankan komposisi dan bentuk SitePulse orisinal. |
| **WP06B ECG renderer — Codex** | WP01, kontrak desain | `src/components/instrument/ecg/**`, `tests/ecg/**` | P–QRS–T, sweep, trail dan lima state sesuai kontrak. Uji resize, batas DPR, cleanup, pause, tab hidden, offscreen dan reduced motion. Tanpa pembaruan React per frame. |
| **WP06C ASCII renderer — Codex** | WP01, kontrak desain | `src/components/instrument/ascii/**`, `tests/ascii/**` | Objek asli dengan mode ASCII dan Dither yang fungsional, tilt lokal, touch/keyboard, fallback statis dan budget grid/frame. Jadwal dan cleanup tidak mengganggu ECG. |
| **WP06D Frontend — ClassAI Claude Sonnet, komponen rutin GLM/DeepSeek pada file terpisah** | WP01, renderer WP06B/C untuk merge akhir, dan WP04 untuk demo | `src/app/{layout,page}.tsx`, `src/app/globals.css`, `src/app/demo/**`, `src/components/{audit,report,site}/**` | Form, state/API, share opt-in, error, demo, skor & cakupan, rekomendasi dan CTA berfungsi. UI diuji dengan response interception sampai WP07 tersedia. Intro glyph memakai requestAnimationFrame. Rendisi Canvas dan transisi CSS memakai lifecycle serta preferensi reduced motion yang didokumentasikan. Tidak ada progress atau statistik rekaan. |
| **WP06E Penyempurnaan visual — Sonnet, revisi kecil Kai-Baik** | WP06D → baseline screenshot | File UI WP06D dengan serah terima eksklusif. Kembalikan masalah renderer ke WP06B/C. | Dua putaran screenshot desktop/tablet/mobile. Gate kontras, fokus, reduced motion, komposisi dan profiling dalam DESIGN_DIRECTION.md lulus. Revisi kecil berdasarkan temuan bergambar. |
| **WP07 Route dan integrasi — Codex** | WP02–05, komponen report WP06D untuk merge akhir | `src/app/api/audits/**`, `src/app/r/**`, `src/lib/server/audits/**`, `src/lib/server/config.ts`, `tests/routes/**` | Contract status/header tepat. Cache miss mengeluarkan satu call PSI. Cache hit tanpa call. Partial tampil, dependency failure fail closed. Share opt-in menghasilkan URL, expiry 404, dan kasus store failure mudah dipahami. |
| **WP08 QA dan review keamanan — Codex, dukungan test rutin GLM/DeepSeek** | WP06E, WP07 | `tests/e2e/**`. Review diff dan konfigurasi paket lain secara read-only. | Unit/integrasi, scanner berbasis repo bila disetujui, Playwright, keyboard/axe, dan visual evidence lulus. Codex meninjau egress, redaksi, abuse, share TTL dan budget. Temuan dikembalikan ke pemilik file. |
| **WP09 Preview dan rilis — Codex** | WP08, persetujuan owner dan credential Preview | Konfigurasi proyek Vercel yang disetujui dan rilis | Verifikasi plan, spend limit, edge rules, expiry dan CTA. Dua domain publik milik tim/berizin memberi empat skor live tampil. Uji cache, partial/error dengan fixtures dan hard fail saat provider dimatikan. Catat latency mobile p50/p95 beserta jumlah sampel, lakukan smoke dari Preview, lalu minta persetujuan produksi. |
| **WP10 Opsional AI — Codex, unit tests GLM/DeepSeek** | WP07, provider/model/anggaran disetujui | `src/lib/server/ai/**`, `tests/ai/**`. Koordinasikan Route Handler dengan WP07. | Tanpa key atau saat timeout, rekomendasi deterministik tampil. Validasi sinyal dan teks, guard 20/hari, tanpa URL/prompt bebas dan tanpa pengaruh ke skor, cache atau report. |
| **WP11 Opsional perintah project — GLM Flash** | WP01 | `.opencode/commands/sitepulse-*.md` | Keenam template dikenali OpenCode dan memahami `$ARGUMENTS`. Semuanya lokal ke proyek dan bisa diperiksa tanpa panggilan model. |

WP01 menyerahkan file shell ke WP06D setelah merge. WP06D menyerahkan UI ke WP06E setelah baseline. Di luar itu, perubahan kontrak, root config atau dependency harus melalui pemilik awal. WP06D mendaftarkan alokasi file individual untuk agen rutin sebelum membagi pekerjaan. Semua paket memakai branch terpisah setelah repo tersedia. Codex meninjau perubahan kontrak dan trust boundary sebelum integrasi.

## Acceptance per fase

| Fase | Gate |
| --- | --- |
| 01 · Desain arsitektur | Tujuh Markdown ada, referensi dan asumsi dapat ditelusuri, batas file dan next package jelas, serta status review visual live dicatat. |
| 02 · Fondasi | WP01 lulus build/lint/typecheck dan kontrak bisa diimpor oleh paket lain. |
| 03 · Audit fungsional | WP02–05 dan WP07 lulus unit/integrasi. Demo tanpa jaringan dan jalur live, partial, limit, cache, share, serta expiry ditunjukkan. |
| 04 · Visual dan UX | WP06A–E selesai sesuai bukti yang tersedia. Tiga viewport, semua state, keyboard, reduced motion, pause dan budget renderer lulus dengan bukti. |
| 05 · Preview dan launch | WP08–09 lulus. Owner menyetujui produksi. ClassAI runtime hanya diaktifkan jika WP10 lulus dan syarat Launchpad sudah dikonfirmasi. |

Fase 03 dan 04 bisa berjalan paralel setelah WP01. Draf UI diuji dengan fixture atau network interception. Fixture tetap terbatas pada demo dan test.

## OpenCode dan pembagian model

Inventaris Phase 01 menemukan OpenCode `2.3.2` dan Playwright CLI terpasang. Workspace awal kosong, tanpa Git, `opencode.json(c)`, folder `.opencode`, atau command markdown SitePulse. Global OpenCode mendeklarasikan provider `classai` dan MCP `figma`. Konfigurasi Codex mendeklarasikan `context7` dan `node_repl`. Konektor Vercel/GitHub tersedia pada sesi ini. Context7 berhasil dipanggil. Status autentikasi Figma, Vercel, GitHub, dan akses model ClassAI belum dibuktikan. Skill dipilih berdasarkan paket. Context7 untuk API dan framework, Awwwards untuk desain, Playwright CLI untuk screenshot/test, Differential Review untuk review perubahan keamanan, dan Graphify bila repo bertumbuh dan navigasi membutuhkannya.

OpenCode menyediakan palette `Ctrl+P` dan discovery lewat `/`. Contoh bawaan terdokumentasi `/new`, `/sessions`, `/models`, `/agents`, `/undo`, `/redo`, dan `/editor`. Global config yang dibaca tidak mendefinisikan perintah SitePulse. [OpenCode TUI](https://opencode.ai/docs/cli/tui/) · [OpenCode custom commands](https://opencode.ai/docs/commands/)

Model ID yang ditemukan dalam konfigurasi OpenCode adalah `classai/claude-sonnet-5.5`, `classai/glm-5.3-flash`, `classai/deepseek-v4.1-flash` dan `classai/kai-baik` untuk peran yang direncanakan. Codex dipakai langsung untuk arsitektur, renderer, backend kritis dan review. Sonnet memimpin UI dan visual, GLM/DeepSeek mengerjakan unit repetitif, dan Kai-Baik menangani revisi kecil ketika tersedia. Cek daftar model di sesi sebelum memilih. Konfigurasi global tetap dikelola pemilik.

Rencanakan satu `.opencode/commands/<nama>.md` per command, dengan frontmatter `description` dan prompt `$ARGUMENTS` sebagai ID paket dan fokus. Semua perintah membaca `AGENTS.md`, kontrak yang relevan, dan scope paket sebelum bertindak. Default model mengikuti model sesi agar pemilihan bisa diperbarui. Command template hanya prompt, tanpa shell substitution atau kredensial.

| Command | Input dan keluaran |
| --- | --- |
| `/sitepulse-design` | `WP06A <fokus>` · Sonnet membaca referensi dan spesifikasi, menyusun keputusan visual dan bukti observasi. |
| `/sitepulse-build` | `<WP> <fokus>` · Implementasikan hanya file milik WP, jalankan cek acceptance, dan laporkan diff serta tes. Bawa paket Codex ke sesi Codex. |
| `/sitepulse-polish` | `WP06E <temuan>` · Perbaiki temuan screenshot tertentu. Sertakan gambar sebelum/sesudah dan cek ulang viewport. |
| `/sitepulse-test` | `<WP> <state>` · Jalankan suite/fokus yang ditetapkan. Catat perintah, passed/failed/blocked, viewport dan bukti. |
| `/sitepulse-review` | `<WP> <diff>` · Review read-only, utamakan temuan dengan severity dan file/baris. Codex menangani sign-off keamanan. |
| `/sitepulse-handoff` | `<WP> <penerima>` · Ringkas file, keputusan, hasil cek, blocker dan paket berikutnya. Handoff disiapkan di sesi. |

## Blocker dan paket berikutnya

- **Live** menunggu PSI key dan kuota efektif untuk proyek Preview/Production, Redis regional, domain uji berizin, akun/plan Vercel, aturan Firewall dengan hard spend limit, serta URL konsultasi resmi. Isolasi provider dan residual redirect dinilai saat sign-off. Konfirmasi syarat teknis Kai Launchpad Season 1, terutama apakah runtime wajib memakai ClassAI.
- **Visual** menunggu inspeksi langsung referensi utama. Desain dan fondasi dapat berjalan dari spesifikasi ini. WP06A mengulangi inspeksi dan mencatat sumber bila video/preview publik lain tersedia.
- **Tepat berikutnya — WP01**. Berikan GLM Flash paket `WP01 Fondasi` setelah pekerjaan implementasi diotorisasi. Buat scaffold Next.js App Router minimal, satu halaman shell, npm lockfile, kontrak TS dan state instrumen. Tambahkan template env tanpa nilai dan pertahankan `AGENTS.md`. Jalankan lint, typecheck dan build. Serahkan daftar file serta hasil cek. URL policy, provider calls, Redis, renderer, perintah OpenCode, deploy dan provisioning merupakan paket selanjutnya.
