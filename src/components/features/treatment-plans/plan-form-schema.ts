// Treatment plan form: schema, value types and small parsing helpers.
import { SCHEDULE_UNITS, periodDays } from "@/lib/schedule";
import { z } from "zod";
import { ymd } from "@/lib/format";

export const OBJECTIVE_PRIORITIES = ["HIGH", "MEDIUM", "LOW"] as const;
export const INTERVENTION_INTENSITIES = ["Low", "Moderate", "High"] as const;
export const CUSTOM_SENTINEL = "__custom__";

// ---------- schema ----------
export const objectiveRowSchema = z.object({
  description: z.string().min(1, "Treatment plan is required"),
  target: z.string(),
  timeline: z.string(),
  priority: z.string(),
  condition: z.string(),
});
export const interventionRowSchema = z.object({
  name: z.string().min(1, "Name is required"),
  targetArea: z.string(),
  frequency: z.string(),
  duration: z.string(),
  intensity: z.string(),
  instructions: z.string(),
  condition: z.string(),
});

export const buildSchema = (mode: "create" | "edit" | "revise") =>
  z.object({
    diagnosisId: mode === "create" ? z.string().min(1, "Select a diagnosis for this plan") : z.string(),
    objectives: z.array(objectiveRowSchema).max(30),
    interventions: z.array(interventionRowSchema).max(30),
    sessionsPerWeek: z.string(),
    scheduleUnit: z.enum(SCHEDULE_UNITS),
    expectedTotalSessions: z.string(),
    // where the total comes from; not sent to the server
    totalSource: z.enum(["longest", "sum", "manual"]),
    sessionDurationMin: z.string(),
    startDate: z.string(),
    endDate: z.string(),
    reviewThresholdSessions: z.string(),
    contraindications: z.string(),
    restrictions: z.string(),
    activitiesToAvoid: z.string(),
    specialPrecautions: z.string(),
    patientRecommendations: z.string(),
    referralInstructions: z.string(),
    changeReason: mode === "revise" ? z.string().min(1, "A change reason is required") : z.string(),
  });

export type FormValues = z.infer<ReturnType<typeof buildSchema>>;

export const emptyObjective = { description: "", target: "", timeline: "", priority: "", condition: "" };
export const emptyIntervention = { name: "", targetArea: "", frequency: "", duration: "", intensity: "", instructions: "", condition: "" };

export function intOrNull(v: string): number | null {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Last day of the treatment period (24 sessions at 3 a week = 8 weeks from the start; a month counts as 30 days).
 *  "" until the start date, frequency and total are known. */
export function expectedEndDate(startDate: string, perPeriod: string, total: string, unit?: string): string {
  const rate = intOrNull(perPeriod);
  const sessions = intOrNull(total);
  if (!startDate || !rate || !sessions) return "";
  const [y, m, d] = startDate.split("-").map(Number);
  const days = Math.ceil((sessions * periodDays(unit)) / rate);
  return ymd(new Date(y, m - 1, d + days - 1));
}

export function dateOrNull(v: string): string | null {
  return v && v.trim() ? v : null;
}
