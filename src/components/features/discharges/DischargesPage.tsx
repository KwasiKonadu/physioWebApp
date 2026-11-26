"use client";
// FEATURE: discharges module — stats, discharge records table, initiation workflow (diagnosis → reason).
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { formatDate, fullName } from "@/lib/format";
import { DISCHARGE_REASONS, PERMS, DISCHARGE_STATUSES, labelize } from "@/lib/constants";
import { useAuthStore, hasPermission, useUIStore } from "@/stores/app-store";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageHeader } from "@/components/molecules/page-header";
import { StatCard } from "@/components/molecules/stat-card";
import { DataTable } from "@/components/molecules/data-table";
import { DataToolbar } from "@/components/molecules/data-toolbar";
import { EmptyState } from "@/components/molecules/empty-state";
import { StatusBadge } from "@/components/atoms/status-badge";
import { AtomIcon } from "@/components/atoms/icon";
import { DiagnosisPickerDialog } from "../progress-reviews/DiagnosisPickerDialog";
import type { DischargesListResponse, PickerDiagnosis } from "../progress-reviews/types";
import { useUrlState } from "@/hooks/use-url-state";

export default function DischargesPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const navOpts = useUIStore((s) => s.navOpts);
  const clearOpts = useUIStore((s) => s.clearOpts);
  const canManage = hasPermission(user, PERMS.clinicalManage);

  const [page, setPage] = useUrlState("dc_page", 1);
  const [pageSize] = useState(10);
  const [statusFilter, setStatusFilter] = useUrlState("dc_status", "ALL");
  const [initiateOpen, setInitiateOpen] = useState(false);
  const [pendingDiagnosis, setPendingDiagnosis] = useState<PickerDiagnosis | null>(null);
  const [reason, setReason] = useState("");

  const listQuery = useQuery({
    queryKey: ["discharges", page, pageSize, statusFilter],
    placeholderData: keepPreviousData,
    queryFn: () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      return apiFetch<DischargesListResponse>(`/api/discharges?${params.toString()}`);
    },
  });

  const initiate = useMutation({
    mutationFn: (opts: { diagnosisId: string; reason: string }) =>
      apiFetch<{ discharge: { id: string } }>("/api/discharges", { method: "POST", json: { diagnosisId: opts.diagnosisId, reason: opts.reason } }),
    onSuccess: (data) => {
      toast.success("Discharge record created");
      qc.invalidateQueries({ queryKey: ["discharges"] });
      qc.invalidateQueries({ queryKey: ["picker-diagnoses"] });
      if (navDiagnosisId) clearOpts();
      router.push(`/discharges/${data.discharge.id}`);
      setPendingDiagnosis(null);
      setReason("");
    },
    onError: (err: Error) => toast.error(err.message || "Could not initiate discharge"),
  });

  // Cross-module navigation (e.g. review decision DISCHARGE) → open the picker preselected to that diagnosis.
  // Derived from the store (no effect/setState): closing the picker clears navOpts.
  const navDiagnosisId = navOpts?.diagnosisId ?? null;
  const pickerOpen = initiateOpen || !!navDiagnosisId;
  const closePicker = (open: boolean) => {
    if (!open) {
      setInitiateOpen(false);
      if (navDiagnosisId) clearOpts();
    } else {
      setInitiateOpen(true);
    }
  };

  const data = listQuery.data;
  const stats = data?.stats;
  const items = data?.items || [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Discharges"
        description="Therapist-led discharge records — final assessment, outcomes, home programme and diagnosis closure"
        icon="LogOut"
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Draft" value={stats ? stats.draft : "—"} icon="FileEdit" tone="sky" loading={listQuery.isLoading} hint="Records being prepared" />
        <StatCard label="Pending sign-off" value={stats ? stats.pending : "—"} icon="PenLine" tone="amber" loading={listQuery.isLoading} hint="Awaiting therapist signature" />
        <StatCard label="Completed" value={stats ? stats.completed : "—"} icon="CheckCircle2" tone="emerald" loading={listQuery.isLoading} hint="Signed — diagnoses closed" />
      </div>

      <div className="mb-1.5">
        <DataToolbar
          filters={
            <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
              <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All statuses</SelectItem>
                {DISCHARGE_STATUSES.map((s) => <SelectItem key={s} value={s}>{labelize(s)}</SelectItem>)}
              </SelectContent>
            </Select>
          }
          onRefresh={() => listQuery.refetch()}
          refreshing={listQuery.isFetching}
        >
          {canManage ? (
            <Button onClick={() => setInitiateOpen(true)}>
              <AtomIcon name="Plus" className="mr-2 h-4 w-4" />
              Initiate discharge
            </Button>
          ) : null}
        </DataToolbar>
      </div>
      <DataTable
        rows={items}
        rowKey={(d) => d.id}
        loading={listQuery.isLoading}
        minWidth="min-w-180"
        onRowClick={(d) => router.push(`/discharges/${d.id}`)}
        empty={
          <EmptyState
            icon="LogOut"
            title="No discharge records"
            description="Initiate a discharge from any open diagnosis — outstanding payments never block the process."
          />
        }
        pagination={{ page: data?.page || page, pageSize: data?.pageSize || pageSize, total: data?.total || 0, onPageChange: setPage }}
        columns={[
          { id: "date", header: "Discharge date", cell: (d) => <span className="font-medium">{formatDate(d.dischargeDate)}</span> },
          {
            id: "patient", header: "Patient",
            cell: (d) => (
              <>
                <p className="font-medium">{fullName(d.patient)}</p>
                <p className="text-xs text-muted-foreground">{d.patient.patientCode}</p>
              </>
            ),
          },
          { id: "diagnosis", header: "Diagnosis", className: "max-w-56 truncate", cell: (d) => d.diagnosis.title },
          { id: "reason", header: "Reason", className: "max-w-56 truncate", cell: (d) => <span className="text-sm text-muted-foreground">{d.reason}</span> },
          { id: "status", header: "Status", cell: (d) => <StatusBadge status={d.status} /> },
          { id: "followup", header: "Follow-up", cell: (d) => <span className="text-sm text-muted-foreground">{d.followUpType ? labelize(d.followUpType) : "—"}</span> },
        ]}
      />

      {/* Initiate: pick an open diagnosis */}
      <DiagnosisPickerDialog
        open={pickerOpen}
        onOpenChange={closePicker}
        endpoint="/api/discharges/diagnoses"
        title="Initiate discharge"
        description="Search any open diagnosis — closed diagnoses cannot be discharged."
        preselectedDiagnosisId={navDiagnosisId}
        onPicked={(ep) => setPendingDiagnosis(ep)}
      />

      {/* Confirm: reason + create */}
      <Dialog open={!!pendingDiagnosis} onOpenChange={(open) => { if (!open) setPendingDiagnosis(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Start discharge record</DialogTitle>
            <DialogDescription>
              {pendingDiagnosis
                ? `${fullName(pendingDiagnosis.patient)} (${pendingDiagnosis.patient.patientCode || "—"}) · ${pendingDiagnosis.title}${pendingDiagnosis.therapist ? ` · therapist ${pendingDiagnosis.therapist.firstName} ${pendingDiagnosis.therapist.lastName}` : ""}`
                : "Selected diagnosis could not be resolved — it may already be closed."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Discharge reason</label>
            <Select value={reason || undefined} onValueChange={setReason}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Select a reason…" /></SelectTrigger>
              <SelectContent>
                {DISCHARGE_REASONS.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <p className="text-xs text-muted-foreground">Outstanding payments do not block discharge — any balance stays visible in billing.</p>
          <DialogFooter>
            <Button variant="ghost" size="sm" onClick={() => setPendingDiagnosis(null)}>Cancel</Button>
            <Button
              size="sm"
              disabled={!reason || initiate.isPending}
              onClick={() => pendingDiagnosis && initiate.mutate({ diagnosisId: pendingDiagnosis.id, reason })}
            >
              {initiate.isPending ? "Creating…" : "Create record"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
