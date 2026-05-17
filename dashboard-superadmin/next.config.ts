import type { NextConfig } from "next";

// basePath is only needed when deployed behind Nginx (Docker).
// In local dev (npm run dev) there is no reverse proxy, so basePath
// would break asset loading at localhost:3002.
// Set  DEPLOY_MODE=docker  in the container environment to enable it.
const isDocker = process.env.DEPLOY_MODE === 'docker';

const nextConfig: NextConfig = {
  output: 'standalone',
  ...(isDocker ? { basePath: '/superadmin' } : {}),
  typescript: {
    ignoreBuildErrors: true,
  },
};

export default nextConfig;
