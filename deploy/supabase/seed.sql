-- =============================================================================
-- Nexo Inbox — seed SQL mínimo para Supabase (datos de ejemplo en español)
-- Complemento de deploy/supabase/schema.sql. Ejecutar DESPUÉS del esquema.
-- =============================================================================
--
-- ⚠️ IMPORTANTE SOBRE EL HASH DE LA CONTRASEÑA
--
-- El backend NO usa bcrypt: usa argon2id (`argon2.hash(..., { type: argon2.argon2id })`
-- en apps/api/prisma/seed.ts). `pgcrypto` solo sabe generar bcrypt
-- (`crypt(..., gen_salt('bf'))`), que NO es verificable por argon2. Por eso el
-- hash del admin de abajo es un PLACEHOLDER: el login fallará hasta sustituirlo.
--
-- OPCIÓN RECOMENDADA (la que debe hacerse en clase):
--   1. Ejecutar este archivo si quieres datos SQL mínimos de demostración, o
--      saltarlo directamente.
--   2. Copiar deploy/supabase/env.example a .env con las cadenas de Supabase.
--   3. npm run db:generate && npm run db:seed
--      El seed de Prisma usa argon2id y hace upsert por email: corrige el hash
--      del admin y crea supervisor/agente con hash válido. Los equipos,
--      etiquetas, contactos y conversaciones se reutilizan (no se duplican)
--      porque los upserts usan los mismos nombres / externalId que aquí.
--
-- OPCIÓN SQL PURA (solo para demostrar la BD, sin login):
--   Sustituye el placeholder por un hash argon2id real. pgcrypto NO sirve:
--   -- SELECT crypt('nexo1234', gen_salt('bf', 12));  -- bcrypt, NO compatible
--   Genera el hash con argon2 desde Node y pégalo en "passwordHash".
--   Ejemplo: node -e "require('argon2').hash('nexo1234',{type:require('argon2').argon2id}).then(console.log)"
--
-- Nota: Prisma genera los IDs con `cuid()` en la capa de aplicación. En SQL
-- crudo hay que proporcionarlos explícitamente; aquí se usan IDs legibles
-- (`usr_admin_demo`, ...) que son válidos porque la columna es solo TEXT.
-- =============================================================================

BEGIN;

-- Solo necesario si se quiere experimentar con bcrypt; el esquema.sql ya lo crea.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- Equipos
-- -----------------------------------------------------------------------------
INSERT INTO "Team" ("id", "name", "description")
VALUES
  ('team_soporte_demo', 'Soporte', 'Atención al cliente y soporte técnico'),
  ('team_ventas_demo',  'Ventas',  'Consultas comerciales y renovaciones')
ON CONFLICT ("name") DO NOTHING;

-- -----------------------------------------------------------------------------
-- Usuarios
-- Contraseña de ejemplo: nexo1234 (SOLO válida tras npm run db:seed, argon2id).
-- -----------------------------------------------------------------------------
INSERT INTO "User" ("id", "email", "passwordHash", "name", "role", "active", "teamId")
VALUES
  ('usr_admin_demo',
   'admin@nexo.local',
   'REEMPLAZAR_CON_HASH_ARGON2ID_O_EJECUTAR_DB_SEED',
   'Ana Administradora', 'ADMIN', true, 'team_soporte_demo')
ON CONFLICT ("email") DO NOTHING;

-- -----------------------------------------------------------------------------
-- Etiquetas
-- -----------------------------------------------------------------------------
INSERT INTO "Label" ("id", "name", "color", "description")
VALUES
  ('lbl_urgente_demo',        'urgente',        '#ef4444', 'Requiere atención inmediata'),
  ('lbl_facturacion_demo',    'facturación',    '#f59e0b', 'Consultas de facturas y pagos'),
  ('lbl_soporte_tecnico_demo','soporte-técnico','#3b82f6', 'Incidencias técnicas'),
  ('lbl_vip_demo',            'vip',            '#8b5cf6', 'Cliente prioritario')
ON CONFLICT ("name") DO NOTHING;

-- -----------------------------------------------------------------------------
-- Contactos
-- -----------------------------------------------------------------------------
INSERT INTO "Contact" ("id", "externalId", "name", "email", "phone", "attributes", "lastSeenAt")
VALUES
  ('ctx_lucia_demo', 'web:lucia-garcia',
   'Lucía García', 'lucia.garcia@ejemplo.es', '+34 612 345 678',
   '{"city":"Madrid","plan":"Pro"}'::jsonb,
   CURRENT_TIMESTAMP - INTERVAL '1 hour'),
  ('ctx_carlos_demo', 'email:carlos-martinez',
   'Carlos Martínez', 'carlos.martinez@ejemplo.es', '+34 622 111 222',
   '{"city":"Barcelona","plan":"Básico"}'::jsonb,
   CURRENT_TIMESTAMP - INTERVAL '1 day')
ON CONFLICT ("externalId") DO NOTHING;

-- -----------------------------------------------------------------------------
-- Conversaciones (un solo inbox: el canal es un atributo, no una bandeja)
-- externalId con el mismo formato que usa prisma/seed.ts: `<CANAL>:<externalId>`
-- para que `npm run db:seed` no intente crearlas de nuevo.
-- -----------------------------------------------------------------------------
INSERT INTO "Conversation"
  ("id", "externalId", "contactId", "channel", "status", "priority",
   "assigneeId", "teamId", "unreadCount", "lastActivityAt", "firstResponseAt", "createdAt")
VALUES
  ('cnv_web_demo', 'WEB:web:lucia-garcia', 'ctx_lucia_demo',
   'WEB', 'OPEN', 'HIGH', 'usr_admin_demo', 'team_soporte_demo', 1,
   CURRENT_TIMESTAMP - INTERVAL '30 minutes',
   CURRENT_TIMESTAMP - INTERVAL '50 minutes',
   CURRENT_TIMESTAMP - INTERVAL '1 hour'),
  ('cnv_email_demo', 'EMAIL:email:carlos-martinez', 'ctx_carlos_demo',
   'EMAIL', 'PENDING', 'NORMAL', NULL, 'team_soporte_demo', 0,
   CURRENT_TIMESTAMP - INTERVAL '2 hours',
   CURRENT_TIMESTAMP - INTERVAL '3 hours',
   CURRENT_TIMESTAMP - INTERVAL '1 day')
ON CONFLICT ("externalId") DO NOTHING;

-- -----------------------------------------------------------------------------
-- Mensajes de ejemplo (idempotencia: externalId / idempotencyKey únicos)
-- -----------------------------------------------------------------------------
INSERT INTO "Message"
  ("id", "conversationId", "senderType", "senderId", "direction", "body",
   "contentType", "externalId", "idempotencyKey", "createdAt")
VALUES
  ('msg_web_1_demo', 'cnv_web_demo', 'CONTACT', NULL, 'INBOUND',
   'Hola, no puedo iniciar sesión desde esta mañana. ¿Me podéis ayudar?',
   'TEXT', 'web:demo:msg-1', 'idem_web_1_demo',
   CURRENT_TIMESTAMP - INTERVAL '1 hour'),
  ('msg_web_2_demo', 'cnv_web_demo', 'AGENT', 'usr_admin_demo', 'OUTBOUND',
   '¡Hola Lucía! Claro, ¿ves algún mensaje de error al intentar entrar?',
   'TEXT', 'web:demo:msg-2', 'idem_web_2_demo',
   CURRENT_TIMESTAMP - INTERVAL '50 minutes'),
  ('msg_web_3_demo', 'cnv_web_demo', 'CONTACT', NULL, 'INBOUND',
   'Sí, dice «token expirado». Ya he probado a limpiar la caché.',
   'TEXT', 'web:demo:msg-3', 'idem_web_3_demo',
   CURRENT_TIMESTAMP - INTERVAL '30 minutes'),
  ('msg_email_1_demo', 'cnv_email_demo', 'CONTACT', NULL, 'INBOUND',
   'Buenos días, necesito la factura de marzo. No la veo en mi área de cliente.',
   'TEXT', 'email:demo:msg-1', 'idem_email_1_demo',
   CURRENT_TIMESTAMP - INTERVAL '1 day'),
  ('msg_email_2_demo', 'cnv_email_demo', 'AGENT', 'usr_admin_demo', 'OUTBOUND',
   'Buenos días Carlos, estamos revisando tu cuenta. Te la enviamos en breve.',
   'TEXT', 'email:demo:msg-2', 'idem_email_2_demo',
   CURRENT_TIMESTAMP - INTERVAL '3 hours')
ON CONFLICT ("idempotencyKey") DO NOTHING;

-- Etiquetas asociadas a las conversaciones (tabla de unión implícita de Prisma).
INSERT INTO "_ConversationToLabel" ("A", "B")
VALUES
  ('cnv_web_demo',    'lbl_soporte_tecnico_demo'),
  ('cnv_email_demo',  'lbl_facturacion_demo')
ON CONFLICT ("A", "B") DO NOTHING;

-- -----------------------------------------------------------------------------
-- Configuración del canal web para que /integrations muestre un canal activo.
-- El resto de canales quedan "sin_configurar" (CONTRATO.md, regla 3).
-- -----------------------------------------------------------------------------
INSERT INTO "IntegrationConfig" ("id", "channel", "enabled", "credentials", "status")
VALUES
  ('int_web_demo', 'WEB', true,
   '{"title":"Nexo Inbox","subtitle":"Estamos aquí para ayudarte","color":"#4f46e5","greeting":"¡Hola! ¿En qué podemos ayudarte?"}'::jsonb,
   'activo')
ON CONFLICT ("channel") DO NOTHING;

COMMIT;

-- -----------------------------------------------------------------------------
-- Verificación rápida
-- -----------------------------------------------------------------------------
-- SELECT (SELECT count(*) FROM "User") AS usuarios,
--        (SELECT count(*) FROM "Team") AS equipos,
--        (SELECT count(*) FROM "Label") AS etiquetas,
--        (SELECT count(*) FROM "Contact") AS contactos,
--        (SELECT count(*) FROM "Conversation") AS conversaciones,
--        (SELECT count(*) FROM "Message") AS mensajes;
--
-- Recuerda: para poder entrar con admin@nexo.local / nexo1234 ejecuta
-- `npm run db:generate && npm run db:seed` con la cadena de Supabase en .env.
