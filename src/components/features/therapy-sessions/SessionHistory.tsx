"use client";
// Past sessions of one treatment (diagnosis), newest first, numbered in the order they took place.
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import { formatDate, minutesToTime } from "@/lib/format";
import { SectionCard } from "@/components/molecules/section-card";
import { DataTable } from "@/components/molecules/data-table";
import { EmptyStateCompact } from "@/components/molecules/empty-state";
import { StatusBadge } from "@/components/atoms/status-badge";
import type { SessionListItem, SessionsListResponse } from "./session-list-shared";
import { EDITABLE_STATUSES } from "./session-form";

const NOT_DELIVERED = ["CANCELLED", "NO_SHOW"];
const when = (s: SessionListItem) => `${s.date.slice(0, 10)} ${String(s.timeMin ?? 0).padStart(4, "0")}`;
const pain = (n: number | null | undefined) => (n === null || n === undefined ? "—" : `${n}/10`);

/** What a history belongs to: a diagnosis, or the person when they are a session-only client. */
export type HistoryOf = { diagnosisId: string | null; patientId: string };

/** All sessions (past and upcoming). */
export function useSessionHistory(of: HistoryOf | undefined) {
  const filter = !of ? "" : of.diagnosisId ? `diagnosisId=${of.diagnosisId}` : `patientId=${of.patientId}`;
  return useQuery({
    queryKey: ["sessions", "history", filter],
    queryFn: () => apiFetch<SessionsListResponse>(`/api/sessions?${filter}&pageSize=100`),
    enabled: !!of,
  });
}

export function SessionHistory({ of, onOpen }: { of: HistoryOf; onOpen: (id: string) => void }) {
  const query = useSessionHistory(of);

  const oldestFirst = [...(query.data?.items ?? [])].sort((a, b) => when(a).localeCompare(when(b)));
  // cancelled and no-show sessions weren't delivered, so they take no number
  let count = 0;
  const rows = oldestFirst
    .map((s) => ({ ...s, number: NOT_DELIVERED.includes(s.status) ? null : ++count }))
    .filter((s) => !EDITABLE_STATUSES.includes(s.status))
    .reverse();

  return (
    <SectionCard title="Session history" icon="History" description={of.diagnosisId ? "Past sessions for this diagnosis — select one to see what was done" : "Past sessions for this client — select one to see what was done"} noPadding>
      {query.isError ? (
        <p className="p-4 text-sm text-rose-600">{(query.error as Error).message || "Could not load the history."}</p>
      ) : (
        <DataTable
          bare
          maxHeight="max-h-none"
          loading={query.isLoading}
          rows={rows}
          rowKey={(s) => s.id}
          onRowClick={(s) => onOpen(s.id)}
          empty={<EmptyStateCompact message="No past sessions yet" />}
          columns={[
            { id: "number", header: "Session", cell: (s) => <span className="text-sm font-medium">{s.number ?? "—"}</span> },
            { id: "date", header: "Date / time", cell: (s) => <span className="whitespace-nowrap text-sm">{formatDate(s.date)} · {minutesToTime(s.timeMin)}</span> },
            { id: "therapist", header: "Therapist", cell: (s) => <span className="text-sm">{s.therapist ? `${s.therapist.firstName} ${s.therapist.lastName}` : "—"}</span> },
            { id: "interventions", header: "Interventions", hideBelow: "md", className: "max-w-70", cell: (s) => {
              const names = s.interventions.map((i) => i.name).join(", ");
              return <span className="block truncate text-sm text-muted-foreground" title={names}>{names || "—"}</span>;
            } },
            { id: "pain", header: "Pain (start → end)", hideBelow: "sm", cell: (s) => <span className="whitespace-nowrap text-sm">{pain(s.painLevel)} → {pain(s.painLevelEnd)}</span> },
            { id: "status", header: "Status", cell: (s) => <StatusBadge status={s.status} /> },
          ]}
        />
      )}
    </SectionCard>
  );
}
