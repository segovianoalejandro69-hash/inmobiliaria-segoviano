import type { Contact } from '@prisma/client';
import type { Channel } from '@nexo/shared';

/**
 * Destinatario real para el adaptador de canal.
 * Para Telegram el chat_id se guarda en attributes.chatId (o en externalId),
 * NO en el correo: usar el email como chat_id provoca entregas fallidas.
 */
export function recipientFor(contact: Contact, channel: Channel): string {
  const attributes = (contact.attributes ?? {}) as Record<string, unknown>;
  if (channel === 'TELEGRAM') {
    const chatId = attributes.chatId ?? attributes.chat_id;
    if (chatId !== undefined && chatId !== null && String(chatId).trim()) return String(chatId);
  }
  if (channel === 'EMAIL') return contact.email ?? contact.externalId ?? '';
  if (channel === 'WHATSAPP' || channel === 'VOICE') {
    return contact.phone ?? contact.externalId ?? '';
  }
  return contact.externalId ?? contact.email ?? contact.phone ?? '';
}
