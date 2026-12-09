import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => readFileSync(path.join(root, relative), 'utf8');

test('el esquema persiste el modo de automatización y las notas internas', () => {
  const schema = read('apps/api/prisma/schema.prisma');
  assert.match(schema, /enum AutomationMode[\s\S]*AUTOMATIC[\s\S]*HUMAN/);
  assert.match(schema, /automationMode\s+AutomationMode\s+@default\(AUTOMATIC\)/);
  assert.match(schema, /model Note \{/);
  assert.match(schema, /providerMessageId/);
});

test('el cuerpo crudo se lee con la misma clave con la que se guarda (bug HMAC corregido)', () => {
  const { storeRawBody, getRawBody } = require('../apps/api/dist/apps/api/src/http/raw-body.js');
  const request = { raw: {} };
  storeRawBody(request, '{"event":"message.created"}');
  assert.equal(getRawBody({ raw: request.raw }), '{"event":"message.created"}');
  assert.equal(getRawBody(request), '{"event":"message.created"}');
});

test('el contrato JSON enviado a n8n usa los nombres acordados', () => {
  const { buildN8nMessageCreatedPayload, n8nDeliveryId } = require('../apps/api/dist/apps/api/src/jobs/n8n.js');
  const payload = buildN8nMessageCreatedPayload({
    contactId: 'contact_example',
    conversationId: 'conversation_example',
    messageId: 'message_example',
    channel: 'TELEGRAM',
    automationMode: 'AUTOMATIC',
    content: 'Hola, quisiera una cotización',
    createdAt: new Date('2026-12-03T21:00:00Z'),
  });
  assert.equal(payload.event, 'message.created');
  assert.equal(payload.contact_id, 'contact_example');
  assert.equal(payload.conversation_id, 'conversation_example');
  assert.equal(payload.message_id, 'message_example');
  assert.equal(payload.channel, 'telegram');
  assert.equal(payload.direction, 'incoming');
  assert.equal(payload.automation_mode, 'automatic');
  assert.equal(payload.content, 'Hola, quisiera una cotización');
  assert.equal(payload.created_at, '2026-12-03T21:00:00.000Z');
  assert.equal(payload.delivery_id, n8nDeliveryId('message_example'));
});

test('el webhook hacia n8n sólo se dispara desde mensajes entrantes', () => {
  const ingest = read('apps/api/src/channels/ingest.ts');
  assert.match(ingest, /notifyN8nMessageCreated\(\{/);
  assert.match(ingest, /automationMode: updated\.automationMode/);
  const conversations = read('apps/api/src/routes/conversations.ts');
  assert.doesNotMatch(conversations, /notifyN8nMessageCreated/);
});

test('el callback de n8n comprueba modo humano, idempotencia y delivery real', () => {
  const route = read('apps/api/src/routes/n8n.ts');
  assert.match(route, /automationMode === 'HUMAN'/);
  assert.match(route, /AUTOMATION_MODE_HUMAN/);
  assert.match(route, /idempotencyKey: key/);
  assert.match(route, /delivery\.event !== 'n8n\.message\.created'/);
  assert.match(route, /x-nexo-signature/);
  assert.match(route, /x-nexo-api-key/);
});

test('las automatizaciones releen el modo desde la base de datos', () => {
  const automations = read('apps/api/src/domain/automations.ts');
  assert.match(automations, /findUnique\(\{[\s\S]*select: \{ automationMode: true \}/);
  assert.match(automations, /current\.automationMode === 'HUMAN'/);
});

test('el workflow de n8n es importable y filtra conversaciones humanas', () => {
  const workflow = JSON.parse(read('n8n-crm-integration.json'));
  assert.equal(workflow.nodes.length, 4);
  assert.deepEqual(
    workflow.nodes.map((node) => node.type),
    ['n8n-nodes-base.webhook', 'n8n-nodes-base.if', 'n8n-nodes-base.set', 'n8n-nodes-base.httpRequest'],
  );
  const json = JSON.stringify(workflow.nodes[1].parameters);
  assert.match(json, /message\.created/);
  assert.match(json, /incoming/);
  assert.match(json, /automation_mode/);
  assert.match(json, /human/);
});

test('el frontend no usa mocks salvo activación explícita', () => {
  const api = read('apps/web/src/lib/api.ts');
  assert.match(api, /NEXT_PUBLIC_DEMO_MODE/);
  assert.match(api, /function demo<T>/);
  assert.match(api, /if \(!DEMO_MODE\) throw new ApiError/);
});

test('el módulo de propiedades existe en esquema, API y migración', () => {
  const schema = read('apps/api/prisma/schema.prisma');
  assert.match(schema, /enum PropertyOperation \{[\s\S]*SALE[\s\S]*RENT/);
  assert.match(schema, /enum PropertyStatus \{[\s\S]*AVAILABLE[\s\S]*SOLD[\s\S]*RENTED/);
  assert.match(schema, /model Property \{[\s\S]*propertyType String/);
  assert.match(schema, /price\s+Float/);
  const routes = read('apps/api/src/routes/properties.ts');
  assert.match(routes, /app\.get\('\/properties'/);
  assert.match(routes, /app\.post\('\/properties'/);
  assert.match(routes, /confirm=true/);
  const index = read('apps/api/src/routes/index.ts');
  assert.match(index, /propertyRoutes/);
  const migration = read('apps/api/prisma/migrations/20261209120000_property_module/migration.sql');
  assert.match(migration, /CREATE TABLE "Property"/);
});

test('la rebranding inmobiliaria es visible y el fondo oscuro es el defecto', () => {
  const login = read('apps/web/src/app/login/page.tsx');
  assert.match(login, /Inmobiliaria Segoviano/);
  assert.doesNotMatch(login, /Entrar a Nexo Inbox/);
  const layout = read('apps/web/src/app/layout.tsx');
  assert.match(layout, /className="dark"/);
  const theme = read('apps/web/src/lib/theme.tsx');
  assert.match(theme, /useState<Theme>\('dark'\)/);
  const page = read('apps/web/src/app/(app)/propiedades/page.tsx');
  assert.match(page, /Nueva propiedad/);
  assert.match(page, /Alquiler/);
});
