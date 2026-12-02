# Digital Diagnostic Instrument

SitePulse membawa identitas ASCII × Dithering × ECG × VERCUNO. Hero menunjukkan fungsi dalam satu pandangan. Ruang kiri memuat headline, URL dan tindakan. Ruang kanan menampilkan satu kepala pemindai buatan SitePulse. Jejak ECG terbaca di belakang objek dan sisi luar form. Laporan beralih ke bidang Ivory yang tenang supaya ranking dan tindakan mudah dibaca.

> Every website has a pulse.  
> Find yours.

## Referensi dan asal-usul keputusan

Pada Phase 01, Playwright CLI dan Playwright dengan Chromium lokal gagal membuka preview. Browser alternatif juga tidak tersedia. Listing publik Pantokrator mendeskripsikan objek 3D bertipografi ASCII atau dither 1-bit, respons pointer, morphing, headline mono dengan dekode glyph dan efek dither saat scroll, serta animasi 30 fps yang berhenti offscreen. Ini deskripsi pembuat. Penempatan, pergerakan pointer aktual, durasi transisi, scroll dan perilaku tablet/mobile belum diamati langsung. Buka preview dengan Playwright pada awal WP06A, rekam desktop/tablet/mobile dan video atau frame berurutan untuk scroll/pointer, lalu perbarui bukti ini jika akses pulih. [Preview utama](https://dither-ascii-dither-3d-devtool-landing-page-v1.21st.app/) · [Listing 21st](https://wavesacrifice.21st.dev/%40panto/templates/dither-ascii-dither-3d-devtool-landing-page)

Gunakan metode transformasi cahaya menjadi glyph dan ketelitian ritme sebagai inspirasi. Bentuk, komposisi, glyph ramp, logika gerak, palet, struktur halaman dan kode SitePulse dibuat sendiri. Gunakan Linear untuk hierarki produk, Vercel Speed Insights untuk label dan konteks pengukuran, DebugBear untuk akses langsung ke input alat, dan melon studio untuk tipografi editorial dan ritme ruang. [Linear](https://linear.app/) · [Vercel Speed Insights](https://vercel.com/docs/speed-insights) · [DebugBear](https://www.debugbear.com/tools) · [melon studio](https://melon.studio/)

## Sistem visual

| Token | Peran |
| --- | --- |
| Midnight Black `#090C12` | Latar instrumen dan teks laporan. |
| Electric Blue `#205BFF` | Sinyal ECG, focus ring pada gelap, serta isi tombol utama dengan teks Ivory. |
| Ivory `#F5F4ED` | Headline dan label utama pada gelap, bidang isi laporan. |
| Cantaloupe Orange `#FF965C` | Aksen perhatian pada gelap dan dekorasi. Pakai teks Midnight pada lencana Orange. |

Gunakan Instrument Serif pada headline dengan ukuran `clamp(3rem, 7.2vw, 7.5rem)` dan line-height `0.94`. Manrope untuk copy, label, navigasi, dan tindakan. Monospace sistem dengan tabular numerals untuk unit, waktu, dan hasil diagnostik. Gunakan scroll native, garis pemisah 1 px, radius 4 px pada kontrol, lebar konten maksimal 1280 px, dan 24–56 px safe inset. Hasil memuat satu strip empat kategori di atas temuan dan rekomendasi berbentuk daftar. Pada tablet, kolom teks lebih lebar daripada objek. Pada mobile, form tetap sebelum objek dan skor menjadi dua kolom. Tampilkan CTA konsultasi sesudah rekomendasi.

GSAP mengatur satu intro lapisan visual berdurasi 450–650 ms setelah halaman siap. Headline, form, status dan fokus tersedia sejak awal. Motion mengatur transisi hasil/status 160–240 ms dan menghindari animasi elemen yang sudah dimiliki GSAP. Setelah scroll, aksen mengalihkan mata dari instrumen gelap ke laporan Ivory dengan satu transisi ringan opsional, tanpa pinning atau pengambilalihan scroll. Gunakan salinan yang spesifik pada audit, status API dan CTA nyata. Singkirkan pola card generik, gradien ungu, glassmorphism, animasi melayang, angka/testimoni rekaan, terminal dekoratif, dan kontrol yang tidak mengubah sesuatu.

## ECG · WP06B

Canvas 2D dipilih untuk menggambar satu jejak yang bergerak terus tanpa membuat node atau menjalankan rekonsiliasi React per frame. Canvas hanya berada di hero dan bersifat dekoratif (`aria-hidden`, `pointer-events: none`, tanpa label BPM/nilai skor atau audio). Latar memakai grid CSS halus dengan garis utama tiap lima sel. Bentuk satu siklus terdiri dari baseline, gelombang P rendah, Q turun, R tajam naik, S turun, segmen mendatar, dan gelombang T lebar. Gambar sweep kiri ke kanan dengan kepala terang, glow biru tipis dan jejak memudar sekitar seperempat lebar viewport canvas. Jarak antarbeat sedikit bervariasi secara deterministik dan phase berlanjut saat state berubah. Lindungi area copy dengan mask atau latar solid. [Optimasi Canvas 2D](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas)

| State UI nyata | Perilaku dekoratif yang diusulkan |
| --- | --- |
| `idle` | Biru lembut, siklus sekitar 1.10 s. |
| `input-focus` | Biru sedikit lebih terang, sekitar 1.00 s. |
| `running` | Sweep lebih tegas, sekitar 0.78 s selama request pending. |
| `success` | Satu aksen terang sekitar 0.92 s saat hasil diterima, lalu kembali ke ritme tenang. |
| `error` | Satu kepala sweep Orange saat error muncul, lalu ritme tenang sekitar 1.25 s. |

`running`, `success`, dan `error` mengalahkan fokus. Fokus ulang atau edit setelah hasil/error mengembalikan state ke idle/input-focus. State `success` termasuk hasil partial yang berhasil diterima. Transisi state dilunakkan dalam 200–300 ms tanpa reset phase. Tampilan status tetap di DOM dengan `aria-live` dan fokus error yang sesuai. Entry point `src/components/instrument/ecg/EcgCanvas.tsx` menerima `{ state: InstrumentState, paused: boolean }`. `InstrumentState` dimiliki WP01.

## Objek ASCII · WP06C

Bentuk asli berupa kepala pemindai bersudut dengan celah horizontal dan tiga bidang bertingkat. Proyeksikan mesh prosedural sederhana menjadi grid Canvas 2D. Kedalaman dan pencahayaan memilih ramp glyph dari spasi hingga karakter padat. Mode `Dither` memakai matriks ambang 4×4 pada luminansi yang sama. Satu kontrol `ASCII / Dither` benar-benar mengganti tampilan, dapat dipakai dengan keyboard dan touch, serta menandai mode terpilih. Pointer halus di dalam bounds objek memberi tilt maksimum 8° dan kembali dalam 180–260 ms pada pointer exit. Touch tetap bisa mengganti mode dan bebas scroll. Gunakan bentuk sendiri tanpa mesh dari referensi, cursor pengganti atau shader eksternal. Grid maksimum 96×48 desktop dan 56×28 mobile. Cap 24 fps desktop dan 20 fps mobile. Render satu gambar karakter statis bila Canvas tidak tersedia. Entry point `src/components/instrument/ascii/AsciiDiagnostic.tsx` menerima `{ paused: boolean }` dan memiliki kontrol mode lokal. Pembungkus dipasang WP06D.

## Performa, aksesibilitas dan gate visual

- Cap DPR masing-masing canvas pada 2 dan cap buffer ECG pada 2 juta piksel. ECG maksimum 60 fps desktop dan 30 fps mobile. Cache geometri serta glyph dan hindari pengukuran layout per frame. Gunakan `ResizeObserver`, `IntersectionObserver` dan `visibilitychange` untuk resize/suspend, satu loop per renderer, cleanup listener/observer dan cancel RAF pada unmount. Kurangi kerja ketika hanya sebagian panel tampak. Saat keluar viewport, tab hidden, user menekan `Pause animation`, atau `prefers-reduced-motion: reduce`, gambar satu frame bermakna lalu hentikan loop dan tilt. Sediakan satu tombol pause yang terlihat, keyboard-accessible, dan mengendalikan kedua renderer.
- Ambil screenshot di 1440×900, 834×1112, dan 390×844. Pada setiap ukuran simpan hero idle, hasil sukses/partial serta error. Ambil running dan dua mode objek minimal di desktop, reduced motion di mobile, dan cek keyboard di ketiga ukuran. Gunakan fixture stabil dan clock/timestamp tetap untuk review, serta sediakan rekaman 10 detik untuk menguji P–QRS–T, sweep, perubahan state, dan scroll. Simpan bukti test/PR tanpa menambahkan screenshot ke sumber aplikasi.
- Lulus bila form utuh sebelum fold pada ketiga viewport, dan pada lebar 320 px tidak ada scroll horizontal atau overlap. Ukuran target utama ≥44×44 CSS px, body ≥16 px, kontras teks normal ≥4.5:1 dan fokus/batas kontrol relevan ≥3:1. Warna tidak menjadi satu-satunya sinyal status. Fixture, `Pause animation`, focus order, mode dan CTA berfungsi pada semua ukuran. Layout shift intro ≤0.05.
- Ukur setelah warm-up 3 detik selama 10 detik pada desktop dan viewport 390 px dengan Chrome throttling 4× CPU. Target p95 kerja renderer gabungan ≤8 ms desktop dan ≤12 ms mobile pada frame yang menggambar keduanya. P95 interval gambar ECG ≤22 ms desktop dan ≤50 ms mobile. Catat hardware, browser dan metode profiling. Target 0 frame berulang dalam jendela 2 detik saat hidden/offscreen/paused setelah frame transisi, lalu satu loop saat kembali visible. Jika budget gagal, turunkan kepadatan ASCII, glow, atau update rate sebelum menambah dependensi.
- Lakukan dua putaran screenshot dan perbaikan. Sonnet menyerahkan visual pertama. Codex memeriksa komposisi, fungsionalitas, aksesibilitas dan performa sebelum sign-off. Temuan hierarki, tabrakan, atau interaksi harus punya bukti gambar dan cek ulang.
