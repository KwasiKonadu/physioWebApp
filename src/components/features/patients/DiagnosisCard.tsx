"use client";
// ============ Diagnosis card: progress, hold/resume/discontinue actions, cross-module nav ============
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { formatDate, fullName } from "@/lib/format";
import { PERMS, labelize } from "@/lib/constants";
import { hasPermission, useAuthStore, useUIStore } from "@/stores/app-store";
import { StatusBadge } from "@/components/atoms/status-badge";
import { AtomIcon } from "@/components/atoms/icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import type { DiagnosisDto } from "./hooks";
import { Field } from "@/components/molecules/field";

const OPEN_STATUSES = ["AWAITING_PLAN", "ACTIVE_TREATMENT", "ON_HOLD", "UNDER_REVIEW"];

interface Props {
  diagnosis: DiagnosisDto;
  patientId: string;
  onChanged: () => void;
}

export default function DiagnosisCard({ diagnosis, patientId, onChanged }: Props) {
  const user = useAuthStore((s) => s.user);
  const navigate = useUIStore((s) => s.navigate);
  const canManage = hasPermission(user, PERMS.clinicalManage);

  const [holdOpen, setHoldOpen] = useState(false);
  const [holdReason, setHoldReason] = useState("");
  const [holdNotes, setHoldNotes] = useState("");
  const [discontinueOpen, setDiscontinueOpen] = useState(false);
  const [discontinueReason, setDiscontinueReason] = useState("");

  const patch = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiFetch<DiagnosisDto>(`/api/diagnoses/${diagnosis.id}/status`, { method: "PATCH", json: body }),
    onSuccess: (_data, variables) => {
      const action = (variables as { action?: string }).action;
      if (action === "place_on_hold") toast.success("Diagnosis placed on hold");
      else if (action === "resume") toast.success("Diagnosis resumed");
      else if (action === "discontinue") toast.success("Diagnosis discontinued");
      else toast.success("Diagnosis updated");
      onChanged();
    },
    onError: (e: Error) => toast.error("Update failed", { description: e.message }),
  });

  const isOpen = OPEN_STATUSES.includes(diagnosis.status);
  const reviewPct = Math.min(100, Math.round(((diagnosis.sessionsSinceReview || 0) / (diagnosis.reviewThreshold || 15)) * 100));
  const therapistName = diagnosis.therapist ? fullName({ firstName: diagnosis.therapist.firstName, lastName: diagnosis.therapist.lastName }) : null;

  return (
    <div className="rounded-lg border bg-card p-4 transition-shadow hover:border-navy-300">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-sm font-semibold">{diagnosis.title}</h3>
            {diagnosis.provisional ? <Badge variant="outline" className="border-sky-200 bg-sky-50 text-sky-700">Provisional</Badge> : null}
            <StatusBadge status={diagnosis.status} />
            {diagnosis.reviewDue && isOpen ? (
              <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-700">Review due</Badge>
            ) : null}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {[labelize(diagnosis.category), diagnosis.bodyPart, diagnosis.affectedSide ? labelize(diagnosis.affectedSide) : "", diagnosis.severity ? labelize(diagnosis.severity) : ""].filter(Boolean).join(" · ")}
            {" · "}Diagnosed {formatDate(diagnosis.diagnosisDate)}
            {diagnosis.closedDate ? ` · Closed ${formatDate(diagnosis.closedDate)}` : ""}
            {therapistName ? ` · ${therapistName}` : " · No therapist assigned"}
            {diagnosis._count ? ` · ${diagnosis._count.sessions} sessions` : ""}
          </p>
        </div>

        {canManage ? (
          <div className="flex flex-wrap items-center gap-2">
            {diagnosis.status === "ON_HOLD" ? (
              <Button size="sm" variant="outline" disabled={patch.isPending} onClick={() => patch.mutate({ action: "resume" })}>
                <AtomIcon name="Play" className="mr-1.5 h-3.5 w-3.5" /> Resume
              </Button>
            ) : null}
            {isOpen && diagnosis.status !== "ON_HOLD" ? (
              <Button size="sm" variant="outline" onClick={() => { setHoldReason(""); setHoldNotes(""); setHoldOpen(true); }}>
                <AtomIcon name="Pause" className="mr-1.5 h-3.5 w-3.5" /> Place on hold
              </Button>
            ) : null}
            {isOpen ? (
              <Button size="sm" variant="ghost" className="text-destructive hover:bg-rose-50 hover:text-destructive" onClick={() => { setDiscontinueReason(""); setDiscontinueOpen(true); }}>
                <AtomIcon name="XCircle" className="mr-1.5 h-3.5 w-3.5" /> Discontinue
              </Button>
            ) : null}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="ghost" aria-label="Open in clinical module">
                  <AtomIcon name="ExternalLink" className="h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>Open in clinical module</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate("assessments", { diagnosisId: diagnosis.id, patientId })}>
                  <AtomIcon name="ClipboardList" className="mr-2 h-4 w-4" /> Assessments
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("treatment-plans", { diagnosisId: diagnosis.id, patientId })}>
                  <AtomIcon name="Map" className="mr-2 h-4 w-4" /> Treatment plans
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("therapy-sessions", { diagnosisId: diagnosis.id, patientId })}>
                  <AtomIcon name="Activity" className="mr-2 h-4 w-4" /> Therapy sessions
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("progress-reviews", { diagnosisId: diagnosis.id, patientId })}>
                  <AtomIcon name="TrendingUp" className="mr-2 h-4 w-4" /> Progress reviews
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
      </div>

      {/* review progress */}
      <div className="mt-3">
        <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
          <span>
            {diagnosis.sessionsSinceReview}/{diagnosis.reviewThreshold} sessions since last review
            {" · "}
            {diagnosis.totalCompletedSessions} completed in total
          </span>
          <span>{reviewPct}%</span>
        </div>
        <Progress value={reviewPct} className="h-1.5" />
      </div>

      {/* hold history */}
      {diagnosis.holdHistory.length > 0 ? (
        <div className="mt-3 rounded-lg bg-muted/40 px-3 py-2">
          <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <AtomIcon name="PauseCircle" className="h-3.5 w-3.5" /> Hold history
          </p>
          <ul className="space-y-1">
            {diagnosis.holdHistory.map((h, i) => (
              <li key={i} className="text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{formatDate(h.date)}</span> — {h.reason}
                {h.notes ? ` · ${h.notes}` : ""}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {diagnosis.notes ? (
        <p className="mt-3 text-xs text-muted-foreground"><span className="font-medium">Notes:</span> {diagnosis.notes}</p>
      ) : null}

      {/* hold dialog */}
      <Dialog open={holdOpen} onOpenChange={setHoldOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Place diagnosis on hold</DialogTitle>
            <DialogDescription>
              Pause treatment for this diagnosis — e.g. patient travelling, awaiting surgery. The reason is recorded in the hold history.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Field label="Reason" required>
              <Textarea value={holdReason} onChange={(e) => setHoldReason(e.target.value)} rows={3} placeholder="Why is treatment on hold?" />
            </Field>
            <Field label="Notes">
              <Input value={holdNotes} onChange={(e) => setHoldNotes(e.target.value)} placeholder="Optional, e.g. expected return date" />
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setHoldOpen(false)}>Cancel</Button>
            <Button
              disabled={!holdReason.trim() || patch.isPending}
              onClick={() => patch.mutate({ action: "place_on_hold", reason: holdReason.trim(), notes: holdNotes.trim() || undefined })}
            >
              Place on hold
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* discontinue confirm */}
      <AlertDialog open={discontinueOpen} onOpenChange={setDiscontinueOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discontinue diagnosis?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently closes the diagnosis as discontinued. Discharged and discontinued diagnoses cannot be reopened.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Field label="Reason" required>
            <Input value={discontinueReason} onChange={(e) => setDiscontinueReason(e.target.value)} placeholder="e.g. Patient relocated, declined treatment" />
          </Field>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 text-white hover:bg-rose-700"
              disabled={!discontinueReason.trim() || patch.isPending}
              onClick={(e) => {
                e.preventDefault();
                patch.mutate({ action: "discontinue", reason: discontinueReason.trim() }, { onSuccess: () => setDiscontinueOpen(false) });
              }}
            >
              Discontinue diagnosis
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
