import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../db';
import { requireAuth, requireRole } from '../security/auth';
import { maskSecret } from '../security/masking';
import { isChannel } from '../channels/registry';

const articleSchema = z.object({
  title: z.string().min(1).max(200),
  slug: z.string().min(1).max(200).regex(/^[a-z0-9-]+$/),
  body: z.string().min(1),
  category: z.string().max(100).optional(),
  published: z.boolean().default(true),
});

export async function helpRoutes(app: FastifyInstance): Promise<void> {
  app.get('/help/articles', async (request) => {
    const query = z.object({ q: z.string().optional(), category: z.string().optional() }).parse(request.query);
    const articles = await prisma.helpArticle.findMany({
      where: {
        published: true,
        ...(query.category ? { category: query.category } : {}),
        ...(query.q ? { OR: [{ title: { contains: query.q, mode: 'insensitive' } }, { body: { contains: query.q, mode: 'insensitive' } }] } : {}),
      },
      orderBy: { updatedAt: 'desc' },
    });
    return articles.map((article) => ({
      id: article.id,
      title: article.title,
      slug: article.slug,
      body: article.body,
      category: article.category,
      published: article.published,
      createdAt: article.createdAt.toISOString(),
      updatedAt: article.updatedAt.toISOString(),
    }));
  });

  app.post('/help/articles', { preHandler: requireRole('ADMIN', 'SUPERVISOR') }, async (request, reply) => {
    const body = articleSchema.parse(request.body);
    const article = await prisma.helpArticle.create({ data: body });
    reply.code(201);
    return article;
  });

  /** Gestión de endpoints de webhooks salientes (el secreto nunca se devuelve en claro). */
  app.get('/webhook-endpoints', { preHandler: requireRole('ADMIN') }, async () => {
    const endpoints = await prisma.webhookEndpoint.findMany({ orderBy: { createdAt: 'desc' } });
    return endpoints.map((item) => ({ ...item, secret: maskSecret(item.secret) }));
  });

  app.post('/webhook-endpoints', { preHandler: requireRole('ADMIN') }, async (request, reply) => {
    const body = z
      .object({
        channel: z.string().min(1),
        url: z.string().url(),
        secret: z.string().min(8),
        events: z.array(z.string()).default([]),
      })
      .parse(request.body);
    if (!isChannel(body.channel)) throw new Error('Canal no válido');
    const endpoint = await prisma.webhookEndpoint.create({
      data: {
        channel: body.channel,
        url: body.url,
        secret: body.secret,
        events: body.events,
      },
    });
    reply.code(201);
    return { ...endpoint, secret: maskSecret(endpoint.secret) };
  });

  app.get('/audit-logs', { preHandler: requireAuth }, async (request) => {
    const query = z.object({ page: z.coerce.number().int().min(1).default(1), take: z.coerce.number().int().min(1).max(100).default(50) }).parse(request.query);
    const logs = await prisma.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      skip: (query.page - 1) * query.take,
      take: query.take,
    });
    return logs.map((log) => ({ ...log, createdAt: log.createdAt.toISOString(), metadata: log.metadata }));
  });
}
