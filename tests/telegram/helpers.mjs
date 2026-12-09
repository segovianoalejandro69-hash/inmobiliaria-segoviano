/**
 * Utilidades puras para construir y validar el webhook simulado de Telegram.
 *
 * - Sin dependencias externas y sin red.
 * - No leen variables de entorno: las usan tanto los tests (`node:test`)
 *   como `scripts/telegram-smoke.mjs`.
 * - Nunca contienen ni imprimen secretos reales.
 */

export const TELEGRAM_CHANNEL = 'TELEGRAM';
export const API_PREFIX = '/api/v1';
export const DEFAULT_API_URL = 'http://localhost:3001';
/** Ruta solicitada por el banco de pruebas (minúsculas). */
export const WEBHOOK_PATH = `${API_PREFIX}/webhooks/telegram`;
/** Ruta real que registra la API (`isChannel` distingue mayúsculas). */
export const WEBHOOK_PATH_FALLBACK = `${API_PREFIX}/webhooks/TELEGRAM`;
/** Cabecera oficial de Telegram para el secret token del webhook. */
export const SECRET_HEADER = 'x-telegram-bot-api-secret-token';

const VALID_CHAT_TYPES = ['private', 'group', 'supergroup', 'channel'];

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

/**
 * Construye una actualización (`Update`) de Telegram con un mensaje de texto.
 *
 * Nota: los IDs se emiten como **cadenas** a propósito. El adaptador actual
 * (`TelegramAdapter.receive`) usa `firstString(...)`, que sólo acepta strings;
 * con IDs numéricos (lo que envía Telegram en producción) descartaría el
 * mensaje. Ver `docs/PRUEBA-TELEGRAM.md` → "Limitación conocida".
 */
export function buildTelegramMessagePayload(options = {}) {
  const {
    updateId = 1_700_000_001,
    messageId = '42',
    chatId = '123456789',
    fromId = chatId,
    firstName = 'Ana',
    lastName = 'Prueba',
    username = 'ana_prueba',
    text = 'Hola Nexo Inbox, este es un mensaje de prueba del canal Telegram.',
    date = Math.floor(Date.now() / 1000),
  } = options;

  return {
    update_id: updateId,
    message: {
      message_id: messageId,
      from: {
        id: fromId,
        is_bot: false,
        first_name: firstName,
        last_name: lastName,
        username,
        language_code: 'es',
      },
      chat: {
        id: chatId,
        first_name: firstName,
        last_name: lastName,
        username,
        type: 'private',
      },
      date,
      text,
    },
  };
}

/** Valida la forma del payload simulado. Nunca lanza: devuelve los errores. */
export function validateTelegramPayload(payload) {
  const errors = [];

  if (!isObject(payload)) {
    return { valid: false, errors: ['el payload debe ser un objeto (Update de Telegram)'] };
  }
  if (!Number.isInteger(payload.update_id) || payload.update_id < 0) {
    errors.push('update_id debe ser un entero >= 0');
  }

  const message = payload.message;
  if (!isObject(message)) {
    return { valid: false, errors: [...errors, 'message debe ser un objeto'] };
  }
  if (!isNonEmptyString(message.message_id)) {
    errors.push('message.message_id debe ser una cadena no vacía');
  }
  if (!isNonEmptyString(message.text)) {
    errors.push('message.text debe ser una cadena no vacía');
  }
  if (!Number.isInteger(message.date) || message.date <= 0) {
    errors.push('message.date debe ser un entero positivo (segundos Unix)');
  }

  const chat = message.chat;
  if (!isObject(chat)) {
    errors.push('message.chat debe ser un objeto');
  } else {
    if (!isNonEmptyString(chat.id)) {
      errors.push('message.chat.id debe ser una cadena no vacía (el adaptador actual sólo lee IDs como cadena)');
    }
    if (!VALID_CHAT_TYPES.includes(chat.type)) {
      errors.push(`message.chat.type debe ser uno de: ${VALID_CHAT_TYPES.join(', ')}`);
    }
  }

  const from = message.from;
  if (!isObject(from)) {
    errors.push('message.from debe ser un objeto');
  } else {
    if (!isNonEmptyString(from.id)) {
      errors.push('message.from.id debe ser una cadena no vacía');
    }
    if (from.is_bot !== false) {
      errors.push('message.from.is_bot debe ser false (persona, no bot)');
    }
    if (!isNonEmptyString(from.first_name)) {
      errors.push('message.from.first_name debe ser una cadena no vacía');
    }
    if (from.username !== undefined && typeof from.username !== 'string') {
      errors.push('message.from.username, si está presente, debe ser una cadena');
    }
  }

  return { valid: errors.length === 0, errors };
}

/** Cabeceras para el webhook simulado. El secreto sólo viaja en la cabecera. */
export function buildWebhookHeaders(secret) {
  if (!isNonEmptyString(secret)) {
    throw new TypeError('buildWebhookHeaders requiere un secreto no vacío');
  }
  return {
    'Content-Type': 'application/json',
    [SECRET_HEADER]: secret,
  };
}

/** Enmascara un secreto para poder referirse a él sin revelarlo. */
export function maskSecret(value) {
  if (!isNonEmptyString(value)) return '(vacío)';
  if (value.length <= 4) return '****';
  return `****${value.slice(-4)}`;
}

/** Acepta la URL base del servidor o la URL completa terminada en `/api/v1`. */
export function normaliseApiUrl(value) {
  let url = String(value ?? '')
    .trim()
    .replace(/\/+$/, '');
  if (url.endsWith(API_PREFIX)) url = url.slice(0, -API_PREFIX.length);
  url = url.replace(/\/+$/, '');
  return url || DEFAULT_API_URL;
}

/** Busca la configuración de Telegram en la respuesta de `/integrations`. */
export function findTelegramIntegration(items) {
  if (!Array.isArray(items)) return null;
  return (
    items.find(
      (item) => isObject(item) && typeof item.id === 'string' && item.id.toUpperCase() === TELEGRAM_CHANNEL,
    ) ?? null
  );
}
