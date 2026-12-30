"use client";
// MOLECULE: person card for grid views (patients, staff) — avatar, name + code, status, a one-line
// subtitle, icon-led details and a footer badge. Pages pass the data; the look lives here.
import { AtomIcon } from "@/components/atoms/icon";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

// Soft avatar colours; each person always gets the same one (picked from a hash of their code).
const AVATAR_TONES = [
  "bg-navy-100 text-navy-800",
  "bg-sky-100 text-sky-700",
  "bg-indigo-100 text-indigo-700",
  "bg-violet-100 text-violet-700",
  "bg-rose-100 text-rose-700",
  "bg-amber-100 text-amber-700",
  "bg-emerald-100 text-emerald-700",
  "bg-orange-100 text-orange-700",
];
export function avatarTone(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length];
}

// Optional helper for the `status` slot: a compact dot + label pill.
const STATUS_TONES = {
  success: "bg-emerald-50 text-emerald-700",
  warning: "bg-amber-50 text-amber-700",
  info: "bg-sky-50 text-sky-700",
  danger: "bg-rose-50 text-rose-700",
  neutral: "bg-slate-100 text-slate-600",
} as const;

export function ProfileStatus({
  tone = "neutral",
  children,
}: {
  tone?: keyof typeof STATUS_TONES;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full py-0.5 pl-2 pr-2.5 text-[11px] font-medium",
        STATUS_TONES[tone],
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

export interface ProfileCardDetail {
  icon: string;
  text: React.ReactNode;
}

interface ProfileCardProps {
  initials: string;
  name: string;
  code: string;
  /** status badge shown top-right (use <ProfileStatus /> or your own) */
  status?: React.ReactNode;
  /** one line under the header (diagnosis title, job title …) */
  subtitle?: React.ReactNode;
  details: ProfileCardDetail[];
  /** badge shown bottom-left */
  footer?: React.ReactNode;
  /** large faint icon in a circle, bleeding off the bottom-right corner (e.g. "Stethoscope") */
  backdropIcon?: string;
  onOpen: () => void;
  className?: string;
}

export function ProfileCard({
  initials,
  name,
  code,
  status,
  subtitle,
  details,
  footer,
  backdropIcon,
  onOpen,
  className,
}: ProfileCardProps) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "group relative isolate flex flex-col gap-3 gradient-border overflow-hidden rounded-xl bg-card p-3.5 text-left transition-all duration-200",
        "hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none",
        className,
      )}
    >
      {backdropIcon ? (
        <>
          {/* circle: 144px, offset -40px → its centre sits 32px in from each edge */}
          <span
            aria-hidden
            className="pointer-events-none absolute -bottom-10 -right-10 -z-10 h-36 w-36 rounded-full bg-foreground/3 transition-transform duration-300 group-hover:scale-150"
          />
          {/* icon: 72px, offset -4px → centred on the circle (32 − 72/2 = −4) */}
          <span
            aria-hidden
            className="pointer-events-none absolute -bottom-1 -right-1 -z-10 h-18 w-18 rotate-[-8deg] text-foreground opacity-[0.06] group-hover:scale-125 origin-bottom-right transition-transform duration-300 ease-out motion-reduce:transition-none"
          >
            <AtomIcon name={backdropIcon} className="h-full w-full" />
          </span>
        </>
      ) : null}

      <div className="flex items-center gap-2.5">
        <Avatar className="h-9 w-9">
          <AvatarFallback className={cn("text-xs font-semibold", avatarTone(code))}>
            {initials}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold leading-tight tracking-tight">{name}</p>
          <p className="mt-0.5 whitespace-nowrap font-mono text-[11px] text-muted-foreground">{code}</p>
        </div>
        {status ? <div className="flex shrink-0 self-start">{status}</div> : null}
      </div>

      {subtitle ? <p className="-mt-0.5 truncate text-xs font-medium text-slate-700">{subtitle}</p> : null}

      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs text-slate-500">
        {details.map((d, i) => (
          <div key={i} className="flex min-w-0 items-center gap-1.5">
            <AtomIcon name={d.icon} className="h-3 w-3 shrink-0 text-slate-400" />
            <dd className="truncate">{d.text}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-auto flex items-center justify-between">
        {footer}
        <span className="ml-auto flex h-6 w-6 items-center justify-center rounded-full text-slate-400 transition-colors group-hover:bg-navy-800 group-hover:text-white">
          <AtomIcon
            name="ArrowRight"
            className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
          />
        </span>
      </div>
    </button>
  );
}