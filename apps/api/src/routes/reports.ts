import type { FastifyInstance } from 'fastify';
import { prisma } from '../db';
import { requireAuth } from '../security/auth';

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10;
}

export async function reportRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', requireAuth);

  app.get('/reports/overview', async () => {
    const [total, open, resolved, timings, byChannelRaw, byAgentRaw, csatRows, users] = await Promise.all([
      prisma.conversation.count(),
      prisma.conversation.count({ where: { status: 'OPEN' } }),
      prisma.conversation.count({ where: { status: 'RESOLVED' } }),
      prisma.conversation.findMany({
        where: { OR: [{ firstResponseAt: { not: null } }, { resolvedAt: { not: null } }] },
        select: { createdAt: true, firstResponseAt: true, resolvedAt: true },
      }),
      prisma.conversation.groupBy({ by: ['channel'], _count: { _all: true } }),
      prisma.conversation.groupBy({ by: ['assigneeId'], _count: { _all: true } }),
      prisma.csatSurvey.findMany({ select: { rating: true } }),
      prisma.user.findMany({ select: { id: true, name: true, email: true } }),
    ]);

    const firstResponses = timings
      .filter((item) => item.firstResponseAt)
      .map((item) => (item.firstResponseAt!.getTime() - item.createdAt.getTime()) / 60_000)
      .filter((value) => value >= 0);
    const resolutions = timings
      .filter((item) => item.resolvedAt)
      .map((item) => (item.resolvedAt!.getTime() - item.createdAt.getTime()) / 60_000)
      .filter((value) => value >= 0);

    const byChannel: Record<string, number> = {};
    for (const row of byChannelRaw) byChannel[row.channel] = row._count._all;
    const byAgent: Record<string, number> = {};
    for (const row of byAgentRaw) {
      const name = users.find((user) => user.id === row.assigneeId)?.name ??
        users.find((user) => user.id === row.assigneeId)?.email ??
        'sin_asignar';
      byAgent[name] = row._count._all;
    }

    return {
      total,
      open,
      resolved,
      avgFirstResponseMins: average(firstResponses),
      avgResolutionMins: average(resolutions),
      byChannel,
      byAgent,
      csat: {
        average: average(csatRows.map((row) => row.rating)),
        count: csatRows.length,
      },
    };
  });
}
