"use client";
// FEATURE: diagnosis picker dialog — shared by progress reviews (early review) and discharges
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import { fullName } from "@/lib/format";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { AtomIcon } from "@/components/atoms/icon";
import { StatusBadge } from "@/components/atoms/status-badge";
import { EmptyState } from "@/components/molecules/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import type { PickerDiagnosis } from "./types";

interface DiagnosisPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  endpoint: "/api/reviews/diagnoses" | "/api/discharges/diagnoses";
  title: string;
  description?: string;
  preselectedDiagnosisId?: string | null;
  onPicked: (diagnosis: PickerDiagnosis) => void;
}

export function DiagnosisPickerDialog({ open, onOpenChange, endpoint, title, description, preselectedDiagnosisId, onPicked }: DiagnosisPickerDialogProps) {
  const [q, setQ] = useState("");

  const handleOpenChange = (o: boolean) => {
    if (!o) setQ("");
    onOpenChange(o);
  };

  // debounce typing so we search once the user pauses
  const [dq, setDq] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  // Nothing is listed until something is searched — except when opened for one specific diagnosis.
  const searching = dq.length > 0;
  const query = useQuery({
    queryKey: ["picker-diagnoses", endpoint, dq, preselectedDiagnosisId, open],
    queryFn: () => {
      const params = new URLSearchParams();
      if (dq) params.set("q", dq);
      else if (preselectedDiagnosisId) params.set("diagnosisId", preselectedDiagnosisId);
      return apiFetch<{ items: PickerDiagnosis[] }>(`${endpoint}?${params.toString()}`);
    },
    enabled: open && (searching || !!preselectedDiagnosisId),
  });

  const items = searching || preselectedDiagnosisId ? query.data?.items || [] : [];

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description ? <DialogDescription>{description}</DialogDescription> : null}
        </DialogHeader>
        <div className="relative">
          <AtomIcon name="Search" className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search patient name, code or diagnosis…" className="pl-8" />
        </div>
        <div className="custom-scrollbar max-h-80 space-y-2 overflow-y-auto">
          {!searching && !preselectedDiagnosisId ? (
            <p className="px-1 py-6 text-center text-sm text-muted-foreground">Start typing a patient name, code or diagnosis to find an open diagnosis.</p>
          ) : query.isLoading || (searching && query.isFetching && !query.data) ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full" />)}
            </div>
          ) : items.length === 0 ? (
            <EmptyState icon="FolderOpen" title="No open diagnoses found" description="Try a different search term." />
          ) : (
            items.map((ep) => (
              <button
                key={ep.id}
                type="button"
                onClick={() => { onOpenChange(false); onPicked(ep); }}
                className="w-full rounded-lg border p-3 text-left transition-colors hover:border-navy-600 hover:bg-navy-50/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-foreground">{fullName(ep.patient)}</p>
                  <StatusBadge status={ep.status} />
                </div>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {ep.patient.patientCode} · {ep.title}
                </p>
                <div className="mt-1.5 flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1"><AtomIcon name="Activity" className="h-3 w-3" />{ep.totalCompletedSessions} sessions</span>
                  <span className="inline-flex items-center gap-1"><AtomIcon name="TrendingUp" className="h-3 w-3" />{ep.sessionsSinceReview}/{ep.reviewThreshold} since review</span>
                  {ep.therapist ? <span>{ep.therapist.firstName} {ep.therapist.lastName}</span> : null}
                </div>
              </button>
            ))
          )}
        </div>
        <div className="flex justify-end">
          <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
