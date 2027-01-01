"use client";
// Pain and a note for each affected area, as the session starts or ends. No figure: the areas are already known.
import { useState } from "react";
import { AtomIcon } from "@/components/atoms/icon";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { BodyFinding, BodyState } from "@/lib/body-findings";
import { cn } from "@/lib/utils";
import { PainSlider } from "../assessments/AssessmentFormParts";
import type { VitalPhase } from "./session-form";

export function AreaPainFields({ parts, findings, previous, phase, onChange }: {
  parts: string[];
  /** what has been entered for this session */
  findings: BodyFinding[];
  /** what was last recorded per part */
  previous: Map<string, BodyState>;
  phase: VitalPhase;
  onChange: (findings: BodyFinding[]) => void;
}) {
  // areas start closed; several can be open at once
  const [open, setOpen] = useState<string[]>([]);
  const toggle = (part: string) => setOpen((o) => (o.includes(part) ? o.filter((p) => p !== part) : [...o, part]));
  const key = phase === "START" ? "pain" : "painEnd";
  const update = (part: string, change: Partial<BodyFinding>) => {
    const entry = findings.find((f) => f.part === part);
    const last = previous.get(part);
    // the diagnosis and signs carry over from what was found before
    const next: BodyFinding = { ...(entry ?? { part, diagnosis: last?.diagnosis, signs: last?.signs ?? [], notes: "" }), ...change };
    // an area with nothing entered for this session is left out
    const kept = next.pain != null || next.painEnd != null || !!next.notes || !!next.resolved;
    onChange(entry ? findings.flatMap((f) => (f.part === part ? (kept ? [next] : []) : [f])) : kept ? [...findings, next] : findings);
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Record the pain for each affected area{phase === "END" ? " after treatment" : ""}.</p>
      {parts.map((part) => {
        const entry = findings.find((f) => f.part === part);
        const last = previous.get(part);
        const before = phase === "END" && entry?.pain != null ? `at start ${entry.pain}/10` : last?.pain != null ? `last ${last.pain}/10` : "";
        const diagnosis = entry?.diagnosis ?? last?.diagnosis;
        const shown = open.includes(part);
        // what has been entered shows on the closed row
        const entered = [entry?.[key] != null ? `pain ${entry[key]}/10` : "", entry?.resolved ? "resolved" : ""].filter(Boolean).join(" · ");
        return (
          <div key={part} className="rounded-lg border">
            <button type="button" aria-expanded={shown} onClick={() => toggle(part)} className="flex w-full items-center gap-2 p-3 text-left">
              <span className="min-w-0 flex-1 text-sm font-semibold">
                {part}
                <span className="font-normal text-muted-foreground">{[diagnosis, before].filter(Boolean).map((x) => ` · ${x}`).join("")}</span>
              </span>
              {entered ? <span className="shrink-0 rounded-full bg-navy-50 px-2 py-0.5 text-xs font-medium text-navy-800">{entered}</span> : null}
              <AtomIcon name="ChevronDown" className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", shown && "rotate-180")} />
            </button>
            {shown ? (
              <div className="space-y-2 px-3 pb-3">
                <PainSlider label="Pain" value={entry?.[key] ?? undefined} onChange={(v) => update(part, { [key]: v })} />
                <Input
                  aria-label={`Note on ${part}`} placeholder="Note (optional)" maxLength={2000}
                  value={entry?.notes ?? ""} onChange={(e) => update(part, { notes: e.target.value })}
                />
                {phase === "END" ? (
                  <div className="flex items-center gap-2">
                    <Switch id={`resolved-${part}`} checked={!!entry?.resolved} onCheckedChange={(on) => update(part, { resolved: on })} />
                    <Label htmlFor={`resolved-${part}`} className="text-sm">Resolved</Label>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
