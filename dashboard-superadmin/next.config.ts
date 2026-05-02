import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: 'standalone',
  // Mount at /superadmin so Nginx can route it correctly.
  // Without this, Next.js generates /_next/static/... asset URLs which
  // Nginx routes to the admin container instead of the superadmin container.
  basePath: '/superadmin',
  // ignoreBuildErrors: skip TypeScript type-checking during 'next build'
  // (type errors are caught in a dedicated CI step, not the Docker build)
  typescript: {
    ignoreBuildErrors: true,
  },
};

export default nextConfig;
