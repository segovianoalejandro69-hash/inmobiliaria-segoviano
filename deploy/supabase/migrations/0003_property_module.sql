-- =============================================================================
-- Inmobiliaria Segoviano — migración ADITIVA 0003: módulo de propiedades
-- =============================================================================
-- Segura sobre una base ya creada con schema.sql + 0002: no borra ni altera
-- datos existentes. Reversible eliminando la tabla Property (con autorización).
--
--   psql "$DATABASE_URL" -f deploy/supabase/migrations/0003_property_module.sql
-- =============================================================================

BEGIN;

DO $$ BEGIN CREATE TYPE "PropertyOperation" AS ENUM ('SALE', 'RENT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE "PropertyStatus" AS ENUM ('AVAILABLE', 'RESERVED', 'SOLD', 'RENTED', 'ARCHIVED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "Property" (
    "id"          TEXT NOT NULL,
    "title"       TEXT NOT NULL,
    "description" TEXT,
    "operation"   "PropertyOperation" NOT NULL DEFAULT 'SALE',
    "propertyType" TEXT NOT NULL DEFAULT 'Casa',
    "price"       DOUBLE PRECISION NOT NULL,
    "currency"    TEXT NOT NULL DEFAULT 'MXN',
    "bedrooms"    INTEGER,
    "bathrooms"   INTEGER,
    "areaM2"      DOUBLE PRECISION,
    "address"     TEXT,
    "city"        TEXT,
    "status"      "PropertyStatus" NOT NULL DEFAULT 'AVAILABLE',
    "contactId"   TEXT,
    "agentId"     TEXT,
    "attributes"  JSONB NOT NULL DEFAULT '{}'::jsonb,
    "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Property_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Property_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "Contact"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Property_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "Property_operation_status_idx" ON "Property"("operation", "status");
CREATE INDEX IF NOT EXISTS "Property_propertyType_idx" ON "Property"("propertyType");
CREATE INDEX IF NOT EXISTS "Property_contactId_idx" ON "Property"("contactId");
CREATE INDEX IF NOT EXISTS "Property_agentId_idx" ON "Property"("agentId");

ALTER TABLE "Property" ENABLE ROW LEVEL SECURITY;

COMMIT;
