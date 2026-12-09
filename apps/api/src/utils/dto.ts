import type { Contact, Conversation, Label, Message, Note } from '@prisma/client';
import type {
  AttachmentDTO,
  AutomationMode,
  ContactDTO,
  ConversationDTO,
  MessageContentType,
  MessageDTO,
  NoteDTO,
  SenderType,
} from '@nexo/shared';

function iso(date: Date | null | undefined): string | undefined {
  return date ? date.toISOString() : undefined;
}

export function toContactDTO(contact: Contact): ContactDTO {
  return {
    id: contact.id,
    name: contact.name ?? undefined,
    email: contact.email ?? undefined,
    phone: contact.phone ?? undefined,
    externalId: contact.externalId ?? undefined,
    attributes: (contact.attributes && typeof contact.attributes === 'object' ? contact.attributes : {}) as Record<
      string,
      unknown
    >,
    createdAt: contact.createdAt.toISOString(),
    lastSeenAt: iso(contact.lastSeenAt),
  };
}

export function toMessageDTO(message: Message): MessageDTO {
  return {
    id: message.id,
    conversationId: message.conversationId,
    senderType: message.senderType as SenderType,
    senderId: message.senderId ?? undefined,
    direction: message.direction,
    body: message.body,
    contentType: message.contentType as MessageContentType,
    attachments: (message.attachments as unknown as AttachmentDTO[] | null) ?? undefined,
    externalId: message.externalId ?? undefined,
    createdAt: message.createdAt.toISOString(),
  };
}

export function toNoteDTO(note: Note): NoteDTO {
  return {
    id: note.id,
    contactId: note.contactId,
    conversationId: note.conversationId ?? null,
    body: note.body,
    authorId: note.authorId ?? null,
    createdAt: note.createdAt.toISOString(),
  };
}

export type ConversationWithRelations = Conversation & {
  contact: Contact;
  labels: Label[];
  messages?: Message[];
};

export function toConversationDTO(conversation: ConversationWithRelations): ConversationDTO {
  const last = conversation.messages?.[0];
  return {
    id: conversation.id,
    contactId: conversation.contactId,
    contact: toContactDTO(conversation.contact),
    channel: conversation.channel,
    status: conversation.status,
    priority: conversation.priority,
    automationMode: conversation.automationMode as AutomationMode,
    assigneeId: conversation.assigneeId,
    teamId: conversation.teamId,
    labels: conversation.labels.map((label) => label.name),
    unreadCount: conversation.unreadCount,
    lastMessage: last ? toMessageDTO(last) : undefined,
    lastActivityAt: conversation.lastActivityAt.toISOString(),
    createdAt: conversation.createdAt.toISOString(),
    snoozedUntil: conversation.snoozedUntil ? conversation.snoozedUntil.toISOString() : null,
    slaDueAt: conversation.slaDueAt ? conversation.slaDueAt.toISOString() : null,
  };
}
