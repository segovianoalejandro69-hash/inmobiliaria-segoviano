/**
 * Cliente HTTP del frontend. Todas las peticiones apuntan a NEXT_PUBLIC_API_URL.
 *
 * REGLA: sin datos inventados. Si la API falla, se lanza ApiError y la interfaz
 * muestra el error. Los datos de ejemplo SOLO se usan cuando se activa
 * explícitamente NEXT_PUBLIC_DEMO_MODE=true (modo demostración deliberado).
 */
import {
  MOCK_AUTOMATIONS,
  MOCK_CONVERSATIONS_PAGE,
  MOCK_CONTACTS_PAGE,
  MOCK_LABELS,
  MOCK_MACROS,
  MOCK_MESSAGES_BY_CONVERSATION,
  MOCK_PROPERTIES,
  MOCK_REPORT,
} from './mock';
import type {
  AutomationDTO,
  AutomationMode,
  Channel,
  ContactDTO,
  ConversationDTO,
  ConversationDetailDTO,
  IntegrationState,
  LabelDTO,
  LoginResponseDTO,
  MacroDTO,
  MessageAttachmentDTO,
  MessageDTO,
  NoteDTO,
  PropertyDTO,
  PropertyOperation,
  PropertyStatus,
  ReportOverviewDTO,
  TestResultDTO,
  UserDTO,
} from './types';
import { CHANNEL_DEFINITIONS } from './integrations';

export type { ConversationIntent, IntentDistributionDTO, LeadType, SegmentsDTO, Urgency } from './types';

export const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';
export const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? 'http://localhost:3001';
export const DEMO_MODE = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

const TOKEN_KEY = 'nexo.token';

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* almacenamiento no disponible */
  }
}

export function clearToken(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* almacenamiento no disponible */
  }
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

/** Sólo se usa si el modo demo fue activado explícitamente por el operador. */
function demo<T>(value: T, operation: string): T {
  if (!DEMO_MODE) throw new ApiError(`${operation}: el servidor no está disponible`, 0);
  return value;
}

type RequestOptions = Omit<RequestInit, 'body'> & { body?: unknown; timeoutMs?: number };

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { timeoutMs = 6000, body, headers, ...rest } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const token = getToken();
  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...rest,
      method: rest.method ?? 'GET',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(headers as Record<string, string> | undefined),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) {
      // Sesión caducada o de otra base de datos: limpiar y volver al login
      // en lugar de dejar la app en pantallas de error (p. ej. Dashboard).
      if (response.status === 401 && !path.startsWith('/auth/')) {
        clearToken();
        try {
          window.localStorage.removeItem('nexo.session');
        } catch {
          /* almacenamiento no disponible */
        }
        if (window.location.pathname !== '/login') window.location.href = '/login';
      }
      let message = `HTTP ${response.status}`;
      try {
        const payload = (await response.json()) as { message?: string; error?: string };
        if (payload.message) message = payload.message;
        else if (payload.error) message = `${payload.error} (${response.status})`;
      } catch {
        /* cuerpo no JSON */
      }
      throw new ApiError(`${message} · ${path}`, response.status);
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    const detail = error instanceof Error ? error.message : String(error);
    throw new ApiError(`No se pudo conectar con la API (${detail})`, 0);
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ */
/* Autenticación                                                       */
/* ------------------------------------------------------------------ */

export async function login(email: string, password: string): Promise<LoginResponseDTO> {
  return request<LoginResponseDTO>('/auth/login', {
    method: 'POST',
    body: { email, password },
    timeoutMs: 8000,
  });
}

export async function register(name: string, email: string, password: string): Promise<LoginResponseDTO> {
  return request<LoginResponseDTO>('/auth/register', {
    method: 'POST',
    body: { name, email, password },
    timeoutMs: 8000,
  });
}

export async function getMe(): Promise<UserDTO> {
  return request<UserDTO>('/auth/me');
}

/* ------------------------------------------------------------------ */
/* Conversaciones                                                      */
/* ------------------------------------------------------------------ */

export interface ConversationQuery {
  status?: string;
  channel?: Channel;
  assignee?: string;
  label?: string;
  q?: string;
  page?: number;
}

export async function listConversations(query: ConversationQuery = {}): Promise<{
  items: ConversationDTO[];
  total: number;
}> {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== '') params.set(key, String(value));
  });
  const suffix = params.toString();
  try {
    return await request(`/conversations${suffix ? `?${suffix}` : ''}`);
  } catch (error) {
    return demo(MOCK_CONVERSATIONS_PAGE, 'No se pudieron cargar las conversaciones');
  }
}

export async function getConversation(id: string): Promise<ConversationDetailDTO> {
  try {
    return await request<ConversationDetailDTO>(`/conversations/${id}`);
  } catch {
    const conversation = MOCK_CONVERSATIONS_PAGE.items.find((item) => item.id === id);
    if (!conversation) throw new ApiError('Conversación no disponible', 0);
    return demo(
      { ...conversation, messages: MOCK_MESSAGES_BY_CONVERSATION[id] ?? [] },
      'No se pudo cargar la conversación',
    );
  }
}

export async function patchConversation(
  id: string,
  patch: Partial<Pick<ConversationDTO, 'status' | 'priority' | 'assigneeId' | 'teamId' | 'snoozedUntil'>>,
): Promise<ConversationDTO> {
  return request(`/conversations/${id}`, { method: 'PATCH', body: patch });
}

export async function setAutomationMode(id: string, mode: AutomationMode): Promise<ConversationDTO> {
  return request(`/conversations/${id}/automation-mode`, { method: 'POST', body: { mode } });
}

export async function postMessage(
  id: string,
  body: string,
  attachments?: MessageAttachmentDTO[],
): Promise<MessageDTO & { delivery?: { delivered: boolean; provider: string; detail?: string } }> {
  return request(`/conversations/${id}/messages`, {
    method: 'POST',
    body: { body, ...(attachments?.length ? { attachments } : {}) },
  });
}

export async function postLabels(id: string, labels: string[]): Promise<ConversationDTO> {
  return request(`/conversations/${id}/labels`, { method: 'POST', body: { labels } });
}

export async function postAssign(
  id: string,
  assigneeId: string | null,
  teamId?: string | null,
): Promise<ConversationDTO> {
  return request(`/conversations/${id}/assign`, { method: 'POST', body: { assigneeId, teamId } });
}

export async function postResolve(id: string): Promise<ConversationDTO> {
  return request(`/conversations/${id}/resolve`, { method: 'POST', body: {} });
}

/* ------------------------------------------------------------------ */
/* Contactos, notas y duplicados                                       */
/* ------------------------------------------------------------------ */

export async function listContacts(q = ''): Promise<{ items: ContactDTO[]; total: number }> {
  try {
    const suffix = q ? `?q=${encodeURIComponent(q)}` : '';
    return await request(`/contacts${suffix}`);
  } catch {
    const filtered = q
      ? MOCK_CONTACTS_PAGE.items.filter((contact) =>
          [contact.name, contact.email, contact.phone, contact.externalId]
            .filter(Boolean)
            .some((value) => String(value).toLowerCase().includes(q.toLowerCase())),
        )
      : MOCK_CONTACTS_PAGE.items;
    return demo({ items: filtered, total: filtered.length }, 'No se pudieron cargar los contactos');
  }
}

export async function createContact(payload: Partial<ContactDTO>): Promise<ContactDTO> {
  return request('/contacts', { method: 'POST', body: payload });
}

export async function patchContact(id: string, patch: Partial<ContactDTO>): Promise<ContactDTO> {
  return request(`/contacts/${id}`, { method: 'PATCH', body: patch });
}

export async function deleteContact(id: string): Promise<void> {
  await request(`/contacts/${id}?confirm=true`, { method: 'DELETE' });
}

export async function listDuplicates(): Promise<{ groups: Array<{ key: string; contacts: ContactDTO[] }> }> {
  return request('/contacts/duplicates');
}

export async function listNotes(contactId: string): Promise<NoteDTO[]> {
  const response = await request<{ items: NoteDTO[] }>(`/contacts/${contactId}/notes`);
  return response.items;
}

export async function addNote(contactId: string, body: string, conversationId?: string): Promise<NoteDTO> {
  return request(`/contacts/${contactId}/notes`, { method: 'POST', body: { body, conversationId } });
}

/* ------------------------------------------------------------------ */
/* Integraciones                                                       */
/* ------------------------------------------------------------------ */

export async function listIntegrations(): Promise<IntegrationState[]> {
  try {
    const response = await request<Array<{ id: Channel; enabled: boolean; configured: boolean }>>('/integrations');
    return CHANNEL_DEFINITIONS.map((definition) => {
      const found = response.find((item) => item.id === definition.id);
      const configured = found?.configured ?? false;
      return {
        channel: definition.id,
        enabled: found?.enabled ?? definition.enabled,
        configured,
        credentials: {},
        updatedAt: new Date().toISOString(),
      };
    });
  } catch {
    return demo(
      CHANNEL_DEFINITIONS.map((definition) => ({
        channel: definition.id,
        enabled: false,
        configured: false,
        credentials: {},
      })),
      'No se pudo consultar el estado de las integraciones',
    );
  }
}

export async function saveIntegration(
  channel: Channel,
  payload: { enabled: boolean; credentials: Record<string, string> },
): Promise<void> {
  await request(`/integrations/${channel}`, { method: 'PUT', body: payload });
}

export async function testIntegration(channel: Channel): Promise<TestResultDTO> {
  try {
    return await request<TestResultDTO>(`/integrations/${channel}/test`);
  } catch (error) {
    if (error instanceof ApiError && error.status > 0) throw error;
    return demo({ ok: false, message: 'API no disponible' }, 'No se pudo probar la integración');
  }
}

export interface TelegramStatus {
  connected: boolean;
  state: string;
  message: string;
  webhookUrl: string | null;
  expectedWebhookUrl?: string | null;
  secretConfigured: boolean;
  pendingUpdateCount?: number;
  lastError?: string | null;
  verifiedAt?: string;
}

export async function getTelegramStatus(): Promise<TelegramStatus> {
  return request<TelegramStatus>('/integrations/telegram/status');
}

export interface N8nStatus {
  configured: boolean;
  webhookUrl: string | null;
  callbackPath: string;
  lastDelivery: { status: string; createdAt: string; lastError: string | null; processedAt: string | null } | null;
}

export async function getN8nStatus(): Promise<N8nStatus> {
  return request<N8nStatus>('/integrations/n8n/status');
}

/* ------------------------------------------------------------------ */
/* Catálogos, equipos e informes                                       */
/* ------------------------------------------------------------------ */

export async function listUsers(): Promise<UserDTO[]> {
  return request<UserDTO[]>('/users');
}

export async function listLabels(): Promise<LabelDTO[]> {
  try {
    return await request('/labels');
  } catch {
    return demo(MOCK_LABELS, 'No se pudieron cargar las etiquetas');
  }
}

export async function createLabel(payload: { name: string; color?: string; description?: string }): Promise<LabelDTO> {
  return request('/labels', { method: 'POST', body: payload });
}

export async function listMacros(): Promise<MacroDTO[]> {
  try {
    return await request('/macros');
  } catch {
    return demo(MOCK_MACROS, 'No se pudieron cargar las respuestas rápidas');
  }
}

export async function listAutomations(): Promise<AutomationDTO[]> {
  try {
    return await request('/automations');
  } catch {
    return demo(MOCK_AUTOMATIONS, 'No se pudieron cargar las automatizaciones');
  }
}

export async function createAutomation(payload: {
  name: string;
  description?: string;
  trigger: string;
  conditions?: Record<string, unknown>;
  actions?: Array<{ type: string; value: string }>;
  enabled?: boolean;
}): Promise<AutomationDTO> {
  return request('/automations', { method: 'POST', body: payload });
}

export async function toggleAutomation(id: string, enabled: boolean): Promise<AutomationDTO> {
  return request(`/automations/${id}`, { method: 'PATCH', body: { enabled } });
}

export interface TeamRecord {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
  memberCount: number;
  conversationCount: number;
}

export async function listTeams(): Promise<TeamRecord[]> {
  return request('/teams');
}

export async function createTeam(payload: { name: string; description?: string }): Promise<TeamRecord> {
  return request('/teams', { method: 'POST', body: payload });
}

/* ------------------------------------------------------------------ */
/* Propiedades (módulo inmobiliario)                                   */
/* ------------------------------------------------------------------ */

export interface PropertyQuery {
  q?: string;
  operation?: PropertyOperation;
  status?: PropertyStatus;
  propertyType?: string;
}

export type PropertyInput = {
  title: string;
  description?: string | null;
  operation: PropertyOperation;
  propertyType: string;
  price: number;
  currency?: string;
  bedrooms?: number | null;
  bathrooms?: number | null;
  areaM2?: number | null;
  address?: string | null;
  city?: string | null;
  status: PropertyStatus;
  contactId?: string | null;
  agentId?: string | null;
};

/** Copia mutable solo para el modo demo: permite ver crear/editar/borrar en vivo. */
let demoProperties: PropertyDTO[] | null = null;
function getDemoProperties(): PropertyDTO[] {
  demoProperties ??= [...MOCK_PROPERTIES];
  return demoProperties;
}

export async function listProperties(query: PropertyQuery = {}): Promise<{ items: PropertyDTO[]; total: number }> {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== '') params.set(key, String(value));
  });
  const suffix = params.toString();
  try {
    return await request(`/properties${suffix ? `?${suffix}` : ''}`);
  } catch {
    const filtered = getDemoProperties().filter((item) => {
      if (query.operation && item.operation !== query.operation) return false;
      if (query.status && item.status !== query.status) return false;
      if (query.propertyType && item.propertyType !== query.propertyType) return false;
      if (query.q) {
        const q = query.q.toLowerCase();
        return [item.title, item.address, item.city].filter(Boolean).some((v) => String(v).toLowerCase().includes(q));
      }
      return true;
    });
    return demo({ items: filtered, total: filtered.length }, 'No se pudieron cargar las propiedades');
  }
}

function demoProperty(payload: PropertyInput, id?: string): PropertyDTO {
  const now = new Date().toISOString();
  return {
    id: id ?? `demo-prop-${Date.now()}`,
    title: payload.title,
    description: payload.description ?? null,
    operation: payload.operation,
    propertyType: payload.propertyType,
    price: payload.price,
    currency: payload.currency ?? 'MXN',
    bedrooms: payload.bedrooms ?? null,
    bathrooms: payload.bathrooms ?? null,
    areaM2: payload.areaM2 ?? null,
    address: payload.address ?? null,
    city: payload.city ?? null,
    status: payload.status,
    contactId: payload.contactId ?? null,
    agentId: payload.agentId ?? null,
    attributes: {},
    createdAt: now,
    updatedAt: now,
  };
}

export async function createProperty(payload: PropertyInput): Promise<PropertyDTO> {
  try {
    return await request<PropertyDTO>('/properties', { method: 'POST', body: payload });
  } catch {
    const created = demoProperty(payload);
    getDemoProperties().unshift(created);
    return demo(created, 'No se pudo crear la propiedad');
  }
}

export async function patchProperty(id: string, payload: Partial<PropertyInput>): Promise<PropertyDTO> {
  try {
    return await request<PropertyDTO>(`/properties/${id}`, { method: 'PATCH', body: payload });
  } catch {
    const list = getDemoProperties();
    const index = list.findIndex((item) => item.id === id);
    const base = index >= 0 ? list[index] : demoProperty(payload as PropertyInput, id);
    const updated = { ...base, ...payload, updatedAt: new Date().toISOString() } as PropertyDTO;
    if (index >= 0) list[index] = updated; else list.unshift(updated);
    return demo(updated, 'No se pudo guardar la propiedad');
  }
}

export async function deleteProperty(id: string): Promise<void> {
  try {
    await request(`/properties/${id}?confirm=true`, { method: 'DELETE' });
  } catch {
    const list = getDemoProperties();
    const index = list.findIndex((item) => item.id === id);
    if (index >= 0) list.splice(index, 1);
    demo(undefined, 'No se pudo eliminar la propiedad');
  }
}

/* ------------------------------------------------------------------ */
/* IA: copiloto, resumen y chatbot interno                             */
/* ------------------------------------------------------------------ */

export type CopilotAction = 'draft' | 'improve' | 'summarize' | 'translate';

export interface AiChatSource {
  source: string;
  content: string;
  score: number;
}

export async function copilot(action: CopilotAction, text: string): Promise<{ content: string; provider: string }> {
  return request('/ai/copilot', { method: 'POST', body: { action, text } });
}

export async function aiChat(
  message: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
): Promise<{ content: string; provider: string; sources: AiChatSource[] }> {
  return request('/ai/chat', { method: 'POST', body: { message, history } });
}

export async function aiStatus(): Promise<{ provider: string; model: string; configured: boolean }> {
  return request('/ai/status');
}

/* ------------------------------------------------------------------ */
/* Configuración del asistente (/config/asistente)                     */
/* ------------------------------------------------------------------ */

export interface AssistantConfig {
  instructions: string;
  personality: string;
  knowledgeText: string;
  /** Informativo y fijo: el modelo gratuito se configura solo en el servidor. */
  modelFreeOnly: true;
}

export async function getAssistantConfig(): Promise<AssistantConfig> {
  return request<AssistantConfig>('/assistant-config');
}

export async function saveAssistantConfig(
  payload: Omit<AssistantConfig, 'modelFreeOnly'> & { modelFreeOnly?: true },
): Promise<AssistantConfig> {
  return request<AssistantConfig>('/assistant-config', { method: 'PUT', body: payload });
}

/** Clave API de sistema (respuesta de listado: nunca incluye el secreto). */
export interface ApiKeyDTO {
  id: string;
  name: string;
  prefix: string;
  role: string;
  scopes: string[];
  active: boolean;
  revokedAt: string | null;
  expiresAt: string | null;
  lastUsedAt: string | null;
  lastUsedIp: string | null;
  createdAt: string;
}

/** Resultado de crear una clave: el secreto en claro se muestra UNA sola vez. */
export interface CreatedApiKeyDTO extends Omit<ApiKeyDTO, 'active' | 'revokedAt' | 'lastUsedAt' | 'lastUsedIp'> {
  apiKey: string;
}

export async function listApiKeys(): Promise<ApiKeyDTO[]> {
  return request<ApiKeyDTO[]>('/api-keys');
}

export async function createApiKey(payload: { name: string; role?: string; scopes?: string[]; expiresInDays?: number }): Promise<CreatedApiKeyDTO> {
  return request<CreatedApiKeyDTO>('/api-keys', { method: 'POST', body: payload });
}

export async function revokeApiKey(id: string): Promise<{ ok: boolean; id: string; revoked: boolean }> {
  return request(`/api-keys/${id}`, { method: 'DELETE' });
}

export async function getReport(): Promise<ReportOverviewDTO> {
  try {
    return await request('/reports/overview');
  } catch {
    return demo(MOCK_REPORT as unknown as ReportOverviewDTO, 'No se pudo cargar el informe');
  }
}
