import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { NotFoundError } from '../domain/errors';
import { requireAuth } from '../security/auth';
import { toContactDTO, toConversationDTO } from '../utils/dto';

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
}
