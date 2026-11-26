-- Interventions are now: name, target area, frequency, duration, intensity, instructions.
ALTER TABLE "PlanIntervention" ADD COLUMN "targetArea" TEXT, ADD COLUMN "intensity" TEXT;
-- description and notes left the form, so fold them into instructions
UPDATE "PlanIntervention"
SET "instructions" = NULLIF(concat_ws(' — ', NULLIF("description", ''), NULLIF("instructions", ''), NULLIF("notes", '')), ''),
    "description" = NULL,
    "notes" = NULL
WHERE COALESCE("description", '') <> '' OR COALESCE("notes", '') <> '';
