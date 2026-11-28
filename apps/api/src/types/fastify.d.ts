import type { AuthClaims } from '../security/auth';

declare module 'fastify' {
  interface FastifyRequest {
    user?: AuthClaims;
  }
}

export {};
