"use client";
// ATOM: ghosted palm-frond silhouette on the right of the top bar; it drifts slower than the page (parallax)
import { useEffect, useRef } from "react";

const BAR_HEIGHT = 96; // the top bar's h-24
const START = 0.1; // how far into the artwork the bar's window begins (share of its height)
const SPEED = 0.2; // image pixels moved per scrolled pixel

export function NavSilhouette() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let frame = 0;
    const move = () => {
      frame = 0;
      const el = ref.current;
      if (!el) return;
      const height = el.offsetHeight;
      const offset = Math.min(height * START + window.scrollY * SPEED, height - BAR_HEIGHT);
      el.style.transform = `translate3d(0, ${-offset}px, 0)`;
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(move); };
    move();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll); // the artwork's height follows the bar's width
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 hidden overflow-hidden sm:block">
      {/* a third of the bar wide, at the aspect ratio of /nav-fronds.png; the PNG is only a mask, so the colour is the brand navy whatever the photo's was */}
      <div
        ref={ref}
        className="absolute right-0 top-0 aspect-[720/1391] w-1/3 [transform:translateY(-10%)] bg-navy-900 opacity-10 mask-[url(/nav-fronds.png)] mask-size-[100%_100%]"
      />
    </div>
  );
}
