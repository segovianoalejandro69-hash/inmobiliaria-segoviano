import { Worker } from 'bullmq';
import { prisma } from '../db';
import { emitConversation, emitInbox } from '../realtime';
import { toConversationDTO } from '../utils/dto';
import { redisConnection, safeAdd, slaQueue } from './queue';
import { enqueueWebhookEvent } from './outbox';

/** Programa la comprobación periódica de SLA (cada minuto). */
export async function scheduleSlaChecks(): Promise<void> {
  await safeAdd(slaQueue, 'sla-check', {}, { jobId: 'sla-periodic', attempts: 1 });
  // El job repeatable se registra una sola vez; BullMQ lo deduplica por jobId.
  try {
    await slaQueue.add(
      'sla-check',
      {},
      {
        repeat: { every: 60_000 },
        jobId: 'sla-repeat',
        removeOnComplete: 50,
        removeOnFail: 50,
      },
    );
  } catch (error) {
    console.warn('[sla] no se pudo programar el chequeo periódico:', error instanceof Error ? error.message : error);
  }
}

export function startSlaWorker(): Worker {
  const worker = new Worker(
    'nexo-sla',
    async (job) => {
      if (job.name !== 'sla-check') return;
      const now = new Date();
      const breached = await prisma.conversation.findMany({
        where: {
          slaDueAt: { lte: now },
          status: { not: 'RESOLVED' },
        },
        take: 200,
        include: { contact: true, labels: true, messages: { orderBy: { createdAt: 'desc' }, take: 1 } },
      });
      for (const conversation of breached) {
        await prisma.conversation.update({
          where: { id: conversation.id },
          data: { slaDueAt: null, priority: 'URGENT' },
        });
        await prisma.auditLog.create({
          data: {
            action: 'SLA_BREACHED',
            targetType: 'Conversation',
            targetId: conversation.id,
            metadata: { dueAt: now.toISOString() },
          },
        });
        const dto = toConversationDTO(conversation);
        emitInbox('conversation:updated', dto);
        emitConversation('conversation:updated', conversation.id, dto);
        await enqueueWebhookEvent(conversation.channel, 'sla.breached', { conversation }, conversation.id);
      }
    },
    { connection: redisConnection, concurrency: 1 },
  );
  worker.on('error', (error) => console.error('[sla] worker error:', error.message));
  return worker;
}
