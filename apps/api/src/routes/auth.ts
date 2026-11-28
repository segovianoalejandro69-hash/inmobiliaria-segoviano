import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../db';
import { hashPassword, requireAuth, setAuthCookie, signToken, clearAuthCookie, toUserDTO, verifyPassword } from '../security/auth';
import { DomainError, UnauthorizedError } from '../domain/errors';

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post('/auth/login', async (request, reply) => {
    const { email, password } = credentialsSchema.parse(request.body);
    const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (!user || !user.active || !(await verifyPassword(user.passwordHash, password))) {
      throw new UnauthorizedError('Credenciales incorrectas');
    }
    const token = signToken(user);
    setAuthCookie(reply, token);
    await prisma.auditLog.create({ data: { userId: user.id, action: 'LOGIN', targetType: 'User', targetId: user.id } });
    return { token, user: toUserDTO(user) };
  });

  app.post('/auth/register', async (request, reply) => {
    const body = credentialsSchema.extend({ name: z.string().min(1).max(120).optional() }).parse(request.body);
    const email = body.email.toLowerCase();
    if (await prisma.user.findUnique({ where: { email } })) {
      throw new DomainError('Ya existe un usuario con ese email', 409, 'EMAIL_TAKEN');
    }
    const user = await prisma.user.create({
      data: { email, passwordHash: await hashPassword(body.password), name: body.name, role: 'AGENT' },
    });
    const token = signToken(user);
    setAuthCookie(reply, token);
    await prisma.auditLog.create({ data: { userId: user.id, action: 'REGISTER', targetType: 'User', targetId: user.id } });
    reply.code(201);
    return { token, user: toUserDTO(user) };
  });

  app.get('/auth/me', { preHandler: requireAuth }, async (request) => {
    const user = await prisma.user.findUnique({ where: { id: request.user!.sub } });
    if (!user) throw new UnauthorizedError();
    return toUserDTO(user);
  });

  app.post('/auth/logout', async (_request, reply) => {
    clearAuthCookie(reply);
    return { ok: true };
  });
}
