/** @type {import('next').NextConfig} */
const backendUrl = (process.env.BACKEND_URL?.trim() || "http://127.0.0.1:4000").replace(/\/+$/, "");

const nextConfig = {
  output: "standalone",
  poweredByHeader: false,
  // Native/ESM-heavy parsers must not be bundled.
  serverExternalPackages: ["pdfjs-dist", "mammoth", "exceljs"],
  experimental: {
    // Cap build workers by available memory so high-core machines do not exhaust RAM.
    memoryBasedWorkersCount: true,
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${backendUrl}/api/:path*`,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      {
        source: "/api/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "default-src 'none'; frame-ancestors 'none'" },
          { key: "Cache-Control", value: "no-store" },
        ],
      },
    ];
  },
};

export default nextConfig;
