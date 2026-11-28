import type { FastifyInstance } from 'fastify';
import { API_VERSION } from '../config/env';

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get('/health', async () => ({ status: 'ok' as const, version: API_VERSION }));
}
