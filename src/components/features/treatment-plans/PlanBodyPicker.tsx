"use client";
// The body figure in the plan: pick an affected part on the left, give it interventions on the right.
// The plan's interventions (children) are listed on the right, under the picker.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { AtomIcon } from "@/components/atoms/icon";
import { partsIn, partsLabel, type BodyFinding } from "@/lib/body-findings";
import { PLAN_INTERVENTIONS } from "@/lib/constants";
import { BodyOutline } from "../assessments/BodyOutline";
import { emptyIntervention, type FormValues } from "./plan-form-schema";

type Row = FormValues["interventions"][number];
const MAX_ROWS = 30;

export function PlanBodyPicker({ findings, rows, onChange, children }: {
  /** current findings of the areas this case covers; only these parts can be picked */
  findings: BodyFinding[];
  rows: Row[];
  onChange: (rows: Row[]) => void;
  children: React.ReactNode;
}) {
  const [part, setPart] = useState("");
  const [custom, setCustom] = useState("");
  const recorded = new Map(findings.map((f) => [f.part, f.pain ?? null]));
  const found = findings.find((f) => f.part === part);
  // every part a target area could be naming
  const known = [...findings.filter((f) => f.part !== part), { part, signs: [], notes: "" }];
  const covers = (row: Row) => !!part && partsIn(row.targetArea, known).includes(part);
  const mine = rows.filter((r) => r.name.trim() && covers(r));
  const chosen = (name: string) => mine.find((r) => r.name.toLowerCase() === name.toLowerCase());
  const full = rows.filter((r) => r.name.trim()).length >= MAX_ROWS;

  const add = (name: string) => {
    if (!name.trim() || chosen(name) || full) return;
    onChange([...rows.filter((r) => r.name.trim()), { ...emptyIntervention, name: name.trim(), targetArea: part }]);
  };
  // taking it off this part leaves it on any other part the same row covers
  const remove = (name: string) => onChange(rows.flatMap((r) => {
    if (r.name !== name || !covers(r)) return [r];
    const others = partsIn(r.targetArea, known).filter((p) => p !== part);
    return others.length ? [{ ...r, targetArea: partsLabel(others) }] : [];
  }));
  const addCustom = () => { add(custom); setCustom(""); };

  // built-in treatments, then any other already on this part
  const names = [...PLAN_INTERVENTIONS, ...mine.map((r) => r.name).filter((n) => !(PLAN_INTERVENTIONS as readonly string[]).includes(n))];

  return (
    <div className="grid gap-5 md:grid-cols-[260px_minmax(0,1fr)] lg:grid-cols-[280px_minmax(0,1fr)] *:min-w-0">
      {/* stays in view while the list beside it grows */}
      <div className="self-start md:sticky md:top-28">
        <BodyOutline active={part ? [part] : []} recorded={recorded} recordedOnly onSelect={(name) => setPart((p) => (p === name ? "" : name))} />
      </div>

      <div className="space-y-3">
        {part ? (
          <div className="space-y-3 rounded-lg border p-4">
            <div>
              <h3 className="text-sm font-semibold">{part}</h3>
              <p className="text-xs text-muted-foreground">
                {found ? [found.diagnosis, found.pain != null ? `pain ${found.pain}/10` : "", found.signs.join(", "), found.notes].filter(Boolean).join(" · ") : null}
              </p>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="outline" className="w-full justify-between font-normal">
                  {mine.length ? `${mine.length} selected` : "Select interventions…"}
                  <AtomIcon name="ChevronDown" className="h-4 w-4 opacity-60" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-(--radix-dropdown-menu-trigger-width)">
                {names.map((name) => {
                  const row = chosen(name);
                  return (
                    <DropdownMenuCheckboxItem
                      key={name} checked={!!row} disabled={!row && full}
                      // stays open so several can be ticked
                      onSelect={(e) => e.preventDefault()}
                      onCheckedChange={() => (row ? remove(row.name) : add(name))}
                    >
                      {name}
                    </DropdownMenuCheckboxItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
            <div className="flex gap-2">
              <Input
                aria-label={`Another intervention for ${part}`} placeholder="Not in the list? Type it…" maxLength={120}
                value={custom} onChange={(e) => setCustom(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addCustom(); } }}
              />
              <Button type="button" variant="outline" onClick={addCustom} disabled={!custom.trim() || full}>Add</Button>
            </div>
            {full ? <p className="text-xs text-muted-foreground">The plan has its maximum of 30 interventions.</p> : null}
          </div>
        ) : (
          <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            {findings.length ? "Select an affected part on the body to give it an intervention." : "The assessment recorded nothing on the body chart. Add interventions below."}
          </p>
        )}
        {children}
      </div>
    </div>
  );
}
