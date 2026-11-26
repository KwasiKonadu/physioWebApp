"use client";
// Small pieces shared by the plan form steps: intervention name input, row shell, error text.
import { useState } from "react";
import { type UseFormReturn } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

import { AtomIcon } from "@/components/atoms/icon";
import { PLAN_INTERVENTIONS } from "@/lib/constants";
import { CUSTOM_SENTINEL, FormValues } from "./plan-form-schema";

// ---------- intervention name: presets select + custom free text ----------
export function InterventionNameInput({ value, onChange }: { value?: string; onChange: (v: string) => void }) {
  const isPreset = (PLAN_INTERVENTIONS as readonly string[]).includes(value || "");
  const [custom, setCustom] = useState(!!value && !isPreset);

  if (custom) {
    return (
      <div className="flex gap-1.5">
        <Input value={value || ""} onChange={(e) => onChange(e.target.value)} placeholder="Custom intervention name" />
        <Button
          type="button" variant="ghost" size="icon" className="shrink-0"
          onClick={() => { setCustom(false); onChange(""); }}
          title="Choose from presets instead"
        >
          <AtomIcon name="List" className="h-4 w-4" />
        </Button>
      </div>
    );
  }
  return (
    <Select value={value || ""} onValueChange={(v) => {
      if (v === CUSTOM_SENTINEL) { setCustom(true); onChange(""); } else onChange(v);
    }}>
      <SelectTrigger className="w-full"><SelectValue placeholder="Select intervention" /></SelectTrigger>
      <SelectContent>
        {PLAN_INTERVENTIONS.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
        <SelectItem value={CUSTOM_SENTINEL}>
          <span className="inline-flex items-center gap-1.5"><AtomIcon name="Pencil" className="h-3.5 w-3.5" /> Custom…</span>
        </SelectItem>
      </SelectContent>
    </Select>
  );
}

// ---------- repeatable row helpers ----------
/**
 * One row is open for typing at a time; the others show as summaries so the list stays short.
 * Rows are tracked by field id, so a form reset (loading a saved plan) leaves them all collapsed.
 */
export function useCollapsibleRows({ fields, names, onAdd, onRemove }: {
  fields: { id: string }[]; names: () => (string | undefined)[]; onAdd: () => void; onRemove: (i: number) => void;
}) {
  const unnamed = () => names().findIndex((n) => !n?.trim());
  const [openId, setOpenId] = useState<string | null>(() => fields[unnamed()]?.id ?? null);
  const isOpen = (idx: number) => openId === fields[idx]?.id || (openId === "last" && idx === fields.length - 1);
  return {
    isOpen,
    open: (idx: number) => setOpenId(fields[idx].id),
    add: () => {
      // finish the blank row before starting another
      const blank = unnamed();
      if (blank >= 0) { setOpenId(fields[blank]?.id ?? null); return; }
      onAdd();
      setOpenId("last");
    },
    remove: (idx: number) => {
      if (isOpen(idx)) setOpenId(null);
      else if (openId === "last") setOpenId(fields[fields.length - 1]?.id ?? null);
      onRemove(idx);
    },
  };
}

export function CollapsedRow({ index, label, name, summary, onEdit, onRemove }: {
  index: number; label: string; name?: string; summary: string; onEdit: () => void; onRemove: () => void;
}) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className={name ? "truncate text-sm font-medium" : "truncate text-sm font-medium text-rose-600"}>{index + 1}. {name || `${label} name missing`}</p>
        {summary ? <p className="truncate text-xs text-muted-foreground">{summary}</p> : null}
      </div>
      <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={onEdit} aria-label={`Edit ${label} ${index + 1}`} title="Edit">
        <AtomIcon name="Pencil" className="h-3.5 w-3.5" />
      </Button>
      <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-rose-500 hover:bg-rose-50 hover:text-rose-600" onClick={onRemove} aria-label={`Delete ${label} ${index + 1}`} title="Delete">
        <AtomIcon name="Trash2" className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}

export function RowShell({ index, label, onRemove, children }: {
  index: number; label: string; onRemove: () => void; children: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="label-caps">{label} {index + 1}</span>
        <Button type="button" variant="ghost" size="icon" className="h-7 w-7 text-rose-500 hover:bg-rose-50 hover:text-rose-600" onClick={onRemove} aria-label={`Remove ${label}`}>
          <AtomIcon name="Trash2" className="h-3.5 w-3.5" />
        </Button>
      </div>
      {children}
    </div>
  );
}

export function ErrText({ form, name }: { form: UseFormReturn<FormValues>; name: string }) {
  const err = name.split(".").reduce<unknown>((acc, key) => {
    if (acc && typeof acc === "object") return (acc as Record<string, unknown>)[key];
    return undefined;
  }, form.formState.errors);
  const msg = (err as { message?: string } | undefined)?.message;
  return msg ? <p className="mt-1 text-xs text-rose-600">{msg}</p> : null;
}
