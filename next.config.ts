import type { NextConfig } from "next";

const nextConfig = {
  // Next's built-in redirect drops configured response headers. Preserve its
  // trailing-slash behavior while giving report redirects to the proxy.
  skipTrailingSlashRedirect: true,
  async redirects() {
    return [{ source: "/:path((?!r(?:/|$)).+)/", destination: "/:path", permanent: true }];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [{ key: "X-Content-Type-Options", value: "nosniff" }],
      },
      {
        // Protect framework fallback pages without replacing the policies set
        // by the explicitly handled routes.
        source: "/:path((?!demo(?:/|$)|api(?:/|$)|r(?:/|$)|_next(?:/|$)).+)",
        headers: [
          { key: "Content-Security-Policy", value: "base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
    ];
  },
} satisfies NextConfig;

export default nextConfig;
