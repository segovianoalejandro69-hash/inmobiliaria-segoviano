# Integración continua y despliegue en GitHub Actions

Estado: **archivos listos para la clase, sin activar los despliegues**. Los tres workflows viven en `.github/workflows/` y siguen las decisiones de `CONTRATO.md` y `docs/VERCEL.md` (frontend Next.js estándar, backend migrable a serverless).

## Resumen

| Workflow | Archivo | Disparador | ¿Necesita Secrets? | Estado |
| --- | --- | --- | --- | --- |
| CI | `ci.yml` | `push` y `pull_request` a `main` | No | **Activo** |
| Deploy web | `deploy-web.yml` | `workflow_dispatch` manual | Sí (3 de Vercel) | Plantilla, pasos comentados |
| Deploy API | `deploy-api.yml` | `workflow_dispatch` manual | Sí + adaptador serverless | Plantilla, pasos comentados |

Ningún archivo contiene valores reales de credenciales: solo **nombres** de Secrets (`${{ secrets.NOMBRE }}`) y, en los workflows de despliegue, dentro de bloques comentados.

---

## 1. `ci.yml` — comprobación de código

Objetivo: fallar antes de mergear si el código no compila o rompe los tests. No despliega nada y **no lee ningún Secret**, así que es seguro activarlo desde el primer día.

- **Disparadores:** `push` a `main` y `pull_request` a `main`.
- **Matriz:** Node `20` y `22` (el `engines.node` del `package.json` exige `>=20`).
- **Caché:** `actions/setup-node@v4` con `cache: npm`. Se declaran los cuatro `package-lock.json` (raíz y tres apps) porque este repositorio no es un workspace npm único.
- **Permisos:** `contents: read` (mínimo privilegio).
- **Concurrency:** cancela ejecuciones anteriores del mismo `ref` al llegar un commit nuevo.

Secuencia de pasos:

1. `actions/checkout@v4`.
2. Configurar Node con caché de npm.
3. `npm run install:all` — instala dependencias de `apps/api`, `apps/web`, `apps/widget` y la raíz (script definido en el `package.json` raíz).
4. `npm run typecheck --prefix apps/api` — TypeScript estricto de la API.
5. `npm run build --prefix apps/api` — compilación `tsc` (los tipos de `packages/shared` se compilan desde fuente).
6. `npm run build --prefix apps/web` — build de Next.js.
7. `npm run build --prefix apps/widget` — build del bundle IIFE (`tsc --noEmit && vite build`).
8. `node --test tests/*.test.mjs` — tests del contrato y del widget con el test runner nativo de Node.

> La API no tiene script `test` propio: los tests están en `tests/*.test.mjs` en la raíz y se ejecutan con `node --test`. Si en el futuro se añaden tests dentro de `apps/api`, convocarlos desde aquí.

---

## 2. `deploy-web.yml` — plantilla de Vercel para `apps/web`

Disparador: `workflow_dispatch` (Manual → Run workflow), con un parámetro `target` (`preview` por defecto, o `production`).

El workflow tiene pasos activos inocuos (checkout y un `echo`) y el bloque real de despliegue **comentado** con el marcador `ACTIVAR DESPLIEGUE`. Cuando se descomente, hará:

1. Configurar Node 20 e instalar la CLI de Vercel.
2. `vercel pull --yes --environment="$VERCEL_TARGET" --token="$VERCEL_TOKEN"` para traer la configuración del proyecto.
3. `vercel build [--prod]` y `vercel deploy --prebuilt [--prod]`.

El proyecto de Vercel debe apuntar a `apps/web` (`rootDirectory` en `vercel.json`); la compilación y las variables `NEXT_PUBLIC_*` se resuelven con la configuración del proyecto en Vercel, no desde este repositorio.

**No activar hasta haber configurado los Secrets de la tabla siguiente y haber visto el CI en verde.**

---

## 3. `deploy-api.yml` — plantilla de Vercel para la API

Igual estructura que la anterior, con `workflow_dispatch` y el mismo parámetro `target`. El bloque de despliegue también está comentado.

Requisitos previos **antes** de descomentarlo:

- Un **adaptador serverless** en `deploy/vercel/` (por ejemplo `deploy/vercel/api/index.ts`) que exporte la app Fastify como handler, siguiendo `docs/VERCEL.md` §3. Esa carpeta todavía no existe: debe crearla el área de backend/infra en la fase F6.
- Un proyecto de Vercel para la API distinto del frontend y su `VERCEL_API_PROJECT_ID`.
- `DATABASE_URL` con cadena **pooled**, Redis administrado y estrategia definida para BullMQ/IMAP/Socket.io (ver `docs/VERCEL.md` §§4-7).

La plantilla incluye un paso comentado que verifica que el adaptador exista y falla con un mensaje claro si no está. Las variables del bloque `env:` solo están disponibles durante el build: las variables que la API necesita **en ejecución** hay que configurarlas también en Vercel → Project Settings → Environment Variables (o con `vercel env add <NOMBRE>`). Ninguna variable de backend debe llevar el prefijo `NEXT_PUBLIC_`.

---

## 4. Configurar los Secrets en GitHub

Ruta en el repositorio: **Settings → Secrets and variables → Actions → New repository secret**.

- El nombre es exactamente el de la tabla (en mayúsculas, con guion bajo).
- El valor se pega una sola vez; GitHub nunca lo muestra de nuevo.
- Un Secret se puede actualizar con **Update secret**; borrarlo no revoca el token en el proveedor (revócalo allí si se filtró).
- Para workflows de entornos distintos se pueden usar **Environments** con sus propios secrets, pero esta plantilla usa secrets de repositorio para simplificar la primera clase.
- Nunca escribir un valor en el YAML, en un commit, en un log ni en un `echo`. Los workflows solo referencian el nombre.

### Secretos necesarios

| Secreto | Lo usa | Para qué | Activación |
| --- | --- | --- | --- |
| `VERCEL_TOKEN` | Deploy web y API | Token de la CLI de Vercel para `pull` / `build` / `deploy` | Antes de descomentar los deploys |
| `VERCEL_ORG_ID` | Deploy web y API | ID de la organización/equipo de Vercel | Antes de descomentar los deploys |
| `VERCEL_PROJECT_ID` | Deploy web | ID del proyecto de Vercel de `apps/web` | Antes de activar deploy web |
| `VERCEL_API_PROJECT_ID` | Deploy API | ID del proyecto de Vercel de la API (si es distinto) | Antes de activar deploy API |
| `DATABASE_URL` | Deploy API / runtime | Cadena de conexión a Postgres (usar URL pooled) | Antes de activar deploy API |
| `REDIS_URL` | Deploy API / runtime | Redis administrado para colas y caché | Antes de activar deploy API |
| `JWT_SECRET` | Deploy API / runtime | Firma de tokens JWT | Antes de activar deploy API |
| `CORS_ORIGIN` | Deploy API / runtime | Origen permitido por el frontend/widget | Antes de activar deploy API |
| `TELEGRAM_BOT_TOKEN` | Deploy API / runtime | Canal Telegram (`setWebhook` y envío) | Cuando se active el canal |
| `WHATSAPP_ACCESS_TOKEN` | Deploy API / runtime | WhatsApp Cloud API | Cuando se active el canal |
| `WHATSAPP_VERIFY_TOKEN` | Deploy API / runtime | Verificación del webhook de WhatsApp | Cuando se active el canal |
| `WHATSAPP_WABA_ID`, `WHATSAPP_PHONE_NUMBER_ID` | Deploy API / runtime | Identificadores de WhatsApp | Cuando se active el canal |
| `META_APP_SECRET` | Deploy API / runtime | Firma HMAC de webhooks de Meta | Cuando se active el canal |
| `META_APP_ID`, `META_PAGE_ACCESS_TOKEN`, `INSTAGRAM_ACCOUNT_ID` | Deploy API / runtime | Instagram / Messenger | Cuando se active el canal |
| `EMAIL_IMAP_USER`, `EMAIL_IMAP_PASSWORD`, `EMAIL_SMTP_USER`, `EMAIL_SMTP_PASSWORD` | Deploy API / runtime | Canal email (IMAP/SMTP) | Cuando se active el canal |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` | Deploy API / runtime | Canal voz | Cuando se active el canal |
| `OPENAI_API_KEY` | Deploy API / runtime | Motor de IA (si `AI_PROVIDER=openai`) | Solo si se usa IA externa |
| `SLACK_WEBHOOK_URL` | Deploy API / runtime | Notificaciones de dead-letter | Opcional |
| `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOCKET_URL`, `NEXT_PUBLIC_WIDGET_ID` | Deploy web (Vercel) | URLs públicas del frontend | En Vercel, no como Secret de GitHub |

> Los secretos de canales y de base de datos se configuran **en el servicio que ejecuta la API** (Vercel → Environment Variables o el servicio externo). La tabla los enumera porque el workflow de API los referencia como placeholders, pero GitHub Actions no los inyecta automáticamente en una Function desplegada.

**CI no necesita ninguno de estos Secrets.** Si se añade un paso en CI que lea un Secret, se rompe el principio de "CI sin credenciales" y hay que revisarlo.

---

## 5. Orden recomendado de activación (próxima clase)

1. **CI primero.** El archivo `ci.yml` ya está activo. Abrir un PR a `main`, comprobar que los dos jobs de la matriz pasan y que no hay secretos implicados. Opcional: añadir protección de rama en `Settings → Branches` exigiendo el check de CI antes de mergear.
2. **Deploy web después.** Crear los tres Secrets de Vercel de la tabla (token, org y project ID de `apps/web`), descomentar el bloque `ACTIVAR DESPLIEGUE`, ejecutar el workflow manualmente con `target=preview` y verificar el preview. Solo entonces probar `production`.
3. **API al final.** Crear `deploy/vercel/` con el adaptador serverless, configurar el proyecto de API y sus variables de runtime, añadir `VERCEL_API_PROJECT_ID`, y descomentar su bloque. Probar `preview` antes que `production` y confirmar que `GET /health` responde y que ningún secreto aparece en el bundle del navegador.

Si un paso falla, **no** reintentar con valores pegados en el YAML: actualizar el Secret en GitHub o la variable en Vercel y volver a lanzar el workflow.

---

## 6. Verificación local de los archivos

Comprobaciones rápidas antes de la clase:

```bash
# Los tres YAML deben existir y no contener valores de credenciales
type .github\workflows\ci.yml
type .github\workflows\deploy-web.yml
type .github\workflows\deploy-api.yml

# Comandos que ejecuta CI, replicables en local
npm run install:all
npm run typecheck --prefix apps/api
npm run build --prefix apps/api
npm run build --prefix apps/web
npm run build --prefix apps/widget
node --test tests/*.test.mjs
```

En GitHub: **Actions → CI → Run workflow** no aplica (es automático); para los despliegues usar **Actions → Deploy Web / Deploy API → Run workflow** y elegir `preview`.
