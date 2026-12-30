"use client";
// Session-only client: find a returning one, or enter a new one's name, phone and note.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field } from "@/components/molecules/field";
import { useDebounced } from "../assessments/assessments-api";

export interface ClientChoice { id: string | null; firstName: string; lastName: string; phone: string; note: string }
export const emptyClient: ClientChoice = { id: null, firstName: "", lastName: "", phone: "", note: "" };

interface ClientRow { id: string; patientCode: string; firstName: string; lastName: string; phone: string; clientNote: string | null }

export function ClientPicker({ value, onChange }: { value: ClientChoice; onChange: (v: ClientChoice) => void }) {
  const [q, setQ] = useState("");
  const search = useDebounced(q.trim(), 300);
  const matches = useQuery({
    queryKey: ["session-clients", search],
    queryFn: () => apiFetch<{ items: ClientRow[] }>(`/api/patients?${new URLSearchParams({ clients: "1", search, pageSize: "5" })}`),
    enabled: !value.id && !!search,
  });

  const note = (
    <Field label="Note" htmlFor="client-note">
      <Textarea id="client-note" rows={2} maxLength={1000} placeholder="What they came for, anything to watch out for"
        value={value.note} onChange={(e) => onChange({ ...value, note: e.target.value })} />
    </Field>
  );

  if (value.id) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between rounded-md border bg-muted/40 px-3 py-2">
          <div>
            <p className="text-sm font-medium">{value.firstName} {value.lastName}</p>
            <p className="text-xs text-muted-foreground">{value.phone}</p>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(emptyClient)}>Change</Button>
        </div>
        {note}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Input autoFocus aria-label="Search returning clients" placeholder="Returning client? Search by name or phone…" value={q} onChange={(e) => setQ(e.target.value)} />
      {search && matches.data ? (
        <div className="rounded-md border">
          {matches.data.items.length ? matches.data.items.map((c) => (
            <button key={c.id} type="button" className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-muted/60"
              onClick={() => { onChange({ id: c.id, firstName: c.firstName, lastName: c.lastName, phone: c.phone, note: c.clientNote ?? "" }); setQ(""); }}>
              <span className="text-sm font-medium">{c.firstName} {c.lastName}</span>
              <span className="text-xs text-muted-foreground">{c.phone}</span>
            </button>
          )) : <p className="px-3 py-2 text-xs text-muted-foreground">No returning client matches — enter them below.</p>}
        </div>
      ) : null}
      <div className="grid grid-cols-2 gap-3">
        <Field label="First name" htmlFor="client-first">
          <Input id="client-first" maxLength={80} value={value.firstName} onChange={(e) => onChange({ ...value, firstName: e.target.value })} />
        </Field>
        <Field label="Last name" htmlFor="client-last">
          <Input id="client-last" maxLength={80} value={value.lastName} onChange={(e) => onChange({ ...value, lastName: e.target.value })} />
        </Field>
      </div>
      <Field label="Phone number" htmlFor="client-phone">
        <Input id="client-phone" type="tel" maxLength={30} value={value.phone} onChange={(e) => onChange({ ...value, phone: e.target.value })} />
      </Field>
      {note}
    </div>
  );
}
