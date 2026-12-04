# Retest independen WP08

Jalankan dari root repo melalui OpenCode pada mesin lokal dengan Node 22 dan dependensi lockfile terpasang. Gunakan konfigurasi tanpa kredensial produksi dan matikan live audit.

```sh
node --version
export AUDITS_ENABLED=false NEXT_TELEMETRY_DISABLED=1
npm test
npm run lint
npm run typecheck
npm run build
git diff --check
git status --short --branch --untracked-files=all
```

Gunakan Turbopack dari perintah build kanonis. Bila runner menolak socket IPC tsx, tes yang sama dengan guard offline dapat diperiksa per file. Catat kegagalan perintah kanonis secara terpisah.

```sh
find tests -name '*.test.ts' -exec sh -c '
  for test_file do
    node --import tsx --import ./tests/bootstrap.mjs "$test_file" || exit 1
  done
' sh {} +
```

## Browser dan profil renderer

Setelah build lulus, jalankan di terminal pertama.

```sh
AUDITS_ENABLED=false NEXT_TELEMETRY_DISABLED=1 npm run start -- --hostname 127.0.0.1 --port 16808
```

Di terminal kedua, gunakan Playwright Core yang sudah terpasang. Contoh path berikut sesuai instalasi global Playwright CLI yang membundel Playwright Core.

```sh
export PLAYWRIGHT_CORE_PATH="$(npm root -g)/@playwright/cli/node_modules/playwright-core/index.mjs"
export WP08_BASE_URL=http://127.0.0.1:16808
export WP08_OUTPUT_DIR="$(mktemp -d)"
export WP08_FIXTURE_DIR="$WP08_OUTPUT_DIR/fixtures"
unset WP08_HTTP_BRIDGE WP08_HEADLESS WP08_CHROMIUM_PATH
mkdir -p "$WP08_FIXTURE_DIR"
node --import tsx --import ./tests/bootstrap.mjs tests/e2e/make-intercept-fixtures.ts "$WP08_FIXTURE_DIR"
node tests/e2e/wp08-regression.mjs
node tests/e2e/wp08-regression.mjs --profile | tee "$WP08_OUTPUT_DIR/profile.log"
```

Profil memakai Chrome biasa dengan jendela terlihat. Biarkan halaman aktif dan catat versi Chrome, model perangkat, refresh rate layar serta ukuran viewport. Per mode, profiler menunggu 3 detik lalu mengukur 10 detik. Mode idle menjeda kedua renderer. Mode ECG menyembunyikan canvas ASCII dan memastikan tidak ada draw ASCII. Mode gabungan menjalankan masing-masing ASCII dan Dither. Interval browser rAF dibandingkan dengan interval draw ECG. Durasi yang dicatat adalah callback JavaScript yang menggambar canvas, sehingga biaya raster/compositor perlu trace terpisah jika dicurigai. Bandingkan p95 interval ECG ≤22 ms desktop dan ≤50 ms mobile serta biaya gabungan ≤8 ms desktop dan ≤12 ms mobile pada throttle CPU 4×.

## Redis 7 disposable

Gunakan hanya container Redis 7 disposable yang telah diotorisasi, terikat ke `127.0.0.1:16379` dan dilindungi kata sandi khusus instance. Ambil identitas proses dari dalam container agar endpoint yang salah ditolak sebelum skenario menulis key. Ganti nama container jika berbeda. Isi variabel kata sandi hanya dengan kata sandi instance disposable, berupa 22–128 karakter base64url.

```sh
SITEPULSE_REDIS_CONTAINER=sitepulse-wp08-redis
export REDIS_LIVE_URL="redis://:${SITEPULSE_REDIS_PASSWORD}@127.0.0.1:16379/0"
export REDIS_LIVE_DISPOSABLE_RUN_ID="$(
  docker exec -e REDISCLI_AUTH="$SITEPULSE_REDIS_PASSWORD" "$SITEPULSE_REDIS_CONTAINER" redis-cli --raw INFO server | tr -d '\r' | sed -n 's/^run_id://p'
)"
node --import tsx --import ./tests/store/redis-live-loader.mjs tests/store/redis-live.mjs
unset REDIS_LIVE_URL REDIS_LIVE_DISPOSABLE_RUN_ID SITEPULSE_REDIS_PASSWORD
```

Harapkan 11 skenario lulus dan laporan sentinel bertahan setelah cleanup. Loader ini khusus harness lokal. Suite kanonis selalu memakai `tests/bootstrap.mjs`.
