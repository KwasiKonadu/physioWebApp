"use client";
// Dashboard Right column: today's and upcoming appointments, quick actions and recent activity.

import { formatDate, formatMoney, minutesToTime } from "@/lib/format";
import { SectionCard } from "@/components/molecules/section-card";
import { EmptyState } from "@/components/molecules/empty-state";
import { StatusBadge } from "@/components/atoms/status-badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AtomIcon } from "@/components/atoms/icon";
import { useUIStore } from "@/stores/app-store";
import { cn } from "@/lib/utils";
import type { DashboardData } from "./dashboard-types";
import { ActivityRow, EmptyStateCompact } from "./DashboardParts";

export function DashboardRightColumn({ data, isLoading, quickActions }: { data: DashboardData | undefined; isLoading: boolean; quickActions: { label: string; hint: string; icon: string; tone: string; go: () => void }[] }) {
  const navigate = useUIStore((s) => s.navigate);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <SectionCard title="Today's appointments" icon="CalendarDays" loading={isLoading}
          actions={<Button variant="outline" size="sm" onClick={() => navigate("appointments")}>View all</Button>}>
          {(data?.todaysAppointments || []).length === 0 ? (
            <EmptyState icon="CalendarX" title="No appointments today" description="Booked appointments will appear here." />
          ) : (
            <ScrollArea className="max-h-72 custom-scrollbar">
              <div className="space-y-1.5">
                {(data?.todaysAppointments || []).map((a) => (
                  <button key={a.id} type="button" className="flex w-full items-center gap-3 rounded-lg border border-transparent px-2 py-2 text-left transition-colors hover:border-slate-200 hover:bg-slate-50" onClick={() => navigate("appointments", { appointmentId: a.id })}>
                    <span className="w-16 shrink-0 rounded-md bg-navy-50 py-1 text-center text-xs font-semibold text-navy-800">{minutesToTime(a.time)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{a.patientName} <span className="text-xs text-muted-foreground">{a.patientCode}</span></p>
                      <p className="truncate text-xs text-muted-foreground">{a.purpose || "Session"} · {a.therapist}{a.diagnosisTitle ? ` · ${a.diagnosisTitle}` : ""}</p>
                    </div>
                    <StatusBadge status={a.status} />
                  </button>
                ))}
              </div>
            </ScrollArea>
          )}
            <div className="mt-3 space-y-2 border-t pt-2.5">
              <p className="label-caps">Coming up</p>
              {(data?.upcomingAppointments || []).length === 0 ? (
                <EmptyStateCompact title="No upcoming appointments" />
              ) : (
                (data?.upcomingAppointments || []).slice(0, 4).map((u) => (
                  <button key={u.id} type="button" onClick={() => navigate("appointments", { appointmentId: u.id })} className="w-full text-left transition-colors hover:bg-slate-50 flex flex-wrap items-center justify-between gap-x-2 rounded-lg border px-2.5 py-2 text-xs">
                    <span className="max-w-full truncate font-medium">{u.patientName}</span>
                    <span className="shrink-0 text-muted-foreground">{formatDate(u.date, { month: "short", day: "numeric" })} · {minutesToTime(u.time)}</span>
                  </button>
                ))
              )}
            </div>
        </SectionCard>

      <SectionCard title="Quick actions" icon="Zap" description="Jump straight into common tasks">
        <div className="grid grid-cols-2 gap-2">
          {quickActions.map((q) => (
            <button key={q.label} type="button" onClick={q.go} title={q.hint}
              className="flex min-w-0 items-center gap-2 rounded-lg border bg-white p-1.5 pr-2 text-left outline-none transition-colors hover:border-navy-300 hover:bg-navy-50/50 focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <span className={cn("flex h-7 w-7 shrink-0 items-center justify-center rounded-md", q.tone)}>
                <AtomIcon name={q.icon} className="h-3.5 w-3.5" />
              </span>
              <span className="truncate text-[13px] font-medium text-slate-700">{q.label}</span>
            </button>
          ))}
        </div>
      </SectionCard>

      <SectionCard title="Recent activity" icon="History" loading={isLoading} className="flex-1" contentClassName="relative min-h-96 flex-1">
          <div className="absolute inset-x-4 inset-y-0 overflow-y-auto pr-2 custom-scrollbar">
            <div className="space-y-2.5">
              {(data?.activity.registrations || []).map((r) => (
                <ActivityRow key={`reg-${r.id}`} icon="UserPlus" title={`${r.name} registered`} subtitle={r.code} date={r.date} />
              ))}
              {(data?.activity.payments || []).map((p) => (
                <ActivityRow key={`pay-${p.id}`} icon="Banknote" title={`${formatMoney(p.amountCents)} — ${p.patient}`} subtitle={p.method.replace("_", " ")} date={p.date} />
              ))}
              {(data?.activity.sessions || []).map((s) => (
                <ActivityRow key={`ses-${s.id}`} icon="Activity" title={`Session completed — ${s.patient}`} subtitle={s.therapist} date={s.date} />
              ))}
              {(data?.activity.audit || []).map((a) => (
                <ActivityRow key={`aud-${a.id}`} icon="ShieldCheck" title={a.action.replaceAll("_", " ")} subtitle={a.userName || "System"} date={a.date} />
              ))}
            </div>
          </div>
        </SectionCard>
    </div>
  );
}
