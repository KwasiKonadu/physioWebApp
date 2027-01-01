"use client";
// Pausing treatment for further investigation, and resuming it once the result is in.

import { InvestigationDialog } from "../investigations/InvestigationDialog";
import { useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { formatDate } from "@/lib/format";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AtomIcon } from "@/components/atoms/icon";

interface Entry { date: string; reason: string; medical?: boolean; receivedAt?: string; result?: string }

function lastRequest(raw: string): Entry | undefined {
  try {
    return (JSON.parse(raw || "[]") as Entry[]).filter((e) => e.medical).pop();
  } catch {
    return undefined;
  }
}

export function MedicalHold({ diagnosisId, sessionId, awaiting, history, canManage, actionsEl }: {
  diagnosisId: string; sessionId: string; awaiting: boolean; history: string; canManage: boolean;
  /** where the session's action buttons are; the request button joins them */
  actionsEl: HTMLElement | null;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const request = lastRequest(history);

  const save = useMutation({
    mutationFn: (reason?: string) => apiFetch(`/api/diagnoses/${diagnosisId}/status`, {
      method: "PATCH",
      json: awaiting ? { action: "receive_medical", notes: text.trim() } : { action: "request_medical", reason },
    }),
    onSuccess: () => {
      toast.success(awaiting ? "Results recorded. Treatment can continue." : "Treatment paused until the results are received");
      setOpen(false);
      setText("");
      for (const key of [["session", sessionId], ["sessions"], ["patients"]]) void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e: Error) => toast.error("Could not save", { description: e.message }),
  });

  // ordered first in the row, so Start / Complete session stays last
  const requestButton = !awaiting && canManage ? (
    <Button size="sm" variant="outline" className="order-first" onClick={() => setOpen(true)}>
      <AtomIcon name="FileSearch" className="h-4 w-4" />Request further investigation
    </Button>
  ) : null;

  return (
    <>
      {requestButton && actionsEl ? createPortal(requestButton, actionsEl) : null}
      {awaiting ? (
        <Alert className="border-amber-300 bg-amber-50 text-amber-800">
          <AtomIcon name="Clock" className="h-4 w-4" />
          <AlertTitle>Awaiting further investigation</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Sessions can&apos;t be started or completed until it is received.
              {request ? ` Requested ${formatDate(request.date)}: ${request.reason}` : ""}
            </span>
            {canManage ? (
              <Button size="sm" variant="outline" className="border-amber-300 bg-white" onClick={() => setOpen(true)}>Record the result</Button>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : request?.receivedAt ? (
        <p className="text-xs text-muted-foreground">Results received {formatDate(request.receivedAt)}: {request.result}</p>
      ) : null}

      {open && !awaiting ? (
        <InvestigationDialog
          description="Sessions for this case are paused until the results are recorded."
          pending={save.isPending} onClose={() => setOpen(false)}
          onSave={(items, notes) => save.mutate([items.join(", "), notes].filter(Boolean).join(" — ").slice(0, 500))}
        />
      ) : null}
      <Dialog open={open && awaiting} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Record the results</DialogTitle>
            <DialogDescription>Saving this resumes treatment.</DialogDescription>
          </DialogHeader>
          <Textarea
            rows={4} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)}
            aria-label="Findings" placeholder="Findings, imaging or test results, and anything to avoid"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={!text.trim() || save.isPending} onClick={() => save.mutate(undefined)}>{save.isPending ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
