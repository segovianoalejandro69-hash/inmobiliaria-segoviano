# Nexo Inbox en Vercel — plan concreto de migración

**Estado:** plan de despliegue. Los datos de plataforma se verificaron el 2026-11-27 (ver `RESEARCH.md`). Vercel cambia límites y nombres de productos con frecuencia: **revisar las URLs oficiales antes de ejecutar la migración**.

## 1. Qué significa "Vercel-ready" en este proyecto

Según `CONTRATO.md`:

- El frontend es un **Next.js estándar, sin custom server**. `vercel.json` en la raíz apunta a `apps/web`.
- El backend (Fastify + Prisma + Redis/BullMQ + Socket.io) **debe poder migrarse** a serverless. No tiene que funcionar en serverless desde el primer día.
- Por tanto, la fase 1 es **frontend en Vercel + backend alojado como servicio**, y la fase 2 es la migración parcial/total del backend.

### Secuencia recomendada

```mermaid
flowchart LR
  A[Fase A: local docker compose] --> B[Fase B: frontend Vercel<br/>backend en servicio externo]
  B --> C[Fase C: API REST y webhooks<br/>como Vercel Functions]
  C --> D[Fase D: colas, realtime y worker<br/>adaptados a serverless]
```

---

## 2. Fase A/B — frontend en Vercel

`vercel.json` en la **raíz** del repositorio (lo crea el orquestador; aquí solo se documenta el contenido previsto):

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "framework": "nextjs",
  "rootDirectory": "apps/web",
  "installCommand": "pnpm install",
  "buildCommand": "pnpm --filter @nexo-inbox/web build",
  "outputDirectory": "apps/web/.next",
  "rewrites": [
    { "source": "/api/v1/:path*", "destination": "https://<backend-host>/api/v1/:path*" },
    { "source": "/socket.io/:path*", "destination": "https://<backend-host>/socket.io/:path*" }
  ]
}
```

Notas:

- La URL del backend debe configurable por entorno. Un rewrite con destino fijo en `vercel.json` no distingue Preview/Production; para eso es mejor que el cliente use `NEXT_PUBLIC_API_URL` y `NEXT_PUBLIC_SOCKET_URL` directamente. El rewrite se mantiene solo si se quiere mismo origen.
- `NEXT_PUBLIC_*` se **incorporan en el bundle en tiempo de build**: hay que definirlos en el proyecto de Vercel antes de compilar y reconstruir al cambiarlos.
- El widget embebible debe servirse con CORS correcto (`CORS_ORIGIN`) y sin secretos.

### Variables de entorno (nombres del contrato)

| Grupo | Variables | Dónde configurarlas en Vercel |
| --- | --- | --- |
| Frontend (públicas) | `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOCKET_URL`, `NEXT_PUBLIC_WIDGET_ID` | Project Settings → Environment Variables (Development / Preview / Production). Se inlinean en el build. |
| Backend (secretas) | `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `CORS_ORIGIN`, `PORT`, `OPENAI_API_KEY`, `AI_PROVIDER`, `AI_MODEL`, `OLLAMA_URL`, todas las de canales, `SLACK_WEBHOOK_URL` | En el proyecto/servicio que ejecute la API; **nunca** en variables `NEXT_PUBLIC_*`. |
| IA | `AI_PROVIDER=none|openai|local`, `AI_MODEL`, `OPENAI_API_KEY`, `OLLAMA_URL` | `none` es el valor por defecto y permite desplegar sin IA. |

> En un monorepo con un único proyecto de Vercel, las variables se comparten entre Functions; aun así, conviene separar por entorno y no exponer secretos a código client-side mediante accidental import.

---

## 3. Fase C — migrar la API a Vercel Functions

Vercel admite backends **Fastify** con configuración automática (documentación *Backends on Vercel*, actualizada 2026-08-20). El patrón mínimo es exportar la app:

```ts
// apps/api/src/server.ts (variante serverless)
import Fastify from 'fastify';
import { app } from './app';

const fastify = app({ logger: true });
export default fastify;
```

Puntos de fricción reales y solución:

| Elemento actual | ¿Funciona tal cual en Functions? | Acción |
| --- | --- | --- |
| Rutas REST Fastify | Sí, exportando la app | Ajustar el entrypoint y el build output. |
| Middleware de firma con body crudo | Sí, leyendo el body como `Buffer`/`text()` antes de parsear | Asegurar que el adaptador Meta recibe bytes sin transformar. |
| Prisma | Sí, con **pool** de conexiones | Usar URL *pooled* (Neon/Supabase) y `attachDatabasePool` de `@vercel/functions` si hace falta. |
| Redis/BullMQ (procesos workers) | **No** como workers persistentes | Ver §5. |
| IMAP IDLE | **No** | Ver §6. |
| Socket.io con estado en memoria | Parcialmente | Ver §7. |
| Escritura en disco local | **No** (solo efímero por invocación) | Adjuntos a almacenamiento de objetos. |
| `setTimeout`/`setInterval` para tareas | No fiable | Colas/Schedules. |

### Límites que hay que diseñar (Fluid compute, doc. 2026-08-24)

| Límite | Hobby | Pro / Enterprise |
| --- | --- | --- |
| Duración máx. de Function | 300 s (default y máx.) | 300 s default, 800 s máx., 1800 s beta (requisitos adicionales) |
| Memoria | 2 GB / 1 vCPU | 2 GB default, hasta 4 GB / 2 vCPU |
| Body de request | 4.5 MB (20 MiB en beta con 4 GB y flag) | ídem |
| Bundle sin comprimir | 250 MB (5 GB en *large functions* beta) | ídem |
| Regiones | una (`iad1` por defecto) | múltiples en Pro/Enterprise |
| Cron Jobs (legacy) | 1 job/día, precisión por hora | 1/min, precisión por minuto |
| Schedules (nuevo sistema) | jitter fijo de 15 min → intervalo mín. 15 min | jitter 1-15 min, intervalo mínimo 1 min |

Costes: Hobby incluye Functions dentro de los límites del plan; Pro cobra **CPU activa** (el tiempo esperando I/O no cuenta) y **memoria aprovisionada**. Base de datos, Redis y provedores de realtime se facturan por separado. Revisar precios vigentes: los planes y beta cambian.

---

## 4. Postgres y Redis administrados

### Postgres (Neon o Supabase)

- Usar el proveedor administrado con **dos cadenas**: una *pooled* (pgBouncer/transaction mode) para las Functions y otra *direct* para migraciones Prisma.
- Habilitar pgvector:

  ```sql
  CREATE EXTENSION IF NOT EXISTS vector;
  CREATE INDEX ON document_chunk USING hnsw (embedding vector_cosine_ops);
  ```

  Neon documenta `CREATE EXTENSION vector` y soporte de índices HNSW/IVFFlat; Supabase ofrece pgvector en sus bases. Comprobar versión del extension en cada proveedor.
- `DATABASE_URL` se guarda como secreto; nunca en el frontend.
- Prisma migrate se ejecuta en CI/deploy o localmente con la URL directa, no desde una Function.

### Redis (Upstash)

- Upstash ofrece Redis sobre HTTP y compatible con ioredis; funciona bien con Functions porque no mantiene conexiones TCP largas.
- `REDIS_URL` apunta al endpoint administrado; para BullMQ conviene modo TCP/ioredis si el proveedor lo soporta, o sustituir BullMQ por Vercel Queues / QStash (§5).
- Usar Redis para: pub/sub entre instancias, presence/typing efímero, dedupe de eventos y caché de configuración de canales.

---

## 5. Colas en serverless

**Lo que NO funciona sin cambios:** un `worker` BullMQ con `process()` escuchando de forma permanente dentro de una Function. La Function se termina al devolver la respuesta o al llegar a `maxDuration`; no hay proceso residente.

Opciones concretas:

| Opción | Cuándo | Detalle |
| --- | --- | --- |
| **Vercel Queues (Beta)** | Migración total a Vercel | Topics duraderos, `at-least-once`, reintentos y `handleCallback`. Configuración en `vercel.json` con `experimentalTriggers: [{ type: 'queue/v2beta', topic: '...' }]`. Sustituye al productor/consumidor BullMQ. |
| **Vercel Workflows** | Flujos multi-paso largos | Pasos duraderos, `sleep` y hooks sin límite de duración de Function. Útil para "enviar → esperar `delivered` → notificar". |
| **Upstash QStash** | Cola HTTP externa simple | Publicar a una Function por HTTP con reintentos y delays. |
| **Worker externo (Fly.io/Railway/Cloud Run)** | Mantener BullMQ | El mismo worker de hoy, conectado a Redis administrado; es la opción más barata de migrar. |

El patrón del `outbox` no cambia: la transacción en Postgres es la fuente de verdad; un productor publica el evento en la cola elegida. La idempotencia (`dedupeKey`, `externalId`) sigue siendo obligatoria porque todas estas colas son *at-least-once*.

---

## 6. IMAP IDLE en serverless: honestidad

Un `IDLE` de IMAP es una conexión TCP abierta que espera eventos del servidor. **No puede vivir dentro de una Vercel Function**: la conexión se cierra al terminar la invocación y RFC 2177 además exige renovarlo cada <29 minutos.

Alternativas, en orden de preferencia:

1. **Worker externo siempre activo** (recomendado para recipient realtime): el mismo módulo `channels/email` ejecutándose fuera de Vercel con Redis administrado. Es la única forma de conservar latencia de segundos con IDLE.
2. **Schedules + polling IMAP**: una Function programada ejecuta `SEARCH UNSEEN` / `SEARCH SINCE` y procesa los UID nuevos. En Hobby, el intervalo mínimo real es de **15 minutos** (jitter fijo); en Pro se puede llegar a 1 minuto.
3. **Push del proveedor**: Microsoft Graph subscriptions y Gmail Push (Pub/Sub) evitan IDLE, pero **cambian el protocolo** y salen del contrato IMAP/SMTP actual; requieren otro adaptador y permisos OAuth2.

Ejemplo de Schedule (sistema nuevo, no legacy `crons`):

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "functions": {
    "api/jobs/email-poll.ts": {
      "experimentalTriggers": [{ "type": "schedule/v1beta" }]
    }
  },
  "schedules": {
    "email-poll": {
      "schedule": "*/15 * * * *",
      "timezone": "UTC",
      "function": "api/jobs/email-poll"
    }
  }
}
```

> `Cron Jobs` (propiedad `crons`) está marcado como **legacy** y será migrado a `Schedules`. En Hobby, una expresión más frecuente que una vez al día falla en el despliegue del Cron Job legacy; con Schedules el límite es de 15 min. No mezclar ambos para la misma tarea.

---

## 7. Realtime: Socket.io en Vercel

**Cambio importante 2026:** Vercel **sí soporta WebSockets** en Functions cuando Fluid compute está activo (por defecto en proyectos nuevos desde el 23-abr-2025; disponible en todos los planes). La documentación oficial incluye un ejemplo con Socket.IO.

Condiciones obligatorias:

1. **Cliente solo WebSocket.** Socket.io por defecto usa HTTP long-polling; en Functions hay que forzar `transports: ['websocket']` y, si el endpoint es una Function, ajustar `path` (p. ej. `/api/socket-io/socket.io`).

   ```ts
   const socket = io('https://<domain>', {
     path: '/api/socket-io/socket.io',
     transports: ['websocket'],
   });
   ```

2. **Sin estado en memoria.** Una conexión queda "pineada" a una instancia, pero una reconexión puede caer en otra. Salas, presence, typing y contadores deben vivir en Redis (o en el adaptador de Socket.io correspondiente). Usar `@socket.io/redis-adapter` con Upstash si se desea broadcast entre instancias.
3. **Reconexión obligatoria.** La conexión se cierra cuando la Function alcanza `maxDuration` (300 s en Hobby). El cliente debe reconectar, re-suscribirse a `inbox:global` / `conversation:<id>` y recargar estado.
4. **Cuidado con el namespace.** El contrato fija namespace `/inbox` y salas por conversación; eso se conserva igual.

Si no se quiere gestionar esta complejidad, alternativas administradas: **Pusher** o **Ably**. En ese caso el backend sigue emitiendo los mismos eventos internos, pero un adaptador los publica al servicio externo y el cliente web/widget usa su SDK. Es un cambio de transporte, no de eventos de negocio.

> Resumen honesto: Socket.io **ya no es imposible** en Vercel, pero el comportamiento es distribuido y efímero. No es un reemplazo transparente de un servidor Socket.io persistente sin adaptar cliente, estado y reconnects.

---

## 8. Cambios que NO funcionan serverless sin modificar

| Elemento actual | Situación | Qué hacer |
| --- | --- | --- |
| Next.js con `server.js` custom | No soportado | Next.js estándar + API separada (contrato ya lo exige). |
| Processo Fastify con `listen()` permanente | No | Exportar `app` como handler; arranque local separado. |
| Worker BullMQ `queue.process()` residente | No | Vercel Queues / QStash / worker externo. |
| IMAP IDLE continuo | No | Worker externo o polling con Schedules. |
| Socket.io con long-polling y memoria local | No | `transports: ['websocket']` + Redis/adaptador externo. |
| Archivos subidos a `./uploads` | No persistentes | S3/R2/Supabase Storage; guardar solo URL en BD. |
| `cron` del sistema operativo | No | Schedules/Cron Jobs de Vercel. |
| Webhooks que requieren respuesta lenta | No | Responder 200 rápido + procesar en cola. |
| Conexiones Prisma sin pool | Riesgo de agotamiento | URL pooled + `attachDatabasePool`. |

---

## 9. Checklist de corte a producción

- [ ] `vercel.json` en raíz con `rootDirectory: apps/web`; build de Next.js pasa en Preview.
- [ ] `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOCKET_URL`, `NEXT_PUBLIC_WIDGET_ID` definidos por entorno.
- [ ] Secretos del backend en el servicio correcto; ninguno con prefijo `NEXT_PUBLIC_`.
- [ ] Postgres administrado con pgvector y URL pooled; migraciones ejecutadas.
- [ ] Redis administrado; colas con reintentos e idempotencia verificada.
- [ ] Webhooks Meta/Telegram/Twilio apuntando al dominio público con HTTPS válido.
- [ ] Verificación de firmas probada en Producción (body crudo).
- [ ] Cliente Socket.io con `transports: ['websocket']`, reconexión y suscripción renovada.
- [ ] Estrategia de email definida (worker externo o polling) y documento actualizado.
- [ ] `GET /health` responde en el despliegue; monitorización de dead-letter activa.
