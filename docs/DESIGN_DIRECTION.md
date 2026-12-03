# Digital Diagnostic Instrument

SitePulse membawa identitas ASCII × Dithering × ECG × VERCUNO. Hero menunjukkan fungsi dalam satu pandangan. Ruang kiri memuat headline, URL dan tindakan. Ruang kanan menampilkan satu kepala pemindai buatan SitePulse. Jejak ECG terbaca di belakang objek dan sisi luar form. Laporan beralih ke bidang Ivory yang tenang supaya ranking dan tindakan mudah dibaca.

> Every website has a pulse.  
> Find yours.

## Referensi dan asal-usul keputusan

Akses pulih pada WP06A. `playwright-cli open <preview> --browser=chrome` berhasil memuat halaman (judul `Glyph — Ship from the terminal`, 0 pesan console). `curl -I` menghasilkan 405 dari Cloudflare, tetapi GET normal. Bukti di bawah dibedakan menjadi **[V]** terverifikasi lewat Playwright pada WP06A, **[K]** dibaca dari bundle JS/CSS publik, **[D]** deskripsi publik yang belum diamati, dan **[U]** usulan SitePulse. Screenshot referensi disimpan di folder temp sesi, bukan di repo, dan tidak boleh disalin ke sumber aplikasi.

**Komposisi dan ruang [V].** Desktop 1440×900: header fixed 57 px dengan nav 1320 px; kolom copy mulai x=92 selebar 601 px, objek di kanan x≈718 selebar 629 px dan tinggi 540 px; ruang kosong ≈170 px di atas badge. Urutan vertikal badge, headline tiga baris, satu paragraf, CTA ganda. Panel `theme:` fixed di tengah bawah (535×38 px) terbaca sebagai alat demo, bukan bagian produk. Desain satu halaman dengan section bernomor `// 01 — WORKFLOW`, `// 02 — PLATFORM`. Tinggi dokumen 4927 px desktop, 6564 px di 834 px dan 7554 px di 393 px.

**Tipografi [V].** Headline Martian Mono 500, 77.76 px, line-height 79.3 px (≈1.02), tracking −0.06em, warna `#D7E4D6`, caret blok ber-aksen setelah kata terakhir. Paragraf Geist 18/29 px warna `#6F806E`. Nav dan label Geist Mono 13 px. Label panel 11 px uppercase tracking 0.12em. Di 834 px headline 45 px, di 393 px 38.4 px.

**Teknik ASCII dan dither [K].** Ramp 14 glyph `" .,:;-=+*x#%@"`. Dither memakai matriks ambang Bayer 4×4 pada luminansi, digambar ke canvas `image-rendering: pixelated`. Bentuk torus, blob, cube, knot dibangun dari signed distance function dan dishading dengan difus, rim, dan specular. ASCII dirender di `<pre>` 10 px/11.8 px dengan text-shadow glow aksen 8 px. Objek berupa `role=img` dengan `aria-label` dan isi `aria-hidden`. Kontrol `ascii/dither` berupa radio, bentuk berupa button `aria-pressed`. Petunjuk `MOVE YOUR MOUSE` terbaca di panel.

**Pointer [V][K].** Pointer move di dalam dan di luar panel serta pergantian mode dan bentuk dijalankan. Listener `pointermove` pada window dibersihkan saat unmount. Besaran tilt dan easing tidak diukur numerik.

**Timing dan scroll [V][K].** Intro headline mendekode glyph acak menjadi teks final per baris dengan jeda 0, 0.25 dan 0.45 s [K]. Frame 200, 500 dan 1000 ms menunjukkan glyph acak yang bertahap menjadi teks final. Paragraf muncul dengan naik 12 px selama 0.9 s, easing `cubic-bezier(.22,1,.36,1)`, jeda 0.9 s. Transisi kontrol 150 ms `cubic-bezier(.4,0,.2,1)`. Heading section memakai dekode yang sama saat masuk viewport, dan terminal mengetik `glyph init support-bot` per karakter dengan caret. Scroll native tanpa pinning pada frame yang diambil. Frame rate 30 fps dan penghentian offscreen **[D]**, loop RAF dan `IntersectionObserver` terlihat di bundle namun p95 frame belum diukur.

**Responsif [V].** Tablet 834×1112: copy lalu objek penuh lebar 792×460 px di bawahnya, tanpa scroll horizontal. Mobile iPhone 15 (393 px, pointer coarse): copy, CTA, lalu objek 351×340 px, tanpa overflow. Pada reduced motion objek berhenti pada satu frame statis dan teks headline langsung final. Cacat yang tidak boleh diwarisi: chip tema 26×22 px, `ascii/dither` 60×24.5 px, `get started` 116×33.5 px, semuanya di bawah 44 px. Panel tema fixed menimpa header panel objek pada mobile. Kontras referensi bukan bagian gate SitePulse; gunakan hanya pasangan token SitePulse yang lulus pada tabel di bawah.

**Batas bukti.** Tidak ada video. Frame berurutan hanya untuk intro desktop. Interaksi tablet dan touch objek tidak diuji. Ukuran tilt, durasi dekode scroll dan FPS aktual tidak diukur. Sumber publik lain: [Preview utama](https://dither-ascii-dither-3d-devtool-landing-page-v1.21st.app/) · [Listing 21st](https://wavesacrifice.21st.dev/%40panto/templates/dither-ascii-dither-3d-devtool-landing-page). Deskripsi Phase 01 dari listing tetap berstatus **[D]** untuk hal yang belum tercantum di atas.

Gunakan metode transformasi cahaya menjadi glyph dan ketelitian ritme sebagai inspirasi. Bentuk, komposisi, glyph ramp, logika gerak, palet, struktur halaman dan kode SitePulse dibuat sendiri. Gunakan Linear untuk hierarki produk, Vercel Speed Insights untuk label dan konteks pengukuran, DebugBear untuk akses langsung ke input alat, dan melon studio untuk tipografi editorial dan ritme ruang. [Linear](https://linear.app/) · [Vercel Speed Insights](https://vercel.com/docs/speed-insights) · [DebugBear](https://www.debugbear.com/tools) · [melon studio](https://melon.studio/)

## Sistem visual

| Token | Peran |
| --- | --- |
| Midnight Black `#090C12` | Latar instrumen dan teks laporan. |
| Electric Blue `#205BFF` | Sinyal ECG, focus ring pada gelap, serta isi tombol utama dengan teks Ivory. |
| Ivory `#F5F4ED` | Headline dan label utama pada gelap, bidang isi laporan. |
| Cantaloupe Orange `#FF965C` | Aksen perhatian pada gelap dan dekorasi. Pakai teks Midnight pada lencana Orange. |

Turunan warna teks yang diizinkan: `Muted on Midnight #A3A6AC` dan `Muted on Ivory #62676F`. Jangan mengurangi opacity teks di bawah nilai yang telah diverifikasi; uji ulang warna hasil compositing bila opacity berubah.

Rasio berikut dihitung pada WP06A dengan WCAG 2.x relative luminance: kanal sRGB dinormalisasi, `c <= 0.04045` memakai `c / 12.92`, selain itu `((c + 0.055) / 1.055) ^ 2.4`; `L = 0.2126R + 0.7152G + 0.0722B`; rasio `(Llighter + 0.05) / (Ldarker + 0.05)`. Ambang AA: teks normal ≥4.5:1; teks besar ≥3:1 (minimal 24 CSS px regular atau 18.66 CSS px bold); komponen UI dan objek grafis esensial ≥3:1 terhadap warna yang berdampingan.

| Foreground / background | Rasio | Penggunaan yang diizinkan |
| --- | ---: | --- |
| Ivory / Midnight | 17.751:1 | Teks normal dan besar, ikon, batas kontrol. |
| Muted on Midnight / Midnight | 8.022:1 | Copy sekunder dan label pada gelap. |
| Orange / Midnight | 9.105:1 | Teks perhatian, ikon, batas kontrol pada gelap. |
| Ivory / Electric Blue | 4.759:1 | Teks normal dan besar pada tombol Blue. |
| Midnight / Orange | 9.105:1 | Teks dan ikon pada lencana Orange. |
| Midnight / Ivory | 17.751:1 | Teks dan ikon laporan. |
| Muted on Ivory / Ivory | 5.163:1 | Copy sekunder dan metadata laporan. |
| Electric Blue / Ivory | 4.759:1 | Link, fokus dan batas kontrol pada bidang Ivory. |
| Electric Blue / Midnight | 3.730:1 | Hanya grafis esensial, fokus/batas kontrol dan teks besar; bukan teks normal. ECG dekoratif tidak memiliki syarat kontras informasi. |
| Orange / Ivory | 1.950:1 | Tidak lulus untuk teks maupun indikator esensial; jangan gunakan pasangan ini untuk informasi. |
| Electric Blue / Orange | 2.441:1 | Tidak lulus; jangan tumpuk teks, fokus atau batas kontrol dengan pasangan ini. |

Focus ring harus memiliki jarak atau warna pembatas agar kontrasnya diukur terhadap warna yang benar-benar berdampingan. Disabled control dikecualikan dari WCAG contrast, tetapi statusnya tetap harus terbaca dan tidak boleh menjadi satu-satunya penjelasan tindakan. Nilai di atas adalah verifikasi matematis token, bukan bukti axe pada UI yang belum diimplementasikan.

Gunakan Instrument Serif pada headline dengan ukuran `clamp(3rem, 7.2vw, 7.5rem)` dan line-height `0.94`. Manrope untuk copy, label, navigasi, dan tindakan. Monospace sistem dengan tabular numerals untuk unit, waktu, dan hasil diagnostik. Gunakan scroll native, garis pemisah 1 px, radius 4 px pada kontrol, lebar konten maksimal 1280 px, dan 24–56 px safe inset. Hasil memuat satu strip empat kategori di atas temuan dan rekomendasi berbentuk daftar. Pada tablet, kolom teks lebih lebar daripada objek. Pada mobile, form tetap sebelum objek dan skor menjadi dua kolom. Tampilkan CTA konsultasi sesudah rekomendasi.

Intro glyph memakai requestAnimationFrame selama 450–650 ms setelah halaman siap. Headline, form, status dan fokus tersedia sejak awal. CSS mengatur transisi kontrol dan reveal ringan. Hasil dan pengumuman status tersedia saat lifecycle request berubah. Jika memakai transisi visual pada hasil atau status, pertahankan durasi 160–240 ms tanpa menunda isi atau fokus. Renderer Canvas mengelola transisi sinyal dekoratif secara mandiri. Setelah scroll, aksen mengalihkan mata dari instrumen gelap ke laporan Ivory dengan satu transisi ringan opsional, tanpa pinning atau pengambilalihan scroll. Gunakan salinan yang spesifik pada audit, status API dan CTA nyata. Singkirkan pola card generik, gradien ungu, glassmorphism, animasi melayang, angka/testimoni rekaan, terminal dekoratif, dan kontrol yang tidak mengubah sesuatu.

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
