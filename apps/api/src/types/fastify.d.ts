import type { Role } from '@nexo/shared';
import type { AuthClaims } from '../security/auth';

export interface ApiKeyPrincipal {
  id: string;
  name: string;
  scopes: string[];
  role: Role;
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: AuthClaims;
    apiKey?: ApiKeyPrincipal;
  }
}

export {};
