"use client";
// Side panel showing what was done in a past session — opened from the History tab.
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import { formatDate, formatDateTime, minutesToTime } from "@/lib/format";
import { labelize } from "@/lib/constants";
import { SidePanel, SidePanelBody } from "@/components/molecules/side-panel";
import { DetailRow, DetailGrid } from "@/components/molecules/detail-row";
import { StatusBadge } from "@/components/atoms/status-badge";
import { Skeleton } from "@/components/ui/skeleton";
import { VitalsSummary } from "./VitalsSummary";
import { PackageLedgerCard } from "./SessionReadOnly";
import type { DetailResponse } from "./session-form";

export function PastSessionPanel({ sessionId, onClose }: { sessionId: string | null; onClose: () => void }) {
  const query = useQuery({
    queryKey: ["session", sessionId],
    queryFn: () => apiFetch<DetailResponse>(`/api/sessions/${sessionId}`),
    enabled: !!sessionId,
  });
  const session = query.data?.session;
  const delivered = session?.status === "COMPLETED";

  return (
    <SidePanel
      open={!!sessionId}
      onOpenChange={(open) => { if (!open) onClose(); }}
      size="lg"
      title={session ? `Session — ${formatDate(session.date)}` : "Session"}
      headerExtra={session ? <StatusBadge status={session.status} /> : null}
      description={session ? `${session.diagnosis?.title ?? "Session only"} · ${minutesToTime(session.timeMin)}` : undefined}
    >
      <SidePanelBody className="space-y-5">
        {query.isError ? (
          <p className="text-sm text-rose-600">{(query.error as Error).message || "Could not load this session."}</p>
        ) : !session ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <>
            <DetailGrid cols={2}>
              <DetailRow label="Therapist" value={session.therapist ? `${session.therapist.firstName} ${session.therapist.lastName}` : "—"} />
              {delivered ? <DetailRow label="Treatment duration" value={session.durationMin ? `${session.durationMin} minutes` : "—"} /> : null}
              {session.completedAt ? <DetailRow label="Completed at" value={formatDateTime(session.completedAt)} /> : null}
              {delivered ? <DetailRow label="Therapist signature" value={session.therapistSignature || "—"} /> : null}
            </DetailGrid>

            {delivered ? (
              <>
                <section>
                  <p className="label-caps mb-2">Interventions delivered</p>
                  {session.interventions.length ? (
                    <ul className="space-y-2">
                      {session.interventions.map((i) => (
                        <li key={i.id} className="rounded-md border p-2.5 text-sm">
                          <p className="font-medium">{i.name}</p>
                          {i.details ? <p className="whitespace-pre-wrap text-muted-foreground">{i.details}</p> : null}
                          {i.notes ? <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground"><strong>Notes:</strong> {i.notes}</p> : null}
                        </li>
                      ))}
                    </ul>
                  ) : <p className="text-sm text-muted-foreground">No interventions recorded.</p>}
                </section>
                <section>
                  <p className="label-caps mb-2">Vitals — start → end</p>
                  <VitalsSummary vitals={session.vitals ?? []} painStart={session.painLevel} painEnd={session.painLevelEnd} showEnd />
                </section>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                This {labelize(session.status).toLowerCase()} session was not delivered. It doesn&apos;t count toward progress review or deduct a package session.
              </p>
            )}

            <DetailGrid cols={1}>
              {delivered ? <DetailRow label="Patient response" value={<span className="whitespace-pre-wrap">{session.patientResponse || "—"}</span>} /> : null}
              {delivered ? <DetailRow label="Clinical observations" value={<span className="whitespace-pre-wrap">{session.observations || "—"}</span>} /> : null}
              <DetailRow label="Notes" value={<span className="whitespace-pre-wrap">{session.notes || "—"}</span>} />
            </DetailGrid>

            <PackageLedgerCard transactions={query.data?.packageTransactions ?? []} arrangement={session.patient.paymentArrangement} />
          </>
        )}
      </SidePanelBody>
    </SidePanel>
  );
}
