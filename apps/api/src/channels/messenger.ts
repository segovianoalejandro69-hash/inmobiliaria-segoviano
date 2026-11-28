import type { ChannelAdapter, InboundMessage, SendInput, VerifyContext } from './types';
import { asArray, asRecord, asString, firstString } from './utils';
import { verifyMetaSignature, verifyVerifyToken } from '../security/hmac';
import { ConfigurationError } from '../domain/errors';

/** Messenger (Meta Page Messaging). */
export class MessengerAdapter implements ChannelAdapter {
  readonly id = 'MESSENGER' as const;
  readonly name = 'Messenger';
  readonly description = 'Mensajes de Facebook Messenger con verificación HMAC de Meta.';
  readonly icon = 'Facebook';
  readonly webhookPath = '/api/v1/webhooks/MESSENGER';
  readonly envKeys = ['META_APP_ID', 'META_APP_SECRET', 'META_PAGE_ACCESS_TOKEN'];
  readonly docsUrl = 'https://developers.facebook.com/docs/messenger-platform';
  readonly requiredKeys = ['app_secret', 'page_access_token'];

  verify(context: VerifyContext): boolean {
    const query = context.request.query as Record<string, unknown>;
    if (firstString(query['hub.mode']) === 'subscribe') {
      return verifyVerifyToken(context.credentials.app_secret, firstString(query['hub.verify_token']));
    }
    const secret = context.credentials.app_secret;
    if (!secret) {
      console.warn('[MESSENGER] sin secreto de app: webhook rechazado.');
      return false;
    }
    const header = context.request.headers['x-hub-signature-256'];
    return verifyMetaSignature(secret, context.rawBody, Array.isArray(header) ? header[0] : header);
  }

  async receive(payload: unknown, _context: VerifyContext): Promise<InboundMessage[]> {
    const root = asRecord(payload);
    const results: InboundMessage[] = [];
    for (const entry of asArray(root.entry)) {
      for (const messagingEvent of asArray(asRecord(entry).messaging)) {
        const event = asRecord(messagingEvent);
        const sender = asRecord(event.sender);
        const message = asRecord(event.message);
        const from = firstString(sender.id);
        const body = firstString(message.text, asRecord(event.postback).title);
        if (!from || !body) continue;
        results.push({
          externalId: firstString(message.mid, event.timestamp && `fb:${String(event.timestamp)}:${from}`) || `fb:${Date.now()}:${from}`,
          conversationExternalId: from,
          contactExternalId: from,
          contact: { attributes: { platform: 'messenger', pageId: asString(asRecord(entry).id) } },
          body,
        });
      }
    }
    return results;
  }

  async send(input: SendInput): Promise<{ externalId?: string; provider: string; delivered: boolean }> {
    const token = input.credentials.page_access_token;
    if (!token) {
      console.warn(`[MESSENGER] sin_configurar para conversación ${input.conversationId}; no se envía mensaje.`);
      throw new ConfigurationError('MESSENGER');
    }
    const response = await fetch(`https://graph.facebook.com/v21.0/me/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipient: { id: input.to },
        message: { text: input.body },
        access_token: token,
      }),
    });
    if (!response.ok) throw new Error(`Messenger API respondió ${response.status}: ${await response.text()}`);
    const data = (await response.json()) as { message_id?: string };
    return { externalId: data.message_id, provider: 'messenger', delivered: true };
  }

  async test(credentials: Record<string, string>): Promise<{ ok: boolean; message: string }> {
    if (!credentials.page_access_token) throw new ConfigurationError('MESSENGER');
    const response = await fetch(
      `https://graph.facebook.com/v21.0/me?fields=name,id&access_token=${encodeURIComponent(credentials.page_access_token)}`,
    );
    return response.ok
      ? { ok: true, message: 'Página de Messenger accesible.' }
      : { ok: false, message: `Messenger API respondió ${response.status}` };
  }
}

export function messengerPageId(payload: unknown): string {
  return asString(asRecord(asArray(asRecord(payload).entry)[0]).id);
}
