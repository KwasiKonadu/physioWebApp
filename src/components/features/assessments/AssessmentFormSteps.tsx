"use client";
// Wizard steps of the assessment form (each receives the form and what it edits).

import { InvestigationDialog } from "../investigations/InvestigationDialog";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SectionCard } from "@/components/molecules/section-card";
import { DetailGrid } from "@/components/molecules/detail-row";
import { AtomIcon } from "@/components/atoms/icon";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { BODY_PARTS, SIDES, SEVERITIES, DIAGNOSIS_CATEGORIES, FUNCTIONAL_ACTIVITIES, FUNCTIONAL_DIFFICULTY_LABELS, labelize } from "@/lib/constants";
import { cn } from "@/lib/utils";
import * as API from "./assessments-api";
import type { UseFieldArrayReturn, UseFormReturn } from "react-hook-form";
import { FormValues, ROM_PRESETS, MRC_GRADES, MRC_LABELS, EMPTY_DIAGNOSIS, missingChartDiagnoses, withChart, validateForComplete } from "./assessment-form-model";
import { BodyChart } from "./BodyChart";
import { BodySummary } from "./BodySummary";
import { describeParts, diagnosesFromChart, hasFinding, partsIn } from "@/lib/body-findings";
import { BodyPartCombobox } from "./BodyPartCombobox";
import { CreatableCombobox } from "./CreatableCombobox";
import { canonicalActivity } from "@/lib/body-part";
import { Field, DRow, MeasurementTable } from "./AssessmentFormParts";

function RemoveBlock({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button type="button" variant="ghost" size="sm" className="text-rose-600 hover:text-rose-700" onClick={onClick}>
      <AtomIcon name="X" className="h-4 w-4" />{label}
    </Button>
  );
}

type Block = "measurements" | "functional";
const BLOCKS: { key: Block; label: string; icon: string }[] = [
  { key: "measurements", label: "Measurements", icon: "Ruler" },
  { key: "functional", label: "Functional assessment", icon: "Accessibility" },
];

/** Complaint, pain scale and observations, plus the optional parts the therapist chooses to add. */
export function ComplaintStep({ form, values, romArr, strengthArr, fnArr }: {
  form: UseFormReturn<FormValues>; values: FormValues; fnArr: UseFieldArrayReturn<FormValues, "functional">;
  romArr: UseFieldArrayReturn<FormValues, "rom">; strengthArr: UseFieldArrayReturn<FormValues, "strength">;
}) {
  const filled: Record<Block, boolean> = {
    measurements: (values.rom?.length ?? 0) + (values.strength?.length ?? 0) > 0,
    functional: (values.functional?.length ?? 0) > 0,
  };
  // a block already holding something opens by itself, and stays open while it is being edited
  const [added, setAdded] = useState<Record<Block, boolean>>(() => ({ ...filled }));
  const [confirming, setConfirming] = useState<Block | null>(null);
  const shown = (b: Block) => added[b] || filled[b];

  const remove = (b: Block) => {
    if (b === "measurements") { romArr.replace([]); strengthArr.replace([]); }
    if (b === "functional") fnArr.replace([]);
    setAdded((a) => ({ ...a, [b]: false }));
    setConfirming(null);
  };
  // ask first only when there is something to lose
  const askRemove = (b: Block) => (filled[b] ? setConfirming(b) : remove(b));
  const hidden = BLOCKS.filter((b) => !shown(b.key));

  return (
    <div className="space-y-5">
      <h2 className="text-base font-semibold">Physical assessment</h2>
      <SectionCard title="Body chart" icon="Accessibility">
        <BodyChart findings={values.bodyFindings || []} onChange={(v) => form.setValue("bodyFindings", v, { shouldDirty: true })} />
      </SectionCard>

      <SectionCard title="Observations" icon="Eye">
        <Textarea rows={4} aria-label="Observations" placeholder="e.g. Posture, swelling, deformity, skin condition, muscle wasting, gait" {...form.register("observation")} />
      </SectionCard>

      {shown("measurements") ? (
        <MeasurementsBlock form={form} values={values} romArr={romArr} strengthArr={strengthArr} onRemove={() => askRemove("measurements")} />
      ) : null}

      {shown("functional") ? (
        <FunctionalBlock form={form} values={values} fnArr={fnArr} onRemove={() => askRemove("functional")} />
      ) : null}

      {hidden.length ? (
        <div className="flex justify-end">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="outline" size="sm">
                <AtomIcon name="Plus" className="h-4 w-4" />Add more
                <AtomIcon name="ChevronDown" className="h-4 w-4 opacity-50" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-56">
              {hidden.map((b) => (
                <DropdownMenuItem key={b.key} onSelect={() => setAdded((a) => ({ ...a, [b.key]: true }))}>
                  <AtomIcon name={b.icon} className="h-4 w-4" />{b.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : null}

      <AlertDialog open={!!confirming} onOpenChange={(v) => { if (!v) setConfirming(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {BLOCKS.find((b) => b.key === confirming)?.label.toLowerCase()}?</AlertDialogTitle>
            <AlertDialogDescription>What you entered in it will be cleared.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirming && remove(confirming)}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function MeasurementsBlock({ form, values, romArr, strengthArr, onRemove }: { form: UseFormReturn<FormValues>; values: FormValues; romArr: UseFieldArrayReturn<FormValues, "rom">; strengthArr: UseFieldArrayReturn<FormValues, "strength">; onRemove: () => void }) {
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold">Measurements</h3>
        <RemoveBlock label="Remove measurements" onClick={onRemove} />
      </div>

      <SectionCard
        title="Range of motion"
        icon="Move3d"
        description="Record degrees for active / passive / normal values"
        actions={(
          <div className="flex items-center gap-2">
            <Select
              value=""
              onValueChange={(bp) => {
                const rows = ROM_PRESETS[bp] || [];
                const existing = new Set((values.rom || []).filter((r) => r.bodyPart === bp).map((r) => r.movement));
                // one row per movement for each side (left & right); movements already listed are skipped
                rows.forEach(([movement, normal]) => {
                  if (existing.has(movement)) return;
                  (["LEFT", "RIGHT"] as const).forEach((side) =>
                    romArr.append({ bodyPart: bp, movement, side, activeRom: "", passiveRom: "", normalValue: String(normal), notes: "" }));
                });
              }}
            >
              <SelectTrigger className="h-8 w-44"><SelectValue placeholder="Add standard set…" /></SelectTrigger>
              <SelectContent>{Object.keys(ROM_PRESETS).map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}</SelectContent>
            </Select>
            <Button type="button" variant="outline" size="sm" onClick={() => romArr.append({ bodyPart: "", movement: "", side: "", activeRom: "", passiveRom: "", normalValue: "", notes: "" })}>
              <AtomIcon name="Plus" className="h-4 w-4" />Add row
            </Button>
          </div>
        )}
      >
        {romArr.fields.length === 0 ? (
          <p className="empty-note">No ROM measurements yet — add a row to begin.</p>
        ) : (
          <div className="space-y-3">
            {romArr.fields.map((f, idx) => (
              <div key={f.id} className="rounded-lg border bg-muted/10 p-3">
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 *:min-w-0">
                  <Field label="Body part">
                    <Select value={values.rom?.[idx]?.bodyPart || undefined} onValueChange={(v) => form.setValue(`rom.${idx}.bodyPart`, v)}>
                      <SelectTrigger className="h-9 w-full"><SelectValue placeholder="Body part…" /></SelectTrigger>
                      <SelectContent>{[...BODY_PARTS].map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  <Field label="Movement">
                    <Input
                      placeholder="e.g. Flexion"
                      {...form.register(`rom.${idx}.movement`, {
                        onBlur: (e) => {
                          const bp = form.getValues(`rom.${idx}.bodyPart`);
                          const hit = ROM_PRESETS[bp]?.find(([m]) => m.toLowerCase() === String(e.target.value).trim().toLowerCase());
                          if (hit && !form.getValues(`rom.${idx}.normalValue`)) form.setValue(`rom.${idx}.normalValue`, String(hit[1]));
                        },
                      })}
                    />
                  </Field>
                  <Field label="Side">
                    <Select value={values.rom?.[idx]?.side || undefined} onValueChange={(v) => form.setValue(`rom.${idx}.side`, v)}>
                      <SelectTrigger className="h-9 w-full"><SelectValue placeholder="Side…" /></SelectTrigger>
                      <SelectContent>{SIDES.map((s) => <SelectItem key={s} value={s}>{labelize(s)}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  <div className="flex items-end justify-end">
                    <Button type="button" variant="ghost" size="sm" className="text-rose-600 hover:text-rose-700" onClick={() => romArr.remove(idx)}>
                      <AtomIcon name="Trash2" className="h-4 w-4" />Remove
                    </Button>
                  </div>
                </div>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  <Field label="Active ROM (°)"><Input type="number" inputMode="decimal" {...form.register(`rom.${idx}.activeRom`)} /></Field>
                  <Field label="Passive ROM (°)"><Input type="number" inputMode="decimal" {...form.register(`rom.${idx}.passiveRom`)} /></Field>
                  <Field label="Normal value (°)"><Input type="number" inputMode="decimal" {...form.register(`rom.${idx}.normalValue`)} /></Field>
                </div>
                <Field label="Notes" className="mt-2"><Input {...form.register(`rom.${idx}.notes`)} /></Field>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Muscle strength"
        icon="Dumbbell"
        description="MRC grading scale (0–5)"
        actions={(
          <Button type="button" variant="outline" size="sm" onClick={() => strengthArr.append({ bodyPart: "", muscleGroup: "", side: "", grade: "3", notes: "" })}>
            <AtomIcon name="Plus" className="h-4 w-4" />Add row
          </Button>
        )}
      >
        {strengthArr.fields.length === 0 ? (
          <p className="empty-note">No strength measurements yet — add a row to begin.</p>
        ) : (
          <div className="space-y-3">
            {strengthArr.fields.map((f, idx) => (
              <div key={f.id} className="rounded-lg border bg-muted/10 p-3">
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5 *:min-w-0">
                  <Field label="Body part">
                    <Select value={values.strength?.[idx]?.bodyPart || undefined} onValueChange={(v) => form.setValue(`strength.${idx}.bodyPart`, v)}>
                      <SelectTrigger className="h-9 w-full"><SelectValue placeholder="Body part…" /></SelectTrigger>
                      <SelectContent>{[...BODY_PARTS].map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  <Field label="Muscle group">
                    <Input placeholder="e.g. Quadriceps" {...form.register(`strength.${idx}.muscleGroup`)} />
                  </Field>
                  <Field label="Side">
                    <Select value={values.strength?.[idx]?.side || undefined} onValueChange={(v) => form.setValue(`strength.${idx}.side`, v)}>
                      <SelectTrigger className="h-9 w-full"><SelectValue placeholder="Side…" /></SelectTrigger>
                      <SelectContent>{SIDES.map((s) => <SelectItem key={s} value={s}>{labelize(s)}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  <Field label="MRC grade">
                    <div className="flex gap-1" role="radiogroup" aria-label="MRC grade">
                      {MRC_GRADES.map((g) => {
                        const on = values.strength?.[idx]?.grade === g;
                        const tone = ["bg-red-600", "bg-orange-500", "bg-amber-500", "bg-lime-500", "bg-emerald-500", "bg-emerald-600"][Number(g)];
                        return (
                          <button
                            key={g}
                            type="button"
                            role="radio"
                            aria-checked={on}
                            title={MRC_LABELS[g]}
                            onClick={() => form.setValue(`strength.${idx}.grade`, g)}
                            className={cn("h-9 flex-1 rounded-md text-xs font-semibold transition-all", on ? cn(tone, "text-white shadow-sm") : "border bg-white text-slate-600 hover:bg-slate-100")}
                          >
                            {g}
                          </button>
                        );
                      })}
                    </div>
                  </Field>
                  <div className="flex items-end justify-end">
                    <Button type="button" variant="ghost" size="sm" className="text-rose-600 hover:text-rose-700" onClick={() => strengthArr.remove(idx)}>
                      <AtomIcon name="Trash2" className="h-4 w-4" />Remove
                    </Button>
                  </div>
                </div>
                <Field label="Notes" className="mt-2"><Input {...form.register(`strength.${idx}.notes`)} /></Field>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}

function FunctionalBlock({ form, values, fnArr, onRemove }: { form: UseFormReturn<FormValues>; values: FormValues; fnArr: UseFieldArrayReturn<FormValues, "functional">; onRemove: () => void }) {
  const customQ = API.useCustomActivities();
  // standard list, ones saved before, and ones just added on other rows
  const used = (values.functional || []).map((r) => r.activity).filter(Boolean);
  const activityOptions = [...new Set([...FUNCTIONAL_ACTIVITIES, ...(customQ.data || []), ...used])];
  return (
    <SectionCard
      title="Functional assessment"
      icon="Accessibility"
      actions={(
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => fnArr.append({ activity: "", difficulty: "0", notes: "" })}>
            <AtomIcon name="Plus" className="h-4 w-4" />Add activity
          </Button>
          <RemoveBlock label="Remove" onClick={onRemove} />
        </div>
      )}
    >
      {fnArr.fields.length === 0 ? (
        <p className="empty-note">No activities recorded yet — use “Add activity”.</p>
      ) : (
        <div className="space-y-2">
          {fnArr.fields.map((f, idx) => (
            <div key={f.id} className="grid items-end gap-2 rounded-lg border bg-muted/10 p-3 sm:grid-cols-[1fr_220px_1fr_auto]">
              <Field label="Activity">
                <CreatableCombobox
                  value={values.functional?.[idx]?.activity || ""}
                  onChange={(v) => form.setValue(`functional.${idx}.activity`, v, { shouldDirty: true })}
                  options={activityOptions} format={canonicalActivity}
                  placeholder="Select activity…" emptyText="No activities found"
                />
              </Field>
              <Field label="Difficulty">
                <Select value={values.functional?.[idx]?.difficulty || undefined} onValueChange={(v) => form.setValue(`functional.${idx}.difficulty`, v)}>
                  <SelectTrigger className="h-9 w-full"><SelectValue placeholder="Difficulty…" /></SelectTrigger>
                  <SelectContent>
                    {FUNCTIONAL_DIFFICULTY_LABELS.map((l, di) => <SelectItem key={di} value={String(di)}>{l}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Notes"><Input className="h-9" {...form.register(`functional.${idx}.notes`)} /></Field>
              <Button type="button" variant="ghost" size="icon" className="text-rose-600 hover:text-rose-700" onClick={() => fnArr.remove(idx)} aria-label="Remove row">
                <AtomIcon name="Trash2" className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  );
}

export function DiagnosisStep({ form, values, dxArr, locked }: {
  form: UseFormReturn<FormValues>; values: FormValues; dxArr: UseFieldArrayReturn<FormValues, "diagnoses">; locked: boolean;
}) {
  const rows = values.diagnoses || [];
  const set = (i: number, key: keyof API.DiagnosisDraft, v: string | boolean) =>
    form.setValue(`diagnoses.${i}.${key}` as `diagnoses.${number}.title`, v as never, { shouldDirty: true });
  const setAwaiting = (v: boolean) => form.setValue("awaitingMedical", v, { shouldDirty: true });
  const awaiting = values.awaitingMedical && rows.length === 0;
  const [requesting, setRequesting] = useState(false);
  const requested = values.investigations || [];
  const requestButton = (
    <Button type="button" size="sm" variant="outline" className="bg-white" onClick={() => setRequesting(true)}>
      <AtomIcon name="FileSearch" className="h-4 w-4" />{requested.length ? "Change investigations" : "Request further investigation"}
    </Button>
  );
  const suggested = locked ? [] : missingChartDiagnoses(values);
  const onChart = new Set(diagnosesFromChart(values.bodyFindings || []).map((d) => d.title));
  const assessed = (values.bodyFindings || []).filter(hasFinding);
  const toggleDiagnosisPart = (i: number, part: string) => {
    const covered = partsIn(rows[i].bodyPart, assessed);
    const parts = assessed.map((f) => f.part).filter((p) => (p === part ? !covered.includes(p) : covered.includes(p)));
    const next = describeParts(parts, assessed);
    set(i, "bodyPart", next.bodyPart);
    set(i, "affectedSide", next.affectedSide);
    set(i, "severity", next.severity);
  };
  // the chart's diagnoses are opened together; a blank extra one can be added once they are all there
  const add = () => {
    setAwaiting(false);
    dxArr.append(suggested.length ? suggested.slice(0, 10 - rows.length) : { ...EMPTY_DIAGNOSIS, bodyPart: values.bodyPart || "", affectedSide: values.affectedSide || "" });
  };

  return (
    <SectionCard
      title="Diagnosis"
      description="Diagnoses are treated together as one case, with one plan and the same sessions, unless marked to be treated separately."
      icon="FileText"
      actions={locked || rows.length === 0 ? undefined : <>{requestButton}<Button size="sm" variant="outline" onClick={add}><AtomIcon name="Plus" className="h-4 w-4" />Add diagnosis</Button></>}
    >
      {requested.length && !locked ? (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <p><span className="font-medium">Investigations requested:</span> {requested.join(", ")}</p>
          {values.investigationNotes ? <p className="text-xs">{values.investigationNotes}</p> : null}
        </div>
      ) : null}
      {requesting ? (
        <InvestigationDialog
          items={requested} notes={values.investigationNotes}
          description={rows.length ? "Recorded on this assessment." : "The assessment can be saved and completed once the results are in."}
          onClose={() => setRequesting(false)}
          onSave={(items, notes) => {
            form.setValue("investigations", items, { shouldDirty: true });
            form.setValue("investigationNotes", notes, { shouldDirty: true });
            // with no diagnosis yet, the assessment waits for the results
            if (!rows.length) setAwaiting(true);
            setRequesting(false);
          }}
        />
      ) : null}
      {suggested.length && rows.length ? (
        <p className="mb-4 rounded-lg border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
          Still to add from the body chart: {suggested.map((d) => d.title || d.bodyPart).join("; ")}. Select <strong>Add diagnosis</strong>.
        </p>
      ) : null}
      {locked ? (
        <p className="rounded-lg border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
          This is a correction draft. Diagnoses stay with the original assessment — revise them from the Diagnoses tab.
        </p>
      ) : awaiting ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 text-center">
          <p className="flex items-center justify-center gap-2 text-sm font-medium text-amber-900"><AtomIcon name="Clock" className="h-4 w-4" />Awaiting further investigation</p>
          <p className="mt-1 text-xs text-amber-800">Save the assessment now, then come back to add the diagnosis and complete it once the results are in.</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <Button size="sm" variant="outline" className="bg-white" onClick={add}><AtomIcon name="Plus" className="h-4 w-4" />Add diagnosis</Button>
            {requestButton}
            <Button size="sm" variant="ghost" onClick={() => { setAwaiting(false); form.setValue("investigations", [], { shouldDirty: true }); form.setValue("investigationNotes", "", { shouldDirty: true }); }}>No longer waiting</Button>
          </div>
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-lg border border-dashed p-6 text-center">
          <p className="text-sm font-medium">No diagnosis yet</p>
          <p className="mt-1 text-xs text-muted-foreground">A diagnosis is needed to complete the assessment. If it depends on a scan or test, request it and save.</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <Button size="sm" onClick={add}><AtomIcon name="Plus" className="h-4 w-4" />Add diagnosis</Button>
            {requestButton}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {dxArr.fields.map((f, i) => {
            const d = rows[i];
            if (!d) return null;
            return (
              <div key={f.id} className="space-y-4 rounded-lg border bg-card p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold">Diagnosis {i + 1}</p>
                  <Button type="button" size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => dxArr.remove(i)}>
                    <AtomIcon name="Trash2" className="h-4 w-4" />Remove
                  </Button>
                </div>
                {/* titles taken from the chart read "parts: diagnosis" */}
                {d.title.includes(": ") && !onChart.has(d.title) ? (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">This no longer matches the body chart. Edit or remove it.</p>
                ) : null}
                {/* with a body chart only the title and category are asked, side by side */}
                <div className={cn("grid gap-4 *:min-w-0", assessed.length ? "md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]" : "sm:grid-cols-2")}>
                  <div className={assessed.length ? undefined : "sm:col-span-2"}>
                    <Field label="Diagnosis title">
                      <Input value={d.title} onChange={(e) => set(i, "title", e.target.value)} placeholder={d.bodyPart ? `Diagnosis for ${d.bodyPart}` : "e.g. Lumbar disc herniation with radiculopathy (L4-L5, left)"} />
                    </Field>
                  </div>
                  <Field label="Category">
                    <Select value={d.category || undefined} onValueChange={(v) => set(i, "category", v)}>
                      <SelectTrigger className="w-full"><SelectValue placeholder="Category…" /></SelectTrigger>
                      <SelectContent>{DIAGNOSIS_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{labelize(c)}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  {assessed.length ? null : (<>
                  <Field label="Body part">
                    <BodyPartCombobox value={d.bodyPart} onChange={(v) => set(i, "bodyPart", v)} />
                  </Field>
                  <Field label="Affected side">
                    <Select value={d.affectedSide || undefined} onValueChange={(v) => set(i, "affectedSide", v)}>
                      <SelectTrigger className="w-full"><SelectValue placeholder="Side…" /></SelectTrigger>
                      <SelectContent>{SIDES.map((x) => <SelectItem key={x} value={x}>{labelize(x)}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  <Field label="Severity">
                    <Select value={d.severity || undefined} onValueChange={(v) => set(i, "severity", v)}>
                      <SelectTrigger className="w-full"><SelectValue placeholder="Severity…" /></SelectTrigger>
                      <SelectContent>{SEVERITIES.map((x) => <SelectItem key={x} value={x}>{labelize(x)}</SelectItem>)}</SelectContent>
                    </Select>
                  </Field>
                  </>)}
                </div>
                {assessed.length ? (
                  <div className="space-y-1.5">
                    <p className="text-sm font-medium">Parts covered</p>
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Parts covered">
                      {assessed.map(({ part }) => {
                        const on = partsIn(d.bodyPart, assessed).includes(part);
                        return (
                          <button
                            key={part} type="button" aria-pressed={on} onClick={() => toggleDiagnosisPart(i, part)}
                            className={cn("rounded-full border px-3 py-1 text-xs font-medium", on ? "border-navy-800 bg-navy-50 text-navy-800" : "text-muted-foreground hover:bg-muted/60")}
                          >
                            {part}
                          </button>
                        );
                      })}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {[withChart(d, values).affectedSide, withChart(d, values).severity].filter((x) => x && x !== "N/A").map((x) => labelize(x)).join(" · ")}
                    </p>
                  </div>
                ) : null}
                {rows.length > 1 ? (
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" className="h-4 w-4 accent-navy-800" checked={!!d.separate} onChange={(e) => set(i, "separate", e.target.checked)} />
                    Treat separately, with its own plan, sessions and discharge
                  </label>
                ) : null}
                <Field label="Medical assessment">
                  <Textarea rows={3} value={d.explanation} onChange={(e) => set(i, "explanation", e.target.value)} placeholder="Findings from the medical assessment, imaging, test results…" />
                </Field>
              </div>
            );
          })}
        </div>
      )}
    </SectionCard>
  );
}

export function ReviewStep({ form, values, problem, goTo, complete }: { form: UseFormReturn<FormValues>; values: FormValues; problem: ReturnType<typeof validateForComplete>; goTo: (i: number) => void; complete: () => void }) {
  // diagnoses on assessed parts are shown with them; only the rest are listed separately
  const offChart = (values.diagnoses || []).map((d) => withChart(d, values)).filter((d) => !partsIn(d.bodyPart, values.bodyFindings || []).length);
  return (
    <SectionCard title="Review" description="Verify all captured information, then complete the assessment" icon="ListChecks">
      <div className="grid gap-x-8 gap-y-5 xl:grid-cols-2 *:min-w-0">
        {problem ? (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 xl:col-span-2">
            <p className="flex items-center gap-2 text-sm text-rose-800"><AtomIcon name="AlertCircle" className="h-4 w-4 shrink-0" />{problem.message}</p>
            <Button size="sm" variant="outline" className="shrink-0 bg-white" onClick={() => goTo(problem.section)}>Fix now</Button>
          </div>
        ) : null}
        {values.investigations?.length ? (
          <div className="xl:col-span-2">
            <h4 className="mb-1 text-sm font-semibold">Investigations requested</h4>
            <p className="text-sm">{values.investigations.join(", ")}</p>
            {values.investigationNotes ? <p className="text-sm text-muted-foreground">{values.investigationNotes}</p> : null}
          </div>
        ) : null}
        <div>
          <h4 className="mb-2 text-sm font-semibold">Vital signs</h4>
          <DetailGrid cols={3}>
            <DRow label="Blood pressure" value={values.bloodPressure} />
            <DRow label="Heart rate" value={values.heartRate ? `${values.heartRate} bpm` : ""} />
            <DRow label="Respiratory rate" value={values.respiratoryRate} />
            <DRow label="Temperature" value={values.temperature ? `${values.temperature} °C` : ""} />
            <DRow label="SpO₂" value={values.oxygenSaturation ? `${values.oxygenSaturation}%` : ""} />
            <DRow label="Weight / Height" value={[values.weightKg ? `${values.weightKg} kg` : "", values.heightCm ? `${values.heightCm} cm` : ""].filter(Boolean).join(" · ")} />
          </DetailGrid>
        </div>
        {!values.bodyFindings?.length && values.primaryComplaint ? (
          <div>
            <h4 className="mb-2 text-sm font-semibold">Presenting complaint</h4>
            <p className="whitespace-pre-wrap text-sm">{values.primaryComplaint}</p>
          </div>
        ) : null}
        {values.observation?.trim() ? (
          <div>
            <h4 className="mb-2 text-sm font-semibold">Observations</h4>
            <p className="whitespace-pre-wrap text-sm">{values.observation}</p>
          </div>
        ) : null}
        {values.bodyFindings?.length ? (
          <div className="xl:col-span-2">
            <h4 className="mb-2 text-sm font-semibold">Body chart — {values.bodyFindings.length} assessed</h4>
            <BodySummary findings={values.bodyFindings.filter(hasFinding)} diagnoses={(values.diagnoses || []).map((d) => withChart(d, values))} />
          </div>
        ) : null}
        {(values.rom?.length || 0) + (values.strength?.length || 0) > 0 ? (
          <div>
            <h4 className="mb-2 text-sm font-semibold">
              Measurements — {values.rom?.length || 0} ROM · {values.strength?.length || 0} strength
            </h4>
            {(values.rom?.length || 0) > 0 ? (
              <MeasurementTable rows={values.rom || []} columns={[
                ["Body part", (r) => r.bodyPart || "—"], ["Movement", (r) => r.movement || "—"],
                ["Side", (r) => (r.side ? labelize(r.side) : "—")], ["Active", (r) => r.activeRom || "—"],
                ["Passive", (r) => r.passiveRom || "—"], ["Normal", (r) => r.normalValue || "—"],
              ]} />
            ) : null}
            {(values.strength?.length || 0) > 0 ? (
              <MeasurementTable rows={values.strength || []} columns={[
                ["Body part", (r) => r.bodyPart || "—"], ["Muscle group", (r) => r.muscleGroup || "—"],
                ["Side", (r) => (r.side ? labelize(r.side) : "—")], ["Grade", (r) => `${r.grade}/5`],
              ]} />
            ) : null}
          </div>
        ) : null}
        {(values.functional?.length || 0) > 0 ? (
          <div>
            <h4 className="mb-2 text-sm font-semibold">Functional — {values.functional?.length || 0} activities</h4>
            <MeasurementTable rows={values.functional || []} columns={[
              ["Activity", (r) => r.activity], ["Difficulty", (r) => FUNCTIONAL_DIFFICULTY_LABELS[Number(r.difficulty || 0)]],
              ["Notes", (r) => r.notes || "—"],
            ]} />
          </div>
        ) : null}
        {values.bodyFindings?.length && !offChart.length ? null : (
        <div>
          <h4 className="mb-2 text-sm font-semibold">{values.bodyFindings?.length ? "Other diagnoses" : "Diagnoses"} — {offChart.length}</h4>
          {offChart.length > 0 ? (
            <MeasurementTable rows={offChart} columns={[
              ["Diagnosis", (r) => r.title || "—"], ["Category", (r) => (r.category ? labelize(r.category) : "—")],
              ["Body part", (r) => [r.bodyPart, r.affectedSide ? labelize(r.affectedSide) : ""].filter(Boolean).join(" · ") || "—"],
              ["Severity", (r) => (r.severity ? labelize(r.severity) : "—")],
            ]} />
          ) : <p className="text-sm text-muted-foreground">{values.awaitingMedical ? "Awaiting further investigation." : "None added yet."}</p>}
        </div>
        )}
        <div className="space-y-4 border-t pt-4 xl:col-span-2">
          <Field label="Precautions">
            <Textarea rows={2} placeholder="e.g. Avoid heavy lifting; stop if pain goes above 6/10" {...form.register("precautions")} />
          </Field>
          <Field label="Therapist signature" hint="Typed signature recorded with this assessment">
            <Input placeholder="e.g. A. Frimpong, PT" {...form.register("therapistSignature")} />
          </Field>
        </div>
        <p className="rounded-lg border border-navy-200 bg-navy-50 px-3 py-2 text-xs text-navy-800 xl:col-span-2">
          Completing the assessment starts each diagnosis at <strong>awaiting plan</strong> and locks this record. Corrections create a new draft linked in the audit trail.
        </p>
      </div>
    </SectionCard>
  );
}
