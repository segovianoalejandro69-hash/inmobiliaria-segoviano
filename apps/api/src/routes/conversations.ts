import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import type { Channel, ConversationStatus, Priority } from '@nexo/shared';
import { prisma } from '../db';
import { assertTransition, nextStatus } from '../domain/conversation-state';
import { runAutomations } from '../domain/automations';
import { DomainError, NotFoundError } from '../domain/errors';
import { emitConversation, emitInbox } from '../realtime';
import { requireAuth } from '../security/auth';
import { toConversationDTO, toMessageDTO } from '../utils/dto';
import { getCredentials } from '../channels/credentials';
import { getAdapter } from '../channels/registry';
import { recipientFor } from '../channels/recipient';
import { scheduleSnooze } from '../jobs/snooze';
import { enqueueWebhookEvent } from '../jobs/outbox';
import { conversationInclude } from '../utils/includes';

const statuses = ['OPEN', 'PENDING', 'RESOLVED', 'SNOOZED'] as const;
const channels = ['WEB', 'EMAIL', 'WHATSAPP', 'TELEGRAM', 'INSTAGRAM', 'MESSENGER', 'VOICE', 'API'] as const;
const priorities = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
const automationModes = ['AUTOMATIC', 'HUMAN'] as const;

const listQuery = z.object({
  status: z.enum(statuses).optional(),
  channel: z.enum(channels).optional(),
  assignee: z.string().optional(),
  label: z.string().optional(),
  q: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

async function loadConversation(id: string) {
  const conversation = await prisma.conversation.findUnique({ where: { id }, include: conversationInclude });
  if (!conversation) throw new NotFoundError('Conversación', id);
  return conversation;
}

/** Calcula el vencimiento SLA aplicando la política activa (equipo o global). */
function computeSlaDueAt(status: ConversationStatus, teamId: string | null, policies: Array<{ teamId: string | null; firstResponseMins: number }>): Date | null {
  if (status === 'RESOLVED') return null;
  const policy = policies.find((item) => item.teamId && item.teamId === teamId) ?? policies.find((item) => !item.teamId);
  if (!policy) return null;
  return new Date(Date.now() + policy.firstResponseMins * 60_000);
}

export async function conversationRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', requireAuth);

  app.get('/conversations', async (request) => {
    const query = listQuery.parse(request.query);
    const where: Prisma.ConversationWhereInput = {};
    if (query.status) where.status = query.status;
    if (query.channel) where.channel = query.channel;
    if (query.assignee) where.assigneeId = query.assignee === 'me' ? request.user!.sub : query.assignee;
    if (query.label) where.labels = { some: { name: query.label } };
    if (query.q) {
      const q = query.q;
      where.OR = [
        { contact: { name: { contains: q, mode: 'insensitive' } } },
        { contact: { email: { contains: q, mode: 'insensitive' } } },
        { messages: { some: { body: { contains: q, mode: 'insensitive' } } } },
      ];
    }
    const [items, total] = await Promise.all([
      prisma.conversation.findMany({
        where,
        include: conversationInclude,
        orderBy: { lastActivityAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.conversation.count({ where }),
    ]);
    return { items: items.map(toConversationDTO), total };
  });

  app.get<{ Params: { id: string } }>('/conversations/:id', async (request) => {
    const conversation = await loadConversation(request.params.id);
    const history = await prisma.message.findMany({
      where: { conversationId: conversation.id },
      orderBy: { createdAt: 'asc' },
    });
    return { ...toConversationDTO(conversation), messages: history.map(toMessageDTO) };
  });

  app.patch<{ Params: { id: string } }>('/conversations/:id', async (request) => {
    const body = z
      .object({
        status: z.enum(statuses).optional(),
        priority: z.enum(priorities).optional(),
        automationMode: z.enum(automationModes).optional(),
        assigneeId: z.string().nullable().optional(),
        teamId: z.string().nullable().optional(),
        snoozedUntil: z.string().datetime().nullable().optional(),
      })
      .parse(request.body);
    const conversation = await loadConversation(request.params.id);
    const status = nextStatus(conversation.status as ConversationStatus, body.status);
    if (body.snoozedUntil && !body.status) {
      assertTransition(conversation.status as ConversationStatus, 'SNOOZED');
    }
    const finalStatus: ConversationStatus = body.snoozedUntil && !body.status ? 'SNOOZED' : status;
    const snoozedUntil = body.snoozedUntil
      ? new Date(body.snoozedUntil)
      : finalStatus === 'SNOOZED'
        ? new Date(Date.now() + 60 * 60_000)
        : null;
    const policies = await prisma.slaPolicy.findMany({ where: { active: true } });
    const teamId = body.teamId !== undefined ? body.teamId : conversation.teamId;
    const data: Prisma.ConversationUncheckedUpdateInput = {
      status: finalStatus,
      priority: body.priority ?? undefined,
      automationMode: body.automationMode ?? undefined,
      assigneeId: body.assigneeId !== undefined ? body.assigneeId : undefined,
      teamId: body.teamId !== undefined ? body.teamId : undefined,
      snoozedUntil,
      resolvedAt: finalStatus === 'RESOLVED' ? new Date() : finalStatus === 'OPEN' ? null : undefined,
      slaDueAt: body.status ? computeSlaDueAt(finalStatus, teamId, policies) : undefined,
    };
    const updated = await prisma.conversation.update({
      where: { id: conversation.id },
      data,
      include: conversationInclude,
    });
    if (snoozedUntil && finalStatus === 'SNOOZED') await scheduleSnooze(conversation.id, snoozedUntil);
    const dto = toConversationDTO(updated);
    emitInbox('conversation:updated', dto);
    emitConversation('conversation:updated', conversation.id, dto);
    if (body.status && body.status !== conversation.status) {
      await runAutomations('STATUS_CHANGED', {
        conversationId: conversation.id,
        channel: conversation.channel,
        status: finalStatus,
        priority: updated.priority,
        labels: dto.labels,
      });
      await enqueueWebhookEvent(conversation.channel, 'conversation.status_changed', { conversation: dto }, conversation.id);
    }
    if (body.automationMode && body.automationMode !== conversation.automationMode) {
      await prisma.auditLog.create({
        data: {
          userId: request.user!.sub,
          action: 'AUTOMATION_MODE_CHANGED',
          targetType: 'Conversation',
          targetId: conversation.id,
          metadata: { previous: conversation.automationMode, next: body.automationMode, source: 'patch' } as Prisma.InputJsonValue,
        },
      });
      await enqueueWebhookEvent(
        conversation.channel,
        'conversation.automation_mode_changed',
        { conversation: dto },
        conversation.id,
      );
    }
    return dto;
  });

  /** Control humano: HUMAN bloquea respuestas de n8n/IA en el servidor. */
  app.post<{ Params: { id: string } }>('/conversations/:id/automation-mode', async (request) => {
    const body = z.object({ mode: z.enum(automationModes) }).parse(request.body);
    const conversation = await loadConversation(request.params.id);
    const updated = await prisma.conversation.update({
      where: { id: conversation.id },
      data: { automationMode: body.mode },
      include: conversationInclude,
    });
    const dto = toConversationDTO(updated);
    emitInbox('conversation:updated', dto);
    emitConversation('conversation:updated', conversation.id, dto);
    if (body.mode !== conversation.automationMode) {
      await prisma.auditLog.create({
        data: {
          userId: request.user!.sub,
          action: 'AUTOMATION_MODE_CHANGED',
          targetType: 'Conversation',
          targetId: conversation.id,
          metadata: { previous: conversation.automationMode, next: body.mode, source: 'endpoint' } as Prisma.InputJsonValue,
        },
      });
    }
    await enqueueWebhookEvent(
      conversation.channel,
      'conversation.automation_mode_changed',
      { conversation: dto },
      conversation.id,
    );
    return dto;
  });

  app.post<{ Params: { id: string } }>('/conversations/:id/messages', async (request) => {
    const body = z
      .object({
        body: z.string().min(1).max(20_000),
        attachments: z
          .array(z.object({ url: z.string(), mimeType: z.string(), name: z.string() }))
          .optional(),
      })
      .parse(request.body);
    const conversation = await loadConversation(request.params.id);
    // Guardarraíl HITL para agentes externos: con clave API no se responde en modo HUMAN.
    if (request.apiKey && conversation.automationMode === 'HUMAN') {
      throw new DomainError('La conversación está en modo humano; la clave API no puede responder', 409, 'AUTOMATION_MODE_HUMAN');
    }
    const senderId = request.user!.sub;
    const message = await prisma.message.create({
      data: {
        conversationId: conversation.id,
        senderType: 'AGENT',
        senderId,
        direction: 'OUTBOUND',
        body: body.body,
        contentType: body.attachments?.length ? 'ATTACHMENT' : 'TEXT',
        attachments: (body.attachments ?? []) as unknown as Prisma.InputJsonValue,
        idempotencyKey: `agent:${randomUUID()}`,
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

    // Entrega real por el canal correspondiente. Si no está configurado no se
    // simula: se informa del estado en la respuesta.
    const credentials = await getCredentials(conversation.channel);
    const adapter = getAdapter(conversation.channel);
    const to = recipientFor(conversation.contact, conversation.channel);
    let delivery: { delivered: boolean; provider: string; detail?: string } = { delivered: false, provider: adapter.id };
    try {
      const result = await adapter.send({
        conversationId: conversation.id,
        channel: conversation.channel,
        to,
        body: body.body,
        attachments: body.attachments,
        credentials,
      });
      delivery = { delivered: result.delivered, provider: result.provider };
    } catch (error) {
      delivery = {
        delivered: false,
        provider: adapter.id,
        detail: error instanceof Error ? error.message : String(error),
      };
      console.warn(`[${adapter.id}] entrega fallida en conversación ${conversation.id}:`, delivery.detail);
    }

    if (request.apiKey) {
      await prisma.auditLog.create({
        data: {
          userId: senderId,
          action: 'API_KEY_MESSAGE_SENT',
          targetType: 'Conversation',
          targetId: conversation.id,
          metadata: { apiKeyId: request.apiKey.id, apiKeyName: request.apiKey.name, auth: 'api_key', delivered: delivery.delivered } as never,
        },
      }).catch(() => undefined);
    }
    const dto = toMessageDTO(message);
    emitInbox('message:new', dto);
    emitConversation('message:new', conversation.id, dto);
    await enqueueWebhookEvent(conversation.channel, 'message.created', { conversation: { id: conversation.id }, message: dto }, conversation.id);
    return { ...dto, delivery };
  });

  app.post<{ Params: { id: string } }>('/conversations/:id/labels', async (request) => {
    const body = z.object({ labels: z.array(z.string().min(1)).max(30) }).parse(request.body);
    const conversation = await loadConversation(request.params.id);
    const names = [...new Set(body.labels)];
    const updated = await prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        labels: {
          connectOrCreate: names.map((name) => ({
            where: { name },
            create: { name, color: '#5A789E' },
          })),
        },
      },
      include: conversationInclude,
    });
    const dto = toConversationDTO(updated);
    emitInbox('conversation:updated', dto);
    emitConversation('conversation:updated', conversation.id, dto);
    await runAutomations('LABEL_ADDED', {
      conversationId: conversation.id,
      channel: conversation.channel,
      status: conversation.status,
      priority: conversation.priority,
      labels: dto.labels,
    });
    return dto;
  });

  app.post<{ Params: { id: string } }>('/conversations/:id/assign', async (request) => {
    const body = z
      .object({ assigneeId: z.string().nullable().optional(), teamId: z.string().nullable().optional() })
      .parse(request.body);
    const conversation = await loadConversation(request.params.id);
    if (body.assigneeId) {
      const user = await prisma.user.findUnique({ where: { id: body.assigneeId } });
      if (!user) throw new NotFoundError('Usuario', body.assigneeId);
    }
    if (body.teamId) {
      const team = await prisma.team.findUnique({ where: { id: body.teamId } });
      if (!team) throw new NotFoundError('Equipo', body.teamId);
    }
    const updated = await prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        assigneeId: body.assigneeId !== undefined ? body.assigneeId : undefined,
        teamId: body.teamId !== undefined ? body.teamId : undefined,
      },
      include: conversationInclude,
    });
    const dto = toConversationDTO(updated);
    emitInbox('conversation:updated', dto);
    emitConversation('conversation:updated', conversation.id, dto);
    return dto;
  });

  app.post<{ Params: { id: string } }>('/conversations/:id/resolve', async (request) => {
    const conversation = await loadConversation(request.params.id);
    const status = nextStatus(conversation.status as ConversationStatus, 'RESOLVED');
    const updated = await prisma.conversation.update({
      where: { id: conversation.id },
      data: { status, resolvedAt: new Date(), slaDueAt: null, snoozedUntil: null, unreadCount: 0 },
      include: conversationInclude,
    });
    const dto = toConversationDTO(updated);
    emitInbox('conversation:updated', dto);
    emitConversation('conversation:updated', conversation.id, dto);
    await runAutomations('STATUS_CHANGED', {
      conversationId: conversation.id,
      channel: conversation.channel,
      status,
      priority: conversation.priority,
      labels: dto.labels,
    });
    await enqueueWebhookEvent(conversation.channel, 'conversation.resolved', { conversation: dto }, conversation.id);
    return dto;
  });
}

export { channels as SUPPORTED_CHANNELS };
