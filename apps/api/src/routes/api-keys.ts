import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Role } from '@nexo/shared';
import { prisma } from '../db';
import { ForbiddenError, NotFoundError } from '../domain/errors';
import { requireRole } from '../security/auth';
import { ALL_SCOPES, generateApiKeyMaterial } from '../security/api-key';

/**
 * Gestión de claves API de sistema (solo ADMIN con JWT de usuario).
 * Una clave API nunca puede gestionar claves (anti auto-escalada): si el
 * principal viene de una clave, se deniega aunque su rol sea ADMIN.
 * El secreto en claro se devuelve UNA sola vez al crearla; en BD solo hay hash.
 */
function assertHumanAdmin(request: FastifyRequest): string {
  if (request.apiKey) throw new ForbiddenError('Las claves API no pueden gestionar claves API');
  return request.user!.sub;
}

const createSchema = z.object({
  name: z.string().trim().min(1).max(80),
  role: z.enum(['ADMIN', 'SUPERVISOR', 'AGENT']).default('ADMIN'),
  scopes: z.array(z.enum(ALL_SCOPES)).min(1).max(ALL_SCOPES.length).optional(),
  expiresInDays: z.number().int().min(1).max(3650).optional(),
});

export async function apiKeyRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api-keys', { preHandler: requireRole('ADMIN') }, async (request, reply) => {
    const createdById = assertHumanAdmin(request);
    const body = createSchema.parse(request.body);
    const material = generateApiKeyMaterial();
    const scopes = body.scopes ?? [];
    const expiresAt = body.expiresInDays ? new Date(Date.now() + body.expiresInDays * 24 * 3600_000) : null;
    const row = await prisma.apiKey.create({
      data: {
        name: body.name,
        prefix: material.prefix,
        keyHash: material.keyHash,
        role: body.role as Role,
        scopes,
        createdById,
        expiresAt,
      },
    });
    await prisma.auditLog.create({
      data: {
        userId: createdById,
        action: 'API_KEY_CREATED',
        targetType: 'ApiKey',
        targetId: row.id,
        metadata: { name: row.name, prefix: row.prefix, role: row.role, scopes: row.scopes } as never,
      },
    });
    return reply.status(201).send({
      id: row.id,
      name: row.name,
      prefix: row.prefix,
      apiKey: material.fullKey,
      role: row.role,
      scopes: row.scopes,
      expiresAt: row.expiresAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    });
  });

  app.get('/api-keys', { preHandler: requireRole('ADMIN') }, async (request) => {
    assertHumanAdmin(request);
    const rows = await prisma.apiKey.findMany({ orderBy: { createdAt: 'desc' } });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      prefix: row.prefix,
      role: row.role,
      scopes: row.scopes,
      active: !row.revokedAt && (!row.expiresAt || row.expiresAt.getTime() > Date.now()),
      revokedAt: row.revokedAt?.toISOString() ?? null,
      expiresAt: row.expiresAt?.toISOString() ?? null,
      lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
      lastUsedIp: row.lastUsedIp,
      createdAt: row.createdAt.toISOString(),
    }));
  });

  app.delete<{ Params: { id: string } }>('/api-keys/:id', { preHandler: requireRole('ADMIN') }, async (request) => {
    const userId = assertHumanAdmin(request);
    const row = await prisma.apiKey.findUnique({ where: { id: request.params.id } });
    if (!row) throw new NotFoundError('Clave API', request.params.id);
    if (!row.revokedAt) {
      await prisma.apiKey.update({ where: { id: row.id }, data: { revokedAt: new Date() } });
    }
    await prisma.auditLog.create({
      data: {
        userId,
        action: 'API_KEY_REVOKED',
        targetType: 'ApiKey',
        targetId: row.id,
        metadata: { name: row.name, prefix: row.prefix } as never,
      },
    });
    return { ok: true, id: row.id, revoked: true };
  });
}
