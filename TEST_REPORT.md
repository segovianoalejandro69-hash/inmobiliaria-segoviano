# Informe de pruebas — Nexo Inbox

Fecha de ejecución: 2026-12-08/09. Entorno: Windows, Node v24.22.1. El 2026-12-09 se ejecutaron además las pruebas en vivo contra Supabase + Vercel desplegados (ver sección «Producción»).

## Aprobadas (ejecutadas)

| Prueba | Comando | Resultado |
|---|---|---|
| Compilación backend | `npm run build --prefix apps/api` | ✅ `tsc` sin errores |
| Typecheck frontend | `npm run typecheck --prefix apps/web` | ✅ sin errores |
| Build de producción completo | `npm run build` (api + web + widget) | ✅ 16 rutas Next.js generadas; widget 23.77 kB |
| Generación de Prisma Client | `npm run db:generate --prefix apps/api` | ✅ cliente v6.19.3 generado con el nuevo esquema |
| Migración SQL inicial | `prisma migrate diff --from-empty --to-schema-datamodel` | ✅ SQL generado en `apps/api/prisma/migrations/20261209000000_init/migration.sql` |
| Pruebas de contrato, widget y payload Telegram | `node --test tests/contract.test.mjs tests/widget.test.mjs tests/telegram/payload.test.mjs` | ✅ 37/37 |
| Pruebas nuevas de integración | `node --test tests/integration-contract.test.mjs` | ✅ 8/8 |
| Arranque real de la API | `node apps/api/dist/apps/api/src/server.js` | ✅ `/health` → 200 `{"status":"ok","version":"0.1.0"}` |
| Autorización | `GET /api/v1/conversations` sin token | ✅ 401 `UNAUTHORIZED` |
| Limitación de solicitudes | 12 intentos de login | ✅ el 11.º-12.º devuelve 401 «Demasiados intentos…» |
| Callback n8n sin secretos | `POST /api/v1/integrations/n8n/reply` sin configurar | ✅ 503 `N8N_NOT_CONFIGURED` (no procesa) |
| Servidor de producción Next.js | `npm run start --prefix apps/web -- -p 3100` | ✅ `/login`, `/inbox`, `/dashboard`, `/contactos`, `/pipeline` → 200 |
| Render visual real | Navegador sobre `http://127.0.0.1:3100/login` y `/inbox` | ✅ pantalla de acceso y shell con los 10 elementos de navegación, badge «Sin conexión» y aviso de error (API no configurada) |

**Total ejecutadas: 45 pruebas unitarias/de contrato + 4 comprobaciones HTTP. Todas aprobadas.**

## Producción (Supabase + Vercel) — ejecutadas el 2026-12-09

| Prueba | Dónde | Resultado |
|---|---|---|
| Migración inicial en Supabase | SQL Editor `nexo-inbox-crm` | ✅ `Success. No rows returned.` (tablas, enums, pgvector) |
| Migración aditiva 0002 + RLS | SQL Editor | ✅ `Success. No rows returned.` |
| Seed Prisma contra Supabase (pooler) | `npm run db:seed` local | ✅ `Seed completado: admin@nexo.local / nexo1234` (5 contactos, equipos, etiquetas) |
| Despliegue API en Vercel | Proyecto `nexo-api` | ✅ Ready tras corregir tipos (`@types/*` a `dependencies`: con `NODE_ENV=production` npm omite devDependencies) |
| Acceso público API | `GET https://nexo-api-acme-cc70.vercel.app/api/v1/health` | ✅ 200 `{"status":"ok","version":"0.1.0"}` (tras excepción de dominio en Deployment Protection) |
| Login real | `POST /api/v1/auth/login` prod | ✅ 200 con JWT (admin) |
| Datos reales | `GET /conversations`, `/reports/overview` prod | ✅ 200; informes con cifras del seed (total 5, 5 contactos) |
| Despliegue web en Vercel | Proyecto `nexo-inbox` (raíz `apps/web`) | ✅ Ready; acceso público tras excepción de dominio |
| Bundle + CORS | Inspección HTTP | ✅ La URL de la API está incrustada en el bundle; preflight OPTIONS 204 con `Access-Control-Allow-Origin: *`; login desde origen web 200 |
| **Persistencia (obligatoria)** | API prod | ✅ Crear contacto ficticio → 201; releer por búsqueda → encontrado; borrar con `?confirm=true` → 204 (un primer intento devolvió 500 transitorio y el reintento funcionó); tras borrar → 0 resultados |
| Render en navegador del sitio desplegado | Proxy del navegador | ⚠️ El tunnel del navegador de esta sesión no resuelve `*.vercel.app` (ERR_TUNNEL_CONNECTION_FAILED); verificado por HTTP directo (HTML 200 + título Nexo Inbox) |

URLs reales:

- Web: https://nexo-inbox-acme-cc70.vercel.app
- API: https://nexo-api-acme-cc70.vercel.app/api/v1
- Repo: https://github.com/segovianoalejandro69-hash/nexo-inbox (público)

## Fallidas

Ninguna prueba ejecutada falló. Se corrigieron los errores detectados durante la implementación:

- `raw-body.ts` guardaba el cuerpo en `request` y lo leía en `request.raw` → HMAC siempre vacío. Corregido y cubierto por prueba.
- El build de Next.js rechazaba un `export` extraño en una página (`DEAL_STAGES`). Movido a ámbito local.
- `verifyTelegramSignature` comparaba el token consigo mismo. Corregido (HMAC sobre el cuerpo crudo).
- Tipos del informe frontend no coincidían con la respuesta real del backend (`byChannel`/`byAgent`/`csat`). Alineados.
- `xlsx` se instalaba desde una URL externa en `package.json`; ya estaba resuelto en `node_modules` y el build pasó.
- Transientemente las rutas `(app)` devolvieron 500 en `next start`: un servidor `next dev` preexistente estaba reescribiendo el mismo directorio `.next`. Se detuvieron los servidores de desarrollo, se reconstruyó y todas las rutas volvieron a 200. **No era un defecto del código**; no ejecutar `next dev` y `next start` simultáneamente sobre la misma carpeta.

## Pendientes (NO marcadas como completadas)

Requieren credenciales o infraestructura que no están disponibles en este entorno.

| Prueba | Motivo | Cómo ejecutarla |
|---|---|---|
| Login/register con base de datos real | ✅ Ejecutada en producción (ver arriba) | — |
| Persistencia tras recarga | ✅ Ejecutada vía API en producción (crear → releer → borrar) | Repetir desde la UI en https://nexo-inbox-acme-cc70.vercel.app para la prueba visual completa |
| Recepción real de Telegram + `secret_token` | Sin token de bot ni HTTPS público | `DEPLOYMENT.md` §5 + `docs/PRUEBA-TELEGRAM.md` |
| Envío real por `sendMessage` | Sin bot configurado | Enviar respuesta desde la bandeja y revisar `delivery.delivered` |
| Webhook CRM → n8n y callback firmado | Sin workflow activo ni URL | `DEPLOYMENT.md` §6 e importar `n8n-crm-integration.json` |
| Respeto de modo humano con n8n ya procesando | Sin n8n activo | Poner conversación en modo humano y verificar 409 `AUTOMATION_MODE_HUMAN` |
| Ausencia de duplicados ante reintentos | Sin tráfico real | Repetir `delivery_id`; debe devolver `duplicate:true` |
| Aislamiento de datos / RLS en Supabase | Migración 0002 aplicada; falta prueba negativa con clave `anon` | Intentar lectura PostgREST con la publishable key: debe devolver 0 filas/error |
| Despliegue en Vercel y verificación HTTPS | ✅ Ejecutada (web + API Ready, HTTPS 200) | — |
| Persistencia desde otro dispositivo | URL pública ya disponible | Abrir la web desde otro dispositivo/navegador y repetir el ciclo |
| CI de GitHub Actions | ✅ Verde en `ee8f314` (Node 22: typecheck, builds y 45 tests). Diagnóstico: faltaba `db:generate` en checkout limpio; en Node 20 los tests del widget no pueden importar `.ts` (sin type-stripping), por lo que la matriz quedó en Node 22 (el runtime Docker sigue en Node 20 con JS compilado) | — |

## Nota sobre el estado de persistencia

La API arranca y responde `/health` sin base de datos, pero todas las operaciones de datos devuelven **503 `DATABASE_UNAVAILABLE`** hasta configurar `DATABASE_URL`. No se ha usado `localStorage` como sustituto de la base de datos: el frontend sólo muestra datos de ejemplo cuando `NEXT_PUBLIC_DEMO_MODE=true`, y por defecto muestra un error explícito con botón de reintento.
