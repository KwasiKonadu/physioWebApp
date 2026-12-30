-- In-patient stays. Additive: no existing table changes.
CREATE TABLE "Admission" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "patientId" TEXT NOT NULL,
  "assessmentId" TEXT,
  "admittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "ward" TEXT,
  "bed" TEXT,
  "reason" TEXT,
  "admittedById" TEXT,
  "admittedByName" TEXT,
  "dischargedAt" TIMESTAMP(3),
  "dischargeNote" TEXT,
  "dischargedById" TEXT,
  "dischargedByName" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "Admission_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Admission_patientId_admittedAt_idx" ON "Admission"("patientId", "admittedAt");
CREATE INDEX "Admission_clinicId_dischargedAt_idx" ON "Admission"("clinicId", "dischargedAt");
-- a patient can be on the ward only once at a time
CREATE UNIQUE INDEX "Admission_one_open_per_patient" ON "Admission"("patientId") WHERE "dischargedAt" IS NULL;

ALTER TABLE "Admission" ADD CONSTRAINT "Admission_patientId_fkey"
  FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Default-deny the Supabase REST API (same as every other table)
ALTER TABLE "public"."Admission" ENABLE ROW LEVEL SECURITY;
