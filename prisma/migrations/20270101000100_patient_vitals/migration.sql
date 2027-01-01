-- Readings taken for a patient ahead of an assessment or session, or on the ward.
CREATE TABLE "PatientVitals" (
  "id" TEXT NOT NULL,
  "clinicId" TEXT NOT NULL,
  "patientId" TEXT NOT NULL,
  "purpose" TEXT NOT NULL,
  "sessionId" TEXT,
  "painLevel" INTEGER,
  "vitals" TEXT NOT NULL DEFAULT '[]',
  "takenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "takenById" TEXT,
  "takenByName" TEXT,
  CONSTRAINT "PatientVitals_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PatientVitals_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PatientVitals_patientId_takenAt_idx" ON "PatientVitals"("patientId", "takenAt");
ALTER TABLE "PatientVitals" ENABLE ROW LEVEL SECURITY;
