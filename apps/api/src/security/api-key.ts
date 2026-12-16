import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import argon2 from 'argon2';
import type { FastifyRequest } from 'fastify';
import type { ApiKey } from '@prisma/client';
import { prisma } from '../db';
import { DomainError } from '../domain/errors';

/**
 * Claves API de sistema para agentes externos (Muse for Meta, n8n).
 * - Formato: `nx_live_<prefix>_<secreto>`; en BD solo se guarda el prefix
 *   (localizable) y el SHA-256 de la clave completa (entropía alta: SHA-256
 *   es suficiente y rápido por petición).
 * - El principal asociado es un usuario de sistema dedicado (FKs válidas en
 *   mensajes/notas), nunca el usuario humano que creó la clave.
 * - Alcance por ruta (scopes): denegación por defecto para principales API key.
 */

export const API_KEY_SCHEME = 'nx_live_';

export const ALL_SCOPES = [
  'conversations:read',
  'conversations:write',
  'conversations:reply',
  'contacts:read',
  'contacts:write',
  'properties:read',
  'properties:write',
  'reports:read',
  'ai:use',
  'integrations:read',
  'assistant:read',
  'catalogs:read',
  'n8n:reply',
] as const;

export type ApiKeyScope = (typeof ALL_SCOPES)[number];

/** Scopes del preset completo tipo Muse for Meta (rol ADMIN acotado). */
export const MUSE_SCOPES: ApiKeyScope[] = [
  'conversations:read',
  'conversations:write',
  'conversations:reply',
  'contacts:read',
  'contacts:write',
  'properties:read',
  'properties:write',
  'reports:read',
  'ai:use',
  'integrations:read',
  'assistant:read',
  'catalogs:read',
];

/** Scopes del preset n8n (solo el puente de respuesta). */
export const N8N_SCOPES: ApiKeyScope[] = ['n8n:reply'];

export interface GeneratedApiKey {
  fullKey: string;
  prefix: string;
  keyHash: string;
}

export function hashApiKey(fullKey: string): string {
  return createHash('sha256').update(fullKey).digest('hex');
}

/** Genera material nuevo: prefix localizable + secreto aleatorio (mostrar una sola vez). */
export function generateApiKeyMaterial(): GeneratedApiKey {
  const prefix = randomBytes(6).toString('base64url');
  const secret = randomBytes(32).toString('base64url');
  const fullKey = `${API_KEY_SCHEME}${prefix}_${secret}`;
  return { fullKey, prefix, keyHash: hashApiKey(fullKey) };
}

/** Extrae la clave presentada: cabecera `x-api-key` o `Authorization: Bearer nx_live_…`. */
export function apiKeyFromRequest(request: FastifyRequest): string | null {
  const header = request.headers['x-api-key'];
  const rawHeader = Array.isArray(header) ? header[0] : header;
  if (rawHeader && rawHeader.trim()) return rawHeader.trim();
  const authorization = request.headers.authorization;
  if (authorization?.toLowerCase().startsWith('bearer ')) {
    const token = authorization.slice(7).trim();
    if (token.startsWith(API_KEY_SCHEME)) return token;
  }
  return null;
}

function parseApiKey(raw: string): { prefix: string } | null {
  // El prefijo tiene longitud FIJA (6 bytes aleatorios → 8 caracteres base64url):
  // anclarlo evita que el `_` del secreto se confunda con el separador.
  const match = raw.match(/^nx_live_([A-Za-z0-9_-]{8})_([A-Za-z0-9_-]{32,})$/);
  return match ? { prefix: match[1] } : null;
}

/** Usuario de sistema dueño de las acciones hechas con claves API (FKs válidas). */
export async function ensureSystemUser() {
  const email = 'sistema@nexo.local';
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) return existing;
  return prisma.user.create({
    data: {
      email,
      name: 'Sistema (claves API)',
      role: 'ADMIN',
      active: true,
      passwordHash: await argon2.hash(randomBytes(32).toString('hex'), { type: argon2.argon2id }),
    },
  });
}

// Rate-limit en memoria por clave (por instancia serverless: disuasorio, no garantía global).
const rateBuckets = new Map<string, { windowStart: number; count: number }>();

function checkApiKeyRateLimit(apiKeyId: string, isWrite: boolean): void {
  const limit = isWrite ? 30 : 180;
  const now = Date.now();
  const bucket = rateBuckets.get(apiKeyId);
  if (!bucket || now - bucket.windowStart >= 60_000) {
    rateBuckets.set(apiKeyId, { windowStart: now, count: 1 });
    return;
  }
  bucket.count += 1;
  if (bucket.count > limit) {
    throw new DomainError('Límite de peticiones de la clave API superado; espera un minuto', 429, 'RATE_LIMITED');
  }
}

export interface VerifiedApiKey {
  key: ApiKey;
  systemUser: { id: string; email: string };
}

/**
 * Verifica una clave completa. Devuelve null si no es válida (formato, no
 * existe, revocada, caducada o hash distinto). Lanza 429 si supera el límite.
 * No comprueba scopes de ruta (eso lo hace `requiredScopesFor` en requireAuth).
 */
export async function verifyApiKey(raw: string, request?: FastifyRequest): Promise<VerifiedApiKey | null> {
  const parsed = parseApiKey(raw.trim());
  if (!parsed) return null;
  const key = await prisma.apiKey.findUnique({ where: { prefix: parsed.prefix } });
  if (!key || key.revokedAt) return null;
  if (key.expiresAt && key.expiresAt.getTime() <= Date.now()) return null;
  const presented = Buffer.from(hashApiKey(raw.trim()), 'hex');
  const stored = Buffer.from(key.keyHash, 'hex');
  if (presented.length !== stored.length || !timingSafeEqual(presented, stored)) return null;

  checkApiKeyRateLimit(key.id, Boolean(request && request.method !== 'GET' && request.method !== 'HEAD'));

  const systemUser = await ensureSystemUser();
  // lastUsedAt con throttling (máx. una escritura por minuto por clave).
  if (!key.lastUsedAt || Date.now() - key.lastUsedAt.getTime() > 60_000) {
    const ip = request?.ip;
    await prisma.apiKey
      .update({ where: { id: key.id }, data: { lastUsedAt: new Date(), lastUsedIp: ip ? String(ip).slice(0, 64) : key.lastUsedIp } })
      .catch(() => undefined);
  }
  return { key, systemUser: { id: systemUser.id, email: systemUser.email } };
}

/**
 * Scopes exigidos para una ruta (método + path sin query) cuando el principal
 * es una clave API. Devuelve:
 * - 'DENY': prohibido siempre para claves API (gestión de claves/credenciales, borrados…)
 * - string[]: basta con tener uno de esos scopes
 * - null: sin mapeo → denegar por defecto
 */
export function requiredScopesFor(method: string, rawUrl: string): string[] | 'DENY' | null {
  const withPrefix = rawUrl.split('?')[0].replace(/\/+$/, '') || '/';
  const path = withPrefix.startsWith('/api/v1/') ? withPrefix.slice('/api/v1'.length) : withPrefix;
  const m = method.toUpperCase();
  const isWrite = m !== 'GET' && m !== 'HEAD';

  // Nunca para claves API: gestión de claves, credenciales de canal, registro, borrados.
  if (/^\/api-keys(\/|$)/.test(path)) return 'DENY';
  if (/^\/webhook-endpoints(\/|$)/.test(path)) return 'DENY';
  if (path === '/auth/register') return 'DENY';
  if (m === 'DELETE' && /^\/contacts\/[^/]+$/.test(path)) return 'DENY';
  if (m === 'DELETE' && /^\/properties\/[^/]+$/.test(path)) return 'DENY';
  if (m === 'PUT' && /^\/integrations\/[^/]+$/.test(path)) return 'DENY';
  if (path === '/assistant-config' && isWrite) return 'DENY';

  if (/^\/conversations\/[^/]+\/messages$/.test(path)) return m === 'POST' ? ['conversations:reply'] : ['conversations:read'];
  if (/^\/conversations(\/|$)/.test(path)) return isWrite ? ['conversations:write'] : ['conversations:read'];
  if (/^\/contacts(\/|$)/.test(path)) return isWrite ? ['contacts:write'] : ['contacts:read'];
  if (/^\/properties(\/|$)/.test(path)) return isWrite ? ['properties:write'] : ['properties:read'];
  if (/^\/reports(\/|$)/.test(path)) return ['reports:read'];
  if (path === '/ai/status' || /^\/ai\/(chat|copilot|answer|search)$/.test(path)) return ['ai:use'];
  if (path === '/ai/handoff') return ['conversations:write'];
  if (path === '/ai/index') return 'DENY';
  if (path === '/integrations/telegram/status' || path === '/integrations/n8n/status') return ['integrations:read'];
  if (path === '/agent/manifest') return ['integrations:read'];
  if (path === '/assistant-config') return ['assistant:read'];
  if (/^\/(labels|macros|automations|teams)(\/|$)/.test(path)) return isWrite ? ['catalogs:write'] : ['catalogs:read'];
  if (/^\/users(\/|$)/.test(path)) return 'DENY';
  if (/^\/audit-logs(\/|$)/.test(path)) return 'DENY';
  return null;
}
