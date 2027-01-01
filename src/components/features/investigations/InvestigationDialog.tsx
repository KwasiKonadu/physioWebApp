"use client";
// Pick the further investigations a patient needs. Mounted only while open, so it starts from `items`.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CreatableCombobox } from "../assessments/CreatableCombobox";
import { AtomIcon } from "@/components/atoms/icon";

const INVESTIGATIONS = [
  "X-ray", "MRI scan", "CT scan", "Ultrasound scan", "Doppler ultrasound", "Bone density (DEXA) scan",
  "Blood tests", "Nerve conduction study / EMG", "ECG", "Specialist referral",
];

/** A typed name takes the listed spelling, otherwise starts with a capital. */
const format = (raw: string) => {
  const t = raw.trim().replace(/\s+/g, " ").slice(0, 60);
  return INVESTIGATIONS.find((i) => i.toLowerCase() === t.toLowerCase()) ?? t.charAt(0).toUpperCase() + t.slice(1);
};

export function InvestigationDialog({ items, notes: initialNotes, description, pending, onClose, onSave }: {
  items?: string[]; notes?: string; description: string; pending?: boolean;
  onClose: () => void; onSave: (items: string[], notes: string) => void;
}) {
  const [chosen, setChosen] = useState<string[]>(items ?? []);
  const [notes, setNotes] = useState(initialNotes ?? "");
  const toggle = (name: string) => setChosen((c) => (c.includes(name) ? c.filter((x) => x !== name) : [...c, name]));

  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Request further investigation</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {/* picking adds to the list below, and the field clears for the next one */}
        <CreatableCombobox
          value="" onChange={(name) => setChosen((c) => (c.includes(name) ? c : [...c, name]))}
          options={INVESTIGATIONS.filter((i) => !chosen.includes(i))} format={format}
          placeholder="Select or type an investigation…" emptyText="Type to add an investigation"
        />
        {chosen.length ? (
          <div className="flex flex-wrap gap-2">
            {chosen.map((name) => (
              <button key={name} type="button" onClick={() => toggle(name)} aria-label={`Remove ${name}`} className="flex items-center gap-1 rounded-full border border-navy-200 bg-navy-50 px-3 py-1 text-xs font-medium text-navy-800">
                {name}<AtomIcon name="X" className="h-3 w-3" />
              </button>
            ))}
          </div>
        ) : null}
        <Textarea rows={3} maxLength={300} aria-label="What needs to be checked" placeholder="What needs to be checked, and why (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
          <Button type="button" disabled={!chosen.length || pending} onClick={() => onSave(chosen, notes.trim())}>{pending ? "Saving…" : "Request"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
