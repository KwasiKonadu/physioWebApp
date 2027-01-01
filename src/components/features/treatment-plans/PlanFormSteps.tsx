"use client";
// Wizard steps of the treatment plan form (each receives the form and what it edits).
import { formatDate } from "@/lib/format";
import { SCHEDULE_UNITS, periodName, frequencyLabel, durationLabel, type ScheduleUnit } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import { Controller, useWatch, type UseFormReturn } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { SectionCard } from "@/components/molecules/section-card";
import { AtomIcon } from "@/components/atoms/icon";
import { EmptyStateCompact } from "@/components/molecules/empty-state";
import { labelize } from "@/lib/constants";
import { BodyPartCombobox } from "../assessments/BodyPartCombobox";
import { OBJECTIVE_PRIORITIES, INTERVENTION_INTENSITIES, expectedEndDate, FormValues, intOrNull } from "./plan-form-schema";
import { sessionsTimeline, timelineSessions } from "./plan-sessions";
import { BodySummary } from "../assessments/BodySummary";
import type { DiagnosisDraft } from "../assessments/assessments-api";
import { PlanBodyPicker } from "./PlanBodyPicker";
import type { BodyFinding } from "@/lib/body-findings";
import { InterventionNameInput, RowShell, ErrText, CollapsedRow, useCollapsibleRows } from "./PlanFormParts";
import { Field } from "@/components/molecules/field";

type Form = UseFormReturn<FormValues>;

/** Which of the case's diagnoses a row is for; only asked when there is more than one. */
function ConditionField({ form, name, conditions }: { form: Form; name: string; conditions: string[] }) {
  if (conditions.length < 2) return null;
  return (
    <Field label="For diagnosis" className="sm:col-span-12">
      <Controller
        control={form.control}
        name={name as never}
        render={({ field }) => (
          <Select value={field.value || "all"} onValueChange={(v) => field.onChange(v === "all" ? "" : v)}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All diagnoses</SelectItem>
              {conditions.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      />
    </Field>
  );
}

export function ObjectivesStep({ conditions, form, fields, onAdd, onRemove }: { conditions: string[]; form: Form; fields: { id: string }[]; onAdd: () => void; onRemove: (i: number) => void }) {
  const goals = useWatch({ control: form.control, name: "objectives" });
  const rows = useCollapsibleRows({ fields, names: () => (form.getValues("objectives") || []).map((g) => g.description), onAdd, onRemove });

  return (
      <SectionCard
        title="Treatment objectives"
        icon="Target"
        description="The goals of this plan — each is evaluated at every progress review"
      >
        <div className="space-y-3">
          {fields.map((field, idx) => {
            const goal = goals?.[idx];
            // a goal with a validation error stays open so the message is visible
            const open = rows.isOpen(idx) || !!form.formState.errors.objectives?.[idx];
            if (!open) {
              return (
                <CollapsedRow
                  key={field.id} index={idx} label="Goal" name={goal?.description?.trim()}
                  summary={[
                    goal?.condition || null,
                    goal?.target ? `Target: ${goal.target}` : null,
                    goal?.timeline ? `Timeline: ${goal.timeline}` : null,
                    goal?.priority ? `${labelize(goal.priority)} priority` : null,
                  ].filter(Boolean).join(" · ")}
                  onEdit={() => rows.open(idx)} onRemove={() => rows.remove(idx)}
                />
              );
            }
            return (
            <RowShell key={field.id} index={idx} label="Goal" onRemove={() => rows.remove(idx)}>
              <div className="grid gap-3 sm:grid-cols-12 *:min-w-0">
                <ConditionField form={form} name={`objectives.${idx}.condition`} conditions={conditions} />
                <Field label={<>Treatment plan <span className="text-rose-500">*</span></>} className="sm:col-span-12">
                  <Input placeholder="e.g. Reduce lower back pain" {...form.register(`objectives.${idx}.description` as never)} />
                  <ErrText form={form} name={`objectives.${idx}.description`} />
                </Field>
                <Field label="Target" className="sm:col-span-5">
                  <Input placeholder="e.g. Pain 3/10 or Reduce pain" {...form.register(`objectives.${idx}.target` as never)} />
                </Field>
                <Field label="Timeline (sessions)" className="sm:col-span-4">
                  <Controller
                    control={form.control}
                    name={`objectives.${idx}.timeline` as never}
                    render={({ field }) => (
                      <>
                        <Input
                          type="number" min="1" inputMode="numeric" placeholder="e.g. 15"
                          value={timelineSessions(field.value) ?? ""} onChange={(e) => field.onChange(sessionsTimeline(e.target.value))}
                        />
                        {field.value && timelineSessions(field.value) === null ? (
                          <p className="text-xs text-muted-foreground">Saved as “{field.value}”. Enter sessions to replace it.</p>
                        ) : null}
                      </>
                    )}
                  />
                </Field>
                <Field label="Priority" className="sm:col-span-3">
                  <Controller
                    control={form.control}
                    name={`objectives.${idx}.priority` as never}
                    render={({ field }) => (
                      <Select value={field.value || ""} onValueChange={(v) => field.onChange(v)}>
                        <SelectTrigger className="w-full"><SelectValue placeholder="Select" /></SelectTrigger>
                        <SelectContent>
                          {OBJECTIVE_PRIORITIES.map((p) => <SelectItem key={p} value={p}>{labelize(p)}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </Field>
              </div>
            </RowShell>
            );
          })}
          {fields.length === 0 ? (
            <EmptyStateCompact message="No goals yet — add at least one" />
          ) : null}
          <Button type="button" variant="outline" size="sm" className="w-full border-dashed" onClick={rows.add}>
            <AtomIcon name="Plus" className="mr-1.5 h-3.5 w-3.5" /> Add goal
          </Button>
        </div>
      </SectionCard>
  );
}

export function InterventionsStep({ conditions, form, fields, onAdd, onRemove, findings, onReplace }: {
  conditions: string[]; form: Form; fields: { id: string }[]; onAdd: () => void; onRemove: (i: number) => void;
  findings: BodyFinding[]; onReplace: (rows: FormValues["interventions"]) => void;
}) {
  const items = useWatch({ control: form.control, name: "interventions" });
  const rows = useCollapsibleRows({ fields, names: () => (form.getValues("interventions") || []).map((i) => i.name), onAdd, onRemove });

  return (
      <SectionCard
        title="Interventions"
        icon="ClipboardList"
        description="The treatments to be given — they are pre-listed on each therapy session"
      >
        <div className="space-y-3">
          <PlanBodyPicker findings={findings} rows={items || []} onChange={onReplace}>
          {fields.map((field, idx) => {
            const item = items?.[idx];
            const open = rows.isOpen(idx) || !!form.formState.errors.interventions?.[idx];
            if (!open) {
              return (
                <CollapsedRow
                  key={field.id} index={idx} label="Intervention" name={item?.name?.trim()}
                  summary={[item?.condition, item?.targetArea, item?.frequency, item?.duration, item?.intensity].filter(Boolean).join(" · ")}
                  onEdit={() => rows.open(idx)} onRemove={() => rows.remove(idx)}
                />
              );
            }
            return (
            <RowShell key={field.id} index={idx} label="Intervention" onRemove={() => rows.remove(idx)}>
              <div className="grid gap-3 sm:grid-cols-12 *:min-w-0">
                <ConditionField form={form} name={`interventions.${idx}.condition`} conditions={conditions} />
                <Field label={<>Intervention name <span className="text-rose-500">*</span></>} className="sm:col-span-6">
                  <Controller
                    control={form.control}
                    name={`interventions.${idx}.name` as never}
                    render={({ field }) => (
                      <InterventionNameInput value={field.value} onChange={(v2) => field.onChange(v2)} />
                    )}
                  />
                  <ErrText form={form} name={`interventions.${idx}.name`} />
                </Field>
                <Field label="Target area" className="sm:col-span-6">
                  <Controller
                    control={form.control}
                    name={`interventions.${idx}.targetArea` as never}
                    render={({ field }) => <BodyPartCombobox value={field.value || ""} onChange={field.onChange} />}
                  />
                </Field>
                <Field label="Frequency" className="sm:col-span-4">
                  <Input placeholder="e.g. 2x/week" {...form.register(`interventions.${idx}.frequency` as never)} />
                </Field>
                <Field label="Duration" className="sm:col-span-4">
                  <Input placeholder="e.g. 15 minutes" {...form.register(`interventions.${idx}.duration` as never)} />
                </Field>
                <Field label="Intensity" className="sm:col-span-4">
                  <Controller
                    control={form.control}
                    name={`interventions.${idx}.intensity` as never}
                    render={({ field }) => (
                      <Select value={field.value || ""} onValueChange={(v) => field.onChange(v)}>
                        <SelectTrigger className="w-full"><SelectValue placeholder="Select" /></SelectTrigger>
                        <SelectContent>
                          {INTERVENTION_INTENSITIES.map((i) => <SelectItem key={i} value={i}>{i}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </Field>
                <Field label="Instructions" className="sm:col-span-12">
                  <Input placeholder="Technique, sets and reps, settings…" {...form.register(`interventions.${idx}.instructions` as never)} />
                </Field>
              </div>
            </RowShell>
            );
          })}
          {fields.length === 0 ? (
            <EmptyStateCompact message="No interventions yet" />
          ) : null}
          {/* treatments are picked on the figure; with nothing on the body chart, they are added here instead */}
          {findings.length ? null : (
            <Button type="button" variant="outline" size="sm" className="w-full border-dashed" onClick={rows.add}>
              <AtomIcon name="Plus" className="mr-1.5 h-3.5 w-3.5" /> Add intervention
            </Button>
          )}
          </PlanBodyPicker>
        </div>
      </SectionCard>
  );
}

/** The plan's time frame in words, built from the schedule fields. */
function TimeFrameSummary({ form }: { form: Form }) {
  const [start, end, rate, total, unit, threshold] = useWatch({
    control: form.control,
    name: ["startDate", "endDate", "sessionsPerWeek", "expectedTotalSessions", "scheduleUnit", "reviewThresholdSessions"],
  });
  const day = (v: string) => { const [y, m, d] = v.split("-").map(Number); return new Date(y, m - 1, d); };
  // both ends count; rounding absorbs daylight-saving hours
  const days = start && end ? Math.round((day(end).getTime() - day(start).getTime()) / 86_400_000) + 1 : 0;
  const perPeriod = intOrNull(rate);
  const sessions = intOrNull(total);
  const reviewEvery = intOrNull(threshold) ?? 15;
  const details = [
    sessions ? `${sessions} ${sessions === 1 ? "session" : "sessions"}` : "",
    perPeriod ? frequencyLabel(perPeriod, unit) : "",
  ].filter(Boolean).join(" · ");
  // laid out like a field (label, then one input-height line) so it sits level with the dates beside it
  return (
    <Field label="Time frame" className="sm:col-span-2 lg:col-span-3">
      <div className="flex min-h-9 flex-wrap items-center gap-x-2.5 gap-y-1 text-sm" aria-live="polite">
        {days > 0 ? (
          <>
            <span className="rounded-full bg-navy-50 px-2.5 py-0.5 text-xs font-semibold text-navy-800">{durationLabel(days, unit)}</span>
            <span className="flex items-center gap-1.5 font-medium">
              {formatDate(day(start))}
              <span className="text-xs font-normal text-muted-foreground">to</span>
              {formatDate(day(end))}
            </span>
            {details ? <span className="text-xs text-muted-foreground">{details}</span> : null}
          </>
        ) : (
          <span className="text-xs text-muted-foreground">Add a start date, frequency and total sessions.</span>
        )}
      </div>
      {days > 0 && sessions && sessions >= reviewEvery ? (
        <p className="text-xs text-muted-foreground">Progress review every {reviewEvery} sessions.</p>
      ) : null}
    </Field>
  );
}

const SESSION_MINUTES = [15, 20, 30, 45, 60, 75, 90, 120];
/** "45 minutes", "1 hour", "1 hour 30 minutes" */
const minutesLabel = (n: number) => {
  const h = Math.floor(n / 60), m = n % 60;
  return [h ? `${h} hour${h > 1 ? "s" : ""}` : "", m ? `${m} minute${m > 1 ? "s" : ""}` : ""].filter(Boolean).join(" ");
};

export function ScheduleStep({ form, totals, onApplyTotal }: {
  form: Form; totals: { counts: number[]; longest: number; sum: number }; onApplyTotal: (source: "longest" | "sum") => void;
}) {
  const totalSource = useWatch({ control: form.control, name: "totalSource" });
  // recalculated only when one of its inputs is changed, so opening a saved plan never alters it
  const recalcEnd = () => {
    const [start, rate, total, per] = form.getValues(["startDate", "sessionsPerWeek", "expectedTotalSessions", "scheduleUnit"]);
    form.setValue("endDate", expectedEndDate(start, rate, total, per), { shouldDirty: true });
  };
  const unit = useWatch({ control: form.control, name: "scheduleUnit" });
  const rate = useWatch({ control: form.control, name: "sessionsPerWeek" });
  // up to 7 a week or 12 a month; a saved number outside that stays listed
  const usual = Array.from({ length: unit === "MONTH" ? 12 : 7 }, (_, i) => i + 1);
  const saved = intOrNull(rate);
  const frequencies = saved && !usual.includes(saved) ? [...usual, saved] : usual;
  const expected = useWatch({ control: form.control, name: "expectedTotalSessions" });
  // a total changed by hand stops following the objective timelines
  const typedTotal = () => {
    form.setValue("totalSource", "manual");
    recalcEnd();
  };
  const step = (by: number) => {
    form.setValue("expectedTotalSessions", String(Math.max(1, (intOrNull(form.getValues("expectedTotalSessions")) ?? 0) + by)), { shouldDirty: true });
    typedTotal();
  };
  const duration = useWatch({ control: form.control, name: "sessionDurationMin" });
  const savedDuration = intOrNull(duration);
  // a saved time that isn't one of the usual ones stays listed
  const durations = savedDuration && !SESSION_MINUTES.includes(savedDuration) ? [...SESSION_MINUTES, savedDuration].sort((a, b) => a - b) : SESSION_MINUTES;
  const pickUnit = (v: ScheduleUnit) => {
    form.setValue("scheduleUnit", v, { shouldDirty: true });
    recalcEnd();
  };
  return (
      <SectionCard title="Session schedule" icon="CalendarClock" description="Planned frequency, volume and review cadence">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 *:min-w-0">
          <Field label="Schedule">
            <div className="flex gap-1 rounded-md border bg-muted/40 p-1" role="radiogroup" aria-label="Schedule">
              {SCHEDULE_UNITS.map((u) => (
                <button
                  key={u} type="button" role="radio" aria-checked={unit === u} onClick={() => pickUnit(u)}
                  className={cn("h-7 flex-1 rounded text-sm font-medium transition-colors", unit === u ? "bg-white text-navy-800 shadow-sm" : "text-muted-foreground hover:text-foreground")}
                >
                  {u === "WEEK" ? "Weekly" : "Monthly"}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Frequency">
            <Select value={rate || ""} onValueChange={(v) => { form.setValue("sessionsPerWeek", v === "none" ? "" : v, { shouldDirty: true }); recalcEnd(); }}>
              <SelectTrigger className="w-full"><SelectValue placeholder={`How often a ${periodName(unit)}`} /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Not set</SelectItem>
                {frequencies.map((n) => (
                  <SelectItem key={n} value={String(n)}>{n === 1 ? "Once" : n === 2 ? "Twice" : `${n}×`} a {periodName(unit)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Expected total sessions">
            <div className="flex w-full gap-1">
              <Button type="button" variant="outline" size="icon" className="shrink-0" aria-label="One session fewer" disabled={(intOrNull(expected) ?? 0) <= 1} onClick={() => step(-1)}>
                <AtomIcon name="Minus" className="h-4 w-4" />
              </Button>
              <Input
                type="number" min="1" placeholder="e.g. 24" aria-label="Expected total sessions"
                // the arrow buttons either side do the stepping
                className="min-w-0 flex-1 text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                {...form.register("expectedTotalSessions", { onChange: typedTotal })}
              />
              <Button type="button" variant="outline" size="icon" className="shrink-0" aria-label="One session more" onClick={() => step(1)}>
                <AtomIcon name="Plus" className="h-4 w-4" />
              </Button>
            </div>
          </Field>
          <Field label="Session duration">
            <Select value={duration || ""} onValueChange={(v) => form.setValue("sessionDurationMin", v === "none" ? "" : v, { shouldDirty: true })}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Select time" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Not set</SelectItem>
                {durations.map((n) => <SelectItem key={n} value={String(n)}>{minutesLabel(n)}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Review threshold (sessions)">
            <Input type="number" min="1" placeholder="Clinic default (15)" {...form.register("reviewThresholdSessions")} />
            {/* <p className="text-xs text-muted-foreground">Leave empty to use the clinic setting (15).</p> */}
          </Field>
          <Field label="Start date" className="lg:col-start-1">
            <Input type="date" {...form.register("startDate", { onChange: recalcEnd })} />
          </Field>
          <Field label="End date (expected)">
            <Input type="date" readOnly tabIndex={-1} className="bg-muted text-muted-foreground" {...form.register("endDate")} />
            <p className="text-xs text-muted-foreground">Auto calculated end date.</p>
          </Field>
          <TimeFrameSummary form={form} />
          {/* a choice only when adding up would differ from the longest */}
          {totals.sum > totals.longest ? (
            <div className="col-span-full flex flex-wrap items-center gap-2 rounded-lg border border-navy-200 bg-navy-50 px-3 py-2 text-xs text-navy-900">
              <span>
                Objective timelines: {totals.counts.join(", ")} sessions.
                {totalSource === "manual" ? " The total above was typed by you." : ""}
              </span>
              {([["longest", `Longest (${totals.longest})`], ["sum", `Add up (${totals.sum})`]] as const).map(([source, label]) => (
                <button
                  key={source} type="button" aria-pressed={totalSource === source} onClick={() => onApplyTotal(source)}
                  className={cn("rounded-full border px-2.5 py-1 font-medium", totalSource === source ? "border-navy-800 bg-navy-800 text-white" : "border-navy-200 bg-white")}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </SectionCard>
  );
}

export function PrecautionsStep({ form }: { form: Form }) {
  return (
      <SectionCard title="Precautions & recommendations" icon="ShieldAlert" description="Safety information copied to every session and the discharge summary">
        <div className="grid gap-3 md:grid-cols-2 *:min-w-0">
          {([
            ["contraindications", "Contraindications"],
            ["restrictions", "Restrictions"],
            ["activitiesToAvoid", "Activities to avoid"],
            ["specialPrecautions", "Special precautions"],
            ["patientRecommendations", "Patient recommendations"],
            ["referralInstructions", "Referral instructions"],
          ] as const).map(([key, label]) => (
            <div key={key} className="space-y-1.5">
              <Label>{label}</Label>
              <Textarea rows={2} placeholder="Optional" {...form.register(key as never)} />
            </div>
          ))}
        </div>
      </SectionCard>
  );
}

export function ReviewStep({ form, mode, objectives, interventions, perWeek, unit, total, duration, start, end, diagnosisLabel, findings, diagnoses }: {
  form: Form; mode: "create" | "edit" | "revise";
  objectives: FormValues["objectives"] | undefined; interventions: FormValues["interventions"] | undefined;
  perWeek: string; unit: string; total: string; duration: string; start: string; end: string; diagnosisLabel: string;
  findings: BodyFinding[]; diagnoses: DiagnosisDraft[];
}) {
  return (
      <SectionCard title="Review & save" icon="CheckCircle2" description="Confirm the plan before saving">
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 text-xs">
            <Badge variant="outline" className="bg-navy-50 text-navy-800">{objectives?.length ?? 0} objectives</Badge>
            <Badge variant="outline" className="bg-navy-50 text-navy-800">{interventions?.length ?? 0} interventions</Badge>
            {intOrNull(perWeek) ? <Badge variant="outline">{frequencyLabel(intOrNull(perWeek)!, unit)}</Badge> : null}
            {intOrNull(total) ? <Badge variant="outline">{intOrNull(total)} total sessions</Badge> : null}
            {intOrNull(duration) ? <Badge variant="outline">{intOrNull(duration)} min each</Badge> : null}
            {start ? <Badge variant="outline">from {start}</Badge> : null}
            {end ? <Badge variant="outline">to {end}</Badge> : null}
          </div>
          {mode === "create" ? (
            <p className="text-sm text-muted-foreground">
              Diagnosis: <span className="font-medium text-foreground">{diagnosisLabel}</span>
            </p>
          ) : null}
          {findings.length ? <BodySummary findings={findings} diagnoses={diagnoses} /> : null}
          {(objectives || []).length > 0 ? (
            <div>
              <p className="label-caps mb-1.5">Objectives</p>
              <ul className="space-y-1">
                {(objectives || []).map((o, i) => (
                  <li key={i} className="text-sm text-foreground">• {o?.description}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {(interventions || []).length > 0 ? (
            <div>
              <p className="label-caps mb-1.5">Interventions</p>
              <div className="flex flex-wrap gap-1.5">
                {(interventions || []).map((iv, i) => (
                  iv?.name ? <Badge key={i} variant="outline">{iv.name}{iv.frequency ? ` · ${iv.frequency}` : ""}</Badge> : null
                ))}
              </div>
            </div>
          ) : null}
          {mode === "revise" ? (
            <Field label={<>Change reason <span className="text-rose-500">*</span></>}>
              <Textarea
                rows={3}
                placeholder="Why is this revision needed? (recorded in the audit trail)"
                {...form.register("changeReason")}
              />
              <ErrText form={form} name="changeReason" />
            </Field>
          ) : null}
        </div>
      </SectionCard>
  );
}
