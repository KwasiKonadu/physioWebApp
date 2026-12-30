"use client";
// ============ Ward board: every ward and bed, who is in it; admit, transfer and discharge from a bed ============
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { differenceInCalendarDays } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SidePanel, SidePanelBody, SidePanelFooter } from "@/components/molecules/side-panel";
import { SectionCard } from "@/components/molecules/section-card";
import { DataToolbar } from "@/components/molecules/data-toolbar";
import { EmptyState } from "@/components/molecules/empty-state";
import { StatCard } from "@/components/molecules/stat-card";
import { Field } from "@/components/molecules/field";
import { AtomIcon } from "@/components/atoms/icon";
import { apiFetch } from "@/lib/api-client";
import { PERMS } from "@/lib/constants";
import { formatDateTime, formatMoney, fullName, initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { hasPermission, useAuthStore, useUIStore } from "@/stores/app-store";
import { AdmissionPanel, place, useCanAdmit, useWardBoard, type BoardStay, type WardBoard } from "./Admission";

type Ward = WardBoard["wards"][number];
type Bed = Ward["beds"][number];

// what the admin form is doing
type Setup = { ward?: Ward; bed?: Bed; addBedTo?: Ward };
type Action = { bedId?: string; stay?: BoardStay; transfer?: boolean };

/** `count` bed numbers from `first`, counting up its trailing digits ("A08" → A08, A09, A10); null if it can't. */
function bedNumbers(first: string, count: number): string[] | null {
  const text = first.trim();
  if (!text || !Number.isInteger(count) || count < 1 || count > 100) return null;
  if (count === 1) return [text];
  const m = /^(.*?)(\d+)$/.exec(text);
  return m ? Array.from({ length: count }, (_, i) => m[1] + String(Number(m[2]) + i).padStart(m[2].length, "0")) : null;
}

/** One past the highest plain bed number in the ward. */
const nextNumber = (ward?: Ward) => String(Math.max(0, ...(ward?.beds ?? []).map((b) => (/^\d+$/.test(b.label) ? Number(b.label) : 0))) + 1);

const FILTERS = [
  { value: "all", label: "All" },
  { value: "free", label: "Free" },
  { value: "occupied", label: "Occupied" },
] as const;

const stayLength = (s: BoardStay) => {
  const days = differenceInCalendarDays(new Date(), new Date(s.admittedAt));
  return days < 1 ? "Since today" : `${days} day${days > 1 ? "s" : ""}`;
};

export default function WardsPage() {
  const user = useAuthStore((s) => s.user);
  const canSetUp = hasPermission(user, PERMS.settingsManage);
  const canAdmit = useCanAdmit();
  const qc = useQueryClient();
  const q = useWardBoard();
  const [search, setSearch] = useState("");
  const [show, setShow] = useState<(typeof FILTERS)[number]["value"]>("all");
  const [setup, setSetup] = useState<Setup | null>(null);
  const [viewing, setViewing] = useState<BoardStay | null>(null);
  const [action, setAction] = useState<Action | null>(null);

  const setActive = useMutation({
    mutationFn: ({ url, active }: { url: string; active: boolean }) => apiFetch(url, { method: "PATCH", json: { active } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["wards"] }),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save"),
  });

  const wards = q.data?.wards ?? [];
  // only administrators need to see what is out of service
  const visible = wards.filter((w) => canSetUp || w.active).map((w) => ({ ...w, beds: w.beds.filter((x) => canSetUp || x.active) }));
  const inService = wards.filter((w) => w.active).flatMap((w) => w.beds.filter((b) => b.active));
  const occupied = inService.filter((b) => b.stay).length;
  const unassigned = q.data?.unassigned ?? [];

  const term = search.trim().toLowerCase();
  const filtering = !!term || show !== "all";
  const matches = (w: Ward, b: Bed) => {
    if (show === "free" && !(w.active && b.active && !b.stay)) return false;
    if (show === "occupied" && !b.stay) return false;
    if (!term) return true;
    const who = b.stay ? `${fullName(b.stay.patient)} ${b.stay.patient.patientCode}` : "";
    return `${w.name} bed ${b.label} ${who}`.toLowerCase().includes(term);
  };
  // while filtering, wards with nothing to show drop out
  const shown = visible
    .map((w) => ({ ward: w, beds: w.beds.filter((b) => matches(w, b)) }))
    .filter((x) => !filtering || x.beds.length);

  return (
    <div className="space-y-4">
      <DataToolbar
        search={{ value: search, onChange: setSearch, placeholder: "Search patient, ward or bed…" }}
        filters={
          <div className="flex rounded-md border border-navy-200 p-0.5" role="group" aria-label="Show beds">
            {FILTERS.map((f) => (
              <button
                key={f.value} type="button" aria-pressed={show === f.value} onClick={() => setShow(f.value)}
                className={cn("h-7 rounded px-3 text-xs font-medium", show === f.value ? "bg-navy-800 text-white" : "text-muted-foreground hover:bg-muted/60")}
              >
                {f.label}
              </button>
            ))}
          </div>
        }
        onRefresh={() => void q.refetch()}
        refreshing={q.isFetching}
      >
        {canSetUp ? (
          <Button onClick={() => setSetup({})}><AtomIcon name="Plus" className="mr-2 h-4 w-4" />Add ward</Button>
        ) : null}
      </DataToolbar>

      {q.isLoading ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : q.isError ? (
        <EmptyState icon="AlertTriangle" title="Could not load the wards" action={<Button variant="outline" onClick={() => void q.refetch()}>Try again</Button>} />
      ) : (
        <>
          {inService.length ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard label="Beds" value={inService.length} icon="BedDouble" tone="navy" hint={`${wards.filter((w) => w.active).length} ward(s)`} />
              <StatCard label="Free" value={inService.length - occupied} icon="CircleCheck" tone="emerald" />
              <StatCard label="Occupied" value={occupied} icon="UserRound" tone="sky" />
              <StatCard label="Occupancy" value={`${Math.round((occupied / inService.length) * 100)}%`} icon="Activity" tone="teal" />
            </div>
          ) : null}

          {unassigned.length ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
              <p className="mb-2 flex items-center gap-2 text-sm font-medium text-amber-900">
                <AtomIcon name="AlertTriangle" className="h-4 w-4" />Admitted with no bed assigned ({unassigned.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {unassigned.map((s) => (
                  <Button key={s.id} variant="outline" size="sm" className="bg-white" onClick={() => setViewing(s)}>{fullName(s.patient)}</Button>
                ))}
              </div>
            </div>
          ) : null}

          {!visible.length ? (
            <EmptyState icon="BedDouble" title="No wards yet" description={canSetUp ? "Add a ward, then the beds in it." : "An administrator needs to set up the wards and beds."} />
          ) : !shown.length ? (
            <EmptyState icon="Search" title="No beds match" description="Try another search or show all beds." />
          ) : null}

          {shown.map(({ ward: w, beds }) => {
            const open = w.beds.filter((b) => b.active);
            const taken = open.filter((b) => b.stay).length;
            return (
              <SectionCard
                key={w.id}
                // the ward's own icon grows with the card's hover, like the ones on the beds
                className="[&_[data-slot=card-title]>span]:transition-transform [&_[data-slot=card-title]>span]:duration-300 motion-reduce:[&_[data-slot=card-title]>span]:transition-none [&:hover_[data-slot=card-title]>span]:scale-125"
                title={w.active ? w.name : `${w.name} (out of service)`}
                description={[w.branchName, w.rateCents ? `${formatMoney(w.rateCents)} a night` : "No price set"].filter(Boolean).join(" · ")}
                icon="BedDouble"
                actions={
                  <div className="flex items-center gap-3">
                    {w.active && open.length ? (
                      <div className="hidden items-center gap-2 sm:flex">
                        <Progress value={(taken / open.length) * 100} className="h-1.5 w-28" aria-label={`${w.name} occupancy`} />
                        <span className="whitespace-nowrap text-xs text-muted-foreground">{open.length - taken} of {open.length} free</span>
                      </div>
                    ) : null}
                    {canSetUp ? (
                      <>
                        <Button variant="outline" size="sm" onClick={() => setSetup({ addBedTo: w })}><AtomIcon name="Plus" className="h-4 w-4" />Add beds</Button>
                        <SetupMenu label={`${w.name} options`} active={w.active} onEdit={() => setSetup({ ward: w })} onToggle={() => setActive.mutate({ url: `/api/wards/${w.id}`, active: !w.active })} />
                      </>
                    ) : null}
                  </div>
                }
              >
                {!beds.length ? <p className="empty-note">No beds in this ward yet.</p> : (
                  <div className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-3">
                    {beds.map((b) => (
                      <BedTile
                        key={b.id} bed={b} rateCents={b.rateCents ?? w.rateCents} usable={w.active && b.active} canAdmit={canAdmit}
                        onOpen={() => (b.stay ? setViewing(b.stay) : setAction({ bedId: b.id }))}
                        menu={canSetUp ? (
                          <SetupMenu label={`Bed ${b.label} options`} active={b.active} onEdit={() => setSetup({ bed: b })} onToggle={() => setActive.mutate({ url: `/api/beds/${b.id}`, active: !b.active })} />
                        ) : null}
                      />
                    ))}
                  </div>
                )}
              </SectionCard>
            );
          })}
        </>
      )}

      {setup ? <SetupPanel setup={setup} onClose={() => setSetup(null)} /> : null}
      {viewing ? (
        <StayPanel
          stay={viewing}
          canAdmit={canAdmit}
          onClose={() => setViewing(null)}
          onAction={(transfer) => { setViewing(null); setAction({ stay: viewing, transfer }); }}
        />
      ) : null}
      {action ? (
        <AdmissionPanel stay={action.stay ?? null} patientId={action.stay?.patient.id} transfer={action.transfer} bedId={action.bedId} onClose={() => setAction(null)} />
      ) : null}
    </div>
  );
}

/** One bed: who is in it, or that it is free to admit into. */
function BedTile({ bed, rateCents, usable, canAdmit, onOpen, menu }: { bed: Bed; rateCents: number; usable: boolean; canAdmit: boolean; onOpen: () => void; menu: React.ReactNode }) {
  const { stay } = bed;
  const free = !stay && usable;
  return (
    <div className="relative transition-transform duration-200 ease-out has-[>button:enabled]:hover:-translate-y-1 motion-reduce:transform-none motion-reduce:transition-none">
      <button
        type="button"
        disabled={!stay && (!usable || !canAdmit)}
        onClick={onOpen}
        className={cn(
          "group relative flex h-28 w-full flex-col justify-between overflow-hidden rounded-xl border p-3 text-left transition-all duration-300 ease-out enabled:hover:shadow-lg enabled:hover:ring-1 focus-visible:ring-1 enabled:active:scale-[0.98] motion-reduce:transition-none",
          stay ? "border-indigo-200 bg-indigo-50/60 enabled:hover:border-indigo-500 enabled:hover:shadow-indigo-500/20 ring-indigo-500"
            : free ? "border-emerald-200 bg-white enabled:hover:border-emerald-500 enabled:hover:shadow-emerald-500/20 ring-emerald-500"
            : "border-dashed border-slate-300 bg-slate-50 text-muted-foreground",
        )}
      >
        {/* backdrop bubble, grows on hover like the one on the KPI cards */}
        {stay || free ? (
          <>
            <span aria-hidden className={cn(
              "absolute -bottom-10 -right-10 h-28 w-28 rounded-full opacity-[0.08] transition-transform duration-300 group-enabled:group-hover:scale-150 motion-reduce:transition-none",
              stay ? "bg-indigo-600" : "bg-emerald-600",
            )} />
            {/* faint bed icon on the bubble, as on the patient directory cards */}
            <AtomIcon name="BedDouble" className={cn(
              "pointer-events-none absolute -bottom-1 -right-1 h-14 w-14 rotate-[-8deg] stroke-[1.5] opacity-20 group-enabled:group-hover:scale-125 origin-bottom-right transition-transform duration-300 ease-out motion-reduce:transition-none",
              stay ? "text-indigo-700" : "text-emerald-700",
            )} />
          </>
        ) : null}
        <span className="relative flex w-full items-center gap-2 pr-8">
          <span className="text-sm font-semibold">Bed {bed.label}</span>
          <span className={cn(
            "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
            stay ? "bg-indigo-100 text-indigo-700" : free ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-600",
          )}>
            {stay ? "Occupied" : free ? "Free" : "Out of service"}
          </span>
        </span>
        {stay ? (
          <span className="relative flex w-full items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-semibold text-white transition-transform duration-200 group-enabled:group-hover:scale-110 motion-reduce:transition-none">{initials(fullName(stay.patient))}</span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-medium" title={fullName(stay.patient)}>{fullName(stay.patient)}</span>
              <span className="block truncate text-xs text-muted-foreground">{stay.patient.patientCode} · {stayLength(stay)}</span>
            </span>
          </span>
        ) : free && canAdmit ? (
          <span className="relative flex items-center gap-2 text-sm text-muted-foreground group-hover:text-emerald-700">
            <span className="flex h-9 w-9 items-center justify-center rounded-full border border-dashed border-emerald-300 text-emerald-600 transition-all duration-300 group-enabled:group-hover:rotate-90 group-enabled:group-hover:scale-110 group-enabled:group-hover:bg-emerald-50 motion-reduce:transition-none"><AtomIcon name="Plus" className="h-4 w-4" /></span>
            <span>
              Admit patient
              {rateCents ? <span className="block text-xs">{formatMoney(rateCents)} a night</span> : null}
            </span>
          </span>
        ) : (
          <AtomIcon name={usable ? "BedDouble" : "Ban"} className="h-6 w-6 text-slate-300" />
        )}
      </button>
      {menu ? <div className="absolute right-1 top-1">{menu}</div> : null}
    </div>
  );
}

function SetupMenu({ label, active, onEdit, onToggle }: { label: string; active: boolean; onEdit: () => void; onToggle: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={label}><AtomIcon name="EllipsisVertical" className="h-4 w-4" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onEdit}><AtomIcon name="Pencil" className="mr-2 h-4 w-4" />Edit</DropdownMenuItem>
        <DropdownMenuItem onSelect={onToggle}>
          <AtomIcon name={active ? "Ban" : "RotateCcw"} className="mr-2 h-4 w-4" />{active ? "Take out of service" : "Return to service"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Who is in the bed, with what can be done about it. */
function StayPanel({ stay, canAdmit, onClose, onAction }: { stay: BoardStay; canAdmit: boolean; onClose: () => void; onAction: (transfer: boolean) => void }) {
  const navigate = useUIStore((s) => s.navigate);
  return (
    <SidePanel open onOpenChange={(v) => { if (!v) onClose(); }} title={fullName(stay.patient)} description={stay.patient.patientCode}>
      <SidePanelBody className="space-y-3">
        <p className="text-sm"><span className="text-muted-foreground">Bed: </span>{place(stay) || "None assigned"}</p>
        <p className="text-sm"><span className="text-muted-foreground">Admitted: </span>{formatDateTime(stay.admittedAt)} ({stayLength(stay).toLowerCase()})</p>
        <Button variant="outline" size="sm" onClick={() => navigate("patients", { patientId: stay.patient.id })}>
          <AtomIcon name="User" className="h-4 w-4" />Open patient profile
        </Button>
      </SidePanelBody>
      {canAdmit ? (
        <SidePanelFooter className="justify-end">
          <Button variant="outline" onClick={() => onAction(true)}>{stay.bed ? "Transfer" : "Assign bed"}</Button>
          <Button onClick={() => onAction(false)}>Discharge from ward</Button>
        </SidePanelFooter>
      ) : null}
    </SidePanel>
  );
}

/** Add or rename a ward or a bed. */
function SetupPanel({ setup, onClose }: { setup: Setup; onClose: () => void }) {
  const { ward, bed, addBedTo } = setup;
  const isBed = !!(bed || addBedTo);
  const qc = useQueryClient();
  const [name, setName] = useState(() => ward?.name ?? bed?.label ?? (addBedTo ? nextNumber(addBedTo) : ""));
  const [count, setCount] = useState("1");
  // typed in cedis; blank on a bed means "same as the ward"
  const [price, setPrice] = useState(() => {
    const cents = bed ? bed.rateCents : ward?.rateCents;
    return cents === null || cents === undefined || (!bed && !cents) ? "" : String(cents / 100);
  });
  const rateCents = price.trim() ? Math.round(Number(price) * 100) : null;
  const priceOk = rateCents === null || (Number.isFinite(rateCents) && rateCents >= 0);
  const numbers = addBedTo ? bedNumbers(name, Number(count)) : null;
  const ready = priceOk && (addBedTo ? !!numbers : !!name.trim());
  const [branchId, setBranchId] = useState(ward?.branchId ?? "");
  const branches = useQuery({
    queryKey: ["branches", "active"],
    queryFn: () => apiFetch<{ items: { id: string; name: string }[] }>("/api/branches?active=true"),
    enabled: !isBed,
  }).data?.items ?? [];

  const save = useMutation({
    mutationFn: () => {
      if (bed) return apiFetch(`/api/beds/${bed.id}`, { method: "PATCH", json: { label: name, rateCents } });
      if (addBedTo) return apiFetch(`/api/wards/${addBedTo.id}/beds`, { method: "POST", json: { labels: numbers, rateCents } });
      const json = { name, branchId: branchId || null, rateCents: rateCents ?? 0 };
      return ward ? apiFetch(`/api/wards/${ward.id}`, { method: "PATCH", json }) : apiFetch("/api/wards", { method: "POST", json });
    },
    onSuccess: () => {
      toast.success(numbers && numbers.length > 1 ? `${numbers.length} beds added` : "Saved");
      void qc.invalidateQueries();
      onClose();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save"),
  });

  const title = bed ? "Edit bed" : addBedTo ? `Add beds to ${addBedTo.name}` : ward ? "Edit ward" : "Add ward";
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">{title}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ready && !save.isPending) save.mutate(); }}>
          {addBedTo ? (
            <>
              <div className="grid grid-cols-2 gap-3 *:min-w-0">
                <Field label="How many beds" htmlFor="setup-count" required>
                  <Input id="setup-count" autoFocus type="number" min={1} max={100} value={count} onChange={(e) => setCount(e.target.value)} />
                </Field>
                <Field label="First bed number" htmlFor="setup-name" required>
                  <Input id="setup-name" value={name} maxLength={20} onChange={(e) => setName(e.target.value)} />
                </Field>
              </div>
              <p className="text-xs text-muted-foreground">
                {!numbers ? "Enter 1 to 100 beds. To add several, the first bed number must end in a digit."
                  : numbers.length > 1 ? `Adds beds ${numbers[0]} to ${numbers[numbers.length - 1]}.` : `Adds bed ${numbers[0]}.`}
              </p>
            </>
          ) : (
            <Field label={isBed ? "Bed number" : "Ward name"} htmlFor="setup-name" required>
              <Input id="setup-name" autoFocus value={name} maxLength={isBed ? 20 : 80} onChange={(e) => setName(e.target.value)} />
            </Field>
          )}
          <Field label="Price per night (₵)" htmlFor="setup-price" hint={isBed ? "Leave blank to use the ward's price" : "Applies to every bed without its own price"}>
            <Input id="setup-price" type="number" inputMode="decimal" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
          </Field>
          {!isBed && branches.length ? (
            <Field label="Branch">
              <Select value={branchId} onValueChange={setBranchId}>
                <SelectTrigger className="w-full"><SelectValue placeholder="Branch…" /></SelectTrigger>
                <SelectContent>{branches.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={!ready || save.isPending}>{save.isPending ? "Saving…" : !addBedTo ? "Save" : numbers && numbers.length > 1 ? `Add ${numbers.length} beds` : "Add bed"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
