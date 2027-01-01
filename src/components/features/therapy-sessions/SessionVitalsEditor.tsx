"use client";
// Vitals for one phase of a session (START or END): "pick a vital, enter value, Add" list, plus an overall pain slider when asked for.
// At the END, whatever was measured at the start is already listed and only needs its new value.

import { useEffect, useState } from "react";
import { Controller, type Control, type UseFormReturn } from "react-hook-form";
import { AtomIcon } from "@/components/atoms/icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { FormValues, OTHER_VITAL, VITAL_TYPES, VitalPhase } from "./session-form";
import { useVitalTypes } from "./useVitalTypes";

export function SessionVitalsEditor({ form, phase, flushRef, showPain }: {
  form: UseFormReturn<FormValues>; phase: VitalPhase;
  /** one overall pain level, for patients with no affected areas to score */
  showPain?: boolean;
  /** lets a pop-up keep a value that was typed but not yet added */
  flushRef?: React.MutableRefObject<(() => void) | null>;
}) {
  const painField = phase === "START" ? "painLevel" : "painLevelEnd";
  const [type, setType] = useState<string>(VITAL_TYPES[0].name);
  const [custom, setCustom] = useState("");
  const [value, setValue] = useState("");
  const [unit, setUnit] = useState("");

  const saved = useVitalTypes();
  // the built-in types, then the ones the clinic has added
  const types: { name: string; unit: string | null; hint?: string }[] = [...VITAL_TYPES, ...saved];
  const preset = types.find((t) => t.name === type);
  const isOther = type === OTHER_VITAL;
  const all = form.watch("vitals");
  const startPain = form.watch("painLevel");
  // measures taken at the start, shown as ready-made fields when recording the end
  const taken = phase === "END" ? all.filter((v, i) => v.phase === "START" && all.findIndex((x) => x.phase === "START" && x.name === v.name) === i) : [];
  const takenNames = new Set(taken.map((v) => v.name));
  const mine = all.map((v, index) => ({ v, index })).filter((x) => x.v.phase === phase && !takenNames.has(x.v.name));
  const name = isOther ? custom.trim() : type;
  const canAdd = name.length > 0 && value.trim().length > 0;

  const add = () => {
    if (!canAdd) return;
    // typing the name of a known type under "Other" records it as that type
    const known = isOther ? types.find((t) => t.name.toLowerCase() === name.toLowerCase()) : preset;
    upsert(known?.name ?? name, value.trim(), (known ? known.unit : unit.trim()) || null);
    setValue(""); setCustom(""); setUnit("");
  };
  /** one value per measure and phase; clearing it removes the entry */
  function upsert(vital: string, next: string, vitalUnit: string | null) {
    const current = form.getValues("vitals");
    const at = current.findIndex((v) => v.phase === phase && v.name === vital);
    const entry = { phase, name: vital, value: next, unit: vitalUnit };
    const updated = !next ? current.filter((_, i) => i !== at) : at >= 0 ? current.map((v, i) => (i === at ? entry : v)) : [...current, entry];
    form.setValue("vitals", updated, { shouldDirty: true });
  }
  useEffect(() => { if (flushRef) flushRef.current = add; });
  const remove = (index: number) => form.setValue("vitals", all.filter((_, i) => i !== index), { shouldDirty: true });

  return (
    <div className="space-y-4">
      {showPain ? (
        <Controller
          control={form.control as Control<FormValues>}
          name={painField}
          render={({ field }) => (
            <div>
              <div className="mb-2 flex items-center justify-between">
                <Label>
                  Pain level (0–10)
                  {phase === "END" && startPain !== null ? <span className="font-normal text-muted-foreground">· at start {startPain}/10</span> : null}
                </Label>
                <span className="flex items-center gap-2">
                  <span className={cn("text-sm font-medium", field.value === null ? "text-muted-foreground" : "text-navy-800")}>
                    {field.value === null ? "Not recorded" : `${field.value}/10`}
                  </span>
                  {field.value !== null ? (
                    <button type="button" className="text-xs text-muted-foreground underline" onClick={() => field.onChange(null)}>clear</button>
                  ) : null}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-muted-foreground">0</span>
                <Slider value={[field.value ?? 5]} min={0} max={10} step={1} onValueChange={(v) => field.onChange(v[0])} className="flex-1" />
                <span className="text-xs text-muted-foreground">10</span>
              </div>
            </div>
          )}
        />
      ) : null}

      {taken.length ? (
        <div className="space-y-2">
          {taken.map((v) => (
            <div key={v.name} className="flex flex-wrap items-center gap-2">
              <div className="w-44 min-w-0">
                <p className="truncate text-sm font-medium">{v.name}</p>
                <p className="text-xs text-muted-foreground">at start {v.value}{v.unit ? ` ${v.unit}` : ""}</p>
              </div>
              <Input
                className="min-w-24 flex-1"
                aria-label={`${v.name} at the end of the session`}
                placeholder={VITAL_TYPES.find((t) => t.name === v.name)?.hint ?? "Value"}
                value={all.find((x) => x.phase === "END" && x.name === v.name)?.value ?? ""}
                onChange={(e) => upsert(v.name, e.target.value, v.unit)}
              />
              <span className="w-20 text-xs text-muted-foreground">{v.unit}</span>
            </div>
          ))}
        </div>
      ) : null}

      <div className="space-y-2">
        <Label>{taken.length ? "Add another vital" : "Add a vital"}</Label>
        <div className="flex flex-wrap gap-2">
          <Select value={type} onValueChange={setType}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              {types.map((t) => <SelectItem key={t.name} value={t.name}>{t.name}</SelectItem>)}
              <SelectItem value={OTHER_VITAL}>Other…</SelectItem>
            </SelectContent>
          </Select>
          {isOther ? <Input className="w-36" placeholder="Name" value={custom} onChange={(e) => setCustom(e.target.value)} /> : null}
          <Input
            className="min-w-24 flex-1"
            placeholder={preset?.hint ?? "Value"}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          />
          {isOther ? <Input className="w-24" placeholder="Unit" value={unit} onChange={(e) => setUnit(e.target.value)} /> : (
            <span className="flex items-center text-xs text-muted-foreground">{preset?.unit}</span>
          )}
          <Button type="button" variant="outline" onClick={add} disabled={!canAdd}>
            <AtomIcon name="Plus" className="h-4 w-4" /> Add
          </Button>
        </div>
      </div>

      {mine.length ? (
        <ul className="divide-y rounded-lg border">
          {mine.map(({ v, index }) => (
            <li key={index} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <span className="text-muted-foreground">{v.name}</span>
              <span className="flex items-center gap-2">
                <span className="font-medium">{v.value}{v.unit ? ` ${v.unit}` : ""}</span>
                <button type="button" aria-label={`Remove ${v.name}`} onClick={() => remove(index)} className="text-muted-foreground hover:text-rose-600">
                  <AtomIcon name="X" className="h-4 w-4" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      ) : taken.length ? null : <p className="text-xs text-muted-foreground">No vitals added yet.</p>}
    </div>
  );
}
