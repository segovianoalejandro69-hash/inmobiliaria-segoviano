import type { Channel, ConversationStatus, SenderType } from '@nexo/shared';
import { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { nextStatus } from '../domain/conversation-state';
import { runAutomations } from '../domain/automations';
import { emitConversation, emitInbox } from '../realtime';
import { findExistingMessage, messageIdempotencyKey } from '../security/idempotency';
import { toConversationDTO, toMessageDTO } from '../utils/dto';
import { enqueueWebhookEvent } from '../jobs/outbox';
import { notifyN8nMessageCreated } from '../jobs/n8n';
import { classifyIntent, INTENT_LABELS, segmentLabelsFor, type IntentClassification } from '../ai/classifier';
import type { InboundMessage } from './types';

export interface IngestResult {
  conversationId: string;
  message: Awaited<ReturnType<typeof prisma.message.findUnique>>;
  created: boolean;
}

/**
 * Persistencia real de un mensaje entrante: contacto, conversación (un solo inbox),
 * idempotencia por externalId, eventos en tiempo real, automatizaciones y outbox.
 */
export async function ingestInbound(channel: Channel, inbound: InboundMessage): Promise<IngestResult | null> {
  const idempotencyKey = messageIdempotencyKey(channel, inbound.externalId);
  const existing = await findExistingMessage(inbound.externalId, idempotencyKey);
  if (existing) {
    return { conversationId: existing.conversationId, message: existing, created: false };
  }

  // Contacto: externalId es único; sino buscamos por email/teléfono.
  let contact = inbound.contactExternalId
    ? await prisma.contact.findUnique({ where: { externalId: inbound.contactExternalId } })
    : null;
  if (!contact && inbound.contact?.email) {
    contact = await prisma.contact.findFirst({ where: { email: inbound.contact.email } });
  }
  if (!contact && inbound.contact?.phone) {
    contact = await prisma.contact.findFirst({ where: { phone: inbound.contact.phone } });
  }
  if (!contact) {
    contact = await prisma.contact.create({
      data: {
        externalId: inbound.contactExternalId || undefined,
        name: inbound.contact?.name,
        email: inbound.contact?.email,
        phone: inbound.contact?.phone,
        attributes: (inbound.contact?.attributes ?? {}) as Prisma.InputJsonValue,
        lastSeenAt: new Date(),
      },
    });
  } else {
    const merged = {
      ...((contact.attributes ?? {}) as Record<string, unknown>),
      ...(inbound.contact?.attributes ?? {}),
    };
    contact = await prisma.contact.update({
      where: { id: contact.id },
      data: {
        name: inbound.contact?.name || contact.name,
        email: inbound.contact?.email || contact.email,
        phone: inbound.contact?.phone || contact.phone,
        attributes: merged as Prisma.InputJsonValue,
        lastSeenAt: new Date(),
      },
    });
  }

  // Conversación: una sola bandeja; reutilizamos por externalId del proveedor,
  // o por contacto+canal si no hay identificador de hilo.
  const conversationExternalId = inbound.conversationExternalId
    ? `${channel}:${inbound.conversationExternalId}`
    : `${channel}:${contact.externalId ?? contact.id}`;
  let conversation = await prisma.conversation.findUnique({ where: { externalId: conversationExternalId } });
  let conversationCreated = false;
  if (!conversation) {
    conversation = await prisma.conversation.findFirst({
      where: { contactId: contact.id, channel, status: { not: 'RESOLVED' } },
      orderBy: { lastActivityAt: 'desc' },
    });
  }
  if (!conversation) {
    try {
      conversation = await prisma.conversation.create({
        data: {
          externalId: conversationExternalId,
          contactId: contact.id,
          channel,
          status: 'OPEN',
        },
      });
      conversationCreated = true;
    } catch (error) {
      // Otro webhook concurrente pudo crearla: reintentamos la lectura.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        conversation = await prisma.conversation.findUnique({ where: { externalId: conversationExternalId } });
      }
      if (!conversation) throw error;
    }
  }

  if (conversation.status === 'RESOLVED') {
    conversation = await prisma.conversation.update({
      where: { id: conversation.id },
      data: { status: nextStatus('RESOLVED', 'OPEN') as ConversationStatus, resolvedAt: null },
    });
  }

  let message = await findExistingMessage(inbound.externalId, idempotencyKey);
  // Idempotencia: si el mensaje ya existía (p. ej. reintento del proveedor con
  // el mismo externalId/providerMessageId), NO se reclasifica ni se duplican
  // etiquetas, logs, automatizaciones o notificaciones.
  if (message) {
    return { conversationId: message.conversationId, message, created: false };
  }
  let messageCreatedHere = false;
  if (!message) {
    try {
      message = await prisma.message.create({
        data: {
          conversationId: conversation.id,
          senderType: (inbound.senderType ?? 'CONTACT') as SenderType,
          direction: 'INBOUND',
          body: inbound.body,
          contentType: inbound.contentType ?? 'TEXT',
          attachments: (inbound.attachments ?? []) as unknown as Prisma.InputJsonValue,
          externalId: inbound.externalId,
          idempotencyKey,
          createdAt: inbound.sentAt ?? new Date(),
        },
      });
      messageCreatedHere = true;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        message = await findExistingMessage(inbound.externalId, idempotencyKey);
        // Carrera con otro webhook: el mensaje ya existía; no reclasificar.
        if (message) return { conversationId: message.conversationId, message, created: false };
      }
      if (!message) throw error;
    }
  }

  // Clasificación de intención SOLO para mensajes nuevos (nunca en duplicados).
  // classifyIntent no lanza: usa IA si está configurada y cae a palabras clave.
  let classification: IntentClassification | null = null;
  if (messageCreatedHere) {
    try {
      classification = await classifyIntent(inbound.body);
    } catch (error) {
      console.warn(`[ingest] clasificación omitida en mensaje ${message.id}:`, error instanceof Error ? error.message : error);
      classification = null;
    }
  }

  let updated = await prisma.conversation.update({
    where: { id: conversation.id },
    data: {
      lastActivityAt: inbound.sentAt ?? new Date(),
      unreadCount: { increment: 1 },
      firstResponseAt: conversation.firstResponseAt,
    },
    include: { contact: true, labels: true, messages: { orderBy: { createdAt: 'desc' }, take: 1 } },
  });

  if (classification) {
    const previousMode = updated.automationMode;
    try {
      const intentLabel = INTENT_LABELS[classification.intent];
      const labelsToAdd = [
        intentLabel,
        ...segmentLabelsFor(classification),
        ...(classification.intent === 'HUMAN_REQUEST' ? [{ name: 'requiere-humano', color: '#9E5060' }] : []),
      ];
      const switchToHuman = classification.intent === 'HUMAN_REQUEST' && previousMode !== 'HUMAN';
      updated = await prisma.conversation.update({
        where: { id: conversation.id },
        data: {
          intent: classification.intent,
          leadType: classification.leadType,
          urgency: classification.urgency,
          wantsVisit: classification.wantsVisit,
          aiSummary: classification.summary,
          ...(switchToHuman ? { automationMode: 'HUMAN' as const } : {}),
          labels: {
            connectOrCreate: labelsToAdd.map((label) => ({
              where: { name: label.name },
              create: { name: label.name, color: label.color },
            })),
          },
        },
        include: { contact: true, labels: true, messages: { orderBy: { createdAt: 'desc' }, take: 1 } },
      });
      if (switchToHuman) {
        await prisma.auditLog.create({
          data: {
            action: 'AUTOMATION_MODE_CHANGED',
            targetType: 'Conversation',
            targetId: conversation.id,
            metadata: {
              previous: previousMode,
              next: 'HUMAN',
              source: 'classifier',
              intent: classification.intent,
              confidence: classification.confidence,
              classificationSource: classification.source,
              leadType: classification.leadType,
              urgency: classification.urgency,
              wantsVisit: classification.wantsVisit,
              messageId: message.id,
            } as Prisma.InputJsonValue,
          },
        });
      }
    } catch (error) {
      // Si la persistencia falla (p. ej. migración aún no aplicada), el mensaje
      // ya quedó guardado y el ingest NO debe romperse. El bloqueo HITL de abajo
      // usa la clasificación en memoria igualmente.
      console.warn(
        `[ingest] intención no persistida en conversación ${conversation.id}:`,
        error instanceof Error ? error.message : error,
      );
    }
  }

  // Modo efectivo para ESTE ingest: una petición de humano recién clasificada
  // bloquea automatizaciones y n8n aunque la persistencia hubiera fallado.
  const effectiveAutomationMode =
    classification?.intent === 'HUMAN_REQUEST' || updated.automationMode === 'HUMAN' ? 'HUMAN' : updated.automationMode;

  const dto = toConversationDTO(updated);
  if (conversationCreated) emitInbox('conversation:new', dto);
  else emitInbox('conversation:updated', dto);
  emitConversation('message:new', conversation.id, toMessageDTO(message));

  const ctx = {
    conversationId: conversation.id,
    channel,
    status: updated.status,
    priority: updated.priority,
    body: inbound.body,
    labels: dto.labels,
  };
  // HITL (a): en HUMAN no corren automatizaciones internas. runAutomations
  // además relee el modo desde BD en el servidor (doble comprobación).
  if (effectiveAutomationMode !== 'HUMAN') {
    await runAutomations(conversationCreated ? 'CONVERSATION_CREATED' : 'MESSAGE_INBOUND', ctx);
  }

  // HITL (b): en HUMAN ni siquiera se NOTIFICA a n8n. Sólo mensajes ENTRANTES
  // disparan el puente hacia n8n. Las respuestas de n8n se registran por
  // /integrations/n8n/reply (que revalida HUMAN con 409) y nunca vuelven a
  // entrar aquí, evitando ciclos infinitos.
  if (effectiveAutomationMode !== 'HUMAN') {
    await notifyN8nMessageCreated({
      contactId: contact.id,
      conversationId: conversation.id,
      messageId: message.id,
      channel,
      automationMode: updated.automationMode,
      content: inbound.body,
      createdAt: message.createdAt,
    });
  }

  await enqueueWebhookEvent(
    channel,
    'message.created',
    { conversation: dto, message: { ...toMessageDTO(message), direction: 'INBOUND' } },
    conversation.id,
  );

  return { conversationId: conversation.id, message, created: true };
}
