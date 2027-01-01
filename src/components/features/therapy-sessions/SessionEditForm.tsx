"use client";
// Editable session documentation form (vitals, interventions, complete / cancel).

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "next/navigation";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import { toast } from "sonner";
import { PLAN_INTERVENTIONS } from "@/lib/constants";
import { setNavGuard } from "@/stores/app-store";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SectionCard } from "@/components/molecules/section-card";
import { AtomIcon } from "@/components/atoms/icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "@/components/ui/slider";
import { Separator } from "@/components/ui/separator";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { CUSTOM, UNSET, SessionDetail, CompleteResponse, formSchema, FormValues, SessionPlan, buildDefaults, payloadFrom, plannedName } from "./session-form";
import { Field } from "@/components/molecules/field";
import { AreaPainFields } from "./AreaPainFields";
import { SessionVitalsEditor } from "./SessionVitalsEditor";
import { VitalsSummary } from "./VitalsSummary";
import { useTherapists } from "./session-list-shared";
import { celebrate } from "@/components/ui/success-popup";
import { BodyChart } from "../assessments/BodyChart";
import { useBodyHistory } from "../assessments/assessments-api";
import { currentByPart, partsIn } from "@/lib/body-findings";
import { BodyOutline } from "../assessments/BodyOutline";
import { formatDateTime } from "@/lib/format";
import { SidePanel, SidePanelBody, SidePanelFooter } from "@/components/molecules/side-panel";
import { usePatientVitals } from "../vitals/hooks";

// ---- Editable documentation form (remounted per session via key) ----
export function SessionEditForm({ session, plannedInterventions, onBack, onReviewDue, aside, hasAside, leaveRef, actionsEl }: {
  session: SessionDetail;
  plannedInterventions: SessionPlan["interventions"];
  onBack: () => void;
  onReviewDue: () => void;
  aside: React.ReactNode;
  hasAside: boolean;
  leaveRef: React.MutableRefObject<((go: () => void) => boolean) | null>;
  /** slot in the session summary card for the action buttons */
  actionsEl: HTMLElement | null;
}) {
  const qc = useQueryClient();
  const [completeOpen, setCompleteOpen] = useState(false);
  // arriving from the list's "Start" button opens the start panel straight away
  const fromStartButton = useSearchParams().get("start") === "1";
  const [startOpen, setStartOpen] = useState(() => session.status === "PLANNED" && fromStartButton);
  const [vitalsOpen, setVitalsOpen] = useState(false);
  const flushVital = useRef<(() => void) | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [markAs, setMarkAs] = useState("CANCELLED");
  const [leaveOpen, setLeaveOpen] = useState(false);
  const pendingLeave = useRef<(() => void) | null>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: buildDefaults(session, plannedInterventions),
    mode: "onSubmit",
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "interventions" });
  const watchedVitals = useWatch({ control: form.control, name: "vitals" });
  const watchedPain = useWatch({ control: form.control, name: "painLevel" });
  const hasStartVitals = watchedPain !== null || watchedVitals.some((v) => v.phase === "START");
  // readings taken for this session beforehand are shown, not edited
  const triage = usePatientVitals(session.patientId).data?.items.find((i) => i.purpose === "SESSION" && i.sessionId === session.id);
  // keep the session's own therapist selectable even while the list loads or if they left it
  const listed = useTherapists().data ?? [];
  const therapistOptions = !session.therapist || listed.some((t) => t.id === session.therapistId)
    ? listed
    : [{ id: session.therapistId, name: `${session.therapist.firstName} ${session.therapist.lastName}` }, ...listed];

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["session", session.id] });
    qc.invalidateQueries({ queryKey: ["sessions"] });
    qc.invalidateQueries({ queryKey: ["patients", "body-history"] });
    qc.invalidateQueries({ queryKey: ["package-balance"] });
  };

  const saveMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<SessionDetail>(`/api/sessions/${session.id}`, { method: "PATCH", json: payload }),
    onSuccess: (_data, payload) => {
      toast.success(payload.status === "IN_PROGRESS" ? "Session started" : "Session saved");
      form.reset(form.getValues()); // what's on screen is now saved
      setStartOpen(false);
      invalidate();
    },
    onError: (err: Error) => toast.error("Save failed", { description: err.message }),
  });

  const completeMutation = useMutation({
    mutationFn: () =>
      apiFetch<CompleteResponse>(`/api/sessions/${session.id}/complete`, {
        method: "POST",
        json: payloadFrom(form.getValues()),
      }),
    onSuccess: (data) => {
      setCompleteOpen(false);
      celebrate(session.diagnosis ? `Session completed. ${data.sessionsSinceReview}/${data.threshold} toward next review` : "Session completed");
      if (data.packageInfo?.deducted) {
        toast.info(`Package session deducted — ${data.packageInfo.remaining ?? 0} remaining`);
      }
      if (data.reviewDue) {
        onReviewDue();
        toast.warning("Progress review now due", {
          description: `${data.sessionsSinceReview} sessions since last review — threshold ${data.threshold} reached.`,
        });
      }
      invalidate();
    },
    onError: (err: Error) => {
      setCompleteOpen(false);
      toast.error("Could not complete session", { description: err.message });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: () =>
      apiFetch<SessionDetail & { billingKept?: boolean }>(`/api/sessions/${session.id}/cancel`, {
        method: "POST",
        json: { reason: cancelReason.trim() || undefined, markAs },
      }),
    onSuccess: (data) => {
      toast.success(markAs === "NO_SHOW" ? "Session marked as no-show" : "Session cancelled");
      if (data.billingKept) toast.info("A payment was already taken for this session — refund it from Billing.");
      setCancelOpen(false);
      setCancelReason("");
      invalidate();
      onBack();
    },
    onError: (err: Error) => toast.error("Could not cancel session", { description: err.message }),
  });

  const handleSave = form.handleSubmit(async (values) => {
    saveMutation.mutate(payloadFrom(values));
  });

  // Start and Complete each check the form, then ask for that moment's vitals in a pop-up
  const openVitals = async (open: (v: boolean) => void) => {
    if (!(await form.trigger())) { toast.error("Please check the highlighted fields first"); return; }
    open(true);
  };

  // keeps a half-typed vital, and takes the session's starting pain from the worst affected area
  const keepStartEntries = () => {
    flushVital.current?.();
    const pains = (form.getValues("bodyFindings") ?? []).flatMap((f) => (f.pain != null ? [f.pain] : []));
    if (pains.length && triage?.painLevel == null) form.setValue("painLevel", Math.max(...pains), { shouldDirty: true });
  };
  const closePanel = () => {
    keepStartEntries();
    setStartOpen(false);
    setVitalsOpen(false);
  };

  const confirmStart = () => {
    keepStartEntries();
    saveMutation.mutate({ ...payloadFrom(form.getValues()), status: "IN_PROGRESS" });
  };

  const confirmComplete = () => {
    flushVital.current?.();
    // the session's closing pain is the worst area after treatment
    const pains = (form.getValues("bodyFindings") ?? []).flatMap((f) => (f.painEnd != null ? [f.painEnd] : []));
    if (pains.length) form.setValue("painLevelEnd", Math.max(...pains), { shouldDirty: true });
    completeMutation.mutate();
  };

  const busy = saveMutation.isPending || completeMutation.isPending;
  const paused = session.diagnosis?.status === "ON_HOLD" && session.diagnosis.awaitingMedical;

  const bodyFindings = useWatch({ control: form.control, name: "bodyFindings" });
  const bodyHistory = useBodyHistory(session.patientId);
  const previousBody = currentByPart((bodyHistory.data ?? []).filter((r) => r.id !== session.id));

  const setBody = (v: typeof bodyFindings) => form.setValue("bodyFindings", v, { shouldDirty: true });
  // asked about at the start and end: areas affected before this session, and any entered in it
  const areas = [...new Set([...[...previousBody.values()].filter((f) => !f.resolved), ...bodyFindings].map((f) => f.part))];

  // the affected parts on the figure beside the interventions; picking one filters the planned ones
  const [pickedPart, setPart] = useState("");
  const affected = [...new Map([...previousBody.values(), ...bodyFindings].map((f) => [f.part, f])).values()].filter((f) => !f.resolved);
  // a part marked resolved drops off the figure, so it stops filtering too
  const part = affected.some((f) => f.part === pickedPart) ? pickedPart : "";
  const figure = new Map(affected.map((f) => [f.part, f.pain ?? null]));
  // an intervention with no target area applies everywhere
  const forPart = (targetArea: string | null | undefined) => !part || !targetArea || partsIn(targetArea, affected).includes(part);

  // ---- unsaved-changes protection (breadcrumb, sidebar, tab close) ----
  const dirty = form.formState.isDirty;
  const finishLeave = () => {
    setLeaveOpen(false);
    setNavGuard(null);
    leaveRef.current = null;
    const go = pendingLeave.current;
    pendingLeave.current = null;
    if (go) go(); else onBack();
  };
  useEffect(() => {
    if (!dirty) return;
    leaveRef.current = (go) => { pendingLeave.current = go; setLeaveOpen(true); return true; };
    setNavGuard((proceed) => { pendingLeave.current = proceed; setLeaveOpen(true); return true; });
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", h);
    return () => { leaveRef.current = null; setNavGuard(null); window.removeEventListener("beforeunload", h); };
  }, [dirty, leaveRef]);

  return (
    <>
      {session.status === "PLANNED" ? (
        <SectionCard title="Body chart update" icon="Accessibility" description="Optional. Select a part to record how it is today." className="mb-4">
          <BodyChart findings={bodyFindings} previous={previousBody} onChange={setBody} />
        </SectionCard>
      ) : null}

      {session.status === "PLANNED" ? null : (
        <SectionCard
          className="mb-4"
          title="Interventions delivered"
          icon="Activity"
          description={plannedInterventions.length
            ? "Add what was done for each planned intervention — any with no details or notes aren't recorded. You can also add others."
            : "Document the treatment actually delivered."}
          actions={
            <Button
              size="sm"
              variant="outline"
              onClick={() => append({ fromPlan: false, preset: UNSET, customName: "", details: "", notes: "" })}
            >
              <AtomIcon name="Plus" className="h-3.5 w-3.5" /> Add intervention
            </Button>
          }
        >
          <div className={cn(affected.length && "grid gap-5 md:grid-cols-[240px_minmax(0,1fr)] lg:grid-cols-[280px_minmax(0,1fr)] *:min-w-0")}>
            {affected.length ? (
              <div className="self-start md:sticky md:top-28">
                <BodyOutline active={part ? [part] : []} recorded={figure} recordedOnly onSelect={(name) => setPart((p) => (p === name ? "" : name))} />
              </div>
            ) : null}
          <div className="space-y-3">
            {affected.length ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm text-muted-foreground">
                  {part ? <>Showing interventions for <span className="font-medium text-foreground">{part}</span>.</> : "Select an affected part to see only its interventions."}
                </p>
                {part ? <Button type="button" size="sm" variant="outline" onClick={() => setPart("")}>Show all</Button> : null}
              </div>
            ) : null}
            {part && !plannedInterventions.some((i) => forPart(i.targetArea)) ? (
              <p className="text-sm text-muted-foreground">Nothing on the plan targets this part.</p>
            ) : null}
            {fields.length === 0 ? (
              <p className="text-sm text-muted-foreground">No interventions — add at least one before completing the session.</p>
            ) : null}
            {fields.map((f, index) => {
              if (f.fromPlan) {
                // planned rows come first, in the plan's order
                const item = plannedInterventions[index];
                const name = item ? plannedName(item, plannedInterventions) : f.customName || f.preset;
                const guide = [item?.condition, item?.targetArea, item?.frequency, item?.duration, item?.intensity].filter(Boolean).join(" · ");
                return (
                  <div key={f.id} className={cn("space-y-2 rounded-md border bg-muted/20 p-3", !forPart(item?.targetArea) && "hidden")}>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="w-full min-w-0 sm:w-56">
                      <p className="text-sm font-medium">{name}</p>
                      <p className="text-xs text-muted-foreground">{guide || "From the treatment plan"}</p>
                      {item?.instructions ? <p className="text-xs text-muted-foreground">{item.instructions}</p> : null}
                    </div>
                    <Input className="min-w-0 flex-1" aria-label={`Details for ${name}`} placeholder="What was done" {...form.register(`interventions.${index}.details` as const)} />
                    </div>
                    <Textarea rows={2} aria-label={`Notes for ${name}`} placeholder="Notes (optional)" {...form.register(`interventions.${index}.notes` as const)} />
                  </div>
                );
              }
              return (
                <div key={f.id} className="space-y-2 rounded-md border bg-muted/20 p-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <Controller
                    control={form.control}
                    name={`interventions.${index}.preset` as never}
                    render={({ field }) => (
                      <>
                        <div className="w-full sm:w-56">
                          <Select value={field.value} onValueChange={field.onChange}>
                            <SelectTrigger className="w-full"><SelectValue placeholder="Select intervention" /></SelectTrigger>
                            <SelectContent>
                              {PLAN_INTERVENTIONS.map((name) => (
                                <SelectItem key={name} value={name}>{name}</SelectItem>
                              ))}
                              <SelectItem value={CUSTOM}>Custom…</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        {field.value === CUSTOM ? (
                          <div className="w-full sm:w-56">
                            <Input
                              placeholder="Custom intervention name"
                              {...form.register(`interventions.${index}.customName` as never)}
                            />
                          </div>
                        ) : null}
                      </>
                    )}
                  />
                  <Input
                    className="flex-1"
                    placeholder="Details (dosage, sets, reps, area treated…)"
                    {...form.register(`interventions.${index}.details` as never)}
                  />
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-rose-500 hover:bg-rose-50 hover:text-rose-600"
                    onClick={() => remove(index)}
                    aria-label="Remove intervention"
                  >
                    <AtomIcon name="Trash2" className="h-4 w-4" />
                  </Button>
                  </div>
                  <Textarea rows={2} aria-label="Intervention notes" placeholder="Notes (optional)" {...form.register(`interventions.${index}.notes` as const)} />
                </div>
              );
            })}
          </div>
          </div>
        </SectionCard>
      )}

      <div className={hasAside ? "split-grid" : "grid gap-4 *:min-w-0"}>
        <div className="flex min-w-0 flex-col gap-4">
      <SectionCard title="Clinical record" icon="Stethoscope" className="flex-1">
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3 *:min-w-0">
            <Field label="Treated by">
              <Controller
                control={form.control}
                name="therapistId"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger className="w-full"><SelectValue placeholder="Select therapist" /></SelectTrigger>
                    <SelectContent>
                      {therapistOptions.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
              />
              {form.formState.errors.therapistId ? (
                <p className="text-xs text-rose-600">{form.formState.errors.therapistId.message}</p>
              ) : null}
            </Field>
            <Field label="Treatment duration (minutes)" htmlFor="doc-duration">
              <Input id="doc-duration" type="number" min={1} max={600} placeholder="e.g. 45" {...form.register("durationMin")} />
              {form.formState.errors.durationMin ? (
                <p className="text-xs text-rose-600">{form.formState.errors.durationMin.message}</p>
              ) : null}
            </Field>
            <Field label="Therapist signature" htmlFor="doc-sign">
              <Input id="doc-sign" placeholder="Type full name to sign" {...form.register("therapistSignature")} />
            </Field>
          </div>
          <Separator />
          {session.status === "PLANNED" && !hasStartVitals && !bodyFindings.length ? (
            <p className="text-sm text-muted-foreground">You&apos;ll record the affected areas and starting vitals when you select <strong>Start session</strong>, and the closing vitals when you complete it.</p>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="label-caps">Start of session</p>
                <Button type="button" size="sm" variant="ghost" onClick={() => setVitalsOpen(true)}>
                  <AtomIcon name="Pencil" className="h-3.5 w-3.5" /> Edit
                </Button>
              </div>
              <VitalsSummary vitals={watchedVitals.filter((v) => v.phase === "START")} painStart={watchedPain} />
              {bodyFindings.length ? (
                <ul className="space-y-0.5 text-sm">
                  {bodyFindings.map((f) => (
                    <li key={f.part}>
                      <span className="font-medium">{f.part}</span>
                      <span className="text-muted-foreground">{[f.pain != null || f.painEnd != null ? ` · pain ${[f.pain, f.painEnd].filter((x) => x != null).join(" → ")}/10` : "", f.resolved ? " · resolved" : "", f.notes ? ` · ${f.notes}` : ""].join("")}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          )}
          <Separator />
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <Field label="Patient response" htmlFor="doc-response">
              <Textarea id="doc-response" rows={4} placeholder="How did the patient tolerate / respond to treatment?" {...form.register("patientResponse")} />
            </Field>
            <Field label="Clinical observations" htmlFor="doc-obs">
              <Textarea id="doc-obs" rows={4} placeholder="Objective findings, ROM changes, compensations…" {...form.register("observations")} />
            </Field>
          </div>
          <Field label="Additional notes" htmlFor="doc-notes">
            <Textarea id="doc-notes" rows={2} placeholder="Anything else worth recording" {...form.register("notes")} />
          </Field>
        </div>
      </SectionCard>

        </div>
        {hasAside ? <div className="flex min-w-0 flex-col *:flex-1">{aside}</div> : null}
      </div>

      {actionsEl ? createPortal(
        <>
        <Button size="sm" variant="outline" onClick={handleSave} disabled={busy}>
          <AtomIcon name={saveMutation.isPending ? "Loader2" : "Save"} className={cn("h-4 w-4", saveMutation.isPending && "animate-spin")} />
          Save draft
        </Button>
        <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
          <AlertDialogTrigger asChild>
            <Button size="sm" variant="ghost" className="text-rose-600 hover:bg-rose-50 hover:text-rose-700">
              <AtomIcon name="XCircle" className="h-4 w-4" /> Cancel / no-show
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Cancel this session?</AlertDialogTitle>
              <AlertDialogDescription>
                Cancelled and no-show sessions never count toward progress review and never deduct package sessions.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="space-y-3">
              <Field label="Mark as">
                <Select value={markAs} onValueChange={setMarkAs}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CANCELLED">Cancelled</SelectItem>
                    <SelectItem value="NO_SHOW">No-show</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Reason" htmlFor="cancel-reason">
                <Textarea
                  id="cancel-reason"
                  rows={2}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Patient called in sick, therapist unavailable…"
                />
              </Field>
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep session</AlertDialogCancel>
              <AlertDialogAction
                className="bg-rose-600 text-white hover:bg-rose-700"
                onClick={(e) => { e.preventDefault(); cancelMutation.mutate(); }}
                disabled={cancelMutation.isPending}
              >
                {cancelMutation.isPending ? <AtomIcon name="Loader2" className="h-4 w-4 animate-spin" /> : null}
                Confirm {markAs === "NO_SHOW" ? "no-show" : "cancellation"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {session.status === "PLANNED" ? (
          <Button size="sm" onClick={() => openVitals(setStartOpen)} disabled={busy || paused}>
            <AtomIcon name="Play" className="h-4 w-4" /> Start session
          </Button>
        ) : (
          <Button size="sm" onClick={() => openVitals(setCompleteOpen)} disabled={busy || paused}>
            <AtomIcon name={completeMutation.isPending ? "Loader2" : "CheckCircle2"} className={cn("h-4 w-4", completeMutation.isPending && "animate-spin")} />
            Complete session
          </Button>
        )}
        </>,
        actionsEl,
      ) : null}

      <SidePanel
        open={startOpen || vitalsOpen} size="lg"
        onOpenChange={(v) => { if (!v) closePanel(); }}
        title={startOpen ? "Start session" : "Start of session"}
        description={startOpen ? "Record the pain on each affected area and the patient's vitals before treatment." : "Changes are kept with the session when you save the draft or complete it."}
      >
        <SidePanelBody className="space-y-5">
          {areas.length ? (
            <>
              <div>
                <p className="label-caps mb-2">Affected areas</p>
                <AreaPainFields parts={areas} findings={bodyFindings} previous={previousBody} phase="START" onChange={setBody} />
              </div>
              <Separator />
            </>
          ) : null}
          <div>
            <p className="label-caps mb-2">Vitals</p>
            {triage ? (
              <div className="space-y-2">
                <p className="rounded-lg border border-navy-200 bg-navy-50 px-3 py-2 text-xs text-navy-900">
                  Taken {formatDateTime(triage.takenAt)}{triage.takenByName ? ` by ${triage.takenByName}` : ""}. These can't be changed here.
                </p>
                <VitalsSummary vitals={watchedVitals.filter((v) => v.phase === "START")} painStart={triage.painLevel} />
              </div>
            ) : (
              <SessionVitalsEditor form={form} phase="START" flushRef={flushVital} showPain={!areas.length} />
            )}
          </div>
        </SidePanelBody>
        <SidePanelFooter className="justify-end">
          {startOpen ? (
            <>
              <Button variant="outline" onClick={closePanel}>Cancel</Button>
              <Button onClick={confirmStart} disabled={busy}>
                <AtomIcon name={saveMutation.isPending ? "Loader2" : "Play"} className={cn("h-4 w-4", saveMutation.isPending && "animate-spin")} />
                Start session
              </Button>
            </>
          ) : (
            <Button onClick={closePanel}>Done</Button>
          )}
        </SidePanelFooter>
      </SidePanel>

      <Dialog open={completeOpen} onOpenChange={setCompleteOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Complete session</DialogTitle>
            <DialogDescription>
              Record the patient&apos;s pain and vitals after treatment. Completing is final: the session is locked for editing
              {session.diagnosis ? " and counts toward the diagnosis's progress-review threshold" : ""}{session.patient.paymentArrangement === "PACKAGE" ? ", and deducts one session from the patient's active package" : ""}.
            </DialogDescription>
          </DialogHeader>
          {areas.length ? <AreaPainFields parts={areas} findings={bodyFindings} previous={previousBody} phase="END" onChange={setBody} /> : null}
          <SessionVitalsEditor form={form} phase="END" flushRef={flushVital} showPain={!areas.length} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCompleteOpen(false)}>Keep editing</Button>
            <Button onClick={confirmComplete} disabled={completeMutation.isPending}>
              {completeMutation.isPending ? <AtomIcon name="Loader2" className="h-4 w-4 animate-spin" /> : <AtomIcon name="CheckCircle2" className="h-4 w-4" />}
              Complete session
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={leaveOpen} onOpenChange={(v) => { setLeaveOpen(v); if (!v) pendingLeave.current = null; }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Leave this session?</DialogTitle>
            <DialogDescription>You have unsaved documentation. Save a draft to keep it, or leave and discard it.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:justify-end">
            <Button variant="outline" onClick={() => setLeaveOpen(false)}>Keep editing</Button>
            <Button variant="outline" className="text-rose-600 hover:text-rose-700" onClick={finishLeave}>Discard &amp; leave</Button>
            <Button disabled={busy} onClick={() => form.handleSubmit((values) => saveMutation.mutate(payloadFrom(values), { onSuccess: finishLeave }))()}>
              {saveMutation.isPending ? "Saving…" : "Save draft & leave"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
