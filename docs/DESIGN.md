# Diseño de Nexo Inbox (frontend)

Documento de diseño del subagente de frontend. Fuente de verdad funcional: `CONTRATO.md`.

## Identidad visual

**Azul + guinda, muy minimalista.** El azul es el color de trabajo (acciones, enlaces, selección y foco); la guinda (rojo cereza / burdeos) es el acento que se reserva para badges importantes, el CTA secundario, estados urgentes y pequeños detalles de marca. El resto es blanco, gris muy claro, texto azul oscuro y bordes finos.

## Principios

1. **Una sola bandeja.** No hay pestañas ni columnas por canal. El canal es una etiqueta de cada conversación.
2. **Minimalismo ante todo.** Sin degradados, sin halos difuminados, sin patrones de fondo y sin sombras pronunciadas. Una superficie plana, un borde de 1 px y espacio en blanco bastan para separar regiones.
3. **Dos colores, jerarquía clara.** Azul para lo accionable, guinda para lo que importa o urge. Todo lo demás es neutro. No se usan arcoíris de canal ni tarjetas de colores llamativas.
4. **Tipografía en lugar de decoración.** La jerarquía se consigue con peso y tamaño, no con fondos vistosos: `font-bold` / `font-semibold` para datos, `text-muted` para metadatos, `text-[10px]`–`text-[11px]` para etiquetas.
5. **Interacciones discretas.** Hover: cambio suave de fondo o de color de texto (`transition-colors`), sin escalados, sin elevaciones. Foco: borde azul + anillo de 1 px con opacidad baja.
6. **Iconos SVG inline uniformes** dibujados en `src/components/icons.tsx`, `strokeWidth=1.8`, sin librerías ni imágenes externas.
7. **Independiente de Chatwoot** y resilient: si la API no responde, la UI sigue siendo navegable con datos locales (modo demo), indicado con badge guinda.

## Paleta

Variables CSS RGB en `src/app/globals.css`, mapeadas en `tailwind.config.ts` con `<alpha-value>`. El modo oscuro adapta los mismos roles, no añade colores nuevos.

| Token Tailwind | Variable | Claro (hex) | Oscuro (hex) | Uso |
| --- | --- | --- | --- | --- |
| `bg` | `--c-bg` | `#F8FAFC` | `#0B1220` | Fondo de aplicación |
| `surface` | `--c-surface` | `#FFFFFF` | `#0F172A` | Paneles, tarjetas y superficies |
| `raised` | `--c-raised` | `#F4F7FA` | `#1E293B` | Superficies secundarias, filas activas |
| `line` | `--c-line` | `#E2E8F0` | `#334155` | Bordes y divisores de 1 px |
| `ink` | `--c-ink` | `#0F172A` | `#E2E8F0` | Texto principal azul oscuro |
| `muted` | `--c-muted` | `#64748B` | `#94A3B8` | Texto secundario y metadatos |
| `primary` | `--c-primary` | `#1D4ED8` | `#60A5FA` | Enlaces, selección, foco, iconos activos |
| `primary-strong` | `--c-primary-strong` | `#1D4ED8` | `#2563EB` | Botón primario, burbuja del agente, contadores |
| `primary-soft` | `--c-primary-soft` | `#EFF6FF` | `#172D4D` | Fondos de nav activo y badges informativos |
| `accent` | `--c-accent` | `#A61C3C` | `#FB7185` | Badges importantes y texto urgente (guinda) |
| `accent-strong` | `--c-accent-strong` | `#A61C3C` | `#BE123C` | CTA secundario y gráficos (guinda) |
| `accent-deep` | `--c-accent-deep` | `#8E1733` | `#E11D48` | Hover del CTA guinda |
| `accent-soft` | `--c-accent-soft` | `#FCEEF2` | `#4C1426` | Fondo de badges guinda y estados urgentes |
| `warn` | `--c-warn` | `#9A6A1F` | `#CA8A04` | Ámbar apagado, sólo pendiente / SLA |
| `danger` | `--c-danger` | `#8E1733` | `#E11D48` | Errores (variante guinda) |

### Reglas de uso

- **Azul** → `hover:text-primary`, `focus:border-primary focus:ring-1 focus:ring-primary/15`, `bg-primary-soft text-primary`, `bg-primary-strong text-white`.
- **Guinda** → `bg-accent-soft text-accent` para badges urgentes, `bg-accent-strong text-white hover:bg-accent-deep` para el CTA secundario, `text-accent` para la palabra destacada del panel de acceso y el punto de marca junto a «INBOX».
- **Neutro** → `bg-raised text-muted ring-line` para chips de canales secundarios, prioridad baja/normal y superficies secundarias.
- La paleta antigua (índigo, violeta, verde esmeralda, azul cielo, rosa, cian, teal, ámbar vivo) **no se usa**: etiquetas, canales y gráficos se mapean a azul / guinda / neutro.

### Ejemplos

```tsx
// Acción principal (azul)
<Button variant="primary" icon="send">Enviar</Button>

// CTA secundario (guinda)
<Button variant="accent">Escalar caso</Button>

// Estado urgente (guinda sobre fondo guinda muy claro)
<Badge tone="accent" icon="flag">Urgente</Badge>

// Superficie plana con borde fino, sin sombra
<Card className="p-4">…</Card>

// Foco discreto
<input className="… focus:border-primary focus:ring-1 focus:ring-primary/15" />
```

### Estados de conversación

| Estado | Color | Clase |
| --- | --- | --- |
| Abierta | Azul | `bg-primary` (punto), `bg-primary-soft text-primary` (etiqueta) |
| Pendiente | Ámbar apagado | `bg-warn` (punto), `bg-warn/10 text-warn` (badge) |
| Resuelta | Gris neutro | `bg-muted` (punto), `bg-raised text-muted` (etiqueta) |
| Pospuesta | Azul tenue | `bg-primary/40` (punto) |
| Prioridad alta | Azul | `bg-primary-soft text-primary ring-primary/15` |
| Urgente / SLA vencido | Guinda | `bg-accent-soft text-accent ring-accent/20` |

Los gráficos usan los mismos tokens: barras entrantes en azul (`#1D4ED8`), resueltas en guinda translúcido, línea de respuesta en azul con área plana del 7 % de opacidad (sin degradado) y donut de CSAT en guinda (`#A61C3C`).

## Tipografía y espaciado

- Tipografía del sistema (`ui-sans-serif, system-ui, …`), sin fuentes remotas: evita dependencias de red en build y despliegue.
- Escala de texto propia: 9–11 px para metadatos, 12–13 px para cuerpo denso, 16–24 px para títulos. Pesos `semibold`/`bold`; se evita `extrabold`.
- Radios: 8 px en controles y tarjetas (`rounded-lg` / `rounded-xl`), círculos para avatares.
- Sombras: `shadow-soft` y `shadow-pop` se reducen a un hairline y a una sombra muy difusa; sólo se usan en menús y modales. Las tarjetas y burbujas son planas.
- Más espacio en blanco: separación por bordes y padding, no por cajas coloreadas.

El tema se guarda en `localStorage.nexo.theme` y se aplica antes del primer render mediante un script inline en `layout.tsx` (sin flash). Respeta `prefers-color-scheme` si no hay preferencia guardada.

## Estructura de pantallas

### `/login`
Panel visual de marca plano (blanco, azul y un punto guinda) + formulario. Si `POST /auth/login` falla por red o credenciales, se entra en modo demo con datos locales. Botón explícito «Explorar en modo demo».

### `/inbox`
- Barra de métricas planas: abiertas, sin atender (guinda), mías, resueltas, primera respuesta, CSAT y canales activos.
- Columna izquierda (330 px): búsqueda, filtros *Sin atender / Mías / Todas*, filtro por canal, lista ordenada por actividad con badge de canal, estado, prioridad, etiquetas, tiempo relativo y contador de no leídos en azul.
- Columna central: cabecera con asignación (agente y equipo), resolver/reabrir, posponer, prioridad, etiquetas y perfil; burbujas por tipo de remitente (contacto / agente azul / bot azul claro / sistema); editor con adjuntos, macros, emoji y atajo Enter; indicador de escritura.
- Columna derecha (300 px): perfil editable, atributos, notas internas, etiquetas e historial de conversaciones.
- Responsive: en móvil se alterna lista y hilo; el perfil pasa a cajón superpuesto.

### `/contactos`
Tabla buscable con detalle lateral: datos de contacto, atributos, notas y conversaciones. Edición local con persistencia optimista. Fila seleccionada con fondo `primary-soft/50`.

### `/config/integraciones`
Banner plano con borde, ocho tarjetas (WEB, WhatsApp, Email, Telegram, Instagram, Messenger, Voz/Twilio, API) con estado `activo` / `sin_configurar`, ruta de webhook, toggle de activación, campos con los nombres exactos de `.env.example`, secretos enmascarados con revelación voluntaria, botones **Guardar** (azul) y **Probar conexión**. Los iconos de canal usan la paleta azul / guinda / gris, nunca colores de marca externos.

### `/config/equipos`
Equipos con horario, zona horaria, miembros y regla (`ROUND_ROBIN`, `BY_LOAD`, `BY_CHANNEL`), alta mediante modal y panel de automatizaciones simples.

### `/informes`
KPIs, gráficas SVG propias (barras por canal, área de tiempos de respuesta, donut de CSAT) y ranking por agente. Sin librerías de gráficas ni imágenes externas.

### `/ayuda`
Buscador, categorías, tarjetas de artículos con vista de lectura, preguntas frecuentes y acceso directo a la guía de inicio. La tarjeta de CTA es gris claro, sin degradado.

### Widget embebible
`apps/widget/**` queda fuera del alcance de este subagente. Si se alinea con esta identidad, el color por defecto del widget debe ser `#1D4ED8` y el punto de no leídos / estado en línea `#A61C3C`, con superficies `#FFFFFF`, texto `#0F172A` y bordes `#E2E8F0`.

## Estado y datos

- `src/lib/types.ts`: espejo local de los DTOs del contrato (sin importar `packages/shared`).
- `src/lib/mock.ts`: contactos, mensajes y conversaciones realistas en español en ocho canales; etiquetas limitadas a la paleta.
- `src/lib/api.ts`: `fetch` contra `NEXT_PUBLIC_API_URL` con timeout corto, Authorization Bearer y fallback a mocks en lecturas; las escrituras informan si no hubo servidor para aplicarlas sólo en local.
- `src/lib/store.tsx`: contexto con estado optimista de todas las acciones (enviar, resolver, posponer, asignar, etiquetar, notas, integraciones, equipos). Realtime con `socket.io-client` cargado dinámicamente y fallback a polling cada 20 s; si no hay API, modo offline.
- `@tanstack/react-query`: usado en la vista de informes.

## Accesibilidad

- Controles con `aria-label` cuando no llevan texto visible, `role="switch"` en interruptores, navegación por teclado en menús y modales.
- Contraste de texto principal alto en ambos temas; estados también comunicados con forma/icono, no sólo color.
- El azul de foco y el anillo de 1 px son visibles sobre fondos claros y oscuros.
