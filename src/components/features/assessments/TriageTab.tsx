"use client";
// ============ TriageTab: patients with a running treatment plan; record pain + vitals before their session ============
// The values are saved on the patient's upcoming session as its "start" vitals, so starting and later
// completing the session uses them exactly as if they had been entered in the session itself.
import { PaymentBadge } from "@/components/molecules/payment-badge";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { useMutation, useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable } from "@/components/molecules/data-table";
import { DataToolbar } from "@/components/molecules/data-toolbar";
import { EmptyState } from "@/components/molecules/empty-state";
import { StatusBadge } from "@/components/atoms/status-badge";
import { AtomIcon } from "@/components/atoms/icon";
import { formatDate, fullName } from "@/lib/format";
import { useUrlState } from "@/hooks/use-url-state";
import * as API from "./assessments-api";
import { SessionVitalsEditor } from "@/components/features/therapy-sessions/SessionVitalsEditor";
import { TriageHistoryPanel } from "./TriageHistoryPanel";
import { VitalsSummary } from "@/components/features/therapy-sessions/VitalsSummary";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { buildDefaults, payloadFrom, type FormValues, type SessionDetail, type SessionVital } from "@/components/features/therapy-sessions/session-form";
import type { SessionListItem } from "@/components/features/therapy-sessions/session-list-shared";

type TriageRow = SessionListItem & { vitals?: SessionVital[] };
interface TriageResponse { items: TriageRow[]; total: number }

const startVitals = (s: TriageRow) => (s.vitals ?? []).filter((v) => v.phase === "START");
const recorded = (s: TriageRow) => s.painLevel != null || startVitals(s).length > 0;

const SHOWN = 2;
const fmt = (v: SessionVital) => `${v.value}${v.unit ? ` ${v.unit}` : ""}`;

/** Pain plus the first couple of vitals on one line; the rest sit behind a "+N more" pop-over so the row stays short. */
function TriageSummary({ row }: { row: TriageRow }) {
  const vitals = startVitals(row);
  if (!recorded(row)) return <span className="text-xs text-muted-foreground">Not recorded</span>;
  const chips = [
    ...(row.painLevel != null ? [{ label: "Pain", value: `${row.painLevel}/10` }] : []),
    ...vitals.map((v) => ({ label: v.name, value: fmt(v) })),
  ];
  const extra = chips.length - SHOWN;
  const chip = (c: { label: string; value: string }) => (
    <span key={c.label} className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border bg-muted/20 px-2 py-0.5 text-xs">
      <span className="text-muted-foreground">{c.label}</span>
      <span className="font-semibold">{c.value}</span>
    </span>
  );
  return (
    <div className="flex items-center gap-1.5">
      {chips.slice(0, SHOWN).map(chip)}
      {extra > 0 ? (
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" onClick={(e) => e.stopPropagation()} className="rounded-md border border-navy-200 px-2 py-0.5 text-xs font-medium text-navy-800 hover:bg-navy-50">
              +{extra} more
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-auto max-w-sm p-3" onClick={(e) => e.stopPropagation()}>
            <VitalsSummary vitals={vitals} painStart={row.painLevel} />
          </PopoverContent>
        </Popover>
      ) : null}
    </div>
  );
}

export function TriageTab({ canManage }: { canManage: boolean }) {
  const router = useRouter();
  const qc = useQueryClient();
  const [search, setSearch] = useUrlState("tr_q", "");
  const dq = API.useDebounced(search, 300);
  const [page, setPage] = useUrlState("tr_page", 1);
  const [pageSize, setPageSize] = useUrlState("tr_size", 10);
  const [target, setTarget] = useState<TriageRow | null>(null);
  const [history, setHistory] = useState<TriageRow | null>(null);

  const listQ = useQuery({
    queryKey: ["sessions", "triage", { dq, page, pageSize }],
    placeholderData: keepPreviousData,
    queryFn: () => {
      const q = new URLSearchParams({ open: "1", page: String(page), pageSize: String(pageSize) });
      if (dq) q.set("q", dq);
      return apiFetch<TriageResponse>(`/api/sessions?${q}`);
    },
  });
  const items = listQ.data?.items ?? [];
  const goToSession = (id: string) => router.push(`/therapy-sessions/${id}`);

  return (
    <div className="space-y-4">
      <div className="mb-1.5">
        <DataToolbar
          search={{ value: search, onChange: (v) => { setSearch(v); setPage(1); }, placeholder: "Search patient or code…" }}
          onRefresh={() => listQ.refetch()}
          refreshing={listQ.isFetching}
        />
      </div>
      <DataTable
        rows={items}
        rowKey={(s) => s.id}
        loading={listQ.isLoading}
        loadingRows={5}
        minWidth="min-w-200"
        onRowClick={setHistory}
        empty={
          <EmptyState
            icon="HeartPulse"
            title={dq ? "No patients match your search" : "No patients waiting for triage"}
            description={dq ? "Try a different name or code." : "Patients appear here once their treatment plan is active."}
          />
        }
        pagination={{ page, pageSize, total: listQ.data?.total ?? 0, onPageChange: setPage, onPageSizeChange: (n) => { setPageSize(n); setPage(1); } }}
        columns={[
          {
            id: "patient", header: "Patient", className: "whitespace-nowrap",
            cell: (s) => (
              <>
                <p className="text-sm font-medium">{fullName(s.diagnosis.patient)}</p>
                <p className="text-xs text-muted-foreground">{s.diagnosis.patient.patientCode}</p>
              </>
            ),
          },
          { id: "diagnosis", header: "Diagnosis", className: "max-w-60", cell: (s) => <p className="truncate text-sm">{s.diagnosis.title}</p> },
          { id: "date", header: "Session", className: "whitespace-nowrap", cell: (s) => <span className="text-xs">{formatDate(s.date)}</span> },
          { id: "status", header: "Status", cell: (s) => <StatusBadge status={s.status} /> },
          { id: "payment", header: "Payment", className: "whitespace-nowrap", cell: (s) => <PaymentBadge payment={s.payment} /> },
          {
            id: "triage", header: "Triage",
            cell: (s) => <TriageSummary row={s} />,
          },
          {
            id: "actions", header: "", className: "whitespace-nowrap text-right",
            cell: (s) => (
              <div className="flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                {canManage && s.status === "PLANNED" ? (
                  <Button size="sm" variant="outline" onClick={() => setTarget(s)}>
                    <AtomIcon name={recorded(s) ? "Pencil" : "HeartPulse"} className="h-3.5 w-3.5" />
                    {recorded(s) ? "Edit triage" : "Record triage"}
                  </Button>
                ) : null}
                <Button size="sm" onClick={() => goToSession(s.id)}>
                  <AtomIcon name="ClipboardList" className="h-3.5 w-3.5" /> Open session
                </Button>
              </div>
            ),
          },
        ]}
      />
      <TriageHistoryPanel row={history} onClose={() => setHistory(null)} onRecord={canManage ? setTarget : undefined} />
      <TriageDialog
        row={target}
        onClose={() => setTarget(null)}
        onSaved={() => qc.invalidateQueries({ queryKey: ["sessions"] })}
        onGoToSession={goToSession}
      />
    </div>
  );
}

function TriageDialog({ row, onClose, onSaved, onGoToSession }: {
  row: TriageRow | null; onClose: () => void; onSaved: () => void; onGoToSession: (id: string) => void;
}) {
  const detailQ = useQuery({
    queryKey: ["session", row?.id],
    enabled: !!row,
    queryFn: () => apiFetch<{ session: SessionDetail }>(`/api/sessions/${row!.id}`),
  });
  return (
    <Dialog open={!!row} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Triage{row ? ` — ${fullName(row.diagnosis.patient)}` : ""}</DialogTitle>
          <DialogDescription>Record the patient&apos;s pain and vitals before treatment. They are kept on the session and used when it is completed.</DialogDescription>
        </DialogHeader>
        {detailQ.data && row ? (
          <TriageForm key={row.id} session={detailQ.data.session} onClose={onClose} onSaved={onSaved} onGoToSession={onGoToSession} />
        ) : <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>}
      </DialogContent>
    </Dialog>
  );
}

function TriageForm({ session, onClose, onSaved, onGoToSession }: {
  session: SessionDetail; onClose: () => void; onSaved: () => void; onGoToSession: (id: string) => void;
}) {
  const form = useForm<FormValues>({ defaultValues: buildDefaults(session) });
  const flushRef = useRef<(() => void) | null>(null);
  useEffect(() => { form.reset(buildDefaults(session)); }, [session, form]);

  const save = useMutation({
    mutationFn: async () => {
      flushRef.current?.();
      const { painLevel, vitals } = payloadFrom(form.getValues());
      await apiFetch(`/api/sessions/${session.id}`, { method: "PATCH", json: { painLevel, vitals } });
    },
    onError: (err: Error) => toast.error("Could not save triage", { description: err.message }),
  });
  const run = (then?: () => void) => save.mutate(undefined, {
    onSuccess: () => { toast.success("Triage recorded"); onSaved(); onClose(); then?.(); },
  });

  return (
    <>
      <SessionVitalsEditor form={form} phase="START" flushRef={flushRef} />
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button variant="outline" onClick={() => run()} disabled={save.isPending}>Save</Button>
        <Button onClick={() => run(() => onGoToSession(session.id))} disabled={save.isPending}>
          <AtomIcon name={save.isPending ? "Loader2" : "ArrowRight"} className="h-4 w-4" /> Save &amp; go to session
        </Button>
      </DialogFooter>
    </>
  );
}
