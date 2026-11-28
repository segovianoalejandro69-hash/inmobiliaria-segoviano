import { Queue, type ConnectionOptions } from 'bullmq';
import IORedis from 'ioredis';
import { env } from '../config/env';

/**
 * Conexión Redis compartida. BullMQ exige `maxRetriesPerRequest: null`.
 * Si Redis no está disponible, los workers siguen intentando reconectar sin
 * impedir el arranque de la API (degradación limpia, como los canales).
 */
export const redisConnection: ConnectionOptions = new IORedis(env.REDIS_URL, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
  lazyConnect: true,
});

const client = redisConnection as IORedis;
let warned = false;
client.on('error', (error: Error) => {
  // Redis puede arrancar después que la API: avisamos una sola vez.
  if (!warned) {
    warned = true;
    console.warn('[redis] conexión no disponible:', error.message);
  }
});

let connecting: Promise<boolean> | null = null;

export async function ensureRedis(): Promise<boolean> {
  if (client.status === 'ready') return true;
  if (connecting) return connecting;
  connecting = (async () => {
    try {
      if (client.status === 'wait' || client.status === 'end') await client.connect();
      return client.status === 'ready';
    } catch (error) {
      console.warn('[redis] no se pudo conectar; los trabajos se reintentarán más tarde:', error instanceof Error ? error.message : error);
      return false;
    } finally {
      connecting = null;
    }
  })();
  return connecting;
}

export const slaQueue = new Queue('nexo-sla', { connection: redisConnection });
export const snoozeQueue = new Queue('nexo-snooze', { connection: redisConnection });
export const outboxQueue = new Queue('nexo-outbox', { connection: redisConnection });

/** Encola sin lanzar excepciones si Redis está caído. */
export async function safeAdd(
  queue: Queue,
  name: string,
  data: Record<string, unknown>,
  opts?: { delay?: number; jobId?: string; attempts?: number; backoff?: number },
): Promise<void> {
  try {
    await queue.add(name, data, {
      delay: opts?.delay,
      jobId: opts?.jobId,
      attempts: opts?.attempts ?? 3,
      backoff: { type: 'exponential', delay: opts?.backoff ?? 5000 },
      removeOnComplete: 1000,
      removeOnFail: 500,
    });
  } catch (error) {
    console.warn(`[jobs] no se pudo encolar ${name}:`, error instanceof Error ? error.message : error);
  }
}

export async function closeQueues(): Promise<void> {
  await Promise.allSettled([slaQueue.close(), snoozeQueue.close(), outboxQueue.close()]);
  if (client.status !== 'end') client.disconnect();
}
