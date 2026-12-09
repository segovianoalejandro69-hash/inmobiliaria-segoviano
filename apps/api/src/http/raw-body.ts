import type { FastifyRequest } from 'fastify';

/**
 * Cuerpo crudo de la petición, necesario para verificar firmas HMAC.
 *
 * Fastify entrega al parser el objeto `request`, mientras que las rutas reciben
 * `request.raw`. Guardamos en AMBOS para que la verificación funcione con
 * cualquier forma del request (bug corregido: antes se guardaba en `request`
 * y se leía en `request.raw`, por lo que el cuerpo siempre estaba vacío).
 */
const rawBodies = new WeakMap<object, string>();

export function storeRawBody(request: object, body: string): void {
  rawBodies.set(request, body);
  const raw = (request as { raw?: object }).raw;
  if (raw && raw !== request) rawBodies.set(raw, body);
}

export function getRawBody(request: FastifyRequest): string {
  return rawBodies.get(request) ?? rawBodies.get(request.raw) ?? '';
}
