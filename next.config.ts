import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Nothing is gained by advertising the framework version.
  poweredByHeader: false,

  // Playwright drives the dev server over 127.0.0.1; without this Next warns on
  // every cross-origin dev request.
  allowedDevOrigins: ["127.0.0.1"],

  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          // The launch URL carries the JWT in its query string, so referrer
          // leakage is a real concern. Stage 2B tightens this to `no-referrer`
          // on /launch specifically; this is the safe baseline everywhere else.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-DNS-Prefetch-Control", value: "off" },
        ],
      },
    ];
  },
};

export default nextConfig;
