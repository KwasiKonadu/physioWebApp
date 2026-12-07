"use client";
// Dashboard Left column: revenue, activity trend and active diagnoses.

import { useState } from "react";
import { formatDate } from "@/lib/format";
import { SectionCard } from "@/components/molecules/section-card";
import { StatusBadge } from "@/components/atoms/status-badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ActivityAreaChart, RevenueAreaChart } from "./dashboard-charts-lazy";
import { VIZ, type TrendPoint } from "./dashboard-viz";
import { APP } from "@/lib/constants";
import { useUIStore } from "@/stores/app-store";
import type { DashboardData } from "./dashboard-types";
import { EmptyStateCompact } from "./DashboardParts";
import { DashboardInventoryCard } from "./DashboardInventoryCard";
import { DashboardAttentionCard } from "./DashboardAttentionCard";

export function DashboardLeftColumn({ windowLabel, windowRevenue, avgRevenue, totalAppts, totalSessions, totalNewPatients, trend, data, isLoading }: { windowLabel: string; windowRevenue: number; avgRevenue: number; totalAppts: number; totalSessions: number; totalNewPatients: number; trend: TrendPoint[]; data: DashboardData | undefined; isLoading: boolean }) {
  const navigate = useUIStore((s) => s.navigate);
  const [view, setView] = useState("active");
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <SectionCard title="Revenue" icon="LineChart" description={windowLabel} loading={isLoading}
          actions={<Button variant="outline" size="sm" onClick={() => navigate("billing")}>Billing</Button>}>
          <div className="mb-2 flex flex-wrap items-end gap-x-8 gap-y-2">
            <div>
              <p className="text-2xl font-bold leading-tight text-navy-800">{APP.currencySymbol}{windowRevenue.toLocaleString()}</p>
              <p className="text-xs text-muted-foreground">Collected · {windowLabel.toLowerCase()}</p>
            </div>
            <div>
              <p className="text-lg font-semibold leading-tight text-slate-700">{APP.currencySymbol}{avgRevenue.toLocaleString()}</p>
              <p className="text-xs text-muted-foreground">Daily average</p>
            </div>
          </div>
          <div className="h-44"><RevenueAreaChart data={trend} symbol={APP.currencySymbol} /></div>
        </SectionCard>

      <SectionCard title="Appointments & sessions" icon="Activity" description={windowLabel} loading={isLoading}>
          <div className="mb-2 flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-slate-600">
            <span className="flex items-center gap-2"><span className="h-0.5 w-4 rounded" style={{ background: VIZ.blue }} />Appointments <b className="text-slate-800">{totalAppts}</b></span>
            <span className="flex items-center gap-2"><span className="h-0.5 w-4 rounded" style={{ background: VIZ.teal }} />Sessions completed <b className="text-slate-800">{totalSessions}</b></span>
            <span className="flex items-center gap-2 text-muted-foreground">New patients <b className="text-slate-800">{totalNewPatients}</b></span>
          </div>
          <div className="h-40"><ActivityAreaChart data={trend} /></div>
        </SectionCard>

      {/* side by side when the column is wide enough, stacked otherwise */}
      <div className="@container flex-1">
      <div className="grid h-full gap-4 @md:grid-cols-2">
      <SectionCard title="Diagnoses" icon="Stethoscope" loading={isLoading} className="min-w-0"
          actions={<Button variant="outline" size="sm" onClick={() => navigate("patients")}>View all</Button>}>
          <Tabs value={view} onValueChange={setView}>
            <TabsList className="h-8 w-full">
              <TabsTrigger value="active" className="text-xs">Active</TabsTrigger>
              <TabsTrigger value="discharged" className="text-xs">Discharged</TabsTrigger>
            </TabsList>
            {/* both panels share one grid cell, so the card keeps the taller one's height */}
            <div className="grid grid-cols-1">
            <TabsContent value="active" forceMount className="col-start-1 row-start-1 min-w-0 data-[state=inactive]:invisible">
              {(data?.activeDiagnosesList || []).length === 0 ? (
                <EmptyStateCompact title="No active diagnoses" />
              ) : (
                <div className="grid grid-cols-1 gap-2">
                  {(data?.activeDiagnosesList || []).slice(0, 6).map((e) => (
                    <button key={e.id} type="button" className="rounded-lg border p-2.5 text-left transition-colors hover:border-navy-600 hover:bg-navy-50/40" onClick={() => navigate("patients", { patientId: e.patientId })}>
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                        <p className="max-w-full truncate text-sm font-semibold">{e.patientName}</p>
                        <StatusBadge status={e.status} />
                      </div>
                      <p className="truncate text-xs text-muted-foreground">{e.title} · {e.therapist}</p>
                      <div className="mt-2.5 flex items-center gap-2">
                        <Progress value={Math.min(100, (e.sinceReview / e.threshold) * 100)} className="h-1.5" />
                        <span className="shrink-0 text-[10px] font-medium text-muted-foreground">{e.sinceReview}/{e.threshold} to review</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </TabsContent>
            <TabsContent value="discharged" forceMount className="col-start-1 row-start-1 min-w-0 data-[state=inactive]:invisible">
              {(data?.recentlyDischarged || []).length === 0 ? (
                <EmptyStateCompact title="No discharged diagnoses" />
              ) : (
                <div className="grid grid-cols-1 gap-2">
                  {(data?.recentlyDischarged || []).map((d) => (
                    <button key={d.id} type="button" className="min-w-0 rounded-lg border p-2.5 text-left transition-colors hover:border-navy-600 hover:bg-navy-50/40" onClick={() => navigate("patients", { patientId: d.patientId })}>
                      <p className="truncate text-sm font-semibold">{d.patientName}</p>
                      <p className="truncate text-xs text-muted-foreground">{d.title}</p>
                      <p className="text-xs text-muted-foreground">Discharged {d.closedDate ? formatDate(d.closedDate) : "—"}</p>
                    </button>
                  ))}
                </div>
              )}
            </TabsContent>
            </div>
          </Tabs>
        </SectionCard>
      <div className="flex min-w-0 flex-col gap-4">
        {data?.inventory ? <DashboardInventoryCard inventory={data.inventory} /> : null}
        <DashboardAttentionCard data={data} isLoading={isLoading} />
      </div>
      </div>
      </div>
    </div>
  );
}
