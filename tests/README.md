# Pruebas del proyecto Nexo Inbox

Usan el runner nativo `node:test`, sin dependencias extra.

## Ejecutar

Desde la raíz del repositorio:

```bash
node --test tests/*.test.mjs
```

En shells que no expanden comodines (por ejemplo `cmd.exe`), también funciona:

```bash
node --test tests
```

Requiere Node >= 22.6 con *type stripping* (activado por defecto en Node 23.6 y 24; el proyecto recomienda Node >= 20 para el resto, pero las pruebas del widget importan `apps/widget/src/utils.ts` directamente y necesitan Node >= 22.6).

## Qué cubren

- **`contract.test.mjs`** — lee `CONTRATO.md` y `.env.example` y comprueba, con `assert`, que están documentados los endpoints públicos del widget (`/public/widget/config/:widgetId`, `/public/widget/conversations`, `/public/widget/messages`), los endpoints base de la API, los eventos de Socket.io, la base `/api/v1` y las variables de entorno críticas.
- **`widget.test.mjs`** — pruebas unitarias de las utilidades puras exportadas por `apps/widget/src/utils.ts`: formateo de horas y días, saneado de texto, construcción de payloads, normalización de URL/color/posición, clave de `localStorage`, validación de mensajes, deduplicación y ordenación.
