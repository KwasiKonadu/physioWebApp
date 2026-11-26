-- Goals are now: name, target, expected timeline, priority.
ALTER TABLE "PlanObjective" ADD COLUMN "timeline" TEXT;
-- carry existing due dates over as a timeline
UPDATE "PlanObjective" SET "timeline" = 'By ' || to_char("expectedDate", 'DD Mon YYYY') WHERE "expectedDate" IS NOT NULL;
-- the unit field is gone from the form, so fold it into the target ("55" + "degrees" → "55 degrees")
UPDATE "PlanObjective" SET "target" = "target" || ' ' || "unit", "unit" = NULL
WHERE "target" IS NOT NULL AND "target" <> '' AND "unit" IS NOT NULL AND "unit" NOT IN ('', 'qualitative');
