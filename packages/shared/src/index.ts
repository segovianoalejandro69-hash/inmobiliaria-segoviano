/**
 * Contrato de tipos compartidos de Nexo Inbox.
 * Fuente de verdad: CONTRATO.md (raíz del repositorio).
 * Este paquete sólo contiene tipos: no tiene efectos en tiempo de ejecución.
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

/** Control de automatización: HUMAN bloquea respuestas automáticas de n8n/IA. */
export type AutomationMode = 'AUTOMATIC' | 'HUMAN';

/** Intención clasificada del último mensaje entrante; null si aún no hay clasificación. */
export type ConversationIntent = 'SALES' | 'SUPPORT' | 'COMPLAINT' | 'HUMAN_REQUEST' | 'OTHER';

/** Segmentación IA: tipo de cliente detectado en el último mensaje. */
export type LeadType = 'BUYER' | 'RENTER' | 'SELLER' | 'OTHER';

/** Segmentación IA: urgencia detectada en el último mensaje. */
export type Urgency = 'HIGH' | 'MEDIUM' | 'LOW';

export type SenderType = 'CONTACT' | 'AGENT' | 'BOT' | 'SYSTEM';

export type MessageDirection = 'INBOUND' | 'OUTBOUND';

export type MessageContentType = 'TEXT' | 'ATTACHMENT' | 'VOICE_NOTE' | 'EVENT';

export interface AttachmentDTO {
  url: string;
  mimeType: string;
  name: string;
}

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

export interface MessageDTO {
  id: string;
  conversationId: string;
  senderType: SenderType;
  senderId?: string;
  direction: MessageDirection;
  body: string;
  contentType: MessageContentType;
  attachments?: Array<{ url: string; mimeType: string; name: string }>;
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
  automationMode: AutomationMode;
  intent: ConversationIntent | null;
  leadType: LeadType | null;
  urgency: Urgency | null;
  wantsVisit: boolean;
  aiSummary: string | null;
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

/** Usuario autenticado. Nunca incluye el hash de la contraseña. */
export interface UserDTO {
  id: string;
  email: string;
  name?: string;
  role: Role;
  avatarUrl?: string | null;
  active: boolean;
  teamId?: string | null;
  createdAt: string;
}

/** Nota interna, nunca visible para el contacto ni enviada por un canal. */
export interface NoteDTO {
  id: string;
  contactId: string;
  conversationId?: string | null;
  body: string;
  authorId?: string | null;
  createdAt: string;
}

export type PropertyOperation = 'SALE' | 'RENT';

export type PropertyStatus = 'AVAILABLE' | 'RESERVED' | 'SOLD' | 'RENTED' | 'ARCHIVED';

export interface PropertyDTO {
  id: string;
  title: string;
  description?: string | null;
  operation: PropertyOperation;
  propertyType: string;
  price: number;
  currency: string;
  bedrooms?: number | null;
  bathrooms?: number | null;
  areaM2?: number | null;
  address?: string | null;
  city?: string | null;
  status: PropertyStatus;
  contactId?: string | null;
  contact?: ContactDTO;
  agentId?: string | null;
  attributes: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface LabelDTO {
  id: string;
  name: string;
  color: string;
  description?: string | null;
  createdAt: string;
}

export interface MacroDTO {
  id: string;
  name: string;
  body: string;
  shortcut?: string | null;
  createdById?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AutomationTrigger =
  | 'CONVERSATION_CREATED'
  | 'MESSAGE_INBOUND'
  | 'STATUS_CHANGED'
  | 'LABEL_ADDED'
  | 'SLA_BREACHED';

export interface AutomationAction {
  type: 'SET_STATUS' | 'SET_PRIORITY' | 'ASSIGN_TEAM' | 'ADD_LABEL' | 'NOTIFY';
  value: string;
}

export interface AutomationDTO {
  id: string;
  name: string;
  description?: string | null;
  trigger: AutomationTrigger | string;
  conditions: Record<string, unknown>;
  actions: AutomationAction[];
  enabled: boolean;
  createdById?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TeamDTO {
  id: string;
  name: string;
  description?: string | null;
  createdAt: string;
}

export interface SlaPolicyDTO {
  id: string;
  name: string;
  teamId?: string | null;
  firstResponseMins: number;
  resolutionMins: number;
  active: boolean;
}

export interface CsatSurveyDTO {
  id: string;
  conversationId: string;
  rating: number;
  comment?: string | null;
  createdAt: string;
}

export interface HelpArticleDTO {
  id: string;
  title: string;
  slug: string;
  body: string;
  category?: string | null;
  published: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ReportOverviewDTO {
  total: number;
  contactCount: number;
  open: number;
  pending: number;
  resolved: number;
  newLeads: number;
  messagesReceived: number;
  avgFirstResponseMins: number;
  avgResolutionMins: number;
  byChannel: Array<{ channel: Channel; count: number; resolved: number }>;
  byAgent: Array<{ agentId: string; name: string; resolved: number; avgResponseMins: number }>;
  activity: Array<{ id: string; type: string; label: string; at: string }>;
  csat: number;
  csatCount: number;
}

export interface WidgetConfigDTO {
  enabled: boolean;
  title: string;
  subtitle: string;
  color: string;
  greeting: string;
}

export interface AuthResponseDTO {
  token: string;
  user: UserDTO;
}
