-- Segmentación IA (backend): tipo de cliente, urgencia, quiere visita y resumen.
-- Aditiva: no borra ni altera datos existentes.
ALTER TABLE "Conversation" ADD COLUMN "leadType" TEXT;
ALTER TABLE "Conversation" ADD COLUMN "urgency" TEXT;
ALTER TABLE "Conversation" ADD COLUMN "wantsVisit" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Conversation" ADD COLUMN "aiSummary" TEXT;

CREATE INDEX "Conversation_leadType_urgency_idx" ON "Conversation"("leadType", "urgency");
