# Kontrak API v1

## POST `/api/audits`

Same-origin JSON dengan body maksimum 4 KiB. Terima field yang dikenal saja. `url` wajib dan maksimum 2.048 karakter setelah trim dan setelah normalisasi. `share` dan `includeAi` default `false`. Lihat kebijakan URL di [SECURITY_REQUIREMENTS.md](SECURITY_REQUIREMENTS.md).

```ts
export type AuditRequest = { url: string; share?: boolean; includeAi?: boolean };
export type Category = 'performance' | 'accessibility' | 'seo' | 'bestPractices';
export type MissingReason = 'not_reported' | 'invalid_data' | 'not_applicable';
export type Metric =
  | { status: 'available'; value: number }
  | { status: 'unavailable'; reason: MissingReason };
export type SecurityCheck =
  | { status: 'pass' | 'needs_attention' }
  | { status: 'unavailable'; reason: MissingReason };
export type HealthScore =
  | { status: 'complete' | 'partial'; score: number; coveragePercent: number }
  | { status: 'unavailable'; reason: 'insufficient_coverage'; coveragePercent: number };
export type SignalId =
  | 'largest-contentful-paint' | 'total-blocking-time' | 'cumulative-layout-shift'
  | 'image-alt' | 'color-contrast' | 'document-title' | 'meta-description'
  | 'is-on-https' | 'has-hsts';
export type Recommendation = {
  signalId: SignalId;
  priority: 'high' | 'medium';
  title: string;
  impact: string;
  action: string;
};
export type AuditSnapshot = {
  schemaVersion: 1;
  scoringVersion: 'sitepulse-v1';
  source: 'psi' | 'demo';
  strategy: 'mobile';
  status: 'complete' | 'partial';
  observedAt: string;
  target: { submittedOrigin: string; auditedOrigin: string };
  lighthouseVersion: string;
  categories: Record<Category, Metric>;
  lab: { lcpMs: Metric; cls: Metric; tbtMs: Metric };
  security: { https: SecurityCheck; strongHsts: SecurityCheck };
  health: HealthScore;
  recommendations: Recommendation[];
};
export type ShareOutcome =
  | { status: 'not_requested' }
  | { status: 'created'; path: `/r/${string}`; expiresAt: string }
  | { status: 'unavailable'; reason: 'rate_limited' | 'store_unavailable' };
export type AiOutcome =
  | { status: 'not_requested' }
  | { status: 'available'; suggestions: Array<{ signalId: SignalId; action: string }> }
  | { status: 'unavailable'; reason: 'disabled' | 'no_findings' | 'rate_limited' | 'provider_error' };
export type AuditResponse = {
  audit: AuditSnapshot & { source: 'psi' };
  cache: 'hit' | 'miss';
  share: ShareOutcome;
  ai: AiOutcome;
};
export type AuditErrorCode =
  | 'INVALID_REQUEST' | 'INVALID_ORIGIN' | 'BODY_TOO_LARGE' | 'UNSUPPORTED_MEDIA_TYPE'
  | 'TARGET_NOT_PUBLIC' | 'TARGET_UNVERIFIABLE' | 'FINAL_TARGET_REJECTED'
  | 'AUDIT_IN_PROGRESS' | 'RATE_LIMITED' | 'AUDITS_DISABLED' | 'DEPENDENCY_UNAVAILABLE'
  | 'PSI_UNAVAILABLE' | 'AUDIT_FAILED' | 'UPSTREAM_TIMEOUT' | 'INTERNAL_ERROR';
export type AuditErrorResponse = {
  error: { code: AuditErrorCode; message: string; requestId: string };
};
```

`200` mencakup satu hingga empat kategori yang valid. `status: 'complete'` berarti keempat kategori tersedia. Cakupan lab atau keamanan dilaporkan masing-masing. Skor kategori adalah bilangan bulat 0–100. Metrik lab terukur adalah angka finite nonnegatif. Waktu berupa ISO 8601 UTC. Hasil cache mempertahankan `observedAt`. Respons `Cache-Control: no-store` dan payload snapshot maksimum 32 KiB. `includeAi: true` pada rilis dasar menghasilkan `ai.status: 'unavailable'` dengan `reason: 'disabled'` tanpa memanggil AI.

| HTTP | Kode dan makna |
| --- | --- |
| 400/403 | `INVALID_REQUEST` untuk JSON/schema/format URL. `INVALID_ORIGIN` untuk origin permintaan berbeda atau hilang. |
| 413/415 | `BODY_TOO_LARGE` atau `UNSUPPORTED_MEDIA_TYPE`. |
| 422 | `TARGET_NOT_PUBLIC` untuk target terlarang, `TARGET_UNVERIFIABLE` jika DNS tak memberikan hasil publik, `FINAL_TARGET_REJECTED` untuk tujuan akhir yang melanggar validasi. |
| 409 | `AUDIT_IN_PROGRESS` jika URL sama sedang diproses dan belum memiliki snapshot yang bisa dipakai. |
| 429 | `RATE_LIMITED` untuk batas SitePulse. |
| 502 | `AUDIT_FAILED` jika tidak ada kategori valid, respons provider rusak, atau Lighthouse gagal mengaudit. |
| 503 | `AUDITS_DISABLED`, `DEPENDENCY_UNAVAILABLE` untuk Redis/config yang gagal, atau `PSI_UNAVAILABLE` untuk provider unavailable, key ditolak, atau kuota Google habis. |
| 504/500 | `UPSTREAM_TIMEOUT` pada batas tunggu PSI, `INTERNAL_ERROR` untuk kegagalan tak terduga. |

Sertakan `Retry-After` dengan detik bulat positif untuk 409/429. UI menyampaikan kapan pengguna bisa mencoba kembali tanpa retry otomatis. Error memakai pesan buatan SitePulse dan ID korelasi acak.

## GET `/r/[id]` dan `/demo`

`/r/[id]` adalah halaman HTML dari satu `AuditSnapshot` live yang immutable. ID merupakan 16 byte acak kriptografis dalam 22 karakter base64url tanpa padding. Validasi format dan encoding kanonis sebelum lookup. ID invalid, expired, atau tidak dikenal menghasilkan HTTP 404 generik. Route Handler menyelesaikan lookup dan render dokumen statis sebelum mengirim respons. Store gagal menampilkan pesan coba lagi dengan HTTP 503. Halaman mengirim `Cache-Control: private, no-store`, `Referrer-Policy: no-referrer`, dan `X-Robots-Tag: noindex, nofollow`. `/demo` membaca fixture lokal dengan `source: 'demo'`, tidak memakai endpoint audit dan tidak membuat share ID. Link `/demo` sendiri boleh disalin. [Next.js Route Handlers](https://nextjs.org/docs/app/getting-started/route-handlers)
