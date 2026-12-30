"use client";
// Triage history for one treatment: every session's starting and ending readings side by side,
// each also compared with the session before it.
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import { SidePanel, SidePanelBody, SidePanelFooter } from "@/components/molecules/side-panel";
import { StatusBadge } from "@/components/atoms/status-badge";
import { Button } from "@/components/ui/button";
import { AtomIcon } from "@/components/atoms/icon";
import { cn } from "@/lib/utils";
import { formatDate, fullName } from "@/lib/format";
import type { SessionVital } from "@/components/features/therapy-sessions/session-form";
import type { SessionListItem } from "@/components/features/therapy-sessions/session-list-shared";

type Row = SessionListItem & { vitals?: SessionVital[] };

interface Reading { start: string | null; end: string | null }
const PAIN = "Pain";

/** measure name to start/end text for one session */
function readings(s: Row): Map<string, Reading> {
  const out = new Map<string, Reading>();
  const put = (name: string, phase: "start" | "end", value: string | null) => {
    if (value === null) return;
    out.set(name, { start: null, end: null, ...out.get(name), [phase]: value });
  };
  if (s.painLevel != null) put(PAIN, "start", `${s.painLevel}/10`);
  if (s.painLevelEnd != null) put(PAIN, "end", `${s.painLevelEnd}/10`);
  for (const v of s.vitals ?? []) put(v.name, v.phase === "START" ? "start" : "end", `${v.value}${v.unit ? ` ${v.unit}` : ""}`);
  return out;
}

/** per-number change: per-number differences, null when not comparable */
function change(from: string | null | undefined, to: string | null | undefined): { text: string; sign: number } | null {
  if (!from || !to) return null;
  const nums = (t: string) => (t.replace(/\/10$/, "").match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
  const a = nums(from), b = nums(to);
  if (!a.length || a.length !== b.length) return null;
  const d = b.map((n, i) => Math.round((n - a[i]) * 100) / 100);
  if (d.every((n) => n === 0)) return { text: "no change", sign: 0 };
  return { text: d.map((n) => (n > 0 ? `+${n}` : `${n}`)).join("/"), sign: d.find((n) => n !== 0)! > 0 ? 1 : -1 };
}

function Delta({ d, pain }: { d: ReturnType<typeof change>; pain: boolean }) {
  if (!d) return null;
  // for pain, lower is better; for other vitals direction has no good/bad meaning
  const tone = !pain || d.sign === 0 ? "text-muted-foreground" : d.sign < 0 ? "text-emerald-700" : "text-rose-600";
  return <span className={cn("text-[11px]", tone)}>{d.text}</span>;
}

export function TriageHistoryPanel({ row, onClose, onRecord }: { row: Row | null; onClose: () => void; onRecord?: (r: Row) => void }) {
  const q = useQuery({
    queryKey: ["sessions", "triage-history", row?.diagnosisId ?? row?.patientId],
    enabled: !!row,
    queryFn: () => apiFetch<{ items: Row[] }>(`/api/sessions?${row!.diagnosisId ? `diagnosisId=${row!.diagnosisId}` : `patientId=${row!.patientId}`}&pageSize=100`),
  });

  // newest first; only sessions that have something recorded, so "previous" means the last one with readings
  const sessions = [...(q.data?.items ?? [])]
    .filter((s) => s.status !== "CANCELLED" && s.status !== "NO_SHOW" && readings(s).size > 0)
    .sort((a, b) => b.date.localeCompare(a.date) || (b.timeMin ?? 0) - (a.timeMin ?? 0));

  return (
    <SidePanel
      open={!!row}
      onOpenChange={(v) => { if (!v) onClose(); }}
      size="lg"
      title={row ? `Triage history — ${fullName(row.patient)}` : "Triage history"}
      description={row ? `${row.patient.patientCode} · ${row.diagnosis?.title ?? "Session only"}` : undefined}
    >
      <SidePanelBody className="space-y-4">
        {q.isLoading ? <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p> : null}
        {!q.isLoading && !sessions.length ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nothing has been recorded for this treatment yet.</p>
        ) : null}
        {sessions.length ? (
          <p className="text-xs text-muted-foreground">Each reading shows start - end for the day, with the change since the previous session&apos;s start and end on the right.</p>
        ) : null}
        <div className="relative space-y-2 border-l border-navy-100 pl-4">
          {sessions.map((s, i) => {
            const now = readings(s);
            const before = sessions[i + 1] ? readings(sessions[i + 1]) : null;
            return (
              <section key={s.id} className="relative rounded-lg border bg-white px-3 py-2 shadow-xs">
                <span className="absolute -left-5.25 top-3.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-navy-800 ring-1 ring-navy-200" />
                <div className="mb-1 flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-navy-900">{formatDate(s.date)}</p>
                  <StatusBadge status={s.status} />
                </div>
                <dl className="divide-y">
                  {[...now].map(([name, r]) => {
                    const prev = before?.get(name);
                    const pain = name === PAIN;
                    const day = change(r.start, r.end);
                    const vsStart = change(prev?.start, r.start);
                    const vsEnd = change(prev?.end, r.end);
                    return (
                      <div key={name} className="flex items-center gap-3 py-1 text-sm">
                        <dt className="w-28 shrink-0 truncate text-xs text-muted-foreground">{name}</dt>
                        <dd className="min-w-0 flex-1 truncate font-semibold">
                          {r.start ?? "—"} <span className="font-normal text-muted-foreground">-</span> {r.end ?? "—"}
                          {day ? <span className="ml-1.5"><Delta d={day} pain={pain} /></span> : null}
                        </dd>
                        {vsStart || vsEnd ? (
                          <span className="shrink-0 text-[11px] text-muted-foreground">
                            vs last {vsStart ? <Delta d={vsStart} pain={pain} /> : "—"} · {vsEnd ? <Delta d={vsEnd} pain={pain} /> : "—"}
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </dl>
              </section>
            );
          })}
        </div>
      </SidePanelBody>
      <SidePanelFooter className="justify-end">
        {row && onRecord && row.status === "PLANNED" ? (
          <Button variant="outline" onClick={() => { onClose(); onRecord(row); }}>
            <AtomIcon name="HeartPulse" className="h-4 w-4" /> Record triage
          </Button>
        ) : null}
        <Button variant="outline" onClick={onClose}>Close</Button>
      </SidePanelFooter>
    </SidePanel>
  );
}
