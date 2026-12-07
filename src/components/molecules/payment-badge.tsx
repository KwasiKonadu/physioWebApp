"use client";
// MOLECULE: what a patient owes for an activity (registration, assessment or session).
// Payments never block the activity — this only shows the balance and lets staff record a payment.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api-client";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import { AtomIcon } from "@/components/atoms/icon";
import { Button } from "@/components/ui/button";
import { RecordPaymentDialog } from "@/components/features/billing/InvoiceDialogs";
import type { InvoiceDetail } from "@/components/features/billing/billing-types";

export interface PaymentInfo { state: "OWING" | "PAID" | "COVERED"; balanceCents: number; invoiceId: string | null }

/** Small badge for table cells: "Owes GH₵50", "Paid" or "Package". Nothing when there is no charge. */
export function PaymentBadge({ payment, className }: { payment?: PaymentInfo | null; className?: string }) {
  if (!payment) return null;
  const owing = payment.state === "OWING";
  return (
    <span className={cn(
      "inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-[11px] font-medium",
      owing ? "border-rose-200 bg-rose-50 text-rose-700" : "border-emerald-200 bg-emerald-50 text-emerald-700",
      className,
    )}>
      {owing ? `Owes ${formatMoney(payment.balanceCents)}` : payment.state === "COVERED" ? "Covered by package" : "Paid"}
    </span>
  );
}

/** Notice shown while doing the activity, with a button to take the payment. Renders nothing unless something is owed. */
export function PaymentBanner({ payment, label, canRecord = true, onPaid }: {
  payment?: PaymentInfo | null; label: string; canRecord?: boolean; onPaid?: () => void;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const owing = payment?.state === "OWING" && !!payment.invoiceId;
  const q = useQuery({
    queryKey: ["billing", "invoice-detail", payment?.invoiceId],
    enabled: open && owing,
    queryFn: () => apiFetch<{ invoice: InvoiceDetail }>(`/api/invoices/${payment!.invoiceId}`),
  });
  if (!owing || !payment) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-800">
      <span className="flex items-center gap-2">
        <AtomIcon name="Receipt" className="h-4 w-4" />
        The patient owes {formatMoney(payment.balanceCents)} for {label}. You can carry on — payment doesn&apos;t block this.
      </span>
      {canRecord ? (
        <Button size="sm" variant="outline" className="border-rose-300 bg-white text-rose-700 hover:bg-rose-100" onClick={() => setOpen(true)}>
          Record payment
        </Button>
      ) : null}
      {open && q.data ? (
        <RecordPaymentDialog
          invoice={q.data.invoice}
          open
          onClose={() => {
            setOpen(false);
            for (const key of ["sessions", "session", "assessments", "assessment", "patients"]) qc.invalidateQueries({ queryKey: [key] });
            onPaid?.();
          }}
          defaultAmountCents={payment.balanceCents}
        />
      ) : null}
    </div>
  );
}
