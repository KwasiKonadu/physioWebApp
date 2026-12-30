-- Session-only clients: people who come for therapy sessions without an assessment, diagnosis or plan.
ALTER TABLE "Patient" ADD COLUMN "isSessionClient" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Patient" ADD COLUMN "clientNote" TEXT;
ALTER TABLE "TherapySession" ALTER COLUMN "diagnosisId" DROP NOT NULL;
