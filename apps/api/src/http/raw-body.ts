import type { FastifyRequest } from 'fastify';

/** Cuerpo crudo de la petición, necesario para verificar firmas HMAC. */
const rawBodies = new WeakMap<object, string>();

export function storeRawBody(request: object, body: string): void {
  rawBodies.set(request, body);
}

export function getRawBody(request: FastifyRequest): string {
  return rawBodies.get(request.raw) ?? '';
}
