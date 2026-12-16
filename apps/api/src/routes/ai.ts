import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { env } from '../config/env';
import { requireAuth, requireRole } from '../security/auth';
import { aiConfigured, completeChat } from '../ai/embeddings';
import { answerWithRag, indexHelpArticles, searchKnowledge } from '../ai/rag';
import { copilot, handoffToHuman } from '../ai/copilot';
import { assistantSystemSuffix, readAssistantConfig } from './assistant-config';
import { segmentContextLine } from './reports';

/** Mismos prompts por acción que ai/copilot.ts; solo se usan si hay config del asistente. */
const COPILOT_PROMPTS: Record<'draft' | 'improve' | 'summarize' | 'translate', string> = {
  draft: 'Redacta una respuesta profesional, empática y breve en español para el mensaje del cliente.',
  improve: 'Mejora la redacción del texto siguiente: sé claro, cordial y conciso, sin cambiar el significado.',
  summarize: 'Resume el texto en 3 viñetas en español.',
  translate: 'Traduce el texto al español (si ya está en español, tradúcelo al inglés).',
};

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
    // Sin IA configurada, copilot() devuelve AI_UNAVAILABLE_MESSAGE (sin inventar).
    if (!aiConfigured()) return copilot(body.action, body.text);
    const suffix = assistantSystemSuffix(await readAssistantConfig());
    if (!suffix) return copilot(body.action, body.text);
    const content = await completeChat(`${COPILOT_PROMPTS[body.action]}${suffix}`, body.text);
    return { content, provider: 'configured' as const };
  });

  /**
   * Chatbot interno del CRM: el equipo pregunta en lenguaje natural y la IA
   * responde con el contexto de los artículos de ayuda (RAG si está indexado).
   * Solo lectura de conocimiento: nunca ejecuta acciones ni envía mensajes.
   */
  app.post('/ai/chat', async (request) => {
    const body = z
      .object({
        message: z.string().min(1).max(4000),
        history: z
          .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(4000) }))
          .max(10)
          .default([]),
      })
      .parse(request.body);

    let sources: Array<{ source: string; content: string; score: number }> = [];
    let context = '';
    if (aiConfigured()) {
      try {
        const found = await searchKnowledge(body.message, 3);
        sources = found.map((item) => ({ source: item.source, content: item.content.slice(0, 300), score: item.score }));
        if (found.length > 0) {
          context = `\n\nContexto de la base de conocimiento:\n${found.map((item, i) => `[${i + 1}] ${item.content}`).join('\n')}`;
        }
      } catch {
        sources = [];
        context = '';
      }
    }

    const system =
      'Eres el asistente virtual interno de Inmobiliaria Segoviano (CRM para venta y alquiler de propiedades). ' +
      'Ayuda al equipo a atender clientes: sugiere mensajes, resume conversaciones, traduce y explica el uso del CRM. ' +
      'Responde en español, breve y útil. No inventes precios ni disponibilidad de propiedades concretas si no constan en el contexto.' +
      assistantSystemSuffix(await readAssistantConfig()) +
      (await segmentContextLine()) +
      context;
    const transcript = [
      ...body.history.map((turn) => `${turn.role === 'user' ? 'Usuario' : 'Asistente'}: ${turn.content}`),
      `Usuario: ${body.message}`,
      'Asistente:',
    ].join('\n');
    const content = await completeChat(system, transcript);
    return { content, provider: 'configured' as const, sources };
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
