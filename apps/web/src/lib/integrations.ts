import type { Channel, ChannelConfigDTO, IntegrationState } from './types';

/** Catálogo de canales. Los nombres de envKeys son exactamente los de .env.example. */
export interface ChannelDefinition extends ChannelConfigDTO {
  accent: string;
  hint: string;
  requiredKeys: string[];
}

export const CHANNEL_DEFINITIONS: ChannelDefinition[] = [
  {
    id: 'WEB',
    name: 'Chat web',
    description: 'Widget embebible para tu sitio web. Conversaciones en tiempo real.',
    enabled: true,
    configured: true,
    icon: 'globe',
    webhookPath: '/api/v1/webhooks/web',
    envKeys: ['NEXT_PUBLIC_WIDGET_ID'],
    requiredKeys: ['NEXT_PUBLIC_WIDGET_ID'],
    docsUrl: '/ayuda',
    accent: '#5A789E',
    hint: 'Copia el widget ID de tu sitio. El script se sirve desde /widget.js.',
  },
  {
    id: 'WHATSAPP',
    name: 'WhatsApp Cloud API',
    description: 'Conecta tu número de negocio mediante la API Cloud de Meta.',
    enabled: false,
    configured: false,
    icon: 'whatsapp',
    webhookPath: '/api/v1/webhooks/whatsapp',
    envKeys: [
      'WHATSAPP_WABA_ID',
      'WHATSAPP_PHONE_NUMBER_ID',
      'WHATSAPP_ACCESS_TOKEN',
      'WHATSAPP_VERIFY_TOKEN',
      'META_APP_ID',
      'META_APP_SECRET',
    ],
    requiredKeys: ['WHATSAPP_WABA_ID', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_VERIFY_TOKEN'],
    docsUrl: '/ayuda',
    accent: '#9E5060',
    hint: 'El verify token se usa al validar el webhook. Nunca compartas el access token.',
  },
  {
    id: 'EMAIL',
    name: 'Correo electrónico',
    description: 'Convierte hilos de correo en conversaciones mediante IMAP y responde por SMTP.',
    enabled: false,
    configured: false,
    icon: 'mail',
    webhookPath: '/api/v1/webhooks/email',
    envKeys: [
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
    requiredKeys: ['EMAIL_IMAP_HOST', 'EMAIL_IMAP_USER', 'EMAIL_IMAP_PASSWORD', 'EMAIL_SMTP_HOST', 'EMAIL_SMTP_USER'],
    docsUrl: '/ayuda',
    accent: '#7490B4',
    hint: 'Para Gmail usa contraseñas de aplicación. Puerto IMAP 993 con TLS y SMTP 587.',
  },
  {
    id: 'TELEGRAM',
    name: 'Telegram',
    description: 'Recibe y responde mensajes de tu bot con un único token.',
    enabled: false,
    configured: false,
    icon: 'telegram',
    webhookPath: '/api/v1/webhooks/telegram',
    envKeys: ['TELEGRAM_BOT_TOKEN'],
    requiredKeys: ['TELEGRAM_BOT_TOKEN'],
    docsUrl: '/ayuda',
    accent: '#698AB0',
    hint: 'Obtén el token con @BotFather en Telegram y configura el webhook.',
  },
  {
    id: 'INSTAGRAM',
    name: 'Instagram',
    description: 'Mensajes directos de Instagram conectados mediante Meta Graph API.',
    enabled: false,
    configured: false,
    icon: 'instagram',
    webhookPath: '/api/v1/webhooks/instagram',
    envKeys: ['META_APP_ID', 'META_APP_SECRET', 'META_PAGE_ACCESS_TOKEN', 'INSTAGRAM_ACCOUNT_ID'],
    requiredKeys: ['META_PAGE_ACCESS_TOKEN', 'INSTAGRAM_ACCOUNT_ID'],
    docsUrl: '/ayuda',
    accent: '#AB606E',
    hint: 'Necesitas una cuenta de Instagram Business vinculada a una página de Facebook.',
  },
  {
    id: 'MESSENGER',
    name: 'Messenger',
    description: 'Mensajes de Facebook Messenger a través de la página conectada.',
    enabled: false,
    configured: false,
    icon: 'messenger',
    webhookPath: '/api/v1/webhooks/messenger',
    envKeys: ['META_APP_ID', 'META_APP_SECRET', 'META_PAGE_ACCESS_TOKEN'],
    requiredKeys: ['META_PAGE_ACCESS_TOKEN'],
    docsUrl: '/ayuda',
    accent: '#5A789E',
    hint: 'Suscribe la página al webhook de la app de Meta.',
  },
  {
    id: 'VOICE',
    name: 'Voz y SMS (Twilio)',
    description: 'Llamadas, transcripción y SMS con tu número de Twilio.',
    enabled: false,
    configured: false,
    icon: 'phone',
    webhookPath: '/api/v1/webhooks/twilio',
    envKeys: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_PHONE_NUMBER'],
    requiredKeys: ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_PHONE_NUMBER'],
    docsUrl: '/ayuda',
    accent: '#748394',
    hint: 'Apunta los webhooks de voz y mensajería a la ruta indicada.',
  },
  {
    id: 'API',
    name: 'API REST',
    description: 'Integra sistemas propios usando el token JWT de tu organización.',
    enabled: true,
    configured: true,
    icon: 'code',
    webhookPath: '/api/v1/webhooks/api',
    envKeys: [],
    requiredKeys: [],
    docsUrl: '/ayuda',
    accent: '#46586B',
    hint: 'Usa POST /conversations y POST /conversations/:id/messages con tu token.',
  },
];

export const CHANNEL_BY_ID: Record<Channel, ChannelDefinition> = CHANNEL_DEFINITIONS.reduce(
  (acc, definition) => {
    acc[definition.id] = definition;
    return acc;
  },
  {} as Record<Channel, ChannelDefinition>,
);

export const ALL_CHANNELS: Channel[] = CHANNEL_DEFINITIONS.map((definition) => definition.id);

/** Estado inicial de las credenciales: sólo valores no secretos precargados de .env.example. */
export function initialIntegrations(): IntegrationState[] {
  return CHANNEL_DEFINITIONS.map((definition) => {
    const credentials: Record<string, string> = {};
    for (const key of definition.envKeys) {
      if (key === 'EMAIL_IMAP_HOST') credentials[key] = 'imap.gmail.com';
      if (key === 'EMAIL_IMAP_PORT') credentials[key] = '993';
      if (key === 'EMAIL_IMAP_TLS') credentials[key] = 'true';
      if (key === 'EMAIL_SMTP_HOST') credentials[key] = 'smtp.gmail.com';
      if (key === 'EMAIL_SMTP_PORT') credentials[key] = '587';
      if (key === 'WHATSAPP_VERIFY_TOKEN') credentials[key] = 'nexo-webhook-token';
      if (key === 'NEXT_PUBLIC_WIDGET_ID') credentials[key] = 'nexo-default';
    }
    return {
      channel: definition.id,
      enabled: definition.enabled,
      configured: false,
      credentials,
      updatedAt: new Date().toISOString(),
    };
  });
}

export function isConfigured(channel: Channel, credentials: Record<string, string>): boolean {
  const definition = CHANNEL_BY_ID[channel];
  if (definition.requiredKeys.length === 0) return true;
  return definition.requiredKeys.every((key) => Boolean(credentials[key]?.trim()));
}

export function isSecretKey(key: string): boolean {
  return /TOKEN|PASSWORD|SECRET|KEY|SID|AUTH/.test(key);
}

export function maskSecret(value: string): string {
  if (!value) return '';
  if (value.length <= 4) return '••••';
  return `••••••••${value.slice(-4)}`;
}
