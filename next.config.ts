import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  poweredByHeader: false,
  outputFileTracingIncludes: {
    "/": ["./data/destinos.sqlite", "./data/destinos-demo.sql", "./data/plano-bodega.json"],
    "/api/logistica/destinos": ["./data/destinos.sqlite", "./data/destinos-demo.sql"],
  },
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  async headers() {
    const privateRoutes = ["/", "/login", "/api/:path*"];
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
      ...privateRoutes.map((source) => ({
        source,
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      })),
    ];
  },
};

export default config;
