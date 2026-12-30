"use client";
// Settings: prices (session, package, registration fee) and the insurance providers link.

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-client";
import { formatMoney, fromCents } from "@/lib/format";
import { DetailGrid, DetailRow } from "@/components/molecules/detail-row";
import { SectionCard } from "@/components/molecules/section-card";
import { AtomIcon } from "@/components/atoms/icon";
import { Input } from "@/components/ui/input";
import { useUIStore } from "@/stores/app-store";
import type { SettingsData } from "./settings-types";
import { EditableCard, Field } from "./SettingsShared";

const toCents = (v: string) => Math.round((parseFloat(v) || 0) * 100);

export function BillingSetupCard() {
  const qc = useQueryClient();
  const navigate = useUIStore((s) => s.navigate);
  // shares the ["settings"] cache entry with SettingsPage — no extra requests
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => apiFetch<SettingsData>("/api/settings") });
  const cfg = settings.data?.settings;
  const providers = settings.data?.billingCounts?.providers;

  const [session, setSession] = useState("");
  const [pkgSessions, setPkgSessions] = useState("");
  const [pkgPrice, setPkgPrice] = useState("");
  const [validity, setValidity] = useState("");
  const [regFee, setRegFee] = useState("");
  const [assessFee, setAssessFee] = useState("");
  const [walkIn, setWalkIn] = useState("");

  if (!cfg) return null;

  const fullPrice = cfg.sessionPriceCents * cfg.packageSessions;
  const saving = fullPrice - cfg.packagePriceCents;
  const invalid = toCents(session) <= 0 || !(parseInt(pkgSessions, 10) >= 1) || toCents(pkgPrice) <= 0 || !(parseInt(validity, 10) >= 1);
  const previewFull = toCents(session) * (parseInt(pkgSessions, 10) || 0);

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <EditableCard
        title="Prices"
        icon="Receipt"
        description="Every session costs the same. The package is the same sessions paid upfront at a discount."
        canSave={!invalid}
        onStart={() => {
          setSession(String(fromCents(cfg.sessionPriceCents)));
          setPkgSessions(String(cfg.packageSessions));
          setPkgPrice(String(fromCents(cfg.packagePriceCents)));
          setValidity(String(cfg.packageValidityDays));
          setRegFee(String(fromCents(cfg.registrationFeeCents)));
          setAssessFee(String(fromCents(cfg.assessmentFeeCents ?? 0)));
          setWalkIn(String(fromCents(cfg.walkInPriceCents ?? 0)));
        }}
        onSave={async () => {
          await apiFetch("/api/settings", {
            method: "PATCH",
            json: { settings: {
              sessionPriceCents: toCents(session), packageSessions: parseInt(pkgSessions, 10),
              packagePriceCents: toCents(pkgPrice), packageValidityDays: parseInt(validity, 10),
              registrationFeeCents: toCents(regFee), assessmentFeeCents: toCents(assessFee),
              walkInPriceCents: toCents(walkIn),
            } },
          });
          toast.success("Prices saved");
          await qc.invalidateQueries({ queryKey: ["settings"] });
          await qc.invalidateQueries({ queryKey: ["pricing"] });
        }}
        preview={
          <DetailGrid cols={1}>
            <DetailRow label="Pay as you go" value={`${formatMoney(cfg.sessionPriceCents)} per session, paid after each session`} />
            <DetailRow
              label="Package"
              value={`${cfg.packageSessions} sessions for ${formatMoney(cfg.packagePriceCents)} upfront${saving > 0 ? ` (instead of ${formatMoney(fullPrice)})` : ""}`}
            />
            <DetailRow label="Session-only clients" value={cfg.walkInPriceCents > 0 ? `${formatMoney(cfg.walkInPriceCents)} per session` : "Same as the session price"} />
            <DetailRow label="Package validity" value={`${cfg.packageValidityDays} days`} />
            <DetailRow label="Registration fee" value={cfg.registrationFeeCents > 0 ? formatMoney(cfg.registrationFeeCents) : "None"} />
            <DetailRow label="Assessment fee" value={cfg.assessmentFeeCents > 0 ? `${formatMoney(cfg.assessmentFeeCents)} per assessment` : "None"} />
          </DetailGrid>
        }
        form={
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 *:min-w-0">
            <Field label="Session price (₵)">
              <Input type="number" min={0} step="0.01" value={session} onChange={(e) => setSession(e.target.value)} />
            </Field>
            <Field label="Session-only client price (₵)">
              <Input type="number" min={0} step="0.01" value={walkIn} onChange={(e) => setWalkIn(e.target.value)} />
              <p className="text-xs text-muted-foreground">0 charges the session price.</p>
            </Field>
            <Field label="Registration fee (₵)">
              <Input type="number" min={0} step="0.01" value={regFee} onChange={(e) => setRegFee(e.target.value)} />
              <p className="text-xs text-muted-foreground">0 turns it off.</p>
            </Field>
            <Field label="Assessment fee (₵)">
              <Input type="number" min={0} step="0.01" value={assessFee} onChange={(e) => setAssessFee(e.target.value)} />
              <p className="text-xs text-muted-foreground">Billed when an assessment starts. 0 turns it off.</p>
            </Field>
            <Field label="Sessions in a package">
              <Input type="number" min={1} step="1" value={pkgSessions} onChange={(e) => setPkgSessions(e.target.value)} />
            </Field>
            <Field label="Package price (₵)">
              <Input type="number" min={0} step="0.01" value={pkgPrice} onChange={(e) => setPkgPrice(e.target.value)} />
              {previewFull > 0 ? <p className="text-xs text-muted-foreground">Paying session by session would cost {formatMoney(previewFull)}.</p> : null}
            </Field>
            <Field label="Package valid for (days)">
              <Input type="number" min={1} step="1" value={validity} onChange={(e) => setValidity(e.target.value)} />
            </Field>
          </div>
        }
      />

      <SectionCard title="Insurance" icon="ShieldCheck" description="Insurance is a discount on every invoice, whichever plan the patient chose">
        <button
          type="button"
          onClick={() => navigate("billing", { focusTab: "insurance" })}
          className="group flex w-full items-center gap-3 rounded-lg border p-3 text-left transition-colors hover:border-navy-600/60 hover:bg-navy-50/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-navy-600"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-navy-50 text-navy-800">
            <AtomIcon name="ShieldCheck" className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xl font-semibold leading-tight">{providers ?? "—"}</span>
            <span className="block truncate text-sm font-medium">Insurance providers</span>
            <span className="block truncate text-xs text-muted-foreground">each with a discount %</span>
          </span>
          <AtomIcon name="ChevronRight" className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
        </button>
      </SectionCard>
    </div>
  );
}
