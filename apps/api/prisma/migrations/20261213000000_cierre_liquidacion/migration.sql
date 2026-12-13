-- Liquidación del evento (12-12-2026): localidades, deducciones, otros ingresos, anticipos y socios. Aditiva e idempotente.
ALTER TABLE "EventClosing" ADD COLUMN IF NOT EXISTS "detail" JSONB;
