import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // The badge sits bottom-left by default, over the sidebar theme toggle.
  devIndicators: { position: "bottom-right" },
  partialPrefetching: true,
  // No other site may frame these pages (clickjacking), browsers may not guess file types, and
  // links to other sites don't carry the page address (which can hold a form id).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
