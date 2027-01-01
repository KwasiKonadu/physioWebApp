"use client";
// Sessions list: filters, stat cards and the sessions table.

import { InPatientBadge } from "../admissions/Admission";
import { PaymentBadge } from "@/components/molecules/payment-badge";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import { formatDate, minutesToTime } from "@/lib/format";
import { PERMS, labelize } from "@/lib/constants";
import { hasPermission, useAuthStore } from "@/stores/app-store";
import { PageHeader } from "@/components/molecules/page-header";
import { StatCard } from "@/components/molecules/stat-card";
import { DataTable } from "@/components/molecules/data-table";
import { DataToolbar } from "@/components/molecules/data-toolbar";
import { EmptyState } from "@/components/molecules/empty-state";
import { StatusBadge } from "@/components/atoms/status-badge";
import { AtomIcon } from "@/components/atoms/icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

import { SessionListItem, SessionsListResponse, useTherapists, ReviewProgress } from "./session-list-shared";
import { NewSessionDialog } from "./NewSessionDialog";
import { useUrlState } from "@/hooks/use-url-state";

// ---- Sessions list ----
export function SessionsList({ onOpen, diagnosisFilter, onClearDiagnosisFilter, preset, onPresetDone }: {
  onOpen: (sessionId: string, opts?: { start?: boolean }) => void;
  diagnosisFilter: string | null;
  onClearDiagnosisFilter: () => void;
  preset?: { patientId: string; diagnosisId: string } | null;
  onPresetDone?: () => void;
}) {
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const canManage = hasPermission(user, PERMS.clinicalManage);

  const [status, setStatus] = useUrlState("ss_status", "all");
  const [therapistId, setTherapistId] = useUrlState("ss_therapist", "all");
  const [from, setFrom] = useUrlState("ss_from", "");
  const [to, setTo] = useUrlState("ss_to", "");
  const [search, setSearch] = useUrlState("ss_q", "");
  const [page, setPage] = useUrlState("ss_page", 1);
  const [pageSize, setPageSize] = useUrlState("ss_size", 10);
  const [createOpen, setCreateOpen] = useState(false);

  const therapistsQuery = useTherapists();

  const params = new URLSearchParams();
  params.set("group", "diagnosis");
  params.set("page", String(page));
  params.set("pageSize", String(pageSize));
  if (status !== "all") params.set("status", status);
  if (therapistId !== "all") params.set("therapistId", therapistId);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  if (diagnosisFilter) params.set("diagnosisId", diagnosisFilter);

  const listQuery = useQuery({
    queryKey: ["sessions", status, therapistId, from, to, diagnosisFilter, page, pageSize],
    queryFn: () => apiFetch<SessionsListResponse>(`/api/sessions?${params.toString()}`),
    placeholderData: (prev) => prev,
  });

  const items = useMemo(() => {
    const raw = listQuery.data?.items ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return raw;
    return raw.filter((s) => {
      const p = s.patient;
      return `${p.firstName} ${p.lastName} ${p.patientCode}`.toLowerCase().includes(q);
    });
  }, [listQuery.data, search]);

  const stats = listQuery.data?.stats;

  return (
    <div>
      <PageHeader
        title="Therapy Sessions"
        description="Document delivered treatments, track progress-review counters and package deductions."
        icon="Activity"
      />

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Completed (filtered range)" value={stats?.completed ?? 0} icon="CheckCircle2" tone="emerald" loading={!listQuery.data} />
        <StatCard label="Planned / active" value={stats?.planned ?? 0} icon="CalendarClock" tone="sky" loading={!listQuery.data} />
        <StatCard label="Today" value={stats?.today ?? 0} icon="Clock" tone="teal" loading={!listQuery.data} hint="Excludes cancellations & no-shows" />
      </div>

      {diagnosisFilter ? (
        <div className="mb-3 flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">Filtered by diagnosis</span>
          <Badge variant="outline" className="gap-1 bg-navy-50 text-navy-800">
            <AtomIcon name="Layers" className="h-3 w-3" /> {diagnosisFilter.slice(0, 10)}…
          </Badge>
          <Button variant="ghost" size="sm" onClick={onClearDiagnosisFilter}>
            <AtomIcon name="X" className="h-3.5 w-3.5" /> Clear
          </Button>
        </div>
      ) : null}

      <div className="mb-1.5">
        <DataToolbar
          search={{ value: search, onChange: (v) => { setSearch(v); setPage(1); }, placeholder: "Search patient name / code…" }}
          onRefresh={() => qc.invalidateQueries({ queryKey: ["sessions"] })}
          refreshing={listQuery.isFetching}
          filters={
            <>
              <Select value={status} onValueChange={(v) => { setStatus(v); setPage(1); }}>
                <SelectTrigger className="w-37.5"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  {["IN_PROGRESS", "COMPLETED", "ON_HOLD", "AWAITING_MEDICAL", "DISCHARGED", "DISCONTINUED"].map((s) => (
                    <SelectItem key={s} value={s}>{s === "AWAITING_MEDICAL" ? "Awaiting results" : labelize(s)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={therapistId} onValueChange={(v) => { setTherapistId(v); setPage(1); }}>
                <SelectTrigger className="w-42.5"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All therapists</SelectItem>
                  {(therapistsQuery.data ?? []).map((t) => (
                    <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <div className="flex items-center gap-1.5">
                <Input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className="w-35" aria-label="From date" />
                <span className="text-xs text-muted-foreground">→</span>
                <Input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className="w-35" aria-label="To date" />
              </div>
            </>
          }
        >
          {canManage ? (
            <Button onClick={() => setCreateOpen(true)}>
              <AtomIcon name="Plus" className="h-4 w-4" /> New session
            </Button>
          ) : null}
        </DataToolbar>
      </div>
      {listQuery.isError ? (
        <div className="rounded-lg border bg-card p-4">
          <EmptyState
            icon="AlertTriangle"
            title="Could not load sessions"
            description={(listQuery.error as Error)?.message || "Please try again."}
            action={<Button variant="outline" onClick={() => qc.invalidateQueries({ queryKey: ["sessions"] })}>Retry</Button>}
          />
        </div>
      ) : (
        <DataTable
          rows={items}
          rowKey={(s: SessionListItem) => s.id}
          loading={listQuery.isLoading}
          loadingRows={5}
          minWidth="min-w-200"
          onRowClick={(s) => onOpen(s.id)}
          empty={
            <EmptyState
              icon="Activity"
              title="No treatments found"
              description="Treatments and session-only clients appear here once they have a session. Adjust the filters to widen your search."
              action={canManage ? <Button variant="outline" onClick={() => setCreateOpen(true)}>Create a session</Button> : undefined}
            />
          }
          pagination={{ page: listQuery.data?.page ?? page, pageSize, total: listQuery.data?.total ?? 0, onPageChange: setPage, onPageSizeChange: (size) => { setPageSize(size); setPage(1); } }}
          columns={[
            {
              id: "patient", header: "Patient",
              cell: (s) => (
                <>
                  <p className="text-sm font-medium">{s.patient.firstName} {s.patient.lastName}</p>
                  <p className="font-mono text-xs text-muted-foreground">{s.patient.patientCode}</p>
                  <InPatientBadge stay={s.patient.admissions?.[0]} className="mt-1" />
                </>
              ),
            },
            {
              id: "diagnosis", header: "Diagnosis", hideBelow: "md", className: "max-w-55",
              cell: (s) => s.diagnosis
                ? <p className="truncate text-sm" title={s.diagnosis.title}>{s.diagnosis.title}</p>
                : <Badge variant="outline" title={s.patient.clientNote ?? undefined}>Session only</Badge>,
            },
            { id: "sessions", header: "Sessions", cell: (s) => (
              <span className="whitespace-nowrap text-sm">{s.completedCount ?? 0}{s.expectedTotal ? <span className="text-muted-foreground"> of {s.expectedTotal}</span> : null} completed</span>
            ) },
            {
              id: "when", header: "Current / last session",
              cell: (s) => (
                <>
                  <p className="text-sm font-medium">{formatDate(s.date)}</p>
                  <p className="text-xs text-muted-foreground">{minutesToTime(s.timeMin)}</p>
                </>
              ),
            },
            { id: "review", header: "Review progress", hideBelow: "xl", cell: (s) => s.diagnosis ? <ReviewProgress since={s.diagnosis.sessionsSinceReview} threshold={s.diagnosis.reviewThreshold} due={s.diagnosis.reviewDue} /> : <span className="text-muted-foreground">—</span> },
            { id: "status", header: "Treatment", cell: (s) => <StatusBadge status={s.treatmentStatus} /> },
            { id: "payment", header: "Payment", className: "whitespace-nowrap", cell: (s) => <PaymentBadge payment={s.payment} /> },
            {
              id: "actions", header: "Actions", align: "right",
              cell: (s) => {
                const active = s.treatmentStatus === "IN_PROGRESS" && (s.status === "PLANNED" || s.status === "IN_PROGRESS");
                // a planned session opens with the start pop-up already showing
                const planned = active && s.status === "PLANNED";
                return (
                  <Button size="sm" variant="outline" onClick={(e) => { e.stopPropagation(); onOpen(s.id, planned ? { start: true } : undefined); }}>
                    <AtomIcon name={planned ? "Play" : active ? "PenLine" : "Eye"} className="h-3.5 w-3.5" />
                    {planned ? "Start" : active ? "Continue" : "View"}
                  </Button>
                );
              },
            },
          ]}
        />
      )}

      <NewSessionDialog
        open={createOpen || (!!preset && canManage)}
        preset={preset}
        onOpenChange={(v) => { setCreateOpen(v); if (!v) onPresetDone?.(); }}
        onCreated={onOpen}
      />
    </div>
  );
}
