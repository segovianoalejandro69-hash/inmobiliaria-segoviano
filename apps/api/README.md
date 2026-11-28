# Nexo Inbox — API

Backend real de Nexo Inbox: Fastify 5 + TypeScript estricto + Prisma/PostgreSQL (pgvector) + Socket.io + BullMQ/Redis + Zod + Argon2 + JWT. Implementación original, un solo inbox omnicanal.

## Arranque

```bash
# desde la raíz del repositorio
cp .env.example .env
docker compose up -d postgres redis

cd apps/api
npm install
npx prisma generate
npx prisma db push          # crea tablas y la extensión vector
npm run db:seed             # admin@nexo.local / nexo1234
npm run dev                 # http://localhost:3001/api/v1/health
```

Si PostgreSQL no está disponible, el proceso arranca igualmente y registra el error; los endpoints que necesitan BD devolverán un error 5xx claro.

Producción (Docker, contexto en la raíz): `docker compose up --build api`. La imagen es multi-stage `node:20-alpine`, expone el puerto **3001** y ejecuta el JS compilado (`npm run build`).

## Verificación

```bash
npm install
npx prisma generate
npx tsc --noEmit            # debe terminar sin errores
npm run build
curl http://localhost:3001/api/v1/health
# {"status":"ok","version":"0.1.0"}
```

## Estructura

| Ruta | Contenido |
|---|---|
| `prisma/schema.prisma` | 17 modelos (User, Team, Contact, Conversation, Message, Label, Macro, AutomationRule, SlaPolicy, CsatSurvey, HelpArticle, KnowledgeChunk con `vector(1536)`, WebhookEndpoint, IntegrationConfig, AuditLog, OutboxEvent). Índices únicos en `externalId` e `idempotencyKey`. |
| `prisma/seed.ts` | Admin, supervisor, agente, equipos, etiquetas, artículos, contactos y conversaciones realistas en español. |
| `src/config/env.ts` | Validación Zod de TODAS las variables de `.env.example`, con valores por defecto seguros. |
| `src/app.ts`, `src/server.ts` | Fastify 5, CORS, parser de cuerpo crudo (HMAC), manejo de errores, Socket.io, workers y apagado graceful. |
| `src/domain/` | Máquina de estados `OPEN → PENDING → RESOLVED/SNOOZED` y motor de automatizaciones. |
| `src/channels/` | Registry de 8 canales y adaptadores con `verify` / `receive` / `send` / `test`. |
| `src/ai/` | Chunking → embeddings → pgvector → LLM (OpenAI/Ollama); copiloto y handoff. |
| `src/realtime/` | Namespace `/inbox`, salas `inbox:global` y `conversation:<id>`. |
| `src/jobs/` | BullMQ: revisión de SLA, reactivación de pospuestos y outbox de webhooks firmados con reintentos. |
| `src/security/` | HMAC (SHA-256/SHA-1 de Twilio), idempotencia y enmascarado de secretos. |
| `src/routes/` | Todos los endpoints del `CONTRATO.md` bajo `/api/v1`. |

## Autenticación y RBAC

`POST /auth/login` devuelve `{ token, user }` y además establece una cookie **httpOnly** (`nexo_token`). Se acepta `Authorization: Bearer <token>` o la cookie. Roles: `ADMIN`, `SUPERVISOR`, `AGENT`. `ADMIN` siempre tiene acceso; la configuración de integraciones y la creación de etiquetas/automatizaciones están restringidas a `ADMIN`/`SUPERVISOR`. Los passwords se hashean con Argon2id. Ningún secreto se devuelve en claro: se enmascara como `****abcd`.

## Canales

`web`, `email` (IMAP+SMTP), `whatsapp` (Meta Cloud API), `telegram`, `instagram`, `messenger`, `voice` (Twilio), `api`.

Cada adaptador resuelve credenciales desde `IntegrationConfig` (BD) con fallback a variables de entorno. Si faltan credenciales, el canal queda en estado **`sin_configurar`**: se registra un aviso y **no se simulan mensajes**. `GET /integrations` y `GET /inboxes` muestran `configured: false` para esos canales.

Los webhooks entrantes **siempre** verifican antes de procesar:

- WhatsApp/Instagram/Messenger: `X-Hub-Signature-256` (HMAC-SHA256 con `META_APP_SECRET`) y token de verificación (`hub.verify_token`) en `GET /webhooks/:channel`.
- Telegram: `X-Telegram-Bot-Api-Secret-Token`.
- Twilio: `X-Twilio-Signature` (HMAC-SHA1 sobre URL + parámetros ordenados).
- Email/API/Web: `X-Nexo-Signature` / `X-Hub-Signature-256` (HMAC-SHA256).

Idempotencia: `Message.externalId` e `idempotencyKey` son únicos; los reintentos devuelven el mensaje existente sin duplicarlo.

## IA / RAG

`AI_PROVIDER=none` (por defecto) devuelve explícitamente **«IA no configurada»** y no inventa contenido. Con `openai` se usan `text-embedding-3-small` y `gpt-4o-mini` vía `fetch`; con `local` se usa Ollama (`/api/embeddings`, `/api/chat`). El pipeline es chunking → embeddings → consulta pgvector (`<=>`) → LLM con contexto citado. `POST /ai/index` indexa los artículos publicados del Help Center.

Endpoints adicionales: `/ai/status`, `/ai/copilot` (draft/improve/summarize/translate), `/ai/answer`, `/ai/search`, `/ai/handoff`, `/help/articles`, `/webhook-endpoints`, `/audit-logs`.

## Tiempo real

Cliente: JWT en `auth.token` al conectar a `/inbox`. Eventos servidor → cliente: `conversation:new`, `conversation:updated`, `message:new`, `typing`, `presence:update`, `integration:updated`. Cliente → servidor: `conversation:open`, `typing:start`, `typing:stop`. Salas: `inbox:global` y `conversation:<id>`.

## Migración a serverless (Vercel)

El frontend ya es Next.js estándar (`vercel.json` en la raíz apunta a `apps/web`). Para mover la API a Vercel: extraer `buildApp()` de `src/app.ts` en un adaptador `handler(req, res)` con `@fastify/aws-lambda` (o reimplementar las rutas con `fastify-serverless`), mover los workers BullMQ a un Cron/Vercel Function externo y usar un Postgres administrado con la extensión `vector` (p. ej. Neon/Supabase). La lógica de dominio (`src/domain`, `src/channels`, `src/ai`, `src/security`) no depende del servidor HTTP y es reutilizable tal cual.
