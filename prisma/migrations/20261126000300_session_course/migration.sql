-- A treatment with an active plan always has its next session ready until the planned total is done.
ALTER TABLE "TherapySession" ADD COLUMN "autoScheduled" BOOLEAN NOT NULL DEFAULT false;

-- give existing active treatments their next session
INSERT INTO "TherapySession" ("id", "clinicId", "diagnosisId", "patientId", "therapistId", "date", "durationMin", "status", "autoScheduled", "createdAt", "updatedAt")
SELECT 'auto' || replace(gen_random_uuid()::text, '-', ''), d."clinicId", d."id", d."patientId", d."therapistId",
  GREATEST(
    date_trunc('day', now() AT TIME ZONE 'UTC'),
    date_trunc('day', COALESCE(
      (SELECT max(s."date") FROM "TherapySession" s WHERE s."diagnosisId" = d."id")
        + make_interval(days => CASE WHEN p."sessionsPerWeek" > 0 THEN ceil(7.0 / p."sessionsPerWeek")::int ELSE 7 END),
      p."startDate",
      now() AT TIME ZONE 'UTC'))
  ),
  p."sessionDurationMin", 'PLANNED', true, now(), now()
FROM "Diagnosis" d
JOIN LATERAL (
  SELECT * FROM "TreatmentPlan" t WHERE t."diagnosisId" = d."id" AND t."status" IN ('ACTIVE', 'UNDER_REVIEW') ORDER BY t."version" DESC LIMIT 1
) p ON true
WHERE d."status" IN ('ACTIVE_TREATMENT', 'UNDER_REVIEW')
  AND d."therapistId" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "TherapySession" s WHERE s."diagnosisId" = d."id" AND s."status" IN ('PLANNED', 'IN_PROGRESS'))
  AND (p."expectedTotalSessions" IS NULL
    OR (SELECT count(*) FROM "TherapySession" s WHERE s."diagnosisId" = d."id" AND s."status" = 'COMPLETED') < p."expectedTotalSessions");
