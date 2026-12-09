# Nexo Inbox en Supabase — guía para la próxima clase

**Estado:** plan de adopción, **no ejecutado**. No se ha creado ningún proyecto,
no se han contactado servidores de Supabase y no se han usado credenciales reales.
Los nombres de pantallas y formatos de URL pueden cambiar: **verificar siempre en
la documentación oficial de Supabase antes de la sesión** (igual que se indica en
`VERCEL.md`, ver `RESEARCH.md`).

Objetivo: sustituir el PostgreSQL local de `docker-compose.yml` por un PostgreSQL
administrado en Supabase, con **pgvector** para el RAG, manteniendo el contrato de
`CONTRATO.md` y el esquema de `apps/api/prisma/schema.prisma` intactos.

---

## 0. Qué se adopta y qué no

| Elemento | Situación |
| --- | --- |
| PostgreSQL | Se mueve a Supabase ( PostgreSQL 16 en el plan actual ). |
| pgvector | Ya está en `schema.prisma` (`Unsupported("vector(1536)")`); Supabase lo ofrece como extensión. |
| Prisma | Sigue siendo la fuente de verdad. `deploy/supabase/schema.sql` es una referencia legible, no un reemplazo. |
| Redis / BullMQ | **No cambia** en esta adopción. Ver `VERCEL.md` §4-§5 para su migración. |
| Realtime / Socket.io | **No cambia**. Ver `VERCEL.md` §7. |
| Código de la API | Sin cambios funcionales, salvo el `directUrl` del datasource (ver §3). |

Secuencia recomendada:

```mermaid
flowchart LR
  A[Local: docker compose] --> B[Supabase: BD administrada + pgvector]
  B --> C[API sigue en servicio externo, URL pooled]
  C --> D[Vercel Functions con URL pooled + attachDatabasePool]
```

---

## 1. Crear el proyecto en Supabase

1. Entrar en Supabase y pulsar **New project**.
2. Elegir organización, **nombre** (p. ej. `nexo-inbox-dev`), contraseña del rol
   `postgres` y **región** cercana al lugar donde correrá la API (la latencia
   importa más que el nombre de la región).
3. Guardar en un gestor de secretos — **nunca en el repo** — estos tres datos:
   - `PROJECT_REF` (identificador del proyecto, aparece en la URL del dashboard).
   - Región (p. ej. `aws-0-eu-west-1`, aparece en la cadena del pooler).
   - Contraseña del rol `postgres`.
4. Esperar a que el proyecto pase a estado *Healthy*.
5. (Opcional pero recomendado) Crear proyectos separados para `dev` y `prod`:
   **no** compartir base entre entornos para probar migraciones.

> Nota de seguridad: la contraseña elegida aquí es la del rol `postgres`, que
> bypassa RLS. Tratarla como secreto de infraestructura de primer nivel.

---

## 2. Activar la extensión `vector` (pgvector)

En el **SQL Editor** del proyecto de Supabase:

```sql
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- solo para el seed.sql SQL de ejemplo
```

Comprobar:

```sql
SELECT extname, extversion FROM pg_extension
WHERE extname IN ('vector', 'pgcrypto');
```

La columna del modelo es `KnowledgeChunk.embedding vector(1536)` (dimensiones de
`text-embedding-3-small`). Si el proveedor ofrece una versión distinta de pgvector,
confirmar que admite 1536 dimensiones y el operador de distancia que se vaya a
usar en la consulta RAG.

Índice opcional para búsqueda por similitud (NO está en `schema.prisma`; si se
crea, documentarlo como extensión gestionada a mano porque `prisma migrate`
podría eliminarlo):

```sql
CREATE INDEX "KnowledgeChunk_embedding_hnsw_idx"
    ON "KnowledgeChunk" USING hnsw ("embedding" vector_cosine_ops);
```

---

## 3. Obtener las cadenas de conexión

Supabase ofrece dos caminos. **Usar cada uno para lo que es:**

### 3.1 Transaction pooler (runtime de la API) → `DATABASE_URL`

Puerto **6543**, host `aws-0-[REGION].pooler.supabase.com`, usuario
`postgres.[PROJECT_REF]`:

```
postgresql://postgres.[PROJECT_REF]:[PASSWORD]@aws-0-[REGION].pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1&schema=public
```

- En Supabase: **Project Settings → Database → Connection string → URI**,
  seleccionando el modo *Transaction pooler* (a veces etiquetado "Connection
  pooling").
- `?pgbouncer=true` le dice a Prisma que **desactive prepared statements**, que
  no son seguros en modo `transaction` de pgBouncer. Sin este parámetro aparecen
  errores intermitentes del tipo *"prepared statement already exists"*.
- `connection_limit=1` es la recomendación de Prisma cuando muchos procesos
  cortos comparten el mismo pool (serverless). En un servicio Node permanente
  se puede ajustar tras medir.
- Es la cadena que debe ir en `DATABASE_URL` y la única que debe usar la API en
  producción.
- Si la contraseña contiene `@`, `#`, `/`, `:` u otros caracteres especiales,
  **codificarla en URL** (`@` → `%40`, `#` → `%23`). Si no, el parser de la URL
  cortará la cadena en el primer `@` y la conexión fallará de forma confusa.

### 3.2 Conexión directa (migraciones y seed) → `DIRECT_URL`

Puerto **5432**, host `db.[PROJECT_REF].supabase.co`, usuario `postgres`:

```
postgresql://postgres:[PASSWORD]@db.[PROJECT_REF].supabase.co:5432/postgres?schema=public
```

- En Supabase: la sección **Connection string → URI**, modo *Direct connection*.
- Se usa para `prisma migrate deploy`, `prisma db push` y ejecución local del
  seed. Nunca en Functions ni en el backend en producción.
- Si una migración necesita semántica de sesión (por ejemplo DDL con
  `advisory locks`), Supabase también ofrece el **session pooler** en el mismo
  host pooler pero puerto **5432**, con usuario `postgres.[PROJECT_REF]`.

### 3.3 `DIRECT_URL` y el datasource de Prisma

`DIRECT_URL` es una variable convencional de Prisma, pero **solo tiene efecto si
el schema la declara**. Actualmente `apps/api/prisma/schema.prisma` tiene:

```prisma
datasource db {
  provider   = "postgresql"
  url        = env("DATABASE_URL")
  extensions = [vector]
}
```

Para usarla hace falta (cambio del **subagente de backend**, fuera del área de
esta guía):

```prisma
datasource db {
  provider   = "postgresql"
  url        = env("DATABASE_URL")
  directUrl  = env("DIRECT_URL")
  extensions = [vector]
}
```

Mientras ese cambio no exista, las migraciones se ejecutan exportando
`DATABASE_URL` con la cadena directa solo en el comando (ver §4.3).

### 3.4 Copiar las variables

Copiar `deploy/supabase/env.example` a `.env` en la raíz del repo y rellenar los
marcadores `[PROJECT_REF]`, `[REGION]` y `[PASSWORD]`. El archivo contiene
**exactamente** las variables de `.env.example` de la raíz, más `DIRECT_URL`.

Para Vercel/Functions, las mismas claves se definen en
*Project Settings → Environment Variables*; ver `VERCEL.md` §3. Si se usa
`@vercel/functions`, envolver el cliente con `attachDatabasePool(prisma)`.

---

## 4. Ejecutar el esquema y las migraciones

### 4.1 Revisar antes de aplicar (obligatorio)

`deploy/supabase/schema.sql` es legible y está alineado con el Prisma actual
(enums, tablas, FKs, `ON DELETE`, índices y nombres), pero **la fuente de verdad
es Prisma**. Comparar:

```bash
cd apps/api
npx prisma migrate diff \
  --from-empty \
  --to-schema-datamodel prisma/schema.prisma \
  --script > /tmp/nexo-prisma.sql
```

Revisar especialmente:

- `KnowledgeChunk."embedding" vector(1536)` — Prisma no puede gestionar este
  tipo (`Unsupported`); verificar que la columna existe y es `vector(1536)`.
- `DateTime` → Prisma genera `TIMESTAMP(3)` (sin zona horaria). Si se decide
  migrar a `TIMESTAMPTZ`, cambiar el schema con `@db.Timestamptz(3)` primero.
- La tabla de unión implícita `_ConversationToLabel` (columnas `A` y `B`).
- Índices únicos: `Contact/Conversation/Message.externalId`,
  `Message/OutboxEvent.idempotencyKey`, `User.email`, `Team.name`,
  `Label.name`, `Macro.name`, `AutomationRule.name`, `SlaPolicy.name`,
  `HelpArticle.slug`, `IntegrationConfig.channel`.
- Los IDs: Prisma los genera con `cuid()` en la aplicación; en SQL crudo hay
  que proporcionarlos explícitamente.

### 4.2 Opción recomendada: migraciones Prisma

Con `DIRECT_URL` ya declarada en el datasource:

```bash
cd apps/api
npm run db:generate
npx prisma migrate deploy
```

Si `migrate deploy` no aplica porque aún no hay carpeta `prisma/migrations`,
generar la primera migración en local contra la BD vacía de Supabase:

```bash
npx prisma migrate dev --name init_supabase
```

### 4.3 Alternativa sin `directUrl`

Ejecutar una sola vez, solo en el terminal (no persistir en `.env`):

```bash
cd apps/api
DATABASE_URL="postgresql://postgres:[PASSWORD]@db.[PROJECT_REF].supabase.co:5432/postgres?schema=public" \
  npx prisma migrate deploy
```

En Windows `cmd`, usar `set DATABASE_URL=...` en la misma sesión.

### 4.4 Opción SQL directa

Pegar `deploy/supabase/schema.sql` en el SQL Editor. Está pensado para una BD
**vacía** y es re-ejecutable solo en extensiones y tipos enum; las tablas usan
`CREATE TABLE` sin `IF NOT EXISTS` a propósito para no ocultar desvíos de esquema.
Al terminar, ejecutar las consultas de verificación que aparecen al final del
archivo.

---

## 5. Sembrar datos

### 5.1 Opción recomendada: `npm run db:seed` (argon2id)

`apps/api/prisma/seed.ts` usa **argon2id** para `passwordHash`. Crea:

- usuarios `admin@nexo.local`, `supervisor@nexo.local`, `agente@nexo.local`
  (contraseña de demo `nexo1234`);
- equipos `Soporte` y `Ventas`; etiquetas; macro; regla de automatización;
  política de SLA; artículo de ayuda; 5 contactos; 5 conversaciones con mensajes;
  configuración del canal web.

Es la **única forma válida** de obtener un hash que el backend sepa verificar.

### 5.2 Opción SQL: `deploy/supabase/seed.sql`

Contiene un mínimo en español (admin, dos equipos, cuatro etiquetas, dos
contactos, dos conversaciones con mensajes y el canal web activo) con IDs
explícitos y `ON CONFLICT` para poder re-ejecutarlo.

**Trampa importante:** el admin se inserta con un `passwordHash` *placeholder*.
`pgcrypto` solo genera bcrypt (`crypt('nexo1234', gen_salt('bf'))`) y el backend
verifica con **argon2id**, así que **ese hash no sirve para entrar**. Opciones:

1. Ejecutar después `npm run db:seed` (recomendado): el upsert por `email`
   reemplaza el hash del admin y crea supervisor/agente con hash válido. Los
   equipos, etiquetas, contactos y conversaciones se reutilizan porque usan los
   mismos nombres y `externalId` que el seed de Prisma.
2. Generar un hash argon2id con Node y pegarlo en la columna:

   ```bash
   node -e "require('argon2').hash('nexo1234',{type:require('argon2').argon2id}).then(console.log)"
   ```

`pgcrypto` se menciona en el archivo para que quede documentado por qué **no
aplica** al login, y por si se quiere experimentar con bcrypt en otro contexto.

---

## 6. Probar `npm run db:generate && npm run db:seed`

Desde la raíz del repo, con `.env` ya rellenado:

```bash
npm run db:generate
npm run db:seed
```

Criterios de éxito:

- El seed termina con `Seed completado: admin@nexo.local / nexo1234`.
- No hay errores de `P2002` (restricción única violada). Si aparecen, significa
  que el `seed.sql` insertó datos con `externalId` distinto al del seed de
  Prisma: revisar el formato `<CANAL>:<externalId>`.
- En el SQL Editor se pueden contar las filas:

  ```sql
  SELECT (SELECT count(*) FROM "User") AS usuarios,
         (SELECT count(*) FROM "Team") AS equipos,
         (SELECT count(*) FROM "Conversation") AS conversaciones,
         (SELECT count(*) FROM "Message") AS mensajes;
  ```

- Comprobar que el hash del admin es argon2id (empieza por `$argon2id$`):

  ```sql
  SELECT left("passwordHash", 10) FROM "User" WHERE email = 'admin@nexo.local';
  ```

---

## 7. Verificar `/health` y `/integrations`

Arrancar la API (`npm run dev:api`) y, en otra terminal:

```bash
curl http://localhost:3001/api/v1/health
```

Respuesta esperada: `{ "status": "ok", "version": "..." }`.

> **Honestidad:** `GET /health` es estático en la implementación actual
> (`apps/api/src/routes/health.ts`) y **no consulta la BD**. Un `status: ok` no
> demuestra que Supabase funcione. Para comprobar la conexión real hay que usar
> `/integrations` o `databaseAlive()` de `apps/api/src/db.ts` (`SELECT 1`).

```bash
# 1) Obtener token con el admin del seed
curl -X POST http://localhost:3001/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@nexo.local","password":"nexo1234"}'

# 2) Usar el token devuelto
curl http://localhost:3001/api/v1/integrations \
  -H "Authorization: Bearer <TOKEN>"
```

Comprobar que:

- devuelve un array con los **8 canales** del contrato;
- ningún canal revierte al estado de error por BD caída;
- `WEB` aparece configurado/activo gracias al seed;
- los demás canales aparecen `configured: false` / `sin_configurar` si no hay
  credenciales (regla 3 de `CONTRATO.md`: degradar limpiamente, sin arrancar
  falso ni romper el arranque).

También conviene probar la idempotencia: reenviar dos veces el mismo
`externalId` no debe crear dos mensajes (lo garantizan
`"Message_externalId_key"` y `"Message_idempotencyKey_key"`).

---

## 8. Rotación de contraseñas

La cadena de conexión contiene la contraseña del rol `postgres`. Plan mínimo:

1. En Supabase: **Project Settings → Database → Database password → Reset**.
2. Generar una contraseña larga y aleatoria; guardarla en el gestor de secretos.
3. Actualizar **todos** los sitios donde está la cadena, el mismo día:
   - `.env` local (no commiteado),
   - secretos del servicio donde corre la API,
   - variables de entorno de Vercel (Production y Preview),
   - cualquier workflow de CI (`docs/PUBLICAR.md` / `.github/workflows`).
4. Recordar que pooler y conexión directa usan la **misma** contraseña: hay que
   cambiar `DATABASE_URL` y `DIRECT_URL` a la vez.
5. Reiniciar la API / redesplegar para que se recojan los secretos.
6. Verificar §7 de nuevo.
7. Si se usó la contraseña en un chat, ticket o terminal compartida,
   rotarla otra vez.

Recomendación: no usar la contraseña maestra del proyecto para el día a día de
desarrollo. Crear un rol con privilegios mínimos para la API y dejar `postgres`
solo para migraciones. Esto enlaza con §9.

---

## 9. RLS y consideraciones de seguridad

- La API se conecta con el rol `postgres` (o un rol de servicio). Ese rol
  **bypasa Row Level Security** en PostgreSQL. Por tanto, activar RLS hoy no
  añadiría protección: la autorización está en la capa de aplicación
  (`requireRole` en las rutas).
- Si más adelante se quiere RLS de verdad:
  1. Crear un rol `nexo_app` sin `BYPASSRLS`.
  2. Definir políticas por `teamId` / `assigneeId` para `Conversation` y
     derivadas.
  3. Ese rol **no** bypassa RLS, así que hace falta `SET LOCAL` de un claim
     (p. ej. `app.current_user`) por transacción o usar `request.jwt.claims`
     vía PostgREST.
  4. Probar primero en `dev`: una política mal escrita puede dejar la bandeja
     vacía o filtrar conversaciones de otro equipo.
- **No** exponer la cadena de conexión al cliente. Solo variables `NEXT_PUBLIC_*`
  en el frontend; la URL de la BD nunca lleva ese prefijo (`VERCEL.md` §2).
- Los webhooks salientes guardan `secret` en `WebhookEndpoint.secret` y las
  credenciales de canales en `IntegrationConfig.credentials` (JSONB). La API
  ya devuelve solo máscaras tipo `****abcd` (`CONTRATO.md`, regla de secretos);
  no volcar estas tablas en logs ni en pantallas de demo.
- Los adjuntos no van a la BD: ver `VERCEL.md` §8 (S3/R2/Supabase Storage).

---

## 10. Qué NO hacer

| ❌ No hacer | Por qué | ✅ Hacer en su lugar |
| --- | --- | --- |
| Commitear `.env` o la cadena con contraseña | Filtración de credenciales | `.env` en `.gitignore`, secretos en la plataforma |
| Usar la URL directa (5432) en serverless | Agota el pool de conexiones | URL del pooler (6543) + `?pgbouncer=true` |
| Usar el pooler para `prisma migrate` | Modo transaction no apto para ciertos DDL | URL directa (o session pooler) |
| Olvidar `?pgbouncer=true` | Prepared statements fallan en transaction mode | Añadirlo en `DATABASE_URL` |
| Aplicar `schema.sql` sin comparar con Prisma | Deriva del esquema | `prisma migrate diff` primero (§4.1) |
| Esperar que `pgcrypto`/bcrypt permita entrar | El backend usa argon2id | `npm run db:seed` (§5.1) |
| Confiar en `/health` como prueba de BD | Es un endpoint estático | `/integrations` o `databaseAlive()` (§7) |
| Activar RLS con el rol `postgres` | Ese rol lo bypassa | Rol dedicado + políticas (§9) |
| Crear el admin directamente en SQL con hash inventado | Login roto | argon2id desde Node o seed de Prisma |
| Meter la URL de la BD en `NEXT_PUBLIC_*` | Se incrusta en el bundle | Secretos solo en backend |

---

## 11. Checklist final para la clase

- [ ] Proyecto Supabase creado y region elegida; secretos guardados fuera del repo.
- [ ] `CREATE EXTENSION IF NOT EXISTS vector;` ejecutado y verificado.
- [ ] `DATABASE_URL` (pooler, 6543, `pgbouncer=true`) y `DIRECT_URL` (directa, 5432) obtenidas.
- [ ] `deploy/supabase/schema.sql` comparado con `prisma migrate diff`.
- [ ] Esquema aplicado con `prisma migrate deploy` (o SQL tras revisión).
- [ ] `directUrl` añadido al datasource por el subagente de backend.
- [ ] `npm run db:generate && npm run db:seed` ejecutados con éxito.
- [ ] Hash del admin verificado (`$argon2id$`).
- [ ] `/health` y `/integrations` comprobados con token de admin.
- [ ] Idempotencia probada con `externalId` repetido.
- [ ] Plan de rotación de contraseñas acordado.
- [ ] Decisión RLS documentada (hoy: autorización en app, RLS no aplica al rol postgres).
- [ ] Ninguna cadena de conexión real en el repositorio.

## 12. Referencias cruzadas

- `CONTRATO.md` — nombres, endpoints y reglas de secretos/idempotencia.
- `apps/api/prisma/schema.prisma` — fuente de verdad del modelo de datos.
- `apps/api/prisma/seed.ts` — hash argon2id y datos canónicos.
- `docs/VERCEL.md` — §4 (Postgres administrado), §8 (qué no funciona serverless).
- `deploy/supabase/README.md` — checklist corto dentro de la carpeta de despliegue.
