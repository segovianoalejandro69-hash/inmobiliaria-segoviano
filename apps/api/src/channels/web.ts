import type { ChannelAdapter, InboundMessage, SendInput, VerifyContext } from './types';
import { asRecord, asString, firstString } from './utils';
import { verifyHmacSha256 } from '../security/hmac';
import { ConfigurationError } from '../domain/errors';

/** Canal web: el widget embebido. La entrega se realiza por Socket.io (/inbox). */
export class WebAdapter implements ChannelAdapter {
  readonly id = 'WEB' as const;
  readonly name = 'Chat web';
  readonly description = 'Widget embebible con entrega en tiempo real por Socket.io.';
  readonly icon = 'Globe';
  readonly webhookPath = '/api/v1/webhooks/WEB';
  readonly envKeys = ['NEXT_PUBLIC_WIDGET_ID'];
  readonly docsUrl = 'https://nexo.local/docs/integraciones#web';
  readonly requiredKeys = ['widget_id'];

  verify(context: VerifyContext): boolean {
    const secret = context.credentials.webhook_secret || context.credentials.widget_id;
    if (!secret) {
      console.warn('[WEB] Webhook sin secreto configurado: verificación rechazada.');
      return false;
    }
    const signature =
      context.request.headers['x-nexo-signature'] ?? context.request.headers['x-hub-signature-256'];
    return verifyHmacSha256(secret, context.rawBody, Array.isArray(signature) ? signature[0] : signature);
  }

  async receive(payload: unknown, _context: VerifyContext): Promise<InboundMessage[]> {
    const data = asRecord(payload);
    const body = firstString(data.body, data.message, data.text);
    if (!body) return [];
    const contactExternalId = firstString(data.contactExternalId, data.externalId, data.email) || 'web-anonimo';
    return [
      {
        externalId: firstString(data.externalId, data.messageId) || `web:${Date.now()}:${contactExternalId}`,
        conversationExternalId: asString(data.conversationExternalId) || undefined,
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

  async send(_input: SendInput): Promise<{ externalId?: string; provider: string; delivered: boolean }> {
    // No hay proveedor externo: el mensaje se publica en la sala de la conversación
    // desde el servicio de mensajes. No se simula ningún envío a terceros.
    return { provider: 'web-widget', delivered: true };
  }

  async test(credentials: Record<string, string>): Promise<{ ok: boolean; message: string }> {
    if (!credentials.widget_id) throw new ConfigurationError('WEB');
    return { ok: true, message: 'Widget web configurado; entrega en tiempo real disponible.' };
  }
}
