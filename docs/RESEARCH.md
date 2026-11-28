# Investigación y fuentes — Nexo Inbox

**Fecha de consulta:** 2026-11-27.
**Método:** búsquedas web y lectura directa de documentación oficial (Meta for Developers, Telegram, Twilio, RFC Editor, Google, Microsoft, Vercel, Neon). Los datos se trasladaron a `INTEGRACIONES.md`, `ARQUITECTURA.md` y `VERCEL.md`.

> ⚠️ Toda la documentación de plataforma es mutable. Los elementos marcados con 🔄 deben reverificarse antes de cada release. Los ejemplos de payloads y versiones de API corresponden a lo publicado el día de la consulta.

---

## 1. Hallazgos relevantes para la integración de canales

### Meta (WhatsApp, Instagram, Messenger)

1. **Verificación en dos fases.** Meta envía un `GET` con `hub.mode=subscribe`, `hub.challenge` y `hub.verify_token`; hay que responder `200` con el challenge. Los POST llevan `X-Hub-Signature-256: sha256=<HMAC-SHA256>` calculado con el **App Secret** sobre el body. Los dos puntos están confirmados en la doc oficial de WhatsApp y en Webhooks Getting Started.
2. **El secreto de firma es `META_APP_SECRET`, no el token de WhatsApp.** Este error es frecuente. El token permanente (`WHATSAPP_ACCESS_TOKEN`) solo autoriza el envío (`Authorization: Bearer`).
3. **Firma sobre bytes crudos.** Si Fastify parsea el JSON antes de calcular el HMAC, la comparación falla. Hay que conservar `rawBody`. Confirmado por la definición del hash ("using the JSON payload as the message input").
4. **Reintentos y dedupe.** WhatsApp reintenta fallos inmediatamente y luego con frecuencia decreciente **durante 7 días**; la documentación genérica de Webhooks de Meta indica **36 horas**. Ambas cifras son oficiales pero aplican a ámbitos distintos; en Nexo se diseña para el caso peor (7 días) con `externalId` único. 🔄
5. **Lotes:** hasta 1000 updates por POST, **sin garantía** de batching. Procesar cada `entry` por separado.
6. **Identidad de usuario:** Meta introduce BSUID (`contacts.user_id`, `messages.from_user_id`). Si el usuario tiene nombre de usuario, el teléfono puede faltar. Un adaptador que solo use `wa_id` pierde mensajes. 🔄 (función relativamente nueva)
7. **Estados de entrega:** un mensaje saliente genera hasta tres webhooks (`sent`, `delivered`, `read`) con `statuses[]`. Meta recomienda esperar `delivered` antes de enviar el siguiente mensaje si importa el orden.
8. **Plantillas:** solo mensajes permitidos fuera de la ventana de servicio al cliente; requieren estado `APPROVED`, categoría `authentication|marketing|utility` y parámetros `named` o `positional`. 🔄 (categorías, límites y calidad cambian)
9. **Messenger/Instagram:** comparten Send API (`POST /{PAGE-ID}/messages`) y Page Access Token. El destinatario es PSID (Messenger) o IGSID (Instagram). Ventana estándar de 24 h (hasta 7 días en ciertos flujos de anuncios). 🔄
10. **Cambio normativo vigente:** desde **27-abr-2026**, las etiquetas `CONFIRMED_EVENT_UPDATE`, `ACCOUNT_UPDATE` y `POST_PURCHASE_UPDATE` devuelven error 100. 🔄
11. **Instagram:** requiere activar *Connected Tools → Allow Access to Messages*. Los adjuntos tipo `share` (legado) quedan obsoletos después de **feb-2026**. Hay tres modelos de webhook distintos según el setup (Unified Login, Instagram Login, Facebook Login): el host y el tipo de token **no son intercambiables**. 🔄
12. **mTLS opcional** para webhooks; el CA `meta-outbound-api-ca-2025-12.pem` sustituye al certificado DigiCert que expiró el **15-abr-2026**. CN del cliente: `client.webhooks.fbclientcerts.com`. 🔄
13. **IDs:** WABA/Messaging account ID y Phone Number ID aparecen en App Dashboard → WhatsApp → API Setup; también en Business Settings → Accounts → WhatsApp Business Accounts. Page ID vía `GET /me/accounts`.

### Telegram

14. Bot API usa `https://api.telegram.org/bot<token>/<METHOD>`. `setWebhook(url, secret_token, allowed_updates, max_connections, drop_pending_updates)`; el secreto viaja en `X-Telegram-Bot-Api-Secret-Token` (1-256 caracteres `A-Za-z0-9_-`). `max_connections` 1-100, default 40. No hay HMAC en Bot API. 🔄
15. Los updates se conservan como máximo **24 horas**. `Update` trae `update_id` (clave de dedupe) y `message.chat.id` para responder. `sendMessage` usa `chat_id` y `text` (1-4096 caracteres).
16. Bot API **10.5** publicada el **22-nov-2026**; el changelog añade métodos (p. ej. `sendRichMessage`). El contrato de `setWebhook`/`sendMessage` sigue estable, pero la API crece rápido. 🔄
17. **Nota de método:** `core.telegram.org` devolvió error de transporte al intentar `webfetch` directo durante la consulta. Los datos de Telegram se confirmaron mediante fragmentos indexados por el buscador procedentes de las páginas oficiales (`core.telegram.org/bots/api`, `bots/api/methods/setWebhook.md`, `bots/api/methods/sendmessage.md`, `bots/webhooks.md`, `bots/api-changelog`). **Confianza: media-alta**; reverificar con `curl` o navegador antes de implementar.

### Email

18. **IMAP IDLE** está definido en **RFC 2177** (1997). Requiere que el servidor anuncie `IDLE` en `CAPABILITY`; se envía `DONE` para terminar; el RFC recomienda renovar al menos cada **29 minutos**. Es estable (no cambia).
19. **Gmail:** las contraseñas de aplicación de 16 dígitos requieren 2FA. Para OAuth2, el scope de IMAP/SMTP clásico es `https://mail.google.com/` (restricted, exige verificación de app); existen scopes más limitados (`gmail.modify`, `gmail.send`) que aplican a Gmail API, no a IMAP puro. 🔄 (política de verificación)
20. **Microsoft 365:** Basic auth está **desactivado en todos los tenants** para IMAP/POP y otros protocolos; se usa OAuth2 (XOAUTH2) o Graph API. SMTP AUTH sigue disponible vía OAuth2, con un calendario de retirada de Basic que se ha **actualizado en 2026** — consultar el aviso oficial antes de fijar fecha. 🔄
21. Hilos: `Message-ID`, `In-Reply-To` y `References` son estándar RFC 5322; clients como Gmail/Outlook agrupan con esas cabeceras. No requieren endpoint propietario.

### Twilio

22. **Firma:** `X-Twilio-Signature` con HMAC-SHA1 por defecto usando el Auth Token sobre URL exacta + parámetros. Se recomienda encarecidamente usar el SDK (`validateRequest` / `validateRequestWithBody`). Es posible usar *shared keys* y HMAC-SHA256 mediante Webhooks Configuration API; la cabecera `X-Twilio-Webhooks-Signature-Settings` indica clave y algoritmo. 🔄
23. Twilio no tiene rango IP fijo → no filtrar por IP. Los parámetros pueden crecer sin aviso: pasar **todos** los parámetros recibidos al validador.
24. Llamada entrante: Twilio pide TwiML al webhook del número; parámetros `CallSid`, `From`, `To`, `CallStatus`, `Direction`. `<Record>` admite `recordingStatusCallback`, `transcribe`, `transcribeCallback`; la transcripción nativa es de pago, **solo inglés EEUU** y para grabaciones de 2-120 s. 🔄
25. **Consentimiento:** Twilio advierte explícitamente sobre leyes de grabación (p. ej. California Invasion of Privacy Act). El cumplimiento es responsabilidad del operador.

### Widget y canal genérico

26. No existe documentación oficial externa para los endpoints `/public/widget/*` ni para el esquema HMAC saliente: son **definiciones propias de Nexo Inbox** derivadas del contrato. No se han inventado endpoints de terceros.

---

## 2. Hallazgos relevantes para Vercel

27. **WebSockets en Functions (cambio reciente).** Vercel documenta soporte de WebSockets en todos los planes con Fluid compute (default en proyectos nuevos desde 23-abr-2025), incluido un ejemplo con Socket.IO. El cliente debe usar `transports: ['websocket']` y configurar `path`; el estado, las salas y la presence deben ir a un store externo; la conexión se cierra al alcanzar `maxDuration`. 🔄 **Antes de 2025 esto no era posible: no repetir la afirmación antigua de que Socket.io no funciona en Vercel.**
28. **Fastify aparece en la lista de backends con configuración automática** (*Backends on Vercel*, 2026-08-20). Aun así, los procesos residentes (workers, IDLE) siguen necesitando otra estrategia. 🔄
29. **Límites (doc. 2026-08-24):** Hobby 300 s máx. y 2 GB; Pro 800 s máx. (1800 s en beta con requisitos), hasta 4 GB; body 4.5 MB por defecto; bundle 250 MB; región única por defecto (`iad1`). 🔄
30. **Cron Jobs es legacy** y migra a **Schedules**. En Hobby, Cron Jobs solo permite **una vez al día**; Schedules impone un jitter fijo de 15 min (intervalo mínimo 15 min). En Pro, 1 min. `vercel.json` usa `schedules: { nombre: { schedule, timezone, jitter, function|path|topic } }` y `experimentalTriggers`. 🔄
31. **Vercel Queues (Beta):** topics duraderos, reintentos automáticos, `at-least-once`, `handleCallback`, `dead-letter`, `send()`; sustituye a BullMQ cuando se migra del todo. Vercel Workflows se construye sobre Queues para flujos largos. 🔄
32. **Bases de datos:** Neon documenta `CREATE EXTENSION IF NOT EXISTS vector` e índices HNSW/IVFFlat; Supabase ofrece pgvector. Para Functions conviene URL pooled y `attachDatabasePool` de `@vercel/functions`. 🔄
33. **Costes:** Functions se cobran por CPU activa + memoria aprovisionada; el tiempo esperando I/O no cuenta como CPU activa. WebSockets consumen Functions mientras la conexión está activa, además de transferencia de datos. Revisar precios vigentes: no se han copiado cifras a este documento porque cambian por plan y región. 🔄

---

## 3. Fuentes oficiales consultadas

Todas visitadas el **2026-11-27** salvo indicación. "Confirmado" significa que la página se leyó directamente; "indexado" significa que se obtuvo el fragmento de la página oficial a través del buscador (confianza algo menor).

| # | Fuente | URL | Uso principal | Estado |
| --- | --- | --- | --- | --- |
| 1 | Meta — Create a webhook endpoint (WhatsApp) | https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint | GET challenge, `X-Hub-Signature-256`, reintentos 7 días, lotes 1000 | Confirmado |
| 2 | Meta — messages webhook reference | https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/reference/messages | Payloads entrantes/estados, BSUID, errores | Confirmado |
| 3 | Meta — Webhooks Getting Started | https://developers.facebook.com/docs/graph-api/webhooks/getting-started | Verificación genérica, mTLS, 36 h | Confirmado |
| 4 | Meta — Text messages (WhatsApp) | https://developers.facebook.com/docs/whatsapp/cloud-api/messages/text-messages | `POST /{PHONE_NUMBER_ID}/messages`, 4096 chars, respuesta | Confirmado |
| 5 | Meta — Template fundamentals | https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/overview | Plantillas, categorías, parámetros, estados | Confirmado |
| 6 | Meta — Send a message (Messenger/Instagram) | https://developers.facebook.com/documentation/business-messaging/messenger-platform/send-messages | Send API, ventanas, PSID/IGSID, tags, errores | Confirmado |
| 7 | Meta — Get started with Instagram Messaging | https://developers.facebook.com/documentation/business-messaging/instagram-messaging/get-started | Permisos, Page token, Connected Tools | Confirmado |
| 8 | Meta — Instagram Webhooks | https://developers.facebook.com/documentation/instagram-platform/webhooks | Modelos de webhook y campos | Confirmado |
| 9 | Meta — Instagram webhook examples | https://developers.facebook.com/documentation/instagram-platform/webhooks/examples | Payload `messaging`, `message`, `messaging_seen` | Confirmado |
| 10 | Meta — WhatsApp accounts / solution providers | https://developers.facebook.com/documentation/business-messaging/whatsapp/whatsapp-business-accounts ; https://developers.facebook.com/documentation/business-messaging/whatsapp/solution-providers/manage-phone-numbers | Dónde encontrar WABA y Phone Number ID | Indexado |
| 11 | Telegram — Bot API | https://core.telegram.org/bots/api | `setWebhook`, `sendMessage`, secret token, 24 h | Indexado (webfetch falló) |
| 12 | Telegram — setWebhook | https://core.telegram.org/bots/api/methods/setWebhook.md | Parámetros exactos, `max_connections` 1-100 | Indexado (webfetch falló) |
| 13 | Telegram — sendMessage | https://core.telegram.org/bots/api/methods/sendmessage.md | `chat_id`, `text` 1-4096 | Indexado (webfetch falló) |
| 14 | Telegram — Webhooks | https://core.telegram.org/bots/webhooks | Curl de `setWebhook`, certificado | Indexado (webfetch falló) |
| 15 | Telegram — Bot API changelog | https://core.telegram.org/bots/api-changelog | Bot API 10.5, 22-nov-2026 | Indexado (webfetch falló) |
| 16 | IETF — RFC 2177 (IMAP4 IDLE) | https://www.rfc-editor.org/rfc/rfc2177 | IDLE, `DONE`, renovación 29 min | Confirmado |
| 17 | Google — Gmail API scopes | https://developers.google.com/gmail/api/auth/scopes | `https://mail.google.com/`, scopes sensibles/restringidos | Confirmado |
| 18 | Google — Sign in with App Passwords | https://support.google.com/accounts/answer/185833 | App password de 16 dígitos | Indexado |
| 19 | Microsoft — Deprecation of Basic auth in Exchange Online | https://learn.microsoft.com/en-us/exchange/clients-and-mobile-in-exchange-online/deprecation-of-basic-authentication-exchange-online | Basic desactivado, OAuth2 para IMAP/SMTP, calendario actualizado | Confirmado |
| 20 | Twilio — Secure webhooks | https://www.twilio.com/docs/usage/webhooks/webhooks-security | `X-Twilio-Signature`, SDK, shared keys, JSON `bodySHA256` | Confirmado |
| 21 | Twilio — TwiML Voice | https://www.twilio.com/docs/voice/twiml | Parámetros de llamada entrante, TwiML, status callbacks | Confirmado |
| 22 | Twilio — `<Record>` | https://www.twilio.com/docs/voice/twiml/record | Grabación, transcripción, consentimiento | Confirmado |
| 23 | Vercel — WebSockets | https://vercel.com/docs/functions/websockets | Socket.IO, Fluid compute, reconexión, estado externo | Confirmado |
| 24 | Vercel — Functions Limits | https://vercel.com/docs/functions/limitations | Duración, memoria, body, bundle, regiones | Confirmado |
| 25 | Vercel — Backends on Vercel | https://vercel.com/docs/frameworks/backend | Fastify zero-config, adaptación a serverless | Confirmado |
| 26 | Vercel — Cron Jobs usage & pricing | https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing | Legacy, Hobby 1/día, Pro 1/min | Confirmado |
| 27 | Vercel — Schedules configuration | https://vercel.com/docs/schedules/configuration | `schedules`, `experimentalTriggers`, jitter 15 min Hobby | Confirmado |
| 28 | Vercel — Queues | https://vercel.com/docs/queues | Topics duraderos, `at-least-once`, `handleCallback` | Confirmado |
| 29 | Neon — pgvector | https://neon.com/docs/extensions/pgvector | `CREATE EXTENSION vector`, HNSW/IVFFlat | Indexado |
| 30 | Contrato interno | `CONTRATO.md`, `.env.example` (raíz) | Nombres de variables, rutas, DTO, decisiones | Local |

---

## 4. Datos que pueden haber cambiado / acciones de reverificación

| Dato | Riesgo | Acción antes de release |
| --- | --- | --- |
| Versión Graph API (`v27.0` en ejemplos) | Meta retira versiones | Leer el changelog de Graph y fijar versión en un único módulo. |
| Ventanas de mensajería y etiquetas de Meta | Cambios de política 2026 | Revisar Send messages y Messenger Platform changelog. |
| `share` en Instagram (obsoleto feb-2026) | Puede desaparecer | Ignorar el tipo y usar `ig_post`/`reel` según doc vigente. |
| BSUID en WhatsApp | Funcionalidad reciente | Comprobar `contacts.user_id` en el payload real y mantener `wa_id` como fallback. |
| Certificado CA de mTLS de Meta | Rotación anual | Descargar el CA vigente si se activa mTLS. |
| Telegram Bot API 10.5 | Nuevos métodos y tipos | Verificar `setWebhook`/`sendMessage` con un `curl` real. |
| Calendario de retirada de Basic auth SMTP | Microsoft lo ha actualizado en 2026 | Leer el aviso de Tech Community enlazado desde Microsoft Learn. |
| Límites y precios de Vercel (duración, WebSockets, Queues beta) | Cambian varias veces por año | Releer `functions/limitations`, `functions/websockets` y `queues`. |
| Cron vs Schedules | Migración en curso | Comprobar qué propiedad acepta el proyecto (`crons` o `schedules`). |
| Soporte de pgvector en Neon/Supabase | Versiones de extensión | Verificar `CREATE EXTENSION` y tipo de índice en el proveedor contratado. |

## 5. Límites de esta investigación

- No se han inventado endpoints oficiales: todo lo que no aparece en una fuente oficial se etiqueta como **propio de Nexo Inbox** (widget, HMAC saliente, nombres de adaptadores).
- No se han ejecutado llamadas reales a ninguna API de proveedor; los payloads son ejemplos de la documentación oficial.
- Las cifras de coste concretas se omiten deliberadamente: cambian por plan, región y moneda.
- `INTEGRACIONES.md` contiene ejemplos de código TypeScript que son **propuestas de implementación**, no fragmentos copiados de SDKs de terceros.
