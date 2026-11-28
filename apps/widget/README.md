# Widget web embebible — Nexo Inbox

Chat flotante original de Nexo Inbox: un único fichero JavaScript (IIFE) que se incluye con un `<script>` y se configura mediante atributos `data-*`. Sin dependencias de framework ni CSS externo.

## Identidad visual

Interfaz minimalista en azul y guinda, coherente con el resto del producto:

- **Azul primario `#1D4ED8`** — lanzador, cabecera, burbujas propias, foco y acciones. Se puede personalizar con `data-color` (solo hexadecimales).
- **Guinda `#A61C3C`** — acento puntual: badge de mensajes nuevos, indicador «En línea» y el punto de marca del avatar. No se usa para el resto de la interfaz.
- Neutros azulados (`#0F172A` texto, `#64748B` secundario, `#E2E8F0` bordes, `#F8FAFC` superficies), bordes finos de 1 px, radios de 8 px y sombras apenas perceptibles. Sin degradados ni desenfoques.

## Arrancar

```bash
cd apps/widget
npm install
npm run build      # genera dist/widget.js
npm run typecheck  # solo comprobación de tipos
npm run dev        # servidor de desarrollo de Vite (demo en /demo/index.html)
```

La salida es **`dist/widget.js`**. Los estilos se inyectan desde el propio bundle (no se genera `widget.css`), así que basta con copiar ese fichero a tu CDN.

## Integración

```html
<script src="https://tu-dominio/widget.js"
  data-api-url="https://api.tu-dominio.com/api/v1"
  data-widget-id="nexo-default"
  data-title="Soporte Nexo"
  data-subtitle="Respondemos en minutos"
  data-color="#1D4ED8"
  data-position="bottom-right"
  data-greeting="¡Hola! 👋 ¿En qué podemos ayudarte hoy?">
</script>
```

`data-api-url` debe apuntar a la base `/api/v1` del backend. El widget anteponen esa base a los endpoints públicos del `CONTRATO.md`.

### Atributos `data-*`

| Atributo | Por defecto | Descripción |
|---|---|---|
| `data-api-url` | `http://localhost:3001/api/v1` | Base de la API pública (incluye `/api/v1`). |
| `data-widget-id` | `nexo-default` | Identificador pasado a `/public/widget/config/:widgetId`. |
| `data-title` | `Nexo Inbox` | Título de la cabecera (si no, lo aporta la API). |
| `data-subtitle` | `Estamos aquí para ayudarte` | Subtítulo de la cabecera. |
| `data-color` | `#1D4ED8` | Color primario (azul); solo se aceptan hexadecimales `#rgb` / `#rrggbb`. El guinda `#A61C3C` queda reservado para el acento. |
| `data-position` | `bottom-right` | `bottom-right`, `bottom-left`, `top-right` o `top-left`. |
| `data-greeting` | Saludo en español | Mensaje de bienvenida mostrado al abrir el chat. |
| `data-name` / `data-email` | — | Datos opcionales del visitante enviados al crear la conversación. |
| `data-socket-url` | derivada de `data-api-url` | Origen de Socket.io (sin el namespace `/inbox`). |
| `data-socket` | `true` | Poner `false` para forzar polling. |
| `data-poll-url` | extensión de solo lectura | URL del endpoint opcional de historial; admite `{conversationId}`. |
| `data-auto-init` | `true` | Si es `false`, no se monta automáticamente (usa la API global). |

La configuración que llega de la API (`enabled`, `title`, `subtitle`, `color`, `greeting`) se aplica solo a los campos **no** declarados explícitamente como atributos. Si `enabled` es `false`, el widget no se muestra.

### API global

```js
const widget = window.NexoInboxWidget.mount(
  { 'data-api-url': 'https://api.tu-dominio.com/api/v1', 'data-widget-id': 'otro' },
  { name: 'Ana', email: 'ana@ejemplo.com', pollingIntervalMs: 4000 },
);
widget.open();
widget.destroy();
```

## Comunicación con la API

El widget no necesita token de agente. Utiliza:

- `GET /public/widget/config/:widgetId` → configura título, subtítulo, color y saludo.
- `POST /public/widget/conversations` con `{ name?, email?, message, attributes? }` → `{ conversationId, message }`.
- `POST /public/widget/messages` con `{ conversationId, message }` → `MessageDTO`.

El `conversationId` se guarda en `localStorage` bajo `nexo-inbox:conversation:<widgetId>` para continuar la conversación tras recargar. Si `localStorage` está bloqueado, se mantiene en memoria sin romper el chat.

### Tiempo real y fallback

Si la página anfitriona ha cargado `socket.io-client` y expone el global `io`, el widget se conecta a `<socketUrl>/inbox`, emite `conversation:open`, escucha `message:new` y `typing`, y usa salas `conversation:<id>`. Si el global no existe (lo habitual con un único `<script>`), **cae automáticamente a polling cada 4 segundos**.

El polling consulta una extensión de solo lectura `GET /public/widget/conversations/:id/messages` (o `data-poll-url`). Esta ruta es opcional: si devuelve 404, el polling se desactiva silenciosamente y el envío de mensajes sigue funcionando con los tres endpoints del contrato.

## Comportamiento y accesibilidad

- Envío con `Enter`, salto de línea con `Mayús + Enter`, textarea con auto-crecimiento.
- Indicador de estado (`Conectando…`, `En línea`, `Enviando…`, `Sin conexión`) y badge de mensajes nuevos.
- Errores de red con mensaje y botón **Reintentar** que conserva el texto escrito.
- Burbujas creadas con `textContent` (sin `innerHTML` con datos del usuario).
- `aria-label`, `aria-expanded`, `aria-controls`, `role="dialog"`, `role="log"`, `role="alert"`, `role="status"`; cierre con `Escape`; foco en el textarea al abrir y devuelto al lanzador al cerrar.
- Diseño responsive (panel a pantalla completa en móvil) y respeto a `prefers-reduced-motion`.

## Demo

Tras compilar, abre `demo/index.html` en el navegador (necesita la API en `http://localhost:3001/api/v1` para enviar mensajes).
