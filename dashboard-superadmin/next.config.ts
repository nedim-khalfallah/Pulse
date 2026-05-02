import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: 'standalone',
  // Prevents Docker build failures due to TS type errors and ESLint warnings.
  // Type-checking and linting run as separate CI steps, not as build blockers.
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
