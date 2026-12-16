import { config as loadDotenv } from 'dotenv';
import { resolve } from 'node:path';
import { z } from 'zod';

// Busca el .env de la raíz del monorepo y, como fallback, el local de apps/api.
loadDotenv({ path: resolve(process.cwd(), '../../.env') });
loadDotenv({ path: resolve(process.cwd(), '.env') });

const boolFromString = (fallback: boolean) =>
  z
    .enum(['true', 'false', '1', '0', ''])
    .default(fallback ? 'true' : 'false')
    .transform((value) => value === 'true' || value === '1');

const optionalString = z.string().trim().default('');
const port = z.coerce.number().int().min(1).max(65535).default(3001);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://nexo:nexo@localhost:5432/nexo?schema=public'),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  // Valor por defecto sólo para desarrollo; en producción es obligatorio cambiarlo.
  JWT_SECRET: z.string().min(8).default('nexo-dev-secret-cambiar-en-produccion-1234567890'),
  PORT: port,
  CORS_ORIGIN: z.string().default('http://localhost:3000'),

  AI_PROVIDER: z.enum(['none', 'openai', 'local']).default('none'),
  AI_MODEL: z.string().default('gpt-4o-mini'),
  OPENAI_API_KEY: optionalString,
  // Base URL compatible con OpenAI (p. ej. https://openrouter.ai/api/v1).
  // Vacía = https://api.openai.com/v1. La clave vive solo en el servidor.
  OPENAI_BASE_URL: optionalString,
  OLLAMA_URL: z.string().url().default('http://localhost:11434'),

  WHATSAPP_WABA_ID: optionalString,
  WHATSAPP_PHONE_NUMBER_ID: optionalString,
  WHATSAPP_ACCESS_TOKEN: optionalString,
  WHATSAPP_VERIFY_TOKEN: z.string().default('nexo-webhook-token'),

  META_APP_ID: optionalString,
  META_APP_SECRET: optionalString,
  META_PAGE_ACCESS_TOKEN: optionalString,
  INSTAGRAM_ACCOUNT_ID: optionalString,

  TELEGRAM_BOT_TOKEN: optionalString,
  TELEGRAM_WEBHOOK_SECRET: optionalString,
  TELEGRAM_REAL: boolFromString(false),
  PUBLIC_WEBHOOK_URL: optionalString,

  // n8n: el CRM reenvía message.created a N8N_WEBHOOK_URL y acepta respuestas
  // firmadas con el mismo secreto en /api/v1/integrations/n8n/reply.
  N8N_WEBHOOK_URL: optionalString,
  N8N_WEBHOOK_SECRET: optionalString,

  // API para agente externo (/api/agent/*): clave estática de servidor comparada
  // con Authorization: Bearer <clave>. Vacía = toda la API de agente responde 401.
  // Nunca se expone al navegador (no es NEXT_PUBLIC_*).
  AGENT_API_KEY: optionalString,

  EMAIL_IMAP_HOST: z.string().default('imap.gmail.com'),
  EMAIL_IMAP_PORT: z.coerce.number().int().default(993),
  EMAIL_IMAP_USER: optionalString,
  EMAIL_IMAP_PASSWORD: optionalString,
  EMAIL_IMAP_TLS: boolFromString(true),
  EMAIL_SMTP_HOST: z.string().default('smtp.gmail.com'),
  EMAIL_SMTP_PORT: z.coerce.number().int().default(587),
  EMAIL_SMTP_USER: optionalString,
  EMAIL_SMTP_PASSWORD: optionalString,
  EMAIL_FROM: optionalString,

  TWILIO_ACCOUNT_SID: optionalString,
  TWILIO_AUTH_TOKEN: optionalString,
  TWILIO_PHONE_NUMBER: optionalString,

  SLACK_WEBHOOK_URL: optionalString,

  NEXT_PUBLIC_API_URL: z.string().default('http://localhost:3001/api/v1'),
  NEXT_PUBLIC_SOCKET_URL: z.string().default('http://localhost:3001'),
  NEXT_PUBLIC_WIDGET_ID: z.string().default('nexo-default'),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('\n');
  throw new Error(`Variables de entorno inválidas:\n${details}`);
}

export const env = parsed.data;
export type Env = typeof env;

if (env.NODE_ENV === 'production' && env.JWT_SECRET.startsWith('nexo-dev-secret')) {
  // No detenemos el arranque (despliegues de prueba), pero avisamos claramente.
  console.warn('[seguridad] JWT_SECRET es el valor por defecto de desarrollo: cámbialo en producción.');
}

/** Indica si una variable de entorno fue realmente configurada (no vacía). */
export function hasEnv(key: keyof Env): boolean {
  const value = env[key];
  return typeof value === 'string' ? value.trim().length > 0 : Boolean(value);
}

/** Versión de la API, usada por /health. */
export const API_VERSION = '0.1.0';
