/**
 * Espejo local de los DTOs definidos en CONTRATO.md / packages/shared.
 * Se mantienen aquí (sin importar de packages/shared) para que el build de
 * Next.js no dependa de paquetes del proyecto hermano. Cualquier cambio del
 * contrato debe reflejarse también en este archivo.
 */

export type Role = 'ADMIN' | 'SUPERVISOR' | 'AGENT';
export type Channel =
  | 'WEB'
  | 'EMAIL'
  | 'WHATSAPP'
  | 'TELEGRAM'
  | 'INSTAGRAM'
  | 'MESSENGER'
  | 'VOICE'
  | 'API';
export type ConversationStatus = 'OPEN' | 'PENDING' | 'RESOLVED' | 'SNOOZED';
export type Priority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
export type SenderType = 'CONTACT' | 'AGENT' | 'BOT' | 'SYSTEM';

export interface ContactDTO {
  id: string;
  name?: string;
  email?: string;
  phone?: string;
  externalId?: string;
  attributes: Record<string, unknown>;
  createdAt: string;
  lastSeenAt?: string;
}

export interface MessageAttachmentDTO {
  url: string;
  mimeType: string;
  name: string;
}

export interface MessageDTO {
  id: string;
  conversationId: string;
  senderType: SenderType;
  senderId?: string;
  direction: 'INBOUND' | 'OUTBOUND';
  body: string;
  contentType: 'TEXT' | 'ATTACHMENT' | 'VOICE_NOTE' | 'EVENT';
  attachments?: MessageAttachmentDTO[];
  externalId?: string;
  createdAt: string;
}

export interface ConversationDTO {
  id: string;
  contactId: string;
  contact: ContactDTO;
  channel: Channel;
  status: ConversationStatus;
  priority: Priority;
  assigneeId?: string | null;
  teamId?: string | null;
  labels: string[];
  unreadCount: number;
  lastMessage?: MessageDTO;
  lastActivityAt: string;
  createdAt: string;
  snoozedUntil?: string | null;
  slaDueAt?: string | null;
}

export interface ChannelConfigDTO {
  id: Channel;
  name: string;
  description: string;
  enabled: boolean;
  configured: boolean;
  icon: string;
  webhookPath: string;
  envKeys: string[];
  docsUrl: string;
}

export interface UserDTO {
  id: string;
  email: string;
  name?: string;
  role: Role;
  avatarUrl?: string;
}

export interface LoginResponseDTO {
  token: string;
  user: UserDTO;
}

export interface ConversationDetailDTO extends ConversationDTO {
  messages: MessageDTO[];
}

export interface LabelDTO {
  id: string;
  name: string;
  color: string;
}

export interface MacroDTO {
  id: string;
  name: string;
  body: string;
  shortcut?: string;
}

export interface AutomationDTO {
  id: string;
  name: string;
  enabled: boolean;
  trigger: string;
  action: string;
}

export interface NoteDTO {
  id: string;
  contactId: string;
  body: string;
  authorId: string;
  createdAt: string;
}

export interface TeamDTO {
  id: string;
  name: string;
  description: string;
  members: string[];
  schedule: { days: string; from: string; to: string; timezone: string };
  rule: 'ROUND_ROBIN' | 'BY_CHANNEL' | 'BY_LOAD';
  active: boolean;
}

export interface ReportOverviewDTO {
  total: number;
  open: number;
  resolved: number;
  avgFirstResponseMins: number;
  avgResolutionMins: number;
  byChannel: Array<{ channel: Channel; count: number; resolved: number }>;
  byAgent: Array<{ agentId: string; name: string; resolved: number; avgResponseMins: number }>;
  csat: number;
  csatCount: number;
}

export interface IntegrationState {
  channel: Channel;
  enabled: boolean;
  credentials: Record<string, string>;
  updatedAt?: string;
}

export interface TestResultDTO {
  ok: boolean;
  message: string;
}

export interface HelpArticle {
  id: string;
  title: string;
  summary: string;
  category: string;
  readMins: number;
  body: string[];
}
