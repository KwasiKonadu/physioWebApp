"use client";
// Reports: inventory & sales report tab.

import { labelize } from "@/lib/constants";
import { formatMoney } from "@/lib/format";
import { ReportBarChart, ReportDonut } from "./report-charts-lazy";
import { DataTable } from "@/components/molecules/data-table";
import { StatCard, makeTrend } from "@/components/molecules/stat-card";
import { SectionCard } from "@/components/molecules/section-card";
import { EmptyStateCompact } from "@/components/molecules/empty-state";
import { Badge } from "@/components/ui/badge";
import { InventoryReport } from "./report-types";
import { NAVY, TEAL } from "./report-utils";

const STATUS = {
  LOW: { label: "Low stock", cls: "border-amber-200 bg-amber-50 text-amber-700" },
  OUT: { label: "Out of stock", cls: "border-rose-200 bg-rose-50 text-rose-700" },
} as const;

export function InventoryTab({ report, prev, prevLabel }: { report: InventoryReport; prev?: InventoryReport; prevLabel: string }) {
  const s = report.stats;
  const title = `vs ${prevLabel}`;
  // keep the day axis readable on long ranges
  const xInterval = Math.max(0, Math.ceil(report.salesByDay.length / 10) - 1);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Sales revenue" value={formatMoney(s.revenueCents)} icon="ShoppingCart" tone="emerald" hint={`${s.transactions} sale${s.transactions === 1 ? "" : "s"}`} trend={makeTrend(s.revenueCents, prev?.stats.revenueCents, { title })} />
        <StatCard label="Units sold" value={s.unitsSold} icon="Package" tone="sky" hint={s.voidedSales ? `${s.voidedSales} voided` : "Excluding voided"} trend={makeTrend(s.unitsSold, prev?.stats.unitsSold, { title })} />
        <StatCard label="Stock value" value={formatMoney(s.stockValueCents)} icon="Wallet" tone="navy" hint={`${s.itemsTracked} items tracked`} />
        <StatCard label="Needs reorder" value={s.lowStock + s.outOfStock} icon="AlertTriangle" tone="amber" hint={`${s.lowStock} low · ${s.outOfStock} out`} />
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <SectionCard title="Sales revenue by day" icon="BarChart3" className="lg:col-span-2">
          {s.transactions === 0 ? (
            <EmptyStateCompact message="No sales in the selected period" />
          ) : (
            <ReportBarChart data={report.salesByDay} xKey="day" series={[{ key: "revenueCents", name: "Revenue", color: NAVY }]} formatValue={formatMoney} formatAxis={(v) => `₵${v / 100}`} yWidth={52} xInterval={xInterval} />
          )}
        </SectionCard>

        <SectionCard title="Revenue by payment method" icon="CreditCard">
          {report.revenueByMethod.length === 0 ? (
            <EmptyStateCompact message="No sales in the selected period" />
          ) : (
            <ReportDonut data={report.revenueByMethod.map((r) => ({ name: r.method, value: r.amountCents }))} formatName={labelize} formatValue={formatMoney} />
          )}
        </SectionCard>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <SectionCard title="Top selling items" icon="Trophy" noPadding className="lg:col-span-2">
          <DataTable
            bare
            maxHeight="max-h-none"
            rows={report.topItems}
            rowKey={(i) => i.name}
            empty={<EmptyStateCompact message="No items sold in the selected period" />}
            columns={[
              { id: "rank", header: "#", className: "w-8", cell: (_i, idx) => <span className="text-xs text-muted-foreground">{idx + 1}</span> },
              { id: "name", header: "Item", cell: (i) => <span className="text-sm font-medium">{i.name}</span> },
              { id: "units", header: "Units sold", align: "right", cell: (i) => <span className="text-sm tabular-nums">{i.units} <span className="text-xs text-muted-foreground">{i.unit}</span></span> },
              { id: "revenue", header: "Revenue", align: "right", cell: (i) => <span className="text-sm font-semibold tabular-nums">{formatMoney(i.revenueCents)}</span> },
            ]}
          />
        </SectionCard>

        <SectionCard title="Stock movement" icon="ArrowLeftRight" contentClassName="pt-3">
          <div className="space-y-2 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Units received</span><span className="font-semibold text-emerald-700">{s.unitsReceived}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Units issued (used / sold)</span><span className="font-semibold text-rose-600">{s.unitsIssued}</span></div>
            <div className="flex justify-between border-t pt-2"><span className="text-muted-foreground">Net change</span><span className="font-semibold">{s.unitsReceived - s.unitsIssued > 0 ? "+" : ""}{s.unitsReceived - s.unitsIssued}</span></div>
          </div>
        </SectionCard>
      </div>

      <SectionCard title="Stock value by category" icon="Layers">
        {report.stockByCategory.length === 0 ? (
          <EmptyStateCompact message="No inventory items yet" />
        ) : (
          <ReportBarChart data={report.stockByCategory} xKey="category" series={[{ key: "valueCents", name: "Stock value", color: TEAL }]} colorByPoint={[NAVY, TEAL, "#0ea5e9"]} formatValue={formatMoney} formatAxis={(v) => `₵${v / 100}`} yWidth={52} height={240} />
        )}
      </SectionCard>

      <SectionCard title="Reorder list (low and out of stock)" icon="AlertTriangle" noPadding>
        <DataTable
          bare
          maxHeight="max-h-none"
          rows={report.reorderList}
          rowKey={(i) => i.id}
          empty={<EmptyStateCompact message="Everything is stocked above its reorder level" />}
          columns={[
            { id: "name", header: "Item", cell: (i) => <div><p className="text-sm font-medium">{i.name}</p>{i.sku ? <p className="text-xs text-muted-foreground">{i.sku}</p> : null}</div> },
            { id: "category", header: "Category", hideBelow: "md", cell: (i) => <span className="text-sm text-muted-foreground">{i.category}</span> },
            { id: "qty", header: "In stock", align: "right", cell: (i) => <span className="text-sm font-semibold tabular-nums">{i.quantity} <span className="text-xs font-normal text-muted-foreground">{i.unit}</span></span> },
            { id: "reorder", header: "Reorder at", align: "right", cell: (i) => <span className="text-sm tabular-nums text-muted-foreground">{i.reorderLevel}</span> },
            { id: "supplier", header: "Supplier", hideBelow: "lg", cell: (i) => <span className="text-sm text-muted-foreground">{i.supplier || "—"}</span> },
            { id: "status", header: "Status", cell: (i) => <Badge variant="outline" className={`text-[10px] ${STATUS[i.status].cls}`}>{STATUS[i.status].label}</Badge> },
          ]}
        />
      </SectionCard>
    </div>
  );
}
