import type { ChannelAdapter, InboundMessage, SendInput, VerifyContext } from './types';
import { asArray, asRecord, firstIdentifier, firstString } from './utils';
import { verifyVerifyToken } from '../security/hmac';
import { ConfigurationError } from '../domain/errors';

/** Telegram Bot API. La verificación usa el secret token configurado en setWebhook. */
export class TelegramAdapter implements ChannelAdapter {
  readonly id = 'TELEGRAM' as const;
  readonly name = 'Telegram';
  readonly description = 'Bot de Telegram con actualizaciones push y envío por Bot API.';
  readonly icon = 'Send';
  readonly webhookPath = '/api/v1/webhooks/telegram';
  readonly envKeys = ['TELEGRAM_BOT_TOKEN'];
  readonly docsUrl = 'https://core.telegram.org/bots/api';
  readonly requiredKeys = ['bot_token'];

  verify(context: VerifyContext): boolean {
    const secret = context.credentials.secret_token;
    const botToken = context.credentials.bot_token;
    if (!secret && !botToken) {
      console.warn('[TELEGRAM] sin_configurar: no hay secret ni bot token; webhook rechazado.');
      return false;
    }
    const header = context.request.headers['x-telegram-bot-api-secret-token'];
    const received = Array.isArray(header) ? header[0] : header;
    const query = context.request.query as Record<string, unknown>;
    const provided = received ?? firstString(query.secret_token);
    if (!provided) {
      console.warn('[TELEGRAM] webhook sin X-Telegram-Bot-Api-Secret-Token; rechazado.');
      return false;
    }
    // Preferir siempre el secreto configurado en setWebhook. El bot token sólo
    // se usa como compatibilidad con instalaciones antiguas sin secret_token.
    return verifyVerifyToken(secret || botToken, provided);
  }

  async receive(payload: unknown, _context: VerifyContext): Promise<InboundMessage[]> {
    const data = asRecord(payload);
    const message = asRecord(data.message ?? data.edited_message ?? data.channel_post);
    const chat = asRecord(message.chat);
    const from = asRecord(message.from);
    const fromId = firstIdentifier(chat.id, from.id);
    const body = firstString(message.text, message.caption);
    if (!fromId || !body) return [];
    // message_id sólo es único dentro de cada chat: compuesto chatId:messageId
    // para no colisionar en el externalId único global (y en la idempotencyKey
    // que ingest deriva de él). El contacto sigue mapeándose por chatId (fromId).
    const chatId = firstIdentifier(chat.id) || fromId;
    const messageId = firstIdentifier(message.message_id);
    return [
      {
        externalId: messageId ? `${chatId}:${messageId}` : `tg:${Date.now()}:${fromId}`,
        conversationExternalId: fromId,
        contactExternalId: fromId,
        contact: {
          name: [firstString(from.first_name), firstString(from.last_name)].filter(Boolean).join(' ') || undefined,
          attributes: { username: firstString(from.username), chatId: fromId },
        },
        body,
        sentAt: message.date ? new Date(Number(message.date) * 1000) : undefined,
      },
    ];
  }

  async send(input: SendInput): Promise<{ externalId?: string; provider: string; delivered: boolean }> {
    const token = input.credentials.bot_token;
    if (!token) {
      console.warn(`[TELEGRAM] sin_configurar para conversación ${input.conversationId}; no se envía mensaje.`);
      throw new ConfigurationError('TELEGRAM');
    }
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: input.to, text: input.body }),
    });
    if (!response.ok) throw new Error(`Telegram respondió ${response.status}: ${await response.text()}`);
    const data = (await response.json()) as { result?: { message_id?: number } };
    return { externalId: data.result?.message_id?.toString(), provider: 'telegram', delivered: true };
  }

  async test(credentials: Record<string, string>): Promise<{ ok: boolean; message: string }> {
    if (!credentials.bot_token) throw new ConfigurationError('TELEGRAM');
    const response = await fetch(`https://api.telegram.org/bot${credentials.bot_token}/getMe`);
    if (!response.ok) return { ok: false, message: `Telegram respondió ${response.status}` };
    const data = (await response.json()) as { result?: { username?: string } };
    return { ok: true, message: `Bot @${data.result?.username ?? 'desconocido'} accesible.` };
  }
}

/**
 * Estado REAL del webhook según Telegram (getWebhookInfo).
 * Nunca devuelve el token: sólo datos públicos del webhook.
 */
export async function getTelegramWebhookInfo(token: string): Promise<{
  ok: boolean;
  url?: string;
  hasCustomCertificate?: boolean;
  pendingUpdateCount?: number;
  lastError?: string;
  verifiedAt: string;
}> {
  const response = await fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`, {
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return { ok: false, lastError: `Telegram respondió HTTP ${response.status}`, verifiedAt: new Date().toISOString() };
  const data = (await response.json()) as {
    ok?: boolean;
    result?: {
      url?: string;
      has_custom_certificate?: boolean;
      pending_update_count?: number;
      last_error_message?: string;
    };
  };
  const result = data.result ?? {};
  return {
    ok: Boolean(data.ok),
    url: result.url || undefined,
    hasCustomCertificate: result.has_custom_certificate,
    pendingUpdateCount: result.pending_update_count,
    lastError: result.last_error_message || undefined,
    verifiedAt: new Date().toISOString(),
  };
}

/** Registra el webhook real en Telegram (llamado desde /integrations/:channel/test si se desea). */
export async function registerTelegramWebhook(token: string, url: string, secretToken: string): Promise<boolean> {
  const response = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, secret_token: secretToken }),
  });
  return response.ok;
}

export function collectUpdates(payload: unknown): unknown[] {
  return asArray(asRecord(payload).result);
}
