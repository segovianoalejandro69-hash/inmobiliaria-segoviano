import type { ChannelAdapter, InboundMessage, SendInput, VerifyContext } from './types';
import { asArray, asRecord, asString, firstString } from './utils';
import { verifyMetaSignature, verifyVerifyToken } from '../security/hmac';
import { ConfigurationError } from '../domain/errors';

/** WhatsApp Cloud API (Meta Graph API). */
export class WhatsAppAdapter implements ChannelAdapter {
  readonly id = 'WHATSAPP' as const;
  readonly name = 'WhatsApp Cloud';
  readonly description = 'WhatsApp Business Cloud API con verificación de token y firma X-Hub-Signature-256.';
  readonly icon = 'MessageCircle';
  readonly webhookPath = '/api/v1/webhooks/WHATSAPP';
  readonly envKeys = [
    'WHATSAPP_WABA_ID',
    'WHATSAPP_PHONE_NUMBER_ID',
    'WHATSAPP_ACCESS_TOKEN',
    'WHATSAPP_VERIFY_TOKEN',
    'META_APP_SECRET',
  ];
  readonly docsUrl = 'https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks';
  readonly requiredKeys = ['waba_id', 'phone_number_id', 'access_token', 'verify_token'];

  verify(context: VerifyContext): boolean {
    const query = context.request.query as Record<string, unknown>;
    const mode = firstString(query['hub.mode']);
    if (mode === 'subscribe') {
      const ok = verifyVerifyToken(context.credentials.verify_token, firstString(query['hub.verify_token']));
      if (!ok) console.warn('[WHATSAPP] token de verificación incorrecto.');
      return ok;
    }
    const secret = context.credentials.app_secret || context.credentials.access_token;
    if (!secret) {
      console.warn('[WHATSAPP] sin secreto para verificar la firma: webhook rechazado.');
      return false;
    }
    const signature = context.request.headers['x-hub-signature-256'];
    return verifyMetaSignature(secret, context.rawBody, Array.isArray(signature) ? signature[0] : signature);
  }

  async receive(payload: unknown, _context: VerifyContext): Promise<InboundMessage[]> {
    const root = asRecord(payload);
    const results: InboundMessage[] = [];
    for (const entry of asArray(root.entry)) {
      const entryObj = asRecord(entry);
      for (const change of asArray(entryObj.changes)) {
        const value = asRecord(asRecord(change).value);
        const contacts = asRecord(asArray(value.contacts)[0]);
        for (const raw of asArray(value.messages)) {
          const message = asRecord(raw);
          const from = firstString(message.from, asString(contacts.wa_id));
          if (!from) continue;
          const type = asString(message.type, 'text');
          let body = '';
          if (type === 'text') body = firstString(asRecord(message.text).body);
          else if (type === 'interactive') {
            const interactive = asRecord(message.interactive);
            body = firstString(
              asRecord(interactive.button_reply).title,
              asRecord(interactive.list_reply).title,
            );
          } else if (type === 'button') body = firstString(asRecord(message.button).text);
          else body = `[${type}] mensaje recibido`;
          results.push({
            externalId: firstString(message.id) || `wa:${Date.now()}:${from}`,
            conversationExternalId: firstString(value.id, message.from) || undefined,
            contactExternalId: from,
            contact: {
              name: firstString(contacts.profile && asRecord(contacts.profile).name) || undefined,
              phone: from,
              attributes: { wabaId: asString(value.metadata && asRecord(value.metadata).display_phone_number) },
            },
            body,
            sentAt: message.timestamp ? new Date(Number(message.timestamp) * 1000) : undefined,
          });
        }
      }
    }
    return results;
  }

  async send(input: SendInput): Promise<{ externalId?: string; provider: string; delivered: boolean }> {
    const c = input.credentials;
    if (!c.phone_number_id || !c.access_token) {
      console.warn(`[WHATSAPP] sin_configurar para conversación ${input.conversationId}; no se envía mensaje.`);
      throw new ConfigurationError('WHATSAPP');
    }
    const response = await fetch(
      `https://graph.facebook.com/v21.0/${c.phone_number_id}/messages`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${c.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: input.to,
          type: 'text',
          text: { body: input.body },
        }),
      },
    );
    if (!response.ok) {
      throw new Error(`WhatsApp Graph API respondió ${response.status}: ${await response.text()}`);
    }
    const data = (await response.json()) as { messages?: Array<{ id?: string }> };
    return { externalId: data.messages?.[0]?.id, provider: 'whatsapp-cloud', delivered: true };
  }

  async test(credentials: Record<string, string>): Promise<{ ok: boolean; message: string }> {
    if (!credentials.waba_id || !credentials.access_token) throw new ConfigurationError('WHATSAPP');
    const response = await fetch(
      `https://graph.facebook.com/v21.0/${credentials.waba_id}?fields=name,phone_numbers`,
      { headers: { Authorization: `Bearer ${credentials.access_token}` } },
    );
    return response.ok
      ? { ok: true, message: 'WABA accesible con el token proporcionado.' }
      : { ok: false, message: `Graph API respondió ${response.status}` };
  }
}
