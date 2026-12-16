import type { Contact, Conversation, Label, Message, Note, Property } from '@prisma/client';
import type {
  AttachmentDTO,
  AutomationMode,
  ContactDTO,
  ConversationDTO,
  ConversationIntent,
  LeadType,
  MessageContentType,
  MessageDTO,
  NoteDTO,
  PropertyDTO,
  PropertyOperation,
  PropertyStatus,
  SenderType,
  Urgency,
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

export type PropertyWithContact = Property & { contact?: Contact | null };

export function toPropertyDTO(property: PropertyWithContact): PropertyDTO {
  return {
    id: property.id,
    title: property.title,
    description: property.description ?? null,
    operation: property.operation as PropertyOperation,
    propertyType: property.propertyType,
    price: property.price,
    currency: property.currency,
    bedrooms: property.bedrooms ?? null,
    bathrooms: property.bathrooms ?? null,
    areaM2: property.areaM2 ?? null,
    address: property.address ?? null,
    city: property.city ?? null,
    status: property.status as PropertyStatus,
    contactId: property.contactId ?? null,
    contact: property.contact ? toContactDTO(property.contact) : undefined,
    agentId: property.agentId ?? null,
    attributes: (property.attributes && typeof property.attributes === 'object' ? property.attributes : {}) as Record<
      string,
      unknown
    >,
    createdAt: property.createdAt.toISOString(),
    updatedAt: property.updatedAt.toISOString(),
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
    intent: (conversation.intent ?? null) as ConversationIntent | null,
    leadType: (conversation.leadType ?? null) as LeadType | null,
    urgency: (conversation.urgency ?? null) as Urgency | null,
    wantsVisit: Boolean(conversation.wantsVisit),
    aiSummary: conversation.aiSummary ?? null,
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
