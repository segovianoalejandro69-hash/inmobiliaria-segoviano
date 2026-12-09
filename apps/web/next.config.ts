import path from 'node:path';
import type { NextConfig } from 'next';

/**
 * El monorepo tiene más de un package-lock.json. Fijamos la raíz de trazado
 * para que Next.js no adivine la carpeta equivocada al desplegar en Vercel.
 */
const nextConfig: NextConfig = {
  outputFileTracingRoot: path.resolve(process.cwd(), '../..'),
  reactStrictMode: true,
  poweredByHeader: false,
};

export default nextConfig;
