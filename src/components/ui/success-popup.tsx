"use client";
// Animated success pop-up for major workflow completions.
// Call `celebrate("Title", { description })` anywhere (same shape as toast.success).
import { useEffect } from "react";
import { create } from "zustand";

type Popup = { id: number; title: string; description?: string } | null;
const useSuccessStore = create<{ popup: Popup; close: () => void }>((set) => ({
  popup: null,
  close: () => set({ popup: null }),
}));

let seq = 0;
export function celebrate(title: string, opts?: { description?: string }) {
  useSuccessStore.setState({ popup: { id: ++seq, title, description: opts?.description } });
}

export function SuccessPopup() {
  const popup = useSuccessStore((s) => s.popup);
  const close = useSuccessStore((s) => s.close);

  useEffect(() => {
    if (!popup) return;
    const t = setTimeout(close, 2200);
    const onKey = (e: KeyboardEvent) => (e.key === "Escape" || e.key === "Enter") && close();
    window.addEventListener("keydown", onKey);
    return () => { clearTimeout(t); window.removeEventListener("keydown", onKey); };
  }, [popup, close]);

  if (!popup) return null;
  return (
    <div
      key={popup.id}
      role="status"
      aria-live="polite"
      onClick={close}
      className="success-backdrop fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/15 backdrop-blur-[2px]"
    >
      <div className="success-card flex w-[min(90vw,320px)] flex-col items-center rounded-2xl bg-white px-8 py-7 text-center shadow-2xl">
        <svg viewBox="0 0 52 52" className="h-20 w-20" aria-hidden>
          <circle className="success-circle" cx="26" cy="26" r="24" fill="none" stroke="#10b981" strokeWidth="3.5" strokeLinecap="round" transform="rotate(-90 26 26)" pathLength={1} />
          <path className="success-tick" d="M15 27l8 8 14-16" fill="none" stroke="#10b981" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" pathLength={1} />
        </svg>
        <p className="mt-4 text-base font-semibold text-slate-900">{popup.title}</p>
        {popup.description ? <p className="mt-1 text-sm text-slate-500">{popup.description}</p> : null}
      </div>
    </div>
  );
}
