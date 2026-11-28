# Arquitectura técnica de Nexo Inbox

Este documento describe la arquitectura **real objetivo** del proyecto, derivada de `CONTRATO.md`. Es una implementación original; no se copia código ni estructura de otras soluciones de CRM.

## 1. Principios rectores

| Principio | Consecuencia concreta |
| --- | --- |
| Un solo inbox | No existe el recurso `inboxId` en el modelo de datos. `GET /inboxes` devuelve siempre `[{ id: 'global', ... }]`. `channel` es un atributo de la conversación. |
| Canales como conexiones | Una tabla `ChannelConnection` guarda credenciales cifradas + `enabled`. Las variables de entorno son el valor inicial; la BD manda cuando existe conexión configurada. |
| Adaptadores normalizados | Cada proveedor se aísla en un adaptador que traduce a `ContactDTO` / `MessageDTO` / `ConversationDTO`. El núcleo nunca conoce `wamid`, `PSID`, `Update` ni TwiML. |
| Degradación limpia | Adaptador sin credenciales → `sin_configurar`. El arranque del API y del resto de canales no se ve afectado. |
| Verificación y idempotencia | Firma/token verificados antes de procesar; `externalId` con índice único; reintentos sin duplicados. |
| Outbox | Ningún efecto externo (mensaje, webhook saliente, email) se hace de forma sincrónica y no registrada. |
| Vercel-ready | El frontend es Next.js estándar (sin custom server). El backend puede migrarse a Functions siguiendo `VERCEL.md`. |

## 2. Vista general

```mermaid
flowchart TB
  subgraph Clientes
    W[Next.js /apps/web]
    WD[Widget embebible /apps/widget]
    AG[Agente / Supervisor]
  end

  subgraph Proveedores
    WA[WhatsApp Cloud API]
    IG[Instagram / Messenger]
    TG[Telegram Bot API]
    EM[IMAP / SMTP]
    TW[Twilio Voice / SMS]
    GP[Canal API genérico]
  end

  subgraph Nexo["Nexo Inbox — API /apps/api"]
    F[Fastify + TypeScript]
    AUTH[JWT auth / RBAC]
    AD[Adaptadores de canal]
    CORE[Servicios de dominio<br/>conversaciones, contactos, SLA]
    STATE[Máquina de estados]
    BUS[Bus de eventos interno]
    OB[Outbox + worker de entrega]
    IA[RAG / copiloto IA]
    SIO[Socket.io /inbox]
  end

  subgraph Datos
    PG[(Postgres + Prisma<br/>pgvector)]
    RD[(Redis / BullMQ<br/>colas + pub/sub)]
    OBJ[(Almacenamiento de adjuntos)]
  end

  W -->|REST /api/v1| F
  WD -->|/public/widget/*| F
  AG --> W
  W <-->|WS /inbox| SIO
  WD <-->|WS opcional| SIO

  WA -->|webhooks| F
  IG -->|webhooks| F
  TG -->|webhooks| F
  TW -->|webhooks| F
  GP -->|webhooks| F
  EM -->|IDLE worker| F

  F --> AUTH --> CORE
  F --> AD
  AD --> CORE
  CORE --> STATE
  CORE --> BUS
  BUS --> SIO
  BUS --> OB
  OB --> RD
  OB -->|envíos| AD
  AD --> WA & IG & TG & EM & TW & GP
  CORE --> PG
  CORE --> OBJ
  IA --> PG
  IA -->|OpenAI / Ollama| EXT[Proveedor de IA]
  BUS --> IA
  SIO --> RD
```

**Stack:** Node.js + TypeScript estricto, Fastify (HTTP), Prisma (Postgres), Redis + BullMQ (colas y pub/sub), Socket.io (realtime), OpenAI o Ollama (`AI_PROVIDER=openai|local|none`), pgvector para RAG.

## 3. Estructura modular (monolito modular)

No se pretende una arquitectura de microservicios. Un único proceso Fastify con módulos desacoplados por interfaces:

```text
apps/api/src/
├── server.ts                 # arranque Fastify, plugins, graceful shutdown
├── config/env.ts             # validación de variables (zod) y máscara de secretos
├── modules/
│   ├── auth/                 # login, register, /me, JWT, roles
│   ├── conversations/        # CRUD, labels, assign, resolve, snooze, SLA
│   ├── contacts/
│   ├── integrations/         # ChannelConfigDTO, CRUD de conexiones, test
│   ├── messages/             # normalización y envío (vía outbox)
│   ├── webhooks/             # router /webhooks/:channel + verificación
│   ├── public-widget/        # endpoints /public/widget/*
│   ├── realtime/             # namespace /inbox, salas, presence, typing
│   ├── outbox/               # eventos, reintentos, dead-letter
│   ├── ai/                   # embeddings, retrieval, copiloto, sugerencias
│   ├── automations/          # macros, reglas, disparadores
│   └── reports/              # /reports/overview, CSAT
├── channels/
│   ├── types.ts              # ChannelAdapter, NormalizedInbound/Outbound
│   ├── registry.ts           # channel -> adaptador (o sin_configurar)
│   ├── whatsapp/
│   ├── instagram/
│   ├── messenger/
│   ├── telegram/
│   ├── email/                # worker IDLE + adaptador SMTP
│   ├── voice/                # Twilio
│   ├── web/                  # widget
│   └── api/                  # genérico
├── jobs/                     # productores/consumidores BullMQ
└── shared/ -> packages/shared (tipos DTO del contrato)
```

> Esta distribución es **la propuesta del área de investigación**; los subagentes de backend pueden ajustar nombres de archivos siempre que respeten los DTO y endpoints del contrato.

### Contrato del adaptador

```ts
export interface NormalizedInbound {
  channel: Channel;
  externalContactId: string;
  contact?: Partial<ContactDTO>;
  externalId: string;          // ID del proveedor, índice único
  body: string;
  contentType: MessageDTO['contentType'];
  attachments?: MessageDTO['attachments'];
  sentAt?: string;
  raw?: Record<string, unknown>;
}

export interface NormalizedOutbound {
  channel: Channel;
  conversationId: string;
  to: string;                  // phone/IGSID/PSID/chat_id/email
  body: string;
  attachments?: MessageDTO['attachments'];
  replyToExternalId?: string;  // In-Reply-To, reply_to, reply_parameters...
  template?: { name: string; language: string; parameters: Record<string, string> };
}

export interface ChannelAdapter {
  readonly channel: Channel;
  verifyWebhook(req: RawRequest): Promise<boolean>;
  parseInbound(req: RawRequest): Promise<NormalizedInbound[]>;
  send(msg: NormalizedOutbound): Promise<{ externalId: string }>;
  healthCheck(): Promise<{ ok: boolean; message: string }>;
}
```

`registry.ts` construye el adaptador solo si `configured === true`; si no, devuelve `NullAdapter` que responde `sin_configurar` y registra un warn. **Nunca** se simula un envío.

## 4. Flujo de un mensaje entrante

```mermaid
sequenceDiagram
  participant P as Proveedor
  participant F as Fastify /webhooks/:channel
  participant A as Adaptador
  participant C as Servicio conversaciones
  participant DB as Postgres
  participant B as Bus interno
  participant S as Socket.io /inbox
  participant UI as Web / Widget

  P->>F: POST (firma/token)
  F->>A: verifyWebhook(rawBody, headers)
  alt firma inválida
    F-->>P: 400/403 (sin procesar)
  else válida
    F-->>P: 200 OK (rápido)
    F->>A: parseInbound()
    A-->>F: NormalizedInbound[]
    F->>C: ingest(normalized)
    C->>DB: upsert Contact por externalId
    C->>DB: upsert Conversation (global, channel)
    C->>DB: insert Message (externalId único)
    Note over C,DB: si externalId ya existe → ignorar (idempotencia)
    C->>B: conversation:new / message:new
    B->>S: publish a inbox:global + conversation:<id>
    S->>UI: evento
  end
```

Puntos clave:

- **Respuesta rápida al proveedor**: Meta reintenta durante días y Telegram/Twilio esperan respuesta; el trabajo pesado se encola en BullMQ.
- **Batching**: Meta agrupa hasta 1000 cambios en un POST, pero no garantiza el batching; el parseador procesa cada `entry` por separado.
- **Deduplicación**: `UNIQUE(channel, externalId)` en `Message`. El `externalId` del proveedor (`wamid`, `mid`, `message_id`, `Message-ID`, `SmsSid`/`CallSid`) se conserva siempre.

## 5. Flujo de salida y outbox

```mermaid
flowchart LR
  A[POST /conversations/:id/messages] --> V[Validar + guardar Message OUTBOUND]
  V --> O[(OutboxEvent<br/>pending)]
  O --> W[Worker BullMQ]
  W --> AD[Adaptador del canal]
  AD --> API[API del proveedor]
  API -->|éxito| D[(Mark delivered<br/>externalId)]
  API -->|fallo| R[Retry con backoff]
  R --> O
  R -->|max intentos| DL[(Dead letter<br/>+ alerta)]
```

Campos recomendados de `OutboxEvent`: `id`, `aggregateType` (`MESSAGE`/`WEBHOOK`/`EMAIL`), `aggregateId`, `channel`, `payload` (JSON), `status` (`PENDING`/`PROCESSING`/`DELIVERED`/`FAILED`/`DEAD`), `attempts`, `nextAttemptAt`, `lastError`, `dedupeKey` (único), `createdAt`, `deliveredAt`.

Garantías:

- **At-least-once**: el proveedor puede recibir dos veces; por eso `dedupeKey` y `externalId` son únicos.
- **Orden**: por conversación se procesa una cola dedicada o se usa un lock; WhatsApp no garantiza orden de entrega y Meta recomienda esperar el webhook `delivered` antes de enviar el siguiente mensaje sensible al orden.
- **Auditoría**: todo intento queda registrado; los secretos nunca se guardan en logs.

## 6. Estado de la conversación

```mermaid
stateDiagram-v2
  [*] --> OPEN: mensaje entrante / widget
  OPEN --> PENDING: asignado, esperando al cliente o a otro agente
  PENDING --> OPEN: respuesta del cliente
  OPEN --> RESOLVED: POST /conversations/:id/resolve
  PENDING --> RESOLVED: resolve
  SNOOZED --> RESOLVED: resolve anticipado
  OPEN --> SNOOZED: snoozedUntil (POST/PATCH)
  PENDING --> SNOOZED: snoozedUntil
  SNOOZED --> OPEN: expira snoozedUntil (job) y hay mensajes nuevos
  SNOOZED --> PENDING: expira y sigue asignada
  RESOLVED --> OPEN: nuevo mensaje del contacto (reapertura)
  RESOLVED --> [*]
```

Transiciones implementadas en un único `ConversationStateMachine` que valida los cambios antes de persistir:

- `PATCH /conversations/:id` acepta `status`, `priority`, `assigneeId`, `teamId`, `snoozedUntil` (contrato).
- Un mensaje entrante en una conversación `RESOLVED` la reabre a `OPEN` y reinicia `unreadCount`.
- `SNOOZED` con `snoozedUntil` vencido se reactiva por un job programado (BullMQ `repeat` / Schedules en Vercel).
- `slaDueAt` se calcula al crear la conversación según prioridad; los vencimientos publican eventos para el módulo de reportes.

## 7. Eventos internos y realtime

Bus interno (in-process + pub/sub Redis para multi-instancia). Los eventos **no** son los webhooks salientes; estos últimos se publican desde el `outbox`.

| Evento | Productor | Consumidores |
| --- | --- | --- |
| `conversation.created` | conversations | realtime, automations, reports |
| `conversation.updated` | conversations | realtime, IA (resumen), reports |
| `message.received` | webhooks | conversations, IA (RAG index), automations |
| `message.sent` | outbox | realtime, reports |
| `message.delivery.status` | adaptadores (Meta/Twilio) | conversations, UI (doble check) |
| `typing.started` / `typing.stopped` | realtime (cliente) | realtime (otros agentes) |
| `presence.updated` | realtime | UI |
| `integration.updated` | integrations | realtime, registry de adaptadores |
| `conversation.snooze.expired` | job | conversations |
| `csat.submitted` | reports | reports, webhooks salientes |

Mapeo a Socket.io (contrato): namespace `/inbox`, salas `inbox:global` y `conversation:<id>`.

- Servidor → cliente: `conversation:new`, `conversation:updated`, `message:new`, `typing`, `presence:update`, `integration:updated`.
- Cliente → servidor: `conversation:open`, `typing:start`, `typing:stop`.
- Los eventos que contienen datos de contacto se filtran por permisos del agente antes de emitirse.

## 8. Modelo de datos esencial (Prisma)

```mermaid
erDiagram
  USER ||--o{ CONVERSATION : assignee
  TEAM ||--o{ CONVERSATION : team
  CONTACT ||--o{ CONVERSATION : has
  CONVERSATION ||--|{ MESSAGE : contains
  CONVERSATION ||--o{ LABEL : tagged
  CHANNEL_CONNECTION ||--o{ CONVERSATION : origin
  CONVERSATION ||--o{ OUTBOX_EVENT : produces
  CONVERSATION ||--o{ DOCUMENT_CHUNK : indexed_by

  CONTACT {
    string id PK
    string externalId UK "por canal"
    string name
    string email
    string phone
    json attributes
  }
  CONVERSATION {
    string id PK
    Channel channel
    ConversationStatus status
    Priority priority
    string assigneeId FK
    string teamId FK
    datetime snoozedUntil
    datetime slaDueAt
  }
  MESSAGE {
    string id PK
    string externalId UK "UNIQUE(channel, externalId)"
    Direction direction
    SenderType senderType
    string body
    json attachments
  }
  CHANNEL_CONNECTION {
    string id PK "Channel"
    boolean enabled
    json credentialsEncrypted
    string status "configured|sin_configurar"
  }
  OUTBOX_EVENT {
    string id PK
    string dedupeKey UK
    string status
    int attempts
  }
  DOCUMENT_CHUNK {
    string id PK
    vector embedding "pgvector"
  }
```

Notas:

- `Contact.externalId` debe ser único **por canal** (el mismo IGSID no equivale al mismo número de teléfono).
- `Message.externalId` es la clave de idempotencia. Se indexa junto con `channel`.
- `ChannelConnection.credentials` se cifra en reposo; la API solo devuelve máscara `****abcd`.
- Los adjuntos se guardan en almacenamiento externo (S3-compatible); la BD guarda URL + MIME + nombre.

## 9. IA con RAG / pgvector

```mermaid
flowchart LR
  KB[Documentos de la base de conocimiento] --> CH[Chunking]
  CH --> EM[Embeddings<br/>OpenAI / Ollama]
  EM --> PG[(pgvector<br/>DocumentChunk.embedding)]
  Q[Pregunta del agente / cliente] --> QE[Embedding de la pregunta]
  QE --> SS[pgvector: búsqueda HNSW/IVFFlat<br/>top-k por similitud coseno]
  SS --> CTX[Contexto recuperado]
  CTX --> LLM[AI_PROVIDER=openai|local|none]
  CTX --> AG[Respuesta sugerida / resumen]
  AG --> UI[Copiloto en el inbox]
```

- `AI_PROVIDER=none`: el copiloto se desactiva; el resto del sistema funciona igual.
- `AI_MODEL` y `OPENAI_API_KEY` / `OLLAMA_URL` vienen de `.env.example`.
- La extensión `pgvector` se habilita con `CREATE EXTENSION IF NOT EXISTS vector;` (PostgreSQL administrado: ver `VERCEL.md`).
- El indexado de nuevos mensajes ocurre en el consumidor de `message.received`; nunca en el request del webhook.
- Las sugerencias de IA **nunca se envían solas**: requieren revisión del agente antes de `POST /conversations/:id/messages`.

## 10. Seguridad, observabilidad y resiliencia

| Tema | Decisión |
| --- | --- |
| Autenticación | JWT (`JWT_SECRET`), roles `ADMIN`/`SUPERVISOR`/`AGENT`, `/auth/*` según contrato. |
| Webhooks | Verificación criptográfica obligatoria; body crudo; comparación en tiempo constante; 4xx sin efectos. |
| Secretos | Cifrado en BD; máscara en API; `NEXT_PUBLIC_*` solo valores públicos. |
| Reintentos | Outbox con backoff exponencial + jitter; dead-letter y alerta (p. ej. `SLACK_WEBHOOK_URL`). |
| Rate limiting | Por integración y por endpoint público (widget). |
| Health | `GET /health` → `{ status: 'ok', version }`; comprueba DB/Redis pero no falla por un canal sin configurar. |
| Logs | Estructurados, sin tokens ni cuerpos con PII; correlation id por webhook. |
| Adjuntos | URL firmada de corta duración; MIME validado; tamaño máximo configurado. |
| Cumplimiento | Consentimiento de grabación (Twilio), política de automatización (Meta), verificación de app (Google). |

## 11. Arranque local y límites conocidos

1. `docker compose up -d` (Postgres + Redis).
2. Copiar `.env.example` a `.env`; rellenar solo los canales que se vayan a probar.
3. `prisma migrate dev` y `pnpm dev` (o el script definido por el subagente de backend).
4. Los canales sin credenciales aparecen como `sin_configurar` en `/config/integraciones`.

**Límites de esta arquitectura en modo serveless:** el worker IMAP IDLE y los consumers BullMQ de larga duración necesitan un proceso siempre activo o un sustituto (Schedules/Queues/daemon). Ver `VERCEL.md` antes de migrar.
