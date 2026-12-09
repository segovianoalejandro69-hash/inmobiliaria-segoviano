# Supabase — preparación de Nexo Inbox

Esta carpeta contiene **solo material de preparación** para adoptar Supabase como
PostgreSQL administrado (con pgvector). **No se ha ejecutado ningún despliegue
real ni se ha contactado con Supabase.** La guía completa para la próxima clase
está en [`docs/DESPLEGUE-SUPABASE.md`](../../docs/DESPLEGUE-SUPABASE.md).

## Archivos

| Archivo | Para qué sirve |
| --- | --- |
| `schema.sql` | Espejo legible del `schema.prisma` actual: enums, 17 tablas, FKs, índices únicos en `externalId` / `idempotencyKey` y columna `embedding vector(1536)`. |
| `seed.sql` | Datos mínimos en español: admin, equipos, etiquetas, dos contactos, dos conversaciones con mensajes y config del canal web. |
| `env.example` | Copia exacta de las variables de `.env.example` de la raíz, con `DATABASE_URL` (pooler) y `DIRECT_URL` (directa) de Supabase. |

## Checklist paso a paso

- [ ] **1.** Crear proyecto en Supabase y elegir región cercana al backend.
- [ ] **2.** Anotar `PROJECT_REF`, región y la contraseña del rol `postgres` (guardar en gestor de secretos, no en el repo).
- [ ] **3.** En `SQL Editor`, activar pgvector: `CREATE EXTENSION IF NOT EXISTS vector;`
- [ ] **4.** Comprobar que `extversion` de `vector` es compatible con `vector(1536)`.
- [ ] **5.** **Revisar `schema.sql` contra Prisma antes de aplicar**:
      `npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script`
      y comparar el resultado, especialmente la columna `vector(1536)`.
- [ ] **6.** Ejecutar el esquema (preferiblemente `prisma migrate deploy` con la URL directa; `schema.sql` es la alternativa legible) sobre una BD vacía.
- [ ] **7.** Copiar `env.example` a `.env` en la raíz y rellenar `DATABASE_URL` (pooler, puerto 6543, `?pgbouncer=true`) y `DIRECT_URL` (directa, puerto 5432).
- [ ] **8.** Añadir `directUrl = env("DIRECT_URL")` al `datasource db` de `apps/api/prisma/schema.prisma` (lo hace el subagente de backend; está fuera de esta carpeta).
- [ ] **9.** Ejecutar `npm run db:generate && npm run db:seed` contra la cadena de Supabase. El seed usa **argon2id**: es la forma válida de crear el admin con contraseña.
- [ ] **10.** Si se ejecutó `seed.sql`, verificar que `npm run db:seed` haya reemplazado el `passwordHash` placeholder del admin.
- [ ] **11.** Arrancar la API y comprobar `curl http://localhost:3001/api/v1/health` → `{ "status": "ok", "version": ... }`.
- [ ] **12.** Comprobar `GET /api/v1/integrations` con token de admin: debe devolver los 8 canales y `WEB` como `configured: true` / `activo`.
- [ ] **13.** Verificar idempotencia: reenviar un `externalId` repetido no debe duplicar filas (restricciones `*_externalId_key` / `*_idempotencyKey_key`).
- [ ] **14.** Configurar la rotación de la contraseña del rol `postgres` y actualizar los secretos de la API / Vercel el mismo día.
- [ ] **15.** Revisar RLS: la API usa el rol `postgres` (service), por lo que RLS no se aplica; no activar RLS en estas tablas sin antes diseñar una política y un rol dedicado.

## Qué NO hacer

- ❌ No commitear `.env` ni la cadena de conexión con la contraseña real.
- ❌ No usar la URL directa (puerto 5432) en runtime/serverless: se agotan las conexiones.
- ❌ No usar la URL del pooler para `prisma migrate`: usa la directa (o el session pooler).
- ❌ No olvidar `?pgbouncer=true` en la URL del pooler (transaction mode).
- ❌ No aplicar `schema.sql` sin compararlo antes con `prisma migrate`.
- ❌ No esperar que `pgcrypto`/bcrypt sirva para el login: el backend verifica con argon2id.
- ❌ No ejecutar nada de esto desde el navegador ni desde variables `NEXT_PUBLIC_*`.

## Estado

Preparación documental completada. Sin conexiones reales, sin secretos reales, sin despliegue ejecutado.
