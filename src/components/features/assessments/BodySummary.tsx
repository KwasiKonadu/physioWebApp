"use client";
// The body chart read back: the figures coloured by pain, and beside them each diagnosis with what was found on its parts.

import { useState } from "react";
import { diagnosesFromChart, groupFindings, partsIn, type BodyFinding } from "@/lib/body-findings";
import { labelize } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { BodyOutline } from "./BodyOutline";
import { PAIN_TONES } from "./AssessmentFormParts";
import type { DiagnosisDraft } from "./assessments-api";

export function BodySummary({ findings, diagnoses }: { findings: BodyFinding[]; diagnoses: DiagnosisDraft[] }) {
  const [active, setActive] = useState<string[]>([]);
  const recorded = new Map<string, number | null>(findings.map((f) => [f.part, f.pain ?? null]));
  // picking the same parts again puts them down
  const pick = (parts: string[]) => setActive((a) => (a.join() === parts.join() ? [] : parts));

  // one card per diagnosis, then the parts no diagnosis covers yet
  const linked = diagnoses.map((d) => ({ d, parts: partsIn(d.bodyPart, findings) })).filter((x) => x.parts.length);
  const covered = new Set(linked.flatMap((x) => x.parts));
  const cards = [
    ...linked,
    ...groupFindings(findings.filter((f) => !covered.has(f.part))).map((g) => ({ d: null, parts: g.parts })),
  ];
  // notes copied from the chart would only repeat the findings shown above them
  const copied = new Set(diagnosesFromChart(findings).map((d) => d.explanation));

  return (
    <div className="grid gap-5 xl:grid-cols-[360px_minmax(0,1fr)] *:min-w-0">
      <BodyOutline
        active={active} recorded={recorded} recordedOnly
        onSelect={(part) => pick(cards.find((c) => c.parts.includes(part))?.parts ?? [])}
      />
      <ul className="space-y-3">
        {cards.map(({ d, parts }, i) => {
          const on = parts.every((p) => active.includes(p));
          const groups = groupFindings(findings.filter((f) => parts.includes(f.part)));
          return (
            <li key={i}>
              <button type="button" aria-pressed={on} onClick={() => pick(parts)} className={cn("w-full space-y-2 rounded-lg border px-3 py-2 text-left", on ? "border-navy-800 bg-navy-50" : "hover:bg-muted/60")}>
                <span className="block">
                  <span className="block text-sm font-semibold">{d ? d.title || "Diagnosis title not entered" : groups[0].label}</span>
                  <span className="block text-xs text-muted-foreground">
                    {d
                      ? [d.category ? labelize(d.category) : "Category not chosen", d.affectedSide && d.affectedSide !== "N/A" ? labelize(d.affectedSide) : "", d.severity ? labelize(d.severity) : ""].filter(Boolean).join(" · ")
                      : "No diagnosis added"}
                  </span>
                </span>
                {groups.map((g) => (
                  <span key={g.label} className="flex items-start gap-2">
                    <span className={cn("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full", g.pain == null ? "bg-slate-400" : PAIN_TONES[g.pain])} />
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="block">{[g.label, g.pain != null ? `pain ${g.pain}/10` : "", g.signs.join(", ")].filter(Boolean).join(" · ")}</span>
                      {g.notes ? <span className="block whitespace-pre-wrap text-muted-foreground">{g.notes}</span> : null}
                    </span>
                  </span>
                ))}
                {d?.explanation && !copied.has(d.explanation) ? (
                  <span className="block border-t pt-2 text-sm">
                    <span className="block text-xs font-medium text-muted-foreground">Medical assessment</span>
                    <span className="whitespace-pre-wrap">{d.explanation}</span>
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
