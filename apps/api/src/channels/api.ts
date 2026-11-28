import type { ChannelAdapter, InboundMessage, SendInput, VerifyContext } from './types';
import { asRecord, firstString } from './utils';
import { verifyHmacSha256 } from '../security/hmac';
import { ConfigurationError } from '../domain/errors';

/** Canal API: integraciones servidor-servidor; firma HMAC-SHA256 obligatoria. */
export class ApiAdapter implements ChannelAdapter {
  readonly id = 'API' as const;
  readonly name = 'API / servidor a servidor';
  readonly description = 'Ingesta programática firmada con HMAC-SHA256 (x-nexo-signature).';
  readonly icon = 'Code';
  readonly webhookPath = '/api/v1/webhooks/API';
  readonly envKeys = ['JWT_SECRET'];
  readonly docsUrl = 'https://nexo.local/docs/integraciones#api';
  readonly requiredKeys = ['webhook_secret'];

  verify(context: VerifyContext): boolean {
    const secret = context.credentials.webhook_secret || context.credentials.jwt_secret;
    if (!secret) {
      console.warn('[API] sin secreto: webhook rechazado.');
      return false;
    }
    const header = context.request.headers['x-nexo-signature'] ?? context.request.headers['x-hub-signature-256'];
    return verifyHmacSha256(secret, context.rawBody, Array.isArray(header) ? header[0] : header);
  }

  async receive(payload: unknown, _context: VerifyContext): Promise<InboundMessage[]> {
    const data = asRecord(payload);
    const body = firstString(data.body, data.message, data.text);
    const contactExternalId = firstString(data.contactExternalId, data.externalId, data.from);
    if (!body || !contactExternalId) return [];
    return [
      {
        externalId: firstString(data.externalIdMessage, data.messageId) || `api:${Date.now()}:${contactExternalId}`,
        conversationExternalId: firstString(data.conversationExternalId) || undefined,
        contactExternalId,
        contact: {
          name: firstString(data.name) || undefined,
          email: firstString(data.email) || undefined,
          attributes: asRecord(data.attributes),
        },
        body,
      },
    ];
  }

  async send(input: SendInput): Promise<{ externalId?: string; provider: string; delivered: boolean }> {
    if (!input.credentials.webhook_secret && !input.credentials.jwt_secret) {
      console.warn(`[API] sin_configurar para conversación ${input.conversationId}; no se envía mensaje.`);
      throw new ConfigurationError('API');
    }
    // El canal API no tiene transporte externo: la respuesta queda disponible
    // para el consumidor mediante la API REST y el evento en tiempo real.
    return { provider: 'api', delivered: true };
  }

  async test(credentials: Record<string, string>): Promise<{ ok: boolean; message: string }> {
    if (!credentials.webhook_secret && !credentials.jwt_secret) throw new ConfigurationError('API');
    return { ok: true, message: 'Secreto HMAC disponible para webhooks firmados.' };
  }
}
