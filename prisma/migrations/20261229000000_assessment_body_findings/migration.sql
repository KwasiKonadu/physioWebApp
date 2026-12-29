-- Findings per body part marked on the body chart (JSON array).
ALTER TABLE "Assessment" ADD COLUMN "bodyFindings" TEXT NOT NULL DEFAULT '[]';
