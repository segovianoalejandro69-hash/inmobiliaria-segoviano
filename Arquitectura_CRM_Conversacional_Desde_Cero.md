# CRM conversacional desde cero (sin Chatwoot)

**Objetivo:** plataforma propia de atención/conversación para uso exclusivo de la empresa, con funcionalidad equivalente a Chatwoot, construida íntegramente en casa.
**Fecha:** 27 de noviembre de 2026.

---

## 1. Principios de diseño

1. **Monolito modular, no microservicios.** Para una sola empresa, los microservicios añaden complejidad operativa sin beneficio. Un único backend con módulos bien separados (NestJS) es más rápido de desarrollar y mantener.
2. **Un solo modelo de conversación.** Todos los canales se normalizan en `Conversation` + `Message` en la capa de adaptadores. El resto del sistema nunca sabe si el mensaje viene de WhatsApp, email o la web.
3. **Sin multitenancy.** Al ser uso interno, eliminar el aislamiento por organización ahorra muchísima complejidad (pero deja `tenant_id` como columna opcional por si mañana se quiere).
4. **Event-driven internamente.** Los cambios de estado emiten eventos (`conversation.created`, `message.received`, `conversation.resolved`) que consumen automatizaciones, SLA, webhooks y analítica.
5. **Seguridad por diseño:** HMAC en webhooks entrantes/salientes, idempotencia, RBAC, cifrado de secretos, retención de datos configurable.

---

## 2. Stack recomendado

| Capa | Tecnología | Por qué |
|---|---|---|
| Frontend (app) | **Next.js 15 (App Router) + TypeScript + Tailwind + shadcn/ui + TanStack Query** | Un solo lenguaje con el backend, SSR para el portal público, gran ecosistema |
| Widget web | **Paquete JS propio (Vite + Preact/React) + Socket.io client** | Se embebe en la web de la empresa con una etiqueta `<script>` |
| Backend | **NestJS (TypeScript)** modular | Arquitectura clara (módulos, guards, interceptors), comparte tipos con el frontend |
| ORM / migraciones | **Prisma** (o Drizzle si quieres SQL más controlado) | Migraciones y tipos automáticos |
| Base de datos | **PostgreSQL 16 + pgvector** | Transacciones, JSONB para atributos, vectores para la IA |
| Colas / caché / realtime | **Redis 7 + BullMQ + Socket.io** (adapter Redis) | Jobs, SLA timers, presence, realtime |
| Almacenamiento | **MinIO** (S3-compatible, on-prem) | Adjuntos, grabaciones, exports |
| Auth | **JWT en cookie httpOnly + Argon2 + RBAC** (o Keycloak si ya tenéis SSO) | Simple y suficiente para uso interno |
| IA | **LangChain.js + pgvector + OpenAI/Claude/Gemini** o **Ollama local** | RAG sobre documentos, copilot, handoff; modelo local si privacidad es crítica |
| Email | **imapflow (IMAP IDLE) + nodemailer (SMTP)** | Sincronización y envío en hilos |
| WhatsApp | **Meta WhatsApp Cloud API** (webhooks + Graph API) | Oficial, sin terceros ni riesgo de baneo |
| Telegram | **Telegraf / Grammy** (webhook) | Bot oficial |
| Voz/SMS | **Twilio** (o Asterisk/FreePBX on-prem) | Opcional; grabación y transcripción |
| Help Center | Páginas públicas en Next.js + artículos MDX en BD | Multi-idioma, dominio propio, búsqueda vectorial |
| Reportes | **Metabase embebido** o gráficos propios con Recharts | CSAT, SLA, volumen, rendimiento |
| Observabilidad | **Sentry + Uptime Kuma + Grafana/Prometheus** (opcional) | Errores, disponibilidad, métricas |
| Deploy | **Docker Compose en una VPS** + GitHub Actions | Sin Kubernetes hasta que el volumen lo justifique |

> Alternativa si el equipo es Python: **FastAPI + SQLAlchemy + Celery + Redis + Jinja/HTMX o React**. La arquitectura y el modelo de datos son idénticos; cambia solo el framework.

---

## 3. Estructura del repositorio (monorepo)

```
crm-conversacional/
├── apps/
│   ├── web/                 # Next.js: app de agentes + portal de ayuda
│   ├── widget/              # JS embebible para la web
│   └── api/                 # NestJS: backend
│       └── src/
│           ├── auth/        # login, JWT, RBAC, usuarios
│           ├── contacts/    # contactos, segmentos, atributos, notas
│           ├── conversations/ # estado, asignación, etiquetas, colisiones
│           ├── messages/    # mensajes normalizados, adjuntos
│           ├── channels/    # adaptadores: web, email, whatsapp, telegram, voice
│           ├── teams/       # equipos, horarios, capacidad
│           ├── automation/  # reglas, macros, SLA (BullMQ)
│           ├── ai/          # RAG, asistente, copilot, guardrails, handoff
│           ├── helpcenter/  # artículos, categorías, traducciones, búsqueda
│           ├── reports/     # métricas, CSAT, exportación
│           ├── integrations/# REST API, webhooks HMAC, Slack/Teams
│           ├── events/      # bus de eventos interno
│           └── common/      # interceptors, filters, decoradores
├── packages/
│   ├── shared/              # tipos TS compartidos, esquemas Zod
│   └── ui/                  # componentes compartidos (si se usa monorepo completo)
├── prisma/schema.prisma
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## 4. Modelo de datos esencial (esquema simplificado)

```prisma
model User {
  id        String  @id @default(cuid())
  email     String  @unique
  password  String  // Argon2 hash
  name      String
  role      Role    @default(AGENT) // ADMIN | SUPERVISOR | AGENT
  teamId    String?
  isActive  Boolean @default(true)
}

model Team {
  id        String @id @default(cuid())
  name      String
  members   User[]
}

model Inbox {
  id          String @id @default(cuid())
  name        String
  channelType ChannelType // WEB | EMAIL | WHATSAPP | TELEGRAM | VOICE | API
  config      Json    // credenciales cifradas, número, horarios
  isEnabled   Boolean @default(true)
}

model Contact {
  id          String @id @default(cuid())
  name        String?
  email       String?
  phone       String?
  externalId  String? // tu id de CRM/ERP
  attributes  Json    // campos personalizados
  notes       Note[]
  createdAt   DateTime @default(now())
}

model Conversation {
  id          String   @id @default(cuid())
  inboxId     String
  contactId   String
  assigneeId  String?
  teamId      String?
  status      Status   @default(OPEN) // OPEN|PENDING|RESOLVED|SNOOZED
  priority    Priority @default(NORMAL)
  snoozedUntil DateTime?
  lastActivityAt DateTime @default(now())
  createdAt   DateTime @default(now())
  messages    Message[]
  labels      Label[]
  customAttributes Json?
}

model Message {
  id             String @id @default(cuid())
  conversationId String
  senderType     Sender // CONTACT | AGENT | BOT | SYSTEM
  senderId       String?
  direction      Direction // INBOUND | OUTBOUND
  contentType    ContentType // TEXT | ATTACHMENT | VOICE_NOTE | EVENT
  body           String?
  attachments    Json?
  externalId     String? // id del proveedor (Meta, Telegram...)
  idempotencyKey String? @unique
  createdAt      DateTime @default(now())
}

model Label       { id String @id @default(cuid()); name String @unique; color String }
model Macro       { id String @id @default(cuid()); name String; actions Json }
model AutomationRule { id String @id @default(cuid()); name String; trigger Json; conditions Json; actions Json; enabled Boolean }
model SlaPolicy   { id String @id @default(cuid()); name String; firstResponseMins Int; resolutionMins Int }
model CsatSurvey  { id String @id @default(cuid()); conversationId String; rating Int; comment String? }
model HelpArticle { id String @id @default(cuid()); slug String @unique; title String; body String; locale String; categoryId String?; published Boolean }
model KnowledgeChunk { id String @id @default(cuid()); source String; content String; embedding Unsupported("vector")? }
model WebhookEndpoint { id String @id @default(cuid()); url String; secret String; events String[] }
model AuditLog    { id String @id @default(cuid()); actorId String; action String; payload Json; createdAt DateTime @default(now()) }
```

**Máquina de estados de la conversación:**

```
        ┌──────────────── reopen ──────────────┐
        ▼                                      │
[OPEN] ──agente responde──> [PENDING] ──resolver──> [RESOLVED]
  │                             │
  └──snooze──> [SNOOZED] ──despertar──┘
```

- `OPEN`: sin responder / esperando al agente.
- `PENDING`: el agente respondió; esperando al cliente.
- `RESOLVED`: cerrada (reabrible).
- `SNOOZED`: pospuesta hasta `snoozedUntil` (job de BullMQ la reactiva).

---

## 5. Módulos funcionales y cómo implementarlos

### 5.1 Bandeja y conversación (el corazón)
- Lista de conversaciones con filtros: sin atender / mías / todas; por bandeja, etiqueta, prioridad, SLA.
- Vista de detalle: historial en hilo, perfil del contacto a la derecha, editor de respuesta con adjuntos.
- **Detección de colisiones:** al abrir una conversación se publica un evento `conversation.viewing` en Redis; si otro agente está escribiendo (`typing`), se muestra aviso.
- **Asignación:** reglas por equipo, horario, carga de trabajo (menos conversaciones activas) o round-robin.

### 5.2 Adaptadores de canales
Interfaz común que cada canal implementa:

```ts
interface ChannelAdapter {
  receive(payload, signature): Promise<NormalizedMessage>
  send(conversation, message): Promise<{ externalId: string }>
  verifySignature(req): boolean
}
```

- **Web:** widget propio -> Socket.io -> `message.received`.
- **Email:** `imapflow` con IDLE -> parseo de hilos (`In-Reply-To` / `References`) -> `Message`. Envío por SMTP.
- **WhatsApp:** webhook de Meta Cloud API; **verificar firma `X-Hub-Signature-256`**; deduplicar por `message.id`; enviar vía Graph API.
- **Telegram:** webhook del Bot API.
- **Voz:** Twilio webhooks + grabación/transcripción (configurable por bandeja por consentimiento).
- **API:** endpoint autenticado para crear mensajes/conversaciones desde sistemas internos.

**Reglas críticas:** verificar HMAC de entrada, guardar `externalId` + `idempotencyKey` (Meta reintenta webhooks), almacenar el payload crudo para depuración, y usar un **outbox** para emisiones fiables.

### 5.3 Realtime
- Socket.io con salas por `inbox:<id>` y `conversation:<id>`.
- Eventos: `message:new`, `conversation:updated`, `typing`, `agent:online`, `call:incoming`.
- Redis adapter para poder escalar backend horizontalmente después.

### 5.4 Contactos / CRM interno
- Perfil unificado con `attributes` (JSONB) para campos de tu negocio.
- Segmentos dinámicos (filtros guardados) y campañas (mensajes proactivos).
- Notas, historial completo y enlace con tu sistema externo vía `externalId`.

### 5.5 Automatizaciones
- **Reglas:** `trigger` (message.received, conversation.created, label.added, SLA breach) + `conditions` (texto contiene, canal, horario, atributo) + `actions` (asignar, etiquetar, priorizar, snooze, responder con macro, webhook).
- **Macros:** combinan respuesta rápida + etiqueta + cambio de estado; ejecutables en bloque.
- **SLA:** BullMQ calcula `firstResponseDueAt` y `resolutionDueAt`; al vencer emite evento y avisa al supervisor.
- **Horarios de oficina y auto-respuestas.**

### 5.6 IA (capa propia)
```
Documentos (PDF, FAQ, web) -> chunking -> embeddings -> pgvector
                                                    |
Pregunta del cliente -> retrieval (top-k) -> LLM -> respuesta + citas
                                                    |
                      guardrails / tono / tools (function calling a tu ERP)
                                                    |
                            si no sabe o pide humano -> handoff
```
- **Assistant:** responde automáticamente en las bandejas configuradas; controla audiencia, horarios y límites.
- **Copilot:** en el editor: borrador, mejorar, cambiar tono, corregir, resumir, traducir.
- **Memories:** guarda datos relevantes como notas del contacto.
- **Smart FAQs:** detecta preguntas no cubiertas y propone artículos.
- **Tools:** `get_order_status`, `check_invoice`, etc., vía function calling.
- **Medición:** resueltas por IA, transferidas, tiempo ahorrado, créditos consumidos.
- **Privacidad:** si es crítica, usar Ollama + modelos locales en el mismo servidor (sin enviar datos fuera).

### 5.7 Help Center
- Artículos por categoría, multi-idioma, slug editable, dominio propio.
- Búsqueda vectorial + "¿esto respondió tu pregunta?".
- Control de indexación en buscadores y analítica de visitas.

### 5.8 Reportes y CSAT
- Métricas: conversaciones por canal/agente/equipo, tiempo de primera respuesta, resolución, SLA cumplido, CSAT.
- Encuesta post-resolución (1-5 + comentario) enviada por email o en el widget.
- Exportación CSV y dashboard con Recharts o Metabase embebido.

### 5.9 Integraciones y API
- REST API documentada (OpenAPI/Swagger) con tokens por sistema.
- Webhooks salientes firmados HMAC (`X-Signature: sha256=...`) con reintentos y outbox.
- Notificaciones a Slack/Teams; respuesta desde el mensaje del equipo.
- Dashboard Apps: embeber iframe de tus herramientas internas dentro de la conversación.

---

## 6. Despliegue

```yaml
# docker-compose.yml (esquema)
services:
  web:        # Next.js (app + help center)
  api:        # NestJS
  worker:     # BullMQ consumers (SLA, automatizaciones, webhooks)
  widget:     # build estático del widget (servido por nginx)
  postgres:   # + pgvector
  redis:
  minio:
  nginx:      # reverse proxy + SSL (Let's Encrypt)
```

- VPS Ubuntu 22.04, 4-8 GB RAM, 50-100 GB SSD.
- Dominio propio + certificados Let's Encrypt renovados automáticamente.
- Backups: `pg_dump` diario + volúmenes de MinIO a otro almacenamiento; probar restauración cada mes.
- CI: GitHub Actions -> tests + build -> deploy por SSH al VPS.
- Entornos: `development` (Docker local), `staging` (mismo VPS, otro puerto), `production`.

---

## 7. Fases realistas (desarrollador solo)

| Fase | Duración | Entregable |
|---|---|---|
| **1. MVP** | 4-6 semanas | Auth/RBAC, contactos, conversaciones, widget web, email, realtime, bandeja mínima funcionando |
| **2. Canales y operación** | 3-4 semanas | WhatsApp + Telegram, etiquetas, equipos, asignación, macros, reglas, help center |
| **3. IA y calidad** | 3-4 semanas | RAG + asistente + copilot, handoff, CSAT, SLA, informes |
| **4. Integración y endurecimiento** | 2-3 semanas | API/webhooks, voz, campañas, backups, monitorización, seguridad, documentación |

**Total aproximado: 3-4 meses** para una persona a tiempo completo (más si es a tiempo parcial). Recomendación: **no pasar a la fase 3 hasta que la fase 1 esté en uso real por tu equipo**; los requerimientos reales siempre cambian el diseño.

---

## 8. Coste estimado

| Concepto | Mensual aprox. |
|---|---|
| VPS (4-8 GB RAM) | $30-60 |
| Dominio + SSL | ~$1-2 (SSL gratis) |
| MinIO / almacenamiento | Incluido en el VPS |
| LLM (OpenAI/Claude/Gemini) | $20-200 según volumen; **$0 si usas Ollama local** (más CPU/RAM) |
| WhatsApp Cloud API | Tarifa por conversación de Meta (ver condiciones vigentes) |
| Twilio voz/SMS | Por uso |
| Email | Incluido o ~$5-10 (Proveedor SMTP) |
| **Total típico** | **$50-150/mes + tu tiempo de desarrollo** |

---

## 9. Riesgos y decisiones que hay que tomar pronto

1. **Privacidad de la IA:** ¿API externa o modelo local? Define esto antes de diseñar el módulo de IA (afecta infraestructura y coste).
2. **Volumen:** calcula mensajes/día y adjuntos para dimensionar Postgres, Redis y backups.
3. **Canales:** WhatsApp oficial exige Meta Business Manager y número dedicado; no uses librerías no oficiales.
4. **Cumplimiento:** consentimiento para grabar llamadas, política de retención, acceso por roles y registro de auditoría.
5. **Complejidad:** evita construir multitenancy, facturación y marketplace "por si acaso". Y, sobre todo, **evita microservicios prematuros**.
6. **Deuda técnica:** escribe tests de los adaptadores de canales (webhooks con payloads reales guardados como fixtures) desde el día 1.

---

## 10. Resumen en una frase

> **Un monolito modular en TypeScript (Next.js + NestJS) con PostgreSQL/pgvector, Redis/BullMQ y Socket.io; adaptadores normalizados por canal, una máquina de estados de conversación clara, RAG propio para la IA y despliegue Docker en una VPS. Es un proyecto de 3-4 meses, no de un fin de semana, pero el resultado es 100 % tuyo.**

---

## 11. Próximo paso

Cuando digas **qué stack prefieres** (TypeScript, Python u otro) y **si la IA será con API externa o local**, puedo empezar a generar el esqueleto real: `docker-compose.yml`, `schema.prisma`, módulo de conversaciones y el primer adaptador (widget web + Socket.io).
