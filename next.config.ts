import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The sidebar lives on the left; keep the dev-only indicator out of its footer.
  devIndicators: { position: "bottom-right" },
  // Section 19: the consent page can never be framed (clickjacking), cached or leaked as a referrer.
  headers: async () => [
    {
      source: "/oauth/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Cache-Control", value: "no-store" },
      ],
    },
  ],
};

export default nextConfig;
