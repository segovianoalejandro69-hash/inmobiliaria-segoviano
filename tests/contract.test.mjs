import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const contract = await readFile(resolve(root, 'CONTRATO.md'), 'utf8');
const envExample = await readFile(resolve(root, '.env.example'), 'utf8');

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function assertEndpoint(method, path) {
  const pattern = new RegExp(`\\b${method}\\s+${escapeRegExp(path)}(?=\\s|$)`, 'm');
  assert.match(contract, pattern, `Falta el endpoint ${method} ${path} en CONTRATO.md`);
}

function assertEnvVar(name) {
  assert.match(contract, new RegExp(`\\b${escapeRegExp(name)}\\b`), `Falta ${name} en CONTRATO.md`);
  assert.match(envExample, new RegExp(`^\\s*${escapeRegExp(name)}\\s*=`, 'm'), `Falta ${name} en .env.example`);
}

test('CONTRATO.md declara los endpoints públicos del widget', () => {
  assertEndpoint('GET', '/public/widget/config/:widgetId');
  assertEndpoint('POST', '/public/widget/conversations');
  assertEndpoint('POST', '/public/widget/messages');
  assert.match(contract, /sin autenticación de agente/i, 'Los endpoints públicos deben ser sin autenticación de agente');
});

test('CONTRATO.md declara los endpoints base de conversaciones y autenticación', () => {
  const endpoints = [
    ['POST', '/auth/login'],
    ['POST', '/auth/register'],
    ['GET', '/auth/me'],
    ['GET', '/conversations'],
    ['GET', '/conversations/:id'],
    ['PATCH', '/conversations/:id'],
    ['POST', '/conversations/:id/messages'],
    ['GET', '/contacts'],
    ['GET', '/inboxes'],
    ['GET', '/integrations'],
    ['GET', '/reports/overview'],
    ['POST', '/csat'],
    ['GET', '/health'],
  ];
  for (const [method, path] of endpoints) assertEndpoint(method, path);
});

test('CONTRATO.md documenta los eventos y el namespace de Socket.io', () => {
  assert.match(contract, /Namespace:\s*`?\/inbox`?/);
  for (const event of ['conversation:new', 'message:new', 'typing', 'conversation:open']) {
    assert.ok(contract.includes(event), `Falta el evento ${event}`);
  }
});

test('CONTRATO.md y .env.example contienen las variables críticas', () => {
  const names = [
    'DATABASE_URL',
    'REDIS_URL',
    'JWT_SECRET',
    'PORT',
    'CORS_ORIGIN',
    'AI_PROVIDER',
    'AI_MODEL',
    'OPENAI_API_KEY',
    'WHATSAPP_ACCESS_TOKEN',
    'TELEGRAM_BOT_TOKEN',
    'EMAIL_SMTP_HOST',
    'TWILIO_ACCOUNT_SID',
    'SLACK_WEBHOOK_URL',
    'NEXT_PUBLIC_API_URL',
    'NEXT_PUBLIC_SOCKET_URL',
    'NEXT_PUBLIC_WIDGET_ID',
  ];
  for (const name of names) assertEnvVar(name);
});

test('CONTRATO.md fija la identidad y la base de la API', () => {
  assert.match(contract, /Inmobiliaria Segoviano/);
  assert.match(contract, /nexo-inbox/);
  assert.match(contract, /base `\/api\/v1`/);
  assert.match(contract, /Un solo inbox|UN SOLO INBOX/i);
});
