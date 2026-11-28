import test from 'node:test';
import assert from 'node:assert/strict';

// Utilidades puras: el módulo es TypeScript con tipos borrables, importable
// directamente por Node >= 22.6 (type stripping; por defecto en Node 24).
import {
  DEFAULT_CONFIG,
  buildApiUrl,
  buildConversationPayload,
  buildMessagePayload,
  dedupeMessages,
  describeError,
  formatDayLabel,
  formatTime,
  isMessageLike,
  normalizeApiUrl,
  normalizeColor,
  normalizePosition,
  parseBooleanAttribute,
  parseWidgetAttributes,
  sanitizeText,
  sortMessages,
  storageKey,
  toIncomingMessage,
} from '../apps/widget/src/utils.ts';

const message = (id, createdAt, body = 'hola') => ({
  id,
  conversationId: 'conv-1',
  body,
  senderType: 'CONTACT',
  createdAt,
});

test('formatTime devuelve 24 horas por defecto', () => {
  assert.equal(formatTime('2026-01-15T14:05:00'), '14:05');
  assert.equal(formatTime('2026-01-15T09:07:00'), '09:07');
  assert.equal(formatTime('2026-01-15T00:00:00'), '00:00');
});

test('formatTime respeta el formato de 12 horas', () => {
  assert.equal(formatTime('2026-01-15T14:05:00', '12h'), '02:05 p. m.');
  assert.equal(formatTime('2026-01-15T00:05:00', '12h'), '12:05 a. m.');
  assert.equal(formatTime('2026-01-15T12:30:00', '12h'), '12:30 p. m.');
});

test('formatTime devuelve cadena vacía con fechas inválidas', () => {
  assert.equal(formatTime('no-es-una-fecha'), '');
  assert.equal(formatTime(''), '');
});

test('formatDayLabel usa Hoy, Ayer y fecha absoluta', () => {
  const now = new Date(2026, 0, 15, 12, 0, 0);
  assert.equal(formatDayLabel('2026-01-15T09:00:00', now), 'Hoy');
  assert.equal(formatDayLabel('2026-01-14T23:30:00', now), 'Ayer');
  assert.equal(formatDayLabel('2025-12-31T10:00:00', now), '31/12/2025');
  assert.equal(formatDayLabel('fecha-mala', now), '');
});

test('sanitizeText normaliza saltos, caracteres de control y longitud', () => {
  assert.equal(sanitizeText('  hola\rmundo  '), 'hola\nmundo');
  assert.equal(sanitizeText('a\u0000b\u0007c'), 'abc');
  assert.equal(sanitizeText('x'.repeat(2100)).length, 2000);
  assert.equal(sanitizeText(undefined), '');
});

test('buildConversationPayload omite campos vacíos y conserva atributos', () => {
  const payload = buildConversationPayload({
    name: '  Ana  ',
    email: '',
    message: '  ¿Hola?\r\nNecesito ayuda  ',
    attributes: { plan: 'pro' },
  });
  assert.deepEqual(payload, {
    name: 'Ana',
    message: '¿Hola?\nNecesito ayuda',
    attributes: { plan: 'pro' },
  });
  assert.equal('email' in payload, false);
});

test('buildConversationPayload siempre incluye un mensaje saneado', () => {
  assert.deepEqual(buildConversationPayload({ message: '   ' }), { message: '' });
});

test('buildMessagePayload construye el cuerpo de /public/widget/messages', () => {
  assert.deepEqual(buildMessagePayload('  conv-42  ', '  hola\r\n'), {
    conversationId: 'conv-42',
    message: 'hola',
  });
});

test('normalizeApiUrl y buildApiUrl evitan barras duplicadas', () => {
  assert.equal(normalizeApiUrl('http://localhost:3001/api/v1///'), 'http://localhost:3001/api/v1');
  assert.equal(normalizeApiUrl(undefined), '');
  assert.equal(
    buildApiUrl('http://localhost:3001/api/v1/', '/public/widget/conversations'),
    'http://localhost:3001/api/v1/public/widget/conversations',
  );
  assert.equal(buildApiUrl('', 'public/widget/messages'), '/public/widget/messages');
});

test('storageKey aísla la conversación por widgetId', () => {
  assert.equal(storageKey('nexo-default'), 'nexo-inbox:conversation:nexo-default');
  assert.equal(storageKey('otro'), 'nexo-inbox:conversation:otro');
  assert.equal(storageKey(''), `nexo-inbox:conversation:${DEFAULT_CONFIG.widgetId}`);
});

test('parseWidgetAttributes aplica defaults y normaliza los data-attributes', () => {
  const config = parseWidgetAttributes({
    'data-api-url': 'https://api.test/api/v1/',
    'data-widget-id': 'demo',
    'data-title': 'Soporte',
    'data-color': '#abc',
    'data-position': 'top-left',
    'data-greeting': 'Bienvenido',
  });
  assert.equal(config.apiUrl, 'https://api.test/api/v1');
  assert.equal(config.widgetId, 'demo');
  assert.equal(config.title, 'Soporte');
  assert.equal(config.color, '#abc');
  assert.equal(config.position, 'top-left');
  assert.equal(config.greeting, 'Bienvenido');
  assert.equal(config.socketUrl, '');
  assert.equal(config.pollUrl, '');

  const defaults = parseWidgetAttributes({});
  assert.equal(defaults.apiUrl, DEFAULT_CONFIG.apiUrl);
  assert.equal(defaults.color, DEFAULT_CONFIG.color);
  assert.equal(defaults.position, DEFAULT_CONFIG.position);
});

test('normalizeColor y normalizePosition rechazan valores inválidos', () => {
  assert.equal(normalizeColor('#1D4ED8'), '#1D4ED8');
  assert.equal(normalizeColor('url(x)'), DEFAULT_CONFIG.color);
  assert.equal(normalizeColor(undefined, '#123456'), '#123456');
  assert.equal(normalizePosition('bottom-left'), 'bottom-left');
  assert.equal(normalizePosition('centro'), DEFAULT_CONFIG.position);
});

test('parseBooleanAttribute interpreta valores comunes', () => {
  assert.equal(parseBooleanAttribute('false', true), false);
  assert.equal(parseBooleanAttribute('0', true), false);
  assert.equal(parseBooleanAttribute('true', false), true);
  assert.equal(parseBooleanAttribute(undefined, true), true);
  assert.equal(parseBooleanAttribute('quizá', true), true);
});

test('isMessageLike valida la forma mínima de MessageDTO', () => {
  assert.equal(isMessageLike(message('m1', '2026-01-15T10:00:00')), true);
  assert.equal(isMessageLike({ id: 'm1', body: 'hola' }), false);
  assert.equal(isMessageLike(null), false);
  assert.equal(isMessageLike('hola'), false);
});

test('toIncomingMessage admite MessageDTO y respuestas { message }', () => {
  assert.deepEqual(toIncomingMessage(message('m1', '2026-01-15T10:00:00')), {
    id: 'm1',
    conversationId: 'conv-1',
    body: 'hola',
    senderType: 'CONTACT',
    direction: undefined,
    createdAt: '2026-01-15T10:00:00',
  });

  const wrapped = toIncomingMessage({
    id: 'm2',
    message: 'respuesta',
    conversationId: 'conv-2',
    createdAt: '2026-01-15T10:01:00',
  });
  assert.equal(wrapped?.body, 'respuesta');
  assert.equal(wrapped?.conversationId, 'conv-2');
  assert.equal(toIncomingMessage({ id: 'm3' }), null);
});

test('dedupeMessages elimina ids repetidos conservando el primero', () => {
  const list = [
    message('a', '2026-01-15T10:00:00', 'primero'),
    message('a', '2026-01-15T10:01:00', 'duplicado'),
    message('b', '2026-01-15T10:02:00', 'segundo'),
  ];
  assert.deepEqual(dedupeMessages(list).map((item) => item.body), ['primero', 'segundo']);
});

test('sortMessages ordena por fecha sin mutar el original', () => {
  const list = [
    message('b', '2026-01-15T10:02:00'),
    message('a', '2026-01-15T10:00:00'),
    message('c', '2026-01-15T10:01:00'),
  ];
  assert.deepEqual(sortMessages(list).map((item) => item.id), ['a', 'c', 'b']);
  assert.deepEqual(list.map((item) => item.id), ['b', 'a', 'c']);
});

test('describeError da textos útiles para errores y valores desconocidos', () => {
  assert.equal(describeError(new Error('HTTP 500')), 'HTTP 500');
  assert.equal(describeError('fallo'), 'fallo');
  assert.equal(describeError(null), 'Error desconocido');
});
