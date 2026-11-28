import type { FastifyRequest } from 'fastify';
import type { ChannelAdapter, InboundMessage, SendInput, VerifyContext } from './types';
import { asRecord, asString, firstString, parseJsonObject } from './utils';
import { verifyTwilioSignature } from '../security/hmac';
import { ConfigurationError } from '../domain/errors';

/** Voz/SMS con Twilio (firma X-Twilio-Signature y REST API). */
export class VoiceAdapter implements ChannelAdapter {
  readonly id = 'VOICE' as const;
  readonly name = 'Voz / SMS (Twilio)';
  readonly description = 'Llamadas y SMS de Twilio con validación de firma y respuesta por REST API.';
  readonly icon = 'Phone';
  readonly webhookPath = '/api/v1/webhooks/VOICE';
  readonly envKeys = ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_PHONE_NUMBER'];
  readonly docsUrl = 'https://www.twilio.com/docs/usage/webhooks/webhooks-security';
  readonly requiredKeys = ['account_sid', 'auth_token', 'phone_number'];

  verify(context: VerifyContext): boolean {
    const c = context.credentials;
    if (!c.auth_token || !c.account_sid) {
      console.warn('[VOICE] sin_configurar: faltan credenciales de Twilio; webhook rechazado.');
      return false;
    }
    const formParams = context.rawBody.includes('=')
      ? Object.fromEntries(new URLSearchParams(context.rawBody))
      : parseJsonObject(context.rawBody);
    const params = {
      ...formParams,
      ...Object.fromEntries(
        Object.entries(context.request.query as Record<string, unknown>).map(([key, value]) => [key, asString(value)]),
      ),
    };
    const header = context.request.headers['x-twilio-signature'];
    return verifyTwilioSignature(
      c.auth_token,
      fullUrl(context.request),
      params,
      Array.isArray(header) ? header[0] : header,
    );
  }

  async receive(payload: unknown, _context: VerifyContext): Promise<InboundMessage[]> {
    const data = asRecord(payload);
    const from = firstString(data.From, data.from);
    const body = firstString(data.Body, data.body, data.RecordingUrl && '[Nota de voz]');
    if (!from || !body) return [];
    return [
      {
        externalId: firstString(data.MessageSid, data.CallSid) || `tw:${Date.now()}:${from}`,
        conversationExternalId: from,
        contactExternalId: from,
        contact: { phone: from, attributes: { twilio: true } },
        body,
        contentType: data.RecordingUrl ? 'VOICE_NOTE' : 'TEXT',
      },
    ];
  }

  async send(input: SendInput): Promise<{ externalId?: string; provider: string; delivered: boolean }> {
    const c = input.credentials;
    if (!c.account_sid || !c.auth_token || !c.phone_number) {
      console.warn(`[VOICE] sin_configurar para conversación ${input.conversationId}; no se envía SMS.`);
      throw new ConfigurationError('VOICE');
    }
    const body = new URLSearchParams({ From: c.phone_number, To: input.to, Body: input.body });
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${c.account_sid}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${c.account_sid}:${c.auth_token}`).toString('base64')}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      },
    );
    if (!response.ok) throw new Error(`Twilio respondió ${response.status}: ${await response.text()}`);
    const data = (await response.json()) as { sid?: string };
    return { externalId: data.sid, provider: 'twilio', delivered: true };
  }

  async test(credentials: Record<string, string>): Promise<{ ok: boolean; message: string }> {
    if (!credentials.account_sid || !credentials.auth_token) throw new ConfigurationError('VOICE');
    const response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${credentials.account_sid}.json`,
      {
        headers: {
          Authorization: `Basic ${Buffer.from(`${credentials.account_sid}:${credentials.auth_token}`).toString('base64')}`,
        },
      },
    );
    return response.ok
      ? { ok: true, message: 'Cuenta de Twilio accesible.' }
      : { ok: false, message: `Twilio respondió ${response.status}` };
  }
}

function fullUrl(request: FastifyRequest): string {
  const host = request.headers.host ?? 'localhost';
  const proto = firstString(asString(request.headers['x-forwarded-proto']), 'http');
  return `${proto}://${host}${request.url}`;
}
