"use client";
// Pausing treatment for a medical assessment, and resuming it once the result is in.

import { useState } from "react";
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

export function MedicalHold({ diagnosisId, sessionId, awaiting, history, canManage }: {
  diagnosisId: string; sessionId: string; awaiting: boolean; history: string; canManage: boolean;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const request = lastRequest(history);

  const save = useMutation({
    mutationFn: () => apiFetch(`/api/diagnoses/${diagnosisId}/status`, {
      method: "PATCH",
      json: awaiting ? { action: "receive_medical", notes: text.trim() } : { action: "request_medical", reason: text.trim() },
    }),
    onSuccess: () => {
      toast.success(awaiting ? "Medical assessment recorded. Treatment can continue." : "Treatment paused until the medical assessment is received");
      setOpen(false);
      setText("");
      for (const key of [["session", sessionId], ["sessions"], ["patients"]]) void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e: Error) => toast.error("Could not save", { description: e.message }),
  });

  return (
    <>
      {awaiting ? (
        <Alert className="border-amber-300 bg-amber-50 text-amber-800">
          <AtomIcon name="Clock" className="h-4 w-4" />
          <AlertTitle>Awaiting medical assessment</AlertTitle>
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
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            {request?.receivedAt ? `Medical assessment received ${formatDate(request.receivedAt)}: ${request.result}` : ""}
          </p>
          {canManage ? (
            <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
              <AtomIcon name="Clock" className="h-4 w-4" />Request medical assessment
            </Button>
          ) : null}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{awaiting ? "Record the medical assessment" : "Request a medical assessment"}</DialogTitle>
            <DialogDescription>
              {awaiting ? "Saving this resumes treatment." : "Sessions for this case are paused until the result is recorded."}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            rows={4} maxLength={awaiting ? 2000 : 500} value={text} onChange={(e) => setText(e.target.value)}
            aria-label={awaiting ? "Findings" : "Reason"}
            placeholder={awaiting ? "Findings, imaging or test results, and anything to avoid" : "What needs to be checked, and why"}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={!text.trim() || save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
