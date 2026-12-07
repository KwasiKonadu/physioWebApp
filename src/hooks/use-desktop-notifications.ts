"use client";
// Shows OS-level alerts for notifications that arrive while the site is open (any tab, focused or not).
import { useEffect, useRef, useState } from "react";

interface Alertable { id: string; title: string; message: string; read: boolean }

export function useDesktopNotifications(items: Alertable[] | undefined) {
  // client-only: the app shell is rendered with ssr: false
  const [permission, setPermission] = useState<NotificationPermission | "unsupported">(
    () => ("Notification" in window ? Notification.permission : "unsupported")
  );
  const seen = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!items) return;
    const known = seen.current;
    seen.current = new Set([...(known ?? []), ...items.map((n) => n.id)]);
    // the first load is the existing backlog, not new activity
    if (!known || permission !== "granted") return;
    for (const n of items) {
      if (known.has(n.id) || n.read) continue;
      try {
        // the tag makes several open tabs replace one another instead of stacking duplicates
        const alert = new Notification(n.title, { body: n.message, tag: n.id, icon: "/appicon.svg" });
        alert.onclick = () => { window.focus(); alert.close(); };
      } catch { /* some mobile browsers only allow alerts from a service worker */ }
    }
  }, [items, permission]);

  // browsers only show the permission prompt in response to a click
  const enable = async () => setPermission(await Notification.requestPermission());

  return { permission, enable };
}
