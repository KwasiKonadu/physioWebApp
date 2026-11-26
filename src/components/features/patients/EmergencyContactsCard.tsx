"use client";
// Patient profile: emergency contacts card on the overview; Edit opens the list in a pop-up.

import { useState } from "react";
import { toast } from "sonner";
import { SectionCard } from "@/components/molecules/section-card";
import { Field } from "@/components/molecules/field";
import { AtomIcon } from "@/components/atoms/icon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { PatientBundle } from "./hooks";
import { ContactDraft, EmptyStateCompact } from "./patient-profile-shared";

export function EmergencyContactsCard({ contacts, canManagePatients, saving, onSave }: {
  contacts: PatientBundle["emergencyContacts"];
  canManagePatients: boolean;
  saving: boolean;
  onSave: (contacts: ContactDraft[], done: () => void) => void;
}) {
  // null = pop-up closed
  const [draft, setDraft] = useState<ContactDraft[] | null>(null);

  const startEdit = () => setDraft(contacts.map((c) => ({ fullName: c.fullName, relationship: c.relationship, phone: c.phone, altPhone: c.altPhone || "", address: c.address || "", isNextOfKin: c.isNextOfKin })));
  const save = () => {
    const rows = (draft || []).filter((c) => c.fullName.trim() || c.relationship.trim() || c.phone.trim());
    const invalid = rows.find((c) => !c.fullName.trim() || !c.relationship.trim() || !c.phone.trim());
    if (invalid) {
      toast.error("Every contact needs a name, relationship and phone — or remove the empty row.");
      return;
    }
    onSave(rows, () => setDraft(null));
  };

  return (
    <SectionCard
      title="Emergency contacts"
      icon="PhoneCall"
      actions={
        canManagePatients ? (
          <Button size="sm" variant="outline" onClick={startEdit}>
            <AtomIcon name="Pencil" className="mr-1.5 h-3.5 w-3.5" /> Edit
          </Button>
        ) : undefined
      }
    >
      {contacts.length === 0 ? (
        <EmptyStateCompact message="No emergency contacts recorded." />
      ) : (
        <ul className="space-y-2.5">
          {contacts.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
              <div>
                <p className="text-sm font-medium">{c.fullName}</p>
                <p className="text-xs text-muted-foreground">{c.relationship} · {c.phone}{c.altPhone ? ` · ${c.altPhone}` : ""}{c.address ? ` · ${c.address}` : ""}</p>
              </div>
              {c.isNextOfKin ? (
                <Badge variant="outline" className="border-navy-200 bg-navy-50 text-navy-800">Next of kin</Badge>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {/* stays open while a save is in flight */}
      <Dialog open={draft !== null} onOpenChange={(open) => { if (!open && !saving) setDraft(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Edit emergency contacts</DialogTitle>
            <DialogDescription>Changes replace the saved contacts.</DialogDescription>
          </DialogHeader>
          {draft !== null ? (
            <div className="min-w-0 space-y-3">
              {draft.map((row, i) => (
                <div key={i} className="rounded-lg border bg-muted/20 p-3">
                  <div className="grid gap-3 sm:grid-cols-2 *:min-w-0">
                    <Field label="Name" required>
                      <Input className="h-9" value={row.fullName} onChange={(e) => setDraft(draft.map((r, j) => (j === i ? { ...r, fullName: e.target.value } : r)))} />
                    </Field>
                    <Field label="Relationship" required>
                      <Input className="h-9" value={row.relationship} onChange={(e) => setDraft(draft.map((r, j) => (j === i ? { ...r, relationship: e.target.value } : r)))} />
                    </Field>
                    <Field label="Phone" required>
                      <Input className="h-9" value={row.phone} onChange={(e) => setDraft(draft.map((r, j) => (j === i ? { ...r, phone: e.target.value } : r)))} />
                    </Field>
                    <Field label="Alt. phone">
                      <Input className="h-9" value={row.altPhone} onChange={(e) => setDraft(draft.map((r, j) => (j === i ? { ...r, altPhone: e.target.value } : r)))} />
                    </Field>
                    <Field label="Address" className="sm:col-span-2">
                      <Input className="h-9" value={row.address} onChange={(e) => setDraft(draft.map((r, j) => (j === i ? { ...r, address: e.target.value } : r)))} />
                    </Field>
                    <div className="flex items-center justify-between gap-2 sm:col-span-2">
                      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Checkbox checked={row.isNextOfKin} onCheckedChange={(v) => setDraft(draft.map((r, j) => (j === i ? { ...r, isNextOfKin: v === true } : r)))} />
                        Next of kin
                      </label>
                      <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" onClick={() => setDraft(draft.filter((_, j) => j !== i))} aria-label="Remove contact">
                        <AtomIcon name="Trash2" className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
              <Button size="sm" variant="outline" onClick={() => setDraft([...draft, { fullName: "", relationship: "", phone: "", altPhone: "", address: "", isNextOfKin: false }])}>
                <AtomIcon name="Plus" className="mr-1.5 h-3.5 w-3.5" /> Add contact
              </Button>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)} disabled={saving}>Cancel</Button>
            <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save changes"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SectionCard>
  );
}
