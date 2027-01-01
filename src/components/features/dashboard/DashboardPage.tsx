"use client";
// FEATURE: Dashboard — operational overview (metrics, clinical, financial, activity)
import { useCanRecordVitals } from "../vitals/hooks";
import { RecordVitalsPanel } from "../vitals/RecordVitalsPanel";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import { formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/molecules/page-header";
import { StatCard } from "@/components/molecules/stat-card";
import { DONUT_COLORS } from "../reports/donut-colors";
import { PERMS } from "@/lib/constants";
import { hasPermission, useAuthStore, useUIStore } from "@/stores/app-store";
import type { DashboardData, DashboardSummary, Range } from "./dashboard-types";
import { DashboardRangeBar } from "./DashboardRangeBar";
import { DashboardLeftColumn } from "./DashboardLeftColumn";
import { DashboardMiddleColumn } from "./DashboardMiddleColumn";
import { DashboardRightColumn } from "./DashboardRightColumn";
import NewSalePanel from "../inventory/NewSalePanel";
import PatientRegistrationDialog from "../patients/PatientRegistrationDialog";

export default function DashboardPage() {
  const [range, setRange] = useState<Range>("today");
  const [customFrom, setCustomFrom] = useState<Date | undefined>();
  const [customTo, setCustomTo] = useState<Date | undefined>();
  const navigate = useUIStore((s) => s.navigate);
  const user = useAuthStore((s) => s.user);
  const [saleOpen, setSaleOpen] = useState(false);
  const [registerOpen, setRegisterOpen] = useState(false);
  const [vitalsOpen, setVitalsOpen] = useState(false);
  const canVitals = useCanRecordVitals();
  const quickActions = [
    { label: "New sale", hint: "Sell items from stock", icon: "ShoppingCart", tone: "bg-emerald-50 text-emerald-600", perm: PERMS.inventoryManage, go: () => setSaleOpen(true) },
    { label: "Register patient", hint: "Create a new patient record", icon: "UserPlus", tone: "bg-navy-50 text-navy-800", perm: PERMS.patientsManage, go: () => setRegisterOpen(true) },
    { label: "Record vitals", hint: "Take a patient's vital signs", icon: "HeartPulse", tone: "bg-rose-50 text-rose-600", perm: canVitals ? PERMS.dashboardView : "", go: () => setVitalsOpen(true) },
    { label: "Patients", hint: "Find patient records", icon: "Users", tone: "bg-navy-50 text-navy-800", perm: PERMS.patientsView, go: () => navigate("patients") },
    { label: "Appointments", hint: "Book & manage the calendar", icon: "CalendarPlus", tone: "bg-sky-50 text-sky-600", perm: PERMS.appointmentsView, go: () => navigate("appointments") },
    { label: "Assessments", hint: "Clinical assessments", icon: "ClipboardList", tone: "bg-navy-50 text-navy-800", perm: PERMS.clinicalView, go: () => navigate("assessments") },
    { label: "Therapy sessions", hint: "Document treatments", icon: "Activity", tone: "bg-emerald-50 text-emerald-600", perm: PERMS.clinicalView, go: () => navigate("therapy-sessions") },
    { label: "Invoices", hint: "Bill & record payments", icon: "Receipt", tone: "bg-rose-50 text-rose-600", perm: PERMS.billingView, go: () => navigate("billing", { focusTab: "invoices" }) },
    { label: "Reports", hint: "Operational insights", icon: "BarChart3", tone: "bg-amber-50 text-amber-600", perm: PERMS.reportsView, go: () => navigate("reports") },
  ].filter((q) => q.perm && hasPermission(user, q.perm));

  const queryString = range === "custom" && customFrom && customTo
    ? `range=custom&from=${customFrom.toISOString()}&to=${customTo.toISOString()}`
    : `range=${range}`;

  const rangeKey = [range, customFrom?.toISOString(), customTo?.toISOString()];
  const summary = useQuery({
    queryKey: ["dashboard", "summary", ...rangeKey],
    queryFn: () => apiFetch<DashboardSummary>(`/api/dashboard?part=summary&${queryString}`),
  });
  const { data, isLoading } = useQuery({
    queryKey: ["dashboard", "details", ...rangeKey],
    queryFn: () => apiFetch<DashboardData>(`/api/dashboard?${queryString}`),
    meta: { background: true }, // the page splash does not wait for this one
  });

  const m = summary.data?.metrics;
  const trend = data?.charts.trend || [];
  const windowDays = data?.charts.windowDays ?? 7;
  const windowLabel = range === "custom" ? "Selected range" : `Last ${windowDays} days`;
  const windowRevenue = trend.reduce((s, t) => s + t.revenue, 0);
  const avgRevenue = Math.round(windowRevenue / Math.max(1, trend.length));
  const totalAppts = trend.reduce((s, t) => s + t.appointments, 0);
  const totalSessions = trend.reduce((s, t) => s + t.sessions, 0);
  const totalNewPatients = trend.reduce((s, t) => s + t.newPatients, 0);
  const mix = [
    { name: "Pay-as-you-go", value: data?.revenue.paygCents ?? 0, color: DONUT_COLORS[0] },
    { name: "Packages", value: data?.revenue.packageCents ?? 0, color: DONUT_COLORS[1] },
    { name: "Insurance", value: data?.revenue.insuranceCents ?? 0, color: DONUT_COLORS[2] },
    { name: "Product sales", value: data?.revenue.salesCents ?? 0, color: DONUT_COLORS[3] },
  ];
  const mixTotal = mix.reduce((s, x) => s + x.value, 0) || 1;

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Operational overview of clinic activity"
        icon="LayoutDashboard"
      />

      <DashboardRangeBar
        range={range} setRange={setRange}
        customFrom={customFrom} setCustomFrom={setCustomFrom}
        customTo={customTo} setCustomTo={setCustomTo}
      />

      {/* Summary metrics */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <StatCard label="Patients" value={m?.totalPatients ?? 0} icon="Users" tone="navy" loading={summary.isLoading} hint={`+${m?.newPatients ?? 0} new`} onClick={() => navigate("patients")} />
        <StatCard label="Active diagnoses" value={m?.activeDiagnoses ?? 0} icon="GitBranch" tone="teal" loading={summary.isLoading} onClick={() => navigate("patients")} />
        <StatCard label="Appts today" value={m?.todaysAppointments ?? 0} icon="CalendarDays" tone="sky" loading={summary.isLoading} onClick={() => navigate("appointments")} />
        <StatCard label="Sessions done" value={m?.completedSessions ?? 0} icon="Activity" tone="emerald" loading={summary.isLoading} hint="in period" onClick={() => navigate("therapy-sessions")} />
        <StatCard label="Reviews due" value={m?.reviewsDue ?? 0} icon="TrendingUp" tone="amber" loading={summary.isLoading} onClick={() => navigate("progress-reviews")} />
        <StatCard label="Open invoices" value={m?.outstandingInvoices ?? 0} icon="Receipt" tone="rose" loading={summary.isLoading} hint={m ? formatMoney(m.outstandingAmountCents) : undefined} onClick={() => navigate("billing", { focusTab: "invoices" })} />
        <StatCard label="Revenue" value={m ? formatMoney(m.revenueCollectedCents) : "—"} icon="Wallet" tone="teal" loading={summary.isLoading} hint="in period" onClick={() => navigate("billing")} />
      </div>

      {/* Three independent columns — cards keep their natural height */}
      <div className="mt-4 grid gap-4 xl:grid-cols-[1.35fr_1fr_1fr]">
        <DashboardLeftColumn windowLabel={windowLabel} windowRevenue={windowRevenue} avgRevenue={avgRevenue} totalAppts={totalAppts} totalSessions={totalSessions} totalNewPatients={totalNewPatients} trend={trend} data={data} isLoading={isLoading} />
        <DashboardMiddleColumn windowLabel={windowLabel} mix={mix} mixTotal={mixTotal} m={m} data={data} isLoading={isLoading} />
        <DashboardRightColumn data={data} isLoading={isLoading} quickActions={quickActions} />
      </div>

      <NewSalePanel open={saleOpen} onClose={() => setSaleOpen(false)} />
      {vitalsOpen ? <RecordVitalsPanel onClose={() => setVitalsOpen(false)} /> : null}
      <PatientRegistrationDialog
        open={registerOpen}
        onOpenChange={setRegisterOpen}
        onRegistered={(patientId) => navigate("patients", { patientId })}
      />
    </div>
  );
}
