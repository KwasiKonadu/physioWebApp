"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { registerSignOut } from "@/lib/api-client";
import { ViewKey } from "@/lib/constants";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
  permissions: string[];
  clinicId: string;
}

// Only the profile lives here; the session tokens are HttpOnly cookies set by the server.
interface AuthState {
  user: AuthUser | null;
  setAuth: (u: AuthUser) => void;
  clear: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      setAuth: (user) => set({ user }),
      clear: () => set({ user: null }),
    }),
    // version 1 drops the tokens that version 0 kept in localStorage
    { name: "gmrs-auth", version: 1, migrate: () => ({ user: null }) }
  )
);

registerSignOut(() => useAuthStore.getState().clear());

export function hasPermission(user: AuthUser | null, permission: string): boolean {
  return !!user && user.permissions.includes(permission);
}

// ============ UI store (navigation between module views on the single page) ============
export interface NavigateOpts {
  patientId?: string;
  diagnosisId?: string;
  assessmentId?: string;
  newAssessment?: boolean;
  appointmentId?: string;
  sessionId?: string;
  invoiceId?: string;
  focusTab?: string;
}

// URL for each module. The router is registered once by the app frame (see components/app-frame.tsx).
export const VIEW_PATHS: Record<ViewKey, string> = {
  dashboard: "/dashboard",
  patients: "/patients",
  wards: "/wards",
  appointments: "/appointments",
  assessments: "/assessments",
  "treatment-plans": "/treatment-plans",
  "therapy-sessions": "/therapy-sessions",
  "progress-reviews": "/progress-reviews",
  discharges: "/discharges",
  billing: "/billing",
  inventory: "/inventory",
  reports: "/reports",
  staff: "/staff",
  settings: "/settings",
};

/** Which module a pathname belongs to (e.g. "/patients/abc" → "patients"). */
export function viewFromPath(pathname: string | null): ViewKey {
  const seg = (pathname || "").split("/")[1] as ViewKey;
  return seg && seg in VIEW_PATHS ? seg : "dashboard";
}

let routerPush: ((href: string) => void) | null = null;
export function registerRouter(push: (href: string) => void) {
  routerPush = push;
}

// Optional navigation guard: a page with unsaved work registers one; navigate() calls it first.
// It returns true when it takes over (e.g. shows a confirm dialog) and will call `proceed` later.
type NavGuard = (proceed: () => void) => boolean;
let navGuard: NavGuard | null = null;
export function setNavGuard(g: NavGuard | null) {
  navGuard = g;
}

interface UIState {
  sidebarCollapsed: boolean;
  navOpts: NavigateOpts | null;
  /** true while the next page's code is still loading (set by app/(app)/loading.tsx) */
  routeLoading: boolean;
  navigate: (view: ViewKey, opts?: NavigateOpts) => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (v: boolean) => void;
  clearOpts: () => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      navOpts: null,
      routeLoading: false,
      // Changes the URL; extra options (diagnosisId, focusTab …) are handed to the target page through navOpts.
      navigate: (view, opts) => {
        if (navGuard && navGuard(() => useUIStore.getState().navigate(view, opts))) return;
        let href: string = VIEW_PATHS[view];
        let rest = opts || null;
        if (view === "patients" && opts?.patientId) {
          href = `/patients/${opts.patientId}`;
          const { patientId: _omit, ...others } = opts;
          void _omit;
          rest = Object.keys(others).length ? others : null;
        }
        // the diagnoses tab has its own URL
        if (view === "assessments" && (opts?.focusTab === "diagnoses" || opts?.focusTab === "triage")) {
          href = `/assessments?tab=${opts.focusTab}`;
          rest = null;
        }
        // inventory tabs are URL-driven
        if (view === "inventory" && opts?.focusTab) {
          href = `/inventory?tab=${opts.focusTab}`;
          rest = null;
        }
        set({ navOpts: rest });
        routerPush?.(href);
      },
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setSidebarCollapsed: (v) => set({ sidebarCollapsed: v }),
      clearOpts: () => set({ navOpts: null }),
    }),
    { name: "gmrs-ui", partialize: (s) => ({ sidebarCollapsed: s.sidebarCollapsed }) }
  )
);
