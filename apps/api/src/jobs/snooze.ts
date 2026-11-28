import { Worker } from 'bullmq';
import type { ConversationStatus } from '@nexo/shared';
import { prisma } from '../db';
import { nextStatus, statusAfterSnooze } from '../domain/conversation-state';
import { emitConversation, emitInbox } from '../realtime';
import { toConversationDTO } from '../utils/dto';
import { redisConnection, safeAdd, snoozeQueue } from './queue';

/** Programa la reactivación automática de una conversación pospuesta. */
export async function scheduleSnooze(conversationId: string, until: Date): Promise<void> {
  const delay = Math.max(0, until.getTime() - Date.now());
  await safeAdd(
    snoozeQueue,
    'wake',
    { conversationId },
    { jobId: `snooze:${conversationId}:${until.getTime()}`, delay, attempts: 3 },
  );
}

export function startSnoozeWorker(): Worker {
  const worker = new Worker(
    'nexo-snooze',
    async (job) => {
      if (job.name !== 'wake') return;
      const conversationId = String((job.data as { conversationId?: string }).conversationId ?? '');
      if (!conversationId) return;
      const conversation = await prisma.conversation.findUnique({
        where: { id: conversationId },
        include: { contact: true, labels: true, messages: { orderBy: { createdAt: 'desc' }, take: 1 } },
      });
      if (!conversation || conversation.status !== 'SNOOZED') return;
      if (conversation.snoozedUntil && conversation.snoozedUntil.getTime() > Date.now()) {
        await scheduleSnooze(conversationId, conversation.snoozedUntil);
        return;
      }
      const status = nextStatus(conversation.status as ConversationStatus, statusAfterSnooze());
      const updated = await prisma.conversation.update({
        where: { id: conversationId },
        data: { status, snoozedUntil: null },
        include: { contact: true, labels: true, messages: { orderBy: { createdAt: 'desc' }, take: 1 } },
      });
      const dto = toConversationDTO(updated);
      emitInbox('conversation:updated', dto);
      emitConversation('conversation:updated', conversationId, dto);
    },
    { connection: redisConnection, concurrency: 5 },
  );
  worker.on('error', (error) => console.error('[snooze] worker error:', error.message));
  return worker;
}
