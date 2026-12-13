CREATE TABLE "rent_receipt_batches" (
  "id" TEXT NOT NULL,
  "customerId" TEXT NOT NULL,
  "requestKey" TEXT NOT NULL,
  "templateVersion" INTEGER NOT NULL DEFAULT 1,
  "tenantName" TEXT NOT NULL,
  "startDate" TEXT NOT NULL,
  "endDate" TEXT NOT NULL,
  "monthlyRent" DECIMAL(10,2) NOT NULL,
  "totalPaid" DECIMAL(12,2) NOT NULL,
  "receiptCount" INTEGER NOT NULL,
  "snapshot" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "rent_receipt_batches_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "rent_receipt_batches_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "rent_receipt_batches_customerId_requestKey_key" ON "rent_receipt_batches"("customerId", "requestKey");
CREATE INDEX "rent_receipt_batches_customerId_createdAt_idx" ON "rent_receipt_batches"("customerId", "createdAt");
