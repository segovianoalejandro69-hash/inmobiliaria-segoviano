import type { Channel, ConversationStatus, Priority } from '@nexo/shared';
import { Prisma } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../db';
import { assertTransition } from './conversation-state';

export type AutomationTriggerName =
  | 'CONVERSATION_CREATED'
  | 'MESSAGE_INBOUND'
  | 'STATUS_CHANGED'
  | 'LABEL_ADDED'
  | 'SLA_BREACHED';

export interface AutomationContext {
  conversationId: string;
  channel: Channel;
  status: ConversationStatus;
  priority: Priority;
  labels?: string[];
  body?: string;
}

function matches(conditions: Record<string, unknown>, ctx: AutomationContext): boolean {
  if (conditions.channel && conditions.channel !== ctx.channel) return false;
  if (conditions.status && conditions.status !== ctx.status) return false;
  if (conditions.priority && conditions.priority !== ctx.priority) return false;
  if (conditions.label && Array.isArray(ctx.labels) && !ctx.labels.includes(String(conditions.label))) return false;
  if (conditions.bodyContains && !ctx.body?.toLowerCase().includes(String(conditions.bodyContains).toLowerCase())) {
    return false;
  }
  return true;
}

/** Ejecuta las reglas activas disparadas por un evento del inbox. */
export async function runAutomations(trigger: AutomationTriggerName, ctx: AutomationContext): Promise<void> {
  // Comprobación en servidor: aunque n8n/IA ya estuviera procesando el evento,
  // el modo humano se lee de la base de datos en el momento de la ejecución.
  const current = await prisma.conversation.findUnique({
    where: { id: ctx.conversationId },
    select: { automationMode: true },
  });
  if (!current || current.automationMode === 'HUMAN') {
    console.info(`[automations] omitidas en ${ctx.conversationId}: conversación en modo humano.`);
    return;
  }
  const rules = await prisma.automationRule.findMany({ where: { enabled: true, trigger } });
  for (const rule of rules) {
    // Relectura por regla: si un agente (o la clasificación HUMAN_REQUEST)
    // pasa la conversación a HUMAN mientras corre el loop, se detiene todo.
    const modeNow = await prisma.conversation.findUnique({
      where: { id: ctx.conversationId },
      select: { automationMode: true },
    });
    if (!modeNow || modeNow.automationMode === 'HUMAN') {
      console.info(`[automations] detenidas en ${ctx.conversationId}: conversación en modo humano.`);
      return;
    }
    const conditions = (rule.conditions ?? {}) as Record<string, unknown>;
    if (!matches(conditions, ctx)) continue;
    const actions = (rule.actions ?? []) as Array<{ type?: string; value?: string }>;
    for (const action of actions) {
      try {
        switch (action.type) {
          case 'SET_STATUS': {
            const target = String(action.value ?? '') as ConversationStatus;
            assertTransition(ctx.status, target);
            await prisma.conversation.update({
              where: { id: ctx.conversationId },
              data: { status: target },
            });
            ctx.status = target;
            break;
          }
          case 'SET_PRIORITY':
            await prisma.conversation.update({
              where: { id: ctx.conversationId },
              data: { priority: String(action.value ?? 'NORMAL') as Priority },
            });
            break;
          case 'ASSIGN_TEAM':
            await prisma.conversation.update({
              where: { id: ctx.conversationId },
              data: { teamId: String(action.value ?? '') || null },
            });
            break;
          case 'ADD_LABEL':
            await prisma.conversation.update({
              where: { id: ctx.conversationId },
              data: {
                labels: {
                  connectOrCreate: {
                    where: { name: String(action.value ?? '') },
                    create: { name: String(action.value ?? ''), color: '#5A789E' },
                  },
                },
              },
            });
            break;
          case 'NOTIFY':
            if (env.SLACK_WEBHOOK_URL) {
              await fetch(env.SLACK_WEBHOOK_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: `Inmobiliaria Segoviano: ${action.value ?? 'notificación'} (${ctx.conversationId})` }),
              }).catch((error: unknown) => console.warn('[automations] Slack no disponible:', error));
            }
            break;
          default:
            console.warn(`[automations] acción desconocida: ${String(action.type)}`);
        }
      } catch (error) {
        console.error(`[automations] fallo ejecutando ${String(action.type)}:`, error instanceof Error ? error.message : error);
      }
    }
    await prisma.auditLog.create({
      data: {
        action: `AUTOMATION:${rule.id}`,
        targetType: 'Conversation',
        targetId: ctx.conversationId,
        metadata: { trigger } as unknown as Prisma.InputJsonValue,
      },
    });
  }
}
