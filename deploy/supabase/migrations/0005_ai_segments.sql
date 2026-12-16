-- =============================================================================
-- Inmobiliaria Segoviano — migración ADITIVA 0005: segmentación IA
-- =============================================================================
-- Segura sobre una base ya creada: no borra ni altera datos existentes.
-- Añade leadType/urgency (texto validado en la app), wantsVisit y aiSummary
-- a Conversation. Las conversaciones previas quedan con valores por defecto
-- hasta reclasificar un mensaje nuevo.
-- Equivalente a apps/api/prisma/migrations/20261215130000_ai_segments.
-- =============================================================================

BEGIN;

ALTER TABLE "Conversation" ADD COLUMN IF NOT EXISTS "leadType" TEXT;
ALTER TABLE "Conversation" ADD COLUMN IF NOT EXISTS "urgency" TEXT;
ALTER TABLE "Conversation" ADD COLUMN IF NOT EXISTS "wantsVisit" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Conversation" ADD COLUMN IF NOT EXISTS "aiSummary" TEXT;

CREATE INDEX IF NOT EXISTS "Conversation_leadType_urgency_idx" ON "Conversation"("leadType", "urgency");

COMMIT;
