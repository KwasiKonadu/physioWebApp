"use client";
// The diagnoses recorded in a completed assessment: details, change history and revision.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SectionCard } from "@/components/molecules/section-card";
import { DetailGrid } from "@/components/molecules/detail-row";
import { StatusBadge } from "@/components/atoms/status-badge";
import { AtomIcon } from "@/components/atoms/icon";
import { labelize } from "@/lib/constants";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import * as API from "./assessments-api";
import { severityBadge } from "./DiagnosisShared";
import { DRow } from "./AssessmentFormParts";
import { ReviseDiagnosisDialog } from "./ReviseDiagnosisDialog";

export function AssessmentDiagnoses({ items, selectedId, canManage, onSaved }: {
  items: API.DiagnosisListItem[]; selectedId: string | null; canManage: boolean; onSaved: () => void;
}) {
  const [reviseItem, setReviseItem] = useState<API.DiagnosisListItem | null>(null);

  return (
    <SectionCard title={items.length === 1 ? "Diagnosis" : "Diagnoses"} icon="FileText" className="mb-4">
      <div className="space-y-3">
        {items.map((dx) => {
          const history = API.parseHistory(dx.changeHistory);
          return (
            <div
              key={dx.id}
              // arriving from the diagnoses list: bring that diagnosis into view
              ref={dx.id === selectedId ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
              className={cn("rounded-lg border p-3", dx.id === selectedId && items.length > 1 && "border-navy-800 ring-1 ring-navy-800/30")}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <h4 className="text-sm font-semibold">{dx.title}</h4>
                  <StatusBadge status={dx.status} />
                  <Badge variant="outline" className="bg-slate-50 text-slate-600 border-slate-200">{labelize(dx.category)}</Badge>
                  {dx.severity ? severityBadge(dx.severity) : null}
                  {dx.provisional ? <Badge variant="outline" className="bg-sky-50 text-sky-700 border-sky-200">Provisional</Badge> : null}
                </div>
                {canManage && !["DISCHARGED", "DISCONTINUED"].includes(dx.status) ? (
                  <Button size="sm" variant="outline" onClick={() => setReviseItem(dx)}>
                    <AtomIcon name="FilePenLine" className="h-4 w-4" />Revise
                  </Button>
                ) : null}
              </div>
              <DetailGrid cols={3}>
                <DRow label="Body part" value={dx.bodyPart} />
                <DRow label="Affected side" value={dx.affectedSide ? labelize(dx.affectedSide) : ""} />
                <DRow label="Diagnosed" value={formatDate(dx.diagnosisDate)} />
                <DRow label="Treating therapist" value={dx.therapistName} />
                <DRow label="Clinical explanation" value={dx.explanation} />
              </DetailGrid>
              {history.length ? (
                <div className="mt-3 border-t pt-2">
                  <p className="label-caps mb-2">Change history</p>
                  <ol className="space-y-2 border-l-2 border-navy-200 pl-4">
                    {history.map((h, i) => (
                      <li key={i}>
                        <p className="text-xs text-muted-foreground">{formatDate(h.date)} · by {h.by}</p>
                        <p className="text-sm font-medium">Revised from “{h.from}”</p>
                        <p className="text-xs text-muted-foreground">{h.justification}</p>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      <ReviseDiagnosisDialog item={reviseItem} onClose={() => setReviseItem(null)} onSaved={onSaved} />
    </SectionCard>
  );
}
