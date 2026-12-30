"use client";
// AppFrame: providers + auth gate + shell, shared by every route under app/(app)/.
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useIsFetching, type Query } from "@tanstack/react-query";
import { Providers } from "@/components/providers";
import { AppShell } from "@/components/templates/app-shell";
import { LoginScreen } from "@/components/organisms/login-screen";
import { SplashScreen } from "@/components/organisms/splash-screen";
import { registerRouter, useAuthStore, useUIStore, VIEW_PATHS } from "@/stores/app-store";
import { NAV_SECTIONS } from "@/lib/constants";

const SPLASH_MAX_MS = 15000; // safety net only: normally the splash leaves as soon as loading finishes
const RETURN_KEY = "returnTo"; // last page visited before the login screen
// page change: 150 shown + 50 settle + 100 fade = 300ms unless data is still loading
const TIMING = { login: { min: 300, settle: 150, fade: 200 }, page: { min: 150, settle: 50, fade: 100 } };
const TAB_GRACE_MS = 200; // switching tabs shows no splash unless data takes longer than this

// only a first load holds the splash: cached pages refresh behind it, and meta.background queries fill in later
const holdsSplash = (q: Query) => q.state.data === undefined && !q.meta?.background;

const isTabSwitch = (from: string, to: string) =>
  NAV_SECTIONS.some((s) => [from, to].every((path) => s.tabs.some((t) => VIEW_PATHS[t.view] === path)));

function Gate({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((s) => s.user);
  const router = useRouter();
  // let useUIStore.navigate() change the URL
  useEffect(() => {
    registerRouter((href) => router.push(href));
  }, [router]);

  // splash: covers the shell (which loads underneath) until the page's code and first data have loaded.
  // Capped at SPLASH_MAX_MS so one slow endpoint never blocks the app — pages render their own skeletons.
  const fetching = useIsFetching({ predicate: holdsSplash });
  const routeLoading = useUIStore((s) => s.routeLoading);
  const busy = routeLoading || fetching > 0;
  // Shown after login, on first load and on page changes; between tabs only when loading is slow.
  const pathname = usePathname();
  const [splash, setSplash] = useState<"off" | "waiting" | "on" | "leaving">(user ? "on" : "off");
  const [minShown, setMinShown] = useState(false);
  const [graceOver, setGraceOver] = useState(false); // tab switch: long enough to count as a delay
  const [fromLogin, setFromLogin] = useState(false); // login splash is solid; page-change splash is blurred
  const [prevPath, setPrevPath] = useState(pathname);
  const [navId, setNavId] = useState(0); // bumps on each page change to restart the splash timers
  const [prevUser, setPrevUser] = useState(user);
  const [loggedOut, setLoggedOut] = useState(false); // true after signing out, so the login screen slides back in
  if (user !== prevUser) {
    setPrevUser(user);
    if (!prevUser && user) { setSplash("on"); setMinShown(false); setFromLogin(true); setLoggedOut(false); }
    if (prevUser && !user) setLoggedOut(true);
  }
  if (pathname !== prevPath) {
    setPrevPath(pathname);
    if (user && pathname !== "/login") {
      const loginShowing = splash === "on" && fromLogin; // keep the solid login splash if it is already showing
      if (!loginShowing) setFromLogin(false);
      setSplash(!loginShowing && isTabSwitch(prevPath, pathname) ? "waiting" : "on");
      setMinShown(false); setGraceOver(false); setNavId((n) => n + 1);
    }
  }
  const timing = fromLogin ? TIMING.login : TIMING.page;
  useEffect(() => {
    if (splash !== "waiting") return;
    const t = setTimeout(() => setGraceOver(true), TAB_GRACE_MS);
    return () => clearTimeout(t);
  }, [splash, navId]);
  useEffect(() => {
    if (splash !== "waiting" || !graceOver) return;
    // still loading: show it. Otherwise wait a moment for a follow-on request before giving up.
    const t = setTimeout(() => setSplash(busy ? "on" : "off"), busy ? 0 : TIMING.page.settle);
    return () => clearTimeout(t);
  }, [splash, graceOver, busy]);
  useEffect(() => {
    if (splash !== "on") return;
    const min = setTimeout(() => setMinShown(true), timing.min); // never flash by
    const max = setTimeout(() => setSplash("leaving"), SPLASH_MAX_MS); // never hang if a request stalls
    return () => { clearTimeout(min); clearTimeout(max); };
  }, [splash, navId, timing]);
  useEffect(() => {
    if (splash !== "on" || !minShown || busy) return;
    const settle = setTimeout(() => setSplash("leaving"), timing.settle); // a page may start its next request right after one ends
    return () => clearTimeout(settle);
  }, [splash, minShown, busy, timing]);
  useEffect(() => {
    if (splash !== "leaving") return;
    const t = setTimeout(() => setSplash("off"), timing.fade);
    return () => clearTimeout(t);
  }, [splash, timing]);

  // zustand persist with sync localStorage hydrates at store creation — safe to read once
  const [hydrated] = useState(() => useAuthStore.persist?.hasHydrated?.() ?? false);

  // The login screen lives at /login. Signed out: remember the page you were on and move to /login.
  // Signed in: leave /login for the remembered page (or the dashboard).
  useEffect(() => {
    if (!hydrated) return;
    const onLogin = pathname === "/login";
    if (!user && !onLogin) {
      try { localStorage.setItem(RETURN_KEY, window.location.pathname + window.location.search); } catch {}
      router.replace("/login");
    } else if (user && onLogin) {
      let back: string | null = null;
      try { back = localStorage.getItem(RETURN_KEY); } catch {}
      router.replace(back && back !== "/login" ? back : "/dashboard");
    }
  }, [hydrated, user, pathname, router]);
  if (!hydrated) {
    return <div className="flex min-h-screen items-center justify-center bg-workspace" />;
  }
  if (!user) return <LoginScreen slideIn={loggedOut} />;
  return (
    <>
      <AppShell>{children}</AppShell>
      {splash === "on" || splash === "leaving" ? <SplashScreen leaving={splash === "leaving"} solid={fromLogin} /> : null}
    </>
  );
}

export default function AppFrame({ children }: { children: React.ReactNode }) {
  return (
    <Providers>
      <Gate>{children}</Gate>
    </Providers>
  );
}
