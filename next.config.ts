import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  reactStrictMode: false,
  typescript: {
    ignoreBuildErrors: false,
  },
  // sql.js ships a wasm binary read from node_modules at runtime (GeoPackage
  // driver); keeping the package external avoids bundler wasm resolution, and
  // the file tracing include ships the binary in serverless bundles.
  serverExternalPackages: ["sql.js"],
  outputFileTracingIncludes: {
    "/api/geoos/datasets": ["./node_modules/sql.js/dist/sql-wasm.wasm"],
    "/api/geoos/built": ["./tests/fixtures/built-karachi-dem.json", "./tests/fixtures/built-karachi-parcels.json", "./tests/fixtures/built-karachi-streets.json", "./tests/fixtures/built-karachi-landuse.json", "./tests/fixtures/built-karachi-facilities.json"],
  },
  // Security headers for a surveillance portal: deny framing, nosniff,
  // strict referrer, lock down browser features. CSP keeps Next.js inline
  // bootstrap working (unsafe-inline) without allowing remote script origins.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=(), payment=()",
          },
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data: blob: https://*.tile.openstreetmap.org https://server.arcgisonline.com https://*.basemaps.cartocdn.com https://gibs.earthdata.nasa.gov",
              "media-src 'self' blob:",
              "connect-src 'self'",
              "font-src 'self' data:",
              "object-src 'none'",
              "base-uri 'self'",
              "frame-ancestors 'none'",
            ].join("; "),
          },
        ],
      },
    ];
  },
};

export default nextConfig;
