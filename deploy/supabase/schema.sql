-- =============================================================================
-- Nexo Inbox — esquema SQL de referencia para Supabase
-- PostgreSQL 16 + extensión pgvector. Espejo de apps/api/prisma/schema.prisma.
-- =============================================================================
--
-- ⚠️ NO APLICAR TAL CUAL en producción.
--
-- Este archivo es una REFERENCIA legible del modelo de datos para la clase de
-- despliegue. La fuente de verdad es `apps/api/prisma/schema.prisma`. Antes de
-- ejecutarlo contra un proyecto de Supabase DEBES revisarlo con Prisma:
--
--   cd apps/api
--   npx prisma migrate diff \
--     --from-empty \
--     --to-schema-datamodel prisma/schema.prisma \
--     --script > /tmp/nexo-prisma.sql
--   # Compara /tmp/nexo-prisma.sql con este archivo: tipos, defaults, FKs e índices.
--
-- Mejor aún: usa migraciones Prisma (`prisma migrate deploy`) como camino
-- oficial y este SQL solo como comprobación / punto de partida. Prisma no puede
-- gestionar por completo la columna `vector(1536)` (Unsupported en el schema):
-- revisiona esa línea a mano tras cada `prisma migrate`.
--
-- Ejecutar sobre una base VACÍA. No es idempotente en las tablas (los tipos y
-- extensiones sí lo son). Los IDs son `cuid()` generados por la aplicación:
-- Prisma los crea en la capa de app, por lo que las inserciones SQL crudas
-- deben proporcionar un `id` explícito.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Extensiones
-- -----------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS vector;   -- pgvector: columna embedding vector(1536)
CREATE EXTENSION IF NOT EXISTS pgcrypto; -- solo para el seed.sql de ejemplo (bcrypt)

-- -----------------------------------------------------------------------------
-- 2. Enums (nombres y valores idénticos a los `enum` del schema.prisma)
--    Se usa un bloque DO por tipo para poder re-ejecutar el script sin error.
-- -----------------------------------------------------------------------------
DO $$ BEGIN CREATE TYPE "Role" AS ENUM ('ADMIN', 'SUPERVISOR', 'AGENT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE "Channel" AS ENUM ('WEB', 'EMAIL', 'WHATSAPP', 'TELEGRAM', 'INSTAGRAM', 'MESSENGER', 'VOICE', 'API');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE "ConversationStatus" AS ENUM ('OPEN', 'PENDING', 'RESOLVED', 'SNOOZED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE "Priority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE "SenderType" AS ENUM ('CONTACT', 'AGENT', 'BOT', 'SYSTEM');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE "MessageDirection" AS ENUM ('INBOUND', 'OUTBOUND');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE "MessageContentType" AS ENUM ('TEXT', 'ATTACHMENT', 'VOICE_NOTE', 'EVENT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- HUMAN bloquea las respuestas automáticas (n8n/IA); AUTOMATIC las permite.
DO $$ BEGIN CREATE TYPE "AutomationMode" AS ENUM ('AUTOMATIC', 'HUMAN');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- -----------------------------------------------------------------------------
-- 3. Tablas
--    `TIMESTAMP(3)` es el tipo que Prisma genera para DateTime en PostgreSQL
--    (sin zona horaria). Si se quiere timestamptz hay que cambiar el schema
--    con @db.Timestamptz(3) y revisar la migración; no cambiar solo aquí.
--    `updatedAt` lo escribe Prisma en cada update; el DEFAULT CURRENT_TIMESTAMP
--    es una red de seguridad para inserciones SQL crudas (seed.sql).
-- -----------------------------------------------------------------------------

CREATE TABLE "Team" (
    "id"          TEXT NOT NULL,
    "name"        TEXT NOT NULL,
    "description" TEXT,
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Team_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Team_name_key" UNIQUE ("name")
);

CREATE TABLE "User" (
    "id"           TEXT NOT NULL,
    "email"        TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "name"         TEXT,
    "role"         "Role" NOT NULL DEFAULT 'AGENT',
    "avatarUrl"    TEXT,
    "active"       BOOLEAN NOT NULL DEFAULT true,
    "teamId"       TEXT,
    "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "User_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "User_email_key" UNIQUE ("email"),
    CONSTRAINT "User_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "Contact" (
    "id"          TEXT NOT NULL,
    "name"        TEXT,
    "email"       TEXT,
    "phone"       TEXT,
    "externalId"  TEXT,
    "attributes"  JSONB NOT NULL DEFAULT '{}'::jsonb,
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt"  TIMESTAMP(3),
    CONSTRAINT "Contact_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Contact_externalId_key" UNIQUE ("externalId")
);

CREATE TABLE "Label" (
    "id"          TEXT NOT NULL,
    "name"        TEXT NOT NULL,
    "color"       TEXT NOT NULL DEFAULT '#6366f1',
    "description" TEXT,
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Label_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Label_name_key" UNIQUE ("name")
);

CREATE TABLE "Conversation" (
    "id"              TEXT NOT NULL,
    "externalId"      TEXT,
    "contactId"       TEXT NOT NULL,
    "channel"         "Channel" NOT NULL DEFAULT 'WEB',
    "status"          "ConversationStatus" NOT NULL DEFAULT 'OPEN',
    "priority"        "Priority" NOT NULL DEFAULT 'NORMAL',
    "automationMode"  "AutomationMode" NOT NULL DEFAULT 'AUTOMATIC',
    "assigneeId"      TEXT,
    "teamId"          TEXT,
    "unreadCount"     INTEGER NOT NULL DEFAULT 0,
    "lastActivityAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "snoozedUntil"    TIMESTAMP(3),
    "slaDueAt"        TIMESTAMP(3),
    "firstResponseAt" TIMESTAMP(3),
    "resolvedAt"      TIMESTAMP(3),
    "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Conversation_externalId_key" UNIQUE ("externalId"),
    CONSTRAINT "Conversation_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Conversation_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Conversation_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "Message" (
    "id"             TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "senderType"     "SenderType" NOT NULL DEFAULT 'CONTACT',
    "senderId"       TEXT,
    "direction"      "MessageDirection" NOT NULL DEFAULT 'INBOUND',
    "body"           TEXT NOT NULL,
    "contentType"    "MessageContentType" NOT NULL DEFAULT 'TEXT',
    "attachments"    JSONB,
    "externalId"       TEXT,
    "providerMessageId" TEXT,
    "idempotencyKey"   TEXT,
    "createdAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Message_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Message_externalId_key" UNIQUE ("externalId"),
    CONSTRAINT "Message_idempotencyKey_key" UNIQUE ("idempotencyKey"),
    CONSTRAINT "Message_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Message_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- Notas internas: nunca se envían al contacto ni se publican por webhook.
CREATE TABLE "Note" (
    "id"             TEXT NOT NULL,
    "contactId"      TEXT NOT NULL,
    "conversationId" TEXT,
    "authorId"       TEXT,
    "body"           TEXT NOT NULL,
    "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Note_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Note_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Note_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Note_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "Note_contactId_createdAt_idx" ON "Note"("contactId", "createdAt");
CREATE INDEX "Note_conversationId_idx" ON "Note"("conversationId");
CREATE INDEX "Conversation_automationMode_idx" ON "Conversation"("automationMode");

-- Tabla de unión implícita de Prisma para Conversation.labels <-> Label.conversations.
-- Prisma la denomina exactamente `_ConversationToLabel` (columnas "A" y "B").
CREATE TABLE "_ConversationToLabel" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,
    CONSTRAINT "ConversationToLabel_A_fkey" FOREIGN KEY ("A") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ConversationToLabel_B_fkey" FOREIGN KEY ("B") REFERENCES "Label"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "Macro" (
    "id"          TEXT NOT NULL,
    "name"        TEXT NOT NULL,
    "body"        TEXT NOT NULL,
    "shortcut"    TEXT,
    "createdById" TEXT,
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Macro_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Macro_name_key" UNIQUE ("name"),
    CONSTRAINT "Macro_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "AutomationRule" (
    "id"          TEXT NOT NULL,
    "name"        TEXT NOT NULL,
    "description" TEXT,
    "trigger"     TEXT NOT NULL DEFAULT 'CONVERSATION_CREATED',
    "conditions"  JSONB NOT NULL DEFAULT '{}'::jsonb,
    "actions"     JSONB NOT NULL DEFAULT '[]'::jsonb,
    "enabled"     BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AutomationRule_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AutomationRule_name_key" UNIQUE ("name"),
    CONSTRAINT "AutomationRule_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "SlaPolicy" (
    "id"                TEXT NOT NULL,
    "name"              TEXT NOT NULL,
    "teamId"            TEXT,
    "firstResponseMins" INTEGER NOT NULL DEFAULT 60,
    "resolutionMins"    INTEGER NOT NULL DEFAULT 1440,
    "active"            BOOLEAN NOT NULL DEFAULT true,
    "createdAt"         TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SlaPolicy_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SlaPolicy_name_key" UNIQUE ("name"),
    CONSTRAINT "SlaPolicy_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "CsatSurvey" (
    "id"             TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "contactId"      TEXT,
    "rating"         INTEGER NOT NULL,
    "comment"        TEXT,
    "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CsatSurvey_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CsatSurvey_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CsatSurvey_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "HelpArticle" (
    "id"        TEXT NOT NULL,
    "title"     TEXT NOT NULL,
    "slug"      TEXT NOT NULL,
    "body"      TEXT NOT NULL,
    "category"  TEXT,
    "published" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HelpArticle_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "HelpArticle_slug_key" UNIQUE ("slug")
);

CREATE TABLE "KnowledgeChunk" (
    "id"        TEXT NOT NULL,
    "articleId" TEXT,
    "source"    TEXT NOT NULL,
    "content"   TEXT NOT NULL,
    -- Unsupported("vector(1536)") en Prisma: se consulta con SQL raw.
    "embedding" vector(1536),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "KnowledgeChunk_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "KnowledgeChunk_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "HelpArticle"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "WebhookEndpoint" (
    "id"      TEXT NOT NULL,
    "channel" "Channel" NOT NULL,
    "url"     TEXT NOT NULL,
    "secret"  TEXT NOT NULL,
    "events"  TEXT[] NOT NULL DEFAULT '{}',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "WebhookEndpoint_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "IntegrationConfig" (
    "id"          TEXT NOT NULL,
    "channel"     "Channel" NOT NULL,
    "enabled"     BOOLEAN NOT NULL DEFAULT false,
    "credentials" JSONB NOT NULL DEFAULT '{}'::jsonb,
    "status"      TEXT NOT NULL DEFAULT 'sin_configurar',
    "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IntegrationConfig_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "IntegrationConfig_channel_key" UNIQUE ("channel")
);

CREATE TABLE "AuditLog" (
    "id"           TEXT NOT NULL,
    "userId"       TEXT,
    "targetUserId" TEXT,
    "action"       TEXT NOT NULL,
    "targetType"   TEXT,
    "targetId"     TEXT,
    "metadata"     JSONB,
    "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "AuditLog_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE "OutboxEvent" (
    "id"             TEXT NOT NULL,
    "endpointId"     TEXT,
    "channel"        "Channel" NOT NULL,
    "event"          TEXT NOT NULL,
    "payload"        JSONB NOT NULL,
    "status"         TEXT NOT NULL DEFAULT 'PENDING',
    "attempts"       INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError"      TEXT,
    "idempotencyKey" TEXT,
    "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt"    TIMESTAMP(3),
    CONSTRAINT "OutboxEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OutboxEvent_idempotencyKey_key" UNIQUE ("idempotencyKey"),
    CONSTRAINT "OutboxEvent_endpointId_fkey" FOREIGN KEY ("endpointId") REFERENCES "WebhookEndpoint"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- -----------------------------------------------------------------------------
-- 4. Índices (nombres generados por Prisma: "<Tabla>_<campos>_idx")
-- -----------------------------------------------------------------------------
CREATE INDEX "User_teamId_idx" ON "User"("teamId");
CREATE INDEX "User_role_idx" ON "User"("role");

CREATE INDEX "Contact_email_idx" ON "Contact"("email");
CREATE INDEX "Contact_phone_idx" ON "Contact"("phone");

CREATE INDEX "Conversation_status_lastActivityAt_idx" ON "Conversation"("status", "lastActivityAt");
CREATE INDEX "Conversation_channel_status_idx" ON "Conversation"("channel", "status");
CREATE INDEX "Conversation_assigneeId_idx" ON "Conversation"("assigneeId");
CREATE INDEX "Conversation_teamId_idx" ON "Conversation"("teamId");
CREATE INDEX "Conversation_contactId_idx" ON "Conversation"("contactId");
CREATE INDEX "Conversation_snoozedUntil_idx" ON "Conversation"("snoozedUntil");
CREATE INDEX "Conversation_slaDueAt_idx" ON "Conversation"("slaDueAt");

CREATE INDEX "Message_conversationId_createdAt_idx" ON "Message"("conversationId", "createdAt");
CREATE INDEX "Message_senderId_idx" ON "Message"("senderId");

CREATE UNIQUE INDEX "_ConversationToLabel_AB_unique" ON "_ConversationToLabel"("A", "B");
CREATE INDEX "_ConversationToLabel_B_index" ON "_ConversationToLabel"("B");

CREATE INDEX "Label_name_idx" ON "Label"("name");

CREATE INDEX "AutomationRule_enabled_trigger_idx" ON "AutomationRule"("enabled", "trigger");

CREATE INDEX "SlaPolicy_teamId_active_idx" ON "SlaPolicy"("teamId", "active");

CREATE INDEX "CsatSurvey_conversationId_idx" ON "CsatSurvey"("conversationId");
CREATE INDEX "CsatSurvey_rating_idx" ON "CsatSurvey"("rating");

CREATE INDEX "HelpArticle_published_idx" ON "HelpArticle"("published");

CREATE INDEX "KnowledgeChunk_articleId_idx" ON "KnowledgeChunk"("articleId");
CREATE INDEX "KnowledgeChunk_source_idx" ON "KnowledgeChunk"("source");

CREATE INDEX "WebhookEndpoint_channel_enabled_idx" ON "WebhookEndpoint"("channel", "enabled");

CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");
CREATE INDEX "AuditLog_userId_idx" ON "AuditLog"("userId");

CREATE INDEX "OutboxEvent_status_nextAttemptAt_idx" ON "OutboxEvent"("status", "nextAttemptAt");
CREATE INDEX "OutboxEvent_endpointId_idx" ON "OutboxEvent"("endpointId");

-- Opcional para RAG: índice HNSW sobre el vector. NO está en schema.prisma,
-- así que Prisma migrate podría eliminarlo. Añadirlo solo tras revisar la
-- migración y documentarlo como extensión del esquema gestionado a mano.
-- CREATE INDEX "KnowledgeChunk_embedding_hnsw_idx"
--     ON "KnowledgeChunk" USING hnsw ("embedding" vector_cosine_ops);

COMMIT;

-- -----------------------------------------------------------------------------
-- 5. Comprobación rápida tras aplicar (en el SQL Editor de Supabase)
-- -----------------------------------------------------------------------------
-- SELECT extname, extversion FROM pg_extension WHERE extname IN ('vector','pgcrypto');
-- SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;
-- SELECT column_name, data_type FROM information_schema.columns
--   WHERE table_schema = 'public' AND table_name = 'KnowledgeChunk';
-- SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname LIKE '%idempotencyKey%';
