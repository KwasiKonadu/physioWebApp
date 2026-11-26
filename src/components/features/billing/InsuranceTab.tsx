"use client";
// ============ Insurance tab: providers, each with a discount % ============
// Insurance is a discount on every invoice (on top of PAYG or package) — no claims workflow.
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { EmptyState } from "@/components/molecules/empty-state";
import { SectionCard } from "@/components/molecules/section-card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { apiFetch } from "@/lib/api-client";
import { useAuthStore, hasPermission } from "@/stores/app-store";
import { PERMS } from "@/lib/constants";
import type { ListResponse, ProviderLite } from "./billing-shared";
import { ProviderDialog } from "./ProviderDialog";

export default function InsuranceTab() {
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const canManage = hasPermission(user, PERMS.insuranceManage);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ProviderLite | null>(null);

  const providersQ = useQuery({
    queryKey: ["billing", "providers", "all"],
    queryFn: () => apiFetch<ListResponse<ProviderLite>>("/api/insurance/providers?pageSize=100"),
  });
  const toggleM = useMutation({
    mutationFn: (p: ProviderLite) => apiFetch(`/api/insurance/providers/${p.id}`, { method: "PATCH", json: { active: !p.active } }),
    onSuccess: () => { toast.success("Provider updated"); qc.invalidateQueries({ queryKey: ["billing"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const providers = providersQ.data?.items || [];

  return (
    <div className="space-y-5">
      <SectionCard
        title="Insurance providers"
        icon="Shield"
        description="A patient's provider discount comes off every invoice, whichever payment plan they chose"
        loading={providersQ.isLoading}
        actions={canManage ? <Button size="sm" onClick={() => { setEditing(null); setDialogOpen(true); }}>New provider</Button> : null}
      >
        {providers.length === 0 ? (
          <EmptyState icon="Shield" title="No insurance providers" description="Add a provider and its discount % so insured patients are billed correctly." />
        ) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {providers.map((p) => (
              <div key={p.id} className="rounded-lg border p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{p.name}</p>
                    <p className="text-xs text-muted-foreground">{p.code} · {p.contactName || "No contact"}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-lg font-semibold leading-none">{p.coveragePercent}%</p>
                    <p className="text-[11px] text-muted-foreground">discount</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center justify-between border-t pt-2.5">
                  {canManage ? (
                    <Switch checked={p.active} onCheckedChange={() => toggleM.mutate(p)} aria-label={`Toggle ${p.name}`} />
                  ) : (
                    <span className={`text-xs font-medium ${p.active ? "text-emerald-700" : "text-muted-foreground"}`}>{p.active ? "Active" : "Inactive"}</span>
                  )}
                  {canManage ? <Button size="sm" variant="outline" onClick={() => { setEditing(p); setDialogOpen(true); }}>Edit</Button> : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
      {dialogOpen && <ProviderDialog open initial={editing} onClose={() => setDialogOpen(false)} />}
    </div>
  );
}
