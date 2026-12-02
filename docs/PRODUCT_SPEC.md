# SitePulse by VERCUNO

SitePulse memberi pemilik website satu laporan audit halaman publik yang bisa langsung dipakai untuk menentukan perbaikan berikutnya. MVP Kai Launchpad Season 1 mengukur satu halaman dalam satu profil mobile dan menyajikan hasil dalam bahasa Inggris.

## Alur utama

1. Pengunjung memasukkan URL HTTP(S) publik atau domain tanpa skema. Path publik didukung. Form menjelaskan bahwa URL akan dikirim ke Google dan meminta pengguna menghindari URL sensitif. Query, fragmen, kredensial, alamat IP literal, dan port nonstandar ditolak.
2. `Run audit` menampilkan status menunggu Google, mempertahankan fokus dan menyediakan pesan jika URL ditolak, layanan lambat, atau kuota habis. Persentase progres hanya dapat ditampilkan jika ada data progres nyata. MVP memakai status tanpa persentase.
3. Hasil menampilkan skor kesehatan, empat skor Lighthouse mobile, LCP/CLS/TBT lab bila tersedia, pemeriksaan keamanan dasar, waktu pengukuran, domain asal dan domain yang benar-benar diaudit bila berbeda, serta maksimal lima rekomendasi berurutan. `Partial audit` menjelaskan kategori yang belum terukur.
4. Opsi `Create a shareable link` pada form berawal nonaktif. Opsi ini membuat laporan yang bisa dibuka siapa saja dengan tautannya selama tujuh hari. Tampilkan cakupan publik sebelum pengguna memilih. Halaman share memuat origin saja dan menyatakan bahwa path halaman tidak disertakan. Pemilik hasil dapat menjalankan kembali URL yang sama dengan opsi share untuk menerbitkan snapshot dari cache yang masih berlaku.
5. `View demo report` membuka `/demo` tanpa akses provider dan menampilkan `Demo · Sample data` pada ringkasan dan detail hasil. Kegagalan live menampilkan error live dan tautan demo yang terpisah. CTA `Book a VERCUNO consultation` tersedia di hasil live, demo, dan halaman share. Publikasi membutuhkan URL CTA resmi dari VERCUNO.

## Skor dan ketidaktersediaan

`sitepulse-v1` memakai kategori Lighthouse dengan bobot Performance 35, Accessibility 25, SEO 20, dan Best Practices 20. Untuk tiap kategori, terima hanya angka finite dalam rentang `[0, 1]`, termasuk `0`. Tampilkan `round(raw × 100)`, tetapi simpan presisi asli untuk agregat. Cakupan adalah jumlah bobot kategori tersedia, sebagai persentase dari 100. Jika minimal dua kategori tersedia dan cakupan ≥60%, hitung `round(100 × Σ(raw × bobot tersedia) / Σ(bobot tersedia))`. Beri label `Partial score · N% coverage` jika cakupan kurang dari 100%. Jika ambang tidak terpenuhi, tampilkan `Health score unavailable`, cakupan, dan kategori yang terukur. Contoh `0.80, 0.90, —, 0.70` memberi `81/100` dengan cakupan `80%`. Skor 0–49 `Needs attention`, 50–89 `Room to improve`, 90–100 `Strong`.

LCP (`ms`), CLS (`unitless`), dan TBT (`ms`) adalah diagnostik lab. Field data/CrUX dan INP berada di luar MVP dan tidak diestimasi. Skor Lighthouse merupakan pengukuran otomatis untuk satu halaman, dengan cakupan aksesibilitas dan SEO yang terbatas. Pemeriksaan keamanan dasar tampil terpisah dari skor agregat karena sebagian sinyal sudah tercakup oleh Lighthouse Best Practices. [Lighthouse](https://developer.chrome.com/docs/lighthouse) · [Skor aksesibilitas Lighthouse](https://developer.chrome.com/docs/lighthouse/accessibility/scoring)

## Rekomendasi dan cakupan rilis

- Gunakan katalog tindakan editorial berdasarkan ID yang diizinkan. Kandidat Lighthouse `largest-contentful-paint`, `total-blocking-time`, `cumulative-layout-shift`, `image-alt`, `color-contrast`, `document-title`, dan `meta-description` memerlukan mode `binary`/`numeric` dan skor valid <0.90. Skor <0.50 masuk `high`, sisanya `medium`. Sinyal HTTPS yang gagal masuk `high` dan strong HSTS yang gagal masuk `medium`. Urutkan menurut prioritas, dahulukan HTTPS dalam `high`, lalu urutkan menurut skor audit terendah dan ID secara leksikal. Hapus duplikat ID sebelum mengambil lima kandidat. Tiap item punya kondisi, dampak singkat, dan tindakan spesifik. Bila katalog tidak menemukan masalah, jelaskan cakupan temuan.
- AI opsional dan mati secara default. AI dapat menyarankan tindakan tambahan berdasarkan sinyal terstruktur. Peringkat, skor, bukti, dan tautan laporan berasal dari jalur deterministik.
- Rilis mencakup home, laporan hasil inline, `/demo`, dan `/r/[id]`. Akun, jadwal, crawl banyak halaman, desktop audit, riwayat pengguna, pembayaran, dan ekspor PDF berada di luar MVP.

Arahan visual dan acceptance lintas layar ada di [DESIGN_DIRECTION.md](DESIGN_DIRECTION.md). Rencana rilis ada di [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md).
