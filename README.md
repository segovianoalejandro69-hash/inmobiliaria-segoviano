# Inmobiliaria Segoviano — CRM

CRM conversacional **propio** para venta y alquiler de propiedades, con un solo inbox unificado para compradores, vendedores e inquilinos. Implementación original basada en la plantilla CRM desarrollada en el diplomado de Inteligencia Artificial y Automatización con n8n de Top Learning (grupo E1598), sin copiar código ni identidad de producto alguno.

> Esta carpeta es una copia independiente de trabajo. El CRM original, su respaldo y su despliegue no se ven afectados por los cambios hechos aquí.

## Estado actual

- ✅ Frontend Next.js con interfaz premium/minimalista, **fondo oscuro por defecto** (Inter; azul acero y guinda empolvado muy tenues).
- ✅ Bandeja de tres paneles: conversaciones, hilo y perfil del contacto, con notas internas persistentes.
- ✅ Autenticación JWT (argon2id), roles y rutas protegidas en servidor.
- ✅ Persistencia en PostgreSQL/Supabase mediante Prisma; migraciones y seed incluidos.
- ✅ API REST (`API_DOCUMENTATION.md`) y eventos Socket.io.
- ✅ Control humano/automático persistido en base de datos y verificado en servidor.
- ✅ Webhook entrante de Telegram con `secret_token` y envío real por `sendMessage`.
- ✅ Webhook saliente a n8n con contrato `message.created` y callback firmado `POST /integrations/n8n/reply`.
- ✅ Workflow importable `n8n-crm-integration.json`.
- ⚠️ **Pendiente al adaptar esta copia:** su propio `.env` (Supabase propio o compartido), token de Telegram, workflow n8n activo y despliegue propio en Vercel/GitHub. La plantilla ya fue desplegada y verificada en producción; ver `DEPLOYMENT.md` y `TEST_REPORT.md`.

## Módulos

| Ruta | Función real |
|---|---|
| `/dashboard` | Indicadores calculados desde la base de datos (contactos, conversaciones, mensajes, canales, actividad). |
| `/inbox` | Bandeja única con búsqueda, filtros, 3 paneles, respuestas, notas, etiquetas, estados y control humano. |
| `/contactos` | Alta, edición, borrado con confirmación, búsqueda, duplicados, etapa comercial e historial. |
| `/pipeline` | Pipeline de 7 etapas persistidas en `Contact.attributes.dealStage`. |
| `/informes` | Volumen por canal, tiempos reales y CSAT; sin métricas inventadas. |
| `/config/equipos` | Equipos reales y activación de reglas. |
| `/config/etiquetas` | Creación de etiquetas persistidas. |
| `/config/automatizaciones` | Reglas ejecutadas por el servidor; se omiten en modo humano. |
| `/config/integraciones` | Estado real de Telegram (getWebhookInfo) y n8n, más credenciales enmascaradas por canal. |
| `/mercancia` | Módulo de inventario local preexistente, conservado. **No forma parte del CRM** y usa `localStorage`. |

## Estructura

| Ruta | Contenido |
|---|---|
| `apps/api` | Backend Node + Fastify + TypeScript + Prisma + Socket.io |
| `apps/web` | Frontend Next.js |
| `apps/widget` | Widget JavaScript embebible |
| `packages/shared` | Tipos TypeScript compartidos |
| `deploy/supabase` | Esquema SQL, seed, migración aditiva y guía |
| `deploy/vercel` | Adaptador serverless (borrador) y configuración |
| `docs` | Arquitectura, research, seguridad e integraciones |
| `tests` | Pruebas de contrato, widget, Telegram e integración |

## Arranque local

```bash
cp .env.example .env          # rellena DATABASE_URL y JWT_SECRET
npm run install:all
npm run db:generate
npm run db:migrate            # requiere PostgreSQL/Supabase
npm run db:seed               # datos ficticios
npm run dev                   # web :3000, api :3001
```

- Web: http://localhost:3000 · API: http://localhost:3001/api/v1/health
- Usuario de prueba: `admin@nexo.local` / `nexo1234` (cámbialo en producción).
- Si no hay API, la app **no muestra datos falsos**: muestra un error con reintento. Sólo se activa el modo demo con `NEXT_PUBLIC_DEMO_MODE=true`.

## Documentación

- `CONTRATO.md` — fuente de verdad de nombres y contratos.
- `API_DOCUMENTATION.md` — endpoints realmente implementados.
- `DEPLOYMENT.md` — Supabase, GitHub, Vercel, Telegram y n8n (pasos numerados).
- `TEST_REPORT.md` — pruebas aprobadas, fallidas y pendientes.
- `.env.example` — variables sin valores.
- `n8n-crm-integration.json` — workflow importable.

## Seguridad

- Secretos nunca en el frontend ni en respuestas (máscara `****…`).
- Webhooks verificados: `secret_token` de Telegram, HMAC SHA-256 y tokens de Meta/Twilio.
- Idempotencia por `externalId`/`idempotencyKey` en mensajes y eventos.
- Limitación de solicitudes en login, webhooks y callback de n8n.
- RLS activado en la migración aditiva de Supabase.
- Sin claves `service_role` en el bundle.

Licencia MIT. Código original.
