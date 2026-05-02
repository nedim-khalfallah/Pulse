import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: 'standalone',
  // ignoreBuildErrors: skip TypeScript type-checking during 'next build'
  // (type errors are caught in a dedicated CI step, not the Docker build)
  typescript: {
    ignoreBuildErrors: true,
  },
};

export default nextConfig;
