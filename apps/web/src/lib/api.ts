/**
 * Cliente HTTP del frontend. Todas las peticiones apuntan a NEXT_PUBLIC_API_URL
 * (por defecto http://localhost:3001/api/v1). Si la API no responde, las lecturas
 * devuelven datos locales de demostración y las escrituras devuelven `false`
 * para que la capa de estado aplique el cambio únicamente en local.
 */
import {
  MOCK_AUTOMATIONS,
  MOCK_CONVERSATIONS_PAGE,
  MOCK_CONTACTS_PAGE,
  MOCK_LABELS,
  MOCK_MACROS,
  MOCK_MESSAGES_BY_CONVERSATION,
  MOCK_REPORT,
} from './mock';
import type {
  AutomationDTO,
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
  ReportOverviewDTO,
  TestResultDTO,
} from './types';
import { CHANNEL_DEFINITIONS } from './integrations';

export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';
export const SOCKET_URL = process.env.NEXT_PUBLIC_SOCKET_URL ?? 'http://localhost:3001';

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

type RequestOptions = Omit<RequestInit, 'body'> & { body?: unknown; timeoutMs?: number };

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { timeoutMs = 2500, body, headers, ...rest } = options;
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
      throw new ApiError(`HTTP ${response.status} en ${path}`, response.status);
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

async function remote<T>(path: string, options: RequestOptions = {}): Promise<boolean> {
  try {
    await request<T>(path, options);
    return true;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Autenticación                                                       */
/* ------------------------------------------------------------------ */

export async function login(email: string, password: string): Promise<LoginResponseDTO> {
  return request<LoginResponseDTO>('/auth/login', {
    method: 'POST',
    body: { email, password },
    timeoutMs: 3000,
  });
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
  } catch {
    return MOCK_CONVERSATIONS_PAGE;
  }
}

export async function getConversation(id: string): Promise<ConversationDetailDTO | null> {
  try {
    return await request<ConversationDetailDTO>(`/conversations/${id}`);
  } catch {
    const conversation = MOCK_CONVERSATIONS_PAGE.items.find((item) => item.id === id);
    if (!conversation) return null;
    return { ...conversation, messages: MOCK_MESSAGES_BY_CONVERSATION[id] ?? [] };
  }
}

export async function patchConversation(
  id: string,
  patch: Partial<Pick<ConversationDTO, 'status' | 'priority' | 'assigneeId' | 'teamId' | 'snoozedUntil'>>,
): Promise<boolean> {
  return remote(`/conversations/${id}`, { method: 'PATCH', body: patch });
}

export async function postMessage(
  id: string,
  body: string,
  attachments?: MessageAttachmentDTO[],
): Promise<MessageDTO | null> {
  try {
    return await request<MessageDTO>(`/conversations/${id}/messages`, {
      method: 'POST',
      body: { body, ...(attachments?.length ? { attachments } : {}) },
    });
  } catch {
    return null;
  }
}

export async function postLabels(id: string, labels: string[]): Promise<boolean> {
  return remote(`/conversations/${id}/labels`, { method: 'POST', body: { labels } });
}

export async function postAssign(
  id: string,
  assigneeId: string | null,
  teamId?: string | null,
): Promise<boolean> {
  return remote(`/conversations/${id}/assign`, { method: 'POST', body: { assigneeId, teamId } });
}

export async function postResolve(id: string): Promise<boolean> {
  return remote(`/conversations/${id}/resolve`, { method: 'POST', body: {} });
}

/* ------------------------------------------------------------------ */
/* Contactos                                                           */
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
    return { items: filtered, total: filtered.length };
  }
}

export async function patchContact(id: string, patch: Partial<ContactDTO>): Promise<boolean> {
  return remote(`/contacts/${id}`, { method: 'PATCH', body: patch });
}

/* ------------------------------------------------------------------ */
/* Integraciones                                                       */
/* ------------------------------------------------------------------ */

export async function listIntegrations(): Promise<IntegrationState[]> {
  try {
    const response = await request<Array<{ id: Channel; enabled: boolean; configured: boolean }>>('/integrations');
    return CHANNEL_DEFINITIONS.map((definition) => {
      const found = response.find((item) => item.id === definition.id);
      return {
        channel: definition.id,
        enabled: found?.enabled ?? definition.enabled,
        credentials: {},
        updatedAt: new Date().toISOString(),
      };
    });
  } catch {
    return CHANNEL_DEFINITIONS.map((definition) => ({
      channel: definition.id,
      enabled: definition.enabled,
      credentials: {},
    }));
  }
}

export async function saveIntegration(
  channel: Channel,
  payload: { enabled: boolean; credentials: Record<string, string> },
): Promise<boolean> {
  return remote(`/integrations/${channel}`, { method: 'PUT', body: payload });
}

export async function testIntegration(channel: Channel): Promise<TestResultDTO> {
  try {
    return await request<TestResultDTO>(`/integrations/${channel}/test`);
  } catch {
    return {
      ok: false,
      message: 'Modo demo: la API no está disponible. Guarda la configuración y vuelve a probar cuando esté activa.',
    };
  }
}

/* ------------------------------------------------------------------ */
/* Catálogos e informes                                                */
/* ------------------------------------------------------------------ */

export async function listLabels(): Promise<LabelDTO[]> {
  try {
    return await request('/labels');
  } catch {
    return MOCK_LABELS;
  }
}

export async function listMacros(): Promise<MacroDTO[]> {
  try {
    return await request('/macros');
  } catch {
    return MOCK_MACROS;
  }
}

export async function listAutomations(): Promise<AutomationDTO[]> {
  try {
    return await request('/automations');
  } catch {
    return MOCK_AUTOMATIONS;
  }
}

export async function getReport(): Promise<ReportOverviewDTO> {
  try {
    return await request('/reports/overview');
  } catch {
    return MOCK_REPORT;
  }
}
