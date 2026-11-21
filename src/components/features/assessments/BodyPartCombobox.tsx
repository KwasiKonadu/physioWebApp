"use client";
// Select-styled body-part field with an "Add" variant: the search happens in the field
// itself. A name that isn't listed offers "Add …"; it's only persisted when the assessment is saved.

import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { AtomIcon } from "@/components/atoms/icon";
import { BODY_PARTS } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { canonicalBodyPart } from "@/lib/body-part";
import * as API from "./assessments-api";

export function BodyPartCombobox({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const customQ = API.useCustomBodyParts();

  const options = useMemo(() => {
    const all: string[] = [...BODY_PARTS, ...(customQ.data || [])];
    if (value && !all.some((o) => o.toLowerCase() === value.toLowerCase())) all.push(value); // pending (unsaved) addition
    return all;
  }, [customQ.data, value]);

  const typed = q.trim().replace(/\s+/g, " ");
  const matches = typed ? options.filter((o) => o.toLowerCase().includes(typed.toLowerCase())) : options;
  const canon = canonicalBodyPart(typed);
  const canAdd = !!typed && !options.includes(canon);
  const pick = (v: string) => { onChange(canonicalBodyPart(v)); setOpen(false); setQ(""); };

  const itemCls = "relative flex w-full cursor-default items-center gap-2 rounded-sm py-1.5 pr-8 pl-2 text-left text-sm outline-hidden select-none hover:bg-accent hover:text-accent-foreground";

  // Looks like the standard Select; the field itself is the search box.
  return (
    <div className="relative">
      <Input
        value={open ? q : value}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => { setQ(""); setOpen(true); }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); if (canAdd) pick(canon); else if (typed) { const m = options.includes(canon) ? canon : matches[0]; if (m) pick(m); } }
          if (e.key === "Escape") setOpen(false);
        }}
        placeholder="Select body part…"
        className="h-9 cursor-default pr-9 focus-visible:cursor-text"
        role="combobox"
        aria-expanded={open}
      />
      <AtomIcon name="ChevronDown" className={cn("pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 opacity-50 transition-transform duration-200", open && "rotate-180")} />
      {open ? (
        <div className="absolute z-50 mt-1 w-full overflow-hidden rounded-md border bg-popover text-popover-foreground shadow-md">
          <div className="max-h-60 overflow-y-auto p-1 custom-scrollbar">
            {matches.map((o) => (
              <button key={o} type="button" className={itemCls} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(o)}>
                {o}
                {o === value ? <span className="absolute right-2 flex size-3.5 items-center justify-center"><AtomIcon name="Check" className="size-4" /></span> : null}
              </button>
            ))}
            {canAdd ? (
              <button type="button" className={cn(itemCls, "font-medium")} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(canon)}>
                <AtomIcon name="Plus" className="size-4" />Add “{canon}”
              </button>
            ) : null}
            {!matches.length && !canAdd ? <p className="px-2 py-1.5 text-xs text-muted-foreground">No body parts found</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
