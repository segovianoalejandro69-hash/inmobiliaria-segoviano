# Prueba en vivo del canal Telegram — Nexo Inbox

Guía para la clase práctica. Objetivo: recibir un mensaje real/simulado de Telegram, verificar que el webhook se acepta (HTTP 200) y que la conversación aparece en el inbox único de Nexo.

> **Seguridad — leer antes de empezar**
> - **Nunca pegues el token del bot ni el secreto del webhook en el código, en `docs/`, en un issue ni en un commit.** Solo en variables de entorno del proceso.
> - `.env` debe estar en `.gitignore`. Nunca subas un `.env` con valores reales.
> - El smoke test **nunca imprime** el token, el secreto ni el JWT de sesión; solo muestra una máscara tipo `****abcd`.
> - El script **no llama a Telegram salvo que tú lo actives explícitamente** con `TELEGRAM_REAL=true` junto con token y URL pública. En modo `--mock` no hace ninguna llamada de red.

---

## 0. Requisitos previos

- Node >= 18 (usa `fetch` global).
- API de Nexo arrancada en `http://localhost:3001` con `DATABASE_URL` accesible y el usuario administrador creado.
- Acceso a internet para crear el bot y, si se quiere prueba real, un túnel HTTPS público.

Comprobación rápida del banco de pruebas (sin red, funciona aunque la API esté apagada):

```bash
node --test tests/telegram/*.test.mjs
node scripts/telegram-smoke.mjs --mock
```

Ambos deben terminar con código de salida `0`.

---

## 1. Crear el bot con @BotFather

1. En Telegram, abre el chat con **@BotFather**.
2. Envía `/newbot`.
3. Elige el nombre visible (p. ej. `Nexo Inbox Prueba`).
4. Elige un username que termine en `bot` (p. ej. `nexo_inbox_prueba_bot`).
5. BotFather devolverá un token con forma `123456789:ABC...`. **Cópialo solo en tu variable de entorno**, no en un archivo del repo.
6. (Opcional) `/setdescription` y `/setcommands` para dejar el bot presentable.

Guarda el token en la variable de entorno del proceso que arranca la API:

```bash
# Windows PowerShell (la sesión actual; no escribir el valor en un .env versionado)
$env:TELEGRAM_BOT_TOKEN = "<TOKEN_DE_BOTFATHER>"

# macOS / Linux
export TELEGRAM_BOT_TOKEN="<TOKEN_DE_BOTFATHER>"
```

Para que la API lo vea de forma persistente, añade `TELEGRAM_BOT_TOKEN=` a tu `.env` local (nunca al repo). Reinicia la API después.

Comprueba en los logs de arranque que el canal no queda en `sin_configurar`, o consulta `GET /api/v1/integrations` con un token de ADMIN.

---

## 2. Elegir el secreto del webhook

Telegram envía la cabecera `X-Telegram-Bot-Api-Secret-Token` en cada actualización. Nexo la verifica antes de procesar. Genera un valor aleatorio **en la sesión**, sin guardarlo en archivos:

```bash
# macOS / Linux
openssl rand -hex 24

# Windows PowerShell
[Convert]::ToHexString([guid]::NewGuid().ToByteArray()) + [Convert]::ToHexString([guid]::NewGuid().ToByteArray())
```

Guárdalo en `TELEGRAM_WEBHOOK_SECRET` para el smoke test:

```bash
$env:TELEGRAM_WEBHOOK_SECRET = "<SECRETO_GENERADO>"     # PowerShell
export TELEGRAM_WEBHOOK_SECRET="<SECRETO_GENERADO>"     # macOS / Linux
```

**Importante — cómo verifica Nexo:** `TelegramAdapter.verify` compara la cabecera `X-Telegram-Bot-Api-Secret-Token` con el **secreto configurado en `setWebhook`** (`TELEGRAM_WEBHOOK_SECRET` / credencial `secret_token`). El bot token solo se usa como compatibilidad si no hay secreto. Ambos valores deben coincidir para que el smoke test devuelva 200:

- **Opción recomendada:** genera un secreto propio y úsalo en `TELEGRAM_WEBHOOK_SECRET` y en `setWebhook(secret_token=...)`. El script lo muestra enmascarado, nunca en claro.
- El bot token (`TELEGRAM_BOT_TOKEN`) ya **no** se usa como secreto de verificación: sirve solo para `setWebhook` y para enviar mensajes. Puedes dejarlo en el entorno de la API sin que afecte a la validación.

Si el webhook responde `401 INVALID_SIGNATURE`, la causa casi siempre es esta discrepancia.

---

## 3. Configurar el resto de variables del smoke test

| Variable | Valor por defecto | Para qué sirve |
| --- | --- | --- |
| `API_URL` | `http://localhost:3001` | Base de la API. También acepta `.../api/v1`. |
| `ADMIN_EMAIL` | `admin@nexo.local` | Usuario con rol ADMIN/SUPERVISOR para consultar integraciones. |
| `ADMIN_PASSWORD` | `nexo1234` | Contraseña de ese usuario. |
| `TELEGRAM_WEBHOOK_SECRET` | *(vacío)* | Obligatoria para el modo live; se envía en la cabecera secreta. |
| `TELEGRAM_MESSAGE_ID` | ID único por ejecución | Cambiarlo permite generar un mensaje nuevo y comprobar que no se duplica el anterior. |
| `TELEGRAM_REAL` | *(vacío)* | Poner `true` para autorizar `setWebhook` (red externa). |
| `TELEGRAM_BOT_TOKEN` | *(vacío)* | Solo con `TELEGRAM_REAL=true`. |
| `PUBLIC_WEBHOOK_URL` | *(vacío)* | Solo con `TELEGRAM_REAL=true`; URL HTTPS pública terminada en `/api/v1/webhooks/TELEGRAM`. |

El secreto de sesión se pasa en la cabecera `Authorization: Bearer <JWT>`; el JWT tampoco se imprime.

---

## 4. Exponer la API por HTTPS (túnel)

Telegram solo acepta URLs HTTPS públicas para `setWebhook`. En clase puedes usar un túnel temporal sobre el puerto 3001, por ejemplo:

```bash
# Cloudflare Tunnel (ejemplo)
cloudflared tunnel --url http://localhost:3001

# localtunnel (ejemplo)
npx localtunnel --port 3001
```

Copia la URL HTTPS que te den y construye el destino:

```
https://<TU-TUNEL>/api/v1/webhooks/TELEGRAM
```

> **Nota de rutas:** el adaptador registra el canal en mayúsculas (`TELEGRAM`) y Fastify distingue mayúsculas, así que Telegram debe apuntar a `/api/v1/webhooks/TELEGRAM`. El smoke test intenta primero `/api/v1/webhooks/telegram` (minúsculas, tal como pide el banco de pruebas) y, si obtiene 404, reintenta automáticamente con la ruta en mayúsculas, avisando en la salida.

---

## 5. Registrar `setWebhook` (llamada externa, bajo tu control)

### Opción A — desde el smoke test (recomendada)

Con el túnel activo y las variables de entorno de la sesión:

```bash
$env:TELEGRAM_REAL = "true"
$env:TELEGRAM_BOT_TOKEN = "<TOKEN_DE_BOTFATHER>"
$env:PUBLIC_WEBHOOK_URL = "https://<TU-TUNEL>/api/v1/webhooks/TELEGRAM"
$env:TELEGRAM_WEBHOOK_SECRET = "<MISMO_SECRETO_CONFIGURADO>"
node scripts/telegram-smoke.mjs
```

El script hará, en este orden: `GET /api/v1/health` → `POST /api/v1/auth/login` → estado de la integración → `POST` del webhook simulado → **única** llamada a `https://api.telegram.org/bot<token>/setWebhook`. Imprimirá `🔴 RED EXTERNA` justo antes de esa llamada.

Si no pones `TELEGRAM_REAL=true` o falta token/URL, el script muestra `⚠️ setWebhook no ejecutado` y **no contacta a Telegram**.

### Opción B — manual con `curl`

Sustituye los marcadores; el token solo en tu terminal, nunca en un archivo:

```bash
curl -sS -X POST "https://api.telegram.org/bot<TOKEN_DE_BOTFATHER>/setWebhook" \
  -H "Content-Type: application/json" \
  -d "{\"url\":\"https://<TU-TUNEL>/api/v1/webhooks/telegram\",\"secret_token\":\"<SECRETO>\"}"
```

Respuesta esperada: `{"ok":true,"result":true,"description":"Webhook was set"}`.

Para comprobar el estado del webhook (también externo, bajo tu control):

```bash
curl -sS "https://api.telegram.org/bot<TOKEN_DE_BOTFATHER>/getWebhookInfo"
```

---

## 6. Ejecutar el smoke test

### 6.1 Pre-vuelo sin red

```bash
node scripts/telegram-smoke.mjs --mock
```

Debe imprimir `✅ payload simulado construido y validado`, avisos sobre el secreto/API/setWebhook y `Resumen` sin fallos. No contacta ni a la API ni a Telegram.

### 6.2 Prueba contra la API local

```bash
node scripts/telegram-smoke.mjs
```

Salida esperada:

```
✅ health OK (versión ...)
✅ login OK como admin@nexo.local (token recibido, oculto)
✅ integración Telegram (/integrations/telegram): configured=true · enabled=true — secretos no mostrados
✅ webhook simulado aceptado (200) · processed=1
⚠️ setWebhook no ejecutado (sin red externa)...
Resumen: ✅ 4 correctos · ⚠️ 1 avisos · ❌ 0 fallos
```

Códigos de salida: `0` = todo correcto; `1` = alguna comprobación falló; `2` = opción desconocida.

Si la API aún no expone `GET /integrations/telegram`, el script avisa (`404`) y consulta `GET /integrations` (definido en `CONTRATO.md`), que incluye el mismo estado `configured`.

---

## 7. Verificar en el inbox de Nexo

1. Abre el frontend (`http://localhost:3000`) y entra como ADMIN.
2. Ve a **Configuración → Integraciones**. Telegram debe aparecer como *configurado/activo*.
3. Abre la bandeja única. Debe aparecer una conversación del canal **TELEGRAM** con el contacto `Ana Prueba` y el texto `Hola Nexo Inbox, este es un mensaje de prueba del canal Telegram.`
4. Si el socket está conectado, el evento `conversation:new` / `message:new` debe reflejarlo en vivo.
5. Idempotencia: vuelve a enviar el mismo webhook (reutiliza `TELEGRAM_MESSAGE_ID`). La respuesta seguirá siendo 200 pero con `processed=0`; **no debe duplicarse** el mensaje en la conversación. Para generar un mensaje nuevo, cambia `TELEGRAM_MESSAGE_ID` u omítelo (por defecto es único por ejecución).

También puedes verificar por API (con el JWT en la cabecera):

```bash
curl -sS -H "Authorization: Bearer <JWT>" "http://localhost:3001/api/v1/conversations?channel=TELEGRAM"
```

---

## 8. Revertir y rotar

### Quitar el webhook de Telegram

```bash
curl -sS -X POST "https://api.telegram.org/bot<TOKEN_DE_BOTFATHER>/deleteWebhook"
```

O desde BotFather: `/deletewebhook` sobre el bot correspondiente.

### Rotar el secreto

1. Genera un secreto nuevo (paso 2).
2. Actualízalo donde Nexo lo verifica (env `TELEGRAM_WEBHOOK_SECRET` o credencial `secret_token` del canal).
3. Vuelve a llamar a `setWebhook` con el nuevo `secret_token` (opción A o B del paso 5).
4. Reinicia la API y ejecuta de nuevo el smoke test.

### Rotar el token del bot

1. BotFather → `/revoke` → selecciona el bot → copia el token nuevo **solo a tu entorno**.
2. Actualiza `TELEGRAM_BOT_TOKEN` en la sesión y en el `.env` local de la API.
3. Repite `setWebhook` con el token nuevo y elimina el antiguo (`/revoke` ya lo invalida).

### Limpieza local

```powershell
Remove-Item Env:TELEGRAM_BOT_TOKEN, Env:TELEGRAM_WEBHOOK_SECRET, Env:TELEGRAM_REAL, Env:PUBLIC_WEBHOOK_URL
```

---

## 9. IDs numéricos (ya resuelto)

`TelegramAdapter.receive` usa `firstIdentifier(...)`, que acepta tanto cadenas como números, así que los `chat.id`, `from.id` y `message.message_id` numéricos que envía Telegram en producción se procesan correctamente. El payload simulado del smoke test usa cadenas por simplicidad, pero la prueba con el bot real es compatible.

---

## 10. Solución de problemas

| Síntoma | Causa probable | Acción |
| --- | --- | --- |
| `❌ health falló (sin respuesta)` | API apagada o `API_URL` incorrecta | Arranca la API; usa `API_URL=http://localhost:3001`. |
| `❌ login falló (401)` | Usuario/contraseña incorrectos o rol no ADMIN | Revisa `ADMIN_EMAIL` / `ADMIN_PASSWORD`. |
| `⚠️ integración configured=false` | Falta `TELEGRAM_BOT_TOKEN` en la API | Configúralo en el `.env` de la API y reinicia. |
| `❌ webhook rechazado (401)` | La cabecera no coincide con el secreto que verifica Nexo | Ver el paso 2 (precedencia de `bot_token`). |
| `⚠️ 404` en minúsculas | Fastify distingue mayúsculas | El script ya reintenta con `/webhooks/TELEGRAM`; usa esa ruta en `setWebhook`. |
| `processed=0` | Mensaje duplicado (idempotencia) o payload descartado | Cambia `TELEGRAM_MESSAGE_ID`; revisa la limitación del paso 9. |
| `setWebhook` sin ejecutar | Falta `TELEGRAM_REAL=true`, token o URL | Es el comportamiento seguro esperado; no es un error. |
| `Telegram respondió 400` en setWebhook | URL no HTTPS pública o secreto con longitud inválida | Usa el túnel HTTPS y un secreto de 1–256 caracteres. |

---

## Resumen de seguridad

- Token y secreto: **solo variables de entorno de la sesión / `.env` local ignorado por Git**.
- Nada de secretos en código, docs, logs ni respuestas de API (la API devuelve máscaras `****abcd`).
- Red externa: **solo** `setWebhook` (y las llamadas manuales que tú ejecutes con `curl`), nunca desde `--mock`.
- Para revocar: `deleteWebhook` y, si hace falta, `/revoke` en BotFather.
