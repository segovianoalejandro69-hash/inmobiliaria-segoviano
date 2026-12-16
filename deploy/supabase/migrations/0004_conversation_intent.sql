-- =============================================================================
-- Inmobiliaria Segoviano — migración ADITIVA 0004: intención de conversación
-- =============================================================================
-- Segura sobre una base ya creada: no borra ni altera datos existentes.
-- Añade el enum ConversationIntent y la columna nullable Conversation.intent
-- (las conversaciones previas quedan con intent = NULL hasta reclasificar).
-- Equivalente a apps/api/prisma/migrations/20261215120000_conversation_intent.
--
--   psql "$DATABASE_URL" -f deploy/supabase/migrations/0004_conversation_intent.sql
-- =============================================================================

BEGIN;

DO $$ BEGIN CREATE TYPE "ConversationIntent" AS ENUM ('SALES', 'SUPPORT', 'COMPLAINT', 'HUMAN_REQUEST', 'OTHER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "Conversation" ADD COLUMN IF NOT EXISTS "intent" "ConversationIntent";

CREATE INDEX IF NOT EXISTS "Conversation_intent_idx" ON "Conversation"("intent");

COMMIT;
