import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { DomainError, NotFoundError } from '../domain/errors';
import { requireAuth, requireRole } from '../security/auth';
import { toPropertyDTO } from '../utils/dto';

const operations = ['SALE', 'RENT'] as const;
const statuses = ['AVAILABLE', 'RESERVED', 'SOLD', 'RENTED', 'ARCHIVED'] as const;

const createSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  operation: z.enum(operations).default('SALE'),
  propertyType: z.string().min(1).max(60).default('Casa'),
  price: z.coerce.number().positive().max(1_000_000_000),
  currency: z.string().min(3).max(10).default('MXN'),
  bedrooms: z.coerce.number().int().min(0).max(50).nullable().optional(),
  bathrooms: z.coerce.number().int().min(0).max(50).nullable().optional(),
  areaM2: z.coerce.number().positive().max(1_000_000).nullable().optional(),
  address: z.string().max(300).nullable().optional(),
  city: z.string().max(120).nullable().optional(),
  status: z.enum(statuses).default('AVAILABLE'),
  contactId: z.string().nullable().optional(),
  agentId: z.string().nullable().optional(),
  attributes: z.record(z.unknown()).optional(),
});

const patchSchema = createSchema.partial();

async function assertRelations(contactId?: string | null, agentId?: string | null): Promise<void> {
  if (contactId) {
    const contact = await prisma.contact.findUnique({ where: { id: contactId } });
    if (!contact) throw new NotFoundError('Contacto', contactId);
  }
  if (agentId) {
    const agent = await prisma.user.findUnique({ where: { id: agentId } });
    if (!agent) throw new NotFoundError('Usuario', agentId);
  }
}

export async function propertyRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', requireAuth);

  app.get('/properties', async (request) => {
    const query = z
      .object({
        q: z.string().optional(),
        operation: z.enum(operations).optional(),
        status: z.enum(statuses).optional(),
        propertyType: z.string().optional(),
        contactId: z.string().optional(),
        page: z.coerce.number().int().min(1).default(1),
        pageSize: z.coerce.number().int().min(1).max(100).default(25),
      })
      .parse(request.query);
    const where: Prisma.PropertyWhereInput = {};
    if (query.operation) where.operation = query.operation;
    if (query.status) where.status = query.status;
    if (query.propertyType) where.propertyType = query.propertyType;
    if (query.contactId) where.contactId = query.contactId;
    if (query.q) {
      where.OR = [
        { title: { contains: query.q, mode: 'insensitive' } },
        { address: { contains: query.q, mode: 'insensitive' } },
        { city: { contains: query.q, mode: 'insensitive' } },
      ];
    }
    const [items, total] = await Promise.all([
      prisma.property.findMany({
        where,
        include: { contact: true },
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      prisma.property.count({ where }),
    ]);
    return { items: items.map(toPropertyDTO), total };
  });

  app.get<{ Params: { id: string } }>('/properties/:id', async (request) => {
    const property = await prisma.property.findUnique({
      where: { id: request.params.id },
      include: { contact: true },
    });
    if (!property) throw new NotFoundError('Propiedad', request.params.id);
    return toPropertyDTO(property);
  });

  app.post('/properties', async (request, reply) => {
    const body = createSchema.parse(request.body);
    await assertRelations(body.contactId, body.agentId);
    const property = await prisma.property.create({
      data: {
        title: body.title,
        description: body.description,
        operation: body.operation,
        propertyType: body.propertyType,
        price: body.price,
        currency: body.currency,
        bedrooms: body.bedrooms ?? null,
        bathrooms: body.bathrooms ?? null,
        areaM2: body.areaM2 ?? null,
        address: body.address ?? null,
        city: body.city ?? null,
        status: body.status,
        contactId: body.contactId ?? null,
        agentId: body.agentId ?? null,
        attributes: (body.attributes ?? {}) as Prisma.InputJsonValue,
      },
      include: { contact: true },
    });
    reply.code(201);
    return toPropertyDTO(property);
  });

  app.patch<{ Params: { id: string } }>('/properties/:id', async (request) => {
    const body = patchSchema.parse(request.body);
    const existing = await prisma.property.findUnique({ where: { id: request.params.id } });
    if (!existing) throw new NotFoundError('Propiedad', request.params.id);
    await assertRelations(body.contactId, body.agentId);
    const property = await prisma.property.update({
      where: { id: existing.id },
      data: {
        title: body.title,
        description: body.description,
        operation: body.operation,
        propertyType: body.propertyType,
        price: body.price,
        currency: body.currency,
        bedrooms: body.bedrooms,
        bathrooms: body.bathrooms,
        areaM2: body.areaM2,
        address: body.address,
        city: body.city,
        status: body.status,
        contactId: body.contactId,
        agentId: body.agentId,
        attributes: body.attributes
          ? ({ ...((existing.attributes ?? {}) as Record<string, unknown>), ...body.attributes } as Prisma.InputJsonValue)
          : undefined,
      },
      include: { contact: true },
    });
    return toPropertyDTO(property);
  });

  app.delete<{ Params: { id: string }; Querystring: { confirm?: string } }>('/properties/:id', { preHandler: requireRole('ADMIN', 'SUPERVISOR') }, async (request, reply) => {
    if (request.query.confirm !== 'true' && request.query.confirm !== '1') {
      throw new DomainError('Confirma el borrado con ?confirm=true', 400, 'CONFIRMATION_REQUIRED');
    }
    const property = await prisma.property.findUnique({ where: { id: request.params.id } });
    if (!property) throw new NotFoundError('Propiedad', request.params.id);
    await prisma.property.delete({ where: { id: property.id } });
    reply.code(204).send();
  });
}
