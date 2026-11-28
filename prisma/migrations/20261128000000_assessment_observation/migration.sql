-- Physical observation becomes one free-text field. Earlier entries are copied into it with their labels;
-- the old columns are kept.
ALTER TABLE "Assessment" ADD COLUMN "observation" TEXT;

UPDATE "Assessment" SET "observation" = NULLIF(concat_ws(E'\n',
  'Posture: ' || NULLIF(btrim("posture"), ''),
  'Swelling: ' || NULLIF(btrim("swelling"), ''),
  'Deformity: ' || NULLIF(btrim("deformity"), ''),
  'Skin condition: ' || NULLIF(btrim("skinCondition"), ''),
  'Muscle wasting: ' || NULLIF(btrim("muscleWasting"), ''),
  'Gait: ' || NULLIF(btrim("gait"), '')
), '');
