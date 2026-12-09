import assert from 'node:assert/strict';
import test from 'node:test';

import {
  API_PREFIX,
  DEFAULT_API_URL,
  SECRET_HEADER,
  TELEGRAM_CHANNEL,
  WEBHOOK_PATH,
  WEBHOOK_PATH_FALLBACK,
  buildTelegramMessagePayload,
  buildWebhookHeaders,
  findTelegramIntegration,
  maskSecret,
  normaliseApiUrl,
  validateTelegramPayload,
} from './helpers.mjs';

test('buildTelegramMessagePayload crea un Update válido por defecto', () => {
  const payload = buildTelegramMessagePayload();
  const result = validateTelegramPayload(payload);

  assert.equal(result.valid, true, result.errors.join('; '));
  assert.equal(payload.update_id, 1_700_000_001);
  assert.equal(payload.message.chat.type, 'private');
  assert.equal(payload.message.from.is_bot, false);
  assert.match(payload.message.text, /Nexo Inbox/);
  assert.ok(Number.isInteger(payload.message.date) && payload.message.date > 0);
});

test('buildTelegramMessagePayload respeta los valores explícitos', () => {
  const payload = buildTelegramMessagePayload({
    updateId: 99,
    messageId: '777',
    chatId: '555555',
    fromId: '555555',
    firstName: 'Luis',
    lastName: 'García',
    username: 'luis_g',
    text: 'Mensaje personalizado',
    date: 1_700_000_123,
  });

  assert.equal(payload.update_id, 99);
  assert.equal(payload.message.message_id, '777');
  assert.equal(payload.message.chat.id, '555555');
  assert.equal(payload.message.from.id, '555555');
  assert.equal(payload.message.from.first_name, 'Luis');
  assert.equal(payload.message.from.last_name, 'García');
  assert.equal(payload.message.from.username, 'luis_g');
  assert.equal(payload.message.text, 'Mensaje personalizado');
  assert.equal(payload.message.date, 1_700_000_123);
  assert.equal(validateTelegramPayload(payload).valid, true);
});

test('fromId por defecto coincide con chatId (mismo usuario en chat privado)', () => {
  const payload = buildTelegramMessagePayload({ chatId: '88888' });
  assert.equal(payload.message.from.id, payload.message.chat.id);
});

test('validateTelegramPayload rechaza entradas que no son objetos', () => {
  for (const bad of [undefined, null, 'texto', 42, [], true]) {
    const result = validateTelegramPayload(bad);
    assert.equal(result.valid, false);
    assert.ok(result.errors.length > 0);
  }
});

test('validateTelegramPayload exige un objeto message', () => {
  const payload = buildTelegramMessagePayload();
  delete payload.message;
  const result = validateTelegramPayload(payload);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes('message debe ser un objeto')));
});

test('validateTelegramPayload detecta campos de identificador/mensaje inválidos', () => {
  const cases = [
    { field: 'update_id', value: -1, expected: 'update_id' },
    { field: 'update_id', value: '1', expected: 'update_id' },
    { field: 'message.message_id', value: 42, expected: 'message.message_id' },
    { field: 'message.text', value: '', expected: 'message.text' },
    { field: 'message.date', value: 0, expected: 'message.date' },
    { field: 'message.date', value: 1_700_000_000.5, expected: 'message.date' },
  ];

  for (const { field, value, expected } of cases) {
    const payload = buildTelegramMessagePayload();
    const segments = field.split('.');
    let target = payload;
    for (const segment of segments.slice(0, -1)) target = target[segment];
    target[segments.at(-1)] = value;

    const result = validateTelegramPayload(payload);
    assert.equal(result.valid, false, `se esperaba error para ${field}`);
    assert.ok(result.errors.some((error) => error.includes(expected)), `error ausente para ${field}`);
  }
});

test('validateTelegramPayload exige IDs en cadena (compatibilidad con el adaptador)', () => {
  const payload = buildTelegramMessagePayload();
  payload.message.chat.id = 123456789; // formato real de Telegram, no aceptado por el adaptador actual
  const result = validateTelegramPayload(payload);
  assert.equal(result.valid, false);
  assert.ok(result.errors.some((error) => error.includes('chat.id')));
});

test('validateTelegramPayload valida chat.type y los datos de from', () => {
  const payload = buildTelegramMessagePayload();
  payload.message.chat.type = 'invalido';
  payload.message.from.is_bot = true;
  delete payload.message.from.first_name;
  payload.message.from.username = 123;

  const result = validateTelegramPayload(payload);
  assert.equal(result.valid, false);
  assert.equal(result.errors.length, 4);
  assert.ok(result.errors.some((error) => error.includes('chat.type')));
  assert.ok(result.errors.some((error) => error.includes('is_bot')));
  assert.ok(result.errors.some((error) => error.includes('first_name')));
  assert.ok(result.errors.some((error) => error.includes('username')));
});

test('buildWebhookHeaders incluye la cabecera secreta de Telegram y JSON', () => {
  const secret = 'secreto-de-prueba-local';
  const headers = buildWebhookHeaders(secret);

  assert.deepEqual(headers, {
    'Content-Type': 'application/json',
    [SECRET_HEADER]: secret,
  });
  assert.ok(Object.hasOwn(headers, SECRET_HEADER.toLowerCase()));
});

test('buildWebhookHeaders rechaza secretos vacíos', () => {
  for (const bad of [undefined, null, '', '   ', 123]) {
    assert.throws(() => buildWebhookHeaders(bad), TypeError);
  }
});

test('maskSecret nunca devuelve el secreto completo', () => {
  const secret = 'super-secreto-largo-1234';
  const masked = maskSecret(secret);

  assert.notEqual(masked, secret);
  assert.ok(!masked.includes(secret));
  assert.match(masked, /^\*\*\*\*1234$/);
  assert.equal(maskSecret(''), '(vacío)');
  assert.equal(maskSecret('abc'), '****');
});

test('normaliseApiUrl acepta la URL base o la terminada en /api/v1', () => {
  assert.equal(normaliseApiUrl('http://localhost:3001'), DEFAULT_API_URL);
  assert.equal(normaliseApiUrl('http://localhost:3001/'), DEFAULT_API_URL);
  assert.equal(normaliseApiUrl(`http://localhost:3001${API_PREFIX}`), DEFAULT_API_URL);
  assert.equal(normaliseApiUrl(`http://localhost:3001${API_PREFIX}/`), DEFAULT_API_URL);
  assert.equal(normaliseApiUrl('  '), DEFAULT_API_URL);
  assert.equal(normaliseApiUrl('http://ejemplo.test:9000'), 'http://ejemplo.test:9000');
});

test('findTelegramIntegration tolera mayúsculas/minúsculas y respuestas inesperadas', () => {
  const integration = { id: TELEGRAM_CHANNEL, configured: true, enabled: true };

  assert.equal(findTelegramIntegration([integration]), integration);
  assert.equal(findTelegramIntegration([{ ...integration, id: 'telegram' }])?.id.toUpperCase(), TELEGRAM_CHANNEL);
  assert.equal(findTelegramIntegration([{ id: 'WHATSAPP' }]), null);
  assert.equal(findTelegramIntegration(null), null);
  assert.equal(findTelegramIntegration({}), null);
});

test('las rutas del webhook siguen la convención de /api/v1', () => {
  assert.equal(WEBHOOK_PATH, '/api/v1/webhooks/telegram');
  assert.equal(WEBHOOK_PATH_FALLBACK, '/api/v1/webhooks/TELEGRAM');
  assert.ok(WEBHOOK_PATH.startsWith(API_PREFIX));
  assert.ok(WEBHOOK_PATH_FALLBACK.startsWith(API_PREFIX));
});
