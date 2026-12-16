import argon2 from 'argon2';
import type { FastifyReply, FastifyRequest } from 'fastify';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import type { Role, UserDTO } from '@nexo/shared';
import type { User } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../db';
import { ForbiddenError, UnauthorizedError } from '../domain/errors';
import { apiKeyFromRequest, requiredScopesFor, verifyApiKey } from './api-key';

export interface AuthClaims extends JwtPayload {
  sub: string;
  email: string;
  role: Role;
}

const COOKIE_NAME = 'nexo_token';

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id });
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

export function signToken(user: Pick<User, 'id' | 'email' | 'role'>): string {
  return jwt.sign({ sub: user.id, email: user.email, role: user.role }, env.JWT_SECRET, {
    expiresIn: '7d',
    issuer: 'nexo-inbox',
  });
}

export function decodeToken(token: string): AuthClaims | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { issuer: 'nexo-inbox' });
    if (typeof payload === 'string') return null;
    const claims = payload as AuthClaims;
    if (!claims.sub || !claims.role) return null;
    return claims;
  } catch {
    return null;
  }
}

function parseCookies(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    result[key] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return result;
}

export function tokenFromRequest(request: FastifyRequest): string | null {
  const authorization = request.headers.authorization;
  if (authorization?.toLowerCase().startsWith('bearer ')) {
    return authorization.slice(7).trim();
  }
  const cookie = parseCookies(request.headers.cookie)[COOKIE_NAME];
  return cookie ?? null;
}

export function setAuthCookie(reply: FastifyReply, token: string): void {
  const secure = env.NODE_ENV === 'production' ? '; Secure' : '';
  reply.header(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 24 * 3600}${secure}`,
  );
}

export function clearAuthCookie(reply: FastifyReply): void {
  reply.header('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

/**
 * Middleware: exige un JWT válido en Bearer o en cookie httpOnly.
 * Guarda los claims en `request.user`.
 */
export async function requireAuth(request: FastifyRequest): Promise<void> {
  // Clave API de sistema (Muse for Meta, n8n…): header x-api-key o Bearer nx_live_…
  if (request.apiKey && request.user) return; // ya verificada en esta petición (requireRole la llama otra vez)
  const presentedKey = apiKeyFromRequest(request);
  if (presentedKey) {
    const verified = await verifyApiKey(presentedKey, request);
    if (!verified) throw new UnauthorizedError('Clave de API inválida, caducada o revocada');
    const required = requiredScopesFor(request.method, request.url);
    if (required === 'DENY' || required === null) {
      throw new ForbiddenError('Las claves API no pueden usar esta ruta');
    }
    if (!required.some((scope) => verified.key.scopes.includes(scope))) {
      throw new ForbiddenError('La clave API no tiene el permiso necesario para esta ruta');
    }
    request.user = { sub: verified.systemUser.id, email: verified.systemUser.email, role: verified.key.role };
    request.apiKey = {
      id: verified.key.id,
      name: verified.key.name,
      scopes: verified.key.scopes,
      role: verified.key.role,
    };
    return;
  }

  const token = tokenFromRequest(request);
  if (!token) throw new UnauthorizedError('Falta el token de autenticación');
  const claims = decodeToken(token);
  if (!claims) throw new UnauthorizedError('Token inválido o caducado');

  const user = await prisma.user.findUnique({ where: { id: claims.sub } });
  if (!user || !user.active) throw new UnauthorizedError('Usuario inactivo o inexistente');
  request.user = claims;
}

/** Middleware: exige uno de los roles indicados. ADMIN siempre tiene acceso. */
export function requireRole(...roles: Role[]) {
  return async (request: FastifyRequest): Promise<void> => {
    await requireAuth(request);
    const role = request.user?.role;
    if (!role) throw new UnauthorizedError();
    if (role !== 'ADMIN' && !roles.includes(role)) {
      throw new ForbiddenError(`Se requiere uno de estos roles: ${roles.join(', ')}`);
    }
  };
}

export function toUserDTO(user: User): UserDTO {
  return {
    id: user.id,
    email: user.email,
    name: user.name ?? undefined,
    role: user.role,
    avatarUrl: user.avatarUrl,
    active: user.active,
    teamId: user.teamId,
    createdAt: user.createdAt.toISOString(),
  };
}
