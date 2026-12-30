import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const isDev = process.env.NODE_ENV !== "production";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Allow atomic deploys: build into NEXT_DIST_DIR (.next-build) then swap the
  // symlink/dir before reloading PM2 so the running server never reads a
  // half-written build.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  turbopack: {
    // apps/web is nested in the monorepo root with its own package-lock;
    // pin the root so Turbopack does not trace the whole workspace.
    root: __dirname,
  },
  ...(isDev && {
    allowedDevOrigins: ["academy.test", "*.academy.test"],
  }),
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
      },
    ],
    formats: ["image/webp"],
  },
  async rewrites() {
    if (!isDev) return [];
    return [
      {
        source: "/api/:path*",
        destination: "http://localhost:8000/api/:path*",
      },
      {
        source: "/sanctum/:path*",
        destination: "http://localhost:8000/sanctum/:path*",
      },
    ];
  },
};

export default withNextIntl(nextConfig);
