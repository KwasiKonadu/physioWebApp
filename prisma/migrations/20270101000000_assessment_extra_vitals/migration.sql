-- Vital signs beyond the standard columns, as JSON: [{name, value, unit}]
ALTER TABLE "Assessment" ADD COLUMN "extraVitals" TEXT NOT NULL DEFAULT '[]';
