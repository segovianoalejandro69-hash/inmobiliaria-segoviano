import { createHmac, timingSafeEqual } from 'node:crypto';

/** Firma HMAC-SHA256 en hexadecimal (prefijo opcional `sha256=`). */
export function signHmacSha256(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

/** Firma HMAC-SHA256 en base64 (formato usado por Meta/Twilio). */
export function signHmacSha256Base64(secret: string, payload: string): string {
  return createHmac('sha256', secret).update(payload).digest('base64');
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/** Verifica una firma hex, con o sin prefijo `sha256=`. */
export function verifyHmacSha256(secret: string, payload: string, signature: string | undefined): boolean {
  if (!secret || !signature) return false;
  const normalised = signature.startsWith('sha256=') ? signature.slice(7) : signature;
  return safeEqual(signHmacSha256(secret, payload), normalised);
}

/** Verifica firmas `X-Hub-Signature-256` de Meta (`sha256=<hex>`). */
export function verifyMetaSignature(secret: string, rawBody: string, header: string | undefined): boolean {
  return Boolean(header?.startsWith('sha256=')) && verifyHmacSha256(secret, rawBody, header);
}

/**
 * Verificación HMAC opcional de Telegram. Telegram NO envía una firma HMAC,
 * usa el header X-Telegram-Bot-Api-Secret-Token (ver TelegramAdapter.verify).
 * Esta función queda corregida para cualquier uso futuro con un proxy que firme el
 * cuerpo con HMAC-SHA256: HMAC-SHA256(rawBody, token) comparado con `sha256=<hex>`.
 */
export function verifyTelegramSignature(token: string, rawBody: string, header: string | undefined): boolean {
  if (!token || !header || !header.startsWith('sha256=')) return false;
  return safeEqual(signHmacSha256(token, rawBody), header.slice(7));
}

/**
 * Twilio firma: base64(HMAC-SHA1(URL + parámetros ordenados, authToken)).
 * Los parámetros se ordenan por clave y se concatenan sin delimitadores.
 */
export function verifyTwilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>,
  header: string | undefined,
): boolean {
  if (!authToken || !header) return false;
  const data = Object.keys(params)
    .sort()
    .reduce((acc, key) => acc + key + (params[key] ?? ''), url);
  const expected = createHmac('sha1', authToken).update(data).digest('base64');
  return safeEqual(expected, header);
}

/** Comparación segura para tokens de verificación (Meta/Instagram). */
export function verifyVerifyToken(expected: string | undefined, received: string | undefined): boolean {
  if (!expected || !received) return false;
  return safeEqual(expected, received);
}
