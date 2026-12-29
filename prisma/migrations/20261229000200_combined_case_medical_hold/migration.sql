-- One case can hold several diagnoses, and can wait on a medical assessment.
ALTER TABLE "Diagnosis" ADD COLUMN "conditions" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "Diagnosis" ADD COLUMN "awaitingMedical" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "PlanObjective" ADD COLUMN "condition" TEXT;
ALTER TABLE "PlanIntervention" ADD COLUMN "condition" TEXT;
