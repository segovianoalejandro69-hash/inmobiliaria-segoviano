import type { ChannelAdapter, InboundMessage, SendInput, VerifyContext } from './types';
import { asArray, asRecord, asString, firstString } from './utils';
import { verifyMetaSignature, verifyVerifyToken } from '../security/hmac';
import { ConfigurationError } from '../domain/errors';

/** Instagram Messaging API (Meta Graph). */
export class InstagramAdapter implements ChannelAdapter {
  readonly id = 'INSTAGRAM' as const;
  readonly name = 'Instagram';
  readonly description = 'Mensajes directos de Instagram vía Graph API con firma HMAC verificada.';
  readonly icon = 'Instagram';
  readonly webhookPath = '/api/v1/webhooks/INSTAGRAM';
  readonly envKeys = ['META_APP_ID', 'META_APP_SECRET', 'META_PAGE_ACCESS_TOKEN', 'INSTAGRAM_ACCOUNT_ID'];
  readonly docsUrl = 'https://developers.facebook.com/docs/instagram-api';
  readonly requiredKeys = ['app_secret', 'page_access_token', 'instagram_account_id'];

  verify(context: VerifyContext): boolean {
    const query = context.request.query as Record<string, unknown>;
    if (firstString(query['hub.mode']) === 'subscribe') {
      return verifyVerifyToken(context.credentials.app_secret, firstString(query['hub.verify_token']));
    }
    const secret = context.credentials.app_secret;
    if (!secret) {
      console.warn('[INSTAGRAM] sin secreto de app: webhook rechazado.');
      return false;
    }
    const header = context.request.headers['x-hub-signature-256'];
    return verifyMetaSignature(secret, context.rawBody, Array.isArray(header) ? header[0] : header);
  }

  async receive(payload: unknown, _context: VerifyContext): Promise<InboundMessage[]> {
    const root = asRecord(payload);
    const results: InboundMessage[] = [];
    for (const entry of asArray(root.entry)) {
      for (const change of asArray(asRecord(entry).changes)) {
        const value = asRecord(asRecord(change).value);
        for (const raw of [...asArray(value.messages), ...asArray(value.comments)]) {
          const item = asRecord(raw);
          const from = firstString(item.from, item.sender_id, item.id);
          const body = firstString(item.text, item.message);
          if (!from || !body) continue;
          results.push({
            externalId: firstString(item.id) || `ig:${Date.now()}:${from}`,
            conversationExternalId: from,
            contactExternalId: from,
            contact: {
              name: firstString(item.username) || undefined,
              attributes: { platform: 'instagram' },
            },
            body,
          });
        }
      }
    }
    return results;
  }

  async send(input: SendInput): Promise<{ externalId?: string; provider: string; delivered: boolean }> {
    const c = input.credentials;
    if (!c.instagram_account_id || !c.page_access_token) {
      console.warn(`[INSTAGRAM] sin_configurar para conversación ${input.conversationId}; no se envía mensaje.`);
      throw new ConfigurationError('INSTAGRAM');
    }
    const response = await fetch(`https://graph.facebook.com/v21.0/${c.instagram_account_id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipient: { id: input.to },
        message: { text: input.body },
        access_token: c.page_access_token,
      }),
    });
    if (!response.ok) throw new Error(`Instagram Graph API respondió ${response.status}: ${await response.text()}`);
    const data = (await response.json()) as { message_id?: string };
    return { externalId: data.message_id, provider: 'instagram', delivered: true };
  }

  async test(credentials: Record<string, string>): Promise<{ ok: boolean; message: string }> {
    if (!credentials.instagram_account_id || !credentials.page_access_token) throw new ConfigurationError('INSTAGRAM');
    const url = `https://graph.facebook.com/v21.0/${credentials.instagram_account_id}?fields=name,username&access_token=${encodeURIComponent(credentials.page_access_token)}`;
    const response = await fetch(url);
    if (!response.ok) return { ok: false, message: `Instagram Graph API respondió ${response.status}` };
    const data = (await response.json()) as { username?: string };
    return { ok: true, message: `Cuenta @${data.username ?? 'desconocida'} accesible.` };
  }
}

export function instagramConversationExternalId(payload: unknown): string {
  const entry = asArray(asRecord(payload).entry)[0];
  const value = asRecord(asRecord(asRecord(entry).changes)[0]).value;
  return asString(asRecord(value).id);
}
