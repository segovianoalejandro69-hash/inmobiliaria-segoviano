-- CreateEnum
CREATE TYPE "ConversationIntent" AS ENUM ('SALES', 'SUPPORT', 'COMPLAINT', 'HUMAN_REQUEST', 'OTHER');

-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN "intent" "ConversationIntent";

-- CreateIndex
CREATE INDEX "Conversation_intent_idx" ON "Conversation"("intent");
