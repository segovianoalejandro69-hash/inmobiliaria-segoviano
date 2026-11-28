const SENSITIVE_KEY = /(token|secret|password|passwd|apikey|api_key|authorization|credential|private)/i;

/** Claves de configuración que no son secretas y pueden mostrarse tal cual. */
const PUBLIC_CREDENTIAL_KEYS = new Set([
  'waba_id',
  'phone_number_id',
  'app_id',
  'instagram_account_id',
  'imap_host',
  'imap_port',
  'smtp_host',
  'smtp_port',
  'from',
  'account_sid',
  'phone_number',
]);

/** Devuelve `****abcd` (últimos 4 caracteres) para un secreto. */
export function maskSecret(value: string | null | undefined): string {
  if (!value) return '';
  const text = String(value);
  if (text.length <= 4) return '****';
  return `****${text.slice(-4)}`;
}

/**
 * Enmascara de forma recursiva cualquier valor cuya clave parezca secreta.
 * Nunca se devuelve un secreto en claro en las respuestas de la API.
 */
export function maskSecrets<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((item) => maskSecrets(item)) as T;
  }
  if (input && typeof input === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
      if (PUBLIC_CREDENTIAL_KEYS.has(key.toLowerCase())) {
        output[key] = value;
      } else if (SENSITIVE_KEY.test(key)) {
        output[key] = maskSecret(typeof value === 'string' ? value : '');
      } else {
        output[key] = maskSecrets(value);
      }
    }
    return output as T;
  }
  return input;
}

/** Enmascara un mapa plano de credenciales de canal. */
export function maskCredentials(credentials: Record<string, string>): Record<string, string> {
  return maskSecrets(credentials);
}
