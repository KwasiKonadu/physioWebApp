-- Diagnoses typed into a draft assessment are held on the assessment until it is completed;
-- only then do they become Diagnosis rows (cases), so a draft never shows up as a case.
ALTER TABLE "Assessment" ADD COLUMN "draftDiagnoses" TEXT NOT NULL DEFAULT '[]';
