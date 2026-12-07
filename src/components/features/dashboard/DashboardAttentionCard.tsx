"use client";
// Dashboard card: progress reviews due.

import { SectionCard } from "@/components/molecules/section-card";
import { useUIStore } from "@/stores/app-store";
import type { DashboardData } from "./dashboard-types";
import { EmptyStateCompact } from "./DashboardParts";

export function DashboardAttentionCard({ data, isLoading }: { data: DashboardData | undefined; isLoading: boolean }) {
  const navigate = useUIStore((s) => s.navigate);
  return (
      <SectionCard title="Needs attention" icon="BellRing" loading={isLoading} className="flex-1">
          <div className="space-y-3">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-600">Progress reviews due</p>
              {(data?.reviewsDue || []).length === 0 ? (
                <EmptyStateCompact title="All caught up — no reviews due" />
              ) : (
                (data?.reviewsDue || []).map((r) => (
                  <button key={r.id} type="button" className="w-full rounded-lg border border-amber-200 bg-amber-50/50 p-2.5 text-left hover:bg-amber-50" onClick={() => navigate("progress-reviews", { diagnosisId: r.id })}>
                    <p className="truncate text-sm font-medium">{r.patientName}</p>
                    <p className="text-xs text-muted-foreground">{r.sessionsSinceReview}/{r.threshold} sessions · {r.therapist}</p>
                  </button>
                ))
              )}
            </div>
          </div>
        </SectionCard>
  );
}
