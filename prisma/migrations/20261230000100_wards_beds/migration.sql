-- Wards and beds. Additive: admissions made with typed ward/bed text keep it and have no bedId.
CREATE TABLE "Ward" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "branchId" TEXT,
  "name" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Ward_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Bed" (
  "id" TEXT NOT NULL,
  "wardId" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Bed_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "Admission" ADD COLUMN "bedId" TEXT;
ALTER TABLE "Admission" ADD COLUMN "transfers" TEXT NOT NULL DEFAULT '[]';

CREATE UNIQUE INDEX "Ward_clinicId_name_key" ON "Ward"("clinicId", "name");
CREATE UNIQUE INDEX "Bed_wardId_label_key" ON "Bed"("wardId", "label");
CREATE INDEX "Admission_bedId_idx" ON "Admission"("bedId");
-- one patient per bed
CREATE UNIQUE INDEX "Admission_one_open_per_bed" ON "Admission"("bedId") WHERE "dischargedAt" IS NULL;

ALTER TABLE "Ward" ADD CONSTRAINT "Ward_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Bed" ADD CONSTRAINT "Bed_wardId_fkey" FOREIGN KEY ("wardId") REFERENCES "Ward"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Admission" ADD CONSTRAINT "Admission_bedId_fkey" FOREIGN KEY ("bedId") REFERENCES "Bed"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Default-deny the Supabase REST API (same as every other table)
ALTER TABLE "public"."Ward" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "public"."Bed" ENABLE ROW LEVEL SECURITY;
