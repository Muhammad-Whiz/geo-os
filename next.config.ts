import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // GEO-OS Phase 1 shared geospatial core. Keyless-first: the basemap uses
  // OpenStreetMap raster tiles and the MapLibre demo tiles, no provider keys.
  // Pragmatic CSP baseline for the first deploy (same discipline as the EC
  // precedent); tightening with nonces is tracked in the build ledger.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://demotiles.maplibre.org",
              "font-src 'self' https://demotiles.maplibre.org",
              "connect-src 'self' blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://demotiles.maplibre.org",
              "worker-src 'self' blob:",
              "frame-ancestors 'self'",
              "base-uri 'self'",
              "form-action 'self'",
              "object-src 'none'",
            ].join("; "),
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
    ];
  },
};

export default nextConfig;
