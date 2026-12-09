#!/usr/bin/env node
'use strict';

/**
 * Nexo Inbox — verificación de variables de entorno.
 *
 * Uso:
 *   node scripts/check-env.cjs           -> variables críticas + grupos configurados
 *   node scripts/check-env.cjs --strict  -> exige también entorno de producción y todos los canales
 *
 * Seguridad: SOLO imprime el nombre de la variable y OK/FALTA. Nunca imprime valores,
 * ni siquiera parcialmente. No contacta servicios externos. Sin dependencias.
 *
 * Código de salida: 0 = sin FALTA; 1 = hay al menos una FALTA.
 */

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const STRICT = process.argv.slice(2).includes('--strict');

/** Placeholders típicos de ejemplo: se tratan como FALTA aunque tengan longitud suficiente. */
const PLACEHOLDER = /cambia|changeme|placeholder|ejemplo|example|<[^>]+>|\*{3,}|x{4,}|replace[ _-]?me|nexo-dev-secret|tu[ _-]?token/i;

/** Lee .env de la raíz sin expansiones. process.env tiene prioridad (dotenv-like). */
function readEnvFile() {
  const values = {};
  let content;
  try {
    content = fs.readFileSync(path.join(ROOT, '.env'), 'utf8');
  } catch (error) {
    if (error && error.code === 'ENOENT') return values;
    return values; // degradación limpia: archivo ilegible = sin valores
  }
  for (const line of content.split(/\r?\n/)) {
    const pair = parseLine(line);
    if (pair) values[pair[0]] = pair[1];
  }
  return values;
}

function parseLine(line) {
  let text = line.trim();
  if (!text || text.startsWith('#')) return null;
  if (text.startsWith('export ')) text = text.slice(7).trim();
  const equals = text.indexOf('=');
  if (equals <= 0) return null;
  const key = text.slice(0, equals).trim();
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) return null;
  let value = text.slice(equals + 1).trim();
  const quote = value[0];
  if (quote === '"' || quote === "'") {
    const end = value.indexOf(quote, 1);
    value = end >= 1 ? value.slice(1, end) : value.slice(1);
  } else {
    const comment = value.search(/\s+#/);
    if (comment >= 0) value = value.slice(0, comment).trim();
  }
  return [key, value];
}

const fileValues = readEnvFile();
const context = {
  get(key) {
    const fromProcess = process.env[key];
    return fromProcess !== undefined ? fromProcess : (fileValues[key] || '');
  },
};

/** Todos los validadores devuelven boolean: jamás devuelven ni registran el valor. */
function present(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function clean(value) {
  return present(value) && !PLACEHOLDER.test(value);
}

function isPostgresUrl(value) {
  if (!clean(value) || !/^postgres(?:ql)?:\/\/[^:/\s]+:[^@\s]+@[^/\s]+/i.test(value)) return false;
  if (STRICT) {
    try {
      const host = new URL(value).hostname;
      if (/^(localhost|127\.0\.0\.1|\[::1\])$/i.test(host)) return false;
    } catch {
      return false;
    }
  }
  return true;
}

function isJwtSecret(value) {
  return clean(value) && value.length >= (STRICT ? 32 : 16);
}

function isRedisUrl(value) {
  return clean(value) && /^rediss?:\/\/\S+$/i.test(value);
}

function isHttpUrl(value, publicOnly = false) {
  if (!clean(value)) return false;
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    if (publicOnly && /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(url.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

function isPort(value) {
  return /^\d{2,5}$/.test(value) && Number(value) >= 1 && Number(value) <= 65535;
}

function isTelegramToken(value) {
  return clean(value) && /^\d{7,12}:[A-Za-z0-9_-]{30,}$/.test(value);
}

function isTelegramSecret(value) {
  return clean(value) && /^[A-Za-z0-9_-]{16,256}$/.test(value);
}

function isGithubToken(value) {
  return clean(value) && /^(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})$/.test(value);
}

function isTwilioSid(value) {
  return /^AC[0-9a-fA-F]{32}$/.test(value);
}

function isTwilioNumber(value) {
  return /^\+[1-9]\d{7,14}$/.test(value);
}

function isTrue(value) {
  return /^true$/i.test(value);
}

function anyPresent(keys) {
  return keys.some((key) => present(context.get(key)));
}

const WHATSAPP_ACTIVE = ['WHATSAPP_WABA_ID', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_ACCESS_TOKEN'];
const META_ACTIVE = ['META_APP_ID', 'META_PAGE_ACCESS_TOKEN', 'INSTAGRAM_ACCOUNT_ID'];
const TWILIO_ACTIVE = ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_PHONE_NUMBER'];
const EMAIL_ACTIVE = ['EMAIL_IMAP_USER', 'EMAIL_IMAP_PASSWORD', 'EMAIL_SMTP_USER', 'EMAIL_SMTP_PASSWORD', 'EMAIL_FROM'];
const VERCEL_ACTIVE = ['VERCEL_TOKEN', 'VERCEL_ORG_ID', 'VERCEL_PROJECT_ID'];

function telegramActive() {
  return (
    anyPresent(['TELEGRAM_BOT_TOKEN', 'TELEGRAM_WEBHOOK_SECRET', 'PUBLIC_WEBHOOK_URL']) ||
    isTrue(context.get('TELEGRAM_REAL'))
  );
}

/**
 * required: cuándo la variable es obligatoria.
 * Si está presente aunque sea opcional, también se valida (y puede dar FALTA).
 */
const rules = [
  // Núcleo
  { key: 'DATABASE_URL', required: () => true, valid: isPostgresUrl },
  {
    key: 'DIRECT_URL',
    required: () => STRICT || /supabase|pooler/i.test(context.get('DATABASE_URL')),
    valid: isPostgresUrl,
  },
  { key: 'JWT_SECRET', required: () => true, valid: isJwtSecret },
  { key: 'REDIS_URL', required: () => STRICT, valid: isRedisUrl },
  { key: 'CORS_ORIGIN', required: () => STRICT, valid: (value) => isHttpUrl(value) },
  { key: 'PORT', required: () => STRICT, valid: isPort },
  { key: 'API_URL', required: () => STRICT, valid: (value) => isHttpUrl(value, true) },
  { key: 'NEXT_PUBLIC_API_URL', required: () => STRICT, valid: (value) => isHttpUrl(value, true) },
  { key: 'NEXT_PUBLIC_SOCKET_URL', required: () => STRICT, valid: (value) => isHttpUrl(value, true) },

  // Telegram
  { key: 'TELEGRAM_REAL', required: () => STRICT, valid: (value) => /^(true|false)$/i.test(value) },
  { key: 'TELEGRAM_BOT_TOKEN', required: () => STRICT || telegramActive(), valid: isTelegramToken },
  { key: 'TELEGRAM_WEBHOOK_SECRET', required: () => true, valid: isTelegramSecret },
  { key: 'PUBLIC_WEBHOOK_URL', required: () => STRICT || telegramActive(), valid: (value) => isHttpUrl(value, true) },

  // WhatsApp / Meta
  { key: 'WHATSAPP_WABA_ID', required: () => STRICT || anyPresent(WHATSAPP_ACTIVE), valid: clean },
  { key: 'WHATSAPP_PHONE_NUMBER_ID', required: () => STRICT || anyPresent(WHATSAPP_ACTIVE), valid: clean },
  { key: 'WHATSAPP_ACCESS_TOKEN', required: () => STRICT || anyPresent(WHATSAPP_ACTIVE), valid: (value) => clean(value) && value.length >= 20 },
  { key: 'WHATSAPP_VERIFY_TOKEN', required: () => STRICT || anyPresent(WHATSAPP_ACTIVE), valid: (value) => clean(value) && value.length >= 8 },
  { key: 'META_APP_ID', required: () => STRICT || anyPresent(META_ACTIVE), valid: clean },
  { key: 'META_APP_SECRET', required: () => STRICT || anyPresent([...WHATSAPP_ACTIVE, ...META_ACTIVE]), valid: (value) => clean(value) && value.length >= 20 },
  { key: 'META_PAGE_ACCESS_TOKEN', required: () => STRICT || anyPresent(META_ACTIVE), valid: (value) => clean(value) && value.length >= 20 },
  { key: 'INSTAGRAM_ACCOUNT_ID', required: () => STRICT || anyPresent(META_ACTIVE), valid: clean },

  // Email
  { key: 'EMAIL_IMAP_USER', required: () => STRICT || anyPresent(EMAIL_ACTIVE), valid: clean },
  { key: 'EMAIL_IMAP_PASSWORD', required: () => STRICT || anyPresent(EMAIL_ACTIVE), valid: (value) => clean(value) && value.length >= 12 },
  { key: 'EMAIL_SMTP_USER', required: () => STRICT || anyPresent(EMAIL_ACTIVE), valid: clean },
  { key: 'EMAIL_SMTP_PASSWORD', required: () => STRICT || anyPresent(EMAIL_ACTIVE), valid: (value) => clean(value) && value.length >= 12 },
  { key: 'EMAIL_FROM', required: () => STRICT || anyPresent(EMAIL_ACTIVE), valid: (value) => clean(value) && value.includes('@') },

  // Twilio
  { key: 'TWILIO_ACCOUNT_SID', required: () => STRICT || anyPresent(TWILIO_ACTIVE), valid: isTwilioSid },
  { key: 'TWILIO_AUTH_TOKEN', required: () => STRICT || anyPresent(TWILIO_ACTIVE), valid: (value) => clean(value) && value.length >= 32 },
  { key: 'TWILIO_PHONE_NUMBER', required: () => STRICT || anyPresent(TWILIO_ACTIVE), valid: isTwilioNumber },

  // Vercel (CLI/CI) y GitHub (solo Secrets; se valida el formato si se inyecta)
  { key: 'VERCEL_TOKEN', required: () => STRICT || anyPresent(VERCEL_ACTIVE), valid: (value) => clean(value) && value.length >= 20 },
  { key: 'VERCEL_ORG_ID', required: () => STRICT || anyPresent(VERCEL_ACTIVE), valid: clean },
  { key: 'VERCEL_PROJECT_ID', required: () => STRICT || anyPresent(VERCEL_ACTIVE), valid: clean },
  { key: 'GITHUB_TOKEN', required: () => false, valid: isGithubToken },
  { key: 'SLACK_WEBHOOK_URL', required: () => false, valid: (value) => isHttpUrl(value, true) },
];

let failures = 0;
for (const rule of rules) {
  const value = context.get(rule.key);
  if (!rule.required() && !present(value)) continue; // opcional ausente: no se imprime
  const ok = rule.valid(value);
  if (!ok) failures += 1;
  console.log(`${rule.key}: ${ok ? 'OK' : 'FALTA'}`);
}

process.exitCode = failures > 0 ? 1 : 0;
