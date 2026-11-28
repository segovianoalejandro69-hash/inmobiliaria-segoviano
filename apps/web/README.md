# Nexo Inbox — Frontend

Next.js 15 (App Router) + TypeScript estricto + Tailwind CSS. Sin custom server: desplegable directamente en Vercel (`vercel.json` de la raíz apunta a `apps/web`).

## Arrancar

```bash
cd apps/web
npm install
cp .env.example.local .env.local   # opcional
npm run dev                        # http://localhost:3000
```

En `/login` puedes usar cualquier correo/contraseña: si la API no responde, se entra automáticamente en **modo demo** con datos locales. También está el botón «Explorar en modo demo».

## Scripts

| Script | Descripción |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Build de producción (`output: standalone`) |
| `npm run start` | Sirve el build de producción |
| `npm run typecheck` | Comprobación de tipos sin emitir |

## Variables de entorno

```
NEXT_PUBLIC_API_URL=http://localhost:3001/api/v1
NEXT_PUBLIC_SOCKET_URL=http://localhost:3001
NEXT_PUBLIC_WIDGET_ID=nexo-default
```

Todos los nombres coinciden con la raíz `.env.example`. Si la API no está disponible, las lecturas caen a `src/lib/mock.ts` y las escrituras se aplican al estado local (modo demo).

## Rutas

| Ruta | Contenido |
| --- | --- |
| `/login` | Acceso con usuario/contraseña o modo demo |
| `/inbox` | Bandeja única: lista + hilo + perfil de contacto |
| `/contactos` | Directorio con detalle lateral |
| `/config/integraciones` | Ocho canales configurables con credenciales enmascaradas |
| `/config/equipos` | Equipos, horarios, reglas y automatizaciones |
| `/informes` | KPIs y gráficas SVG (volumen, respuesta, CSAT) |
| `/ayuda` | Centro de ayuda con búsqueda y artículos |

## Estructura

```
src/app/                 Páginas y layout (ruta (app) = shell autenticado)
src/components/          Shell, iconos SVG, UI base, componentes del inbox y gráficas
src/lib/types.ts         Espejo local de los DTOs de CONTRATO.md
src/lib/mock.ts          Datos de ejemplo en español
src/lib/api.ts           Cliente HTTP con fallback
src/lib/store.tsx        Estado global optimista + realtime/polling
src/lib/integrations.ts  Catálogo de canales y claves de entorno
src/lib/theme.tsx        Tema claro/oscuro persistente
```

## Docker

Multi-stage sobre `node:20-alpine`, build standalone y exposición del puerto 3000:

```bash
docker build -t nexo-web .
docker run -p 3000:3000 -e NEXT_PUBLIC_API_URL=http://localhost:3001/api/v1 nexo-web
```

> Las variables `NEXT_PUBLIC_*` se inyectan en tiempo de compilación; si cambias la URL de la API después de construir la imagen, vuelve a hacer build.

## Notas de diseño

Ver `docs/DESIGN.md` en la raíz del proyecto.
