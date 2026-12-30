"use client";
// Dashboard Middle column: revenue mix, appointment status and items needing attention.

import { useState } from "react";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { SectionCard } from "@/components/molecules/section-card";
import { EmptyState } from "@/components/molecules/empty-state";
import { Button } from "@/components/ui/button";
import { StatusBars } from "./dashboard-charts-lazy";
import { ReportDonut } from "../reports/report-charts-lazy";
import { useUIStore } from "@/stores/app-store";
import type { DashboardData, DashboardSummary } from "./dashboard-types";
import { DashboardSalesRestockCard } from "./DashboardSalesRestockCard";

export function DashboardMiddleColumn({ windowLabel, mix, mixTotal, m, data, isLoading }: { windowLabel: string; mix: { name: string; value: number; color: string }[]; mixTotal: number; m: DashboardSummary["metrics"] | undefined; data: DashboardData | undefined; isLoading: boolean }) {
  const navigate = useUIStore((s) => s.navigate);
  const [activeSlice, setActiveSlice] = useState<number | null>(null); // shared by the revenue ring and its list
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <SectionCard title="Revenue mix" icon="PieChart" description="Selected period" loading={isLoading}>
          <ReportDonut data={mix} formatValue={formatMoney} centreValue={m ? formatMoney(m.revenueCollectedCents) : "—"} centreLabel="collected" showLegend={false} active={activeSlice} onActiveChange={setActiveSlice} />
          <div className="mt-3 space-y-0.5">
            {mix.map((x, i) => (
              <div
                key={x.name}
                tabIndex={0}
                onMouseEnter={() => setActiveSlice(i)}
                onMouseLeave={() => setActiveSlice(null)}
                onFocus={() => setActiveSlice(i)}
                onBlur={() => setActiveSlice(null)}
                className={cn(
                  "flex items-center gap-2 rounded-md px-2 py-1 text-sm outline-none transition-colors",
                  activeSlice === i ? "bg-slate-100" : "hover:bg-slate-50",
                  activeSlice !== null && activeSlice !== i && "opacity-50",
                )}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: x.color }} />
                <span className="text-slate-600">{x.name}</span>
                <span className="ml-auto font-semibold">{formatMoney(x.value)}</span>
                <span className="w-9 text-right text-xs text-muted-foreground">{Math.round((x.value / mixTotal) * 100)}%</span>
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between rounded-lg bg-rose-50 px-3 py-2">
            <div>
              <p className="text-xs font-medium text-rose-700">Outstanding balance</p>
              <p className="text-sm font-bold text-rose-800">{m ? formatMoney(m.outstandingAmountCents) : "—"}</p>
            </div>
            <Button size="sm" variant="outline" className="border-rose-200 text-rose-700 hover:bg-rose-100" onClick={() => navigate("billing", { focusTab: "invoices" })}>
              Review
            </Button>
          </div>
        </SectionCard>

      <SectionCard title="Appointment status" icon="ListChecks" description={windowLabel} loading={isLoading}>
          {(data?.charts.appointmentStatus || []).length === 0 ? (
            <EmptyState icon="CalendarX" title="No appointments" description="Nothing booked in this window." />
          ) : (
            <StatusBars rows={data?.charts.appointmentStatus || []} />
          )}
        </SectionCard>

      {data?.inventory ? <div className="flex-1 [&>*]:h-full"><DashboardSalesRestockCard inventory={data.inventory} /></div> : null}
    </div>
  );
}
