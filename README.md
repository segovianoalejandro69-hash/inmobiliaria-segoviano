# Nexo Inbox

CRM conversacional **propio**, con **un solo inbox unificado**, inspirado en la categoría de las herramientas de soporte omnicanal pero **sin copiar código ni diseño de ningún producto existente**.

## Qué incluye

- Bandeja única con todas las conversaciones (web, email, WhatsApp, Telegram, Instagram, Messenger, voz y API).
- Hilo de conversación, perfil de contacto, etiquetas, prioridad, asignación, equipos, macros y automatizaciones.
- Panel de **integraciones** con los campos de IDs/credenciales de cada canal de mensajería (listo para rellenar).
- Motor de IA propio (RAG sobre documentos, copiloto de respuestas, derivación a humano) configurable con API externa o modelo local.
- Help Center, CSAT, informes, webhooks firmados y API REST.
- Preparado para despliegue local con Docker y para una futura migración del frontend a Vercel.

## Dashboard de mercancía (`/dashboard`)

Panel de administración para una tienda de mercancía americana, con datos locales persistentes en el navegador (modo demo sin backend):

- **Resumen:** ventas, compras, utilidad bruta/neta, pérdidas, valor del inventario, stock bajo y reinversión sugerida. Selector de periodo: **día, semana, mes o año**.
- **Productos:** tabla con stock, mínimos, costos, precios, margen, días de cobertura y estado; búsqueda, filtros y orden. Botones para **nuevo producto**, registrar venta/compra/pérdida, editar y eliminar.
- **Hoja de Excel:** cuadrícula editable donde puedes agregar filas, duplicar, editar celdas y **pegar datos copiados desde Excel**. Incluye descarga de un `.xlsx` real (hojas `Productos`, `Movimientos` y `Resumen`), importación de `.xlsx`/`.csv` y plantilla.
- **Reportes:** informes por día/semana/mes/año con gráficas, productos más vendidos, detalle de movimientos filtrable, exportación a Excel e impresión.

Hay una plantilla lista en `plantilla_mercancia.xlsx` (hojas `Productos`, `Ejemplo`, `Movimientos`, `Instrucciones`). Se regenera con `npm run template:mercancia`.

Los movimientos registrados ajustan el stock automáticamente. Los cambios se guardan en `localStorage` bajo `nexo.mercancia.v2`. El dashboard **no genera datos de ejemplo**: arranca vacío y solo guarda lo que tú capturas, importas o registras. En la pestaña "Hoja de Excel" está **Empezar de cero** para borrar todo si lo necesitas.

## Estructura

| Ruta | Contenido |
|---|---|
| `apps/api` | Backend Node + Fastify + TypeScript + Prisma + Socket.io |
| `apps/web` | Frontend Next.js (bandeja, contactos, configuración, help center) |
| `apps/widget` | Widget JavaScript embebible para la web |
| `packages/shared` | Tipos TypeScript compartidos |
| `docs` | Arquitectura, investigación de APIs, guías de integración, despliegue, seguridad y prueba de Telegram |
| `deploy/supabase` | Esquema SQL, seed y configuración para Supabase (pgvector) |
| `deploy/vercel` | Adaptador serverless de la API y configuración de ejemplo |
| `.github/workflows` | CI y plantillas de despliegue (GitHub Actions) |
| `scripts` | Publicación en GitHub, comprobación de entorno y escaneo de secretos |
| `tests` | Pruebas del contrato, del widget y del banco de Telegram |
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

## Puertas abiertas para la próxima clase

- **GitHub**: CI en `.github/workflows/ci.yml` y plantillas de deploy con `workflow_dispatch`. Guía: `docs/CI-GITHUB.md`.
- **Supabase**: esquema/seed en `deploy/supabase/`. Guía: `docs/DESPLEGUE-SUPABASE.md`.
- **Vercel**: `vercel.json` apunta al frontend; borrador del adaptador de API en `deploy/vercel/api-handler.ts`. Guía: `docs/DESPLEGUE-VERCEL.md`.
- **Conexión segura de APIs**: `docs/SEGURIDAD-APIS.md`, `node scripts/check-env.cjs` y `node scripts/secrets-scan.cjs`.
- **Prueba con Telegram**: `docs/PRUEBA-TELEGRAM.md`, `node scripts/telegram-smoke.mjs` y `node --test tests/telegram/*.test.mjs`.
- **Publicar en GitHub**: `npm run publish:github:api` con `GITHUB_TOKEN` (ver `docs/PUBLICAR.md`).

Orden sugerido: GitHub (CI) → Supabase → Vercel → prueba real de Telegram.

## Licencia

MIT. Código original.
