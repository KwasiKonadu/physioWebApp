-- Further investigations requested during an assessment (JSON array of names, plus what to check).
ALTER TABLE "Assessment" ADD COLUMN "investigations" TEXT NOT NULL DEFAULT '[]';
ALTER TABLE "Assessment" ADD COLUMN "investigationNotes" TEXT;
