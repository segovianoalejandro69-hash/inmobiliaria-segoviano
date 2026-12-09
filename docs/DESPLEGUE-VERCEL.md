# Despliegue en Vercel — guía para la próxima clase

**Estado:** guía de preparación. No se ha ejecutado ningún despliegue real ni se ha contactado con Vercel. Todos los dominios y credenciales que aparecen son **placeholders** (`https://TU-API.vercel.app`, `https://TU-FRONTEND.vercel.app`). La fecha de revisión de plataforma de `docs/VERCEL.md` es 2026-11-27: **verificar límites y nombres de producto en la documentación oficial antes de ejecutar**.

---

## 0. Orden recomendado

```text
1. GitHub  → 2. Supabase (+ Redis)  → 3. Vercel  → 4. Dominio y verificación
```

¿Por qué este orden? Vercel necesita un repo importable y, para que la API funcione, necesita la `DATABASE_URL` y la `REDIS_URL` ya creadas. Los `NEXT_PUBLIC_*` se incrustan en el bundle en tiempo de build: si las variables de entorno no existen antes de compilar, habrá que redesplegar.

---

## 1. Paso 1 — GitHub

1. Publicar el repositorio siguiendo `docs/PUBLICAR.md` (`npm run publish:github` con `GITHUB_TOKEN`, `GITHUB_OWNER`, `GITHUB_REPO`, `GITHUB_PRIVATE`).
2. Confirmar que en `main` están:
   - `vercel.json` (raíz), `.env.example`, `package.json`, `apps/web/**`, `apps/api/**`, `packages/shared/**`, `deploy/vercel/**`.
   - **NO** está `.env` ni `.env.local` (están en `.gitignore`).
3. Copiar la URL: `https://github.com/TU-USUARIO/nexo-inbox`.

> Si el repo es privado, Vercel solicitará autorización de la app de GitHub; eso se hace en la clase, no aquí.

---

## 2. Paso 2 — Supabase (y Redis)

1. Crear proyecto en Supabase → región cercana a la de Vercel (por defecto `iad1` si se usa una sola región).
2. Copiar **dos** cadenas de Postgres:
   - **URL directa** (session mode / psql) → solo para migraciones y seed, **nunca** para las Functions.
   - **URL pooled** (transaction mode, pgBouncer) → valor de `DATABASE_URL` en la API desplegada.
3. Habilitar extensión y índice para RAG:

   ```sql
   CREATE EXTENSION IF NOT EXISTS vector;
   CREATE INDEX IF NOT EXISTS document_chunk_embedding_idx
     ON document_chunk USING hnsw (embedding vector_cosine_ops);
   ```

4. Ejecutar migraciones **antes** de desplegar la API, con la URL directa:

   ```bash
   set DATABASE_URL=postgresql://TU-USUARIO:TU-PASSWORD@TU-HOST:6543/postgres
   npm run db:migrate --prefix apps/api
   ```

   (En PowerShell: `$env:DATABASE_URL="..."`).
5. Redis administrado (p. ej. Upstash): crear instancia y copiar `REDIS_URL`. Para BullMQ hace falta compatible con ioredis/TCP; para pub/sub y presence HTTP basta.
6. Guardar estas cadenas en un gestor de secretos o en el dashboard de Vercel **más adelante**, jamás en un archivo del repo.

---

## 3. Paso 3 — Vercel

### 3.1 Importar el repositorio

1. Vercel → **Add New… → Project** → importar `https://github.com/TU-USUARIO/nexo-inbox`.
2. **Root Directory: `apps/web`** ← paso crítico. Es donde vive el `package.json` de Next.js.
3. Framework detection debe mostrar **Next.js**. La configuración de la raíz (`vercel.json`) ya fija:

   | Ajuste | Valor | Comentario |
   | --- | --- | --- |
   | Framework | `nextjs` | Sin custom server (exigido por `CONTRATO.md`). |
   | Root Directory | `apps/web` | Comandos y `outputDirectory` se resuelven desde aquí. |
   | Install Command | `npm install` | Existe `apps/web/package-lock.json`. |
   | Build Command | `npm run build` | Equivale a `next build`. |
   | Output Directory | `.next` | Relativo a `apps/web`, **no** `apps/web/.next`. |

4. Node.js 20.x (el repo declara `engines.node >= 20`).
5. **Deploy** en Preview primero. Si el build falla, revisar los logs antes de tocar Production.

> Nota para clase: `docs/VERCEL.md` muestra un contenido previsto con `pnpm` y `outputDirectory: apps/web/.next`. La configuración real de la raíz usa `npm` y `.next` porque `rootDirectory: apps/web` ya sitúa la ejecución dentro de esa carpeta. Revisar cuál de las dos versiones se adopta como fuente de verdad.

### 3.2 Variables de entorno del proyecto frontend

Project Settings → Environment Variables. Marcar Development / Preview / Production según corresponda.

| Variable | Valor de ejemplo (placeholder) | Dónde | Notas |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | `https://TU-API.vercel.app/api/v1` | Proyecto web | Se incrusta en el bundle; cambiar → redesplegar. |
| `NEXT_PUBLIC_SOCKET_URL` | `https://TU-API.vercel.app` | Proyecto web | Debe ser el origen de la API, sin `/api/v1`. |
| `NEXT_PUBLIC_WIDGET_ID` | `nexo-default` | Proyecto web | Valor público. |

**Nunca** definir en el proyecto web: `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, tokens de canales, `OPENAI_API_KEY`. Cualquier variable con prefijo `NEXT_PUBLIC_*` viaja al navegador.

### 3.3 Variables de entorno del proyecto API / backend

Configurarlas en el proyecto de Vercel que ejecute la API (o en el servicio externo si la API sigue en Fly.io/Railway/Cloud Run en esta fase):

| Grupo | Variables | Valor de ejemplo |
| --- | --- | --- |
| Core | `DATABASE_URL` | `postgresql://TU-USUARIO:TU-PASSWORD@TU-HOST:6543/postgres?pgbouncer=true` (pooled) |
| Core | `DIRECT_URL` | URL directa de Supabase (solo migraciones; opcional si se migró en local) |
| Core | `REDIS_URL` | `rediss://default:TU-PASSWORD@TU-HOST:6380` |
| Core | `JWT_SECRET` | generar con `openssl rand -base64 48` — **no** usar el de `.env.example` |
| Core | `CORS_ORIGIN` | `https://TU-FRONTEND.vercel.app` |
| Core | `PORT`, `NODE_ENV` | solo para arranque local; en Vercel no hace falta `PORT` |
| IA | `AI_PROVIDER`, `AI_MODEL`, `OPENAI_API_KEY`, `OLLAMA_URL` | `none`, `gpt-4o-mini`, (vacío), `http://localhost:11434` |
| WhatsApp | `WHATSAPP_WABA_ID`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_VERIFY_TOKEN` | vacíos → canal `sin_configurar` |
| Meta | `META_APP_ID`, `META_APP_SECRET`, `META_PAGE_ACCESS_TOKEN`, `INSTAGRAM_ACCOUNT_ID` | vacíos → `sin_configurar` |
| Telegram | `TELEGRAM_BOT_TOKEN` | vacío → `sin_configurar` |
| Email | `EMAIL_IMAP_HOST`, `_PORT`, `_USER`, `_PASSWORD`, `_TLS`; `EMAIL_SMTP_HOST`, `_PORT`, `_USER`, `_PASSWORD`, `EMAIL_FROM` | vacíos → `sin_configurar` |
| Twilio | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` | vacíos → `sin_configurar` |
| Avisos | `SLACK_WEBHOOK_URL` | vacío → sin alertas de dead-letter |
| Adaptador (solo borrador) | `NEXO_API_APP_MODULE` | ruta al módulo que exporta la app Fastify |

Regla de oro: los canales sin credenciales deben aparecer como `sin_configurar` y **no** romper el arranque (ver `CONTRATO.md`).

### 3.4 `API_URL` y los rewrites

`API_URL` = origen del proyecto API, p. ej. `https://TU-API.vercel.app`. En `vercel.json` aparece como placeholder en los `destination`.

- Vercel **no interpola** variables de entorno dentro de `vercel.json`: no escribas `${API_URL}`.
- Opción recomendada: configurar `NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_SOCKET_URL` y dejar los rewrites como mismo-origen opcional.
- Opción alternativa: reemplazar a mano `https://TU-API.vercel.app` por el dominio real en los dos rewrites y hacer commit antes de importar.
- El rewrite de `/socket.io/:path*` **no garantiza** el upgrade WebSocket; el cliente debe conectar directamente a `NEXT_PUBLIC_SOCKET_URL`.

### 3.5 Build

1. Comprobar en local antes de subir:

   ```bash
   npm install --prefix apps/web
   npm run build --prefix apps/web
   ```

2. En Vercel: **Deployments → Build Logs**. Verificar que detecta `nextjs` y que el output es `.next`.
3. Si se cambia cualquier `NEXT_PUBLIC_*`: **Redeploy** (no basta con guardar la variable).

### 3.6 API serverless (solo si se hace la Fase C en clase)

Los archivos de apoyo están en `deploy/vercel/`:

1. Instalar en la API: `npm install --prefix apps/api @fastify/aws-lambda @vercel/functions` y `@types/node` (dev).
2. Confirmar el export de la app Fastify (`default`, `app` o `createApp()`) con el subagente de BACKEND y actualizar `NEXO_API_APP_MODULE`.
3. Copiar `deploy/vercel/api-handler.ts` a `api/index.ts` del proyecto API; usar `deploy/vercel/vercel-api.json` como `vercel.json` de ejemplo.
4. Sustituir el `import()` dinámico del borrador por un import estático que el bundler pueda resolver.
5. Ajustar `maxDuration` (60 s en el ejemplo; 300 s Hobby, hasta 800 s Pro).
6. Verificar body crudo en webhooks, URL pooled de Prisma y estrategia de colas/IMAP/realtime (ver §6).

---

## 4. Paso 4 — Dominio

1. Project Settings → **Domains** → añadir `TU-FRONTEND.vercel.app` (dominio de Vercel) y, si aplica, `www.TU-DOMINIO.com`.
2. Para dominio propio: configurar registros DNS CNAME/A según indique Vercel y esperar el certificado TLS.
3. Actualizar `CORS_ORIGIN` en la API con el dominio **definitivo**, y `NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_SOCKET_URL` si el dominio de la API cambia → **redesplegar ambos proyectos**.
4. Registrar las URLs públicas de webhooks en cada proveedor (Meta, Telegram, Twilio), siempre HTTPS:
   - `https://TU-API.vercel.app/api/v1/webhooks/whatsapp`
   - `https://TU-API.vercel.app/api/v1/webhooks/telegram`
   - etc. (ver `docs/INTEGRACIONES.md`).

---

## 5. Paso 5 — Verificación

### 5.1 Salud de la API

```bash
curl https://TU-API.vercel.app/health
# esperado: { "status": "ok", "version": "..." }
```

Comprobar también `GET /api/v1/inboxes` → exactamente una bandeja con `id: "global"`.

### 5.2 Las 7 rutas de la UI

Según `docs/DESIGN.md`, las 7 pantallas a verificar en el dominio de Vercel. Todas deben cargar sin errores en consola (el fallback a datos de demostración es esperado si la API aún no está desplegada):

| # | Ruta | Qué comprobar |
| --- | --- | --- |
| 1 | `/login` | Formulario, opción «Explorar en modo demo», login real si hay API. |
| 2 | `/inbox` | Bandeja única, filtros por canal, hilo, envío de mensaje y Socket.io. |
| 3 | `/contactos` | Tabla buscable, detalle lateral, edición optimista. |
| 4 | `/config/integraciones` | 8 tarjetas de canal, estados `activo` / `sin_configurar`, secretos enmascarados, botón «Probar conexión». |
| 5 | `/config/equipos` | Equipos, horarios, reglas de reparto y automatizaciones. |
| 6 | `/informes` | KPIs y gráficas SVG propias (sin librerías externas). |
| 7 | `/ayuda` | Buscador, artículos y preguntas frecuentes. |

Además: `/` debe redirigir a `/inbox` (comprobación extra, no cuenta como pantalla).

### 5.3 Comprobaciones funcionales mínimas

- [ ] `POST /api/v1/auth/login` desde el frontend desplegado y navegación autenticada.
- [ ] `GET /api/v1/conversations` devuelve datos reales (no mock) cuando la API está activa.
- [ ] Webhook con firma válida → 200 rápido; con firma inválida → 4xx sin efectos.
- [ ] Reintento del mismo `externalId` → **no** duplica el mensaje.
- [ ] Socket.io: evento `message:new` llega al navegador; tras `maxDuration` reconecta y re-suscribe.
- [ ] Sin secretos en el bundle: buscar `JWT_SECRET` / `DATABASE_URL` en el JS servido (no debe aparecer).

---

## 6. Limitaciones y cosas a revisar en clase

1. **BullMQ:** un worker `process()` residente no sobrevive a una Function. Valorar Vercel Queues (beta), QStash o mantener worker externo.
2. **IMAP IDLE:** conexión TCP abierta imposible en Function. Worker externo siempre activo o Schedules con polling (mínimo real 15 min en Hobby, 1 min en Pro).
3. **WebSockets:** requieren Fluid compute; cliente con `transports: ['websocket']`, salas/presence/typing en Redis y reconexión obligatoria. El namespace `/inbox` y las salas del contrato se conservan.
4. **maxDuration:** 300 s Hobby; 300 s por defecto y hasta 800 s en Pro (1800 s en beta con requisitos extra). Los webhooks responden rápido y encolan.
5. **Disco efímero:** `./uploads` no persiste → Supabase Storage/S3/R2; en BD solo URL, MIME y nombre.
6. **Prisma:** sin pool se agotan conexiones → URL pooled y `attachDatabasePool` si hace falta; migraciones fuera de la Function.
7. **Rewrites estáticos:** `vercel.json` no interpola `API_URL`; decidir opción en §3.4.
8. **CSP:** no añadir una política estricta sin `nonce`; Next.js usa scripts inline y se rompería la hidratación.
9. **Variables públicas:** cualquier `NEXT_PUBLIC_*` se incrusta en el build; cambiarlas exige redesplegar y nunca deben contener secretos.
10. **Fase de migración:** en esta clase lo esperable es frontend en Vercel + API como servicio externo; la API serverless es Fase C y el borrador de `deploy/vercel` no sustituye al backend.
11. **Plataforma cambiante:** planes, límites, betas y nombres (`Cron Jobs` → `Schedules`) pueden haber cambiado desde 2026-11-27; verificar antes de ejecutar.
12. **Divergencia de documentos:** `docs/VERCEL.md` usa `pnpm` y `outputDirectory: apps/web/.next`; el `vercel.json` real usa `npm` y `.next` con `rootDirectory: apps/web`. Acordar la versión canónica en clase.

---

## 7. Archivos preparados por este subagente

- `vercel.json` (raíz): configuración del frontend, JSON válido, sin secretos.
- `deploy/vercel/api-handler.ts`: borrador de adaptador serverless (no desplegado).
- `deploy/vercel/vercel-api.json`: configuración de ejemplo para el proyecto API.
- `deploy/vercel/README.md`: checklist de preparación.
- `docs/DESPLEGUE-VERCEL.md`: esta guía.

No se ha contactado con Vercel ni ejecutado despliegues reales.
