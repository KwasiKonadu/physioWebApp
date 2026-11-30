-- Session frequency can be set per week or per month. Existing plans are weekly.
ALTER TABLE "TreatmentPlan" ADD COLUMN "scheduleUnit" TEXT NOT NULL DEFAULT 'WEEK';
