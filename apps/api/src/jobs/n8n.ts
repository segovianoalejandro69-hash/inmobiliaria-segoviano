import type { AutomationMode, Channel } from '@nexo/shared';
import { Prisma } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../db';
import { signHmacSha256 } from '../security/hmac';

/**
 * Puente CRM -> n8n.
 *
 * Contrato (JSON enviado al webhook de n8n):
 * {
 *   "event": "message.created",
 *   "contact_id": "...",
 *   "conversation_id": "...",
 *   "message_id": "...",
 *   "channel": "telegram",
 *   "direction": "incoming",
 *   "automation_mode": "automatic",
 *   "content": "Hola...",
 *   "created_at": "2026-...Z",
 *   "delivery_id": "n8n:<message_id>"
 * }
 *
 * `delivery_id` es la clave de idempotencia que n8n DEBE devolver al llamar a
 * /api/v1/integrations/n8n/reply. Nunca se reenvía un mensaje saliente: el
 * webhook sólo se dispara desde ingestInbound (direction=incoming).
 */
export interface N8nMessageCreatedEvent {
  contactId: string;
  conversationId: string;
  messageId: string;
  channel: Channel;
  automationMode: AutomationMode;
  content: string;
  createdAt: Date;
}

export interface N8nNotifyResult {
  sent: boolean;
  status: 'SENT' | 'FAILED' | 'SKIPPED' | 'DUPLICATE';
  deliveryId: string;
  error?: string;
}

export function n8nDeliveryId(messageId: string): string {
  return `n8n:${messageId}`;
}

export function buildN8nMessageCreatedPayload(event: N8nMessageCreatedEvent): Record<string, unknown> {
  return {
    event: 'message.created',
    contact_id: event.contactId,
    conversation_id: event.conversationId,
    message_id: event.messageId,
    channel: String(event.channel).toLowerCase(),
    direction: 'incoming',
    automation_mode: String(event.automationMode).toLowerCase(),
    content: event.content,
    created_at: event.createdAt.toISOString(),
    delivery_id: n8nDeliveryId(event.messageId),
  };
}

/** Notifica un mensaje entrante a n8n con firma HMAC e idempotencia en BD. */
export async function notifyN8nMessageCreated(event: N8nMessageCreatedEvent): Promise<N8nNotifyResult> {
  const deliveryId = n8nDeliveryId(event.messageId);
  if (!env.N8N_WEBHOOK_URL || !env.N8N_WEBHOOK_SECRET) {
    return { sent: false, status: 'SKIPPED', deliveryId };
  }

  const payload = buildN8nMessageCreatedPayload(event);
  const body = JSON.stringify(payload);
  const record = await prisma.outboxEvent.upsert({
    where: { idempotencyKey: deliveryId },
    create: {
      endpointId: null,
      channel: 'API',
      event: 'n8n.message.created',
      payload: payload as unknown as Prisma.InputJsonValue,
      idempotencyKey: deliveryId,
      status: 'PENDING',
    },
    update: {},
  });
  if (record.status === 'SENT') return { sent: false, status: 'DUPLICATE', deliveryId };

  const timestamp = new Date().toISOString();
  try {
    const response = await fetch(env.N8N_WEBHOOK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Nexo-Signature': `sha256=${signHmacSha256(env.N8N_WEBHOOK_SECRET, body)}`,
        'X-Nexo-Event': 'message.created',
        'X-Nexo-Delivery': deliveryId,
        'X-Nexo-Timestamp': timestamp,
      },
      body,
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`n8n respondió HTTP ${response.status}`);
    await prisma.outboxEvent.update({
      where: { id: record.id },
      data: { status: 'SENT', processedAt: new Date(), attempts: { increment: 1 }, lastError: null },
    });
    return { sent: true, status: 'SENT', deliveryId };
  } catch (error) {
    const detail = (error instanceof Error ? error.message : String(error)).slice(0, 500);
    await prisma.outboxEvent.update({
      where: { id: record.id },
      data: { status: 'FAILED', attempts: { increment: 1 }, lastError: detail, nextAttemptAt: new Date(Date.now() + 30_000) },
    });
    console.warn('[n8n] entrega fallida:', detail);
    return { sent: false, status: 'FAILED', deliveryId, error: detail };
  }
}
