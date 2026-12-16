# Contrato del proyecto — Inmobiliaria Segoviano

Todos los subagentes DEBEN leer y respetar este archivo. Es la fuente de verdad para nombres, rutas, tipos y endpoints.

## Identidad
- **Nombre del producto:** Inmobiliaria Segoviano
- **Package scope:** `nexo-inbox` (identificador interno heredado de la plantilla; no es visible para el usuario)
- **Descripción:** CRM conversacional propio para venta y alquiler de propiedades (compradores, vendedores e inquilinos), de un solo inbox unificado, inspirado en la categoría de herramientas de soporte omnicanal **sin copiar código ni diseño de Chatwoot**. Implementación original basada en la plantilla CRM desarrollada en el diplomado de Top Learning.
- **Idioma de la UI y documentación:** español.
- **Licencia:** MIT (propia). No incluir código de terceros copiado.

## Estructura de carpetas (no salirte de tu área asignada)
```
/
├── apps/
│   ├── web/       -> Subagente DISEÑO (frontend Next.js)
│   ├── api/       -> Subagente BACKEND (Node + Fastify + TypeScript + Prisma)
│   └── widget/    -> Subagente WIDGET (JS embebible del chat web)
├── packages/shared/ -> Subagente BACKEND (tipos TS compartidos)
├── docs/          -> Subagente INVESTIGACIÓN (documentación; salvo DESIGN.md, que es del DISEÑO)
├── scripts/       -> (root, gestionado por el orquestador)
├── CONTRATO.md    -> este archivo (root)
├── README.md      -> root
├── docker-compose.yml
├── vercel.json
├── .env.example
└── .gitignore
```

## Decisiones de producto
1. **UN SOLO INBOX.** No existe multi-inbox. Todas las conversaciones de todos los canales se muestran en una única lista. El canal es un atributo de la conversación (`channel`), no una bandeja separada.
2. **Canales como conexiones.** Cada canal (web, email, WhatsApp, Telegram, Instagram/Messenger, voz/Twilio, API) es una *conexión configurable* con sus propios IDs/credenciales. Deben poder configurarse desde la UI (`/config/integraciones`) y desde variables de entorno.
3. **Si no hay credenciales:** el adaptador debe degradar limpiamente (estado `sin_configurar`, log claro), **nunca** romper el arranque ni simular mensajes falsos. Pero la lógica real de envío/recepción debe estar implementada.
4. **Vercel-ready:** el frontend debe ser un Next.js estándar sin custom server. El backend debe poder migrarse a serverless (documentar la ruta). `vercel.json` apunta a `apps/web`.

## Tipos compartidos (exportar desde `packages/shared`)
```ts
export type Role = 'ADMIN' | 'SUPERVISOR' | 'AGENT';
export type Channel = 'WEB' | 'EMAIL' | 'WHATSAPP' | 'TELEGRAM' | 'INSTAGRAM' | 'MESSENGER' | 'VOICE' | 'API';
export type ConversationStatus = 'OPEN' | 'PENDING' | 'RESOLVED' | 'SNOOZED';
export type ConversationIntent = 'SALES' | 'SUPPORT' | 'COMPLAINT' | 'HUMAN_REQUEST' | 'OTHER';
export type Priority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
export type SenderType = 'CONTACT' | 'AGENT' | 'BOT' | 'SYSTEM';

export interface ContactDTO {
  id: string; name?: string; email?: string; phone?: string;
  externalId?: string; attributes: Record<string, unknown>;
  createdAt: string; lastSeenAt?: string;
}
export interface MessageDTO {
  id: string; conversationId: string; senderType: SenderType; senderId?: string;
  direction: 'INBOUND' | 'OUTBOUND'; body: string; contentType: 'TEXT'|'ATTACHMENT'|'VOICE_NOTE'|'EVENT';
  attachments?: Array<{ url: string; mimeType: string; name: string }>;
  externalId?: string; createdAt: string;
}
export interface ConversationDTO {
  id: string; contactId: string; contact: ContactDTO; channel: Channel;
  status: ConversationStatus; priority: Priority;
  automationMode: 'AUTOMATIC' | 'HUMAN'; intent: ConversationIntent | null;
  assigneeId?: string | null; teamId?: string | null;
  labels: string[]; unreadCount: number; lastMessage?: MessageDTO;
  lastActivityAt: string; createdAt: string; snoozedUntil?: string | null;
  slaDueAt?: string | null;
}
export interface ChannelConfigDTO {
  id: Channel; name: string; description: string;
  enabled: boolean; configured: boolean; icon: string;
  webhookPath: string; envKeys: string[]; docsUrl: string;
}
```

## API REST (base `/api/v1`) — contrato de endpoints
```
POST   /auth/login                 -> { email, password } => { token, user }
POST   /auth/register              -> { email, password, name } => { token, user }
GET    /auth/me                    -> UserDTO

GET    /conversations              -> { items: ConversationDTO[], total: number } (query: status, channel, assignee, label, q, page)
GET    /conversations/:id          -> ConversationDTO + { messages: MessageDTO[] }
PATCH  /conversations/:id          -> { status?, priority?, assigneeId?, teamId?, snoozedUntil? }
POST   /conversations/:id/messages -> { body, attachments? } => MessageDTO   (envía también por el canal correspondiente)
POST   /conversations/:id/labels   -> { labels: string[] }
POST   /conversations/:id/assign   -> { assigneeId?: string|null, teamId?: string|null }
POST   /conversations/:id/resolve  -> {}

GET    /contacts                   -> { items: ContactDTO[], total: number }
GET    /contacts/:id               -> ContactDTO + { conversations }
POST   /contacts                   -> ContactDTO
PATCH  /contacts/:id               -> ContactDTO

GET    /inboxes                    -> [{ id: 'global', name: 'Bandeja única', channels: ChannelConfigDTO[] }]
GET    /integrations               -> ChannelConfigDTO[]
PUT    /integrations/:channel      -> { enabled: boolean, credentials: Record<string,string> } => ChannelConfigDTO
GET    /integrations/:channel/test -> { ok: boolean, message: string }

GET    /labels                     -> LabelDTO[]
POST   /labels                     -> LabelDTO
GET    /macros                     -> MacroDTO[]
POST   /macros                     -> MacroDTO
GET    /automations                -> AutomationDTO[]
POST   /automations                -> AutomationDTO

GET    /reports/overview           -> { total, open, resolved, avgFirstResponseMins, avgResolutionMins, byChannel, byAgent, csat }
POST   /csat                       -> { conversationId, rating, comment? }

POST   /webhooks/:channel          -> receptor de webhooks (verifica firma/token según canal)

# Endpoints públicos usados por el widget web (sin autenticación de agente)
GET    /public/widget/config/:widgetId -> { enabled, title, subtitle, color, greeting }
POST   /public/widget/conversations    -> { name?, email?, message, attributes? } => { conversationId, message }
POST   /public/widget/messages         -> { conversationId, message } => MessageDTO

GET    /health                     -> { status: 'ok', version: string }
```

## Realtime (Socket.io)
- Namespace: `/inbox`
- Eventos servidor -> cliente: `conversation:new`, `conversation:updated`, `message:new`, `typing`, `presence:update`, `integration:updated`
- Eventos cliente -> servidor: `conversation:open`, `typing:start`, `typing:stop`
- Salas: `inbox:global`, `conversation:<id>`

## Variables de entorno (nombres obligatorios, ver `.env.example`)
```
DATABASE_URL, REDIS_URL, JWT_SECRET, PORT, CORS_ORIGIN
OPENAI_API_KEY, AI_PROVIDER (openai|local|none), AI_MODEL
WHATSAPP_WABA_ID, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN, WHATSAPP_VERIFY_TOKEN
META_APP_ID, META_APP_SECRET, META_PAGE_ACCESS_TOKEN, INSTAGRAM_ACCOUNT_ID
TELEGRAM_BOT_TOKEN
EMAIL_IMAP_HOST, EMAIL_IMAP_PORT, EMAIL_IMAP_USER, EMAIL_IMAP_PASSWORD, EMAIL_IMAP_TLS
EMAIL_SMTP_HOST, EMAIL_SMTP_PORT, EMAIL_SMTP_USER, EMAIL_SMTP_PASSWORD, EMAIL_FROM
TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER
SLACK_WEBHOOK_URL
NEXT_PUBLIC_API_URL, NEXT_PUBLIC_SOCKET_URL, NEXT_PUBLIC_WIDGET_ID
```

## Ampliaciones implementadas (P0/P1) — fuente de verdad

Estos endpoints y campos ya existen en código y deben conservarse:

```
POST   /conversations/:id/automation-mode -> { mode: 'AUTOMATIC' | 'HUMAN' }
GET    /contacts/duplicates               -> { groups: [{ key, contacts }] }
GET    /contacts/:id/notes                -> { items: NoteDTO[] }
POST   /contacts/:id/notes                -> { body, conversationId? } => NoteDTO
DELETE /contacts/:id?confirm=true         -> 204
GET    /users                             -> agentes activos (sin passwordHash)
GET    /teams · POST /teams               -> equipos persistidos
PATCH  /automations/:id                   -> { enabled } => AutomationDTO
GET    /integrations/telegram/status      -> estado REAL (getWebhookInfo), sin token
GET    /integrations/n8n/status           -> configuración y último evento, sin secretos
POST   /integrations/n8n/reply            -> HMAC X-Nexo-Signature o X-Nexo-Api-Key
```

- `Conversation.automationMode` (`AUTOMATIC` / `HUMAN`) es obligatorio en el DTO. `HUMAN` bloquea reglas internas y respuestas de n8n; se comprueba en base de datos justo antes de responder.
- `Conversation.intent` (`SALES` | `SUPPORT` | `COMPLAINT` | `HUMAN_REQUEST` | `OTHER` | `null`) clasifica el último mensaje entrante nuevo (IA free si está configurada, si no palabras clave), añade la etiqueta `intent-*` conservando las existentes y, si es `HUMAN_REQUEST`, añade `requiere-humano`, pasa a `HUMAN` y registra `AUTOMATION_MODE_CHANGED` en AuditLog (igual que los cambios manuales por PATCH o `POST /conversations/:id/automation-mode`). Mensajes duplicados no se reclasifican.
- Contrato CRM → n8n: `message.created` con `contact_id`, `conversation_id`, `message_id`, `channel`, `direction:'incoming'`, `automation_mode`, `content`, `created_at` y `delivery_id`. Sólo mensajes entrantes lo disparan.
- n8n → CRM devuelve `delivery_id` + `conversation_id` + `body`; el servidor valida idempotencia, evita ciclos y respeta modo humano (409 `AUTOMATION_MODE_HUMAN`).
- Notas internas: modelo `Note`, nunca enviadas al contacto ni publicadas por webhook.
- El frontend NO usa mocks por defecto: `NEXT_PUBLIC_DEMO_MODE=true` es la única forma de activarlos.
- Dashboard (`/dashboard`) e informes usan `/reports/overview`; el módulo de mercancía se movió a `/mercancia` y es local, no CRM.

## Reglas de código
- TypeScript estricto. Sin `any` salvo casos justificados con comentario.
- Nada de código copiado de Chatwoot. Nombres propios, estructura propia.
- Los secretos nunca se devuelven en las respuestas de la API (solo máscara tipo `****abcd`).
- Webhooks entrantes: verificar siempre (HMAC SHA-256 / token de verificación) antes de procesar.
- Idempotencia: guardar `externalId` con índice único; los reintentos no duplican mensajes.
- Cada subagente crea su propio `README.md` dentro de su carpeta explicando cómo arrancar su parte.
