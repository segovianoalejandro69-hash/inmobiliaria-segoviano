import { prisma } from '../db';

/** Clave determinista para mensajes entrantes (reintentos de webhooks). */
export function messageIdempotencyKey(channel: string, externalId: string): string {
  return `msg:${channel}:${externalId}`;
}

/** Clave determinista para eventos de outbox. */
export function outboxIdempotencyKey(endpointId: string, event: string, objectId: string): string {
  return `out:${endpointId}:${event}:${objectId}`;
}

/**
 * Crea un mensaje sólo si su externalId/clave de idempotencia no existe previamente.
 * Devuelve el mensaje existente en caso de reintento (sin duplicar).
 */
export async function findExistingMessage(externalId?: string | null, idempotencyKey?: string | null) {
  if (externalId) {
    const byExternal = await prisma.message.findUnique({ where: { externalId } });
    if (byExternal) return byExternal;
  }
  if (idempotencyKey) {
    const byKey = await prisma.message.findUnique({ where: { idempotencyKey } });
    if (byKey) return byKey;
  }
  return null;
}
