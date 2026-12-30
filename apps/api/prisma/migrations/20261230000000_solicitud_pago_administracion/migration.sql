-- Minuta del 14-12-2026: solicitud de pago (depósito, cuenta, banco, firma de entregado) y Administración
-- (control de pagos y Excel). Solo agrega: las órdenes con cheque o adendum se conservan.
ALTER TYPE "PoPaymentMethod" ADD VALUE IF NOT EXISTS 'DEPOSITO';

ALTER TABLE "PurchaseOrder" ADD COLUMN "adendumMethod" "PoPaymentMethod";
ALTER TABLE "PurchaseOrder" ADD COLUMN "payAccount" TEXT;
ALTER TABLE "PurchaseOrder" ADD COLUMN "payBank" TEXT;
ALTER TABLE "PurchaseOrder" ADD COLUMN "payReference" TEXT;

CREATE TABLE "PurchaseOrderSignature" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "signerName" TEXT NOT NULL,
    "signerUserId" TEXT,
    "imageDataUrl" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "signedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PurchaseOrderSignature_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PurchaseOrderSignature_orderId_key" ON "PurchaseOrderSignature"("orderId");
ALTER TABLE "PurchaseOrderSignature" ADD CONSTRAINT "PurchaseOrderSignature_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "PurchaseOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "AdminPayment" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT,
    "entity" "EntityKey" NOT NULL,
    "eventId" TEXT,
    "purchaseOrderId" TEXT,
    "concept" TEXT,
    "amount" DECIMAL(14,2),
    "cashBox" TEXT,
    "owedTo" TEXT,
    "deliveredBy" TEXT,
    "deliveredAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "AdminPayment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AdminPayment_purchaseOrderId_key" ON "AdminPayment"("purchaseOrderId");
CREATE INDEX "AdminPayment_organizationId_entity_idx" ON "AdminPayment"("organizationId", "entity");
CREATE INDEX "AdminPayment_eventId_idx" ON "AdminPayment"("eventId");
ALTER TABLE "AdminPayment" ADD CONSTRAINT "AdminPayment_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AdminPayment" ADD CONSTRAINT "AdminPayment_purchaseOrderId_fkey" FOREIGN KEY ("purchaseOrderId") REFERENCES "PurchaseOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AdminPayment" ADD CONSTRAINT "AdminPayment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "AdminFile" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT,
    "name" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "AdminFile_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AdminFile_organizationId_idx" ON "AdminFile"("organizationId");
ALTER TABLE "AdminFile" ADD CONSTRAINT "AdminFile_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
