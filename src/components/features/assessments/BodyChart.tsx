"use client";
// Body chart with a form beside it: pick a part (or several), record what was found, then pick the next.

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { AtomIcon } from "@/components/atoms/icon";
import { cn } from "@/lib/utils";
import { BodyOutline } from "./BodyOutline";
import { PainSlider, PAIN_TONES } from "./AssessmentFormParts";
import { CreatableCombobox } from "./CreatableCombobox";
import * as API from "./assessments-api";
import type { BodyFinding } from "./assessments-api";
import { POSSIBLE_DIAGNOSES, REGIONS, areaOf, formatDiagnosis, groupFindings, hasFinding, partsLabel, type BodyState } from "@/lib/body-findings";
import { formatDate } from "@/lib/format";

const SIGNS = ["Tenderness", "Swelling", "Stiffness", "Weakness", "Numbness", "Bruising"];

const NONE = new Map<string, BodyState>();

/** `previous` is what was last recorded per part; given during a session, where parts can also be resolved. */
export function BodyChart({ findings, onChange, previous }: {
  findings: BodyFinding[]; onChange: (v: BodyFinding[]) => void; previous?: Map<string, BodyState>;
}) {
  const earlier = previous ?? NONE;
  const [active, setActive] = useState<string[]>([]);
  const [multiple, setMultiple] = useState(false);
  const assessed = findings.filter(hasFinding);
  // colours: what was recorded before, overridden by what is entered now; resolved parts lose theirs
  const latest = new Map<string, BodyFinding>([...earlier.values(), ...assessed].map((f) => [f.part, f]));
  const recorded = new Map<string, number | null>([...latest.values()].filter((f) => !f.resolved).map((f) => [f.part, f.pain ?? null]));
  const entered = new Set(assessed.map((f) => f.part));
  const carried = [...earlier.values()].filter((f) => !f.resolved && !entered.has(f.part));
  const recordedQ = API.useRecordedDiagnoses();
  // in a session only the affected parts are offered; with nothing recorded yet, the whole body is
  const affectedOnly = [...earlier.values()].some((f) => !f.resolved);
  // a part marked resolved today stays on the figure, so it can still be picked and undone
  if (affectedOnly) for (const f of assessed) if (f.resolved && earlier.has(f.part)) recorded.set(f.part, null);

  const blank = (part: string): BodyFinding => ({ part, signs: [], notes: "" });
  const selected = active.map((part) => findings.find((f) => f.part === part) ?? blank(part));
  // a session records only pain and a note: the diagnosis and signs carry over from what was found before
  const withDiagnosis = (f: BodyFinding) => {
    const last = earlier.get(f.part);
    return !entered.has(f.part) && last && !last.resolved ? { ...f, diagnosis: last.diagnosis, signs: last.signs } : f;
  };
  // what the form shows: a value only when every selected part has the same one
  const shared = <T,>(get: (f: BodyFinding) => T): T | undefined =>
    selected.every((f) => get(f) === get(selected[0])) ? selected[0] && get(selected[0]) : undefined;
  const notesDiffer = shared((f) => f.notes) === undefined && active.length > 1;

  // clicking a selected part again unselects it; what was recorded stays.
  // Whole regions and specific parts are never selected together: picking one kind drops the other.
  const select = (name: string) => setActive((a) => {
    if (a.includes(name)) return a.filter((n) => n !== name);
    const sameKind = a.every((n) => REGIONS.includes(n) === REGIONS.includes(name));
    return multiple && sameKind ? [...a, name] : [name];
  });
  // a group of parts is picked, or put down, together
  const selectGroup = (parts: string[]) => {
    if (parts.length === 1) return select(parts[0]);
    setMultiple(true);
    setActive((a) => (a.length === parts.length && parts.every((p) => a.includes(p)) ? [] : parts));
  };
  const toggleMultiple = (on: boolean) => {
    setMultiple(on);
    if (!on) setActive((a) => a.slice(-1));
  };

  // changes only what was edited, on each selected part; an entry left empty is dropped
  const update = (change: (f: BodyFinding) => Partial<BodyFinding>) => {
    const next = new Map(selected.map(withDiagnosis).map((f) => [f.part, { ...f, ...change(f) }]));
    const added = [...next.values()].filter((f) => !findings.some((o) => o.part === f.part));
    onChange([...findings.map((f) => next.get(f.part) ?? f), ...added].filter(hasFinding));
  };

  // suggested for the selected areas, then names recorded before, including ones not saved yet
  const areas = active.map(areaOf);
  const options = [...new Set([
    ...areas.flatMap((area) => POSSIBLE_DIAGNOSES[area] ?? []),
    ...(recordedQ.data ?? []).filter((d) => areas.includes(d.area)).map((d) => d.name),
    ...findings.filter((f) => areas.includes(areaOf(f.part))).flatMap((f) => (f.diagnosis ? [f.diagnosis] : [])),
  ])];
  const title = partsLabel(active);

  return (
    <div className="grid gap-5 xl:grid-cols-[360px_minmax(0,1fr)] *:min-w-0">
      <BodyOutline active={active} recorded={recorded} recordedOnly={affectedOnly} onSelect={select} />

      <div className="space-y-4">
        {previous ? null : (
          <div className="flex items-center gap-2">
            <Switch id="body-multiple" checked={multiple} onCheckedChange={toggleMultiple} />
            <Label htmlFor="body-multiple" className="text-sm">Select multiple</Label>
          </div>
        )}

        {active.length ? (
          <div className="space-y-3 rounded-lg border p-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold">{title}</h3>
              {active.some((part) => entered.has(part)) ? (
                <Button type="button" variant="ghost" size="sm" onClick={() => update(() => ({ pain: undefined, diagnosis: "", signs: [], notes: "", resolved: false }))}>
                  <AtomIcon name="X" className="h-4 w-4" />Clear
                </Button>
              ) : null}
            </div>
            {active.length > 1 ? <p className="text-xs text-muted-foreground">What you enter here is recorded on each selected part.</p> : null}
            {active.map((part) => {
              const last = earlier.get(part);
              if (!last) return null;
              return (
                <p key={part} className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{part}, last recorded {formatDate(last.date)}:</span>{" "}
                  {[last.resolved ? "Resolved" : "", last.diagnosis, last.pain != null ? `pain ${last.pain}/10` : "", last.signs.join(", "), last.notes].filter(Boolean).join(" · ")}
                </p>
              );
            })}
            {previous ? null : (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground">Possible diagnosis</p>
                <CreatableCombobox
                  key={title} value={shared((f) => f.diagnosis ?? "") ?? ""} onChange={(v) => update(() => ({ diagnosis: v }))}
                  options={options} format={formatDiagnosis}
                  placeholder="Select or type a diagnosis…" emptyText="Type to add a diagnosis"
                />
              </div>
            )}
            <PainSlider label="Pain" value={shared((f) => f.pain) ?? undefined} onChange={(v) => update(() => ({ pain: v }))} />
            {previous ? null : (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Signs">
                {SIGNS.map((sign) => {
                  const on = selected.every((f) => f.signs.includes(sign));
                  return (
                    <button
                      key={sign} type="button" aria-pressed={on}
                      onClick={() => update((f) => ({ signs: on ? f.signs.filter((s) => s !== sign) : [...new Set([...f.signs, sign])] }))}
                      className={cn("rounded-full border px-3 py-1 text-xs font-medium", on ? "border-navy-800 bg-navy-50 text-navy-800" : "text-muted-foreground hover:bg-muted/60")}
                    >
                      {sign}
                    </button>
                  );
                })}
              </div>
            )}
            <Textarea
              rows={previous ? 2 : 4} maxLength={2000} aria-label={previous ? `Note on ${title}` : `Assessment of ${title}`}
              placeholder={notesDiffer ? "Notes differ between these parts. Typing here replaces them." : previous ? "Note (optional)" : active.length > 1 ? "Assessment of these parts" : "Assessment of this part"}
              value={shared((f) => f.notes) ?? ""} onChange={(e) => { const notes = e.target.value; update(() => ({ notes })); }}
            />
            {previous ? (
              <div className="flex items-center gap-2">
                <Switch id="body-resolved" checked={selected.every((f) => !!f.resolved)} onCheckedChange={(on) => update(() => ({ resolved: on }))} />
                <Label htmlFor="body-resolved" className="text-sm">Resolved</Label>
              </div>
            ) : null}
          </div>
        ) : (
          <p className={cn("text-sm text-muted-foreground", !previous && "rounded-lg border border-dashed p-4")}>{previous ? (affectedOnly ? "Select an affected part to record an update." : "Select a part on the body to record an update.") : "Select a part on the body to record its assessment."}</p>
        )}

        {assessed.length ? (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">{previous ? "Updated in this session" : "Assessed parts"} ({assessed.length})</p>
            <div className="flex flex-wrap gap-2">
              {groupFindings(assessed).map(({ parts, label, pain, diagnosis }) => (
                <Button key={label} type="button" size="sm" className="h-auto min-h-8 whitespace-normal text-left" variant={parts.every((p) => active.includes(p)) ? "secondary" : "outline"} onClick={() => selectGroup(parts)}>
                  <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", pain == null ? "bg-slate-400" : PAIN_TONES[pain])} />
                  {diagnosis ? `${label}: ${diagnosis}` : label}
                </Button>
              ))}
            </div>
          </div>
        ) : null}

        {carried.length ? (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">Current, not updated in this session ({carried.length})</p>
            <div className="flex flex-wrap gap-2">
              {carried.map(({ part, pain, date }) => (
                <Button key={part} type="button" size="sm" variant={active.includes(part) ? "secondary" : "outline"} onClick={() => select(part)}>
                  <span className={cn("h-2.5 w-2.5 rounded-full", pain == null ? "bg-slate-400" : PAIN_TONES[pain])} />
                  {part} · {formatDate(date)}
                </Button>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
