// ============ Bed charges for a ward stay (not a route) ============
// Charged per night, at least one. A night belongs to the bed the patient was in at the end of that day.
import { db, parseJson } from "@/server/api-exports";
import { APP } from "@/lib/constants";

export interface Move {
  at: string; fromWard: string | null; fromBed: string | null; toWard: string; toBed: string;
  fromRateCents?: number; by?: string;
}

export interface ChargeLine { description: string; quantity: number; unitPriceCents: number }

interface Stay {
  admittedAt: Date; bedId: string | null; ward: string | null; bed: string | null;
  rateCents: number | null; transfers: string;
}

/** A bed's own price, otherwise its ward's. */
export const nightlyRate = (bed: { rateCents: number | null; ward: { rateCents: number } }) => bed.rateCents ?? bed.ward.rateCents;

/** The price locked when the patient got the bed; stays from before pricing use the bed's price now. */
export async function stayRate(stay: Pick<Stay, "rateCents" | "bedId">) {
  if (stay.rateCents !== null) return stay.rateCents;
  if (!stay.bedId) return 0;
  const bed = await db.bed.findUnique({ where: { id: stay.bedId }, include: { ward: true } });
  return bed ? nightlyRate(bed) : 0;
}

const DAY = 86_400_000;
// the calendar date on the clinic's clock, as a whole number of days
const dayNumber = (d: Date) => Date.parse(new Intl.DateTimeFormat("en-CA", { timeZone: APP.timezone }).format(d)) / DAY;
const shortDate = (day: number) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(day * DAY);

export async function bedCharges(stay: Stay, dischargedAt: Date) {
  const moves = parseJson<Move[]>(stay.transfers, []);
  const current = await stayRate(stay);
  // one segment per bed, in order
  const segments = [
    ...moves.map((m, i) => ({ since: i ? moves[i - 1].at : stay.admittedAt, ward: m.fromWard, bed: m.fromBed, rate: m.fromRateCents ?? 0 })),
    { since: moves.length ? moves[moves.length - 1].at : stay.admittedAt, ward: stay.ward, bed: stay.bed, rate: current },
  ].map((s) => ({ ...s, day: dayNumber(new Date(s.since)) }));

  const first = dayNumber(stay.admittedAt);
  const last = dayNumber(dischargedAt);
  const nights = Math.max(1, last - first);
  const runs: { segment: (typeof segments)[number]; from: number; quantity: number }[] = [];
  for (let night = 0; night < nights; night++) {
    // a same-day stay has no night: charge the bed they left from
    const segment = last === first ? segments[segments.length - 1] : segments.filter((s) => s.day <= first + night).pop()!;
    const run = runs[runs.length - 1];
    if (run?.segment === segment) run.quantity++;
    else runs.push({ segment, from: first + night, quantity: 1 });
  }

  const lines: ChargeLine[] = runs
    .filter((r) => r.segment.rate > 0)
    .map((r) => ({
      description: `Bed charge: ${[r.segment.ward, r.segment.bed ? `Bed ${r.segment.bed}` : null].filter(Boolean).join(", ")} (${shortDate(r.from)} to ${shortDate(r.from + r.quantity)})`,
      quantity: r.quantity,
      unitPriceCents: r.segment.rate,
    }));
  return { nights, lines, totalCents: lines.reduce((n, l) => n + l.quantity * l.unitPriceCents, 0) };
}
