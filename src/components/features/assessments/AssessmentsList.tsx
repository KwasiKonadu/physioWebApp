"use client";
// The assessment to-do list: patients awaiting assessment and unfinished drafts, longest waiting first.
// Completed assessments leave this list — they are opened from the Diagnoses tab or the patient's Care tab.

import { PaymentBadge } from "@/components/molecules/payment-badge";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatCard } from "@/components/molecules/stat-card";
import { DataTable } from "@/components/molecules/data-table";
import { DataToolbar } from "@/components/molecules/data-toolbar";
import { EmptyState } from "@/components/molecules/empty-state";
import { AtomIcon } from "@/components/atoms/icon";
import { formatDate, fullName, relativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import * as API from "./assessments-api";
import type { AssessmentFormTarget } from "./AssessmentForm";
import { useUrlState } from "@/hooks/use-url-state";

export function AssessmentsList({ canManage, onOpen }: {
  canManage: boolean;
  onOpen: (t: AssessmentFormTarget) => void;
}) {
  const [search, setSearch] = useUrlState("as_q", "");
  const dq = API.useDebounced(search, 300);
  const [stage, setStage] = useUrlState("as_stage", "all", ["all", "AWAITING", "DRAFT"]);
  const [page, setPage] = useUrlState("as_page", 1);
  const [pageSize, setPageSize] = useUrlState("as_size", 10);

  const listQ = useQuery({
    queryKey: ["assessments", "pending", { dq, stage, page, pageSize }],
    placeholderData: keepPreviousData,
    // newly registered patients must show up as soon as this page is opened
    refetchOnMount: "always",
    queryFn: () => API.fetchPendingAssessments({
      search: dq || undefined,
      stage: stage === "all" ? undefined : stage,
      page,
      pageSize,
    }),
  });

  const items = listQ.data?.items || [];
  const total = listQ.data?.total || 0;
  const stats = listQ.data?.stats;
  const hasFilters = !!(dq || stage !== "all");
  const showStage = (s: string) => { setStage(s); setPage(1); };

  const open = (row: API.PendingAssessment) => {
    if (row.assessmentId) onOpen({ assessmentId: row.assessmentId });
    else if (canManage) onOpen({ patientId: row.patient.id });
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <StatCard label="Awaiting assessment" value={stats?.awaiting ?? "—"} icon="UserRoundCheck" tone="sky" loading={listQ.isLoading} onClick={() => showStage("AWAITING")} />
        <StatCard label="Drafts to complete" value={stats?.drafts ?? "—"} icon="ClipboardPen" tone="amber" loading={listQ.isLoading} onClick={() => showStage("DRAFT")} />
      </div>

      <div className="mb-1.5">
        <DataToolbar
          search={{ value: search, onChange: (v) => { setSearch(v); setPage(1); }, placeholder: "Search patient, code, complaint…" }}
          filters={(
            <Select value={stage} onValueChange={showStage}>
              <SelectTrigger className="h-9 w-48"><SelectValue placeholder="Stage" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All pending</SelectItem>
                <SelectItem value="AWAITING">Awaiting assessment</SelectItem>
                <SelectItem value="DRAFT">Drafts</SelectItem>
              </SelectContent>
            </Select>
          )}
          onRefresh={() => listQ.refetch()}
          refreshing={listQ.isFetching}
        >
          {canManage ? (
            <Button onClick={() => onOpen({})}><AtomIcon name="Plus" className="h-4 w-4" />New assessment</Button>
          ) : null}
        </DataToolbar>
      </div>
      <DataTable
        rows={items}
        rowKey={(r) => r.assessmentId ?? r.patient.id}
        loading={listQ.isLoading}
        minWidth="min-w-200"
        onRowClick={open}
        empty={
          <EmptyState
            icon="ClipboardList"
            title={hasFilters ? "Nothing matches your filters" : "No assessments pending"}
            description={hasFilters ? "Try adjusting the search or stage filter." : "Newly registered patients appear here. Completed assessments are under the Diagnoses tab."}
            action={hasFilters ? <Button variant="outline" onClick={() => { setSearch(""); showStage("all"); }}>Clear filters</Button> : undefined}
          />
        }
        pagination={{ page, pageSize, total, onPageChange: setPage, onPageSizeChange: (s) => { setPageSize(s); setPage(1); } }}
        columns={[
          {
            id: "patient", header: "Patient", className: "whitespace-nowrap",
            cell: (r) => (
              <>
                <p className="text-sm font-medium">{fullName(r.patient) || "—"}</p>
                <p className="text-xs text-muted-foreground">{r.patient.patientCode || ""}</p>
              </>
            ),
          },
          {
            id: "stage", header: "Stage", className: "whitespace-nowrap",
            cell: (r) => (
              <Badge variant="outline" className={cn(r.stage === "DRAFT" ? "border-amber-200 bg-amber-50 text-amber-700" : "border-sky-200 bg-sky-50 text-sky-700")}>
                {r.stage === "AWAITING" ? "Awaiting assessment" : r.correction ? "Correction draft" : r.awaitingMedical ? "Awaiting medical assessment" : "Draft"}
              </Badge>
            ),
          },
          {
            id: "since", header: "Since", className: "whitespace-nowrap",
            cell: (r) => (
              <>
                <p className="text-xs">{r.stage === "AWAITING" ? "Registered" : "Started"} {formatDate(r.since)}</p>
                <p className="text-xs text-muted-foreground">{relativeTime(r.since)}</p>
              </>
            ),
          },
          { id: "payment", header: "Payment", className: "whitespace-nowrap", cell: (r) => <PaymentBadge payment={r.payment} /> },
          { id: "therapist", header: "Therapist", className: "whitespace-nowrap", cell: (r) => <span className="text-xs text-muted-foreground">{r.therapistName || "—"}</span> },
          { id: "complaint", header: "Complaint", className: "max-w-64", cell: (r) => <p className="truncate text-xs text-muted-foreground">{r.complaint || "—"}</p> },
          {
            id: "actions", header: "", align: "right",
            cell: (r) =>
              r.stage === "DRAFT" ? (
                <Button variant="outline" size="sm" onClick={(e) => { e.stopPropagation(); open(r); }}>
                  <AtomIcon name={canManage ? "Play" : "Eye"} className="h-3.5 w-3.5" />{canManage ? "Continue" : "Open"}
                </Button>
              ) : canManage ? (
                <Button size="sm" onClick={(e) => { e.stopPropagation(); open(r); }}>
                  <AtomIcon name="ClipboardPlus" className="h-3.5 w-3.5" />Assess
                </Button>
              ) : null,
          },
        ]}
      />
    </div>
  );
}
