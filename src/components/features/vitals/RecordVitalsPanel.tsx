"use client";
// Take a patient's vital signs and say what they are for. Mounted only while open, so fields start fresh.
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SidePanel, SidePanelBody, SidePanelFooter } from "@/components/molecules/side-panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Field } from "@/components/molecules/field";
import { apiFetch } from "@/lib/api-client";
import { formatDate } from "@/lib/format";
import { VITAL_PURPOSES, type VitalPurpose } from "@/lib/vital-purposes";
import { PatientSearchSelect } from "../assessments/PatientSearchSelect";
import type { PatientLite } from "../assessments/assessments-api";
import { usePatientVitals } from "./hooks";
import { VitalFields, type VitalRow } from "./VitalFields";

export function RecordVitalsPanel({ patientId, patientName, onClose }: { patientId?: string; patientName?: string; onClose: () => void }) {
  const qc = useQueryClient();
  const [patient, setPatient] = useState<PatientLite | null>(null);
  const who = patientId ?? patient?.id;
  const context = usePatientVitals(who).data;
  const [purpose, setPurpose] = useState<VitalPurpose | "">("");
  const [pickedSession, setPickedSession] = useState("");
  const [pain, setPain] = useState("");
  const [rows, setRows] = useState<VitalRow[]>([]);

  const sessions = context?.sessions ?? [];
  // the next session from today, otherwise the latest one still open
  const today = new Date().toISOString().slice(0, 10);
  const sessionId = pickedSession || (sessions.find((s) => s.date.slice(0, 10) >= today) ?? sessions[sessions.length - 1])?.id || "";
  const vitals = rows.filter((r) => r.value.trim()).map((r) => ({ ...r, value: r.value.trim() }));
  const painLevel = purpose !== "ASSESSMENT" && pain !== "" ? Number(pain) : null;
  const ready = !!who && !!purpose && (purpose !== "SESSION" || !!sessionId) && (vitals.length > 0 || painLevel !== null);

  const save = useMutation({
    mutationFn: () => apiFetch("/api/patient-vitals", {
      method: "POST",
      json: { patientId: who, purpose, sessionId: purpose === "SESSION" ? sessionId : null, painLevel, vitals },
    }),
    onSuccess: () => {
      toast.success("Vital signs recorded");
      void qc.invalidateQueries();
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save"),
  });

  return (
    <SidePanel open onOpenChange={(v) => { if (!v) onClose(); }} title="Record vitals" description={patientName ?? "Take the readings and say what they are for."}>
      <SidePanelBody>
        <form id="record-vitals" className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ready && !save.isPending) save.mutate(); }}>
          {patientId ? null : (
            <Field label="Patient" required>
              <PatientSearchSelect selected={patient} onSelect={(p) => { setPatient(p); setPickedSession(""); }} onClear={() => setPatient(null)} />
            </Field>
          )}
          <Field label="What are these for?" required>
            <Select value={purpose} onValueChange={(v) => setPurpose(v as VitalPurpose)}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Choose…" /></SelectTrigger>
              <SelectContent>
                {VITAL_PURPOSES.filter((p) => p.value !== "WARD" || context?.admitted).map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          {purpose ? <p className="-mt-2 text-xs text-muted-foreground">{VITAL_PURPOSES.find((p) => p.value === purpose)!.note}</p> : null}

          {purpose === "SESSION" && who ? (
            sessions.length ? (
              <Field label="Session" required>
                <Select value={sessionId} onValueChange={setPickedSession}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{sessions.map((s) => <SelectItem key={s.id} value={s.id}>{formatDate(s.date)} · {s.title}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
            ) : context ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">This patient has no upcoming session.</p>
            ) : null
          ) : null}

          {purpose && purpose !== "ASSESSMENT" ? (
            <Field label="Pain level (0–10)">
              <Select value={pain} onValueChange={setPain}>
                <SelectTrigger className="w-full"><SelectValue placeholder="Not recorded" /></SelectTrigger>
                <SelectContent>{Array.from({ length: 11 }, (_, i) => <SelectItem key={i} value={String(i)}>{i}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          ) : null}

          <VitalFields rows={rows} onChange={setRows} />

        </form>
      </SidePanelBody>
      <SidePanelFooter className="justify-end">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="submit" form="record-vitals" disabled={!ready || save.isPending}>{save.isPending ? "Saving…" : "Save vitals"}</Button>
      </SidePanelFooter>
    </SidePanel>
  );
}
