# Informe de investigación: Chatwoot

**Fecha de investigación:** 27 de noviembre de 2026
**Fuentes:** sitio oficial de Chatwoot, documentación para desarrolladores, repositorio GitHub, blog/changelog oficial, y análisis independientes (2026). Los precios y características se verificaron contra la página oficial de precios en noviembre de 2026.

---

## 1. Resumen ejecutivo

Chatwoot es una **plataforma de atención al cliente de código abierto y autohospedable** (alternativa a Intercom y Zendesk) que unifica en una sola bandeja de entrada las conversaciones de website live chat, email, WhatsApp, Instagram, Facebook Messenger, TikTok, X (Twitter), Telegram, LINE, SMS y voz. Combina esa bandeja omnicanal con un **centro de ayuda**, **automatizaciones**, **informes** y un **agente de IA llamado Captain**.

Su propuesta de valor se apoya en tres pilas:

- **Control de datos:** núcleo bajo licencia MIT; puedes alojarlo tú mismo y evitar dependencia de un proveedor (clave en sectores regulados).
- **Modelo de precio transparente:** pago por agente, sin cargos por conversación en los planes de pago (sujeto a política de uso justo), frente a la facturación por resolución de IA de competidores.
- **IA integrada:** Captain responde preguntas frecuentes, asiste a los agentes con borradores, traduce, detecta brechas de conocimiento y puede ejecutar herramientas personalizadas.

**Cifras mencionadas por la empresa (2026):** 15.000+ organizaciones usan Chatwoot Cloud, 200.000+ instalaciones autohospedadas, ~37.000-40.000 estrellas en GitHub, 400+ colaboradores y 5.000+ commits. Equipo distribuido entre EE. UU. e India.

---

## 2. Qué es Chatwoot

Chatwoot es un *customer engagement platform*: un "shared inbox" (bandeja compartida) donde todos los canales de comunicación con el cliente convergen en una única cola de conversaciones. Cada agente ve el perfil del contacto, el historial completo, notas internas y atributos personalizados mientras responde.

**Características generales:**

| Área | Qué incluye |
|---|---|
| Canales | Website live chat, email (IMAP/SMTP: Gmail, Outlook, etc.), WhatsApp Business API (oficial), Messenger, Instagram DM, TikTok DM, X DM/menciones, Telegram, LINE, SMS (Twilio y otros), voz (Twilio Voice y WhatsApp Calling), canal API personalizado |
| Colaboración | Equipos, asignación automática, notas privadas con @menciones, etiquetas, prioridad, detección de colisiones (evita respuestas duplicadas), filtros y vistas personalizadas, capacidad de agentes |
| Productividad | Respuestas rápidas (canned responses), macros (combinan respuesta + etiqueta + posponer), reglas de automatización, atajos de teclado, barra de comandos, acciones en bloque, horarios de oficina y auto-respuestas |
| Contactos | Perfiles unificados, notas, segmentos, atributos personalizados, formularios previos al chat, importación CSV, Campaigns (mensajes proactivos) |
| Informes | Dashboard en tiempo real, informes de conversaciones, agente, bandeja, etiqueta, equipo, CSAT y descarga de informes |
| Help Center | Base de conocimiento pública, multi-idioma, dominio propio con SSL, búsqueda con IA, portales por audiencia |
| Seguridad | SOC 2 Type II, cifrado en reposo y en tránsito, audit logs, control de acceso por roles, SSO/SAML (Enterprise), cumplimiento GDPR |

---

## 3. Historia y empresa

| Año | Hito |
|---|---|
| 2016 | Cuatro fundadores (Pranav, Nithin, Subin y Manoj), con experiencia en Freshworks, registran chatwoot.com como herramienta de soporte para redes sociales |
| 2017 | Lanzamiento accidental en Product Hunt; entrevista en 500 Startups (no aceptados); el producto no reduce el churn y cierran |
| 2019 | Resurrección: ante el auge del GDPR y la demanda de alternativas self-hosted a Intercom/Zendesk, añaden live chat y **open-sourcean el proyecto el 14 de agosto de 2019**. Se sojan se une al equipo. Gran acogida en Hacker News |
| 2020 | Versiones mensuales regulares; versión estable en julio; **Chatwoot Inc. se incorpora en Delaware, EE. UU.** |
| 2021 | Y Combinator (batch W21, remoto, ene-mar); lanzamiento HN (396 puntos, 110 comentarios); **ronda semilla de $1,6 M** de Goat Capital, Uncorrelated Ventures, Y Combinator, Hack VC y ángeles (Austen Allred, Kurt Mackey de Fly.io, Mikhail Seregine) |
| 2024 | 50.000 instalaciones (mayo); 100º release |
| 2025 | Lanzamiento de **Captain**, el agente de IA (abril), inicialmente en beta y luego en todos los planes de pago |
| 2026 | Expansión fuerte: **voz (junio)**, traducción automática con Captain, Copilot con acciones masivas bajo aprobación, avatares personalizados, alertas de créditos, modelos de IA actualizados, 200.000+ instalaciones, ~40k estrellas en GitHub |

**Equipo y funding:** fundadores activos Pranav Raj (CEO) y Sojan Jose (CTO); ~14 personas; sede en San Francisco con oficina en Bengaluru. Inversores en el cap table: Austen Allred, Kurt Mackey y Mikhail Seregine.

---

## 4. Arquitectura y stack técnico

- **Backend:** Ruby on Rails
- **Frontend:** Vue.js
- **Base de datos:** PostgreSQL 12+ (con pgvector para búsqueda vectorial de la knowledge base de IA)
- **Caché / colas:** Redis 6+ (o Valkey)
- **Almacenamiento:** compatible con S3
- **Infraestructura:** Docker Compose, Kubernetes (Helm), despliegues en AWS, GCP, Azure, DigitalOcean y Heroku; también instalación por script en VM Linux
- **Reverse proxy:** Nginx (SSL/TLS)
- **Licenciamiento:** núcleo **MIT** en GitHub; las funciones enterprise están en una carpeta separada con licencia comercial que requiere licencia válida para uso en producción

**Requisitos según documentación oficial:** mínimo 2 CPU / 4 GB RAM / 20 GB SSD (Ubuntu 20.04+); recomendado producción 4+ CPU / 8 GB+ RAM / 50 GB+ SSD. Cloud se aloja en AWS (EE. UU.).

**API e integración:** REST API completa, webhooks firmados (HMAC), Agent Bot API (webhooks + token para conectar bots propios, Dialogflow, Rasa, Amazon Lex, o agentes basados en Claude/OpenAI/Gemini/LangChain), Dashboard Apps para embeber herramientas internas.

**Integraciones nativas:** Slack, Stripe, Shopify, Linear, Google Translate, Dialogflow, y analítica del Help Center (Google Tag Manager, GA4, Hotjar, Plausible, Amplitude, Microsoft Clarity, Meta Pixel).

> Nota: analistas señalan que el número de conectores *nativos* es limitado (alrededor de 7connectoras "live"); la mayor flexibilidad está en la API y los webhooks.

---

## 5. Captain: el agente de IA

Lanzado en abril de 2025 y muy ampliado durante 2026. No es un simple chatbot: es un conjunto de capacidades integradas en el flujo de soporte.

| Capacidad | Función |
|---|---|
| **Assistant** | Responde automáticamente a los clientes desde los inboxes conectados, aprende del Help Center, PDFs, páginas web y chats históricos, y transfiere a un humano cuando no puede ayudar. Se le puede asignar una conversación directamente desde el desplegable de "assignee" |
| **Knowledge** | Ingesta de webs, PDFs y FAQs; sincronización automática cuando cambian las fuentes |
| **Guardrails, guidelines y scenarios** | Controla qué responde, cómo suena y qué hace en situaciones concretas |
| **Audience y schedule** | Limita a qué clientes responde y en qué horarios |
| **Custom tools** | Consulta sistemas propios (p. ej., estado de un pedido) y, en versión Enterprise, conexiones MCP |
| **Copilot** | Redacta y mejora respuestas, cambia el tono, corrige gramática, resume, responde preguntas en lenguaje natural sobre el historial. En noviembre de 2026 puede revisar hasta 300 conversaciones a la vez, responder preguntas sobre informes y aplicar cambios en bloque (asignar, etiquetar, resolver, SLA, atributos...) **solo después de aprobación humana** |
| **Memories** | Guarda datos clave del cliente como notas de contacto para futuras interacciones |
| **Smart FAQs** | Detecta preguntas repetidas que el Help Center no cubre y propone artículos para revisar y aprobar |
| **Monitors / Triage** | Cuenta conversaciones que coinciden con un tema descrito en lenguaje natural; sugiere etiquetas, prioridad y equipo, o dispara reglas de automatización con condiciones escritas en texto plano |
| **Traducción** | Auto-translatar mensajes en ambos sentidos; desde noviembre de 2026 Captain es el proveedor recomendado (mejor que Google Translate en mensajes cortos, porque lee toda la conversación y conserva el tono). Se puede desactivar por conversación |

**Modelos y créditos:** en Cloud funciona con créditos (1 crédito ≈ 1 mensaje/acción de IA). Los planes incluyen 300 (Startups), 500 (Business) u 800 (Enterprise) créditos/mes; recarga extra a **$20 por 1.000 créditos** (no reembolsables, caducan a los 6 meses). Alertas por email al superar el 80 % del consumo. En self-hosted se usa tu propia clave de OpenAI y Chatwoot no cuenta créditos, pero requiere licencia Premium/Enterprise. En noviembre de 2026 Captain migró a modelos más recientes de OpenAI con motivo del retiro de GPT-4, sin cambios para el usuario.

**Novedades 2026 destacadas:** avatares personalizados para el asistente, Overview con métricas (conversaciones gestionadas, resueltas, transferidas, tiempo ahorrado), explicación de por qué dio una respuesta, Captain dentro del editor de respuestas y de la app móvil, transcripción de llamadas, Captain V2 (V1 retirado; requiere migración).

---

## 6. Voz y Help Center (novedades 2026)

**Voz (beta desde junio de 2026):**
- Llamadas entrantes y salientes con **Twilio Voice** y **WhatsApp Calling**, gestionadas desde el navegador o la app móvil (incluso con la app cerrada / pantalla bloqueada).
- Cada llamada se registra en el hilo de la conversación con duración, estado, grabación y transcripción.
- Panel dedicado "Calls" con filtros por bandeja, agente y tipo; reproducción de grabaciones.
- Grabación y transcripción se configuran **por bandeja** (se pueden desactivar por consentimiento legal).
- Transferencias, rellamadas, "silenciar todas", detección de colisiones de llamadas.

**Help Center:**
- Artículos multi-idioma con dominio propio y SSL gestionado, búsqueda con IA, portales por audiencia.
- Control de indexación en buscadores (interruptor "Show in search results"), edición del slug, vinculación de traducciones al artículo original, acciones en bloque (traducir, publicar/archivar, borrar).
- Incrustación de URL en artículos, videos MP4 de hasta 40 MB (desde septiembre de 2026), integraciones de analítica y selector de widget de chat.

---

## 7. Precios (verificado en noviembre de 2026)

### Chatwoot Cloud (por agente/mes)

| Plan | Precio | Conversaciones | Captain AI | Retención de datos | Incluye |
|---|---|---|---|---|---|
| **Hacker** | $0 (hasta 2 agentes) | 500/mes | No | 30 días | Solo live chat; sin help center, equipos ni automatizaciones |
| **Startups** | $19 | Ilimitadas* | 300 créditos | 1 año | Todos los canales, help center |
| **Business** (más popular) | $39 | Ilimitadas* | 500 créditos | 2 años | Voz, equipos, reglas de automatización |
| **Enterprise** | $99 | Ilimitadas* | 800 créditos | 3 años | SSO/SAML, audit logs, capacity, sin marca de Chatwoot |

\* Sujeto a política de uso justo. Prueba gratuita de 15 días en planes de pago. Proyectos open-source pueden solicitar el plan Startups gratis; hay descuentos para ONG.

### Self-hosted (licencia por agente/mes, más servidor propio)

| Edición | Precio | Captain | Qué incluye |
|---|---|---|---|
| **Community** | $0 | No | Núcleo MIT: bandeja y canales; soporte por Discord/GitHub. Sin voz, branding propio, roles/permisos, SLA ni SSO |
| **Premium Support** | $19 | Sí (con tu clave OpenAI) | Captain, voz, branding, capacidad de agente, roles y permisos, soporte prioritario por email |
| **Enterprise Edition** | $99 | Sí | Todo lo anterior + SSO/SAML, políticas SLA, soporte telefónico y horarios de oficina de ingeniería |

**Ejemplos de coste mensual (solo licencias):** 5 agentes en Business = $195; 10 agentes en Business = $390; 10 agentes en Enterprise = $990. En self-hosted, 10 agentes con Premium Support = $190 de licencia + servidor (~$20-24/mes para 4 GB) + tiempo de mantenimiento.

**Coste oculto importante:** el self-hosted "gratis" exige servidor, PostgreSQL, Redis, almacenamiento, DNS/Nginx, actualizaciones, parches de seguridad, copias de seguridad y capacidad de respuesta a incidencias. El tiempo de ingeniería es el verdadero coste.

---

## 8. Ventajas y desventajas

**Ventajas**
- Código abierto (MIT) y control total de los datos -> ideal para sectores regulados (salud, finanzas) y soberanía de datos.
- Todos los canales en todos los planes de pago (sin saltar a un plan "Omni" más caro).
- Sin cargo por conversación en los planes Cloud (solo uso justo), frente a Intercom/Zendesk que cobran por resolución de IA.
- Muy personalizable: API, webhooks, Agent Bots, Dashboard Apps.
- IA propia y cada vez más capaz, con transferencia a humano limpia.
- Voz integrada en el mismo hilo que el chat/email.
- Coste predecible al escalar: añadir agentes no dispara el precio del servidor en self-hosted.

**Desventajas**
- El auto-hospedaje requiere equipos técnicos y mantenimiento continuo; las actualizaciones en VM son manuales.
- Captain no está en Hacker ni en Community; en Cloud está limitado por créditos; en self-hosted exige licencia de pago.
- Integraciones nativas limitadas (~7); el resto dependen de API/webhooks.
- Informes menos profundos que los de Zendesk (queja recurrente en reseñas G2).
- Menos "pulido" que herramientas SaaS comerciales; la experiencia móvil y algunos flujos van por detrás.
- Licencia MIT solo para el núcleo: la carpeta enterprise es propietaria.

---

## 9. Comparativa rápida (2026)

| Herramienta | Modelo de precio | Ideal para | Diferenciador frente a Chatwoot |
|---|---|---|---|
| **Intercom / Fin** | ~$29/seat/mes + ~$0,99 por resolución de IA | Equipos product-led, mensajería proactiva, AI-first | Más maduro en engagement proactivo; coste de IA por resultado |
| **Zendesk** | Desde ~$55/agente/mes (Suite Team), add-ons | Help desks grandes, tickets complejos, SLAs y reporting | Marketplace de apps y workflows muy maduros; más pesado y caro |
| **Freshdesk** | Desde $19/agente/mes (Growth) | SMB que quiere helpdesk completo barato | AI por sesión, no por crédito |
| **Help Scout** | $25-$75/usuario/mes; IA $0,75/resolución | Equipos email-first que valoran simplicidad | Bandeja de correo muy limpia; sin WhatsApp nativo |
| **Crisp** | $45-$295/workspace/mes (plano, no por agente) | Pequeños equipos que odian pagar por asiento | Precio plano por workspace |
| **Tidio** | ~$24/mes anual + Lyro AI desde ~$32,50/mes | E-commerce pequeño con Shopify | Widget muy pulido y rápido de configurar |
| **Zammad / FreeScout / Erxes / Rocket.Chat / Munin** | Open-source | Alternativas self-hosted | Zammad = tickets/SLA; FreeScout = email; Erxes = móvil/CRM; Munin = CRM + inbox unificado |

Chatwoot suele ser descrito como **el reemplazo open-source más maduro y "like-for-like" de Intercom**.

---

## 10. ¿Cuándo conviene Chatwoot?

**Buen ajuste si:**
- Tienes developers o un equipo de operaciones capaz de mantener un servicio en producción.
- Necesitas retener los datos en tu propia infraestructura o en una región concreta.
- Quieres WhatsApp y redes sociales en el mismo inbox sin pagar por resolución de IA.
- Necesitas personalizar flujos, objetos y herramientas a medida (API abierta).

**Malo si:**
- No hay nadie que administre servidores, parches y copias de seguridad.
- Necesitas docenas de integraciones nativas listas para usar o informes muy avanzados.
- Quieres IA "gratis" y sin límites: la Community Edition no la incluye y en Cloud va por créditos.

---

## 11. Fuentes principales

- Sitio oficial y funcionalidades: https://www.chatwoot.com/ y https://www.chatwoot.com/features
- Captain: https://www.chatwoot.com/captain y guía de usuario (chatwoot.com/hc/user-guide)
- Precios Cloud: https://www.chatwoot.com/pricing ; Self-hosted: https://www.chatwoot.com/pricing/self-hosted-plans
- Repositorio: https://github.com/chatwoot/chatwoot (MIT, ~40k stars)
- Documentación dev: https://developers.chatwoot.com/introduction
- Historia: https://www.chatwoot.com/hc/handbook/articles/history-of-chatwoot-39
- Equipo e inversores: https://www.chatwoot.com/team y handbook/investors
- Changelog y blog de producto: https://www.chatwoot.com/changelog , https://www.chatwoot.com/blog/introducing-captain , https://www.chatwoot.com/blog/introducing-voice-calls-in-chatwoot , https://www.chatwoot.com/blog/captain-ai-translation , https://www.chatwoot.com/blog/copilot-reviews-and-updates-conversations
- Y Combinator: https://www.ycombinator.com/companies/chatwoot
- Análisis independientes: eesel.ai/blog/chatwoot, saascritique.com/reviews/chatwoot/, getmacha.com/blog/what-is-chatwoot, asks.app/blog/chatwoot-alternatives, getmunin.com/en/journal/open-source-intercom-alternatives
