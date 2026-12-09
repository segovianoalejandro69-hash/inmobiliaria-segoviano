# `deploy/vercel` — preparación para la clase de despliegue

Contenido de esta carpeta (área exclusiva del subagente de despliegue):

| Archivo | Para qué sirve |
| --- | --- |
| `api-handler.ts` | Borrador de adaptador serverless de la API Fastify. **No sustituye** a `apps/api`. |
| `vercel-api.json` | `vercel.json` de ejemplo para el proyecto API de Vercel (todo son placeholders). |
| `README.md` | Este checklist. |

La configuración del frontend está en `vercel.json` de la raíz. La guía completa está en `docs/DESPLEGUE-VERCEL.md`. El plan técnico está en `docs/VERCEL.md`.

> **Estado:** solo preparación. No se ha ejecutado ningún despliegue ni se ha contactado con Vercel. No hay secretos reales en estos archivos.

## 1. Convención `API_URL` (importante)

`API_URL` es el **origen** del proyecto API desplegado, p. ej. `https://TU-API.vercel.app`. En los archivos de ejemplo aparece siempre como placeholder `https://TU-API.vercel.app`.

- El frontend consume `NEXT_PUBLIC_API_URL` (por defecto `API_URL/api/v1`) y `NEXT_PUBLIC_SOCKET_URL` (= `API_URL`).
- Los rewrites de `vercel.json` usan `https://TU-API.vercel.app/...` como marcador de posición de `API_URL`.
- **Vercel NO interpola variables de entorno dentro de `vercel.json`.** No escribas `${API_URL}` en un `destination`: no se sustituirá en build. Tienes dos opciones:
  1. **Recomendada:** dejar los rewrites como están y configurar `NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_SOCKET_URL` en el dashboard (el cliente llama directamente a la API; los rewrites quedan como mismo-origen opcional).
  2. Editar a mano los dos `destination` para reemplazar `https://TU-API.vercel.app` por el dominio real, y hacer commit antes de importar el repo.
- Los `NEXT_PUBLIC_*` se incrustan en el bundle **en tiempo de build**: cámbialos → vuelve a desplegar.
- Nunca pongas `JWT_SECRET`, `DATABASE_URL`, `REDIS_URL` ni tokens de canales en `NEXT_PUBLIC_*` ni en `vercel.json`.

## 2. Checklist antes de la clase

### Frontend (raíz `vercel.json`)
- [x] `framework: "nextjs"`, `rootDirectory: "apps/web"`.
- [x] `installCommand: "npm install"` (hay `apps/web/package-lock.json`).
- [x] `buildCommand: "npm run build"`, `outputDirectory: ".next"` (ruta relativa a `rootDirectory`).
- [x] Rewrites a `https://TU-API.vercel.app` (placeholder de `API_URL`).
- [x] Headers de seguridad: `nosniff`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`, `HSTS`.
- [ ] Comprobar que el build local pasa: `npm install --prefix apps/web && npm run build --prefix apps/web`.
- [ ] Decidir si se usa opción 1 o 2 del apartado `API_URL` y, si procede, sustituir el placeholder.
- [ ] Añadir CSP solo cuando se tenga estrategia de `nonce` (Next.js usa scripts inline; una CSP estricta sin nonce rompe la hidratación).

### API (`deploy/vercel/api-handler.ts`)
- [ ] Confirmar con BACKEND el export real de la app (`default`, `app` o `createApp()`) y actualizar `NEXO_API_APP_MODULE`.
- [ ] Instalar dependencias: `npm install --prefix apps/api @fastify/aws-lambda @vercel/functions` y `@types/node` como devDependency.
- [ ] Sustituir el `import()` dinámico del borrador por un import estático resuelto por el bundler de Vercel.
- [ ] Copiar el handler a `api/index.ts` del proyecto API y aplicar `vercel-api.json` como `vercel.json`.
- [ ] Verificar que no se llama a `listen()` en serverless y que los webhooks leen el body crudo.
- [ ] Definir estrategia de colas (Vercel Queues/QStash/worker externo) y de IMAP (worker externo o Schedules).
- [ ] Definir Socket.io con Fluid compute, `transports: ['websocket']` y adaptador Redis.
- [ ] Revisar `maxDuration` (60 s en el ejemplo; 300 s Hobby, hasta 800 s Pro).

### Datos y secretos
- [ ] Supabase: crear proyecto, ejecutar migraciones con la URL directa y habilitar `vector`.
- [ ] Usar `DATABASE_URL` **pooled** para las Functions.
- [ ] `REDIS_URL` de proveedor administrado (Upstash).
- [ ] Todas las secretas en Project Settings → Environment Variables; ninguna con prefijo `NEXT_PUBLIC_*`.

### Verificación tras desplegar
- [ ] `GET https://TU-API.vercel.app/health` → `{ "status": "ok", ... }`.
- [ ] Las 7 pantallas de la UI responder en el dominio de Vercel (ver guía).
- [ ] `POST /auth/login` y una lectura `/api/v1/conversations` desde el frontend desplegado.
- [ ] Webhook de un canal con firma válida y reintento duplicado (idempotencia).

## 3. Limitaciones conocidas (para revisar en clase)

1. BullMQ residente no sobrevive a una Function: usar colas administradas o worker externo.
2. IMAP IDLE no puede vivir en una Function: worker externo o polling con Schedules.
3. Socket.io necesita Fluid compute, WebSocket puro, Redis para estado y reconexión del cliente.
4. `maxDuration`: la Function se corta; los webhooks deben responder rápido y encolar.
5. Sistema de archivos efímero: adjuntos en almacenamiento de objetos.
6. Prisma sin pool agota conexiones en serverless: URL pooled + `attachDatabasePool`.
7. Los rewrites de `vercel.json` son estáticos: no hay interpolación de variables de entorno.
8. El rewrite de `/socket.io/:path*` no garantiza el upgrade WebSocket; el cliente debe apuntar a `NEXT_PUBLIC_SOCKET_URL` directamente.
9. `docs/VERCEL.md` usa `pnpm` y `outputDirectory: apps/web/.next` como contenido previsto; la configuración real de esta raíz usa `npm` y `.next` porque `rootDirectory` ya es `apps/web`. Revisar cuál prevalece en clase.
10. Los planes, límites y nombres de producto de Vercel cambian: verificar en documentación oficial antes de ejecutar el despliegue.
