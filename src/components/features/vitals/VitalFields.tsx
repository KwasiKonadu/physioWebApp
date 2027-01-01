"use client";
// Vital sign fields built as you go: pick a vital to add its field, or make a new type.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AtomIcon } from "@/components/atoms/icon";
import { STANDARD_VITALS } from "@/lib/assessment-vitals";
import { cn } from "@/lib/utils";
import { useVitalTypes } from "../therapy-sessions/useVitalTypes";

export interface VitalRow { name: string; unit: string | null; value: string }

const NEW_TYPE = "__new__";
// offered alongside the standard ones without having to be created first
const COMMON = [{ name: "Blood glucose", unit: "mmol/L" }];
const standard = (name: string) => STANDARD_VITALS.find((s) => s.name === name);

export function VitalFields({ rows, onChange, className }: { rows: VitalRow[]; onChange: (rows: VitalRow[]) => void; className?: string }) {
  const saved = useVitalTypes();
  const [added, setAdded] = useState("");
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newUnit, setNewUnit] = useState("");

  const used = new Set(rows.map((r) => r.name.toLowerCase()));
  const known = [...STANDARD_VITALS, ...COMMON, ...saved];
  const options = known
    .filter((t, i) => known.findIndex((x) => x.name.toLowerCase() === t.name.toLowerCase()) === i)
    .filter((t) => !used.has(t.name.toLowerCase()));

  const add = (name: string, unit: string | null) => {
    onChange([...rows, { name, unit, value: "" }]);
    setAdded(name);
  };
  const create = () => {
    const name = newName.trim();
    if (!name) return;
    // typing an existing name just picks that one
    const match = known.find((t) => t.name.toLowerCase() === name.toLowerCase());
    if (!used.has(name.toLowerCase())) add(match?.name ?? name, match ? match.unit : newUnit.trim() || null);
    setNewName(""); setNewUnit(""); setCreating(false);
  };
  const onEnter = (e: React.KeyboardEvent) => { if (e.key === "Enter") { e.preventDefault(); create(); } };

  return (
    <div className="space-y-4">
      {rows.length ? (
        <div className={cn("grid gap-3 *:min-w-0 sm:grid-cols-2", className)}>
          {rows.map((r) => (
            <div key={r.name} className="space-y-1.5">
              <label htmlFor={`vital-${r.name}`} className="block truncate text-sm font-medium">{r.name}{r.unit ? ` (${r.unit})` : ""}</label>
              <div className="flex gap-1">
                <Input
                  id={`vital-${r.name}`}
                  autoFocus={r.name === added}
                  type={standard(r.name)?.numeric ? "number" : "text"}
                  step="any"
                  maxLength={40}
                  placeholder={standard(r.name)?.hint ?? "Value"}
                  value={r.value}
                  onChange={(e) => onChange(rows.map((x) => (x.name === r.name ? { ...x, value: e.target.value } : x)))}
                />
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${r.name}`} onClick={() => onChange(rows.filter((x) => x.name !== r.name))}>
                  <AtomIcon name="X" className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No vital signs yet. Pick one below.</p>
      )}

      {creating ? (
        <div className="flex flex-wrap items-center gap-2">
          <Input autoFocus className="w-52" aria-label="Name of the new vital" placeholder="Name, e.g. Peak flow" maxLength={60} value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={onEnter} />
          <Input className="w-32" aria-label="Unit" placeholder="Unit (optional)" maxLength={20} value={newUnit} onChange={(e) => setNewUnit(e.target.value)} onKeyDown={onEnter} />
          <Button type="button" onClick={create} disabled={!newName.trim()}>Add field</Button>
          <Button type="button" variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
        </div>
      ) : (
        <Select
          value=""
          onValueChange={(v) => {
            if (v === NEW_TYPE) return setCreating(true);
            const t = options.find((o) => o.name === v);
            if (t) add(t.name, t.unit);
          }}
        >
          <SelectTrigger className={className ? "w-56" : "w-full"}><SelectValue placeholder="Add a vital sign…" /></SelectTrigger>
          <SelectContent>
            {options.map((t) => <SelectItem key={t.name} value={t.name}>{t.name}</SelectItem>)}
            <SelectItem value={NEW_TYPE}>New type…</SelectItem>
          </SelectContent>
        </Select>
      )}
    </div>
  );
}
