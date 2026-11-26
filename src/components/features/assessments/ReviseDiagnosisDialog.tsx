"use client";
// Revise-diagnosis dialog (edits in place, keeping the previous version in the change history),
// then offers to revise the treatment plan that goes with the diagnosis.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { plansApi } from "../treatment-plans/plan-api";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DIAGNOSIS_CATEGORIES, SEVERITIES, SIDES, BODY_PARTS, labelize } from "@/lib/constants";
import * as API from "./assessments-api";
import { Field } from "./DiagnosisShared";

// ===================== revise dialog =====================
export function ReviseDiagnosisDialog({ item, onClose, onSaved }: {
  item: API.DiagnosisListItem | null; onClose: () => void; onSaved: () => void;
}) {
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("");
  const [bodyPart, setBodyPart] = useState("");
  const [affectedSide, setAffectedSide] = useState("");
  const [severity, setSeverity] = useState("");
  const [explanation, setExplanation] = useState("");
  const [provisional, setProvisional] = useState(false);
  const [justification, setJustification] = useState("");

  // prefill whenever a new item is targeted
  const [lastId, setLastId] = useState<string | null>(null);
  if (!item && lastId) setLastId(null);
  if (item && item.id !== lastId) {
    setLastId(item.id);
    setTitle(item.title);
    setCategory(item.category);
    setBodyPart(item.bodyPart || "_none");
    setAffectedSide(item.affectedSide || "_none");
    setSeverity(item.severity || "_none");
    setExplanation(item.explanation || "");
    setProvisional(item.provisional);
    setJustification("");
  }

  const router = useRouter();
  const [followUp, setFollowUp] = useState<{ planId: string; version: number; title: string } | null>(null);

  const reviseQ = useMutation({
    mutationFn: () => API.updateDiagnosis(item!.id, {
      action: "revise",
      title: title.trim(),
      category,
      bodyPart: bodyPart === "_none" ? null : bodyPart,
      affectedSide: affectedSide === "_none" ? null : affectedSide,
      severity: severity === "_none" ? null : severity,
      explanation: explanation.trim() || null,
      provisional,
      justification: justification.trim(),
    }),
    onSuccess: async (data) => {
      toast.success("Diagnosis revised", { description: `${item?.title} → ${data.title}. The previous version is kept in the change history.` });
      const diagnosisId = item!.id;
      onSaved();
      onClose();
      // the revision is already saved — if the plan lookup fails we simply don't prompt
      try {
        const plans = await plansApi.list({ diagnosisId, status: "ACTIVE", pageSize: 1 });
        if (plans.items[0]) setFollowUp({ planId: plans.items[0].id, version: plans.items[0].version, title: data.title });
      } catch { /* no prompt */ }
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Failed to revise diagnosis"),
  });

  const submit = () => {
    if (title.trim().length < 2) return toast.error("Enter the revised diagnosis title");
    if (!category) return toast.error("Select a category");
    if (justification.trim().length < 3) return toast.error("A justification is required to revise a diagnosis");
    reviseQ.mutate();
  };

  return (
    <>
    <AlertDialog open={!!followUp} onOpenChange={(v) => { if (!v) setFollowUp(null); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Revise the treatment plan too?</AlertDialogTitle>
          <AlertDialogDescription>
            “{followUp?.title}” has an active treatment plan (v{followUp?.version}). Keep it as it is, or create a new version that matches the revised diagnosis.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep current plan</AlertDialogCancel>
          <AlertDialogAction onClick={() => router.push(`/treatment-plans/${followUp!.planId}/revise`)}>Revise plan</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    <Dialog open={!!item} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto custom-scrollbar sm:max-w-lg">
        {item ? (
          <>
            <DialogHeader>
              <DialogTitle>Revise diagnosis</DialogTitle>
              <DialogDescription>
                “{item.title}” is updated with these changes. The previous version is kept in the change history.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <Field label="Diagnosis title">
                <Input value={title} onChange={(e) => setTitle(e.target.value)} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Category">
                  <Select value={category || undefined} onValueChange={setCategory}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{DIAGNOSIS_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{labelize(c)}</SelectItem>)}</SelectContent>
                  </Select>
                </Field>
                <Field label="Body part">
                  <Select value={bodyPart || undefined} onValueChange={setBodyPart}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="_none">Not specified</SelectItem>
                      {[...BODY_PARTS].map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Affected side">
                  <Select value={affectedSide || undefined} onValueChange={setAffectedSide}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="_none">Not specified</SelectItem>
                      {SIDES.map((s) => <SelectItem key={s} value={s}>{labelize(s)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Severity">
                  <Select value={severity || undefined} onValueChange={setSeverity}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="_none">Not specified</SelectItem>
                      {SEVERITIES.map((s) => <SelectItem key={s} value={s}>{labelize(s)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
              <Field label="Clinical explanation">
                <Textarea rows={3} value={explanation} onChange={(e) => setExplanation(e.target.value)} />
              </Field>
              <div className="flex items-center justify-between rounded-lg border bg-muted/20 px-3 py-2.5">
                <div>
                  <Label className="text-sm">Provisional</Label>
                  <p className="text-xs text-muted-foreground">Pending confirmation</p>
                </div>
                <Switch checked={provisional} onCheckedChange={setProvisional} />
              </div>
              <Field label="Justification (required)" hint="Recorded in the diagnosis change history">
                <Textarea rows={3} value={justification} onChange={(e) => setJustification(e.target.value)} placeholder="e.g. MRI confirms L4-L5 left paracentral disc extrusion — refining diagnosis" />
              </Field>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>Cancel</Button>
              <Button disabled={reviseQ.isPending} onClick={submit}>{reviseQ.isPending ? "Revising…" : "Save revision"}</Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
    </>
  );
}
