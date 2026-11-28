import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import { Prisma } from '@prisma/client';
import { ZodError } from 'zod';
import { env } from './config/env';
import { DomainError } from './domain/errors';
import { storeRawBody } from './http/raw-body';
import { registerRoutes } from './routes';

export async function buildApp(): Promise<FastifyInstance> {
  const app = Fastify({
    logger: {
      level: env.NODE_ENV === 'production' ? 'warn' : 'info',
      transport: undefined,
      redact: ['req.headers.authorization', 'req.headers.cookie'],
    },
    bodyLimit: 2 * 1024 * 1024,
    trustProxy: true,
  });

  await app.register(cors, {
    origin: env.CORS_ORIGIN.split(',').map((value) => value.trim()),
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });

  // Guardamos el cuerpo exacto para poder verificar HMAC en los webhooks.
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_request, body, done) => {
    storeRawBody(_request, String(body));
    try {
      done(null, JSON.parse(String(body)) as unknown);
    } catch (error) {
      done(error as Error, undefined);
    }
  });
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_request, body, done) => {
    storeRawBody(_request, String(body));
    done(null, Object.fromEntries(new URLSearchParams(String(body))));
  });
  app.addContentTypeParser('text/plain', { parseAs: 'string' }, (_request, body, done) => {
    storeRawBody(_request, String(body));
    done(null, String(body));
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ZodError) {
      reply.code(400).send({
        error: 'VALIDATION_ERROR',
        message: 'Datos no válidos',
        details: error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
      });
      return;
    }
    if (error instanceof DomainError) {
      reply.code(error.statusCode).send({ error: error.code, message: error.message });
      return;
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        reply.code(409).send({ error: 'CONFLICT', message: 'Ya existe un registro con esos datos únicos' });
        return;
      }
      if (error.code === 'P2025') {
        reply.code(404).send({ error: 'NOT_FOUND', message: 'Registro no encontrado' });
        return;
      }
    }
    app.log.error(error);
    reply.code(500).send({ error: 'INTERNAL_ERROR', message: 'Error interno del servidor' });
  });

  app.setNotFoundHandler((_request, reply) => {
    reply.code(404).send({ error: 'NOT_FOUND', message: 'Ruta no encontrada' });
  });

  await registerRoutes(app);
  return app;
}
