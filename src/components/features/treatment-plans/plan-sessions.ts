// Each objective's timeline is a number of sessions, and the plan's total follows from them.
export type TotalSource = "longest" | "sum" | "manual";

/** "15 sessions" -> 15; null for an empty timeline or one written in words ("6 weeks"). */
export function timelineSessions(timeline: string | null | undefined): number | null {
  const m = /^\s*(\d+)\s*(sessions?)?\s*$/i.exec(timeline ?? "");
  return m && Number(m[1]) > 0 ? Number(m[1]) : null;
}

export const sessionsTimeline = (value: string) => {
  const n = parseInt(value, 10);
  return n > 0 ? `${n} session${n === 1 ? "" : "s"}` : "";
};

/** Longest: objectives are worked on in the same sessions. Sum: one after another. */
export function objectiveTotals(objectives: { timeline: string }[] | undefined) {
  const counts = (objectives ?? []).flatMap((o) => timelineSessions(o?.timeline) ?? []);
  return { counts, longest: counts.length ? Math.max(...counts) : 0, sum: counts.reduce((a, b) => a + b, 0) };
}
