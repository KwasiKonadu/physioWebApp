"use client";
// Dashboard inventory card: product sales, stock value and stock warnings.

import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { SectionCard } from "@/components/molecules/section-card";
import { Button } from "@/components/ui/button";
import { useUIStore } from "@/stores/app-store";
import type { DashboardData } from "./dashboard-types";

export function DashboardInventoryCard({ inventory }: { inventory: NonNullable<DashboardData["inventory"]> }) {
  const navigate = useUIStore((s) => s.navigate);
  const stats = [
    { label: "Sales", value: formatMoney(inventory.salesCents), hint: `${inventory.salesCount} in period`, tone: "text-slate-800", tab: "sales" },
    { label: "Stock value", value: formatMoney(inventory.stockValueCents), hint: "At unit cost", tone: "text-slate-800" },
    { label: "Low stock", value: inventory.lowStock, hint: "At or below reorder level", tone: "text-amber-600" },
    { label: "Out of stock", value: inventory.outOfStock, hint: "Nothing left", tone: "text-rose-600" },
  ];
  return (
    <SectionCard title="Inventory" icon="Package"
      actions={<Button variant="outline" size="sm" onClick={() => navigate("inventory")}>View stock</Button>}>
      <div className="@container">
      <div className="grid grid-cols-1 gap-2 @[15rem]:grid-cols-2">
        {stats.map((s) => (
          <button key={s.label} type="button" onClick={() => navigate("inventory", { focusTab: s.tab })}
            className="min-w-0 rounded-lg border px-2.5 py-2 text-left transition-colors hover:border-navy-300 hover:bg-navy-50/50">
            <p className="truncate text-xs text-muted-foreground">{s.label}</p>
            <p className={cn("truncate text-lg font-semibold leading-tight", s.tone)}>{s.value}</p>
            <p className="truncate text-[11px] text-muted-foreground">{s.hint}</p>
          </button>
        ))}
      </div>
      </div>
    </SectionCard>
  );
}
