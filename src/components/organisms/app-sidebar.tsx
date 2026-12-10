"use client";
// ORGANISM: floating sidebar — dark navy icon rail + adjacent white navigation drawer.
// Spec: exactly one set of icons inside the navy rail; no chevrons; no dropdowns;
// expandable/collapsible; tooltips when collapsed; rounded floating appearance.
import { useState } from "react";
import { NAV_ITEMS, type ViewKey } from "@/lib/constants";
import { usePathname, useRouter } from "next/navigation";
import { hasPermission, useAuthStore, useUIStore, viewFromPath, VIEW_PATHS } from "@/stores/app-store";
import { AtomIcon } from "@/components/atoms/icon";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";

export function AppSidebar() {
  const user = useAuthStore((s) => s.user);
  const activeView = viewFromPath(usePathname());
  const storedCollapsed = useUIStore((s) => s.sidebarCollapsed);
  const navigate = useUIStore((s) => s.navigate);
  const router = useRouter();
  // these are buttons (not <Link>s), so warm the route's code on hover/focus ourselves
  const prefetch = (key: ViewKey) => router.prefetch(VIEW_PATHS[key]);
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);
  const [hovered, setHovered] = useState<string | null>(null);
  const isMobile = useIsMobile();
  const collapsed = isMobile ? true : storedCollapsed;
  // when collapsed, hovering/focusing the rail temporarily expands it as an overlay
  const [hoverOpen, setHoverOpen] = useState(false);
  const expanded = !collapsed || (hoverOpen && !isMobile);

  const items = NAV_ITEMS.filter((item) => hasPermission(user, item.permission));

  return (
    <TooltipProvider delayDuration={100}>
      <div className={cn("sticky top-0 z-30 h-screen shrink-0 self-start transition-[width] duration-300", collapsed ? "w-14" : "w-51.5")}>
      <aside
        aria-label="Main navigation"
        onMouseEnter={() => setHoverOpen(true)}
        onMouseLeave={() => setHoverOpen(false)}
        onFocus={() => setHoverOpen(true)}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHoverOpen(false); }}
        className={cn(
          "absolute inset-y-0 left-0 flex h-screen gap-0 overflow-hidden bg-[linear-gradient(170deg,#142850_0%,#234a9c_30%,#306FDB_100%)] border-r border-[#306FDB] transition-[width] duration-300",
          expanded ? "w-51.5" : "w-14",
          collapsed && expanded && "shadow-[4px_0_24px_rgba(8,28,51,0.35)]"
        )}
      >
        {/* Dark navy icon rail — the ONLY set of icons */}
        <nav className={cn("flex h-full shrink-0 flex-col items-center py-3", expanded ? "w-11.5 pl-2.5" : "w-14")}>
          <Tooltip key={`toggle-${collapsed}`}>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
                aria-expanded={!collapsed}
                onClick={() => { setHovered(null); toggleSidebar(); }}
                className="group flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 ring-1 ring-white/15 transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <img src="/medimage.png" alt="" className="h-full w-full rounded-lg group-hover:hidden" />
                <AtomIcon
                  name={collapsed ? "ChevronsRight" : "ChevronsLeft"}
                  className="hidden h-4 w-4 text-white group-hover:block group-focus-visible:block"
                />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">
              {collapsed ? "Expand sidebar" : "Collapse sidebar"}
            </TooltipContent>
          </Tooltip>

          <div className="mt-4 flex w-full flex-1 flex-col items-center gap-0.5 overflow-y-auto custom-scrollbar">
            {items.map((item) => {
              const active = activeView === item.key || !!item.includes?.includes(activeView);
              return (
                <Tooltip key={`${item.key}-${expanded}`}>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-label={item.label}
                      aria-current={active ? "page" : undefined}
                      onClick={() => navigate(item.key)}
                      onMouseEnter={() => { setHovered(item.key); prefetch(item.key); }}
                      onFocus={() => prefetch(item.key)}
                      onMouseLeave={() => setHovered(null)}
                      className={cn(
                        "flex h-9 items-center justify-center rounded-lg transition-colors",
                        "w-9", expanded && "rounded-r-none",
                        active
                          ? "bg-white text-navy-800 shadow-[0_2px_10px_rgba(8,28,51,0.35)]"
                          : hovered === item.key ? "bg-white/10 text-white" : "text-slate-300/80"
                      )}
                    >
                      <AtomIcon name={item.icon} className="h-4.5 w-4.5" />
                    </button>
                  </TooltipTrigger>
                  {!expanded ? <TooltipContent side="right">{item.label}</TooltipContent> : null}
                </Tooltip>
              );
            })}
          </div>
        </nav>

        {/* Adjacent white navigation drawer — menu names only */}
        {expanded && (
          <div className="flex h-full w-40 flex-col py-3">
            <div className="flex h-9 flex-col justify-center px-3">
              <p className="text-sm font-bold leading-tight tracking-tight text-white">GMRS Physio</p>
              <p className="text-[11px] font-medium leading-tight text-slate-300/70">Clinic Management</p>
            </div>
            <nav className="mt-4 flex w-full flex-1 flex-col items-stretch gap-0.5 pr-1.5 overflow-y-auto custom-scrollbar">
              {items.map((item) => {
                const active = activeView === item.key || !!item.includes?.includes(activeView);
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => navigate(item.key)}
                    onMouseEnter={() => { setHovered(item.key); prefetch(item.key); }}
                      onFocus={() => prefetch(item.key)}
                    onMouseLeave={() => setHovered(null)}
                    className={cn(
                      "flex h-9 w-full shrink-0 items-center rounded-lg rounded-l-none pl-0 pr-2 text-left text-[13px] transition-colors",
                      active
                        ? "bg-white font-semibold text-navy-800 shadow-[0_2px_10px_rgba(8,28,51,0.35)]"
                        : hovered === item.key ? "bg-white/10 font-medium text-white" : "font-medium text-slate-300/80"
                    )}
                  >
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        )}
      </aside>
      </div>
    </TooltipProvider>
  );
}

export type { ViewKey };
