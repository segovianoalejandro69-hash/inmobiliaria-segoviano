/** Utilidades seguras para interpretar payloads externos (siempre `unknown`). */

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

/** Como firstString, pero acepta también IDs numéricos (Telegram envía chat.id como number). */
export function firstIdentifier(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value;
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
}

export function firstString(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value;
  }
  return '';
}

export function parseJsonObject(value: string): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(value);
    const result: Record<string, string> = {};
    for (const [key, item] of Object.entries(asRecord(parsed))) {
      result[key] = asString(item);
    }
    return result;
  } catch {
    return {};
  }
}
