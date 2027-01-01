"use client";
// FEATURE: Session documentation — vitals, interventions delivered, completion, cancellation, read-only history

import { InPatientBadge } from "../admissions/Admission";
import { PaymentBanner } from "@/components/molecules/payment-badge";
import { PageBreadcrumb } from "@/components/molecules/page-breadcrumb";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SessionHistory, useSessionHistory } from "./SessionHistory";
import { PastSessionPanel } from "./PastSessionPanel";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import { minutesToTime, formatDate, initials } from "@/lib/format";
import { PERMS, labelize } from "@/lib/constants";
import { hasPermission, useAuthStore, useUIStore } from "@/stores/app-store";
import { PageHeader } from "@/components/molecules/page-header";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { EmptyState } from "@/components/molecules/empty-state";
import { StatusBadge } from "@/components/atoms/status-badge";
import { AtomIcon } from "@/components/atoms/icon";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { EDITABLE_STATUSES, DetailResponse } from "./session-form";
import { ReadOnlyDocumentation, PackageLedgerCard } from "./SessionReadOnly";
import { PackageBalanceNotice } from "../patients/PackageBalanceNotice";
import { SessionEditForm } from "./SessionEditForm";
import { SessionPlanPanel } from "./SessionPlanPanel";
import { MedicalHold } from "./MedicalHold";

// ---- Main view ----
// The Session tab only ever shows the upcoming (or in-progress) session; past ones open from History.
export default function SessionDocumentView({ sessionId, pastId, onBack }: { sessionId: string; pastId?: string | null; onBack: () => void }) {
  const navigate = useUIStore((s) => s.navigate);
  const user = useAuthStore((s) => s.user);
  const canManage = hasPermission(user, PERMS.clinicalManage);
  const [reviewDueFlag, setReviewDueFlag] = useState(false);
  const [actionsEl, setActionsEl] = useState<HTMLDivElement | null>(null);
  const router = useRouter();
  const [tabChoice, setTab] = useState<string | null>(null);
  const [panelChoice, setPanel] = useState<string | null | undefined>(undefined);
  // whether the link that brought us here pointed at a past session
  const [arrivedPast, setArrivedPast] = useState<boolean | null>(null);
  const leaveRef = useRef<((go: () => void) => boolean) | null>(null);

  const detailQuery = useQuery({
    queryKey: ["session", sessionId],
    queryFn: () => apiFetch<DetailResponse>(`/api/sessions/${sessionId}`),
  });

  const session = detailQuery.data?.session;
  const ledger = detailQuery.data?.packageTransactions ?? [];
  const isPast = !!session && !EDITABLE_STATUSES.includes(session.status);
  const editable = !!session && !isPast && canManage;
  if (session && arrivedPast === null) setArrivedPast(isPast);

  // a past session hands the page over to the next one due, if there is one
  const history = useSessionHistory(isPast ? session : undefined);
  const others = (history.data?.items ?? []).filter((s) => s.id !== sessionId);
  const upcoming = others.find((s) => s.status === "IN_PROGRESS")
    ?? others.filter((s) => s.status === "PLANNED").sort((a, b) => a.date.localeCompare(b.date) || (a.timeMin ?? 0) - (b.timeMin ?? 0))[0];
  const redirectTo = isPast && upcoming && !history.isFetching && arrivedPast !== null
    ? `/therapy-sessions/${upcoming.id}${arrivedPast ? `?past=${sessionId}` : ""}`
    : null;
  useEffect(() => { if (redirectTo) router.replace(redirectTo); }, [redirectTo, router]);

  // ---- Loading / error ----
  if (detailQuery.isLoading || (isPast && history.isLoading) || redirectTo) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-40" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (detailQuery.isError || !session) {
    return (
      <EmptyState
        icon="AlertTriangle"
        title="Session not found"
        description={(detailQuery.error as Error)?.message || "This session may have been removed."}
        action={<Button variant="outline" onClick={onBack}>Back to sessions</Button>}
      />
    );
  }

  const patient = session.patient;
  const patientName = `${patient.firstName} ${patient.lastName}`;
  // null for a session-only client: no plan, hold, review cycle or discharge
  const diagnosis = session.diagnosis;
  const reviewDue = !!diagnosis && (reviewDueFlag || diagnosis.reviewDue);
  const goBack = () => { if (leaveRef.current?.(onBack)) return; onBack(); };
  const hasLedger = patient.paymentArrangement === "PACKAGE" || ledger.length > 0;
  const ledgerEl = <PackageLedgerCard transactions={ledger} arrangement={patient.paymentArrangement} />;
  const planned = detailQuery.data?.plan?.expectedTotalSessions;
  const courseDone = !!planned && !!diagnosis && diagnosis.totalCompletedSessions >= planned;
  const open = !!diagnosis && !["DISCHARGED", "DISCONTINUED"].includes(diagnosis.status);
  const tab = tabChoice ?? (pastId || arrivedPast ? "history" : "session");
  const panelId = panelChoice !== undefined ? panelChoice : pastId ?? (arrivedPast ? sessionId : null);
  const awaitingMedical = diagnosis?.status === "ON_HOLD" && diagnosis.awaitingMedical;
  const therapistName = session.therapist ? `${session.therapist.firstName} ${session.therapist.lastName}` : "—";

  return (
    <div className="space-y-4">
      <PageBreadcrumb items={[{ label: "Therapy Sessions", onClick: goBack }, { label: `Session — ${patientName}` }]} />
      <PageHeader title="Therapy session" description="Document the treatment delivered, vitals and clinical record" icon="Activity" />

      {!isPast ? <PackageBalanceNotice patientId={session.patientId} /> : null}

      {/* Summary card */}
      <div className="panel">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <Avatar className="h-12 w-12 rounded-xl">
              <AvatarFallback className="rounded-xl bg-navy-50 text-sm font-semibold text-navy-800">{initials(patientName)}</AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="min-w-0 truncate text-lg font-semibold tracking-tight">
                  {patient.isSessionClient ? patientName : (
                    <button
                      type="button"
                      title="Open patient profile"
                      className="truncate text-left transition-colors hover:text-navy-800 hover:underline focus-visible:outline-none focus-visible:underline"
                      onClick={() => navigate("patients", { patientId: session.patientId })}
                    >
                      {patientName}
                    </button>
                  )}
                </h2>
                <span className="code-chip">{patient.patientCode}</span>
                <InPatientBadge stay={patient.admissions?.[0]} />
                {!isPast ? <StatusBadge status={awaitingMedical ? "AWAITING_MEDICAL" : session.status} /> : null}
              </div>
              <p className="mt-0.5 truncate text-sm text-muted-foreground" title={patient.clientNote ?? undefined}>
                {diagnosis ? diagnosis.title : ["Session only", patient.phone, patient.clientNote].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-4 lg:shrink-0">
            {[
              ...(isPast ? [] : [
                { l: "Date & time", v: `${formatDate(session.date)} · ${minutesToTime(session.timeMin)}` },
                { l: "Therapist", v: therapistName },
              ]),
              { l: "Payment", v: labelize(patient.paymentArrangement) },
              ...(diagnosis ? [{ l: "Review cycle", v: `${diagnosis.sessionsSinceReview}/${diagnosis.reviewThreshold}${diagnosis.reviewDue ? " · due" : ""}`, warn: diagnosis.reviewDue }] : []),
            ].map((x: { l: string; v: string; warn?: boolean }) => (
              <div key={x.l} className="min-w-0">
                <dt className="label-caps-sm">{x.l}</dt>
                <dd className={cn("truncate text-sm font-semibold", x.warn && "text-amber-600")}>{x.v}</dd>
              </div>
            ))}
          </dl>
        </div>
        {isPast ? null : (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-3">
          {session.appointment ? (
            <button
              type="button"
              className="flex items-center gap-1.5 rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-xs font-medium text-sky-700 transition-colors hover:bg-sky-100"
              onClick={() => navigate("appointments", { appointmentId: session.appointment!.id })}
              title="Open linked appointment"
            >
              <AtomIcon name="CalendarDays" className="h-3.5 w-3.5" />
              Appointment · {formatDate(session.appointment.date)} {minutesToTime(session.appointment.startMin)}
            </button>
          ) : (
            <Badge variant="outline" className="text-muted-foreground">Walk-in / no linked appointment</Badge>
          )}
          {/* the edit form places its Save / Cancel / Start / Complete buttons here */}
          <div ref={setActionsEl} className="ml-auto flex flex-wrap items-center gap-2 empty:hidden" />
        </div>
        )}
      </div>

      {diagnosis && open && !isPast ? (
        <MedicalHold
          diagnosisId={diagnosis.id} sessionId={session.id} awaiting={awaitingMedical}
          history={diagnosis.holdHistory} canManage={canManage} actionsEl={actionsEl}
        />
      ) : null}

      {/* Review-due warning */}
      {diagnosis && reviewDue ? (
        <Alert className="border-amber-300 bg-amber-50 text-amber-800">
          <AtomIcon name="AlertTriangle" className="h-4 w-4" />
          <AlertTitle>Progress review now due</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {diagnosis.sessionsSinceReview}/{diagnosis.reviewThreshold} sessions completed since the last review — a progress review is required before continuing treatment.
            </span>
            <Button
              size="sm"
              variant="outline"
              className="border-amber-300 bg-white text-amber-800 hover:bg-amber-100"
              onClick={() => navigate("progress-reviews", { diagnosisId: diagnosis.id })}
            >
              Go to progress reviews
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <Tabs value={tab} onValueChange={setTab} className="gap-4">
        <TabsList>
          <TabsTrigger value="session"><AtomIcon name="Activity" className="h-4 w-4" />Session</TabsTrigger>
          <TabsTrigger value="history"><AtomIcon name="History" className="h-4 w-4" />History</TabsTrigger>
        </TabsList>
        {/* stays mounted so switching tabs never loses unsaved documentation */}
        <TabsContent value="session" forceMount className="space-y-4 data-[state=inactive]:hidden">
          {isPast ? (
            <div className="rounded-lg border bg-card p-4">
              <EmptyState
                icon={courseDone ? "CheckCircle2" : "CalendarClock"}
                title={courseDone ? "All planned sessions completed" : "No upcoming session"}
                description={courseDone
                  ? `${diagnosis?.totalCompletedSessions} of ${planned} sessions done. Past sessions are under History.`
                  : diagnosis
                    ? `${diagnosis.sessionsSinceReview}/${diagnosis.reviewThreshold} sessions toward the next progress review. Past sessions are under History.`
                    : "Book another with New session on the sessions list. Past sessions are under History."}
                action={canManage && diagnosis && open ? (courseDone ? (
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button variant="outline" onClick={() => navigate("progress-reviews", { diagnosisId: diagnosis.id })}>Progress review</Button>
                    <Button onClick={() => navigate("discharges", { diagnosisId: diagnosis.id })}>Discharge</Button>
                  </div>
                ) : (
                  <Button variant="outline" onClick={() => navigate("appointments", { patientId: session.patientId, diagnosisId: diagnosis.id })}>
                    Book next appointment
                  </Button>
                )) : undefined}
              />
            </div>
          ) : (
            <>
              {session.payment ? <PaymentBanner payment={session.payment} label="this session" canRecord={canManage} /> : null}
              {diagnosis ? (
                <SessionPlanPanel
                  plan={detailQuery.data?.plan ?? null}
                  diagnosisId={diagnosis.id}
                  completedSessions={diagnosis.totalCompletedSessions}
                />
              ) : null}
              {!editable ? (
                <ReadOnlyDocumentation session={session} aside={ledgerEl} hasAside={hasLedger} />
              ) : (
                <SessionEditForm
                  key={session.id}
                  session={session}
                  plannedInterventions={detailQuery.data?.plan?.interventions ?? []}
                  onBack={onBack}
                  onReviewDue={() => setReviewDueFlag(true)}
                  aside={ledgerEl}
                  hasAside={hasLedger}
                  leaveRef={leaveRef}
                  actionsEl={actionsEl}
                />
              )}
            </>
          )}
        </TabsContent>
        <TabsContent value="history">
          <SessionHistory of={session} onOpen={setPanel} />
        </TabsContent>
      </Tabs>

      <PastSessionPanel sessionId={panelId} onClose={() => setPanel(null)} />
    </div>
  );
}
