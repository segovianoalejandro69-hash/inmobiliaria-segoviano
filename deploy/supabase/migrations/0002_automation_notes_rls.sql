-- =============================================================================
-- Nexo Inbox — migración ADITIVA 0002
-- Control humano, notas internas, id de entrega del proveedor y RLS.
-- =============================================================================
-- Segura de ejecutar sobre una base ya creada con deploy/supabase/schema.sql:
-- NO borra columnas, NO borra tablas, NO cambia datos existentes.
-- Reversible: ver sección final (no ejecutar sin autorización).
--
-- Ejecutar en Supabase SQL Editor o con:
--   psql "$DATABASE_URL" -f deploy/supabase/migrations/0002_automation_notes_rls.sql
-- =============================================================================

BEGIN;

-- 1. Tipo para el control humano/automático ---------------------------------
DO $$
BEGIN
  CREATE TYPE "AutomationMode" AS ENUM ('AUTOMATIC', 'HUMAN');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 2. Columnas nuevas (valores por defecto compatibles con datos existentes) --
ALTER TABLE "Conversation"
  ADD COLUMN IF NOT EXISTS "automationMode" "AutomationMode" NOT NULL DEFAULT 'AUTOMATIC';

ALTER TABLE "Message"
  ADD COLUMN IF NOT EXISTS "providerMessageId" TEXT;

CREATE INDEX IF NOT EXISTS "Conversation_automationMode_idx"
  ON "Conversation"("automationMode");

-- 3. Notas internas -----------------------------------------------------------
CREATE TABLE IF NOT EXISTS "Note" (
  "id"             TEXT NOT NULL,
  "contactId"      TEXT NOT NULL,
  "conversationId" TEXT,
  "authorId"       TEXT,
  "body"           TEXT NOT NULL,
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Note_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Note_contactId_fkey" FOREIGN KEY ("contactId")
    REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Note_conversationId_fkey" FOREIGN KEY ("conversationId")
    REFERENCES "Conversation"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "Note_authorId_fkey" FOREIGN KEY ("authorId")
    REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "Note_contactId_createdAt_idx" ON "Note"("contactId", "createdAt");
CREATE INDEX IF NOT EXISTS "Note_conversationId_idx" ON "Note"("conversationId");

-- 4. Row Level Security -------------------------------------------------------
-- La API usa un rol privado (postgres/service_role) que puede omitir RLS.
-- Los roles públicos de Supabase (anon/authenticated) NO tienen políticas:
-- con RLS activo y sin políticas, no pueden leer ni escribir estas tablas
-- aunque accedan directamente por PostgREST con una clave mal expuesta.
DO $$
DECLARE
  t TEXT;
BEGIN
  FOR t IN SELECT unnest(ARRAY[
    'User','Team','Contact','Conversation','Message','Note','Label',
    'Macro','AutomationRule','SlaPolicy','CsatSurvey','HelpArticle',
    'KnowledgeChunk','WebhookEndpoint','IntegrationConfig','AuditLog',
    'OutboxEvent','_ConversationToLabel'
  ]) LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

COMMIT;

-- -----------------------------------------------------------------------------
-- Reversión (SOLO con autorización explícita; elimina datos de notas):
-- ALTER TABLE "Conversation" DISABLE ROW LEVEL SECURITY; -- y el resto
-- DROP TABLE IF EXISTS "Note";
-- ALTER TABLE "Message" DROP COLUMN IF EXISTS "providerMessageId";
-- ALTER TABLE "Conversation" DROP COLUMN IF EXISTS "automationMode";
-- DROP TYPE IF EXISTS "AutomationMode";
-- -----------------------------------------------------------------------------
