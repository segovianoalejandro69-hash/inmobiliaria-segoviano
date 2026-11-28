# Plan: CRM conversacional propio para uso interno (estilo Chatwoot)

**Objetivo:** construir una plataforma de atención/conversación con funciones equivalentes a Chatwoot, de uso exclusivo dentro de la empresa.
**Fecha:** 27 de noviembre de 2026.

---

## 0. Decisión clave: ¿fork o construir desde cero?

**Recomendación: no reescribirlo desde cero. Hacer un fork/self-host de Chatwoot Community Edition y construir encima.**

Razones:
- El núcleo de Chatwoot es **MIT**: puedes usarlo, modificarlo y distribuirlo internamente sin pagar licencia por agente (solo conservar el aviso de copyright).
- Ya resuelve los problemas difíciles: bandeja omnicanal, estado de conversaciones, realtime, API, webhooks, adjuntos, informes.
- Esos años de desarrollo no se recuperan "haciendo uno propio" a menos que el presupuesto sea muy grande.
- El coste de self-hosting es una VM (~$20-50/mes), no licencias por agente.

**Cuándo sí construir desde cero:** solo si tu modelo de datos es radicalmente distinto (p. ej., quieres que el inbox y tu CRM/ERP sean *la misma* base de datos con objetos compartidos, o tienes requisitos de compliance incompatibles con Rails/PostgreSQL estándar). Incluso en ese caso, conviene inspirarse en su arquitectura, no reinventar cada pieza.

**Estrategia híbrida recomendada (la más rápida):**
> Chatwoot = "front desk" (bandeja + canales + IA), y una **capa delgada propia** (microservicio) que añade lo específico de tu empresa (deals, tareas, clientes) y sincroniza vía API/webhooks.

---

## 1. Arquitectura objetivo (componentes)

```
 Canales (entrada)               Núcleo                          Capa propia / salida
 ──────────────────              ──────                          ────────────────────
 Web widget (Socket.io)  ┐
 Email IMAP/SMTP         ├─> Ingest + Webhooks ─> Conversación   ─> CRM/ERP interno
 WhatsApp Cloud API      │   (adapters)            (estado,       ─> Webhooks firmados (HMAC)
 Instagram/Messenger     │                        asignación,    ─> Slack / Teams
 Telegram Bot API        ┘                        etiquetas)     ─> Reporting (Metabase)
 Twilio Voice/SMS                                       │
 API Channel (custom)                                   ├─> Redis (colas, realtime)
                                                         ├─> PostgreSQL (+pgvector)
                                                         └─> S3 (adjuntos)
                                                       
 IA (RAG): tus docs/PDF/FAQ -> OpenAI/Claude/Gemini o LLM local (Ollama)
```

### Piezas y decisiones técnicas

| Pieza | Implementación recomendada | Notas |
|---|---|---|
| Bandeja / core | Chatwoot Community (Ruby on Rails + Vue) | No tocar el core directamente |
| Base de datos | PostgreSQL 12+ con extensión pgvector | Para búsqueda semántica de la knowledge base |
| Colas / caché / realtime | Redis 6+ / Valkey | Sidekiq para jobs, ActionCable para WebSockets |
| Adjuntos | S3-compatible (MinIO si quieres 100% on-prem) | |
| Web widget | Widget de Chatwoot embebido o propio |SDK de Chatwoot para identificar usuarios y pasar atributos |
| WhatsApp | **Meta WhatsApp Cloud API** (oficial) | Evita clientes no oficiales: riesgo de baneo |
| Email | IMAP IDLE + SMTP (Gmail/Outlook/servidor propio) | Agrupar respuestas en hilos |
| Voz/SMS | Twilio (o Asterisk/FreePBX si quieres on-prem) | Grabación/transcripción con consentimiento |
| IA | Servicio propio con tu API key (o LLM local con Ollama) | RAG sobre tus documentos, guardrails, handoff a humano |
| Automatizaciones | Reglas + macros + temporizadores (Sidekiq) | SLA, asignación automática, horarios |
| Help Center | Portal de Chatwoot o estático (Docusaurus) | Multi-idioma, dominio propio |
| Informes | Incorporados + Metabase/Superset | CSAT, tiempos de respuesta, volumen |
| Auth | Usuarios locales de Chatwoot; SSO con Keycloak/Authentik/OAuth2-Proxy | El SSO nativo es de pago; un proxy externo lo resuelve |
| Integraciones | REST API + webhooks HMAC + Agent Bot API | Conectar tu CRM/ERP, Slack/Teams |

---

## 2. Roadmap por fases (tiempo estimado con 1 persona técnica)

### Fase 0 — Requisitos (1-2 días)
- Decidir canales prioritarios: **empieza con web chat + email + WhatsApp**; añade Telegram/voz después.
- Listar los campos de tu empresa que deben viajar con cada contacto (custom attributes).
- Definir equipos, horarios, SLA y quién recibe qué.

### Fase 1 — Infraestructura base (3-5 días)
1. VPS Linux (Ubuntu 22.04), **4 GB RAM mínimo / 8 GB recomendado**, 50 GB SSD.
2. Docker Compose con Chatwoot + PostgreSQL + Redis + MinIO.
3. Dominio propio + Nginx + Let's Encrypt (SSL).
4. Backups automáticos: `pg_dump` diario + volúmenes a S3/MinIO.
5. Crear usuarios, primeras bandejas, marca (logo/colores), idioma español.

### Fase 2 — Canales y operación (1-2 semanas)
6. Instalar el widget en la web; pasar atributos del cliente (id de tu CRM, plan, etc.).
7. Conectar email (IMAP/SMTP) con hilos.
8. Conectar WhatsApp Cloud API (número propio, plantillas de mensajes, Meta Business Manager).
9. Importar contactos (CSV / Contact API).
10. Configurar etiquetas, equipos, asignación automática, macros, respuestas rápidas, horarios y auto-respuestas.

### Fase 3 — IA propia (2-3 semanas)
11. Subir tus documentos, PDFs y FAQs a la knowledge base; activar pgvector.
12. Desplegar servicio de IA (microservicio) con:
    - **RAG**: recupera fragments relevantes y genera respuesta con tu proveedor de LLM.
    - **Guardrails**: qué puede responder, tono, temas prohibidos, horarios y audiencia.
    - **Herramientas**: consultar pedidos/estado en tu ERP mediante function calling.
    - **Handoff**: si no sabe o el cliente pide humano, abre la conversación para tu equipo.
13. Copilot para borradores, resúmenes y traducción en el editor.
14. Medir: conversaciones resueltas por IA vs transferidas, ahorro de tiempo.

> Alternativa: contratar **Premium Support ($19/agente/mes)** y usar Captain oficial con tu clave OpenAI; es la vía rápida si no quieres mantener tu propio servicio de IA.

### Fase 4 — Integración con tu negocio (1-2 semanas)
15. Webhooks salientes firmados (HMAC) hacia tu CRM/ERP: crear contacto, negocio, tarea.
16. Dashboard Apps para embeber pantallas internas dentro de la conversación.
17. Slack/Teams: notificaciones y respuesta desde el chat de equipo.
18. Políticas SLA, CSAT y encuestas post-conversación.

### Fase 5 — Producción y mantenimiento (continuo)
19. Monitorización (Uptime Kuma + Grafana) y alertas.
20. **Actualizaciones mensuales**: hacer `git fetch` del upstream y fusionar; por eso NO debes editar archivos del core directamente.
21. Revisión trimestral de seguridad, backups y costes de IA.

---

## 3. Cómo "hacerlo tuyo" sin romper las actualizaciones

Regla de oro: **personaliza por encima, no por dentro.**

- ✅ Custom attributes, etiquetas, macros, vistas, branding y dominio propio: están en la BD, se conservan en las actualizaciones.
- ✅ Microservicio propio conectado por REST API + webhooks: es independiente del upgrade de Chatwoot.
- ✅ Dashboard Apps para UI a medida dentro del inbox.
- ⚠️ Si necesitas cambiar el core: haz un fork, crea una rama `custom/` con commits pequeños y documentados y rebasea cada mes contra `upstream/main`. Nunca edites la carpeta `enterprise/` (es propietaria).
- ⚠️ MIT exige conservar el aviso de licencia/copyright, aunque sea uso interno.

---

## 4. Coste estimado (empresa pequeña, 5-10 agentes)

| Concepto | Coste mensual aprox. |
|---|---|
| Servidor VPS (4-8 GB RAM) | $20-50 |
| Dominio + SSL | ~$1-2 (SSL gratis) |
| Chatwoot Community | $0 (licencia) |
| Captain oficial (opcional, self-hosted Premium) | $19/agente |
| API de IA (OpenAI/Claude) si la haces tú | $10-100 según volumen |
| Meta WhatsApp Cloud API | Tarifa por conversación de Meta (primeras 1.000 conversaciones de servicio/mes suelen ser gratuitas; verificar condiciones vigentes) |
| Twilio voz/SMS (si aplica) | Por minuto/mensaje |
| **Total típico sin IA de pago** | **$25-60/mes + tiempo de mantenimiento** |

El verdadero coste es **ingeniería**: una persona a tiempo parcial para despliegue, actualizaciones y resolución de incidencias.

---

## 5. Riesgos y precauciones

1. **WhatsApp no oficial**: usar bots no oficiales viola los términos de Meta y puede banear el número. Usar Cloud API o un BSP.
2. **Legal/privacidad**: consentimiento para grabar llamadas, política de retención de datos y GDPR/LFPDPPP según tu país; define quién accede a qué conversación.
3. **Límites de la edición Community**: no incluye Captain, voz, branding (en algunos casos), roles avanzados ni SSO; necesitas licencia de pago o implementarlo tú.
4. **Informes**: los informes nativos son correctos pero no tan profundos como Zendesk; si necesitas analítica avanzada, exporta a Metabase.
5. **Complejidad del fork**: cuantos más archivos del core modifiques, más doloroso será cada upgrade. Prioriza la capa de integración externa.

---

## 6. Resumen en una frase

> **Alquila la base (Chatwoot self-hosted), construye tu capa (microservicio con tu IA y tu CRM) y mantén el fork limpio para poder actualizar cada mes.** Es la forma de tener un "CRM conversacional propio" en semanas en lugar de meses, sin pagar por agente y con control total de los datos.

---

## 7. Próximos pasos concretos

- [ ] Confirmar canales iniciales y si ya existe CRM/ERP al que conectarse.
- [ ] Elegir proveedor de IA (API externa vs LLM local).
- [ ] Preparar VPS + dominio.
- [ ] Crear `docker-compose.yml` base y verificar que arranca Chatwoot.
- [ ] Diseñar el esquema de custom attributes y los webhooks hacia tu sistema.
