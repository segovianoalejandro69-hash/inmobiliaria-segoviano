# Despliegue de Nexo Inbox

## Estado del despliegue real (2026-12-09) ✅

| Pieza | URL / proyecto real |
|---|---|
| Web (Vercel) | https://nexo-inbox-acme-cc70.vercel.app — proyecto **`nexo-inbox`**, Root Directory `apps/web` |
| API (Vercel Function) | https://nexo-api-acme-cc70.vercel.app/api/v1 — proyecto **`nexo-api`**, Root Directory `apps/api` |
| Base de datos | Supabase proyecto **`nexo-inbox-crm`** (`xsuyrfkwhyiwvgkhzdjz`, us-west-2), pooler puerto 6543 |
| Repositorio | https://github.com/segovianoalejandro69-hash/nexo-inbox (**público**) |

Notas operativas del despliegue:

- La API corre como Function serverless (`apps/api/api/index.ts` + `apps/api/vercel.json`); sin `listen()`, sin workers BullMQ y sin Socket.io (el frontend degrada a polling). La entrega a n8n es HTTP directo con registro en `OutboxEvent`.
- Vercel importó el repo dos veces (web y API) desde la app de GitHub instalada **solo** para `nexo-inbox`.
- En el plan Hobby, Vercel protege los dominios `*.vercel.app` con «Standard Protection» (sin opción «Off»). Para hacerlos públicos se añadió cada dominio en **Settings → Deployment Protection → Deployment Protection Exceptions** (dominio de producción de cada proyecto). Sin esa excepción se visita la página «Login – Vercel».
- `@types/jsonwebtoken`, `@types/node`, `@types/nodemailer`, `prisma` y `typescript` están en `dependencies` de `apps/api`: con `NODE_ENV=production` npm omite `devDependencies` y el typecheck de la Function fallaba (TS7016).
- Variables ya configuradas en Vercel: en la API, `DATABASE_URL` (pooler), `JWT_SECRET`, `CORS_ORIGIN=*`, `NODE_ENV=production`; en la web, `NEXT_PUBLIC_API_URL` y `NEXT_PUBLIC_SOCKET_URL` apuntando a la API desplegada.
- Pendiente manual: token de Telegram + `setWebhook`, webhook/secreto de n8n, y cambiar la contraseña del usuario semilla `admin@nexo.local`.

## Arquitectura desplegable

| Componente | Tecnología | Estado |
|---|---|---|
| Frontend | Next.js 15 (App Router), `rootDirectory: apps/web` | **Desplegado en Vercel**. |
| API | Fastify 5 + Prisma 6 + PostgreSQL (Supabase) | **Desplegada como Function** (`apps/api/api/index.ts`). El antiguo borrador `deploy/vercel/api-handler.ts` queda como referencia histórica. |
| Realtime | Socket.io (`/inbox`) | Requiere servidor persistente o Fluid compute + Redis. En Vercel se degrada a polling. |
| Colas | BullMQ + Redis (outbox, SLA, snooze) | No disponibles en Functions. La entrega a n8n se hace por HTTP directo y queda registrada en `OutboxEvent`, sin depender de Redis. |
| Base de datos | Supabase PostgreSQL 16 + pgvector | **Proyecto creado y migrado** (`nexo-inbox-crm`). |

## 1. Base de datos (Supabase)

1. Crea un proyecto en https://supabase.com y espera a que esté activo.
2. En **Project Settings → Database**, copia la **Connection string** del pooler (puerto `6543`) y la conexión directa (puerto `5432`).
3. Activa la extensión `vector` (SQL Editor: `create extension if not exists vector;`).
4. Aplica la migración inicial desde la raíz del repo:
   ```bash
   cd apps/api
   npx prisma migrate deploy
   ```
   El SQL generado está en `apps/api/prisma/migrations/20261209000000_init/migration.sql`.
   Si la base ya tenía el esquema anterior, ejecuta en el SQL Editor de Supabase:
   `deploy/supabase/migrations/0002_automation_notes_rls.sql` (aditiva y reversible).
5. Carga los datos ficticios de prueba:
   ```bash
   npm run db:seed
   ```
   Usuario: `admin@nexo.local` / `nexo1234`. **Cámbialo antes de exponer la app.**
6. Verifica RLS: los roles `anon`/`authenticated` de Supabase no tienen políticas sobre las tablas del CRM; la API usa un rol privado. Nunca uses la clave `service_role` en el frontend.

## 2. Variables de entorno

Copia `.env.example` a `.env` y rellena **sin publicar valores**:

```bash
cp .env.example .env
```

Mínimas para producción de la API:

```text
DATABASE_URL=postgresql://...pooler...:6543/postgres?schema=public
DIRECT_URL=postgresql://...direct...:5432/postgres?schema=public
JWT_SECRET=<cadena larga y aleatoria>
CORS_ORIGIN=https://<tu-front>.vercel.app
PUBLIC_WEBHOOK_URL=https://<tu-api>/api/v1
TELEGRAM_BOT_TOKEN=<token del bot>
TELEGRAM_WEBHOOK_SECRET=<secreto elegido por ti>
N8N_WEBHOOK_URL=<webhook de tu workflow de n8n>
N8N_WEBHOOK_SECRET=<secreto compartido con n8n>
```

Variables del frontend (se incrustan en el build de Vercel):

```text
NEXT_PUBLIC_API_URL=https://<tu-api>/api/v1
NEXT_PUBLIC_SOCKET_URL=https://<tu-api>
NEXT_PUBLIC_DEMO_MODE=false
```

Comprobaciones locales:
```bash
node scripts/check-env.cjs --strict
node scripts/secrets-scan.cjs
```

## 3. Repositorio GitHub

El repo local ya está inicializado (`main`, remoto `origin` configurado). No hay `git` CLI en este entorno, así que las confirmaciones se hicieron con `isomorphic-git`.

Para publicar (requiere token del usuario):
```bash
set GITHUB_TOKEN=<tu token con permiso repo>
npm run publish:github:api
```
El repositorio debe permanecer **privado**. No actives Actions de pago.

## 4. Vercel

1. Crea un proyecto en https://vercel.com/new e importa el repositorio (privado).
2. Framework: **Next.js**. Root Directory: `apps/web`. `vercel.json` ya está configurado sin rewrites ficticios.
3. Añade las variables `NEXT_PUBLIC_*` indicadas arriba en **Project Settings → Environment Variables**.
4. Despliega. La URL real aparecerá en el dashboard de Vercel; comprueba `https://<url>/login`.
5. HTTPS lo proporciona Vercel automáticamente. Verifica que el navegador no muestre advertencia de certificado.

### Backend en Vercel — limitación real

`apps/api` es un servidor Fastify con `listen()`, Socket.io y workers BullMQ. Un Function de Vercel no mantiene esos procesos. Opciones:

- **Recomendado para este proyecto:** desplegar la API en un servicio Node persistente (Railway, Render, Fly.io o un VPS) con Redis, y apuntar `NEXT_PUBLIC_API_URL` a esa URL HTTPS. El frontend en Vercel funciona igual.
- **Serverless:** terminar `deploy/vercel/api-handler.ts` (export `handler`, `@fastify/aws-lambda`, sin `listen()`), mover workers a colas gestionadas y usar Socket.io con adaptador Redis sobre Fluid compute.

No se ha activado ningún plan de pago ni servicio externo.

## 5. Telegram

1. Habla con @BotFather → `/newbot` → copia el token a `TELEGRAM_BOT_TOKEN`.
2. Elige un `TELEGRAM_WEBHOOK_SECRET` (16–256 caracteres alfanuméricos, `-` o `_`).
3. Registra el webhook **manualmente** (el CRM no sobrescribe webhooks ajenos):
   ```bash
   curl -X POST "https://api.telegram.org/bot<TOKEN>/setWebhook" \
     -H "Content-Type: application/json" \
     -d '{"url":"https://<tu-api>/api/v1/webhooks/telegram","secret_token":"<SECRETO>"}'
   ```
4. No conectes el mismo bot al nodo Telegram Trigger de n8n: un bot sólo admite un webhook. Arquitectura acordada: **Telegram → CRM → n8n → CRM → Telegram**.
5. Verifica en `/config/integraciones`: debe aparecer «Conectado y verificado», la URL real del webhook y la última comprobación. El token nunca se muestra.

## 6. n8n

1. Importa `n8n-crm-integration.json`.
2. Sustituye `https://TU-CRM.vercel.app` y `TU_N8N_WEBHOOK_SECRET` por valores reales.
3. Activa el workflow. Copia la URL del webhook de n8n a `N8N_WEBHOOK_URL`.
4. Prueba con un mensaje entrante de Telegram. La respuesta fija debe aparecer en el hilo.
5. Para añadir IA: sustituye el nodo «Preparar respuesta» por un modelo (OpenAI/Anthropic/Ollama) que lea `$json.body.content` y escriba `replyText`.

## 7. Prueba de persistencia obligatoria

1. Inicia sesión.
2. Contactos → Nuevo contacto (usa datos ficticios).
3. Bandeja → abre una conversación y envía un mensaje.
4. Añade una etiqueta y cambia a modo humano.
5. Recarga la página (F5).
6. Comprueba que contacto, mensaje, etiqueta y modo siguen ahí.
7. Repite desde otro dispositivo con la misma URL.
