import { Worker } from 'bullmq';
import type { Channel } from '@nexo/shared';
import { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { outboxIdempotencyKey } from '../security/idempotency';
import { signHmacSha256 } from '../security/hmac';
import { outboxQueue, redisConnection, safeAdd } from './queue';

export interface OutboxJobData {
  eventId: string;
}

/** Registra un evento en la tabla outbox y encola su entrega firmada. */
export async function enqueueWebhookEvent(
  channel: Channel,
  event: string,
  payload: Record<string, unknown>,
  objectId: string,
  endpointId?: string,
): Promise<void> {
  const endpoints = endpointId
    ? await prisma.webhookEndpoint.findMany({ where: { id: endpointId, enabled: true } })
    : await prisma.webhookEndpoint.findMany({ where: { channel, enabled: true } });
  if (endpoints.length === 0) return;

  for (const endpoint of endpoints) {
    const key = outboxIdempotencyKey(endpoint.id, event, objectId);
    const record = await prisma.outboxEvent.upsert({
      where: { idempotencyKey: key },
      create: {
        endpointId: endpoint.id,
        channel,
        event,
        payload: payload as unknown as Prisma.InputJsonValue,
        idempotencyKey: key,
      },
      update: {},
    });
    await safeAdd(outboxQueue, 'deliver', { eventId: record.id }, { jobId: key });
  }
}

export function startOutboxWorker(): Worker<OutboxJobData> {
  const worker = new Worker<OutboxJobData>(
    'nexo-outbox',
    async (job) => {
      const event = await prisma.outboxEvent.findUnique({ where: { id: job.data.eventId } });
      if (!event || event.status === 'SENT') return;
      const endpoint = event.endpointId
        ? await prisma.webhookEndpoint.findUnique({ where: { id: event.endpointId } })
        : null;
      if (!endpoint) {
        await prisma.outboxEvent.update({
          where: { id: event.id },
          data: { status: 'FAILED', lastError: 'Endpoint no encontrado', processedAt: new Date() },
        });
        return;
      }

      const body = JSON.stringify({ event: event.event, channel: event.channel, data: event.payload });
      const signature = signHmacSha256(endpoint.secret, body);
      try {
        const response = await fetch(endpoint.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Nexo-Signature': `sha256=${signature}`,
            'X-Nexo-Event': event.event,
            'X-Nexo-Delivery': event.id,
          },
          body,
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        await prisma.outboxEvent.update({
          where: { id: event.id },
          data: { status: 'SENT', processedAt: new Date(), attempts: { increment: 1 } },
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await prisma.outboxEvent.update({
          where: { id: event.id },
          data: {
            status: job.attemptsMade + 1 >= (job.opts.attempts ?? 3) ? 'FAILED' : 'PENDING',
            attempts: { increment: 1 },
            lastError: message,
            nextAttemptAt: new Date(Date.now() + 5000 * (job.attemptsMade + 1)),
          },
        });
        throw error;
      }
    },
    { connection: redisConnection, concurrency: 5 },
  );
  worker.on('error', (error) => console.error('[outbox] worker error:', error.message));
  return worker;
}
