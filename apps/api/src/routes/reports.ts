import type { FastifyInstance } from 'fastify';
import type { Channel } from '@nexo/shared';
import { prisma } from '../db';
import { requireAuth } from '../security/auth';

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10;
}

/**
 * Todas las cifras se calculan desde la base de datos. Si no hay datos,
 * devuelve 0 o listas vacías: nunca se inventa actividad.
 */
export async function reportRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', requireAuth);

  app.get('/reports/overview', async () => {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 3600_000);
    const [
      total,
      open,
      pending,
      resolved,
      newLeads,
      messagesReceived,
      timings,
      byChannelRaw,
      byAgentRaw,
      csatRows,
      users,
      recentConversations,
      recentMessages,
    ] = await Promise.all([
      prisma.conversation.count(),
      prisma.conversation.count({ where: { status: 'OPEN' } }),
      prisma.conversation.count({ where: { status: 'PENDING' } }),
      prisma.conversation.count({ where: { status: 'RESOLVED' } }),
      prisma.contact.count({ where: { createdAt: { gte: sevenDaysAgo } } }),
      prisma.message.count({ where: { direction: 'INBOUND' } }),
      prisma.conversation.findMany({
        where: { OR: [{ firstResponseAt: { not: null } }, { resolvedAt: { not: null } }] },
        select: { createdAt: true, firstResponseAt: true, resolvedAt: true, assigneeId: true },
      }),
      prisma.conversation.groupBy({ by: ['channel'], _count: { _all: true } }),
      prisma.conversation.groupBy({ by: ['assigneeId'], _count: { _all: true } }),
      prisma.csatSurvey.findMany({ select: { rating: true } }),
      prisma.user.findMany({ select: { id: true, name: true, email: true } }),
      prisma.conversation.findMany({
        orderBy: { lastActivityAt: 'desc' },
        take: 5,
        select: { id: true, status: true, lastActivityAt: true, contact: { select: { name: true } } },
      }),
      prisma.message.findMany({
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: { id: true, direction: true, body: true, createdAt: true, conversationId: true },
      }),
    ]);

    const firstResponses = timings
      .filter((item) => item.firstResponseAt)
      .map((item) => (item.firstResponseAt!.getTime() - item.createdAt.getTime()) / 60_000)
      .filter((value) => value >= 0);
    const resolutions = timings
      .filter((item) => item.resolvedAt)
      .map((item) => (item.resolvedAt!.getTime() - item.createdAt.getTime()) / 60_000)
      .filter((value) => value >= 0);

    const channelCounts = new Map<string, { count: number; resolved: number }>();
    for (const row of byChannelRaw) channelCounts.set(row.channel, { count: row._count._all, resolved: 0 });
    const resolvedByChannel = await prisma.conversation.groupBy({
      by: ['channel'],
      where: { status: 'RESOLVED' },
      _count: { _all: true },
    });
    for (const row of resolvedByChannel) {
      const current = channelCounts.get(row.channel) ?? { count: 0, resolved: 0 };
      channelCounts.set(row.channel, { ...current, resolved: row._count._all });
    }
    const byChannel = [...channelCounts.entries()].map(([channel, value]) => ({
      channel: channel as Channel,
      count: value.count,
      resolved: value.resolved,
    }));

    const byAgent = byAgentRaw.map((row) => {
      const user = users.find((item) => item.id === row.assigneeId);
      const agentTimings = timings.filter(
        (item) => item.assigneeId === row.assigneeId && item.firstResponseAt,
      ).map((item) => (item.firstResponseAt!.getTime() - item.createdAt.getTime()) / 60_000);
      return {
        agentId: row.assigneeId ?? 'sin_asignar',
        name: user?.name ?? user?.email ?? 'Sin asignar',
        resolved: row._count._all,
        avgResponseMins: average(agentTimings.filter((value) => value >= 0)),
      };
    });

    const activity = [
      ...recentConversations.map((item) => ({
        id: item.id,
        type: 'conversation',
        label: `${item.status} · ${item.contact.name ?? 'Contacto'}`,
        at: item.lastActivityAt.toISOString(),
      })),
      ...recentMessages.map((item) => ({
        id: item.id,
        type: 'message',
        label: `${item.direction === 'INBOUND' ? 'Recibido' : 'Enviado'}: ${item.body.slice(0, 80)}`,
        at: item.createdAt.toISOString(),
      })),
    ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);

    return {
      total,
      contactCount: await prisma.contact.count(),
      open,
      pending,
      resolved,
      newLeads,
      messagesReceived,
      avgFirstResponseMins: average(firstResponses),
      avgResolutionMins: average(resolutions),
      byChannel,
      byAgent,
      activity,
      csat: csatRows.length ? average(csatRows.map((row) => row.rating)) : 0,
      csatCount: csatRows.length,
    };
  });
}
