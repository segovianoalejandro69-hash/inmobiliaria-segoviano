import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { WidgetConfigDTO } from '@nexo/shared';
import type { IntegrationConfig } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../db';
import { NotFoundError } from '../domain/errors';
import { ingestInbound } from '../channels/ingest';
import { toMessageDTO } from '../utils/dto';

const startSchema = z.object({
  name: z.string().max(160).optional(),
  email: z.string().email().optional(),
  message: z.string().min(1).max(10_000),
  attributes: z.record(z.unknown()).optional(),
});

const messageSchema = z.object({
  conversationId: z.string().min(1),
  message: z.string().min(1).max(10_000),
});

export async function publicRoutes(app: FastifyInstance): Promise<void> {
  /** Configuración pública del widget: nunca devuelve secretos. */
  app.get<{ Params: { widgetId: string } }>('/public/widget/config/:widgetId', async (request) => {
    const { widgetId } = request.params;
    let config = null;
    try {
      config = await prisma.integrationConfig.findUnique({ where: { channel: 'WEB' } });
    } catch {
      // Sin BD devolvemos la configuración por defecto del widget.
    }
    const credentials = ((config?.credentials ?? {}) as Record<string, unknown>) as Record<string, string>;
    const dto: WidgetConfigDTO = {
      enabled: config?.enabled ?? true,
      title: credentials.title || 'Inmobiliaria Segoviano',
      subtitle: credentials.subtitle || 'Estamos aquí para ayudarte',
      color: credentials.color || '#1D4ED8',
      greeting: credentials.greeting || '¡Hola! ¿En qué podemos ayudarte?',
    };
    if (!widgetId) throw new NotFoundError('Widget', widgetId);
    return dto;
  });

  app.post('/public/widget/conversations', async (request, reply) => {
    const body = startSchema.parse(request.body);
    const visitorKey = body.email || `${randomUUID()}`;
    const externalId = `widget:${env.NEXT_PUBLIC_WIDGET_ID}:${visitorKey}`;
    const result = await ingestInbound('WEB', {
      externalId: `web:${randomUUID()}`,
      contactExternalId: externalId,
      contact: {
        name: body.name,
        email: body.email,
        attributes: { ...(body.attributes ?? {}), widgetId: env.NEXT_PUBLIC_WIDGET_ID },
      },
      body: body.message,
    });
    if (!result?.message) throw new Error('No se pudo crear la conversación del widget');
    reply.code(201);
    return { conversationId: result.conversationId, message: toMessageDTO(result.message) };
  });

  app.post('/public/widget/messages', async (request) => {
    const body = messageSchema.parse(request.body);
    const conversation = await prisma.conversation.findUnique({
      where: { id: body.conversationId },
      include: { contact: true },
    });
    if (!conversation || conversation.channel !== 'WEB') {
      throw new NotFoundError('Conversación web', body.conversationId);
    }
    const result = await ingestInbound('WEB', {
      externalId: `web:${randomUUID()}`,
      conversationExternalId: conversation.externalId?.replace(/^WEB:/, '') || conversation.id,
      contactExternalId: conversation.contact.externalId ?? conversation.contactId,
      body: body.message,
    });
    if (!result?.message) throw new Error('No se pudo registrar el mensaje');
    return toMessageDTO(result.message);
  });
}
