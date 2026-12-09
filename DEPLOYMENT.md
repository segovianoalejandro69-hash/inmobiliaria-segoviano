# Despliegue de Nexo Inbox

## Arquitectura desplegable

| Componente | Tecnología | Estado |
|---|---|---|
| Frontend | Next.js 15 (App Router), `rootDirectory: apps/web` | **Listo para Vercel**. `npm run build` verificado. |
| API | Fastify 5 + Prisma 6 + PostgreSQL (Supabase) | Funcional en Node local. El adaptador serverless de `deploy/vercel/api-handler.ts` sigue siendo un borrador: ver limitaciones abajo. |
| Realtime | Socket.io (`/inbox`) | Requiere servidor persistente o Fluid compute + Redis. En Vercel se degrada a polling. |
| Colas | BullMQ + Redis (outbox, SLA, snooze) | No disponibles en Functions. La entrega a n8n se hace por HTTP directo y queda registrada en `OutboxEvent`, sin depender de Redis. |
| Base de datos | Supabase PostgreSQL 16 + pgvector | Requiere proyecto y credenciales del usuario. |

> **Importante:** no hay despliegue publicado todavía. En este entorno no hay CLI ni credenciales de Vercel, GitHub o Supabase. No se inventa ninguna URL.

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
