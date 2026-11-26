"use client";
// FEATURE: progress reviews module — due-now dashboard, review history table, early review initiation.
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { formatDate, fullName } from "@/lib/format";
import { PERMS, REVIEW_STATUSES, labelize } from "@/lib/constants";
import { useAuthStore, hasPermission, useUIStore } from "@/stores/app-store";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageHeader } from "@/components/molecules/page-header";
import { SectionCard } from "@/components/molecules/section-card";
import { StatCard } from "@/components/molecules/stat-card";
import { DataTable } from "@/components/molecules/data-table";
import { DataToolbar } from "@/components/molecules/data-toolbar";
import { EmptyState } from "@/components/molecules/empty-state";
import { StatusBadge } from "@/components/atoms/status-badge";
import { AtomIcon } from "@/components/atoms/icon";
import { DiagnosisPickerDialog } from "./DiagnosisPickerDialog";
import { DECISION_TONE } from "./types";
import type { PickerDiagnosis, ReviewsListResponse } from "./types";
import { useUrlState } from "@/hooks/use-url-state";

export default function ProgressReviewsPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const navOpts = useUIStore((s) => s.navOpts);
  const clearOpts = useUIStore((s) => s.clearOpts);
  const canManage = hasPermission(user, PERMS.clinicalManage);

  const [page, setPage] = useUrlState("rv_page", 1);
  const [pageSize] = useState(10);
  const [statusFilter, setStatusFilter] = useUrlState("rv_status", "ALL");
  const [earlyOpen, setEarlyOpen] = useState(false);
  const [pendingDiagnosis, setPendingDiagnosis] = useState<PickerDiagnosis | null>(null);
  const [earlyReason, setEarlyReason] = useState("");

  const listQuery = useQuery({
    queryKey: ["reviews", page, pageSize, statusFilter],
    placeholderData: keepPreviousData,
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      return apiFetch<ReviewsListResponse>(`/api/reviews?${params.toString()}`);
    },
  });

  const startReview = useMutation({
    mutationFn: (opts: { diagnosisId: string; early?: boolean; reason?: string }) =>
      apiFetch<{ review: { id: string } }>("/api/reviews", {
        method: "POST",
        json: { diagnosisId: opts.diagnosisId, ...(opts.early ? { early: true, reason: opts.reason || undefined } : {}) },
      }),
    onSuccess: (data) => {
      toast.success("Review started — draft created");
      qc.invalidateQueries({ queryKey: ["reviews"] });
      qc.invalidateQueries({ queryKey: ["picker-diagnoses"] });
      router.push(`/progress-reviews/${data.review.id}`);
      setPendingDiagnosis(null);
      setEarlyReason("");
    },
    onError: (err: Error) => toast.error(err.message || "Could not start review"),
  });

  // Cross-module navigation (e.g. dashboard "review due", sessions module) → start a review for that diagnosis
  useEffect(() => {
    if (navOpts?.diagnosisId) {
      const diagnosisId = navOpts.diagnosisId;
      clearOpts();
      startReview.mutate({ diagnosisId });
    }
  }, [navOpts]);

  const data = listQuery.data;
  const stats = data?.stats;
  const dueDiagnoses = data?.dueDiagnoses || [];
  const items = data?.items || [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Progress Reviews"
        description="Structured re-assessment every review cycle — evaluate objectives, compare against baseline and decide the next step"
        icon="TrendingUp"
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Due now" value={stats ? stats.due : "—"} icon="BellRing" tone="amber" loading={listQuery.isLoading} hint="Diagnoses at/over review threshold" />
        <StatCard label="In draft" value={stats ? stats.draft : "—"} icon="FileEdit" tone="sky" loading={listQuery.isLoading} hint="Reviews not yet signed off" />
        <StatCard label="Completed (30 days)" value={stats ? stats.completed : "—"} icon="CheckCircle2" tone="emerald" loading={listQuery.isLoading} hint="Signed reviews in the last 30 days" />
      </div>

      {/* Due now — prominent section */}
      <SectionCard
        title="Due for review"
        icon="BellRing"
        description="Sessions completed since last review vs threshold — start a review to evaluate progress and reset the counter"
        loading={listQuery.isLoading}
      >
        {dueDiagnoses.length === 0 ? (
          <EmptyState icon="CheckCheck" title="No reviews due" description="Diagnoses will appear here when they reach their review threshold (default every 15 sessions)." />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {dueDiagnoses.map((ep) => {
              const pct = Math.min(100, Math.round((ep.sessionsSinceReview / (ep.reviewThreshold || 15)) * 100));
              return (
                <div key={ep.id} className="flex flex-col justify-between rounded-lg border p-4">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">{fullName(ep.patient)}</p>
                        <p className="truncate text-xs text-muted-foreground">{ep.patient.patientCode} · {ep.title}</p>
                      </div>
                      {ep.reviewDue ? <StatusBadge status="DUE" /> : <StatusBadge status={ep.status} />}
                    </div>
                    <div className="mt-3 space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>Sessions since review</span>
                        <span className="font-semibold text-foreground">{ep.sessionsSinceReview}/{ep.reviewThreshold}</span>
                      </div>
                      <Progress value={pct} className="h-2" />
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {ep.totalCompletedSessions} total sessions{ep.therapist ? ` · ${ep.therapist.firstName} ${ep.therapist.lastName}` : ""}
                      {ep.lastReviewDate ? ` · last review ${formatDate(ep.lastReviewDate)}` : " · no review yet"}
                    </p>
                  </div>
                  <div className="mt-3">
                    {ep.draftReviewId ? (
                      <Button variant="outline" size="sm" className="w-full" onClick={() => router.push(`/progress-reviews/${ep.draftReviewId}`)}>
                        <AtomIcon name="FileEdit" className="mr-2 h-4 w-4" />
                        Resume draft review
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        className="w-full"
                        disabled={!canManage || startReview.isPending}
                        onClick={() => startReview.mutate({ diagnosisId: ep.id })}
                      >
                        <AtomIcon name="Play" className="mr-2 h-4 w-4" />
                        Start review
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>

      {/* Review history */}
      <div className="mb-1.5">
        <DataToolbar
          search={undefined}
          filters={
            <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All statuses</SelectItem>
                {REVIEW_STATUSES.map((s) => <SelectItem key={s} value={s}>{labelize(s)}</SelectItem>)}
              </SelectContent>
            </Select>
          }
          onRefresh={() => listQuery.refetch()}
          refreshing={listQuery.isFetching}
        >
          {canManage ? (
            <Button onClick={() => setEarlyOpen(true)}>
              <AtomIcon name="Zap" className="mr-2 h-4 w-4" />
              Early review
            </Button>
          ) : null}
        </DataToolbar>
      </div>
      <DataTable
        rows={items}
        rowKey={(r) => r.id}
        loading={listQuery.isLoading}
        minWidth="min-w-180"
        onRowClick={(r) => router.push(`/progress-reviews/${r.id}`)}
        empty={<EmptyState icon="Inbox" title="No reviews yet" description="Reviews appear here once started — threshold reviews from completed sessions or early reviews." />}
        pagination={{ page: data?.page || page, pageSize: data?.pageSize || pageSize, total: data?.total || 0, onPageChange: setPage }}
        columns={[
          { id: "date", header: "Date", cell: (r) => <span className="font-medium">{formatDate(r.reviewDate)}</span> },
          {
            id: "patient", header: "Patient",
            cell: (r) => (
              <>
                <p className="font-medium">{fullName(r.diagnosis.patient)}</p>
                <p className="text-xs text-muted-foreground">{r.diagnosis.patient.patientCode}</p>
              </>
            ),
          },
          { id: "diagnosis", header: "Diagnosis", className: "max-w-56 truncate", cell: (r) => r.diagnosis.title },
          { id: "trigger", header: "Trigger sessions", align: "right", cell: (r) => <span className="tabular-nums">{r.triggerSessions}</span> },
          { id: "decision", header: "Decision", cell: (r) => (r.decision ? <Badge variant="outline" className={DECISION_TONE[r.decision]}>{labelize(r.decision)}</Badge> : <span className="text-xs text-muted-foreground">—</span>) },
          { id: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
          { id: "therapist", header: "Therapist", cell: (r) => <span className="text-sm text-muted-foreground">{r.diagnosis.therapist ? `${r.diagnosis.therapist.firstName} ${r.diagnosis.therapist.lastName}` : "—"}</span> },
        ]}
      />

      {/* Early review: pick any open diagnosis */}
      <DiagnosisPickerDialog
        open={earlyOpen}
        onOpenChange={setEarlyOpen}
        endpoint="/api/reviews/diagnoses"
        title="Start an early review"
        description="Search any open diagnosis — early reviews do not reset the session threshold requirement, they evaluate progress now."
        onPicked={(ep) => setPendingDiagnosis(ep)}
      />

      {/* Confirm initiation for the picked diagnosis */}
      <Dialog open={!!pendingDiagnosis} onOpenChange={(open) => { if (!open) setPendingDiagnosis(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Initiate early review</DialogTitle>
            <DialogDescription>
              {pendingDiagnosis ? `${fullName(pendingDiagnosis.patient)} (${pendingDiagnosis.patient.patientCode}) · ${pendingDiagnosis.title}` : ""}
            </DialogDescription>
          </DialogHeader>
          {pendingDiagnosis ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <StatusBadge status={pendingDiagnosis.status} />
              <span>{pendingDiagnosis.sessionsSinceReview}/{pendingDiagnosis.reviewThreshold} sessions since review</span>
            </div>
          ) : null}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Reason for early review (optional)</label>
            <Input value={earlyReason} onChange={(e) => setEarlyReason(e.target.value)} placeholder="e.g. Patient reports significant improvement" />
          </div>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setPendingDiagnosis(null)}>Cancel</Button>
            <Button size="sm" disabled={startReview.isPending} onClick={() => pendingDiagnosis && startReview.mutate({ diagnosisId: pendingDiagnosis.id, early: true, reason: earlyReason })}>
              {startReview.isPending ? "Starting…" : "Start review"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
