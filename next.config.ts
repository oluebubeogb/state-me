import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  // Field officers need the camera and GPS on site-visit capture; citizens need GPS on the report form.
  { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=()" },
];

// Server actions check Origin against Host / X-Forwarded-Host, which Coolify's proxy sets correctly.
// If APP_URL is known at build time its host is allowed explicitly as well.
const appHost = (() => { try { return process.env.APP_URL ? new URL(process.env.APP_URL).host : null; } catch { return null; } })();

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: ["sharp", "@node-rs/argon2", "bullmq", "ioredis", "postgres", "pdfkit", "exceljs", "xlsx", "mammoth"],
  experimental: { serverActions: { bodySizeLimit: "30mb", ...(appHost ? { allowedOrigins: [appHost] } : {}) } },
  images: { unoptimized: true },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }, { key: "Service-Worker-Allowed", value: "/" }] },
    ];
  },
  turbopack: { rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } } },
};

export default nextConfig;
