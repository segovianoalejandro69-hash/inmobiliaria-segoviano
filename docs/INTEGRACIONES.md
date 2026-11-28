# Nexo Inbox — Guía de integraciones de canales

**Audiencia:** backend, frontend y widget. **Fuente de verdad:** `CONTRATO.md` y `.env.example` (raíz). Consulta `RESEARCH.md` para las URLs oficiales y la fecha de verificación de cada dato.

Reglas que se aplican a **todos** los canales:

1. **Un solo inbox.** Todas las conversaciones, vengan de donde vengan, aparecen en la misma lista. `channel` es un atributo de `ConversationDTO`, no una bandeja.
2. **Canales como conexiones.** Cada canal es una conexión configurable desde `/config/integraciones` (`PUT /api/v1/integrations/:channel`) **y** desde variables de entorno. Lo guardado en BD debe poder validar/sobrescribir lo del `.env`.
3. **Degradación limpia.** Sin credenciales: estado `sin_configurar`, log claro, `GET /api/v1/integrations/:channel/test` devuelve `{ ok: false, message: '...' }`. **Nunca** se inventan mensajes ni se rompe el arranque.
4. **Verificación obligatoria** de todo webhook entrante antes de procesarlo (HMAC SHA-256 / token secreto), con el **cuerpo crudo** del request.
5. **Idempotencia:** `externalId` con índice único; reintentos del proveedor no duplican `Message`.
6. **Secretos:** nunca se devuelven en la API; solo máscara `****abcd`. `NEXT_PUBLIC_*` son públicos por diseño y no deben contener secretos.

## Convención de rutas

La base del contrato es `/api/v1`. Por tanto, las rutas internas que se entregan a los proveedores son:

| Uso | Ruta interna | URL pública a configurar en el proveedor |
| --- | --- | --- |
| Webhooks entrantes | `POST /api/v1/webhooks/:channel` | `https://<api-host>/api/v1/webhooks/whatsapp`, `/instagram`, `/messenger`, `/telegram`, `/email`, `/voice`, `/api` |
| Verificación Meta (GET) | `GET /api/v1/webhooks/whatsapp` (y `/instagram`, `/messenger`) | La misma Callback URL |
| Widget | `/api/v1/public/widget/config/:widgetId`, `/api/v1/public/widget/conversations`, `/api/v1/public/widget/messages` | Las consume el script embebible |

> Si el despliegue decide publicar el widget bajo `/public/widget/*` sin el prefijo, debe hacerse con un **rewrite** explícito (`vercel.json`) sin cambiar el contrato interno.

---

## Apartado para integración de APIs e IDs de cada canal

**Tabla maestra.** Las variables de entorno son exactamente las de `.env.example`; no se han inventado nombres nuevos.

| Canal | Variables exactas (`.env.example`) | Dónde obtener cada ID/token | Ruta del webhook | Método de verificación | Endpoint de envío | Límites / observaciones |
| --- | --- | --- | --- | --- | --- | --- |
| **WhatsApp Cloud API** | `WHATSAPP_WABA_ID`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_VERIFY_TOKEN` (+ `META_APP_SECRET` para firma) | App Dashboard → WhatsApp → API Setup: WABA/Messaging account ID y Phone Number ID. Token permanente: Business Settings → System Users → generate token con permisos de WhatsApp. `verify_token` lo eliges tú. `META_APP_SECRET`: App Dashboard → Basic settings. | `POST/GET /api/v1/webhooks/whatsapp` | GET: `hub.mode=subscribe`, `hub.verify_token`, devolver `hub.challenge`. POST: HMAC-SHA256 del body crudo con `META_APP_SECRET` en `X-Hub-Signature-256: sha256=…` | `POST https://graph.facebook.com/<API_VERSION>/<PHONE_NUMBER_ID>/messages` con `Authorization: Bearer <WHATSAPP_ACCESS_TOKEN>` | Fuera de la ventana de servicio al cliente solo plantillas aprobadas. Hasta 4096 chars/texto. Lotes de hasta 1000 updates (no garantizados); reintentos hasta 7 días → deduplicar. Identificar usuario por BSUID además de `wa_id`. |
| **Instagram Messaging** | `META_APP_ID`, `META_APP_SECRET`, `META_PAGE_ACCESS_TOKEN`, `INSTAGRAM_ACCOUNT_ID` | App ID/Secret: App Dashboard → Basic settings. Cuenta profesional IG + Page vinculada; permisos `instagram_basic`, `instagram_manage_messages`, `pages_manage_metadata`. Page Access Token de larga duración vía `GET /{page-id}?fields=access_token` con user token. IG Account ID: `entry.id` del webhook o Graph API de la cuenta profesional. | `POST/GET /api/v1/webhooks/instagram` | Igual que Meta: GET challenge + `X-Hub-Signature-256` con `META_APP_SECRET` | `POST https://graph.facebook.com/<API_VERSION>/<PAGE_ID>/messages` con Page Access Token y `recipient.id = IGSID` | Ventana estándar 24 h (hasta 7 días según origen del anuncio). Requiere toggle "Connected Tools → Allow Access to Messages". `messaging_seen` para leídos. Adjunto tipo `share` legado obsoleto desde feb-2026 (ver RESEARCH). |
| **Facebook Messenger** | `META_APP_ID`, `META_APP_SECRET`, `META_PAGE_ACCESS_TOKEN` | Facebook Login con `pages_messaging`; Page ID vía `GET /me/accounts`; Page Access Token de la Page. | `POST/GET /api/v1/webhooks/messenger` | GET challenge + `X-Hub-Signature-256` con `META_APP_SECRET` | `POST https://graph.facebook.com/<API_VERSION>/<PAGE_ID>/messages` (o `/me/messages`) con `recipient.id = PSID` | Ventana estándar 24 h; respetar `messaging_type: RESPONSE`. Desde 27-abr-2026 los tags `CONFIRMED_EVENT_UPDATE`, `ACCOUNT_UPDATE`, `POST_PURCHASE_UPDATE` devuelven error 100. `message_deliveries` / `message_reads`. |
| **Telegram Bot API** | `TELEGRAM_BOT_TOKEN` | Token de BotFather (`/newbot`). No hay "App ID" en Bot API. | `POST /api/v1/webhooks/telegram` | Header `X-Telegram-Bot-Api-Secret-Token`, configurado en `setWebhook(secret_token=...)`. No usa HMAC. | `POST https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/sendMessage` | `setWebhook` requiere HTTPS y certificado válido. `max_connections` 1-100 (default 40). Updates se conservan ≤24 h. El token **es** el secreto: nunca exponerlo al cliente. |
| **Email (IMAP IDLE + SMTP)** | `EMAIL_IMAP_HOST`, `EMAIL_IMAP_PORT`, `EMAIL_IMAP_USER`, `EMAIL_IMAP_PASSWORD`, `EMAIL_IMAP_TLS`, `EMAIL_SMTP_HOST`, `EMAIL_SMTP_PORT`, `EMAIL_SMTP_USER`, `EMAIL_SMTP_PASSWORD`, `EMAIL_FROM` | Gmail: cuenta + contraseña de aplicación (o OAuth2 del proyecto Google Cloud). Outlook/M365: OAuth2 de Microsoft Entra (Basic auth desactivado). | No hay webhook entrante: receptor = worker con `IMAP IDLE` sobre `INBOX` | No aplica firma HTTP. Autenticación IMAP/SMTP (XOAUTH2 o app password). | SMTP `submission` (587 + STARTTLS, o 465 implícito) | RFC 2177: renovar IDLE cada <29 min. Hilos con `In-Reply-To`/`References`/`Message-ID`. Reintentos SMTP con backoff. En serveless, IDLE requiere worker externo. |
| **Voz / SMS (Twilio)** | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` | Console de Twilio: Account SID/Auth Token en dashboard; número en Phone Numbers. | `POST /api/v1/webhooks/voice` (llamada, grabación, transcripción, status) | `X-Twilio-Signature`: validar con SDK (`validateRequest` / `validateRequestWithBody`), never HMAC propio. | Llamada saliente: `POST https://api.twilio.com/2010-04-01/Accounts/<ACCOUNT_SID>/Calls.json`. Respuesta a llamada entrante: **TwiML XML**. SMS: `/Messages.json` | `application/x-www-form-urlencoded` (o JSON + `bodySHA256`). Consentimiento legal para grabar. Transcripción nativa: inglés EEUU, 2-120 s, de pago. Twilio no tiene rango IP fijo → validar firma, no IP. |
| **Widget web** | `NEXT_PUBLIC_WIDGET_ID` (+ `CORS_ORIGIN`) | `widgetId` generado por Nexo Inbox y copy-pegado en el sitio del cliente. No es un secreto. | No aplica: el widget llama a los endpoints `/public/widget/*` | Sin auth de agente. Validar `widgetId`, origen permitido (`CORS_ORIGIN`), rate limit y longitud de mensaje. | `POST /api/v1/public/widget/conversations`, `POST /api/v1/public/widget/messages` | `GET /public/widget/config/:widgetId` debe ser cacheable. Nunca devolver credenciales de otros canales. |
| **Canal API / genérico** | Sin variable dedicada en `.env.example`: se guarda en `credentials` de la conexión (no inventar nombre de variable) | El integrador genera su bearer token y su secreto HMAC en `/config/integraciones` | `POST /api/v1/webhooks/api` (receptor) y webhooks **salientes** configurados por el cliente | Entrante: `Authorization: Bearer <token>`. Saliente: HMAC-SHA256 propio de Nexo (cabeceras `X-Nexo-Signature`, `X-Nexo-Timestamp`) — **esquema del producto, no un estándar oficial** | El que configure el cliente; Nexo solo expone sus propios endpoints REST | Usar timestamp + nonce para evitar replay. Reintentos con backoff y logging en `outbox`. |

> **Versión de Graph API:** los ejemplos oficiales consultados usan `v27.0` (nov-2026). Parametriza la versión en un único lugar del adaptador y revísala periódicamente; Meta retira versiones antiguas (ver `RESEARCH.md`).

---

## 1. WhatsApp Cloud API (Meta)

### Pasos

1. **Crear/abrir una app Meta** con el caso de uso *Connect with customers through WhatsApp*. Anota `META_APP_ID` y `META_APP_SECRET` (App Dashboard → Basic settings).
2. **Obtener los identificadores.** En App Dashboard → WhatsApp → API Setup aparecen el **Messaging account ID** (antes WABA ID) → `WHATSAPP_WABA_ID`, y el **Phone Number ID** → `WHATSAPP_PHONE_NUMBER_ID`. Alternativamente, Business Manager → Business Settings → Accounts → WhatsApp Business Accounts.
3. **Token de acceso.** Para producción usa un token permanente de *System User* con permisos sobre el WABA/Número (Business Settings → System Users). El token de prueba caduca. Guárdalo en `WHATSAPP_ACCESS_TOKEN`; se envía como `Authorization: Bearer …`.
4. **Elegir verify token.** Inventa una cadena larga y aleatoria → `WHATSAPP_VERIFY_TOKEN`. La misma debe pegarse en el campo *Verify token* del panel de Meta.
5. **Registrar la Callback URL** `https://<api-host>/api/v1/webhooks/whatsapp` y suscribir el campo `messages`. Requiere HTTPS con certificado válido (no autofirmado).
6. **Verificar GET.** Meta envía:

   ```text
   GET /api/v1/webhooks/whatsapp?hub.mode=subscribe&hub.challenge=1158201444&hub.verify_token=nexo-webhook-token
   ```

   Responder `200` con `1158201444` **solo** si `hub.verify_token === WHATSAPP_VERIFY_TOKEN`; en caso contrario, 4xx.

7. **Verificar POST.** Calcular HMAC-SHA256 sobre el **body sin parsear** con `META_APP_SECRET` como clave y comparar con `X-Hub-Signature-256` (tras `sha256=`). Usar comparación en tiempo constante.

   ```ts
   import { createHmac, timingSafeEqual } from 'node:crypto';

   export function verifyMetaSignature(rawBody: Buffer, signature: string | undefined, appSecret: string): boolean {
     if (!signature?.startsWith('sha256=')) return false;
     const expected = createHmac('sha256', appSecret).update(rawBody).digest();
     const received = Buffer.from(signature.slice(7), 'hex');
     return received.length === expected.length && timingSafeEqual(received, expected);
   }
   ```

   > En Fastify hay que conservar el body crudo (p. ej. `rawBody` vía hook `preParsing`/plugin) antes de que JSON parse lo transforme; de lo contrario la firma nunca coincide.

8. **Procesar mensajes entrantes** (identificables por `messages[]`) y estados salientes (`statuses[]`) con el mismo endpoint.

Payload entrante (forma oficial, valores de ejemplo):

```json
{
  "object": "whatsapp_business_account",
  "entry": [{
    "id": "102290129340398",
    "changes": [{
      "field": "messages",
      "value": {
        "messaging_product": "whatsapp",
        "metadata": { "display_phone_number": "15550783881", "phone_number_id": "106540352242922" },
        "contacts": [{ "profile": { "name": "Ana" }, "wa_id": "16505551234", "user_id": "US.13491208655302741918" }],
        "messages": [{
          "from": "16505551234",
          "from_user_id": "US.13491208655302741918",
          "id": "wamid.HBgLMTY1MDM4Nzk0MzkVAgASGBQzQTRBNjU5OUFFRTAzODEwMTQ0RgA=",
          "timestamp": "1749416383",
          "type": "text",
          "text": { "body": "¿Viene en otro color?" }
        }]
      }
    }]
  }]
}
```

Estado saliente (un mensaje puede generar hasta tres eventos: `sent`, `delivered`, `read`):

```json
{
  "object": "whatsapp_business_account",
  "entry": [{
    "id": "102290129340398",
    "changes": [{
      "field": "messages",
      "value": {
        "messaging_product": "whatsapp",
        "metadata": { "display_phone_number": "15550783881", "phone_number_id": "106540352242922" },
        "statuses": [{
          "id": "wamid.HBgLMTY1MDM4Nzk0MzkVAgARGBI3MTE5MjVBOTE3MDk5QUVFM0YA",
          "status": "delivered",
          "timestamp": "1750263773",
          "recipient_id": "16505551234",
          "conversation": { "id": "6ceb9d929c9bdc4f90e967a32f8639b4", "origin": { "type": "service" } }
        }]
      }
    }]
  }]
}
```

> Los usuarios con nombre de usuario de WhatsApp pueden ocultar su teléfono. Meta recomienda identificar por **BSUID** (`contacts.user_id` / `messages.from_user_id`); un adaptador que solo use `wa_id` perderá esos mensajes. Para enviar a un BSUID, sustituye `to` por `recipient`.

9. **Enviar texto** (ventana de servicio al cliente abierta):

   ```bash
   curl 'https://graph.facebook.com/v27.0/106540352242922/messages' \
     -H 'Content-Type: application/json' \
     -H 'Authorization: Bearer EAAJB...' \
     -d '{
       "messaging_product": "whatsapp",
       "recipient_type": "individual",
       "to": "+16505551234",
       "type": "text",
       "text": { "preview_url": false, "body": "Hola, ¿en qué puedo ayudarte?" }
     }'
   ```

   Respuesta oficial:

   ```json
   {
     "messaging_product": "whatsapp",
     "contacts": [{ "input": "+16505551234", "wa_id": "16505551234" }],
     "messages": [{ "id": "wamid.HBgLMTY0NjcwNDM1OTUVAgARGBI1RjQyNUE3NEYxMzAzMzQ5MkEA" }]
   }
   ```

   Guarda `messages[0].id` como `externalId` del `MessageDTO` para correlacionar los webhooks de estado.

10. **Enviar plantilla** (fuera de ventana). La plantilla debe estar `APPROVED`:

    ```json
    {
      "messaging_product": "whatsapp",
      "recipient_type": "individual",
      "to": "+16505551234",
      "type": "template",
      "template": {
        "name": "order_confirmation",
        "language": { "code": "es_ES" },
        "components": [{
          "type": "body",
          "parameters": [
            { "type": "text", "parameter_name": "first_name", "text": "Ana" },
            { "type": "text", "parameter_name": "order_number", "text": "860198-230332" }
          ]
        }]
      }
    }
    ```

    Las plantillas con parámetros *named* usan `parameter_name`; las *positional* envían los parámetros en orden (ver documentación oficial de plantillas). Categorías: `authentication`, `marketing`, `utility`. Revisión automática; el estado se notifica vía webhook `message_template_status_update`.

### Checklist WhatsApp

- [ ] GET devuelve el `hub.challenge` correcto y rechaza tokens inválidos.
- [ ] POST con firma manipulada → 400 y ningún mensaje creado.
- [ ] Reenvío del mismo `wamid...` no crea un segundo mensaje.
- [ ] `statuses` actualizan el estado de entrega sin crear mensajes nuevos.
- [ ] Texto >4096 caracteres se rechaza antes de llamar a Graph.
- [ ] Plantilla rechazada/pausada se detecta y se informa al agente.

---

## 2. Instagram Messaging y Facebook Messenger (Meta)

Ambos comparten App, `META_APP_SECRET`, firma `X-Hub-Signature-256`, Page Access Token y el endpoint Send API. Se distinguen por el `object` del payload (`instagram` vs `page`) y por el tipo de ID de destinatario (IGSID vs PSID). En Nexo Inbox son **dos canales distintos** (`INSTAGRAM`, `MESSENGER`) dentro del mismo inbox.

### Pasos

1. **App y permisos.** App Dashboard → Basic settings: `META_APP_ID`, `META_APP_SECRET`. Instagram requiere cuenta profesional + Page vinculada, y permisos `instagram_basic`, `instagram_manage_messages`, `pages_manage_metadata`. Messenger requiere `pages_messaging`. Completar App Review para producción.
2. **Page Access Token.** Facebook Login → `GET /me/accounts` con user token → capturar Page ID → `GET /{page-id}?fields=access_token`. Si el user token es de larga duración, el Page token **no caduca**. Guardar en `META_PAGE_ACCESS_TOKEN`.
3. **Instagram Account ID.** En la configuración IG ("Messenger → Instagram Settings" del dashboard) o desde Graph API de la cuenta profesional; también aparece como `entry.id` del webhook. Guardar en `INSTAGRAM_ACCOUNT_ID` y usarlo para validar que el evento pertenece a la cuenta conectada.
4. **Activar message controls.** Instagram → Messages and story replies → Message controls → Connected Tools → **Allow Access to Messages**. Sin esto no llegan mensajes por API.
5. **Webhook.** Registrar `https://<api-host>/api/v1/webhooks/instagram` y `/messenger`, verificar con el mismo GET `hub.*` y validar POST con `X-Hub-Signature-256` (mismo código que WhatsApp, usando `META_APP_SECRET`). Suscribir:
   - Instagram: `messages`, `messaging_seen`, `messaging_postbacks` (según setup).
   - Messenger: `messages`, `message_deliveries`, `message_reads`, `messaging_postbacks`.
6. **Normalizar.** El adaptador debe ignorar ecos propios (`is_echo`, `is_self`) y mensajes borrados (`is_deleted`) para no duplicar conversaciones.

Payload de mensaje Instagram (forma oficial):

```json
{
  "object": "instagram",
  "entry": [{
    "id": "17841405822304914",
    "time": 1569262486134,
    "messaging": [{
      "sender": { "id": "<IGSID_DEL_USUARIO>" },
      "recipient": { "id": "17841405822304914" },
      "timestamp": 1569262485349,
      "message": { "mid": "mid.xxxx", "text": "Hola, tengo una duda" }
    }]
  }]
}
```

Payload de Messenger (forma oficial):

```json
{
  "object": "page",
  "entry": [{
    "id": "134895793791914",
    "time": 1520383571,
    "messaging": [{
      "sender": { "id": "<PSID>" },
      "recipient": { "id": "134895793791914" },
      "timestamp": 1502905976377,
      "message": { "mid": "mid.xxxx", "text": "Hola" }
    }]
  }]
}
```

7. **Enviar texto** (mismo endpoint para ambos):

   ```bash
   curl -X POST 'https://graph.facebook.com/v27.0/{PAGE-ID}/messages' \
     -H 'Content-Type: application/json' \
     -d '{
       "recipient": { "id": "<PSID_O_IGSID>" },
       "messaging_type": "RESPONSE",
       "message": { "text": "Hola, world!" }
     }' \
     --data-urlencode 'access_token={PAGE_ACCESS_TOKEN}'
   ```

   Mejor práctica: enviar el token como `Authorization: Bearer` en lugar de query string. Respuesta: `{ "recipient_id": "...", "message_id": "AG5Hz2U..." }`.

8. **Respetar ventanas y política.** Fuera de la ventana estándar (24 h en la mayoría de los casos) solo se permite enviar con una excepción autorizada (etiquetas, notificaciones de una vez, mensajes patrocinados). **Aviso vigente:** desde el 27-abr-2026 las etiquetas `CONFIRMED_EVENT_UPDATE`, `ACCOUNT_UPDATE` y `POST_PURCHASE_UPDATE` devuelven error 100. La respuesta automática debe identificarse como bot cuando lo exija la normativa.

9. **Errores típicos de Send API:** `10` permisos, `100` parámetro inválido, `190` token caducado, `551` persona no disponible, `613` rate limit (usar backoff y `outbox`).

### Checklist Instagram/Messenger

- [ ] Firma HMAC válida; GET challenge correcto.
- [ ] `entry.id` coincide con `INSTAGRAM_ACCOUNT_ID` / Page configurada.
- [ ] Ecos propios no generan conversación nueva.
- [ ] IGSID/PSID se mapean al mismo `externalId` del contacto.
- [ ] Envío dentro de ventana; fuera de ventana Fallback a plantilla/aprobación.
- [ ] `messaging_seen` / `message_reads` marcan lectura en el inbox.

---

## 3. Telegram Bot API

### Pasos

1. Hablar con **@BotFather**, `/newbot`, copiar el token → `TELEGRAM_BOT_TOKEN`. Forma de llamada: `https://api.telegram.org/bot<token>/<METHOD>`.
2. Comprobar `GET /getMe`.
3. Registrar el webhook con un *secret token* propio (el mismo valor se debe guardar en la configuración de la conexión; en `.env.example` **no hay variable específica**, así que se almacena en `credentials` o se reutiliza una variable nueva documentada aparte — no inventar un nombre en el contrato):

   ```bash
   curl -X POST 'https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook' \
     -H 'Content-Type: application/json' \
     -d '{
       "url": "https://<api-host>/api/v1/webhooks/telegram",
       "secret_token": "un-secreto-largo-abc123_XY",
       "allowed_updates": ["message", "edited_message"],
       "max_connections": 40,
       "drop_pending_updates": false
     }'
   ```

   `setWebhook` devuelve `true` si OK. `secret_token`: 1-256 caracteres de `A-Za-z0-9_-`. `max_connections`: 1-100 (default 40). Telegram exige HTTPS con certificado válido; para certificado propio existe el parámetro `certificate` (PEM).

4. Verificar cada POST entrante comparando la cabecera `X-Telegram-Bot-Api-Secret-Token` con el secreto configurado. **No hay firma HMAC en Bot API.**
5. Procesar el `Update` (un solo objeto, no un array) e ignorar `update_id` repetidos.

   ```json
   {
     "update_id": 123456789,
     "message": {
       "message_id": 42,
       "from": { "id": 123456789, "is_bot": false, "first_name": "Ana" },
       "chat": { "id": 123456789, "first_name": "Ana", "type": "private" },
       "date": 1749416383,
       "text": "Hola"
     }
   }
   ```

   Usar `message.chat.id` como `externalId` del contacto y `message.message_id` como `externalId` del mensaje.

6. Enviar respuesta:

   ```bash
   curl -X POST 'https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/sendMessage' \
     -H 'Content-Type: application/json' \
     -d '{ "chat_id": 123456789, "text": "Hola, ¿en qué puedo ayudarte?" }'
   ```

   `text`: 1-4096 caracteres tras parsear entidades. `chat_id` admite ID numérico o `@username`. Para hilos, `reply_parameters.message_id`.

### Checklist Telegram

- [ ] `setWebhook` devuelve `true` y `getWebhookInfo` muestra la URL correcta.
- [ ] Cabecera secreta ausente/incorrecta → 403.
- [ ] Reenvío del mismo `update_id` no duplica mensaje.
- [ ] `sendMessage` con `chat_id` del webhook funciona y se guarda el `message_id`.
- [ ] El token nunca se loguea ni se envía al navegador.

---

## 4. Email (IMAP IDLE + SMTP)

El canal email no recibe webhooks: un **worker** mantiene una sesión IMAP con `IDLE` (RFC 2177) y envía por SMTP. Los hilos se reconstruyen con cabeceras estándar (`Message-ID`, `In-Reply-To`, `References`).

### Pasos

1. **Elegir proveedor y método de autenticación.**
   - **Gmail:** con 2FA activada se usa una *contraseña de aplicación* de 16 dígitos (Google Account → Security → App passwords) en `EMAIL_IMAP_PASSWORD` / `EMAIL_SMTP_PASSWORD`. Para apps verificadas, OAuth2 con scope `https://mail.google.com/` (restricted; requiere verificación de la app). Alternativas más limitadas: `gmail.modify`, `gmail.send` (Gmail API, no IMAP puro).
   - **Microsoft 365 / Outlook:** Basic auth está **desactivado en todos los tenants** para IMAP/POP; usar OAuth2 de Microsoft Entra (XOAUTH2) para IMAP y SMTP AUTH. Microsoft recomienda Graph API como alternativa de envío. **Fecha de retirada de Basic para SMTP AUTH: consultar el aviso oficial vigente** (ver `RESEARCH.md`; el calendario se ha actualizado en 2026).
2. **Rellenar variables** exactas:

   ```env
   EMAIL_IMAP_HOST=imap.gmail.com
   EMAIL_IMAP_PORT=993
   EMAIL_IMAP_USER=support@ejemplo.com
   EMAIL_IMAP_PASSWORD=****            # app password o token OAuth2
   EMAIL_IMAP_TLS=true                  # IMAP sobre TLS en 993
   EMAIL_SMTP_HOST=smtp.gmail.com
   EMAIL_SMTP_PORT=587                  # STARTTLS; 465 = TLS implícito
   EMAIL_SMTP_USER=support@ejemplo.com
   EMAIL_SMTP_PASSWORD=****
   EMAIL_FROM=soporte@ejemplo.com       # usar el remitente verificado
   ```

3. **Receptor (IDLE).** Tras `LOGIN`/`AUTHENTICATE XOAUTH2` y `SELECT INBOX`, enviar `IDLE`. El servidor responde `+ idling` y envía `* N EXISTS` cuando llega correo; el cliente envía `DONE` y hace `FETCH` de los UID nuevos. RFC 2177 recomienda **cerrar y reabrir IDLE al menos cada 29 minutos**. La librería es decisión de implementación (p. ej. `imapflow` con `idle()`); el protocolo es el estándar citado.
4. **Deduplicación.** Guardar `Message-ID` como `externalId` (índice único) y el `UID` de IMAP como metadata. Un mismo correo puede verse en INBOX y en otra carpeta.
5. **Hilos.** Al enviar:

   ```text
   Message-ID: <20261127120000.ABC123@ejemplo.com>
   In-Reply-To: <message-id-del-correo-anterior@ejemplo.com>
   References: <message-id-inicial@ejemplo.com> <message-id-anterior@ejemplo.com>
   Subject: Re: Asunto original
   ```

   Con esas cabeceras, Gmail y Outlook agrupan el correo en la misma conversación. Nexo debe usar el `Message-ID` raíz como clave de agrupación y alimentar `ConversationDTO.contact.externalId` con el correo del remitente.

6. **Envío SMTP.** Usar STARTTLS (587) o TLS implícito (465); autenticar con las mismas credenciales; reintentos con backoff y registro en `outbox`. Nunca reenviar automáticamente sin control de bucle (`Auto-Submitted`, listas, autorespondedores).

> En serverless, una conexión IMAP IDLE no sobrevive al ciclo de vida de una función: ver `VERCEL.md` para el patrón de worker externo + cron.

### Checklist email

- [ ] Autenticación IMAP correcta (app password u OAuth2); TLS activo.
- [ ] IDLE se renueva <29 min y reconecta tras timeout.
- [ ] `Message-ID` duplicado no crea mensaje nuevo.
- [ ] `In-Reply-To`/`References` correctos: el hilo se agrupa en Gmail/Outlook.
- [ ] SMTP rechaza credenciales inválidas con error claro en `/integrations/email/test`.
- [ ] `EMAIL_FROM` coincide con identidad verificada; SPF/DKIM configurados por el cliente.

---

## 5. Voz / SMS con Twilio

### Pasos

1. Console de Twilio → dashboard: `TWILIO_ACCOUNT_SID` (empieza por `AC`), `TWILIO_AUTH_TOKEN`. Phone Numbers → número asignado → `TWILIO_PHONE_NUMBER` (E.164).
2. En la configuración del número, sección **Voice & Fax**, apuntar el webhook de voz entrante a `POST https://<api-host>/api/v1/webhooks/voice`. Twilio enviará `application/x-www-form-urlencoded` con `CallSid`, `AccountSid`, `From`, `To`, `CallStatus`, `Direction`, etc.
3. **Validar la firma antes de responder.** Twilio envía `X-Twilio-Signature`; usar el SDK oficial:

   ```ts
   import twilio from 'twilio';
   const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
   const ok = client.validateRequest(process.env.TWILIO_AUTH_TOKEN, twilioSignature, fullUrl, formParams);
   // JSON: client.validateRequestWithBody(authToken, twilioSignature, fullUrl, rawBody)
   ```

   La URL debe ser **exactamente** la configurada (incluidos query params y codificación). No validar por IP: Twilio no tiene rangos fijos. El algoritmo por defecto es HMAC-SHA1 con el Auth Token; se pueden configurar *shared keys* y HMAC-SHA256 mediante Webhooks Configuration API. Usar siempre la librería oficial.

4. **Responder con TwiML** (XML; nombres y atributos sensibles a mayúsculas):

   ```xml
   <?xml version="1.0" encoding="UTF-8"?>
   <Response>
     <Say language="es-ES">Hola, estamos grabando esta llamada para atenderte mejor.</Say>
     <Record
       action="https://<api-host>/api/v1/webhooks/voice?event=recording"
       method="POST"
       maxLength="120"
       recordingStatusCallback="https://<api-host>/api/v1/webhooks/voice?event=recording-status"
       recordingStatusCallbackEvent="completed"
       transcribe="true"
       transcribeCallback="https://<api-host>/api/v1/webhooks/voice?event=transcription" />
   </Response>
   ```

   Parámetros que llegan al `action`: `RecordingUrl`, `RecordingDuration`, `Digits`. Al `recordingStatusCallback`: `RecordingSid`, `RecordingStatus` (`completed`/`failed`), `RecordingUrl`. Al `transcribeCallback`: `TranscriptionSid`, `TranscriptionText`, `TranscriptionStatus`, `RecordingSid`, `CallSid`.

5. **Consentimiento.** Twilio advierte explícitamente que grabar exige cumplir leyes de consentimiento (p. ej. California Invasion of Privacy Act y normativas equivalentes). El producto debe reproducir un aviso y registrar el consentimiento **antes** de `<Record>`; el incumplimiento es responsabilidad del operador. Consultar al asesor legal.

6. **Transcripción nativa:** es de pago, solo inglés estadounidense y se aplica a grabaciones de entre 2 y 120 s; fuera de ese rango Twilio solo escribe un warning. Para español, integrar un STT propio o un proveedor de IA (usa `AI_PROVIDER`).

7. **Llamada saliente / SMS:**

   ```bash
   curl -X POST 'https://api.twilio.com/2010-04-01/Accounts/<TWILIO_ACCOUNT_SID>/Calls.json' \
     -u '<TWILIO_ACCOUNT_SID>:<TWILIO_AUTH_TOKEN>' \
     --data-urlencode 'To=+34600000000' \
     --data-urlencode 'From=<TWILIO_PHONE_NUMBER>' \
     --data-urlencode 'Url=https://<api-host>/api/v1/webhooks/voice?event=outbound-twiml'
   ```

### Checklist Twilio

- [ ] Webhook entrante 403 si `X-Twilio-Signature` no valida (SDK, URL exacta, todos los parámetros).
- [ ] TwiML bien formado (`Content-Type: application/xml` o `text/xml`).
- [ ] Aviso de grabación reproduce antes de `<Record>` y queda registrado.
- [ ] `RecordingSid` / `TranscriptionSid` se guardan como `externalId` sin duplicar.
- [ ] Status callbacks responden `204` o `<Response/>`.
- [ ] Transcripción en español se deriva a STT propio (la nativa no la soporta).

---

## 6. Widget web

El widget es una **conexión más** (`channel = 'WEB'`), configurada con `NEXT_PUBLIC_WIDGET_ID`. Ese ID es público y no autoriza nada por sí solo: la seguridad se apoya en origen permitido y rate limiting.

### Pasos

1. Generar un `widgetId` por sitio/cliente desde `/config/integraciones`; copiarlo en el snippet (`NEXT_PUBLIC_WIDGET_ID`).
2. `GET /api/v1/public/widget/config/:widgetId` → `{ enabled, title, subtitle, color, greeting }`. Cacheable; **nunca** devolver secretos ni configuración de otros canales.
3. Iniciar conversación:

   ```http
   POST /api/v1/public/widget/conversations
   Content-Type: application/json

   { "name": "Ana", "email": "ana@ejemplo.com", "message": "Hola", "attributes": { "plan": "pro" } }
   ```

   → `{ "conversationId": "…", "message": { … } }`.

4. Enviar mensajes posteriores:

   ```http
   POST /api/v1/public/widget/messages
   { "conversationId": "…", "message": "Otra pregunta" }
   ```

5. La conversación entra en el mismo inbox con `channel: 'WEB'`. El agente responde por `POST /api/v1/conversations/:id/messages`; el evento `message:new` se emite en el namespace `/inbox` y el widget lo recibe por Socket.io (o por polling si el cliente no mantiene WS).

### Checklist widget

- [ ] `widgetId` inexistente/desactivado → error controlado, sin crear conversación.
- [ ] `CORS_ORIGIN` restringe los orígenes; config público sin secretos.
- [ ] Rate limit por IP/sesión y validación de longitud de mensaje.
- [ ] `conversationId` de otro widget no puede ser usado (verificación de pertenencia).
- [ ] Mensaje del visitante aparece en la bandeja única con `channel: WEB`.

---

## 7. Canal API / genérico

Pensado para integraciones servidor-a-servidor del cliente.

**Entrante (Nexo recibe):** `POST /api/v1/webhooks/api` con `Authorization: Bearer <token>` del cliente, guardado cifrado en `credentials` de la conexión. Cuerpo esperado (contrato interno de Nexo, **no un estándar externo**):

```json
{
  "externalId": "ticket-4821",
  "contact": { "externalId": "user-91", "name": "Ana", "email": "ana@ejemplo.com" },
  "body": "Necesito ayuda con mi pedido",
  "attributes": { "source": "erp" }
}
```

**Saliente (Nexo notifica al cliente):** el adaptador publica un evento del `outbox` a la URL configurada. El esquema de firma es **propio de Nexo Inbox**, no oficial:

```text
X-Nexo-Timestamp: 1764200000
X-Nexo-Signature: sha256=<HMAC_SHA256(secret, timestamp + "." + rawBody)>
```

El receptor debe rechazar timestamps con más de 5 minutos de desviación y mensajes repetidos (`externalId` + `eventId`). Reintentos: 3-5 con backoff exponencial; fallos quedan en la tabla de entregas para inspección.

### Checklist API

- [ ] Bearer inválido → 401; sin cuerpo crudo no se calcula HMAC.
- [ ] Replay (mismo timestamp + firma) rechazado.
- [ ] Reintentos no crean mensajes duplicados.
- [ ] El token de la conexión nunca se devuelve en `GET /integrations`.

---

## Cómo añadir un canal nuevo

1. **Tipado:** añadir el valor al union `Channel` en `packages/shared` y, si aplica, al DTO `ChannelConfigDTO`. Actualizar `CONTRATO.md` si el cambio afecta al contrato (fuera de este documento).
2. **Configuración:** definir declarativamente `{ id, name, description, enabled, configured, icon, webhookPath, envKeys, docsUrl }`. `configured = true` solo si todas las credenciales requeridas están presentes y pasan `/integrations/:channel/test`.
3. **Adaptador:** implementar la interfaz común del backend:

   ```ts
   export interface ChannelAdapter {
     readonly channel: Channel;
     verifyWebhook(req: RawRequest): Promise<boolean>;
     parseInbound(req: RawRequest): Promise<NormalizedInbound[]>;
     send(message: NormalizedOutbound): Promise<{ externalId: string }>;
     healthCheck(): Promise<{ ok: boolean; message: string }>;
   }
   ```

  El adaptador **normaliza** (nunca expone la forma del proveedor al resto del sistema) y es el único lugar donde se llama a la API externa.

4. **Registro:** registrar el adaptador en el mapa `channel -> adapter`; el factory devuelve `sin_configurar` si faltan credenciales, sin lanzar excepciones en el arranque.
5. **Webhook:** añadir la ruta `POST /api/v1/webhooks/:channel` (y GET solo si el proveedor usa challenge). Verificar **antes** de parsear y responder rápido (encolar el procesamiento si es pesado).
6. **Persistencia:** `externalId` único; upsert de `Contact` y `Conversation` con el mismo inbox global; `Message` con `senderType` y `direction` correctos.
7. **Realtime y eventos:** emitir `conversation:new` / `message:new` en `/inbox` y publicar el evento interno correspondiente.
8. **Salida:** todo envío pasa por `outbox` (reintentos, auditoría, idempotencia). Nunca llamar a la API externa directamente desde el handler REST.
9. **UI:** icono y ficha en `/config/integraciones` con `envKeys`, `docsUrl` y botón "Probar conexión".
10. **Pruebas:** payload de ejemplo del proveedor, firma válida e inválida, reintento duplicado, sin credenciales, y test de envío real en entorno de pruebas.
11. **Documentación:** añadir aquí la sección del canal y actualizar `RESEARCH.md` con las fuentes oficiales.

---

## Matriz de prueba rápida por canal

| Canal | Verificación | Entrada | Salida | Idempotencia | Degradación |
| --- | --- | --- | --- | --- | --- |
| WhatsApp | GET challenge + HMAC | `messages[]`, `statuses[]`, BSUID | texto + plantilla | `wamid` | Sin token → `sin_configurar` |
| Instagram | GET challenge + HMAC | `object: instagram`, `is_echo` | `/{PAGE_ID}/messages` | `mid` | Sin PAT/IG ID → `sin_configurar` |
| Messenger | GET challenge + HMAC | `object: page`, PSID | `/{PAGE_ID}/messages` | `mid` | Sin PAT → `sin_configurar` |
| Telegram | `X-Telegram-Bot-Api-Secret-Token` | `Update` con `update_id` | `sendMessage` | `update_id`, `message_id` | Sin token → `sin_configurar` |
| Email | OAuth2 / app password | `IDLE` + `* EXISTS`, `Message-ID` | SMTP + headers de hilo | `Message-ID` | Sin credenciales → worker no arranca pero API sí |
| Twilio | `X-Twilio-Signature` (SDK) | form params + TwiML | TwiML / Calls API | `CallSid`, `RecordingSid` | Sin SID/token → `sin_configurar` |
| Widget | widgetId + CORS + rate limit | `/public/widget/*` | Socket.io al visitante | `conversationId` | widget desactivado → config `enabled: false` |
| API | Bearer + HMAC propio | JSON normalizado | Webhook saliente firmado | `eventId` | Sin token → `sin_configurar` |
