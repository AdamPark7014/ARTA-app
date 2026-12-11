-- Cierre del evento (minuta 09-12-2026, borrador): venta, asistencia, pospuesto y texto de IA. Aditiva e idempotente.
CREATE TABLE IF NOT EXISTS "EventClosing" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "ticketSales" DECIMAL(14,2),
  "attendance" INTEGER,
  "capacity" INTEGER,
  "partners" TEXT,
  "postponed" BOOLEAN NOT NULL DEFAULT false,
  "notes" TEXT,
  "aiSummary" TEXT,
  "aiModel" TEXT,
  "aiAt" TIMESTAMP(3),
  "updatedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EventClosing_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "EventClosing_eventId_key" ON "EventClosing"("eventId");

DO $$ BEGIN
  ALTER TABLE "EventClosing"
    ADD CONSTRAINT "EventClosing_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
