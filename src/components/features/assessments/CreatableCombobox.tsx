"use client";
// Select-styled field with an "Add" variant: the search happens in the field itself. A name that isn't
// listed offers "Add …"; it's only persisted when the record holding it is saved.

import { useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { AtomIcon } from "@/components/atoms/icon";
import { cn } from "@/lib/utils";

export function CreatableCombobox({ value, onChange, options, format, placeholder, emptyText, className }: {
  value: string; onChange: (v: string) => void;
  options: string[];
  /** normalises a typed name (spelling of standard names, sentence case) */
  format: (raw: string) => string;
  placeholder: string; emptyText: string; className?: string;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // includes a pending (unsaved) addition
  const all = value && !options.some((o) => o.toLowerCase() === value.toLowerCase()) ? [...options, value] : options;
  const typed = q.trim().replace(/\s+/g, " ");
  const matches = typed ? all.filter((o) => o.toLowerCase().includes(typed.toLowerCase())) : all;
  const canon = format(typed);
  const canAdd = !!typed && !all.includes(canon);
  const pick = (v: string) => { onChange(format(v)); setOpen(false); setQ(""); };

  const toggle = () => {
    if (open) { setOpen(false); input.current?.blur(); return; }
    // the field may still have focus after a pick, so focusing alone would not reopen it
    setQ(""); setOpen(true); input.current?.focus();
  };

  const itemCls = "relative flex w-full cursor-default items-center gap-2 rounded-sm py-1.5 pr-8 pl-2 text-left text-sm outline-hidden select-none hover:bg-accent hover:text-accent-foreground";

  // Looks like the standard Select; the field itself is the search box.
  return (
    <div className="relative">
      <Input
        ref={input}
        value={open ? q : value}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => { setQ(""); setOpen(true); }}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); if (canAdd) pick(canon); else if (typed) { const m = all.includes(canon) ? canon : matches[0]; if (m) pick(m); } }
          if (e.key === "Escape") setOpen(false);
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        className={cn("h-9 cursor-default pr-9 focus-visible:cursor-text", className)}
        role="combobox"
        aria-expanded={open}
      />
      <button
        type="button" tabIndex={-1} aria-label={open ? "Close list" : "Open list"}
        onMouseDown={(e) => e.preventDefault()} onClick={toggle}
        className="absolute right-0 top-0 flex h-9 w-9 items-center justify-center"
      >
        <AtomIcon name="ChevronDown" className={cn("size-4 opacity-50 transition-transform duration-200", open && "rotate-180")} />
      </button>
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
            {!matches.length && !canAdd ? <p className="px-2 py-1.5 text-xs text-muted-foreground">{emptyText}</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
