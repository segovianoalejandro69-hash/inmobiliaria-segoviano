import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '../db';
import { requireAuth, requireRole } from '../security/auth';

/**
 * Configuración del asistente IA, persistida en IntegrationConfig.credentials.
 *
 * Nota de esquema: `IntegrationConfig.channel` es el enum cerrado `Channel`
 * (prisma/schema.prisma) y no incluye un valor ASSISTANT; sin migración nueva
 * se guarda como valor anidado `assistant_config` dentro de la fila del canal
 * API existente (las claves no-cadena se ignoran en getCredentials). El nombre
 * lógico del canal de configuración sigue siendo ASSISTANT.
 */
export const ASSISTANT_CONFIG_CHANNEL = 'ASSISTANT';
const STORAGE_CHANNEL = 'API' as const;
const STORAGE_KEY = 'assistant_config';

/** Límite seguro de base de conocimiento que se incorpora al system prompt. */
export const ASSISTANT_KNOWLEDGE_PROMPT_LIMIT = 6000;

export interface AssistantConfig {
  instructions: string;
  personality: string;
  knowledgeText: string;
  /** Informativo y fijo: el modelo se configura solo por entorno (OpenRouter free). */
  modelFreeOnly: true;
}

const EMPTY_CONFIG: AssistantConfig = {
  instructions: '',
  personality: '',
  knowledgeText: '',
  modelFreeOnly: true,
};

const putSchema = z.object({
  instructions: z.string().max(4000).default(''),
  personality: z.string().max(200).default(''),
  knowledgeText: z.string().max(20_000).default(''),
  modelFreeOnly: z.literal(true).optional().default(true),
});

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** Lee la config guardada; ante cualquier fallo de BD devuelve los defaults. */
export async function readAssistantConfig(): Promise<AssistantConfig> {
  try {
    const row = await prisma.integrationConfig.findUnique({ where: { channel: STORAGE_CHANNEL } });
    const credentials = (row?.credentials ?? {}) as Record<string, unknown>;
    const nested = (credentials[STORAGE_KEY] ?? {}) as Record<string, unknown>;
    return {
      // Se acepta también el formato plano por si otro cliente lo guardó así.
      instructions: asString(nested.instructions ?? credentials.assistant_instructions),
      personality: asString(nested.personality ?? credentials.assistant_personality),
      knowledgeText: asString(nested.knowledgeText ?? credentials.assistant_knowledge_text),
      modelFreeOnly: true,
    };
  } catch (error) {
    console.warn('[assistant-config] no se pudo leer la configuración; se usan los valores por defecto:', error instanceof Error ? error.message : error);
    return { ...EMPTY_CONFIG };
  }
}

/**
 * Sufijo para el system prompt con la configuración del negocio.
 * Cadena vacía si no hay nada configurado (se usan los prompts actuales).
 */
export function assistantSystemSuffix(config: AssistantConfig): string {
  const parts: string[] = [];
  const instructions = config.instructions.trim();
  if (instructions) parts.push(`Instrucciones del negocio: ${instructions}`);
  const personality = config.personality.trim();
  if (personality) parts.push(`Tono y personalidad: ${personality}`);
  const knowledge = config.knowledgeText.trim().slice(0, ASSISTANT_KNOWLEDGE_PROMPT_LIMIT);
  if (knowledge) parts.push(`Base de conocimiento del negocio (úsala como referencia; no inventes datos fuera de ella):\n${knowledge}`);
  if (parts.length === 0) return '';
  return `\n\nConfiguración del asistente:\n${parts.join('\n')}`;
}

export async function assistantConfigRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', requireAuth);

  /** Lectura para cualquier usuario autenticado. Nunca devuelve secretos. */
  app.get('/assistant-config', async () => readAssistantConfig());

  /** Escritura solo ADMIN/SUPERVISOR. */
  app.put('/assistant-config', { preHandler: requireRole('ADMIN', 'SUPERVISOR') }, async (request) => {
    const body = putSchema.parse(request.body);
    const config: AssistantConfig = {
      instructions: body.instructions,
      personality: body.personality,
      knowledgeText: body.knowledgeText,
      modelFreeOnly: true,
    };

    const existing = await prisma.integrationConfig.findUnique({ where: { channel: STORAGE_CHANNEL } });
    const previous = (existing?.credentials ?? {}) as Record<string, unknown>;
    // Se conservan las demás credenciales del canal API (p. ej. jwt_secret).
    const merged: Record<string, unknown> = { ...previous, [STORAGE_KEY]: config };
    await prisma.integrationConfig.upsert({
      where: { channel: STORAGE_CHANNEL },
      create: {
        channel: STORAGE_CHANNEL,
        enabled: false,
        credentials: merged as Prisma.InputJsonValue,
        status: 'activo',
      },
      update: { credentials: merged as Prisma.InputJsonValue },
    });
    return config;
  });
}
