"use client";
// Settings: editable card (edits in a pop-up), time formatter and labelled field.

import { useState } from "react";
import { toast } from "sonner";
import { SectionCard } from "@/components/molecules/section-card";
import { AtomIcon } from "@/components/atoms/icon";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";

// A settings card that shows a preview with an Edit button; Edit opens the fields in a pop-up with Cancel / Save.
export function EditableCard({
  title, icon, description, preview, form, canSave, onStart, onSave,
}: {
  title: string; icon: string; description?: string;
  preview: React.ReactNode; form: React.ReactNode;
  canSave: boolean; onStart: () => void; onSave: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  return (
    <SectionCard
      title={title}
      icon={icon}
      description={description}
      actions={
        <Button size="sm" variant="outline" onClick={() => { onStart(); setEditing(true); }}>
          <AtomIcon name="Pencil" className="mr-1.5 h-3.5 w-3.5" /> Edit
        </Button>
      }
    >
      {preview}
      {/* stays open while a save is in flight */}
      <Dialog open={editing} onOpenChange={(open) => { if (!saving) setEditing(open); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto" {...(description ? {} : { "aria-describedby": undefined })}>
          <DialogHeader>
            <DialogTitle>Edit {title.toLowerCase()}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
          <div className="min-w-0">{form}</div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(false)} disabled={saving}>Cancel</Button>
            <Button
              disabled={saving || !canSave}
              onClick={async () => {
                setSaving(true);
                try {
                  await onSave();
                  setEditing(false);
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Failed to save");
                } finally {
                  setSaving(false);
                }
              }}
            >
              {saving ? "Saving…" : "Save changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SectionCard>
  );
}

export function fmtTime(t: string): string {
  const [h, m] = t.split(":").map(Number);
  if (Number.isNaN(h)) return t;
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

export { Field } from "@/components/molecules/field";
