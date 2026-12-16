/**
 * Espejo local de los DTOs del backend / packages/shared.
 * Fuente de verdad: CONTRATO.md y packages/shared/src/index.ts.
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
export type AutomationMode = 'AUTOMATIC' | 'HUMAN';
/** Intención clasificada por el backend (campo `intent`); puede venir null o ausente en versiones previas de la API. */
export type ConversationIntent = 'SALES' | 'SUPPORT' | 'COMPLAINT' | 'HUMAN_REQUEST' | 'OTHER';
/** Segmentación IA del backend: tipo de cliente y urgencia del último mensaje. */
export type LeadType = 'BUYER' | 'RENTER' | 'SELLER' | 'OTHER';
export type Urgency = 'HIGH' | 'MEDIUM' | 'LOW';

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
  automationMode: AutomationMode;
  /** Intención si la API la expone; si falta, la UI la deriva de las etiquetas `intent-*`. */
  intent?: ConversationIntent | null;
  /** Segmentación IA (backend); opcionales para tolerar APIs anteriores. */
  leadType?: LeadType | null;
  urgency?: Urgency | null;
  wantsVisit?: boolean;
  aiSummary?: string | null;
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
  description?: string;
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
  description?: string;
  trigger: string;
  conditions: Record<string, unknown>;
  actions: Array<{ type: string; value: string }>;
  enabled: boolean;
}

export interface NoteDTO {
  id: string;
  contactId: string;
  conversationId?: string | null;
  body: string;
  authorId?: string | null;
  createdAt: string;
}

/** Equipo real persistido en la base de datos. */
export interface TeamDTO {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
  memberCount: number;
  conversationCount: number;
}

/** Distribución por intención de /reports/overview. `unclassified` agrupa lo no clasificado. */
export interface IntentDistributionDTO {
  SALES: number;
  SUPPORT: number;
  COMPLAINT: number;
  HUMAN_REQUEST: number;
  OTHER: number;
  unclassified: number;
}

/** Segmentos IA del backend (/reports/overview): conteos sobre conversaciones OPEN. */
export interface SegmentsDTO {
  hotLeads: number;
  buyers: number;
  renters: number;
  sellers: number;
  visits: number;
  followUpAi: number;
  humanNeeded: number;
  complaintsOpen: number;
}

export interface ReportOverviewDTO {
  total: number;
  /** Métricas CRM 3.0; opcionales para tolerar respuestas de APIs anteriores ('—' en UI si faltan). */
  totalConversations?: number;
  resolvedByAi?: number;
  transferredToHuman?: number;
  /** OPEN sin asignar o con unreadCount > 0 (≠ estado PENDING de `pending`). */
  pendingConversations?: number;
  intentDistribution?: IntentDistributionDTO;
  /** Segmentos calculados en el backend (IA) sobre conversaciones OPEN. */
  segments?: SegmentsDTO;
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

export interface IntegrationState {
  channel: Channel;
  enabled: boolean;
  configured: boolean;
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
