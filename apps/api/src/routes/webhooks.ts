import type { FastifyInstance } from 'fastify';
import { DomainError, NotFoundError } from '../domain/errors';
import { getRawBody } from '../http/raw-body';
import { getCredentials } from '../channels/credentials';
import { getAdapter, isChannel } from '../channels/registry';
import { ingestInbound } from '../channels/ingest';
import { asString } from '../channels/utils';

/** Receptores de webhooks: SIEMPRE verifican firma/token antes de procesar. */
export async function webhookRoutes(app: FastifyInstance): Promise<void> {
  app.get<{ Params: { channel: string } }>('/webhooks/:channel', async (request, reply) => {
    // Los parámetros de la URL se aceptan en minúsculas (contrato) o mayúsculas.
    const channel = String(request.params.channel || '').toUpperCase();
    if (!isChannel(channel)) throw new NotFoundError('Canal', request.params.channel);
    const credentials = await getCredentials(channel);
    const ok = await getAdapter(channel).verify({
      request,
      rawBody: getRawBody(request),
      credentials,
    });
    if (!ok) throw new DomainError('Token de verificación inválido', 401, 'INVALID_VERIFY_TOKEN');
    const query = request.query as Record<string, unknown>;
    const challenge = asString(query['hub.challenge']);
    return reply.type('text/plain').send(challenge || 'verificado');
  });

  app.post<{ Params: { channel: string } }>('/webhooks/:channel', async (request) => {
    // Los parámetros de la URL se aceptan en minúsculas (contrato) o mayúsculas.
    const channel = String(request.params.channel || '').toUpperCase();
    if (!isChannel(channel)) throw new NotFoundError('Canal', request.params.channel);
    const credentials = await getCredentials(channel);
    const context = { request, rawBody: getRawBody(request), credentials };
    const verified = await getAdapter(channel).verify(context);
    if (!verified) {
      console.warn(`[${channel}] webhook rechazado: firma/token inválido`);
      throw new DomainError('Firma o token de verificación inválido', 401, 'INVALID_SIGNATURE');
    }
    const inbound = await getAdapter(channel).receive(request.body, context);
    let processed = 0;
    for (const message of inbound) {
      const result = await ingestInbound(channel, message);
      if (result?.created) processed += 1;
    }
    return { ok: true, processed, channel };
  });
}
