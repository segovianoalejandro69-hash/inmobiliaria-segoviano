import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { env } from '../config/env';
import { requireAuth, requireRole } from '../security/auth';
import { aiConfigured } from '../ai/embeddings';
import { answerWithRag, indexHelpArticles, searchKnowledge } from '../ai/rag';
import { copilot, handoffToHuman } from '../ai/copilot';

export async function aiRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', requireAuth);

  app.get('/ai/status', async () => ({
    provider: env.AI_PROVIDER,
    model: env.AI_MODEL,
    configured: aiConfigured(),
  }));

  app.post('/ai/copilot', async (request) => {
    const body = z
      .object({
        action: z.enum(['draft', 'improve', 'summarize', 'translate']),
        text: z.string().min(1).max(20_000),
      })
      .parse(request.body);
    return copilot(body.action, body.text);
  });

  app.post('/ai/answer', async (request) => {
    const body = z.object({ question: z.string().min(1).max(4000) }).parse(request.body);
    return answerWithRag(body.question);
  });

  app.get('/ai/search', async (request) => {
    const query = z.object({ q: z.string().min(1), topK: z.coerce.number().int().min(1).max(20).default(5) }).parse(request.query);
    return { items: await searchKnowledge(query.q, query.topK) };
  });

  app.post('/ai/handoff', async (request) => {
    const body = z.object({ conversationId: z.string().min(1), reason: z.string().max(500).default('Derivación manual') }).parse(request.body);
    return handoffToHuman(body.conversationId, body.reason);
  });

  app.post('/ai/index', { preHandler: requireRole('ADMIN', 'SUPERVISOR') }, async () => indexHelpArticles());
}
