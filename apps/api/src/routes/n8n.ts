import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../db';
import { getCredentials } from '../channels/credentials';
import { getAdapter } from '../channels/registry';
import { recipientFor } from '../channels/recipient';
import { getTelegramWebhookInfo } from '../channels/telegram';
import { DomainError, NotFoundError, UnauthorizedError } from '../domain/errors';
import { getRawBody } from '../http/raw-body';
import { emitConversation, emitInbox } from '../realtime';
import { requireAuth } from '../security/auth';
import { verifyHmacSha256, verifyVerifyToken } from '../security/hmac';
import { verifyApiKey } from '../security/api-key';
import { toMessageDTO } from '../utils/dto';

const replySchema = z.object({
  delivery_id: z.string().min(1).max(300),
  conversation_id: z.string().min(1).max(200),
  body: z.string().min(1).max(20_000),
});

function header(request: FastifyRequest, name: string): string | undefined {
  const value = request.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Autenticación de n8n -> CRM (compatibilidad total con el mecanismo actual):
 *  1) X-Nexo-Api-Key / X-Api-Key con una ApiKey de sistema (scope `n8n:reply`).
 *  2) X-Nexo-Api-Key con el secreto legacy N8N_WEBHOOK_SECRET.
 *  3) X-Nexo-Signature: sha256=<HMAC del body> con N8N_WEBHOOK_SECRET.
 * Devuelve la identidad usada (para auditoría) sin exponer secretos.
 */
async function verifyN8nSignature(request: FastifyRequest): Promise<{ apiKeyId?: string }> {
  const presented = header(request, 'x-api-key') || header(request, 'x-nexo-api-key');
  if (presented) {
    if (env.N8N_WEBHOOK_SECRET && verifyVerifyToken(env.N8N_WEBHOOK_SECRET, presented)) return {};
    const verified = await verifyApiKey(presented, request).catch(() => null);
    if (verified && verified.key.scopes.includes('n8n:reply')) {
      request.apiKey = { id: verified.key.id, name: verified.key.name, scopes: verified.key.scopes, role: verified.key.role };
      return { apiKeyId: verified.key.id };
    }
    throw new UnauthorizedError('Clave de API inválida');
  }
  if (!env.N8N_WEBHOOK_SECRET) throw new DomainError('Integración n8n sin configurar', 503, 'N8N_NOT_CONFIGURED');
  const raw = getRawBody(request);
  if (!raw || !verifyHmacSha256(env.N8N_WEBHOOK_SECRET, raw, header(request, 'x-nexo-signature'))) {
    throw new UnauthorizedError('Firma HMAC inválida');
  }
  return {};
}

export async function n8nRoutes(app: FastifyInstance): Promise<void> {
  /**
   * n8n -> CRM: devuelve una respuesta a una conversación identificada por el
   * delivery_id recibido en el webhook `message.created`.
   * - Autenticación HMAC-SHA256 (X-Nexo-Signature).
   * - Idempotencia: un delivery_id sólo produce un mensaje saliente.
   * - Respeta modo humano: si la conversación está en HUMAN, rechaza la respuesta.
   * - No reenvía el mensaje saliente a n8n (sin ciclos infinitos).
   */
  app.post('/integrations/n8n/reply', async (request) => {
    const n8nAuth = await verifyN8nSignature(request);
    const input = replySchema.parse(request.body);

    // El delivery_id debe corresponder a un evento REAL entregado por el CRM.
    const delivery = await prisma.outboxEvent.findUnique({ where: { idempotencyKey: input.delivery_id } });
    if (!delivery || delivery.event !== 'n8n.message.created') {
      throw new DomainError('delivery_id desconocido', 400, 'INVALID_DELIVERY_ID');
    }
    const source = (delivery.payload ?? {}) as Record<string, unknown>;
    if (source.conversation_id !== input.conversation_id) {
      throw new DomainError('El delivery_id no corresponde a esa conversación', 403, 'DELIVERY_MISMATCH');
    }

    // Idempotencia: reintentos del mismo evento NO duplican la respuesta.
    const key = `n8n-reply:${input.delivery_id}`;
    const existing = await prisma.message.findUnique({ where: { idempotencyKey: key } });
    if (existing) return { ok: true, duplicate: true, message: toMessageDTO(existing) };

    await prisma.outboxEvent.upsert({
      where: { idempotencyKey: `reply:${input.delivery_id}` },
      create: {
        endpointId: null,
        channel: 'API',
        event: 'n8n.reply.received',
        payload: { conversation_id: input.conversation_id, delivery_id: input.delivery_id } as Prisma.InputJsonValue,
        idempotencyKey: `reply:${input.delivery_id}`,
        status: 'SENT',
        processedAt: new Date(),
      },
      update: {},
    });

    const conversation = await prisma.conversation.findUnique({
      where: { id: input.conversation_id },
      include: { contact: true },
    });
    if (!conversation) throw new NotFoundError('Conversación', input.conversation_id);

    // Comprobación REAL en servidor justo antes de responder.
    if (conversation.automationMode === 'HUMAN') {
      throw new DomainError('La conversación está en modo humano; no se envió respuesta automática', 409, 'AUTOMATION_MODE_HUMAN');
    }
    if (conversation.status === 'RESOLVED') {
      throw new DomainError('La conversación está resuelta; no se envió respuesta automática', 409, 'CONVERSATION_RESOLVED');
    }

    const message = await prisma.message.create({
      data: {
        conversationId: conversation.id,
        senderType: 'BOT',
        senderId: null,
        direction: 'OUTBOUND',
        body: input.body,
        contentType: 'TEXT',
        externalId: `n8n:${input.delivery_id}`,
        idempotencyKey: key,
      },
    });
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        lastActivityAt: new Date(),
        unreadCount: 0,
        firstResponseAt: conversation.firstResponseAt ?? new Date(),
      },
    });

    // Entrega por el canal de origen (Telegram -> sendMessage real).
    let deliveryResult: { delivered: boolean; provider: string; detail?: string } = {
      delivered: false,
      provider: getAdapter(conversation.channel).id,
      detail: 'Canal sin credenciales configuradas',
    };
    try {
      const credentials = await getCredentials(conversation.channel);
      const adapter = getAdapter(conversation.channel);
      const sent = await adapter.send({
        conversationId: conversation.id,
        channel: conversation.channel,
        to: recipientFor(conversation.contact, conversation.channel),
        body: input.body,
        credentials,
      });
      deliveryResult = { delivered: sent.delivered, provider: sent.provider };
      if (sent.externalId) {
        await prisma.message.update({
          where: { id: message.id },
          data: { providerMessageId: sent.externalId },
        });
      }
    } catch (error) {
      deliveryResult.detail = error instanceof Error ? error.message : String(error);
      console.warn('[n8n] entrega fallida:', deliveryResult.detail);
    }

    const dto = toMessageDTO(message);
    emitInbox('message:new', dto);
    emitConversation('message:new', conversation.id, dto);
    await prisma.auditLog.create({
      data: {
        action: 'N8N_REPLY',
        targetType: 'Conversation',
        targetId: conversation.id,
        metadata: { deliveryId: input.delivery_id, delivered: deliveryResult.delivered, ...(n8nAuth.apiKeyId ? { apiKeyId: n8nAuth.apiKeyId, auth: 'api_key' } : {}) } as Prisma.InputJsonValue,
      },
    });
    // Intencionalmente NO se llama a enqueueWebhookEvent: evitar ciclos.
    return { ok: true, duplicate: false, message: dto, delivery: deliveryResult };
  });

  /** Estado de la integración n8n para el centro de integraciones. Sin secretos. */
  app.get('/integrations/n8n/status', async (request) => {
    await requireAuth(request);
    const configured = Boolean(env.N8N_WEBHOOK_URL && env.N8N_WEBHOOK_SECRET);
    const last = await prisma.outboxEvent.findFirst({
      where: { event: 'n8n.message.created' },
      orderBy: { createdAt: 'desc' },
      select: { status: true, createdAt: true, lastError: true, processedAt: true },
    });
    return {
      configured,
      webhookUrl: env.N8N_WEBHOOK_URL || null,
      callbackPath: '/api/v1/integrations/n8n/reply',
      lastDelivery: last
        ? { status: last.status, createdAt: last.createdAt.toISOString(), lastError: last.lastError, processedAt: last.processedAt?.toISOString() ?? null }
        : null,
    };
  });

  /** Estado REAL de Telegram según getWebhookInfo. El token nunca se devuelve. */
  app.get('/integrations/telegram/status', async (request) => {
    await requireAuth(request);
    const credentials = await getCredentials('TELEGRAM');
    const token = credentials.bot_token;
    if (!token) {
      return {
        connected: false,
        state: 'CONFIG_PENDING',
        message: 'Sin TELEGRAM_BOT_TOKEN. Configura el bot en .env o en Integraciones.',
        webhookUrl: null,
        secretConfigured: Boolean(credentials.secret_token),
      };
    }
    try {
      const info = await getTelegramWebhookInfo(token);
      // PUBLIC_WEBHOOK_URL puede ser el dominio base, la base + /api/v1 o la
      // URL completa del webhook (convención de .env.example y del smoke test):
      // se normaliza para no duplicar el path y reportar siempre MISMATCH.
      const expected = env.PUBLIC_WEBHOOK_URL
        ? `${env.PUBLIC_WEBHOOK_URL.replace(/\/+$/, '')
            .replace(/\/api\/v1\/webhooks\/telegram$/i, '')
            .replace(/\/api\/v1$/i, '')}/api/v1/webhooks/telegram`
        : null;
      const connected = info.ok && Boolean(info.url) && (!expected || info.url === expected);
      return {
        connected,
        state: connected ? 'CONNECTED' : info.ok ? 'MISMATCH' : 'ERROR',
        message: info.lastError ?? (connected ? 'Webhook verificado con Telegram.' : 'El webhook de Telegram no apunta a esta URL.'),
        webhookUrl: info.url ?? null,
        expectedWebhookUrl: expected,
        secretConfigured: Boolean(credentials.secret_token),
        pendingUpdateCount: info.pendingUpdateCount,
        lastError: info.lastError ?? null,
        verifiedAt: info.verifiedAt,
      };
    } catch (error) {
      return {
        connected: false,
        state: 'ERROR',
        message: error instanceof Error ? error.message : String(error),
        webhookUrl: null,
        secretConfigured: Boolean(credentials.secret_token),
      };
    }
  });
}
