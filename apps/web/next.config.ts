import type { NextConfig } from 'next';

/** Configuración estándar de Next.js: sin custom server, desplegable en Vercel. */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: 'standalone',
};

export default nextConfig;
