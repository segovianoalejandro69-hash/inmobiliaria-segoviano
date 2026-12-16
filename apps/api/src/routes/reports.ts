import type { FastifyInstance } from 'fastify';
import type { Channel } from '@nexo/shared';
import { prisma } from '../db';
import { requireAuth } from '../security/auth';

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10;
}

/** Intenciones reconocidas en el informe (espejo del enum `intent` de Conversation). */
const INTENT_KEYS = ['SALES', 'SUPPORT', 'COMPLAINT', 'HUMAN_REQUEST', 'OTHER'] as const;
type IntentKey = (typeof INTENT_KEYS)[number];

/** Etiquetas automáticas de intención -> clave del informe. */
const INTENT_LABEL_TO_KEY: Record<string, IntentKey> = {
  'intent-ventas': 'SALES',
  'intent-soporte': 'SUPPORT',
  'intent-queja': 'COMPLAINT',
  'intent-humano': 'HUMAN_REQUEST',
  'intent-otro': 'OTHER',
};

/**
 * Intención de una conversación sin depender de que el schema ya tenga el
 * campo `intent`: si la fila lo trae (tras el merge del backend) se usa ese
 * valor; si es null o no existe, se deriva de las etiquetas `intent-*`.
 * Si hubiera varias etiquetas `intent-*`, gana la primera de INTENT_KEYS.
 */
function resolveIntentKey(row: Record<string, unknown>, labelNames: string[]): IntentKey | 'unclassified' {
  const direct = row.intent;
  if (typeof direct === 'string' && (INTENT_KEYS as readonly string[]).includes(direct)) {
    return direct as IntentKey;
  }
  for (const key of INTENT_KEYS) {
    const label = Object.keys(INTENT_LABEL_TO_KEY).find((name) => INTENT_LABEL_TO_KEY[name] === key);
    if (label && labelNames.includes(label)) return key;
  }
  return 'unclassified';
}

/** Fila mínima para segmentar (campos IA opcionales: tolera filas previas a la migración 0005). */
export interface SegmentRow {
  status?: unknown;
  intent?: unknown;
  leadType?: unknown;
  urgency?: unknown;
  wantsVisit?: unknown;
  assigneeId?: unknown;
  labels: Array<{ name: string }>;
}

export interface SegmentCounts {
  hotLeads: number;
  buyers: number;
  renters: number;
  sellers: number;
  visits: number;
  followUpAi: number;
  humanNeeded: number;
  complaintsOpen: number;
}

const SEGMENT_LEAD_LABELS: Record<string, string> = {
  BUYER: 'seg-comprador',
  RENTER: 'seg-inquilino',
  SELLER: 'seg-vendedor',
};

/**
 * Segmentación automática (backend) sobre conversaciones OPEN, desde los
 * campos IA (intent/leadType/urgency/wantsVisit) con respaldo en etiquetas
 * de segmento y urgencia para filas anteriores a la migración 0005.
 */
export function computeSegments(rows: SegmentRow[]): SegmentCounts {
  const counts: SegmentCounts = {
    hotLeads: 0, buyers: 0, renters: 0, sellers: 0, visits: 0, followUpAi: 0, humanNeeded: 0, complaintsOpen: 0,
  };
  for (const row of rows) {
    if (row.status !== 'OPEN') continue;
    const labelNames = row.labels.map((label) => label.name);
    const intent = resolveIntentKey(row as unknown as Record<string, unknown>, labelNames);
    const leadType = typeof row.leadType === 'string' ? row.leadType : null;
    const urgency = typeof row.urgency === 'string' ? row.urgency : null;
    const isHigh = urgency === 'HIGH' || labelNames.includes('urgencia-alta');
    const isMedium = urgency === 'MEDIUM' || labelNames.includes('urgencia-media');
    if (intent === 'SALES' && isHigh) counts.hotLeads += 1;
    if (leadType === 'BUYER' || labelNames.includes(SEGMENT_LEAD_LABELS.BUYER)) counts.buyers += 1;
    if (leadType === 'RENTER' || labelNames.includes(SEGMENT_LEAD_LABELS.RENTER)) counts.renters += 1;
    if (leadType === 'SELLER' || labelNames.includes(SEGMENT_LEAD_LABELS.SELLER)) counts.sellers += 1;
    if (row.wantsVisit === true || labelNames.includes('seg-visita')) counts.visits += 1;
    if ((isHigh || isMedium) && intent !== 'OTHER' && intent !== 'unclassified' && !row.assigneeId) counts.followUpAi += 1;
    if (intent === 'HUMAN_REQUEST') counts.humanNeeded += 1;
    if (intent === 'COMPLAINT') counts.complaintsOpen += 1;
  }
  return counts;
}

/** Línea de contexto de segmentación real para el chatbot IA (nunca lanza). */
export async function segmentContextLine(): Promise<string> {
  try {
    const rows = await prisma.conversation.findMany({
      select: {
        status: true, intent: true, leadType: true, urgency: true, wantsVisit: true, assigneeId: true,
        labels: { select: { name: true } },
      },
    });
    const s = computeSegments(rows as unknown as SegmentRow[]);
    return (
      `\n\nSegmentación actual del CRM (datos reales, conversaciones abiertas): leads calientes ${s.hotLeads}, ` +
      `compradores ${s.buyers}, inquilinos ${s.renters}, vendedores ${s.sellers}, quieren visita ${s.visits}, ` +
      `seguimiento prioritario ${s.followUpAi}, piden humano ${s.humanNeeded}, quejas abiertas ${s.complaintsOpen}.`
    );
  } catch {
    return '';
  }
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
      resolvedByAi,
      pendingFollowUp,
      intentRows,
      handoffAuditRows,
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
      // Resueltas por IA: RESOLVED con al menos un mensaje saliente del bot.
      prisma.conversation.count({
        where: {
          status: 'RESOLVED',
          messages: { some: { direction: 'OUTBOUND', senderType: 'BOT' } },
        },
      }),
      // Pendientes de seguimiento (definición): OPEN sin agente asignado o
      // con mensajes sin leer. Distinto de `pending` (estado PENDING del
      // ciclo de vida, que se mantiene tal cual arriba).
      prisma.conversation.count({
        where: { status: 'OPEN', OR: [{ assigneeId: null }, { unreadCount: { gt: 0 } }] },
      }),
      // Filas para intención/derivación: `include` sin `select` de escalares
      // para no romper si el campo `intent` aún no existe en el schema; tras
      // el merge la fila lo traerá y resolveIntentKey lo preferirá.
      prisma.conversation.findMany({
        include: { labels: { select: { name: true } } },
      }),
      prisma.auditLog.findMany({
        where: { action: 'AI_HANDOFF', targetType: 'Conversation', targetId: { not: null } },
        select: { targetId: true },
      }),
    ]);

    // Distribución de intenciones + transferidas a humano (unión de fuentes).
    const intentDistribution: Record<IntentKey | 'unclassified', number> = {
      SALES: 0,
      SUPPORT: 0,
      COMPLAINT: 0,
      HUMAN_REQUEST: 0,
      OTHER: 0,
      unclassified: 0,
    };
    const transferredIds = new Set<string>();
    const knownConversationIds = new Set(intentRows.map((row) => row.id));
    for (const rawRow of intentRows) {
      const row = rawRow as unknown as Record<string, unknown> & { id: string; labels: Array<{ name: string }> };
      const labelNames = row.labels.map((label) => label.name);
      intentDistribution[resolveIntentKey(row, labelNames)] += 1;
      if (labelNames.includes('requiere-humano')) transferredIds.add(row.id);
    }
    // Auditoría AI_HANDOFF: solo cuentan conversaciones que aún existen.
    for (const auditRow of handoffAuditRows) {
      if (auditRow.targetId && knownConversationIds.has(auditRow.targetId)) {
        transferredIds.add(auditRow.targetId);
      }
    }
    const transferredToHuman = transferredIds.size;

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
      totalConversations: total,
      resolvedByAi,
      transferredToHuman,
      pendingConversations: pendingFollowUp,
      intentDistribution,
      segments: computeSegments(intentRows as unknown as SegmentRow[]),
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
