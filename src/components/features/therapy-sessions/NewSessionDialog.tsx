"use client";
// New session dialog: a patient on a treatment plan, or a session-only client; then therapist and time.

import { useEffect, useMemo, useState } from "react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ClientPicker, emptyClient, type ClientChoice } from "./ClientPicker";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import { toast } from "sonner";
import { formatDate, timeToMinutes, ymd } from "@/lib/format";
import { StatusBadge } from "@/components/atoms/status-badge";
import { AtomIcon } from "@/components/atoms/icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";

import { PackageBalanceNotice } from "../patients/PackageBalanceNotice";
import { PatientSearchSelect } from "../assessments/PatientSearchSelect";
import { fetchPatientBundle, type PatientLite } from "../assessments/assessments-api";
import { SessionListItem, DiagnosisOption, useTherapists } from "./session-list-shared";
import { Field } from "@/components/molecules/field";

// ---- New session dialog ----
export function NewSessionDialog({ open, preset, onOpenChange, onCreated }: {
  preset?: { patientId: string; diagnosisId: string } | null;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCreated: (sessionId: string) => void;
}) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<"patient" | "client">("patient");
  const [client, setClient] = useState<ClientChoice>(emptyClient);
  const [selectedPatient, setSelectedPatient] = useState<PatientLite | null>(null);
  const [diagnosisId, setDiagnosisId] = useState("none");
  const [date, setDate] = useState(ymd(new Date()));
  const [time, setTime] = useState("09:00");
  const [duration, setDuration] = useState("45");
  const [therapistId, setTherapistId] = useState("");
  const [status, setStatus] = useState("PLANNED");

  const therapistsQuery = useTherapists();

  // arriving from a treatment plan: patient and diagnosis are already chosen
  useEffect(() => {
    if (!open || !preset) return;
    let cancelled = false;
    fetchPatientBundle(preset.patientId).then((b) => {
      if (cancelled || !b) return;
      setSelectedPatient(b.patient);
      setDiagnosisId(preset.diagnosisId);
    });
    return () => { cancelled = true; };
  }, [open, preset]);

  const diagnosesQuery = useQuery({
    queryKey: ["sessions-diagnoses", selectedPatient?.id],
    queryFn: () => apiFetch<{ items: DiagnosisOption[] }>(`/api/diagnoses?patientId=${selectedPatient!.id}&hasActivePlan=true&pageSize=50`),
    enabled: !!selectedPatient,
  });

  const openDiagnoses = useMemo(() => {
    const all = diagnosesQuery.data?.items ?? [];
    return all.filter((e) => e.status !== "DISCHARGED" && e.status !== "DISCONTINUED");
  }, [diagnosesQuery.data]);

  const reset = () => {
    setMode("patient");
    setClient(emptyClient);
    setSelectedPatient(null);
    setDiagnosisId("none");
    setDate(ymd(new Date()));
    setTime("09:00");
    setDuration("45");
    setTherapistId("");
    setStatus("PLANNED");
  };

  const createMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiFetch<SessionListItem>("/api/sessions", { method: "POST", json: payload }),
    onSuccess: (created) => {
      toast.success("Session created", {
        description: `${created.patient.firstName} ${created.patient.lastName} · ${formatDate(created.date)}`,
        action: { label: "Document now", onClick: () => onCreated(created.id) },
      });
      qc.invalidateQueries({ queryKey: ["sessions"] });
      qc.invalidateQueries({ queryKey: ["sessions-diagnoses"] });
      qc.invalidateQueries({ queryKey: ["patients"] });
      qc.invalidateQueries({ queryKey: ["session-clients"] });
      qc.invalidateQueries({ queryKey: ["staff"] });
      onOpenChange(false);
      reset();
    },
    onError: (err: Error) => toast.error("Could not create session", { description: err.message }),
  });

  const chosenDiagnosis = openDiagnoses.find((e) => e.id === diagnosisId);
  // defaults to the diagnosis's therapist until someone else is picked
  const effectiveTherapistId = therapistId || chosenDiagnosis?.therapistId || "";

  const forClient = mode === "client";
  const newClient = { firstName: client.firstName.trim(), lastName: client.lastName.trim(), phone: client.phone.trim() };
  const ready = forClient
    ? !!client.id || !!(newClient.firstName && newClient.lastName && newClient.phone)
    : !!selectedPatient && diagnosisId !== "none";

  const handleCreate = () => {
    if (!ready) return toast.error(forClient ? "Enter the client's name and phone number" : "Select a patient and a diagnosis");
    const payload: Record<string, unknown> = {
      ...(forClient
        ? { ...(client.id ? { clientId: client.id } : { newClient }), clientNote: client.note.trim() }
        : { diagnosisId }),
      date,
      status,
    };
    if (time) payload.timeMin = timeToMinutes(time);
    if (duration && Number(duration) > 0) payload.durationMin = Number(duration);
    if (!effectiveTherapistId) return toast.error("Select a therapist");
    payload.therapistId = effectiveTherapistId;
    createMutation.mutate(payload);
  };

  const therapistName = (id?: string | null) => (therapistsQuery.data ?? []).find((t) => t.id === id)?.name;
  // anyone can take a session; the patient keeps their assigned therapist
  const currentTherapistId = chosenDiagnosis?.therapistId ?? null;
  const isCover = !!effectiveTherapistId && effectiveTherapistId !== currentTherapistId && !!currentTherapistId;

  // choosing a diagnosis falls back to the patient's current therapist
  const pickDiagnosis = (id: string) => {
    setDiagnosisId(id);
    setTherapistId("");
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) reset(); }}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AtomIcon name="PlusCircle" className="h-4 w-4 text-navy-800" />
            New therapy session
          </DialogTitle>
          <DialogDescription>
            For a patient on an active treatment plan, or for someone who has come just for a therapy session.
          </DialogDescription>
        </DialogHeader>

        {/* switching keeps both sides, so nothing typed is lost */}
        <Tabs value={mode} onValueChange={(v) => { setMode(v as "patient" | "client"); setTherapistId(""); }}>
          <TabsList className="w-full">
            <TabsTrigger value="patient">Patient</TabsTrigger>
            <TabsTrigger value="client">Session only</TabsTrigger>
          </TabsList>
        </Tabs>

        {forClient ? <ClientPicker value={client} onChange={setClient} /> : (
          <PatientSearchSelect
            autoFocus
            withActivePlan
            selected={selectedPatient}
            onSelect={(p) => { setSelectedPatient(p); setDiagnosisId("none"); }}
            onClear={() => { setSelectedPatient(null); setDiagnosisId("none"); }}
          />
        )}

        {forClient || selectedPatient ? (
          <div className="space-y-4">
            {!forClient && selectedPatient ? <>
            <PackageBalanceNotice patientId={selectedPatient.id} />

            <Field label="Diagnosis">
              {diagnosesQuery.isLoading ? (
                <Skeleton className="h-9 w-full" />
              ) : openDiagnoses.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  {diagnosesQuery.isError
                    ? "Diagnosis list is unavailable right now."
                    : "This patient has no diagnosis in treatment with an active plan."}
                </p>
              ) : (
                <Select value={diagnosisId} onValueChange={pickDiagnosis}>
                  <SelectTrigger><SelectValue placeholder="Select diagnosis" /></SelectTrigger>
                  <SelectContent>
                    {openDiagnoses.map((e) => (
                      <SelectItem key={e.id} value={e.id}>{e.title}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Field>
            </> : null}

            <div className="grid grid-cols-2 gap-3">
              <Field label="Date" htmlFor="ns-date">
                <Input id="ns-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </Field>
              <Field label="Time" htmlFor="ns-time">
                <Input id="ns-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              </Field>
              <Field label="Duration (min)" htmlFor="ns-duration">
                <Input id="ns-duration" type="number" min={1} max={600} value={duration} onChange={(e) => setDuration(e.target.value)} />
              </Field>
              <Field label="Status">
                <Select value={status} onValueChange={setStatus}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PLANNED">Planned</SelectItem>
                    <SelectItem value="IN_PROGRESS">In progress</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>

            <Field label="Therapist">
              <Select value={effectiveTherapistId} onValueChange={setTherapistId}>
                <SelectTrigger><SelectValue placeholder="Select therapist" /></SelectTrigger>
                <SelectContent>
                  {(therapistsQuery.data ?? []).map((t) => (
                    <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {isCover ? (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  For this session only — {therapistName(currentTherapistId) ?? "the assigned therapist"} remains the patient&apos;s therapist.
                </p>
              ) : null}
            </Field>
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            onClick={handleCreate}
            disabled={createMutation.isPending || !ready}
          >
            {createMutation.isPending ? <AtomIcon name="Loader2" className="h-4 w-4 animate-spin" /> : <AtomIcon name="Plus" className="h-4 w-4" />}
            Create session
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
