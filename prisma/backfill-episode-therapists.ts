// One-off, idempotent: open episodes with no therapist inherit the therapist from their most recent
// session (else assessment, else appointment), then Patient.assignedTherapistId is re-derived from the episodes.
// Usage: tsx prisma/backfill-episode-therapists.ts [--apply]   (dry run unless --apply)
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const OPEN = ["AWAITING_ASSESSMENT", "ASSESSMENT_IN_PROGRESS", "AWAITING_PLAN", "ACTIVE_TREATMENT", "ON_HOLD", "UNDER_REVIEW"];

async function main() {
  const apply = process.argv.includes("--apply");
  const episodes = await db.treatmentEpisode.findMany({
    where: { therapistId: null, status: { in: OPEN } },
    select: { id: true, patientId: true, title: true },
  });
  console.log(`${episodes.length} open episode(s) without a therapist`);

  const patients = new Set<string>();
  for (const e of episodes) {
    const [s, a, ap] = await Promise.all([
      db.therapySession.findFirst({ where: { episodeId: e.id }, orderBy: { date: "desc" }, select: { therapistId: true } }),
      db.assessment.findFirst({ where: { episodeId: e.id }, orderBy: { assessmentDate: "desc" }, select: { therapistId: true } }),
      db.appointment.findFirst({ where: { episodeId: e.id }, orderBy: { date: "desc" }, select: { therapistId: true } }),
    ]);
    const therapistId = s?.therapistId ?? a?.therapistId ?? ap?.therapistId ?? null;
    console.log(`  ${e.id} "${e.title}" → ${therapistId ?? "(no source, skipped)"}`);
    if (therapistId && apply) {
      await db.treatmentEpisode.update({ where: { id: e.id }, data: { therapistId } });
    }
    if (therapistId) patients.add(e.patientId);
  }

  if (apply) {
    // same rule as syncPatientStatus: therapist of the most recently opened open episode
    for (const patientId of patients) {
      const latest = await db.treatmentEpisode.findFirst({
        where: { patientId, status: { in: OPEN } },
        orderBy: { openedDate: "desc" },
        select: { therapistId: true },
      });
      await db.patient.update({ where: { id: patientId }, data: { assignedTherapistId: latest?.therapistId ?? null } });
    }
    console.log(`Updated ${patients.size} patient(s).`);
  } else {
    console.log("Dry run — re-run with --apply to write changes.");
  }
}

main().finally(() => db.$disconnect());
