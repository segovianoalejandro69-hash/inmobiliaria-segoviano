import { ImapFlow } from 'imapflow';
import nodemailer from 'nodemailer';
import type { ChannelAdapter, InboundMessage, SendInput, VerifyContext } from './types';
import { asRecord, asString, firstString } from './utils';
import { verifyHmacSha256 } from '../security/hmac';
import { ConfigurationError } from '../domain/errors';

/**
 * Canal de correo: recepción por IMAP (IDLE/polling) y envío por SMTP.
 * El webhook opcional (p. ej. un service de correo) se verifica con HMAC-SHA256.
 */
export class EmailAdapter implements ChannelAdapter {
  readonly id = 'EMAIL' as const;
  readonly name = 'Correo electrónico';
  readonly description = 'Bandeja IMAP y envío SMTP con verificación HMAC de webhooks.';
  readonly icon = 'Mail';
  readonly webhookPath = '/api/v1/webhooks/EMAIL';
  readonly envKeys = [
    'EMAIL_IMAP_HOST',
    'EMAIL_IMAP_PORT',
    'EMAIL_IMAP_USER',
    'EMAIL_IMAP_PASSWORD',
    'EMAIL_SMTP_HOST',
    'EMAIL_SMTP_PORT',
    'EMAIL_FROM',
  ];
  readonly docsUrl = 'https://nexo.local/docs/integraciones#email';
  readonly requiredKeys = ['imap_host', 'imap_user', 'imap_password', 'smtp_host', 'from'];

  verify(context: VerifyContext): boolean {
    const secret = context.credentials.webhook_secret || context.credentials.imap_password;
    if (!secret) {
      console.warn('[EMAIL] Webhook sin secreto: verificación rechazada.');
      return false;
    }
    const header = context.request.headers['x-nexo-signature'] ?? context.request.headers['x-hub-signature-256'];
    return verifyHmacSha256(secret, context.rawBody, Array.isArray(header) ? header[0] : header);
  }

  async receive(payload: unknown, _context: VerifyContext): Promise<InboundMessage[]> {
    const data = asRecord(payload);
    const from = firstString(data.from, data.fromAddress);
    const body = firstString(data.text, data.body, data.html);
    if (!from || !body) return [];
    const messageId = firstString(data.messageId, data.id) || `email:${Date.now()}:${from}`;
    return [
      {
        externalId: messageId,
        conversationExternalId: firstString(data.threadId, data.conversationId) || undefined,
        contactExternalId: from,
        contact: {
          name: firstString(data.fromName) || undefined,
          email: from,
          attributes: { subject: firstString(data.subject) },
        },
        body,
        attachments: [],
      },
    ];
  }

  /** Lee correos no leídos de IMAP y los convierte en mensajes entrantes reales. */
  async poll(credentials: Record<string, string>): Promise<InboundMessage[]> {
    if (!this.isConfigured(credentials)) {
      console.warn('[EMAIL] sin_configurar: faltan credenciales IMAP/SMTP; no se consulta el buzón.');
      return [];
    }
    const client = new ImapFlow({
      host: credentials.imap_host ?? '',
      port: Number(credentials.imap_port ?? 993),
      secure: credentials.imap_tls !== 'false',
      auth: { user: credentials.imap_user ?? '', pass: credentials.imap_password ?? '' },
      logger: false,
    });
    const result: InboundMessage[] = [];
    try {
      await client.connect();
      const lock = await client.getMailboxLock('INBOX');
      try {
        for await (const message of client.fetch('UNSEEN', { uid: true, source: true, envelope: true })) {
          const raw = message.source?.toString('utf8') ?? '';
          const headers = raw.split('\r\n\r\n')[0] ?? '';
          const bodySeparator = raw.indexOf('\r\n\r\n');
          const text = bodySeparator >= 0 ? raw.slice(bodySeparator + 4) : '';
          const headerValue = (name: string) => {
            const match = headers.match(new RegExp(`^${name}:\\s*(.+)$`, 'im'));
            return match?.[1]?.trim() ?? '';
          };
          const fromMatch = headerValue('From').match(/<([^>]+)>/);
          const from = fromMatch?.[1] ?? headerValue('From');
          if (!from) continue;
          result.push({
            externalId: headerValue('Message-ID') || `imap:${message.uid}`,
            contactExternalId: from,
            contact: {
              name: headerValue('From').replace(/<[^>]+>/g, '').trim() || undefined,
              email: from,
              attributes: { subject: headerValue('Subject') },
            },
            body: text,
          });
        }
      } finally {
        lock.release();
      }
    } catch (error) {
      console.error('[EMAIL] error al consultar IMAP:', error instanceof Error ? error.message : error);
    } finally {
      await client.logout().catch(() => undefined);
    }
    return result;
  }

  async send(input: SendInput): Promise<{ externalId?: string; provider: string; delivered: boolean }> {
    const c = input.credentials;
    if (!this.isConfigured(c)) {
      console.warn(`[EMAIL] sin_configurar para conversación ${input.conversationId}; no se envía correo.`);
      throw new ConfigurationError('EMAIL');
    }
    const transport = nodemailer.createTransport({
      host: c.smtp_host,
      port: Number(c.smtp_port ?? 587),
      secure: Number(c.smtp_port) === 465,
      auth: { user: c.smtp_user ?? c.imap_user ?? '', pass: c.smtp_password ?? c.imap_password ?? '' },
    });
    const info = await transport.sendMail({
      from: c.from,
      to: input.to,
      subject: `Re: conversación ${input.conversationId}`,
      text: input.body,
      attachments: input.attachments?.map((item) => ({ filename: item.name, path: item.url, contentType: item.mimeType })),
    });
    await transport.close();
    return { externalId: info.messageId, provider: 'smtp', delivered: true };
  }

  async test(credentials: Record<string, string>): Promise<{ ok: boolean; message: string }> {
    if (!this.isConfigured(credentials)) throw new ConfigurationError('EMAIL');
    const client = new ImapFlow({
      host: credentials.imap_host ?? '',
      port: Number(credentials.imap_port ?? 993),
      secure: credentials.imap_tls !== 'false',
      auth: { user: credentials.imap_user ?? '', pass: credentials.imap_password ?? '' },
      logger: false,
    });
    try {
      await client.connect();
      return { ok: true, message: 'Conexión IMAP correcta.' };
    } catch (error) {
      return { ok: false, message: `IMAP falló: ${error instanceof Error ? error.message : String(error)}` };
    } finally {
      await client.logout().catch(() => undefined);
    }
  }

  private isConfigured(c: Record<string, string>): boolean {
    return this.requiredKeys.every((key) => Boolean(c[key]?.trim()));
  }
}

export function extractEmailRecipient(value: unknown): string {
  return asString(value);
}
