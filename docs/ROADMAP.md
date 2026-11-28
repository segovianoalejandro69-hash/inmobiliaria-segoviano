# Roadmap de entrega — Nexo Inbox

Estimaciones realistas para un equipo pequeño (1 backend, 1 frontend/diseño, 1 widget, revisión del orquestador). Los tiempos son **días laborables** y asumen que las credenciales de proveedor están disponibles. La App Review de Meta y la verificación OAuth de Google pueden añadir semanas de espera externa y no se contabilizan como trabajo de desarrollo.

| Fase | Duración | Entregable principal | Dependencias |
| --- | --- | --- | --- |
| F0 — Contrato y andamiaje | 1-2 días | Estructura del monorepo, CONTRATO, .env.example, docker-compose, DTO compartidos | — |
| F1 — Núcleo del inbox | 5-7 días | API REST, auth, DB, realtime, UI mínima funcional | F0 |
| F2 — Widget web | 3-4 días | Script embebible + endpoints públicos | F1 |
| F3 — Canales "rápidos" | 4-5 días | Telegram + WhatsApp + Meta (IG/Messenger) | F1, credenciales |
| F4 — Email, voz y API | 5-7 días | IMAP IDLE + SMTP, Twilio, canal genérico, outbox endurecido | F1, F3 |
| F5 — IA, reportes y pulido | 5-7 días | RAG/pgvector, copiloto, reportes, CSAT, permisos, tests | F1-F4 |
| F6 — Despliegue | 3-5 días | Frontend en Vercel, backend/service, monitorización, runbooks | F5 |

**Total orientativo:** 4-6 semanas de trabajo efectivo, más los plazos de aprobación externos.

---

## F0 — Contrato y andamiaje (1-2 días)

**Entregas**

- `CONTRATO.md`, `.env.example`, `docker-compose.yml`, `vercel.json`, `README.md`.
- `packages/shared` con los DTO exactos: `Role`, `Channel`, `ConversationStatus`, `Priority`, `SenderType`, `ContactDTO`, `MessageDTO`, `ConversationDTO`, `ChannelConfigDTO`.
- Documentación inicial (`docs/`).

**Criterios de aceptación**

- [ ] Un `pnpm install` desde cero funciona en Windows y Linux.
- [ ] `docker compose up -d` levanta Postgres + Redis.
- [ ] Los tipos compartidos compilan con `strict: true`.
- [ ] No existe código copiado de terceros; licencia MIT propia.

---

## F1 — Núcleo del inbox (5-7 días)

**Entregas**

- Fastify con todos los endpoints `/api/v1` del contrato (auth, conversaciones, contactos, labels, macros, automations, integraciones, reportes, CSAT, health).
- Prisma con el modelo de datos de `ARQUITECTURA.md`, incluido `UNIQUE(channel, externalId)`.
- Máquina de estados `OPEN/PENDING/RESOLVED/SNOOZED`.
- Socket.io en `/inbox` con salas `inbox:global` y `conversation:<id>`.
- UI: bandeja única con filtros por canal, estado, agente y etiqueta; panel de conversación.

**Criterios de aceptación**

- [ ] `GET /inboxes` devuelve exactamente una bandeja (`id: 'global'`).
- [ ] `POST /auth/register` + `/auth/login` + `/auth/me` funcionan con JWT y roles.
- [ ] `PATCH /conversations/:id` valida transiciones de estado; un mensaje entrante reabre `RESOLVED`.
- [ ] Los eventos `conversation:new`, `conversation:updated`, `message:new`, `typing`, `presence:update`, `integration:updated` llegan al navegador.
- [ ] `GET /health` responde `{ status: 'ok', version }`.
- [ ] Sin credenciales de canales, el arranque no falla y `/integrations` muestra `configured: false`.

---

## F2 — Widget web (3-4 días)

**Entregas**

- `apps/widget`: script JS embebible, config por `NEXT_PUBLIC_WIDGET_ID`, burbuja y formulario.
- Endpoints `/api/v1/public/widget/config/:widgetId`, `/conversations`, `/messages`.

**Criterios de aceptación**

- [ ] El widget se integra con un snippet en una página de prueba y crea conversación `channel: 'WEB'` en la bandeja única.
- [ ] Config sin secretos; CORS restringido por `CORS_ORIGIN`.
- [ ] `widgetId` inválido/desactivado no crea conversaciones.
- [ ] Rate limit básico y validación de longitud de mensaje.

---

## F3 — Canales rápidos (4-5 días)

**Entregas**

- WhatsApp Cloud API, Telegram, Instagram Messaging y Messenger, todos con `INTEGRACIONES.md` como referencia.
- Router `/api/v1/webhooks/:channel` con verificación por canal.
- Adaptador con `sin_configurar` y test de conexión.

**Criterios de aceptación**

- [ ] GET de verificación Meta devuelve `hub.challenge`; token inválido → 4xx.
- [ ] Firma `X-Hub-Signature-256` calculada con `META_APP_SECRET` sobre el body crudo; firma inválida → sin efectos.
- [ ] `setWebhook` de Telegram devuelve `true` y la cabecera secreta se valida.
- [ ] Reenviar el mismo `wamid` / `update_id` / `mid` no duplica mensajes.
- [ ] `statuses` de WhatsApp y `messaging_seen` de Instagram actualizan entrega/lectura.
- [ ] Envío de texto real y, en WhatsApp, de plantilla aprobada en entorno de prueba.

---

## F4 — Email, voz y API genérico (5-7 días)

**Entregas**

- Worker IMAP IDLE + envío SMTP con hilos (`In-Reply-To`/`References`).
- Twilio: webhook de voz, TwiML, grabación/transcripción y consentimiento.
- Canal API: bearer entrante + HMAC saliente desde el outbox.
- Outbox con reintentos, backoff, dead-letter y máscara de secretos.

**Criterios de aceptación**

- [ ] Correo nuevo entra en la bandeja única; `Message-ID` duplicado no se duplica.
- [ ] Respuesta por SMTP agrupa en el mismo hilo en Gmail/Outlook.
- [ ] Webhook Twilio con firma inválida → 403; TwiML devuelto es XML válido.
- [ ] Aviso de grabación se reproduce antes de `<Record>` y queda evidencia.
- [ ] Webhook saliente del canal API lleva timestamp + firma y rechaza replay.
- [ ] Tras 5 reintentos fallidos, el evento pasa a dead-letter y se notifica.

---

## F5 — IA, reportes y pulido (5-7 días)

**Entregas**

- `AI_PROVIDER=none|openai|local`, embeddings en pgvector, RAG sobre base de conocimiento.
- Copiloto: resumen, respuesta sugerida, detección de idioma (revisión humana obligatoria).
- `GET /reports/overview`: total, open, resolved, tiempos de primera respuesta/resolución, por canal/agente, CSAT.
- `POST /csat`, permisos por rol, tests unitarios e integración.

**Criterios de aceptación**

- [ ] Con `AI_PROVIDER=none` el producto funciona íntegramente y el copiloto no aparece.
- [ ] La recuperación RAG devuelve fragmentos citados y la sugerencia nunca se envía sola.
- [ ] Los reportes cuadran con los datos de la BD en un escenario de prueba de 20 conversaciones.
- [ ] Un agente no puede ver ni modificar conversaciones asignadas a otro equipo según su rol.
- [ ] Cobertura mínima de tests en adaptadores (firma, idempotencia, degradación).

---

## F6 — Despliegue (3-5 días)

**Entregas**

- Ver `VERCEL.md`: frontend en Vercel, Postgres/Redis administrados, estrategia de colas y realtime.
- Runbook de arranque, variables por entorno, monitorización y backup.

**Criterios de aceptación**

- [ ] Preview de Vercel despliega Next.js sin custom server.
- [ ] Secretos del backend no aparecen en el bundle del navegador.
- [ ] Webhooks de los proveedores apuntan a HTTPS público y pasan verificación.
- [ ] Socket.io reconecta tras cierre de Function y recupera suscripciones.
- [ ] Plan de email elegido y documentado (worker externo o polling).
- [ ] `GET /health` y la dead-letter tienen alerta configurada.

---

## Riesgos y mitigaciones

| Riesgo | Impacto | Mitigación |
| --- | --- | --- |
| App Review de Meta / verificación OAuth de Google | Bloquea producción semanas | Usar tokens de prueba en desarrollo; iniciar revisiones en F3/F4, no al final. |
| Cambio de versión de Graph API o de límites de Vercel | Endpoints/límites distintos | Versionar Graph en un único módulo; revisar `RESEARCH.md` antes de cada release. |
| Reintentos de webhooks duplicados | Mensajes duplicados | `UNIQUE(channel, externalId)` + tests de reenvío. |
| Retirada de Basic auth en SMTP | Email no envía | OAuth2 desde el primer día para M365; app password solo para Gmail. |
| Coste de WebSocket/CPU en serverless | Factura inesperada | Medir en Preview; considerar Pusher/Ably o backend externo si el volumen crece. |
| Grabación de llamadas sin consentimiento | Riesgo legal | Aviso obligatorio antes de `<Record>` y registro de consentimiento. |

## Definición de "terminado" para cada canal

Un canal solo se considera terminado cuando: (1) verifica firma/token, (2) recibe y normaliza mensajes reales, (3) envía mensajes reales, (4) es idempotente, (5) degrada a `sin_configurar`, (6) tiene su checklist de `INTEGRACIONES.md` completo y (7) figura en `/config/integraciones` con `docsUrl` y `envKeys` correctos.
