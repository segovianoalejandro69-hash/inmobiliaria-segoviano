import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { DomainError, NotFoundError } from '../domain/errors';
import { requireAuth, requireRole } from '../security/auth';
import { toContactDTO, toConversationDTO, toNoteDTO } from '../utils/dto';

const contactInclude = { contact: true, labels: true, messages: { orderBy: { createdAt: 'desc' as const }, take: 1 } };

const createSchema = z.object({
  name: z.string().max(160).optional(),
  email: z.string().email().optional(),
  phone: z.string().max(40).optional(),
  externalId: z.string().max(200).optional(),
  attributes: z.record(z.unknown()).optional(),
});

const patchSchema = createSchema.partial();

export async function contactRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', requireAuth);

  app.get('/contacts', async (request) => {
    const query = z
      .object({
        q: z.string().optional(),
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(25),
      })
      .parse(request.query);
    const where: Prisma.ContactWhereInput = query.q
      ? {
          OR: [
            { name: { contains: query.q, mode: 'insensitive' } },
            { email: { contains: query.q, mode: 'insensitive' } },
            { phone: { contains: query.q, mode: 'insensitive' } },
          ],
        }
      : {};
    const [items, total] = await Promise.all([
      prisma.contact.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.contact.count({ where }),
    ]);
    return { items: items.map(toContactDTO), total };
  });

  /** Posibles duplicados por email o teléfono normalizados (no borra nada). */
  app.get('/contacts/duplicates', async () => {
    const contacts = await prisma.contact.findMany({ take: 500, orderBy: { createdAt: 'desc' } });
    const groups = new Map<string, typeof contacts>();
    for (const contact of contacts) {
      const keys = [
        contact.email ? `email:${contact.email.trim().toLowerCase()}` : null,
        contact.phone ? `phone:${contact.phone.replace(/[^\d]/g, '')}` : null,
      ].filter((value): value is string => Boolean(value));
      for (const key of keys) groups.set(key, [...(groups.get(key) ?? []), contact]);
    }
    return {
      groups: [...groups.entries()]
        .filter(([, items]) => items.length > 1)
        .map(([key, items]) => ({ key, contacts: items.map(toContactDTO) })),
    };
  });

  app.get<{ Params: { id: string } }>('/contacts/:id', async (request) => {
    const contact = await prisma.contact.findUnique({
      where: { id: request.params.id },
      include: { conversations: { include: contactInclude, orderBy: { lastActivityAt: 'desc' } } },
    });
    if (!contact) throw new NotFoundError('Contacto', request.params.id);
    const { conversations, ...rest } = contact;
    return { ...toContactDTO(rest), conversations: conversations.map(toConversationDTO) };
  });

  app.post('/contacts', async (request, reply) => {
    const body = createSchema.parse(request.body);
    const contact = await prisma.contact.create({
      data: {
        name: body.name,
        email: body.email,
        phone: body.phone,
        externalId: body.externalId,
        attributes: (body.attributes ?? {}) as Prisma.InputJsonValue,
      },
    });
    reply.code(201);
    return toContactDTO(contact);
  });

  app.patch<{ Params: { id: string } }>('/contacts/:id', async (request) => {
    const body = patchSchema.parse(request.body);
    const existing = await prisma.contact.findUnique({ where: { id: request.params.id } });
    if (!existing) throw new NotFoundError('Contacto', request.params.id);
    const contact = await prisma.contact.update({
      where: { id: request.params.id },
      data: {
        name: body.name,
        email: body.email,
        phone: body.phone,
        externalId: body.externalId,
        attributes: body.attributes
          ? ({ ...((existing.attributes ?? {}) as Record<string, unknown>), ...body.attributes } as Prisma.InputJsonValue)
          : undefined,
      },
    });
    return toContactDTO(contact);
  });

  /** Notas internas: NUNCA se envían al contacto ni se publican por webhook. */
  app.get<{ Params: { id: string } }>('/contacts/:id/notes', async (request) => {
    const notes = await prisma.note.findMany({
      where: { contactId: request.params.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return { items: notes.map(toNoteDTO) };
  });

  app.post<{ Params: { id: string } }>('/contacts/:id/notes', async (request, reply) => {
    const body = z
      .object({ body: z.string().min(1).max(10_000), conversationId: z.string().optional() })
      .parse(request.body);
    const contact = await prisma.contact.findUnique({ where: { id: request.params.id } });
    if (!contact) throw new NotFoundError('Contacto', request.params.id);
    const note = await prisma.note.create({
      data: {
        contactId: contact.id,
        body: body.body.trim(),
        conversationId: body.conversationId ?? null,
        authorId: request.user!.sub,
      },
    });
    reply.code(201);
    return toNoteDTO(note);
  });

  /** Borrado con confirmación explícita (query ?confirm=true). */
  app.delete<{ Params: { id: string }; Querystring: { confirm?: string } }>('/contacts/:id', { preHandler: requireRole('ADMIN', 'SUPERVISOR') }, async (request, reply) => {
    if (request.query.confirm !== 'true' && request.query.confirm !== '1') {
      throw new DomainError('Confirma el borrado con ?confirm=true', 400, 'CONFIRMATION_REQUIRED');
    }
    const contact = await prisma.contact.findUnique({ where: { id: request.params.id } });
    if (!contact) throw new NotFoundError('Contacto', request.params.id);
    await prisma.contact.delete({ where: { id: contact.id } });
    reply.code(204).send();
  });
}
