-- AlterTable: link a charge to the activity it is for (existing invoices are left as they are)
ALTER TABLE "Invoice" ADD COLUMN "kind" TEXT, ADD COLUMN "assessmentId" TEXT, ADD COLUMN "sessionId" TEXT;
CREATE INDEX "Invoice_sessionId_idx" ON "Invoice"("sessionId");
CREATE INDEX "Invoice_assessmentId_idx" ON "Invoice"("assessmentId");
