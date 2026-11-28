import type { FastifyRequest } from 'fastify';
import type { AttachmentDTO, Channel, MessageContentType, SenderType } from '@nexo/shared';

export interface ChannelCredentials {
  [key: string]: string;
}

export interface VerifyContext {
  request: FastifyRequest;
  rawBody: string;
  /** Credenciales ya resueltas (BD + entorno). */
  credentials: ChannelCredentials;
}

export interface InboundMessage {
  /** ID del proveedor; se guarda con índice único para idempotencia. */
  externalId: string;
  /** ID de conversación del proveedor, si lo expone (WhatsApp, Telegram...). */
  conversationExternalId?: string;
  contactExternalId: string;
  contact?: {
    name?: string;
    email?: string;
    phone?: string;
    attributes?: Record<string, unknown>;
  };
  body: string;
  contentType?: MessageContentType;
  attachments?: AttachmentDTO[];
  senderType?: SenderType;
  sentAt?: Date;
}

export interface SendInput {
  conversationId: string;
  channel: Channel;
  to: string;
  body: string;
  attachments?: AttachmentDTO[];
  credentials: ChannelCredentials;
}

export interface SendResult {
  externalId?: string;
  provider: string;
  delivered: boolean;
}

export interface AdapterTestResult {
  ok: boolean;
  message: string;
}

/**
 * Contrato que deben cumplir los ocho adaptadores de canal.
 * `verify` se ejecuta SIEMPRE antes de `receive` en los webhooks entrantes.
 */
export interface ChannelAdapter {
  readonly id: Channel;
  readonly name: string;
  readonly description: string;
  readonly icon: string;
  readonly webhookPath: string;
  readonly envKeys: string[];
  readonly docsUrl: string;
  /** Claves sin las cuales el canal se considera sin_configurar. */
  readonly requiredKeys: string[];
  verify(context: VerifyContext): Promise<boolean> | boolean;
  receive(payload: unknown, context: VerifyContext): Promise<InboundMessage[]>;
  send(input: SendInput): Promise<SendResult>;
  test(credentials: ChannelCredentials): Promise<AdapterTestResult>;
}
