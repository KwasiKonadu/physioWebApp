-- The treatment episode is removed. A Diagnosis (created inside an assessment) is now the clinical "case":
-- plans, appointments, sessions, reviews, discharges and invoices hang off it.
-- Existing data is carried over: each episode's "primary" diagnosis (newest ACTIVE, else newest, else a
-- synthesized one when the episode already has an assessment) inherits the episode's fields and dependants.

-- ---------- 1. new columns (nullable while we backfill) ----------
ALTER TABLE "Assessment" ADD COLUMN "patientId" TEXT, ADD COLUMN "correctedFromId" TEXT;

ALTER TABLE "Diagnosis"
  ADD COLUMN "patientId" TEXT,
  ADD COLUMN "assessmentId" TEXT,
  ADD COLUMN "branchId" TEXT,
  ADD COLUMN "holdHistory" TEXT NOT NULL DEFAULT '[]',
  ADD COLUMN "closedDate" TIMESTAMP(3),
  ADD COLUMN "totalCompletedSessions" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "sessionsSinceReview" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "reviewThreshold" INTEGER NOT NULL DEFAULT 15,
  ADD COLUMN "reviewDue" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "notes" TEXT,
  ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "legacyEpisodeId" TEXT,
  ADD COLUMN "isPrimary" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "TreatmentPlan"  ADD COLUMN "diagnosisId" TEXT;
ALTER TABLE "Appointment"    ADD COLUMN "diagnosisId" TEXT;
ALTER TABLE "TherapySession" ADD COLUMN "diagnosisId" TEXT;
ALTER TABLE "ProgressReview" ADD COLUMN "diagnosisId" TEXT;
ALTER TABLE "Discharge"      ADD COLUMN "diagnosisId" TEXT;
ALTER TABLE "Invoice"        ADD COLUMN "diagnosisId" TEXT;

-- ---------- 2. assessments belong to the patient ----------
UPDATE "Assessment" a SET "patientId" = e."patientId" FROM "TreatmentEpisode" e WHERE e."id" = a."episodeId";

-- ---------- 3. existing diagnoses ----------
-- the assessment a diagnosis was made in: the episode's newest COMPLETED assessment, else newest of any status
CREATE TEMP TABLE _ep_assessment AS
SELECT DISTINCT ON (a."episodeId") a."episodeId", a."id" AS "assessmentId"
FROM "Assessment" a
ORDER BY a."episodeId", (a."status" = 'COMPLETED') DESC, a."assessmentDate" DESC;

-- superseded revisions can't be represented any more (revisions now edit in place) — keep their text in the survivor's history
DELETE FROM "Diagnosis" WHERE "status" = 'SUPERSEDED';

UPDATE "Diagnosis" d
SET "patientId" = e."patientId",
    "assessmentId" = ea."assessmentId",
    "branchId" = e."branchId",
    "legacyEpisodeId" = e."id"
FROM "TreatmentEpisode" e
LEFT JOIN _ep_assessment ea ON ea."episodeId" = e."id"
WHERE e."id" = d."episodeId";

-- diagnoses of episodes that never got an assessment cannot exist in the new model
DELETE FROM "Diagnosis" WHERE "assessmentId" IS NULL;

-- synthesize a diagnosis for episodes that have an assessment but no diagnosis
INSERT INTO "Diagnosis" ("id","clinicId","episodeId","patientId","assessmentId","title","category","provisional","diagnosisDate","therapistId","status","legacyEpisodeId","changeHistory","createdAt")
SELECT 'dx_' || e."id", e."clinicId", e."id", e."patientId", ea."assessmentId", e."title", 'OTHER', true, e."openedDate",
       COALESCE(e."therapistId", (SELECT "therapistId" FROM "Assessment" WHERE "id" = ea."assessmentId")),
       'AWAITING_PLAN', e."id", '[]', e."createdAt"
FROM "TreatmentEpisode" e
JOIN _ep_assessment ea ON ea."episodeId" = e."id"
JOIN "Assessment" asm ON asm."id" = ea."assessmentId" AND asm."status" = 'COMPLETED'
WHERE NOT EXISTS (SELECT 1 FROM "Diagnosis" d WHERE d."legacyEpisodeId" = e."id");

-- primary diagnosis per episode = newest
UPDATE "Diagnosis" d SET "isPrimary" = true
WHERE d."id" IN (SELECT DISTINCT ON ("legacyEpisodeId") "id" FROM "Diagnosis" WHERE "legacyEpisodeId" IS NOT NULL
                 ORDER BY "legacyEpisodeId", "diagnosisDate" DESC, "createdAt" DESC);

-- episode lifecycle + counters move onto the diagnoses
UPDATE "Diagnosis" d
SET "holdHistory" = e."holdHistory",
    "closedDate" = e."closedDate",
    "notes" = e."notes",
    "reviewThreshold" = e."reviewThreshold",
    "therapistId" = COALESCE(e."therapistId", d."therapistId"),
    "status" = CASE
        WHEN e."status" IN ('AWAITING_ASSESSMENT','ASSESSMENT_IN_PROGRESS') THEN 'AWAITING_PLAN'
        WHEN d."isPrimary" THEN e."status"
        WHEN e."status" IN ('DISCHARGED','DISCONTINUED') THEN e."status"
        ELSE 'AWAITING_PLAN' END,
    "totalCompletedSessions" = CASE WHEN d."isPrimary" THEN e."totalCompletedSessions" ELSE 0 END,
    "sessionsSinceReview"    = CASE WHEN d."isPrimary" THEN e."sessionsSinceReview" ELSE 0 END,
    "reviewDue"              = CASE WHEN d."isPrimary" THEN e."reviewDue" ELSE false END,
    "updatedAt" = e."updatedAt"
FROM "TreatmentEpisode" e WHERE e."id" = d."legacyEpisodeId";

-- ---------- 4. dependants follow the primary diagnosis ----------
UPDATE "TreatmentPlan"  x SET "diagnosisId" = d."id" FROM "Diagnosis" d WHERE d."legacyEpisodeId" = x."episodeId" AND d."isPrimary";
UPDATE "Appointment"    x SET "diagnosisId" = d."id" FROM "Diagnosis" d WHERE d."legacyEpisodeId" = x."episodeId" AND d."isPrimary";
UPDATE "TherapySession" x SET "diagnosisId" = d."id" FROM "Diagnosis" d WHERE d."legacyEpisodeId" = x."episodeId" AND d."isPrimary";
UPDATE "ProgressReview" x SET "diagnosisId" = d."id" FROM "Diagnosis" d WHERE d."legacyEpisodeId" = x."episodeId" AND d."isPrimary";
UPDATE "Discharge"      x SET "diagnosisId" = d."id" FROM "Diagnosis" d WHERE d."legacyEpisodeId" = x."episodeId" AND d."isPrimary";
UPDATE "Invoice"        x SET "diagnosisId" = d."id" FROM "Diagnosis" d WHERE d."legacyEpisodeId" = x."episodeId" AND d."isPrimary";

-- rows that belong to an episode that has no diagnosis (and so cannot be placed) are removed
DELETE FROM "SessionIntervention" WHERE "sessionId" IN (SELECT "id" FROM "TherapySession" WHERE "diagnosisId" IS NULL);
DELETE FROM "SessionVital"        WHERE "sessionId" IN (SELECT "id" FROM "TherapySession" WHERE "diagnosisId" IS NULL);
DELETE FROM "TherapySession" WHERE "diagnosisId" IS NULL;
DELETE FROM "ReviewObjectiveResult" WHERE "reviewId" IN (SELECT "id" FROM "ProgressReview" WHERE "diagnosisId" IS NULL);
DELETE FROM "ProgressReview" WHERE "diagnosisId" IS NULL;
DELETE FROM "DischargeRecommendation" WHERE "dischargeId" IN (SELECT "id" FROM "Discharge" WHERE "diagnosisId" IS NULL);
DELETE FROM "Discharge" WHERE "diagnosisId" IS NULL;
DELETE FROM "PlanObjective" WHERE "planId" IN (SELECT "id" FROM "TreatmentPlan" WHERE "diagnosisId" IS NULL);
DELETE FROM "RehabilitationMilestone" WHERE "planId" IN (SELECT "id" FROM "TreatmentPlan" WHERE "diagnosisId" IS NULL);
DELETE FROM "PlanIntervention" WHERE "planId" IN (SELECT "id" FROM "TreatmentPlan" WHERE "diagnosisId" IS NULL);
DELETE FROM "TreatmentPlan" WHERE "diagnosisId" IS NULL;

-- ---------- 5. patient status vocabulary ----------
UPDATE "Patient" SET "currentStatus" = 'AWAITING_ASSESSMENT' WHERE "currentStatus" = 'NO_EPISODE';
ALTER TABLE "Patient" ALTER COLUMN "currentStatus" SET DEFAULT 'AWAITING_ASSESSMENT';

-- ---------- 6. drop the episode ----------
ALTER TABLE "Assessment"     DROP COLUMN "episodeId";
ALTER TABLE "Diagnosis"      DROP COLUMN "episodeId", DROP COLUMN "legacyEpisodeId", DROP COLUMN "isPrimary";
ALTER TABLE "TreatmentPlan"  DROP COLUMN "episodeId";
ALTER TABLE "Appointment"    DROP COLUMN "episodeId";
ALTER TABLE "TherapySession" DROP COLUMN "episodeId";
ALTER TABLE "ProgressReview" DROP COLUMN "episodeId";
ALTER TABLE "Discharge"      DROP COLUMN "episodeId";
ALTER TABLE "Invoice"        DROP COLUMN "episodeId";
DROP TABLE "TreatmentEpisode";

-- ---------- 7. constraints & indexes ----------
ALTER TABLE "Assessment"     ALTER COLUMN "patientId" SET NOT NULL;
ALTER TABLE "Diagnosis"      ALTER COLUMN "patientId" SET NOT NULL, ALTER COLUMN "assessmentId" SET NOT NULL,
                             ALTER COLUMN "status" SET DEFAULT 'AWAITING_PLAN';
ALTER TABLE "TreatmentPlan"  ALTER COLUMN "diagnosisId" SET NOT NULL;
ALTER TABLE "TherapySession" ALTER COLUMN "diagnosisId" SET NOT NULL;
ALTER TABLE "ProgressReview" ALTER COLUMN "diagnosisId" SET NOT NULL;
ALTER TABLE "Discharge"      ALTER COLUMN "diagnosisId" SET NOT NULL;
ALTER TABLE "Diagnosis"      ALTER COLUMN "updatedAt" DROP DEFAULT;

CREATE INDEX "Assessment_patientId_idx" ON "Assessment"("patientId");
CREATE INDEX "Diagnosis_patientId_idx" ON "Diagnosis"("patientId");
CREATE INDEX "Diagnosis_assessmentId_idx" ON "Diagnosis"("assessmentId");
CREATE INDEX "Diagnosis_clinicId_status_idx" ON "Diagnosis"("clinicId", "status");
CREATE UNIQUE INDEX "TreatmentPlan_diagnosisId_version_key" ON "TreatmentPlan"("diagnosisId", "version");
CREATE INDEX "TherapySession_diagnosisId_status_idx" ON "TherapySession"("diagnosisId", "status");
CREATE INDEX "ProgressReview_diagnosisId_status_idx" ON "ProgressReview"("diagnosisId", "status");
CREATE INDEX "Discharge_diagnosisId_idx" ON "Discharge"("diagnosisId");

ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Diagnosis" ADD CONSTRAINT "Diagnosis_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Diagnosis" ADD CONSTRAINT "Diagnosis_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Diagnosis" ADD CONSTRAINT "Diagnosis_therapistId_fkey" FOREIGN KEY ("therapistId") REFERENCES "StaffProfile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TreatmentPlan" ADD CONSTRAINT "TreatmentPlan_diagnosisId_fkey" FOREIGN KEY ("diagnosisId") REFERENCES "Diagnosis"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_diagnosisId_fkey" FOREIGN KEY ("diagnosisId") REFERENCES "Diagnosis"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TherapySession" ADD CONSTRAINT "TherapySession_diagnosisId_fkey" FOREIGN KEY ("diagnosisId") REFERENCES "Diagnosis"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ProgressReview" ADD CONSTRAINT "ProgressReview_diagnosisId_fkey" FOREIGN KEY ("diagnosisId") REFERENCES "Diagnosis"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Discharge" ADD CONSTRAINT "Discharge_diagnosisId_fkey" FOREIGN KEY ("diagnosisId") REFERENCES "Diagnosis"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_diagnosisId_fkey" FOREIGN KEY ("diagnosisId") REFERENCES "Diagnosis"("id") ON DELETE SET NULL ON UPDATE CASCADE;
