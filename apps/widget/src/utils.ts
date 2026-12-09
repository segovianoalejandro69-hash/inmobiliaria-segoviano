/**
 * Utilidades puras del widget de Nexo Inbox.
 *
 * No dependen del DOM ni de la red: se usan tanto en el bundle del widget
 * como en las pruebas unitarias (tests/widget.test.mjs).
 */

export type TimeFormat = '12h' | '24h';
export type WidgetPosition = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

export interface WidgetConfig {
  apiUrl: string;
  widgetId: string;
  title: string;
  subtitle: string;
  color: string;
  position: WidgetPosition;
  greeting: string;
  socketUrl: string;
  pollUrl: string;
}

/** Subconjunto de MessageDTO que necesita el widget. */
export interface IncomingMessage {
  id: string;
  conversationId: string;
  body: string;
  senderType?: string;
  direction?: string;
  createdAt: string;
}

export interface ConversationPayload {
  name?: string;
  email?: string;
  message: string;
  attributes?: Record<string, unknown>;
}

export interface MessagePayload {
  conversationId: string;
  message: string;
}

export interface ConversationInput {
  name?: string;
  email?: string;
  message: string;
  attributes?: Record<string, unknown>;
}

export const DEFAULT_CONFIG: Readonly<WidgetConfig> = Object.freeze({
  apiUrl: 'http://localhost:3001/api/v1',
  widgetId: 'nexo-default',
  title: 'Inmobiliaria Segoviano',
  subtitle: 'Estamos aquí para ayudarte',
  color: '#1D4ED8',
  position: 'bottom-right',
  greeting: '¡Hola! 👋 ¿En qué podemos ayudarte hoy?',
  socketUrl: '',
  pollUrl: '',
});

const POSITIONS: readonly WidgetPosition[] = ['bottom-right', 'bottom-left', 'top-right', 'top-left'];
const HEX_COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Quita barras finales para poder concatenar rutas con seguridad. */
export function normalizeApiUrl(value: string | undefined): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\/+$/, '');
}

/** Compone una URL de la API a partir de la base y una ruta relativa. */
export function buildApiUrl(base: string | undefined, path: string): string {
  const cleanPath = path.replace(/^\/+/, '');
  const cleanBase = normalizeApiUrl(base);
  return cleanBase ? `${cleanBase}/${cleanPath}` : `/${cleanPath}`;
}

/** Clave estable de localStorage para recordar la conversación de cada widget. */
export function storageKey(widgetId: string): string {
  const safeId = typeof widgetId === 'string' && widgetId.trim() !== '' ? widgetId.trim() : DEFAULT_CONFIG.widgetId;
  return `nexo-inbox:conversation:${safeId}`;
}

/** Valida un color hexadecimal para evitar CSS arbitrario en data-color. */
export function normalizeColor(value: string | undefined, fallback: string = DEFAULT_CONFIG.color): string {
  if (typeof value !== 'string') return fallback;
  const candidate = value.trim();
  return HEX_COLOR.test(candidate) ? candidate : fallback;
}

export function normalizePosition(value: string | undefined): WidgetPosition {
  if (typeof value === 'string' && (POSITIONS as readonly string[]).includes(value.trim())) {
    return value.trim() as WidgetPosition;
  }
  return DEFAULT_CONFIG.position;
}

export function parseBooleanAttribute(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') return fallback;
  const normalized = value.trim().toLowerCase();
  if (['false', '0', 'no', 'off'].includes(normalized)) return false;
  if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
  return fallback;
}

/** Convierte los atributos data-* del <script> en una configuración válida. */
export function parseWidgetAttributes(
  attrs: Readonly<Record<string, string | undefined>>,
): WidgetConfig {
  const pick = (key: string): string | undefined => {
    const value = attrs[key];
    return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
  };

  return {
    apiUrl: normalizeApiUrl(pick('data-api-url') ?? DEFAULT_CONFIG.apiUrl),
    widgetId: pick('data-widget-id') ?? DEFAULT_CONFIG.widgetId,
    title: pick('data-title') ?? DEFAULT_CONFIG.title,
    subtitle: pick('data-subtitle') ?? DEFAULT_CONFIG.subtitle,
    color: normalizeColor(pick('data-color')),
    position: normalizePosition(pick('data-position')),
    greeting: pick('data-greeting') ?? DEFAULT_CONFIG.greeting,
    socketUrl: normalizeApiUrl(pick('data-socket-url')),
    pollUrl: pick('data-poll-url') ?? DEFAULT_CONFIG.pollUrl,
  };
}

/** Normaliza saltos de línea, caracteres de control y longitud del texto. */
export function sanitizeText(value: string | undefined, maxLength = 2000): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .trim()
    .slice(0, maxLength)
    .trim();
}

/** Payload de POST /public/widget/conversations. */
export function buildConversationPayload(input: ConversationInput): ConversationPayload {
  const payload: ConversationPayload = { message: sanitizeText(input.message) };
  const name = sanitizeText(input.name, 120);
  const email = sanitizeText(input.email, 200);
  if (name) payload.name = name;
  if (email) payload.email = email;
  if (input.attributes && typeof input.attributes === 'object') payload.attributes = input.attributes;
  return payload;
}

/** Payload de POST /public/widget/messages. */
export function buildMessagePayload(conversationId: string, message: string): MessagePayload {
  return {
    conversationId: typeof conversationId === 'string' ? conversationId.trim() : '',
    message: sanitizeText(message),
  };
}

/** Comprueba la forma mínima de un mensaje proveniente de la API. */
export function isMessageLike(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate['id'] === 'string' &&
    candidate['id'].length > 0 &&
    typeof candidate['body'] === 'string' &&
    typeof candidate['createdAt'] === 'string'
  );
}

/**
 * Adapta respuestas de la API (MessageDTO o `{ message }`) al formato interno.
 * Devuelve null cuando la respuesta no tiene la forma esperada.
 */
export function toIncomingMessage(value: unknown): IncomingMessage | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;
  const id = typeof record['id'] === 'string' ? record['id'] : '';
  const rawBody = record['body'] ?? record['message'];
  if (!id || typeof rawBody !== 'string') return null;

  const conversationId = typeof record['conversationId'] === 'string' ? record['conversationId'] : '';
  const createdAt = typeof record['createdAt'] === 'string' ? record['createdAt'] : new Date().toISOString();

  return {
    id,
    conversationId,
    body: rawBody,
    senderType: typeof record['senderType'] === 'string' ? record['senderType'] : undefined,
    direction: typeof record['direction'] === 'string' ? record['direction'] : undefined,
    createdAt,
  };
}

/** Elimina mensajes repetidos por id, conservando el primero. */
export function dedupeMessages(messages: readonly IncomingMessage[]): IncomingMessage[] {
  const seen = new Set<string>();
  const result: IncomingMessage[] = [];
  for (const message of messages) {
    if (seen.has(message.id)) continue;
    seen.add(message.id);
    result.push(message);
  }
  return result;
}

/** Ordena cronológicamente por createdAt y, en empate, por id. */
export function sortMessages(messages: readonly IncomingMessage[]): IncomingMessage[] {
  return [...messages].sort((a, b) => {
    const byDate = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    if (Number.isNaN(byDate)) return a.id.localeCompare(b.id);
    if (byDate !== 0) return byDate;
    return a.id.localeCompare(b.id);
  });
}

/** "HH:MM" o "hh:MM a. m./p. m." en hora local. Devuelve '' si la fecha es inválida. */
export function formatTime(iso: string, format: TimeFormat = '24h'): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const hours = date.getHours();
  const minutes = String(date.getMinutes()).padStart(2, '0');

  if (format === '12h') {
    const period = hours < 12 ? 'a. m.' : 'p. m.';
    const hour12 = hours % 12 || 12;
    return `${String(hour12).padStart(2, '0')}:${minutes} ${period}`;
  }

  return `${String(hours).padStart(2, '0')}:${minutes}`;
}

/** Etiqueta de día en español: "Hoy", "Ayer" o "dd/MM/aaaa". */
export function formatDayLabel(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const startOfDay = (value: Date): number =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const dayDiff = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);

  if (dayDiff === 0) return 'Hoy';
  if (dayDiff === 1) return 'Ayer';

  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${date.getFullYear()}`;
}

/** Texto legible de un error de fetch/API. */
export function describeError(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error !== '') return error;
  return 'Error desconocido';
}
