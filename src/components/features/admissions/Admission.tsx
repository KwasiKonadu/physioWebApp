"use client";
// ============ In-patient stays: badge, admit / discharge-from-ward control and history ============
import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { SidePanel, SidePanelBody, SidePanelFooter } from "@/components/molecules/side-panel";
import { SectionCard } from "@/components/molecules/section-card";
import { Field } from "@/components/molecules/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AtomIcon } from "@/components/atoms/icon";
import { PatientSearchSelect } from "../assessments/PatientSearchSelect";
import type { PatientLite } from "../assessments/assessments-api";
import { apiFetch } from "@/lib/api-client";
import { PERMS } from "@/lib/constants";
import { formatDateTime, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { hasPermission, useAuthStore } from "@/stores/app-store";

interface AdmissionDto {
  id: string;
  admittedAt: string;
  ward: string | null;
  bed: string | null;
  reason: string | null;
  admittedByName: string | null;
  dischargedAt: string | null;
  dischargeNote: string | null;
  dischargedByName: string | null;
  transfers: string;
}

export interface WardBoard {
  wards: {
    id: string; name: string; rateCents: number; active: boolean; branchId: string | null; branchName: string | null;
    beds: { id: string; label: string; rateCents: number | null; active: boolean; stay: BoardStay | null }[];
  }[];
  unassigned: BoardStay[];
}

export interface BoardStay {
  id: string;
  admittedAt: string;
  ward: string | null;
  bed: string | null;
  patient: { id: string; patientCode: string; firstName: string; lastName: string };
}

export function useWardBoard() {
  return useQuery({ queryKey: ["wards"], queryFn: () => apiFetch<WardBoard>("/api/wards") });
}

interface Transfer { at: string; fromWard: string | null; fromBed: string | null; toWard: string; toBed: string }

export const place = (a: { ward: string | null; bed: string | null }) =>
  [a.ward, a.bed ? `Bed ${a.bed}` : null].filter(Boolean).join(" · ");

export function InPatientBadge({ stay, className }: { stay?: { ward: string | null; bed: string | null } | null; className?: string }) {
  if (!stay) return null;
  return (
    <Badge variant="outline" className={cn("border-indigo-200 bg-indigo-50 text-indigo-700", className)}>
      <AtomIcon name="BedDouble" className="h-3 w-3" />
      In-patient{place(stay) ? ` · ${place(stay)}` : ""}
    </Badge>
  );
}

function useAdmissions(patientId: string) {
  return useQuery({
    queryKey: ["admissions", patientId],
    queryFn: () => apiFetch<{ items: AdmissionDto[] }>(`/api/admissions?patientId=${patientId}`),
  });
}

export function useCanAdmit() {
  const user = useAuthStore((s) => s.user);
  return hasPermission(user, PERMS.clinicalManage) || hasPermission(user, PERMS.patientsManage);
}

/** "Admit patient" or, while they are on the ward, the badge and "Discharge from ward". */
export function AdmissionControl({ patientId, assessmentId, size = "sm" }: { patientId: string; assessmentId?: string | null; size?: "sm" | "default" }) {
  const q = useAdmissions(patientId);
  const canAdmit = useCanAdmit();
  const [panel, setPanel] = useState<"admit" | "discharge" | null>(null);
  if (!q.data) return null;
  const open = q.data.items.find((a) => !a.dischargedAt) ?? null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <InPatientBadge stay={open} />
      {canAdmit ? (
        <Button type="button" variant="outline" size={size} onClick={() => setPanel(open ? "discharge" : "admit")}>
          <AtomIcon name={open ? "LogOut" : "BedDouble"} className={cn("h-4 w-4", size === "default" && "mr-2")} />
          {open ? "Discharge from ward" : "Admit patient"}
        </Button>
      ) : null}
      {panel ? (
        <AdmissionPanel patientId={patientId} assessmentId={assessmentId} stay={panel === "discharge" ? open : null} onClose={() => setPanel(null)} />
      ) : null}
    </div>
  );
}

const PANEL = {
  admit: { title: "Admit patient", description: "Records the patient as an in-patient.", done: "Patient admitted" },
  transfer: { title: "Transfer to another bed", description: "The patient stays admitted; the move is kept in their history.", done: "Patient moved" },
  discharge: { title: "Discharge from ward", description: "Ends the in-patient stay only. Diagnoses, plans and sessions carry on.", done: "Discharged from the ward" },
};

/**
 * Admit when `stay` is null, otherwise discharge that stay (or move it, with `transfer`).
 * Without a `patientId` the panel asks for the patient. Mounted only while open, so fields start fresh.
 */
export function AdmissionPanel({ patientId, assessmentId, stay, transfer, bedId: presetBed, onClose }: {
  patientId?: string; assessmentId?: string | null; stay: { id: string } | null; transfer?: boolean; bedId?: string; onClose: () => void;
}) {
  const qc = useQueryClient();
  const mode = !stay ? "admit" : transfer ? "transfer" : "discharge";
  const [at, setAt] = useState(() => format(new Date(), "yyyy-MM-dd'T'HH:mm"));
  const [patient, setPatient] = useState<PatientLite | null>(null);
  const [bedId, setBedId] = useState(presetBed ?? "");
  const [note, setNote] = useState("");
  const who = patientId ?? patient?.id;
  const incomplete = (mode === "admit" && !who) || (mode !== "discharge" && !bedId);

  // what discharging at the chosen time would bill
  const charges = useQuery({
    queryKey: ["admission-charges", stay?.id, at],
    queryFn: () => apiFetch<{ nights: number; totalCents: number; lines: { description: string; quantity: number; unitPriceCents: number }[] }>(
      `/api/admissions/${stay!.id}?at=${encodeURIComponent(new Date(at || Date.now()).toISOString())}`,
    ),
    enabled: mode === "discharge",
  }).data;

  const save = useMutation({
    mutationFn: () => {
      const when = at ? new Date(at).toISOString() : undefined;
      if (mode === "transfer") return apiFetch(`/api/admissions/${stay!.id}/transfer`, { method: "POST", json: { bedId } });
      return mode === "discharge"
        ? apiFetch<{ invoice: { invoiceNumber: string; totalCents: number } | null }>(`/api/admissions/${stay!.id}`, { method: "PATCH", json: { dischargedAt: when, dischargeNote: note } })
        : apiFetch("/api/admissions", { method: "POST", json: { patientId: who, assessmentId, admittedAt: when, bedId, reason: note } });
    },
    onSuccess: (res) => {
      const invoice = (res as { invoice?: { invoiceNumber: string; totalCents: number } | null }).invoice;
      toast.success(PANEL[mode].done, invoice ? { description: `Invoice ${invoice.invoiceNumber} raised for ${formatMoney(invoice.totalCents)}` } : undefined);
      // in-patient status shows in lists, profiles, sessions and the ward board
      void qc.invalidateQueries();
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save"),
  });

  return (
    <SidePanel open onOpenChange={(v) => { if (!v) onClose(); }} title={PANEL[mode].title} description={PANEL[mode].description}>
      <SidePanelBody className="space-y-4">
        {patientId || mode !== "admit" ? null : (
          <Field label="Patient" required>
            <PatientSearchSelect selected={patient} onSelect={setPatient} onClear={() => setPatient(null)} />
          </Field>
        )}
        {mode === "discharge" ? null : <BedPicker value={bedId} onChange={setBedId} />}
        {mode === "transfer" ? null : (
          <>
            <Field label={mode === "discharge" ? "Discharged at" : "Admitted at"} htmlFor="adm-at">
              <Input id="adm-at" type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />
            </Field>
            <Field label={mode === "discharge" ? "Discharge note" : "Reason for admission"} htmlFor="adm-note" hint="Optional">
              <Textarea id="adm-note" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
          </>
        )}
        {mode === "discharge" && charges ? (
          <div className="space-y-1.5 rounded-lg border border-navy-200 bg-navy-50 p-3 text-sm">
            {charges.lines.length ? (
              <>
                {charges.lines.map((l) => (
                  <div key={l.description} className="flex justify-between gap-3">
                    <span>{l.description}<span className="block text-xs text-muted-foreground">{l.quantity} night{l.quantity > 1 ? "s" : ""} × {formatMoney(l.unitPriceCents)}</span></span>
                    <span className="whitespace-nowrap">{formatMoney(l.quantity * l.unitPriceCents)}</span>
                  </div>
                ))}
                <p className="flex justify-between border-t border-navy-200 pt-1.5 font-semibold"><span>Total</span><span>{formatMoney(charges.totalCents)}</span></p>
                <p className="text-xs text-muted-foreground">An invoice is raised on discharge. Any insurance discount is taken off it.</p>
              </>
            ) : (
              <p className="text-muted-foreground">No bed price set, so nothing will be billed.</p>
            )}
          </div>
        ) : null}
      </SidePanelBody>
      <SidePanelFooter className="justify-end">
        <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
        <Button type="button" disabled={save.isPending || incomplete} onClick={() => save.mutate()}>
          {save.isPending ? "Saving…" : mode === "transfer" ? "Transfer" : PANEL[mode].title}
        </Button>
      </SidePanelFooter>
    </SidePanel>
  );
}

/** Ward, then one of its free beds. */
function BedPicker({ value, onChange }: { value: string; onChange: (bedId: string) => void }) {
  const q = useWardBoard();
  const [picked, setPicked] = useState("");
  const wards = (q.data?.wards ?? [])
    .filter((w) => w.active)
    .map((w) => ({ ...w, beds: w.beds.filter((b) => b.active && !b.stay) }))
    .filter((w) => w.beds.length);
  // a bed chosen on the board brings its ward with it
  const wardId = wards.find((w) => w.beds.some((b) => b.id === value))?.id ?? picked;
  const ward = wards.find((w) => w.id === wardId);
  const beds = ward?.beds ?? [];

  if (q.data && !wards.length) {
    return (
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
        There is no free bed. Beds are set up on the <Link href="/wards" className="font-medium underline">Wards</Link> page.
      </p>
    );
  }
  return (
    <div className="grid grid-cols-2 gap-3 *:min-w-0">
      <Field label="Ward" required>
        <Select value={wardId} onValueChange={(v) => { setPicked(v); onChange(""); }}>
          <SelectTrigger className="w-full"><SelectValue placeholder="Ward…" /></SelectTrigger>
          <SelectContent>{wards.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
        </Select>
      </Field>
      <Field label="Bed" required>
        <Select value={value} onValueChange={onChange} disabled={!wardId}>
          <SelectTrigger className="w-full"><SelectValue placeholder="Free bed…" /></SelectTrigger>
          <SelectContent>{beds.map((b) => <SelectItem key={b.id} value={b.id}>Bed {b.label}{(b.rateCents ?? ward!.rateCents) ? ` · ${formatMoney(b.rateCents ?? ward!.rateCents)}` : ""}</SelectItem>)}</SelectContent>
        </Select>
      </Field>
    </div>
  );
}

/** Past and current stays; nothing when the patient has never been admitted. */
export function AdmissionHistory({ patientId }: { patientId: string }) {
  const items = useAdmissions(patientId).data?.items ?? [];
  if (!items.length) return null;
  return (
    <SectionCard title="Admissions" icon="BedDouble">
      <ul className="divide-y">
        {items.map((a) => (
          <li key={a.id} className="space-y-0.5 py-2.5 first:pt-0 last:pb-0">
            <p className="text-sm font-medium">
              {formatDateTime(a.admittedAt)} → {a.dischargedAt ? formatDateTime(a.dischargedAt) : "still admitted"}
            </p>
            <p className="text-xs text-muted-foreground">
              {[place(a), a.admittedByName ? `Admitted by ${a.admittedByName}` : null, a.dischargedByName ? `discharged by ${a.dischargedByName}` : null].filter(Boolean).join(" · ")}
            </p>
            {(JSON.parse(a.transfers) as Transfer[]).map((t) => (
              <p key={t.at} className="text-xs text-muted-foreground">
                Moved {formatDateTime(t.at)}: {place({ ward: t.fromWard, bed: t.fromBed }) || "no bed"} → {place({ ward: t.toWard, bed: t.toBed })}
              </p>
            ))}
            {a.reason ? <p className="whitespace-pre-wrap text-sm">{a.reason}</p> : null}
            {a.dischargeNote ? <p className="whitespace-pre-wrap text-sm text-muted-foreground">On discharge: {a.dischargeNote}</p> : null}
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
