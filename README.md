# Nexo Inbox

CRM conversacional **propio**, con **un solo inbox unificado**, inspirado en la categoría de las herramientas de soporte omnicanal pero **sin copiar código ni diseño de ningún producto existente**.

## Qué incluye

- Bandeja única con todas las conversaciones (web, email, WhatsApp, Telegram, Instagram, Messenger, voz y API).
- Hilo de conversación, perfil de contacto, etiquetas, prioridad, asignación, equipos, macros y automatizaciones.
- Panel de **integraciones** con los campos de IDs/credenciales de cada canal de mensajería (listo para rellenar).
- Motor de IA propio (RAG sobre documentos, copiloto de respuestas, derivación a humano) configurable con API externa o modelo local.
- Help Center, CSAT, informes, webhooks firmados y API REST.
- Preparado para despliegue local con Docker y para una futura migración del frontend a Vercel.

## Estructura

| Ruta | Contenido |
|---|---|
| `apps/api` | Backend Node + Fastify + TypeScript + Prisma + Socket.io |
| `apps/web` | Frontend Next.js (bandeja, contactos, configuración, help center) |
| `apps/widget` | Widget JavaScript embebible para la web |
| `packages/shared` | Tipos TypeScript compartidos |
| `docs` | Arquitectura, investigación de APIs, guía de integración y migración a Vercel |
| `CONTRATO.md` | Contrato técnico del proyecto (fuente de verdad) |

## Arranque rápido

```bash
cp .env.example .env
npm run install:all
docker compose up -d postgres redis minio
npm run db:generate
npm run db:migrate
npm run db:seed
npm run dev
```

- Web: http://localhost:3000
- API: http://localhost:3001/api/v1/health
- Usuario inicial: `admin@nexo.local` / `nexo1234` (cámbialo en producción)

## Integraciones

Todas las credenciales se introducen en **`/config/integraciones`** o en `.env`. Los canales sin credenciales aparecen como `sin_configurar` y no bloquean el arranque. Ver `docs/INTEGRACIONES.md`.

## Vercel

El frontend es un Next.js estándar con `vercel.json` en la raíz. El backend está diseñado para poder migrarse a funciones serverless; la estrategia completa está en `docs/VERCEL.md`.

## Licencia

MIT. Código original.
