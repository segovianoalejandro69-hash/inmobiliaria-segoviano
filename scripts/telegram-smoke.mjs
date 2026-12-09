#!/usr/bin/env node
/**
 * Smoke test del canal Telegram de Nexo Inbox.
 *
 * Uso:
 *   node scripts/telegram-smoke.mjs --mock   # sin red, valida el payload localmente
 *   node scripts/telegram-smoke.mjs          # contra la API local (requiere TELEGRAM_WEBHOOK_SECRET)
 *
 * Variables de entorno (ninguna contiene un valor real por defecto):
 *   API_URL (default http://localhost:3001), ADMIN_EMAIL, ADMIN_PASSWORD,
 *   TELEGRAM_WEBHOOK_SECRET, TELEGRAM_MESSAGE_ID,
 *   TELEGRAM_REAL, TELEGRAM_BOT_TOKEN, PUBLIC_WEBHOOK_URL.
 *
 * RED:
 *   - La API local se contacta SOLO en modo live (no --mock).
 *   - Telegram SOLO se contacta si TELEGRAM_REAL=true y hay token + URL pública.
 *   - Nunca se imprime un token, secreto ni el JWT de sesión.
 *
 * Códigos de salida: 0 = todo correcto, 1 = fallo en una comprobación,
 * 2 = uso incorrecto.
 */

import {
  DEFAULT_API_URL,
  SECRET_HEADER,
  WEBHOOK_PATH,
  WEBHOOK_PATH_FALLBACK,
  buildTelegramMessagePayload,
  buildWebhookHeaders,
  findTelegramIntegration,
  maskSecret,
  normaliseApiUrl,
  validateTelegramPayload,
} from '../tests/telegram/helpers.mjs';

const OK = '✅';
const WARN = '⚠️';
const FAIL = '❌';

const args = process.argv.slice(2);
const showHelp = args.includes('--help') || args.includes('-h');
const mockOnly = args.includes('--mock');
const unknownArgs = args.filter((arg) => !['--mock', '--help', '-h'].includes(arg));

const env = (key) => String(process.env[key] ?? '').trim();

const API_URL = normaliseApiUrl(env('API_URL') || DEFAULT_API_URL);
const ADMIN_EMAIL = env('ADMIN_EMAIL') || 'admin@nexo.local';
const ADMIN_PASSWORD = env('ADMIN_PASSWORD') || 'nexo1234';
const WEBHOOK_SECRET = env('TELEGRAM_WEBHOOK_SECRET');
const MESSAGE_ID = env('TELEGRAM_MESSAGE_ID') || String(Date.now());

let passed = 0;
let warnings = 0;
let failed = 0;

function step(symbol, message) {
  console.log(`${symbol} ${message}`);
  if (symbol === OK) passed += 1;
  else if (symbol === WARN) warnings += 1;
  else failed += 1;
}

function finish() {
  console.log(`\nResumen: ${OK} ${passed} correctos · ${WARN} ${warnings} avisos · ${FAIL} ${failed} fallos`);
  process.exitCode = failed > 0 ? 1 : 0;
}

function printHelp() {
  console.log('Nexo Inbox — smoke test de Telegram');
  console.log('\nUso:');
  console.log('  node scripts/telegram-smoke.mjs --mock   validación local, sin ninguna llamada de red');
  console.log('  node scripts/telegram-smoke.mjs          comprueba health, login, integración y webhook local');
  console.log('\nVariables (valores por defecto seguros, sin secretos reales):');
  console.log(`  API_URL                 ${DEFAULT_API_URL} (o termina en /api/v1)`);
  console.log('  ADMIN_EMAIL             admin@nexo.local');
  console.log('  ADMIN_PASSWORD          nexo1234');
  console.log('  TELEGRAM_WEBHOOK_SECRET (obligatoria para el modo live; misma cadena configurada en Nexo)');
  console.log('  TELEGRAM_MESSAGE_ID     (opcional; por defecto un ID único por ejecución)');
  console.log('  TELEGRAM_REAL           true para ejecutar setWebhook (única llamada externa)');
  console.log('  TELEGRAM_BOT_TOKEN      (sólo con TELEGRAM_REAL=true)');
  console.log('  PUBLIC_WEBHOOK_URL      (sólo con TELEGRAM_REAL=true, debe ser HTTPS pública)');
  console.log('\nCódigos de salida: 0 correcto, 1 fallo, 2 uso incorrecto.');
}

/**
 * Petición HTTP con timeout. Devuelve un objeto uniforme y NUNCA devuelve
 * cabeceras de autorización ni secretos al llamador.
 */
async function request(url, { method = 'GET', headers = {}, body } = {}) {
  if (typeof fetch !== 'function') {
    return { status: 0, ok: false, data: null, error: 'Este Node no tiene fetch global (requiere Node >= 18)' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null; // Respuestas vacías o no JSON: se decide por el código de estado.
    }
    return { status: response.status, ok: response.ok, data };
  } catch (error) {
    const reason = error?.name === 'AbortError' ? 'timeout tras 8 s' : error?.message || 'error de red';
    return { status: 0, ok: false, data: null, error: reason };
  } finally {
    clearTimeout(timer);
  }
}

function safeDetail(result) {
  if (result.error) return result.error;
  const data = result.data;
  if (data && typeof data === 'object') {
    const message = data.message ?? data.error;
    if (typeof message === 'string') return message.slice(0, 200);
  }
  return '';
}

function runMock() {
  console.log('🧪 MODO MOCK — no se realiza ninguna llamada de red\n');

  const payload = buildTelegramMessagePayload({ messageId: MESSAGE_ID });
  const { valid, errors } = validateTelegramPayload(payload);

  if (valid) {
    step(OK, 'payload simulado construido y validado (update_id, chat, from, text, date)');
    console.log(`     chat.id=${payload.message.chat.id} · from=${payload.message.from.first_name} · message_id=${payload.message.message_id}`);
  } else {
    step(FAIL, `payload simulado inválido: ${errors.join('; ')}`);
  }

  const headerSecret = WEBHOOK_SECRET || 'secreto-local-de-prueba';
  const headers = buildWebhookHeaders(headerSecret);
  step(OK, `cabecera ${SECRET_HEADER} preparada (valor oculto)`);
  if (!headers['Content-Type']?.includes('application/json')) {
    step(FAIL, 'falta Content-Type: application/json');
  }

  if (!WEBHOOK_SECRET) {
    step(WARN, 'TELEGRAM_WEBHOOK_SECRET no definido: define el secreto usado en setWebhook y en Nexo para el modo live');
  } else if (mockOnly) {
    step(WARN, `--mock fuerza la validación local aunque hay un secreto configurado (${maskSecret(WEBHOOK_SECRET)})`);
  }

  step(WARN, `API no contactada (${API_URL}) — modo mock, sin health/login/webhook`);

  if (env('TELEGRAM_REAL').toLowerCase() === 'true' && env('TELEGRAM_BOT_TOKEN') && env('PUBLIC_WEBHOOK_URL')) {
    step(WARN, 'setWebhook NO ejecutado: el modo mock nunca llama a Telegram (aunque TELEGRAM_REAL=true)');
  } else {
    step(WARN, 'setWebhook no ejecutado: requiere TELEGRAM_REAL=true, TELEGRAM_BOT_TOKEN y PUBLIC_WEBHOOK_URL');
  }

  console.log('\nPara la prueba en vivo: configura TELEGRAM_WEBHOOK_SECRET y ejecuta `node scripts/telegram-smoke.mjs`.');
}

async function runLive() {
  console.log(`🚀 MODO LIVE — API: ${API_URL} (secreto ${maskSecret(WEBHOOK_SECRET)})\n`);

  // 1. Health
  const health = await request(`${API_URL}/api/v1/health`);
  if (health.ok && health.data?.status === 'ok') {
    step(OK, `health OK${health.data.version ? ` (versión ${health.data.version})` : ''}`);
  } else {
    step(FAIL, `health falló (${health.status || 'sin respuesta'})${safeDetail(health) ? `: ${safeDetail(health)}` : ''}`);
    console.log('     Comprueba que la API esté arrancada y que API_URL apunte a ella.');
  }

  // 2. Login (el JWT nunca se imprime)
  const login = await request(`${API_URL}/api/v1/auth/login`, {
    method: 'POST',
    body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
  });
  const token = login.data?.token;
  if (login.ok && typeof token === 'string' && token.length > 0) {
    step(OK, `login OK como ${ADMIN_EMAIL} (token recibido, oculto)`);
  } else {
    step(FAIL, `login falló (${login.status || 'sin respuesta'})${safeDetail(login) ? `: ${safeDetail(login)}` : ''}`);
    console.log('     Revisa ADMIN_EMAIL / ADMIN_PASSWORD y que exista un usuario ADMIN.');
    finish();
    return;
  }

  const authHeaders = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  // 3. Estado de la integración. Se intenta /integrations/telegram; si la API
  //    no registra esa ruta, se usa el listado /integrations del contrato.
  let integration = await request(`${API_URL}/api/v1/integrations/telegram`, { headers: authHeaders });
  let source = '/integrations/telegram';
  if (integration.status === 404) {
    source = '/integrations';
    integration = await request(`${API_URL}/api/v1/integrations`, { headers: authHeaders });
    step(WARN, 'GET /integrations/telegram no existe (404); se consulta GET /integrations del contrato');
  }

  if (!integration.ok) {
    step(FAIL, `no se pudo consultar el estado de Telegram (${integration.status || 'sin respuesta'})${safeDetail(integration) ? `: ${safeDetail(integration)}` : ''}`);
  } else {
    const config = findTelegramIntegration(integration.data) ?? findTelegramIntegration(integration.data?.items);
    if (!config) {
      step(FAIL, 'Telegram no aparece en la respuesta de integraciones');
    } else {
      const state = `configured=${String(config.configured)} · enabled=${String(config.enabled)}`;
      if (config.configured === true) {
        step(OK, `integración Telegram (${source}): ${state} — secretos no mostrados`);
      } else {
        step(WARN, `integración Telegram (${source}): ${state} — configura TELEGRAM_BOT_TOKEN en la API`);
      }
    }
  }

  // 4. Webhook simulado con la cabecera secreta.
  const payload = buildTelegramMessagePayload({ messageId: MESSAGE_ID });
  const { valid, errors } = validateTelegramPayload(payload);
  if (!valid) {
    step(FAIL, `payload simulado inválido: ${errors.join('; ')}`);
  } else {
    const body = JSON.stringify(payload);
    let webhook = await request(`${API_URL}${WEBHOOK_PATH}`, {
      method: 'POST',
      headers: buildWebhookHeaders(WEBHOOK_SECRET),
      body,
    });
    if (webhook.status === 404) {
      step(WARN, `${WEBHOOK_PATH} devolvió 404; se reintenta con la ruta registrada ${WEBHOOK_PATH_FALLBACK}`);
      webhook = await request(`${API_URL}${WEBHOOK_PATH_FALLBACK}`, {
        method: 'POST',
        headers: buildWebhookHeaders(WEBHOOK_SECRET),
        body,
      });
    }

    if (webhook.status === 200 && webhook.data?.ok !== false) {
      step(OK, `webhook simulado aceptado (200)${Number.isInteger(webhook.data?.processed) ? ` · processed=${webhook.data.processed}` : ''}`);
      if (webhook.data?.processed === 0) {
        step(WARN, 'processed=0: mensaje duplicado (idempotencia) o adaptador que descartó el payload');
      }
    } else {
      step(FAIL, `webhook rechazado (${webhook.status || 'sin respuesta'})${safeDetail(webhook) ? `: ${safeDetail(webhook)}` : ''}`);
      console.log('     Revisa que TELEGRAM_WEBHOOK_SECRET coincida con el secreto que verifica la API');
      console.log('     y que el canal TELEGRAM esté configurado (configured=true).');
    }
  }

  // 5. setWebhook: ÚNICO caso de red externa permitido por el banco de pruebas.
  const botToken = env('TELEGRAM_BOT_TOKEN');
  const publicUrl = env('PUBLIC_WEBHOOK_URL');
  const wantsReal = env('TELEGRAM_REAL').toLowerCase() === 'true';

  if (wantsReal && botToken && publicUrl) {
    console.log(`\n🔴 RED EXTERNA: registrando setWebhook en Telegram (URL ${publicUrl}, secreto ${maskSecret(WEBHOOK_SECRET)})\n`);
    const setWebhook = await request(`https://api.telegram.org/bot${botToken}/setWebhook`, {
      method: 'POST',
      body: { url: publicUrl, secret_token: WEBHOOK_SECRET },
    });
    if (setWebhook.ok && setWebhook.data?.ok !== false) {
      step(OK, 'setWebhook registrado en Telegram (token oculto)');
    } else {
      step(FAIL, `setWebhook falló (${setWebhook.status || 'sin respuesta'})${safeDetail(setWebhook) ? `: ${safeDetail(setWebhook)}` : ''}`);
    }
  } else {
    const missing = [
      !wantsReal && 'TELEGRAM_REAL=true',
      !botToken && 'TELEGRAM_BOT_TOKEN',
      !publicUrl && 'PUBLIC_WEBHOOK_URL',
    ].filter(Boolean);
    step(WARN, `setWebhook no ejecutado (sin red externa)${missing.length ? `: falta ${missing.join(', ')}` : ''}`);
  }

  finish();
}

if (showHelp) {
  printHelp();
} else if (unknownArgs.length > 0) {
  console.error(`${FAIL} Opción desconocida: ${unknownArgs.join(', ')}. Usa --help para ver el uso.`);
  process.exitCode = 2;
} else if (mockOnly || !WEBHOOK_SECRET) {
  if (!WEBHOOK_SECRET && !mockOnly) {
    console.log('ℹ️  No hay TELEGRAM_WEBHOOK_SECRET: se activa automáticamente el modo mock (sin llamadas a la API).\n');
  }
  runMock();
} else {
  await runLive();
}
