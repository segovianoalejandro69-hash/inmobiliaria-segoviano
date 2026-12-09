import type { Channel } from '@nexo/shared';
import type { IntegrationConfig } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../db';
import { maskCredentials } from '../security/masking';
import type { ChannelCredentials } from './types';

/** Variables de entorno que alimentan las credenciales de cada canal. */
const ENV_KEYS: Record<Channel, string[]> = {
  WEB: ['NEXT_PUBLIC_WIDGET_ID'],
  EMAIL: [
    'EMAIL_IMAP_HOST',
    'EMAIL_IMAP_PORT',
    'EMAIL_IMAP_USER',
    'EMAIL_IMAP_PASSWORD',
    'EMAIL_IMAP_TLS',
    'EMAIL_SMTP_HOST',
    'EMAIL_SMTP_PORT',
    'EMAIL_SMTP_USER',
    'EMAIL_SMTP_PASSWORD',
    'EMAIL_FROM',
  ],
  WHATSAPP: [
    'WHATSAPP_WABA_ID',
    'WHATSAPP_PHONE_NUMBER_ID',
    'WHATSAPP_ACCESS_TOKEN',
    'WHATSAPP_VERIFY_TOKEN',
    'META_APP_SECRET',
  ],
  TELEGRAM: ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_WEBHOOK_SECRET'],
  INSTAGRAM: ['META_APP_ID', 'META_APP_SECRET', 'META_PAGE_ACCESS_TOKEN', 'INSTAGRAM_ACCOUNT_ID'],
  MESSENGER: ['META_APP_ID', 'META_APP_SECRET', 'META_PAGE_ACCESS_TOKEN'],
  VOICE: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_PHONE_NUMBER'],
  API: ['JWT_SECRET'],
};

/**Alias cortos que usan los adaptadores para cada variable de entorno. */
const ALIASES: Record<string, string[]> = {
  NEXT_PUBLIC_WIDGET_ID: ['widget_id'],
  EMAIL_IMAP_HOST: ['imap_host'],
  EMAIL_IMAP_PORT: ['imap_port'],
  EMAIL_IMAP_USER: ['imap_user'],
  EMAIL_IMAP_PASSWORD: ['imap_password'],
  EMAIL_IMAP_TLS: ['imap_tls'],
  EMAIL_SMTP_HOST: ['smtp_host'],
  EMAIL_SMTP_PORT: ['smtp_port'],
  EMAIL_SMTP_USER: ['smtp_user'],
  EMAIL_SMTP_PASSWORD: ['smtp_password'],
  EMAIL_FROM: ['from'],
  WHATSAPP_WABA_ID: ['waba_id'],
  WHATSAPP_PHONE_NUMBER_ID: ['phone_number_id'],
  WHATSAPP_ACCESS_TOKEN: ['access_token'],
  WHATSAPP_VERIFY_TOKEN: ['verify_token'],
  META_APP_ID: ['app_id'],
  META_APP_SECRET: ['app_secret'],
  META_PAGE_ACCESS_TOKEN: ['page_access_token'],
  INSTAGRAM_ACCOUNT_ID: ['instagram_account_id'],
  TELEGRAM_BOT_TOKEN: ['bot_token'],
  TELEGRAM_WEBHOOK_SECRET: ['secret_token'],
  TWILIO_ACCOUNT_SID: ['account_sid'],
  TWILIO_AUTH_TOKEN: ['auth_token'],
  TWILIO_PHONE_NUMBER: ['phone_number'],
  JWT_SECRET: ['jwt_secret', 'webhook_secret'],
};

export function envKeysFor(channel: Channel): string[] {
  return ENV_KEYS[channel];
}

/** Acepta tanto nombres completos de .env como nombres cortos de adaptador. */
export function credentialAliases(key: string): string[] {
  const upper = key.toUpperCase();
  return ALIASES[upper] ?? [];
}

function assign(target: ChannelCredentials, key: string, value: string): void {
  target[key.toLowerCase()] = value;
  for (const alias of credentialAliases(key)) target[alias] = value;
}

/** Credenciales efectivas: entorno como base, la BD puede sobrescribirlas. */
export async function getCredentials(channel: Channel): Promise<ChannelCredentials> {
  const fromEnv: ChannelCredentials = {};
  for (const key of ENV_KEYS[channel]) {
    const value = (process.env as Record<string, string | undefined>)[key];
    if (value && value.trim()) assign(fromEnv, key, value);
  }
  // Valores por defecto del entorno tipado (.env.example).
  if (channel === 'EMAIL') {
    assign(fromEnv, 'EMAIL_IMAP_HOST', env.EMAIL_IMAP_HOST);
    assign(fromEnv, 'EMAIL_IMAP_PORT', String(env.EMAIL_IMAP_PORT));
    assign(fromEnv, 'EMAIL_IMAP_TLS', String(env.EMAIL_IMAP_TLS));
    assign(fromEnv, 'EMAIL_SMTP_HOST', env.EMAIL_SMTP_HOST);
    assign(fromEnv, 'EMAIL_SMTP_PORT', String(env.EMAIL_SMTP_PORT));
  }
  if (channel === 'WHATSAPP') assign(fromEnv, 'WHATSAPP_VERIFY_TOKEN', env.WHATSAPP_VERIFY_TOKEN);
  if (channel === 'WEB') assign(fromEnv, 'NEXT_PUBLIC_WIDGET_ID', env.NEXT_PUBLIC_WIDGET_ID);
  if (channel === 'API') assign(fromEnv, 'JWT_SECRET', env.JWT_SECRET);

  let config: IntegrationConfig | null = null;
  try {
    config = await prisma.integrationConfig.findUnique({ where: { channel } });
  } catch (error) {
    // Degradación limpia: si la BD no responde, seguimos con las variables de entorno.
    console.warn(`[${channel}] no se pudo leer IntegrationConfig; se usan sólo variables de entorno:`, error instanceof Error ? error.message : error);
  }
  const stored = (config?.credentials ?? {}) as Record<string, unknown>;
  for (const [key, value] of Object.entries(stored)) {
    if (typeof value === 'string' && value.length > 0) assign(fromEnv, key, value);
  }
  return fromEnv;
}

export function credentialsForChannel(channel: Channel, credentials: ChannelCredentials, keys: string[]): ChannelCredentials {
  const result: ChannelCredentials = {};
  for (const key of keys) {
    const value = credentials[key.toLowerCase()];
    if (value) result[key.toLowerCase()] = value;
  }
  return result;
}

export function isConfigured(credentials: ChannelCredentials, requiredKeys: string[]): boolean {
  return requiredKeys.every((key) => Boolean(credentials[key.toLowerCase()]?.trim()));
}

/** Nunca devolver credenciales en claro: siempre enmascaradas. */
export function publicCredentials(credentials: ChannelCredentials): Record<string, string> {
  return maskCredentials(credentials);
}
