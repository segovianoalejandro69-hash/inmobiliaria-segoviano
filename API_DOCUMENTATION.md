# API REST de Nexo Inbox

Base URL: `/api/v1` · Content-Type: `application/json` · Respuestas en español.

Esta documentación describe **únicamente endpoints implementados** en `apps/api/src/routes/`. No se listan rutas planificadas.

## Autenticación

| Método | Uso |
|---|---|
| `Authorization: Bearer <JWT>` | Estándar para endpoints privados. El JWT se obtiene en `/auth/login` o `/auth/register` (vigencia 7 días, issuer `nexo-inbox`). |
| Cookie `nexo_token` (httpOnly) | Alternativa aceptada por el middleware `requireAuth`. |
| HMAC `X-Nexo-Signature: sha256=<hex>` | Sólo para `POST /integrations/n8n/reply` y webhooks configurados. Se calcula sobre el cuerpo crudo con `N8N_WEBHOOK_SECRET` / secreto del endpoint. |
| `X-Nexo-Api-Key: <secreto>` | Alternativa al HMAC en el callback de n8n (para flujos que no pueden firmar). |

Roles: `ADMIN`, `SUPERVISOR`, `AGENT`. `requireRole` siempre permite a ADMIN.

### Códigos de error habituales

| Código | Significado |
|---|---|
| 400 `VALIDATION_ERROR` | Body/query no válido (Zod). Incluye `details` con la ruta del campo. |
| 401 `UNAUTHORIZED` | Falta token, token inválido o firma incorrecta. |
| 403 `FORBIDDEN` | Rol sin permiso. |
| 404 `NOT_FOUND` | Recurso inexistente. |
| 409 `CONFLICT` / `INVALID_STATUS_TRANSITION` / `AUTOMATION_MODE_HUMAN` | Conflicto de unicidad, transición de estado no permitida o respuesta automática bloqueada por modo humano. |
| 429 `RATE_LIMITED` | Exceso de peticiones en la ventana (login 10/min, webhooks 120/min, callback n8n 60/min por IP). |
| 503 `CHANNEL_NOT_CONFIGURED` / `N8N_NOT_CONFIGURED` / `DATABASE_UNAVAILABLE` | Integración o base de datos sin configurar. |

---

## Salud y autenticación

### `GET /health`
Público. → `{ "status": "ok", "version": "0.1.0" }`

### `POST /auth/login`
Público. Body `{ "email": string, "password": string }` → `{ token, user }`. Usuario de prueba (seed): `admin@nexo.local` / `nexo1234`.

### `POST /auth/register`
Público. Body `{ "email", "password", "name" }` → `{ token, user }`.

### `GET /auth/me`
JWT. → `UserDTO`.

### `POST /auth/logout`
JWT. Cierra la cookie `nexo_token`. → `{ ok: true }`.

---

## Conversaciones (bandeja única)

### `GET /conversations`
JWT. Query: `status` (`OPEN|PENDING|RESOLVED|SNOOZED`), `channel`, `assignee` (`me` o id), `label`, `q`, `page` (1), `pageSize` (≤100).
→ `{ items: ConversationDTO[], total: number }`. `ConversationDTO` incluye `automationMode: 'AUTOMATIC'|'HUMAN'`.

### `GET /conversations/:id`
JWT. → `ConversationDTO & { messages: MessageDTO[] }` (historial ascendente).

### `PATCH /conversations/:id`
JWT. Body `{ status?, priority?, automationMode?, assigneeId?, teamId?, snoozedUntil? }` → `ConversationDTO`.
Valida la máquina de estados (`domain/conversation-state.ts`). Publica `conversation:updated` por Socket.io y registra auditoría cuando cambia el modo.

### `POST /conversations/:id/automation-mode`
JWT. Body `{ "mode": "AUTOMATIC" | "HUMAN" }` → `ConversationDTO`.
En `HUMAN` las reglas internas y n8n quedan bloqueadas; los mensajes entrantes se siguen guardando.

### `POST /conversations/:id/messages`
JWT. Body `{ "body": string (1..20000), "attachments?": [{url,mimeType,name}] }` → `MessageDTO & { delivery: { delivered, provider, detail? } }`.
Guarda el mensaje OUTBOUND y lo entrega por el canal real (Telegram `sendMessage`, WhatsApp, email SMTP, etc.). `delivered:false` indica canal sin credenciales o error; nunca se simula entrega.

### `POST /conversations/:id/labels`
JWT. Body `{ "labels": string[] }` → `ConversationDTO`. Crea etiquetas inexistentes (`connectOrCreate`).

### `POST /conversations/:id/assign`
JWT. Body `{ assigneeId?: string|null, teamId?: string|null }` → `ConversationDTO`.

### `POST /conversations/:id/resolve`
JWT. Pasa a `RESOLVED`, limpia SLA y no leídos. → `ConversationDTO`.

---

## Contactos y notas internas

### `GET /contacts`
JWT. Query `q`, `page`, `pageSize` → `{ items: ContactDTO[], total }`.

### `GET /contacts/duplicates`
JWT. Agrupa contactos por email/phone normalizados. → `{ groups: [{ key, contacts: ContactDTO[] }] }`.

### `GET /contacts/:id`
JWT. → `ContactDTO & { conversations: ConversationDTO[] }`.

### `POST /contacts`
JWT. Body `{ name?, email?, phone?, externalId?, attributes? }` → `ContactDTO` (201).

### `PATCH /contacts/:id`
JWT. Body parcial de los campos anteriores. `attributes` se fusiona. → `ContactDTO`.

### `DELETE /contacts/:id?confirm=true`
JWT. Requiere confirmación explícita (`confirm=true` o `1`). → 204. Borra en cascada conversaciones, mensajes y notas.

### `GET /contacts/:id/notes`
JWT. → `{ items: NoteDTO[] }`. Las notas nunca salen al cliente ni por webhook.

### `POST /contacts/:id/notes`
JWT. Body `{ "body": string, "conversationId?": string }` → `NoteDTO` (201).

---

## Integraciones

### `GET /inboxes`
JWT (ADMIN/SUPERVISOR). → `[{ id: 'global', name, channels: ChannelConfigDTO[] }]`.

### `GET /integrations`
JWT (ADMIN/SUPERVISOR). → `ChannelConfigDTO[]` con `configured` calculado.

### `GET /integrations/:channel`
JWT (ADMIN/SUPERVISOR). → configuración con credenciales **enmascaradas**.

### `PUT /integrations/:channel`
JWT (ADMIN/SUPERVISOR). Body `{ enabled: boolean, credentials: Record<string,string> }` → configuración enmascarada.

### `GET /integrations/:channel/test`
JWT (ADMIN/SUPERVISOR). Comprueba credenciales reales (p. ej. `getMe` de Telegram). → `{ ok, message }`.

### `GET /integrations/telegram/status`
JWT. Consulta `getWebhookInfo` a Telegram. → `{ connected, state, message, webhookUrl, expectedWebhookUrl, secretConfigured, pendingUpdateCount, lastError, verifiedAt }`. **Nunca devuelve el token.**

### `GET /integrations/n8n/status`
JWT. → `{ configured, webhookUrl, callbackPath, lastDelivery }`. Sin secretos.

### `POST /integrations/n8n/reply`
**Sin JWT**: autenticación con `X-Nexo-Signature` (HMAC del body) o `X-Nexo-Api-Key`, usando `N8N_WEBHOOK_SECRET`.
Body:
```json
{
  "delivery_id": "n8n:<message_id>",
  "conversation_id": "<id>",
  "body": "Hola, hemos recibido tu mensaje..."
}
```
Proceso: valida que `delivery_id` corresponda a un evento `n8n.message.created` entregado y a esa conversación → relee la conversación en BD → rechaza si `automationMode === 'HUMAN'` (409) o si está resuelta (409) → crea un mensaje `BOT` OUTBOUND con idempotencia → entrega por el canal → registra `AuditLog`. **No vuelve a disparar n8n** (sin ciclos).
→ `{ ok, duplicate, message, delivery }`.

---

## Webhooks entrantes

### `GET|POST /webhooks/:channel`
Público pero **siempre verificado**: cabecera `X-Telegram-Bot-Api-Secret-Token` (Telegram), firma `X-Hub-Signature-256` (Meta/WhatsApp/Instagram/Messenger), HMAC configurado (web/email/API) o firma de Twilio.
El adaptador `receive()` normaliza el payload y `ingestInbound()` hace idempotencia por `externalId` + `idempotencyKey`.
→ `{ ok: true, processed: number, channel }`. Rechazos: 401.

---

## Catálogos, equipos, agentes, informes

### `GET /labels` · `POST /labels`
JWT · JWT (ADMIN/SUPERVISOR). → `LabelDTO[]` · `LabelDTO` (201).

### `GET /macros` · `POST /macros`
JWT. → `MacroDTO[]` · `MacroDTO` (201).

### `GET /automations` · `POST /automations` · `PATCH /automations/:id`
JWT · JWT (ADMIN/SUPERVISOR) para escrituras. `PATCH` body `{ enabled: boolean }`.

### `GET /teams` · `POST /teams`
JWT · JWT (ADMIN/SUPERVISOR). → `{ id, name, description, createdAt, memberCount, conversationCount }`.

### `GET /users`
JWT. → agentes activos `{ id, name, email, role }` (sin hashes).

### `GET /reports/overview`
JWT. Todas las cifras desde PostgreSQL:
```json
{
  "total": 0, "contactCount": 0, "open": 0, "pending": 0, "resolved": 0,
  "newLeads": 0, "messagesReceived": 0,
  "avgFirstResponseMins": 0, "avgResolutionMins": 0,
  "byChannel": [{ "channel": "TELEGRAM", "count": 0, "resolved": 0 }],
  "byAgent": [{ "agentId": "...", "name": "...", "resolved": 0, "avgResponseMins": 0 }],
  "activity": [{ "id": "...", "type": "message", "label": "...", "at": "..." }],
  "csat": 0, "csatCount": 0
}
```

### `POST /csat`
Body `{ conversationId, rating, comment? }` → encuesta guardada.

### `GET /ai/status` · `POST /ai/copilot` · `POST /ai/answer` · `GET /ai/search` · `POST /ai/handoff` · `POST /ai/index`
JWT (`/ai/index` ADMIN/SUPERVISOR). Copiloto y RAG sobre artículos de ayuda. Sin proveedor configurado devuelve estado/sugerencias, no respuestas falsas.

### `GET /help/articles` · `POST /help/articles`
JWT para escritura (ADMIN/SUPERVISOR).

### `GET /webhook-endpoints` · `POST /webhook-endpoints`
JWT (ADMIN). El `secret` siempre se devuelve enmascarado.

### `GET /audit-logs`
JWT. Query `page`, `take` (≤100). → registros de auditoría.

---

## Widget web (público, sin JWT de agente)

### `GET /public/widget/config/:widgetId`
→ `{ enabled, title, subtitle, color, greeting }`.

### `POST /public/widget/conversations`
Body `{ name?, email?, message, attributes? }` → `{ conversationId, message }`.

### `POST /public/widget/messages`
Body `{ conversationId, message }` → `MessageDTO`.

---

## Contrato del puente n8n (CRM → n8n)

El CRM envía este JSON al webhook configurado en `N8N_WEBHOOK_URL`, firmado con `X-Nexo-Signature`, `X-Nexo-Event`, `X-Nexo-Delivery` y `X-Nexo-Timestamp`:

```json
{
  "event": "message.created",
  "contact_id": "<id>",
  "conversation_id": "<id>",
  "message_id": "<id>",
  "channel": "telegram",
  "direction": "incoming",
  "automation_mode": "automatic",
  "content": "Hola, quisiera una cotización",
  "created_at": "2026-12-03T21:00:00.000Z",
  "delivery_id": "n8n:<message_id>"
}
```

Sólo se envía para mensajes **entrantes**. n8n debe devolver `delivery_id` en `POST /integrations/n8n/reply`. El workflow importable está en `n8n-crm-integration.json`.
