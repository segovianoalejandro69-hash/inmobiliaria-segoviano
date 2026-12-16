import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../db';
import { DomainError, NotFoundError } from '../domain/errors';
import { verifyVerifyToken } from '../security/hmac';
import { toContactDTO, toConversationDTO, toMessageDTO, toNoteDTO, toPropertyDTO } from '../utils/dto';

/**
 * API para agente externo (montada en /api/agent/*, FUERA de /api/v1).
 *
 * Autenticación: TODA ruta exige `Authorization: Bearer <AGENT_API_KEY>`
 * comparada en tiempo constante contra la variable de entorno del servidor.
 * Si falta o no coincide → 401 JSON { error: "unauthorized" }.
 * Nunca se usa el login JWT ni claves del navegador; los secretos viven solo
 * en el servidor. Todas las escrituras se registran en AuditLog con
 * actor "agent" (userId null, sin inventar un usuario).
 *
 * Mapeo al esquema real:
 * - "cliente" = Contact (la etapa comercial vive en attributes.dealStage,
 *   igual que el Pipeline de la web; las notas van a la tabla Note).
 * - "conversación" = Conversation + Message (registrar mensaje vía el
 *   endpoint conserva la entrega real por el canal; registrar nota crea Note).
 * - "propiedad" = Property (venta/alquiler).
 */

const ACTOR = 'agent' as const;

/**
 * 401 exacto del contrato: { "error": "unauthorized" }. Se lanza como
 * DomainError con code "unauthorized"; el manejador global responde
 * { error: code, message } — aquí el mensaje ES el código para que el cuerpo
 * sea exactamente { error: "unauthorized", message: "unauthorized" } salvo
 * que un interceptor lo recorte. Para garantizar la forma exacta se envía la
 * respuesta directamente y se corta el hook con un centinela.
 */
const AGENT_UNAUTHORIZED_SENTINEL = new Error('agent-unauthorized-sent');

function requireAgentKey(request: FastifyRequest, reply: { code: (s: number) => { send: (b: unknown) => unknown } }): void {
  const expected = (env.AGENT_API_KEY ?? '').trim();
  const header = request.headers.authorization ?? '';
  const presented = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  if (!expected || !presented || !verifyVerifyToken(expected, presented)) {
    reply.code(401).send({ error: 'unauthorized' });
    throw AGENT_UNAUTHORIZED_SENTINEL;
  }
}

/** Etapa comercial (dealStage) por defecto del Pipeline. */
const DEFAULT_STAGE = 'Nuevo lead';

function attrsOf(contact: { attributes: Prisma.JsonValue }): Record<string, unknown> {
  return contact.attributes && typeof contact.attributes === 'object' && !Array.isArray(contact.attributes)
    ? (contact.attributes as Record<string, unknown>)
    : {};
}

function stageOf(contact: { attributes: Prisma.JsonValue }): string {
  const stage = attrsOf(contact)['dealStage'];
  return typeof stage === 'string' && stage.trim() ? stage : DEFAULT_STAGE;
}

function clientView(contact: {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  externalId: string | null;
  attributes: Prisma.JsonValue;
  createdAt: Date;
  updatedAt: Date;
  lastSeenAt: Date | null;
}) {
  const dto = toContactDTO(contact as never);
  return {
    id: dto.id,
    name: dto.name ?? null,
    email: dto.email ?? null,
    phone: dto.phone ?? null,
    externalId: dto.externalId ?? null,
    stage: stageOf(contact),
    attributes: dto.attributes,
    createdAt: dto.createdAt,
    updatedAt: contact.updatedAt.toISOString(),
    lastSeenAt: dto.lastSeenAt ?? null,
  };
}

/** Bitácora de agente: actor fijo "agent", sin userId (no se inventa un usuario). */
async function logAgent(
  action: string,
  targetType: string,
  targetId: string | null,
  metadata: Record<string, unknown>,
): Promise<void> {
  await prisma.auditLog
    .create({
      data: {
        userId: null,
        action,
        targetType,
        targetId,
        metadata: { actor: ACTOR, ...metadata } as Prisma.InputJsonValue,
      },
    })
    .catch(() => undefined); // la bitácora nunca debe romper la operación principal
}

const limitSchema = z.coerce.number().int().min(1).max(100).default(50);

const clientCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(160).optional(),
    email: z.string().trim().email().max(254).optional(),
    phone: z.string().trim().min(1).max(40).optional(),
    stage: z.string().trim().min(1).max(80).optional(),
    notes: z.string().trim().min(1).max(10_000).optional(),
    attributes: z.record(z.unknown()).optional(),
  })
  .refine((value) => value.name || value.email || value.phone, {
    message: 'Indica al menos name, email o phone',
  });

const clientPatchSchema = z
  .object({
    name: z.string().trim().min(1).max(160).optional(),
    email: z.string().trim().email().max(254).nullable().optional(),
    phone: z.string().trim().min(1).max(40).nullable().optional(),
    stage: z.string().trim().min(1).max(80).optional(),
    notes: z.string().trim().min(1).max(10_000).optional(),
    attributes: z.record(z.unknown()).optional(),
  })
  .strict();

const messageSchema = z
  .object({
    body: z.string().trim().min(1).max(20_000),
    type: z.enum(['message', 'note']).default('message'),
  })
  .strict();

/** Rutas RELATIVAS: este módulo se registra con prefijo /api/agent (ver routes/index.ts). */
const P = '';

export async function agentApiRoutes(app: FastifyInstance): Promise<void> {
  // Auth de TODA la API de agente antes de cualquier ruta.
  app.addHook('preHandler', async (request, reply) => {
    try {
      requireAgentKey(request, reply);
    } catch (error) {
      if (error === AGENT_UNAUTHORIZED_SENTINEL) return; // respuesta ya enviada
      throw error;
    }
  });

  app.get(`${P}/health`, async () => ({ ok: true }));

  app.get(`${P}/summary`, async () => {
    const now = new Date();
    const [clients, unanswered, overdue, openConversations] = await Promise.all([
      prisma.contact.findMany({ select: { attributes: true } }),
      // Sin responder: conversación abierta cuyo último mensaje es entrante sin leer.
      prisma.conversation.count({ where: { status: 'OPEN', unreadCount: { gt: 0 } } }),
      // Seguimientos vencidos: SLA vencido sin resolver, o snooze vencido.
      prisma.conversation.count({
        where: {
          status: { not: 'RESOLVED' },
          OR: [
            { slaDueAt: { lt: now } },
            { snoozedUntil: { lt: now } },
          ],
        },
      }),
      prisma.conversation.count({ where: { status: 'OPEN' } }),
    ]);
    const byStage: Record<string, number> = {};
    for (const client of clients) {
      const stage = stageOf(client);
      byStage[stage] = (byStage[stage] ?? 0) + 1;
    }
    return {
      clientsByStage: byStage,
      totalClients: clients.length,
      unansweredConversations: unanswered,
      overdueFollowUps: overdue,
      openConversations,
    };
  });

  app.get(`${P}/clients`, async (request) => {
    const query = z
      .object({ search: z.string().max(200).optional(), limit: limitSchema })
      .parse(request.query);
    const term = query.search?.trim();
    const where: Prisma.ContactWhereInput = term
      ? {
          OR: [
            { name: { contains: term, mode: 'insensitive' } },
            { email: { contains: term, mode: 'insensitive' } },
            { phone: { contains: term, mode: 'insensitive' } },
          ],
        }
      : {};
    const rows = await prisma.contact.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: query.limit,
    });
    return { items: rows.map(clientView), total: rows.length, limit: query.limit };
  });

  app.get<{ Params: { id: string } }>(`${P}/clients/:id`, async (request) => {
    const contact = await prisma.contact.findUnique({
      where: { id: request.params.id },
      include: {
        conversations: {
          orderBy: { lastActivityAt: 'desc' },
          take: 20,
          include: { contact: true, labels: true, messages: { orderBy: { createdAt: 'desc' as const }, take: 1 } },
        },
        notes: { orderBy: { createdAt: 'desc' as const }, take: 50 },
      },
    });
    if (!contact) throw new NotFoundError('Cliente', request.params.id);
    const { conversations, notes, ...rest } = contact;
    return {
      client: clientView(rest),
      conversations: conversations.map(toConversationDTO),
      notes: notes.map(toNoteDTO),
    };
  });

  app.post(`${P}/clients`, async (request, reply) => {
    const body = clientCreateSchema.parse(request.body);
    const attributes: Record<string, unknown> = {
      ...(body.attributes ?? {}),
      dealStage: body.stage?.trim() || DEFAULT_STAGE,
    };
    const contact = await prisma.contact.create({
      data: {
        name: body.name?.trim() || null,
        email: body.email?.trim() || null,
        phone: body.phone?.trim() || null,
        attributes: attributes as Prisma.InputJsonValue,
      },
    });
    let noteId: string | null = null;
    if (body.notes) {
      const note = await prisma.note.create({
        data: { contactId: contact.id, body: body.notes.trim(), authorId: null },
      });
      noteId = note.id;
    }
    await logAgent('AGENT_CLIENT_CREATED', 'Contact', contact.id, {
      name: contact.name,
      stage: attributes['dealStage'],
      ...(noteId ? { noteId } : {}),
    });
    reply.code(201);
    return clientView(contact);
  });

  app.patch<{ Params: { id: string } }>(`${P}/clients/:id`, async (request) => {
    const body = clientPatchSchema.parse(request.body);
    const existing = await prisma.contact.findUnique({ where: { id: request.params.id } });
    if (!existing) throw new NotFoundError('Cliente', request.params.id);
    const current = attrsOf(existing);
    const nextAttributes: Record<string, unknown> = { ...current, ...(body.attributes ?? {}) };
    if (body.stage?.trim()) nextAttributes['dealStage'] = body.stage.trim();
    const changed: string[] = [];
    if (body.name !== undefined && body.name !== existing.name) changed.push('name');
    if (body.email !== undefined && body.email !== existing.email) changed.push('email');
    if (body.phone !== undefined && body.phone !== existing.phone) changed.push('phone');
    if (body.stage?.trim() && body.stage.trim() !== stageOf(existing)) changed.push('stage');
    if (body.attributes) changed.push('attributes');
    const contact = await prisma.contact.update({
      where: { id: existing.id },
      data: {
        name: body.name ?? undefined,
        email: body.email !== undefined ? body.email : undefined,
        phone: body.phone !== undefined ? body.phone : undefined,
        attributes: nextAttributes as Prisma.InputJsonValue,
      },
    });
    let noteId: string | null = null;
    if (body.notes) {
      const note = await prisma.note.create({
        data: { contactId: contact.id, body: body.notes.trim(), authorId: null },
      });
      noteId = note.id;
      changed.push('notes');
    }
    await logAgent('AGENT_CLIENT_UPDATED', 'Contact', contact.id, {
      changed,
      stage: stageOf(contact),
      ...(noteId ? { noteId } : {}),
    });
    return clientView(contact);
  });

  app.get(`${P}/conversations`, async (request) => {
    const query = z
      .object({ clientId: z.string().max(100).optional(), limit: limitSchema })
      .parse(request.query);
    const where: Prisma.ConversationWhereInput = query.clientId ? { contactId: query.clientId } : {};
    const rows = await prisma.conversation.findMany({
      where,
      orderBy: { lastActivityAt: 'desc' },
      take: query.limit,
      include: { contact: true, labels: true, messages: { orderBy: { createdAt: 'desc' as const }, take: 1 } },
    });
    return { items: rows.map(toConversationDTO), total: rows.length, limit: query.limit };
  });

  app.post<{ Params: { id: string } }>(`${P}/conversations/:id/messages`, async (request, reply) => {
    const body = messageSchema.parse(request.body);
    const conversation = await prisma.conversation.findUnique({
      where: { id: request.params.id },
      include: { contact: true },
    });
    if (!conversation) throw new NotFoundError('Conversación', request.params.id);

    if (body.type === 'note') {
      const note = await prisma.note.create({
        data: {
          contactId: conversation.contactId,
          conversationId: conversation.id,
          body: body.body,
          authorId: null,
        },
      });
      await logAgent('AGENT_NOTE_CREATED', 'Conversation', conversation.id, { noteId: note.id, kind: 'note' });
      reply.code(201);
      return { type: 'note' as const, note: toNoteDTO(note) };
    }

    // Mensaje saliente real por el canal de la conversación (sin simular envíos).
    const { getCredentials } = await import('../channels/credentials');
    const { getAdapter } = await import('../channels/registry');
    const { recipientFor } = await import('../channels/recipient');
    const message = await prisma.message.create({
      data: {
        conversationId: conversation.id,
        senderType: 'AGENT',
        senderId: null,
        direction: 'OUTBOUND',
        body: body.body,
        contentType: 'TEXT',
        idempotencyKey: `agent:${conversation.id}:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`,
      },
    });
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: { lastActivityAt: new Date(), unreadCount: 0, firstResponseAt: conversation.firstResponseAt ?? new Date() },
    });
    const credentials = await getCredentials(conversation.channel);
    const adapter = getAdapter(conversation.channel);
    let delivery: { delivered: boolean; provider: string; detail?: string } = { delivered: false, provider: adapter.id };
    try {
      const result = await adapter.send({
        conversationId: conversation.id,
        channel: conversation.channel,
        to: recipientFor(conversation.contact, conversation.channel),
        body: body.body,
        credentials,
      });
      delivery = { delivered: result.delivered, provider: result.provider };
    } catch (error) {
      delivery = { delivered: false, provider: adapter.id, detail: error instanceof Error ? error.message : String(error) };
    }
    await logAgent('AGENT_MESSAGE_SENT', 'Conversation', conversation.id, {
      messageId: message.id,
      kind: 'message',
      delivered: delivery.delivered,
      provider: delivery.provider,
    });
    reply.code(201);
    return { type: 'message' as const, message: toMessageDTO(message), delivery };
  });

  app.get(`${P}/properties`, async (request) => {
    const query = z
      .object({ search: z.string().max(200).optional(), limit: limitSchema })
      .parse(request.query);
    const term = query.search?.trim();
    const where: Prisma.PropertyWhereInput = term
      ? {
          OR: [
            { title: { contains: term, mode: 'insensitive' } },
            { address: { contains: term, mode: 'insensitive' } },
            { city: { contains: term, mode: 'insensitive' } },
          ],
        }
      : {};
    const rows = await prisma.property.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: query.limit,
      include: { contact: true },
    });
    return { items: rows.map(toPropertyDTO), total: rows.length, limit: query.limit };
  });
}
