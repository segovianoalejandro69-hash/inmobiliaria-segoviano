import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import type { AutomationDTO, LabelDTO, MacroDTO } from '@nexo/shared';
import { prisma } from '../db';
import { requireAuth, requireRole } from '../security/auth';

function labelDTO(label: { id: string; name: string; color: string; description: string | null; createdAt: Date }): LabelDTO {
  return {
    id: label.id,
    name: label.name,
    color: label.color,
    description: label.description,
    createdAt: label.createdAt.toISOString(),
  };
}

function macroDTO(macro: {
  id: string;
  name: string;
  body: string;
  shortcut: string | null;
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
}): MacroDTO {
  return {
    id: macro.id,
    name: macro.name,
    body: macro.body,
    shortcut: macro.shortcut,
    createdById: macro.createdById,
    createdAt: macro.createdAt.toISOString(),
    updatedAt: macro.updatedAt.toISOString(),
  };
}

function automationDTO(rule: {
  id: string;
  name: string;
  description: string | null;
  trigger: string;
  conditions: Prisma.JsonValue;
  actions: Prisma.JsonValue;
  enabled: boolean;
  createdById: string | null;
  createdAt: Date;
  updatedAt: Date;
}): AutomationDTO {
  return {
    id: rule.id,
    name: rule.name,
    description: rule.description,
    trigger: rule.trigger,
    conditions: (rule.conditions ?? {}) as Record<string, unknown>,
    actions: Array.isArray(rule.actions) ? (rule.actions as unknown as AutomationDTO['actions']) : [],
    enabled: rule.enabled,
    createdById: rule.createdById,
    createdAt: rule.createdAt.toISOString(),
    updatedAt: rule.updatedAt.toISOString(),
  };
}

const labelSchema = z.object({
  name: z.string().min(1).max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default('#6366f1'),
  description: z.string().max(300).optional(),
});

const macroSchema = z.object({
  name: z.string().min(1).max(100),
  body: z.string().min(1).max(10_000),
  shortcut: z.string().max(20).optional(),
});

const automationSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(300).optional(),
  trigger: z.string().min(1).default('CONVERSATION_CREATED'),
  conditions: z.record(z.unknown()).default({}),
  actions: z
    .array(
      z.object({
        type: z.enum(['SET_STATUS', 'SET_PRIORITY', 'ASSIGN_TEAM', 'ADD_LABEL', 'NOTIFY']),
        value: z.string(),
      }),
    )
    .default([]),
  enabled: z.boolean().default(true),
});

export async function catalogRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', requireAuth);

  app.get('/labels', async () => {
    const labels = await prisma.label.findMany({ orderBy: { name: 'asc' } });
    return labels.map(labelDTO);
  });
  app.post('/labels', { preHandler: requireRole('ADMIN', 'SUPERVISOR') }, async (request, reply) => {
    const body = labelSchema.parse(request.body);
    const label = await prisma.label.create({ data: body });
    reply.code(201);
    return labelDTO(label);
  });

  app.get('/macros', async () => {
    const macros = await prisma.macro.findMany({ orderBy: { name: 'asc' } });
    return macros.map(macroDTO);
  });
  app.post('/macros', { preHandler: requireRole('ADMIN', 'SUPERVISOR', 'AGENT') }, async (request, reply) => {
    const body = macroSchema.parse(request.body);
    const macro = await prisma.macro.create({
      data: { ...body, createdById: request.user!.sub },
    });
    reply.code(201);
    return macroDTO(macro);
  });

  app.get('/automations', async () => {
    const rules = await prisma.automationRule.findMany({ orderBy: { createdAt: 'desc' } });
    return rules.map(automationDTO);
  });
  app.post('/automations', { preHandler: requireRole('ADMIN', 'SUPERVISOR') }, async (request, reply) => {
    const body = automationSchema.parse(request.body);
    const rule = await prisma.automationRule.create({
      data: {
        name: body.name,
        description: body.description,
        trigger: body.trigger,
        conditions: body.conditions as Prisma.InputJsonValue,
        actions: body.actions as unknown as Prisma.InputJsonValue,
        enabled: body.enabled,
        createdById: request.user!.sub,
      },
    });
    reply.code(201);
    return automationDTO(rule);
  });
}
