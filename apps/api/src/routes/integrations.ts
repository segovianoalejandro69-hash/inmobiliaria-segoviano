import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { ChannelConfigDTO } from '@nexo/shared';
import { Prisma, type IntegrationConfig } from '@prisma/client';
import { prisma } from '../db';
import { DomainError, NotFoundError } from '../domain/errors';
import { requireRole } from '../security/auth';
import { getCredentials, isConfigured, publicCredentials } from '../channels/credentials';
import { ALL_CHANNELS, getAdapter, isChannel, toChannelConfigDTO } from '../channels/registry';
import { emitInbox } from '../realtime';

const putSchema = z.object({
  enabled: z.boolean(),
  credentials: z.record(z.string()).default({}),
});

async function buildConfig(channel: (typeof ALL_CHANNELS)[number]) {
  let config: IntegrationConfig | null = null;
  try {
    config = await prisma.integrationConfig.findUnique({ where: { channel } });
  } catch {
    // Sin BD mostramos el estado derivado de las variables de entorno.
  }
  const credentials = await getCredentials(channel);
  return { config, credentials };
}

export async function integrationRoutes(app: FastifyInstance): Promise<void> {
  app.addHook('preHandler', requireRole('ADMIN', 'SUPERVISOR'));

  app.get('/inboxes', async () => {
    const channels: ChannelConfigDTO[] = [];
    for (const channel of ALL_CHANNELS) {
      const { config, credentials } = await buildConfig(channel);
      channels.push(toChannelConfigDTO(channel, config, credentials));
    }
    return [{ id: 'global', name: 'Bandeja única', channels }];
  });

  app.get('/integrations', async () => {
    const result: ChannelConfigDTO[] = [];
    for (const channel of ALL_CHANNELS) {
      const { config, credentials } = await buildConfig(channel);
      result.push(toChannelConfigDTO(channel, config, credentials));
    }
    return result;
  });

  app.get<{ Params: { channel: string } }>('/integrations/:channel', async (request) => {
    const raw = request.params.channel;
    const channel = raw.toUpperCase();
    if (!isChannel(channel)) throw new NotFoundError('Canal', raw);
    const { config, credentials } = await buildConfig(channel);
    return {
      ...toChannelConfigDTO(channel, config, credentials),
      credentials: publicCredentials(credentials),
    };
  });

  app.put<{ Params: { channel: string } }>('/integrations/:channel', async (request) => {
    const raw = request.params.channel;
    const channel = raw.toUpperCase() as (typeof ALL_CHANNELS)[number];
    if (!isChannel(channel)) throw new NotFoundError('Canal', raw);
    const body = putSchema.parse(request.body);

    const existing = await prisma.integrationConfig.findUnique({ where: { channel } });
    const previous = ((existing?.credentials ?? {}) as Record<string, unknown>) as Record<string, string>;
    const merged: Record<string, string> = { ...previous };
    for (const [rawKey, rawValue] of Object.entries(body.credentials)) {
      const key = rawKey.toLowerCase();
      // Un valor enmascarado devuelto por la UI no sobrescribe el secreto real.
      if (rawValue.startsWith('****') && previous[key]) continue;
      if (rawValue) merged[key] = rawValue;
    }

    const credentials = await getCredentials(channel);
    const effective = { ...credentials, ...merged };
    const adapter = getAdapter(channel);
    const configured = isConfigured(effective, adapter.requiredKeys);
    const config = await prisma.integrationConfig.upsert({
      where: { channel },
      create: {
        channel,
        enabled: body.enabled,
        credentials: merged as unknown as Prisma.InputJsonValue,
        status: configured ? 'activo' : 'sin_configurar',
      },
      update: {
        enabled: body.enabled,
        credentials: merged as unknown as Prisma.InputJsonValue,
        status: configured ? 'activo' : 'sin_configurar',
      },
    });
    const dto = toChannelConfigDTO(channel, config, effective);
    emitInbox('integration:updated', dto);
    return { ...dto, credentials: publicCredentials(effective) };
  });

  app.get<{ Params: { channel: string } }>('/integrations/:channel/test', async (request) => {
    const raw = request.params.channel;
    const channel = raw.toUpperCase() as (typeof ALL_CHANNELS)[number];
    if (!isChannel(channel)) throw new NotFoundError('Canal', raw);
    const credentials = await getCredentials(channel);
    try {
      const result = await getAdapter(channel).test(credentials);
      return result;
    } catch (error) {
      return {
        ok: false,
        message: error instanceof DomainError ? error.message : error instanceof Error ? error.message : String(error),
      };
    }
  });
}
