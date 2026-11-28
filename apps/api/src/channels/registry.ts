import type { Channel, ChannelConfigDTO } from '@nexo/shared';
import type { IntegrationConfig } from '@prisma/client';
import type { ChannelAdapter, ChannelCredentials } from './types';
import { WebAdapter } from './web';
import { EmailAdapter } from './email';
import { WhatsAppAdapter } from './whatsapp';
import { TelegramAdapter } from './telegram';
import { InstagramAdapter } from './instagram';
import { MessengerAdapter } from './messenger';
import { VoiceAdapter } from './voice';
import { ApiAdapter } from './api';
import { isConfigured } from './credentials';

const adapters: Record<Channel, ChannelAdapter> = {
  WEB: new WebAdapter(),
  EMAIL: new EmailAdapter(),
  WHATSAPP: new WhatsAppAdapter(),
  TELEGRAM: new TelegramAdapter(),
  INSTAGRAM: new InstagramAdapter(),
  MESSENGER: new MessengerAdapter(),
  VOICE: new VoiceAdapter(),
  API: new ApiAdapter(),
};

export const ALL_CHANNELS = Object.keys(adapters) as Channel[];

export function getAdapter(channel: Channel): ChannelAdapter {
  return adapters[channel];
}

export function isChannel(value: string): value is Channel {
  return Object.prototype.hasOwnProperty.call(adapters, value);
}

export function toChannelConfigDTO(
  channel: Channel,
  config: IntegrationConfig | null,
  credentials: ChannelCredentials,
): ChannelConfigDTO {
  const adapter = adapters[channel];
  return {
    id: channel,
    name: adapter.name,
    description: adapter.description,
    enabled: config?.enabled ?? false,
    configured: isConfigured(credentials, adapter.requiredKeys),
    icon: adapter.icon,
    webhookPath: adapter.webhookPath,
    envKeys: adapter.envKeys,
    docsUrl: adapter.docsUrl,
  };
}

export { EmailAdapter };
