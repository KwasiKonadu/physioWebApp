-- Body chart updates recorded in a therapy session (JSON array).
ALTER TABLE "TherapySession" ADD COLUMN "bodyFindings" TEXT NOT NULL DEFAULT '[]';
