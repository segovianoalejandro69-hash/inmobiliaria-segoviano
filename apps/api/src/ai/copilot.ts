import type { ConversationStatus } from '@nexo/shared';
import { prisma } from '../db';
import { nextStatus } from '../domain/conversation-state';
import { emitConversation, emitInbox } from '../realtime';
import { toConversationDTO } from '../utils/dto';
import { AI_UNAVAILABLE_MESSAGE, aiConfigured, completeChat } from './embeddings';

export type CopilotAction = 'draft' | 'improve' | 'summarize' | 'translate';

const PROMPTS: Record<CopilotAction, string> = {
  draft: 'Redacta una respuesta profesional, empática y breve en español para el mensaje del cliente.',
  improve: 'Mejora la redacción del texto siguiente: sé claro, cordial y conciso, sin cambiar el significado.',
  summarize: 'Resume el texto en 3 viñetas en español.',
  translate: 'Traduce el texto al español (si ya está en español, tradúcelo al inglés).',
};

/** Copiloto: borrador, mejora, resumen o traducción. Nunca inventa si no hay IA. */
export async function copilot(action: CopilotAction, text: string): Promise<{ content: string; provider: string }> {
  if (!aiConfigured()) return { content: AI_UNAVAILABLE_MESSAGE, provider: 'none' };
  const content = await completeChat(PROMPTS[action], text);
  return { content, provider: 'configured' };
}

/** Derivación a humano: vuelve a abrir y desasigna la conversación. */
export async function handoffToHuman(conversationId: string, reason: string) {
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: { contact: true, labels: true, messages: { orderBy: { createdAt: 'desc' }, take: 1 } },
  });
  if (!conversation) throw new Error('Conversación no encontrada');
  const status = nextStatus(conversation.status as ConversationStatus, 'OPEN');
  const updated = await prisma.conversation.update({
    where: { id: conversationId },
    data: {
      status,
      assigneeId: null,
      priority: 'HIGH',
      automationMode: 'HUMAN',
      labels: {
        connectOrCreate: {
          where: { name: 'requiere-humano' },
          create: { name: 'requiere-humano', color: '#9E5060' },
        },
      },
    },
    include: { contact: true, labels: true, messages: { orderBy: { createdAt: 'desc' }, take: 1 } },
  });
  await prisma.auditLog.create({
    data: {
      action: 'AI_HANDOFF',
      targetType: 'Conversation',
      targetId: conversationId,
      metadata: { reason },
    },
  });
  const dto = toConversationDTO(updated);
  emitInbox('conversation:updated', dto);
  emitConversation('conversation:updated', conversationId, dto);
  return dto;
}
