"use client";
// Dashboard card: switch between recent product sales and items to restock.

import { useState } from "react";
import { formatMoney, relativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { SectionCard } from "@/components/molecules/section-card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useUIStore } from "@/stores/app-store";
import type { DashboardData } from "./dashboard-types";
import { EmptyStateCompact } from "./DashboardParts";

// both panels share one grid cell, so the card keeps the taller one's height
const PANEL = "col-start-1 row-start-1 min-w-0 data-[state=inactive]:invisible";

export function DashboardSalesRestockCard({ inventory }: { inventory: NonNullable<DashboardData["inventory"]> }) {
  const navigate = useUIStore((s) => s.navigate);
  const [view, setView] = useState("sales");
  return (
    <SectionCard title="Sales & restock" icon="ShoppingCart"
      actions={<Button variant="outline" size="sm" onClick={() => navigate("inventory", { focusTab: view === "sales" ? "sales" : undefined })}>View all</Button>}>
      <Tabs value={view} onValueChange={setView}>
        <TabsList className="h-8 w-full">
          <TabsTrigger value="sales" className="text-xs">Recent sales</TabsTrigger>
          <TabsTrigger value="restock" className="text-xs">Restock</TabsTrigger>
        </TabsList>
        <div className="grid grid-cols-1">
          <TabsContent value="sales" forceMount className={PANEL}>
            {inventory.recentSales.length === 0 ? (
              <EmptyStateCompact title="No sales yet" />
            ) : (
              <div className="space-y-2">
                {inventory.recentSales.map((s) => (
                  <div key={s.id} className="rounded-lg border p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-semibold">{s.customer || "Walk-in"}</p>
                      <span className="shrink-0 text-sm font-semibold tabular-nums">{formatMoney(s.totalCents)}</span>
                    </div>
                    <p className="truncate text-xs text-muted-foreground">{s.number} · {relativeTime(s.date)}</p>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
          <TabsContent value="restock" forceMount className={PANEL}>
            {inventory.restock.length === 0 ? (
              <EmptyStateCompact title="No items need restocking" />
            ) : (
              <div className="space-y-2">
                {inventory.restock.map((i) => (
                  <div key={i.id} className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs">
                    <span className="truncate font-medium">{i.name}</span>
                    <span className={cn("shrink-0", i.quantity <= 0 ? "text-rose-600" : "text-amber-600")}>
                      {i.quantity <= 0 ? "Out of stock" : `${i.quantity} ${i.unit} left`}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        </div>
      </Tabs>
    </SectionCard>
  );
}
