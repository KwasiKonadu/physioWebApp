// Treatment plan session frequency: a number of sessions per week or per month (shared by client and server).
export const SCHEDULE_UNITS = ["WEEK", "MONTH"] as const;
export type ScheduleUnit = (typeof SCHEDULE_UNITS)[number];

export const scheduleUnit = (v?: string | null): ScheduleUnit => (v === "MONTH" ? "MONTH" : "WEEK");
/** "week" | "month" */
export const periodName = (v?: string | null) => (scheduleUnit(v) === "MONTH" ? "month" : "week");
/** Days in one period; a month counts as 30 days. */
export const periodDays = (v?: string | null) => (scheduleUnit(v) === "MONTH" ? 30 : 7);

/** "3 sessions a week", "1 session a month" */
export function frequencyLabel(count: number, unit?: string | null) {
  return `${count} ${count === 1 ? "session" : "sessions"} a ${periodName(unit)}`;
}

/** Length of a treatment period in the plan's unit: "8 weeks", "3 months", "2 weeks 4 days". */
export function durationLabel(days: number, unit?: string | null) {
  const per = periodDays(unit);
  const whole = Math.floor(days / per);
  const rest = days - whole * per;
  const words = (n: number, w: string) => `${n} ${n === 1 ? w : `${w}s`}`;
  return [whole ? words(whole, periodName(unit)) : "", rest || !whole ? words(rest, "day") : ""].filter(Boolean).join(" ");
}
