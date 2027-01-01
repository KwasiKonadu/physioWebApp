// Body chart entries: the possible diagnoses offered per area, and helpers shared by client and server.
import { z } from "zod";
import { canonicalBodyPart } from "@/lib/body-part";

export const bodyFindingSchema = z.object({
  part: z.string().trim().min(1).max(60),
  diagnosis: z.string().max(120).optional(),
  pain: z.number().int().min(0).max(10).nullish(),
  // pain after treatment, when recorded at the end of a session
  painEnd: z.number().int().min(0).max(10).nullish(),
  signs: z.array(z.string().max(30)).max(12),
  notes: z.string().max(2000),
  resolved: z.boolean().optional(),
});
/** What was found at one body part marked on the body chart. */
export type BodyFinding = z.infer<typeof bodyFindingSchema>;

/** An entry counts once something has been recorded for the part. */
export function hasFinding(f: BodyFinding): boolean {
  return f.pain != null || f.painEnd != null || !!f.diagnosis || f.signs.length > 0 || !!f.notes.trim() || !!f.resolved;
}

export function parseBodyFindings(raw: string | null | undefined): BodyFinding[] {
  try {
    const v = JSON.parse(raw || "[]");
    return Array.isArray(v) ? (v as BodyFinding[]) : [];
  } catch {
    return [];
  }
}

/** One dated record of the chart: a completed assessment or session. */
export interface BodyRecord { id: string; date: string; source: "Assessment" | "Session"; therapistName: string | null; findings: BodyFinding[] }
export type BodyState = BodyFinding & { date: string };

/** Each part's entries, newest first. */
export function historyByPart(records: BodyRecord[]) {
  const parts = new Map<string, (BodyState & { source: BodyRecord["source"]; recordId: string; therapistName: string | null })[]>();
  for (const r of [...records].sort((a, b) => b.date.localeCompare(a.date))) {
    for (const f of r.findings) {
      const list = parts.get(f.part) ?? [];
      // the latest pain is the one after treatment
      list.push({ ...f, pain: f.painEnd ?? f.pain, date: r.date, source: r.source, recordId: r.id, therapistName: r.therapistName });
      parts.set(f.part, list);
    }
  }
  return parts;
}

/** Latest entry per part. A diagnosis stands until another one replaces it. */
export function currentByPart(records: BodyRecord[]) {
  return new Map<string, BodyState>(
    [...historyByPart(records)].map(([part, list]) => [part, { ...list[0], diagnosis: list.find((e) => e.diagnosis)?.diagnosis }]),
  );
}

/** Whole limbs and the whole back, as opposed to single joints and segments. */
export const REGIONS = ["Right arm", "Left arm", "Whole back", "Right leg", "Left leg"];

// starting suggestions; names typed by therapists are offered next time as well
export const POSSIBLE_DIAGNOSES: Record<string, string[]> = {
  "Cervical spine": ["Neck muscle strain", "Cervical spondylosis", "Cervical radiculopathy", "Whiplash injury"],
  "Thoracic spine": ["Thoracic muscle strain", "Postural back pain", "Facet joint dysfunction"],
  "Lumbar spine": ["Lumbar muscle strain", "Disc herniation", "Sciatica", "Lumbar spondylosis"],
  Shoulder: ["Rotator cuff injury", "Frozen shoulder", "Shoulder impingement", "Shoulder dislocation"],
  Elbow: ["Tennis elbow", "Golfer's elbow", "Elbow sprain", "Olecranon bursitis"],
  "Wrist/Hand": ["Wrist sprain", "Carpal tunnel syndrome", "De Quervain's tenosynovitis", "Trigger finger"],
  Hip: ["Hip osteoarthritis", "Hip bursitis", "Groin strain", "Hip flexor strain"],
  Knee: ["Ligament sprain", "Meniscus tear", "Knee osteoarthritis", "Patellar tendinopathy"],
  "Ankle/Foot": ["Ankle sprain", "Plantar fasciitis", "Achilles tendinopathy", "Ankle fracture"],
  "Upper arm": ["Biceps strain", "Triceps strain", "Biceps tendinopathy", "Humerus fracture"],
  Forearm: ["Forearm muscle strain", "Forearm tendinopathy", "Forearm fracture"],
  Thigh: ["Hamstring strain", "Quadriceps strain", "Thigh contusion", "Femur fracture"],
  "Lower leg": ["Calf strain", "Shin splints", "Tibial stress fracture"],
  Arm: ["Cervical radiculopathy", "Stroke-related arm weakness", "Brachial plexus injury", "Peripheral nerve injury", "Lymphoedema"],
  Leg: ["Sciatica", "Stroke-related leg weakness", "Peripheral neuropathy", "Generalised muscle weakness", "Lymphoedema"],
  "Whole back": ["Mechanical back pain", "Back muscle strain", "Postural back pain", "Scoliosis", "Ankylosing spondylitis"],
};

/** "Left ankle/foot" -> "Ankle/Foot": both sides share one list. */
export function areaOf(part: string): string {
  return canonicalBodyPart(part.replace(/^(Left|Right) /, ""));
}

/** Tidies a typed name; capitals inside it are kept (ACL, De Quervain). */
export function formatDiagnosis(raw: string): string {
  const t = raw.trim().replace(/\s+/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** "Right leg", "Right and left leg", "Left knee, right knee and right ankle/foot". */
export function partsLabel(parts: string[]): string {
  const [a, b] = parts.map((p) => p.match(/^(Right|Left) (.+)$/));
  if (parts.length === 2 && a && b && a[2] === b[2] && a[1] !== b[1]) return `${a[1]} and ${b[1].toLowerCase()} ${a[2]}`;
  const names = parts.map((p, i) => (i ? p.charAt(0).toLowerCase() + p.slice(1) : p));
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Parts where exactly the same was found are read as one entry. */
export function groupFindings<T extends BodyFinding & { date?: string }>(findings: T[]) {
  const groups = new Map<string, T[]>();
  for (const f of findings) {
    const key = JSON.stringify([REGIONS.includes(f.part), f.diagnosis ?? "", f.pain ?? null, f.painEnd ?? null, [...f.signs].sort(), f.notes.trim(), !!f.resolved, f.date ?? ""]);
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  return [...groups.values()].map((list) => {
    const parts = list.map((f) => f.part);
    return { ...list[0], parts, label: partsLabel(parts) };
  });
}

/** The assessed parts a label such as "Right and left leg" names. */
export function partsIn(label: string, findings: BodyFinding[]): string[] {
  const text = label.toLowerCase();
  const pair = text.match(/^(right|left) and (right|left) (.+)$/);
  const names = new Set(pair ? [`${pair[1]} ${pair[3]}`, `${pair[2]} ${pair[3]}`] : text.split(/, | and /));
  return findings.map((f) => f.part).filter((p) => names.has(p.toLowerCase()));
}

/** Body part, side and severity of a diagnosis covering these parts. Severity follows the highest pain: 1-3 mild, 4-6 moderate, 7-10 severe. */
export function describeParts(parts: string[], findings: BodyFinding[]) {
  const left = parts.some((p) => p.startsWith("Left "));
  const right = parts.some((p) => p.startsWith("Right "));
  const pain = Math.max(0, ...findings.filter((f) => parts.includes(f.part)).map((f) => f.pain ?? 0));
  return {
    bodyPart: partsLabel(parts),
    affectedSide: left && right ? "BILATERAL" : left ? "LEFT" : right ? "RIGHT" : parts.length ? "N/A" : "",
    severity: pain >= 7 ? "SEVERE" : pain >= 4 ? "MODERATE" : pain >= 1 ? "MILD" : "",
  };
}

/**
 * The diagnoses the chart calls for: one per possible diagnosis, covering every part it was given to,
 * then one with the title left blank for parts that have none.
 */
export function diagnosesFromChart(findings: BodyFinding[]) {
  const open = findings.filter((f) => !f.resolved);
  const byName = new Map<string, BodyFinding[]>();
  for (const f of open) {
    if (f.diagnosis) byName.set(f.diagnosis, [...(byName.get(f.diagnosis) ?? []), f]);
  }
  const unnamed = groupFindings(open.filter((f) => !f.diagnosis)).map((g) => ["", open.filter((f) => g.parts.includes(f.part))] as const);
  return [...byName, ...unnamed].map(([name, list]) => {
    const described = describeParts(list.map((f) => f.part), list);
    return {
      title: name ? `${described.bodyPart}: ${name}` : "",
      ...described,
      explanation: groupFindings(list)
        .map((g) => [g.label, [g.pain != null ? `pain ${g.pain}/10` : "", g.signs.join(", ").toLowerCase(), g.notes.trim()].filter(Boolean).join("; ")].filter(Boolean).join(": "))
        .join("\n"),
    };
  });
}
